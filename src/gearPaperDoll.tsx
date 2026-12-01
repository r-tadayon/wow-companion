import React, { useState } from 'react';
import {
  Image,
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
import { styles } from './styles';
import { EntityRef, EquippedItem, GearLoadoutCardData } from './types';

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

export function buildItemEntityRef(item: EquippedItem): EntityRef {
  const fallbackLines: string[] = [];
  if (item.source) fallbackLines.push(`Source: ${item.source}`);
  if (item.itemLevel) fallbackLines.push(`Item Level ${item.itemLevel}`);
  if (item.slotName) fallbackLines.push(item.slotName);
  if (item.stats && item.stats.length > 0) fallbackLines.push(...item.stats);

  const officialLines =
    item.tooltipLines && item.tooltipLines.length > 0
      ? item.source
        ? [`Source: ${item.source}`, ...item.tooltipLines]
        : item.tooltipLines
      : undefined;

  return {
    type: 'item',
    id: String(item.itemId || '0'),
    name: item.name,
    icon: 'inv_misc_questionmark',
    iconUrl: item.iconUrl,
    quality: item.quality,
    enchantments: item.enchantments,
    tooltipLines: officialLines,
    metaSubtitle: item.isPlanned
      ? `Planned Upgrade (${item.quality || 'item'})${item.source ? ` • ${item.source}` : ''}`
      : `WoW: Forever Item (${item.quality || 'item'})`,
  };
}

function GearSlotTile({
  slotLabel,
  item,
  compact,
  onPress,
}: {
  slotLabel: string;
  item?: EquippedItem;
  compact?: boolean;
  onPress: () => void;
}) {
  const borderColor = item
    ? QUALITY_BORDER_COLORS[item.quality.toLowerCase()] || '#475569'
    : '#2a3240';
  const size = compact ? 36 : 44;

  return (
    <Pressable
      style={[
        styles.gearSlotBtn,
        { borderColor, width: size, height: size, position: 'relative' },
      ]}
      onPress={item ? onPress : undefined}
    >
      {item?.iconUrl ? (
        <Image
          source={{ uri: item.iconUrl }}
          style={{ width: size - 4, height: size - 4, borderRadius: 4 }}
        />
      ) : item ? (
        <Text style={[styles.gearSlotEmptyText, { color: borderColor }]} numberOfLines={2}>
          {item.name}
        </Text>
      ) : (
        <Text style={styles.gearSlotEmptyText}>{slotLabel}</Text>
      )}
      {item?.isPlanned ? <View style={gearLocalStyles.plannedDot} /> : null}
    </Pressable>
  );
}

export function VisualGearPaperDoll({
  items,
  renderUrl,
  topBadges,
  footerHint,
  compact,
  onSelectItem,
}: {
  items: EquippedItem[];
  renderUrl?: string;
  topBadges?: string[];
  footerHint?: string;
  compact?: boolean;
  onSelectItem: (entity: EntityRef) => void;
}) {
  const equipMap = new Map<string, EquippedItem>();
  for (const item of items) {
    equipMap.set(item.slotType.toUpperCase(), item);
  }

  return (
    <View style={{ gap: 6 }}>
      <View style={styles.paperDollRow}>
        <View style={styles.paperDollCol}>
          {LEFT_SLOTS.map((slot) => {
            const item = equipMap.get(slot.type);
            return (
              <GearSlotTile
                key={slot.type}
                slotLabel={slot.label}
                item={item}
                compact={compact}
                onPress={() => item && onSelectItem(buildItemEntityRef(item))}
              />
            );
          })}
        </View>

        <View
          style={[
            styles.paperDollCenter,
            compact ? { minHeight: 310 } : undefined,
          ]}
        >
          {topBadges && topBadges.length > 0 ? (
            <View style={[styles.cardHeaderRow, { gap: 6, flexWrap: 'wrap', justifyContent: 'center' }]}>
              {topBadges.map((b, i) => (
                <Text key={`badge-${i}`} style={styles.badge}>
                  {b}
                </Text>
              ))}
            </View>
          ) : null}
          <View
            style={[
              styles.paperDollRenderWrap,
              compact ? { minHeight: 240 } : undefined,
            ]}
          >
            {renderUrl ? (
              <Image
                source={{ uri: renderUrl }}
                style={styles.paperDollRender}
                resizeMode="contain"
              />
            ) : (
              <Text style={styles.subtitle}>Tap any slot for item details</Text>
            )}
          </View>
          <Text style={styles.modalSub}>{footerHint || 'Tap any item slot for tooltip'}</Text>
        </View>

        <View style={styles.paperDollCol}>
          {RIGHT_SLOTS.map((slot) => {
            const item = equipMap.get(slot.type);
            return (
              <GearSlotTile
                key={slot.type}
                slotLabel={slot.label}
                item={item}
                compact={compact}
                onPress={() => item && onSelectItem(buildItemEntityRef(item))}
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
              compact={compact}
              onPress={() => item && onSelectItem(buildItemEntityRef(item))}
            />
          );
        })}
      </View>
    </View>
  );
}

export function ExpandedGearModal({
  gearCard,
  characterLevel,
  characterClass,
  onClose,
}: {
  gearCard: GearLoadoutCardData | null;
  characterLevel?: string;
  characterClass?: string;
  onClose: () => void;
}) {
  const [inspected, setInspected] = useState<EntityRef | null>(null);
  const plannedItems = (gearCard?.items || []).filter((i) => i.isPlanned);

  return (
    <Modal visible={gearCard !== null} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <View style={styles.modalHeader}>
          <View style={styles.flex}>
            <Text style={styles.headerCharName} numberOfLines={1}>
              {gearCard?.title || 'Planned Gear Loadout'}
            </Text>
            <Text style={styles.modalSub} numberOfLines={1}>
              {gearCard?.targetLevel ? `Target Lv.${gearCard.targetLevel} • ` : ''}
              {plannedItems.length} recommended upgrades highlighted
            </Text>
          </View>
          <TouchableOpacity style={[styles.modalBtn, styles.closeBtn]} onPress={onClose}>
            <Text style={styles.closeBtnText}>Close</Text>
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.setupContainer}>
          {gearCard?.notes ? <Text style={styles.subtitle}>{gearCard.notes}</Text> : null}

          {gearCard ? (
            <VisualGearPaperDoll
              items={gearCard.items}
              renderUrl={gearCard.characterRenderUrl}
              topBadges={[
                ...(gearCard.targetLevel ? [`Target Lv.${gearCard.targetLevel}`] : []),
                `${plannedItems.length} Upgrades`,
              ]}
              footerHint="Cyan dot = recommended upgrade"
              onSelectItem={setInspected}
            />
          ) : null}

          {plannedItems.length > 0 && (
            <View style={styles.sectionCard}>
              <Text style={styles.cardTitle}>Upgrade Checklist & Sources</Text>
              {plannedItems.map((item, idx) => {
                const color = QUALITY_BORDER_COLORS[item.quality.toLowerCase()] || '#e2e8f0';
                return (
                  <Pressable
                    key={`up-${item.slotType}-${idx}`}
                    style={gearLocalStyles.sourceRow}
                    onPress={() => setInspected(buildItemEntityRef(item))}
                  >
                    {item.iconUrl ? (
                      <Image
                        source={{ uri: item.iconUrl }}
                        style={[gearLocalStyles.sourceIcon, { borderColor: color }]}
                      />
                    ) : null}
                    <View style={styles.flex}>
                      <Text style={[styles.msgText, { color, fontWeight: '700' }]} numberOfLines={1}>
                        {item.slotName}: {item.name}
                      </Text>
                      {item.source ? (
                        <Text style={styles.modalSub} numberOfLines={2}>
                          {item.source}
                        </Text>
                      ) : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )}
        </ScrollView>

        {inspected && (
          <Pressable style={styles.sheetOverlay} onPress={() => setInspected(null)}>
            <EntityTooltipCard
              entity={inspected}
              characterLevel={characterLevel}
              characterClass={characterClass}
              onClose={() => setInspected(null)}
            />
          </Pressable>
        )}
      </SafeAreaView>
    </Modal>
  );
}

const gearLocalStyles = StyleSheet.create({
  plannedDot: {
    position: 'absolute',
    top: 2,
    right: 2,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#38bdf8',
    borderWidth: 1,
    borderColor: '#0c1017',
  },
  sourceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 4,
    borderBottomWidth: 1,
    borderBottomColor: '#222834',
  },
  sourceIcon: {
    width: 30,
    height: 30,
    borderRadius: 5,
    borderWidth: 1.5,
  },
});
