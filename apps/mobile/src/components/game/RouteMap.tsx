import { decodePolyline, fitPitch, heatmapPoints, isPitchSport, type FootballFormat, type Heatmap, type LatLng, type PitchSport } from '@ascensis/engine';
import Constants from 'expo-constants';
import { type ComponentType, useMemo, useRef, useState } from 'react';
import { Modal, Platform, Pressable, TurboModuleRegistry, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';
import { colors, isDark, radius } from '@/theme';
import { trMaybe } from '@/lib/i18n';
import { PitchView } from '@/components/game/PitchView';
import { Icon, T } from '@/components/ui';

type MapsLib = typeof import('react-native-maps');

/**
 * react-native-maps is native code: an OTA update can reach an installed build
 * that does not contain it, so it is loaded only once the binary confirms the
 * module exists. Android also needs a Google Maps key baked into the build.
 */
let maps: MapsLib | null | undefined;
export function loadMaps(): MapsLib | null {
  if (maps !== undefined) return maps;
  maps = null;
  if (Platform.OS === 'web') return maps;
  if (Platform.OS === 'android' && !(Constants.expoConfig?.extra as { androidMaps?: boolean } | undefined)?.androidMaps) return maps;
  try {
    if (!TurboModuleRegistry.get('RNMapsAirModule')) return maps;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    maps = require('react-native-maps') as MapsLib;
  } catch {
    maps = null;
  }
  return maps;
}

function useRoute(encoded: string | null | undefined): LatLng[] | null {
  return useMemo(() => {
    const points = encoded ? decodePolyline(encoded) : null;
    return points && points.length >= 2 ? points : null;
  }, [encoded]);
}

/**
 * The route drawn on a map, start and finish marked. Pan and zoom work when
 * `interactive`; otherwise it is a still preview. Falls back to `RouteOutline`
 * where a native map is not available.
 */
type Region = { latitude: number; longitude: number; latitudeDelta: number; longitudeDelta: number };
type MapHandle = {
  fitToCoordinates: (c: LatLng[], o: { edgePadding: { top: number; right: number; bottom: number; left: number }; animated: boolean }) => void;
  animateToRegion: (region: Region, durationMs?: number) => void;
  getCamera?: () => Promise<{ zoom?: number }>;
  setMapBoundaries?: (northEast: LatLng, southWest: LatLng) => void;
};

/** Hides shops, museums and other points of interest so the route stays the subject (Google maps). */
export const NO_POI_STYLE = [{ featureType: 'poi', stylers: [{ visibility: 'off' }] }, { featureType: 'transit', elementType: 'labels.icon', stylers: [{ visibility: 'off' }] }];

/**
 * The area the map may show: the route's box plus a margin (half its size, at least ~300 m),
 * so the athlete can look around the route but not wander off across the city.
 */
function routeLimits(points: LatLng[]) {
  const lats = points.map((p) => p.latitude);
  const lngs = points.map((p) => p.longitude);
  const minLat = Math.min(...lats), maxLat = Math.max(...lats), minLng = Math.min(...lngs), maxLng = Math.max(...lngs);
  const padLat = Math.max((maxLat - minLat) * 0.5, 0.003);
  const padLng = Math.max((maxLng - minLng) * 0.5, 0.003 / Math.max(0.2, Math.cos(((minLat + maxLat) / 2) * Math.PI / 180)));
  return {
    initial: { latitude: (minLat + maxLat) / 2, longitude: (minLng + maxLng) / 2, latitudeDelta: Math.max(0.005, (maxLat - minLat) * 1.4), longitudeDelta: Math.max(0.005, (maxLng - minLng) * 1.4) },
    south: minLat - padLat, north: maxLat + padLat, west: minLng - padLng, east: maxLng + padLng,
  };
}

/** The region moved back inside the limits, or null when it is already inside. */
function clampRegion(region: Region, limits: ReturnType<typeof routeLimits>): Region | null {
  const maxLatDelta = limits.north - limits.south;
  const maxLngDelta = limits.east - limits.west;
  const latitudeDelta = Math.min(region.latitudeDelta, maxLatDelta);
  const longitudeDelta = Math.min(region.longitudeDelta, maxLngDelta);
  const clamp = (v: number, lo: number, hi: number) => (lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v)));
  const latitude = clamp(region.latitude, limits.south + latitudeDelta / 2, limits.north - latitudeDelta / 2);
  const longitude = clamp(region.longitude, limits.west + longitudeDelta / 2, limits.east - longitudeDelta / 2);
  const moved = Math.abs(latitude - region.latitude) > 1e-6 || Math.abs(longitude - region.longitude) > 1e-6 || latitudeDelta < region.latitudeDelta - 1e-6 || longitudeDelta < region.longitudeDelta - 1e-6;
  return moved ? { latitude, longitude, latitudeDelta, longitudeDelta } : null;
}

