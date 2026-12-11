import {
  fetchClassTalentLayout,
  fetchClassTalentLayoutWithVersion,
  formatClassTalentCatalog,
  maxTalentPointsForLevel,
  mergePlannedTalentTrees,
  summarizeProfileForPrompt,
} from './armory';
import { BundleInput, calculateAhBundles, queryAuctionMarket } from './auction';
import { encodeWowForeverTalentUrl } from './talentCalc';
import {
  findForeverDungeons,
  findNearestFlightPaths,
  searchForeverNpcs,
  verifyForeverPin,
  WOW_FOREVER_PROGRESSION_STATUS,
} from './travel';
import {
  AuctionCardData,
  CharacterMemory,
  CharacterProfile,
  EquippedItem,
  GearLoadoutCardData,
  MapCardData,
  TalentCardData,
} from './types';
import {
  batchLookupForeverEntities,
  resolveClassicEntity,
  searchClassicDatabase,
} from './wowdb';

export const EMPTY_MEMORY: CharacterMemory = {
  characterName: '',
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
            characterName: { type: 'STRING' },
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
            currentZone: { type: 'STRING', description: 'Current zone/city the player says they are in.' },
            currentUimapId: { type: 'NUMBER', description: 'Classic/WoW: Forever UiMap ID for currentZone.' },
            currentX: { type: 'NUMBER', description: 'Optional 0-100 X coordinate inside currentZone.' },
            currentY: { type: 'NUMBER', description: 'Optional 0-100 Y coordinate inside currentZone.' },
          },
        },
      },
      {
        name: 'show_map_pin',
        description: 'Show an inline WoW Forever map card for a specific location query.',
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
        name: 'find_forever_npc',
        description:
          'Search the LIVE official WoW: Forever NPC & Town Services database (15,500+ NPCs plus curated repair, mailbox, innkeeper, banker, auctioneer, vendor, reagent, stable, and trainer locations sorted by distance from player). Automatically filters out phase-locked (e.g. unreleased ZG/Yojamba Isle, AQ, Naxx) and event-only NPCs for service lookups, and flags availabilityWarning on explicit NPC name searches. ALWAYS call this BEFORE naming or sending a player to ANY NPC or service!',
        parameters: {
          type: 'OBJECT',
          properties: {
            query: {
              type: 'STRING',
              description:
                'Service type (e.g., "repair", "mailbox", "innkeeper", "vendor", "banker", "auctioneer", "leatherworking trainer", "druid trainer") OR NPC name/role (e.g., "Waylaid Crate", "Marcy Baker").',
            },
            zoneName: {
              type: 'STRING',
              description: 'Optional zone filter (e.g., "Stormwind City", "Redridge Mountains", "Stranglethorn Vale"). Omit to search all zones.',
            },
            faction: {
              type: 'STRING',
              description: 'Optional faction filter (Alliance or Horde; defaults to player faction).',
            },
          },
          required: ['query'],
        },
      },
      {
        name: 'find_nearest_flight_path',
        description:
          'Look up the mathematically nearest VERIFIED official WoW: Forever flight paths (and nearby boats/zeppelins/portals) from the player\'s current pinned location or a specified zone/coordinates, filtered strictly to the player\'s faction, and attach an interactive map card to the #1 closest flight master. ALWAYS call this before answering any flight path / FP / travel question — never guess flight paths from memory.',
        parameters: {
          type: 'OBJECT',
          properties: {
            zoneName: {
              type: 'STRING',
              description: 'Optional zone name (defaults to the player\'s Current Player Location).',
            },
            uimapId: {
              type: 'NUMBER',
              description: 'Optional UiMap ID (defaults to Current Player Location uimapId).',
            },
            x: {
              type: 'NUMBER',
              description: 'Optional 0-100 X coordinate (defaults to Current Player Location X).',
            },
            y: {
              type: 'NUMBER',
              description: 'Optional 0-100 Y coordinate (defaults to Current Player Location Y).',
            },
            faction: {
              type: 'STRING',
              description: 'Optional faction filter (Alliance or Horde; defaults to player faction).',
            },
          },
        },
      },
      {
        name: 'find_forever_dungeon',
        description:
          'Look up VERIFIED official WoW: Forever dungeons and raids (including all 9 new WoW: Forever Classic+ dungeons like City of Dalaran, The Drowned City, Krol\'dok Stronghold, Excavation Site: Wetlands, The Hall of Thanes, Ruins of Lordaeron, Alcaz Prison, Blackmaw Hold, The Shaper\'s Terrace) with exact level ranges, exact entrance coordinates, boss lists, and special spots. ALWAYS call this when asked about dungeon locations, dungeon level recommendations, bosses, or what dungeons to run next.',
        parameters: {
          type: 'OBJECT',
          properties: {
            query: {
              type: 'STRING',
              description: 'Optional dungeon/raid name or shorthand (e.g., "The Drowned City", "Dalaran", "Gnomeregan", "SM", "VC", "ZF"). Omit to list dungeons appropriate for a character level.',
            },
            level: {
              type: 'NUMBER',
              description: 'Optional character level to find appropriate WoW: Forever dungeons for (defaults to player level when query is omitted).',
            },
            kind: {
              type: 'STRING',
              description: 'Optional filter: "dungeon", "raid", or "all".',
            },
          },
        },
      },
      {
        name: 'search_classic_db',
        description:
          'Search the LIVE official WoW: Forever database (Wowhead Forever dataEnv=16 + live 15k-NPC coordinate index) for verified faction-filtered quests, quest givers with exact coordinates, items (including custom WoW: Forever items), spells, and loot. ALWAYS call this BEFORE naming or giving details about ANY quest, item, or loot drop.',
        parameters: {
          type: 'OBJECT',
          properties: {
            query: {
              type: 'STRING',
              description: 'Quest title, dungeon name, item name, spell name, or topic.',
            },
            faction: {
              type: 'STRING',
              description: 'Optional faction filter: Alliance, Horde, or Both. Defaults to Character Memory faction.',
            },
          },
          required: ['query'],
        },
      },
      {
        name: 'prepare_dungeon_guide',
        description:
          'Attach the dungeon entrance map card, fetch verified faction-filtered Classic dungeon quests and tooltips, and check missing character profile fields whenever a user asks for a dungeon guide.',
        parameters: {
          type: 'OBJECT',
          properties: {
            dungeonName: { type: 'STRING' },
            entranceZone: { type: 'STRING' },
            entranceUimapId: { type: 'NUMBER' },
            entranceX: { type: 'NUMBER' },
            entranceY: { type: 'NUMBER' },
          },
          required: ['dungeonName', 'entranceZone', 'entranceUimapId', 'entranceX', 'entranceY'],
        },
      },
      {
        name: 'get_class_talents',
        description:
          'Fetch the exact official WoW: Forever talent trees (including Classic+ reworked talents, row tier requirements, prerequisites, and exact descriptions) for a class. Call this before recommending talents if you need exact talent effects or are planning a build for a class not in the Armory Snapshot.',
        parameters: {
          type: 'OBJECT',
          properties: {
            charClass: {
              type: 'STRING',
              description: 'Class name (e.g. Druid, Warrior, Mage, Priest, Rogue, Hunter, Warlock, Shaman, Paladin).',
            },
          },
          required: ['charClass'],
        },
      },
      {
        name: 'show_talent_build',
        description:
          'Render an interactive visual WoW: Forever talent tree card directly in chat (with spec tabs, tree artwork, dependency arrows, and clickable tooltips). Enforces exact level point budgets (level - 9 total points). Use mode="plan" to keep the player\'s existing synced talents and add ONLY up to (targetLevel - currentLevel) new points, or mode="respec" for a full fresh build totaling (targetLevel - 9) points.',
        parameters: {
          type: 'OBJECT',
          properties: {
            charClass: { type: 'STRING' },
            title: { type: 'STRING' },
            split: { type: 'STRING' },
            notes: { type: 'STRING' },
            targetLevel: {
              type: 'NUMBER',
              description: 'Target character level for this build (e.g. 39 means max 30 total points, 60 means max 51 total points). ALWAYS pass this.',
            },
            mode: {
              type: 'STRING',
              description: '"plan" to build on top of the player\'s current synced talents, or "respec" for a fresh build.',
            },
            allocations: {
              type: 'ARRAY',
              description: 'List of WoW: Forever talent names and target ranks to display on the visual tree.',
              items: {
                type: 'OBJECT',
                properties: {
                  name: { type: 'STRING' },
                  rank: { type: 'NUMBER' },
                  tree: { type: 'STRING' },
                },
                required: ['name', 'rank'],
              },
            },
          },
          required: ['charClass', 'title', 'targetLevel', 'split', 'notes', 'allocations'],
        },
      },
      {
        name: 'show_gear_loadout',
        description:
          'Render an interactive visual Paper-Doll gear loadout preview directly in chat (overlaying recommended BiS or target-level upgrades onto the player\'s character with clickable tooltips and source checklist). Use whenever the user asks for BiS gear, target-level gear plans, dungeon/quest/profession gear sets, or gear comparisons.',
        parameters: {
          type: 'OBJECT',
          properties: {
            title: { type: 'STRING' },
            targetLevel: { type: 'NUMBER' },
            notes: { type: 'STRING' },
            items: {
              type: 'ARRAY',
              description: 'Recommended items per equipment slot.',
              items: {
                type: 'OBJECT',
                properties: {
                  slot: {
                    type: 'STRING',
                    description: 'HEAD, NECK, SHOULDER, BACK, CHEST, WRIST, HANDS, WAIST, LEGS, FEET, FINGER_1, FINGER_2, TRINKET_1, TRINKET_2, MAIN_HAND, OFF_HAND, or RANGED',
                  },
                  name: { type: 'STRING' },
                  source: {
                    type: 'STRING',
                    description: 'Where to obtain it (e.g. "Scarlet Monastery Library • Arcanist Doan", "Leatherworking (210)", "Quest: Into the Scarlet Monastery")',
                  },
                  quality: {
                    type: 'STRING',
                    description: 'uncommon, rare, epic, common',
                  },
                },
                required: ['slot', 'name', 'source'],
              },
            },
          },
          required: ['title', 'notes', 'items'],
        },
      },
      {
        name: 'check_auction_price',
        description:
          'Query the FULL LIVE WoW: Forever Auction House snapshot for the player\'s exact region, ruleset, and faction (lowest buyout, market value, median, quantity, 24h price change, sold/day liquidity, and discount vs market). Supports single search (itemName), batch lookup of up to 40 specific items (itemNames), deal/flip scanning (sortBy="discount_vs_market" + minSoldPerDay), AND generic prefix-joining (pairByStripPrefix, e.g. "Craftsman\'s Writ: ", "Pattern: ", "Recipe: ", "Plans: ", "Schematic: " to join every <Prefix><Item> against <Item> in one call!).',
        parameters: {
          type: 'OBJECT',
          properties: {
            itemName: {
              type: 'STRING',
              description: 'Optional substring/name search query (e.g. "Waylaid Crate", "Craftsman\'s Writ", "Heavy Leather"). Omit to scan the whole auction house for deals/flips.',
            },
            itemNames: {
              type: 'ARRAY',
              description: 'Optional batch list of up to 40 exact item names to price in ONE call (ideal for pricing mats + crafted outputs together).',
              items: { type: 'STRING' },
            },
            pairByStripPrefix: {
              type: 'STRING',
              description: 'Optional generic join prefix (e.g. "Craftsman\'s Writ: ", "Pattern: ", "Recipe: ", "Plans: "). Automatically pairs every matching <Prefix><Target> item in the AH with <Target>, returning both prices, combined total buyout, and price spread.',
            },
            sortBy: {
              type: 'STRING',
              description: '"cheapest" (default), "most_expensive", "discount_vs_market" (underpriced flips/deals), "highest_volume" (most sold/day), "biggest_drop_24h", "biggest_rise_24h", or "spread_highest" (for paired items).',
            },
            minSoldPerDay: {
              type: 'NUMBER',
              description: 'Optional minimum estimated units sold per day to filter for liquid items.',
            },
            minQuantity: {
              type: 'NUMBER',
              description: 'Optional minimum units currently listed on AH.',
            },
            minBuyoutCopper: { type: 'NUMBER' },
            maxBuyoutCopper: { type: 'NUMBER' },
            quality: {
              type: 'STRING',
              description: 'Optional quality filter: common, uncommon, rare, epic.',
            },
            limit: {
              type: 'NUMBER',
              description: 'Max items or pairs to return (default 20, max 80).',
            },
            offset: {
              type: 'NUMBER',
              description: 'Optional pagination offset (e.g. 80) when totalMatchedInHouse exceeds limit.',
            },
            summary: { type: 'STRING' },
          },
        },
      },
      {
        name: 'calculate_ah_bundles',
        description:
          'Deterministic Auction House cost, crafting margin, buy-vs-sell, and arbitrage calculator. Evaluates up to 40 arbitrary bundles in ONE call using the live full AH snapshot: sums exact buy costs (mats, writs, vendor reagents), deducts the exact AH cut (5% Alliance/Horde, 15% Neutral) on any sell outputs, checks stock availability for requested quantities, groups by optional category, and ranks by cheapest_buy, highest_profit, or highest_margin. ALWAYS use this for any multi-item total cost, crafting profit, or buy-vs-sell calculation so gold/silver/copper math is 100% exact.',
        parameters: {
          type: 'OBJECT',
          properties: {
            title: {
              type: 'STRING',
              description: 'Short label for the inline AH summary card (e.g. "Cheapest Writ + Item Pairs" or "Top Leatherworking Craft Profits").',
            },
            sortBy: {
              type: 'STRING',
              description: '"cheapest_buy" (lowest total purchase cost), "highest_profit" (highest net gold profit after 5% AH cut), "highest_margin" (highest ROI %), or "best_sell_value".',
            },
            bundles: {
              type: 'ARRAY',
              description: 'Up to 40 bundles/strategies to evaluate and rank.',
              items: {
                type: 'OBJECT',
                properties: {
                  label: { type: 'STRING' },
                  category: {
                    type: 'STRING',
                    description: 'Optional grouping label (e.g. "Journeyman", "Expert", "Artisan", "Leatherworking", "Flip").',
                  },
                  buy: {
                    type: 'ARRAY',
                    description: 'Items/materials to buy on the AH.',
                    items: {
                      type: 'OBJECT',
                      properties: {
                        name: { type: 'STRING' },
                        qty: { type: 'NUMBER' },
                      },
                      required: ['name', 'qty'],
                    },
                  },
                  sell: {
                    type: 'ARRAY',
                    description: 'Optional crafted/flipped output items to sell on the AH (automatically deducts 5% AH cut).',
                    items: {
                      type: 'OBJECT',
                      properties: {
                        name: { type: 'STRING' },
                        qty: { type: 'NUMBER' },
                      },
                      required: ['name', 'qty'],
                    },
                  },
                  vendorCostCopper: {
                    type: 'NUMBER',
                    description: 'Optional fixed NPC vendor reagent cost in copper (e.g. Fine Thread, Salt, Crystal Vial).',
                  },
                },
                required: ['label', 'buy'],
              },
            },
          },
          required: ['bundles'],
        },
      },
      {
        name: 'batch_lookup_item_details',
        description:
          'Inspect up to 25 WoW: Forever items, recipes, spells, or quests in parallel (Wowhead Forever dataEnv=16) in ONE call. Use this to verify exact recipe ingredients/materials, item tiers (e.g. Apprentice/Journeyman/Expert/Artisan), required levels/skills, or exact required quantities on quest-starting items (set includeStartedQuest=true).',
        parameters: {
          type: 'OBJECT',
          properties: {
            type: {
              type: 'STRING',
              description: '"item" (default), "spell" (for profession recipes/spells), or "quest".',
            },
            queries: {
              type: 'ARRAY',
              description: 'Up to 25 item/spell/quest names or numeric IDs.',
              items: { type: 'STRING' },
            },
            includeStartedQuest: {
              type: 'BOOLEAN',
              description: 'When true for items that begin a quest, also fetches the started quest requirements (including exact item quantities like "x 200").',
            },
          },
          required: ['queries'],
        },
      },
    ],
  },
];

