# WoW Forever Companion (`wow-companion`)

Cross-platform React Native + Expo (TypeScript) mobile companion app for WoW Forever (Classic+), targeting both Android and iOS.

## Repository Map
- `App.tsx`: Main chat screen, onboarding flow, model/effort selectors, and modal state.
- `src/types.ts`: Shared TypeScript interfaces (`CharacterMemory`, `EntityRef`, `MapCardData`, `ChatMessage`).
- `src/auth.ts`: Google AI Studio API key storage (`expo-secure-store` + `AsyncStorage` fallback) and live model discovery.
- `src/llm.ts`: Gemini `generateContent` loop with function calling and thinking effort controls.
- `src/tools.ts`: Character memory, `foreverwowmap.com` URL builder, dungeon guide tool, talent card tool, and auction card tool.
- `src/markdown.tsx`: Custom Markdown renderer for inline `[[spell:...]]`, `[[item:...]]`, and `[[map:...]]` pills.
- `src/components.tsx`: Inline `WebView` map cards, full-screen map modal, `EntityTooltipModal`, model picker, and settings editor.
- `src/styles.ts`: Cross-platform StyleSheet and dynamic WebView CSS cleanup script.
- `src/wowdb.ts`: Classic WoW database lookup and entity icon/ID resolver.

## Active Handoff Priorities
@./HANDOFF.md
