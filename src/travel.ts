import AsyncStorage from '@react-native-async-storage/async-storage';

const TRAVEL_CACHE_KEY = 'wow_forever_atlas_travel_v1';
const TRAVEL_CACHE_TTL_MS = 12 * 60 * 60 * 1000;

type AtlasMapRow = {
  uiMapID: number;
  name: string;
  parentUiMapID?: number;
  type?: string;
  parentRect?: [number, number, number, number];
  region?: [number, number, number, number, number];
};

type AtlasTaxiRow = {
  name: string;
  zone: number;
  zx: number;
  zy: number;
  c: number;
  x: number;
  y: number;
  faction: string;
  npc?: [string, string, number];
  master?: [string, string, number];
};

type AtlasPoiRow = {
  kind: string;
  name: string;
  sub?: string | null;
  zone: number;
  zx: number;
  zy: number;
  c: number;
  x: number;
  y: number;
  faction?: string;
  dest?: number;
};

type CachedAtlasBundle = {
  fetchedAt: number;
  build: string;
  maps: AtlasMapRow[];
  taxi: AtlasTaxiRow[];
  pois: AtlasPoiRow[];
};

export type VerifiedFlightPathResult = {
  name: string;
  zone: string;
  uimapId: number;
  x: number;
  y: number;
  faction: string;
  npcName?: string;
  npcTitle?: string;
  yards: number;
  sameZone: boolean;
  mapTag: string;
};

export type VerifiedTravelPoiResult = {
  kind: string;
  name: string;
  zone: string;
  uimapId: number;
  x: number;
  y: number;
  faction: string;
  yards: number;
  mapTag: string;
};

let memBundle: CachedAtlasBundle | null = null;

function stripWindowAssign(jsText: string, varName: string): any {
  const re = new RegExp(`^\\s*window\\.${varName}\\s*=\\s*`);
  const cleaned = jsText.replace(re, '').replace(/;\s*$/, '');
  return JSON.parse(cleaned);
}

async function loadAtlasBundle(): Promise<CachedAtlasBundle> {
  if (memBundle && Date.now() - memBundle.fetchedAt < TRAVEL_CACHE_TTL_MS) {
    return memBundle;
  }

  try {
    const raw = await AsyncStorage.getItem(TRAVEL_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as CachedAtlasBundle;
      if (
        parsed &&
        Array.isArray(parsed.maps) &&
        Array.isArray(parsed.taxi) &&
        Date.now() - parsed.fetchedAt < TRAVEL_CACHE_TTL_MS
      ) {
        memBundle = parsed;
        return parsed;
      }
    }
  } catch {}

  const [ptsRes, mapsRes] = await Promise.all([
    fetch('https://foreverwowmap.com/data/points.js', {
      headers: { Accept: 'application/javascript, text/plain, */*' },
    }),
    fetch('https://foreverwowmap.com/data/maps.js', {
      headers: { Accept: 'application/javascript, text/plain, */*' },
    }),
  ]);

  if (!ptsRes.ok || !mapsRes.ok) {
    throw new Error(`Could not load WoW: Forever map data (HTTP ${ptsRes.status}/${mapsRes.status}).`);
  }

  const [ptsTxt, mapsTxt] = await Promise.all([ptsRes.text(), mapsRes.text()]);
  const pts = stripWindowAssign(ptsTxt, 'ATLAS_POINTS');
  const maps: AtlasMapRow[] = stripWindowAssign(mapsTxt, 'ATLAS_MAPS');

  const bundle: CachedAtlasBundle = {
    fetchedAt: Date.now(),
    build: String(pts?.build || 'WoW: Forever'),
    maps: Array.isArray(maps) ? maps : [],
    taxi: Array.isArray(pts?.taxi) ? pts.taxi : [],
    pois: Array.isArray(pts?.pois) ? pts.pois : [],
  };

  memBundle = bundle;
  try {
    await AsyncStorage.setItem(TRAVEL_CACHE_KEY, JSON.stringify(bundle));
  } catch {}
  return bundle;
}

