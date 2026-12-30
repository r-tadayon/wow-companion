import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Image, KeyboardAvoidingView, Linking, Platform, ScrollView,
  Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import {
  applyProfileToMemory,
  fetchCharacterProfile,
  FOREVER_REGIONS,
  FOREVER_RULESETS,
  getArmoryProxyUrl,
  isProfileStale,
  loadCachedCharacterProfile,
  saveCachedCharacterProfile,
} from './src/armory';
import {
  clearStoredApiKey,
  DEFAULT_OPENROUTER_MODELS,
  DEFAULT_PREFS,
  discoverOpenRouterModels,
  loadPreferences,
  loadStoredApiKey,
  openOpenRouterCreditsPage,
  savePreferences,
  signInWithOpenRouter,
} from './src/auth';
import { CharacterSheetModal } from './src/characterSheet';
import {
  AuctionPreviewModal, EntityTooltipModal, ExpandedMapModal, MessageCards, ModelPickerModal, SettingsModal,
} from './src/components';
import { ExpandedGearModal } from './src/gearPaperDoll';
import { LocationPickerModal, PlayerLocationSelection } from './src/locationPicker';
import { generateQuickAck, runAgentTurn } from './src/llm';
import { MarkdownText } from './src/markdown';
import { styles } from './src/styles';
import { CalculatorSendPayload, TalentCalculatorModal } from './src/talentCalculator';
import { ExpandedTalentModal } from './src/talentTree';
import {
  AppPreferences, CharacterMemory, CharacterProfile, ChatMessage,
  EffortLevel, EntityRef, GearLoadoutCardData, MapCardData, TalentCardData, TalentTree,
} from './src/types';
import {
  applyOtaUpdate,
  checkAndFetchOtaUpdate,
  checkForAppUpdate,
  UpdateInfo,
} from './src/updateCheck';

function formatHeaderTitle(m: CharacterMemory, p: CharacterProfile | null): string {
  if (p?.fullName) return p.fullName;
  if (m.characterName?.trim()) return m.characterName.trim();
  const parts: string[] = [];
  if (m.level) parts.push(`Lv.${m.level}`);
  if (m.faction) parts.push(m.faction);
  if (m.spec) parts.push(m.spec);
  if (m.charClass) parts.push(m.charClass);
  return parts.join(' ') || 'WoW: Forever Companion';
}

function formatHeaderSub(m: CharacterMemory, p: CharacterProfile | null): string {
  const parts: string[] = [];
  const faction = p?.faction || m.faction;
  const spec = p?.spec || m.spec;
  const charClass = p?.charClass || m.charClass;
  const region = p?.region || m.region;
  const ruleset = p?.ruleset || m.ruleset;
  if (faction) parts.push(faction);
  if (spec) parts.push(spec);
  if (charClass) parts.push(charClass);
  const realm = [region, ruleset].filter(Boolean).join(' ');
  const main = parts.join(' ');
  if (main && realm) return `${main} • ${realm}`;
  return main || realm || 'Tap to view Character Sheet';
}

