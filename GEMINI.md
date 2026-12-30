# WoW: Forever Companion (`wow-companion`)

Cross-platform React Native + Expo (TypeScript) mobile companion app for Blizzard's official **World of Warcraft: Forever** (`WoW: Forever`, realmless Classic+ with rulesets and First + Last character names), targeting both Android and iOS.

## Repository Map
- `App.tsx`: Main chat screen, onboarding flow, upper-left character avatar header, automatic Armory startup/session sync, model/effort selectors, and modal state.
- `src/types.ts`: Shared TypeScript interfaces (`CharacterMemory`, `CharacterProfile`, `EquippedItem`, `EntityRef`, `MapCardData`, `ChatMessage`).
- `src/armory.ts`: WoW: Forever Armory sync client, `AsyncStorage` profile caching, staleness checks, `CharacterMemory` auto-sync, and prompt snapshot formatter.
- `src/characterSheet.tsx`: In-game-style tabbed Character Sheet modal (Paper-doll Gear & Stats with tappable item tooltips, Talents, Skills/Professions, Reputation).
- `src/auth.ts`: OpenRouter 1-tap OAuth PKCE sign-in (`expo-secure-store` + `AsyncStorage` fallback) and live free/credits model discovery.
- `src/llm.ts`: OpenRouter Chat Completions loop with function calling, unified reasoning effort controls, quick acknowledgements, and entity icon prefetching.
- `src/talentCalc.ts` / `src/talentCalculator.tsx`: Interactive WoW: Forever talent calculator with strict tier/prerequisite validation, `wowforevertalent.com` share URL codec, and two-way chat iteration.
- `src/updateCheck.ts`: Lightweight GitHub Releases update checker for sideloaded Android APK users.
- `cloudflare-worker/`: Zero-dependency Cloudflare Worker proxy for Blizzard's official `profile-forever-{region}` Armory API and stateless OpenRouter OAuth PKCE callback bounce.
