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

## 3. Connect in the WoW: Forever Companion App
1. Open **Settings** in the mobile app.
2. Under **WoW: Forever Armory Sync**, paste your deployed Worker URL (e.g. `https://wow-forever-armory-proxy.<your-subdomain>.workers.dev`).
3. Enter your **Character Name** (`First Last`), choose your **Region** and **Ruleset**, and tap **Sync Character Now**.

## Notes on Blizzard's WoW: Forever API
- WoW: Forever is realmless; characters are looked up globally per region by `firstname-surname`.
- Characters appear in Blizzard's Armory starting at **Level 10** and update **after logging out** (~20–40 min refresh window).
- Responses are cached at Cloudflare's edge for 10 minutes (pass `&refresh=1` or tap **↻ Refresh** in the app's Character Sheet to bypass cache).
