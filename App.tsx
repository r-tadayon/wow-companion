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
  clearStoredAuth,
  DEFAULT_PREFS,
  defaultModelForProvider,
  finishOpenRouterOAuth,
  loadPreferences,
  loadStoredAuth,
  MODEL_OPTIONS,
  savePreferences,
  saveStoredAuth,
  startOpenRouterOAuth,
} from './src/auth';
import {
  ExpandedMapModal,
  MessageCards,
  ModelPickerModal,
  SettingsModal,
} from './src/components';
import { runAgentTurn } from './src/llm';
import { styles } from './src/styles';
import {
  AppPreferences,
  CharacterMemory,
  ChatMessage,
  EffortLevel,
  MapCardData,
  StoredAuth,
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
  const [auth, setAuth] = useState<StoredAuth | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [pendingVerifier, setPendingVerifier] = useState('');
  const [authCodeDraft, setAuthCodeDraft] = useState('');
  const [showKeyFallback, setShowKeyFallback] = useState(false);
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
      const [storedAuth, storedPrefs] = await Promise.all([
        loadStoredAuth(),
        loadPreferences(),
      ]);
      if (storedAuth) {
        const providerModels = MODEL_OPTIONS.filter((m) => m.provider === storedAuth.provider);
        const validModel = providerModels.some((m) => m.id === storedPrefs.modelId)
          ? storedPrefs.modelId
          : defaultModelForProvider(storedAuth.provider);
        setAuth(storedAuth);
        setPrefs({ ...storedPrefs, modelId: validModel });
      } else {
        setPrefs(storedPrefs);
      }
      setAuthLoaded(true);
    })();
  }, []);

  const updatePrefs = async (next: AppPreferences) => {
    setPrefs(next);
    await savePreferences(next);
  };

  const handleOpenRouterStart = async () => {
    setAuthError('');
    try {
      const verifier = await startOpenRouterOAuth();
      setPendingVerifier(verifier);
    } catch (err: any) {
      setAuthError(err?.message || 'Could not open sign-in page.');
    }
  };

  const handleOpenRouterFinish = async () => {
    setAuthBusy(true);
    setAuthError('');
    try {
      const nextAuth = await finishOpenRouterOAuth(authCodeDraft, pendingVerifier);
      const nextPrefs = { ...prefs, modelId: defaultModelForProvider('openrouter') };
      setAuth(nextAuth);
      setPendingVerifier('');
      setAuthCodeDraft('');
      await updatePrefs(nextPrefs);
    } catch (err: any) {
      setAuthError(err?.message || 'Authorization code exchange failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleDirectGeminiConnect = async () => {
    const cleaned = keyDraft.trim();
    if (!cleaned) return;
    const nextAuth: StoredAuth = { provider: 'gemini', token: cleaned };
    await saveStoredAuth(nextAuth);
    const nextPrefs = { ...prefs, modelId: defaultModelForProvider('gemini') };
    setAuth(nextAuth);
    setKeyDraft('');
    await updatePrefs(nextPrefs);
  };

  const handleDisconnect = async () => {
    await clearStoredAuth();
    setAuth(null);
    setPendingVerifier('');
    setAuthCodeDraft('');
    setMessages([]);
    setSettingsOpen(false);
  };

  const sendMessage = async (overridePrompt?: string) => {
    const prompt = (overridePrompt ?? input).trim();
    if (!prompt || loading || !auth) return;

    const userMsg: ChatMessage = { id: String(Date.now()), role: 'user', text: prompt };
    const updatedHistory = [...messages, userMsg];
    setMessages(updatedHistory);
    setInput('');
    setLoading(true);

    try {
      const result = await runAgentTurn(auth, prefs, updatedHistory, updatePrefs);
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

  if (!auth) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <View style={styles.onboardingBox}>
          <Text style={styles.title}>WoW Forever Companion</Text>
          <Text style={styles.subtitle}>
            Sign in with OpenRouter (including via Google), copy the one-time authorization code,
            and close the browser tab (`X`) to finish connecting.
          </Text>

          <TouchableOpacity style={styles.primaryBtn} onPress={handleOpenRouterStart}>
            <Text style={styles.primaryBtnText}>
              {pendingVerifier ? 'Re-open OpenRouter Sign-In' : 'Sign in with OpenRouter'}
            </Text>
          </TouchableOpacity>

          {pendingVerifier ? (
            <View style={{ gap: 8, marginTop: 6 }}>
              <Text style={styles.label}>Paste One-Time Authorization Code</Text>
              <TextInput
                style={styles.input}
                placeholder="Paste code from OpenRouter"
                placeholderTextColor="#6c757d"
                autoCapitalize="none"
                value={authCodeDraft}
                onChangeText={setAuthCodeDraft}
              />
              <TouchableOpacity
                style={styles.primaryBtn}
                disabled={authBusy}
                onPress={handleOpenRouterFinish}
              >
                <Text style={styles.primaryBtnText}>
                  {authBusy ? 'Completing Sign-In...' : 'Complete Sign-In'}
                </Text>
              </TouchableOpacity>
            </View>
          ) : null}

          {authError ? <Text style={styles.disconnectBtnText}>{authError}</Text> : null}

          <TouchableOpacity
            style={{ marginTop: 12, alignItems: 'center' }}
            onPress={() => setShowKeyFallback((v) => !v)}
          >
            <Text style={styles.editBtn}>
              {showKeyFallback ? 'Hide Direct Key Option' : 'Or connect with a Google AI Studio key'}
            </Text>
          </TouchableOpacity>

          {showKeyFallback && (
            <View style={{ gap: 8, marginTop: 4 }}>
              <TextInput
                style={styles.input}
                placeholder="Paste Google AI Studio key"
                placeholderTextColor="#6c757d"
                secureTextEntry
                autoCapitalize="none"
                value={keyDraft}
                onChangeText={setKeyDraft}
              />
              <TouchableOpacity style={styles.modalBtn} onPress={handleDirectGeminiConnect}>
                <Text style={[styles.editBtn, { textAlign: 'center' }]}>Connect Google Gemini</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </SafeAreaView>
    );
  }

  const providerModels = MODEL_OPTIONS.filter((m) => m.provider === auth.provider);
  const activeModelMeta =
    providerModels.find((m) => m.id === prefs.modelId) || providerModels[0];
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
        provider={auth.provider}
        selectedModel={prefs.modelId}
        onClose={() => setModelPickerOpen(false)}
        onSelect={(modelId) => {
          const nextOpt = MODEL_OPTIONS.find((o) => o.id === modelId);
          const nextEffort: EffortLevel =
            prefs.effort === 'max' && !nextOpt?.supportsMax ? 'high' : prefs.effort;
          updatePrefs({ ...prefs, modelId, effort: nextEffort });
        }}
      />
      <SettingsModal
        visible={settingsOpen}
        auth={auth}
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
