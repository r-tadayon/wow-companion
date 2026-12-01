import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator, Image, Linking, Modal, Pressable, ScrollView, Share,
  Text, TextInput, TouchableOpacity, View, useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { getIconUrl } from './markdown';
import { buildInlineMapCleanupJs, styles } from './styles';
import { CharacterMemory, ChatMessage, EntityRef, MapCardData, ModelOption } from './types';
import {
  CLASSIC_DB_USER_AGENT,
  normalizeQualityName,
  resolveClassicEntity,
  resolveSpellRankForLevel,
} from './wowdb';

export function MessageCards({
  message,
  onExpandMap,
}: {
  message: ChatMessage;
  onExpandMap: (map: MapCardData) => void;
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
            <Text style={styles.cardTitle}>{message.talentCard.charClass}: {message.talentCard.title}</Text>
            <Text style={styles.badge}>{message.talentCard.split}</Text>
          </View>
          <Text style={styles.cardSub}>{message.talentCard.notes}</Text>
          <TouchableOpacity style={styles.linkBtn} onPress={() => Linking.openURL(message.talentCard!.url)}>
            <Text style={styles.linkBtnText}>Open WoW Forever Talent Calculator</Text>
          </TouchableOpacity>
        </View>
      )}
      {message.auctionCard && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>AH: {message.auctionCard.itemName}</Text>
          <Text style={styles.cardSub}>{message.auctionCard.summary}</Text>
          <View style={styles.splitBtnRow}>
            <TouchableOpacity style={[styles.linkBtn, styles.flex]} onPress={() => Linking.openURL(message.auctionCard!.url)}>
              <Text style={styles.linkBtnText}>BootyBayBroker</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.linkBtn, styles.flex, styles.leftDivider]} onPress={() => Linking.openURL(message.auctionCard!.altUrl)}>
              <Text style={styles.linkBtnText}>ForeverGoblin</Text>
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
  visible, models, selectedModel, onSelect, onClose,
}: {
  visible: boolean; models: ModelOption[]; selectedModel: string;
  onSelect: (id: string) => void; onClose: () => void;
}) {
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <View style={styles.modalHeader}>
          <Text style={styles.title}>Your Google Gemini Models</Text>
          <TouchableOpacity style={styles.modalBtn} onPress={onClose}>
            <Text style={styles.editBtn}>Done</Text>
          </TouchableOpacity>
        </View>
        <ScrollView contentContainerStyle={styles.setupContainer}>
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
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

export function SettingsModal({
  visible, apiKey, memory, onSaveMemory, onDisconnect, onClose,
}: {
  visible: boolean; apiKey: string; memory: CharacterMemory;
  onSaveMemory: (nextMemory: CharacterMemory) => void;
  onDisconnect: () => void; onClose: () => void;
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
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <View style={styles.modalHeader}>
          <Text style={styles.title}>Settings & Memory</Text>
          <TouchableOpacity style={styles.modalBtn} onPress={onClose}>
            <Text style={styles.editBtn}>Close</Text>
          </TouchableOpacity>
        </View>
        <ScrollView contentContainerStyle={styles.setupContainer}>
          <Text style={styles.label}>Google Account Connection (Encrypted in Android Keystore)</Text>
          <View style={styles.connectedBox}>
            <View>
              <Text style={styles.cardTitle}>Google AI Studio (Gemini)</Text>
              <Text style={styles.modalSub}>Key: {maskedKey}</Text>
            </View>
            <TouchableOpacity style={styles.disconnectBtn} onPress={onDisconnect}>
              <Text style={styles.disconnectBtnText}>Disconnect</Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.subtitle}>Companion updates memory in chat, or edit below.</Text>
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
              <Text style={styles.label}>Region & Ruleset</Text>
              <TextInput style={styles.input} placeholder="e.g., US / PvP" placeholderTextColor="#555" value={[draft.region, draft.ruleset].filter(Boolean).join(' ')} onChangeText={(v) => { const [reg = '', rul = ''] = v.split(/\s+/); setDraft({ ...draft, region: reg, ruleset: rul }); }} />
            </View>
          </View>
          <Text style={styles.label}>Professions (comma-separated)</Text>
          <TextInput style={styles.input} placeholder="e.g., Herbalism, Alchemy, Cooking" placeholderTextColor="#555" value={profInput} onChangeText={setProfInput} />
          <Text style={styles.label}>Playstyle</Text>
          <TextInput style={styles.input} placeholder="e.g., Solo questing, dungeon healing" placeholderTextColor="#555" value={draft.playstyle} onChangeText={(v) => setDraft({ ...draft, playstyle: v })} />
          <Text style={styles.label}>Current Goals (comma-separated)</Text>
          <TextInput style={styles.input} placeholder="e.g., Hit 40 for mount, Level Cooking" placeholderTextColor="#555" value={goalsInput} onChangeText={setGoalsInput} />
          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={() => onSaveMemory({ ...draft, faction: draft.faction.trim(), race: draft.race.trim(), charClass: draft.charClass.trim(), spec: draft.spec.trim(), level: draft.level.trim(), region: draft.region.trim(), ruleset: draft.ruleset.trim(), professions: profInput.split(',').map((s) => s.trim()).filter(Boolean), playstyle: draft.playstyle.trim(), goals: goalsInput.split(',').map((s) => s.trim()).filter(Boolean), notes: draft.notes.trim() })}
          >
            <Text style={styles.primaryBtnText}>Save Memory</Text>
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
  const [activeEntity, setActiveEntity] = useState<EntityRef | null>(entity);
  const [rankLabel, setRankLabel] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const [body, setBody] = useState('');

  useEffect(() => {
    setActiveEntity(entity);
    setRankLabel(undefined);
    if (!entity) return;
    let cancelled = false;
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
          const res = await fetch(`https://nether.wowhead.com/classic/tooltip/${target.type}/${target.id}`, {
            headers: { 'User-Agent': CLASSIC_DB_USER_AGENT, Accept: 'application/json' },
          });
          const data = await res.json();
          if (cancelled) return;
          const cleaned = data?.tooltip ? parseTooltipHtml(String(data.tooltip)) : cachedBody;
          if (data?.icon || data?.quality !== undefined) {
            setActiveEntity((prev) =>
              prev
                ? {
                    ...prev,
                    icon: data?.icon ? String(data.icon).toLowerCase() : prev.icon,
                    quality:
                      prev.type === 'item' && data?.quality !== undefined
                        ? normalizeQualityName(data.quality)
                        : prev.quality,
                  }
                : prev
            );
          }
          setBody(cleaned || `${target.name} (Classic ID: ${target.id})`);
        } else {
          setBody(cachedBody || `${target.name} (Live Classic DB tooltip unavailable offline)`);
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

  const shown = activeEntity || entity;
  const titleColor = shown?.quality
    ? QUALITY_TEXT_COLORS[shown.quality.toLowerCase()] || '#f5b041'
    : '#60a5fa';
  const hasNumericId = Boolean(shown?.id && shown.id !== '0');
  const dbUrl = shown
    ? hasNumericId
      ? `https://www.wowhead.com/classic/${shown.type}=${shown.id}`
      : `https://www.wowhead.com/classic/search?q=${encodeURIComponent(shown.name)}`
    : '';

  return (
    <Modal visible={shown !== null} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.tooltipBackdrop} onPress={onClose}>
        <Pressable style={[styles.tooltipCard, { borderColor: titleColor }]} onPress={() => {}}>
          {shown && (
            <>
              <View style={styles.tooltipHeader}>
                <Image
                  source={{ uri: getIconUrl(shown.icon) }}
                  style={[styles.tooltipIconLarge, { borderColor: titleColor }]}
                />
                <View style={styles.flex}>
                  <Text style={[styles.tooltipTitle, { color: titleColor }]}>{shown.name}</Text>
                  <Text style={styles.tooltipMeta}>
                    {shown.type === 'spell'
                      ? rankLabel || 'Classic Spell / Ability'
                      : `Classic Item (${shown.quality || 'item'})`}
                    {hasNumericId ? ` • ID ${shown.id}` : ''}
                  </Text>
                </View>
              </View>
              {loading ? (
                <ActivityIndicator color="#f5b041" style={{ marginVertical: 14 }} />
              ) : (
                <ScrollView style={{ maxHeight: 280 }}>
                  <Text style={styles.tooltipBody}>{body}</Text>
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
            </>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}
