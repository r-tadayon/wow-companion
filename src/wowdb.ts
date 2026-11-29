export type ResolvedTooltip = {
  kind: 'spell' | 'item';
  name: string;
  rankLabel?: string;
  iconUrl: string | null;
  qualityColor: string;
  metaLine: string;
  bodyLines: string[];
};

const QUALITY_COLORS: Record<number, string> = {
  0: '#9d9d9d',
  1: '#ffffff',
  2: '#1eff00',
  3: '#0070dd',
  4: '#a335ee',
  5: '#ff8000',
};

// Required character level per spell rank (index 0 = Rank 1)
const SPELL_RANK_LEVELS: Record<string, number[]> = {
  'healing touch': [1, 8, 14, 20, 26, 32, 38, 44, 50, 56, 60],
  rejuvenation: [4, 10, 16, 22, 28, 34, 40, 46, 52, 58, 60],
  regrowth: [12, 18, 24, 30, 36, 42, 48, 54, 60],
  moonfire: [4, 10, 16, 22, 28, 34, 40, 46, 52, 58],
  wrath: [1, 6, 14, 22, 30, 38, 46, 54],
  starfire: [20, 26, 34, 42, 50, 58],
  'mark of the wild': [1, 10, 20, 30, 40, 50, 60],
  thorns: [6, 14, 24, 34, 44, 54],
  rebirth: [20, 30, 40, 50, 60],
  'abolish poison': [26],
  'remove curse': [24],
  'flash heal': [20, 26, 32, 38, 44, 50, 56],
  'greater heal': [40, 46, 52, 58, 60],
  heal: [16, 22, 28, 34],
  renew: [8, 14, 20, 26, 32, 38, 44, 50, 56, 60],
  'power word: shield': [6, 12, 18, 24, 30, 36, 42, 48, 54, 60],
  'power word: fortitude': [1, 12, 24, 36, 48, 60],
  'shadow word: pain': [4, 10, 18, 26, 34, 42, 50, 58],
  'mind blast': [10, 16, 22, 28, 34, 40, 46, 52, 58],
  'holy light': [1, 6, 14, 22, 30, 38, 46, 54, 60],
  'flash of light': [20, 26, 34, 42, 50, 58],
  'blessing of might': [4, 12, 22, 32, 42, 52, 60],
  'blessing of wisdom': [14, 24, 34, 44, 54, 60],
  frostbolt: [4, 8, 14, 20, 26, 32, 38, 44, 50, 56, 60],
  fireball: [1, 6, 12, 18, 24, 30, 36, 42, 48, 54, 60, 60],
  'arcane intellect': [1, 14, 28, 42, 56],
  'frost nova': [10, 26, 40, 54],
  'healing wave': [1, 6, 12, 18, 24, 32, 40, 48, 56, 60],
  'lesser healing wave': [20, 28, 36, 44, 52, 60],
  'chain heal': [40, 46, 54],
  'lightning bolt': [1, 8, 14, 20, 26, 32, 38, 44, 50, 56],
  'shadow bolt': [1, 6, 12, 20, 28, 36, 44, 52, 60, 60],
  corruption: [4, 14, 24, 34, 44, 54, 60],
  immolate: [1, 10, 20, 30, 40, 50, 60],
  'heroic strike': [1, 8, 16, 24, 32, 40, 48, 56, 60],
  'battle shout': [1, 12, 22, 32, 42, 52, 60],
  'sinister strike': [1, 6, 14, 22, 30, 38, 46, 54],
  eviscerate: [1, 8, 16, 24, 32, 40, 48, 56, 60],
  'serpent sting': [4, 10, 18, 26, 34, 42, 50, 58, 60],
  'arcane shot': [6, 12, 20, 28, 36, 44, 52, 60],
};

export function resolveSpellRank(
  spellName: string,
  levelStr: string
): { rank: number; reqLevel: number; maxRank: number; isMaxForLevel: boolean } | null {
  const key = spellName.toLowerCase().replace(/\s*\(rank\s*\d+\)/i, '').trim();
  const reqs = SPELL_RANK_LEVELS[key];
  if (!reqs || reqs.length === 0) return null;

  const parsedLevel = parseInt(levelStr, 10);
  if (!Number.isFinite(parsedLevel) || parsedLevel <= 0) {
    return {
      rank: reqs.length,
      reqLevel: reqs[reqs.length - 1],
      maxRank: reqs.length,
      isMaxForLevel: false,
    };
  }

  let bestIdx = 0;
  for (let i = 0; i < reqs.length; i++) {
    if (reqs[i] <= parsedLevel) bestIdx = i;
  }
  return {
    rank: bestIdx + 1,
    reqLevel: reqs[bestIdx],
    maxRank: reqs.length,
    isMaxForLevel: true,
  };
}

const ENTITY_CACHE = new Map<string, Promise<ResolvedTooltip>>();

