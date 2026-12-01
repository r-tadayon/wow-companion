export type EffortLevel = 'low' | 'medium' | 'high' | 'max';

export type ModelOption = {
  id: string;
  label: string;
  badge: string;
  description: string;
  supportsMax?: boolean;
};

export type CharacterMemory = {
  characterName?: string;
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

export type EquippedItem = {
  slotType: string;
  slotName: string;
  itemId: number;
  name: string;
  quality: string;
  itemLevel?: number;
  iconUrl?: string;
  enchantments?: string[];
  stats?: string[];
  tooltipLines?: string[];
};

export type CharacterStats = {
  health?: number;
  power?: number;
  powerType?: string;
  strength?: number;
  agility?: number;
  intellect?: number;
  stamina?: number;
  spirit?: number;
  armor?: number;
  attackPower?: number;
  spellPower?: number;
  meleeCrit?: number;
  spellCrit?: number;
  dodge?: number;
  parry?: number;
  block?: number;
};

export type TalentNode = {
  id: number;
  name: string;
  rank: number;
  maxRank?: number;
  row?: number;
  col?: number;
  icon?: string;
  spellId?: number;
  description?: string;
  nextRankDescription?: string;
};

export type TalentTree = {
  name: string;
  icon?: string;
  points: number;
  talents: TalentNode[];
};

export type ProfessionEntry = {
  id?: number;
  name: string;
  category: 'primary' | 'secondary';
  skillPoints: number;
  maxSkillPoints: number;
  tierName?: string;
  recipeCount?: number;
  iconUrl?: string;
};

export type ReputationEntry = {
  id: number;
  name: string;
  standing: string;
  tier: number;
  value: number;
  max: number;
  raw: number;
};

export type CharacterProfile = {
  slug: string;
  name: string;
  surname?: string;
  fullName: string;
  region: string;
  ruleset?: string;
  faction?: string;
  race?: string;
  charClass?: string;
  spec?: string;
  talentSplit?: string;
  level: number;
  averageItemLevel?: number;
  equippedItemLevel?: number;
  guildName?: string;
  avatarUrl?: string;
  insetUrl?: string;
  mainRenderUrl?: string;
  equipment: EquippedItem[];
  stats?: CharacterStats;
  talentTrees: TalentTree[];
  professions: ProfessionEntry[];
  reputations: ReputationEntry[];
  fetchedAt: number;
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
  iconUrl?: string;
  quality?: string;
  enchantments?: string[];
  tooltipLines?: string[];
  metaSubtitle?: string;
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
