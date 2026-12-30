export type EffortLevel = 'low' | 'medium' | 'high' | 'max';

export type ModelOption = {
  id: string;
  label: string;
  badge: string;
  description: string;
  isFree?: boolean;
  supportsMax?: boolean;
  supportsReasoning?: boolean;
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
  currentZone?: string;
  currentUimapId?: number;
  currentX?: number;
  currentY?: number;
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
  source?: string;
  isPlanned?: boolean;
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
  nodeKey?: string;
  name: string;
  rank: number;
  plannedRank?: number;
  maxRank?: number;
  row?: number;
  col?: number;
  icon?: string;
  iconUrl?: string;
  prerequisite?: string;
  spellId?: number;
  description?: string;
  nextRankDescription?: string;
  ranks?: { rank: number; text: string }[];
};

export type TalentTree = {
  name: string;
  icon?: string;
  iconUrl?: string;
  backgroundUrl?: string;
  points: number;
  plannedPoints?: number;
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
  talentVersion?: string;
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
  characterSetupDismissed?: boolean;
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
  mode?: 'plan' | 'respec';
  talentVersion?: string;
  trees?: TalentTree[];
};

export type GearLoadoutCardData = {
  title: string;
  targetLevel?: number;
  notes: string;
  items: EquippedItem[];
  characterRenderUrl?: string;
};

export type AuctionItemPrice = {
  id: number;
  name: string;
  quality: string;
  itemLevel?: number;
  region: string;
  ruleset: string;
  faction: string;
  minBuyoutCopper?: number;
  minBuyoutFormatted: string;
  marketCopper?: number;
  marketFormatted: string;
  medianCopper?: number;
  medianFormatted: string;
  quantity: number;
  auctionsCount: number;
  scannedAt?: number;
  soldPerDay?: number;
  avgSaleFormatted?: string;
  umbralUrl: string;
  bootyBayUrl: string;
};

export type AuctionCardData = {
  itemName: string;
  summary: string;
  region?: string;
  ruleset?: string;
  faction?: string;
  items?: AuctionItemPrice[];
  url: string;
  altUrl: string;
};

export type ChatMessage = {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  llmPromptText?: string;
  isAck?: boolean;
  mapCard?: MapCardData;
  talentCard?: TalentCardData;
  gearCard?: GearLoadoutCardData;
  auctionCard?: AuctionCardData;
};
