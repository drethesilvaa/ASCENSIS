import { decodePolyline } from '@ascensis/engine';
import { type ComponentType, useEffect, useMemo, useRef } from 'react';
import { Platform, View } from 'react-native';
import { loadMaps, NO_POI_STYLE } from '@/components/game/RouteMap';
import { mapRegion, type MapFrame } from './logic';

/** Both map designs need a native map in the build (never on web; on Android only with a Maps key). */
export const canDrawMaps = (): boolean => !!loadMaps();

type MapHandle = { takeSnapshot: (o: Record<string, unknown>) => Promise<string> };

const GIVE_UP_MS = 12_000;
/** Time for the route line to be added (iOS) or the last tiles to settle (Android). */
const SETTLE_MS = 700;

/**
 * Draws the route on a real map, out of sight, and hands back a picture of it.
 * A native map cannot be relied on inside a view snapshot, so the share cards
 * place this picture instead. `onDone(null)` when no picture could be made.
 * Mount a new one (by key) for another size.
 */
export function MapShot({ route, width, height, frame, stroke, onDone }: { route: string; width: number; height: number; frame: MapFrame; stroke: string; onDone: (uri: string | null) => void }) {
  const points = useMemo(() => decodePolyline(route) ?? [], [route]);
  const region = useMemo(() => mapRegion(points, { width, height }, frame), [points, width, height, frame]);
  const ref = useRef<MapHandle | null>(null);
  const done = useRef(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const report = useRef(onDone);
  useEffect(() => { report.current = onDone; });

  const finish = (uri: string | null) => {
    if (done.current) return;
    done.current = true;
    report.current(uri);
  };

  const lib = loadMaps();
  useEffect(() => {
    done.current = false;
    const pending = timers.current;
    pending.push(setTimeout(() => finish(null), lib && region ? GIVE_UP_MS : 0));
    return () => { done.current = true; pending.forEach(clearTimeout); };
    // One picture per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!lib || !region) return null;

  const snapshot = () => {
    timers.current.push(setTimeout(() => {
      const map = ref.current;
      if (!map || done.current) return;
      map.takeSnapshot({ width, height, region, format: 'png', result: 'file' })
        .then((path) => finish(path.startsWith('file://') ? path : `file://${path}`))
        .catch(() => finish(null));
    }, SETTLE_MS));
  };

  const MapView = lib.default as unknown as ComponentType<Record<string, unknown>>;
  const { Polyline } = lib as unknown as { Polyline: ComponentType<Record<string, unknown>> };
  return (
    <View style={{ width, height }} pointerEvents="none" collapsable={false}>
      <MapView
        ref={ref}
        style={{ width, height }}
        initialRegion={region}
        // iOS takes the picture from the map's settings, so it needs no tiles on screen; Android pictures what is drawn.
        onMapReady={Platform.OS === 'ios' ? snapshot : undefined}
        onMapLoaded={Platform.OS === 'android' ? snapshot : undefined}
        mapType={Platform.OS === 'ios' ? 'mutedStandard' : 'standard'}
        userInterfaceStyle="dark"
        customMapStyle={Platform.OS === 'android' ? NO_POI_STYLE : undefined}
        // The plural is the name iOS reads: without it shop and café names end up on the shared image.
        showsPointsOfInterests={false}
        showsUserLocation={false}
        toolbarEnabled={false}>
        <Polyline coordinates={points} strokeColor={stroke} strokeWidth={5} lineCap="round" lineJoin="round" />
      </MapView>
    </View>
  );
}
