import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useEndPause, usePause, useStartPause, type PauseReason } from '@/api/training';
import { Async, Button, Card, Chip, Notice, Screen, Section, T } from '@/components/ui';
import { formatDate } from '@/lib/format';
import { useT } from '@/lib/i18n';
import type { TrackAKey } from '@/locales/track-a';
import { colors, space } from '@/theme';

const REASONS: PauseReason[] = ['injury', 'illness', 'pregnancy', 'postpartum', 'other'];
const LENGTHS: { weeks: number; label: TrackAKey }[] = [
  { weeks: 2, label: 'a.pause.len.2w' },
  { weeks: 6, label: 'a.pause.len.6w' },
  { weeks: 12, label: 'a.pause.len.3m' },
  { weeks: 0, label: 'a.pause.len.open' },
];

/**
 * Pause / modified mode (A10, report F12/D10). Time away for injury, illness,
 * pregnancy or postpartum is not inactivity: confidence stops ageing and only
 * gentle quests are offered until the pause ends.
 */
export default function Pause() {
  const status = usePause();
  const start = useStartPause();
  const end = useEndPause();
  const [reason, setReason] = useState<PauseReason>('injury');
  const [weeks, setWeeks] = useState(6);
  const error = start.error ?? end.error;
  const { t } = useT();

  const begin = () => {
    const until = weeks ? new Date(Date.now() + weeks * 7 * 86_400_000).toISOString() : undefined;
    start.mutate({ reason, until });
  };

  return (
    <Screen title={t('a.pause.title')} back>
      <Async query={status}>
        {(s) => (
          <>
            {error ? <Notice tone="danger">{errorMessage(error)}</Notice> : null}
            {s.paused ? (
              <Card accent={colors.gold}>
                <T variant="heading">{t('a.pause.active')}</T>
                <T variant="small" style={{ marginTop: space.xs }}>
                  {s.pauseUntil ? t('a.pause.sinceUntil', { from: formatDate(s.pausedAt!, false), until: formatDate(s.pauseUntil, false) }) : t('a.pause.since', { from: formatDate(s.pausedAt!, false) })} {t('a.pause.activeBody')}
                </T>
                <Button label={t('a.pause.end')} onPress={() => end.mutate()} loading={end.isPending} style={{ marginTop: space.md }} />
              </Card>
            ) : (
              <>
                <T variant="small" style={{ marginBottom: space.md }}>
                  {t('a.pause.intro')}
                </T>
                <Section title={t('a.pause.why')}>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
                    {REASONS.map((r) => <Chip key={r} label={t(`a.pause.reason.${r}`)} selected={reason === r} onPress={() => setReason(r)} />)}
                  </View>
                </Section>
                <Section title={t('a.pause.howLong')}>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
                    {LENGTHS.map((l) => <Chip key={l.weeks} label={t(l.label)} selected={weeks === l.weeks} onPress={() => setWeeks(l.weeks)} />)}
                  </View>
                  <T variant="tiny" style={{ marginTop: space.sm }}>{t('a.pause.howLongNote')}</T>
                </Section>
                <Button label={t('a.pause.start')} onPress={begin} loading={start.isPending} />
              </>
            )}
            <Button label={t('a.common.done')} variant="ghost" onPress={() => router.back()} style={{ marginTop: space.md }} />
          </>
        )}
      </Async>
    </Screen>
  );
}
