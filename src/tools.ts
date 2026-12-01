import { summarizeProfileForPrompt } from './armory';
import {
  AuctionCardData,
  CharacterMemory,
  CharacterProfile,
  MapCardData,
  TalentCardData,
} from './types';
import { searchClassicDatabase } from './wowdb';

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
        name: 'search_classic_db',
        description:
          'Search the live Classic WoW database for verified faction-filtered quests (Alliance, Horde, or Both), quest givers, pickup zones, NPCs, items, and spells. Call this before answering quest, NPC, or loot questions.',
        parameters: {
          type: 'OBJECT',
          properties: {
            query: {
              type: 'STRING',
              description: 'Quest title, dungeon name, NPC name, item name, or spell name.',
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
      'characterName', 'faction', 'race', 'charClass', 'spec', 'level', 'region', 'ruleset', 'playstyle', 'notes',
    ];
    for (const k of strKeys) {
      if (typeof args[k] === 'string' && args[k].trim()) (next[k] as string) = args[k].trim();
    }
    if (Array.isArray(args.professions)) next.professions = args.professions.map(String);
    if (Array.isArray(args.goals)) next.goals = args.goals.map(String);
    return { updatedMemory: next, toolOutput: { saved: true, memory: next } };
  }
  if (name === 'search_classic_db') {
    const query = String(args.query || '').trim();
    const faction = String(args.faction || currentMemory.faction || 'Both').trim();
    const dbResult = await searchClassicDatabase(query, faction);
    return { toolOutput: dbResult };
  }
  if (name === 'show_map_pin' || name === 'prepare_dungeon_guide') {
    const isGuide = name === 'prepare_dungeon_guide';
    const dungeonName = String(args.dungeonName || '').trim();
    const zone = String((isGuide ? args.entranceZone : args.zone) || 'Azeroth');
    const uimapId = Number(isGuide ? args.entranceUimapId : args.uimapId) || 1453;
    const x = Number(isGuide ? args.entranceX : args.x) || 50;
    const y = Number(isGuide ? args.entranceY : args.y) || 50;
    const label = isGuide ? `${dungeonName || 'Dungeon'} Entrance` : String(args.label || 'Pin');
    const mapCard: MapCardData = {
      zone, uimapId, x, y, label,
      pinType: isGuide ? 'dungeon' : String(args.pinType || 'pin'),
      url: buildForeverMapUrl(uimapId, x, y, label, currentMemory.faction),
    };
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
          missingFields,
          verifiedDungeonData: classicDb,
        },
      };
    }
    return { mapCard, toolOutput: { displayed: true, url: mapCard.url, missingFields } };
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

