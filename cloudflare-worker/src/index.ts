interface Env {
  BNET_CLIENT_ID: string;
  BNET_CLIENT_SECRET: string;
  PROXY_API_KEY?: string;
  CACHE_TTL_SECONDS?: string;
}

const VALID_REGIONS = new Set(['us', 'eu', 'kr', 'tw']);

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

function parseTalents(specs: any): {
  inferredSpec?: string;
  talentSplit?: string;
  talentTrees: {
    name: string;
    points: number;
    talents: { id: number; name: string; rank: number; spellId?: number; description?: string }[];
  }[];
} {
  if (!specs || typeof specs !== 'object') return { talentTrees: [] };

  const groups: any[] = Array.isArray(specs.specialization_groups) ? specs.specialization_groups : [];
  const activeGroup = groups.find((g) => g?.is_active) || groups[0];
  const rawTrees: any[] = Array.isArray(activeGroup?.specializations)
    ? activeGroup.specializations
    : Array.isArray(specs.specializations)
      ? specs.specializations
      : [];

  const talentTrees = rawTrees.map((tree) => {
    const rawTalents: any[] = Array.isArray(tree?.talents) ? tree.talents : [];
    const talents = rawTalents
      .map((t) => {
        const rank = Number(t?.talent_rank ?? t?.rank ?? 1) || 1;
        const spellTooltip = t?.spell_tooltip;
        const spellName =
          spellTooltip?.spell?.name || t?.talent?.name || t?.name || `Talent #${t?.talent?.id || 0}`;
        return {
          id: Number(t?.talent?.id || t?.id || 0),
          name: String(spellName),
          rank,
          spellId: typeof spellTooltip?.spell?.id === 'number' ? spellTooltip.spell.id : undefined,
          description: typeof spellTooltip?.description === 'string' ? spellTooltip.description : undefined,
        };
      })
      .filter((t) => t.rank > 0);

    const points =
      typeof tree?.spent_points === 'number'
        ? tree.spent_points
        : talents.reduce((sum, t) => sum + t.rank, 0);

    return {
      name: String(tree?.specialization_name || tree?.specialization?.name || tree?.name || 'Tree'),
      points,
      talents,
    };
  });

  const nonZeroTrees = talentTrees.filter((t) => t.points > 0);
  const topTree = [...nonZeroTrees].sort((a, b) => b.points - a.points)[0];
  const inferredSpec =
    specs?.active_specialization?.name || topTree?.name || undefined;
  const talentSplit =
    talentTrees.length > 0 ? talentTrees.map((t) => t.points).join('/') : undefined;

  return { inferredSpec, talentSplit, talentTrees };
}

function parseProfessions(profData: any) {
  if (!profData || typeof profData !== 'object') return [];
  const list: {
    name: string;
    category: 'primary' | 'secondary';
    skillPoints: number;
    maxSkillPoints: number;
    tierName?: string;
    recipeCount?: number;
  }[] = [];

  const collect = (arr: any[], category: 'primary' | 'secondary') => {
    if (!Array.isArray(arr)) return;
    for (const entry of arr) {
      const name = String(entry?.profession?.name || entry?.name || '').trim();
      if (!name) continue;

      const tiers: any[] = Array.isArray(entry?.tiers) ? entry.tiers : [];
      const bestTier = tiers.length > 0 ? tiers[tiers.length - 1] : null;
      const skillPoints = Number(bestTier?.skill_points ?? entry?.skill_points ?? 0) || 0;
      const maxSkillPoints = Number(bestTier?.max_skill_points ?? entry?.max_skill_points ?? 300) || 300;
      const recipeCount = Array.isArray(bestTier?.known_recipes)
        ? bestTier.known_recipes.length
        : Array.isArray(entry?.known_recipes)
          ? entry.known_recipes.length
          : undefined;

      list.push({
        name,
        category,
        skillPoints,
        maxSkillPoints,
        tierName: typeof bestTier?.tier?.name === 'string' ? bestTier.tier.name : bestTier?.title || undefined,
        recipeCount,
      });
    }
  };

  collect(profData.primaries, 'primary');
  collect(profData.secondaries, 'secondary');
  return list;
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

    const url = new URL(request.url);

    if (url.pathname === '/health' || url.pathname === '/') {
      return jsonResponse({
        ok: true,
        service: 'wow-forever-armory-proxy',
        usage: '/character?region=us&name=Firstname+Surname',
      });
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
    const cacheKeyUrl = new URL(url.origin + `/character?region=${region}&slug=${slug}`);
    const cacheKey = new Request(cacheKeyUrl.toString(), { method: 'GET' });
    const edgeCache = caches.default;

    if (!forceRefresh) {
      const cached = await edgeCache.match(cacheKey);
      if (cached) {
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

      const [mediaRes, equipRes, statsRes, specsRes, profRes, repRes] = await Promise.all([
        fetchBnetJson(`${base}/character-media${qs}`, token),
        fetchBnetJson(`${base}/equipment${qs}`, token),
        fetchBnetJson(`${base}/statistics${qs}`, token),
        fetchBnetJson(`${base}/specializations${qs}`, token),
        fetchBnetJson(`${base}/professions${qs}`, token),
        fetchBnetJson(`${base}/reputations${qs}`, token),
      ]);

      const media = parseMedia(mediaRes.data);
      const stats = parseStats(statsRes.data);
      const { inferredSpec, talentSplit, talentTrees } = parseTalents(specsRes.data);
      const professions = parseProfessions(profRes.data);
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
        charClass: String(summary?.character_class?.name || '').trim(),
        spec: String(summary?.active_spec?.name || inferredSpec || '').trim(),
        talentSplit,
        level: Number(summary?.level || 0),
        averageItemLevel: Number(summary?.average_item_level || 0) || undefined,
        equippedItemLevel: Number(summary?.equipped_item_level || 0) || undefined,
        guildName: typeof summary?.guild?.name === 'string' ? summary.guild.name : undefined,
        ...media,
        equipment,
        stats,
        talentTrees,
        professions,
        reputations,
        fetchedAt: Date.now(),
      };

      const response = jsonResponse(payload, 200, {
        'Cache-Control': `public, max-age=${cacheTtl}`,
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