function CompanionScreen() {
  const [authLoaded, setAuthLoaded] = useState(false);
  const [apiKey, setApiKey] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [authError, setAuthError] = useState('');
  const [prefs, setPrefs] = useState<AppPreferences>(DEFAULT_PREFS);
  const [characterProfile, setCharacterProfile] = useState<CharacterProfile | null>(null);
  const [syncingArmory, setSyncingArmory] = useState(false);
  const [armoryError, setArmoryError] = useState('');
  const [armoryStatus, setArmoryStatus] = useState('');
  const [setupCharName, setSetupCharName] = useState('');
  const [setupRegion, setSetupRegion] = useState('US');
  const [setupRuleset, setSetupRuleset] = useState('PvP');
  const [characterSheetOpen, setCharacterSheetOpen] = useState(false);
  const [locationPickerOpen, setLocationPickerOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [modelPickerOpen, setModelPickerOpen] = useState(false);
  const [expandedMap, setExpandedMap] = useState<MapCardData | null>(null);
  const [expandedTalent, setExpandedTalent] = useState<TalentCardData | null>(null);
  const [talentCalcState, setTalentCalcState] = useState<{
    visible: boolean;
    initialClass?: string;
    initialTrees?: TalentTree[];
    initialVersion?: string;
  }>({ visible: false });
  const [expandedGear, setExpandedGear] = useState<GearLoadoutCardData | null>(null);
  const [selectedEntity, setSelectedEntity] = useState<EntityRef | null>(null);
  const [selectedAuctionItem, setSelectedAuctionItem] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadingStatus, setLoadingStatus] = useState('');
  const [otaUpdateReady, setOtaUpdateReady] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null);
  const prefsRef = useRef<AppPreferences>(DEFAULT_PREFS);
  const profileRef = useRef<CharacterProfile | null>(null);

  useEffect(() => {
    prefsRef.current = prefs;
  }, [prefs]);

  useEffect(() => {
    profileRef.current = characterProfile;
  }, [characterProfile]);

  const updatePrefs = useCallback(async (next: AppPreferences) => {
    setPrefs(next);
    prefsRef.current = next;
    await savePreferences(next);
  }, []);

  const syncArmoryProfile = useCallback(
    async (
      targetPrefs: AppPreferences,
      opts?: { forceRefresh?: boolean; silent?: boolean }
    ): Promise<boolean> => {
      const charName = (targetPrefs.memory.characterName || '').trim();
      const region = (targetPrefs.memory.region || 'US').trim();
      const ruleset = (targetPrefs.memory.ruleset || '').trim();
      if (!charName || !charName.includes(' ')) {
        if (!opts?.silent) {
          setArmoryError('Enter your WoW: Forever Character Name (First Last), e.g. "Tamsin Oakhollow".');
        }
        return false;
      }
      if (!getArmoryProxyUrl()) {
        if (!opts?.silent) {
          setArmoryError(
            'Armory backend Worker is not configured yet. Deploy cloudflare-worker and set DEFAULT_ARMORY_PROXY_URL in src/armory.ts.'
          );
          setArmoryStatus(
            'Armory backend Worker URL not yet configured in src/armory.ts.'
          );
        }
        return false;
      }

      setSyncingArmory(true);
      if (!opts?.silent) {
        setArmoryError('');
        setArmoryStatus('Syncing from WoW: Forever Armory...');
      }

      try {
        const fetched = await fetchCharacterProfile(region, charName, {
          ruleset,
          forceRefresh: opts?.forceRefresh,
        });
        setCharacterProfile(fetched);
        profileRef.current = fetched;
        const mergedMemory = applyProfileToMemory(fetched, prefsRef.current.memory);
        await updatePrefs({
          ...prefsRef.current,
          memory: mergedMemory,
          characterSetupDismissed: true,
        });
        setArmoryError('');
        if (!opts?.silent) {
          setArmoryStatus(
            `Synced ${fetched.fullName} (Lv.${fetched.level} ${fetched.race || ''} ${fetched.charClass || ''})`
          );
        }
        return true;
      } catch (err: any) {
        const msg = err?.message || 'Could not sync WoW: Forever Armory.';
        if (!opts?.silent) {
          setArmoryError(msg);
          setArmoryStatus(msg);
        }
        return false;
      } finally {
        setSyncingArmory(false);
      }
    },
    [updatePrefs]
  );

  useEffect(() => {
    (async () => {
      const [storedKey, storedPrefs, cachedProfile] = await Promise.all([
        loadStoredApiKey(),
        loadPreferences(),
        loadCachedCharacterProfile(),
      ]);
      setApiKey(storedKey);
      setPrefs(storedPrefs);
      prefsRef.current = storedPrefs;
      if (cachedProfile) {
        setCharacterProfile(cachedProfile);
        profileRef.current = cachedProfile;
      }
      setAuthLoaded(true);

      if (storedKey) {
        discoverOpenRouterModels(storedKey)
          .then(({ models }) => {
            if (models.length > 0) {
              const current = prefsRef.current;
              const stillValid = models.some((m) => m.id === current.modelId);
              updatePrefs({
                ...current,
                modelId: stillValid ? current.modelId : models[0].id,
                availableModels: models,
              });
            }
          })
          .catch(() => {});
      }

      checkAndFetchOtaUpdate()
        .then((ready) => {
          if (ready) setOtaUpdateReady(true);
        })
        .catch(() => {});

      checkForAppUpdate()
        .then((info) => {
          if (info) setUpdateInfo(info);
        })
        .catch(() => {});

      if (
        getArmoryProxyUrl() &&
        storedPrefs.memory.characterName?.trim() &&
        isProfileStale(cachedProfile)
      ) {
        syncArmoryProfile(storedPrefs, { silent: true });
      }
    })();
  }, [syncArmoryProfile, updatePrefs]);

  const handleSignInOpenRouter = async () => {
    if (verifying) return;
    setVerifying(true);
    setAuthError('');
    try {
      const { apiKey: freshKey, models, defaultModelId } = await signInWithOpenRouter();
      setApiKey(freshKey);
      const nextModel = models.some((m) => m.id === defaultModelId)
        ? defaultModelId
        : models[0].id;
      await updatePrefs({
        ...prefsRef.current,
        modelId: nextModel,
        availableModels: models,
      });
    } catch (err: any) {
      setAuthError(err?.message || 'Could not complete OpenRouter sign-in. Please try again.');
    } finally {
      setVerifying(false);
    }
  };

  const handleDisconnect = async () => {
    await clearStoredApiKey();
    await saveCachedCharacterProfile(null);
    setCharacterProfile(null);
    setApiKey('');
    setMessages([]);
    setArmoryError('');
    setArmoryStatus('');
    await updatePrefs({ ...prefsRef.current, characterSetupDismissed: false });
    setSettingsOpen(false);
  };

  const handleCompleteCharacterSetup = async () => {
    const cleanedName = setupCharName.trim();
    const nextPrefs: AppPreferences = {
      ...prefsRef.current,
      memory: {
        ...prefsRef.current.memory,
        characterName: cleanedName,
        region: setupRegion,
        ruleset: setupRuleset,
      },
    };
    await syncArmoryProfile(nextPrefs, { forceRefresh: true });
  };

  const openTalentCalculator = useCallback((card?: TalentCardData) => {
    if (card) {
      setTalentCalcState({
        visible: true,
        initialClass: card.charClass,
        initialTrees: card.trees,
        initialVersion: card.talentVersion || profileRef.current?.talentVersion,
      });
    } else {
      setTalentCalcState({
        visible: true,
        initialClass: profileRef.current?.charClass || prefsRef.current.memory.charClass,
        initialTrees: undefined,
        initialVersion: profileRef.current?.talentVersion,
      });
    }
  }, []);

  const sendMessage = async (
    overridePrompt?: string,
    options?: { talentCard?: TalentCardData; llmPromptText?: string }
  ) => {
    const prompt = (overridePrompt ?? input).trim();
    if (!prompt || loading || !apiKey) return;
    const now = Date.now();
    const userMsg: ChatMessage = {
      id: String(now),
      role: 'user',
      text: prompt,
      ...(options?.llmPromptText ? { llmPromptText: options.llmPromptText } : {}),
      ...(options?.talentCard ? { talentCard: options.talentCard } : {}),
    };
    const updatedHistory = [...messages, userMsg];
    setMessages(updatedHistory);
    setInput('');
    setLoading(true);
    setLoadingStatus('Thinking it through...');

    let turnFinished = false;
    const ackId = `${now}_ack`;

    // Fire a fast parallel acknowledgement so the player immediately gets a natural,
    // question-aware response setting expectations while lookups run.
    generateQuickAck(apiKey, prompt, {
      spec: profileRef.current?.spec || prefsRef.current.memory.spec,
      charClass: profileRef.current?.charClass || prefsRef.current.memory.charClass,
      modelId: prefsRef.current.modelId,
    })
      .then((ackText) => {
        if (turnFinished || !ackText) return;
        setMessages((prev) => {
          if (prev.some((m) => m.id === ackId)) return prev;
          return [
            ...prev,
            {
              id: ackId,
              role: 'assistant',
              text: ackText,
              isAck: true,
            },
          ];
        });
      })
      .catch(() => {});

    try {
      const result = await runAgentTurn(
        apiKey,
        prefsRef.current,
        updatedHistory,
        updatePrefs,
        profileRef.current,
        (status) => setLoadingStatus(status)
      );
      turnFinished = true;
      setMessages((prev) => [
        ...prev,
        {
          id: String(Date.now() + 1),
          role: 'assistant',
          text: result.reply,
          mapCard: result.mapCard,
          talentCard: result.talentCard,
          gearCard: result.gearCard,
          auctionCard: result.auctionCard,
        },
      ]);

      // Background refresh during active session if snapshot is stale (>15 min)
      if (
        getArmoryProxyUrl() &&
        prefsRef.current.memory.characterName?.trim() &&
        isProfileStale(profileRef.current)
      ) {
        syncArmoryProfile(prefsRef.current, { silent: true });
      }
    } catch (err: any) {
      turnFinished = true;
      setMessages((prev) => [
        ...prev,
        { id: String(Date.now() + 1), role: 'assistant', text: `Network error: ${err.message}` },
      ]);
    } finally {
      turnFinished = true;
      setLoading(false);
      setLoadingStatus('');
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
          <Image
            source={require('./assets/icon.png')}
            style={{
              width: 84,
              height: 84,
              borderRadius: 18,
              borderWidth: 1.5,
              borderColor: '#f5b041',
              marginBottom: 4,
            }}
          />
          <View style={styles.providerBadge}>
            <Text style={styles.providerBadgeText}>Step 1 of 2 • Free 1-Tap Sign-In</Text>
          </View>
          <Text style={styles.title}>WoW: Forever Companion</Text>
          <Text style={styles.subtitle}>
            Your live Armory, interactive Talent Calculator, Auction House scanner, and Classic+ map guide in one place.{'\n\n'}
            Sign in with OpenRouter using your Google or Discord account to activate the AI companion — works free out of the box with no API keys to copy or paste.
          </Text>
          {authError ? <Text style={styles.disconnectBtnText}>{authError}</Text> : null}
          <TouchableOpacity
            style={styles.primaryBtn}
            disabled={verifying}
            onPress={handleSignInOpenRouter}
          >
            <Text style={styles.primaryBtnText}>
              {verifying ? 'Connecting OpenRouter...' : 'Sign in with OpenRouter'}
            </Text>
          </TouchableOpacity>
          <Text style={[styles.modalSub, { textAlign: 'center', marginTop: 4 }]}>
            Your credentials stay encrypted on your device and connect directly to OpenRouter.
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  const needsCharacterSetup = !characterProfile && !prefs.characterSetupDismissed;

  if (needsCharacterSetup) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <ScrollView
            contentContainerStyle={[styles.onboardingBox, { flexGrow: 1, justifyContent: 'center' }]}
            keyboardShouldPersistTaps="handled"
          >
            <Image
              source={require('./assets/icon.png')}
              style={{
                width: 68,
                height: 68,
                borderRadius: 16,
                borderWidth: 1.5,
                borderColor: '#f5b041',
                marginBottom: 4,
              }}
            />
            <View style={styles.providerBadge}>
              <Text style={styles.providerBadgeText}>Step 2 of 2 • Armory Sync</Text>
            </View>
            <Text style={styles.title}>Sync Your WoW: Forever Character</Text>
            <Text style={styles.subtitle}>
              Enter your character&apos;s First + Last name, region, and ruleset so the companion knows your class, gear, talents, professions, and Auction House.
            </Text>

            <Text style={styles.label}>Character Name (First Last)</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g., Tamsin Oakhollow"
              placeholderTextColor="#6c757d"
              autoCapitalize="words"
              value={setupCharName}
              onChangeText={setSetupCharName}
              returnKeyType="done"
              onSubmitEditing={handleCompleteCharacterSetup}
            />

            <Text style={styles.label}>Region</Text>
            <View style={styles.pillRowWrap}>
              {FOREVER_REGIONS.map((reg) => {
                const active = setupRegion === reg;
                return (
                  <TouchableOpacity
                    key={reg}
                    style={[styles.selectChip, active && styles.selectChipActive]}
                    onPress={() => setSetupRegion(reg)}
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
                const active = setupRuleset === rs;
                return (
                  <TouchableOpacity
                    key={rs}
                    style={[styles.selectChip, active && styles.selectChipActive]}
                    onPress={() => setSetupRuleset(rs)}
                  >
                    <Text style={[styles.selectChipText, active && styles.selectChipTextActive]}>
                      {rs}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {armoryError ? <Text style={styles.disconnectBtnText}>{armoryError}</Text> : null}

            <TouchableOpacity
              style={styles.primaryBtn}
              disabled={syncingArmory}
              onPress={handleCompleteCharacterSetup}
            >
              <Text style={styles.primaryBtnText}>
                {syncingArmory ? 'Syncing WoW: Forever Armory...' : 'Sync Character & Start'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.modalBtn, { marginTop: 4 }]}
              disabled={syncingArmory}
              onPress={() =>
                updatePrefs({
                  ...prefsRef.current,
                  memory: {
                    ...prefsRef.current.memory,
                    region: setupRegion,
                    ruleset: setupRuleset,
                  },
                  characterSetupDismissed: true,
                })
              }
            >
              <Text style={[styles.editBtn, { textAlign: 'center', paddingVertical: 4 }]}>
                Skip for now (Under Lv. 10 / Set up later in Settings)
              </Text>
            </TouchableOpacity>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    );
  }

  const models =
    prefs.availableModels.length > 0 ? prefs.availableModels : DEFAULT_OPENROUTER_MODELS;
  const activeModelMeta = models.find((m) => m.id === prefs.modelId) || models[0];
  const effortChoices: { id: EffortLevel; label: string }[] = activeModelMeta.supportsMax
    ? [
        { id: 'low', label: 'Low' }, { id: 'medium', label: 'Med' },
        { id: 'high', label: 'High' }, { id: 'max', label: 'Max' },
      ]
    : [
        { id: 'low', label: 'Low' }, { id: 'medium', label: 'Med' }, { id: 'high', label: 'High' },
      ];

  const headerTitle = formatHeaderTitle(prefs.memory, characterProfile);
  const headerSub = formatHeaderSub(prefs.memory, characterProfile);
  const headerLevel = characterProfile?.level
    ? String(characterProfile.level)
    : prefs.memory.level || '?';

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.headerCharBtn}
            onPress={() => setCharacterSheetOpen(true)}
            activeOpacity={0.75}
          >
            <View style={styles.avatarWrap}>
              {characterProfile?.avatarUrl ? (
                <Image source={{ uri: characterProfile.avatarUrl }} style={styles.avatarImg} />
              ) : (
                <View style={styles.avatarFallback}>
                  <Text style={styles.avatarFallbackText}>
                    {(headerTitle[0] || 'W').toUpperCase()}
                  </Text>
                </View>
              )}
              <View style={styles.avatarLevelBadge}>
                <Text style={styles.avatarLevelText}>{headerLevel}</Text>
              </View>
            </View>
            <View style={styles.headerCharInfo}>
              <Text style={styles.headerCharName} numberOfLines={1}>
                {headerTitle}
              </Text>
              <Text style={styles.headerCharSub} numberOfLines={1}>
                {syncingArmory ? 'Syncing WoW: Forever Armory...' : headerSub}
              </Text>
            </View>
          </TouchableOpacity>
          <View style={styles.headerActions}>
            <TouchableOpacity
              style={styles.talentsPill}
              onPress={() => openTalentCalculator()}
            >
              <Text style={styles.talentsPillText}>Talents</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.memoryPill} onPress={() => setSettingsOpen(true)}>
              <Text style={styles.editBtn}>Settings</Text>
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.locationBar}>
          <TouchableOpacity
            style={[
              styles.locationChip,
              prefs.memory.currentZone ? styles.locationChipActive : undefined,
            ]}
            onPress={() => setLocationPickerOpen(true)}
          >
            <Text style={styles.locationChipIcon}>📍</Text>
            <Text
              style={[
                styles.locationChipText,
                prefs.memory.currentZone ? styles.locationChipTextActive : undefined,
              ]}
              numberOfLines={1}
            >
              {prefs.memory.currentZone
                ? `${prefs.memory.currentZone}${
                    typeof prefs.memory.currentX === 'number' &&
                    typeof prefs.memory.currentY === 'number'
                      ? ` (${prefs.memory.currentX}, ${prefs.memory.currentY})`
                      : ''
                  }`
                : 'Set current location (Map or Zone)'}
            </Text>
            <Text style={styles.locationChipChevron}>▾</Text>
          </TouchableOpacity>

          {prefs.memory.currentZone ? (
            <View style={styles.locationBarActions}>
              <TouchableOpacity
                style={styles.locationQuickBtn}
                disabled={loading}
                onPress={() => sendMessage("What's the nearest flight path from my current location?")}
              >
                <Text style={styles.locationQuickBtnText}>Nearest FP</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.locationClearBtn}
                onPress={() =>
                  updatePrefs({
                    ...prefs,
                    memory: {
                      ...prefs.memory,
                      currentZone: undefined,
                      currentUimapId: undefined,
                      currentX: undefined,
                      currentY: undefined,
                    },
                  })
                }
              >
                <Text style={styles.locationClearBtnText}>×</Text>
              </TouchableOpacity>
            </View>
          ) : null}
        </View>

        {otaUpdateReady ? (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingHorizontal: 12,
              paddingVertical: 7,
              backgroundColor: '#132d1f',
              borderBottomWidth: 1,
              borderBottomColor: '#2f6f44',
              gap: 8,
            }}
          >
            <TouchableOpacity style={{ flex: 1 }} onPress={applyOtaUpdate}>
              <Text style={{ color: '#86efac', fontSize: 12, fontWeight: '700' }}>
                Update downloaded — Tap to restart &amp; apply
              </Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setOtaUpdateReady(false)}>
              <Text style={{ color: '#94a3b8', fontSize: 15, fontWeight: '700', paddingHorizontal: 4 }}>
                ×
              </Text>
            </TouchableOpacity>
          </View>
        ) : updateInfo ? (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingHorizontal: 12,
              paddingVertical: 6,
              backgroundColor: '#251e12',
              borderBottomWidth: 1,
              borderBottomColor: '#7a5a20',
              gap: 8,
            }}
          >
            <TouchableOpacity
              style={{ flex: 1 }}
              onPress={() => Linking.openURL(updateInfo.apkUrl || updateInfo.releaseUrl)}
            >
              <Text style={{ color: '#f5b041', fontSize: 12, fontWeight: '700' }}>
                Update v{updateInfo.latestVersion} available — Tap to download APK ↗
              </Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setUpdateInfo(null)}>
              <Text style={{ color: '#94a3b8', fontSize: 15, fontWeight: '700', paddingHorizontal: 4 }}>
                ×
              </Text>
            </TouchableOpacity>
          </View>
        ) : null}

        <ScrollView
          ref={scrollRef}
          style={styles.chatArea}
          contentContainerStyle={styles.chatContent}
          keyboardShouldPersistTaps="handled"
          onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
        >
          {messages.length === 0 && (
            <View style={styles.emptyBox}>
              <Text style={styles.emptyTitle}>Ask anything about WoW: Forever:</Text>
              {[
                'Where can I get spices in Darnassus?',
                'Give me a Gnomeregan dungeon guide',
                'Just hit ding 30! What BiS gear or quests should I chase next?',
                'What should I focus on next for gold and leveling?',
              ].map((sample) => (
                <TouchableOpacity key={sample} style={styles.chip} onPress={() => sendMessage(sample)}>
                  <Text style={styles.chipText}>{sample}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}

          {messages.map((m) => (
            <View
              key={m.id}
              style={[
                styles.bubble,
                m.role === 'user'
                  ? m.talentCard
                    ? styles.userBubbleWide
                    : styles.userBubble
                  : m.isAck
                    ? styles.ackBubble
                    : styles.botBubble,
              ]}
            >
              <MarkdownText
                text={m.text}
                faction={prefs.memory.faction}
                onSelectEntity={setSelectedEntity}
                onSelectAuction={setSelectedAuctionItem}
                onOpenMap={setExpandedMap}
              />
              <MessageCards
                message={m}
                onExpandMap={setExpandedMap}
                onExpandTalent={setExpandedTalent}
                onEditTalent={(card) => openTalentCalculator(card)}
                onExpandGear={setExpandedGear}
                onSelectEntity={setSelectedEntity}
                onSelectAuction={setSelectedAuctionItem}
              />
            </View>
          ))}

          {loading && (
            <View style={styles.progressPill}>
              <ActivityIndicator color="#f5b041" size="small" />
              <Text style={styles.progressPillText} numberOfLines={1}>
                {loadingStatus || 'Working on your answer...'}
              </Text>
            </View>
          )}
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
            placeholder="Ask about WoW: Forever maps, VC, BiS, AH, talents..."
            placeholderTextColor="#777"
            value={input}
            onChangeText={setInput}
          />
          <TouchableOpacity style={styles.sendBtn} onPress={() => sendMessage()}>
            <Text style={styles.primaryBtnText}>Send</Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>

      <CharacterSheetModal
        visible={characterSheetOpen}
        profile={characterProfile}
        memory={prefs.memory}
        syncing={syncingArmory}
        syncError={armoryError}
        onRefresh={() => syncArmoryProfile(prefsRef.current, { forceRefresh: true })}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenTalentCalculator={() => openTalentCalculator()}
        onClose={() => setCharacterSheetOpen(false)}
      />
      <LocationPickerModal
        visible={locationPickerOpen}
        faction={characterProfile?.faction || prefs.memory.faction}
        currentLocation={
          prefs.memory.currentZone && prefs.memory.currentUimapId
            ? {
                zone: prefs.memory.currentZone,
                uimapId: prefs.memory.currentUimapId,
                x: prefs.memory.currentX,
                y: prefs.memory.currentY,
              }
            : null
        }
        onSelectLocation={(loc: PlayerLocationSelection) =>
          updatePrefs({
            ...prefsRef.current,
            memory: {
              ...prefsRef.current.memory,
              currentZone: loc.zone,
              currentUimapId: loc.uimapId,
              currentX: loc.x,
              currentY: loc.y,
            },
          })
        }
        onClearLocation={() =>
          updatePrefs({
            ...prefsRef.current,
            memory: {
              ...prefsRef.current.memory,
              currentZone: undefined,
              currentUimapId: undefined,
              currentX: undefined,
              currentY: undefined,
            },
          })
        }
        onClose={() => setLocationPickerOpen(false)}
      />
      <ExpandedMapModal map={expandedMap} onClose={() => setExpandedMap(null)} />
      <ExpandedTalentModal
        talentCard={expandedTalent}
        characterLevel={characterProfile?.level ? String(characterProfile.level) : prefs.memory.level}
        characterClass={characterProfile?.charClass || prefs.memory.charClass}
        onEditInCalculator={(card) => openTalentCalculator(card)}
        onClose={() => setExpandedTalent(null)}
      />
      <TalentCalculatorModal
        visible={talentCalcState.visible}
        initialClass={talentCalcState.initialClass}
        initialTrees={talentCalcState.initialTrees}
        initialVersion={talentCalcState.initialVersion}
        baselineClass={characterProfile?.charClass || prefs.memory.charClass}
        baselineTrees={characterProfile?.talentTrees}
        onSendToChat={(payload: CalculatorSendPayload) =>
          sendMessage(payload.visibleText, {
            talentCard: payload.talentCard,
            llmPromptText: payload.llmPromptText,
          })
        }
        onClose={() => setTalentCalcState((prev) => ({ ...prev, visible: false }))}
      />
      <ExpandedGearModal
        gearCard={expandedGear}
        characterLevel={characterProfile?.level ? String(characterProfile.level) : prefs.memory.level}
        characterClass={characterProfile?.charClass || prefs.memory.charClass}
        onClose={() => setExpandedGear(null)}
      />
      <EntityTooltipModal
        entity={selectedEntity}
        characterLevel={characterProfile?.level ? String(characterProfile.level) : prefs.memory.level}
        characterClass={characterProfile?.charClass || prefs.memory.charClass}
        onClose={() => setSelectedEntity(null)}
      />
      <AuctionPreviewModal
        itemName={selectedAuctionItem}
        region={characterProfile?.region || prefs.memory.region}
        ruleset={characterProfile?.ruleset || prefs.memory.ruleset}
        faction={characterProfile?.faction || prefs.memory.faction}
        onClose={() => setSelectedAuctionItem(null)}
      />
      <ModelPickerModal
        visible={modelPickerOpen}
        models={models}
        selectedModel={prefs.modelId}
        onOpenCredits={openOpenRouterCreditsPage}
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
        syncingArmory={syncingArmory}
        armoryStatus={armoryStatus}
        onOpenCredits={openOpenRouterCreditsPage}
        onClose={() => setSettingsOpen(false)}
        onDisconnect={handleDisconnect}
        onSaveMemory={async (nextMemory) => {
          await updatePrefs({
            ...prefs,
            memory: nextMemory,
          });
          setSettingsOpen(false);
        }}
        onSyncArmory={async (characterName, region, ruleset) => {
          const nextPrefs: AppPreferences = {
            ...prefsRef.current,
            memory: {
              ...prefsRef.current.memory,
              characterName,
              region,
              ruleset,
            },
          };
          await updatePrefs(nextPrefs);
          await syncArmoryProfile(nextPrefs, { forceRefresh: true });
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
