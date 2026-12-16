import { wodTimer, type WodFormat, type WodTimerMode } from '@ascensis/engine';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { Button, Chip, DurationField, Row, T } from '@/components/ui';
import { saved, tick } from '@/lib/cycleHaptics';
import { formatClock } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { colors, space } from '@/theme';

const MODE_FOR: Partial<Record<WodFormat, WodTimerMode>> = { for_time: 'stopwatch', amrap: 'countdown', emom: 'emom', tabata: 'tabata' };
const MODES: WodTimerMode[] = ['stopwatch', 'countdown', 'emom', 'tabata'];

/**
 * A gym clock. It counts from wall-clock time, so a locked screen or a trip to
 * another app does not lose seconds. `onTime` gets the stopwatch time on finish.
 */
export function WodTimer({ format, onTime }: { format?: WodFormat; onTime: (sec: number) => void }) {
  const { t } = useT();
  const [picked, setPicked] = useState<WodTimerMode | null>(null);
  const mode = picked ?? (format ? MODE_FOR[format] : undefined) ?? 'stopwatch';
  const [totalSec, setTotalSec] = useState<number | null>(720);
  const [intervalSec, setIntervalSec] = useState<number | null>(60);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const config = { mode, totalSec: mode === 'stopwatch' ? undefined : totalSec ?? 0, intervalSec: intervalSec ?? 60 };
  const state = wodTimer(config, elapsed);
  const running = startedAt !== null && !state.done;

  useEffect(() => {
    if (startedAt === null) return;
    const id = setInterval(() => setElapsed((Date.now() - startedAt) / 1000), 250);
    return () => clearInterval(id);
  }, [startedAt]);

  // One tap on each new interval or work/rest change, a success buzz at the end.
  const seen = useRef('');
  const mark = state.done ? 'done' : `${state.round}:${state.phase}`;
  useEffect(() => {
    if (startedAt === null || seen.current === mark) return;
    const first = seen.current === '';
    seen.current = mark;
    if (mark === 'done') void saved();
    else if (!first) void tick();
  }, [mark, startedAt]);

  const stop = () => {
    if (mode === 'stopwatch' && startedAt !== null) onTime(Math.max(1, Math.floor((Date.now() - startedAt) / 1000)));
    setStartedAt(null);
  };
  const start = () => {
    seen.current = '';
    setElapsed(0);
    setStartedAt(Date.now());
  };

  return (
    <View style={{ gap: space.sm, alignItems: 'center' }}>
      {!running ? (
        <Row gap={space.sm} style={{ flexWrap: 'wrap', justifyContent: 'center' }}>
          {MODES.map((m) => <Chip key={m} label={t(`a.wod.clock.${m}`)} selected={mode === m} onPress={() => { setPicked(m); setStartedAt(null); setElapsed(0); }} />)}
        </Row>
      ) : null}
      {!running && (mode === 'countdown' || mode === 'emom') ? <DurationField label={t('a.wod.clock.length')} seconds={totalSec} onChange={setTotalSec} showHours={false} /> : null}
      {!running && mode === 'emom' ? <DurationField label={t('a.wod.clock.every')} seconds={intervalSec} onChange={setIntervalSec} showHours={false} /> : null}
      <T variant="title" style={{ fontSize: 56, lineHeight: 64, fontVariant: ['tabular-nums'] }} color={state.phase === 'rest' ? colors.lume : colors.text} accessibilityLiveRegion="none">{formatClock(state.displaySec)}</T>
      {state.rounds ? <T variant="small">{`${state.round} / ${state.rounds}${mode === 'tabata' ? ` · ${t(state.phase === 'work' ? 'a.wod.clock.work' : 'a.wod.clock.rest')}` : ''}`}</T> : null}
      <Button label={running ? t('a.wod.clock.stop') : t('a.wod.clock.start')} icon={running ? 'check' : 'bolt'} onPress={running ? stop : start} disabled={!running && (mode === 'countdown' || mode === 'emom') && !totalSec} />
    </View>
  );
}
