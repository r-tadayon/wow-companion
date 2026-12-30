import AsyncStorage from '@react-native-async-storage/async-storage';
import * as AuthSession from 'expo-auth-session';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import * as WebBrowser from 'expo-web-browser';
import { getArmoryProxyUrl } from './armory';
import { EMPTY_MEMORY } from './tools';
import { AppPreferences, ModelOption } from './types';

WebBrowser.maybeCompleteAuthSession();

const SECURE_KEY_ID = 'wow_companion_openrouter_key_v6';
const FALLBACK_KEY_ID = 'wow_companion_openrouter_fallback_v6';
const PREFS_KEY = 'wow_companion_openrouter_prefs_v6';

export const OPENROUTER_APP_URL = 'https://r-tadayon.github.io/wow-companion';
export const OPENROUTER_APP_TITLE = 'WoW: Forever Companion';

export const DEFAULT_OPENROUTER_MODELS: ModelOption[] = [
  {
    id: 'openrouter/free',
    label: 'Free Auto (Recommended)',
    badge: 'Free',
    description: 'Automatically picks a live free tool-calling model — works with $0 balance',
    isFree: true,
    supportsReasoning: false,
  },
  {
    id: 'google/gemini-2.5-flash-lite',
    label: 'Gemini 2.5 Flash-Lite',
    badge: 'Credits • Fast',
    description: 'Ultra-fast, very low cost Gemini model for maps, quests, and AH lookups',
    isFree: false,
    supportsReasoning: true,
  },
  {
    id: 'google/gemini-2.5-flash',
    label: 'Gemini 2.5 Flash',
    badge: 'Credits • Balanced',
    description: 'Strong everyday agent reasoning and multi-step tool chaining',
    isFree: false,
    supportsReasoning: true,
    supportsMax: true,
  },
  {
    id: 'google/gemini-2.5-pro',
    label: 'Gemini 2.5 Pro',
    badge: 'Credits • Deep',
    description: 'Deep talent build theorycrafting, AH arbitrage, and dungeon prep',
    isFree: false,
    supportsReasoning: true,
    supportsMax: true,
  },
  {
    id: 'anthropic/claude-sonnet-4',
    label: 'Claude Sonnet 4',
    badge: 'Credits • Pro',
    description: 'High-accuracy Anthropic Sonnet via your OpenRouter account',
    isFree: false,
    supportsReasoning: true,
  },
  {
    id: 'openai/gpt-4.1-mini',
    label: 'GPT-4.1 Mini',
    badge: 'Credits • Fast',
    description: 'Reliable OpenAI tool-calling model via OpenRouter',
    isFree: false,
    supportsReasoning: false,
  },
];

export const DEFAULT_PREFS: AppPreferences = {
  modelId: 'openrouter/free',
  effort: 'low',
  availableModels: DEFAULT_OPENROUTER_MODELS,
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

export function isFreeModelId(modelId: string): boolean {
  const lower = (modelId || '').toLowerCase();
  return lower === 'openrouter/free' || lower.endsWith(':free');
}

export async function openOpenRouterCreditsPage(): Promise<void> {
  await WebBrowser.openBrowserAsync('https://openrouter.ai/settings/credits');
}

export async function signInWithOpenRouter(): Promise<{
  apiKey: string;
  models: ModelOption[];
  defaultModelId: string;
  isFreeTier: boolean;
}> {
  const verifierBytes = await Crypto.getRandomBytesAsync(32);
  const codeVerifier = bytesToBase64Url(verifierBytes);
  const digestBuffer = await Crypto.digest(
    Crypto.CryptoDigestAlgorithm.SHA256,
    new TextEncoder().encode(codeVerifier)
  );
  const codeChallenge = bytesToBase64Url(new Uint8Array(digestBuffer));

  const appRedirect = AuthSession.makeRedirectUri({
    scheme: 'wow-companion',
    path: 'oauth-callback',
  });
  const workerBase = getArmoryProxyUrl();
  const callbackUrl =
    appRedirect === 'wow-companion://oauth-callback'
      ? `${workerBase}/oauth/openrouter/callback`
      : `${workerBase}/oauth/openrouter/callback?target=${encodeURIComponent(appRedirect)}`;

  const authUrl =
    `https://openrouter.ai/auth?callback_url=${encodeURIComponent(callbackUrl)}` +
    `&code_challenge=${encodeURIComponent(codeChallenge)}` +
    `&code_challenge_method=S256`;

  const result = await WebBrowser.openAuthSessionAsync(authUrl, appRedirect);
  if (result.type === 'cancel' || result.type === 'dismiss') {
    throw new Error('Sign-in was cancelled. Tap "Sign in with OpenRouter" whenever you are ready.');
  }
  if (result.type !== 'success' || !result.url) {
    throw new Error('Did not receive sign-in callback from OpenRouter. Please try again.');
  }

  const parsedUrl = new URL(result.url);
  const code = (parsedUrl.searchParams.get('code') || '').trim();
  if (!code) {
    throw new Error('OpenRouter callback did not include an authorization code.');
  }

  const exchangeRes = await fetch('https://openrouter.ai/api/v1/auth/keys', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'HTTP-Referer': OPENROUTER_APP_URL,
      'X-Title': OPENROUTER_APP_TITLE,
    },
    body: JSON.stringify({
      code,
      code_verifier: codeVerifier,
      code_challenge_method: 'S256',
    }),
  });

  const exchangeData = await exchangeRes.json().catch(() => ({}));
  if (!exchangeRes.ok || !exchangeData?.key) {
    throw new Error(
      exchangeData?.error?.message ||
        `OpenRouter rejected the sign-in exchange (HTTP ${exchangeRes.status}).`
    );
  }

  const apiKey = String(exchangeData.key).trim();
  await saveStoredApiKey(apiKey);
  const discovery = await discoverOpenRouterModels(apiKey);
  return {
    apiKey,
    models: discovery.models,
    defaultModelId: discovery.defaultModelId,
    isFreeTier: discovery.isFreeTier,
  };
}

