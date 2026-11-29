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

const ZONE_UIMAP_IDS: Record<string, number> = {
  stormwind: 1453,
  'stormwind city': 1453,
  orgrimmar: 1454,
  ironforge: 1455,
  'thunder bluff': 1456,
  darnassus: 1457,
  undercity: 1458,
  'the undercity': 1458,
  'elwynn forest': 1429,
  westfall: 1436,
  redridge: 1433,
  'redridge mountains': 1433,
  duskwood: 1431,
  'stranglethorn vale': 1434,
  durotar: 1411,
  mulgore: 1412,
  'the barrens': 1413,
  barrens: 1413,
  teldrassil: 1438,
  darkshore: 1439,
  ashenvale: 1440,
  stonetalon: 1442,
  'stonetalon mountains': 1442,
  desolace: 1443,
  feralas: 1444,
  dustwallow: 1445,
  'dustwallow marsh': 1445,
  tanaris: 1446,
  azshara: 1447,
  felwood: 1448,
  ungoro: 1449,
  "un'goro crater": 1449,
  moonglade: 1450,
  silithus: 1451,
  winterspring: 1452,
  'dun morogh': 1426,
  'loch modan': 1432,
  wetlands: 1437,
  tirisfal: 1420,
  'tirisfal glades': 1420,
  silverpine: 1421,
  'silverpine forest': 1421,
  hillsbrad: 1424,
  'hillsbrad foothills': 1424,
  'arathi highlands': 1417,
  'alterac mountains': 1416,
  hinterlands: 1425,
  'the hinterlands': 1425,
  'western plaguelands': 1422,
  'eastern plaguelands': 1423,
  badlands: 1418,
  'searing gorge': 1427,
  'burning steppes': 1428,
  'swamp of sorrows': 1435,
  'blasted lands': 1419,
};

export const GEMINI_TOOLS = [
  {
    functionDeclarations: [
      {
        name: 'update_character_memory',
        description:
          'Save or update persistent facts about the user’s WoW Forever character and preferences whenever they state or change their faction, race, class, spec, level, region, ruleset, professions, playstyle, or goals.',
        parameters: {
          type: 'OBJECT',
          properties: {
            faction: { type: 'STRING', description: 'Alliance or Horde' },
            race: { type: 'STRING', description: 'Character race, e.g., Night Elf, Undead' },
            char_class: { type: 'STRING', description: 'Character class, e.g., Druid, Warrior' },
            spec: { type: 'STRING', description: 'Specialization, e.g., Restoration, Arms' },
            level: { type: 'STRING', description: 'Current character level, e.g., 30 or 60' },
            region: { type: 'STRING', description: 'Server region, e.g., US or EU' },
            ruleset: { type: 'STRING', description: 'Realm ruleset, e.g., PvP, PvE, or RP-PvP' },
            professions: {
              type: 'ARRAY',
              items: { type: 'STRING' },
              description:
                'Full updated list of primary and secondary professions, e.g., ["Herbalism", "Alchemy", "Cooking"]',
            },
            playstyle: {
              type: 'STRING',
              description:
                'How the user likes to play, e.g., Solo leveling, dungeon healing, world PvP, gold farming',
            },
            goals: {
              type: 'ARRAY',
              items: { type: 'STRING' },
              description:
                'Current short- or long-term goals, e.g., ["Hit level 40 for mount", "Level Cooking"]',
            },
            notes: {
              type: 'STRING',
              description: 'Any extra persistent context worth remembering across sessions',
            },
          },
        },
      },
      {
        name: 'show_map_pin',
        description:
          'Render an interactive WoW Forever map card with a dropped pin at exact coordinates whenever the user asks where to find an NPC, vendor, item supplier, trainer, flight path, or quest objective.',
        parameters: {
          type: 'OBJECT',
          properties: {
            zone: { type: 'STRING', description: 'City or zone name, e.g., Darnassus' },
            x: { type: 'NUMBER', description: 'In-game X coordinate (0 to 100)' },
            y: { type: 'NUMBER', description: 'In-game Y coordinate (0 to 100)' },
            label: { type: 'STRING', description: 'Vendor, NPC, or objective label' },
            pin_type: {
              type: 'STRING',
              description:
                'Optional pin type letter: "" for general/vendor, "q" for quest pickup, "t" for turn-in, "k" for kill target, "f" for flight/boat/zeppelin',
            },
          },
          required: ['zone', 'x', 'y', 'label'],
        },
      },
      {
        name: 'check_auction_price',
        description:
          'Look up WoW Forever Auction House prices and trends on BootyBayBroker for an item, herb, ore, consumable, or recipe.',
        parameters: {
          type: 'OBJECT',
          properties: {
            item_name: { type: 'STRING', description: 'Exact WoW item name, e.g., Arcanite Bar' },
          },
          required: ['item_name'],
        },
      },
      {
        name: 'build_talent_url',
        description:
          'Generate a WoW Forever talent build card and calculator link for a class and specialization.',
        parameters: {
          type: 'OBJECT',
          properties: {
            char_class: { type: 'STRING', description: 'WoW class name, e.g., Druid, Warrior, Mage' },
            title: { type: 'STRING', description: 'Build name, e.g., PvP Resto / Feral Charge' },
            split: { type: 'STRING', description: 'Point split across the 3 trees, e.g., 0/11/40' },
            notes: {
              type: 'STRING',
              description: 'Key WoW Forever talents and rotation/playstyle summary',
            },
          },
          required: ['char_class', 'title', 'split', 'notes'],
        },
      },
      {
        name: 'lookup_wowhead_data',
        description:
          'Search Wowhead Classic database suggestions to verify exact item, quest, or NPC names before answering or pinning a map.',
        parameters: {
          type: 'OBJECT',
          properties: {
            query: { type: 'STRING', description: 'Quest, NPC, or item name to look up' },
          },
          required: ['query'],
        },
      },
    ],
  },
];