function parseWowheadHtml(html: string): string[] {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/tr>/gi, '\n')
    .replace(/<\/td>/gi, '  ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&amp;/g, '&')
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

export function fetchEntityTooltip(
  kind: 'spell' | 'item',
  rawName: string,
  levelStr: string
): Promise<ResolvedTooltip> {
  const cleanName = rawName.replace(/\s*\(rank\s*\d+\)/i, '').trim();
  const cacheKey = `${kind}:${cleanName.toLowerCase()}:${levelStr || 'max'}`;
  const existing = ENTITY_CACHE.get(cacheKey);
  if (existing) return existing;

  const promise = (async (): Promise<ResolvedTooltip> => {
    const rankInfo = kind === 'spell' ? resolveSpellRank(cleanName, levelStr) : null;
    const rankLabel = rankInfo
      ? rankInfo.isMaxForLevel
        ? `Rank ${rankInfo.rank}/${rankInfo.maxRank} (Max for Lv.${levelStr})`
        : `Rank ${rankInfo.rank} (Max Rank)`
      : undefined;

    try {
      const sugRes = await fetch(
        `https://www.wowhead.com/classic/search/suggestions-template?q=${encodeURIComponent(cleanName)}`
      );
      const sugData = await sugRes.json();
      const results: any[] = Array.isArray(sugData?.results) ? sugData.results : [];
      const targetType = kind === 'spell' ? 6 : 3;

      const exactMatches = results.filter(
        (r) => r?.type === targetType && String(r?.name || '').toLowerCase() === cleanName.toLowerCase()
      );
      const candidates = exactMatches.length > 0 ? exactMatches : results.filter((r) => r?.type === targetType);

      if (candidates.length > 0) {
        let chosen = candidates[0];
        if (kind === 'spell' && candidates.length > 1) {
          const sorted = [...candidates].sort((a, b) => Number(a.id) - Number(b.id));
          const idx = rankInfo ? Math.min(rankInfo.rank - 1, sorted.length - 1) : sorted.length - 1;
          chosen = sorted[Math.max(0, idx)];
        }

        const tipRes = await fetch(`https://nether.wowhead.com/classic/tooltip/${kind}/${chosen.id}`);
        const tipData = await tipRes.json();
        const iconName = String(tipData?.icon || chosen?.icon || '').toLowerCase();
        const iconUrl = iconName ? `https://wow.zamimg.com/images/wow/icons/medium/${iconName}.jpg` : null;
        const lines = parseWowheadHtml(String(tipData?.tooltip || ''));
        const filteredLines = lines.filter((l) => l.toLowerCase() !== cleanName.toLowerCase());

        return {
          kind,
          name: String(tipData?.name || cleanName),
          rankLabel,
          iconUrl,
          qualityColor: kind === 'spell' ? '#f5b041' : QUALITY_COLORS[Number(tipData?.quality ?? 1)] || '#ffffff',
          metaLine: rankLabel || (kind === 'item' ? 'Classic Item' : 'Classic Spell'),
          bodyLines: filteredLines.length > 0 ? filteredLines.slice(0, 10) : ['Verified Classic database entry.'],
        };
      }
    } catch {}

    return {
      kind,
      name: cleanName,
      rankLabel,
      iconUrl: null,
      qualityColor: '#f5b041',
      metaLine: rankLabel || (kind === 'spell' ? 'Classic Spell' : 'Classic Item'),
      bodyLines: ['Live Wowhead tooltip unavailable offline.'],
    };
  })();

  ENTITY_CACHE.set(cacheKey, promise);
  return promise;
}

export const CLASS_SPECS: Record<string, string[]> = {
  Druid: ['Balance', 'Feral', 'Restoration'],
  Hunter: ['Beast Mastery', 'Marksmanship', 'Survival'],
  Mage: ['Arcane', 'Fire', 'Frost'],
  Paladin: ['Holy', 'Protection', 'Retribution'],
  Priest: ['Discipline', 'Holy', 'Shadow'],
  Rogue: ['Assassination', 'Combat', 'Subtlety'],
  Shaman: ['Elemental', 'Enhancement', 'Restoration'],
  Warlock: ['Affliction', 'Demonology', 'Destruction'],
  Warrior: ['Arms', 'Fury', 'Protection'],
};

export const FACTION_RACES: Record<string, string[]> = {
  Alliance: ['Human', 'Dwarf', 'Night Elf', 'Gnome'],
  Horde: ['Orc', 'Undead', 'Tauren', 'Troll'],
};

export const PROFESSIONS_LIST = [
  'Herbalism',
  'Alchemy',
  'Mining',
  'Engineering',
  'Skinning',
  'Leatherworking',
  'Tailoring',
  'Enchanting',
  'Blacksmithing',
  'Cooking',
  'First Aid',
  'Fishing',
];
