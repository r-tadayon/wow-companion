import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator, Image, Linking, Modal, Pressable, ScrollView, Share,
  Text, TextInput, TouchableOpacity, View, useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { FOREVER_REGIONS, FOREVER_RULESETS } from './armory';
import { lookupSingleAuctionItem } from './auction';
import { VisualGearPaperDoll } from './gearPaperDoll';
import { getIconUrl } from './markdown';
import { buildInlineMapCleanupJs, styles } from './styles';
import { VisualTalentTree } from './talentTree';
import {
  AuctionItemPrice,
  CharacterMemory,
  ChatMessage,
  EntityRef,
  GearLoadoutCardData,
  MapCardData,
  ModelOption,
  TalentCardData,
} from './types';
import {
  CLASSIC_DB_USER_AGENT,
  normalizeQualityName,
  resolveClassicEntity,
  resolveSpellRankForLevel,
} from './wowdb';

export function MessageCards({
  message,
  onExpandMap,
  onExpandTalent,
  onEditTalent,
  onExpandGear,
  onSelectEntity,
  onSelectAuction,
}: {
  message: ChatMessage;
  onExpandMap: (map: MapCardData) => void;
  onExpandTalent?: (talent: TalentCardData) => void;
  onEditTalent?: (talent: TalentCardData) => void;
  onExpandGear?: (gear: GearLoadoutCardData) => void;
  onSelectEntity?: (entity: EntityRef) => void;
  onSelectAuction?: (itemName: string) => void;
}) {
  const { width: winWidth, height: winHeight } = useWindowDimensions();
  const mapHeight = Math.round(Math.min(480, Math.max(255, Math.min((winWidth - 48) * 0.82, winHeight * 0.36))));
  return (
    <>
      {message.mapCard && (
        <View style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <Text style={styles.cardTitle}>
              {message.mapCard.zone} ({message.mapCard.x}, {message.mapCard.y})
            </Text>
            <TouchableOpacity
              onPress={() =>
                Share.share({
                  message: `/way ${message.mapCard!.x} ${message.mapCard!.y} ${message.mapCard!.label}`,
                })
              }
            >
              <Text style={styles.cardAction}>Share /way</Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.cardSub}>{message.mapCard.label}</Text>
          <View style={[styles.inlineMapWrapper, { height: mapHeight }]}>
            <WebView
              source={{ uri: message.mapCard.url }}
              style={styles.webview}
              containerStyle={styles.webview}
              scrollEnabled={false}
              injectedJavaScriptBeforeContentLoaded={buildInlineMapCleanupJs(mapHeight)}
              injectedJavaScript={buildInlineMapCleanupJs(mapHeight)}
            />
            <Pressable style={styles.mapTouchOverlay} onPress={() => onExpandMap(message.mapCard!)}>
              <View style={styles.expandBadge}>
                <Text style={styles.expandBadgeText}>Tap to Expand Interactive Map</Text>
              </View>
            </Pressable>
          </View>
        </View>
      )}
      {message.talentCard && (
        <View style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <Text style={styles.cardTitle}>
              {message.talentCard.charClass}: {message.talentCard.title}
            </Text>
            <Text style={styles.badge}>{message.talentCard.split}</Text>
          </View>
          {message.talentCard.notes ? (
            <Text style={styles.cardSub}>{message.talentCard.notes}</Text>
          ) : null}
          {message.talentCard.trees && message.talentCard.trees.length > 0 ? (
            <View style={{ paddingHorizontal: 8, paddingBottom: 8 }}>
              <VisualTalentTree
                trees={message.talentCard.trees}
                plannerMode={message.talentCard.mode}
                compact
                onSelectTalent={(entity) => onSelectEntity?.(entity)}
                onExpand={onExpandTalent ? () => onExpandTalent(message.talentCard!) : undefined}
              />
            </View>
          ) : null}
          <View style={styles.splitBtnRow}>
            {onEditTalent ? (
              <TouchableOpacity
                style={[styles.linkBtn, styles.flex]}
                onPress={() => onEditTalent(message.talentCard!)}
              >
                <Text style={[styles.linkBtnText, { color: '#f5b041' }]}>
                  Edit in Calculator
                </Text>
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity
              style={[
                styles.linkBtn,
                styles.flex,
                onEditTalent ? styles.leftDivider : undefined,
              ]}
              onPress={() => Linking.openURL(message.talentCard!.url)}
            >
              <Text style={styles.linkBtnText}>wowforevertalent.com ↗</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
      {message.gearCard && (
        <View style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <Text style={styles.cardTitle}>{message.gearCard.title}</Text>
            {message.gearCard.targetLevel ? (
              <Text style={styles.badge}>Lv.{message.gearCard.targetLevel}</Text>
            ) : null}
          </View>
          {message.gearCard.notes ? (
            <Text style={styles.cardSub}>{message.gearCard.notes}</Text>
          ) : null}
          <View style={{ paddingHorizontal: 8, paddingBottom: 8 }}>
            <VisualGearPaperDoll
              items={message.gearCard.items}
              renderUrl={message.gearCard.characterRenderUrl}
              topBadges={[
                `${message.gearCard.items.filter((i) => i.isPlanned).length} Upgrades`,
              ]}
              footerHint="Cyan dot = upgrade • Tap slot"
              compact
              onSelectItem={(entity) => onSelectEntity?.(entity)}
            />
          </View>
          {onExpandGear ? (
            <TouchableOpacity style={styles.linkBtn} onPress={() => onExpandGear(message.gearCard!)}>
              <Text style={styles.linkBtnText}>Expand Full Gear Checklist & Sources ↗</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      )}
      {message.auctionCard && (
        <View style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <Text style={styles.cardTitle}>AH: {message.auctionCard.itemName}</Text>
            {message.auctionCard.region ? (
              <Text style={styles.badge}>
                {[message.auctionCard.region, message.auctionCard.ruleset, message.auctionCard.faction]
                  .filter(Boolean)
                  .join(' ')}
              </Text>
            ) : null}
          </View>
          {message.auctionCard.summary ? (
            <Text style={styles.cardSub}>{message.auctionCard.summary}</Text>
          ) : null}
          {message.auctionCard.items && message.auctionCard.items.length > 0 ? (
            <View>
              {message.auctionCard.items.slice(0, 6).map((item) => (
                <Pressable
                  key={`ah-${item.id}`}
                  style={styles.ahListRow}
                  onPress={() => onSelectAuction?.(item.name)}
                >
                  <View style={styles.flex}>
                    <Text
                      style={[
                        styles.msgText,
                        {
                          fontWeight: '700',
                          color:
                            QUALITY_TEXT_COLORS[item.quality.toLowerCase()] || '#f8fafc',
                        },
                      ]}
                      numberOfLines={1}
                    >
                      {item.name}
                    </Text>
                    <Text style={styles.modalSub}>
                      {item.quantity.toLocaleString()} avail ({item.auctionsCount} listings) • Mkt {item.marketFormatted}
                    </Text>
                  </View>
                  <Text style={styles.ahPriceText}>{item.minBuyoutFormatted}</Text>
                </Pressable>
              ))}
              <Pressable
                style={{ paddingHorizontal: 10, paddingVertical: 6 }}
                onPress={() => Linking.openURL('https://umbralmarket.com/forever')}
              >
                <Text style={[styles.modalSub, { color: '#60a5fa' }]}>
                  Data by Umbral Market ↗
                </Text>
              </Pressable>
            </View>
          ) : null}
          <View style={styles.splitBtnRow}>
            <TouchableOpacity style={[styles.linkBtn, styles.flex]} onPress={() => Linking.openURL(message.auctionCard!.url)}>
              <Text style={styles.linkBtnText}>BootyBayBroker ↗</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.linkBtn, styles.flex, styles.leftDivider]} onPress={() => Linking.openURL(message.auctionCard!.altUrl)}>
              <Text style={styles.linkBtnText}>ForeverGoblin ↗</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
    </>
  );
}

export function ExpandedMapModal({ map, onClose }: { map: MapCardData | null; onClose: () => void }) {
  return (
    <Modal visible={map !== null} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <View style={styles.modalHeader}>
          <View style={styles.flex}>
            <Text style={styles.headerText} numberOfLines={1}>{map?.zone} ({map?.x}, {map?.y})</Text>
            <Text style={styles.modalSub} numberOfLines={1}>{map?.label}</Text>
          </View>
          <TouchableOpacity style={styles.modalBtn} onPress={() => map && Share.share({ message: `/way ${map.x} ${map.y} ${map.label}` })}>
            <Text style={styles.cardAction}>/way</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.modalBtn, styles.closeBtn]} onPress={onClose}>
            <Text style={styles.closeBtnText}>Close</Text>
          </TouchableOpacity>
        </View>
        {map && <WebView source={{ uri: map.url }} style={styles.flex} />}
      </SafeAreaView>
    </Modal>
  );
}
export function ModelPickerModal({
  visible, models, selectedModel, onSelect, onOpenCredits, onClose,
}: {
  visible: boolean; models: ModelOption[]; selectedModel: string;
  onSelect: (id: string) => void; onOpenCredits?: () => void; onClose: () => void;
}) {
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <View style={styles.modalHeader}>
          <Text style={styles.title}>Select AI Model</Text>
          <TouchableOpacity style={styles.modalBtn} onPress={onClose}>
            <Text style={styles.editBtn}>Done</Text>
          </TouchableOpacity>
        </View>
        <ScrollView contentContainerStyle={styles.setupContainer}>
          <Text style={styles.subtitle}>
            &quot;Free&quot; models work with a $0 OpenRouter balance. &quot;Credits&quot; models use your OpenRouter credit balance for faster or deeper responses.
          </Text>
          {models.map((opt) => {
            const active = opt.id === selectedModel;
            return (
              <TouchableOpacity
                key={opt.id}
                style={[styles.modelOptionCard, active && styles.modelOptionActive]}
                onPress={() => { onSelect(opt.id); onClose(); }}
              >
                <View style={styles.cardHeaderRow}>
                  <Text style={styles.cardTitle}>{opt.label}</Text>
                  <Text style={styles.badge}>{opt.badge}</Text>
                </View>
                <Text style={styles.cardSub}>{opt.description}</Text>
              </TouchableOpacity>
            );
          })}
          {onOpenCredits ? (
            <TouchableOpacity style={styles.linkBtn} onPress={onOpenCredits}>
              <Text style={styles.linkBtnText}>Manage OpenRouter Credits ↗</Text>
            </TouchableOpacity>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

export function SettingsModal({
  visible,
  apiKey,
  memory,
  syncingArmory,
  armoryStatus,
  onSaveMemory,
  onSyncArmory,
  onOpenCredits,
  onDisconnect,
  onClose,
}: {
  visible: boolean;
  apiKey: string;
  memory: CharacterMemory;
  syncingArmory?: boolean;
  armoryStatus?: string;
  onSaveMemory: (nextMemory: CharacterMemory) => void;
  onSyncArmory: (
    characterName: string,
    region: string,
    ruleset: string
  ) => Promise<void>;
  onOpenCredits?: () => void;
  onDisconnect: () => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<CharacterMemory>(memory);
  const [profInput, setProfInput] = useState('');
  const [goalsInput, setGoalsInput] = useState('');

  useEffect(() => {
    if (visible) {
      setDraft(memory);
      setProfInput(memory.professions.join(', '));
      setGoalsInput(memory.goals.join(', '));
    }
  }, [visible, memory]);

  const maskedKey = apiKey.length > 8 ? `${apiKey.slice(0, 4)}••••${apiKey.slice(-4)}` : '••••••••';
  const selectedRegion = (draft.region || 'US').toUpperCase();
  const selectedRuleset = draft.ruleset || 'PvP';

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <View style={styles.modalHeader}>
          <Text style={styles.title}>Settings & Character</Text>
          <TouchableOpacity style={styles.modalBtn} onPress={onClose}>
            <Text style={styles.editBtn}>Close</Text>
          </TouchableOpacity>
        </View>
        <ScrollView contentContainerStyle={styles.setupContainer}>
          <Text style={styles.label}>AI Account Connection (Encrypted on Device)</Text>
          <View style={styles.connectedBox}>
            <View style={styles.flex}>
              <Text style={styles.cardTitle}>OpenRouter (Signed In)</Text>
              <Text style={styles.modalSub}>Session Key: {maskedKey}</Text>
            </View>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {onOpenCredits ? (
                <TouchableOpacity style={styles.modalBtn} onPress={onOpenCredits}>
                  <Text style={styles.editBtn}>Credits ↗</Text>
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity style={styles.disconnectBtn} onPress={onDisconnect}>
                <Text style={styles.disconnectBtnText}>Sign Out</Text>
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.sectionCard}>
            <Text style={styles.cardTitle}>WoW: Forever Character Sync</Text>
            <Text style={styles.subtitle}>
              Enter your WoW: Forever First + Last name, region, and ruleset. Your portrait,
              level, class, gear, stats, talents, professions, and reputations sync automatically.
            </Text>

            <Text style={styles.label}>Character Name (First Last)</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g., Tamsin Oakhollow"
              placeholderTextColor="#555"
              autoCapitalize="words"
              value={draft.characterName || ''}
              onChangeText={(v) => setDraft({ ...draft, characterName: v })}
            />

            <Text style={styles.label}>Region</Text>
            <View style={styles.pillRowWrap}>
              {FOREVER_REGIONS.map((reg) => {
                const active = selectedRegion === reg;
                return (
                  <TouchableOpacity
                    key={reg}
                    style={[styles.selectChip, active && styles.selectChipActive]}
                    onPress={() => setDraft({ ...draft, region: reg })}
                  >
                    <Text style={[styles.selectChipText, active && styles.selectChipTextActive]}>
                      {reg}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={styles.label}>Ruleset</Text>
            <View style={styles.pillRowWrap}>
              {FOREVER_RULESETS.map((rs) => {
                const active = selectedRuleset.toLowerCase() === rs.toLowerCase();
                return (
                  <TouchableOpacity
                    key={rs}
                    style={[styles.selectChip, active && styles.selectChipActive]}
                    onPress={() => setDraft({ ...draft, ruleset: rs })}
                  >
                    <Text style={[styles.selectChipText, active && styles.selectChipTextActive]}>
                      {rs}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {armoryStatus ? (
              <Text style={styles.modalSub}>{armoryStatus}</Text>
            ) : null}

            <TouchableOpacity
              style={styles.primaryBtn}
              disabled={Boolean(syncingArmory)}
              onPress={() =>
                onSyncArmory(
                  (draft.characterName || '').trim(),
                  selectedRegion,
                  selectedRuleset
                )
              }
            >
              <Text style={styles.primaryBtnText}>
                {syncingArmory ? 'Syncing from WoW: Forever Armory...' : 'Save & Sync Character'}
              </Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.subtitle}>
            Optional notes & manual fallback (auto-filled when Armory sync is active):
          </Text>
          <View style={styles.row}>
            <View style={styles.halfCol}>
              <Text style={styles.label}>Faction</Text>
              <TextInput style={styles.input} placeholder="Alliance / Horde" placeholderTextColor="#555" value={draft.faction} onChangeText={(v) => setDraft({ ...draft, faction: v })} />
            </View>
            <View style={styles.halfCol}>
              <Text style={styles.label}>Race</Text>
              <TextInput style={styles.input} placeholder="e.g., Night Elf" placeholderTextColor="#555" value={draft.race} onChangeText={(v) => setDraft({ ...draft, race: v })} />
            </View>
          </View>
          <View style={styles.row}>
            <View style={styles.halfCol}>
              <Text style={styles.label}>Class</Text>
              <TextInput style={styles.input} placeholder="e.g., Druid" placeholderTextColor="#555" value={draft.charClass} onChangeText={(v) => setDraft({ ...draft, charClass: v })} />
            </View>
            <View style={styles.halfCol}>
              <Text style={styles.label}>Spec</Text>
              <TextInput style={styles.input} placeholder="e.g., Restoration" placeholderTextColor="#555" value={draft.spec} onChangeText={(v) => setDraft({ ...draft, spec: v })} />
            </View>
          </View>
          <View style={styles.row}>
            <View style={styles.halfCol}>
              <Text style={styles.label}>Level</Text>
              <TextInput style={styles.input} keyboardType="numeric" placeholder="e.g., 30" placeholderTextColor="#555" value={draft.level} onChangeText={(v) => setDraft({ ...draft, level: v })} />
            </View>
            <View style={styles.halfCol}>
              <Text style={styles.label}>Playstyle</Text>
              <TextInput style={styles.input} placeholder="e.g., Dungeon healing" placeholderTextColor="#555" value={draft.playstyle} onChangeText={(v) => setDraft({ ...draft, playstyle: v })} />
            </View>
          </View>
          <Text style={styles.label}>Professions (comma-separated)</Text>
          <TextInput style={styles.input} placeholder="e.g., Herbalism, Alchemy, Cooking" placeholderTextColor="#555" value={profInput} onChangeText={setProfInput} />
          <Text style={styles.label}>Current Goals (comma-separated)</Text>
          <TextInput style={styles.input} placeholder="e.g., Hit 40 for mount, Level Cooking" placeholderTextColor="#555" value={goalsInput} onChangeText={setGoalsInput} />
          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={() =>
              onSaveMemory({
                ...draft,
                characterName: (draft.characterName || '').trim(),
                faction: draft.faction.trim(),
                race: draft.race.trim(),
                charClass: draft.charClass.trim(),
                spec: draft.spec.trim(),
                level: draft.level.trim(),
                region: selectedRegion,
                ruleset: selectedRuleset,
                professions: profInput.split(',').map((s) => s.trim()).filter(Boolean),
                playstyle: draft.playstyle.trim(),
                goals: goalsInput.split(',').map((s) => s.trim()).filter(Boolean),
                notes: draft.notes.trim(),
              })
            }
          >
            <Text style={styles.primaryBtnText}>Save Settings</Text>
          </TouchableOpacity>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const QUALITY_TEXT_COLORS: Record<string, string> = {
  poor: '#9d9d9d',
  common: '#ffffff',
  uncommon: '#1eff00',
  rare: '#3b82f6',
  epic: '#c084fc',
  legendary: '#fb923c',
};

function parseTooltipHtml(html: string): string {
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
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function EntityTooltipCard({
  entity,
  characterLevel,
  characterClass,
  onClose,
}: {
  entity: EntityRef;
  characterLevel?: string;
  characterClass?: string;
  onClose: () => void;
}) {
  const [activeEntity, setActiveEntity] = useState<EntityRef>(entity);
  const [rankLabel, setRankLabel] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const [body, setBody] = useState('');

  useEffect(() => {
    setActiveEntity(entity);
    setRankLabel(entity.metaSubtitle);
    let cancelled = false;

    if (entity.tooltipLines && entity.tooltipLines.length > 0) {
      setLoading(false);
      setBody(entity.tooltipLines.join('\n'));
      return;
    }

    setLoading(true);
    setBody('');

    (async () => {
      try {
        let target: EntityRef = entity;
        let cachedBody = '';

        if (target.type === 'spell') {
          const rankMatch = await resolveSpellRankForLevel(
            target.name,
            characterLevel,
            characterClass
          );
          if (cancelled) return;
          if (rankMatch) {
            target = {
              ...target,
              id: rankMatch.id,
              name: rankMatch.name || target.name,
              icon:
                rankMatch.icon && rankMatch.icon !== 'inv_misc_questionmark'
                  ? rankMatch.icon
                  : target.icon,
            };
            setActiveEntity(target);
            setRankLabel(rankMatch.rankLabel);
          }
        }

        if (!target.id || target.id === '0') {
          const resolved = await resolveClassicEntity(target.type, target.name);
          if (cancelled) return;
          if (resolved) {
            target = {
              ...target,
              type: resolved.type,
              id: resolved.id,
              name: resolved.name,
              icon: resolved.icon,
              quality: resolved.quality,
            };
            cachedBody = resolved.tooltip || '';
            setActiveEntity(target);
          }
        }

        if (target.id && target.id !== '0') {
          let data: any = null;
          try {
            const res = await fetch(
              `https://nether.wowhead.com/tooltip/${target.type}/${target.id}?dataEnv=16`,
              { headers: { 'User-Agent': CLASSIC_DB_USER_AGENT, Accept: 'application/json' } }
            );
            if (res.ok) data = await res.json();
          } catch {}
          if (!data || data?.error) {
            const res = await fetch(
              `https://nether.wowhead.com/classic/tooltip/${target.type}/${target.id}`,
              { headers: { 'User-Agent': CLASSIC_DB_USER_AGENT, Accept: 'application/json' } }
            );
            data = await res.json().catch(() => null);
          }
          if (cancelled) return;
          const cleaned = data?.tooltip ? parseTooltipHtml(String(data.tooltip)) : cachedBody;
          if (data?.icon || data?.quality !== undefined) {
            setActiveEntity((prev) => ({
              ...prev,
              icon: data?.icon ? String(data.icon).toLowerCase() : prev.icon,
              quality:
                prev.type === 'item' && data?.quality !== undefined
                  ? normalizeQualityName(data.quality)
                  : prev.quality,
            }));
          }
          setBody(cleaned || `${target.name} (WoW: Forever ID: ${target.id})`);
        } else {
          setBody(cachedBody || `${target.name} (Live WoW: Forever DB tooltip unavailable offline)`);
        }
      } catch {
        if (!cancelled) {
          setBody(
            entity.id && entity.id !== '0'
              ? `${entity.name} (Classic ID: ${entity.id})`
              : `${entity.name} (Live Classic DB tooltip unavailable offline)`
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => { cancelled = true; };
  }, [entity, characterLevel, characterClass]);

  const titleColor = activeEntity.quality
    ? QUALITY_TEXT_COLORS[activeEntity.quality.toLowerCase()] || '#f5b041'
    : '#60a5fa';
  const numericId = Number(activeEntity.id);
  const hasNumericId = Boolean(activeEntity.id && activeEntity.id !== '0' && Number.isFinite(numericId) && numericId > 0);
  const dbUrl = hasNumericId
    ? `https://www.wowhead.com/forever/${activeEntity.type}=${activeEntity.id}`
    : `https://www.wowhead.com/forever/search?q=${encodeURIComponent(activeEntity.name)}`;
  const iconUri = activeEntity.iconUrl || getIconUrl(activeEntity.icon);
  const bodyLines = body.split('\n').filter((l) => l.trim().length > 0);

  return (
    <Pressable style={[styles.tooltipCard, { borderColor: titleColor }]} onPress={() => {}}>
      <View style={styles.tooltipHeader}>
        <Image
          source={{ uri: iconUri }}
          style={[styles.tooltipIconLarge, { borderColor: titleColor }]}
        />
        <View style={styles.flex}>
          <Text style={[styles.tooltipTitle, { color: titleColor }]}>{activeEntity.name}</Text>
          <Text style={styles.tooltipMeta}>
            {rankLabel ||
              (activeEntity.type === 'spell'
                ? 'WoW: Forever Spell / Talent'
                : `WoW: Forever Item (${activeEntity.quality || 'item'})`)}
            {hasNumericId ? ` • ID ${activeEntity.id}` : ''}
          </Text>
        </View>
      </View>
      {activeEntity.enchantments && activeEntity.enchantments.length > 0 ? (
        <View style={{ gap: 2 }}>
          {activeEntity.enchantments.map((ench, idx) => (
            <Text key={`ench-${idx}`} style={styles.tooltipEnchant}>
              {ench}
            </Text>
          ))}
        </View>
      ) : null}
      {loading ? (
        <ActivityIndicator color="#f5b041" style={{ marginVertical: 14 }} />
      ) : (
        <ScrollView style={{ maxHeight: 280 }}>
          <View style={{ gap: 3 }}>
            {bodyLines.map((line, idx) => {
              const isGreen = /^(equip:|use:|chance on hit:|set:|\(\d+\) set:)/i.test(line.trim());
              const isGold = /^".*"$/.test(line.trim()) || /^next rank:/i.test(line.trim());
              return (
                <Text
                  key={`tl-${idx}`}
                  style={[
                    styles.tooltipBody,
                    isGreen ? { color: '#1eff00' } : undefined,
                    isGold ? { color: '#f5b041', marginTop: 4 } : undefined,
                  ]}
                >
                  {line}
                </Text>
              );
            })}
          </View>
        </ScrollView>
      )}
      <View style={styles.tooltipActions}>
        <TouchableOpacity
          style={[styles.modalBtn, styles.flex, { alignItems: 'center' }]}
          onPress={() => Linking.openURL(dbUrl)}
        >
          <Text style={styles.editBtn}>Open Classic DB ↗</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.modalBtn, styles.closeBtn]} onPress={onClose}>
          <Text style={styles.closeBtnText}>Close</Text>
        </TouchableOpacity>
      </View>
    </Pressable>
  );
}

export function EntityTooltipModal({
  entity,
  characterLevel,
  characterClass,
  onClose,
}: {
  entity: EntityRef | null;
  characterLevel?: string;
  characterClass?: string;
  onClose: () => void;
}) {
  return (
    <Modal visible={entity !== null} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.tooltipBackdrop} onPress={onClose}>
        {entity && (
          <EntityTooltipCard
            entity={entity}
            characterLevel={characterLevel}
            characterClass={characterClass}
            onClose={onClose}
          />
        )}
      </Pressable>
    </Modal>
  );
}

export function AuctionPreviewModal({
  itemName,
  region,
  ruleset,
  faction,
  onClose,
}: {
  itemName: string | null;
  region?: string;
  ruleset?: string;
  faction?: string;
  onClose: () => void;
}) {
  const [loading, setLoading] = useState(false);
  const [priceData, setPriceData] = useState<AuctionItemPrice | null>(null);

  useEffect(() => {
    if (!itemName) return;
    let cancelled = false;
    setLoading(true);
    setPriceData(null);
    lookupSingleAuctionItem(itemName, { region, ruleset, faction })
      .then((res) => {
        if (!cancelled) setPriceData(res);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [itemName, region, ruleset, faction]);

  const titleColor = priceData?.quality
    ? QUALITY_TEXT_COLORS[priceData.quality.toLowerCase()] || '#fcd34d'
    : '#fcd34d';
  const houseLabel = [
    priceData?.region || (region || 'US').toUpperCase(),
    priceData?.ruleset || ruleset || 'PvP',
    priceData?.faction || faction || 'Alliance',
  ]
    .filter(Boolean)
    .join(' • ');
  const scannedAge = priceData?.scannedAt
    ? `Updated ${Math.max(1, Math.round((Date.now() - priceData.scannedAt) / 60000))}m ago`
    : '';
  const bbbUrl =
    priceData?.bootyBayUrl ||
    `https://bootybaybroker.com/?search=${encodeURIComponent(itemName || '')}`;

  return (
    <Modal visible={itemName !== null} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.tooltipBackdrop} onPress={onClose}>
        <Pressable style={[styles.tooltipCard, { borderColor: '#d4a946' }]} onPress={() => {}}>
          {itemName && (
            <>
              <View style={{ gap: 2 }}>
                <TouchableOpacity
                  onPress={() => priceData?.umbralUrl && Linking.openURL(priceData.umbralUrl)}
                >
                  <Text style={[styles.tooltipTitle, { color: titleColor }]}>
                    {priceData?.name || itemName}
                  </Text>
                </TouchableOpacity>
                <Text style={styles.tooltipMeta}>
                  WoW: Forever Auction House • {houseLabel}
                </Text>
              </View>

              {loading ? (
                <ActivityIndicator color="#f5b041" style={{ marginVertical: 18 }} />
              ) : priceData ? (
                <View style={{ gap: 10 }}>
                  <View style={styles.statGrid}>
                    <View style={styles.statBox}>
                      <Text style={styles.statLabel}>Lowest Buyout</Text>
                      <Text style={styles.ahPriceText}>{priceData.minBuyoutFormatted}</Text>
                    </View>
                    <View style={styles.statBox}>
                      <Text style={styles.statLabel}>Market Value</Text>
                      <Text style={styles.statVal}>{priceData.marketFormatted}</Text>
                    </View>
                    <View style={styles.statBox}>
                      <Text style={styles.statLabel}>Median</Text>
                      <Text style={styles.statVal}>{priceData.medianFormatted}</Text>
                    </View>
                    <View style={styles.statBox}>
                      <Text style={styles.statLabel}>Available</Text>
                      <Text style={styles.statVal}>
                        {priceData.quantity.toLocaleString()} ({priceData.auctionsCount})
                      </Text>
                    </View>
                    {priceData.soldPerDay !== undefined && (
                      <View style={styles.statBox}>
                        <Text style={styles.statLabel}>Sold / Day</Text>
                        <Text style={styles.statVal}>{priceData.soldPerDay}</Text>
                      </View>
                    )}
                    {priceData.avgSaleFormatted && (
                      <View style={styles.statBox}>
                        <Text style={styles.statLabel}>Avg Sale</Text>
                        <Text style={styles.statVal}>{priceData.avgSaleFormatted}</Text>
                      </View>
                    )}
                  </View>

                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <TouchableOpacity onPress={() => Linking.openURL('https://umbralmarket.com/forever')}>
                      <Text style={[styles.modalSub, { color: '#60a5fa' }]}>
                        Data by Umbral Market ↗
                      </Text>
                    </TouchableOpacity>
                    {scannedAge ? <Text style={styles.modalSub}>{scannedAge}</Text> : null}
                  </View>
                </View>
              ) : (
                <Text style={styles.tooltipBody}>
                  No active listings found for &quot;{itemName}&quot; on {houseLabel} right now.
                </Text>
              )}

              <View style={styles.tooltipActions}>
                <TouchableOpacity
                  style={[styles.modalBtn, styles.flex, { alignItems: 'center' }]}
                  onPress={() => Linking.openURL(bbbUrl)}
                >
                  <Text style={styles.editBtn}>BootyBayBroker ↗</Text>
                </TouchableOpacity>
                {priceData?.umbralUrl ? (
                  <TouchableOpacity
                    style={[styles.modalBtn, styles.flex, { alignItems: 'center' }]}
                    onPress={() => Linking.openURL(priceData.umbralUrl)}
                  >
                    <Text style={styles.editBtn}>Umbral Market ↗</Text>
                  </TouchableOpacity>
                ) : null}
                <TouchableOpacity style={[styles.modalBtn, styles.closeBtn]} onPress={onClose}>
                  <Text style={styles.closeBtnText}>Close</Text>
                </TouchableOpacity>
              </View>
            </>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}
