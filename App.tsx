import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Linking,
  Platform,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import * as SQLite from 'expo-sqlite';
import { WebView } from 'react-native-webview';
import {
  buildSystemPrompt,
  executeToolCall,
  GEMINI_TOOLS,
} from './src/tools';
import {
  AuctionCardData,
  ChatMessage,
  MapCardData,
  Profile,
  TalentCardData,
} from './src/types';

const DEFAULT_PROFILE: Profile = {
  apiKey: '',
  faction: 'Alliance',
  charClass: 'Druid',
  spec: 'Restoration',
  level: '60',
  region: 'US',
  ruleset: 'PvP',
};

function CompanionScreen() {
  const [db, setDb] = useState<SQLite.SQLiteDatabase | null>(null);
  const [profile, setProfile] = useState<Profile>(DEFAULT_PROFILE);
  const [setupComplete, setSetupComplete] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const scrollRef = useRef<ScrollView | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const database = await SQLite.openDatabaseAsync('wow_forever_companion.db');
        await database.execAsync(`
          CREATE TABLE IF NOT EXISTS profile (
            id INTEGER PRIMARY KEY NOT NULL,
            apiKey TEXT,
            faction TEXT,
            charClass TEXT,
            spec TEXT,
            level TEXT,
            region TEXT,
            ruleset TEXT
          );
        `);
        const saved = await database.getFirstAsync<Profile>('SELECT * FROM profile WHERE id = 1');
        if (saved && saved.apiKey) {
          setProfile({ ...DEFAULT_PROFILE, ...saved });
          setSetupComplete(true);
        }
        setDb(database);
      } catch {
        // Ignore if database initialization is delayed
      }
    })();
  }, []);

  const saveProfile = async () => {
    if (!profile.apiKey.trim()) return;
    if (db) {
      await db.runAsync(
        `INSERT OR REPLACE INTO profile (id, apiKey, faction, charClass, spec, level, region, ruleset)
         VALUES (1, ?, ?, ?, ?, ?, ?, ?)`,
        [
          profile.apiKey.trim(),
          profile.faction.trim(),
          profile.charClass.trim(),
          profile.spec.trim(),
          profile.level.trim(),
          profile.region.trim(),
          profile.ruleset.trim(),
        ]
      );
    }
    setSetupComplete(true);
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

      let attachedMap: MapCardData | undefined;
      let attachedTalent: TalentCardData | undefined;
      let attachedAuction: AuctionCardData | undefined;
      let finalReply = '';

      for (let step = 0; step < 3; step++) {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': profile.apiKey.trim(),
          },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: buildSystemPrompt(profile) }] },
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
          const result = await executeToolCall(name, args || {}, profile);
          if (result.mapCard) attachedMap = result.mapCard;
          if (result.talentCard) attachedTalent = result.talentCard;
          if (result.auctionCard) attachedAuction = result.auctionCard;

          fnResponseParts.push({
            functionResponse: {
              name,
              response: result.toolOutput,
            },
          });
        }

        contents.push({ role: 'user', parts: fnResponseParts });
      }

      setMessages((prev) => [
        ...prev,
        {
          id: String(Date.now() + 1),
          role: 'assistant',
          text: finalReply || 'Done.',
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

  if (!setupComplete) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <ScrollView contentContainerStyle={styles.setupContainer}>
          <Text style={styles.title}>WoW Forever Companion</Text>
          <Text style={styles.subtitle}>
            Your API key and character profile are saved locally on your device.
          </Text>

          <Text style={styles.label}>Google AI Studio API Key</Text>
          <TextInput
            style={styles.input}
            placeholder="Paste your API key"
            placeholderTextColor="#6c757d"
            secureTextEntry
            autoCapitalize="none"
            value={profile.apiKey}
            onChangeText={(v) => setProfile({ ...profile, apiKey: v })}
          />

          <View style={styles.row}>
            <View style={styles.halfCol}>
              <Text style={styles.label}>Faction</Text>
              <TextInput
                style={styles.input}
                value={profile.faction}
                onChangeText={(v) => setProfile({ ...profile, faction: v })}
              />
            </View>
            <View style={styles.halfCol}>
              <Text style={styles.label}>Level</Text>
              <TextInput
                style={styles.input}
                keyboardType="numeric"
                value={profile.level}
                onChangeText={(v) => setProfile({ ...profile, level: v })}
              />
            </View>
          </View>

          <View style={styles.row}>
            <View style={styles.halfCol}>
              <Text style={styles.label}>Class</Text>
              <TextInput
                style={styles.input}
                value={profile.charClass}
                onChangeText={(v) => setProfile({ ...profile, charClass: v })}
              />
            </View>
            <View style={styles.halfCol}>
              <Text style={styles.label}>Spec</Text>
              <TextInput
                style={styles.input}
                value={profile.spec}
                onChangeText={(v) => setProfile({ ...profile, spec: v })}
              />
            </View>
          </View>

          <View style={styles.row}>
            <View style={styles.halfCol}>
              <Text style={styles.label}>Region (US / EU)</Text>
              <TextInput
                style={styles.input}
                value={profile.region}
                onChangeText={(v) => setProfile({ ...profile, region: v })}
              />
            </View>
            <View style={styles.halfCol}>
              <Text style={styles.label}>Ruleset (PvP / PvE)</Text>
              <TextInput
                style={styles.input}
                value={profile.ruleset}
                onChangeText={(v) => setProfile({ ...profile, ruleset: v })}
              />
            </View>
          </View>

          <TouchableOpacity style={styles.primaryBtn} onPress={saveProfile}>
            <Text style={styles.primaryBtnText}>Save Character & Launch</Text>
          </TouchableOpacity>
        </ScrollView>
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
          <Text style={styles.headerText}>
            Lv.{profile.level} {profile.faction} {profile.spec} {profile.charClass} ({profile.region}{' '}
            {profile.ruleset})
          </Text>
          <TouchableOpacity onPress={() => setSetupComplete(false)}>
            <Text style={styles.editBtn}>Profile</Text>
          </TouchableOpacity>
        </View>

        <ScrollView
          ref={scrollRef}
          style={styles.chatArea}
          contentContainerStyle={styles.chatContent}
          onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
        >
          {messages.length === 0 && (
            <View style={styles.emptyBox}>
              <Text style={styles.emptyTitle}>Try asking:</Text>
              {[
                'Where can I get spices in Darnassus?',
                'Check Arcanite Bar auction prices',
                'Build a level 60 PvP talent tree for my spec',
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

              {m.mapCard && (
                <View style={styles.card}>
                  <View style={styles.cardHeaderRow}>
                    <Text style={styles.cardTitle}>
                      {m.mapCard.zone} ({m.mapCard.x}, {m.mapCard.y})
                    </Text>
                    <View style={styles.cardActionsRow}>
                      <TouchableOpacity
                        onPress={() =>
                          Share.share({
                            message: `/way ${m.mapCard!.x} ${m.mapCard!.y} ${m.mapCard!.label}`,
                          })
                        }
                      >
                        <Text style={styles.cardAction}>Share /way</Text>
                      </TouchableOpacity>
                      <TouchableOpacity onPress={() => Linking.openURL(m.mapCard!.url)}>
                        <Text style={styles.cardAction}>Full Map</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                  <Text style={styles.cardSub}>{m.mapCard.label}</Text>
                  <WebView
                    source={{ uri: m.mapCard.url }}
                    style={styles.webview}
                    nestedScrollEnabled
                  />
                </View>
              )}

              {m.talentCard && (
                <View style={styles.card}>
                  <View style={styles.cardHeaderRow}>
                    <Text style={styles.cardTitle}>
                      {m.talentCard.charClass}: {m.talentCard.title}
                    </Text>
                    <Text style={styles.badge}>{m.talentCard.split}</Text>
                  </View>
                  <Text style={styles.cardSub}>{m.talentCard.notes}</Text>
                  <TouchableOpacity
                    style={styles.linkBtn}
                    onPress={() => Linking.openURL(m.talentCard!.url)}
                  >
                    <Text style={styles.linkBtnText}>Open WoW Forever Talent Calculator</Text>
                  </TouchableOpacity>
                </View>
              )}

              {m.auctionCard && (
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>AH: {m.auctionCard.itemName}</Text>
                  <Text style={styles.cardSub}>{m.auctionCard.summary}</Text>
                  <View style={styles.splitBtnRow}>
                    <TouchableOpacity
                      style={[styles.linkBtn, styles.flex]}
                      onPress={() => Linking.openURL(m.auctionCard!.url)}
                    >
                      <Text style={styles.linkBtnText}>BootyBayBroker</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.linkBtn, styles.flex, styles.leftDivider]}
                      onPress={() => Linking.openURL(m.auctionCard!.altUrl)}
                    >
                      <Text style={styles.linkBtnText}>ForeverGoblin</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}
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

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#111317',
  },
  flex: { flex: 1 },
  setupContainer: { padding: 20, gap: 10 },
  title: { color: '#f5b041', fontSize: 22, fontWeight: '700' },
  subtitle: { color: '#9aa4b2', fontSize: 13, marginBottom: 8 },
  label: { color: '#cbd5e1', fontSize: 12, fontWeight: '600', marginTop: 4 },
  input: {
    backgroundColor: '#1c2026',
    color: '#fff',
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#2c323b',
  },
  row: { flexDirection: 'row', gap: 10 },
  halfCol: { flex: 1 },
  primaryBtn: {
    backgroundColor: '#f5b041',
    padding: 14,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 14,
  },
  primaryBtnText: { color: '#111317', fontWeight: '700', fontSize: 14 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 12,
    backgroundColor: '#181b20',
    borderBottomWidth: 1,
    borderBottomColor: '#262b33',
  },
  headerText: { color: '#f5b041', fontSize: 12, fontWeight: '700', flex: 1 },
  editBtn: { color: '#60a5fa', fontWeight: '600', marginLeft: 8 },
  chatArea: { flex: 1 },
  chatContent: { padding: 12 },
  emptyBox: { marginTop: 20, gap: 10 },
  emptyTitle: { color: '#9aa4b2', fontSize: 13, fontWeight: '600' },
  chip: {
    backgroundColor: '#1c2026',
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#2c323b',
  },
  chipText: { color: '#e2e8f0', fontSize: 13 },
  bubble: { padding: 12, borderRadius: 10, marginBottom: 12, maxWidth: '95%' },
  userBubble: { backgroundColor: '#1e3a5f', alignSelf: 'flex-end' },
  botBubble: { backgroundColor: '#1c2026', alignSelf: 'flex-start' },
  msgText: { color: '#f8fafc', fontSize: 14, lineHeight: 20 },
  card: {
    marginTop: 10,
    backgroundColor: '#13161b',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#2f3640',
    overflow: 'hidden',
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingTop: 8,
  },
  cardActionsRow: { flexDirection: 'row', gap: 12 },
  cardTitle: { color: '#f5b041', fontWeight: '700', fontSize: 13, flex: 1 },
  cardAction: { color: '#60a5fa', fontSize: 12, fontWeight: '600' },
  cardSub: { color: '#cbd5e1', fontSize: 12, paddingHorizontal: 10, paddingVertical: 6 },
  badge: {
    backgroundColor: '#262b33',
    color: '#f5b041',
    fontSize: 11,
    fontWeight: '700',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
  },
  webview: { height: 260, width: '100%' },
  splitBtnRow: { flexDirection: 'row' },
  leftDivider: { borderLeftWidth: 1, borderLeftColor: '#2f3640' },
  linkBtn: {
    backgroundColor: '#262b33',
    padding: 10,
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: '#2f3640',
  },
  linkBtnText: { color: '#60a5fa', fontWeight: '600', fontSize: 12 },
  inputBar: {
    flexDirection: 'row',
    padding: 10,
    backgroundColor: '#181b20',
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: '#262b33',
  },
  chatInput: {
    flex: 1,
    backgroundColor: '#22262e',
    color: '#fff',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  sendBtn: {
    backgroundColor: '#f5b041',
    justifyContent: 'center',
    paddingHorizontal: 16,
    borderRadius: 8,
  },
});