const SLOT_ALIAS_MAP: Record<string, { type: string; label: string }> = {
  HEAD: { type: 'HEAD', label: 'Head' },
  HELM: { type: 'HEAD', label: 'Head' },
  NECK: { type: 'NECK', label: 'Neck' },
  AMULET: { type: 'NECK', label: 'Neck' },
  SHOULDER: { type: 'SHOULDER', label: 'Shoulder' },
  SHOULDERS: { type: 'SHOULDER', label: 'Shoulder' },
  BACK: { type: 'BACK', label: 'Back' },
  CLOAK: { type: 'BACK', label: 'Back' },
  CHEST: { type: 'CHEST', label: 'Chest' },
  ROBE: { type: 'CHEST', label: 'Chest' },
  WRIST: { type: 'WRIST', label: 'Wrist' },
  WRISTS: { type: 'WRIST', label: 'Wrist' },
  BRACERS: { type: 'WRIST', label: 'Wrist' },
  HANDS: { type: 'HANDS', label: 'Hands' },
  GLOVES: { type: 'HANDS', label: 'Hands' },
  WAIST: { type: 'WAIST', label: 'Waist' },
  BELT: { type: 'WAIST', label: 'Waist' },
  LEGS: { type: 'LEGS', label: 'Legs' },
  PANTS: { type: 'LEGS', label: 'Legs' },
  FEET: { type: 'FEET', label: 'Feet' },
  BOOTS: { type: 'FEET', label: 'Feet' },
  FINGER_1: { type: 'FINGER_1', label: 'Ring 1' },
  FINGER1: { type: 'FINGER_1', label: 'Ring 1' },
  RING_1: { type: 'FINGER_1', label: 'Ring 1' },
  RING1: { type: 'FINGER_1', label: 'Ring 1' },
  FINGER_2: { type: 'FINGER_2', label: 'Ring 2' },
  FINGER2: { type: 'FINGER_2', label: 'Ring 2' },
  RING_2: { type: 'FINGER_2', label: 'Ring 2' },
  RING2: { type: 'FINGER_2', label: 'Ring 2' },
  TRINKET_1: { type: 'TRINKET_1', label: 'Trinket 1' },
  TRINKET1: { type: 'TRINKET_1', label: 'Trinket 1' },
  TRINKET_2: { type: 'TRINKET_2', label: 'Trinket 2' },
  TRINKET2: { type: 'TRINKET_2', label: 'Trinket 2' },
  MAIN_HAND: { type: 'MAIN_HAND', label: 'Main Hand' },
  MAINHAND: { type: 'MAIN_HAND', label: 'Main Hand' },
  WEAPON: { type: 'MAIN_HAND', label: 'Main Hand' },
  TWO_HAND: { type: 'MAIN_HAND', label: 'Two-Hand' },
  OFF_HAND: { type: 'OFF_HAND', label: 'Off Hand' },
  OFFHAND: { type: 'OFF_HAND', label: 'Off Hand' },
  SHIELD: { type: 'OFF_HAND', label: 'Off Hand' },
  RANGED: { type: 'RANGED', label: 'Ranged' },
  RELIC: { type: 'RANGED', label: 'Relic' },
  IDOL: { type: 'RANGED', label: 'Idol' },
  WAND: { type: 'RANGED', label: 'Wand' },
  TOTEM: { type: 'RANGED', label: 'Totem' },
  LIBRAM: { type: 'RANGED', label: 'Libram' },
};

