import AsyncStorage from '@react-native-async-storage/async-storage';
import * as AuthSession from 'expo-auth-session';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import * as WebBrowser from 'expo-web-browser';
import { EMPTY_MEMORY } from './tools';
import {
  AppPreferences,
  AuthProvider,
  EffortLevel,
  ModelOption,
  StoredAuth,
} from './types';

const SECURE_AUTH_ID = 'wow_companion_auth_v4';
const FALLBACK_AUTH_ID = 'wow_companion_auth_fallback_v4';
const PREFS_KEY = 'wow_companion_prefs_v4';
const LEGACY_KEYS = ['wow_companion_gemini_api_key', 'wow_forever_state_v2'];

export const MODEL_OPTIONS: ModelOption[] = [
  {
    id: 'google/gemini-2.5-flash-lite',
    label: 'Gemini 2.5 Flash-Lite',
    badge: 'Fastest',
    description: 'Ultra-fast, low-cost Gemini model for quick map, vendor, and AH queries',
    provider: 'openrouter',
  },
  {
    id: 'google/gemini-2.5-flash',
    label: 'Gemini 2.5 Flash',
    badge: 'Balanced',
    description: 'Strong everyday reasoning and multi-step tool chaining',
    provider: 'openrouter',
  },
  {
    id: 'google/gemini-2.5-pro',
    label: 'Gemini 2.5 Pro',
    badge: 'Deep',
    description: 'Complex talent builds, raid prep, and route optimization',
    provider: 'openrouter',
  },
  {
    id: 'anthropic/claude-sonnet-4',
    label: 'Claude Sonnet 4',
    badge: 'Alt',
    description: 'Anthropic Sonnet via your connected OpenRouter account',
    provider: 'openrouter',
  },
  {
    id: 'gemini-3.5-flash-lite',
    label: '3.5 Flash-Lite',
    badge: 'Fastest',
    description: 'Direct Google AI Studio fast model',
    provider: 'gemini',
  },
  {
    id: 'gemini-4-hydrogen',
    label: '4 Hydrogen',
    badge: 'Balanced',
    description: 'Direct Google AI Studio balanced agent model',
    provider: 'gemini',
    supportsMax: true,
  },
  {
    id: 'gemini-4-argon',
    label: '4 Argon',
    badge: 'Reasoning',
    description: 'Direct Google AI Studio deeper reasoning model',
    provider: 'gemini',
  },
];

export function defaultModelForProvider(provider: AuthProvider): string {
  return provider === 'openrouter' ? 'google/gemini-2.5-flash-lite' : 'gemini-3.5-flash-lite';
}

export const DEFAULT_PREFS: AppPreferences = {
  modelId: 'google/gemini-2.5-flash-lite',
  effort: 'low',
  memory: EMPTY_MEMORY,
};

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function bytesToBase64Url(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const triple = (a << 16) | (b << 8) | c;
    out += B64_CHARS[(triple >> 18) & 63];
    out += B64_CHARS[(triple >> 12) & 63];
    if (i + 1 < bytes.length) out += B64_CHARS[(triple >> 6) & 63];
    if (i + 2 < bytes.length) out += B64_CHARS[triple & 63];
  }
  return out.replace(/\+/g, '-').replace(/\//g, '_');
}

export async function signInWithOpenRouterOAuth(): Promise<StoredAuth> {
  const verifierBytes = await Crypto.getRandomBytesAsync(32);
  const codeVerifier = bytesToBase64Url(verifierBytes);
  const digestBuffer = await Crypto.digest(
    Crypto.CryptoDigestAlgorithm.SHA256,
    new TextEncoder().encode(codeVerifier)
  );
  const codeChallenge = bytesToBase64Url(new Uint8Array(digestBuffer));

  const redirectUri = AuthSession.makeRedirectUri({ scheme: 'wow-companion', path: 'auth' });
  const authUrl =
    'https://openrouter.ai/auth?callback_url=' +
    encodeURIComponent(redirectUri) +
    '&code_challenge=' +
    encodeURIComponent(codeChallenge) +
    '&code_challenge_method=S256';

  const result = await WebBrowser.openAuthSessionAsync(authUrl, redirectUri);
  if (result.type !== 'success' || !result.url) {
    throw new Error('Sign-in was canceled before completion.');
  }

  const match = result.url.match(/[?&]code=([^&#]+)/);
  const code = match ? decodeURIComponent(match[1]) : '';
  if (!code) {
    throw new Error('Provider did not return an authorization code.');
  }

  const exchangeRes = await fetch('https://openrouter.ai/api/v1/auth/keys', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      code,
      code_verifier: codeVerifier,
      code_challenge_method: 'S256',
    }),
  });

  const data = await exchangeRes.json();
  if (!exchangeRes.ok || !data?.key) {
    throw new Error(data?.error?.message || 'Could not exchange authorization code.');
  }

  const auth: StoredAuth = { provider: 'openrouter', token: String(data.key).trim() };
  await saveStoredAuth(auth);
  return auth;
}

export async function loadStoredAuth(): Promise<StoredAuth | null> {
  try {
    const raw = await SecureStore.getItemAsync(SECURE_AUTH_ID);
    if (raw) {
      const parsed = JSON.parse(raw) as StoredAuth;
      if (parsed?.token) return parsed;
    }
  } catch {}
  try {
    const fallback = await AsyncStorage.getItem(FALLBACK_AUTH_ID);
    if (fallback) {
      const parsed = JSON.parse(fallback) as StoredAuth;
      if (parsed?.token) return parsed;
    }
    const legacyKey = await SecureStore.getItemAsync(LEGACY_KEYS[0]);
    if (legacyKey && legacyKey.trim()) {
      const migrated: StoredAuth = { provider: 'gemini', token: legacyKey.trim() };
      await saveStoredAuth(migrated);
      return migrated;
    }
  } catch {}
  return null;
}

export async function saveStoredAuth(auth: StoredAuth): Promise<void> {
  const payload = JSON.stringify({ provider: auth.provider, token: auth.token.trim() });
  try {
    await SecureStore.setItemAsync(SECURE_AUTH_ID, payload);
    await AsyncStorage.removeItem(FALLBACK_AUTH_ID);
  } catch {
    await AsyncStorage.setItem(FALLBACK_AUTH_ID, payload);
  }
}

export async function clearStoredAuth(): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(SECURE_AUTH_ID);
    await SecureStore.deleteItemAsync(LEGACY_KEYS[0]);
  } catch {}
  try {
    await AsyncStorage.removeItem(FALLBACK_AUTH_ID);
    await AsyncStorage.removeItem(LEGACY_KEYS[1]);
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
  } catch {}
  return DEFAULT_PREFS;
}

export async function savePreferences(prefs: AppPreferences): Promise<void> {
  try {
    await AsyncStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {}
}