/** A field sport's route on a drawn pitch: a street map says nothing about where you were on it. */
function PitchRoute({ points, sport, heatmap, format, height, label }: { points: LatLng[]; sport: PitchSport; heatmap?: Heatmap | null; format?: FootballFormat | null; height: number; label: string }) {
  const pitch = useMemo(() => fitPitch(heatmap ? heatmapPoints(heatmap) : points, sport, format), [points, heatmap, sport, format]);
  if (!pitch) return null;
  const at = points.map(pitch.project);
  const d = at.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const r = pitch.length / 75;
  return (
    <PitchView sport={sport} pitch={pitch} height={height} label={label} note={!heatmap && height >= 200}>
      <Path d={d} stroke="#FFD966" strokeWidth={r * 0.45} strokeOpacity={0.9} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <Circle cx={at[0]!.x} cy={at[0]!.y} r={r} fill={colors.success} stroke="#FFFFFF" strokeWidth={r / 3} />
      <Circle cx={at[at.length - 1]!.x} cy={at[at.length - 1]!.y} r={r} fill={colors.danger} stroke="#FFFFFF" strokeWidth={r / 3} />
    </PitchView>
  );
}

export function RouteMap({ route, height = 220, interactive = true, label = 'Route map', sport, heatmap, pitchFormat }: { route: string | null | undefined; height?: number; interactive?: boolean; label?: string; /** The session's type: football and rugby are drawn on a pitch. */ sport?: string; /** Places the pitch the same way as the session's heat map. */ heatmap?: Heatmap | null; /** Football: 5, 7 or 11-a-side, when the athlete said. */ pitchFormat?: FootballFormat | null }) {
  const points = useRoute(route);
  const ref = useRef<MapHandle | null>(null);
  const limits = useMemo(() => (points ? routeLimits(points) : null), [points]);
  // Zooming out stops a little past the view that fits the whole route.
  const [minZoom, setMinZoom] = useState<number | undefined>(undefined);
  if (!points || !limits) return null;
  if (isPitchSport(sport)) return <PitchRoute points={points} sport={sport} heatmap={heatmap} format={pitchFormat} height={height} label={label} />;
  const lib = loadMaps();
  if (!lib) return <RouteOutline route={route} height={height} label={label} />;

  const MapView = lib.default as unknown as ComponentType<Record<string, unknown>>;
  const { Polyline, Marker } = lib as unknown as { Polyline: ComponentType<Record<string, unknown>>; Marker: ComponentType<Record<string, unknown>> };
  const onMapReady = () => {
    const map = ref.current;
    if (!map) return;
    map.fitToCoordinates(points, { edgePadding: { top: 32, right: 32, bottom: 32, left: 32 }, animated: false });
    if (!interactive) return;
    // Android (Google) keeps the camera inside these bounds while dragging.
    map.setMapBoundaries?.({ latitude: limits.north, longitude: limits.east }, { latitude: limits.south, longitude: limits.west });
    // Read the zoom after the fit has applied.
    setTimeout(() => {
      void map.getCamera?.().then((camera) => {
        if (typeof camera.zoom === 'number') setMinZoom(Math.max(2, camera.zoom - 0.75));
      }).catch(() => undefined);
    }, 300);
  };
  // Everywhere else (and as a backstop), ease back once a pan or zoom ends outside the area.
  const onRegionChangeComplete = (region: Region) => {
    if (!interactive) return;
    const inside = clampRegion(region, limits);
    if (inside) ref.current?.animateToRegion(inside, 250);
  };
  const dot = (color: string) => <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: color, borderWidth: 2, borderColor: '#FFFFFF' }} />;

  return (
    <View accessible accessibilityLabel={trMaybe(label)} style={{ height, borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.surfaceRaised }}>
      <MapView
        ref={ref}
        style={{ flex: 1 }}
        initialRegion={limits.initial}
        onMapReady={onMapReady}
        onRegionChangeComplete={onRegionChangeComplete}
        minZoomLevel={minZoom}
        customMapStyle={Platform.OS === 'android' ? NO_POI_STYLE : undefined}
        scrollEnabled={interactive}
        zoomEnabled={interactive}
        rotateEnabled={false}
        pitchEnabled={false}
        toolbarEnabled={false}
        showsPointsOfInterest={false}
        showsUserLocation={false}
        mapType={Platform.OS === 'ios' ? 'mutedStandard' : 'standard'}
        userInterfaceStyle={isDark ? 'dark' : 'light'}
        // A still preview on Android is a static image: cheap enough for several in a scrolling feed.
        liteMode={!interactive && Platform.OS === 'android'}
        pointerEvents={interactive ? 'auto' : 'none'}>
        <Polyline coordinates={points} strokeColor={colors.gold} strokeWidth={4} lineCap="round" lineJoin="round" />
        <Marker coordinate={points[0]} anchor={{ x: 0.5, y: 0.5 }} tracksViewChanges={false}>{dot(colors.success)}</Marker>
        <Marker coordinate={points[points.length - 1]} anchor={{ x: 0.5, y: 0.5 }} tracksViewChanges={false}>{dot(colors.danger)}</Marker>
      </MapView>
    </View>
  );
}

/**
 * The route's shape alone, no map tiles: light enough for feed cards and
 * thumbnails, and the fallback where a native map is unavailable.
 */