function normZone(s: string): string {
  return s.trim().toLowerCase().replace(/^the\s+/, '').replace(/[^a-z0-9]/g, '');
}

function continentYardsSpan(continentMap?: AtlasMapRow): { widthYards: number; heightYards: number } {
  const reg = continentMap?.region;
  if (Array.isArray(reg) && reg.length >= 5) {
    // Blizzard region array: [instanceId, bottomY, rightX, topY, leftX]
    const heightYards = Math.abs(reg[3] - reg[1]);
    const widthYards = Math.abs(reg[4] - reg[2]);
    if (widthYards > 1000 && heightYards > 1000) {
      return { widthYards, heightYards };
    }
  }
  return { widthYards: 35000, heightYards: 24000 };
}

function factionMatches(entryFaction: string | undefined, playerFaction: string): boolean {
  const ef = (entryFaction || 'neutral').toLowerCase();
  const pf = (playerFaction || '').toLowerCase();
  if (!pf || pf === 'both') return true;
  if (ef === 'neutral' || ef === 'both' || ef === '') return true;
  return ef === pf;
}

export async function findNearestFlightPaths(opts: {
  uimapId?: number;
  zoneName?: string;
  x?: number;
  y?: number;
  faction?: string;
  limit?: number;
}): Promise<{
  build: string;
  fromZone: string;
  fromUimapId: number;
  fromX: number;
  fromY: number;
  faction: string;
  nearestFlightPaths: VerifiedFlightPathResult[];
  inZoneFlightPaths: VerifiedFlightPathResult[];
  nearbyTravelPois: VerifiedTravelPoiResult[];
}> {
  const bundle = await loadAtlasBundle();
  const mapById = new Map<number, AtlasMapRow>(bundle.maps.map((m) => [m.uiMapID, m]));

  let originMap: AtlasMapRow | undefined;
  if (opts.uimapId && mapById.has(opts.uimapId)) {
    originMap = mapById.get(opts.uimapId);
  }
  if (!originMap && opts.zoneName) {
    const target = normZone(opts.zoneName);
    originMap =
      bundle.maps.find((m) => normZone(m.name) === target) ||
      bundle.maps.find((m) => normZone(m.name).includes(target) || target.includes(normZone(m.name)));
  }

  if (!originMap) {
    throw new Error(
      `Could not match zone "${opts.zoneName || opts.uimapId || ''}" in WoW: Forever map data.`
    );
  }

  const fromX =
    typeof opts.x === 'number' && Number.isFinite(opts.x)
      ? Math.max(0, Math.min(100, Math.round(opts.x * 10) / 10))
      : 50;
  const fromY =
    typeof opts.y === 'number' && Number.isFinite(opts.y)
      ? Math.max(0, Math.min(100, Math.round(opts.y * 10) / 10))
      : 50;

  const faction = (opts.faction || 'Alliance').trim();
  const continentId = originMap.parentUiMapID || 0;
  const continentMap = mapById.get(continentId);
  const { widthYards, heightYards } = continentYardsSpan(continentMap);

  // Convert player's zone (x, y) into continent-space (cx, cy)
  let cx: number | null = null;
  let cy: number | null = null;
  if (Array.isArray(originMap.parentRect) && originMap.parentRect.length === 4) {
    const [x0, y0, x1, y1] = originMap.parentRect;
    cx = x0 + (fromX / 100) * (x1 - x0);
    cy = y0 + (fromY / 100) * (y1 - y0);
  }

  const calcYards = (tx: number, ty: number, sameZoneFallback?: { zx: number; zy: number }) => {
    if (cx !== null && cy !== null) {
      const dx = ((tx - cx) / 100) * widthYards;
      const dy = ((ty - cy) / 100) * heightYards;
      return Math.round(Math.hypot(dx, dy));
    }
    if (sameZoneFallback) {
      return Math.round(Math.hypot(sameZoneFallback.zx - fromX, sameZoneFallback.zy - fromY) * 45);
    }
    return 99999;
  };

  const toFpResult = (t: AtlasTaxiRow): VerifiedFlightPathResult => {
    const zoneName = mapById.get(t.zone)?.name || t.name.split(',')[1]?.trim() || 'Azeroth';
    const rx = Math.round(t.zx * 10) / 10;
    const ry = Math.round(t.zy * 10) / 10;
    const npcTuple = t.npc || t.master;
    const npcName = npcTuple?.[0];
    const npcTitle = npcTuple?.[1];
    const label = `${t.name} Flight Master`;
    return {
      name: t.name,
      zone: zoneName,
      uimapId: t.zone,
      x: rx,
      y: ry,
      faction: t.faction,
      ...(npcName ? { npcName } : {}),
      ...(npcTitle ? { npcTitle } : {}),
      yards: calcYards(t.x, t.y, t.zone === originMap!.uiMapID ? { zx: t.zx, zy: t.zy } : undefined),
      sameZone: t.zone === originMap!.uiMapID,
      mapTag: `[[map:${t.zone}|${rx}|${ry}|${zoneName}|${label}]]`,
    };
  };

  const eligibleTaxis = bundle.taxi.filter((t) => {
    if (!factionMatches(t.faction, faction)) return false;
    if (continentId && t.c) return t.c === continentId;
    return t.zone === originMap!.uiMapID;
  });

  const ranked = eligibleTaxis
    .map(toFpResult)
    .sort((a, b) => a.yards - b.yards);

  const limit = Math.max(1, Math.min(8, opts.limit || 4));
  const nearestFlightPaths = ranked.slice(0, limit);
  const inZoneFlightPaths = ranked.filter((fp) => fp.sameZone);

  const nearbyTravelPois = bundle.pois
    .filter((p) => {
      if (!['boat', 'zeppelin', 'portal', 'tram'].includes(String(p.kind || '').toLowerCase())) {
        return false;
      }
      if (!factionMatches(p.faction, faction)) return false;
      if (continentId && p.c) return p.c === continentId;
      return p.zone === originMap!.uiMapID;
    })
    .map((p): VerifiedTravelPoiResult => {
      const zoneName = mapById.get(p.zone)?.name || 'Azeroth';
      const rx = Math.round(p.zx * 10) / 10;
      const ry = Math.round(p.zy * 10) / 10;
      return {
        kind: p.kind,
        name: p.name,
        zone: zoneName,
        uimapId: p.zone,
        x: rx,
        y: ry,
        faction: p.faction || 'neutral',
        yards: calcYards(p.x, p.y, p.zone === originMap!.uiMapID ? { zx: p.zx, zy: p.zy } : undefined),
        mapTag: `[[map:${p.zone}|${rx}|${ry}|${zoneName}|${p.name}]]`,
      };
    })
    .sort((a, b) => a.yards - b.yards)
    .slice(0, 3);

  return {
    build: bundle.build,
    fromZone: originMap.name,
    fromUimapId: originMap.uiMapID,
    fromX,
    fromY,
    faction,
    nearestFlightPaths,
    inZoneFlightPaths,
    nearbyTravelPois,
  };
}

