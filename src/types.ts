export type ModelId =
  | 'gemini-3.5-flash-lite'
  | 'gemini-4-hydrogen'
  | 'gemini-4-argon'
  | 'gemini-4-carbon';

export type EffortLevel = 'low' | 'medium' | 'high' | 'max';

export type ModelOption = {
  id: ModelId;
  label: string;
  badge: string;
  description: string;
  supportsMax?: boolean;
};

export type CharacterMemory = {
  faction: string;
  race: string;
  charClass: string;
  spec: string;
  level: string;
  region: string;
  ruleset: string;
  professions: string[];
  playstyle: string;
  goals: string[];
  notes: string;
};

export type AppPreferences = {
  modelId: ModelId;
  effort: EffortLevel;
  memory: CharacterMemory;
};

export type MapCardData = {
  zone: string;
  uimapId: number;
  x: number;
  y: number;
  label: string;
  pinType: string;
  url: string;
};

export type TalentCardData = {
  charClass: string;
  title: string;
  split: string;
  notes: string;
  url: string;
};

export type AuctionCardData = {
  itemName: string;
  summary: string;
  url: string;
  altUrl: string;
};

export type ChatMessage = {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  mapCard?: MapCardData;
  talentCard?: TalentCardData;
  auctionCard?: AuctionCardData;
};
