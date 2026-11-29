import {
  AuctionCardData,
  MapCardData,
  Profile,
  TalentCardData,
} from './types';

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
  'hinterlands': 1425,
  'the hinterlands': 1425,
  'western plaguelands': 1422,
  'eastern plaguelands': 1423,
  'badlands': 1418,
  'searing gorge': 1427,
  'burning steppes': 1428,
  'swamp of sorrows': 1435,
  'blasted lands': 1419,
};

export const GEMINI_TOOLS = [
  {
    functionDeclarations: [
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

export function buildSystemPrompt(profile: Profile): string {
  return [
    'You are an expert World of Warcraft: Forever (Classic+) mobile companion.',
    `Active Character Profile: Level ${profile.level} ${profile.faction} ${profile.spec} ${profile.charClass} | Region: ${profile.region} | Ruleset: ${profile.ruleset}.`,
    'Core Rules:',
    '1. Tailor all advice (vendors, flight paths, quests, auction prices, talents) to the user’s saved faction, class, spec, level, region, and ruleset.',
    '2. Whenever the user asks where an NPC, vendor, item source, trainer, or quest objective is located, ALWAYS call `show_map_pin` with accurate in-game zone coordinates (0–100) so an interactive pinned map renders in chat.',
    '3. Keep text responses concise and mobile-friendly—let the map, talent, and auction cards carry the visual details.',
  ].join('\n');
}

export async function executeToolCall(
  name: string,
  args: Record<string, any>,
  profile: Profile
): Promise<{
  toolOutput: Record<string, any>;
  mapCard?: MapCardData;
  talentCard?: TalentCardData;
  auctionCard?: AuctionCardData;
}> {
  if (name === 'show_map_pin') {
    const zoneName = String(args.zone || 'Darnassus');
    const uimapId = ZONE_UIMAP_IDS[zoneName.toLowerCase().trim()] ?? 1453;
    const x = Number(args.x ?? 50);
    const y = Number(args.y ?? 50);
    const label = String(args.label || 'Pinned Location');
    const rawType = String(args.pin_type || '').toLowerCase().trim();
    const pinType = ['q', 't', 'k', 'f'].includes(rawType) ? rawType : '';
    const factionParam = profile.faction.toLowerCase().includes('horde') ? 'horde' : 'alliance';

    const cleanLabel = encodeURIComponent(label.replace(/[;:]/g, ' '));
    const url = `https://foreverwowmap.com/#r=${uimapId}${pinType}:${x},${y}:${cleanLabel}&f=${factionParam}`;

    const mapCard: MapCardData = { zone: zoneName, uimapId, x, y, label, pinType, url };
    return {
      toolOutput: {
        status: 'displayed_to_user',
        zone: zoneName,
        uimapId,
        coordinates: `${x}, ${y}`,
        tomtom: `/way ${x} ${y} ${label}`,
        mapUrl: url,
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
    let summary = `Hourly regional snapshot ready for ${profile.region} ${profile.ruleset} (${profile.faction}).`;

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
      // Fallback to direct tracker links when live HTML parsing is blocked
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
        region: profile.region,
        ruleset: profile.ruleset,
        faction: profile.faction,
        marketData: summary,
        bootyBayBrokerUrl: url,
        foreverGoblinUrl: altUrl,
      },
      auctionCard,
    };
  }

  if (name === 'build_talent_url') {
    const charClass = String(args.char_class || profile.charClass);
    const title = String(args.title || `${profile.spec} Build`);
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