// ---------- Live WoW: Forever NPC Index (15,500+ verified NPCs & coordinates) ----------

type RawNpcEntry = [string, string, number, ...number[]];

export type VerifiedForeverNpc = {
  id: number;
  name: string;
  title: string;
  faction: 'Alliance' | 'Horde' | 'Neutral';
  zone: string;
  uimapId: number;
  x: number;
  y: number;
  yards?: number;
  isForeverNew: boolean;
  mapTag: string;
};

let memNpcIndex: { fetchedAt: number; entries: { id: number; raw: RawNpcEntry }[] } | null = null;

function mapNpcFaction(code: number | string | undefined): 'Alliance' | 'Horde' | 'Neutral' {
  if (code === 1 || String(code).toLowerCase() === 'alliance') return 'Alliance';
  if (code === 2 || String(code).toLowerCase() === 'horde') return 'Horde';
  return 'Neutral';
}

function normText(s: string): string {
  return s.trim().toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

async function loadNpcIndex(): Promise<{ id: number; raw: RawNpcEntry }[]> {
  if (memNpcIndex && Date.now() - memNpcIndex.fetchedAt < TRAVEL_CACHE_TTL_MS) {
    return memNpcIndex.entries;
  }

  const res = await fetch('https://foreverwowmap.com/data/npc-index.js', {
    headers: { Accept: 'application/javascript, text/plain, */*' },
  });
  if (!res.ok) {
    throw new Error(`Could not load WoW: Forever NPC index (HTTP ${res.status}).`);
  }
  const txt = await res.text();
  const parsed = stripWindowAssign(txt, 'ATLAS_NPC_INDEX');
  const rawMap: Record<string, RawNpcEntry> = parsed?.npcs || {};

  // Build set of normalized names that have newer WoW: Forever (ID >= 245000) spawns,
  // so legacy 2024 SoD duplicates (ID 210000-239999) in old capital cities are filtered out.
  const foreverNamesWithSpawns = new Set<string>();
  const allRows: { id: number; raw: RawNpcEntry }[] = [];

  for (const [idStr, raw] of Object.entries(rawMap)) {
    const id = Number(idStr);
    if (!Number.isFinite(id) || !Array.isArray(raw) || raw.length < 6) continue;
    const name = String(raw[0] || '').trim();
    const title = String(raw[1] || '').trim();
    if (!name || name.toLowerCase() === 'unknown') continue;
    if (title.toLowerCase().includes('ptr -') || title.toLowerCase().startsWith('ptr ')) continue;
    if (id >= 245000) {
      foreverNamesWithSpawns.add(normText(name));
    }
    allRows.push({ id, raw });
  }

  const deduped = allRows.filter(({ id, raw }) => {
    // Drop legacy SoD 210k-239k copies when a newer WoW: Forever >= 245k spawn exists for that exact NPC
    if (id >= 210000 && id < 245000 && foreverNamesWithSpawns.has(normText(String(raw[0] || '')))) {
      return false;
    }
    return true;
  });

  memNpcIndex = { fetchedAt: Date.now(), entries: deduped };
  return deduped;
}

function expandForeverNpcQueries(query: string): string[] {
  const q = normText(query);
  const terms = [q];
  if (
    q.includes('waylaid') ||
    q.includes('crate') ||
    q.includes('commerce authority') ||
    q.includes('durotar supply') ||
    q.includes('merchant faction') ||
    q.includes('supply officer')
  ) {
    terms.push('inventory intake', 'supply officer', 'contract coordinator');
  }
  return Array.from(new Set(terms.filter(Boolean)));
}

export async function searchForeverNpcs(opts: {
  query: string;
  zoneName?: string;
  uimapId?: number;
  faction?: string;
  fromUimapId?: number;
  fromX?: number;
  fromY?: number;
  limit?: number;
}): Promise<{
  query: string;
  results: VerifiedForeverNpc[];
}> {
  const [bundle, npcEntries] = await Promise.all([loadAtlasBundle(), loadNpcIndex()]);
  const mapById = new Map<number, AtlasMapRow>(bundle.maps.map((m) => [m.uiMapID, m]));

  // Optional zone filter
  let filterMapId: number | undefined = opts.uimapId;
  if (!filterMapId && opts.zoneName) {
    const target = normZone(opts.zoneName);
    const matchedMap =
      bundle.maps.find((m) => normZone(m.name) === target) ||
      bundle.maps.find((m) => normZone(m.name).includes(target));
    if (matchedMap) filterMapId = matchedMap.uiMapID;
  }

  // Optional distance reference from player's current pinned location
  const originMap = opts.fromUimapId ? mapById.get(opts.fromUimapId) : undefined;
  const originContId = originMap?.parentUiMapID || 0;
  const originCont = originContId ? mapById.get(originContId) : undefined;
  const { widthYards, heightYards } = continentYardsSpan(originCont);
  let originCx: number | null = null;
  let originCy: number | null = null;
  if (originMap?.parentRect) {
    const [x0, y0, x1, y1] = originMap.parentRect;
    const fx = typeof opts.fromX === 'number' ? opts.fromX : 50;
    const fy = typeof opts.fromY === 'number' ? opts.fromY : 50;
    originCx = x0 + (fx / 100) * (x1 - x0);
    originCy = y0 + (fy / 100) * (y1 - y0);
  }

  const estimateYards = (spotMapId: number, sx: number, sy: number): number | undefined => {
    if (originCx === null || originCy === null) return undefined;
    const spotMap = mapById.get(spotMapId);
    if (!spotMap?.parentRect || spotMap.parentUiMapID !== originContId) return undefined;
    const [x0, y0, x1, y1] = spotMap.parentRect;
    const cx = x0 + (sx / 100) * (x1 - x0);
    const cy = y0 + (sy / 100) * (y1 - y0);
    const dx = ((cx - originCx) / 100) * widthYards;
    const dy = ((cy - originCy) / 100) * heightYards;
    return Math.round(Math.hypot(dx, dy));
  };

  const expandedQueries = expandForeverNpcQueries(opts.query);
  const primaryQuery = normText(opts.query);
  const primaryWords = primaryQuery.split(' ').filter((w) => w.length >= 2);
  const playerFaction = (opts.faction || '').trim().toLowerCase();

  type ScoredNpc = VerifiedForeverNpc & { score: number };
  const matches: ScoredNpc[] = [];

  for (const { id, raw } of npcEntries) {
    const name = String(raw[0] || '').trim();
    const title = String(raw[1] || '').trim();
    const npcFaction = mapNpcFaction(raw[2]);

    if (playerFaction && playerFaction !== 'both') {
      if (npcFaction !== 'Neutral' && npcFaction.toLowerCase() !== playerFaction) continue;
    }

    const normName = normText(name);
    const normTitle = normText(title);
    const combined = `${normName} ${normTitle}`.trim();

    let score = 0;
    if (normName === primaryQuery) score += 120;
    else if (normName.includes(primaryQuery) && primaryQuery.length >= 3) score += 85;
    else if (normTitle && normTitle === primaryQuery) score += 80;
    else if (expandedQueries.some((eq) => eq.length >= 3 && (normName.includes(eq) || normTitle.includes(eq)))) {
      score += 65;
    } else if (primaryWords.length >= 2 && primaryWords.every((w) => combined.includes(w))) {
      score += 55;
    }

    if (score === 0) continue;

    // Bonus for WoW: Forever custom NPCs (ID >= 245000)
    if (id >= 245000) score += 20;

    // Pick best spawn spot for this NPC (matching filterMapId if given, else closest to player)
    const spots: { ui: number; x: number; y: number; yards?: number }[] = [];
    for (let i = 3; i + 2 < raw.length; i += 3) {
      const ui = Number(raw[i]);
      const sx = Math.round(Number(raw[i + 1]) * 10) / 10;
      const sy = Math.round(Number(raw[i + 2]) * 10) / 10;
      if (!mapById.has(ui)) continue;
      if (filterMapId && ui !== filterMapId) continue;
      spots.push({ ui, x: sx, y: sy, yards: estimateYards(ui, sx, sy) });
    }
    if (spots.length === 0) continue;

    spots.sort((a, b) => (a.yards ?? 999999) - (b.yards ?? 999999));
    const best = spots[0];
    const zoneName = mapById.get(best.ui)?.name || `Zone ${best.ui}`;
    const label = title ? `${name} (${title})` : name;

    matches.push({
      id,
      name,
      title,
      faction: npcFaction,
      zone: zoneName,
      uimapId: best.ui,
      x: best.x,
      y: best.y,
      ...(best.yards !== undefined ? { yards: best.yards } : {}),
      isForeverNew: id >= 245000,
      mapTag: `[[map:${best.ui}|${best.x}|${best.y}|${zoneName}|${label}]]`,
      score,
    });
  }

  matches.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return (a.yards ?? 999999) - (b.yards ?? 999999);
  });

  const limit = Math.max(1, Math.min(12, opts.limit || 8));
  const results: VerifiedForeverNpc[] = matches.slice(0, limit).map(({ score: _s, ...rest }) => rest);
  return { query: opts.query, results };
}

