import React, { useEffect, useState } from 'react';
import {
  Linking,
  Modal,
  Pressable,
  ScrollView,
  Share,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { MODEL_OPTIONS } from './auth';
import { INLINE_MAP_CLEANUP_JS, styles } from './styles';
import { AuthProvider, CharacterMemory, ChatMessage, MapCardData, StoredAuth } from './types';

export function MessageCards({
  message,
  onExpandMap,
}: {
  message: ChatMessage;
  onExpandMap: (map: MapCardData) => void;
}) {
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
          <View style={styles.inlineMapWrapper}>
            <WebView
              source={{ uri: message.mapCard.url }}
              style={styles.webview}
              scrollEnabled={false}
              injectedJavaScript={INLINE_MAP_CLEANUP_JS}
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
  visible,
  provider,
  selectedModel,
  onSelect,
  onClose,
}: {
  visible: boolean;
  provider: AuthProvider;
  selectedModel: string;
  onSelect: (id: string) => void;
  onClose: () => void;
}) {
  const models = MODEL_OPTIONS.filter((m) => m.provider === provider);
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <View style={styles.modalHeader}>
          <Text style={styles.title}>Select Model</Text>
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
                onPress={() => {
                  onSelect(opt.id);
                  onClose();
                }}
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
  visible,
  auth,
  memory,
  onSaveMemory,
  onDisconnect,
  onClose,
}: {
  visible: boolean;
  auth: StoredAuth;
  memory: CharacterMemory;
  onSaveMemory: (nextMemory: CharacterMemory) => void;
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

  const providerTitle =
    auth.provider === 'openrouter' ? 'OpenRouter (OAuth PKCE)' : 'Google Gemini (API Key)';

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
          <Text style={styles.label}>Connected Provider (Encrypted in Android Keystore)</Text>
          <View style={styles.connectedBox}>
            <View>
              <Text style={styles.cardTitle}>{providerTitle}</Text>
              <Text style={styles.modalSub}>Authenticated session remembered</Text>
            </View>
            <TouchableOpacity style={styles.disconnectBtn} onPress={onDisconnect}>
              <Text style={styles.disconnectBtnText}>Disconnect</Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.subtitle}>
            Your companion updates character memory automatically during chat, or you can edit it below.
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
              <Text style={styles.label}>Region & Ruleset</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g., US / PvP"
                placeholderTextColor="#555"
                value={[draft.region, draft.ruleset].filter(Boolean).join(' ')}
                onChangeText={(v) => {
                  const [reg = '', rul = ''] = v.split(/\s+/);
                  setDraft({ ...draft, region: reg, ruleset: rul });
                }}
              />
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
            onPress={() =>
              onSaveMemory({
                ...draft,
                faction: draft.faction.trim(),
                race: draft.race.trim(),
                charClass: draft.charClass.trim(),
                spec: draft.spec.trim(),
                level: draft.level.trim(),
                region: draft.region.trim(),
                ruleset: draft.ruleset.trim(),
                professions: profInput.split(',').map((s) => s.trim()).filter(Boolean),
                playstyle: draft.playstyle.trim(),
                goals: goalsInput.split(',').map((s) => s.trim()).filter(Boolean),
                notes: draft.notes.trim(),
              })
            }
          >
            <Text style={styles.primaryBtnText}>Save Memory</Text>
          </TouchableOpacity>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}
