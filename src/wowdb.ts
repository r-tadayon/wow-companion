import AsyncStorage from '@react-native-async-storage/async-storage';
import { EntityRef } from './types';

export type ResolvedTooltip = {
  kind: 'spell' | 'item';
  name: string;
  rankLabel?: string;
  iconUrl: string | null;
  qualityColor: string;
  metaLine: string;
  bodyLines: string[];
};

export type ResolvedClassicEntity = EntityRef & {
  tooltip?: string;
  cachedAt?: number;
};

export type ResolvedSpellRankMatch = {
  id: string;
  name: string;
  rankNum?: number;
  maxRank?: number;
  reqLevel?: number;
  rankLabel?: string;
  icon?: string;
};

const CLASS_BITMASKS: Record<string, number> = {
  warrior: 1,
  paladin: 2,
  hunter: 4,
  rogue: 8,
  priest: 16,
  shaman: 64,
  mage: 128,
  warlock: 256,
  druid: 1024,
};

export type ClassicQuestEntry = {
  id: number;
  name: string;
  side: 'Alliance' | 'Horde' | 'Both';
  level?: number;
  reqLevel?: number;
  zone?: string;
  startNpc?: string;
  startZone?: string;
  startCoords?: string;
  endNpc?: string;
  tooltipSummary?: string;
  url: string;
};

export type ClassicNpcEntry = {
  id: number;
  name: string;
  zone?: string;
  coords?: string;
  level?: string;
  tooltipSummary?: string;
  url: string;
};

export type ClassicItemEntry = {
  id: number;
  name: string;
  icon: string;
  quality: string;
  level?: number;
  tooltipSummary?: string;
  url: string;
};

export type ClassicSpellEntry = {
  id: number;
  name: string;
  icon: string;
  tooltipSummary?: string;
  url: string;
};

export type ClassicDbSearchResult = {
  query: string;
  factionFilter: 'Alliance' | 'Horde' | 'Both';
  matchedZone?: string;
  quests: ClassicQuestEntry[];
  npcs: ClassicNpcEntry[];
  items: ClassicItemEntry[];
  spells: ClassicSpellEntry[];
  source: string;
  note?: string;
};

const ENTITY_STORAGE_KEY = 'wow_forever_entity_cache_v2';
const MAX_STORED_ENTITIES = 400;
const FETCH_TIMEOUT_MS = 8000;
const PREFETCH_CONCURRENCY = 4;
export const CLASSIC_DB_USER_AGENT = 'WowForeverCompanion/1.0';

const QUALITY_COLORS: Record<number, string> = {
  0: '#9d9d9d',
  1: '#ffffff',
  2: '#1eff00',
  3: '#0070dd',
  4: '#a335ee',
  5: '#ff8000',
};

export const QUALITY_NAMES: Record<number, string> = {
  0: 'poor',
  1: 'common',
  2: 'uncommon',
  3: 'rare',
  4: 'epic',
  5: 'legendary',
};

// Classic WoW zone & dungeon category IDs used in Wowhead Classic Listview and map data
const CLASSIC_ZONE_NAMES: Record<number, string> = {
  1: 'Dun Morogh',
  3: 'Badlands',
  4: 'Blasted Lands',
  8: 'Swamp of Sorrows',
  10: 'Duskwood',
  11: 'Wetlands',
  12: 'Elwynn Forest',
  14: 'Durotar',
  15: 'Dustwallow Marsh',
  16: 'Azshara',
  17: 'The Barrens',
  28: 'Western Plaguelands',
  33: 'Stranglethorn Vale',
  36: 'Alterac Mountains',
  38: 'Loch Modan',
  40: 'Westfall',
  41: 'Deadwind Pass',
  44: 'Redridge Mountains',
  45: 'Arathi Highlands',
  46: 'Burning Steppes',
  47: 'The Hinterlands',
  51: 'Searing Gorge',
  85: 'Tirisfal Glades',
  130: 'Silverpine Forest',
  139: 'Eastern Plaguelands',
  141: 'Teldrassil',
  148: 'Darkshore',
  209: 'Shadowfang Keep',
  215: 'Mulgore',
  267: 'Hillsbrad Foothills',
  331: 'Ashenvale',
  357: 'Feralas',
  361: 'Felwood',
  400: 'Thousand Needles',
  405: 'Desolace',
  406: 'Stonetalon Mountains',
  440: 'Tanaris',
  490: "Un'Goro Crater",
  491: 'Razorfen Kraul',
  493: 'Moonglade',
  618: 'Winterspring',
  717: 'The Stockade',
  718: 'Wailing Caverns',
  719: 'Blackfathom Deeps',
  721: 'Gnomeregan',
  722: 'Razorfen Downs',
  796: 'Scarlet Monastery',
  1176: "Zul'Farrak",
  1337: 'Uldaman',
  1377: 'Silithus',
  1477: "The Temple of Atal'Hakkar",
  1497: 'Undercity',
  1519: 'Stormwind City',
  1537: 'Ironforge',
  1581: 'The Deadmines',
  1583: 'Blackrock Spire',
  1584: 'Blackrock Depths',
  1637: 'Orgrimmar',
  1638: 'Thunder Bluff',
  1657: 'Darnassus',
  1977: "Zul'Gurub",
  2017: 'Stratholme',
  2057: 'Scholomance',
  2100: 'Maraudon',
  2159: "Onyxia's Lair",
  2437: 'Ragefire Chasm',
  2557: 'Dire Maul',
  2677: 'Blackwing Lair',
  2717: 'Molten Core',
  3428: "Ahn'Qiraj",
  3429: "Ruins of Ahn'Qiraj",
  3456: 'Naxxramas',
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

const TOOLTIP_CACHE = new Map<string, Promise<ResolvedTooltip>>();
const RESOLVED_ENTITY_MEM = new Map<string, ResolvedClassicEntity>();
const RESOLVED_ENTITY_INFLIGHT = new Map<string, Promise<ResolvedClassicEntity | null>>();
const SPELL_RANKS_MEM = new Map<
  string,
  { id: number; name: string; rankNum: number; reqLevel: number; chrclass?: number; icon?: string }[]
>();
const SPELL_RANKS_INFLIGHT = new Map<
  string,
  Promise<{ id: number; name: string; rankNum: number; reqLevel: number; chrclass?: number; icon?: string }[]>
>();
let storageHydrationPromise: Promise<void> | null = null;
let persistTimer: ReturnType<typeof setTimeout> | null = null;

function entityCacheKey(type: 'spell' | 'item', name: string): string {
  const clean = name.replace(/\s*\(rank\s*\d+\)/i, '').trim().toLowerCase();
  return `${type}:${clean}`;
}

function cleanIconSlug(icon?: string | null): string {
  const cleaned = String(icon || '')
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '');
  return cleaned || 'inv_misc_questionmark';
}

