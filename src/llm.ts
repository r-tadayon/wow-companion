import { buildSystemPrompt, executeToolCall, GEMINI_TOOLS } from './tools';
import { verifyForeverPin } from './travel';
import {
  AppPreferences,
  AuctionCardData,
  CharacterProfile,
  ChatMessage,
  EffortLevel,
  GearLoadoutCardData,
  MapCardData,
  TalentCardData,
} from './types';
import { prefetchEntitiesInText } from './wowdb';

function buildGeminiThinking(modelId: string, effort: EffortLevel) {
  if (modelId === 'gemini-3.5-flash-lite') {
    return { thinkingLevel: effort === 'low' ? 'minimal' : effort === 'medium' ? 'medium' : 'high' };
  }
  if (modelId === 'gemini-4-hydrogen') {
    return { thinkingLevel: effort === 'max' ? 'xhigh' : effort };
  }
  return { thinkingLevel: effort === 'max' ? 'high' : effort };
}

const GEMINI_TIMEOUT_MS = 45000;

function isTransientGeminiError(status: number, data: any): boolean {
  if (status === 429 || status === 500 || status === 502 || status === 503 || status === 504) {
    return true;
  }
  const msg = String(data?.error?.message || '').toLowerCase();
  const code = String(data?.error?.status || '').toUpperCase();
  return (
    code === 'UNAVAILABLE' ||
    code === 'RESOURCE_EXHAUSTED' ||
    msg.includes('high demand') ||
    msg.includes('overloaded') ||
    msg.includes('temporarily unavailable')
  );
}

async function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function postGeminiWithRetry(
  endpoint: string,
  apiKey: string,
  payload: Record<string, any>,
  maxRetries = 2
): Promise<{ status: number; data: any }> {
  let lastStatus = 0;
  let lastData: any = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS) : null;

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify(payload),
        ...(controller ? { signal: controller.signal } : {}),
      });
      lastStatus = res.status;
      lastData = await res.json().catch(() => ({
        error: { message: `HTTP ${res.status} ${res.statusText || 'Error'}` },
      }));

      if (!lastData?.error && res.ok) {
        return { status: res.status, data: lastData };
      }
      if (attempt < maxRetries && isTransientGeminiError(res.status, lastData)) {
        await sleepMs(1500 * (attempt + 1));
        continue;
      }
      return { status: res.status, data: lastData };
    } catch (err: any) {
      const aborted = err?.name === 'AbortError';
      lastStatus = aborted ? 504 : 0;
      lastData = {
        error: {
          message: aborted
            ? 'Request timed out while waiting for Google Gemini.'
            : String(err?.message || 'Network error calling Google Gemini.'),
        },
      };
      if (attempt < maxRetries) {
        await sleepMs(1500 * (attempt + 1));
        continue;
      }
      return { status: lastStatus, data: lastData };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  return { status: lastStatus, data: lastData };
}

