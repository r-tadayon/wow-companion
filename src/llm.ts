import { buildSystemPrompt, executeToolCall, GEMINI_TOOLS } from './tools';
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
  let finalReply = '';

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${activePrefs.modelId}:generateContent`;
  const contents: any[] = history.map((m) => ({
    role: m.role === 'user' ? 'user' : 'model',
    parts: [{ text: m.text }],
  }));
  for (let step = 0; step < 6; step++) {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: buildSystemPrompt(activePrefs.memory, characterProfile) }],
        },
        contents,
        tools: GEMINI_TOOLS,
        generationConfig: { thinkingConfig: buildGeminiThinking(activePrefs.modelId, activePrefs.effort) },
      }),
    });

    const data = await res.json();
    if (data?.error) {
      finalReply = `Google Gemini Error: ${data.error.message}`;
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
      if (result.mapCard) attachedMap = result.mapCard;
      if (result.talentCard) attachedTalent = result.talentCard;
      if (result.gearCard) attachedGear = result.gearCard;
      if (result.auctionCard) attachedAuction = result.auctionCard;
      fnResponseParts.push({ functionResponse: { name, response: result.toolOutput } });
    }
    contents.push({ role: 'user', parts: fnResponseParts });
  }

  if (!finalReply && attachedMap) {
    finalReply = `${attachedMap.label} is in ${attachedMap.zone} (${attachedMap.x}, ${attachedMap.y}). Tap the map below to expand.`;
  }

  const replyText = finalReply || 'Updated.';
  await prefetchEntitiesInText(replyText);

  return {
    reply: replyText,
    mapCard: attachedMap,
    talentCard: attachedTalent,
    gearCard: attachedGear,
    auctionCard: attachedAuction,
  };
}
