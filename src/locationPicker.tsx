import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView, WebViewMessageEvent } from 'react-native-webview';
import { styles } from './styles';

export type PlayerLocationSelection = {
  zone: string;
  uimapId: number;
  x?: number;
  y?: number;
};

export type ForeverZoneEntry = {
  uimapId: number;
  name: string;
  group: 'Cities' | 'Eastern Kingdoms' | 'Kalimdor' | 'WoW: Forever';
  levels?: string;
  aliases?: string;
};

export const FOREVER_ZONES: ForeverZoneEntry[] = [
  // Major Cities
  { uimapId: 1453, name: 'Stormwind City', group: 'Cities', aliases: 'sw alliance' },
  { uimapId: 1455, name: 'Ironforge', group: 'Cities', aliases: 'if alliance' },
  { uimapId: 1457, name: 'Darnassus', group: 'Cities', aliases: 'darn alliance' },
  { uimapId: 1454, name: 'Orgrimmar', group: 'Cities', aliases: 'org horde' },
  { uimapId: 1456, name: 'Thunder Bluff', group: 'Cities', aliases: 'tb horde' },
  { uimapId: 1458, name: 'Undercity', group: 'Cities', aliases: 'uc horde' },

  // WoW: Forever Classic+ Zones
  { uimapId: 2521, name: 'Zephras Isle', group: 'WoW: Forever', levels: '1-12', aliases: 'forever new' },
  { uimapId: 2548, name: 'Riverglades', group: 'WoW: Forever', levels: '35-45', aliases: 'forever ek eastern kingdoms' },
  { uimapId: 2652, name: "Shen'dralas", group: 'WoW: Forever', levels: '35-45', aliases: 'forever kalimdor shendralas' },
  { uimapId: 2482, name: 'Mount Hyjal', group: 'WoW: Forever', levels: '60', aliases: 'forever kalimdor hyjal' },

  // Eastern Kingdoms
  { uimapId: 1429, name: 'Elwynn Forest', group: 'Eastern Kingdoms', levels: '1-10', aliases: 'goldshire northshire' },
  { uimapId: 1426, name: 'Dun Morogh', group: 'Eastern Kingdoms', levels: '1-10', aliases: 'kharanos gnomeregan' },
  { uimapId: 1420, name: 'Tirisfal Glades', group: 'Eastern Kingdoms', levels: '1-10', aliases: 'brill sm scarlet monastery' },
  { uimapId: 1436, name: 'Westfall', group: 'Eastern Kingdoms', levels: '10-20', aliases: 'sentinel hill vc deadmines' },
  { uimapId: 1432, name: 'Loch Modan', group: 'Eastern Kingdoms', levels: '10-20', aliases: 'thelsamar' },
  { uimapId: 1421, name: 'Silverpine Forest', group: 'Eastern Kingdoms', levels: '10-20', aliases: 'sepulcher sfk' },
  { uimapId: 1433, name: 'Redridge Mountains', group: 'Eastern Kingdoms', levels: '15-25', aliases: 'lakeshire' },
  { uimapId: 1431, name: 'Duskwood', group: 'Eastern Kingdoms', levels: '18-30', aliases: 'darkshire' },
  { uimapId: 1437, name: 'Wetlands', group: 'Eastern Kingdoms', levels: '20-30', aliases: 'menethil harbor' },
  { uimapId: 1424, name: 'Hillsbrad Foothills', group: 'Eastern Kingdoms', levels: '20-30', aliases: 'southshore tarren mill' },
  { uimapId: 1416, name: 'Alterac Mountains', group: 'Eastern Kingdoms', levels: '30-40' },
  { uimapId: 1417, name: 'Arathi Highlands', group: 'Eastern Kingdoms', levels: '30-40', aliases: 'refuge pointe hammerfall' },
  { uimapId: 1434, name: 'Stranglethorn Vale', group: 'Eastern Kingdoms', levels: '30-45', aliases: 'stv booty bay gromgol nesingwary rebel camp' },
  { uimapId: 1418, name: 'Badlands', group: 'Eastern Kingdoms', levels: '35-45', aliases: 'kargath uldaman' },
  { uimapId: 1435, name: 'Swamp of Sorrows', group: 'Eastern Kingdoms', levels: '35-45', aliases: 'stonard sunken temple' },
  { uimapId: 1425, name: 'The Hinterlands', group: 'Eastern Kingdoms', levels: '40-50', aliases: 'aerie peak revantusk' },
  { uimapId: 1427, name: 'Searing Gorge', group: 'Eastern Kingdoms', levels: '43-50', aliases: 'thorium point brd' },
  { uimapId: 1419, name: 'Blasted Lands', group: 'Eastern Kingdoms', levels: '45-55', aliases: 'nethergarde' },
  { uimapId: 1428, name: 'Burning Steppes', group: 'Eastern Kingdoms', levels: '50-58', aliases: 'morgans vigil flame crest' },
  { uimapId: 1422, name: 'Western Plaguelands', group: 'Eastern Kingdoms', levels: '51-58', aliases: 'wpl chillwind scholomance' },
  { uimapId: 1423, name: 'Eastern Plaguelands', group: 'Eastern Kingdoms', levels: '53-60', aliases: 'epl lights hope stratholme' },
  { uimapId: 1430, name: 'Deadwind Pass', group: 'Eastern Kingdoms', levels: '55-60', aliases: 'karazhan' },

  // Kalimdor
  { uimapId: 1411, name: 'Durotar', group: 'Kalimdor', levels: '1-10', aliases: 'razor hill senjin' },
  { uimapId: 1412, name: 'Mulgore', group: 'Kalimdor', levels: '1-10', aliases: 'bloodhoof' },
  { uimapId: 1438, name: 'Teldrassil', group: 'Kalimdor', levels: '1-10', aliases: 'dolanaar ruttheran' },
  { uimapId: 1439, name: 'Darkshore', group: 'Kalimdor', levels: '10-20', aliases: 'auberdine' },
  { uimapId: 1413, name: 'The Barrens', group: 'Kalimdor', levels: '10-25', aliases: 'crossroads ratchet camp taurajo wc' },
  { uimapId: 1442, name: 'Stonetalon Mountains', group: 'Kalimdor', levels: '15-27', aliases: 'sun rock stonetalon peak' },
  { uimapId: 1440, name: 'Ashenvale', group: 'Kalimdor', levels: '18-30', aliases: 'astranaar splintertree zoram bfd' },
  { uimapId: 1441, name: 'Thousand Needles', group: 'Kalimdor', levels: '25-35', aliases: 'freewind shimmer flats' },
  { uimapId: 1443, name: 'Desolace', group: 'Kalimdor', levels: '30-40', aliases: 'nijels point shadowprey maraudon' },
  { uimapId: 1445, name: 'Dustwallow Marsh', group: 'Kalimdor', levels: '35-45', aliases: 'theramore brackenwall onyxia' },
  { uimapId: 1444, name: 'Feralas', group: 'Kalimdor', levels: '40-50', aliases: 'feathermoon mojache dire maul' },
  { uimapId: 1446, name: 'Tanaris', group: 'Kalimdor', levels: '40-50', aliases: 'gadgetzan zf zul farrak' },
  { uimapId: 1447, name: 'Azshara', group: 'Kalimdor', levels: '45-55', aliases: 'talrendis valormok' },
  { uimapId: 1448, name: 'Felwood', group: 'Kalimdor', levels: '48-55', aliases: 'talonbranch bloodvenom' },
  { uimapId: 1449, name: "Un'Goro Crater", group: 'Kalimdor', levels: '48-55', aliases: 'marshals refuge ungoro' },
  { uimapId: 1450, name: 'Moonglade', group: 'Kalimdor', aliases: 'nighthaven druid' },
  { uimapId: 1451, name: 'Silithus', group: 'Kalimdor', levels: '55-60', aliases: 'cenarion hold aq' },
  { uimapId: 1452, name: 'Winterspring', group: 'Kalimdor', levels: '55-60', aliases: 'everlook' },
];

