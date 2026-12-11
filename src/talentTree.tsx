import React, { useEffect, useState } from 'react';
import {
  Image,
  ImageBackground,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { EntityTooltipCard } from './components';
import { getIconUrl } from './markdown';
import { styles } from './styles';
import { canAddTalentPoint } from './talentCalc';
import { EntityRef, TalentCardData, TalentNode, TalentTree } from './types';

const SPEC_SHORT_NAMES: Record<string, string> = {
  balance: 'Bal',
  'feral combat': 'Feral',
  feral: 'Feral',
  restoration: 'Resto',
  arms: 'Arms',
  fury: 'Fury',
  protection: 'Prot',
  holy: 'Holy',
  retribution: 'Ret',
  'beast mastery': 'BM',
  marksmanship: 'MM',
  survival: 'Surv',
  assassination: 'Assas',
  combat: 'Combat',
  subtlety: 'Sub',
  discipline: 'Disc',
  shadow: 'Shadow',
  elemental: 'Elem',
  enhancement: 'Enh',
  arcane: 'Arcane',
  fire: 'Fire',
  frost: 'Frost',
  affliction: 'Affl',
  demonology: 'Demo',
  destruction: 'Destro',
};

export function shortTreeName(name: string): string {
  const key = name.trim().toLowerCase();
  if (SPEC_SHORT_NAMES[key]) return SPEC_SHORT_NAMES[key];
  const first = name.trim().split(/\s+/)[0] || name;
  return first.length > 6 ? first.slice(0, 5) : first;
}

const CELL_HEIGHT = 82;
const ICON_SIZE = 46;
const ICON_TOP = 6;
const GRID_PAD_X = 10;
const GRID_PAD_Y = 12;

export function buildTalentEntityRef(treeName: string, node: TalentNode): EntityRef {
  const maxR = node.maxRank || node.rank || 1;
  const current = node.rank || 0;
  const planned = node.plannedRank;
  const isPlanner = typeof planned === 'number' && planned !== current;

  const lines: string[] = [];
  if (isPlanner) {
    if (planned > current && current > 0) {
      lines.push(`Current: Rank ${current}/${maxR}  →  Planned: Rank ${planned}/${maxR} (+${planned - current})`);
    } else if (planned > current) {
      lines.push(`Planned: Rank ${planned}/${maxR} (+${planned} recommended)`);
    } else {
      lines.push(`Current: Rank ${current}/${maxR}  →  Planned: Rank ${planned}/${maxR}`);
    }
  }
  if (node.description) {
    lines.push(node.description);
  }
  if (node.nextRankDescription) {
    lines.push('Next Rank:');
    lines.push(node.nextRankDescription);
  }

  const effectiveRank = typeof planned === 'number' ? planned : current;
  return {
    type: 'spell',
    id: String(node.spellId || '0'),
    name: node.name,
    icon: node.icon || 'inv_misc_questionmark',
    iconUrl: node.iconUrl || (node.icon ? getIconUrl(node.icon) : undefined),
    tooltipLines: lines.length > 0 ? lines : undefined,
    metaSubtitle: `Rank ${effectiveRank}/${maxR} • ${treeName} Talent`,
  };
}

function DependencyArrow({
  fromRow,
  fromCol,
  toRow,
  toCol,
  colWidth,
  satisfied,
}: {
  fromRow: number;
  fromCol: number;
  toRow: number;
  toCol: number;
  colWidth: number;
  satisfied: boolean;
}) {
  if (colWidth <= 0) return null;

  const color = satisfied ? '#d4a946' : '#557257';
  const stroke = 2.5;
  const fromCenterX = GRID_PAD_X + (fromCol - 0.5) * colWidth;
  const toCenterX = GRID_PAD_X + (toCol - 0.5) * colWidth;
  const fromBottomY = GRID_PAD_Y + (fromRow - 1) * CELL_HEIGHT + ICON_TOP + ICON_SIZE + 14;
  const fromMidY = GRID_PAD_Y + (fromRow - 1) * CELL_HEIGHT + ICON_TOP + ICON_SIZE / 2;
  const toTopY = GRID_PAD_Y + (toRow - 1) * CELL_HEIGHT + ICON_TOP - 2;

  if (fromCol === toCol && toRow > fromRow) {
    const lineHeight = Math.max(8, toTopY - fromBottomY - 6);
    return (
      <>
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: fromCenterX - stroke / 2,
            top: fromBottomY,
            width: stroke,
            height: lineHeight,
            backgroundColor: color,
          }}
        />
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: fromCenterX - 5,
            top: toTopY - 7,
            width: 0,
            height: 0,
            borderLeftWidth: 5,
            borderRightWidth: 5,
            borderTopWidth: 7,
            borderLeftColor: 'transparent',
            borderRightColor: 'transparent',
            borderTopColor: color,
          }}
        />
      </>
    );
  }

  // Horizontal or L-shaped prerequisite connector
  const dir = toCol > fromCol ? 1 : -1;
  const startX = fromCenterX + dir * (ICON_SIZE / 2 + 2);
  const horizLeft = Math.min(startX, toCenterX);
  const horizWidth = Math.max(4, Math.abs(toCenterX - startX));

  if (fromRow === toRow) {
    const endX = toCenterX - dir * (ICON_SIZE / 2 + 2);
    const segLeft = Math.min(startX, endX);
    const segWidth = Math.max(4, Math.abs(endX - startX) - 5);
    return (
      <>
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: segLeft,
            top: fromMidY - stroke / 2,
            width: segWidth,
            height: stroke,
            backgroundColor: color,
          }}
        />
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: dir > 0 ? endX - 7 : endX,
            top: fromMidY - 5,
            width: 0,
            height: 0,
            borderTopWidth: 5,
            borderBottomWidth: 5,
            ...(dir > 0
              ? { borderLeftWidth: 7, borderLeftColor: color }
              : { borderRightWidth: 7, borderRightColor: color }),
            borderTopColor: 'transparent',
            borderBottomColor: 'transparent',
          }}
        />
      </>
    );
  }

  // L-shaped (horizontal from parent side, then vertical down into child top)
  const vertHeight = Math.max(8, toTopY - fromMidY - 6);
  return (
    <>
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: horizLeft,
          top: fromMidY - stroke / 2,
          width: horizWidth,
          height: stroke,
          backgroundColor: color,
        }}
      />
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: toCenterX - stroke / 2,
          top: fromMidY,
          width: stroke,
          height: vertHeight,
          backgroundColor: color,
        }}
      />
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: toCenterX - 5,
          top: toTopY - 7,
          width: 0,
          height: 0,
          borderLeftWidth: 5,
          borderRightWidth: 5,
          borderTopWidth: 7,
          borderLeftColor: 'transparent',
          borderRightColor: 'transparent',
          borderTopColor: color,
        }}
      />
    </>
  );
}

