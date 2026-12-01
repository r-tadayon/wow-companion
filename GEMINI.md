# WoW: Forever Companion (`wow-companion`)

Cross-platform React Native + Expo (TypeScript) mobile companion app for Blizzard's official **World of Warcraft: Forever** (`WoW: Forever`, realmless Classic+ with rulesets and First + Last character names), targeting both Android and iOS.

## Repository Map
- `App.tsx`: Main chat screen, onboarding flow, upper-left character avatar header, automatic Armory startup/session sync, model/effort selectors, and modal state.
- `src/types.ts`: Shared TypeScript interfaces (`CharacterMemory`, `CharacterProfile`, `EquippedItem`, `EntityRef`, `MapCardData`, `ChatMessage`).
- `src/armory.ts`: WoW: Forever Armory sync client, `AsyncStorage` profile caching, staleness checks, `CharacterMemory` auto-sync, and prompt snapshot formatter.
- `src/characterSheet.tsx`: In-game-style tabbed Character Sheet modal (Paper-doll Gear & Stats with tappable item tooltips, Talents, Skills/Professions, Reputation).
- `src/auth.ts`: Google AI Studio API key storage (`expo-secure-store` + `AsyncStorage` fallback) and live model discovery.
- `src/llm.ts`: Gemini `generateContent` loop with function calling, thinking effort controls, and entity icon prefetching.
- `src/tools.ts`: WoW: Forever system prompt (with Classic-era MMO lingo fluency), character memory, `search_classic_db`, `foreverwowmap.com` URL builder, dungeon guide tool, talent card tool, and auction card tool.
- `src/markdown.tsx`: Custom Markdown renderer with stateful `<EntityPill>` for name-only `[[spell:...]]`, `[[item:...]]`, and `[[map:...]]` pills.
- `src/components.tsx`: Inline `WebView` map cards, full-screen map modal, `EntityTooltipCard` / `EntityTooltipModal` (level-aware spell ranks + enchantments), model picker, and settings/armory editor.
- `src/styles.ts`: Cross-platform StyleSheet and dynamic WebView CSS cleanup script.
- `src/wowdb.ts`: Live Classic WoW database quest grounding, entity icon/ID resolver, and level-aware spell rank resolver.
- `cloudflare-worker/`: Zero-dependency Cloudflare Worker proxy for Blizzard's official `profile-forever-{region}` Armory API.

## Active Handoff Priorities
@c:\Projects\wow-companion\HANDOFF.md
