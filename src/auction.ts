import { AuctionItemPrice } from './types';

const UMBRAL_BASE = 'https://umbralmarket.com/api/forever/v1';
const USER_AGENT = 'WowForeverCompanion/1.0';
const CACHE_TTL_MS = 15 * 60 * 1000;

type CacheEntry<T> = { value: T; fetchedAt: number };
const SEARCH_CACHE = new Map<string, CacheEntry<any>>();
const ITEM_CACHE = new Map<string, CacheEntry<any>>();

export function formatCopper(copper?: number | null): string {
  if (typeof copper !== 'number' || !Number.isFinite(copper) || copper <= 0) {
    return 'No buyout';
  }
  const total = Math.round(copper);
  const g = Math.floor(total / 10000);
  const s = Math.floor((total % 10000) / 100);
  const c = total % 100;
  const parts: string[] = [];
  if (g > 0) parts.push(`${g.toLocaleString()}g`);
  if (s > 0 || g > 0) parts.push(`${s}s`);
  if (c > 0 || parts.length === 0) parts.push(`${c}c`);
  return parts.join(' ');
}

function normalizeRegion(region?: string): 'us' | 'eu' {
  const r = (region || 'us').trim().toLowerCase();
  return r === 'eu' ? 'eu' : 'us';
}

function normalizeRulesetLabel(ruleset?: string): string {
  const r = (ruleset || 'pvp').trim().toLowerCase().replace(/[\s_-]+/g, '');
  if (r === 'pve' || r === 'normal') return 'pve';
  if (r === 'rppvp' || r === 'roleplaypvp') return 'roleplay pvp';
  if (r === 'rp' || r === 'roleplay') return 'roleplay';
  return 'pvp';
}

function normalizeFaction(faction?: string): 'alliance' | 'horde' | 'neutral' {
  const f = (faction || 'alliance').trim().toLowerCase();
  if (f === 'horde') return 'horde';
  if (f === 'neutral' || f === 'blackwater') return 'neutral';
  return 'alliance';
}

async function fetchUmbralJson(path: string, timeoutMs = 8000): Promise<any | null> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetch(`${UMBRAL_BASE}${path}`, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/json',
      },
      ...(controller ? { signal: controller.signal } : {}),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function searchUmbralItems(query: string, limit = 8): Promise<any[]> {
  const key = `${query.trim().toLowerCase()}:${limit}`;
  const cached = SEARCH_CACHE.get(key);
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return cached.value;
  }
  const data = await fetchUmbralJson(
    `/search?q=${encodeURIComponent(query.trim())}&limit=${limit}`
  );
  const items = Array.isArray(data?.items) ? data.items : [];
  if (items.length > 0) {
    SEARCH_CACHE.set(key, { value: items, fetchedAt: Date.now() });
  }
  return items;
}

async function fetchUmbralItemDetail(itemId: number, region: 'us' | 'eu'): Promise<any | null> {
  const key = `${region}:${itemId}`;
  const cached = ITEM_CACHE.get(key);
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return cached.value;
  }
  const data = await fetchUmbralJson(`/item/${itemId}?region=${region}`);
  if (data && data.item) {
    ITEM_CACHE.set(key, { value: data, fetchedAt: Date.now() });
  }
  return data;
}

const QUALITY_MAP: Record<number, string> = {
  0: 'poor',
  1: 'common',
  2: 'uncommon',
  3: 'rare',
  4: 'epic',
  5: 'legendary',
};

function pickMatchingPriceRow(
  prices: any[],
  rulesetTarget: string,
  factionTarget: 'alliance' | 'horde' | 'neutral'
): any | null {
  if (!Array.isArray(prices) || prices.length === 0) return null;

  const exactHouse = prices.filter((p) => {
    const labelNorm = String(p?.label || '').trim().toLowerCase();
    const facNorm = String(p?.faction || '').trim().toLowerCase();
    return labelNorm === rulesetTarget && facNorm === factionTarget;
  });

  const pool =
    exactHouse.length > 0
      ? exactHouse
      : prices.filter((p) => String(p?.faction || '').trim().toLowerCase() === factionTarget);

  const candidates = pool.length > 0 ? pool : prices;
  const plain = candidates.find((p) => !p?.bkey && !p?.sfx);
  if (plain) return plain;

  return [...candidates].sort((a, b) => (a?.minp || Infinity) - (b?.minp || Infinity))[0];
}