export function RouteOutline({ route, height = 140, width, label = 'Route outline', stroke = colors.gold, background = colors.surfaceRaised, strokeWidth, markers = true }: { route: string | null | undefined; height?: number; width?: number; label?: string; stroke?: string; background?: string; strokeWidth?: number; /** The start and finish dots. */ markers?: boolean }) {
  const points = useRoute(route);
  const [measured, setMeasured] = useState(width ?? 0);
  const w = width ?? measured;
  const path = useMemo(() => {
    if (!points || w <= 0) return null;
    // Equirectangular projection around the route's middle latitude, fitted with padding.
    const midLat = (Math.min(...points.map((p) => p.latitude)) + Math.max(...points.map((p) => p.latitude))) / 2;
    const k = Math.cos((midLat * Math.PI) / 180);
    const xy = points.map((p) => [p.longitude * k, -p.latitude] as const);
    const xs = xy.map((p) => p[0]);
    const ys = xy.map((p) => p[1]);
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    const spanX = Math.max(...xs) - minX || 1e-9;
    const spanY = Math.max(...ys) - minY || 1e-9;
    const pad = Math.min(w, height) < 80 ? 6 : 16;
    const scale = Math.min((w - pad * 2) / spanX, (height - pad * 2) / spanY);
    const offX = (w - spanX * scale) / 2;
    const offY = (height - spanY * scale) / 2;
    const at = (p: readonly [number, number]) => [offX + (p[0] - minX) * scale, offY + (p[1] - minY) * scale] as const;
    const pts = xy.map(at);
    return { d: pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' '), start: pts[0]!, end: pts[pts.length - 1]! };
  }, [points, w, height]);
  if (!points) return null;
  const small = Math.min(w || height, height) < 80;

  return (
    <View
      accessible
      accessibilityLabel={trMaybe(label)}
      onLayout={width ? undefined : (e) => setMeasured(e.nativeEvent.layout.width)}
      style={{ height, width, borderRadius: radius.md, overflow: 'hidden', backgroundColor: background }}>
      {path ? (
        <Svg width={w} height={height}>
          <Path d={path.d} stroke={stroke} strokeWidth={strokeWidth ?? (small ? 2 : 3)} fill="none" strokeLinecap="round" strokeLinejoin="round" />
          {markers ? <Circle cx={path.start[0]} cy={path.start[1]} r={small ? 2.5 : 4.5} fill={colors.success} /> : null}
          {markers ? <Circle cx={path.end[0]} cy={path.end[1]} r={small ? 2.5 : 4.5} fill={colors.danger} /> : null}
        </Svg>
      ) : null}
    </View>
  );
}

/**
 * A friend's route in the feed: a still map preview (the shape alone where no
 * native map is available) that opens a full-screen map to pan and zoom.
 * `route` is what friends may see, ends already trimmed.
 */
export function RoutePreview({ route, height = 170, title, sport, heatmap, pitchFormat }: { route: string | null | undefined; height?: number; title: string; sport?: string; heatmap?: Heatmap | null; pitchFormat?: FootballFormat | null }) {
  const [open, setOpen] = useState(false);
  const points = useRoute(route);
  if (!points) return null;
  const label = `Route of ${title}`;
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={trMaybe(`Open the map of ${title}`)} onPress={() => setOpen(true)}>
        <RouteMap route={route} height={height} interactive={false} label={label} sport={sport} heatmap={heatmap} pitchFormat={pitchFormat} />
      </Pressable>
      {open ? (
        <Modal animationType="slide" presentationStyle={Platform.OS === 'ios' ? 'pageSheet' : undefined} visible onRequestClose={() => setOpen(false)}>
          <SafeAreaView edges={Platform.OS === 'ios' ? ['bottom'] : ['top', 'bottom']} style={{ flex: 1, backgroundColor: colors.bg }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12 }}>
              <T variant="bodyStrong" numberOfLines={1} style={{ flex: 1 }}>{title}</T>
              <Pressable accessibilityRole="button" accessibilityLabel={trMaybe('Close')} hitSlop={12} onPress={() => setOpen(false)}>
                <Icon name="close" size={22} color={colors.textMuted} />
              </Pressable>
            </View>
            <View style={{ flex: 1, paddingHorizontal: 16, paddingBottom: 16 }}>
              <FullMap route={route} label={label} sport={sport} heatmap={heatmap} pitchFormat={pitchFormat} />
            </View>
          </SafeAreaView>
        </Modal>
      ) : null}
    </>
  );
}

/** The interactive map filling the space it is given. */
function FullMap({ route, label, sport, heatmap, pitchFormat }: { route: string | null | undefined; label: string; sport?: string; heatmap?: Heatmap | null; pitchFormat?: FootballFormat | null }) {
  const [height, setHeight] = useState(0);
  return (
    <View style={{ flex: 1 }} onLayout={(e) => setHeight(e.nativeEvent.layout.height)}>
      {height > 0 ? <RouteMap route={route} height={height} label={label} sport={sport} heatmap={heatmap} pitchFormat={pitchFormat} /> : null}
    </View>
  );
}
