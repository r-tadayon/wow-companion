import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { EMPTY_MEMORY } from './tools';
import { AppPreferences, EffortLevel, ModelId, ModelOption } from './types';

const SECURE_KEY_ID = 'wow_companion_gemini_api_key';
const FALLBACK_KEY_ID = 'wow_companion_fallback_key';
const PREFS_KEY = 'wow_companion_prefs_v3';
const LEGACY_STATE_KEY = 'wow_forever_state_v2';

export const MODEL_OPTIONS: ModelOption[] = [
  {
    id: 'gemini-3.5-flash-lite',
    label: '3.5 Flash-Lite',
    badge: 'Fastest',
    description: 'Ultra-low latency & cost for quick map, vendor, and AH lookups',
  },
  {
    id: 'gemini-4-hydrogen',
    label: '4 Hydrogen',
    badge: 'Balanced',
    description: 'Fast everyday agent reasoning and multi-step tool execution',
    supportsMax: true,
  },
  {
    id: 'gemini-4-argon',
    label: '4 Argon',
    badge: 'Reasoning',
    description: 'Deeper build theorycrafting and dungeon/PvP strategy',
  },
  {
    id: 'gemini-4-carbon',
    label: '4 Carbon',
    badge: 'Flagship',
    description: 'Strongest frontier reasoning for complex optimization',
  },
];

export const DEFAULT_PREFS: AppPreferences = {
  modelId: 'gemini-3.5-flash-lite',
  effort: 'low',
  memory: EMPTY_MEMORY,
};

export function buildThinkingConfig(modelId: ModelId, effort: EffortLevel) {
  if (modelId === 'gemini-3.5-flash-lite') {
    const level = effort === 'low' ? 'minimal' : effort === 'medium' ? 'medium' : 'high';
    return { thinkingLevel: level };
  }
  if (modelId === 'gemini-4-hydrogen') {
    return { thinkingLevel: effort === 'max' ? 'xhigh' : effort };
  }
  return { thinkingLevel: effort === 'max' ? 'high' : effort };
}

export async function loadStoredApiKey(): Promise<string> {
  try {
    const secureVal = await SecureStore.getItemAsync(SECURE_KEY_ID);
    if (secureVal && secureVal.trim()) return secureVal.trim();
  } catch {}
  try {
    const fallbackVal = await AsyncStorage.getItem(FALLBACK_KEY_ID);
    return fallbackVal?.trim() || '';
  } catch {
    return '';
  }
}

export async function saveStoredApiKey(apiKey: string): Promise<void> {
  const cleaned = apiKey.trim();
  try {
    await SecureStore.setItemAsync(SECURE_KEY_ID, cleaned);
    await AsyncStorage.removeItem(FALLBACK_KEY_ID);
  } catch {
    await AsyncStorage.setItem(FALLBACK_KEY_ID, cleaned);
  }
}

export async function clearStoredApiKey(): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(SECURE_KEY_ID);
  } catch {}
  try {
    await AsyncStorage.removeItem(FALLBACK_KEY_ID);
  } catch {}
}

export async function loadPreferences(): Promise<AppPreferences> {
  try {
    const raw = await AsyncStorage.getItem(PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AppPreferences>;
      return {
        modelId: parsed.modelId || DEFAULT_PREFS.modelId,
        effort: parsed.effort || DEFAULT_PREFS.effort,
        memory: { ...EMPTY_MEMORY, ...(parsed.memory || {}) },
      };
    }
    const legacyRaw = await AsyncStorage.getItem(LEGACY_STATE_KEY);
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw);
      if (legacy?.memory) {
        return { ...DEFAULT_PREFS, memory: { ...EMPTY_MEMORY, ...legacy.memory } };
      }
    }
  } catch {}
  return DEFAULT_PREFS;
}

export async function savePreferences(prefs: AppPreferences): Promise<void> {
  try {
    await AsyncStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {}
}
