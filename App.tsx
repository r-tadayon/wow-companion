import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import {
  buildThinkingConfig,
  clearStoredApiKey,
  DEFAULT_PREFS,
  loadPreferences,
  loadStoredApiKey,
  MODEL_OPTIONS,
  savePreferences,
  saveStoredApiKey,
} from './src/auth';
import {
  ExpandedMapModal,
  MessageCards,
  ModelPickerModal,
  SettingsModal,
} from './src/components';
import { styles } from './src/styles';
import { buildSystemPrompt, executeToolCall, GEMINI_TOOLS } from './src/tools';
import {
  AppPreferences,
  AuctionCardData,
  CharacterMemory,
  ChatMessage,
  EffortLevel,
  MapCardData,
  ModelId,
  TalentCardData,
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
  const [prefs, setPrefs] = useState<AppPreferences>(DEFAULT_PREFS);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [modelPickerOpen, setModelPickerOpen] = useState(false);
  const [expandedMap, setExpandedMap] = useState<MapCardData | null>(null);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const scrollRef = useRef<ScrollView | null>(null);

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

  const handleConnect = async () => {
    const cleaned = keyDraft.trim();
    if (!cleaned) return;
    await saveStoredApiKey(cleaned);
    setApiKey(cleaned);
    setKeyDraft('');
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
    if (!prompt || loading) return;

    const userMsg: ChatMessage = { id: String(Date.now()), role: 'user', text: prompt };
    const updatedHistory = [...messages, userMsg];
    setMessages(updatedHistory);
    setInput('');
    setLoading(true);

    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${prefs.modelId}:generateContent`;
      const contents: any[] = updatedHistory.map((m) => ({
        role: m.role === 'user' ? 'user' : 'model',
        parts: [{ text: m.text }],
      }));

      let activePrefs = prefs;
      let attachedMap: MapCardData | undefined;
      let attachedTalent: TalentCardData | undefined;
      let attachedAuction: AuctionCardData | undefined;
      let finalReply = '';

      for (let step = 0; step < 4; step++) {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: buildSystemPrompt(activePrefs.memory) }] },
            contents,
            tools: GEMINI_TOOLS,
            generationConfig: {
              thinkingConfig: buildThinkingConfig(activePrefs.modelId, activePrefs.effort),
            },
          }),
        });

        const data = await res.json();
        if (data?.error) {
          finalReply = `API Error: ${data.error.message}`;
          break;
        }

        const parts = data?.candidates?.[0]?.content?.parts || [];
        const fnCalls = parts.filter((p: any) => p.functionCall);

        if (fnCalls.length === 0) {
          finalReply = parts
            .filter((p: any) => p.text && !p.thought)
            .map((p: any) => p.text)
            .join('')
            .trim();
          break;
        }

        contents.push({ role: 'model', parts });
        const fnResponseParts: any[] = [];

        for (const fnPart of fnCalls) {
          const { name, args } = fnPart.functionCall;
          const result = await executeToolCall(name, args || {}, activePrefs.memory);
          if (result.updatedMemory) {
            activePrefs = { ...activePrefs, memory: result.updatedMemory };
            await updatePrefs(activePrefs);
          }
          if (result.mapCard) attachedMap = result.mapCard;
          if (result.talentCard) attachedTalent = result.talentCard;
          if (result.auctionCard) attachedAuction = result.auctionCard;

          fnResponseParts.push({
            functionResponse: { name, response: result.toolOutput },
          });
        }

        contents.push({ role: 'user', parts: fnResponseParts });
      }

      if (!finalReply && attachedMap) {
        finalReply = `${attachedMap.label} is in ${attachedMap.zone} (${attachedMap.x}, ${attachedMap.y}). Tap the map below to expand.`;
      }

      setMessages((prev) => [
        ...prev,
        {
          id: String(Date.now() + 1),
          role: 'assistant',
          text: finalReply || 'Updated.',
          mapCard: attachedMap,
          talentCard: attachedTalent,
          auctionCard: attachedAuction,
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
          <Text style={styles.title}>Connect AI Provider</Text>
          <Text style={styles.subtitle}>
            Enter your Google AI Studio API key once. It is stored encrypted in your phone’s
            Keystore and remembered across launches until you disconnect in Settings.
          </Text>
          <Text style={styles.label}>API Key</Text>
          <TextInput
            style={styles.input}
            placeholder="Paste your AI Studio key"
            placeholderTextColor="#6c757d"
            secureTextEntry
            autoCapitalize="none"
            value={keyDraft}
            onChangeText={setKeyDraft}
          />
          <TouchableOpacity style={styles.primaryBtn} onPress={handleConnect}>
            <Text style={styles.primaryBtnText}>Connect & Launch</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  const activeModelMeta =
    MODEL_OPTIONS.find((m) => m.id === prefs.modelId) || MODEL_OPTIONS[0];
  const effortChoices: { id: EffortLevel; label: string }[] = activeModelMeta.supportsMax
    ? [
        { id: 'low', label: 'Low' },
        { id: 'medium', label: 'Med' },
        { id: 'high', label: 'High' },
        { id: 'max', label: 'Max' },
      ]
    : [
        { id: 'low', label: 'Low' },
        { id: 'medium', label: 'Med' },
        { id: 'high', label: 'High' },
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
                "I'm a Lv.30 Alliance Night Elf Resto Druid on US PvP with Herbalism & Alchemy",
                'What should I focus on next for gold and leveling?',
              ].map((sample) => (
                <TouchableOpacity
                  key={sample}
                  style={styles.chip}
                  onPress={() => sendMessage(sample)}
                >
                  <Text style={styles.chipText}>{sample}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}

          {messages.map((m) => (
            <View
              key={m.id}
              style={[styles.bubble, m.role === 'user' ? styles.userBubble : styles.botBubble]}
            >
              <Text style={styles.msgText}>{m.text}</Text>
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
      <ModelPickerModal
        visible={modelPickerOpen}
        selectedModel={prefs.modelId}
        onClose={() => setModelPickerOpen(false)}
        onSelect={(modelId: ModelId) => {
          const nextOpt = MODEL_OPTIONS.find((o) => o.id === modelId);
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
