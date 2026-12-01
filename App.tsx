import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView,
  Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import {
  clearStoredApiKey, DEFAULT_GEMINI_MODELS, DEFAULT_PREFS,
  loadPreferences, loadStoredApiKey, openGoogleAIStudio,
  savePreferences, saveStoredApiKey, verifyAndFetchGoogleModels,
} from './src/auth';
import {
  EntityTooltipModal, ExpandedMapModal, MessageCards, ModelPickerModal, SettingsModal,
} from './src/components';
import { runAgentTurn } from './src/llm';
import { MarkdownText } from './src/markdown';
import { styles } from './src/styles';
import {
  AppPreferences, CharacterMemory, ChatMessage, EffortLevel, EntityRef, MapCardData,
} from './src/types';

function formatHeaderSummary(m: CharacterMemory): string {
  const parts: string[] = [];
  if (m.level) parts.push(`Lv.${m.level}`);
  if (m.faction) parts.push(m.faction);
  if (m.race) parts.push(m.race);
  if (m.spec) parts.push(m.spec);
  if (m.charClass) parts.push(m.charClass);
  const realm = [m.region, m.ruleset].filter(Boolean).join(' ');
  const main = parts.join(' ');
  if (main && realm) return `${main} (${realm})`;
  return main || realm || 'WoW Forever Companion';
}

