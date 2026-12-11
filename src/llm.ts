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

function buildFallbackAck(userPrompt: string): string {
  const q = userPrompt.toLowerCase();
  if (/\b(ah|auction|price|writ|crate|gold|flip|margin|profit|buy|sell|cheap)\b/.test(q)) {
    return 'On it — let me scan the live WoW: Forever Auction House and crunch the numbers for you. One sec!';
  }
  if (/\b(flight|fp|nearest|closest|repair|mailbox|mail|inn|vendor|npc|trainer|where)\b/.test(q)) {
    return 'Sure thing — let me check the verified WoW: Forever map and active NPC spawns for you. Hang tight a sec!';
  }
  if (/\b(talent|spec|build|pvp|feral|resto|balance|respec|point)\b/.test(q)) {
    return 'Got it — let me review your WoW: Forever talent tree and put together a legal build for you. One sec!';
  }
  if (/\b(dungeon|raid|boss|guide|sm|vc|zf|brd|gnomer|dalaran|drowned|quest)\b/.test(q)) {
    return 'Sure — let me pull the live WoW: Forever dungeon and quest data for you. Give me a moment!';
  }
  if (/\b(bis|gear|upgrade|loot|drop|weapon|armor)\b/.test(q)) {
    return 'On it — let me cross-check your gear against the live WoW: Forever item database. One sec!';
  }
  return 'Got it — let me look up the live WoW: Forever data on that so I give you an accurate answer. One sec!';
}

export async function generateQuickAck(
  apiKey: string,
  userPrompt: string,
  context?: { region?: string; ruleset?: string; faction?: string; currentZone?: string }
): Promise<string> {
  const cleaned = userPrompt.trim();
  if (!cleaned) return buildFallbackAck('');

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 2400) : null;

  try {
    const houseHint = [context?.region, context?.ruleset, context?.faction].filter(Boolean).join(' ');
    const endpoint =
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent';
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [
              {
                text:
                  `You are a friendly World of Warcraft: Forever companion. The player just asked:\n"${cleaned.slice(0, 260)}"\n` +
                  (houseHint ? `(Player realm/faction: ${houseHint}${context?.currentZone ? `, in ${context.currentZone}` : ''})\n` : '') +
                  'Write ONE short, warm, conversational sentence (10-22 words) that naturally acknowledges their specific question/topic and lets them know you are looking up live WoW: Forever data and will be right back. Example style: "The best fishing drops? Sure, let me look that up for you — one sec!" Do NOT answer the question, do NOT use bullet points, markdown, or entity tags.',
              },
            ],
          },
        ],
        generationConfig: {
          thinkingConfig: { thinkingLevel: 'minimal' },
          maxOutputTokens: 60,
          temperature: 0.5,
        },
      }),
      ...(controller ? { signal: controller.signal } : {}),
    });

    if (!res.ok) return buildFallbackAck(cleaned);
    const data = await res.json().catch(() => null);
    const parts = data?.candidates?.[0]?.content?.parts || [];
    const text = parts
      .filter((p: any) => p.text && !p.thought)
      .map((p: any) => p.text)
      .join('')
      .replace(/^["']|["']$/g, '')
      .trim();

    if (text && text.length >= 12 && text.length <= 220) {
      return text;
    }
    return buildFallbackAck(cleaned);
  } catch {
    return buildFallbackAck(cleaned);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function describeToolProgress(
  toolName: string,
  args: Record<string, any>,
  memory: AppPreferences['memory'],
  profile?: CharacterProfile | null
): string {
  const house = [
    profile?.region || memory.region || 'US',
    profile?.ruleset || memory.ruleset || 'PvP',
    profile?.faction || memory.faction || 'Alliance',
  ]
    .filter(Boolean)
    .join(' ');
  switch (toolName) {
    case 'check_auction_price':
      return args?.itemName
        ? `Checking ${house} AH for ${String(args.itemName).slice(0, 32)}...`
        : `Scanning ${house} Auction House...`;
    case 'calculate_ah_bundles':
      return `Crunching AH bundle totals & profit margins...`;
    case 'batch_lookup_item_details':
      return `Verifying WoW: Forever item & recipe details...`;
    case 'find_forever_npc':
      return args?.query
        ? `Finding active WoW: Forever NPCs for "${String(args.query).slice(0, 28)}"...`
        : `Searching live WoW: Forever NPCs & services...`;
    case 'find_nearest_flight_path':
      return `Calculating nearest verified flight paths...`;
    case 'find_forever_dungeon':
    case 'prepare_dungeon_guide':
      return args?.dungeonName || args?.query
        ? `Pulling live WoW: Forever data for ${String(args.dungeonName || args.query).slice(0, 28)}...`
        : `Checking WoW: Forever dungeon database...`;
    case 'search_classic_db':
      return args?.query
        ? `Searching live WoW: Forever DB for "${String(args.query).slice(0, 28)}"...`
        : `Searching live WoW: Forever database...`;
    case 'show_talent_build':
    case 'get_class_talents':
      return `Validating WoW: Forever talent tree & point budget...`;
    case 'show_gear_loadout':
      return `Verifying gear upgrades in WoW: Forever DB...`;
    case 'show_map_pin':
      return `Verifying map coordinates...`;
    default:
      return `Looking up live WoW: Forever data...`;
  }
}

export async function runAgentTurn(
  apiKey: string,
  prefs: AppPreferences,
  history: ChatMessage[],
  onMemoryUpdated: (nextPrefs: AppPreferences) => Promise<void>,
  characterProfile?: CharacterProfile | null,
  onProgress?: (status: string) => void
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
  // Exclude lightweight acknowledgement bubbles from LLM conversation history
  const contents: any[] = history
    .filter((m) => !m.isAck)
    .map((m) => ({
      role: m.role === 'user' ? 'user' : 'model',
      parts: [{ text: m.text }],
    }));
  const MAX_TOOL_STEPS = 10;
  let hadApiError = false;
  for (let step = 0; step < MAX_TOOL_STEPS; step++) {
    if (step === 0) {
      onProgress?.('Checking live WoW: Forever sources...');
    }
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
      onProgress?.(describeToolProgress(name, args || {}, activePrefs.memory, characterProfile));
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
    onProgress?.('Analyzing verified data...');
  }

  // If the model exhausted tool steps without emitting a final text answer, force one final synthesis call without tools
  if (!finalReply && !hadApiError) {
    onProgress?.('Putting together your answer...');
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
