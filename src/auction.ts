import { AuctionItemPrice } from './types';

const UMBRAL_BASE = 'https://umbralmarket.com/api/forever/v1';
const USER_AGENT = 'WowForeverCompanion/1.0';
const SNAPSHOT_TTL_MS = 30 * 60 * 1000;
const FALLBACK_CACHE_TTL_MS = 15 * 60 * 1000;

type CacheEntry<T> = { value: T; fetchedAt: number };
const HOUSES_CACHE = new Map<string, CacheEntry<any>>();
const SNAPSHOT_CACHE = new Map<string, CacheEntry<HouseSnapshot>>();
const SNAPSHOT_INFLIGHT = new Map<string, Promise<HouseSnapshot | null>>();
const SEARCH_CACHE = new Map<string, CacheEntry<any>>();
const ITEM_CACHE = new Map<string, CacheEntry<any>>();

const QUALITY_MAP: Record<number, string> = {
  0: 'poor',
  1: 'common',
  2: 'uncommon',
  3: 'rare',
  4: 'epic',
  5: 'legendary',
};

export type HouseMarketItem = AuctionItemPrice & {
  icon?: string;
  itemClass?: number;
  itemSubClass?: number;
  reqLevel?: number;
  change24hPct?: number;
  saleRate?: number;
  discountVsMarketPct?: number;
  hasSuffix?: boolean;
};

export type HouseSnapshot = {
  region: string;
  ruleset: string;
  faction: string;
  setKey: string;
  ahCutRate: number;
  scannedAt: number;
  scannedAgeText: string;
  items: HouseMarketItem[];
  byName: Map<string, HouseMarketItem>;
  byNormName: Map<string, HouseMarketItem>;
  byId: Map<number, HouseMarketItem>;
};

export function formatCopper(copper?: number | null): string {
  if (typeof copper !== 'number' || !Number.isFinite(copper)) {
    return 'No buyout';
  }
  const neg = copper < 0;
  const total = Math.round(Math.abs(copper));
  if (total === 0) return '0c';
  const g = Math.floor(total / 10000);
  const s = Math.floor((total % 10000) / 100);
  const c = total % 100;
  const parts: string[] = [];
  if (g > 0) parts.push(`${g.toLocaleString()}g`);
  if (s > 0 || g > 0) parts.push(`${s}s`);
  if (c > 0 || parts.length === 0) parts.push(`${c}c`);
  return `${neg ? '-' : ''}${parts.join(' ')}`;
}

function formatScanAge(scannedMs?: number): string {
  if (!scannedMs) return 'Recent Blizzard hourly snapshot';
  const mins = Math.max(0, Math.round((Date.now() - scannedMs) / 60000));
  if (mins < 2) return 'Scanned just now';
  if (mins < 60) return `Scanned ${mins}m ago (Blizzard hourly AH snapshot)`;
  const hrs = Math.round((mins / 60) * 10) / 10;
  return `Scanned ${hrs}h ago (Blizzard hourly AH snapshot)`;
}

function normalizeRegion(region?: string): 'us' | 'eu' {
  const r = (region || 'us').trim().toLowerCase();
  return r === 'eu' ? 'eu' : 'us';
}

function normalizeRulesetSlug(ruleset?: string): string {
  const r = (ruleset || 'pvp').trim().toLowerCase().replace(/[\s_-]+/g, '');
  if (r === 'pve' || r === 'normal') return 'normal';
  if (r === 'rppvp' || r === 'roleplaypvp') return 'rppvp';
  if (r === 'rp' || r === 'roleplay') return 'rp';
  return 'pvp';
}

function normalizeRulesetLabel(ruleset?: string): string {
  const slug = normalizeRulesetSlug(ruleset);
  if (slug === 'normal') return 'pve';
  if (slug === 'rppvp') return 'roleplay pvp';
  if (slug === 'rp') return 'roleplay';
  return 'pvp';
}

function normalizeFaction(faction?: string): 'alliance' | 'horde' | 'neutral' {
  const f = (faction || 'alliance').trim().toLowerCase();
  if (f === 'horde') return 'horde';
  if (f === 'neutral' || f === 'blackwater') return 'neutral';
  return 'alliance';
}

