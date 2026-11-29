import {
  AuctionCardData,
  CharacterMemory,
  MapCardData,
  TalentCardData,
} from './types';

export const EMPTY_MEMORY: CharacterMemory = {
  faction: '',
  race: '',
  charClass: '',
  spec: '',
  level: '',
  region: '',
  ruleset: '',
  professions: [],
  playstyle: '',
  goals: [],
  notes: '',
};

export function buildForeverMapUrl(
  uimapId: number,
  x: number,
  y: number,
  label: string,
  faction?: string
): string {
  const f = (faction || 'Alliance').toLowerCase() === 'horde' ? 'horde' : 'alliance';
  return `https://foreverwowmap.com/#r=${uimapId}:${x},${y}:${encodeURIComponent(label)}&f=${f}`;
}

export const GEMINI_TOOLS = [
  {
    functionDeclarations: [
      {
        name: 'update_character_memory',
        description: 'Save or update player character details mentioned in chat.',
        parameters: {
          type: 'OBJECT',
          properties: {
            faction: { type: 'STRING' },
            race: { type: 'STRING' },
            charClass: { type: 'STRING' },
            spec: { type: 'STRING' },
            level: { type: 'STRING' },
            region: { type: 'STRING' },
            ruleset: { type: 'STRING' },
            professions: { type: 'ARRAY', items: { type: 'STRING' } },
            playstyle: { type: 'STRING' },
            goals: { type: 'ARRAY', items: { type: 'STRING' } },
            notes: { type: 'STRING' },
          },
        },
      },
      {
        name: 'show_map_pin',
        description: 'Show a primary inline WoW Forever map card for a specific location query.',
        parameters: {
          type: 'OBJECT',
          properties: {
            zone: { type: 'STRING' },
            uimapId: { type: 'NUMBER' },
            x: { type: 'NUMBER' },
            y: { type: 'NUMBER' },
            label: { type: 'STRING' },
            pinType: { type: 'STRING' },
          },
          required: ['zone', 'uimapId', 'x', 'y', 'label'],
        },
      },
      {
        name: 'show_talent_build',
        description: 'Attach a WoW Forever talent build card.',
        parameters: {
          type: 'OBJECT',
          properties: {
            charClass: { type: 'STRING' },
            title: { type: 'STRING' },
            split: { type: 'STRING' },
            notes: { type: 'STRING' },
          },
          required: ['charClass', 'title', 'split', 'notes'],
        },
      },
      {
        name: 'check_auction_price',
        description: 'Attach a WoW Forever auction house price lookup card.',
        parameters: {
          type: 'OBJECT',
          properties: {
            itemName: { type: 'STRING' },
            summary: { type: 'STRING' },
          },
          required: ['itemName', 'summary'],
        },
      },
    ],
  },
];

