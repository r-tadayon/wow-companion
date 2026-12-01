# WoW Companion — Laptop Agent Handoff Report

## Latest User Feedback & Product Goal
1. **Quest & Lore Inaccuracy:** The companion frequently hallucinates or mixes up Classic WoW quest details—for example, claiming *Blueleaf Tubers* is picked up in Loch Modan instead of Ratchet (The Barrens).
2. **Missing or Incorrect Spell & Item Icons:** Inline spell and item pills occasionally render broken, missing, or mismatched icons.
3. **Core Architectural Goal:** Build strong enough grounding, tooling, and client-side resolution into the framework so lightweight models (such as `gemini-3.5-flash-lite`) produce accurate quest/item data and reliable icons without relying on memorization.

## Root-Cause Diagnosis
1. **Unverified LLM Recall for Quests & NPCs:** Without a live Classic WoW database lookup prior to answering, lightweight models conflate Alliance and Horde quests or guess pickup zones and quest givers.
2. **Guessed Icon Slugs & IDs:** Requiring `[[spell:<id>|<iconSlug>|<Name>]]` and `[[item:<id>|<iconSlug>|<Name>|<quality>]]` forces the LLM to guess exact Classic icon filenames, causing broken or wrong icons.

## Recommended Technical Fix

### 1. Live Classic DB Grounding (`src/wowdb.ts` + `src/tools.ts`)
- **Check/Complete `src/wowdb.ts`:** Implement `searchClassicDatabase(query, faction)` and `resolveClassicEntity(type, name)` using Wowhead Classic endpoints (`https://nether.wowhead.com/classic/search/suggestions-template?q=...`, `https://www.wowhead.com/classic/search?q=...`, and `https://nether.wowhead.com/classic/tooltip/<type>/<id>`), cached locally in `AsyncStorage` (`wow_classic_entity_cache_v1`).
- **Update `src/tools.ts`:**
  - Add a `search_classic_db` tool declaration so the model queries verified Classic quests (filtered by `Alliance` / `Horde` / `Both`), NPCs, items, and quest-giver tooltips before writing quest or dungeon guides.
  - Upgrade `prepare_dungeon_guide` to fetch faction-filtered dungeon quests and tooltips for `dungeonName` and return them in `toolOutput` alongside `missingFields` from `CharacterMemory`.

### 2. Name-Only Inline Entity Tags (`src/markdown.tsx` & `src/components.tsx`)
- **Simplify Prompt Contract (`src/tools.ts`):** Instruct the model to emit name-only tags (`[[spell:Regrowth]]` and `[[item:Hydrocane]]`) instead of guessing numeric IDs or icon filenames, while keeping backward compatibility in `src/markdown.tsx` for pipe-delimited tags.
- **Auto-Resolve Icons & Quality (`src/markdown.tsx`):** Build a stateful `<EntityPill type="spell" | "item" name="..." />` component that calls `resolveClassicEntity(type, name)` on mount, renders `https://wow.zamimg.com/images/wow/icons/medium/<icon>.jpg`, applies verified item quality colors (`common`, `uncommon`, `rare`, `epic`, `legendary`), and passes the resolved `EntityRef` (with numeric `id`) to `EntityTooltipModal`.

### 3. Multi-Device & Build Guardrails
- Keep all UI/layout cross-platform for Android and iOS (`useWindowDimensions()`, `Platform.select`, `SafeAreaView`).
- Verify `npx tsc --noEmit` passes with zero errors before pushing commits.
