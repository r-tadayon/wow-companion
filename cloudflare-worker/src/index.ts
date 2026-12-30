interface Env {
  BNET_CLIENT_ID: string;
  BNET_CLIENT_SECRET: string;
  PROXY_API_KEY?: string;
  CACHE_TTL_SECONDS?: string;
}

const VALID_REGIONS = new Set(['us', 'eu', 'kr', 'tw']);
const VALID_CLASSES = new Set([
  'druid',
  'hunter',
  'mage',
  'paladin',
  'priest',
  'rogue',
  'shaman',
  'warlock',
  'warrior',
]);

// Lightweight per-isolate sliding-window rate limiter to protect Battle.net & Worker quotas
const IP_RATE_WINDOW_MS = 60_000;
const IP_RATE_MAX_REQ = 45;
const REFRESH_COOLDOWN_MS = 90_000;
const ipHits = new Map<string, { count: number; windowStart: number }>();

function checkIpRateLimit(request: Request): boolean {
  const ip =
    request.headers.get('CF-Connecting-IP') ||
    request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ||
    'unknown';
  const now = Date.now();
  const entry = ipHits.get(ip);
  if (!entry || now - entry.windowStart >= IP_RATE_WINDOW_MS) {
    if (ipHits.size > 2000) ipHits.clear();
    ipHits.set(ip, { count: 1, windowStart: now });
    return true;
  }
  entry.count += 1;
  return entry.count <= IP_RATE_MAX_REQ;
}

function resolveAllowedOAuthRedirect(rawTarget: string | null): string | null {
  if (!rawTarget) return 'wow-companion://oauth-callback';
  const trimmed = rawTarget.trim();
  if (/^wow-companion:\/\/[a-zA-Z0-9._/-]*$/.test(trimmed)) {
    return trimmed;
  }
  if (/^exp:\/\/[0-9a-zA-Z.:_-]+(?:\/--\/[a-zA-Z0-9._/-]*)?$/.test(trimmed)) {
    return trimmed;
  }
  return null;
}

const REGION_LOCALES: Record<string, string> = {
  us: 'en_US',
  eu: 'en_GB',
  kr: 'ko_KR',
  tw: 'zh_TW',
};

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Proxy-Key',
};

let cachedToken: { token: string; expiresAt: number } | null = null;