export function normalizeQualityName(quality?: number | string | null): string {
  if (typeof quality === 'number' && QUALITY_NAMES[quality]) {
    return QUALITY_NAMES[quality];
  }
  if (typeof quality === 'string') {
    const trimmed = quality.trim().toLowerCase();
    const num = Number(trimmed);
    if (Number.isFinite(num) && trimmed !== '' && QUALITY_NAMES[num]) {
      return QUALITY_NAMES[num];
    }
    if (['poor', 'common', 'uncommon', 'rare', 'epic', 'legendary'].includes(trimmed)) {
      return trimmed;
    }
  }
  return 'common';
}

function normalizeFactionFilter(faction?: string): 'Alliance' | 'Horde' | 'Both' {
  const f = (faction || '').trim().toLowerCase();
  if (f === 'alliance') return 'Alliance';
  if (f === 'horde') return 'Horde';
  return 'Both';
}

function sideNumberToLabel(side?: number): 'Alliance' | 'Horde' | 'Both' {
  if (side === 1) return 'Alliance';
  if (side === 2) return 'Horde';
  return 'Both';
}

function matchesFactionFilter(
  side: 'Alliance' | 'Horde' | 'Both',
  filter: 'Alliance' | 'Horde' | 'Both'
): boolean {
  if (filter === 'Both' || side === 'Both') return true;
  return side === filter;
}

function resolveZoneName(zoneId?: number | null): string | undefined {
  if (typeof zoneId !== 'number' || !Number.isFinite(zoneId)) return undefined;
  return CLASSIC_ZONE_NAMES[zoneId];
}

function isSeasonalVariant(entry: any): boolean {
  const sub = String(entry?.subtitle || '').toLowerCase();
  return sub.includes('season of discovery') || sub.includes('season of mastery');
}

function extractFirstCoords(mapObj: any): string | undefined {
  const coordsObj = mapObj?.coords;
  if (!coordsObj || typeof coordsObj !== 'object') return undefined;
  for (const list of Object.values(coordsObj)) {
    if (Array.isArray(list) && list.length > 0 && Array.isArray(list[0]) && list[0].length >= 2) {
      const [x, y] = list[0];
      if (typeof x === 'number' && typeof y === 'number') {
        return `${x}, ${y}`;
      }
    }
  }
  return undefined;
}

async function hydrateEntityCache(): Promise<void> {
  if (storageHydrationPromise) return storageHydrationPromise;
  storageHydrationPromise = (async () => {
    try {
      const raw = await AsyncStorage.getItem(ENTITY_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Record<string, ResolvedClassicEntity>;
      if (parsed && typeof parsed === 'object') {
        for (const [key, value] of Object.entries(parsed)) {
          if (
            value &&
            value.id &&
            value.id !== '0' &&
            value.name &&
            value.icon &&
            value.icon !== 'inv_misc_questionmark' &&
            !RESOLVED_ENTITY_MEM.has(key)
          ) {
            RESOLVED_ENTITY_MEM.set(key, value);
          }
        }
      }
    } catch {}
  })();
  return storageHydrationPromise;
}

function schedulePersistEntityCache(): void {
  if (persistTimer) return;
  persistTimer = setTimeout(async () => {
    persistTimer = null;
    try {
      const entries = Array.from(RESOLVED_ENTITY_MEM.entries())
        .sort((a, b) => (b[1].cachedAt || 0) - (a[1].cachedAt || 0))
        .slice(0, MAX_STORED_ENTITIES);
      const serialized: Record<string, ResolvedClassicEntity> = {};
      for (const [k, v] of entries) {
        serialized[k] = v;
      }
      await AsyncStorage.setItem(ENTITY_STORAGE_KEY, JSON.stringify(serialized));
    } catch {}
  }, 400);
}

function saveEntityToCache(entity: ResolvedClassicEntity, aliasName?: string): void {
  if (!entity.id || entity.id === '0' || !entity.icon || entity.icon === 'inv_misc_questionmark') {
    return;
  }
  const stamped: ResolvedClassicEntity = { ...entity, cachedAt: Date.now() };
  RESOLVED_ENTITY_MEM.set(entityCacheKey(entity.type, entity.name), stamped);
  if (aliasName) {
    RESOLVED_ENTITY_MEM.set(entityCacheKey(entity.type, aliasName), stamped);
  }
  schedulePersistEntityCache();
}

export function getCachedClassicEntity(
  type: 'spell' | 'item',
  name: string
): ResolvedClassicEntity | null {
  return RESOLVED_ENTITY_MEM.get(entityCacheKey(type, name)) || null;
}

async function fetchWithTimeout(
  url: string,
  timeoutMs = FETCH_TIMEOUT_MS
): Promise<Response> {
  const hasAbort = typeof AbortController !== 'undefined';
  const controller = hasAbort ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    return await fetch(url, {
      ...(controller ? { signal: controller.signal } : {}),
      headers: {
        'User-Agent': CLASSIC_DB_USER_AGENT,
        Accept: 'application/json, text/html;q=0.9, */*;q=0.8',
      },
    });
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchJsonSafe(
  url: string,
  timeoutMs = FETCH_TIMEOUT_MS,
  retries = 1
): Promise<any | null> {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetchWithTimeout(url, timeoutMs);
      if (res.ok) {
        return await res.json();
      }
      if (res.status !== 429 && res.status < 500) {
        return null;
      }
    } catch {}
    if (attempt < retries) {
      await delay(250 * (attempt + 1));
    }
  }
  return null;
}

async function fetchTextSafe(
  url: string,
  timeoutMs = FETCH_TIMEOUT_MS,
  retries = 1
): Promise<string | null> {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetchWithTimeout(url, timeoutMs);
      if (res.ok) {
        return await res.text();
      }
      if (res.status !== 429 && res.status < 500) {
        return null;
      }
    } catch {}
    if (attempt < retries) {
      await delay(250 * (attempt + 1));
    }
  }
  return null;
}

