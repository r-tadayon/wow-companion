import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fetchClassTalentLayoutWithVersion } from './armory';
import { getIconUrl } from './markdown';
import { styles } from './styles';
import {
  DEFAULT_TALENT_VERSION,
  FOREVER_CLASSES,
  ForeverClassName,
  MAX_TALENT_POINTS,
  applyTalentChange,
  canAddTalentPoint,
  canRemoveTalentPoint,
  cloneTreesForCalculator,
  computeTalentBuildStats,
  encodeWowForeverTalentUrl,
  formatTalentBuildForChat,
  getEffectiveRank,
  normalizeClassName,
  resetAllTalentTrees,
  resetTalentTree,
  resetTalentTreesToBaseline,
} from './talentCalc';
import { VisualTalentTree, shortTreeName } from './talentTree';
import { TalentCardData, TalentTree } from './types';

export type CalculatorSendPayload = {
  talentCard: TalentCardData;
  visibleText: string;
  llmPromptText: string;
};

type SelectedNodeRef = {
  treeIdx: number;
  nodeIdx: number;
};

export function TalentCalculatorModal({
  visible,
  initialClass,
  initialTrees,
  initialVersion,
  baselineClass,
  baselineTrees,
  onSendToChat,
  onClose,
}: {
  visible: boolean;
  initialClass?: string;
  initialTrees?: TalentTree[];
  initialVersion?: string;
  baselineClass?: string;
  baselineTrees?: TalentTree[];
  onSendToChat: (payload: CalculatorSendPayload) => void;
  onClose: () => void;
}) {
  const [selectedClass, setSelectedClass] = useState<ForeverClassName>(() =>
    normalizeClassName(initialClass || baselineClass)
  );
  const [trees, setTrees] = useState<TalentTree[]>([]);
  const [talentVersion, setTalentVersion] = useState<string>(
    initialVersion || DEFAULT_TALENT_VERSION
  );
  const [activeTreeIdx, setActiveTreeIdx] = useState(0);
  const [selectedNode, setSelectedNode] = useState<SelectedNodeRef | null>(null);
  const [showClassPicker, setShowClassPicker] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [chatNote, setChatNote] = useState('');
  const [copiedFlash, setCopiedFlash] = useState(false);

  const normalizedBaselineClass = baselineClass ? normalizeClassName(baselineClass) : undefined;

  const pickBestTreeIdx = (list: TalentTree[]): number => {
    let best = 0;
    let bestPts = -1;
    list.forEach((tr, i) => {
      const pts = tr.plannedPoints ?? tr.points;
      if (pts > bestPts) {
        bestPts = pts;
        best = i;
      }
    });
    return best;
  };

  // Load initial build whenever modal opens
  useEffect(() => {
    if (!visible) return;
    let cancelled = false;

    const targetClass = normalizeClassName(initialClass || baselineClass);
    setSelectedClass(targetClass);
    setSelectedNode(null);
    setShowClassPicker(false);
    setLoadError(null);
    setCopiedFlash(false);

    const isSameAsBaseline =
      Boolean(normalizedBaselineClass) &&
      targetClass === normalizedBaselineClass &&
      Boolean(baselineTrees && baselineTrees.length > 0);
    const matchingBaseline = isSameAsBaseline ? baselineTrees : undefined;

    const hasInlineLayout =
      initialTrees &&
      initialTrees.length === 3 &&
      initialTrees.every((t) => t.talents.some((n) => typeof n.row === 'number'));

    if (hasInlineLayout) {
      const cloned = cloneTreesForCalculator(initialTrees!, matchingBaseline, initialTrees);
      setTrees(cloned);
      setActiveTreeIdx(pickBestTreeIdx(cloned));
      setTalentVersion(initialVersion || DEFAULT_TALENT_VERSION);
      setLoading(false);

      // Refresh latest version string quietly in the background
      fetchClassTalentLayoutWithVersion(targetClass)
        .then((res) => {
          if (!cancelled && res.version) {
            setTalentVersion(res.version);
          }
        })
        .catch(() => {});
      return () => {
        cancelled = true;
      };
    }

    if (isSameAsBaseline && baselineTrees && baselineTrees.length === 3 && !initialTrees) {
      const cloned = cloneTreesForCalculator(baselineTrees, baselineTrees, baselineTrees);
      setTrees(cloned);
      setActiveTreeIdx(pickBestTreeIdx(cloned));
      setTalentVersion(initialVersion || DEFAULT_TALENT_VERSION);
      setLoading(false);

      fetchClassTalentLayoutWithVersion(targetClass)
        .then((res) => {
          if (!cancelled && res.version) {
            setTalentVersion(res.version);
          }
        })
        .catch(() => {});
      return () => {
        cancelled = true;
      };
    }

    setLoading(true);
    fetchClassTalentLayoutWithVersion(targetClass)
      .then((res) => {
        if (cancelled) return;
        if (!res.trees.length) {
          setLoadError(`Could not load WoW: Forever ${targetClass} talent trees.`);
          setTrees([]);
        } else {
          const cloned = cloneTreesForCalculator(res.trees, matchingBaseline, initialTrees);
          setTrees(cloned);
          setActiveTreeIdx(pickBestTreeIdx(cloned));
          setTalentVersion(res.version || initialVersion || DEFAULT_TALENT_VERSION);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(err?.message || 'Failed to load talent trees.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [visible, initialClass, initialTrees, initialVersion, baselineClass, baselineTrees, normalizedBaselineClass]);

  const handleSwitchClass = async (nextClass: ForeverClassName) => {
    setShowClassPicker(false);
    if (nextClass === selectedClass && trees.length > 0) return;

    setSelectedClass(nextClass);
    setSelectedNode(null);
    setLoadError(null);
    setLoading(true);

    const isSameAsBaseline =
      Boolean(normalizedBaselineClass) &&
      nextClass === normalizedBaselineClass &&
      Boolean(baselineTrees && baselineTrees.length > 0);

    try {
      const res = await fetchClassTalentLayoutWithVersion(nextClass);
      if (!res.trees.length) {
        if (isSameAsBaseline && baselineTrees) {
          const cloned = cloneTreesForCalculator(baselineTrees, baselineTrees, baselineTrees);
          setTrees(cloned);
          setActiveTreeIdx(pickBestTreeIdx(cloned));
        } else {
          setLoadError(`Could not load ${nextClass} talent trees.`);
          setTrees([]);
        }
      } else {
        const cloned = cloneTreesForCalculator(
          res.trees,
          isSameAsBaseline ? baselineTrees : undefined,
          isSameAsBaseline ? baselineTrees : undefined
        );
        setTrees(cloned);
        setActiveTreeIdx(pickBestTreeIdx(cloned));
        if (res.version) setTalentVersion(res.version);
      }
    } catch (err: any) {
      setLoadError(err?.message || `Failed to load ${nextClass} talent trees.`);
    } finally {
      setLoading(false);
    }
  };

  const stats = useMemo(() => computeTalentBuildStats(trees), [trees]);
  const shareUrl = useMemo(
    () => encodeWowForeverTalentUrl(selectedClass, trees, talentVersion),
    [selectedClass, trees, talentVersion]
  );

  const activeTree = trees[activeTreeIdx];
  const activeTreePts = activeTree ? activeTree.plannedPoints ?? activeTree.points : 0;

  const inspectedTree = selectedNode ? trees[selectedNode.treeIdx] : undefined;
  const inspectedNode =
    selectedNode && inspectedTree ? inspectedTree.talents[selectedNode.nodeIdx] : undefined;

  const addCheck = useMemo(
    () =>
      selectedNode
        ? canAddTalentPoint(trees, selectedNode.treeIdx, selectedNode.nodeIdx)
        : { allowed: false },
    [trees, selectedNode]
  );
  const removeCheck = useMemo(
    () =>
      selectedNode
        ? canRemoveTalentPoint(trees, selectedNode.treeIdx, selectedNode.nodeIdx)
        : { allowed: false },
    [trees, selectedNode]
  );

  const handleCopyUrl = async () => {
    try {
      await Clipboard.setStringAsync(shareUrl);
      setCopiedFlash(true);
      setTimeout(() => setCopiedFlash(false), 2000);
    } catch {}
  };

  const handleShareUrl = async () => {
    try {
      await Share.share({
        message: `WoW: Forever ${selectedClass} (${stats.split}, Req. Lv. ${stats.requiredLevel}): ${shareUrl}`,
        url: shareUrl,
      });
    } catch {}
  };

  const handleSendToChat = () => {
    if (!trees.length) return;
    const payload = formatTalentBuildForChat(selectedClass, trees, chatNote, talentVersion);
    setChatNote('');
    setSelectedNode(null);
    onSendToChat(payload);
    onClose();
  };

  const plannerMode =
    stats.hasBaseline && stats.isPureAdditionFromBaseline && stats.hasChangesFromBaseline
      ? 'plan'
      : undefined;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          {/* Top Header */}
          <View style={calcStyles.header}>
            <View style={styles.flex}>
              <View style={calcStyles.titleRow}>
                <Text style={styles.headerCharName} numberOfLines={1}>
                  Talent Calculator
                </Text>
                <TouchableOpacity
                  style={calcStyles.classChip}
                  onPress={() => setShowClassPicker((prev) => !prev)}
                >
                  <Text style={calcStyles.classChipText}>{selectedClass} ▾</Text>
                </TouchableOpacity>
              </View>
              <View style={calcStyles.statsRow}>
                <Text style={calcStyles.splitText}>{stats.split || '0/0/0'}</Text>
                <Text style={calcStyles.statDot}>•</Text>
                <Text style={calcStyles.pointsText}>
                  {stats.totalPoints}/{MAX_TALENT_POINTS} pts
                </Text>
                <Text style={calcStyles.statDot}>•</Text>
                <View style={calcStyles.reqLevelPill}>
                  <Text style={calcStyles.reqLevelText}>Req. Lv. {stats.requiredLevel}</Text>
                </View>
              </View>
            </View>
            <TouchableOpacity style={[styles.modalBtn, styles.closeBtn]} onPress={onClose}>
              <Text style={styles.closeBtnText}>Close</Text>
            </TouchableOpacity>
          </View>

          {/* Optional Class Switcher Strip */}
          {showClassPicker && (
            <View style={calcStyles.classBar}>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={calcStyles.classBarContent}
              >
                {FOREVER_CLASSES.map((cls) => {
                  const active = cls === selectedClass;
                  const isMine = cls === normalizedBaselineClass;
                  return (
                    <TouchableOpacity
                      key={cls}
                      style={[
                        calcStyles.classOption,
                        active && calcStyles.classOptionActive,
                      ]}
                      onPress={() => handleSwitchClass(cls)}
                    >
                      <Text
                        style={[
                          calcStyles.classOptionText,
                          active && calcStyles.classOptionTextActive,
                        ]}
                      >
                        {cls}
                        {isMine ? ' ★' : ''}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          )}

          {/* Main Talent Tree Body */}
          <ScrollView
            style={styles.flex}
            contentContainerStyle={calcStyles.bodyContent}
            keyboardShouldPersistTaps="handled"
          >
            {loading ? (
              <View style={calcStyles.centerBox}>
                <ActivityIndicator size="large" color="#f5b041" />
                <Text style={calcStyles.centerText}>
                  Loading WoW: Forever {selectedClass} talent trees...
                </Text>
              </View>
            ) : loadError ? (
              <View style={calcStyles.centerBox}>
                <Text style={calcStyles.errorText}>{loadError}</Text>
                <TouchableOpacity
                  style={styles.primaryBtn}
                  onPress={() => handleSwitchClass(selectedClass)}
                >
                  <Text style={styles.primaryBtnText}>Retry</Text>
                </TouchableOpacity>
              </View>
            ) : trees.length > 0 ? (
              <>
                <View style={calcStyles.hintBar}>
                  <Text style={calcStyles.hintText}>
                    Tap any talent to view tooltip & add/remove points
                  </Text>
                  <Text style={calcStyles.remainingText}>
                    {stats.remainingPoints} left
                  </Text>
                </View>

                <VisualTalentTree
                  trees={trees}
                  plannerMode={plannerMode}
                  interactiveMode
                  selectedTreeIdx={activeTreeIdx}
                  selectedNodeKey={
                    inspectedNode ? inspectedNode.nodeKey || inspectedNode.name : undefined
                  }
                  onSelectTreeIdx={(idx) => {
                    setActiveTreeIdx(idx);
                    setSelectedNode(null);
                  }}
                  onPressNode={(treeIdx, nodeIdx) => setSelectedNode({ treeIdx, nodeIdx })}
                />
              </>
            ) : null}
          </ScrollView>

          {/* Bottom Sticky Utility + Send-to-Chat Dock */}
          <View style={calcStyles.footerDock}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={calcStyles.actionRow}
            >
              <TouchableOpacity
                style={[
                  calcStyles.toolChip,
                  activeTreePts <= 0 && calcStyles.toolChipDisabled,
                ]}
                disabled={activeTreePts <= 0}
                onPress={() => {
                  setTrees((prev) => resetTalentTree(prev, activeTreeIdx));
                  setSelectedNode(null);
                }}
              >
                <Text style={calcStyles.toolChipText}>
                  Reset {activeTree ? shortTreeName(activeTree.name) : 'Tree'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  calcStyles.toolChip,
                  stats.totalPoints <= 0 && calcStyles.toolChipDisabled,
                ]}
                disabled={stats.totalPoints <= 0}
                onPress={() => {
                  setTrees((prev) => resetAllTalentTrees(prev));
                  setSelectedNode(null);
                }}
              >
                <Text style={calcStyles.toolChipText}>Reset All</Text>
              </TouchableOpacity>

              {stats.hasBaseline && (
                <TouchableOpacity
                  style={[
                    calcStyles.toolChip,
                    !stats.hasChangesFromBaseline && calcStyles.toolChipDisabled,
                  ]}
                  disabled={!stats.hasChangesFromBaseline}
                  onPress={() => {
                    setTrees((prev) => resetTalentTreesToBaseline(prev));
                    setSelectedNode(null);
                  }}
                >
                  <Text style={calcStyles.toolChipText}>My Current</Text>
                </TouchableOpacity>
              )}

              <TouchableOpacity
                style={[
                  calcStyles.toolChip,
                  calcStyles.copyChip,
                  copiedFlash && calcStyles.copyChipDone,
                ]}
                onPress={handleCopyUrl}
              >
                <Text
                  style={[
                    calcStyles.copyChipText,
                    copiedFlash && { color: '#86efac' },
                  ]}
                >
                  {copiedFlash ? 'Copied Link ✓' : 'Copy Link'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity style={calcStyles.toolChip} onPress={handleShareUrl}>
                <Text style={calcStyles.toolChipText}>Share ↗</Text>
              </TouchableOpacity>
            </ScrollView>

            <View style={calcStyles.sendRow}>
              <TextInput
                style={calcStyles.noteInput}
                placeholder="Ask the agent about this build (optional)..."
                placeholderTextColor="#64748b"
                value={chatNote}
                onChangeText={setChatNote}
                returnKeyType="send"
                onSubmitEditing={handleSendToChat}
              />
              <TouchableOpacity
                style={[
                  calcStyles.sendBtn,
                  !trees.length && { opacity: 0.45 },
                ]}
                disabled={!trees.length}
                onPress={handleSendToChat}
              >
                <Text style={calcStyles.sendBtnText}>Send to Chat</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Interactive Talent Tooltip + Point Assignment Editor Overlay */}
          {selectedNode && inspectedTree && inspectedNode && (
            <Pressable
              style={styles.sheetOverlay}
              onPress={() => setSelectedNode(null)}
            >
              <Pressable style={calcStyles.editorCard} onPress={(e) => e.stopPropagation()}>
                {(() => {
                  const maxR = inspectedNode.maxRank || 1;
                  const eff = getEffectiveRank(inspectedNode);
                  const base = inspectedNode.rank || 0;
                  const iconUri =
                    inspectedNode.iconUrl ||
                    getIconUrl(inspectedNode.icon || 'inv_misc_questionmark');
                  const reqPts = ((inspectedNode.row || 1) - 1) * 5;
                  const blockedAddMsg =
                    !addCheck.allowed && eff < maxR ? addCheck.reason : undefined;
                  const blockedRemoveMsg =
                    !removeCheck.allowed && eff > 0 ? removeCheck.reason : undefined;

                  return (
                    <>
                      <View style={calcStyles.editorHeader}>
                        <Image source={{ uri: iconUri }} style={calcStyles.editorIcon} />
                        <View style={styles.flex}>
                          <Text style={calcStyles.editorTitle}>{inspectedNode.name}</Text>
                          <Text style={calcStyles.editorSub}>
                            Rank {eff}/{maxR} • {inspectedTree.name} (Tier {inspectedNode.row || 1}
                            {reqPts > 0 ? `, req ${reqPts} pts` : ''})
                          </Text>
                          {stats.hasBaseline && base !== eff ? (
                            <Text style={calcStyles.baselineDiffText}>
                              Current character: {base}/{maxR} (
                              {eff > base ? `+${eff - base}` : `${eff - base}`})
                            </Text>
                          ) : null}
                        </View>
                        <TouchableOpacity
                          style={calcStyles.closeIconBtn}
                          onPress={() => setSelectedNode(null)}
                        >
                          <Text style={calcStyles.closeIconText}>✕</Text>
                        </TouchableOpacity>
                      </View>

                      <ScrollView style={calcStyles.editorDescScroll}>
                        {inspectedNode.description ? (
                          <View style={{ gap: 4 }}>
                            {eff === 0 ? (
                              <Text style={calcStyles.rankHeading}>Rank 1:</Text>
                            ) : null}
                            <Text style={calcStyles.editorDescText}>
                              {inspectedNode.description}
                            </Text>
                          </View>
                        ) : null}

                        {inspectedNode.nextRankDescription ? (
                          <View style={calcStyles.nextRankBox}>
                            <Text style={calcStyles.rankHeading}>Next Rank:</Text>
                            <Text style={calcStyles.nextRankText}>
                              {inspectedNode.nextRankDescription}
                            </Text>
                          </View>
                        ) : null}
                      </ScrollView>

                      {/* Rule Lock Warnings */}
                      {blockedAddMsg ? (
                        <View style={calcStyles.lockBanner}>
                          <Text style={calcStyles.lockBannerText}>
                            Cannot add: {blockedAddMsg}
                          </Text>
                        </View>
                      ) : null}
                      {blockedRemoveMsg ? (
                        <View style={calcStyles.lockBanner}>
                          <Text style={calcStyles.lockBannerText}>
                            Cannot remove: {blockedRemoveMsg}
                          </Text>
                        </View>
                      ) : null}

                      {/* Point Assignment Controls */}
                      <View style={calcStyles.stepperRow}>
                        <TouchableOpacity
                          style={[
                            calcStyles.stepBtn,
                            calcStyles.stepMinusBtn,
                            !removeCheck.allowed && calcStyles.stepBtnDisabled,
                          ]}
                          disabled={!removeCheck.allowed}
                          onPress={() =>
                            setTrees((prev) =>
                              applyTalentChange(
                                prev,
                                selectedNode.treeIdx,
                                selectedNode.nodeIdx,
                                'remove'
                              )
                            )
                          }
                        >
                          <Text style={calcStyles.stepBtnLabel}>−</Text>
                        </TouchableOpacity>

                        <View style={calcStyles.stepReadout}>
                          <Text style={calcStyles.stepRankNum}>
                            {eff} / {maxR}
                          </Text>
                          <Text style={calcStyles.stepRankCaption}>
                            {stats.totalPoints}/{MAX_TALENT_POINTS} • Lv.{stats.requiredLevel}
                          </Text>
                        </View>

                        <TouchableOpacity
                          style={[
                            calcStyles.stepBtn,
                            calcStyles.stepPlusBtn,
                            !addCheck.allowed && calcStyles.stepBtnDisabled,
                          ]}
                          disabled={!addCheck.allowed}
                          onPress={() =>
                            setTrees((prev) =>
                              applyTalentChange(
                                prev,
                                selectedNode.treeIdx,
                                selectedNode.nodeIdx,
                                'add'
                              )
                            )
                          }
                        >
                          <Text style={[calcStyles.stepBtnLabel, { color: '#11161f' }]}>+</Text>
                        </TouchableOpacity>

                        {maxR > 1 && (
                          <TouchableOpacity
                            style={[
                              calcStyles.maxBtn,
                              !addCheck.allowed && calcStyles.stepBtnDisabled,
                            ]}
                            disabled={!addCheck.allowed}
                            onPress={() =>
                              setTrees((prev) =>
                                applyTalentChange(
                                  prev,
                                  selectedNode.treeIdx,
                                  selectedNode.nodeIdx,
                                  'max'
                                )
                              )
                            }
                          >
                            <Text style={calcStyles.maxBtnText}>Max</Text>
                          </TouchableOpacity>
                        )}
                      </View>
                    </>
                  );
                })()}
              </Pressable>
            </Pressable>
          )}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

const calcStyles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: '#121721',
    borderBottomWidth: 1,
    borderBottomColor: '#232c3d',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  classChip: {
    backgroundColor: '#1b2434',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 7,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  classChipText: {
    color: '#f5b041',
    fontSize: 12,
    fontWeight: '700',
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 3,
  },
  splitText: {
    color: '#e2e8f0',
    fontSize: 12.5,
    fontWeight: '800',
  },
  statDot: {
    color: '#475569',
    fontSize: 12,
  },
  pointsText: {
    color: '#94a3b8',
    fontSize: 12,
    fontWeight: '600',
  },
  reqLevelPill: {
    backgroundColor: '#1c2b1e',
    borderWidth: 1,
    borderColor: '#2f5d38',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  reqLevelText: {
    color: '#86efac',
    fontSize: 11.5,
    fontWeight: '700',
  },
  classBar: {
    backgroundColor: '#0f141d',
    borderBottomWidth: 1,
    borderBottomColor: '#232c3d',
  },
  classBarContent: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 6,
  },
  classOption: {
    backgroundColor: '#171d29',
    borderWidth: 1,
    borderColor: '#2a3447',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  classOptionActive: {
    backgroundColor: '#2a2214',
    borderColor: '#f5b041',
  },
  classOptionText: {
    color: '#cbd5e1',
    fontSize: 12.5,
    fontWeight: '600',
  },
  classOptionTextActive: {
    color: '#f5b041',
    fontWeight: '800',
  },
  bodyContent: {
    padding: 12,
    paddingBottom: 20,
    gap: 8,
  },
  hintBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  hintText: {
    color: '#94a3b8',
    fontSize: 11.5,
  },
  remainingText: {
    color: '#f5b041',
    fontSize: 11.5,
    fontWeight: '700',
  },
  centerBox: {
    paddingVertical: 60,
    alignItems: 'center',
    gap: 12,
  },
  centerText: {
    color: '#94a3b8',
    fontSize: 13.5,
  },
  errorText: {
    color: '#fca5a5',
    fontSize: 13.5,
    textAlign: 'center',
  },
  footerDock: {
    backgroundColor: '#121721',
    borderTopWidth: 1,
    borderTopColor: '#232c3d',
    paddingTop: 8,
    paddingBottom: 10,
    paddingHorizontal: 12,
    gap: 8,
  },
  actionRow: {
    gap: 7,
    alignItems: 'center',
  },
  toolChip: {
    backgroundColor: '#1a2130',
    borderWidth: 1,
    borderColor: '#2d3748',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  toolChipDisabled: {
    opacity: 0.38,
  },
  toolChipText: {
    color: '#cbd5e1',
    fontSize: 12,
    fontWeight: '600',
  },
  copyChip: {
    backgroundColor: '#15273d',
    borderColor: '#38bdf8',
  },
  copyChipDone: {
    backgroundColor: '#132d1f',
    borderColor: '#4ade80',
  },
  copyChipText: {
    color: '#7dd3fc',
    fontSize: 12,
    fontWeight: '700',
  },
  sendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  noteInput: {
    flex: 1,
    backgroundColor: '#0e131b',
    borderWidth: 1,
    borderColor: '#2a3548',
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 9,
    color: '#f1f5f9',
    fontSize: 13,
  },
  sendBtn: {
    backgroundColor: '#f5b041',
    borderRadius: 10,
    paddingHorizontal: 13,
    paddingVertical: 10,
  },
  sendBtnText: {
    color: '#11161f',
    fontSize: 13,
    fontWeight: '800',
  },
  editorCard: {
    width: '92%',
    maxWidth: 420,
    backgroundColor: '#121824',
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#f5b041',
    padding: 14,
    gap: 10,
  },
  editorHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  editorIcon: {
    width: 44,
    height: 44,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: '#f5b041',
    backgroundColor: '#0c1017',
  },
  editorTitle: {
    color: '#f8fafc',
    fontSize: 15.5,
    fontWeight: '800',
  },
  editorSub: {
    color: '#f5b041',
    fontSize: 12,
    fontWeight: '600',
    marginTop: 1,
  },
  baselineDiffText: {
    color: '#7dd3fc',
    fontSize: 11.5,
    fontWeight: '600',
    marginTop: 2,
  },
  closeIconBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: '#1d2636',
  },
  closeIconText: {
    color: '#cbd5e1',
    fontSize: 14,
    fontWeight: '700',
  },
  editorDescScroll: {
    maxHeight: 165,
  },
  rankHeading: {
    color: '#94a3b8',
    fontSize: 11.5,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  editorDescText: {
    color: '#e2e8f0',
    fontSize: 13,
    lineHeight: 18.5,
  },
  nextRankBox: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#232e42',
    gap: 3,
  },
  nextRankText: {
    color: '#93c5fd',
    fontSize: 12.5,
    lineHeight: 17.5,
  },
  lockBanner: {
    backgroundColor: '#2c1d12',
    borderWidth: 1,
    borderColor: '#b45309',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  lockBannerText: {
    color: '#fcd34d',
    fontSize: 12,
    fontWeight: '600',
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingTop: 4,
  },
  stepBtn: {
    width: 52,
    height: 44,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepMinusBtn: {
    backgroundColor: '#272f40',
    borderWidth: 1,
    borderColor: '#475569',
  },
  stepPlusBtn: {
    backgroundColor: '#f5b041',
  },
  stepBtnDisabled: {
    opacity: 0.32,
  },
  stepBtnLabel: {
    color: '#f8fafc',
    fontSize: 24,
    fontWeight: '800',
    lineHeight: 26,
  },
  stepReadout: {
    flex: 1,
    alignItems: 'center',
  },
  stepRankNum: {
    color: '#f8fafc',
    fontSize: 17,
    fontWeight: '800',
  },
  stepRankCaption: {
    color: '#94a3b8',
    fontSize: 11,
    fontWeight: '600',
  },
  maxBtn: {
    height: 44,
    paddingHorizontal: 13,
    borderRadius: 10,
    backgroundColor: '#1e3a5f',
    borderWidth: 1,
    borderColor: '#38bdf8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  maxBtnText: {
    color: '#bae6fd',
    fontSize: 13,
    fontWeight: '800',
  },
});
