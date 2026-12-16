import { fitPitch, FOOTBALL_FORMATS, heatmapPoints, decodePolyline, type FootballFormat } from '@ascensis/engine';
import { useMemo } from 'react';
import { View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useApiMutation } from '@/api/hooks';
import type { ActivityDetail } from '@/api/types';
import { SessionSection } from '@/components/session/SessionKit';
import { Chip, Row, T } from '@/components/ui';
import { saved } from '@/lib/cycleHaptics';
import { tr } from '@/lib/i18n';
import { colors, space } from '@/theme';

const LABELS: Record<FootballFormat, string> = { 5: '5-a-side', 7: '7-a-side', 11: '11-a-side' };

/** Which football pitch to draw. The chips give their own tick; saving confirms. */
export function PitchFormatPicker({ activity: a, onSaved }: { activity: ActivityDetail; onSaved: () => void }) {
  const save = useApiMutation<FootballFormat, unknown>((format) => ({ path: `/activities/${a.id}/pitch`, method: 'PUT', body: { format } }));
  const chosen = a.metrics?.pitchFormat ?? null;
  const heatmap = a.metrics?.heatmap;
  // The layout on screen now, chosen or guessed.
  const shown = useMemo(() => {
    const points = heatmap ? heatmapPoints(heatmap) : decodePolyline(a.route ?? '') ?? [];
    return fitPitch(points, 'football', chosen)?.format ?? null;
  }, [a.route, heatmap, chosen]);
  if (a.typeKey !== 'football' || !shown) return null;
  const current = save.isPending ? save.variables : shown;

  return (
    <SessionSection label={tr('PITCH SIZE')}>
      <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
        {FOOTBALL_FORMATS.map((format) => (
          <Chip key={format} label={tr(LABELS[format])} selected={current === format} onPress={() => save.mutate(format, { onSuccess: () => { saved(); onSaved(); } })} />
        ))}
      </Row>
      <View style={{ marginTop: space.xs }}>
        {!chosen ? <T variant="tiny" color={colors.textMuted}>{tr('Picked from how far you moved. Choose the one you played.')}</T> : null}
        {save.error ? <T variant="small" color={colors.danger}>{errorMessage(save.error)}</T> : null}
      </View>
    </SessionSection>
  );
}