function buildMapPickerBridgeJs(initial?: { uimapId?: number; x?: number; y?: number }): string {
  const initJson = JSON.stringify({
    uimapId: initial?.uimapId || 947,
    x: typeof initial?.x === 'number' ? initial.x : null,
    y: typeof initial?.y === 'number' ? initial.y : null,
  });

  return `(function(){
  if (window.__wowLocBridgeInstalled) return;
  window.__wowLocBridgeInstalled = true;

  var INIT = ${initJson};
  var post = function(payload) {
    try {
      if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
        window.ReactNativeWebView.postMessage(JSON.stringify(payload));
      }
    } catch (e) {}
  };

  // Hide site chrome/sidebars so the map fills the modal cleanly for picking
  try {
    var st = document.createElement('style');
    st.innerHTML = [
      'html,body{margin:0!important;padding:0!important;overflow:hidden!important;background:#111317!important;height:100%!important;width:100%!important;}',
      'header,nav,aside,.sidebar,#sidebar,#panel,#panels,#toolbar,#searchBar,#routePanel,#controls,[class*="sidebar"],[class*="Sidebar"],[class*="drawer"],[class*="Drawer"],[class*="toolbar"],[class*="Toolbar"],[id*="panel"],[id*="Panel"],[id*="drawer"],[id*="Drawer"],.leaflet-control-attribution{display:none!important;}',
      '#map,.leaflet-container{position:fixed!important;inset:0!important;width:100%!important;height:100%!important;background:#111317!important;}',
      '#readout{bottom:10px!important;left:10px!important;top:auto!important;font-size:12px!important;pointer-events:none!important;}',
      '.wow-loc-pulse{pointer-events:none!important;}'
    ].join('');
    document.head.appendChild(st);
  } catch (e) {}

  var getMap = function() {
    try { return typeof map !== 'undefined' ? map : window.map; } catch (e) { return window.map; }
  };
  var getL = function() {
    try { return typeof L !== 'undefined' ? L : window.L; } catch (e) { return window.L; }
  };
  var getPct = function() {
    try { return typeof pct === 'function' ? pct : window.pct; } catch (e) { return window.pct; }
  };
  var getZoneOf = function() {
    try { return typeof zoneOf === 'function' ? zoneOf : window.zoneOf; } catch (e) { return window.zoneOf; }
  };
  var getP = function() {
    try { return typeof P === 'function' ? P : window.P; } catch (e) { return window.P; }
  };
  var getUp = function() {
    try { return typeof up === 'function' ? up : window.up; } catch (e) { return window.up; }
  };

  var pinLayer = null;
  var dropVisualPin = function(latlng) {
    try {
      var m = getMap();
      var leaflet = getL();
      if (!m || !leaflet) return;
      if (pinLayer) {
        try { m.removeLayer(pinLayer); } catch (e) {}
      }
      var outer = leaflet.circleMarker(latlng, {
        radius: 13,
        color: '#38bdf8',
        weight: 2.5,
        fillColor: '#38bdf8',
        fillOpacity: 0.22,
        interactive: false
      });
      var inner = leaflet.circleMarker(latlng, {
        radius: 5.5,
        color: '#111317',
        weight: 2,
        fillColor: '#f5b041',
        fillOpacity: 1,
        interactive: false
      });
      pinLayer = leaflet.layerGroup([outer, inner]).addTo(m);
    } catch (e) {}
  };

  var emitCurrentView = function() {
    try {
      if (!window.forevermap || !window.forevermap.getState) return;
      var s = window.forevermap.getState();
      if (s && s.view) {
        post({
          type: 'view',
          uiMapID: s.view.uiMapID,
          name: s.view.name,
          mapType: s.view.type
        });
      }
    } catch (e) {}
  };

  window.__wowCompanionGoTo = function(targetId) {
    try {
      var m = getMap();
      if (pinLayer && m) {
        try { m.removeLayer(pinLayer); } catch (e) {}
        pinLayer = null;
      }
      if (window.forevermap && window.forevermap.goTo) {
        Promise.resolve(window.forevermap.goTo(targetId)).then(function() {
          setTimeout(emitCurrentView, 120);
        });
      }
    } catch (e) {}
  };

  window.__wowCompanionZoomOut = function() {
    try {
      var upFn = getUp();
      if (typeof upFn === 'function') {
        upFn();
        setTimeout(emitCurrentView, 150);
        return;
      }
      if (window.forevermap && window.forevermap.getState) {
        var s = window.forevermap.getState();
        var t = s && s.view ? s.view.type : '';
        if (t === 'zone' || t === 'city') {
          var parentId = s.view.continent === 'Kalimdor' ? 1414 : 1415;
          window.__wowCompanionGoTo(parentId);
        } else {
          window.__wowCompanionGoTo(947);
        }
      }
    } catch (e) {}
  };

  var attach = function() {
    var m = getMap();
    if (!window.forevermap || !m) return false;
    Promise.resolve(window.forevermap.ready).then(function() {
      post({ type: 'ready' });
      try {
        m.invalidateSize();
      } catch (e) {}

      // Navigate to initial zone or Azeroth world map
      var startPromise = INIT.uimapId
        ? Promise.resolve(window.forevermap.goTo(INIT.uimapId)).catch(function(){})
        : Promise.resolve();

      startPromise.then(function() {
        setTimeout(function() {
          try { m.invalidateSize(); } catch (e) {}
          emitCurrentView();
          var pFn = getP();
          if (INIT.x !== null && INIT.y !== null && typeof pFn === 'function') {
            try {
              dropVisualPin(pFn(INIT.x, INIT.y));
            } catch (e) {}
          }
        }, 250);
      });

      m.on('moveend zoomend', function() {
        emitCurrentView();
      });

      m.on('click', function(e) {
        try {
          var s = window.forevermap.getState();
          var v = s && s.view ? s.view : null;
          var inZone = v && (v.type === 'zone' || v.type === 'city');

          var zc = null;
          var pctFn = getPct();
          var zoneOfFn = getZoneOf();
          if (typeof pctFn === 'function' && typeof zoneOfFn === 'function') {
            var c = pctFn(e.latlng);
            zc = zoneOfFn(c);
          }

          if (inZone) {
            var targetMapId = (zc && zc.m && zc.m.uiMapID) ? zc.m.uiMapID : v.uiMapID;
            var targetZone = (zc && zc.m && zc.m.name) ? zc.m.name : v.name;
            var px = (zc && typeof zc.x === 'number') ? Math.round(zc.x * 10) / 10 : null;
            var py = (zc && typeof zc.y === 'number') ? Math.round(zc.y * 10) / 10 : null;
            dropVisualPin(e.latlng);
            post({
              type: 'pin',
              uiMapID: targetMapId,
              zone: targetZone,
              x: px,
              y: py
            });
          } else if (zc && zc.m && zc.m.uiMapID && zc.m.uiMapID !== 947 && zc.m.uiMapID !== 1414 && zc.m.uiMapID !== 1415) {
            // Tapped a zone from continent view — foreverwowmap zooms into it automatically; report the zone
            post({
              type: 'zone_tap',
              uiMapID: zc.m.uiMapID,
              zone: zc.m.name
            });
          }
        } catch (err) {}
      });
    });
    return true;
  };

  if (!attach()) {
    var tries = 0;
    var iv = setInterval(function() {
      tries++;
      if (attach() || tries > 60) clearInterval(iv);
    }, 200);
  }
})();true;`;
}

