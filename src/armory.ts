import AsyncStorage from '@react-native-async-storage/async-storage';
import { CharacterMemory, CharacterProfile, TalentTree } from './types';

const CLASS_TALENT_LAYOUT_MEM = new Map<string, TalentTree[]>();

function normTalentKey(s: string): string {
  return s.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

export async function fetchClassTalentLayout(charClass: string): Promise<TalentTree[]> {
  const slug = charClass.trim().toLowerCase().replace(/[^a-z]/g, '');
  if (!slug) return [];
  const cached = CLASS_TALENT_LAYOUT_MEM.get(slug);
  if (cached) return cached;

  const base = getArmoryProxyUrl();
  if (!base) return [];

  try {
    const res = await fetch(`${base}/talents?class=${encodeURIComponent(slug)}`, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return [];
    const data = await res.json();
    const trees: TalentTree[] = Array.isArray(data?.talentTrees) ? data.talentTrees : [];
    if (trees.length > 0) {
      CLASS_TALENT_LAYOUT_MEM.set(slug, trees);
    }
    return trees;
  } catch {
    return [];
  }
}

export function maxTalentPointsForLevel(level?: number): number {
  if (!level || !Number.isFinite(level) || level < 10) return 0;
  return Math.min(51, Math.max(0, Math.floor(level) - 9));
}

export function mergePlannedTalentTrees(
  baseTrees: TalentTree[],
  currentProfileTrees: TalentTree[] | undefined,
  allocations: { name: string; rank: number; tree?: string }[],
  mode: 'plan' | 'respec',
  targetLevel?: number
): {
  trees: TalentTree[];
  split: string;
  currentSpentPoints: number;
  pointsAdded: number;
  totalPlannedPoints: number;
  maxPointsForTargetLevel?: number;
  verifiedCurrentTalents: string[];
  verifiedPlannedAdditions: string[];
  clampedOverflow: boolean;
} {
  const currentMap = new Map<string, number>();
  if (mode === 'plan' && currentProfileTrees) {
    for (const tr of currentProfileTrees) {
      for (const node of tr.talents) {
        if (node.rank > 0) {
          currentMap.set(`${normTalentKey(tr.name)}:${normTalentKey(node.name)}`, node.rank);
          currentMap.set(`*:${normTalentKey(node.name)}`, node.rank);
        }
      }
    }
  }

  // Initialize mutable working state from baseTrees + current synced ranks
  const workingTrees = baseTrees.map((tr) => {
    const tn = normTalentKey(tr.name);
    let currentPts = 0;
    const talents = tr.talents.map((node) => {
      const nk = normTalentKey(node.name);
      const maxR = node.maxRank || 5;
      const currentRank =
        mode === 'plan'
          ? Math.min(maxR, currentMap.get(`${tn}:${nk}`) ?? currentMap.get(`*:${nk}`) ?? 0)
          : 0;
      currentPts += currentRank;
      return {
        ...node,
        rank: currentRank,
        plannedRank: currentRank,
      };
    });
    return {
      ...tr,
      points: currentPts,
      plannedPoints: currentPts,
      talents,
    };
  });

  const currentSpentPoints = workingTrees.reduce((sum, t) => sum + t.points, 0);
  const maxPointsForTargetLevel =
    targetLevel && targetLevel >= 10 ? maxTalentPointsForLevel(targetLevel) : undefined;
  let budgetRemaining =
    maxPointsForTargetLevel !== undefined
      ? Math.max(0, maxPointsForTargetLevel - currentSpentPoints)
      : 51 - currentSpentPoints;
  let clampedOverflow = false;

  // Helper to locate a node inside workingTrees
  const findTarget = (name: string, treeHint?: string) => {
    const nk = normTalentKey(name);
    const th = treeHint ? normTalentKey(treeHint) : '';
    if (th) {
      const tr = workingTrees.find((t) => normTalentKey(t.name) === th || normTalentKey(t.name).startsWith(th));
      const found = tr?.talents.find((n) => normTalentKey(n.name) === nk);
      if (tr && found) return { tr, node: found };
    }
    for (const tr of workingTrees) {
      const found = tr.talents.find((n) => normTalentKey(n.name) === nk);
      if (found) return { tr, node: found };
    }
    return null;
  };

  // Sort requested allocations so lower rows (tier prerequisites) are applied before deeper rows
  const resolvedRequests = allocations
    .filter((a) => a && typeof a.name === 'string' && a.name.trim())
    .map((a, idx) => {
      const match = findTarget(a.name, a.tree);
      return {
        idx,
        reqRank: Math.max(0, Math.round(Number(a.rank || 0))),
        match,
      };
    })
    .filter((r): r is { idx: number; reqRank: number; match: NonNullable<ReturnType<typeof findTarget>> } => Boolean(r.match));

  // Multiple passes ensure prerequisite & tier unlocks resolve cleanly
  const ordered = [...resolvedRequests].sort(
    (a, b) => (a.match.node.row || 1) - (b.match.node.row || 1) || a.idx - b.idx
  );

  for (let pass = 0; pass < 3; pass++) {
    let progress = false;
    for (const req of ordered) {
      const { tr, node } = req.match;
      const maxR = node.maxRank || 5;
      const desired = Math.min(maxR, req.reqRank);
      const currentPlanned = node.plannedRank ?? node.rank;
      if (desired <= currentPlanned) continue;

      // Tier requirement: row N requires (N - 1) * 5 points already spent in this tree
      const rowNum = node.row || 1;
      const reqTreePoints = (rowNum - 1) * 5;
      if ((tr.plannedPoints ?? 0) < reqTreePoints) continue;

      // Prerequisite node check
      if (node.prerequisite) {
        const parent = tr.talents.find((p) => p.nodeKey === node.prerequisite);
        if (parent && (parent.plannedRank ?? parent.rank) < (parent.maxRank || 1)) {
          continue;
        }
      }

      const needed = desired - currentPlanned;
      if (budgetRemaining <= 0) {
        clampedOverflow = true;
        continue;
      }
      const grant = Math.min(needed, budgetRemaining);
      if (grant < needed) clampedOverflow = true;

      node.plannedRank = currentPlanned + grant;
      tr.plannedPoints = (tr.plannedPoints ?? 0) + grant;
      budgetRemaining -= grant;
      progress = true;
    }
    if (!progress) break;
  }

  // Recompute descriptions and verified summaries
  const verifiedCurrentTalents: string[] = [];
  const verifiedPlannedAdditions: string[] = [];
  let totalPlannedPoints = 0;

  const trees: TalentTree[] = workingTrees.map((tr) => {
    let plannedPts = 0;
    const talents = tr.talents.map((node) => {
      const maxR = node.maxRank || 5;
      const currentRank = node.rank || 0;
      const plannedRank = node.plannedRank ?? currentRank;
      plannedPts += plannedRank;

      if (currentRank > 0) {
        verifiedCurrentTalents.push(`${tr.name}: ${node.name} (${currentRank}/${maxR})`);
      }
      if (plannedRank > currentRank) {
        verifiedPlannedAdditions.push(
          `${tr.name}: ${node.name} ${currentRank} -> ${plannedRank}/${maxR} (+${plannedRank - currentRank})`
        );
      }

      const displayRank = Math.max(1, plannedRank || currentRank);
      const rankDesc =
        node.ranks?.find((r) => r.rank === displayRank)?.text ||
        node.description ||
        node.ranks?.[0]?.text;
      const nextRankDesc =
        displayRank < maxR
          ? node.ranks?.find((r) => r.rank === displayRank + 1)?.text
          : undefined;

      return {
        ...node,
        rank: currentRank,
        plannedRank,
        description: rankDesc,
        nextRankDescription: nextRankDesc,
      };
    });
    totalPlannedPoints += plannedPts;
    return {
      ...tr,
      plannedPoints: plannedPts,
      talents,
    };
  });

  const split = trees.map((t) => t.plannedPoints ?? t.points).join('/');
  return {
    trees,
    split,
    currentSpentPoints,
    pointsAdded: Math.max(0, totalPlannedPoints - currentSpentPoints),
    totalPlannedPoints,
    maxPointsForTargetLevel,
    verifiedCurrentTalents,
    verifiedPlannedAdditions,
    clampedOverflow,
  };
}

const ARMORY_PROFILE_CACHE_KEY = 'wow_forever_character_profile_v1';
export const ARMORY_STALE_MS = 15 * 60 * 1000;

// Developer-configured single shared Cloudflare Worker proxy URL for all app users.
export const DEFAULT_ARMORY_PROXY_URL =
  (process.env.EXPO_PUBLIC_ARMORY_PROXY_URL || 'https://wow-forever-armory-proxy.chromewolf.workers.dev').trim();

export function getArmoryProxyUrl(): string {
  return DEFAULT_ARMORY_PROXY_URL.replace(/\/+$/, '');
}

export const FOREVER_REGIONS = ['US', 'EU', 'KR', 'TW'] as const;
export const FOREVER_RULESETS = ['Normal', 'PvP', 'RP', 'RP-PvP', 'Hardcore'] as const;

export function buildCharacterSlug(fullName: string): string {
  return fullName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s'-]/g, '')
    .replace(/'/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

export async function loadCachedCharacterProfile(): Promise<CharacterProfile | null> {
  try {
    const raw = await AsyncStorage.getItem(ARMORY_PROFILE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CharacterProfile;
    if (parsed && parsed.slug && parsed.fullName) {
      return parsed;
    }
  } catch {}
  return null;
}

export async function saveCachedCharacterProfile(profile: CharacterProfile | null): Promise<void> {
  try {
    if (!profile) {
      await AsyncStorage.removeItem(ARMORY_PROFILE_CACHE_KEY);
    } else {
      await AsyncStorage.setItem(ARMORY_PROFILE_CACHE_KEY, JSON.stringify(profile));
    }
  } catch {}
}

export function isProfileStale(
  profile: CharacterProfile | null,
  maxAgeMs = ARMORY_STALE_MS
): boolean {
  if (!profile || !profile.fetchedAt) return true;
  return Date.now() - profile.fetchedAt > maxAgeMs;
}

export async function fetchCharacterProfile(
  region: string,
  fullName: string,
  options?: { ruleset?: string; forceRefresh?: boolean }
): Promise<CharacterProfile> {
  const base = getArmoryProxyUrl();
  if (!base) {
    throw new Error(
      'WoW: Forever Armory sync is not yet connected to a backend Worker. Deploy cloudflare-worker and set DEFAULT_ARMORY_PROXY_URL in src/armory.ts.'
    );
  }

  const slug = buildCharacterSlug(fullName);
  if (!slug || !slug.includes('-')) {
    throw new Error('Enter your full WoW: Forever character name (First and Last, e.g. "Tamsin Oakhollow").');
  }

  const normRegion = (region || 'US').trim().toLowerCase();
  const params = new URLSearchParams({
    region: normRegion,
    slug,
  });
  if (options?.ruleset?.trim()) {
    params.set('ruleset', options.ruleset.trim());
  }
  if (options?.forceRefresh) {
    params.set('refresh', '1');
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 12000) : null;

  try {
    const res = await fetch(`${base}/character?${params.toString()}`, {
      headers,
      ...(controller ? { signal: controller.signal } : {}),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error || `Armory sync failed (HTTP ${res.status}).`);
    }
    const profile: CharacterProfile = {
      slug: String(data.slug || slug),
      name: String(data.name || fullName.split(/\s+/)[0] || fullName),
      surname: typeof data.surname === 'string' ? data.surname : undefined,
      fullName: String(data.fullName || fullName.trim()),
      region: String(data.region || normRegion.toUpperCase()),
      ruleset: typeof data.ruleset === 'string' ? data.ruleset : options?.ruleset || '',
      faction: typeof data.faction === 'string' ? data.faction : undefined,
      race: typeof data.race === 'string' ? data.race : undefined,
      charClass: typeof data.charClass === 'string' ? data.charClass : undefined,
      spec: typeof data.spec === 'string' ? data.spec : undefined,
      talentSplit: typeof data.talentSplit === 'string' ? data.talentSplit : undefined,
      level: Number(data.level || 0),
      averageItemLevel: typeof data.averageItemLevel === 'number' ? data.averageItemLevel : undefined,
      equippedItemLevel: typeof data.equippedItemLevel === 'number' ? data.equippedItemLevel : undefined,
      guildName: typeof data.guildName === 'string' ? data.guildName : undefined,
      avatarUrl: typeof data.avatarUrl === 'string' ? data.avatarUrl : undefined,
      insetUrl: typeof data.insetUrl === 'string' ? data.insetUrl : undefined,
      mainRenderUrl: typeof data.mainRenderUrl === 'string' ? data.mainRenderUrl : undefined,
      equipment: Array.isArray(data.equipment) ? data.equipment : [],
      stats: data.stats && typeof data.stats === 'object' ? data.stats : undefined,
      talentTrees: Array.isArray(data.talentTrees) ? data.talentTrees : [],
      professions: Array.isArray(data.professions) ? data.professions : [],
      reputations: Array.isArray(data.reputations) ? data.reputations : [],
      fetchedAt: Number(data.fetchedAt || Date.now()),
    };

    await saveCachedCharacterProfile(profile);
    return profile;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function applyProfileToMemory(
  profile: CharacterProfile,
  current: CharacterMemory
): CharacterMemory {
  const profNames = profile.professions.map((p) => p.name).filter(Boolean);
  return {
    ...current,
    characterName: profile.fullName || current.characterName,
    faction: profile.faction || current.faction,
    race: profile.race || current.race,
    charClass: profile.charClass || current.charClass,
    spec: profile.spec || current.spec,
    level: profile.level > 0 ? String(profile.level) : current.level,
    region: profile.region || current.region,
    ruleset: profile.ruleset || current.ruleset,
    professions: profNames.length > 0 ? profNames : current.professions,
  };
}

export function summarizeProfileForPrompt(profile: CharacterProfile | null): string {
  if (!profile) return 'No live Armory snapshot synced yet.';

  const lines: string[] = [];
  const header = [
    profile.fullName,
    profile.level ? `Lv.${profile.level}` : '',
    profile.faction,
    profile.race,
    profile.spec,
    profile.charClass,
    profile.region && profile.ruleset ? `(${profile.region} ${profile.ruleset})` : profile.region,
    profile.guildName ? `<${profile.guildName}>` : '',
  ]
    .filter(Boolean)
    .join(' ');
  lines.push(`Character: ${header}`);

  if (profile.talentSplit) {
    const spentTotal = profile.talentTrees.reduce((s, t) => s + t.points, 0);
    const maxNow = maxTalentPointsForLevel(profile.level);
    const trees = profile.talentTrees.map((t) => `${t.name} ${t.points}`).join(' / ');
    lines.push(
      `Talents (${profile.talentSplit} — ${spentTotal}/${maxNow} points spent at Lv.${profile.level}; total talent points at any level L = L - 9): ${trees}`
    );
    const byTree = profile.talentTrees.map((t) => {
      const spent = t.talents
        .filter((n) => n.rank > 0)
        .map((n) => `${n.name} (${n.rank}/${n.maxRank || n.rank})`);
      return `${t.name} (${t.points}): ${spent.length > 0 ? spent.join(', ') : 'none'}`;
    });
    lines.push(`EXACT Current Allocated Talents (DO NOT invent other baseline talents): ${byTree.join(' | ')}`);
  }

  if (profile.professions.length > 0) {
    const profs = profile.professions
      .map((p) => `${p.name} ${p.skillPoints}/${p.maxSkillPoints}`)
      .join(', ');
    lines.push(`Professions: ${profs}`);
  }

  if (profile.stats) {
    const s = profile.stats;
    const statParts = [
      s.health ? `HP ${s.health}` : '',
      s.power ? `${s.powerType || 'Power'} ${s.power}` : '',
      s.stamina ? `Sta ${s.stamina}` : '',
      s.intellect ? `Int ${s.intellect}` : '',
      s.spirit ? `Spi ${s.spirit}` : '',
      s.strength ? `Str ${s.strength}` : '',
      s.agility ? `Agi ${s.agility}` : '',
      s.armor ? `Armor ${s.armor}` : '',
      s.spellPower ? `SP ${s.spellPower}` : '',
      s.attackPower ? `AP ${s.attackPower}` : '',
      s.spellCrit ? `SpellCrit ${s.spellCrit}%` : '',
      s.meleeCrit ? `MeleeCrit ${s.meleeCrit}%` : '',
    ].filter(Boolean);
    if (statParts.length > 0) {
      lines.push(`Stats: ${statParts.join(', ')}`);
    }
  }

  if (profile.equipment.length > 0) {
    const gearSummary = profile.equipment
      .slice(0, 19)
      .map((item) => `${item.slotName}: ${item.name}${item.itemLevel ? ` (iLvl ${item.itemLevel})` : ''}`)
      .join('; ');
    lines.push(
      `Equipped Gear${profile.equippedItemLevel ? ` (Avg iLvl ${profile.equippedItemLevel})` : ''}: ${gearSummary}`
    );
  }

  if (profile.reputations.length > 0) {
    const topReps = profile.reputations
      .slice(0, 8)
      .map((r) => `${r.name}: ${r.standing} (${r.value}/${r.max})`)
      .join(', ');
    lines.push(`Notable Reputations: ${topReps}`);
  }

  return lines.join('\n');
}
