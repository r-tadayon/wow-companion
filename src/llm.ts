import { buildSystemPrompt, executeToolCall, GEMINI_TOOLS } from './tools';
import {
  AppPreferences,
  AuctionCardData,
  ChatMessage,
  EffortLevel,
  MapCardData,
  StoredAuth,
  TalentCardData,
} from './types';

function normalizeSchema(schema: any): any {
  if (!schema || typeof schema !== 'object') return schema;
  const copy: any = Array.isArray(schema) ? [] : {};
  for (const [k, v] of Object.entries(schema)) {
    if (k === 'type' && typeof v === 'string') {
      copy[k] = v.toLowerCase();
    } else {
      copy[k] = normalizeSchema(v);
    }
  }
  return copy;
}

function getOpenAITools() {
  return GEMINI_TOOLS[0].functionDeclarations.map((fn: any) => ({
    type: 'function',
    function: {
      name: fn.name,
      description: fn.description,
      parameters: normalizeSchema(fn.parameters),
    },
  }));
}

function buildGeminiThinking(modelId: string, effort: EffortLevel) {
  if (modelId === 'gemini-3.5-flash-lite') {
    return { thinkingLevel: effort === 'low' ? 'minimal' : effort === 'medium' ? 'medium' : 'high' };
  }
  if (modelId === 'gemini-4-hydrogen') {
    return { thinkingLevel: effort === 'max' ? 'xhigh' : effort };
  }
  return { thinkingLevel: effort === 'max' ? 'high' : effort };
}

export async function runAgentTurn(
  auth: StoredAuth,
  prefs: AppPreferences,
  history: ChatMessage[],
  onMemoryUpdated: (nextPrefs: AppPreferences) => Promise<void>
): Promise<{
  reply: string;
  mapCard?: MapCardData;
  talentCard?: TalentCardData;
  auctionCard?: AuctionCardData;
}> {
  let activePrefs = prefs;
  let attachedMap: MapCardData | undefined;
  let attachedTalent: TalentCardData | undefined;
  let attachedAuction: AuctionCardData | undefined;
  let finalReply = '';

  if (auth.provider === 'openrouter') {
    const messages: any[] = [
      { role: 'system', content: buildSystemPrompt(activePrefs.memory) },
      ...history.map((m) => ({ role: m.role, content: m.text })),
    ];
    const tools = getOpenAITools();
    const effort = activePrefs.effort === 'max' ? 'high' : activePrefs.effort;

    for (let step = 0; step < 4; step++) {
      const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${auth.token}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': 'https://github.com/umbron/wow-companion',
          'X-Title': 'WoW Forever Companion',
        },
        body: JSON.stringify({
          model: activePrefs.modelId,
          messages,
          tools,
          reasoning: { effort },
        }),
      });

      const data = await res.json();
      if (data?.error) {
        finalReply = `Provider Error: ${data.error.message || JSON.stringify(data.error)}`;
        break;
      }

      const msg = data?.choices?.[0]?.message;
      const toolCalls = msg?.tool_calls || [];

      if (toolCalls.length === 0) {
        finalReply = String(msg?.content || '').trim();
        break;
      }

      messages.push(msg);
      for (const tc of toolCalls) {
        let args: Record<string, any> = {};
        try {
          args =
            typeof tc.function?.arguments === 'string'
              ? JSON.parse(tc.function.arguments || '{}')
              : tc.function?.arguments || {};
        } catch {}

        const result = await executeToolCall(tc.function.name, args, activePrefs.memory);
        if (result.updatedMemory) {
          activePrefs = { ...activePrefs, memory: result.updatedMemory };
          await onMemoryUpdated(activePrefs);
        }
        if (result.mapCard) attachedMap = result.mapCard;
        if (result.talentCard) attachedTalent = result.talentCard;
        if (result.auctionCard) attachedAuction = result.auctionCard;

        messages.push({
          role: 'tool',
          tool_call_id: tc.id,
          content: JSON.stringify(result.toolOutput),
        });
      }
    }
  } else {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${activePrefs.modelId}:generateContent`;
    const contents: any[] = history.map((m) => ({
      role: m.role === 'user' ? 'user' : 'model',
      parts: [{ text: m.text }],
    }));

    for (let step = 0; step < 4; step++) {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': auth.token,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: buildSystemPrompt(activePrefs.memory) }] },
          contents,
          tools: GEMINI_TOOLS,
          generationConfig: {
            thinkingConfig: buildGeminiThinking(activePrefs.modelId, activePrefs.effort),
          },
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
        finalReply = parts
          .filter((p: any) => p.text && !p.thought)
          .map((p: any) => p.text)
          .join('')
          .trim();
        break;
      }

      contents.push({ role: 'model', parts });
      const fnResponseParts: any[] = [];
      for (const fnPart of fnCalls) {
        const { name, args } = fnPart.functionCall;
        const result = await executeToolCall(name, args || {}, activePrefs.memory);
        if (result.updatedMemory) {
          activePrefs = { ...activePrefs, memory: result.updatedMemory };
          await onMemoryUpdated(activePrefs);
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
  }

  if (!finalReply && attachedMap) {
    finalReply = `${attachedMap.label} is in ${attachedMap.zone} (${attachedMap.x}, ${attachedMap.y}). Tap the map below to expand.`;
  }

  return {
    reply: finalReply || 'Updated.',
    mapCard: attachedMap,
    talentCard: attachedTalent,
    auctionCard: attachedAuction,
  };
}