export function LocationPickerModal({
  visible,
  currentLocation,
  faction,
  onSelectLocation,
  onClearLocation,
  onClose,
}: {
  visible: boolean;
  currentLocation?: PlayerLocationSelection | null;
  faction?: string;
  onSelectLocation: (loc: PlayerLocationSelection) => void;
  onClearLocation: () => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<'map' | 'list'>('map');
  const [search, setSearch] = useState('');
  const [mapReady, setMapReady] = useState(false);
  const [viewType, setViewType] = useState<string>('world');
  const [viewName, setViewName] = useState<string>('Azeroth');
  const [draft, setDraft] = useState<PlayerLocationSelection | null>(currentLocation || null);
  const [pendingMapJumpId, setPendingMapJumpId] = useState<number | null>(null);
  const webViewRef = useRef<any>(null);

  useEffect(() => {
    if (visible) {
      setDraft(currentLocation || null);
      setSearch('');
      setMapReady(false);
      setViewType(currentLocation?.uimapId ? 'zone' : 'world');
      setViewName(currentLocation?.zone || 'Azeroth');
    }
  }, [visible, currentLocation]);

  const mapUrl = useMemo(() => {
    const f = (faction || 'Alliance').toLowerCase() === 'horde' ? 'horde' : 'alliance';
    return `https://foreverwowmap.com/#f=${f}`;
  }, [faction]);

  const bridgeJs = useMemo(
    () =>
      buildMapPickerBridgeJs({
        uimapId: pendingMapJumpId || currentLocation?.uimapId || 947,
        x: pendingMapJumpId ? undefined : currentLocation?.x,
        y: pendingMapJumpId ? undefined : currentLocation?.y,
      }),
    [currentLocation?.uimapId, currentLocation?.x, currentLocation?.y, pendingMapJumpId]
  );

  const handleWebViewMessage = (event: WebViewMessageEvent) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data);
      if (msg.type === 'ready') {
        setMapReady(true);
        if (pendingMapJumpId && webViewRef.current) {
          webViewRef.current.injectJavaScript(`window.__wowCompanionGoTo && window.__wowCompanionGoTo(${pendingMapJumpId});true;`);
          setPendingMapJumpId(null);
        }
        return;
      }
      if (msg.type === 'view') {
        setViewType(String(msg.mapType || 'world'));
        setViewName(String(msg.name || 'Azeroth'));
        if ((msg.mapType === 'zone' || msg.mapType === 'city') && msg.uiMapID && msg.name) {
          setDraft((prev) => {
            // Preserve exact pin if user is still viewing the same pinned zone
            if (prev && prev.uimapId === Number(msg.uiMapID) && typeof prev.x === 'number') {
              return prev;
            }
            return {
              zone: String(msg.name),
              uimapId: Number(msg.uiMapID),
            };
          });
        }
        return;
      }
      if (msg.type === 'zone_tap' && msg.uiMapID && msg.zone) {
        setDraft({
          zone: String(msg.zone),
          uimapId: Number(msg.uiMapID),
        });
        return;
      }
      if (msg.type === 'pin' && msg.uiMapID && msg.zone) {
        setDraft({
          zone: String(msg.zone),
          uimapId: Number(msg.uiMapID),
          x: typeof msg.x === 'number' ? msg.x : undefined,
          y: typeof msg.y === 'number' ? msg.y : undefined,
        });
      }
    } catch {}
  };

  const jumpMapTo = (uimapId: number) => {
    if (tab === 'map' && mapReady && webViewRef.current) {
      webViewRef.current.injectJavaScript(
        `window.__wowCompanionGoTo && window.__wowCompanionGoTo(${uimapId});true;`
      );
    } else {
      setPendingMapJumpId(uimapId);
      setMapReady(false);
      setTab('map');
    }
  };

  const zoomOutMap = () => {
    if (webViewRef.current) {
      webViewRef.current.injectJavaScript(
        `window.__wowCompanionZoomOut && window.__wowCompanionZoomOut();true;`
      );
    }
  };

  const groupedZones = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = q
      ? FOREVER_ZONES.filter(
          (z) =>
            z.name.toLowerCase().includes(q) ||
            z.group.toLowerCase().includes(q) ||
            (z.levels || '').toLowerCase().includes(q) ||
            (z.aliases || '').toLowerCase().includes(q)
        )
      : FOREVER_ZONES;

    const groups: { title: ForeverZoneEntry['group']; items: ForeverZoneEntry[] }[] = [
      { title: 'Cities', items: [] },
      { title: 'WoW: Forever', items: [] },
      { title: 'Eastern Kingdoms', items: [] },
      { title: 'Kalimdor', items: [] },
    ];
    for (const z of filtered) {
      const bucket = groups.find((g) => g.title === z.group);
      if (bucket) bucket.items.push(z);
    }
    return groups.filter((g) => g.items.length > 0);
  }, [search]);

  const inZoneView = viewType === 'zone' || viewType === 'city';

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.safeArea}>
        {/* Header */}
        <View style={styles.modalHeader}>
          <Text style={styles.headerText}>Set Current Location</Text>
          <TouchableOpacity onPress={onClose}>
            <Text style={styles.closeBtn}>Close</Text>
          </TouchableOpacity>
        </View>

        {/* Mode Switcher: Pick on Map vs Zone List */}
        <View style={locStyles.tabRow}>
          <TouchableOpacity
            style={[locStyles.tabBtn, tab === 'map' && locStyles.tabBtnActive]}
            onPress={() => {
              if (tab !== 'map') setMapReady(false);
              setTab('map');
            }}
          >
            <Text style={[locStyles.tabText, tab === 'map' && locStyles.tabTextActive]}>
              🗺️ Pick on Map
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[locStyles.tabBtn, tab === 'list' && locStyles.tabBtnActive]}
            onPress={() => setTab('list')}
          >
            <Text style={[locStyles.tabText, tab === 'list' && locStyles.tabTextActive]}>
              📋 Zone List
            </Text>
          </TouchableOpacity>
        </View>

        {tab === 'map' ? (
          <View style={{ flex: 1 }}>
            {/* Quick Continent Navigation Strip */}
            <View style={locStyles.quickNavRow}>
              <TouchableOpacity
                style={[locStyles.navPill, viewName === 'Azeroth' && locStyles.navPillActive]}
                onPress={() => jumpMapTo(947)}
              >
                <Text style={locStyles.navPillText}>Azeroth</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[locStyles.navPill, viewName === 'Eastern Kingdoms' && locStyles.navPillActive]}
                onPress={() => jumpMapTo(1415)}
              >
                <Text style={locStyles.navPillText}>Eastern Kingdoms</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[locStyles.navPill, viewName === 'Kalimdor' && locStyles.navPillActive]}
                onPress={() => jumpMapTo(1414)}
              >
                <Text style={locStyles.navPillText}>Kalimdor</Text>
              </TouchableOpacity>
              {viewName !== 'Azeroth' ? (
                <TouchableOpacity style={locStyles.navOutBtn} onPress={zoomOutMap}>
                  <Text style={locStyles.navOutText}>↩ Out</Text>
                </TouchableOpacity>
              ) : null}
            </View>

            {/* Step Hint Banner */}
            <View style={locStyles.hintStrip}>
              <Text style={locStyles.hintText}>
                {inZoneView
                  ? `Viewing ${viewName} — tap your exact spot to drop a pin, or confirm this zone below.`
                  : viewName === 'Azeroth'
                    ? 'Tap Eastern Kingdoms or Kalimdor, then tap your zone on the map.'
                    : `Viewing ${viewName} — tap any zone to zoom in and pick your spot.`}
              </Text>
            </View>

            {/* Interactive WoW: Forever Map WebView */}
            <View style={{ flex: 1, position: 'relative', backgroundColor: '#111317' }}>
              <WebView
                ref={webViewRef}
                source={{ uri: mapUrl }}
                style={{ flex: 1, backgroundColor: '#111317' }}
                injectedJavaScript={bridgeJs}
                onMessage={handleWebViewMessage}
                javaScriptEnabled
                domStorageEnabled
              />
              {!mapReady ? (
                <View style={locStyles.mapLoader} pointerEvents="none">
                  <ActivityIndicator color="#f5b041" size="large" />
                  <Text style={locStyles.mapLoaderText}>Loading WoW: Forever World Map...</Text>
                </View>
              ) : null}
            </View>

            {/* Bottom Confirmation Bar */}
            <View style={locStyles.footerBar}>
              <View style={{ flex: 1 }}>
                <Text style={locStyles.footerLabel}>Selected Location</Text>
                <Text style={locStyles.footerValue} numberOfLines={1}>
                  {draft
                    ? `${draft.zone}${
                        typeof draft.x === 'number' && typeof draft.y === 'number'
                          ? ` (${draft.x}, ${draft.y})`
                          : ''
                      }`
                    : 'Tap a zone on the map above'}
                </Text>
              </View>
              {currentLocation ? (
                <TouchableOpacity
                  style={locStyles.clearBtn}
                  onPress={() => {
                    onClearLocation();
                    onClose();
                  }}
                >
                  <Text style={locStyles.clearBtnText}>Clear</Text>
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity
                style={[locStyles.confirmBtn, !draft && locStyles.confirmBtnDisabled]}
                disabled={!draft}
                onPress={() => {
                  if (draft) {
                    onSelectLocation(draft);
                    onClose();
                  }
                }}
              >
                <Text style={locStyles.confirmBtnText}>Set Location</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <View style={{ flex: 1 }}>
            <View style={locStyles.searchBoxWrap}>
              <TextInput
                style={styles.input}
                value={search}
                onChangeText={setSearch}
                placeholder="Search zone, city, landmark, or level (e.g. STV, 35, Riverglades)..."
                placeholderTextColor="#7c8594"
                autoCorrect={false}
              />
            </View>
            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 12, gap: 12, paddingBottom: 28 }}>
              {groupedZones.map((group) => (
                <View key={group.title} style={locStyles.groupCard}>
                  <Text style={locStyles.groupTitle}>{group.title}</Text>
                  {group.items.map((z) => {
                    const isCurrent = currentLocation?.uimapId === z.uimapId;
                    return (
                      <View key={z.uimapId} style={locStyles.zoneRow}>
                        <TouchableOpacity
                          style={locStyles.zoneMainTap}
                          onPress={() => {
                            onSelectLocation({ zone: z.name, uimapId: z.uimapId });
                            onClose();
                          }}
                        >
                          <Text style={[locStyles.zoneName, isCurrent && { color: '#f5b041' }]}>
                            {z.name}
                          </Text>
                          {z.levels ? (
                            <Text style={locStyles.zoneLevel}>Lv. {z.levels}</Text>
                          ) : null}
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={locStyles.pinSpotBtn}
                          onPress={() => {
                            setDraft({ zone: z.name, uimapId: z.uimapId });
                            jumpMapTo(z.uimapId);
                          }}
                        >
                          <Text style={locStyles.pinSpotText}>Pin Spot</Text>
                        </TouchableOpacity>
                      </View>
                    );
                  })}
                </View>
              ))}
              {groupedZones.length === 0 ? (
                <Text style={styles.subtitle}>No zones matched "{search}".</Text>
              ) : null}
            </ScrollView>
          </View>
        )}
      </SafeAreaView>
    </Modal>
  );
}

