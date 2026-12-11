import { TalentCardData, TalentNode, TalentTree } from './types';

export const MAX_TALENT_POINTS = 51;
export const DEFAULT_TALENT_VERSION = 'beta-20261125-388d9054';

export const FOREVER_CLASSES = [
  'Druid',
  'Hunter',
  'Mage',
  'Paladin',
  'Priest',
  'Rogue',
  'Shaman',
  'Warlock',
  'Warrior',
] as const;

export type ForeverClassName = (typeof FOREVER_CLASSES)[number];

export type TalentActionCheck = {
  allowed: boolean;
  reason?: string;
};

export type TalentBuildStats = {
  totalPoints: number;
  remainingPoints: number;
  requiredLevel: number;
  split: string;
  baselinePoints: number;
  hasBaseline: boolean;
  hasChangesFromBaseline: boolean;
  isPureAdditionFromBaseline: boolean;
};

function normKey(s: string): string {
  return s.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function getEffectiveRank(node: TalentNode): number {
  const raw = typeof node.plannedRank === 'number' ? node.plannedRank : node.rank || 0;
  const maxR = node.maxRank || 5;
  return Math.max(0, Math.min(maxR, Math.floor(raw)));
}

export function normalizeClassName(input?: string): ForeverClassName {
  const slug = (input || '').trim().toLowerCase().replace(/[^a-z]/g, '');
  const found = FOREVER_CLASSES.find((c) => c.toLowerCase() === slug);
  return found || 'Druid';
}

export function requiredLevelForPoints(totalPoints: number): number {
  if (!Number.isFinite(totalPoints) || totalPoints <= 0) return 1;
  return Math.min(60, Math.max(10, Math.floor(totalPoints) + 9));
}

export function recomputeTalentTrees(trees: TalentTree[]): TalentTree[] {
  return trees.map((tr) => {
    let basePts = 0;
    let planPts = 0;
    const talents = tr.talents.map((node) => {
      const maxR = node.maxRank || 1;
      const baseRank = Math.max(0, Math.min(maxR, Math.floor(node.rank || 0)));
      const effective = getEffectiveRank(node);
      basePts += baseRank;
      planPts += effective;

      const currentDesc =
        effective > 0
          ? node.ranks?.find((r) => r.rank === effective)?.text ||
            node.description ||
            node.ranks?.[0]?.text
          : node.ranks?.find((r) => r.rank === 1)?.text ||
            node.description ||
            node.ranks?.[0]?.text;

      const nextDesc =
        effective > 0 && effective < maxR
          ? node.ranks?.find((r) => r.rank === effective + 1)?.text
          : undefined;

      return {
        ...node,
        rank: baseRank,
        plannedRank: effective,
        description: currentDesc,
        nextRankDescription: nextDesc,
      };
    });

    return {
      ...tr,
      points: basePts,
      plannedPoints: planPts,
      talents,
    };
  });
}

function buildRankLookup(
  sourceTrees: TalentTree[] | undefined,
  useEffective: boolean
): Map<string, number> {
  const map = new Map<string, number>();
  if (!sourceTrees) return map;
  for (const tr of sourceTrees) {
    const tn = normKey(tr.name);
    for (const n of tr.talents) {
      const val = useEffective ? getEffectiveRank(n) : Math.max(0, Math.floor(n.rank || 0));
      if (n.nodeKey) {
        map.set(`k:${tn}:${n.nodeKey}`, val);
        map.set(`k:*:${n.nodeKey}`, val);
      }
      const nn = normKey(n.name);
      map.set(`n:${tn}:${nn}`, val);
      map.set(`n:*:${nn}`, val);
    }
  }
  return map;
}

function lookupNodeRank(map: Map<string, number>, treeName: string, node: TalentNode): number {
  const tn = normKey(treeName);
  if (node.nodeKey) {
    const byKey = map.get(`k:${tn}:${node.nodeKey}`) ?? map.get(`k:*:${node.nodeKey}`);
    if (typeof byKey === 'number') return byKey;
  }
  const nn = normKey(node.name);
  return map.get(`n:${tn}:${nn}`) ?? map.get(`n:*:${nn}`) ?? 0;
}

export function cloneTreesForCalculator(
  layoutTrees: TalentTree[],
  baselineTrees?: TalentTree[],
  initialBuildTrees?: TalentTree[]
): TalentTree[] {
  const baseLookup = buildRankLookup(baselineTrees, false);
  const initLookup = initialBuildTrees ? buildRankLookup(initialBuildTrees, true) : null;

  const raw = layoutTrees.map((tr) => ({
    ...tr,
    talents: tr.talents.map((node) => {
      const maxR = node.maxRank || 1;
      const baseRank = Math.min(maxR, lookupNodeRank(baseLookup, tr.name, node));
      const plannedRank = initLookup
        ? Math.min(maxR, lookupNodeRank(initLookup, tr.name, node))
        : baseRank;
      return {
        ...node,
        rank: baseRank,
        plannedRank,
      };
    }),
  }));

  return recomputeTalentTrees(raw);
}

export function computeTalentBuildStats(trees: TalentTree[]): TalentBuildStats {
  let totalPoints = 0;
  let baselinePoints = 0;
  let hasChangesFromBaseline = false;
  let allAtOrAboveBaseline = true;

  for (const tr of trees) {
    for (const n of tr.talents) {
      const baseR = n.rank || 0;
      const effR = getEffectiveRank(n);
      baselinePoints += baseR;
      totalPoints += effR;
      if (effR !== baseR) hasChangesFromBaseline = true;
      if (effR < baseR) allAtOrAboveBaseline = false;
    }
  }

  return {
    totalPoints,
    remainingPoints: Math.max(0, MAX_TALENT_POINTS - totalPoints),
    requiredLevel: requiredLevelForPoints(totalPoints),
    split: trees.map((t) => t.plannedPoints ?? t.points).join('/'),
    baselinePoints,
    hasBaseline: baselinePoints > 0,
    hasChangesFromBaseline,
    isPureAdditionFromBaseline: baselinePoints > 0 && allAtOrAboveBaseline,
  };
}

export function canAddTalentPoint(
  trees: TalentTree[],
  treeIdx: number,
  nodeIdx: number
): TalentActionCheck {
  const tree = trees[treeIdx];
  const node = tree?.talents[nodeIdx];
  if (!tree || !node) return { allowed: false, reason: 'Talent not found.' };

  const totalPoints = trees.reduce(
    (sum, t) => sum + t.talents.reduce((s, n) => s + getEffectiveRank(n), 0),
    0
  );
  if (totalPoints >= MAX_TALENT_POINTS) {
    return {
      allowed: false,
      reason: `All ${MAX_TALENT_POINTS} talent points are spent (Lv. 60 cap).`,
    };
  }

  const cur = getEffectiveRank(node);
  const maxR = node.maxRank || 1;
  if (cur >= maxR) {
    return { allowed: false, reason: 'Already at max rank.' };
  }

  const row = node.row || 1;
  const reqTreePts = (row - 1) * 5;
  const treePts = tree.talents.reduce((s, n) => s + getEffectiveRank(n), 0);
  if (treePts < reqTreePts) {
    return {
      allowed: false,
      reason: `Requires ${reqTreePts} points in ${tree.name} (${treePts}/${reqTreePts}).`,
    };
  }

  if (node.prerequisite) {
    const parent = tree.talents.find((p) => p.nodeKey === node.prerequisite);
    if (parent) {
      const parentMax = parent.maxRank || 1;
      const parentRank = getEffectiveRank(parent);
      if (parentRank < parentMax) {
        return {
          allowed: false,
          reason: `Requires ${parentMax}/${parentMax} in ${parent.name}.`,
        };
      }
    }
  }

  return { allowed: true };
}

export function canRemoveTalentPoint(
  trees: TalentTree[],
  treeIdx: number,
  nodeIdx: number
): TalentActionCheck {
  const tree = trees[treeIdx];
  const node = tree?.talents[nodeIdx];
  if (!tree || !node) return { allowed: false, reason: 'Talent not found.' };

  const cur = getEffectiveRank(node);
  if (cur <= 0) {
    return { allowed: false, reason: 'No points spent in this talent.' };
  }

  // Rule 1: Cannot unspend from a talent that is a prerequisite for any allocated child talent.
  if (node.nodeKey) {
    const dependentChild = tree.talents.find(
      (child) => child.prerequisite === node.nodeKey && getEffectiveRank(child) > 0
    );
    if (dependentChild) {
      return {
        allowed: false,
        reason: `Required by ${dependentChild.name}. Remove points from ${dependentChild.name} first.`,
      };
    }
  }

  // Rule 2: Cannot drop below (R - 1) * 5 points in rows 1..(R - 1) for any deeper row R that has spent points.
  const rowPoints = new Map<number, number>();
  let maxRow = 1;
  for (const n of tree.talents) {
    const r = n.row || 1;
    if (r > maxRow) maxRow = r;
    rowPoints.set(r, (rowPoints.get(r) || 0) + getEffectiveRank(n));
  }

  const nodeRow = node.row || 1;
  for (let r = nodeRow + 1; r <= maxRow; r++) {
    if ((rowPoints.get(r) || 0) <= 0) continue;
    let ptsBelow = 0;
    for (let below = 1; below < r; below++) {
      ptsBelow += rowPoints.get(below) || 0;
    }
    const reqForRow = (r - 1) * 5;
    if (ptsBelow - 1 < reqForRow) {
      const blocker = tree.talents.find((n) => (n.row || 1) === r && getEffectiveRank(n) > 0);
      return {
        allowed: false,
        reason: `Tier ${r}${blocker ? ` (${blocker.name})` : ''} requires ${reqForRow} points in earlier rows.`,
      };
    }
  }

  return { allowed: true };
}

export function applyTalentChange(
  trees: TalentTree[],
  treeIdx: number,
  nodeIdx: number,
  action: 'add' | 'remove' | 'max'
): TalentTree[] {
  if (action === 'max') {
    let working = trees;
    for (let i = 0; i < 5; i++) {
      if (!canAddTalentPoint(working, treeIdx, nodeIdx).allowed) break;
      working = applyTalentChange(working, treeIdx, nodeIdx, 'add');
    }
    return working;
  }

  if (action === 'add') {
    if (!canAddTalentPoint(trees, treeIdx, nodeIdx).allowed) return trees;
    const updated = trees.map((tr, ti) =>
      ti !== treeIdx
        ? tr
        : {
            ...tr,
            talents: tr.talents.map((n, ni) =>
              ni !== nodeIdx ? n : { ...n, plannedRank: getEffectiveRank(n) + 1 }
            ),
          }
    );
    return recomputeTalentTrees(updated);
  }

  if (!canRemoveTalentPoint(trees, treeIdx, nodeIdx).allowed) return trees;
  const updated = trees.map((tr, ti) =>
    ti !== treeIdx
      ? tr
      : {
          ...tr,
          talents: tr.talents.map((n, ni) =>
            ni !== nodeIdx ? n : { ...n, plannedRank: Math.max(0, getEffectiveRank(n) - 1) }
          ),
        }
  );
  return recomputeTalentTrees(updated);
}

export function resetTalentTree(trees: TalentTree[], treeIdx: number): TalentTree[] {
  const updated = trees.map((tr, ti) =>
    ti !== treeIdx
      ? tr
      : {
          ...tr,
          talents: tr.talents.map((n) => ({ ...n, plannedRank: 0 })),
        }
  );
  return recomputeTalentTrees(updated);
}

export function resetAllTalentTrees(trees: TalentTree[]): TalentTree[] {
  const updated = trees.map((tr) => ({
    ...tr,
    talents: tr.talents.map((n) => ({ ...n, plannedRank: 0 })),
  }));
  return recomputeTalentTrees(updated);
}

export function resetTalentTreesToBaseline(trees: TalentTree[]): TalentTree[] {
  const updated = trees.map((tr) => ({
    ...tr,
    talents: tr.talents.map((n) => ({ ...n, plannedRank: n.rank || 0 })),
  }));
  return recomputeTalentTrees(updated);
}

/**
 * Encodes a WoW: Forever talent build into a valid wowforevertalent.com share URL:
 * https://wowforevertalent.com/<class>#b=1~<version>~<class>~<level>~<t0>-<t1>-<t2>
 */
export function encodeWowForeverTalentUrl(
  charClass: string,
  trees?: TalentTree[],
  version?: string
): string {
  const slug = charClass.trim().toLowerCase().replace(/[^a-z]/g, '');
  if (!slug) return 'https://wowforevertalent.com/';
  if (!trees || trees.length !== 3) {
    return `https://wowforevertalent.com/${slug}`;
  }

  const totalPoints = trees.reduce(
    (sum, t) => sum + t.talents.reduce((ns, n) => ns + getEffectiveRank(n), 0),
    0
  );
  if (totalPoints <= 0) {
    return `https://wowforevertalent.com/${slug}`;
  }

  const ver =
    version && /^[a-z0-9-]+$/i.test(version.trim())
      ? version.trim().toLowerCase()
      : DEFAULT_TALENT_VERSION;
  const levelStr = String(Math.max(10, Math.min(60, totalPoints + 9))).padStart(2, '0');
  const treeChunks = trees
    .map((tr) =>
      tr.talents.map((n) => String(Math.max(0, Math.min(9, getEffectiveRank(n))))).join('')
    )
    .join('-');

  return `https://wowforevertalent.com/${slug}#b=1~${ver}~${slug}~${levelStr}~${treeChunks}`;
}

export function formatTalentBuildForChat(
  charClass: string,
  trees: TalentTree[],
  userNote: string,
  version?: string
): {
  talentCard: TalentCardData;
  visibleText: string;
  llmPromptText: string;
} {
  const cleanClass = normalizeClassName(charClass);
  const stats = computeTalentBuildStats(trees);
  const shareUrl = encodeWowForeverTalentUrl(cleanClass, trees, version);
  const mode: 'plan' | 'respec' = stats.isPureAdditionFromBaseline ? 'plan' : 'respec';

  const trimmedNote = userNote.trim();
  const visibleText =
    trimmedNote ||
    `What do you think of this ${stats.split} ${cleanClass} talent build (${stats.totalPoints}/51 pts, Req. Lv. ${stats.requiredLevel})?`;

  const treeLines = trees.map((tr) => {
    const spent = tr.talents
      .filter((n) => getEffectiveRank(n) > 0)
      .map((n) => {
        const eff = getEffectiveRank(n);
        const base = n.rank || 0;
        const diff = stats.hasBaseline && eff !== base ? ` [was ${base}]` : '';
        return `${n.name} (${eff}/${n.maxRank || 1})${diff}`;
      });
    return `- ${tr.name} (${tr.plannedPoints ?? 0} pts): ${spent.length > 0 ? spent.join(', ') : 'none'}`;
  });

  const removedFromBaseline: string[] = [];
  if (stats.hasBaseline) {
    for (const tr of trees) {
      for (const n of tr.talents) {
        const base = n.rank || 0;
        const eff = getEffectiveRank(n);
        if (base > 0 && eff < base) {
          removedFromBaseline.push(`${tr.name}: ${n.name} ${base} -> ${eff}`);
        }
      }
    }
  }

  const llmParts = [
    visibleText,
    '',
    `[ATTACHED WOW: FOREVER TALENT CALCULATOR BUILD]`,
    `Class: ${cleanClass} | Split: ${stats.split} | Total Points: ${stats.totalPoints}/${MAX_TALENT_POINTS} | Required Level: ${stats.requiredLevel}`,
    ...treeLines,
  ];
  if (removedFromBaseline.length > 0) {
    llmParts.push(`Points unspent compared to current Armory build: ${removedFromBaseline.join('; ')}`);
  }
  llmParts.push(`Share URL: ${shareUrl}`);
  llmParts.push(
    `(Review this exact build carefully. If you suggest revisions, call show_talent_build with exact WoW: Forever talent names and target_level=${stats.requiredLevel} or the level the user asked for so they can edit your revised preview back in the calculator.)`
  );

  const talentCard: TalentCardData = {
    charClass: cleanClass,
    title: `${cleanClass} Build (${stats.split}) • Req. Lv. ${stats.requiredLevel}`,
    split: stats.split,
    notes: `${stats.totalPoints}/${MAX_TALENT_POINTS} points assigned • Required Level ${stats.requiredLevel}`,
    url: shareUrl,
    mode,
    talentVersion: version || DEFAULT_TALENT_VERSION,
    trees: recomputeTalentTrees(trees),
  };

  return {
    talentCard,
    visibleText,
    llmPromptText: llmParts.join('\n'),
  };
}