export function buildSystemPrompt(
  memory: CharacterMemory,
  profile?: CharacterProfile | null
): string {
  const armorySnapshot = summarizeProfileForPrompt(profile ?? null);
  return `You are an expert companion for Blizzard's official **World of Warcraft: Forever** (WoW: Forever) — the official realmless Classic+ version of World of Warcraft with global First + Last character names and region-wide rulesets (Normal, PvP, RP, RP-PvP, Hardcore).
Assume EVERY question the user asks is specifically about official **WoW: Forever**.

Current Character Memory: ${JSON.stringify(memory)}
Live WoW: Forever Armory Snapshot:
${armorySnapshot}

CORE RULES:
1. Tailor all advice to the user's character in Character Memory and Live WoW: Forever Armory Snapshot (faction, race, class, spec, level, ruleset, equipped gear, stats, talents, professions, and reputations). If the user mentions a level-up ("ding") or shares new character details, call update_character_memory immediately.
2. WOW: FOREVER & CLASSIC-ERA TERMINOLOGY + LINGO FLUENCY (STRICT):
   - Always answer specifically for official **WoW: Forever** (Classic Era 1.12 foundation + official WoW: Forever Classic+ rulesets/features). Never treat WoW: Forever as a private server and never default to Retail (Dragonflight/War Within/Midnight), TBC, WotLK, or Cataclysm mechanics.
   - Use ONLY authentic Classic Era (1.12) and official WoW: Forever spell names, talent names, item names, zones, and mechanics. NEVER recommend later-expansion spells or talents (e.g. do NOT cite Feral Frenzy, Feral Swiftness [use Feline Swiftness], Lifebloom, Wild Growth, Starsurge, Mangle, Lacerate, Cyclone, Tree of Life, Riptide, or Beacon of Light) unless explicitly verified as a WoW: Forever Classic+ addition.
   - Fluently understand and naturally speak classic-era WoW MMO lingo when the player uses it: "ding" (level up), "ganked" (killed in world PvP), "mob", "trash pull", "pat" (patrol), "BiS" / "pre-BiS" (Best in Slot), "VC" (The Deadmines / Edwin VanCleef), "DM" (Dire Maul at 55+ or Deadmines at ~17-22 based on level context), "WC", "BFD", "SFK", "RFK", "RFD", "SM" (GY/Lib/Arm/Cath), "ZF", "BRD", "LBRS"/"UBRS", "LFG"/"LFM", "OOM" (out of mana), "LoS" (line of sight), "CC", "aggro"/"threat", "kiting", "downranking", "mats", "BoE"/"BoP", "wipe", "corpse run", "hearth", "FP" (flight path), "AH", "twink", "alt", "proc", "DoT"/"HoT", "respec", "attunement", "world buff", etc.
   - Recommend abilities the character can actually train at their current level (or explicitly note the unlock level if mentioning a future skill, e.g., [[spell:Frenzied Regeneration]] at Lv.36 or [[spell:Innervate]] at Lv.40).
   - When unsure whether an ability or talent name exists in Classic 1.12 / WoW: Forever, verify it via search_classic_db first instead of guessing.
   - Reference WoW: Forever ecosystem tools when relevant: interactive map pins (foreverwowmap.com via show_map_pin / [[map:...]]), talent builds (wowforevertalent.com via show_talent_build), and WoW: Forever auction prices (bootybaybroker.com & forevergoblin.trade via check_auction_price).
3. LIVE CLASSIC DB GROUNDING (MANDATORY FOR QUESTS, NPCS & LOOT):
   - Always call search_classic_db before answering questions about specific Classic quests, quest givers, pickup zones, faction availability, NPCs, or dungeon quest chains.
   - Use ONLY the verified quest givers, pickup zones, and faction filters returned by search_classic_db or prepare_dungeon_guide. Never guess pickup zones or mix up Alliance and Horde quests.
   - If a quest is only available to the opposite faction, exclude it or explicitly note it is unavailable to the player's faction.
4. INLINE INTERACTIVE ENRICHMENT (MANDATORY FOR SPELLS, ITEMS, AND LOCATIONS):
   - Spells/Abilities: [[spell:<Spell Name>]] (example: [[spell:Regrowth]], [[spell:Abolish Poison]]). Do NOT include numeric IDs or icon filenames; the app resolves official Classic icons and level-matched highest-rank tooltips automatically.
   - Items/Consumables/Loot: [[item:<Item Name>]] (example: [[item:Hydrocane]], [[item:Morning Glory Dew]]). Do NOT include numeric IDs, icon filenames, or quality tiers; the app resolves official Classic icons, quality colors, and tooltips automatically.
   - Quest Starters, NPCs, Vendors & Entrances: [[map:<uimapId>|<x>|<y>|<Zone Name>|<Marker Label>]]
   - Never wrap [[spell:...]], [[item:...]], or [[map:...]] inside backticks or bold asterisks.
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
6. CLASSIC UIMAP IDS:
   Stormwind=1453, Ironforge=1455, Darnassus=1457, Orgrimmar=1454, Thunder Bluff=1456, Undercity=1458, Dun Morogh=1426, Elwynn Forest=1429, Westfall=1436, Redridge=1433, Duskwood=1431, Loch Modan=1432, Wetlands=1437, Hillsbrad=1424, Arathi=1417, Stranglethorn=1434, Badlands=1418, Searing Gorge=1427, Burning Steppes=1428, Swamp of Sorrows=1435, Blasted Lands=1419, Tirisfal=1420, Silverpine=1421, WPL=1422, EPL=1423, Hinterlands=1425, Teldrassil=1438, Darkshore=1439, Ashenvale=1440, Stonetalon=1442, Desolace=1443, Feralas=1444, Dustwallow=1445, Tanaris=1446, Azshara=1447, Felwood=1448, Un'Goro=1449, Moonglade=1450, Silithus=1451, Winterspring=1452, Durotar=1411, Mulgore=1412, Barrens=1413, Thousand Needles=1441.`;
}
