import {
  fetchClassTalentLayout,
  maxTalentPointsForLevel,
  mergePlannedTalentTrees,
  summarizeProfileForPrompt,
} from './armory';
import { searchAuctionPrices } from './auction';
import {
  AuctionCardData,
  CharacterMemory,
  CharacterProfile,
  EquippedItem,
  GearLoadoutCardData,
  MapCardData,
  TalentCardData,
} from './types';
import { resolveClassicEntity, searchClassicDatabase } from './wowdb';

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
          'Query LIVE WoW: Forever Auction House prices (lowest buyout, market value, median, quantity available) filtered to the player\'s exact region, ruleset, and faction, and attach an interactive AH price card. ALWAYS call this before citing any Auction House prices, Waylaid Crates, mats, or BoE costs (for merchant faction crates, search "Waylaid Crate").',
        parameters: {
          type: 'OBJECT',
          properties: {
            itemName: {
              type: 'STRING',
              description: 'Item name or search query (e.g. "Waylaid Crate", "Heavy Leather", "Mageweave Cloth").',
            },
            summary: { type: 'STRING' },
          },
          required: ['itemName'],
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
    let baseTrees = await fetchClassTalentLayout(charClass);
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

    const talentCard: TalentCardData = {
      charClass,
      title: String(args.title || `Lv.${targetLevel} WoW: Forever Build`),
      split: computedSplit,
      notes: String(args.notes || ''),
      url: `https://wowforevertalent.com/${charClass.toLowerCase().replace(/[^a-z]/g, '')}`,
      mode,
      trees,
    };
    return {
      talentCard,
      toolOutput: {
        displayed: true,
        mode,
        currentLevel,
        targetLevel,
        maxPointsForTargetLevel: maxTalentPointsForLevel(targetLevel),
        currentSpentPoints: mergedInfo?.currentSpentPoints ?? 0,
        pointsAdded: mergedInfo?.pointsAdded ?? 0,
        totalPlannedPoints: mergedInfo?.totalPlannedPoints ?? 0,
        verifiedFinalSplit: computedSplit,
        verifiedCurrentTalents: mergedInfo?.verifiedCurrentTalents ?? [],
        verifiedPlannedAdditions: mergedInfo?.verifiedPlannedAdditions ?? [],
        clampedOverflow: mergedInfo?.clampedOverflow ?? false,
        instruction:
          'Your written reply MUST strictly match verifiedCurrentTalents, verifiedPlannedAdditions, pointsAdded, and verifiedFinalSplit above. Do not invent other baseline talents or point counts.',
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
        const quality = String(resolved?.quality || entry?.quality || 'rare').toLowerCase();
        const iconSlug = resolved?.icon || 'inv_misc_questionmark';
        const item: EquippedItem = {
          slotType: slot.type,
          slotName: slot.label,
          itemId: Number(resolved?.id || 0),
          name: resolved?.name || itemName,
          quality,
          iconUrl: `https://wow.zamimg.com/images/wow/icons/medium/${iconSlug}.jpg`,
          source: source || 'Recommended Upgrade',
          isPlanned: true,
        };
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
      },
    };
  }
  if (name === 'check_auction_price') {
    const itemName = String(args.itemName || 'Item').trim();
    const region = characterProfile?.region || currentMemory.region || 'US';
    const ruleset = characterProfile?.ruleset || currentMemory.ruleset || 'PvP';
    const faction = characterProfile?.faction || currentMemory.faction || 'Alliance';

    const ahData = await searchAuctionPrices(itemName, {
      region,
      ruleset,
      faction,
      limit: 6,
    });

    const auctionCard: AuctionCardData = {
      itemName,
      summary:
        String(args.summary || '').trim() ||
        (ahData.items.length > 0
          ? `Live ${ahData.region} ${ahData.ruleset} ${ahData.faction} lowest buyout prices (tap any item for full breakdown).`
          : `No active listings found for "${itemName}" on ${region} ${ruleset} ${faction}.`),
      region: ahData.region,
      ruleset: ahData.ruleset,
      faction: ahData.faction,
      items: ahData.items,
      url: `https://bootybaybroker.com/?search=${encodeURIComponent(itemName)}`,
      altUrl: `https://forevergoblin.trade/?search=${encodeURIComponent(itemName)}`,
    };
    return {
      auctionCard,
      toolOutput: {
        displayed: true,
        region: ahData.region,
        ruleset: ahData.ruleset,
        faction: ahData.faction,
        attribution: ahData.attribution,
        verifiedAuctionItems: ahData.items.map((it) => ({
          name: it.name,
          lowestBuyout: it.minBuyoutFormatted,
          marketValue: it.marketFormatted,
          median: it.medianFormatted,
          quantityAvailable: it.quantity,
          listings: it.auctionsCount,
        })),
        instruction:
          'List ONLY the exact verified item names and exact lowestBuyout prices from verifiedAuctionItems above. Format clickable auction items inline as [[ah:<Exact Item Name>]] (no icon). Never guess prices or wrap "Auction House" in [[item:...]].',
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
4. INTERACTIVE VISUAL CARDS, LIVE AH PRICES & PLANNERS (PROACTIVELY ATTACH IN CHAT):
   - **Talent Planning / Spec Previews (show_talent_build):** Whenever the user asks how to spend remaining talent points, plan a build for a target level, or explore a different spec/PvP build, ALWAYS call show_talent_build with targetLevel and accurate WoW: Forever allocations ([{ name, rank, tree }]).
     - Talent Point Math (STRICT): Total talent points at level L is ALWAYS (L - 9). For example: Lv.35 = 26 points; Lv.39 = 30 points (only +4 points above Lv.35!); Lv.60 = 51 points.
     - Use mode="plan" when building on top of the player's current synced talents: NEVER invent or misstate their current talents—copy their EXACT Current Allocated Talents from the Live Armory Snapshot, and add ONLY up to (targetLevel - currentLevel) new points.
     - Use mode="respec" when proposing a fresh build or switching specs (e.g., PvP Feral respec).
     - After calling show_talent_build, your written reply MUST match verifiedCurrentTalents, verifiedPlannedAdditions, pointsAdded, and verifiedFinalSplit from toolOutput verbatim!
   - **Live Auction House Prices & Crates (check_auction_price):** Whenever the user asks about Auction House prices, gold-making mats, or merchant faction rep crates (search "Waylaid Crate"!), ALWAYS call check_auction_price first. List specific verified item names with their exact lowest buyout prices from verifiedAuctionItems for the player's region, ruleset, and faction—never invent price ranges!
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
6. CLASSIC UIMAP IDS:
   Stormwind=1453, Ironforge=1455, Darnassus=1457, Orgrimmar=1454, Thunder Bluff=1456, Undercity=1458, Dun Morogh=1426, Elwynn Forest=1429, Westfall=1436, Redridge=1433, Duskwood=1431, Loch Modan=1432, Wetlands=1437, Hillsbrad=1424, Arathi=1417, Stranglethorn=1434, Badlands=1418, Searing Gorge=1427, Burning Steppes=1428, Swamp of Sorrows=1435, Blasted Lands=1419, Tirisfal=1420, Silverpine=1421, WPL=1422, EPL=1423, Hinterlands=1425, Teldrassil=1438, Darkshore=1439, Ashenvale=1440, Stonetalon=1442, Desolace=1443, Feralas=1444, Dustwallow=1445, Tanaris=1446, Azshara=1447, Felwood=1448, Un'Goro=1449, Moonglade=1450, Silithus=1451, Winterspring=1452, Durotar=1411, Mulgore=1412, Barrens=1413, Thousand Needles=1441.`;
}
