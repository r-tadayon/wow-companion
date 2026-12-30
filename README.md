# WoW: Forever Companion

An unofficial mobile companion app for Blizzard's **World of Warcraft: Forever** (`WoW: Forever`, Classic+ realmless rulesets), built with Expo / React Native.

**[Download & Setup Guide (GitHub Pages)](https://r-tadayon.github.io/wow-companion)** • **[Latest Android APK Release](https://github.com/r-tadayon/wow-companion/releases/latest)** • **[Report a Bug](https://github.com/r-tadayon/wow-companion/issues/new/choose)**

---

## What It Does

- **Live WoW: Forever Armory & Character Sheet** — Enter your **First + Last character name**, **Region**, and **Ruleset** (`Normal`, `PvP`, `RP`, `RP-PvP`, `Hardcore`) to view your character render, equipped gear paper-doll with tappable tooltips, combat stats, talents, professions, and reputations.
- **Full Interactive Talent Calculator** — Preloads your character's current talents (or lets you theorycraft any of the 9 classes). Enforces strict WoW tier and prerequisite rules on both adding and removing points, shows live required level, copies/shares exact `wowforevertalent.com` URLs, and sends builds straight into chat for two-way iteration with the AI companion.
- **Grounded WoW: Forever AI Companion** — Understands Classic-era MMO lingo (`ding`, `VC`, `BiS`, `LFG`, `ganked`, `trash pull`) and grounds answers in live WoW: Forever data instead of guessing:
  - **Live Maps & Waypoints:** Interactive `foreverwowmap.com` map cards, `/way` sharing, a visual **Current Location** picker, verified client flight paths, 15,000+ live NPC spawns, and phase/event availability checks.
  - **Live Auction House & Arbitrage Engine:** Real-time region/ruleset/faction prices from Umbral Market / BootyBayBroker, inline price popovers, and deterministic multi-item bundle/crafting profit math.
  - **Dungeons, Quests & Gear Loadouts:** Verified WoW: Forever dungeon level ranges/entrances, quest givers, spell/item icon tooltips (scaled to your character's level), and visual BiS upgrade paper-dolls.
- **Zero-Paste 1-Tap Sign-In (Works Free)** — Uses **OpenRouter OAuth (PKCE)** so you can sign in with your Google or Discord account in one tap—no API keys to copy or paste. Works out of the box at **\$0 balance** via `Free Auto (openrouter/free)`, or with optional OpenRouter credits for faster/deeper models.

---

## Download & Install (Android APK)

> Currently distributed as a standalone Android `.apk` via GitHub Releases (no Google Play Store listing yet).

1. On your Android phone, open the **[Latest Release](https://github.com/r-tadayon/wow-companion/releases/latest)** and tap the `.apk` file to download it.
2. Open the downloaded `.apk`. If prompted, allow your browser/Files app to **Install unknown apps**.
   - *Note:* Because the app is installed outside the Play Store, Google Play Protect may display an "Unrecognized developer" notice—you can verify the download against the SHA-256 checksum listed on the release page and tap **Install anyway**.
3. Launch **WoW: Forever Companion**.

---

## First-Time Setup (2 Minutes)

### 1. Sign In (Free, 1-Tap)
1. Tap **Sign in with OpenRouter** on the welcome screen.
2. Sign in with **Google** or **Discord** (or create a free OpenRouter account) and tap **Authorize**.
3. You'll be returned automatically to the app with **Free Auto (`openrouter/free`)** selected—no credit card or API key pasting required.
   - *Optional:* If you want faster or stronger models (such as Gemini Flash/Pro or Claude Sonnet), you can add credits in your OpenRouter account and switch models anytime from the model picker at the bottom of the chat screen.

### 2. Sync Your WoW: Forever Character
1. Tap **Settings** in the upper-right corner.
2. Enter your full **Character Name (`First Last`)**, **Region** (`US`, `EU`, `KR`, `TW`), and **Ruleset**.
3. Tap **Save & Sync Character**.
   - *Blizzard Armory note:* Characters appear in Blizzard's WoW: Forever Armory once they reach **Level 10** and log out (~20–40 min refresh window).

---

## Privacy & Security

- **Your AI session stays on your phone:** OpenRouter OAuth uses PKCE—the `code_verifier` never leaves your device, and your resulting session key is stored encrypted in Android Keystore (`expo-secure-store`). Chat messages go directly from your phone to OpenRouter.
- **Armory proxy only fetches public game data:** Our lightweight [Cloudflare Worker](cloudflare-worker/README.md) holds only the Battle.net Developer API client credentials needed to fetch public WoW: Forever Armory profiles and talent tree layouts. It never sees your OpenRouter key or chat history.
- **Open source:** Inspect every line of code right here in this repository.

---

## Developing & Building From Source

### Prerequisites
- Node.js 20+
- An Expo account (free) for cloud APK builds via EAS, or Expo Go for local dev

### Run Locally
```bash
npm install
npx expo start
```

### Build a Standalone Android APK (Cloud Build via EAS)
```bash
npx eas-cli@latest login
npx eas-cli@latest build --platform android --profile release-apk
```

### Ship Instant Over-The-Air JS/UI Updates (No New APK Required)
```bash
npx eas-cli@latest update --channel production --message "Describe your update"
```

### Self-Hosting the Armory Worker (Optional)
See [cloudflare-worker/README.md](cloudflare-worker/README.md) for instructions on deploying your own Battle.net Armory proxy on Cloudflare Workers Free Tier and pointing `EXPO_PUBLIC_ARMORY_PROXY_URL` to it.

---

## Attribution & Legal Disclaimer

**WoW: Forever Companion** is an unofficial, free, non-commercial fan project and is **not** affiliated with, endorsed, sponsored, or specifically approved by Blizzard Entertainment, Inc. World of Warcraft, Warcraft, Battle.net, and related trademarks are the property of Blizzard Entertainment, Inc.

Community game data, maps, talent definitions, and Auction House prices are made possible by:
- [foreverwowmap.com](https://foreverwowmap.com/) — Interactive WoW: Forever maps & coordinate data
- [wowforevertalent.com](https://wowforevertalent.com/) — WoW: Forever talent layouts & shareable build links
- [Umbral Market](https://umbralmarket.com/forever) & [BootyBayBroker](https://bootybaybroker.com/) — Live WoW: Forever Auction House snapshots
- [Wowhead](https://www.wowhead.com/classic) — Item, spell, and quest tooltips & icons

---

## License

Licensed under the **MIT License** — see [LICENSE](LICENSE) for details. Copyright © 2026 Ramin Tadayon.