export async function executeToolCall(
  name: string,
  args: Record<string, any>,
  currentMemory: CharacterMemory
): Promise<{
  updatedMemory?: CharacterMemory;
  mapCard?: MapCardData;
  talentCard?: TalentCardData;
  auctionCard?: AuctionCardData;
  toolOutput: Record<string, any>;
}> {
  if (name === 'update_character_memory') {
    const next: CharacterMemory = { ...currentMemory };
    const strKeys: (keyof CharacterMemory)[] = [
      'faction', 'race', 'charClass', 'spec', 'level', 'region', 'ruleset', 'playstyle', 'notes',
    ];
    for (const k of strKeys) {
      if (typeof args[k] === 'string' && args[k].trim()) (next[k] as string) = args[k].trim();
    }
    if (Array.isArray(args.professions)) next.professions = args.professions.map(String);
    if (Array.isArray(args.goals)) next.goals = args.goals.map(String);
    return { updatedMemory: next, toolOutput: { saved: true, memory: next } };
  }
  if (name === 'show_map_pin') {
    const uimapId = Number(args.uimapId) || 1453;
    const x = Number(args.x) || 50;
    const y = Number(args.y) || 50;
    const label = String(args.label || 'Pin');
    const mapCard: MapCardData = {
      zone: String(args.zone || 'Azeroth'),
      uimapId,
      x,
      y,
      label,
      pinType: String(args.pinType || 'pin'),
      url: buildForeverMapUrl(uimapId, x, y, label, currentMemory.faction),
    };
    return { mapCard, toolOutput: { displayed: true, url: mapCard.url } };
  }
  if (name === 'show_talent_build') {
    const charClass = String(args.charClass || currentMemory.charClass || 'Druid');
    const talentCard: TalentCardData = {
      charClass,
      title: String(args.title || 'Recommended Build'),
      split: String(args.split || '0/0/51'),
      notes: String(args.notes || ''),
      url: `https://wowforevertalent.com/${charClass.toLowerCase()}`,
    };
    return { talentCard, toolOutput: { displayed: true } };
  }
  if (name === 'check_auction_price') {
    const itemName = String(args.itemName || 'Item');
    const auctionCard: AuctionCardData = {
      itemName,
      summary: String(args.summary || 'Check current WoW Forever AH listings.'),
      url: `https://bootybaybroker.com/?search=${encodeURIComponent(itemName)}`,
      altUrl: `https://forevergoblin.trade/?search=${encodeURIComponent(itemName)}`,
    };
    return { auctionCard, toolOutput: { displayed: true } };
  }
  return { toolOutput: { ok: true } };
}
export function buildSystemPrompt(memory: CharacterMemory): string {
  const profile = JSON.stringify(memory);
  return `You are an expert WoW Forever (Classic+ private server) companion.
Current Character Memory: ${profile}

CORE RULES:
1. Tailor all advice (dungeons, quests, spells, gear, gold, professions) to the user's faction, class, spec, level, and professions in Character Memory. If the user shares new character details, call update_character_memory immediately.
2. INLINE INTERACTIVE ENRICHMENT (MANDATORY FOR SPELLS, ITEMS, AND QUESTS):
   - Whenever you mention a WoW spell or ability, format it inline as:
     [[spell:<classicSpellId>|<classicIconSlug>|<Spell Name>]]
     Examples: [[spell:8936|spell_nature_resistnature|Regrowth]], [[spell:774|spell_nature_rejuvenation|Rejuvenation]], [[spell:5185|spell_nature_healingtouch|Healing Touch]], [[spell:467|spell_nature_thorns|Thorns]], [[spell:29166|spell_nature_lightning|Innervate]], [[spell:1126|spell_nature_regeneration|Mark of the Wild]], [[spell:770|spell_nature_faeriefire|Faerie Fire]]
   - Whenever you mention a WoW item, loot drop, or quest reward, format it inline as:
     [[item:<classicItemId>|<classicIconSlug>|<Item Name>|<quality>]]
     where quality is common, uncommon, rare, or epic.
     Examples: [[item:9452|inv_staff_10|Hydrocane|rare]], [[item:9484|inv_pants_03|Electrocutioner Legslippers|rare]], [[item:9492|inv_axe_09|Taskmaster Axe|rare]]
   - Whenever you list a quest starter, NPC, vendor, or dungeon entrance, include an inline clickable map marker link right next to it:
     [[map:<uimapId>|<x>|<y>|<Zone Name>|<Marker Label>]]
     Example: [[map:1455|69.4|49.4|Ironforge|The Grand Betrayal - High Tinker Mekkatorque]]
   - Do NOT wrap [[spell:...]], [[item:...]], or [[map:...]] inside backticks or bold asterisks.
3. CLASSIC UIMAP IDS:
   Stormwind=1453, Ironforge=1455, Darnassus=1457, Orgrimmar=1454, Thunder Bluff=1456, Undercity=1458, Dun Morogh=1426, Elwynn Forest=1429, Westfall=1436, Redridge=1433, Duskwood=1431, Loch Modan=1432, Wetlands=1437, Hillsbrad=1424, Arathi=1417, Stranglethorn=1434, Badlands=1418, Searing Gorge=1427, Burning Steppes=1428, Swamp of Sorrows=1435, Blasted Lands=1419, Tirisfal=1420, Silverpine=1421, WPL=1422, EPL=1423, Hinterlands=1425, Teldrassil=1438, Darkshore=1439, Ashenvale=1440, Stonetalon=1442, Desolace=1443, Feralas=1444, Dustwallow=1445, Tanaris=1446, Azshara=1447, Felwood=1448, Un'Goro=1449, Moonglade=1450, Silithus=1451, Winterspring=1452, Durotar=1411, Mulgore=1412, Barrens=1413, Thousand Needles=1441.
4. Use show_map_pin when the user asks a direct single-location lookup ("Where is X?"), show_talent_build for talent specs, and check_auction_price for AH prices.`;
}
