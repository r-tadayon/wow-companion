import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import * as WebBrowser from 'expo-web-browser';
import { EMPTY_MEMORY } from './tools';
import { AppPreferences, ModelOption } from './types';

const SECURE_KEY_ID = 'wow_companion_google_gemini_key_v5';
const FALLBACK_KEY_ID = 'wow_companion_google_fallback_v5';
const PREFS_KEY = 'wow_companion_google_prefs_v5';

export const DEFAULT_GEMINI_MODELS: ModelOption[] = [
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash-Lite',
    badge: 'Fastest',
    description: 'Low-latency Gemini model for quick map, vendor, and AH lookups',
  },
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen',
    badge: 'Balanced',
    description: 'Fast everyday agent reasoning and multi-step tool execution',
    supportsMax: true,
  },
  {
    id: 'gemini-4-argon',
    label: 'Gemini 4 Argon',
    badge: 'Reasoning',
    description: 'Deeper build theorycrafting and dungeon/PvP strategy',
  },
  {
    id: 'gemini-4-carbon',
    label: 'Gemini 4 Carbon',
    badge: 'Flagship',
    description: 'Frontier reasoning for complex optimization',
  },
];

export const DEFAULT_PREFS: AppPreferences = {
  modelId: 'gemini-3.5-flash-lite',
  effort: 'low',
  availableModels: DEFAULT_GEMINI_MODELS,
  memory: EMPTY_MEMORY,
};

export async function openGoogleAIStudio(): Promise<void> {
  await WebBrowser.openBrowserAsync('https://aistudio.google.com/apikey');
}

export async function verifyAndFetchGoogleModels(apiKey: string): Promise<ModelOption[]> {
  const cleaned = apiKey.trim();
  if (!cleaned) {
    throw new Error('Paste your Google AI Studio key first.');
  }

  const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=100', {
    headers: { 'x-goog-api-key': cleaned },
  });

  const data = await res.json();
  if (!res.ok || data?.error) {
    throw new Error(data?.error?.message || `Google API rejected key (HTTP ${res.status}).`);
  }

  const rawModels: any[] = Array.isArray(data?.models) ? data.models : [];
  const chatModels = rawModels.filter((m) => {
    const name = String(m?.name || '').toLowerCase();
    const methods: string[] = Array.isArray(m?.supportedGenerationMethods)
      ? m.supportedGenerationMethods
      : [];
    return (
      name.includes('gemini') &&
      methods.includes('generateContent') &&
      !name.includes('embedding') &&
      !name.includes('tts') &&
      !name.includes('image') &&
      !name.includes('robotics')
    );
  });

  if (chatModels.length === 0) {
    return DEFAULT_GEMINI_MODELS;
  }

  const mapped: ModelOption[] = chatModels.map((m) => {
    const id = String(m.name).replace(/^models\//, '');
    const preset = DEFAULT_GEMINI_MODELS.find((p) => p.id === id);
    if (preset) return preset;

    const isLite = id.includes('lite');
    const isPro = id.includes('pro') || id.includes('carbon') || id.includes('argon');
    return {
      id,
      label: String(m.displayName || id).replace(/^models\//, ''),
      badge: isLite ? 'Fast' : isPro ? 'Pro' : 'Gemini',
      description: String(m.description || 'Enabled on your Google AI Studio account').slice(0, 95),
      supportsMax: id.includes('hydrogen') || id.includes('pro'),
    };
  });

  const priority = ['gemini-3.5-flash-lite', 'gemini-4-hydrogen', 'gemini-4-argon', 'gemini-4-carbon'];
  mapped.sort((a, b) => {
    const ia = priority.indexOf(a.id);
    const ib = priority.indexOf(b.id);
    if (ia !== -1 || ib !== -1) {
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    }
    return b.id.localeCompare(a.id);
  });

  return mapped;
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
    await SecureStore.deleteItemAsync('wow_companion_auth_v4');
  } catch {}
  try {
    await AsyncStorage.removeItem(FALLBACK_KEY_ID);
    await AsyncStorage.removeItem('wow_companion_auth_fallback_v4');
  } catch {}
}

export async function loadPreferences(): Promise<AppPreferences> {
  try {
    const raw = await AsyncStorage.getItem(PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AppPreferences>;
      const models =
        Array.isArray(parsed.availableModels) && parsed.availableModels.length > 0
          ? parsed.availableModels
          : DEFAULT_GEMINI_MODELS;
      return {
        modelId: parsed.modelId || models[0].id,
        effort: parsed.effort || DEFAULT_PREFS.effort,
        availableModels: models,
        memory: { ...EMPTY_MEMORY, ...(parsed.memory || {}) },
      };
    }
  } catch {}
  return DEFAULT_PREFS;
}

export async function savePreferences(prefs: AppPreferences): Promise<void> {
  try {
    await AsyncStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {}
}