export function VisualTalentTree({
  trees,
  plannerMode,
  compact,
  interactiveMode,
  selectedTreeIdx,
  selectedNodeKey,
  onSelectTreeIdx,
  onPressNode,
  onSelectTalent,
  onExpand,
}: {
  trees: TalentTree[];
  plannerMode?: 'plan' | 'respec';
  compact?: boolean;
  interactiveMode?: boolean;
  selectedTreeIdx?: number;
  selectedNodeKey?: string;
  onSelectTreeIdx?: (idx: number) => void;
  onPressNode?: (treeIdx: number, nodeIdx: number, node: TalentNode) => void;
  onSelectTalent?: (entity: EntityRef) => void;
  onExpand?: () => void;
}) {
  const [internalIdx, setInternalIdx] = useState(0);
  const [gridWidth, setGridWidth] = useState(0);

  const isControlled = typeof selectedTreeIdx === 'number';
  const selectedIdx = isControlled
    ? Math.max(0, Math.min(trees.length - 1, selectedTreeIdx))
    : internalIdx;

  const handleSelectTree = (idx: number) => {
    if (!isControlled) setInternalIdx(idx);
    onSelectTreeIdx?.(idx);
  };

  useEffect(() => {
    if (isControlled || !trees.length) return;
    let bestIdx = 0;
    let bestPts = -1;
    trees.forEach((tr, i) => {
      const pts = tr.plannedPoints ?? tr.points;
      if (pts > bestPts) {
        bestPts = pts;
        bestIdx = i;
      }
    });
    setInternalIdx(bestIdx);
  }, [trees, isControlled]);

  const activeTree = trees[selectedIdx] || trees[0];
  if (!activeTree) return null;

  const hasGrid = activeTree.talents.some(
    (t) => typeof t.row === 'number' && typeof t.col === 'number'
  );
  const maxRow = hasGrid
    ? Math.max(7, ...activeTree.talents.map((t) => t.row || 1))
    : 7;

  const nodeByKey = new Map<string, TalentNode>();
  for (const t of activeTree.talents) {
    if (t.nodeKey) nodeByKey.set(t.nodeKey, t);
  }

  const colWidth = gridWidth > GRID_PAD_X * 2 ? (gridWidth - GRID_PAD_X * 2) / 4 : 0;
  const isDiffPlan = plannerMode === 'plan';
  const totalHeight = GRID_PAD_Y * 2 + maxRow * CELL_HEIGHT;

  const renderGridInner = () => (
    <View
      style={{ position: 'relative', height: totalHeight, width: '100%' }}
      onLayout={(e) => setGridWidth(e.nativeEvent.layout.width)}
    >
      {/* Dependency lines rendered underneath nodes */}
      {colWidth > 0 &&
        activeTree.talents.map((child) => {
          if (!child.prerequisite || !child.row || !child.col) return null;
          const parent = nodeByKey.get(child.prerequisite);
          if (!parent || !parent.row || !parent.col) return null;
          const parentEffective = parent.plannedRank ?? parent.rank;
          const parentMax = parent.maxRank || 1;
          return (
            <DependencyArrow
              key={`dep-${parent.nodeKey}-${child.nodeKey}`}
              fromRow={parent.row}
              fromCol={parent.col}
              toRow={child.row}
              toCol={child.col}
              colWidth={colWidth}
              satisfied={parentEffective >= parentMax}
            />
          );
        })}

      {/* Talent nodes */}
      {colWidth > 0 &&
        activeTree.talents.map((node, nodeIdx) => {
          if (!node.row || !node.col) return null;
          const maxR = node.maxRank || 1;
          const current = node.rank || 0;
          const effective = node.plannedRank ?? current;
          const added = isDiffPlan && typeof node.plannedRank === 'number'
            ? Math.max(0, node.plannedRank - current)
            : 0;
          const isPlannedNew = added > 0 || (plannerMode === 'respec' && effective > 0);
          const isMaxed = effective >= maxR && effective > 0;
          const isPartial = effective > 0 && effective < maxR;
          const isUnlockable =
            interactiveMode && effective === 0
              ? canAddTalentPoint(trees, selectedIdx, nodeIdx).allowed
              : false;
          const isSelected = Boolean(
            selectedNodeKey && (node.nodeKey || node.name) === selectedNodeKey
          );

          const borderColor = isSelected
            ? '#f8fafc'
            : added > 0
              ? '#38bdf8'
              : isMaxed
                ? '#f5b041'
                : isPartial
                  ? '#1eff00'
                  : isUnlockable
                    ? '#4ade80'
                    : '#3a424e';
          const badgeColor =
            added > 0
              ? '#38bdf8'
              : isMaxed
                ? '#f5b041'
                : isPartial
                  ? '#1eff00'
                  : isUnlockable
                    ? '#86efac'
                    : '#94a3b8';

          const cellLeft = GRID_PAD_X + (node.col - 1) * colWidth;
          const cellTop = GRID_PAD_Y + (node.row - 1) * CELL_HEIGHT;
          const iconUri = node.iconUrl || getIconUrl(node.icon || 'inv_misc_questionmark');

          return (
            <Pressable
              key={`tnode-${node.nodeKey || node.name}-${node.row}-${node.col}`}
              style={{
                position: 'absolute',
                left: cellLeft,
                top: cellTop,
                width: colWidth,
                height: CELL_HEIGHT,
                alignItems: 'center',
                paddingTop: ICON_TOP,
              }}
              onPress={() => {
                if (onPressNode) {
                  onPressNode(selectedIdx, nodeIdx, node);
                } else if (onSelectTalent) {
                  onSelectTalent(buildTalentEntityRef(activeTree.name, node));
                }
              }}
            >
              <View
                style={{
                  width: ICON_SIZE,
                  height: ICON_SIZE,
                  borderRadius: 7,
                  borderWidth: isSelected ? 2.5 : 2,
                  borderColor,
                  backgroundColor: '#0e1117',
                  justifyContent: 'center',
                  alignItems: 'center',
                  opacity:
                    effective > 0 || isPlannedNew
                      ? 1
                      : isUnlockable
                        ? 0.82
                        : 0.42,
                }}
              >
                <Image
                  source={{ uri: iconUri }}
                  style={{ width: ICON_SIZE - 6, height: ICON_SIZE - 6, borderRadius: 5 }}
                />
                {added > 0 ? (
                  <View style={treeLocalStyles.addedPill}>
                    <Text style={treeLocalStyles.addedPillText}>+{added}</Text>
                  </View>
                ) : null}
                <View style={[treeLocalStyles.rankBadge, { borderColor }]}>
                  <Text style={[treeLocalStyles.rankBadgeText, { color: badgeColor }]}>
                    {effective}/{maxR}
                  </Text>
                </View>
              </View>
              <Text
                style={[
                  treeLocalStyles.nodeLabel,
                  effective > 0 || isUnlockable ? { color: '#e2e8f0' } : undefined,
                  added > 0 ? { color: '#7dd3fc' } : undefined,
                ]}
                numberOfLines={2}
              >
                {node.name}
              </Text>
            </Pressable>
          );
        })}
    </View>
  );

  return (
    <View style={{ gap: 8 }}>
      {/* 3-tree tab selector */}
      <View style={styles.talentTreeSelector}>
        {trees.map((tr, idx) => {
          const active = idx === selectedIdx;
          const pts = tr.plannedPoints ?? tr.points;
          const delta =
            isDiffPlan && typeof tr.plannedPoints === 'number'
              ? Math.max(0, tr.plannedPoints - tr.points)
              : 0;
          const treeIconUri = tr.iconUrl || (tr.icon ? getIconUrl(tr.icon) : undefined);
          return (
            <TouchableOpacity
              key={tr.name}
              style={[styles.talentTreeTab, active && styles.talentTreeTabActive]}
              onPress={() => handleSelectTree(idx)}
            >
              {treeIconUri ? (
                <Image source={{ uri: treeIconUri }} style={styles.talentTreeTabIcon} />
              ) : null}
              <Text
                style={[styles.talentTreeTabText, active && styles.talentTreeTabTextActive]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.78}
              >
                {shortTreeName(tr.name)} {pts}
                {delta > 0 ? ` (+${delta})` : ''}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {isDiffPlan && (
        <View style={treeLocalStyles.legendRow}>
          <View style={treeLocalStyles.legendItem}>
            <View style={[treeLocalStyles.legendDot, { backgroundColor: '#f5b041' }]} />
            <Text style={treeLocalStyles.legendText}>Your current talents</Text>
          </View>
          <View style={treeLocalStyles.legendItem}>
            <View style={[treeLocalStyles.legendDot, { backgroundColor: '#38bdf8' }]} />
            <Text style={treeLocalStyles.legendText}>Recommended additions</Text>
          </View>
        </View>
      )}

      {/* Background artwork + dependency arrows + grid */}
      <View style={[treeLocalStyles.canvasFrame, compact ? { maxHeight: 370 } : undefined]}>
        {activeTree.backgroundUrl ? (
          <ImageBackground
            source={{ uri: activeTree.backgroundUrl }}
            style={{ width: '100%' }}
            imageStyle={{ resizeMode: 'cover', opacity: 0.45 }}
          >
            <View style={treeLocalStyles.scrim}>
              {compact ? (
                <ScrollView nestedScrollEnabled style={{ maxHeight: 368 }}>
                  {renderGridInner()}
                </ScrollView>
              ) : (
                renderGridInner()
              )}
            </View>
          </ImageBackground>
        ) : (
          <View style={treeLocalStyles.scrim}>
            {compact ? (
              <ScrollView nestedScrollEnabled style={{ maxHeight: 368 }}>
                {renderGridInner()}
              </ScrollView>
            ) : (
              renderGridInner()
            )}
          </View>
        )}
      </View>

      {onExpand ? (
        <TouchableOpacity style={styles.linkBtn} onPress={onExpand}>
          <Text style={styles.linkBtnText}>Expand Full Talent Tree ↗</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

export function ExpandedTalentModal({
  talentCard,
  characterLevel,
  characterClass,
  onEditInCalculator,
  onClose,
}: {
  talentCard: TalentCardData | null;
  characterLevel?: string;
  characterClass?: string;
  onEditInCalculator?: (card: TalentCardData) => void;
  onClose: () => void;
}) {
  const [inspected, setInspected] = useState<EntityRef | null>(null);

  return (
    <Modal visible={talentCard !== null} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <View style={styles.modalHeader}>
          <View style={styles.flex}>
            <Text style={styles.headerCharName} numberOfLines={1}>
              {talentCard?.title || 'WoW: Forever Talent Planner'}
            </Text>
            <Text style={styles.modalSub} numberOfLines={1}>
              {talentCard?.charClass} • {talentCard?.split}
              {talentCard?.mode === 'plan' ? ' • Overlaid on Your Build' : ' • Full Build Preview'}
            </Text>
          </View>
          {talentCard && onEditInCalculator ? (
            <TouchableOpacity
              style={[styles.modalBtn, { backgroundColor: '#1e3a5f', borderColor: '#38bdf8' }]}
              onPress={() => {
                const card = talentCard;
                onClose();
                onEditInCalculator(card);
              }}
            >
              <Text style={{ color: '#bae6fd', fontSize: 12.5, fontWeight: '700' }}>Edit</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity style={[styles.modalBtn, styles.closeBtn]} onPress={onClose}>
            <Text style={styles.closeBtnText}>Close</Text>
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.setupContainer}>
          {talentCard?.notes ? (
            <Text style={styles.subtitle}>{talentCard.notes}</Text>
          ) : null}

          {talentCard?.trees && talentCard.trees.length > 0 ? (
            <VisualTalentTree
              trees={talentCard.trees}
              plannerMode={talentCard.mode}
              onSelectTalent={setInspected}
            />
          ) : null}

          {talentCard && onEditInCalculator ? (
            <TouchableOpacity
              style={[styles.primaryBtn, { marginTop: 4 }]}
              onPress={() => {
                const card = talentCard;
                onClose();
                onEditInCalculator(card);
              }}
            >
              <Text style={styles.primaryBtnText}>Edit in Talent Calculator</Text>
            </TouchableOpacity>
          ) : null}

          {talentCard?.url ? (
            <TouchableOpacity style={styles.linkBtn} onPress={() => Linking.openURL(talentCard.url)}>
              <Text style={styles.linkBtnText}>Open on wowforevertalent.com ↗</Text>
            </TouchableOpacity>
          ) : null}
        </ScrollView>

        {inspected && (
          <Pressable style={styles.sheetOverlay} onPress={() => setInspected(null)}>
            <EntityTooltipCard
              entity={inspected}
              characterLevel={characterLevel}
              characterClass={characterClass || talentCard?.charClass}
              onClose={() => setInspected(null)}
            />
          </Pressable>
        )}
      </SafeAreaView>
    </Modal>
  );
}

const treeLocalStyles = StyleSheet.create({
  canvasFrame: {
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#2d3748',
    overflow: 'hidden',
    backgroundColor: '#0c1017',
  },
  scrim: {
    backgroundColor: 'rgba(10, 14, 20, 0.56)',
    width: '100%',
  },
  rankBadge: {
    position: 'absolute',
    right: -4,
    bottom: -4,
    backgroundColor: '#0c0f15',
    borderWidth: 1,
    borderRadius: 4,
    paddingHorizontal: 3,
    paddingVertical: 0.5,
  },
  rankBadgeText: {
    fontSize: 9,
    fontWeight: '800',
  },
  addedPill: {
    position: 'absolute',
    left: -5,
    top: -5,
    backgroundColor: '#0c4a6e',
    borderWidth: 1,
    borderColor: '#38bdf8',
    borderRadius: 5,
    paddingHorizontal: 3,
    paddingVertical: 0.5,
  },
  addedPillText: {
    color: '#bae6fd',
    fontSize: 8.5,
    fontWeight: '800',
  },
  nodeLabel: {
    marginTop: 4,
    fontSize: 9.5,
    lineHeight: 11,
    textAlign: 'center',
    color: '#94a3b8',
    fontWeight: '600',
    paddingHorizontal: 2,
    textShadowColor: 'rgba(0,0,0,0.9)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  legendRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 14,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendText: {
    color: '#cbd5e1',
    fontSize: 11,
    fontWeight: '600',
  },
});
