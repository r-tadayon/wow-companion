import { isFreeModelId, OPENROUTER_APP_TITLE, OPENROUTER_APP_URL } from './auth';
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

const OPENROUTER_CHAT_ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';
const LLM_TIMEOUT_MS = 45000;

function convertSchemaTypes(node: any): any {
  if (!node || typeof node !== 'object') return node;
  if (Array.isArray(node)) return node.map(convertSchemaTypes);
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(node)) {
    if (k === 'type' && typeof v === 'string') {
      out[k] = v.toLowerCase();
    } else {
      out[k] = convertSchemaTypes(v);
    }
  }
  return out;
}

const OPENROUTER_TOOLS = (GEMINI_TOOLS[0]?.functionDeclarations || []).map((decl: any) => ({
  type: 'function',
  function: {
    name: decl.name,
    description: decl.description,
    parameters: convertSchemaTypes(decl.parameters),
  },
}));

function buildOpenRouterReasoning(
  prefs: AppPreferences
): { effort: string; exclude: boolean } | undefined {
  const modelMeta = prefs.availableModels.find((m) => m.id === prefs.modelId);
  if (isFreeModelId(prefs.modelId) && !modelMeta?.supportsReasoning) {
    return undefined;
  }
  if (!modelMeta?.supportsReasoning && prefs.effort === 'low') {
    return undefined;
  }
  const effortMap: Record<EffortLevel, string> = {
    low: 'low',
    medium: 'medium',
    high: 'high',
    max: 'xhigh',
  };
  return {
    effort: effortMap[prefs.effort] || 'low',
    exclude: true,
  };
}

function isTransientOpenRouterError(status: number, data: any): boolean {
  if (status === 429 || status === 500 || status === 502 || status === 503 || status === 504) {
    return true;
  }
  const msg = String(data?.error?.message || '').toLowerCase();
  return (
    msg.includes('rate limit') ||
    msg.includes('temporarily') ||
    msg.includes('overloaded') ||
    msg.includes('high demand') ||
    msg.includes('provider returned error')
  );
}

