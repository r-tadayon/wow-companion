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

const GENERIC_ACKS = [
  "I'll get right on that — give me just a sec.",
  'Let me check on that for you, one moment!',
  'On it! Hang tight for a second while I pull that together.',
  'Sure thing — let me look into that for you.',
  'Good question — give me a moment to check.',
  'Let me check, I’ll be right back with the details.',
  'On it — give me a sec to make sure I get this right for you.',
  'Give me just a moment to look that up.',
];

let lastGenericAckIdx = -1;

function pickGenericAck(): string {
  let idx = Math.floor(Math.random() * GENERIC_ACKS.length);
  if (idx === lastGenericAckIdx) {
    idx = (idx + 1) % GENERIC_ACKS.length;
  }
  lastGenericAckIdx = idx;
  return GENERIC_ACKS[idx];
}

function buildFallbackAck(userPrompt: string): string {
  if (Math.random() < 0.45) {
    return pickGenericAck();
  }
  const q = userPrompt.toLowerCase();
  if (/\b(ah|auction|price|writ|crate|gold|flip|margin|profit|buy|sell|cheap)\b/.test(q)) {
    return 'On it — let me check the Auction House and run the numbers for you. One sec!';
  }
  if (/\b(flight|fp|nearest|closest|repair|mailbox|mail|inn|vendor|npc|trainer|where)\b/.test(q)) {
    return 'Let me check the map and double-check who is actually spawned there — one sec!';
  }
  if (/\b(stat|stats|priority|priorities|intellect|stamina|spirit|spell power|agility|strength)\b/.test(q)) {
    return 'Give me a sec to put that stat breakdown together for your character.';
  }
  if (/\b(talent|spec|build|pvp|feral|resto|balance|respec|point)\b/.test(q)) {
    return 'Let me look over your talents and put a solid recommendation together — one sec!';
  }
  if (/\b(dungeon|raid|boss|guide|sm|vc|zf|brd|gnomer|dalaran|drowned|quest)\b/.test(q)) {
    return 'Let me pull up the details on that for you — give me just a moment.';
  }
  if (/\b(bis|gear|upgrade|loot|drop|weapon|armor)\b/.test(q)) {
    return 'Let me look over your gear and find the best options for you — one sec!';
  }
  return pickGenericAck();
}

export async function generateQuickAck(
  apiKey: string,
  userPrompt: string,
  context?: { spec?: string; charClass?: string }
): Promise<string> {
  const cleaned = userPrompt.trim();
  if (!cleaned) return pickGenericAck();

  // ~35% of the time, reply immediately with a natural generic ack for conversational variety
  if (Math.random() < 0.35) {
    return pickGenericAck();
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 2400) : null;

  try {
    const roleHint = [context?.spec, context?.charClass].filter(Boolean).join(' ');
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
                  `You are a friendly World of Warcraft: Forever companion talking to a player${roleHint ? ` (${roleHint})` : ''}.\n` +
                  `The player just asked:\n"${cleaned.slice(0, 260)}"\n` +
                  'Write ONE short, casual, natural sentence (6-18 words) like a helpful guildmate letting them know you are on it and need a moment to put together a solid answer.\n' +
                  'Vary your phrasing naturally — do NOT always repeat their question as "<topic>? Sure!". Mix styles like:\n' +
                  '- "On it — let me check those stat priorities for you, one sec!"\n' +
                  '- "Let me look up those fishing drops for you, hang tight."\n' +
                  '- "I\'ll check the AH and crunch those numbers — give me a moment."\n' +
                  '- "Good question, let me pull that up for you real quick."\n' +
                  '- "Sure thing, I\'ll get right on that!"\n' +
                  'STRICT RULES: NEVER mention any zone, city, or location the player did not ask about. NEVER use tech jargon like "database", "live data", "API", or "sources". Do NOT answer the question yet. No markdown, quotes, or bullet points.',
              },
            ],
          },
        ],
        generationConfig: {
          thinkingConfig: { thinkingLevel: 'minimal' },
          maxOutputTokens: 60,
          temperature: 0.75,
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

    if (
      text &&
      text.length >= 10 &&
      text.length <= 220 &&
      !/\b(live database|database|api|backend)\b/i.test(text)
    ) {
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
        : `Checking the ${house} Auction House...`;
    case 'calculate_ah_bundles':
      return `Crunching AH totals & profit margins...`;
    case 'batch_lookup_item_details':
      return `Checking item & recipe details...`;
    case 'find_forever_npc':
      return args?.query
        ? `Looking up "${String(args.query).slice(0, 28)}" on the map...`
        : `Checking NPCs & town services...`;
    case 'find_nearest_flight_path':
      return `Checking nearest flight paths...`;
    case 'find_forever_dungeon':
    case 'prepare_dungeon_guide':
      return args?.dungeonName || args?.query
        ? `Looking up ${String(args.dungeonName || args.query).slice(0, 28)}...`
        : `Checking dungeon details...`;
    case 'search_classic_db':
      return args?.query
        ? `Looking up "${String(args.query).slice(0, 28)}"...`
        : `Looking up quests & items...`;
    case 'show_talent_build':
    case 'get_class_talents':
      return `Checking your talent tree & point budget...`;
    case 'show_gear_loadout':
      return `Checking gear upgrades...`;
    case 'show_map_pin':
      return `Double-checking map coordinates...`;
    default:
      return `Working on your answer...`;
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
      parts: [{ text: m.llmPromptText || m.text }],
    }));
  const MAX_TOOL_STEPS = 10;
  let hadApiError = false;
  for (let step = 0; step < MAX_TOOL_STEPS; step++) {
    if (step === 0) {
      onProgress?.('Thinking it through...');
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