function CompanionScreen() {
  const [authLoaded, setAuthLoaded] = useState(false);
  const [apiKey, setApiKey] = useState('');
  const [keyDraft, setKeyDraft] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [authError, setAuthError] = useState('');
  const [prefs, setPrefs] = useState<AppPreferences>(DEFAULT_PREFS);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [modelPickerOpen, setModelPickerOpen] = useState(false);
  const [expandedMap, setExpandedMap] = useState<MapCardData | null>(null);
  const [selectedEntity, setSelectedEntity] = useState<EntityRef | null>(null);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null);

  useEffect(() => {
    (async () => {
      const [storedKey, storedPrefs] = await Promise.all([
        loadStoredApiKey(),
        loadPreferences(),
      ]);
      setApiKey(storedKey);
      setPrefs(storedPrefs);
      setAuthLoaded(true);
    })();
  }, []);
  const updatePrefs = async (next: AppPreferences) => {
    setPrefs(next);
    await savePreferences(next);
  };

  const handleConnectGoogle = async () => {
    const cleaned = keyDraft.trim();
    if (!cleaned || verifying) return;
    setVerifying(true);
    setAuthError('');
    try {
      const models = await verifyAndFetchGoogleModels(cleaned);
      await saveStoredApiKey(cleaned);
      const validModel = models.some((m) => m.id === prefs.modelId)
        ? prefs.modelId
        : models[0].id;
      setApiKey(cleaned);
      setKeyDraft('');
      await updatePrefs({ ...prefs, modelId: validModel, availableModels: models });
    } catch (err: any) {
      setAuthError(err?.message || 'Could not verify your Google AI Studio key.');
    } finally {
      setVerifying(false);
    }
  };

  const handleDisconnect = async () => {
    await clearStoredApiKey();
    setApiKey('');
    setKeyDraft('');
    setMessages([]);
    setSettingsOpen(false);
  };

  const sendMessage = async (overridePrompt?: string) => {
    const prompt = (overridePrompt ?? input).trim();
    if (!prompt || loading || !apiKey) return;
    const userMsg: ChatMessage = { id: String(Date.now()), role: 'user', text: prompt };
    const updatedHistory = [...messages, userMsg];
    setMessages(updatedHistory);
    setInput('');
    setLoading(true);
    try {
      const result = await runAgentTurn(apiKey, prefs, updatedHistory, updatePrefs);
      setMessages((prev) => [
        ...prev,
        {
          id: String(Date.now() + 1),
          role: 'assistant',
          text: result.reply,
          mapCard: result.mapCard,
          talentCard: result.talentCard,
          auctionCard: result.auctionCard,
        },
      ]);
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        { id: String(Date.now() + 1), role: 'assistant', text: `Network error: ${err.message}` },
      ]);
    } finally {
      setLoading(false);
    }
  };
  if (!authLoaded) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <View style={styles.centerLoader}>
          <ActivityIndicator color="#f5b041" size="large" />
        </View>
      </SafeAreaView>
    );
  }

  if (!apiKey) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <View style={styles.onboardingBox}>
          <View style={styles.providerBadge}>
            <Text style={styles.providerBadgeText}>Provider: Google Gemini (AI Studio)</Text>
          </View>
          <Text style={styles.title}>Connect Your Google Account</Text>
          <Text style={styles.subtitle}>
            1. Tap below to sign into Google AI Studio and copy your key.{'\n'}
            2. Paste it once—we verify your Google tier models and store it encrypted on your phone.
          </Text>
          <TouchableOpacity style={styles.modalBtn} onPress={openGoogleAIStudio}>
            <Text style={[styles.editBtn, { textAlign: 'center', paddingVertical: 4 }]}>
              Step 1: Open Google AI Studio ↗
            </Text>
          </TouchableOpacity>
          <Text style={styles.label}>Step 2: Paste Google AI Studio Key</Text>
          <TextInput
            style={styles.input}
            placeholder="AIza..."
            placeholderTextColor="#6c757d"
            secureTextEntry
            autoCapitalize="none"
            value={keyDraft}
            onChangeText={setKeyDraft}
          />
          {authError ? <Text style={styles.disconnectBtnText}>{authError}</Text> : null}
          <TouchableOpacity
            style={styles.primaryBtn}
            disabled={verifying}
            onPress={handleConnectGoogle}
          >
            <Text style={styles.primaryBtnText}>
              {verifying ? 'Verifying Google Tier...' : 'Verify & Launch Companion'}
            </Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  const models =
    prefs.availableModels.length > 0 ? prefs.availableModels : DEFAULT_GEMINI_MODELS;
  const activeModelMeta = models.find((m) => m.id === prefs.modelId) || models[0];
  const effortChoices: { id: EffortLevel; label: string }[] = activeModelMeta.supportsMax
    ? [
        { id: 'low', label: 'Low' }, { id: 'medium', label: 'Med' },
        { id: 'high', label: 'High' }, { id: 'max', label: 'Max' },
      ]
    : [
        { id: 'low', label: 'Low' }, { id: 'medium', label: 'Med' }, { id: 'high', label: 'High' },
      ];
  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <View style={styles.header}>
          <Text style={styles.headerText} numberOfLines={1}>
            {formatHeaderSummary(prefs.memory)}
          </Text>
          <TouchableOpacity style={styles.memoryPill} onPress={() => setSettingsOpen(true)}>
            <Text style={styles.editBtn}>Settings</Text>
          </TouchableOpacity>
        </View>

        <ScrollView
          ref={scrollRef}
          style={styles.chatArea}
          contentContainerStyle={styles.chatContent}
          keyboardShouldPersistTaps="handled"
          onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
        >
          {messages.length === 0 && (
            <View style={styles.emptyBox}>
              <Text style={styles.emptyTitle}>Ask anything or share your character details:</Text>
              {[
                'Where can I get spices in Darnassus?',
                'Give me a Gnomeregan dungeon guide',
                "I'm a Lv.30 Alliance Night Elf Resto Druid on US PvP with Herbalism & Alchemy",
                'What should I focus on next for gold and leveling?',
              ].map((sample) => (
                <TouchableOpacity key={sample} style={styles.chip} onPress={() => sendMessage(sample)}>
                  <Text style={styles.chipText}>{sample}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}

          {messages.map((m) => (
            <View key={m.id} style={[styles.bubble, m.role === 'user' ? styles.userBubble : styles.botBubble]}>
              <MarkdownText text={m.text} faction={prefs.memory.faction} onSelectEntity={setSelectedEntity} onOpenMap={setExpandedMap} />
              <MessageCards message={m} onExpandMap={setExpandedMap} />
            </View>
          ))}

          {loading && <ActivityIndicator color="#f5b041" style={{ marginVertical: 14 }} />}
        </ScrollView>
        <View style={styles.controlBar}>
          <TouchableOpacity style={styles.modelBtn} onPress={() => setModelPickerOpen(true)}>
            <Text style={styles.modelBtnText}>{activeModelMeta.label} ▾</Text>
          </TouchableOpacity>
          <View style={styles.effortGroup}>
            {effortChoices.map((item) => {
              const active = prefs.effort === item.id;
              return (
                <TouchableOpacity
                  key={item.id}
                  style={[styles.effortPill, active && styles.effortPillActive]}
                  onPress={() => updatePrefs({ ...prefs, effort: item.id })}
                >
                  <Text style={[styles.effortText, active && styles.effortTextActive]}>
                    {item.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        <View style={styles.inputBar}>
          <TextInput
            style={styles.chatInput}
            placeholder="Ask about maps, vendors, AH, talents..."
            placeholderTextColor="#777"
            value={input}
            onChangeText={setInput}
          />
          <TouchableOpacity style={styles.sendBtn} onPress={() => sendMessage()}>
            <Text style={styles.primaryBtnText}>Send</Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>

      <ExpandedMapModal map={expandedMap} onClose={() => setExpandedMap(null)} />
      <EntityTooltipModal
        entity={selectedEntity}
        characterLevel={prefs.memory.level}
        characterClass={prefs.memory.charClass}
        onClose={() => setSelectedEntity(null)}
      />
      <ModelPickerModal
        visible={modelPickerOpen}
        models={models}
        selectedModel={prefs.modelId}
        onClose={() => setModelPickerOpen(false)}
        onSelect={(modelId) => {
          const nextOpt = models.find((o) => o.id === modelId);
          const nextEffort: EffortLevel =
            prefs.effort === 'max' && !nextOpt?.supportsMax ? 'high' : prefs.effort;
          updatePrefs({ ...prefs, modelId, effort: nextEffort });
        }}
      />
      <SettingsModal
        visible={settingsOpen}
        apiKey={apiKey}
        memory={prefs.memory}
        onClose={() => setSettingsOpen(false)}
        onDisconnect={handleDisconnect}
        onSaveMemory={async (nextMemory) => {
          await updatePrefs({ ...prefs, memory: nextMemory });
          setSettingsOpen(false);
        }}
      />
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <CompanionScreen />
    </SafeAreaProvider>
  );
}
