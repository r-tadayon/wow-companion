export type EffortLevel = 'low' | 'medium' | 'high' | 'max';

export type ModelOption = {
  id: string;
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
  modelId: string;
  effort: EffortLevel;
  availableModels: ModelOption[];
  memory: CharacterMemory;
};

export type EntityRef = {
  type: 'spell' | 'item';
  id: string;
  name: string;
  icon: string;
  quality?: string;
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
