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
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ExpandedMapModal, MemoryModal, MessageCards } from './src/components';
import { styles } from './src/styles';
import {
  buildSystemPrompt,
  EMPTY_MEMORY,
  executeToolCall,
  GEMINI_TOOLS,
} from './src/tools';
import {
  AuctionCardData,
  CharacterMemory,
  ChatMessage,
  MapCardData,
  StoredAppState,
  TalentCardData,
} from './src/types';

const STORAGE_KEY = 'wow_forever_state_v2';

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
  if (main) return main;
  if (realm) return realm;
  return 'WoW Forever Companion';
}

function CompanionScreen() {
  const [apiKey, setApiKey] = useState('');
  const [memory, setMemory] = useState<CharacterMemory>(EMPTY_MEMORY);
  const [hasKey, setHasKey] = useState(false);
  const [memoryModalOpen, setMemoryModalOpen] = useState(false);
  const [expandedMap, setExpandedMap] = useState<MapCardData | null>(null);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const scrollRef = useRef<ScrollView | null>(null);

  const persistState = async (nextKey: string, nextMemory: CharacterMemory) => {
    try {
      const payload: StoredAppState = { apiKey: nextKey, memory: nextMemory };
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Continue in-memory if storage write fails
    }
  };

  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<StoredAppState>;
          if (parsed.apiKey) {
            setApiKey(parsed.apiKey);
            setHasKey(true);
          }
          if (parsed.memory) {
            setMemory({ ...EMPTY_MEMORY, ...parsed.memory });
          }
        }
      } catch {
        // Ignore storage read error
      }
    })();
  }, []);

  const saveInitialKey = async () => {
    const trimmed = apiKey.trim();
    if (!trimmed) return;
    setApiKey(trimmed);
    setHasKey(true);
    await persistState(trimmed, memory);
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
      const endpoint =
        'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent';

      const contents: any[] = updatedHistory.map((m) => ({
        role: m.role === 'user' ? 'user' : 'model',
        parts: [{ text: m.text }],
      }));

      let activeMemory = memory;
      let attachedMap: MapCardData | undefined;
      let attachedTalent: TalentCardData | undefined;
      let attachedAuction: AuctionCardData | undefined;
      let finalReply = '';

      for (let step = 0; step < 4; step++) {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey.trim(),
          },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: buildSystemPrompt(activeMemory) }] },
            contents,
            tools: GEMINI_TOOLS,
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
          finalReply = parts.map((p: any) => p.text || '').join('').trim();
          break;
        }

        contents.push({ role: 'model', parts });
        const fnResponseParts: any[] = [];

        for (const fnPart of fnCalls) {
          const { name, args } = fnPart.functionCall;
          const result = await executeToolCall(name, args || {}, activeMemory);
          if (result.updatedMemory) {
            activeMemory = result.updatedMemory;
            setMemory(activeMemory);
            await persistState(apiKey.trim(), activeMemory);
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
        finalReply = `${attachedMap.label} is located in ${attachedMap.zone} at (${attachedMap.x}, ${attachedMap.y}). Tap the map below to expand and zoom.`;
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

  if (!hasKey) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <View style={styles.onboardingBox}>
          <Text style={styles.title}>WoW Forever Companion</Text>
          <Text style={styles.subtitle}>
            Paste your Google AI Studio API key to begin. Your companion will learn your character’s
            race, class, professions, and goals naturally as you chat.
          </Text>
          <Text style={styles.label}>Google AI Studio API Key</Text>
          <TextInput
            style={styles.input}
            placeholder="Paste your API key"
            placeholderTextColor="#6c757d"
            secureTextEntry
            autoCapitalize="none"
            value={apiKey}
            onChangeText={setApiKey}
          />
          <TouchableOpacity style={styles.primaryBtn} onPress={saveInitialKey}>
            <Text style={styles.primaryBtnText}>Launch Companion</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <View style={styles.header}>
          <Text style={styles.headerText} numberOfLines={1}>
            {formatHeaderSummary(memory)}
          </Text>
          <TouchableOpacity style={styles.memoryPill} onPress={() => setMemoryModalOpen(true)}>
            <Text style={styles.editBtn}>Memory</Text>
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
              <Text style={styles.emptyTitle}>
                Tell me about your character or ask a question:
              </Text>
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
      <MemoryModal
        visible={memoryModalOpen}
        apiKey={apiKey}
        memory={memory}
        onClose={() => setMemoryModalOpen(false)}
        onSave={async (nextKey, nextMemory) => {
          if (nextKey) setApiKey(nextKey);
          setMemory(nextMemory);
          await persistState(nextKey || apiKey, nextMemory);
          setMemoryModalOpen(false);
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