export async function discoverOpenRouterModels(apiKey: string): Promise<{
  models: ModelOption[];
  defaultModelId: string;
  isFreeTier: boolean;
}> {
  let isFreeTier = true;

  try {
    const keyRes = await fetch('https://openrouter.ai/api/v1/key', {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'HTTP-Referer': OPENROUTER_APP_URL,
        'X-Title': OPENROUTER_APP_TITLE,
      },
    });
    if (keyRes.ok) {
      const keyJson = await keyRes.json().catch(() => null);
      const info = keyJson?.data;
      if (info && typeof info.is_free_tier === 'boolean') {
        isFreeTier = info.is_free_tier;
      }
      if (typeof info?.limit_remaining === 'number' && info.limit_remaining > 0.05) {
        isFreeTier = false;
      }
    }
  } catch {}

  try {
    const res = await fetch('https://openrouter.ai/api/v1/models', {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'HTTP-Referer': OPENROUTER_APP_URL,
        'X-Title': OPENROUTER_APP_TITLE,
      },
    });
    if (!res.ok) {
      return {
        models: DEFAULT_OPENROUTER_MODELS,
        defaultModelId: isFreeTier ? 'openrouter/free' : 'google/gemini-2.5-flash-lite',
        isFreeTier,
      };
    }

    const payload = await res.json().catch(() => null);
    const raw: any[] = Array.isArray(payload?.data) ? payload.data : [];

    // Always lead with OpenRouter's smart free tool-calling router
    const curated: ModelOption[] = [DEFAULT_OPENROUTER_MODELS[0]];
    const seen = new Set<string>(['openrouter/free']);

    // Add up to 5 reliable live :free models that explicitly support tool calling
    const freePriority = [
      'nvidia/nemotron-3.5-lightning:free',
      'z-ai/glm-5.3:free',
      'google/gemma-4-31b-it:free',
      'nvidia/nemotron-3.5-super-vl:free',
      'google/gemma-4-26b-a4b-it:free',
      'scaledown/toolcall:free',
      'nvidia/nemotron-3-ultra-550b-a55b:free',
    ];
    const freeToolModels = raw
      .filter((m) => {
        const id = String(m?.id || '');
        const params: string[] = Array.isArray(m?.supported_parameters)
          ? m.supported_parameters
          : [];
        const promptCost = Number(m?.pricing?.prompt ?? 1);
        return (
          id.endsWith(':free') &&
          !id.startsWith('~') &&
          promptCost === 0 &&
          params.includes('tools') &&
          !id.includes('vision-only')
        );
      })
      .sort((a, b) => {
        const ia = freePriority.indexOf(String(a.id));
        const ib = freePriority.indexOf(String(b.id));
        if (ia !== -1 || ib !== -1) {
          return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
        }
        return Number(b?.context_length || 0) - Number(a?.context_length || 0);
      })
      .slice(0, 5);

    for (const m of freeToolModels) {
      const id = String(m.id);
      if (seen.has(id)) continue;
      seen.add(id);
      const params: string[] = Array.isArray(m?.supported_parameters)
        ? m.supported_parameters
        : [];
      curated.push({
        id,
        label: String(m.name || id).replace(/\s*\(free\)\s*$/i, '').slice(0, 42),
        badge: 'Free',
        description: String(m.description || 'Free tool-capable model on OpenRouter').slice(0, 92),
        isFree: true,
        supportsReasoning: params.includes('reasoning') || params.includes('include_reasoning'),
      });
    }

    // Add curated paid models if present in OpenRouter's live catalog (plus newer Gemini models)
    const preferredPaidIds = [
      'google/gemini-3.5-flash-lite',
      'google/gemini-2.5-flash-lite',
      'google/gemini-2.5-flash',
      'google/gemini-2.5-pro',
      'anthropic/claude-sonnet-4',
      'openai/gpt-4.1-mini',
      'openai/gpt-4.1',
      'deepseek/deepseek-chat-v3-0324',
    ];

    const byId = new Map<string, any>();
    for (const m of raw) {
      if (m?.id) byId.set(String(m.id), m);
    }

    for (const id of preferredPaidIds) {
      if (seen.has(id)) continue;
      const live = byId.get(id);
      if (!live) continue;
      const params: string[] = Array.isArray(live?.supported_parameters)
        ? live.supported_parameters
        : [];
      if (params.length > 0 && !params.includes('tools')) continue;
      seen.add(id);
      const preset = DEFAULT_OPENROUTER_MODELS.find((p) => p.id === id);
      const supportsReasoning =
        params.includes('reasoning') || params.includes('include_reasoning');
      curated.push(
        preset
          ? { ...preset, supportsReasoning: preset.supportsReasoning ?? supportsReasoning }
          : {
              id,
              label: String(live.name || id).replace(/^[^:]+:\s*/, '').slice(0, 42),
              badge: id.includes('pro') ? 'Credits • Deep' : 'Credits',
              description: String(
                live.description || 'Tool-capable model via your OpenRouter credits'
              ).slice(0, 92),
              isFree: false,
              supportsReasoning,
              supportsMax: supportsReasoning && (id.includes('pro') || id.includes('flash')),
            }
      );
    }

    const models = curated.length > 1 ? curated : DEFAULT_OPENROUTER_MODELS;
    const paidDefault =
      models.find((m) => m.id === 'google/gemini-3.5-flash-lite')?.id ||
      models.find((m) => m.id === 'google/gemini-2.5-flash-lite')?.id ||
      models.find((m) => m.id === 'google/gemini-2.5-flash')?.id ||
      'openrouter/free';

    return {
      models,
      defaultModelId: isFreeTier ? 'openrouter/free' : paidDefault,
      isFreeTier,
    };
  } catch {
    return {
      models: DEFAULT_OPENROUTER_MODELS,
      defaultModelId: isFreeTier ? 'openrouter/free' : 'google/gemini-2.5-flash-lite',
      isFreeTier,
    };
  }
}