export function buildSystemPrompt(m: CharacterMemory): string {
  const knownLines = [
    `Faction: ${m.faction || '(unknown)'}`,
    `Race: ${m.race || '(unknown)'}`,
    `Class: ${m.charClass || '(unknown)'}`,
    `Spec: ${m.spec || '(unknown)'}`,
    `Level: ${m.level || '(unknown)'}`,
    `Region / Ruleset: ${[m.region, m.ruleset].filter(Boolean).join(' ') || '(unknown)'}`,
    `Professions: ${m.professions.length ? m.professions.join(', ') : '(unknown)'}`,
    `Playstyle: ${m.playstyle || '(unknown)'}`,
    `Goals: ${m.goals.length ? m.goals.join('; ') : '(unknown)'}`,
    m.notes ? `Notes: ${m.notes}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  return [
    'You are an expert World of Warcraft: Forever (Classic+) mobile companion.',
    '--- SAVED CHARACTER & PLAYER MEMORY ---',
    knownLines,
    '---------------------------------------',
    'Core Rules:',
    '1. Autonomous Memory: Whenever the user mentions or updates their faction, race, class, spec, level, region, ruleset, professions, playstyle, or goals, immediately call `update_character_memory` so it persists across future sessions.',
    '2. Organic Context Gathering: Never bombard the user with a multi-question survey. Only ask for missing context when it directly matters to their question (for example, ask faction/level if they ask where to quest, or ask professions if they ask how to make gold). Once they answer, store it via `update_character_memory`.',
    '3. Maps & Directions: Whenever the user asks where an NPC, vendor, item source, trainer, or quest objective is located, ALWAYS call `show_map_pin` with accurate in-game coordinates (0-100), AND write a concise text explanation naming the NPC, district/landmark, and brief directions.',
    '4. Mobile Brevity: Keep text responses scannable and concise for a phone screen.',
  ].join('\n');
}

export async function executeToolCall(
  name: string,
  args: Record<string, any>,
  memory: CharacterMemory
): Promise<{
  toolOutput: Record<string, any>;
  updatedMemory?: CharacterMemory;
  mapCard?: MapCardData;
  talentCard?: TalentCardData;
  auctionCard?: AuctionCardData;
}> {
  if (name === 'update_character_memory') {
    const nextMemory: CharacterMemory = {
      faction: args.faction !== undefined ? String(args.faction).trim() : memory.faction,
      race: args.race !== undefined ? String(args.race).trim() : memory.race,
      charClass: args.char_class !== undefined ? String(args.char_class).trim() : memory.charClass,
      spec: args.spec !== undefined ? String(args.spec).trim() : memory.spec,
      level: args.level !== undefined ? String(args.level).trim() : memory.level,
      region: args.region !== undefined ? String(args.region).trim() : memory.region,
      ruleset: args.ruleset !== undefined ? String(args.ruleset).trim() : memory.ruleset,
      professions: Array.isArray(args.professions)
        ? args.professions.map((p: any) => String(p).trim()).filter(Boolean)
        : memory.professions,
      playstyle: args.playstyle !== undefined ? String(args.playstyle).trim() : memory.playstyle,
      goals: Array.isArray(args.goals)
        ? args.goals.map((g: any) => String(g).trim()).filter(Boolean)
        : memory.goals,
      notes: args.notes !== undefined ? String(args.notes).trim() : memory.notes,
    };

    return {
      toolOutput: {
        status: 'saved_to_device_memory',
        savedMemory: nextMemory,
        instruction: 'Continue answering the user’s request naturally using this updated context.',
      },
      updatedMemory: nextMemory,
    };
  }

  if (name === 'show_map_pin') {
    const zoneName = String(args.zone || 'Darnassus');
    const uimapId = ZONE_UIMAP_IDS[zoneName.toLowerCase().trim()] ?? 1453;
    const x = Number(args.x ?? 50);
    const y = Number(args.y ?? 50);
    const label = String(args.label || 'Pinned Location');
    const rawType = String(args.pin_type || '').toLowerCase().trim();
    const pinType = ['q', 't', 'k', 'f'].includes(rawType) ? rawType : '';
    const factionParam = memory.faction.toLowerCase().includes('horde') ? 'horde' : 'alliance';

    const cleanLabel = encodeURIComponent(label.replace(/[;:]/g, ' '));
    const url = `https://foreverwowmap.com/#r=${uimapId}${pinType}:${x},${y}:${cleanLabel}&f=${factionParam}`;

    const mapCard: MapCardData = { zone: zoneName, uimapId, x, y, label, pinType, url };
    return {
      toolOutput: {
        status: 'map_card_attached',
        zone: zoneName,
        uimapId,
        coordinates: `${x}, ${y}`,
        tomtom: `/way ${x} ${y} ${label}`,
        instruction:
          'Now write a concise, helpful response naming the NPC or objective, where they are located in the zone, and any useful tip.',
      },
      mapCard,
    };
  }

  if (name === 'check_auction_price') {
    const itemName = String(args.item_name || '');
    const slug = itemName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const url = 'https://bootybaybroker.com/forever/ah';
    const altUrl = 'https://forevergoblin.trade';
    const realmLabel =
      [memory.region, memory.ruleset, memory.faction].filter(Boolean).join(' ') || 'your realm';
    let summary = `Hourly regional snapshot ready for ${realmLabel}.`;

    try {
      const res = await fetch(`https://bootybaybroker.com/forever/item/${slug}`, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
      });
      if (res.ok) {
        const html = await res.text();
        const plain = html
          .replace(/<script[\s\S]*?<\/script>/gi, ' ')
          .replace(/<style[\s\S]*?<\/style>/gi, ' ')
          .replace(/<[^>]+>/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();
        const match = plain.match(/Market value[^.]{0,120}/i);
        if (match) {
          summary = match[0];
        }
      }
    } catch {
      // Fallback to direct tracker links
    }

    const auctionCard: AuctionCardData = {
      itemName,
      summary,
      url,
      altUrl,
    };

    return {
      toolOutput: {
        item: itemName,
        knownRealmContext: realmLabel,
        missingRealmContext: !memory.region || !memory.ruleset || !memory.faction,
        marketData: summary,
        bootyBayBrokerUrl: url,
        foreverGoblinUrl: altUrl,
      },
      auctionCard,
    };
  }

  if (name === 'build_talent_url') {
    const charClass = String(args.char_class || memory.charClass || 'Class');
    const title = String(args.title || `${memory.spec || 'Custom'} Build`);
    const split = String(args.split || '51 points');
    const notes = String(args.notes || '');
    const url = 'https://wowforevertalent.com/';

    const talentCard: TalentCardData = { charClass, title, split, notes, url };
    return {
      toolOutput: { status: 'talent_card_rendered', charClass, title, split, url },
      talentCard,
    };
  }

  if (name === 'lookup_wowhead_data') {
    const query = String(args.query || '');
    try {
      const res = await fetch(
        `https://www.wowhead.com/classic/search/suggestions-template?q=${encodeURIComponent(query)}`
      );
      const data = await res.json();
      return {
        toolOutput: {
          query,
          matches: Array.isArray(data?.results) ? data.results.slice(0, 5) : [],
        },
      };
    } catch {
      return {
        toolOutput: {
          query,
          note: 'Live suggestion fetch unavailable; answer using verified Classic/WoW Forever coordinates.',
        },
      };
    }
  }

  return { toolOutput: { error: `Unknown tool: ${name}` } };
}