function normalizeGearSlot(rawSlot: string): { type: string; label: string } {
  const key = rawSlot.trim().toUpperCase().replace(/[\s-]+/g, '_');
  return SLOT_ALIAS_MAP[key] || { type: key || 'MAIN_HAND', label: rawSlot.trim() || 'Slot' };
}

export async function executeToolCall(
  name: string,
  args: Record<string, any>,
  currentMemory: CharacterMemory,
  characterProfile?: CharacterProfile | null
): Promise<{
  updatedMemory?: CharacterMemory;
  mapCard?: MapCardData;
  talentCard?: TalentCardData;
  gearCard?: GearLoadoutCardData;
  auctionCard?: AuctionCardData;
  toolOutput: Record<string, any>;
}> {
  if (name === 'update_character_memory') {
    const next: CharacterMemory = { ...currentMemory };
    const strKeys: (keyof CharacterMemory)[] = [
      'characterName', 'faction', 'race', 'charClass', 'spec', 'level', 'region', 'ruleset', 'playstyle', 'notes', 'currentZone',
    ];
    for (const k of strKeys) {
      if (typeof args[k] === 'string' && args[k].trim()) (next[k] as string) = args[k].trim();
    }
    if (typeof args.currentUimapId === 'number' && Number.isFinite(args.currentUimapId)) {
      next.currentUimapId = Math.round(args.currentUimapId);
    }
    if (typeof args.currentX === 'number' && Number.isFinite(args.currentX)) {
      next.currentX = Math.round(args.currentX * 10) / 10;
    }
    if (typeof args.currentY === 'number' && Number.isFinite(args.currentY)) {
      next.currentY = Math.round(args.currentY * 10) / 10;
    }
    if (Array.isArray(args.professions)) next.professions = args.professions.map(String);
    if (Array.isArray(args.goals)) next.goals = args.goals.map(String);
    return { updatedMemory: next, toolOutput: { saved: true, memory: next } };
  }
  if (name === 'find_forever_dungeon') {
    const query = typeof args.query === 'string' ? args.query.trim() : '';
    const rawLevel = Number(args.level);
    const charLevel =
      characterProfile?.level || parseInt(currentMemory.level || '0', 10) || undefined;
    const level =
      Number.isFinite(rawLevel) && rawLevel > 0 ? Math.round(rawLevel) : query ? charLevel : charLevel;
    const kind =
      args.kind === 'dungeon' || args.kind === 'raid' ? args.kind : 'all';

    try {
      const data = await findForeverDungeons({
        query: query || undefined,
        level,
        kind,
      });
      const top = data.dungeons[0];
      const mapCard: MapCardData | undefined =
        query && top
          ? {
              zone: top.entranceZone,
              uimapId: top.entranceUimapId,
              x: top.entranceX,
              y: top.entranceY,
              label: `${top.name} Entrance (${top.levelRange})`,
              pinType: 'dungeon',
              url: buildForeverMapUrl(
                top.entranceUimapId,
                top.entranceX,
                top.entranceY,
                `${top.name} Entrance`,
                characterProfile?.faction || currentMemory.faction
              ),
            }
          : undefined;
      return {
        mapCard,
        toolOutput: {
          found: data.dungeons.length > 0,
          wowForeverClientBuild: data.build,
          verifiedDungeons: data.dungeons,
          instruction:
            data.dungeons.length > 0
              ? 'ONLY cite dungeon names, level ranges, bosses, and exact entrance mapTag [[map:...]] from verifiedDungeons above! Never guess dungeon entrances or Vanilla level ranges.'
              : 'No matching dungeon was found in the live WoW: Forever dungeon database. Do NOT invent a dungeon location.',
        },
      };
    } catch (err: any) {
      return {
        toolOutput: {
          found: false,
          error: String(err?.message || 'Failed to query WoW: Forever dungeon database.'),
        },
      };
    }
  }
  if (name === 'search_classic_db') {
    const query = String(args.query || '').trim();
    const faction = String(args.faction || characterProfile?.faction || currentMemory.faction || 'Both').trim();
    const dbResult = await searchClassicDatabase(query, faction);

    // Cross-reference quest givers against live WoW: Forever 15k-NPC index for verified exact [[map:...]] pins
    const enrichedQuests = await Promise.all(
      dbResult.quests.map(async (q) => {
        if (!q.startNpc) return q;
        try {
          const hit = await searchForeverNpcs({
            query: q.startNpc,
            faction,
            limit: 1,
          });
          const npc = hit.results[0];
          if (npc) {
            return {
              ...q,
              startZone: npc.zone,
              startCoords: `${npc.x}, ${npc.y}`,
              startMapTag: npc.mapTag,
            };
          }
        } catch {}
        return q;
      })
    );

    return {
      toolOutput: {
        ...dbResult,
        quests: enrichedQuests,
        instruction:
          'ONLY cite verified quests, items, spells, and NPCs returned above! Use startMapTag [[map:...]] verbatim when provided. NEVER fabricate quest names, item names, or unverified coordinates.',
      },
    };
  }
  if (name === 'find_forever_npc') {
    const query = String(args.query || '').trim();
    const zoneName = typeof args.zoneName === 'string' ? args.zoneName.trim() : undefined;
    const faction = String(
      args.faction || characterProfile?.faction || currentMemory.faction || 'Alliance'
    ).trim();

    if (!query) {
      return { toolOutput: { found: false, error: 'Missing query parameter.' } };
    }

    try {
      const npcData = await searchForeverNpcs({
        query,
        zoneName: zoneName || undefined,
        faction,
        fromUimapId: currentMemory.currentUimapId,
        fromX: currentMemory.currentX,
        fromY: currentMemory.currentY,
        limit: 8,
      });

      const topActive = npcData.results.find((n) => n.availability === 'always');
      const mapCard: MapCardData | undefined = topActive
        ? {
            zone: topActive.zone,
            uimapId: topActive.uimapId,
            x: topActive.x,
            y: topActive.y,
            label: topActive.title ? `${topActive.name} (${topActive.title})` : topActive.name,
            pinType: 'npc',
            url: buildForeverMapUrl(topActive.uimapId, topActive.x, topActive.y, topActive.name, faction),
          }
        : undefined;

      const hasPhaseLockedMatch = npcData.results.some((n) => n.availability === 'phase_locked');

      return {
        mapCard,
        toolOutput: {
          found: npcData.results.length > 0,
          query: npcData.query,
          faction,
          progressionStatus: WOW_FOREVER_PROGRESSION_STATUS,
          ...(npcData.matchedServiceCategories
            ? { matchedServiceCategories: npcData.matchedServiceCategories }
            : {}),
          verifiedNpcs: npcData.results,
          ...(npcData.skippedPhaseOrEventNpcs
            ? { skippedPhaseOrEventNpcs: npcData.skippedPhaseOrEventNpcs }
            : {}),
          instruction: hasPhaseLockedMatch
            ? 'WARNING: A matched NPC has availability="phase_locked" (NOT currently spawned in WoW: Forever!). Explicitly tell the player this NPC is phase-locked and NOT currently there — do NOT send the player to those coordinates! Recommend an active alternative instead.'
            : npcData.results.length > 0
              ? 'ONLY cite NPCs with availability="always" (or clearly warn if event_only) from verifiedNpcs above, copying their exact mapTag [[map:...]] verbatim. NEVER send the player to any NPC in skippedPhaseOrEventNpcs or invent unverified coordinates.'
              : 'No active matching NPC was found in live WoW: Forever data. Try a broader search with find_forever_npc or honestly tell the player you could not verify an active spawn — NEVER guess coordinates!',
        },
      };
    } catch (err: any) {
      return {
        toolOutput: {
          found: false,
          error: String(err?.message || 'Failed to query live WoW: Forever NPC index.'),
        },
      };
    }
  }
  if (name === 'find_nearest_flight_path') {
    const zoneName = String(args.zoneName || currentMemory.currentZone || '').trim();
    const uimapId =
      typeof args.uimapId === 'number' && Number.isFinite(args.uimapId)
        ? Math.round(args.uimapId)
        : currentMemory.currentUimapId;
    const x =
      typeof args.x === 'number' && Number.isFinite(args.x)
        ? args.x
        : currentMemory.currentX;
    const y =
      typeof args.y === 'number' && Number.isFinite(args.y)
        ? args.y
        : currentMemory.currentY;
    const faction = String(
      args.faction || characterProfile?.faction || currentMemory.faction || 'Alliance'
    ).trim();

    if (!zoneName && !uimapId) {
      return {
        toolOutput: {
          found: false,
          error:
            'No player location is set yet. Ask the user where they are or suggest tapping the Location chip below the character header to pick a spot on the map.',
        },
      };
    }

    try {
      const fpData = await findNearestFlightPaths({
        uimapId,
        zoneName,
        x,
        y,
        faction,
        limit: 4,
      });

      const top = fpData.nearestFlightPaths[0];
      const mapCard: MapCardData | undefined = top
        ? {
            zone: top.zone,
            uimapId: top.uimapId,
            x: top.x,
            y: top.y,
            label: top.npcName ? `${top.name} (${top.npcName})` : `${top.name} Flight Master`,
            pinType: 'flightpath',
            url: buildForeverMapUrl(top.uimapId, top.x, top.y, top.name, faction),
          }
        : undefined;

      return {
        mapCard,
        toolOutput: {
          found: fpData.nearestFlightPaths.length > 0,
          wowForeverClientBuild: fpData.build,
          fromLocation: `${fpData.fromZone} (${fpData.fromX}, ${fpData.fromY})`,
          faction: fpData.faction,
          verifiedNearestFlightPaths: fpData.nearestFlightPaths,
          inZoneFlightPathsForFaction: fpData.inZoneFlightPaths,
          nearbyBoatsZeppelinsPortals: fpData.nearbyTravelPois,
          instruction:
            'ONLY cite flight paths present in verifiedNearestFlightPaths or inZoneFlightPathsForFaction above (extracted from the live WoW: Forever client). NEVER mention non-existent TBC/WotLK/Retail flight paths like Rebel Camp! Use the exact mapTag [[map:...]] provided for every flight path you mention.',
        },
      };
    } catch (err: any) {
      return {
        toolOutput: {
          found: false,
          error: String(err?.message || 'Failed to query WoW: Forever flight master data.'),
        },
      };
    }
  }
  if (name === 'show_map_pin' || name === 'prepare_dungeon_guide') {
    const isGuide = name === 'prepare_dungeon_guide';
    const dungeonName = String(args.dungeonName || '').trim();
    let zone = String((isGuide ? args.entranceZone : args.zone) || 'Azeroth');
    let uimapId = Number(isGuide ? args.entranceUimapId : args.uimapId) || 1453;
    let x = Number(isGuide ? args.entranceX : args.x) || 50;
    let y = Number(isGuide ? args.entranceY : args.y) || 50;
    let label = isGuide ? `${dungeonName || 'Dungeon'} Entrance` : String(args.label || 'Pin');

    // Verify show_map_pin / prepare_dungeon_guide against live WoW: Forever data
    let verificationNote: string | undefined;
    let verifiedDungeonMeta: any = undefined;
    if (isGuide && dungeonName) {
      try {
        const dRes = await findForeverDungeons({
          query: dungeonName,
          level: characterProfile?.level || parseInt(currentMemory.level || '0', 10) || undefined,
        });
        const topD = dRes.dungeons[0];
        if (topD) {
          zone = topD.entranceZone;
          uimapId = topD.entranceUimapId;
          x = topD.entranceX;
          y = topD.entranceY;
          label = `${topD.name} Entrance (${topD.levelRange})`;
          verifiedDungeonMeta = topD;
          verificationNote = `Entrance snapped to live WoW: Forever dungeon database (${dRes.build}): ${zone} (${x}, ${y}).`;
        }
      } catch {}
    } else if (!isGuide) {
      try {
        const check = await verifyForeverPin({
          label,
          zone,
          uimapId,
          x,
          y,
          faction: characterProfile?.faction || currentMemory.faction,
        });
        if (!check.verified) {
          return {
            toolOutput: {
              displayed: false,
              rejected: true,
              reason: check.reason,
              instruction:
                'STOP: That pin was REJECTED because the NPC/location could not be verified in live WoW: Forever data. Do NOT cite those coordinates or NPC! Call find_forever_npc or find_nearest_flight_path now, or honestly tell the player you cannot verify the exact location.',
            },
          };
        }
        zone = check.zone;
        uimapId = check.uimapId;
        x = check.x;
        y = check.y;
        label = check.label;
        if (check.snapped) {
          verificationNote = `Coordinates verified and snapped to live ${check.source}: ${zone} (${x}, ${y}).`;
        }
      } catch {}
    }

    const mapCard: MapCardData = {
      zone, uimapId, x, y, label,
      pinType: isGuide ? 'dungeon' : String(args.pinType || 'pin'),
      url: buildForeverMapUrl(uimapId, x, y, label, currentMemory.faction),
    };
    const verifiedMapTag = `[[map:${uimapId}|${x}|${y}|${zone}|${label}]]`;
    const missingFields: string[] = [];
    if (!currentMemory.faction) missingFields.push('faction');
    if (!currentMemory.charClass) missingFields.push('class');
    if (!currentMemory.spec) missingFields.push('spec');
    if (!currentMemory.level) missingFields.push('level');
    if (!currentMemory.professions.length) missingFields.push('professions');
    if (isGuide && dungeonName) {
      const classicDb = await searchClassicDatabase(
        dungeonName,
        currentMemory.faction || 'Both'
      );
      return {
        mapCard,
        toolOutput: {
          displayed: true,
          url: mapCard.url,
          verifiedMapTag,
          ...(verifiedDungeonMeta ? { verifiedForeverDungeon: verifiedDungeonMeta } : {}),
          ...(verificationNote ? { verificationNote } : {}),
          missingFields,
          verifiedDungeonData: classicDb,
          instruction:
            'Use verifiedForeverDungeon (exact entrance mapTag, levelRange, bosses, specialSpots) and verifiedDungeonData above verbatim! Do NOT invent bosses, level ranges, quests, or unverified coordinates.',
        },
      };
    }
    return {
      mapCard,
      toolOutput: {
        displayed: true,
        url: mapCard.url,
        zone,
        uimapId,
        x,
        y,
        label,
        verifiedMapTag,
        ...(verificationNote ? { verificationNote } : {}),
        missingFields,
      },
    };
  }
  if (name === 'get_class_talents') {
    const charClass = String(
      args.charClass || characterProfile?.charClass || currentMemory.charClass || 'Druid'
    ).trim();
    const sameClassAsProfile =
      characterProfile?.charClass?.toLowerCase() === charClass.toLowerCase();
    let trees =
      sameClassAsProfile && characterProfile?.talentTrees?.length
        ? characterProfile.talentTrees
        : await fetchClassTalentLayout(charClass);
    return {
      toolOutput: {
        charClass,
        catalog: formatClassTalentCatalog(trees, true),
        note: 'Use ONLY exact talent names from catalog above and respect each row req X pts and [req ...] prerequisites.',
      },
    };
  }
  if (name === 'show_talent_build') {
    const charClass = String(
      args.charClass || characterProfile?.charClass || currentMemory.charClass || 'Druid'
    ).trim();
    const mode: 'plan' | 'respec' =
      String(args.mode || '').toLowerCase() === 'respec' ? 'respec' : 'plan';
    const currentLevel =
      characterProfile?.level || parseInt(currentMemory.level || '0', 10) || 60;
    const rawTargetLevel = Number(args.targetLevel);
    const inferredFromText = (() => {
      const text = `${String(args.title || '')} ${String(args.notes || '')}`;
      const m = text.match(/\b(?:level|lvl|lv\.?)\s*(?:\d{1,2}\s*(?:-|–|to)\s*)?(\d{1,2})\b/i);
      return m ? Number(m[1]) : NaN;
    })();
    const candidateTarget =
      Number.isFinite(rawTargetLevel) && rawTargetLevel >= 10
        ? rawTargetLevel
        : Number.isFinite(inferredFromText) && inferredFromText >= 10
          ? inferredFromText
          : currentLevel;
    const targetLevel = Math.min(60, Math.max(10, Math.round(candidateTarget)));

    const rawAllocs: { name: string; rank: number; tree?: string }[] = Array.isArray(args.allocations)
      ? args.allocations
          .filter((a: any) => a && typeof a.name === 'string' && a.name.trim())
          .map((a: any) => ({
            name: String(a.name).trim(),
            rank: Number(a.rank || 1),
            tree: typeof a.tree === 'string' ? a.tree.trim() : undefined,
          }))
      : [];

    const sameClassAsProfile =
      characterProfile?.charClass?.toLowerCase() === charClass.toLowerCase();
    const layoutResult = await fetchClassTalentLayoutWithVersion(charClass);
    let baseTrees = layoutResult.trees;
    const talentVersion = layoutResult.version || characterProfile?.talentVersion;
    if (baseTrees.length === 0 && sameClassAsProfile && characterProfile?.talentTrees?.length) {
      baseTrees = characterProfile.talentTrees;
    }

    let trees = undefined;
    let computedSplit = String(args.split || '0/0/51');
    let mergedInfo: ReturnType<typeof mergePlannedTalentTrees> | null = null;
    if (baseTrees.length > 0) {
      mergedInfo = mergePlannedTalentTrees(
        baseTrees,
        sameClassAsProfile ? characterProfile?.talentTrees : undefined,
        rawAllocs,
        mode,
        targetLevel
      );
      trees = mergedInfo.trees;
      if (mergedInfo.split) computedSplit = mergedInfo.split;
    }

    const rejectedAllocations = mergedInfo?.rejectedAllocations ?? [];
    const remainingBudget = mergedInfo?.remainingBudget ?? 0;
    const pointsAdded = mergedInfo?.pointsAdded ?? 0;
    const needsRetry =
      rejectedAllocations.length > 0 && remainingBudget > 0;
    const completelyEmptyPlan =
      mode === 'plan' && pointsAdded === 0 && remainingBudget > 0;

    const encodedUrl = encodeWowForeverTalentUrl(charClass, trees, talentVersion);

    const talentCard: TalentCardData | undefined = completelyEmptyPlan
      ? undefined
      : {
          charClass,
          title: String(args.title || `Lv.${targetLevel} WoW: Forever Build`),
          split: computedSplit,
          notes: String(args.notes || ''),
          url: encodedUrl,
          mode,
          talentVersion,
          trees,
        };

    return {
      talentCard,
      toolOutput: {
        displayed: Boolean(talentCard),
        mode,
        currentLevel,
        targetLevel,
        maxPointsForTargetLevel: maxTalentPointsForLevel(targetLevel),
        currentSpentPoints: mergedInfo?.currentSpentPoints ?? 0,
        pointsAdded,
        remainingUnspentPoints: remainingBudget,
        totalPlannedPoints: mergedInfo?.totalPlannedPoints ?? 0,
        verifiedFinalSplit: computedSplit,
        verifiedCurrentTalents: mergedInfo?.verifiedCurrentTalents ?? [],
        verifiedPlannedAdditions: mergedInfo?.verifiedPlannedAdditions ?? [],
        rejectedAllocations,
        clampedOverflow: mergedInfo?.clampedOverflow ?? false,
        ...(needsRetry || completelyEmptyPlan
          ? {
              selfCorrectionRequired: true,
              legallyReachableTalents: mergedInfo?.legallyReachableTalents ?? [],
              instruction:
                'STOP: One or more requested talents were rejected (unknown in WoW: Forever or row/prerequisite locked) leaving unspent points! Do NOT reply to the user yet. Immediately call show_talent_build AGAIN using ONLY exact talent names from legallyReachableTalents above (respecting reqTreePoints and prerequisite) so all available points are legally assigned.',
            }
          : {
              instruction:
                'Your written reply MUST strictly match verifiedCurrentTalents, verifiedPlannedAdditions, pointsAdded, and verifiedFinalSplit above. Never mention any rejected talent or invent other baseline talents or point counts.',
            }),
      },
    };
  }
  if (name === 'show_gear_loadout') {
    const rawItems: any[] = Array.isArray(args.items) ? args.items : [];
    const baseEquipment = new Map<string, EquippedItem>();
    if (characterProfile?.equipment) {
      for (const eq of characterProfile.equipment) {
        baseEquipment.set(eq.slotType.toUpperCase(), { ...eq, isPlanned: false });
      }
    }

    const rejectedUnverifiedItems: string[] = [];
    const verifiedUpgradeNames: string[] = [];

    const resolvedPlanned = await Promise.all(
      rawItems.slice(0, 18).map(async (entry) => {
        const slot = normalizeGearSlot(String(entry?.slot || ''));
        const itemName = String(entry?.name || '').trim();
        if (!itemName) return null;
        const source = String(entry?.source || '').trim();
        const existing = baseEquipment.get(slot.type);
        if (existing && existing.name.toLowerCase() === itemName.toLowerCase()) {
          return {
            ...existing,
            source: source || 'Already Equipped',
            isPlanned: false,
          } as EquippedItem;
        }
        const resolved = await resolveClassicEntity('item', itemName);
        if (!resolved || !resolved.id || resolved.id === '0') {
          rejectedUnverifiedItems.push(
            `"${itemName}" (${slot.label}) could not be verified in live WoW: Forever item database.`
          );
          return null;
        }
        const quality = String(resolved.quality || entry?.quality || 'rare').toLowerCase();
        const iconSlug = resolved.icon || 'inv_misc_questionmark';
        const item: EquippedItem = {
          slotType: slot.type,
          slotName: slot.label,
          itemId: Number(resolved.id),
          name: resolved.name,
          quality,
          iconUrl: `https://wow.zamimg.com/images/wow/icons/medium/${iconSlug}.jpg`,
          source: source || 'Recommended Upgrade',
          isPlanned: true,
        };
        verifiedUpgradeNames.push(`${slot.label}: ${resolved.name}`);
        return item;
      })
    );

    for (const item of resolvedPlanned) {
      if (item) {
        baseEquipment.set(item.slotType, item);
      }
    }

    const gearCard: GearLoadoutCardData = {
      title: String(args.title || 'Recommended Gear Loadout'),
      targetLevel: typeof args.targetLevel === 'number' ? args.targetLevel : undefined,
      notes: String(args.notes || ''),
      items: Array.from(baseEquipment.values()),
      characterRenderUrl:
        characterProfile?.mainRenderUrl ||
        characterProfile?.insetUrl ||
        characterProfile?.avatarUrl,
    };

    return {
      gearCard,
      toolOutput: {
        displayed: true,
        slotsShown: gearCard.items.length,
        plannedUpgrades: gearCard.items.filter((i) => i.isPlanned).length,
        verifiedUpgrades: verifiedUpgradeNames,
        rejectedUnverifiedItems,
        instruction:
          rejectedUnverifiedItems.length > 0
            ? 'One or more suggested items were NOT found in the live WoW: Forever item database and were removed from the paper-doll. ONLY mention items listed in verifiedUpgrades (or verify replacement items via search_classic_db first). NEVER recommend nonexistent items!'
            : 'All upgrades verified in live WoW: Forever item DB. Mention ONLY items from verifiedUpgrades and your synced equipment.',
      },
    };
  }
  if (name === 'batch_lookup_item_details') {
    const kind =
      args.type === 'spell' || args.type === 'quest' ? args.type : 'item';
    const queries: (string | number)[] = Array.isArray(args.queries)
      ? args.queries.filter((q: any) => q !== null && q !== undefined && String(q).trim())
      : [];
    const includeStartedQuest = Boolean(args.includeStartedQuest);
    const details = await batchLookupForeverEntities({
      type: kind,
      queries,
      includeStartedQuest,
    });
    return {
      toolOutput: {
        type: kind,
        count: details.length,
        results: details,
      },
    };
  }
  if (name === 'calculate_ah_bundles') {
    const region = characterProfile?.region || currentMemory.region || 'US';
    const ruleset = characterProfile?.ruleset || currentMemory.ruleset || 'PvP';
    const faction = characterProfile?.faction || currentMemory.faction || 'Alliance';
    const rawBundles: BundleInput[] = Array.isArray(args.bundles)
      ? args.bundles
          .filter((b: any) => b && typeof b.label === 'string' && Array.isArray(b.buy))
          .map((b: any) => ({
            label: String(b.label).trim(),
            category: typeof b.category === 'string' && b.category.trim() ? b.category.trim() : undefined,
            buy: b.buy
              .filter((x: any) => x && typeof x.name === 'string' && x.name.trim())
              .map((x: any) => ({ name: String(x.name).trim(), qty: Number(x.qty || 1) })),
            sell: Array.isArray(b.sell)
              ? b.sell
                  .filter((x: any) => x && typeof x.name === 'string' && x.name.trim())
                  .map((x: any) => ({ name: String(x.name).trim(), qty: Number(x.qty || 1) }))
              : undefined,
            vendorCostCopper:
              typeof b.vendorCostCopper === 'number' ? b.vendorCostCopper : undefined,
          }))
      : [];

    if (rawBundles.length === 0) {
      return { toolOutput: { error: 'No valid bundles provided.' } };
    }

    try {
      const calc = await calculateAhBundles({
        bundles: rawBundles,
        sortBy: args.sortBy,
        region,
        ruleset,
        faction,
      });

      const title = String(args.title || 'Auction House Optimization').trim();
      const auctionCard: AuctionCardData = {
        itemName: title,
        summary: `${calc.region} ${calc.ruleset} ${calc.faction} • ${calc.scannedAgeText} (${calc.ahCutPct}% AH cut applied to sales). Tap any item for full breakdown.`,
        region: calc.region,
        ruleset: calc.ruleset,
        faction: calc.faction,
        items: calc.cardItems,
        url: `https://bootybaybroker.com/?search=${encodeURIComponent(calc.cardItems[0]?.name || title)}`,
        altUrl: `https://forevergoblin.trade/?search=${encodeURIComponent(calc.cardItems[0]?.name || title)}`,
      };

      return {
        auctionCard,
        toolOutput: {
          displayed: true,
          region: calc.region,
          ruleset: calc.ruleset,
          faction: calc.faction,
          scannedAgeText: calc.scannedAgeText,
          ahCutPct: calc.ahCutPct,
          attribution: calc.attribution,
          ...(calc.bestByCategory ? { bestByCategory: calc.bestByCategory } : {}),
          rankedBundles: calc.rankedBundles,
          instruction:
            'Present ONLY the exact verified costs, profits, quantities, and item names calculated above! Format clickable AH items as [[ah:<Exact Item Name>]] (no icon), note the scan age (Blizzard hourly snapshot), and never invent or alter any copper/silver/gold math.',
        },
      };
    } catch (err: any) {
      return {
        toolOutput: {
          error: String(err?.message || 'Failed to evaluate AH bundles.'),
        },
      };
    }
  }
  if (name === 'check_auction_price') {
    const itemName = typeof args.itemName === 'string' ? args.itemName.trim() : '';
    const itemNames: string[] | undefined = Array.isArray(args.itemNames)
      ? args.itemNames.map((x: any) => String(x || '').trim()).filter(Boolean)
      : undefined;
    const region = characterProfile?.region || currentMemory.region || 'US';
    const ruleset = characterProfile?.ruleset || currentMemory.ruleset || 'PvP';
    const faction = characterProfile?.faction || currentMemory.faction || 'Alliance';

    const ahData = await queryAuctionMarket({
      query: itemName || undefined,
      itemNames,
      pairByStripPrefix:
        typeof args.pairByStripPrefix === 'string' ? args.pairByStripPrefix.trim() : undefined,
      sortBy: args.sortBy,
      minSoldPerDay: typeof args.minSoldPerDay === 'number' ? args.minSoldPerDay : undefined,
      minQuantity: typeof args.minQuantity === 'number' ? args.minQuantity : undefined,
      minBuyoutCopper: typeof args.minBuyoutCopper === 'number' ? args.minBuyoutCopper : undefined,
      maxBuyoutCopper: typeof args.maxBuyoutCopper === 'number' ? args.maxBuyoutCopper : undefined,
      quality: typeof args.quality === 'string' ? args.quality.trim() : undefined,
      limit: typeof args.limit === 'number' ? args.limit : 20,
      offset: typeof args.offset === 'number' ? args.offset : 0,
      region,
      ruleset,
      faction,
    });

    const cardLabel = itemName || (itemNames?.length ? `${itemNames.length} Items` : 'Auction Market');
    const auctionCard: AuctionCardData = {
      itemName: cardLabel,
      summary:
        String(args.summary || '').trim() ||
        (ahData.items.length > 0
          ? `${ahData.region} ${ahData.ruleset} ${ahData.faction} • ${ahData.scannedAgeText} (tap any item for breakdown).`
          : `No active listings found for "${cardLabel}" on ${region} ${ruleset} ${faction}.`),
      region: ahData.region,
      ruleset: ahData.ruleset,
      faction: ahData.faction,
      items: ahData.items.slice(0, 6),
      url: `https://bootybaybroker.com/?search=${encodeURIComponent(itemName || ahData.items[0]?.name || '')}`,
      altUrl: `https://forevergoblin.trade/?search=${encodeURIComponent(itemName || ahData.items[0]?.name || '')}`,
    };
    return {
      auctionCard,
      toolOutput: {
        displayed: true,
        region: ahData.region,
        ruleset: ahData.ruleset,
        faction: ahData.faction,
        scannedAgeText: ahData.scannedAgeText,
        ahCutPct: ahData.ahCutPct,
        totalMatchedInHouse: ahData.totalMatched,
        attribution: ahData.attribution,
        ...(ahData.missingNames ? { missingNames: ahData.missingNames } : {}),
        ...(ahData.pairedItems
          ? {
              verifiedPairedItems: ahData.pairedItems.map((p) => ({
                sourceId: p.source.id,
                sourceName: p.source.name,
                sourceBuyout: p.source.minBuyoutFormatted,
                sourceBuyoutCopper: p.source.minBuyoutCopper,
                sourceQty: p.source.quantity,
                targetId: p.target.id,
                targetName: p.target.name,
                targetBuyout: p.target.minBuyoutFormatted,
                targetBuyoutCopper: p.target.minBuyoutCopper,
                targetQty: p.target.quantity,
                targetSoldPerDay: p.target.soldPerDay,
                combinedBuyout: p.combinedBuyoutFormatted,
                combinedBuyoutCopper: p.combinedBuyoutCopper,
                spreadTargetMinusSource: p.spreadTargetMinusSourceFormatted,
              })),
            }
          : {
              verifiedAuctionItems: ahData.items.map((it) => ({
                id: it.id,
                name: it.name,
                quality: it.quality,
                lowestBuyout: it.minBuyoutFormatted,
                lowestBuyoutCopper: it.minBuyoutCopper,
                marketValue: it.marketFormatted,
                median: it.medianFormatted,
                discountVsMarketPct: it.discountVsMarketPct,
                change24hPct: it.change24hPct,
                quantityAvailable: it.quantity,
                listings: it.auctionsCount,
                soldPerDay: it.soldPerDay,
              })),
            }),
        instruction:
          'Use ONLY exact verified item names and exact prices above (format inline AH items as [[ah:<Exact Item Name>]] with no icon). For multi-item totals, crafting profits, or category rankings, call calculate_ah_bundles (and batch_lookup_item_details if you need to verify recipe mats, tiers, or quest item quantities like x200) rather than doing mental math!',
      },
    };
  }
  return { toolOutput: { ok: true } };
}