export async function loadStoredApiKey(): Promise<string> {
  try {
    const v = await SecureStore.getItemAsync(SECURE_KEY_ID);
    if (v?.trim()) return v.trim();
  } catch {}
  try {
    return (await AsyncStorage.getItem(FALLBACK_KEY_ID))?.trim() || '';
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
    await SecureStore.deleteItemAsync('wow_companion_google_gemini_key_v5');
    await SecureStore.deleteItemAsync('wow_companion_auth_v4');
  } catch {}
  try {
    await AsyncStorage.removeItem(FALLBACK_KEY_ID);
    await AsyncStorage.removeItem('wow_companion_google_fallback_v5');
    await AsyncStorage.removeItem('wow_companion_auth_fallback_v4');
  } catch {}
}

export async function loadPreferences(): Promise<AppPreferences> {
  try {
    const raw = await AsyncStorage.getItem(PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AppPreferences>;
      const models = parsed.availableModels?.length
        ? parsed.availableModels
        : DEFAULT_OPENROUTER_MODELS;
      return {
        modelId: parsed.modelId || models[0].id,
        effort: parsed.effort || DEFAULT_PREFS.effort,
        availableModels: models,
        memory: { ...EMPTY_MEMORY, ...(parsed.memory || {}) },
        characterSetupDismissed: Boolean(
          parsed.characterSetupDismissed || parsed.memory?.characterName?.trim()
        ),
      };
    }
    // Migrate character memory forward cleanly if user previously used v5 preferences
    const legacyRaw = await AsyncStorage.getItem('wow_companion_google_prefs_v5');
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw) as Partial<AppPreferences>;
      if (legacy?.memory) {
        return {
          ...DEFAULT_PREFS,
          memory: { ...EMPTY_MEMORY, ...legacy.memory },
        };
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