function normItemKey(name: string): string {
  return name.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

async function fetchUmbralJson(path: string, timeoutMs = 15000): Promise<any | null> {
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

async function fetchHousesForRegion(region: 'us' | 'eu'): Promise<any | null> {
  const cached = HOUSES_CACHE.get(region);
  if (cached && Date.now() - cached.fetchedAt < SNAPSHOT_TTL_MS) {
    return cached.value;
  }
  const data = await fetchUmbralJson(`/houses?region=${region}`, 10000);
  if (data && Array.isArray(data.sets)) {
    HOUSES_CACHE.set(region, { value: data, fetchedAt: Date.now() });
    return data;
  }
  return null;
}

export async function loadHouseSnapshot(options?: {
  region?: string;
  ruleset?: string;
  faction?: string;
}): Promise<HouseSnapshot | null> {
  const region = normalizeRegion(options?.region);
  const rulesetSlug = normalizeRulesetSlug(options?.ruleset);
  const faction = normalizeFaction(options?.faction);
  const cacheKey = `${region}:${rulesetSlug}:${faction}`;

  const cached = SNAPSHOT_CACHE.get(cacheKey);
  if (cached && Date.now() - cached.fetchedAt < SNAPSHOT_TTL_MS) {
    return cached.value;
  }

  const inflight = SNAPSHOT_INFLIGHT.get(cacheKey);
  if (inflight) return inflight;

  const task = (async (): Promise<HouseSnapshot | null> => {
    try {
      const houses = await fetchHousesForRegion(region);
      if (!houses || !Array.isArray(houses.sets)) return null;

      const matchedSet =
        houses.sets.find(
          (s: any) => !s.empty && String(s.ruleset || '').toLowerCase() === rulesetSlug
        ) ||
        houses.sets.find(
          (s: any) =>
            !s.empty &&
            String(s.label || '').toLowerCase() === normalizeRulesetLabel(options?.ruleset)
        ) ||
        houses.sets.find((s: any) => !s.empty && s.set === houses.default_set) ||
        houses.sets.find((s: any) => !s.empty);

      if (!matchedSet?.set) return null;

      const setKey = String(matchedSet.set);
      const rawSnap = await fetchUmbralJson(
        `/items?region=${region}&set=${encodeURIComponent(setKey)}&faction=${faction}`,
        18000
      );
      if (!rawSnap || !Array.isArray(rawSnap.fields) || !Array.isArray(rawSnap.rows)) {
        return null;
      }

      const fi: Record<string, number> = {};
      rawSnap.fields.forEach((f: string, idx: number) => {
        fi[String(f)] = idx;
      });

      const scannedSec = Number(
        matchedSet?.scanned?.[faction] || matchedSet?.updated || rawSnap.scanned || 0
      );
      const scannedAt = scannedSec > 0 ? scannedSec * 1000 : Date.now();
      const regionUpper = region.toUpperCase();
      const rulesetLabel = String(matchedSet.label || options?.ruleset || 'PvP');
      const factionLabel = faction.charAt(0).toUpperCase() + faction.slice(1);
      const ahCutRate = faction === 'neutral' ? 0.15 : 0.05;

      const byName = new Map<string, HouseMarketItem>();
      const byNormName = new Map<string, HouseMarketItem>();
      const byId = new Map<number, HouseMarketItem>();

      for (const row of rawSnap.rows) {
        if (!Array.isArray(row)) continue;
        const id = Number(row[fi.id] || 0);
        const name = String(row[fi.name] || '').trim();
        if (!id || !name) continue;

        const minp = typeof row[fi.minp] === 'number' && row[fi.minp] > 0 ? row[fi.minp] : undefined;
        const mkt = typeof row[fi.mkt] === 'number' && row[fi.mkt] > 0 ? row[fi.mkt] : undefined;
        const med = typeof row[fi.med] === 'number' && row[fi.med] > 0 ? row[fi.med] : undefined;
        const qty = typeof row[fi.qty] === 'number' ? row[fi.qty] : 0;
        const n = typeof row[fi.n] === 'number' ? row[fi.n] : 0;
        const soldPerDay =
          typeof row[fi.sold_per_day] === 'number' ? Math.round(row[fi.sold_per_day] * 10) / 10 : undefined;
        const avgSale = typeof row[fi.avg_sale] === 'number' && row[fi.avg_sale] > 0 ? row[fi.avg_sale] : undefined;
        const chg24 =
          typeof row[fi.chg24] === 'number' ? Math.round(row[fi.chg24] * 10) / 10 : undefined;
        const saleRate =
          typeof row[fi.sale_rate] === 'number' ? Math.round(row[fi.sale_rate] * 100) / 100 : undefined;
        const hasSuffix = Boolean(row[fi.sfx] || row[fi.bkey]);

        const discountVsMarketPct =
          minp && mkt && mkt > 0
            ? Math.round(((mkt - minp) / mkt) * 1000) / 10
            : undefined;

        const item: HouseMarketItem = {
          id,
          name,
          quality: QUALITY_MAP[Number(row[fi.q] ?? 1)] || 'common',
          itemLevel: typeof row[fi.ilvl] === 'number' ? row[fi.ilvl] : undefined,
          reqLevel: typeof row[fi.req] === 'number' ? row[fi.req] : undefined,
          itemClass: typeof row[fi.cls] === 'number' ? row[fi.cls] : undefined,
          itemSubClass: typeof row[fi.sub] === 'number' ? row[fi.sub] : undefined,
          icon: typeof row[fi.icon] === 'string' ? row[fi.icon] : undefined,
          region: regionUpper,
          ruleset: rulesetLabel,
          faction: factionLabel,
          minBuyoutCopper: minp,
          minBuyoutFormatted: minp ? formatCopper(minp) : 'No buyout',
          marketCopper: mkt,
          marketFormatted: mkt ? formatCopper(mkt) : 'No buyout',
          medianCopper: med,
          medianFormatted: med ? formatCopper(med) : 'No buyout',
          quantity: qty,
          auctionsCount: n,
          scannedAt,
          soldPerDay,
          avgSaleFormatted: avgSale ? formatCopper(avgSale) : undefined,
          change24hPct: chg24,
          saleRate,
          discountVsMarketPct,
          hasSuffix,
          umbralUrl: `https://umbralmarket.com/forever/item/${id}`,
          bootyBayUrl: `https://bootybaybroker.com/?search=${encodeURIComponent(name)}`,
        };

        // Prefer plain (non-random-suffix) listing when available, otherwise lowest buyout
        const lower = name.toLowerCase();
        const prev = byName.get(lower);
        const shouldReplace =
          !prev ||
          (prev.hasSuffix && !item.hasSuffix && (item.quantity || 0) > 0) ||
          (prev.hasSuffix === item.hasSuffix &&
            (item.minBuyoutCopper ?? Infinity) < (prev.minBuyoutCopper ?? Infinity));

        if (shouldReplace) {
          byName.set(lower, item);
          byNormName.set(normItemKey(name), item);
        }
        const prevById = byId.get(id);
        if (
          !prevById ||
          (prevById.hasSuffix && !item.hasSuffix) ||
          (prevById.hasSuffix === item.hasSuffix &&
            (item.minBuyoutCopper ?? Infinity) < (prevById.minBuyoutCopper ?? Infinity))
        ) {
          byId.set(id, item);
        }
      }

      const snapshot: HouseSnapshot = {
        region: regionUpper,
        ruleset: rulesetLabel,
        faction: factionLabel,
        setKey,
        ahCutRate,
        scannedAt,
        scannedAgeText: formatScanAge(scannedAt),
        items: Array.from(byName.values()),
        byName,
        byNormName,
        byId,
      };
      SNAPSHOT_CACHE.set(cacheKey, { value: snapshot, fetchedAt: Date.now() });
      return snapshot;
    } catch {
      return null;
    } finally {
      SNAPSHOT_INFLIGHT.delete(cacheKey);
    }
  })();

  SNAPSHOT_INFLIGHT.set(cacheKey, task);
  return task;
}

function findItemInSnapshot(snapshot: HouseSnapshot, rawName: string): HouseMarketItem | null {
  const cleaned = rawName.trim();
  if (!cleaned) return null;
  const lower = cleaned.toLowerCase();
  const exact = snapshot.byName.get(lower);
  if (exact) return exact;
  const norm = normItemKey(cleaned);
  const byNorm = snapshot.byNormName.get(norm);
  if (byNorm) return byNorm;

  // Fallback: closest substring match
  let best: HouseMarketItem | null = null;
  for (const item of snapshot.items) {
    const il = item.name.toLowerCase();
    if (il.includes(lower) || lower.includes(il)) {
      if (!best || item.name.length < best.name.length) {
        best = item;
      }
    }
  }
  return best;
}

export type PairedMarketEntry = {
  source: HouseMarketItem;
  target: HouseMarketItem;
  combinedBuyoutCopper: number;
  combinedBuyoutFormatted: string;
  spreadTargetMinusSourceCopper: number;
  spreadTargetMinusSourceFormatted: string;
};

export async function queryAuctionMarket(params: {
  query?: string;
  itemNames?: string[];
  region?: string;
  ruleset?: string;
  faction?: string;
  quality?: string;
  minSoldPerDay?: number;
  minQuantity?: number;
  minBuyoutCopper?: number;
  maxBuyoutCopper?: number;
  pairByStripPrefix?: string;
  sortBy?:
    | 'cheapest'
    | 'most_expensive'
    | 'discount_vs_market'
    | 'highest_volume'
    | 'biggest_drop_24h'
    | 'biggest_rise_24h'
    | 'spread_highest';
  limit?: number;
  offset?: number;
}): Promise<{
  region: string;
  ruleset: string;
  faction: string;
  scannedAgeText: string;
  ahCutPct: number;
  totalMatched: number;
  items: HouseMarketItem[];
  pairedItems?: PairedMarketEntry[];
  missingNames?: string[];
  attribution: string;
  attributionUrl: string;
}> {
  const snapshot = await loadHouseSnapshot({
    region: params.region,
    ruleset: params.ruleset,
    faction: params.faction,
  });

  if (!snapshot) {
    // Graceful fallback to legacy per-item search if full snapshot fails
    const fallbackQuery = params.query || params.itemNames?.[0] || '';
    const fb = await searchAuctionPricesFallback(fallbackQuery, {
      region: params.region,
      ruleset: params.ruleset,
      faction: params.faction,
      limit: Math.min(8, params.limit || 6),
    });
    return {
      region: fb.region,
      ruleset: fb.ruleset,
      faction: fb.faction,
      scannedAgeText: 'Blizzard hourly AH snapshot',
      ahCutPct: normalizeFaction(params.faction) === 'neutral' ? 15 : 5,
      totalMatched: fb.items.length,
      items: fb.items,
      attribution: fb.attribution,
      attributionUrl: fb.attributionUrl,
    };
  }

  const limit = Math.max(1, Math.min(80, params.limit || 20));
  const offset = Math.max(0, Math.round(params.offset || 0));

  // Mode 1: Explicit batch lookup by itemNames[]
  if (Array.isArray(params.itemNames) && params.itemNames.length > 0) {
    const found: HouseMarketItem[] = [];
    const missingNames: string[] = [];
    const seen = new Set<number>();
    for (const raw of params.itemNames.slice(0, 40)) {
      const hit = findItemInSnapshot(snapshot, String(raw || ''));
      if (hit) {
        if (!seen.has(hit.id)) {
          seen.add(hit.id);
          found.push(hit);
        }
      } else if (String(raw || '').trim()) {
        missingNames.push(String(raw).trim());
      }
    }
    return {
      region: snapshot.region,
      ruleset: snapshot.ruleset,
      faction: snapshot.faction,
      scannedAgeText: snapshot.scannedAgeText,
      ahCutPct: Math.round(snapshot.ahCutRate * 100),
      totalMatched: found.length,
      items: found,
      ...(missingNames.length > 0 ? { missingNames } : {}),
      attribution: 'Data by Umbral Market',
      attributionUrl: 'https://umbralmarket.com/forever',
    };
  }

  // Filter pool from full house snapshot
  const rawQuery = (params.query || '').trim();
  const qLower = rawQuery.toLowerCase();
  const qTokens = qLower.split(/\s+/).filter((t) => t.length >= 2);
  const qualityFilter = params.quality?.trim().toLowerCase();

  const matchesFilters = (it: HouseMarketItem): boolean => {
    if (!it.minBuyoutCopper || it.minBuyoutCopper <= 0 || it.quantity <= 0) return false;
    if (qualityFilter && it.quality.toLowerCase() !== qualityFilter) return false;
    if (typeof params.minQuantity === 'number' && it.quantity < params.minQuantity) return false;
    if (typeof params.minBuyoutCopper === 'number' && it.minBuyoutCopper < params.minBuyoutCopper) {
      return false;
    }
    if (typeof params.maxBuyoutCopper === 'number' && it.minBuyoutCopper > params.maxBuyoutCopper) {
      return false;
    }
    if (
      typeof params.minSoldPerDay === 'number' &&
      (it.soldPerDay ?? 0) < params.minSoldPerDay
    ) {
      return false;
    }
    return true;
  };

  let pool = snapshot.items.filter((it) => {
    if (!matchesFilters(it)) return false;
    if (!qLower) return true;
    const nl = it.name.toLowerCase();
    return nl.includes(qLower) || (qTokens.length > 1 && qTokens.every((t) => nl.includes(t)));
  });

  // Friendly crate alias if nothing matched "supply crate" / "merchant crate"
  if (pool.length === 0 && rawQuery && /crate|supply|supplies/i.test(rawQuery)) {
    pool = snapshot.items.filter(
      (it) => matchesFilters(it) && it.name.toLowerCase().includes('waylaid crate')
    );
  }

  // Mode 2: Generic prefix-pairing join (e.g., "Craftsman's Writ: " -> target, "Pattern: " -> target, "Recipe: " -> target)
  const stripPrefix = params.pairByStripPrefix?.trim();
  if (stripPrefix) {
    const prefixLower = stripPrefix.toLowerCase();
    const pairs: PairedMarketEntry[] = [];
    for (const src of pool) {
      const nl = src.name.toLowerCase();
      if (!nl.startsWith(prefixLower)) continue;
      const targetName = src.name.slice(stripPrefix.length).replace(/^[:\-\s]+/, '').trim();
      if (!targetName) continue;
      const tgt = findItemInSnapshot(snapshot, targetName);
      if (!tgt || !tgt.minBuyoutCopper || tgt.quantity <= 0) continue;
      const combined = (src.minBuyoutCopper || 0) + tgt.minBuyoutCopper;
      const spread = tgt.minBuyoutCopper - (src.minBuyoutCopper || 0);
      pairs.push({
        source: src,
        target: tgt,
        combinedBuyoutCopper: combined,
        combinedBuyoutFormatted: formatCopper(combined),
        spreadTargetMinusSourceCopper: spread,
        spreadTargetMinusSourceFormatted: formatCopper(spread),
      });
    }

    if (params.sortBy === 'spread_highest') {
      pairs.sort((a, b) => b.spreadTargetMinusSourceCopper - a.spreadTargetMinusSourceCopper);
    } else if (params.sortBy === 'most_expensive') {
      pairs.sort((a, b) => b.combinedBuyoutCopper - a.combinedBuyoutCopper);
    } else {
      pairs.sort((a, b) => a.combinedBuyoutCopper - b.combinedBuyoutCopper);
    }

    const slicedPairs = pairs.slice(offset, offset + limit);
    const cardItems: HouseMarketItem[] = [];
    const seenCard = new Set<number>();
    for (const p of slicedPairs.slice(0, 4)) {
      if (!seenCard.has(p.source.id)) {
        seenCard.add(p.source.id);
        cardItems.push(p.source);
      }
      if (!seenCard.has(p.target.id)) {
        seenCard.add(p.target.id);
        cardItems.push(p.target);
      }
    }

    return {
      region: snapshot.region,
      ruleset: snapshot.ruleset,
      faction: snapshot.faction,
      scannedAgeText: snapshot.scannedAgeText,
      ahCutPct: Math.round(snapshot.ahCutRate * 100),
      totalMatched: pairs.length,
      items: cardItems,
      pairedItems: slicedPairs,
      attribution: 'Data by Umbral Market',
      attributionUrl: 'https://umbralmarket.com/forever',
    };
  }

  // Standard sorting across matched items
  const sortBy = params.sortBy || 'cheapest';
  const sorted = [...pool].sort((a, b) => {
    switch (sortBy) {
      case 'most_expensive':
        return (b.minBuyoutCopper ?? 0) - (a.minBuyoutCopper ?? 0);
      case 'discount_vs_market': {
        // Require real market value and non-trivial discount
        const da = a.discountVsMarketPct ?? -999;
        const db = b.discountVsMarketPct ?? -999;
        return db - da;
      }
      case 'highest_volume':
        return (b.soldPerDay ?? 0) - (a.soldPerDay ?? 0) || b.quantity - a.quantity;
      case 'biggest_drop_24h':
        return (a.change24hPct ?? 999) - (b.change24hPct ?? 999);
      case 'biggest_rise_24h':
        return (b.change24hPct ?? -999) - (a.change24hPct ?? -999);
      case 'cheapest':
      default:
        return (a.minBuyoutCopper ?? Infinity) - (b.minBuyoutCopper ?? Infinity);
    }
  });

  return {
    region: snapshot.region,
    ruleset: snapshot.ruleset,
    faction: snapshot.faction,
    scannedAgeText: snapshot.scannedAgeText,
    ahCutPct: Math.round(snapshot.ahCutRate * 100),
    totalMatched: sorted.length,
    items: sorted.slice(offset, offset + limit),
    attribution: 'Data by Umbral Market',
    attributionUrl: 'https://umbralmarket.com/forever',
  };
}

export type BundleInput = {
  label: string;
  category?: string;
  buy: { name: string; qty: number }[];
  sell?: { name: string; qty: number }[];
  vendorCostCopper?: number;
};

export type BundleLineItem = {
  name: string;
  itemId?: number;
  qty: number;
  unitBuyoutCopper?: number;
  unitBuyoutFormatted: string;
  lineTotalCopper?: number;
  lineTotalFormatted: string;
  marketUnitCopper?: number;
  availableQty: number;
  soldPerDay?: number;
  inStock: boolean;
};

export type EvaluatedBundle = {
  label: string;
  category?: string;
  complete: boolean;
  missingItems: string[];
  buyItems: BundleLineItem[];
  sellItems: BundleLineItem[];
  vendorCostCopper: number;
  totalBuyCopper: number;
  totalBuyFormatted: string;
  grossSellCopper?: number;
  grossSellFormatted?: string;
  ahCutCopper?: number;
  netSellCopper?: number;
  netSellFormatted?: string;
  netProfitCopper?: number;
  netProfitFormatted?: string;
  marginPct?: number;
  minSellSoldPerDay?: number;
};

export async function calculateAhBundles(params: {
  bundles: BundleInput[];
  sortBy?: 'cheapest_buy' | 'highest_profit' | 'highest_margin' | 'best_sell_value';
  region?: string;
  ruleset?: string;
  faction?: string;
}): Promise<{
  region: string;
  ruleset: string;
  faction: string;
  scannedAgeText: string;
  ahCutPct: number;
  rankedBundles: EvaluatedBundle[];
  bestByCategory?: Record<string, EvaluatedBundle[]>;
  cardItems: AuctionItemPrice[];
  attribution: string;
  attributionUrl: string;
}> {
  const snapshot = await loadHouseSnapshot({
    region: params.region,
    ruleset: params.ruleset,
    faction: params.faction,
  });

  if (!snapshot) {
    throw new Error('Could not load live WoW: Forever Auction House snapshot from Umbral Market.');
  }

  const evaluated: EvaluatedBundle[] = [];
  const referencedItemsById = new Map<number, AuctionItemPrice>();

  for (const b of params.bundles.slice(0, 40)) {
    const missingItems: string[] = [];
    let totalBuyCopper = Math.max(0, Math.round(Number(b.vendorCostCopper || 0)));

    const buyLines: BundleLineItem[] = (b.buy || []).map((entry) => {
      const qty = Math.max(1, Math.round(Number(entry.qty || 1)));
      const hit = findItemInSnapshot(snapshot, String(entry.name || ''));
      if (!hit || !hit.minBuyoutCopper || hit.quantity < qty) {
        const why = !hit || !hit.minBuyoutCopper
          ? `${entry.name} (not listed)`
          : `${entry.name} (need ${qty}, only ${hit.quantity} avail)`;
        missingItems.push(why);
        return {
          name: hit?.name || entry.name,
          itemId: hit?.id,
          qty,
          unitBuyoutCopper: hit?.minBuyoutCopper,
          unitBuyoutFormatted: hit?.minBuyoutFormatted || 'Not listed',
          lineTotalCopper: hit?.minBuyoutCopper ? hit.minBuyoutCopper * qty : undefined,
          lineTotalFormatted: hit?.minBuyoutCopper ? formatCopper(hit.minBuyoutCopper * qty) : 'Unavailable',
          marketUnitCopper: hit?.marketCopper,
          availableQty: hit?.quantity || 0,
          soldPerDay: hit?.soldPerDay,
          inStock: false,
        };
      }
      const lineTotal = hit.minBuyoutCopper * qty;
      totalBuyCopper += lineTotal;
      referencedItemsById.set(hit.id, hit);
      return {
        name: hit.name,
        itemId: hit.id,
        qty,
        unitBuyoutCopper: hit.minBuyoutCopper,
        unitBuyoutFormatted: hit.minBuyoutFormatted,
        lineTotalCopper: lineTotal,
        lineTotalFormatted: formatCopper(lineTotal),
        marketUnitCopper: hit.marketCopper,
        availableQty: hit.quantity,
        soldPerDay: hit.soldPerDay,
        inStock: true,
      };
    });

    const hasSell = Array.isArray(b.sell) && b.sell.length > 0;
    let grossSellCopper = 0;
    let minSellSoldPerDay: number | undefined;
    const sellLines: BundleLineItem[] = (b.sell || []).map((entry) => {
      const qty = Math.max(1, Math.round(Number(entry.qty || 1)));
      const hit = findItemInSnapshot(snapshot, String(entry.name || ''));
      // For selling, estimate realistic sell price using lowest buyout (or market value if none listed)
      const sellUnit = hit?.minBuyoutCopper || hit?.marketCopper;
      if (!hit || !sellUnit) {
        missingItems.push(`Sell target: ${entry.name} (no AH price)`);
        return {
          name: hit?.name || entry.name,
          itemId: hit?.id,
          qty,
          unitBuyoutFormatted: 'No AH data',
          lineTotalFormatted: 'No AH data',
          availableQty: hit?.quantity || 0,
          inStock: false,
        };
      }
      const lineTotal = sellUnit * qty;
      grossSellCopper += lineTotal;
      referencedItemsById.set(hit.id, hit);
      if (typeof hit.soldPerDay === 'number') {
        minSellSoldPerDay =
          minSellSoldPerDay === undefined
            ? hit.soldPerDay
            : Math.min(minSellSoldPerDay, hit.soldPerDay);
      }
      return {
        name: hit.name,
        itemId: hit.id,
        qty,
        unitBuyoutCopper: sellUnit,
        unitBuyoutFormatted: formatCopper(sellUnit),
        lineTotalCopper: lineTotal,
        lineTotalFormatted: formatCopper(lineTotal),
        marketUnitCopper: hit.marketCopper,
        availableQty: hit.quantity,
        soldPerDay: hit.soldPerDay,
        inStock: true,
      };
    });

    const complete = missingItems.length === 0;
    const ahCutCopper = hasSell ? Math.round(grossSellCopper * snapshot.ahCutRate) : undefined;
    const netSellCopper =
      hasSell && ahCutCopper !== undefined ? grossSellCopper - ahCutCopper : undefined;
    const netProfitCopper =
      netSellCopper !== undefined ? netSellCopper - totalBuyCopper : undefined;
    const marginPct =
      netProfitCopper !== undefined && totalBuyCopper > 0
        ? Math.round((netProfitCopper / totalBuyCopper) * 1000) / 10
        : undefined;

    evaluated.push({
      label: b.label,
      ...(b.category ? { category: b.category } : {}),
      complete,
      missingItems,
      buyItems: buyLines,
      sellItems: sellLines,
      vendorCostCopper: Math.max(0, Math.round(Number(b.vendorCostCopper || 0))),
      totalBuyCopper,
      totalBuyFormatted: formatCopper(totalBuyCopper),
      ...(hasSell
        ? {
            grossSellCopper,
            grossSellFormatted: formatCopper(grossSellCopper),
            ahCutCopper,
            netSellCopper,
            netSellFormatted: formatCopper(netSellCopper),
            netProfitCopper,
            netProfitFormatted: formatCopper(netProfitCopper),
            marginPct,
            ...(minSellSoldPerDay !== undefined ? { minSellSoldPerDay } : {}),
          }
        : {}),
    });
  }

  const sortBy = params.sortBy || (evaluated.some((e) => e.sellItems.length > 0) ? 'highest_profit' : 'cheapest_buy');
  const comparator = (a: EvaluatedBundle, b: EvaluatedBundle): number => {
    if (a.complete !== b.complete) return a.complete ? -1 : 1;
    switch (sortBy) {
      case 'highest_profit':
        return (b.netProfitCopper ?? -Infinity) - (a.netProfitCopper ?? -Infinity);
      case 'highest_margin':
        return (b.marginPct ?? -Infinity) - (a.marginPct ?? -Infinity);
      case 'best_sell_value':
        return (b.netSellCopper ?? -Infinity) - (a.netSellCopper ?? -Infinity);
      case 'cheapest_buy':
      default:
        return a.totalBuyCopper - b.totalBuyCopper;
    }
  };

  evaluated.sort(comparator);

  // Optional grouping by category
  const hasCategories = evaluated.some((e) => Boolean(e.category));
  let bestByCategory: Record<string, EvaluatedBundle[]> | undefined;
  if (hasCategories) {
    bestByCategory = {};
    for (const e of evaluated) {
      const cat = e.category || 'Other';
      const arr = bestByCategory[cat] || [];
      arr.push(e);
      bestByCategory[cat] = arr;
    }
    for (const cat of Object.keys(bestByCategory)) {
      bestByCategory[cat] = bestByCategory[cat].sort(comparator).slice(0, 3);
    }
  }

  // Pick the top winning items for the inline AH card
  const winners = hasCategories && bestByCategory
    ? Object.values(bestByCategory).map((list) => list[0]).filter(Boolean)
    : evaluated.slice(0, 3);

  const cardItems: AuctionItemPrice[] = [];
  const seenIds = new Set<number>();
  for (const w of winners) {
    for (const line of [...w.buyItems, ...w.sellItems]) {
      if (line.itemId && !seenIds.has(line.itemId)) {
        const ref = referencedItemsById.get(line.itemId);
        if (ref) {
          seenIds.add(line.itemId);
          cardItems.push(ref);
        }
      }
      if (cardItems.length >= 6) break;
    }
    if (cardItems.length >= 6) break;
  }

  return {
    region: snapshot.region,
    ruleset: snapshot.ruleset,
    faction: snapshot.faction,
    scannedAgeText: snapshot.scannedAgeText,
    ahCutPct: Math.round(snapshot.ahCutRate * 100),
    rankedBundles: evaluated.slice(0, 15),
    ...(bestByCategory ? { bestByCategory } : {}),
    cardItems,
    attribution: 'Data by Umbral Market',
    attributionUrl: 'https://umbralmarket.com/forever',
  };
}

// ---------- Fallback single-item endpoints & backwards-compatible helpers ----------

async function searchUmbralItems(query: string, limit = 8): Promise<any[]> {
  const key = `${query.trim().toLowerCase()}:${limit}`;
  const cached = SEARCH_CACHE.get(key);
  if (cached && Date.now() - cached.fetchedAt < FALLBACK_CACHE_TTL_MS) {
    return cached.value;
  }
  const data = await fetchUmbralJson(
    `/search?q=${encodeURIComponent(query.trim())}&limit=${limit}`,
    8000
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
  if (cached && Date.now() - cached.fetchedAt < FALLBACK_CACHE_TTL_MS) {
    return cached.value;
  }
  const data = await fetchUmbralJson(`/item/${itemId}?region=${region}`, 8000);
  if (data && data.item) {
    ITEM_CACHE.set(key, { value: data, fetchedAt: Date.now() });
  }
  return data;
}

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

async function searchAuctionPricesFallback(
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
  const res = await queryAuctionMarket({
    query: rawQuery,
    region: options?.region,
    ruleset: options?.ruleset,
    faction: options?.faction,
    limit: options?.limit ?? 8,
  });
  return {
    query: rawQuery.trim(),
    region: res.region,
    ruleset: res.ruleset,
    faction: res.faction,
    items: res.items,
    attribution: res.attribution,
    attributionUrl: res.attributionUrl,
  };
}

export async function lookupSingleAuctionItem(
  itemName: string,
  options?: { region?: string; ruleset?: string; faction?: string }
): Promise<AuctionItemPrice | null> {
  const snapshot = await loadHouseSnapshot(options);
  if (snapshot) {
    const hit = findItemInSnapshot(snapshot, itemName);
    if (hit) return hit;
  }
  const res = await searchAuctionPricesFallback(itemName, { ...options, limit: 5 });
  if (res.items.length === 0) return null;
  const lower = itemName.trim().toLowerCase();
  const exact = res.items.find((i) => i.name.toLowerCase() === lower);
  return exact || res.items[0];
}
