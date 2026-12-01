import React, { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { EntityTooltipCard } from './components';
import { styles } from './styles';
import {
  CharacterMemory,
  CharacterProfile,
  EntityRef,
  EquippedItem,
} from './types';

type SheetTab = 'character' | 'talents' | 'skills' | 'reputation';

const LEFT_SLOTS: { type: string; label: string }[] = [
  { type: 'HEAD', label: 'Head' },
  { type: 'NECK', label: 'Neck' },
  { type: 'SHOULDER', label: 'Shldr' },
  { type: 'BACK', label: 'Back' },
  { type: 'CHEST', label: 'Chest' },
  { type: 'SHIRT', label: 'Shirt' },
  { type: 'TABARD', label: 'Tabard' },
  { type: 'WRIST', label: 'Wrist' },
];

const RIGHT_SLOTS: { type: string; label: string }[] = [
  { type: 'HANDS', label: 'Hands' },
  { type: 'WAIST', label: 'Waist' },
  { type: 'LEGS', label: 'Legs' },
  { type: 'FEET', label: 'Feet' },
  { type: 'FINGER_1', label: 'Ring 1' },
  { type: 'FINGER_2', label: 'Ring 2' },
  { type: 'TRINKET_1', label: 'Trink 1' },
  { type: 'TRINKET_2', label: 'Trink 2' },
];

const WEAPON_SLOTS: { type: string; label: string }[] = [
  { type: 'MAIN_HAND', label: 'Main' },
  { type: 'OFF_HAND', label: 'Off' },
  { type: 'RANGED', label: 'Ranged' },
];

const QUALITY_BORDER_COLORS: Record<string, string> = {
  poor: '#9d9d9d',
  common: '#e2e8f0',
  uncommon: '#1eff00',
  rare: '#0070dd',
  epic: '#a335ee',
  legendary: '#ff8000',
};

const STANDING_COLORS: Record<string, string> = {
  exalted: '#00d1b2',
  revered: '#22c55e',
  honored: '#10b981',
  friendly: '#84cc16',
  neutral: '#eab308',
  unfriendly: '#f97316',
  hostile: '#ef4444',
  hated: '#dc2626',
};

function formatRelativeAge(ts?: number): string {
  if (!ts) return 'Not synced yet';
  const mins = Math.max(0, Math.round((Date.now() - ts) / 60000));
  if (mins < 1) return 'Synced just now';
  if (mins < 60) return `Synced ${mins}m ago`;
  const hrs = Math.round(mins / 60);
  return `Synced ${hrs}h ago`;
}

function GearSlotTile({
  slotLabel,
  item,
  onPress,
}: {
  slotLabel: string;
  item?: EquippedItem;
  onPress: () => void;
}) {
  const borderColor = item
    ? QUALITY_BORDER_COLORS[item.quality.toLowerCase()] || '#475569'
    : '#2a3240';

  return (
    <Pressable
      style={[styles.gearSlotBtn, { borderColor }]}
      onPress={item ? onPress : undefined}
    >
      {item?.iconUrl ? (
        <Image source={{ uri: item.iconUrl }} style={styles.gearSlotImg} />
      ) : item ? (
        <Text style={[styles.gearSlotEmptyText, { color: borderColor }]} numberOfLines={2}>
          {item.name}
        </Text>
      ) : (
        <Text style={styles.gearSlotEmptyText}>{slotLabel}</Text>
      )}
    </Pressable>
  );
}

export function CharacterSheetModal({
  visible,
  profile,
  memory,
  syncing,
  syncError,
  onRefresh,
  onOpenSettings,
  onClose,
}: {
  visible: boolean;
  profile: CharacterProfile | null;
  memory: CharacterMemory;
  syncing: boolean;
  syncError?: string;
  onRefresh: () => void;
  onOpenSettings: () => void;
  onClose: () => void;
}) {
  const [activeTab, setActiveTab] = useState<SheetTab>('character');
  const [inspectedEntity, setInspectedEntity] = useState<EntityRef | null>(null);

  const equipMap = new Map<string, EquippedItem>();
  if (profile?.equipment) {
    for (const item of profile.equipment) {
      equipMap.set(item.slotType.toUpperCase(), item);
    }
  }

  const displayName = profile?.fullName || memory.characterName || 'WoW: Forever Hero';
  const displayLevel = profile?.level ? String(profile.level) : memory.level || '?';
  const displayClass = profile?.charClass || memory.charClass || '';
  const displaySpec = profile?.spec || memory.spec || '';
  const displayRace = profile?.race || memory.race || '';
  const displayFaction = profile?.faction || memory.faction || '';
  const displayRegion = profile?.region || memory.region || '';
  const displayRuleset = profile?.ruleset || memory.ruleset || '';

  const subtitle = [
    displayLevel !== '?' ? `Lv.${displayLevel}` : '',
    displayFaction,
    displayRace,
    displaySpec,
    displayClass,
    [displayRegion, displayRuleset].filter(Boolean).join(' '),
  ]
    .filter(Boolean)
    .join(' • ');

  const openItemTooltip = (item: EquippedItem) => {
    setInspectedEntity({
      type: 'item',
      id: String(item.itemId || '0'),
      name: item.name,
      icon: 'inv_misc_questionmark',
      iconUrl: item.iconUrl,
      quality: item.quality,
      enchantments: item.enchantments,
    });
  };

  const primaryProfs = (profile?.professions || []).filter((p) => p.category === 'primary');
  const secondaryProfs = (profile?.professions || []).filter((p) => p.category === 'secondary');

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <View style={styles.modalHeader}>
          <View style={styles.avatarWrap}>
            {profile?.avatarUrl ? (
              <Image source={{ uri: profile.avatarUrl }} style={styles.avatarImg} />
            ) : (
              <View style={styles.avatarFallback}>
                <Text style={styles.avatarFallbackText}>
                  {(displayName[0] || 'W').toUpperCase()}
                </Text>
              </View>
            )}
            <View style={styles.avatarLevelBadge}>
              <Text style={styles.avatarLevelText}>{displayLevel}</Text>
            </View>
          </View>
          <View style={styles.flex}>
            <Text style={styles.headerCharName} numberOfLines={1}>
              {displayName}
              {profile?.guildName ? `  <${profile.guildName}>` : ''}
            </Text>
            <Text style={styles.modalSub} numberOfLines={1}>
              {subtitle || 'Connect your WoW: Forever character in Settings'}
            </Text>
          </View>
          <TouchableOpacity style={styles.modalBtn} onPress={onRefresh} disabled={syncing}>
            {syncing ? (
              <ActivityIndicator color="#f5b041" size="small" />
            ) : (
              <Text style={styles.editBtn}>↻ Sync</Text>
            )}
          </TouchableOpacity>
          <TouchableOpacity style={[styles.modalBtn, styles.closeBtn]} onPress={onClose}>
            <Text style={styles.closeBtnText}>Close</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.sheetTabs}>
          {(
            [
              { id: 'character', label: 'Character' },
              { id: 'talents', label: 'Talents' },
              { id: 'skills', label: 'Skills' },
              { id: 'reputation', label: 'Reputation' },
            ] as { id: SheetTab; label: string }[]
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <TouchableOpacity
                key={tab.id}
                style={[styles.sheetTab, active && styles.sheetTabActive]}
                onPress={() => setActiveTab(tab.id)}
              >
                <Text style={[styles.sheetTabText, active && styles.sheetTabTextActive]}>
                  {tab.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <ScrollView contentContainerStyle={styles.setupContainer}>
          {syncError ? (
            <View style={[styles.sectionCard, { borderColor: '#7f2932', backgroundColor: '#241418' }]}>
              <Text style={styles.disconnectBtnText}>{syncError}</Text>
            </View>
          ) : null}

          {!profile ? (
            <View style={styles.sectionCard}>
              <Text style={styles.cardTitle}>Connect Live WoW: Forever Armory</Text>
              <Text style={styles.subtitle}>
                Enter your WoW: Forever Character Name (First + Last), Region, Ruleset, and your
                Cloudflare Armory Proxy URL in Settings to automatically pull your portrait, gear,
                stats, talents, professions, and reputations.
              </Text>
              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={() => {
                  onClose();
                  onOpenSettings();
                }}
              >
                <Text style={styles.primaryBtnText}>Open Armory Settings</Text>
              </TouchableOpacity>
            </View>
          ) : null}

          {profile && activeTab === 'character' && (
            <>
              <View style={styles.paperDollRow}>
                <View style={styles.paperDollCol}>
                  {LEFT_SLOTS.map((slot) => {
                    const item = equipMap.get(slot.type);
                    return (
                      <GearSlotTile
                        key={slot.type}
                        slotLabel={slot.label}
                        item={item}
                        onPress={() => item && openItemTooltip(item)}
                      />
                    );
                  })}
                </View>

                <View style={styles.paperDollCenter}>
                  <View style={styles.cardHeaderRow}>
                    {profile.equippedItemLevel ? (
                      <Text style={styles.badge}>iLvl {profile.equippedItemLevel}</Text>
                    ) : null}
                    {profile.talentSplit ? (
                      <Text style={styles.badge}>{profile.talentSplit}</Text>
                    ) : null}
                  </View>
                  {profile.mainRenderUrl || profile.insetUrl || profile.avatarUrl ? (
                    <Image
                      source={{
                        uri: profile.mainRenderUrl || profile.insetUrl || profile.avatarUrl,
                      }}
                      style={styles.paperDollRender}
                      resizeMode="contain"
                    />
                  ) : (
                    <View style={[styles.centerLoader, { padding: 12 }]}>
                      <Text style={styles.subtitle}>Tap any gear slot for tooltips</Text>
                    </View>
                  )}
                  <Text style={styles.modalSub}>Tap any equipped item for live tooltip</Text>
                </View>

                <View style={styles.paperDollCol}>
                  {RIGHT_SLOTS.map((slot) => {
                    const item = equipMap.get(slot.type);
                    return (
                      <GearSlotTile
                        key={slot.type}
                        slotLabel={slot.label}
                        item={item}
                        onPress={() => item && openItemTooltip(item)}
                      />
                    );
                  })}
                </View>
              </View>

              <View style={styles.weaponRow}>
                {WEAPON_SLOTS.map((slot) => {
                  const item = equipMap.get(slot.type);
                  return (
                    <GearSlotTile
                      key={slot.type}
                      slotLabel={slot.label}
                      item={item}
                      onPress={() => item && openItemTooltip(item)}
                    />
                  );
                })}
              </View>

              {profile.stats && (
                <View style={styles.sectionCard}>
                  <Text style={styles.cardTitle}>Attributes & Combat Stats</Text>
                  <View style={styles.statGrid}>
                    {profile.stats.health !== undefined && (
                      <View style={styles.statBox}>
                        <Text style={styles.statLabel}>Health</Text>
                        <Text style={[styles.statVal, { color: '#4ade80' }]}>
                          {profile.stats.health.toLocaleString()}
                        </Text>
                      </View>
                    )}
                    {profile.stats.power !== undefined && (
                      <View style={styles.statBox}>
                        <Text style={styles.statLabel}>{profile.stats.powerType || 'Power'}</Text>
                        <Text style={[styles.statVal, { color: '#60a5fa' }]}>
                          {profile.stats.power.toLocaleString()}
                        </Text>
                      </View>
                    )}
                    {profile.stats.stamina !== undefined && (
                      <View style={styles.statBox}>
                        <Text style={styles.statLabel}>Stamina</Text>
                        <Text style={styles.statVal}>{profile.stats.stamina}</Text>
                      </View>
                    )}
                    {profile.stats.intellect !== undefined && (
                      <View style={styles.statBox}>
                        <Text style={styles.statLabel}>Intellect</Text>
                        <Text style={styles.statVal}>{profile.stats.intellect}</Text>
                      </View>
                    )}
                    {profile.stats.spirit !== undefined && (
                      <View style={styles.statBox}>
                        <Text style={styles.statLabel}>Spirit</Text>
                        <Text style={styles.statVal}>{profile.stats.spirit}</Text>
                      </View>
                    )}
                    {profile.stats.strength !== undefined && (
                      <View style={styles.statBox}>
                        <Text style={styles.statLabel}>Strength</Text>
                        <Text style={styles.statVal}>{profile.stats.strength}</Text>
                      </View>
                    )}
                    {profile.stats.agility !== undefined && (
                      <View style={styles.statBox}>
                        <Text style={styles.statLabel}>Agility</Text>
                        <Text style={styles.statVal}>{profile.stats.agility}</Text>
                      </View>
                    )}
                    {profile.stats.armor !== undefined && (
                      <View style={styles.statBox}>
                        <Text style={styles.statLabel}>Armor</Text>
                        <Text style={styles.statVal}>{profile.stats.armor.toLocaleString()}</Text>
                      </View>
                    )}
                    {profile.stats.spellPower !== undefined && profile.stats.spellPower > 0 && (
                      <View style={styles.statBox}>
                        <Text style={styles.statLabel}>Spell Power</Text>
                        <Text style={[styles.statVal, { color: '#c084fc' }]}>
                          {profile.stats.spellPower}
                        </Text>
                      </View>
                    )}
                    {profile.stats.attackPower !== undefined && profile.stats.attackPower > 0 && (
                      <View style={styles.statBox}>
                        <Text style={styles.statLabel}>Attack Power</Text>
                        <Text style={[styles.statVal, { color: '#fb923c' }]}>
                          {profile.stats.attackPower}
                        </Text>
                      </View>
                    )}
                    {profile.stats.spellCrit !== undefined && (
                      <View style={styles.statBox}>
                        <Text style={styles.statLabel}>Spell Crit</Text>
                        <Text style={styles.statVal}>{profile.stats.spellCrit}%</Text>
                      </View>
                    )}
                    {profile.stats.meleeCrit !== undefined && (
                      <View style={styles.statBox}>
                        <Text style={styles.statLabel}>Melee Crit</Text>
                        <Text style={styles.statVal}>{profile.stats.meleeCrit}%</Text>
                      </View>
                    )}
                    {profile.stats.dodge !== undefined && (
                      <View style={styles.statBox}>
                        <Text style={styles.statLabel}>Dodge</Text>
                        <Text style={styles.statVal}>{profile.stats.dodge}%</Text>
                      </View>
                    )}
                    {profile.stats.parry !== undefined && profile.stats.parry > 0 && (
                      <View style={styles.statBox}>
                        <Text style={styles.statLabel}>Parry</Text>
                        <Text style={styles.statVal}>{profile.stats.parry}%</Text>
                      </View>
                    )}
                  </View>
                </View>
              )}
            </>
          )}

          {profile && activeTab === 'talents' && (
            <>
              <View style={styles.sectionCard}>
                <View style={styles.cardHeaderRow}>
                  <Text style={styles.cardTitle}>
                    {displaySpec || displayClass || 'Talent Build'}
                  </Text>
                  {profile.talentSplit ? (
                    <Text style={styles.badge}>{profile.talentSplit}</Text>
                  ) : null}
                </View>
                {displayClass ? (
                  <TouchableOpacity
                    style={styles.linkBtn}
                    onPress={() =>
                      Linking.openURL(`https://wowforevertalent.com/${displayClass.toLowerCase()}`)
                    }
                  >
                    <Text style={styles.linkBtnText}>Open WoW: Forever Talent Calculator ↗</Text>
                  </TouchableOpacity>
                ) : null}
              </View>

              {profile.talentTrees.length === 0 ? (
                <View style={styles.sectionCard}>
                  <Text style={styles.subtitle}>
                    No talent allocations returned yet by Blizzard&apos;s Armory snapshot.
                  </Text>
                </View>
              ) : (
                profile.talentTrees.map((tree) => (
                  <View key={tree.name} style={styles.sectionCard}>
                    <View style={styles.cardHeaderRow}>
                      <Text style={styles.cardTitle}>{tree.name}</Text>
                      <Text style={styles.badge}>{tree.points} pts</Text>
                    </View>
                    {tree.talents.length === 0 ? (
                      <Text style={styles.modalSub}>No points spent in this tree.</Text>
                    ) : (
                      <View style={styles.pillRowWrap}>
                        {tree.talents.map((t) => (
                          <Pressable
                            key={`${tree.name}-${t.id}-${t.name}`}
                            style={styles.selectChip}
                            onPress={() =>
                              setInspectedEntity({
                                type: 'spell',
                                id: String(t.spellId || '0'),
                                name: t.name,
                                icon: 'inv_misc_questionmark',
                              })
                            }
                          >
                            <Text style={styles.selectChipText}>
                              {t.name} ({t.rank})
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                    )}
                  </View>
                ))
              )}
            </>
          )}

          {profile && activeTab === 'skills' && (
            <>
              <View style={styles.sectionCard}>
                <Text style={styles.cardTitle}>Primary Professions</Text>
                {primaryProfs.length === 0 ? (
                  <Text style={styles.subtitle}>No primary professions synced yet.</Text>
                ) : (
                  primaryProfs.map((prof) => {
                    const pct = Math.min(
                      100,
                      Math.round((prof.skillPoints / Math.max(1, prof.maxSkillPoints)) * 100)
                    );
                    return (
                      <View key={prof.name} style={{ gap: 4 }}>
                        <View style={styles.cardHeaderRow}>
                          <Text style={styles.msgText}>
                            {prof.name}
                            {prof.tierName ? ` (${prof.tierName})` : ''}
                          </Text>
                          <Text style={styles.badge}>
                            {prof.skillPoints} / {prof.maxSkillPoints}
                          </Text>
                        </View>
                        <View style={styles.barTrack}>
                          <View style={[styles.barFill, { width: `${pct}%`, backgroundColor: '#3b82f6' }]} />
                        </View>
                        {prof.recipeCount ? (
                          <Text style={styles.modalSub}>{prof.recipeCount} known recipes</Text>
                        ) : null}
                      </View>
                    );
                  })
                )}
              </View>

              <View style={styles.sectionCard}>
                <Text style={styles.cardTitle}>Secondary Skills</Text>
                {secondaryProfs.length === 0 ? (
                  <Text style={styles.subtitle}>No secondary skills synced yet.</Text>
                ) : (
                  secondaryProfs.map((prof) => {
                    const pct = Math.min(
                      100,
                      Math.round((prof.skillPoints / Math.max(1, prof.maxSkillPoints)) * 100)
                    );
                    return (
                      <View key={prof.name} style={{ gap: 4 }}>
                        <View style={styles.cardHeaderRow}>
                          <Text style={styles.msgText}>{prof.name}</Text>
                          <Text style={styles.badge}>
                            {prof.skillPoints} / {prof.maxSkillPoints}
                          </Text>
                        </View>
                        <View style={styles.barTrack}>
                          <View style={[styles.barFill, { width: `${pct}%`, backgroundColor: '#f5b041' }]} />
                        </View>
                      </View>
                    );
                  })
                )}
              </View>
            </>
          )}

          {profile && activeTab === 'reputation' && (
            <View style={styles.sectionCard}>
              <Text style={styles.cardTitle}>Faction Reputations</Text>
              {profile.reputations.length === 0 ? (
                <Text style={styles.subtitle}>No reputations synced yet.</Text>
              ) : (
                profile.reputations.map((rep) => {
                  const color = STANDING_COLORS[rep.standing.toLowerCase()] || '#94a3b8';
                  const pct =
                    rep.max > 0
                      ? Math.min(100, Math.max(4, Math.round((rep.value / rep.max) * 100)))
                      : 100;
                  return (
                    <View key={`${rep.id}-${rep.name}`} style={{ gap: 4, marginBottom: 4 }}>
                      <View style={styles.cardHeaderRow}>
                        <Text style={[styles.msgText, styles.flex]} numberOfLines={1}>
                          {rep.name}
                        </Text>
                        <Text style={[styles.cardAction, { color }]}>
                          {rep.standing} ({rep.value.toLocaleString()}/{rep.max.toLocaleString()})
                        </Text>
                      </View>
                      <View style={styles.barTrack}>
                        <View style={[styles.barFill, { width: `${pct}%`, backgroundColor: color }]} />
                      </View>
                    </View>
                  );
                })
              )}
            </View>
          )}

          <Text style={[styles.modalSub, { textAlign: 'center', marginTop: 6 }]}>
            {formatRelativeAge(profile?.fetchedAt)} • Official WoW: Forever Armory
          </Text>
        </ScrollView>

        {inspectedEntity && (
          <Pressable style={styles.sheetOverlay} onPress={() => setInspectedEntity(null)}>
            <EntityTooltipCard
              entity={inspectedEntity}
              characterLevel={displayLevel !== '?' ? displayLevel : undefined}
              characterClass={displayClass || undefined}
              onClose={() => setInspectedEntity(null)}
            />
          </Pressable>
        )}
      </SafeAreaView>
    </Modal>
  );
}
