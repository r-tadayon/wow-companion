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