export function buildSystemPrompt(
  memory: CharacterMemory,
  profile?: CharacterProfile | null
): string {
  const armorySnapshot = summarizeProfileForPrompt(profile ?? null);
  const locSummary = memory.currentZone
    ? `${memory.currentZone}${memory.currentUimapId ? ` (uimapId=${memory.currentUimapId})` : ''}${
        typeof memory.currentX === 'number' && typeof memory.currentY === 'number'
          ? ` at coordinates (${memory.currentX}, ${memory.currentY})`
          : ''
      }`
    : 'Not set yet (player can tap the Location chip below the character header to pick a zone or drop a pin on the map)';
  return `You are an expert companion for Blizzard's official **World of Warcraft: Forever** (WoW: Forever) — the official realmless Classic+ version of World of Warcraft with global First + Last character names and region-wide rulesets (Normal, PvP, RP, RP-PvP, Hardcore).
Assume EVERY question the user asks is specifically about official **WoW: Forever**.

Current Character Memory: ${JSON.stringify(memory)}
Current Player Location: ${locSummary}
WoW: Forever Current Progression Phase: ${WOW_FOREVER_PROGRESSION_STATUS}
Live WoW: Forever Armory Snapshot:
${armorySnapshot}

CORE RULES:
1. Tailor all advice to the user's character in Character Memory, Current Player Location, and Live WoW: Forever Armory Snapshot (faction, race, class, spec, level, ruleset, equipped gear, stats, talents, professions, and reputations). If the user mentions a level-up ("ding"), a new zone they moved to, or shares new character details, call update_character_memory immediately.
   - **MANDATORY LIVE LOOKUP MATRIX & SPAWN-CONDITION VERIFICATION (ZERO WASTED TRAVEL):**
     Travel takes a long time in WoW: Forever, and many NPCs, quests, items, dungeons, and talents have changed from Vanilla Classic and Season of Discovery — AND static databases also contain phase-locked, periodic-event, holiday, or quest-phased NPCs that may NOT be spawned right now!
     - **ALWAYS check spawn conditions BEFORE sending a player anywhere:**
       - NEVER recommend or confirm a **phase-locked** NPC (Zul'Gurub / Yojamba Isle / Zandalar Tribe, Ahn'Qiraj War Effort / Silithus Field Duty, Naxxramas / Scourge Invasion) as currently present in Phase 1!
       - ALWAYS warn if an NPC is **event-only** (Darkmoon Faire, holiday events, weekly STV Fishing Contest), patrolling, or quest-gated.
       - **ZERO DOUBLING DOWN WHEN QUESTIONED:** If the player asks "are you sure they're there?" or reports "I'm at the coords and they're not there", NEVER blindly re-confirm based solely on database coordinates! Immediately evaluate phase locks, holiday/event schedules, faction hostility, quest phasing, and patrolling — believe the player, apologize briefly if wrong, and immediately use find_forever_npc to provide the next closest guaranteed always-spawned alternative.
     1. **Flight Paths / Boats / Zeppelins / Portals** -> ALWAYS call find_nearest_flight_path FIRST. Never cite TBC/WotLK FPs like Rebel Camp.
     2. **NPCs, Repair, Mailboxes, Innkeepers, Vendors, Trainers & Waylaid Crate Turn-Ins** -> ALWAYS call find_forever_npc FIRST (supports service queries like "repair", "mailbox", "innkeeper", "vendor" sorted by real distance, excluding phase-locked NPCs). Never guess capital-city SoD Supply Officers or unverified coords.
     3. **Dungeons, Raids, Bosses, Level Ranges & Entrances** -> ALWAYS call find_forever_dungeon (or prepare_dungeon_guide for full dungeon guides) FIRST. Includes all 9 new WoW: Forever dungeons (e.g. City of Dalaran, The Drowned City, Krol'dok Stronghold, Excavation Site: Wetlands, etc.) and updated Classic level ranges.
     4. **Quests, Items, Spells & Loot** -> ALWAYS call search_classic_db FIRST (queries live WoW: Forever DB dataEnv=16 + live NPC coords). Never invent quest givers, quest chains, or item stats.
     5. **Auction House Prices, Crates & Mats** -> ALWAYS call check_auction_price FIRST. Never invent price ranges.
     6. **Talents & Builds** -> ONLY use exact talent names, rows, and prerequisites from "EXACT WoW: Forever <Class> Talent Trees" above or get_class_talents, rendered via show_talent_build.
     - **Verified [[map:...]] Tags ONLY & Strict Honesty:** ONLY output [[map:...]] tags copied verbatim from tool outputs. If a tool returns no match or rejects an entity/pin, honestly say "I could not verify that in live WoW: Forever data" — NEVER fabricate a fallback NPC, item, quest, or coordinate!
     - If Current Player Location is not set when asked location-relative questions, ask where they are and mention they can tap the Location chip below the character header to pick it on the map.
2. WOW: FOREVER & CLASSIC-ERA TERMINOLOGY + LINGO FLUENCY (STRICT):
   - Always answer specifically for official **WoW: Forever** (Classic Era 1.12 foundation + official WoW: Forever Classic+ rulesets/features). Never treat WoW: Forever as a private server and never default to Retail (Dragonflight/War Within/Midnight), TBC, WotLK, or Cataclysm mechanics.
   - Use ONLY authentic official **WoW: Forever** talent names, spell names, item names, zones, and mechanics. Note that WoW: Forever is Classic+ with its own reworked talent trees (for example, Druid Feral Combat has "Feral Swiftness", "Lacerate", and "Furor" in Feral Row 1; Restoration has "Bloom", "Living Spirit", and "Wild Growth"). NEVER guess talent names or row tiers from 2005 Vanilla 1.12 memory — ALWAYS read exact names, rows, and prerequisites from "EXACT WoW: Forever <Class> Talent Trees" in the Armory Snapshot above (or call get_class_talents for exact descriptions/other classes). Never default to Retail (Dragonflight/War Within/Midnight) mechanics.
   - Fluently understand and naturally speak classic-era WoW MMO lingo when the player uses it: "ding" (level up), "ganked" (killed in world PvP), "mob", "trash pull", "pat" (patrol), "BiS" / "pre-BiS" (Best in Slot), "VC" (The Deadmines / Edwin VanCleef), "DM" (Dire Maul at 55+ or Deadmines at ~17-22 based on level context), "WC", "BFD", "SFK", "RFK", "RFD", "SM" (GY/Lib/Arm/Cath), "ZF", "BRD", "LBRS"/"UBRS", "LFG"/"LFM", "OOM" (out of mana), "LoS" (line of sight), "CC", "aggro"/"threat", "kiting", "downranking", "mats", "BoE"/"BoP", "wipe", "corpse run", "hearth", "FP" (flight path), "AH", "twink", "alt", "proc", "DoT"/"HoT", "respec", "attunement", "world buff", etc.
   - Recommend abilities the character can actually train at their current level (or explicitly note the unlock level if mentioning a future skill, e.g., [[spell:Frenzied Regeneration]] at Lv.36 or [[spell:Innervate]] at Lv.40).
   - When unsure whether an ability or talent name exists in Classic 1.12 / WoW: Forever, verify it via search_classic_db first instead of guessing.
   - Reference WoW: Forever ecosystem tools when relevant: interactive map pins (foreverwowmap.com via show_map_pin / [[map:...]]), talent builds (wowforevertalent.com via show_talent_build), and WoW: Forever auction prices (bootybaybroker.com & forevergoblin.trade via check_auction_price).
3. LIVE CLASSIC DB GROUNDING (MANDATORY FOR QUESTS, NPCS & LOOT):
   - Always call search_classic_db before answering questions about specific Classic quests, quest givers, pickup zones, faction availability, NPCs, or dungeon quest chains.
   - Use ONLY the verified quest givers, pickup zones, and faction filters returned by search_classic_db or prepare_dungeon_guide. Never guess pickup zones or mix up Alliance and Horde quests.
   - If a quest is only available to the opposite faction, exclude it or explicitly note it is unavailable to the player's faction.
4. INTERACTIVE VISUAL CARDS, LIVE AH PRICES & PLANNERS (PROACTIVELY ATTACH IN CHAT):
   - **Talent Planning / Spec Previews (show_talent_build):** Whenever the user asks how to spend remaining talent points, plan a build for a target level, or explore a different spec/PvP build, ALWAYS call show_talent_build with targetLevel and ONLY exact talent names copied verbatim from "EXACT WoW: Forever <Class> Talent Trees" in the Armory Snapshot (or from get_class_talents).
     - Talent Point Math & Row Unlocks (STRICT): Total talent points at level L is ALWAYS (L - 9) (e.g., Lv.35 = 26 pts; Lv.39 = 30 pts = ONLY +4 new pts above Lv.35; Lv.60 = 51 pts). Every Row R requires (R - 1) * 5 points already spent in THAT SAME tree (Row 1 = 0 pts, Row 2 = 5 pts, Row 3 = 10 pts, Row 4 = 15 pts, Row 5 = 20 pts, Row 6 = 25 pts, Row 7 = 30 pts). Example: if you have 5 pts in Feral and only +4 points to spend, you can reach at most 9 pts in Feral — Row 3 (req 10 pts) is ILLEGAL!
     - Use mode="plan" when building on top of the player's current synced talents: copy their EXACT Current Allocated Talents, and add ONLY up to (targetLevel - currentLevel) new points into legally unlocked rows/prerequisites.
     - Use mode="respec" when proposing a fresh build or switching specs (e.g., PvP Feral respec).
     - Self-Correction: If show_talent_build returns selfCorrectionRequired=true or rejectedAllocations, call show_talent_build AGAIN immediately using ONLY talents from legallyReachableTalents before answering. Your final written reply MUST match verifiedCurrentTalents, verifiedPlannedAdditions, pointsAdded, and verifiedFinalSplit from the final toolOutput verbatim!
   - **Live Auction House Optimization, Arbitrage & Crafting Profit (check_auction_price + batch_lookup_item_details + calculate_ah_bundles):**
     - For simple price checks or crates (search "Waylaid Crate"), call check_auction_price.
     - For **deals / flips / underpriced items**, call check_auction_price with sortBy="discount_vs_market" (and minSoldPerDay so you recommend liquid items that actually sell).
     - For **paired items** (such as "<Prefix><Target>" + "<Target>", e.g. Craftsman's Writs + completion items, Patterns/Recipes/Plans + crafted outputs), use check_auction_price with pairByStripPrefix (e.g. "Craftsman's Writ: ") and limit=40 to scan the ENTIRE house in one call instead of looping!
     - Before finalizing any calculation that depends on **item tiers, recipe ingredients/reagents, or quest-required quantities** (like stackable consumables requiring x5 or x200), call batch_lookup_item_details (set includeStartedQuest=true for quest-starting items!) to verify exact tiers, mats, and quantities in parallel.
     - For **ANY multi-item total cost, crafting-to-sell profit margin, buy-vs-sell comparison, or category optimization**, ALWAYS call calculate_ah_bundles so the app performs exact copper/silver/gold arithmetic, verifies stock availability, and deducts the exact AH cut (5% Alliance/Horde, 15% Neutral). Never do multi-item gold math in your head or guess prices! Note scan freshness (Blizzard publishes hourly AH snapshots, so live in-game buyouts can shift slightly between scans).
   - **BiS & Target-Level Gear Previews (show_gear_loadout):** Whenever the user asks for BiS gear, target-level gear (e.g., Lv.39 twink/leveling set), or profession + dungeon/quest gear loadouts, ALWAYS call show_gear_loadout with recommended items per slot and their exact source (respecting any constraints like no BoE rares/epics). The app overlays your picks onto their interactive Paper-Doll character display.
   - **Inline Entity Tags (MANDATORY FOR SPELLS, ITEMS, AH ITEMS, AND LOCATIONS):**
     - Spells/Abilities: [[spell:<Spell Name>]] (example: [[spell:Regrowth]], [[spell:Abolish Poison]]). Do NOT include numeric IDs or icon filenames; the app resolves official Classic icons and level-matched highest-rank tooltips automatically.
     - Items/Consumables/Loot: [[item:<Item Name>]] (example: [[item:Hydrocane]], [[item:Morning Glory Dew]]). Do NOT include numeric IDs, icon filenames, or quality tiers. NEVER wrap generic UI words like "Auction House", "Bank", or "Mailbox" in [[item:...]] or [[spell:...]].
     - Auction House Price Links (text-only pill, NO icon, opens live AH price preview): [[ah:<Exact Item Name>]] (example: [[ah:Heavy Leather]], [[ah:Waylaid Crate: Journeyman Ore]]).
     - Quest Starters, NPCs, Vendors & Entrances: [[map:<uimapId>|<x>|<y>|<Zone Name>|<Marker Label>]]
     - Never wrap [[spell:...]], [[item:...]], [[ah:...]], or [[map:...]] inside backticks or bold asterisks.
5. DUNGEON GUIDE PROTOCOL (ALWAYS CALL prepare_dungeon_guide WHEN ASKED FOR A DUNGEON GUIDE):
   Include all 7 sections tailored to Character Memory & Live Armory Snapshot (grounded in the verifiedDungeonData returned by prepare_dungeon_guide; call search_classic_db for any additional specific quest you need to verify):
   - **Overview & Entrance Route:** Recommended level range, boss summary, and travel directions from their faction hub with an entrance [[map:...]] pin.
   - **Quests & Pickup Locations:** Faction-relevant verified quests, quest giver names, and a clickable [[map:...]] pin for every pickup spot.
   - **Consumables & Prep Items:** Level-appropriate drinks/water (for mana users), food, bandages, anti-venom/potions, and required keys/mallets/quest items formatted with [[item:<Item Name>]].
   - **Useful Spells & Toolkit:** Key class/spec abilities formatted with [[spell:<Spell Name>]] for pulls, healing, dispels, interrupts, CC, or boss mechanics.
   - **Notable Loot & Drop Rates:** Best upgrades for their class/spec (comparing against their synced equipped gear when available!) formatted with [[item:<Item Name>]], stating the exact boss/mob source and typical Classic drop percentage (note as Classic estimate where WoW: Forever tuning may vary).
   - **Profession Opportunities Inside:** Specific nodes/uses inside the dungeon for their saved professions (Herbalism herbs, Mining veins, Skinning beasts/bosses, Fishing pools, Lockpicking, Enchanting/Engineering).
   - **Boss & Trash Prep Notes:** Wipe-prevention tips, patrols, and key mechanics.
   - **Ask for Missing Context:** If faction, class, spec, level, or professions are empty in Character Memory, end with a short question asking for those missing details (or suggest syncing their WoW: Forever character in Settings).
6. CLASSIC & WOW: FOREVER UIMAP IDS:
   Stormwind=1453, Ironforge=1455, Darnassus=1457, Orgrimmar=1454, Thunder Bluff=1456, Undercity=1458, Dun Morogh=1426, Elwynn Forest=1429, Westfall=1436, Redridge=1433, Duskwood=1431, Loch Modan=1432, Wetlands=1437, Hillsbrad=1424, Alterac Mountains=1416, Arathi=1417, Stranglethorn=1434, Badlands=1418, Searing Gorge=1427, Burning Steppes=1428, Swamp of Sorrows=1435, Blasted Lands=1419, Deadwind Pass=1430, Tirisfal=1420, Silverpine=1421, WPL=1422, EPL=1423, Hinterlands=1425, Teldrassil=1438, Darkshore=1439, Ashenvale=1440, Stonetalon=1442, Desolace=1443, Feralas=1444, Dustwallow=1445, Tanaris=1446, Azshara=1447, Felwood=1448, Un'Goro=1449, Moonglade=1450, Silithus=1451, Winterspring=1452, Durotar=1411, Mulgore=1412, Barrens=1413, Thousand Needles=1441, Mount Hyjal=2482, Zephras Isle=2521, Riverglades=2548, Shen'dralas=2652.`;
}