export function parseWowheadHtml(html: string): string[] {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(tr|div|p|li|h\d)>/gi, '\n')
    .replace(/<\/td>/gi, '  ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

async function fetchSuggestions(
  query: string,
  flavor: 'forever' | 'classic' | 'tbc' = 'forever'
): Promise<any[]> {
  const encoded = encodeURIComponent(query);
  const data = await fetchJsonSafe(
    `https://www.wowhead.com/${flavor}/search/suggestions-template?q=${encoded}`
  );
  return Array.isArray(data?.results) ? data.results : [];
}

function extractJsonArrayFromIndex(source: string, openBracketIndex: number): any[] | null {
  if (source[openBracketIndex] !== '[') return null;
  let depth = 0;
  let inString = false;
  let quoteChar = '';
  let escaped = false;

  for (let i = openBracketIndex; i < source.length; i++) {
    const ch = source[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === quoteChar) {
        inString = false;
      }
      continue;
    }

    if (ch === '"' || ch === "'") {
      inString = true;
      quoteChar = ch;
    } else if (ch === '[') {
      depth++;
    } else if (ch === ']') {
      depth--;
      if (depth === 0) {
        const rawArray = source.slice(openBracketIndex, i + 1);
        try {
          const parsed = JSON.parse(rawArray);
          return Array.isArray(parsed) ? parsed : null;
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

function extractPageDataScript(html: string, guid: string): any[] | null {
  const marker = `id="data.${guid}">`;
  const idx = html.indexOf(marker);
  if (idx === -1) return null;
  const start = idx + marker.length;
  const end = html.indexOf('</script>', start);
  if (end === -1) return null;
  try {
    const parsed = JSON.parse(html.slice(start, end));
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function extractListviewsFromHtml(html: string): {
  quests: any[];
  npcs: any[];
  items: any[];
  spells: any[];
  abilities: any[];
  talents: any[];
} {
  const out = {
    quests: [] as any[],
    npcs: [] as any[],
    items: [] as any[],
    spells: [] as any[],
    abilities: [] as any[],
    talents: [] as any[],
  };

  let cursor = 0;
  while (cursor < html.length) {
    const lvIdx = html.indexOf('new Listview(', cursor);
    if (lvIdx === -1) break;
    cursor = lvIdx + 13;

    const headerSlice = html.slice(lvIdx, Math.min(html.length, lvIdx + 700));
    const idMatch = headerSlice.match(/\bid\s*:\s*['"]([a-z0-9_-]+)['"]/i);
    const tplMatch = headerSlice.match(/\btemplate\s*:\s*['"]([a-z0-9_-]+)['"]/i);
    const idKey = (idMatch?.[1] || '').toLowerCase();
    const tplKey = (tplMatch?.[1] || '').toLowerCase();

    const target =
      idKey === 'quests' || tplKey === 'quest'
        ? 'quests'
        : idKey === 'npcs' || tplKey === 'npc'
          ? 'npcs'
          : idKey === 'items' || idKey === 'drops' || tplKey === 'item'
            ? 'items'
            : idKey === 'abilities'
              ? 'abilities'
              : idKey === 'talents'
                ? 'talents'
                : idKey === 'spells' ||
                    (tplKey === 'spell' && idKey !== 'npc-abilities' && idKey !== 'uncategorized-spells')
                  ? 'spells'
                  : null;

    if (!target || out[target].length > 0) continue;

    const dataSlice = html.slice(lvIdx, Math.min(html.length, lvIdx + 2500));

    // Format A: data: WH.getPageData("wowhead-guid...")
    const pageDataMatch = /data\s*:\s*WH\.getPageData\(\s*['"]([^'"]+)['"]\s*\)/i.exec(dataSlice);
    if (pageDataMatch) {
      const rows = extractPageDataScript(html, pageDataMatch[1]);
      if (rows && rows.length > 0) {
        out[target] = rows;
        continue;
      }
    }

    // Format B: inline data: [...]
    const inlineMatch = /data\s*:\s*\[/i.exec(dataSlice);
    if (inlineMatch) {
      const bracketIdx = lvIdx + inlineMatch.index + inlineMatch[0].length - 1;
      const rows = extractJsonArrayFromIndex(html, bracketIdx);
      if (rows && rows.length > 0) {
        out[target] = rows;
      }
    }
  }

  if (out.spells.length === 0) {
    out.spells = out.abilities.length > 0 ? out.abilities : out.talents;
  }

  return out;
}

type QuestQuickFacts = {
  side?: 'Alliance' | 'Horde' | 'Both';
  level?: number;
  reqLevel?: number;
  startNpc?: string;
  startNpcId?: number;
  endNpc?: string;
  zone?: string;
};

function parseQuestPageQuickFacts(html: string): QuestQuickFacts {
  const facts: QuestQuickFacts = {};

  const sideMatch = html.match(/Side:\s*(?:\[icon[^\]]*\])?\s*(Alliance|Horde|Both)/i);
  if (sideMatch) {
    const s = sideMatch[1].toLowerCase();
    facts.side = s === 'alliance' ? 'Alliance' : s === 'horde' ? 'Horde' : 'Both';
  }

  const levelMatch = html.match(/Level:\s*(\d+)/i);
  if (levelMatch) facts.level = Number(levelMatch[1]);

  const reqMatch = html.match(/Requires\s+level\s*(\d+)/i);
  if (reqMatch) facts.reqLevel = Number(reqMatch[1]);

  // Wowhead Quick Facts uses escaped BBCode URLs: Start: [url=\/classic\/npc=3446\/mebok-mizzyrix]Mebok Mizzyrix[\/url]
  const startBbMatch = html.match(
    /Start:\s*(?:\[[^\]]+\]\s*)*\[url=[^\]]*\\?\/(?:classic\\?\/)?(npc|object|item)=(\d+)[^\]]*\]([^[\]]+)\[\\?\/url\]/i
  );
  if (startBbMatch) {
    facts.startNpc = startBbMatch[3].trim();
    if (startBbMatch[1].toLowerCase() === 'npc') {
      facts.startNpcId = Number(startBbMatch[2]);
    }
  } else {
    const startHtmlMatch = html.match(
      /Start:[\s\S]{0,200}?href=["'][^"']*\/(?:classic\/)?(npc|object|item)=(\d+)[^"']*["'][^>]*>([^<]+)</i
    );
    if (startHtmlMatch) {
      facts.startNpc = startHtmlMatch[3].trim();
      if (startHtmlMatch[1].toLowerCase() === 'npc') {
        facts.startNpcId = Number(startHtmlMatch[2]);
      }
    }
  }

  const endBbMatch = html.match(
    /End:\s*(?:\[[^\]]+\]\s*)*\[url=[^\]]*\\?\/(?:classic\\?\/)?(?:npc|object)=(\d+)[^\]]*\]([^[\]]+)\[\\?\/url\]/i
  );
  if (endBbMatch) {
    facts.endNpc = endBbMatch[2].trim();
  } else {
    const endHtmlMatch = html.match(
      /End:[\s\S]{0,200}?href=["'][^"']*\/(?:classic\/)?(?:npc|object)=\d+[^"']*["'][^>]*>([^<]+)</i
    );
    if (endHtmlMatch) {
      facts.endNpc = endHtmlMatch[1].trim();
    }
  }

  const zoneFromPage =
    html.match(/WH\.Gatherer\.addData\(7,\s*\d+,\s*\{"\d+":\{"name_enus":"([^"]+)"/i)?.[1] ||
    html.match(/"zone":\s*"([^"]+)"/i)?.[1];
  if (zoneFromPage) {
    facts.zone = zoneFromPage.trim();
  }

  return facts;
}

async function fetchTooltipPayload(
  type: 'spell' | 'item' | 'quest' | 'npc',
  id: string | number
): Promise<{
  name?: string;
  icon?: string;
  quality?: number;
  tooltipLines: string[];
  mapZoneId?: number;
  mapCoords?: string;
} | null> {
  // Query live official WoW: Forever (dataEnv=16) first, falling back to Classic only on 404
  let data = await fetchJsonSafe(
    `https://nether.wowhead.com/tooltip/${type}/${id}?dataEnv=16`
  );
  if (!data || typeof data !== 'object' || data.error) {
    data = await fetchJsonSafe(`https://nether.wowhead.com/classic/tooltip/${type}/${id}`);
  }
  if (!data || typeof data !== 'object' || data.error) return null;
  const tooltipLines = data.tooltip ? parseWowheadHtml(String(data.tooltip)) : [];
  return {
    name: typeof data.name === 'string' ? data.name : undefined,
    icon: typeof data.icon === 'string' ? data.icon : undefined,
    quality: typeof data.quality === 'number' ? data.quality : undefined,
    tooltipLines,
    mapZoneId: typeof data.map?.zone === 'number' ? data.map.zone : undefined,
    mapCoords: extractFirstCoords(data.map),
  };
}

function pickBestCandidate(
  candidates: any[],
  cleanName: string,
  type: 'spell' | 'item'
): any | null {
  if (candidates.length === 0) return null;
  const lower = cleanName.toLowerCase();
  const exact = candidates.filter(
    (c) => String(c?.name || '').trim().toLowerCase() === lower
  );
  const pool = exact.length > 0 ? exact : candidates;

  const scoreCandidate = (c: any): number => {
    let score = 0;
    if (!isSeasonalVariant(c)) score += 20;
    if (
      typeof c?.icon === 'string' &&
      c.icon.trim().length > 0 &&
      c.icon.toLowerCase() !== 'inv_misc_questionmark'
    ) {
      score += 10;
    }
    if (type === 'spell') {
      const crumbs: string[] = Array.isArray(c?.pinBreadcrumb)
        ? c.pinBreadcrumb.map((s: any) => String(s).toLowerCase())
        : [];
      if (crumbs.includes('npc abilities')) score -= 15;
      if (crumbs.includes('abilities') || crumbs.includes('talents')) score += 8;
    }
    if (typeof c?.popularity === 'number') {
      score -= Math.min(c.popularity, 10) * 0.2;
    }
    return score;
  };

  return [...pool].sort((a, b) => scoreCandidate(b) - scoreCandidate(a))[0];
}

export async function resolveClassicEntity(
  type: 'spell' | 'item',
  rawName: string
): Promise<ResolvedClassicEntity | null> {
  const cleanName = rawName.replace(/\s*\(rank\s*\d+\)/i, '').trim();
  if (!cleanName) return null;

  await hydrateEntityCache();

  const key = entityCacheKey(type, cleanName);
  const cached = RESOLVED_ENTITY_MEM.get(key);
  if (cached) return cached;

  const inflight = RESOLVED_ENTITY_INFLIGHT.get(key);
  if (inflight) return inflight;

  const task = (async (): Promise<ResolvedClassicEntity | null> => {
    try {
      const targetType = type === 'spell' ? 6 : 3;
      // Primary: Official live WoW: Forever database (includes Classic+ items, spells, and reworked talents)
      const foreverSuggestions = await fetchSuggestions(cleanName, 'forever');
      let candidates = foreverSuggestions.filter((r) => Number(r?.type) === targetType);

      // Fallback 1: Classic Era suggestions if Forever suggestions had no match
      if (candidates.length === 0) {
        const classicSuggestions = await fetchSuggestions(cleanName, 'classic');
        candidates = classicSuggestions.filter((r) => Number(r?.type) === targetType);
      }

      // Fallback 2: Classic HTML search Listview
      if (candidates.length === 0) {
        const html = await fetchTextSafe(
          `https://www.wowhead.com/classic/search?q=${encodeURIComponent(cleanName)}`
        );
        if (html) {
          const parsed = extractListviewsFromHtml(html);
          candidates = type === 'spell' ? parsed.spells : parsed.items;
        }
      }

      // Fallback 3: TBC suggestions for legacy spell aliases
      if (candidates.length === 0) {
        const tbcSuggestions = await fetchSuggestions(cleanName, 'tbc');
        candidates = tbcSuggestions.filter((r) => Number(r?.type) === targetType);
      }

      const chosen = pickBestCandidate(candidates, cleanName, type);
      if (!chosen?.id) return null;

      const idStr = String(chosen.id);
      const sugIcon = cleanIconSlug(chosen.icon);
      const hasValidSugIcon = sugIcon !== 'inv_misc_questionmark';
      const hasSugQuality = type === 'spell' || chosen.quality !== undefined;

      // Avoid a redundant second network round-trip when suggestions-template already gave us
      // the verified numeric ID, icon slug, and (for items) quality tier.
      const tip =
        hasValidSugIcon && hasSugQuality ? null : await fetchTooltipPayload(type, idStr);
      const iconSlug = cleanIconSlug(tip?.icon || chosen.icon);
      const resolvedName = String(tip?.name || chosen.name || cleanName).trim();
      const quality =
        type === 'item'
          ? normalizeQualityName(tip?.quality ?? chosen.quality ?? 1)
          : undefined;

      const resolved: ResolvedClassicEntity = {
        type,
        id: idStr,
        name: resolvedName,
        icon: iconSlug,
        quality,
        tooltip: tip?.tooltipLines?.length ? tip.tooltipLines.join('\n') : undefined,
      };

      saveEntityToCache(resolved, cleanName);
      return resolved;
    } catch {
      return null;
    } finally {
      RESOLVED_ENTITY_INFLIGHT.delete(key);
    }
  })();

  RESOLVED_ENTITY_INFLIGHT.set(key, task);
  return task;
}

async function fetchClassicSpellRanks(
  cleanName: string
): Promise<
  { id: number; name: string; rankNum: number; reqLevel: number; chrclass?: number; icon?: string }[]
> {
  const key = cleanName.toLowerCase();
  const cached = SPELL_RANKS_MEM.get(key);
  if (cached) return cached;

  const inflight = SPELL_RANKS_INFLIGHT.get(key);
  if (inflight) return inflight;

  const task = (async () => {
    try {
      const html = await fetchTextSafe(
        `https://www.wowhead.com/classic/search?q=${encodeURIComponent(cleanName)}`
      );
      if (!html) return [];
      const parsed = extractListviewsFromHtml(html);
      const rawPool =
        parsed.abilities.length > 0
          ? parsed.abilities
          : parsed.talents.length > 0
            ? parsed.talents
            : parsed.spells;

      const lower = cleanName.toLowerCase();
      const exactRows = rawPool.filter(
        (r) => String(r?.name || '').trim().toLowerCase() === lower && Number(r?.id) > 0
      );
      if (exactRows.length === 0) return [];

      // Exclude SoD-only rune duplicates (id >= 400000) when classic entries exist
      const classicOnly = exactRows.filter((r) => Number(r.id) < 400000);
      const source = classicOnly.length > 0 ? classicOnly : exactRows;

      const mapped = source.map((r) => {
        const rankMatch = String(r.rank || '').match(/rank\s*(\d+)/i);
        const rankNum = rankMatch ? Number(rankMatch[1]) : 0;
        const reqLevel = typeof r.level === 'number' && Number.isFinite(r.level) ? r.level : 0;
        return {
          id: Number(r.id),
          name: String(r.name || cleanName).trim(),
          rankNum,
          reqLevel,
          chrclass: typeof r.chrclass === 'number' ? r.chrclass : undefined,
          icon: typeof r.icon === 'string' ? r.icon : undefined,
        };
      });

      mapped.sort((a, b) => a.rankNum - b.rankNum || a.reqLevel - b.reqLevel || a.id - b.id);
      SPELL_RANKS_MEM.set(key, mapped);
      return mapped;
    } catch {
      return [];
    } finally {
      SPELL_RANKS_INFLIGHT.delete(key);
    }
  })();

  SPELL_RANKS_INFLIGHT.set(key, task);
  return task;
}

export async function resolveSpellRankForLevel(
  rawName: string,
  levelStr?: string,
  charClass?: string
): Promise<ResolvedSpellRankMatch | null> {
  const explicitMatch = rawName.match(/\(rank\s*(\d+)\)/i);
  const explicitRank = explicitMatch ? Number(explicitMatch[1]) : null;
  const cleanName = rawName.replace(/\s*\(rank\s*\d+\)/i, '').trim();
  if (!cleanName) return null;

  const allRanks = await fetchClassicSpellRanks(cleanName);
  if (allRanks.length === 0) return null;

  const classMask = charClass ? CLASS_BITMASKS[charClass.trim().toLowerCase()] : undefined;
  const classMatched = classMask
    ? allRanks.filter((r) => r.chrclass && (r.chrclass & classMask) !== 0)
    : [];
  const pool = classMatched.length > 0 ? classMatched : allRanks;

  const rankedPool = pool.filter((r) => r.rankNum > 0);
  const candidates = rankedPool.length > 0 ? rankedPool : pool;
  const maxRank = rankedPool.length > 0 ? Math.max(...rankedPool.map((r) => r.rankNum)) : undefined;

  const parsedLevel = parseInt(levelStr || '', 10);
  const hasLevel = Number.isFinite(parsedLevel) && parsedLevel > 0;

  let chosen = candidates[candidates.length - 1];
  let rankLabel: string | undefined;

  if (explicitRank && rankedPool.length > 0) {
    const exact = rankedPool.find((r) => r.rankNum === explicitRank);
    if (exact) {
      chosen = exact;
      rankLabel = `Rank ${exact.rankNum}${maxRank ? `/${maxRank}` : ''}${
        exact.reqLevel > 0 ? ` (Req. Lv.${exact.reqLevel})` : ''
      }`;
    }
  } else if (hasLevel && candidates.length > 0) {
    const obtainable = candidates.filter((r) => r.reqLevel <= parsedLevel);
    if (obtainable.length > 0) {
      chosen = obtainable[obtainable.length - 1];
      if (chosen.rankNum > 0 && maxRank && maxRank > 1) {
        rankLabel =
          chosen.rankNum === maxRank
            ? `Rank ${chosen.rankNum}/${maxRank} (Max Rank)`
            : `Rank ${chosen.rankNum}/${maxRank} • Max for Lv.${parsedLevel}${
                chosen.reqLevel > 0 ? ` (Lv.${chosen.reqLevel})` : ''
              }`;
      } else if (chosen.reqLevel > 0) {
        rankLabel = `Requires Lv.${chosen.reqLevel}`;
      }
    } else {
      chosen = candidates[0];
      if (chosen.rankNum > 0 && maxRank) {
        rankLabel = `Rank ${chosen.rankNum}/${maxRank} (Unlocks at Lv.${chosen.reqLevel})`;
      } else if (chosen.reqLevel > 0) {
        rankLabel = `Unlocks at Lv.${chosen.reqLevel}`;
      }
    }
  } else if (chosen.rankNum > 0 && maxRank && maxRank > 1) {
    rankLabel = `Rank ${chosen.rankNum}/${maxRank} (Max Rank)`;
  }

  return {
    id: String(chosen.id),
    name: chosen.name,
    rankNum: chosen.rankNum > 0 ? chosen.rankNum : undefined,
    maxRank,
    reqLevel: chosen.reqLevel > 0 ? chosen.reqLevel : undefined,
    rankLabel,
    icon: chosen.icon ? cleanIconSlug(chosen.icon) : undefined,
  };
}

export async function prefetchEntitiesInText(text: string): Promise<void> {
  if (!text) return;
  await hydrateEntityCache();

  const matches = text.matchAll(/\[\[(spell|item):([^\]]+)\]\]/g);
  const queue: { type: 'spell' | 'item'; name: string }[] = [];
  const seen = new Set<string>();

  for (const m of matches) {
    const type = m[1] as 'spell' | 'item';
    const parts = m[2].split('|').map((s) => s.trim());
    let name = parts[0] || '';
    if (parts.length >= 3) {
      name = parts[2] || parts[0] || '';
    } else if (parts.length === 2 && /^\d+$/.test(parts[0])) {
      name = parts[1] || '';
    }
    const clean = name.trim();
    if (!clean) continue;
    const key = entityCacheKey(type, clean);
    if (seen.has(key) || RESOLVED_ENTITY_MEM.has(key)) continue;
    seen.add(key);
    queue.push({ type, name: clean });
  }

  if (queue.length === 0) return;

  let index = 0;
  const workerCount = Math.min(PREFETCH_CONCURRENCY, queue.length);
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (index < queue.length) {
        const current = queue[index++];
        await resolveClassicEntity(current.type, current.name).catch(() => null);
      }
    })
  );
}

export async function searchClassicDatabase(
  rawQuery: string,
  faction?: string
): Promise<ClassicDbSearchResult> {
  const query = rawQuery.trim();
  const factionFilter = normalizeFactionFilter(faction);
  if (!query) {
    return {
      query: '',
      factionFilter,
      quests: [],
      npcs: [],
      items: [],
      spells: [],
      source: 'wowhead-classic',
      note: 'Empty query.',
    };
  }

  await hydrateEntityCache();

  const [foreverSuggestions, searchHtml] = await Promise.all([
    fetchSuggestions(query, 'forever'),
    fetchTextSafe(`https://www.wowhead.com/classic/search?q=${encodeURIComponent(query)}`),
  ]);
  const suggestions =
    foreverSuggestions.length > 0 ? foreverSuggestions : await fetchSuggestions(query, 'classic');

  const listviews = searchHtml
    ? extractListviewsFromHtml(searchHtml)
    : { quests: [], npcs: [], items: [], spells: [] };

  // If query matches a Zone or Dungeon (type 7), fetch its Classic zone page for quest lists
  const zoneHit = suggestions.find(
    (s) =>
      Number(s?.type) === 7 &&
      !isSeasonalVariant(s) &&
      (String(s?.name || '').toLowerCase() === query.toLowerCase() ||
        String(s?.name || '').toLowerCase().includes(query.toLowerCase()) ||
        query.toLowerCase().includes(String(s?.name || '').toLowerCase()))
  );

  let zoneListviews = {
    quests: [] as any[],
    npcs: [] as any[],
    items: [] as any[],
    spells: [] as any[],
  };
  if (zoneHit?.id && Number(zoneHit.id) < 10000) {
    const zoneHtml = await fetchTextSafe(`https://www.wowhead.com/classic/zone=${zoneHit.id}`);
    if (zoneHtml) {
      zoneListviews = extractListviewsFromHtml(zoneHtml);
    }
  }

  // Merge quests — prioritize live WoW: Forever suggestions FIRST (including new Forever quests),
  // then Classic zone/search listviews (excluding SoD 70k+ entries from Classic HTML)
  const questMap = new Map<number, any>();
  for (const s of foreverSuggestions) {
    if (Number(s?.type) === 5) {
      const id = Number(s?.id);
      if (Number.isFinite(id) && id > 0 && !questMap.has(id)) {
        questMap.set(id, s);
      }
    }
  }
  for (const q of [...zoneListviews.quests, ...listviews.quests]) {
    const id = Number(q?.id);
    if (Number.isFinite(id) && id > 0 && id < 70000 && !questMap.has(id)) {
      questMap.set(id, q);
    }
  }

  // Merge NPCs — live WoW: Forever suggestions first
  const npcMap = new Map<number, any>();
  for (const s of foreverSuggestions) {
    if (Number(s?.type) === 1) {
      const id = Number(s?.id);
      if (Number.isFinite(id) && id > 0 && !npcMap.has(id)) npcMap.set(id, s);
    }
  }
  for (const n of [...listviews.npcs, ...zoneListviews.npcs]) {
    const id = Number(n?.id);
    if (Number.isFinite(id) && id > 0 && !npcMap.has(id)) npcMap.set(id, n);
  }

  // Merge Items — live WoW: Forever suggestions FIRST (keeps custom 240k+ Forever items!)
  const itemMap = new Map<number, any>();
  for (const s of foreverSuggestions) {
    if (Number(s?.type) === 3) {
      const id = Number(s?.id);
      if (Number.isFinite(id) && id > 0 && !itemMap.has(id)) itemMap.set(id, s);
    }
  }
  for (const it of [...listviews.items, ...zoneListviews.items]) {
    const id = Number(it?.id);
    if (Number.isFinite(id) && id > 0 && id < 200000 && !itemMap.has(id)) itemMap.set(id, it);
  }

  // Merge Spells — live WoW: Forever suggestions FIRST
  const spellMap = new Map<number, any>();
  for (const s of foreverSuggestions) {
    if (Number(s?.type) === 6) {
      const id = Number(s?.id);
      if (Number.isFinite(id) && id > 0 && !spellMap.has(id)) spellMap.set(id, s);
    }
  }
  for (const sp of listviews.spells) {
    const id = Number(sp?.id);
    if (Number.isFinite(id) && id > 0 && !spellMap.has(id)) spellMap.set(id, sp);
  }

  // Pre-filter quests by faction side before fetching detailed tooltips
  const preFilteredQuests = Array.from(questMap.values())
    .filter((q) => {
      const side = sideNumberToLabel(typeof q.side === 'number' ? q.side : undefined);
      return matchesFactionFilter(side, factionFilter);
    })
    .slice(0, 8);

  // Enrich top 8 faction-filtered quests with tooltips, Start/End NPCs, and Start NPC zone/coords
  const enrichedQuests: ClassicQuestEntry[] = await Promise.all(
    preFilteredQuests.map(async (q) => {
      const id = Number(q.id);
      const [tip, questHtml] = await Promise.all([
        fetchTooltipPayload('quest', id),
        fetchTextSafe(`https://www.wowhead.com/classic/quest=${id}`, 5000),
      ]);
      const facts = questHtml ? parseQuestPageQuickFacts(questHtml) : {};

      let startZone: string | undefined;
      let startCoords: string | undefined;
      if (facts.startNpcId) {
        const npcTip = await fetchTooltipPayload('npc', facts.startNpcId);
        const mappedZone = resolveZoneName(npcTip?.mapZoneId);
        const fallbackLine = npcTip?.tooltipLines?.find(
          (line) =>
            line !== facts.startNpc &&
            !line.toLowerCase().startsWith('level ') &&
            !line.toLowerCase().includes('react:') &&
            line.length < 40
        );
        startZone = mappedZone || fallbackLine;
        startCoords = npcTip?.mapCoords;
      }

      const side =
        facts.side || sideNumberToLabel(typeof q.side === 'number' ? q.side : undefined);
      const zone =
        resolveZoneName(typeof q.category === 'number' ? q.category : undefined) || facts.zone;
      const summaryLines = (tip?.tooltipLines || []).slice(0, 6);

      return {
        id,
        name: String(tip?.name || q.name || `Quest #${id}`).trim(),
        side,
        level: typeof q.level === 'number' ? q.level : facts.level,
        reqLevel: typeof q.reqlevel === 'number' ? q.reqlevel : facts.reqLevel,
        zone,
        startNpc: facts.startNpc,
        startZone,
        startCoords,
        endNpc: facts.endNpc,
        tooltipSummary: summaryLines.length > 0 ? summaryLines.join(' | ') : undefined,
        url: `https://www.wowhead.com/forever/quest=${id}`,
      };
    })
  );

  const quests = enrichedQuests.filter((q) => matchesFactionFilter(q.side, factionFilter));

  // Enrich top 4 NPCs
  const npcs: ClassicNpcEntry[] = await Promise.all(
    Array.from(npcMap.values())
      .slice(0, 4)
      .map(async (n) => {
        const id = Number(n.id);
        const tip = await fetchTooltipPayload('npc', id);
        const locIds: number[] = Array.isArray(n.location) ? n.location : [];
        const zone =
          resolveZoneName(tip?.mapZoneId) ||
          locIds.map((z) => resolveZoneName(Number(z))).find(Boolean);
        const level =
          n.minlevel && n.maxlevel
            ? n.minlevel === n.maxlevel
              ? String(n.minlevel)
              : `${n.minlevel}-${n.maxlevel}`
            : undefined;
        return {
          id,
          name: String(tip?.name || n.name || `NPC #${id}`).trim(),
          zone,
          coords: tip?.mapCoords,
          level,
          tooltipSummary: tip?.tooltipLines?.length
            ? tip.tooltipLines.slice(0, 4).join(' | ')
            : undefined,
          url: `https://www.wowhead.com/forever/npc=${id}`,
        };
      })
  );

  // Enrich top 5 items and seed entity cache
  const items: ClassicItemEntry[] = await Promise.all(
    Array.from(itemMap.values())
      .slice(0, 5)
      .map(async (it) => {
        const id = Number(it.id);
        const tip = await fetchTooltipPayload('item', id);
        const name = String(tip?.name || it.name || `Item #${id}`).trim();
        const icon = cleanIconSlug(tip?.icon || it.icon);
        const quality = normalizeQualityName(tip?.quality ?? it.quality ?? 1);
        saveEntityToCache({
          type: 'item',
          id: String(id),
          name,
          icon,
          quality,
          tooltip: tip?.tooltipLines?.length ? tip.tooltipLines.join('\n') : undefined,
        });
        return {
          id,
          name,
          icon,
          quality,
          level: typeof it.level === 'number' ? it.level : undefined,
          tooltipSummary: tip?.tooltipLines?.length
            ? tip.tooltipLines.slice(0, 5).join(' | ')
            : undefined,
          url: `https://www.wowhead.com/forever/item=${id}`,
        };
      })
  );

  // Enrich top 4 spells and seed entity cache
  const spells: ClassicSpellEntry[] = await Promise.all(
    Array.from(spellMap.values())
      .slice(0, 4)
      .map(async (sp) => {
        const id = Number(sp.id);
        const tip = await fetchTooltipPayload('spell', id);
        const name = String(tip?.name || sp.name || `Spell #${id}`).trim();
        const icon = cleanIconSlug(tip?.icon || sp.icon);
        saveEntityToCache({
          type: 'spell',
          id: String(id),
          name,
          icon,
          tooltip: tip?.tooltipLines?.length ? tip.tooltipLines.join('\n') : undefined,
        });
        return {
          id,
          name,
          icon,
          tooltipSummary: tip?.tooltipLines?.length
            ? tip.tooltipLines.slice(0, 4).join(' | ')
            : undefined,
          url: `https://www.wowhead.com/forever/spell=${id}`,
        };
      })
  );

  const totalHits = quests.length + npcs.length + items.length + spells.length;
  return {
    query,
    factionFilter,
    matchedZone: zoneHit?.name ? String(zoneHit.name) : undefined,
    quests,
    npcs,
    items,
    spells,
    source: 'wowhead-forever',
    note:
      totalHits === 0
        ? 'No live WoW: Forever DB results returned (do NOT invent or guess entities).'
        : undefined,
  };
}

export function fetchEntityTooltip(
  kind: 'spell' | 'item',
  rawName: string,
  levelStr: string
): Promise<ResolvedTooltip> {
  const cleanName = rawName.replace(/\s*\(rank\s*\d+\)/i, '').trim();
  const cacheKey = `${kind}:${cleanName.toLowerCase()}:${levelStr || 'max'}`;
  const existing = TOOLTIP_CACHE.get(cacheKey);
  if (existing) return existing;

  const promise = (async (): Promise<ResolvedTooltip> => {
    const rankInfo = kind === 'spell' ? resolveSpellRank(cleanName, levelStr) : null;
    const rankLabel = rankInfo
      ? rankInfo.isMaxForLevel
        ? `Rank ${rankInfo.rank}/${rankInfo.maxRank} (Max for Lv.${levelStr})`
        : `Rank ${rankInfo.rank} (Max Rank)`
      : undefined;

    try {
      const results = await fetchSuggestions(cleanName);
      const targetType = kind === 'spell' ? 6 : 3;

      const exactMatches = results.filter(
        (r) =>
          Number(r?.type) === targetType &&
          String(r?.name || '').toLowerCase() === cleanName.toLowerCase()
      );
      const candidates =
        exactMatches.length > 0
          ? exactMatches
          : results.filter((r) => Number(r?.type) === targetType);

      if (candidates.length > 0) {
        let chosen = candidates[0];
        if (kind === 'spell' && candidates.length > 1) {
          const sorted = [...candidates].sort((a, b) => Number(a.id) - Number(b.id));
          const idx = rankInfo ? Math.min(rankInfo.rank - 1, sorted.length - 1) : sorted.length - 1;
          chosen = sorted[Math.max(0, idx)];
        }

        const tip = await fetchTooltipPayload(kind, chosen.id);
        const iconName = cleanIconSlug(tip?.icon || chosen?.icon);
        const iconUrl =
          iconName && iconName !== 'inv_misc_questionmark'
            ? `https://wow.zamimg.com/images/wow/icons/medium/${iconName}.jpg`
            : null;
        const lines = tip?.tooltipLines || [];
        const filteredLines = lines.filter((l) => l.toLowerCase() !== cleanName.toLowerCase());

        return {
          kind,
          name: String(tip?.name || cleanName),
          rankLabel,
          iconUrl,
          qualityColor:
            kind === 'spell'
              ? '#f5b041'
              : QUALITY_COLORS[Number(tip?.quality ?? chosen?.quality ?? 1)] || '#ffffff',
          metaLine: rankLabel || (kind === 'item' ? 'Classic Item' : 'Classic Spell'),
          bodyLines:
            filteredLines.length > 0
              ? filteredLines.slice(0, 10)
              : ['Verified Classic database entry.'],
        };
      }
    } catch {}

    return {
      kind,
      name: cleanName,
      rankLabel,
      iconUrl: null,
      qualityColor: '#f5b041',
      metaLine: rankLabel || (kind === 'spell' ? 'WoW: Forever Spell' : 'WoW: Forever Item'),
      bodyLines: ['Live Wowhead tooltip unavailable offline.'],
    };
  })();

  TOOLTIP_CACHE.set(cacheKey, promise);
  return promise;
}

export async function batchLookupForeverEntities(opts: {
  type?: 'item' | 'spell' | 'quest';
  queries: (string | number)[];
  includeStartedQuest?: boolean;
}): Promise<
  {
    query: string;
    id?: number;
    name?: string;
    quality?: string;
    tooltipLines: string[];
    startedQuestSummary?: string;
    found: boolean;
  }[]
> {
  const kind = opts.type || 'item';
  const targetTypeNum = kind === 'spell' ? 6 : kind === 'quest' ? 5 : 3;
  const list = (opts.queries || []).slice(0, 25);
  const results = new Array(list.length);

  let cursor = 0;
  const concurrency = Math.min(6, list.length || 1);
  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      while (cursor < list.length) {
        const idx = cursor++;
        const raw = list[idx];
        const qStr = String(raw ?? '').trim();
        if (!qStr) {
          results[idx] = { query: '', tooltipLines: [], found: false };
          continue;
        }
        try {
          let entityId: number | undefined;
          let sugQuestId: number | undefined;
          if (/^\d+$/.test(qStr)) {
            entityId = Number(qStr);
          } else {
            const sugs = await fetchSuggestions(qStr, 'forever');
            const lower = qStr.toLowerCase();
            const matched =
              sugs.find((s) => Number(s?.type) === targetTypeNum && String(s?.name || '').toLowerCase() === lower) ||
              sugs.find((s) => Number(s?.type) === targetTypeNum);
            if (matched?.id) entityId = Number(matched.id);
            if (opts.includeStartedQuest && kind === 'item') {
              const qHit =
                sugs.find((s) => Number(s?.type) === 5 && String(s?.name || '').toLowerCase() === lower) ||
                sugs.find((s) => Number(s?.type) === 5);
              if (qHit?.id) sugQuestId = Number(qHit.id);
            }
          }

          if (!entityId) {
            results[idx] = { query: qStr, tooltipLines: [], found: false };
            continue;
          }

          const tip = await fetchTooltipPayload(kind, entityId);
          const lines = tip?.tooltipLines || [];
          let startedQuestSummary: string | undefined;

          if (opts.includeStartedQuest && kind === 'item') {
            const beginsQuest = lines.some((l) => /begins a quest/i.test(l));
            if (beginsQuest) {
              let qId = sugQuestId;
              if (!qId && tip?.name) {
                const qSugs = await fetchSuggestions(tip.name, 'forever');
                const qHit =
                  qSugs.find((s) => Number(s?.type) === 5 && String(s?.name || '').toLowerCase() === tip.name!.toLowerCase()) ||
                  qSugs.find((s) => Number(s?.type) === 5);
                if (qHit?.id) qId = Number(qHit.id);
              }
              if (qId) {
                const qTip = await fetchTooltipPayload('quest', qId);
                if (qTip?.tooltipLines?.length) {
                  startedQuestSummary = qTip.tooltipLines.join(' | ');
                }
              }
            }
          }

          results[idx] = {
            query: qStr,
            id: entityId,
            name: tip?.name || qStr,
            ...(kind === 'item' && tip?.quality !== undefined
              ? { quality: normalizeQualityName(tip.quality) }
              : {}),
            tooltipLines: lines.slice(0, 14),
            ...(startedQuestSummary ? { startedQuestSummary } : {}),
            found: lines.length > 0 || Boolean(tip?.name),
          };
        } catch {
          results[idx] = { query: qStr, tooltipLines: [], found: false };
        }
      }
    })
  );

  return results;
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