function buildAuctionItemPrice(
  detail: any,
  region: 'us' | 'eu',
  rulesetTarget: string,
  factionTarget: 'alliance' | 'horde' | 'neutral'
): AuctionItemPrice | null {
  const item = detail?.item;
  if (!item?.id || !item?.name) return null;

  const row = pickMatchingPriceRow(detail?.prices || [], rulesetTarget, factionTarget);
  const tsm = detail?.tsm || null;
  const name = String(item.name);

  return {
    id: Number(item.id),
    name,
    quality: QUALITY_MAP[Number(item.q ?? 1)] || 'common',
    itemLevel: typeof item.ilvl === 'number' ? item.ilvl : undefined,
    region: region.toUpperCase(),
    ruleset: row?.label || (rulesetTarget === 'pve' ? 'PvE' : rulesetTarget.toUpperCase()),
    faction: row?.faction
      ? String(row.faction).charAt(0).toUpperCase() + String(row.faction).slice(1)
      : factionTarget.charAt(0).toUpperCase() + factionTarget.slice(1),
    minBuyoutCopper: typeof row?.minp === 'number' ? row.minp : undefined,
    minBuyoutFormatted: formatCopper(row?.minp),
    marketCopper: typeof row?.mkt === 'number' ? row.mkt : undefined,
    marketFormatted: formatCopper(row?.mkt),
    medianCopper: typeof row?.med === 'number' ? row.med : undefined,
    medianFormatted: formatCopper(row?.med),
    quantity: typeof row?.qty === 'number' ? row.qty : 0,
    auctionsCount: typeof row?.n === 'number' ? row.n : 0,
    scannedAt: typeof row?.scanned === 'number' ? row.scanned * 1000 : undefined,
    soldPerDay: typeof tsm?.sold_per_day === 'number' ? tsm.sold_per_day : undefined,
    avgSaleFormatted: typeof tsm?.avg_sale === 'number' ? formatCopper(tsm.avg_sale) : undefined,
    umbralUrl: `https://umbralmarket.com/forever/item/${item.id}`,
    bootyBayUrl: `https://bootybaybroker.com/?search=${encodeURIComponent(name)}`,
  };
}

export async function searchAuctionPrices(
  rawQuery: string,
  options?: { region?: string; ruleset?: string; faction?: string; limit?: number }
): Promise<{
  query: string;
  region: string;
  ruleset: string;
  faction: string;
  items: AuctionItemPrice[];
  attribution: string;
  attributionUrl: string;
}> {
  const query = rawQuery.trim();
  const region = normalizeRegion(options?.region);
  const rulesetTarget = normalizeRulesetLabel(options?.ruleset);
  const factionTarget = normalizeFaction(options?.faction);
  const limit = Math.min(8, Math.max(1, options?.limit ?? 6));

  if (!query) {
    return {
      query: '',
      region: region.toUpperCase(),
      ruleset: options?.ruleset || 'PvP',
      faction: options?.faction || 'Alliance',
      items: [],
      attribution: 'Data by Umbral Market',
      attributionUrl: 'https://umbralmarket.com/forever',
    };
  }

  let hits = await searchUmbralItems(query, limit);
  // Friendly alias: if user/model searches "Supply Crate" or "Merchant Crate", also try "Waylaid Crate"
  if (hits.length === 0 && /crate|supply|supplies/i.test(query)) {
    hits = await searchUmbralItems('Waylaid Crate', limit);
  }

  const details = await Promise.all(
    hits.slice(0, limit).map((h) => fetchUmbralItemDetail(Number(h.id), region))
  );

  const items = details
    .map((d) => (d ? buildAuctionItemPrice(d, region, rulesetTarget, factionTarget) : null))
    .filter((x): x is AuctionItemPrice => x !== null)
    .sort((a, b) => (a.minBuyoutCopper ?? Infinity) - (b.minBuyoutCopper ?? Infinity));

  return {
    query,
    region: region.toUpperCase(),
    ruleset: items[0]?.ruleset || options?.ruleset || 'PvP',
    faction: items[0]?.faction || options?.faction || 'Alliance',
    items,
    attribution: 'Data by Umbral Market',
    attributionUrl: 'https://umbralmarket.com/forever',
  };
}

export async function lookupSingleAuctionItem(
  itemName: string,
  options?: { region?: string; ruleset?: string; faction?: string }
): Promise<AuctionItemPrice | null> {
  const res = await searchAuctionPrices(itemName, { ...options, limit: 5 });
  if (res.items.length === 0) return null;
  const lower = itemName.trim().toLowerCase();
  const exact = res.items.find((i) => i.name.toLowerCase() === lower);
  return exact || res.items[0];
}
