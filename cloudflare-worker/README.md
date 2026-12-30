# WoW: Forever Armory Proxy (Cloudflare Worker)

Lightweight serverless proxy that securely holds your Battle.net API credentials and fetches official **World of Warcraft: Forever** character profiles (`profile-forever-{region}`) for the mobile companion app.

## 1. Create a Free Battle.net Developer Client
1. Sign into [develop.battle.net](https://develop.battle.net/) and open **API Access**.
2. Click **Create Client** and copy your **Client ID** and **Client Secret**.

## 2. Deploy to Cloudflare Workers (Free Tier)
```bash
cd cloudflare-worker
npx wrangler login
npx wrangler secret put BNET_CLIENT_ID
npx wrangler secret put BNET_CLIENT_SECRET
npx wrangler deploy
```

*(Optional)* If you want to restrict your proxy to only your app:
```bash
npx wrangler secret put PROXY_API_KEY
```

## 3. Connect Once in the App Config (Developer Step)
1. Copy the deployed Worker URL printed by `wrangler deploy` (e.g. `https://wow-forever-armory-proxy.<your-subdomain>.workers.dev`).
2. Paste it into `DEFAULT_ARMORY_PROXY_URL` in `src/armory.ts` (or set `EXPO_PUBLIC_ARMORY_PROXY_URL` in `.env`).
3. End users never see a proxy URL or API key—they simply enter their **Character Name (First Last)**, **Region**, and **Ruleset** in Settings.

## Notes on Blizzard's WoW: Forever API & Security
- WoW: Forever is realmless; characters are looked up globally per region by `firstname-surname`.
- Characters appear in Blizzard's Armory starting at **Level 10** and update **after logging out** (~20–40 min refresh window).
- Responses are cached at Cloudflare's edge for 10 minutes with a 90-second cooldown on forced refreshes (`&refresh=1`) and per-IP rate limiting to protect Battle.net API quotas.
- Also provides a stateless, strictly whitelisted `/oauth/openrouter/callback` HTTPS-to-app redirect bounce for OpenRouter PKCE mobile sign-in (the PKCE `code_verifier` and resulting OpenRouter key never leave the user's phone).