function jsonResponse(body: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

async function getBattleNetToken(env: Env): Promise<string> {
  if (cachedToken && Date.now() < cachedToken.expiresAt - 300_000) {
    return cachedToken.token;
  }

  if (!env.BNET_CLIENT_ID || !env.BNET_CLIENT_SECRET) {
    throw new Error('Missing BNET_CLIENT_ID or BNET_CLIENT_SECRET worker secrets.');
  }

  const credentials = btoa(`${env.BNET_CLIENT_ID}:${env.BNET_CLIENT_SECRET}`);
  const res = await fetch('https://oauth.battle.net/token', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${credentials}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Battle.net OAuth failed (${res.status}): ${errText.slice(0, 180)}`);
  }

  const data = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!data.access_token) {
    throw new Error('Battle.net OAuth returned no access_token.');
  }

  cachedToken = {
    token: data.access_token,
    expiresAt: Date.now() + Number(data.expires_in || 86400) * 1000,
  };
  return cachedToken.token;
}

async function fetchBnetJson(url: string, token: string): Promise<{ status: number; data: any | null }> {
  try {
    const res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      },
    });
    if (!res.ok) return { status: res.status, data: null };
    return { status: res.status, data: await res.json() };
  } catch {
    return { status: 0, data: null };
  }
}

function normalizeSlug(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s'-]/g, '')
    .replace(/'/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

function normKey(name: string): string {
  return name.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

function readStatNumber(val: any): number | undefined {
  if (typeof val === 'number' && Number.isFinite(val)) return Math.round(val);
  if (val && typeof val === 'object') {
    if (typeof val.effective === 'number') return Math.round(val.effective);
    if (typeof val.value === 'number') return Math.round(val.value);
    if (typeof val.rating_bonus === 'number') return Math.round(val.rating_bonus);
  }
  return undefined;
}

function readPctNumber(val: any): number | undefined {
  if (typeof val === 'number' && Number.isFinite(val)) return Math.round(val * 100) / 100;
  if (val && typeof val === 'object' && typeof val.value === 'number') {
    return Math.round(val.value * 100) / 100;
  }
  return undefined;
}

function parseMedia(media: any): { avatarUrl?: string; insetUrl?: string; mainRenderUrl?: string } {
  if (!media || typeof media !== 'object') return {};
  const assets: any[] = Array.isArray(media.assets) ? media.assets : [];
  const findAsset = (key: string) =>
    assets.find((a) => String(a?.key || '').toLowerCase() === key)?.value;

  return {
    avatarUrl: findAsset('avatar') || media.avatar_url || undefined,
    insetUrl: findAsset('inset') || media.bust_url || undefined,
    mainRenderUrl: findAsset('main-raw') || findAsset('main') || media.render_url || undefined,
  };
}

function parseStats(stats: any) {
  if (!stats || typeof stats !== 'object') return undefined;
  return {
    health: readStatNumber(stats.health),
    power: readStatNumber(stats.power),
    powerType: typeof stats.power_type?.name === 'string' ? stats.power_type.name : undefined,
    strength: readStatNumber(stats.strength),
    agility: readStatNumber(stats.agility),
    intellect: readStatNumber(stats.intellect),
    stamina: readStatNumber(stats.stamina),
    spirit: readStatNumber(stats.spirit),
    armor: readStatNumber(stats.armor),
    attackPower: readStatNumber(stats.attack_power),
    spellPower: readStatNumber(stats.spell_power),
    meleeCrit: readPctNumber(stats.melee_crit),
    spellCrit: readPctNumber(stats.spell_crit),
    dodge: readPctNumber(stats.dodge),
    parry: readPctNumber(stats.parry),
    block: readPctNumber(stats.block),
  };
}

function extractItemTooltipLines(item: any): string[] {
  const lines: string[] = [];

  const ilvl = Number(item?.level?.value ?? item?.level ?? 0);
  if (ilvl > 0) {
    lines.push(item?.level?.display_string || `Item Level ${ilvl}`);
  }
  if (item?.binding?.name) {
    lines.push(String(item.binding.name));
  }
  if (item?.unique_equipped) {
    lines.push(String(item.unique_equipped));
  }

  const invType = String(item?.inventory_type?.name || item?.slot?.name || '').trim();
  const subClass = String(item?.item_subclass?.name || '').trim();
  if (invType && subClass && subClass.toLowerCase() !== invType.toLowerCase() && subClass.toLowerCase() !== 'miscellaneous') {
    lines.push(`${invType}  •  ${subClass}`);
  } else if (invType) {
    lines.push(invType);
  }

  if (item?.weapon) {
    const dmg = item.weapon?.damage?.display_string;
    const spd = item.weapon?.attack_speed?.display_string;
    const dps = item.weapon?.dps?.display_string;
    if (dmg && spd) lines.push(`${dmg}   ${spd}`);
    else if (dmg) lines.push(String(dmg));
    if (dps) lines.push(String(dps));
  }

  if (item?.armor?.display?.display_string) {
    lines.push(String(item.armor.display.display_string));
  } else if (typeof item?.armor?.value === 'number' && item.armor.value > 0) {
    lines.push(`${item.armor.value} Armor`);
  }

  if (Array.isArray(item?.stats)) {
    for (const st of item.stats) {
      const s = String(st?.display?.display_string || '').trim();
      if (s) lines.push(s);
    }
  }

  if (Array.isArray(item?.resistances)) {
    for (const res of item.resistances) {
      const s = String(res?.display?.display_string || '').trim();
      if (s) lines.push(s);
    }
  }

  if (item?.durability?.display_string) {
    lines.push(String(item.durability.display_string));
  }

  if (item?.requirements?.playable_classes?.display_string) {
    lines.push(String(item.requirements.playable_classes.display_string));
  }
  if (item?.requirements?.level?.display_string) {
    lines.push(String(item.requirements.level.display_string));
  }

  if (Array.isArray(item?.spells)) {
    for (const sp of item.spells) {
      const desc = String(sp?.description || '').trim();
      if (desc) lines.push(desc);
    }
  }

  if (item?.set?.display_string) {
    lines.push(String(item.set.display_string));
    if (Array.isArray(item.set.effects)) {
      for (const eff of item.set.effects) {
        const s = String(eff?.display_string || '').trim();
        if (s) lines.push(s);
      }
    }
  }

  if (typeof item?.description === 'string' && item.description.trim()) {
    lines.push(`"${item.description.trim()}"`);
  }

  return lines;
}

function unwrapAstroProp(v: any): any {
  if (!Array.isArray(v)) return v;
  if (v[0] === 0) {
    if (v[1] && typeof v[1] === 'object' && !Array.isArray(v[1])) {
      const out: Record<string, any> = {};
      for (const [k, val] of Object.entries(v[1])) {
        out[k] = unwrapAstroProp(val);
      }
      return out;
    }
    return v[1];
  }
  if (v[0] === 1 && Array.isArray(v[1])) {
    return v[1].map(unwrapAstroProp);
  }
  return v[1];
}

type ForeverTreeTemplate = {
  name: string;
  icon: string;
  iconUrl: string;
  backgroundUrl?: string;
  talents: {
    nodeKey: string;
    name: string;
    row: number;
    col: number;
    maxRank: number;
    icon: string;
    iconUrl: string;
    prerequisite?: string;
    ranks: { rank: number; text: string }[];
  }[];
};

type ForeverClassLayout = {
  version: string;
  trees: ForeverTreeTemplate[];
};

async function fetchForeverClassTalentLayout(
  charClass: string,
  ctx: ExecutionContext
): Promise<ForeverClassLayout | null> {
  const slug = charClass.trim().toLowerCase().replace(/[^a-z]/g, '');
  if (!slug) return null;

  const cacheUrl = `https://wowforevertalent.com/__edge_cache/layout/v4/${slug}`;
  const cacheReq = new Request(cacheUrl, { method: 'GET' });
  const edgeCache = caches.default;

  try {
    const cached = await edgeCache.match(cacheReq);
    if (cached) {
      return (await cached.json()) as ForeverClassLayout;
    }
  } catch {}

  try {
    const res = await fetch(`https://wowforevertalent.com/${slug}`, {
      headers: { 'User-Agent': 'WowForeverCompanion/1.0' },
    });
    if (!res.ok) return null;
    const html = await res.text();
    const m = html.match(/props="([^"]*gameClass[^"]*trees[^"]*)"/);
    if (!m) return null;

    const decoded = m[1]
      .replace(/&quot;/g, '"')
      .replace(/&amp;/g, '&')
      .replace(/&#39;/g, "'")
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>');
    const unwrapped = unwrapAstroProp([0, JSON.parse(decoded)]);
    const version = typeof unwrapped?.version === 'string' && unwrapped.version.trim()
      ? unwrapped.version.trim()
      : 'beta-20261125-388d9054';
    const rawTrees: any[] = unwrapped?.viewClass?.trees || unwrapped?.gameClass?.trees || [];
    if (!Array.isArray(rawTrees) || rawTrees.length === 0) return null;

    const trees: ForeverTreeTemplate[] = rawTrees.map((tr) => {
      const treeIcon = String(tr?.icon || 'inv_misc_questionmark').toLowerCase();
      const bgId = tr?.background !== undefined && tr?.background !== null ? String(tr.background).trim() : '';
      return {
        name: String(tr?.name || 'Tree'),
        icon: treeIcon,
        iconUrl: `https://wowforevertalent.com/assets/icons/${treeIcon}.jpg`,
        backgroundUrl: bgId ? `https://wowforevertalent.com/assets/bg/${bgId}.jpg` : undefined,
        talents: Array.isArray(tr?.talents)
          ? tr.talents.map((t: any) => {
              const iconSlug = String(t?.icon || 'inv_misc_questionmark').toLowerCase();
              return {
                nodeKey: String(t?.id || `${t?.row || 1}-${t?.col || 1}`),
                name: String(t?.name || ''),
                row: Number(t?.row || 1),
                col: Number(t?.col || 1),
                maxRank: Number(t?.maxRank || 1),
                icon: iconSlug,
                iconUrl: `https://wowforevertalent.com/assets/icons/${iconSlug}.jpg`,
                prerequisite: typeof t?.prerequisite === 'string' && t.prerequisite.trim() ? t.prerequisite.trim() : undefined,
                ranks: Array.isArray(t?.ranks)
                  ? t.ranks.map((r: any) => ({
                      rank: Number(r?.rank || 1),
                      text: String(r?.text || ''),
                    }))
                  : [],
              };
            })
          : [],
      };
    });

    const result: ForeverClassLayout = { version, trees };
    const cacheResp = new Response(JSON.stringify(result), {
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'public, max-age=86400',
      },
    });
    ctx.waitUntil(edgeCache.put(cacheReq, cacheResp));
    return result;
  } catch {
    return null;
  }
}

function parseTalents(specs: any, layoutTrees: ForeverTreeTemplate[] | null): {
  inferredSpec?: string;
  talentSplit?: string;
  talentTrees: {
    name: string;
    icon?: string;
    iconUrl?: string;
    backgroundUrl?: string;
    points: number;
    talents: {
      id: number;
      nodeKey?: string;
      name: string;
      rank: number;
      maxRank?: number;
      row?: number;
      col?: number;
      icon?: string;
      iconUrl?: string;
      prerequisite?: string;
      spellId?: number;
      description?: string;
      nextRankDescription?: string;
      ranks?: { rank: number; text: string }[];
    }[];
  }[];
} {
  const allocatedByTreeAndName = new Map<
    string,
    { id: number; name: string; rank: number; spellId?: number; description?: string }
  >();
  const rawTreesList: {
    name: string;
    points: number;
    talents: { id: number; name: string; rank: number; spellId?: number; description?: string }[];
  }[] = [];

  if (specs && typeof specs === 'object') {
    const groups: any[] = Array.isArray(specs.specialization_groups) ? specs.specialization_groups : [];
    const activeGroup = groups.find((g) => g?.is_active) || groups[0];
    const rawTrees: any[] = Array.isArray(activeGroup?.specializations)
      ? activeGroup.specializations
      : Array.isArray(specs.specializations)
        ? specs.specializations
        : [];

    for (const tree of rawTrees) {
      const treeName = String(tree?.specialization_name || tree?.specialization?.name || tree?.name || 'Tree');
      const rawTalents: any[] = Array.isArray(tree?.talents) ? tree.talents : [];
      const talents = rawTalents
        .map((t) => {
          const rank = Number(t?.talent_rank ?? t?.rank ?? 1) || 1;
          const spellTooltip = t?.spell_tooltip;
          const spellName =
            spellTooltip?.spell?.name || t?.talent?.name || t?.name || `Talent #${t?.talent?.id || 0}`;
          const item = {
            id: Number(t?.talent?.id || t?.id || 0),
            name: String(spellName),
            rank,
            spellId: typeof spellTooltip?.spell?.id === 'number' ? spellTooltip.spell.id : undefined,
            description: typeof spellTooltip?.description === 'string' ? spellTooltip.description : undefined,
          };
          allocatedByTreeAndName.set(`${normKey(treeName)}:${normKey(item.name)}`, item);
          allocatedByTreeAndName.set(`*:${normKey(item.name)}`, item);
          return item;
        })
        .filter((t) => t.rank > 0);

      const points =
        typeof tree?.spent_points === 'number'
          ? tree.spent_points
          : talents.reduce((sum, t) => sum + t.rank, 0);

      rawTreesList.push({ name: treeName, points, talents });
    }
  }

  let talentTrees: {
    name: string;
    icon?: string;
    iconUrl?: string;
    backgroundUrl?: string;
    points: number;
    talents: {
      id: number;
      nodeKey?: string;
      name: string;
      rank: number;
      maxRank?: number;
      row?: number;
      col?: number;
      icon?: string;
      iconUrl?: string;
      prerequisite?: string;
      spellId?: number;
      description?: string;
      nextRankDescription?: string;
      ranks?: { rank: number; text: string }[];
    }[];
  }[];

  if (layoutTrees && layoutTrees.length > 0) {
    talentTrees = layoutTrees.map((tplTree) => {
      let spentSum = 0;
      const nodes = tplTree.talents.map((tplNode, idx) => {
        const alloc =
          allocatedByTreeAndName.get(`${normKey(tplTree.name)}:${normKey(tplNode.name)}`) ||
          allocatedByTreeAndName.get(`*:${normKey(tplNode.name)}`);
        const rank = alloc ? alloc.rank : 0;
        spentSum += rank;

        const currentRankText =
          alloc?.description ||
          tplNode.ranks.find((r) => r.rank === Math.max(1, rank))?.text ||
          tplNode.ranks[0]?.text;
        const nextRankText =
          rank > 0 && rank < tplNode.maxRank
            ? tplNode.ranks.find((r) => r.rank === rank + 1)?.text
            : undefined;

        return {
          id: alloc?.id || idx + 1,
          nodeKey: tplNode.nodeKey,
          name: tplNode.name,
          rank,
          maxRank: tplNode.maxRank,
          row: tplNode.row,
          col: tplNode.col,
          icon: tplNode.icon,
          iconUrl: tplNode.iconUrl,
          prerequisite: tplNode.prerequisite,
          spellId: alloc?.spellId,
          description: currentRankText,
          nextRankDescription: nextRankText,
          ranks: tplNode.ranks,
        };
      });

      return {
        name: tplTree.name,
        icon: tplTree.icon,
        iconUrl: tplTree.iconUrl,
        backgroundUrl: tplTree.backgroundUrl,
        points: spentSum,
        talents: nodes,
      };
    });
  } else {
    talentTrees = rawTreesList;
  }

  const nonZeroTrees = talentTrees.filter((t) => t.points > 0);
  const topTree = [...nonZeroTrees].sort((a, b) => b.points - a.points)[0];
  const inferredSpec = specs?.active_specialization?.name || topTree?.name || undefined;
  const talentSplit =
    talentTrees.length > 0 ? talentTrees.map((t) => t.points).join('/') : undefined;

  return { inferredSpec, talentSplit, talentTrees };
}

async function resolveProfessionIconUrl(
  region: string,
  professionId: number,
  token: string
): Promise<string | undefined> {
  if (!professionId) return undefined;
  const url = `https://${region}.api.blizzard.com/data/wow/media/profession/${professionId}?namespace=static-forever-${region}`;
  const res = await fetchBnetJson(url, token);
  const assets: any[] = Array.isArray(res.data?.assets) ? res.data.assets : [];
  const icon = assets.find((a) => a?.key === 'icon')?.value;
  return typeof icon === 'string' ? icon : undefined;
}

async function parseProfessions(profData: any, region: string, token: string) {
  if (!profData || typeof profData !== 'object') return [];
  const rawList: { entry: any; category: 'primary' | 'secondary' }[] = [];

  if (Array.isArray(profData.primaries)) {
    for (const entry of profData.primaries) rawList.push({ entry, category: 'primary' });
  }
  if (Array.isArray(profData.secondaries)) {
    for (const entry of profData.secondaries) rawList.push({ entry, category: 'secondary' });
  }

  const resolved = await Promise.all(
    rawList.map(async ({ entry, category }) => {
      const name = String(entry?.profession?.name || entry?.name || '').trim();
      if (!name) return null;
      const profId = Number(entry?.profession?.id || entry?.id || 0);
      const iconUrl = await resolveProfessionIconUrl(region, profId, token);

      const tiers: any[] = Array.isArray(entry?.tiers) ? entry.tiers : [];
      const bestTier = tiers.length > 0 ? tiers[tiers.length - 1] : null;
      const skillPoints = Number(bestTier?.skill_points ?? entry?.skill_points ?? 0) || 0;
      const maxSkillPoints = Number(bestTier?.max_skill_points ?? entry?.max_skill_points ?? 300) || 300;
      const recipeCount = Array.isArray(bestTier?.known_recipes)
        ? bestTier.known_recipes.length
        : Array.isArray(entry?.known_recipes)
          ? entry.known_recipes.length
          : undefined;
      const rawTier =
        typeof bestTier?.tier?.name === 'string'
          ? bestTier.tier.name
          : typeof bestTier?.title === 'string'
            ? bestTier.title
            : undefined;
      const tierName =
        rawTier && rawTier.trim().toLowerCase() !== name.toLowerCase() ? rawTier.trim() : undefined;

      return {
        id: profId || undefined,
        name,
        category,
        skillPoints,
        maxSkillPoints,
        tierName,
        recipeCount,
        iconUrl,
      };
    })
  );

  return resolved.filter(Boolean);
}

function parseReputations(repData: any) {
  if (!repData || !Array.isArray(repData.reputations)) return [];
  return repData.reputations
    .map((r: any) => ({
      id: Number(r?.faction?.id || 0),
      name: String(r?.faction?.name || 'Faction').trim(),
      standing: String(r?.standing?.name || 'Neutral').trim(),
      tier: Number(r?.standing?.tier ?? 3),
      value: Number(r?.standing?.value ?? 0),
      max: Number(r?.standing?.max ?? 3000),
      raw: Number(r?.standing?.raw ?? 0),
    }))
    .filter((r: any) => r.name)
    .sort((a: any, b: any) => b.tier - a.tier || b.raw - a.raw || a.name.localeCompare(b.name));
}

async function resolveItemIconUrl(
  region: string,
  itemId: number,
  token: string
): Promise<string | undefined> {
  if (!itemId) return undefined;
  const url = `https://${region}.api.blizzard.com/data/wow/media/item/${itemId}?namespace=static-forever-${region}`;
  const res = await fetchBnetJson(url, token);
  const assets: any[] = Array.isArray(res.data?.assets) ? res.data.assets : [];
  const icon = assets.find((a) => a?.key === 'icon')?.value;
  return typeof icon === 'string' ? icon : undefined;
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }
    if (request.method !== 'GET') {
      return jsonResponse({ error: 'Method not allowed. Only GET requests are supported.' }, 405);
    }

    const url = new URL(request.url);

    if (url.pathname === '/health' || url.pathname === '/') {
      return jsonResponse({
        ok: true,
        service: 'wow-forever-armory-proxy',
        version: 5,
        usage: '/character?region=us&name=Firstname+Surname | /talents?class=druid',
      });
    }

    // Stateless HTTPS-to-App OAuth callback bounce for OpenRouter PKCE on Android/iOS.
    // The PKCE code_verifier never leaves the user's device, and redirect targets are strictly whitelisted.
    if (url.pathname === '/oauth/openrouter/callback') {
      const code = (url.searchParams.get('code') || '').trim();
      const target = resolveAllowedOAuthRedirect(url.searchParams.get('target'));
      if (!target) {
        return jsonResponse({ error: 'Disallowed OAuth redirect target.' }, 400);
      }
      if (!code || !/^[a-zA-Z0-9._~-]{4,512}$/.test(code)) {
        return jsonResponse({ error: 'Missing or invalid authorization code.' }, 400);
      }
      const sep = target.includes('?') ? '&' : '?';
      const deepLink = `${target}${sep}code=${encodeURIComponent(code)}`;
      return new Response(
        `<!doctype html><html><head><meta charset="utf-8"><meta name="referrer" content="no-referrer"><title>Returning to WoW: Forever Companion</title><meta http-equiv="refresh" content="0;url=${deepLink}"></head><body style="background:#111317;color:#f5b041;font-family:sans-serif;text-align:center;padding:40px"><h2>Signing into WoW: Forever Companion...</h2><p><a href="${deepLink}" style="display:inline-block;margin-top:16px;padding:12px 20px;background:#f5b041;color:#111317;border-radius:8px;text-decoration:none;font-weight:700">Return to App</a></p></body></html>`,
        {
          status: 302,
          headers: {
            Location: deepLink,
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-store',
            'Referrer-Policy': 'no-referrer',
          },
        }
      );
    }

    if (!checkIpRateLimit(request)) {
      return jsonResponse(
        { error: 'Rate limit exceeded. Please wait a moment before retrying.' },
        429,
        { 'Retry-After': '60' }
      );
    }

    if (url.pathname === '/talents') {
      const charClass = (url.searchParams.get('class') || '').trim().toLowerCase();
      if (!charClass || !VALID_CLASSES.has(charClass)) {
        return jsonResponse(
          { error: 'Invalid or missing ?class= parameter (druid, hunter, mage, paladin, priest, rogue, shaman, warlock, warrior).' },
          400
        );
      }
      const layout = await fetchForeverClassTalentLayout(charClass, ctx);
      if (!layout) {
        return jsonResponse({ error: `Could not load WoW: Forever talent layout for "${charClass}".` }, 404);
      }
      const { talentTrees } = parseTalents(null, layout.trees);
      return jsonResponse(
        { charClass, talentVersion: layout.version, talentTrees },
        200,
        { 'Cache-Control': 'public, max-age=86400' }
      );
    }

    if (url.pathname !== '/character') {
      return jsonResponse({ error: 'Not found. Use GET /character?region=us&name=First+Last' }, 404);
    }

    if (env.PROXY_API_KEY) {
      const provided = request.headers.get('X-Proxy-Key') || url.searchParams.get('key') || '';
      if (provided !== env.PROXY_API_KEY) {
        return jsonResponse({ error: 'Unauthorized proxy request.' }, 401);
      }
    }

    const region = (url.searchParams.get('region') || 'us').trim().toLowerCase();
    if (!VALID_REGIONS.has(region)) {
      return jsonResponse({ error: 'Invalid region. Use us, eu, kr, or tw.' }, 400);
    }

    const rawName = url.searchParams.get('slug') || url.searchParams.get('name') || '';
    const slug = normalizeSlug(rawName);
    if (!slug || !slug.includes('-')) {
      return jsonResponse(
        {
          error:
            'WoW: Forever requires both First and Last character name (e.g., "Tamsin Oakhollow" or "tamsin-oakhollow").',
        },
        400
      );
    }

    const forceRefresh = url.searchParams.get('refresh') === '1';
    const cacheTtl = Math.max(60, Number(env.CACHE_TTL_SECONDS || 600));
    const cacheKeyUrl = new URL(url.origin + `/character/v3?region=${region}&slug=${slug}`);
    const cacheKey = new Request(cacheKeyUrl.toString(), { method: 'GET' });
    const edgeCache = caches.default;

    const cached = await edgeCache.match(cacheKey);
    if (cached) {
      if (!forceRefresh) {
        return cached;
      }
      // Enforce minimum cooldown between forced refreshes to protect Battle.net API quotas
      const cachedAt = Number(cached.headers.get('X-Cached-At') || 0);
      if (cachedAt > 0 && Date.now() - cachedAt < REFRESH_COOLDOWN_MS) {
        return cached;
      }
    }

    try {
      const token = await getBattleNetToken(env);
      const locale = REGION_LOCALES[region] || 'en_US';
      const ns = `profile-forever-${region}`;
      const base = `https://${region}.api.blizzard.com/profile/wow/character/${encodeURIComponent(slug)}`;
      const qs = `?namespace=${ns}&locale=${locale}`;

      const summaryRes = await fetchBnetJson(`${base}${qs}`, token);
      if (summaryRes.status === 404 || !summaryRes.data) {
        return jsonResponse(
          {
            error:
              `Character "${rawName}" not found in ${region.toUpperCase()} WoW: Forever Armory. ` +
              'Characters appear once they reach Level 10 and log out.',
          },
          404
        );
      }

      const summary = summaryRes.data;
      const charClassName = String(summary?.character_class?.name || '').trim();

      const [mediaRes, equipRes, statsRes, specsRes, profRes, repRes, classLayout] = await Promise.all([
        fetchBnetJson(`${base}/character-media${qs}`, token),
        fetchBnetJson(`${base}/equipment${qs}`, token),
        fetchBnetJson(`${base}/statistics${qs}`, token),
        fetchBnetJson(`${base}/specializations${qs}`, token),
        fetchBnetJson(`${base}/professions${qs}`, token),
        fetchBnetJson(`${base}/reputations${qs}`, token),
        fetchForeverClassTalentLayout(charClassName, ctx),
      ]);

      const media = parseMedia(mediaRes.data);
      const stats = parseStats(statsRes.data);
      const { inferredSpec, talentSplit, talentTrees } = parseTalents(specsRes.data, classLayout?.trees || null);
      const professions = await parseProfessions(profRes.data, region, token);
      const reputations = parseReputations(repRes.data);

      const rawEquipped: any[] = Array.isArray(equipRes.data?.equipped_items)
        ? equipRes.data.equipped_items
        : [];

      const equipment = await Promise.all(
        rawEquipped.map(async (item) => {
          const itemId = Number(item?.item?.id || 0);
          const iconUrl = await resolveItemIconUrl(region, itemId, token);
          const enchantments = Array.isArray(item?.enchantments)
            ? item.enchantments
                .map((e: any) => String(e?.display_string || '').trim())
                .filter(Boolean)
            : [];
          const itemStats = Array.isArray(item?.stats)
            ? item.stats
                .map((s: any) => String(s?.display?.display_string || '').trim())
                .filter(Boolean)
            : [];
          const tooltipLines = extractItemTooltipLines(item);

          return {
            slotType: String(item?.slot?.type || '').toUpperCase(),
            slotName: String(item?.slot?.name || item?.slot?.type || 'Slot'),
            itemId,
            name: String(item?.name || `Item #${itemId}`),
            quality: String(item?.quality?.type || item?.quality?.name || 'common').toLowerCase(),
            itemLevel: Number(item?.level?.value ?? item?.level ?? 0) || undefined,
            iconUrl,
            enchantments,
            stats: itemStats,
            tooltipLines,
          };
        })
      );

      const firstName = String(summary.name || '').trim();
      const surname = String(summary.surname || '').trim();
      const fullName = [firstName, surname].filter(Boolean).join(' ') || rawName.trim();

      const payload = {
        slug,
        name: firstName,
        surname,
        fullName,
        region: region.toUpperCase(),
        ruleset: String(summary?.ruleset?.name || url.searchParams.get('ruleset') || '').trim(),
        faction: String(summary?.faction?.name || '').trim(),
        race: String(summary?.race?.name || '').trim(),
        charClass: charClassName,
        spec: String(summary?.active_spec?.name || inferredSpec || '').trim(),
        talentSplit,
        level: Number(summary?.level || 0),
        averageItemLevel: Number(summary?.average_item_level || 0) || undefined,
        equippedItemLevel: Number(summary?.equipped_item_level || 0) || undefined,
        guildName: typeof summary?.guild?.name === 'string' ? summary.guild.name : undefined,
        ...media,
        equipment,
        stats,
        talentVersion: classLayout?.version,
        talentTrees,
        professions,
        reputations,
        fetchedAt: Date.now(),
      };

      const response = jsonResponse(payload, 200, {
        'Cache-Control': `public, max-age=${cacheTtl}`,
        'X-Cached-At': String(Date.now()),
      });
      ctx.waitUntil(edgeCache.put(cacheKey, response.clone()));
      return response;
    } catch (err: any) {
      return jsonResponse(
        { error: err?.message || 'Failed to query Blizzard WoW: Forever Armory API.' },
        502
      );
    }
  },
};
