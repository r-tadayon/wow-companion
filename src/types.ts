export type Profile = {
  apiKey: string;
  faction: string;
  charClass: string;
  spec: string;
  level: string;
  region: string;
  ruleset: string;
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