export async function runAgentTurn(
  apiKey: string,
  prefs: AppPreferences,
  history: ChatMessage[],
  onMemoryUpdated: (nextPrefs: AppPreferences) => Promise<void>,
  characterProfile?: CharacterProfile | null
): Promise<{
  reply: string;
  mapCard?: MapCardData;
  talentCard?: TalentCardData;
  gearCard?: GearLoadoutCardData;
  auctionCard?: AuctionCardData;
}> {
  let activePrefs = prefs;
  let attachedMap: MapCardData | undefined;
  let attachedTalent: TalentCardData | undefined;
  let attachedGear: GearLoadoutCardData | undefined;
  let attachedAuction: AuctionCardData | undefined;
  const toolVerifiedMapTags = new Set<string>();
  let finalReply = '';

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${activePrefs.modelId}:generateContent`;
  const contents: any[] = history.map((m) => ({
    role: m.role === 'user' ? 'user' : 'model',
    parts: [{ text: m.text }],
  }));
  const MAX_TOOL_STEPS = 10;
  let hadApiError = false;
  for (let step = 0; step < MAX_TOOL_STEPS; step++) {
    const { status, data } = await postGeminiWithRetry(endpoint, apiKey, {
      systemInstruction: {
        parts: [{ text: buildSystemPrompt(activePrefs.memory, characterProfile) }],
      },
      contents,
      tools: GEMINI_TOOLS,
      generationConfig: { thinkingConfig: buildGeminiThinking(activePrefs.modelId, activePrefs.effort) },
    });

    if (data?.error) {
      hadApiError = true;
      const hint =
        isTransientGeminiError(status, data) && activePrefs.modelId !== 'gemini-3.5-flash-lite'
          ? '\n\n(Google returned a temporary high-demand spike after retrying. Tap Send to retry or switch to Gemini 3.5 Flash-Lite.)'
          : '';
      finalReply = `Google Gemini Error: ${data.error.message}${hint}`;
      break;
    }

    const parts = data?.candidates?.[0]?.content?.parts || [];
    const fnCalls = parts.filter((p: any) => p.functionCall);

    if (fnCalls.length === 0) {
      finalReply = parts.filter((p: any) => p.text && !p.thought).map((p: any) => p.text).join('').trim();
      break;
    }

    contents.push({ role: 'model', parts });
    const fnResponseParts: any[] = [];
    for (const fnPart of fnCalls) {
      const { name, args } = fnPart.functionCall;
      const result = await executeToolCall(
        name,
        args || {},
        activePrefs.memory,
        characterProfile
      );
      if (result.updatedMemory) {
        activePrefs = { ...activePrefs, memory: result.updatedMemory };
        await onMemoryUpdated(activePrefs);
      }
      if (result.mapCard) {
        attachedMap = result.mapCard;
        toolVerifiedMapTags.add(
          `${result.mapCard.uimapId}|${result.mapCard.x}|${result.mapCard.y}`
        );
      }
      if (result.talentCard) attachedTalent = result.talentCard;
      if (result.gearCard) attachedGear = result.gearCard;
      if (result.auctionCard) attachedAuction = result.auctionCard;
      // Record any verified [[map:...]] tags returned inside toolOutput
      try {
        const outJson = JSON.stringify(result.toolOutput || {});
        for (const tm of outJson.matchAll(/\[\[map:(\d+)\|([\d.]+)\|([\d.]+)\|/g)) {
          toolVerifiedMapTags.add(`${Number(tm[1])}|${Number(tm[2])}|${Number(tm[3])}`);
        }
      } catch {}
      fnResponseParts.push({ functionResponse: { name, response: result.toolOutput } });
    }
    contents.push({ role: 'user', parts: fnResponseParts });
  }

  // If the model exhausted tool steps without emitting a final text answer, force one final synthesis call without tools
  if (!finalReply && !hadApiError) {
    contents.push({
      role: 'user',
      parts: [
        {
          text: 'Stop calling tools and write your complete, clear final answer to the user now based strictly on the verified tool results above.',
        },
      ],
    });
    const { data: synthData } = await postGeminiWithRetry(endpoint, apiKey, {
      systemInstruction: {
        parts: [{ text: buildSystemPrompt(activePrefs.memory, characterProfile) }],
      },
      contents,
      generationConfig: { thinkingConfig: buildGeminiThinking(activePrefs.modelId, activePrefs.effort) },
    });
    const synthParts = synthData?.candidates?.[0]?.content?.parts || [];
    finalReply = synthParts
      .filter((p: any) => p.text && !p.thought)
      .map((p: any) => p.text)
      .join('')
      .trim();
  }

  if (!finalReply && attachedMap) {
    finalReply = `${attachedMap.label} is in ${attachedMap.zone} (${attachedMap.x}, ${attachedMap.y}). Tap the map below to expand.`;
  }

  const replyText = finalReply || 'Unable to complete the response — please try asking again.';

  // Defense-in-depth: validate any inline [[map:...]] tags against live WoW: Forever NPC / FP / POI data
  const faction = characterProfile?.faction || activePrefs.memory.faction;
  const mapTagRegex = /\[\[map:(\d+)\|([\d.]+)\|([\d.]+)\|([^|\]]+)\|([^\]]+)\]\]/g;
  const tagMatches = Array.from(replyText.matchAll(mapTagRegex));
  let sanitizedReply = replyText;
  if (tagMatches.length > 0) {
    const replacements = await Promise.all(
      tagMatches.map(async (m) => {
        const full = m[0];
        const uimapId = Number(m[1]);
        const x = Number(m[2]);
        const y = Number(m[3]);
        const zone = m[4].trim();
        const label = m[5].trim();
        const coordKey = `${uimapId}|${x}|${y}`;
        if (toolVerifiedMapTags.has(coordKey)) {
          return { full, next: full };
        }
        try {
          const check = await verifyForeverPin({ label, zone, uimapId, x, y, faction });
          if (!check.verified) {
            return { full, next: `${label} (unverified)` };
          }
          if (check.snapped) {
            return {
              full,
              next: `[[map:${check.uimapId}|${check.x}|${check.y}|${check.zone}|${check.label}]]`,
            };
          }
          // Not returned by any tool and not matched to a live NPC/FP/POI — strip guessed coordinates
          return { full, next: zone };
        } catch {}
        return { full, next: zone };
      })
    );
    for (const r of replacements) {
      if (r.next !== r.full) {
        sanitizedReply = sanitizedReply.split(r.full).join(r.next);
      }
    }
  }

  await prefetchEntitiesInText(sanitizedReply);

  return {
    reply: sanitizedReply,
    mapCard: attachedMap,
    talentCard: attachedTalent,
    gearCard: attachedGear,
    auctionCard: attachedAuction,
  };
}