async function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function postOpenRouterWithRetry(
  apiKey: string,
  payload: Record<string, any>,
  maxRetries = 2
): Promise<{ status: number; data: any }> {
  let lastStatus = 0;
  let lastData: any = null;
  let activePayload = payload;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), LLM_TIMEOUT_MS) : null;

    try {
      const res = await fetch(OPENROUTER_CHAT_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
          'HTTP-Referer': OPENROUTER_APP_URL,
          'X-Title': OPENROUTER_APP_TITLE,
        },
        body: JSON.stringify(activePayload),
        ...(controller ? { signal: controller.signal } : {}),
      });
      lastStatus = res.status;
      lastData = await res.json().catch(() => ({
        error: { message: `HTTP ${res.status} ${res.statusText || 'Error'}` },
      }));

      if (!lastData?.error && res.ok) {
        return { status: res.status, data: lastData };
      }

      // If a model rejects the optional reasoning parameter with 400, strip it and retry once immediately
      const errMsg = String(lastData?.error?.message || '').toLowerCase();
      if (
        res.status === 400 &&
        activePayload.reasoning &&
        (errMsg.includes('reasoning') || errMsg.includes('effort') || errMsg.includes('unsupported'))
      ) {
        const { reasoning: _omit, ...rest } = activePayload;
        activePayload = rest;
        continue;
      }

      if (attempt < maxRetries && isTransientOpenRouterError(res.status, lastData)) {
        await sleepMs(1400 * (attempt + 1));
        continue;
      }
      return { status: res.status, data: lastData };
    } catch (err: any) {
      const aborted = err?.name === 'AbortError';
      lastStatus = aborted ? 504 : 0;
      lastData = {
        error: {
          message: aborted
            ? 'Request timed out while waiting for OpenRouter.'
            : String(err?.message || 'Network error calling OpenRouter.'),
        },
      };
      if (attempt < maxRetries) {
        await sleepMs(1400 * (attempt + 1));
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
  context?: { spec?: string; charClass?: string; modelId?: string }
): Promise<string> {
  const cleaned = userPrompt.trim();
  if (!cleaned) return pickGenericAck();

  // Preserve daily free-tier request quotas on :free / openrouter/free models by replying instantly locally!
  if (isFreeModelId(context?.modelId || 'openrouter/free')) {
    return buildFallbackAck(cleaned);
  }

  // ~35% of the time, reply immediately with a natural generic ack for conversational variety
  if (Math.random() < 0.35) {
    return pickGenericAck();
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 2400) : null;

  try {
    const roleHint = [context?.spec, context?.charClass].filter(Boolean).join(' ');
    const res = await fetch(OPENROUTER_CHAT_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        'HTTP-Referer': OPENROUTER_APP_URL,
        'X-Title': OPENROUTER_APP_TITLE,
      },
      body: JSON.stringify({
        model: context?.modelId || 'google/gemini-2.5-flash-lite',
        messages: [
          {
            role: 'user',
            content:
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
        max_tokens: 60,
        temperature: 0.75,
      }),
      ...(controller ? { signal: controller.signal } : {}),
    });

    if (!res.ok) return buildFallbackAck(cleaned);
    const data = await res.json().catch(() => null);
    const text = String(data?.choices?.[0]?.message?.content || '')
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

function formatOpenRouterError(status: number, data: any, modelId: string): string {
  const rawMsg = String(data?.error?.message || `HTTP ${status}`);
  if (status === 402 || /insufficient credits|payment required|more credits/i.test(rawMsg)) {
    return (
      `This model (${modelId}) requires OpenRouter credits.\n\n` +
      'Tap the model picker below and switch to **Free Auto** (`openrouter/free`) to chat for free, or add credits in your OpenRouter account.'
    );
  }
  if (status === 401 || /invalid.*key|unauthorized|revoked/i.test(rawMsg)) {
    return (
      'Your OpenRouter sign-in has expired or been revoked. Open **Settings → Disconnect** and tap **Sign in with OpenRouter** again.'
    );
  }
  if (status === 429) {
    return isFreeModelId(modelId)
      ? `OpenRouter free tier is temporarily busy or at its daily limit (${rawMsg}). Wait a moment and retry, or pick another model.`
      : `OpenRouter rate limit reached (${rawMsg}). Wait a moment and tap Send to retry.`;
  }
  const hint =
    isTransientOpenRouterError(status, data)
      ? '\n\n(Temporary provider hiccup after retrying — tap Send to try again or switch models below.)'
      : '';
  return `OpenRouter Error: ${rawMsg}${hint}`;
}

function parseToolArgs(raw: any): Record<string, any> {
  if (!raw) return {};
  if (typeof raw === 'object') return raw;
  try {
    const parsed = JSON.parse(String(raw));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function extractMessageText(content: any): string {
  if (typeof content === 'string') return content.trim();
  if (Array.isArray(content)) {
    return content
      .filter((p) => p && (p.type === 'text' || typeof p.text === 'string'))
      .map((p) => String(p.text || ''))
      .join('')
      .trim();
  }
  return '';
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

  const buildMessages = () => [
    {
      role: 'system',
      content: buildSystemPrompt(activePrefs.memory, characterProfile),
    },
    ...history
      .filter((m) => !m.isAck)
      .map((m) => ({
        role: m.role === 'user' ? 'user' : 'assistant',
        content: m.llmPromptText || m.text,
      })),
  ];

  const messages: any[] = buildMessages();
  const reasoning = buildOpenRouterReasoning(activePrefs);
  const MAX_TOOL_STEPS = 10;
  let hadApiError = false;

  for (let step = 0; step < MAX_TOOL_STEPS; step++) {
    if (step === 0) {
      onProgress?.('Thinking it through...');
    }
    // Keep system prompt fresh if character memory was updated during a tool call
    messages[0] = {
      role: 'system',
      content: buildSystemPrompt(activePrefs.memory, characterProfile),
    };

    const { status, data } = await postOpenRouterWithRetry(apiKey, {
      model: activePrefs.modelId,
      messages,
      tools: OPENROUTER_TOOLS,
      tool_choice: 'auto',
      ...(reasoning ? { reasoning } : {}),
    });

    if (data?.error || status >= 400) {
      hadApiError = true;
      finalReply = formatOpenRouterError(status, data, activePrefs.modelId);
      break;
    }

    const choiceMsg = data?.choices?.[0]?.message;
    const toolCalls: any[] = Array.isArray(choiceMsg?.tool_calls) ? choiceMsg.tool_calls : [];

    if (toolCalls.length === 0) {
      finalReply = extractMessageText(choiceMsg?.content);
      break;
    }

    messages.push({
      role: 'assistant',
      content: choiceMsg?.content ?? null,
      tool_calls: toolCalls,
    });

    for (const tc of toolCalls) {
      const fnName = String(tc?.function?.name || '');
      const fnArgs = parseToolArgs(tc?.function?.arguments);
      onProgress?.(describeToolProgress(fnName, fnArgs, activePrefs.memory, characterProfile));

      const result = await executeToolCall(
        fnName,
        fnArgs,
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

      try {
        const outJson = JSON.stringify(result.toolOutput || {});
        for (const tm of outJson.matchAll(/\[\[map:(\d+)\|([\d.]+)\|([\d.]+)\|/g)) {
          toolVerifiedMapTags.add(`${Number(tm[1])}|${Number(tm[2])}|${Number(tm[3])}`);
        }
      } catch {}

      messages.push({
        role: 'tool',
        tool_call_id: String(tc?.id || `call_${step}_${fnName}`),
        content: JSON.stringify(result.toolOutput),
      });
    }

    onProgress?.('Analyzing verified data...');
  }

  // If the model exhausted tool steps without emitting a final text answer, force one final synthesis call without tools
  if (!finalReply && !hadApiError) {
    onProgress?.('Putting together your answer...');
    messages[0] = {
      role: 'system',
      content: buildSystemPrompt(activePrefs.memory, characterProfile),
    };
    messages.push({
      role: 'user',
      content:
        'Stop calling tools and write your complete, clear final answer to the user now based strictly on the verified tool results above.',
    });
    const { data: synthData } = await postOpenRouterWithRetry(apiKey, {
      model: activePrefs.modelId,
      messages,
      ...(reasoning ? { reasoning } : {}),
    });
    finalReply = extractMessageText(synthData?.choices?.[0]?.message?.content);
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
