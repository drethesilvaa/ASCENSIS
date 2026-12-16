import { fitPitch, type FootballFormat, heatmapCells, heatmapPoints, isPitchSport, type Heatmap, type PitchSport } from '@ascensis/engine';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { Circle } from 'react-native-svg';
import { errorMessage } from '@/api/client';
import { useHealthStatus } from '@/api/hooks';
import type { ActivityDetail } from '@/api/types';
import { PitchView } from '@/components/game/PitchView';
import { SessionCard, SessionSection } from '@/components/session/SessionKit';
import { Button, Row, T } from '@/components/ui';
import { tr } from '@/lib/i18n';
import { healthProvider } from '@/services/health/provider';
import { syncHealth } from '@/services/health/sync';
import { colors, radius, space } from '@/theme';

const HEIGHT = 260;
/** Cool to hot, the same in light and dark: the pitch underneath is always green. */
const HEAT = ['#FFE066', '#FFB020', '#FF6B1A', '#E5231B'] as const;
const colorFor = (level: number) => HEAT[Math.min(HEAT.length - 1, Math.floor(level * HEAT.length))]!;

export function HeatmapView({ heatmap, sport, format }: { heatmap: Heatmap; sport: PitchSport; format?: FootballFormat | null }) {
  const { cells, pitch } = useMemo(() => ({ cells: heatmapCells(heatmap), pitch: fitPitch(heatmapPoints(heatmap), sport, format) }), [heatmap, sport, format]);
  if (!pitch || !cells.length) return null;
  return (
    <PitchView sport={sport} pitch={pitch} height={HEIGHT} label="HEAT MAP">
      {cells.map((c, i) => {
        // Soft dots rather than the grid's squares, which would sit askew on the turned pitch.
        const at = pitch.project({ latitude: (c.corners[0]!.latitude + c.corners[2]!.latitude) / 2, longitude: (c.corners[0]!.longitude + c.corners[2]!.longitude) / 2 });
        return <Circle key={i} cx={at.x} cy={at.y} r={Math.max(heatmap.cellM * 0.8, pitch.length / 45)} fill={colorFor(c.level)} fillOpacity={0.7} />;
      })}
    </PitchView>
  );
}

/**
 * The pitch heat map of a football or rugby session. A session imported from
 * this phone's health store with a route but no map yet (imported before maps
 * were read) can read it again from that day.
 */
export function HeatmapSection({ activity, onLoaded }: { activity: ActivityDetail; onLoaded: () => void }) {
  const status = useHealthStatus();
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sport = activity.typeKey;
  if (!isPitchSport(sport)) return null;
  const heatmap = activity.metrics?.heatmap;
  const connection = status.data?.connections.find((c) => c.provider === healthProvider.key);
  const canLoad = !heatmap && !!activity.route && activity.source === healthProvider.key && connection?.status === 'connected';
  if (!heatmap && !canLoad) return null;

  const load = async () => {
    setBusy(true);
    setError(null);
    try {
      await syncHealth(connection!.lastSyncAt, false, new Date(activity.startedAt));
      onLoaded();
      setTried(true);
    } catch (e) {
      setError(errorMessage(e));
    }
    setBusy(false);
  };

  return (
    <SessionSection label={tr('HEAT MAP')}>
      {heatmap ? (
        <SessionCard>
          <HeatmapView heatmap={heatmap} sport={sport} format={activity.metrics?.pitchFormat} />
          <Row gap={6} style={{ marginTop: space.sm, alignItems: 'center' }}>
            <T variant="tiny" color={colors.textMuted}>{tr('Less time')}</T>
            {HEAT.map((c) => <View key={c} style={{ width: 16, height: 8, borderRadius: 2, backgroundColor: c }} />)}
            <T variant="tiny" color={colors.textMuted}>{tr('More time')}</T>
          </Row>
          <T variant="tiny" color={colors.textMuted} style={{ marginTop: space.xs }}>{tr('Friends see this only when you share route maps. Watch GPS is accurate to a few metres, and both halves are drawn together.')}</T>
        </SessionCard>
      ) : (
        <View>
          <Button label={tr('Load heat map')} icon="compass" variant="secondary" small loading={busy} onPress={() => void load()} style={{ alignSelf: 'flex-start' }} />
          {tried ? <T variant="small" color={colors.textMuted} style={{ marginTop: space.xs }}>{tr('The GPS of this session was not enough for a heat map.')}</T> : null}
          {error ? <T variant="small" color={colors.danger} style={{ marginTop: space.xs }}>{error}</T> : null}
        </View>
      )}
    </SessionSection>
  );
}
