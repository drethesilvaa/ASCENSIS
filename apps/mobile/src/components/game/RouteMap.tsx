import { decodePolyline, type LatLng } from '@ascensis/engine';
import Constants from 'expo-constants';
import { type ComponentType, useMemo, useRef, useState } from 'react';
import { Modal, Platform, Pressable, TurboModuleRegistry, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';
import { colors, isDark, radius } from '@/theme';
import { trMaybe } from '@/lib/i18n';
import { Icon, T } from '@/components/ui';

type MapsLib = typeof import('react-native-maps');

/**
 * react-native-maps is native code: an OTA update can reach an installed build
 * that does not contain it, so it is loaded only once the binary confirms the
 * module exists. Android also needs a Google Maps key baked into the build.
 */
let maps: MapsLib | null | undefined;
function loadMaps(): MapsLib | null {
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
export function RouteMap({ route, height = 220, interactive = true, label = 'Route map' }: { route: string | null | undefined; height?: number; interactive?: boolean; label?: string }) {
  const points = useRoute(route);
  const ref = useRef<{ fitToCoordinates: (c: LatLng[], o: { edgePadding: { top: number; right: number; bottom: number; left: number }; animated: boolean }) => void } | null>(null);
  if (!points) return null;
  const lib = loadMaps();
  if (!lib) return <RouteOutline route={route} height={height} label={label} />;

  const MapView = lib.default as unknown as ComponentType<Record<string, unknown>>;
  const { Polyline, Marker } = lib as unknown as { Polyline: ComponentType<Record<string, unknown>>; Marker: ComponentType<Record<string, unknown>> };
  const lats = points.map((p) => p.latitude);
  const lngs = points.map((p) => p.longitude);
  const initialRegion = {
    latitude: (Math.min(...lats) + Math.max(...lats)) / 2,
    longitude: (Math.min(...lngs) + Math.max(...lngs)) / 2,
    latitudeDelta: Math.max(0.005, (Math.max(...lats) - Math.min(...lats)) * 1.4),
    longitudeDelta: Math.max(0.005, (Math.max(...lngs) - Math.min(...lngs)) * 1.4),
  };
  const dot = (color: string) => <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: color, borderWidth: 2, borderColor: '#FFFFFF' }} />;

  return (
    <View accessible accessibilityLabel={trMaybe(label)} style={{ height, borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.surfaceRaised }}>
      <MapView
        ref={ref}
        style={{ flex: 1 }}
        initialRegion={initialRegion}
        onMapReady={() => ref.current?.fitToCoordinates(points, { edgePadding: { top: 32, right: 32, bottom: 32, left: 32 }, animated: false })}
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
export function RouteOutline({ route, height = 140, width, label = 'Route outline', stroke = colors.gold, background = colors.surfaceRaised, strokeWidth }: { route: string | null | undefined; height?: number; width?: number; label?: string; stroke?: string; background?: string; strokeWidth?: number }) {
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
          <Circle cx={path.start[0]} cy={path.start[1]} r={small ? 2.5 : 4.5} fill={colors.success} />
          <Circle cx={path.end[0]} cy={path.end[1]} r={small ? 2.5 : 4.5} fill={colors.danger} />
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
export function RoutePreview({ route, height = 170, title }: { route: string | null | undefined; height?: number; title: string }) {
  const [open, setOpen] = useState(false);
  const points = useRoute(route);
  if (!points) return null;
  const label = `Route of ${title}`;
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={trMaybe(`Open the map of ${title}`)} onPress={() => setOpen(true)}>
        <RouteMap route={route} height={height} interactive={false} label={label} />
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
              <FullMap route={route} label={label} />
            </View>
          </SafeAreaView>
        </Modal>
      ) : null}
    </>
  );
}

/** The interactive map filling the space it is given. */
function FullMap({ route, label }: { route: string | null | undefined; label: string }) {
  const [height, setHeight] = useState(0);
  return (
    <View style={{ flex: 1 }} onLayout={(e) => setHeight(e.nativeEvent.layout.height)}>
      {height > 0 ? <RouteMap route={route} height={height} label={label} /> : null}
    </View>
  );
}