const NPC_LIKE_LABEL_RE =
  /\b(officer|vendor|merchant|quartermaster|trainer|innkeeper|auctioneer|master|smith|coordinator|intake|broker|warden|captain|commander|sergeant|marshal|elder|lady|lord|baron|chief|quest\s*giver)\b/i;

export async function verifyForeverPin(opts: {
  label: string;
  zone: string;
  uimapId: number;
  x: number;
  y: number;
  faction?: string;
}): Promise<
  | {
      verified: true;
      snapped: boolean;
      zone: string;
      uimapId: number;
      x: number;
      y: number;
      label: string;
      source: string;
    }
  | {
      verified: false;
      reason: string;
    }
> {
  const cleanLabel = opts.label.trim();
  const [bundle, npcEntries] = await Promise.all([loadAtlasBundle(), loadNpcIndex()]);
  const mapById = new Map<number, AtlasMapRow>(bundle.maps.map((m) => [m.uiMapID, m]));
  const normLabel = normText(cleanLabel);

  // 1. Check verified flight masters first
  const taxiHit = bundle.taxi.find((t) => {
    if (!factionMatches(t.faction, opts.faction || '')) return false;
    const tn = normText(t.name);
    const npcN = t.npc?.[0] ? normText(t.npc[0]) : '';
    return (
      normLabel.includes(tn.split(',')[0]) && tn.split(',')[0].length >= 4 ||
      (npcN.length >= 4 && normLabel.includes(npcN))
    );
  });
  if (taxiHit) {
    const zName = mapById.get(taxiHit.zone)?.name || opts.zone;
    return {
      verified: true,
      snapped: true,
      zone: zName,
      uimapId: taxiHit.zone,
      x: Math.round(taxiHit.zx * 10) / 10,
      y: Math.round(taxiHit.zy * 10) / 10,
      label: taxiHit.npc?.[0] ? `${taxiHit.name} (${taxiHit.npc[0]})` : taxiHit.name,
      source: 'WoW: Forever Flight Masters',
    };
  }

  // 2. Check verified POIs (dungeons, boats, zeppelins, portals)
  const poiHit = bundle.pois.find((p) => {
    const pn = normText(p.name);
    return pn.length >= 4 && (normLabel === pn || normLabel.includes(pn) || pn.includes(normLabel));
  });
  if (poiHit) {
    const zName = mapById.get(poiHit.zone)?.name || opts.zone;
    return {
      verified: true,
      snapped: true,
      zone: zName,
      uimapId: poiHit.zone,
      x: Math.round(poiHit.zx * 10) / 10,
      y: Math.round(poiHit.zy * 10) / 10,
      label: poiHit.name,
      source: 'WoW: Forever POIs',
    };
  }

  // 3. Check live WoW: Forever 15,500+ NPC index
  const strippedLabel = normText(
    cleanLabel
      .replace(/<[^>]+>/g, ' ')
      .replace(/\([^)]*\)/g, ' ')
      .replace(/\b(supply officer|inventory intake|contract coordinator|flight master|quartermaster|vendor|trainer)\b/gi, ' ')
  );

  const playerFaction = (opts.faction || '').trim().toLowerCase();
  let bestNpc: { id: number; name: string; title: string; ui: number; x: number; y: number; score: number } | null = null;

  for (const { id, raw } of npcEntries) {
    const name = String(raw[0] || '').trim();
    const title = String(raw[1] || '').trim();
    const npcFac = mapNpcFaction(raw[2]);
    if (playerFaction && playerFaction !== 'both' && npcFac !== 'Neutral' && npcFac.toLowerCase() !== playerFaction) {
      continue;
    }
    const nn = normText(name);
    let score = 0;
    if (nn === normLabel || (strippedLabel.length >= 4 && nn === strippedLabel)) {
      score = 120;
    } else if (nn.length >= 5 && normLabel.includes(nn)) {
      score = 90;
    }
    if (score === 0) continue;
    if (id >= 245000) score += 25;

    // Pick spawn matching requested uimapId if possible, else first valid spawn
    let chosen: { ui: number; x: number; y: number } | null = null;
    for (let i = 3; i + 2 < raw.length; i += 3) {
      const ui = Number(raw[i]);
      if (!mapById.has(ui)) continue;
      const candidate = {
        ui,
        x: Math.round(Number(raw[i + 1]) * 10) / 10,
        y: Math.round(Number(raw[i + 2]) * 10) / 10,
      };
      if (!chosen || ui === opts.uimapId) {
        chosen = candidate;
        if (ui === opts.uimapId) break;
      }
    }
    if (!chosen) continue;
    if (chosen.ui === opts.uimapId) score += 10;

    if (!bestNpc || score > bestNpc.score) {
      bestNpc = { id, name, title, ...chosen, score };
    }
  }

  if (bestNpc) {
    const zName = mapById.get(bestNpc.ui)?.name || opts.zone;
    return {
      verified: true,
      snapped: true,
      zone: zName,
      uimapId: bestNpc.ui,
      x: bestNpc.x,
      y: bestNpc.y,
      label: bestNpc.title ? `${bestNpc.name} (${bestNpc.title})` : bestNpc.name,
      source: 'WoW: Forever Live NPC Index',
    };
  }

  // 4. If label looks like a specific NPC name/title (e.g. "Supply Officer Cutler") and wasn't found in 15,500+ NPCs, REJECT!
  const looksLikeSpecificNpc =
    NPC_LIKE_LABEL_RE.test(cleanLabel) ||
    (/^[A-Z][a-z]+ [A-Z][a-z]+/.test(cleanLabel) &&
      !/\b(entrance|portal|camp|harbor|bay|city|village|keep|fort|hold|inn|district|square|plaza|dock|bridge|crossroads|corners|tower|gate|valley|forest|mountains|woods|marsh|isle|island)\b/i.test(
        cleanLabel
      ));

  if (looksLikeSpecificNpc) {
    return {
      verified: false,
      reason: `"${cleanLabel}" does not exist in the live WoW: Forever NPC database (15,500+ verified NPCs). Do NOT send the player to unverified coordinates! Call find_forever_npc to search real WoW: Forever NPCs, or inform the player that you could not verify that NPC.`,
    };
  }

  // Otherwise allow general landmark / entrance pins when uimapId is a real WoW: Forever map
  const validMap = mapById.get(opts.uimapId);
  if (!validMap) {
    return {
      verified: false,
      reason: `UiMap ID ${opts.uimapId} is not a valid WoW: Forever map.`,
    };
  }

  return {
    verified: true,
    snapped: false,
    zone: validMap.name,
    uimapId: validMap.uiMapID,
    x: Math.max(0, Math.min(100, Math.round(opts.x * 10) / 10)),
    y: Math.max(0, Math.min(100, Math.round(opts.y * 10) / 10)),
    label: cleanLabel,
    source: 'Map Landmark',
  };
}