const locStyles = StyleSheet.create({
  tabRow: {
    flexDirection: 'row',
    backgroundColor: '#181b20',
    paddingHorizontal: 12,
    paddingBottom: 8,
    gap: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#262b33',
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: '#13161b',
    borderWidth: 1,
    borderColor: '#28303d',
    alignItems: 'center',
  },
  tabBtnActive: {
    backgroundColor: '#2a2417',
    borderColor: '#f5b041',
  },
  tabText: { color: '#94a3b8', fontSize: 13, fontWeight: '700' },
  tabTextActive: { color: '#f5b041' },
  quickNavRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 7,
    gap: 6,
    backgroundColor: '#14171d',
    borderBottomWidth: 1,
    borderBottomColor: '#222833',
  },
  navPill: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 6,
    backgroundColor: '#1c212b',
    borderWidth: 1,
    borderColor: '#2c3442',
  },
  navPillActive: {
    borderColor: '#f5b041',
    backgroundColor: '#292316',
  },
  navPillText: { color: '#e2e8f0', fontSize: 11, fontWeight: '700' },
  navOutBtn: {
    marginLeft: 'auto',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 6,
    backgroundColor: '#1e293b',
    borderWidth: 1,
    borderColor: '#38bdf8',
  },
  navOutText: { color: '#7dd3fc', fontSize: 11, fontWeight: '700' },
  hintStrip: {
    backgroundColor: '#101318',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#202630',
  },
  hintText: { color: '#9aa4b2', fontSize: 11, lineHeight: 15 },
  mapLoader: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(17, 19, 23, 0.82)',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 10,
  },
  mapLoaderText: { color: '#cbd5e1', fontSize: 13, fontWeight: '600' },
  footerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: '#181b20',
    borderTopWidth: 1,
    borderTopColor: '#262b33',
  },
  footerLabel: { color: '#94a3b8', fontSize: 10, fontWeight: '700', textTransform: 'uppercase' },
  footerValue: { color: '#f5b041', fontSize: 13, fontWeight: '700', marginTop: 1 },
  clearBtn: {
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: 8,
    backgroundColor: '#222730',
    borderWidth: 1,
    borderColor: '#374151',
  },
  clearBtnText: { color: '#cbd5e1', fontSize: 12, fontWeight: '600' },
  confirmBtn: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 8,
    backgroundColor: '#f5b041',
  },
  confirmBtnDisabled: {
    opacity: 0.4,
  },
  confirmBtnText: { color: '#111317', fontSize: 13, fontWeight: '800' },
  searchBoxWrap: {
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 4,
    backgroundColor: '#111317',
  },
  groupCard: {
    backgroundColor: '#181b20',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#262b33',
    overflow: 'hidden',
  },
  groupTitle: {
    color: '#f5b041',
    fontSize: 12,
    fontWeight: '700',
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#14171d',
    borderBottomWidth: 1,
    borderBottomColor: '#242a34',
  },
  zoneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: '#20252f',
    paddingRight: 10,
  },
  zoneMainTap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  zoneName: { color: '#e2e8f0', fontSize: 13, fontWeight: '600' },
  zoneLevel: { color: '#94a3b8', fontSize: 11, fontWeight: '600' },
  pinSpotBtn: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 6,
    backgroundColor: '#132030',
    borderWidth: 1,
    borderColor: '#38bdf8',
  },
  pinSpotText: { color: '#7dd3fc', fontSize: 11, fontWeight: '700' },
});
