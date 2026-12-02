import { getAssessmentType, testWindowSeconds } from '@ascensis/engine';
import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Card, Icon, Row, T, Text } from '@/components/ui';
import { StartCountdown } from '@/components/game/StartCountdown';
import { useT } from '@/lib/i18n';
import { colors, radius, space } from '@/theme';

/**
 * A timer built into the test, so nobody needs a second app (R2).
 *
 * - Hold tests (plank, balance, squat hold…): a stopwatch. Stop fills the
 *   time field through `onTime`.
 * - Fixed-window tests (burpees in 5 minutes…): counts the window down and
 *   buzzes at the end; the athlete then enters the count.
 *
 * Both start with the 3·2·1 from the live session. Time is wall-clock, so a
 * slow frame never loses seconds.
 */

const COUNTDOWN = 3;

/** Longest timed test (sprints, shuttles, short runs) the stopwatch is offered for; longer ones come from a session. */
const SHORT_TIMED_MAX_SEC = 1200;

/** Which tests get the built-in timer: holds (longer is better), short timed tests, and fixed-window tests. */
export function hasTestTimer(typeKey: string): boolean {
  const def = getAssessmentType(typeKey);
  if (!def) return false;
  if (testWindowSeconds(typeKey)) return true;
  return def.inputKind === 'duration' && (def.better === 'higher' || def.bounds.max <= SHORT_TIMED_MAX_SEC);
}
const buzz = (kind: 'tick' | 'done') =>
  void (kind === 'done' ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success) : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)).catch(() => undefined);

function clock(seconds: number, tenths: boolean): string {
  const s = Math.max(0, seconds);
  const m = Math.floor(s / 60);
  const rest = s - m * 60;
  const sec = tenths ? rest.toFixed(1).padStart(4, '0') : String(Math.floor(rest)).padStart(2, '0');
  return `${m}:${sec}`;
}

type Phase = 'idle' | 'countdown' | 'running' | 'done';

export function TestTimer({ typeKey, onTime }: { typeKey: string; onTime?: (seconds: number) => void }) {
  const { t } = useT();
  const def = getAssessmentType(typeKey);
  const window = testWindowSeconds(typeKey);
  const [phase, setPhase] = useState<Phase>('idle');
  const [count, setCount] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const startedAt = useRef(0);
  // Sprints and other "lower is better" times keep tenths; holds round to the second.
  const tenths = def?.better === 'lower';

  // 3·2·1, then go.
  useEffect(() => {
    if (phase !== 'countdown' || count === null) return;
    if (count <= 0) { begin(); return; }
    buzz('tick');
    const id = setTimeout(() => setCount(count - 1), 1000);
    return () => clearTimeout(id);
    // begin only reads refs and setters.
  }, [phase, count]);

  // The clock itself.
  useEffect(() => {
    if (phase !== 'running') return;
    const id = setInterval(() => {
      const s = (Date.now() - startedAt.current) / 1000;
      if (window && s >= window) {
        setElapsed(window);
        setPhase('done');
        buzz('done');
        return;
      }
      setElapsed(s);
    }, 100);
    return () => clearInterval(id);
  }, [phase, window]);

  function begin() {
    setCount(null);
    startedAt.current = Date.now();
    setElapsed(0);
    setPhase('running');
    buzz('done');
  }

  function stop() {
    const s = (Date.now() - startedAt.current) / 1000;
    // The clock shows exactly the value that goes into the field.
    const shownValue = window ? s : tenths ? Math.round(s * 10) / 10 : Math.round(s);
    setElapsed(shownValue);
    setPhase('done');
    buzz('done');
    if (!window) onTime?.(shownValue);
  }

  const start = () => { setCount(COUNTDOWN); setPhase('countdown'); };
  const shown = window ? window - elapsed : elapsed;
  const running = phase === 'running';

  return (
    <Card style={{ marginBottom: space.lg }}>
      <Row gap={space.sm}>
        <Icon name="clock" size={16} color={colors.gold} />
        <T variant="label" color={colors.gold} style={{ flex: 1 }}>{window ? t('a.timer.window') : t('a.timer.stopwatch')}</T>
      </Row>
      <Text style={styles.clock} accessibilityLiveRegion={running ? 'none' : 'polite'}>{clock(phase === 'idle' && window ? window : shown, tenths && !window)}</Text>
      {phase === 'done' ? (
        <T variant="small" center style={{ marginBottom: space.sm }}>
          {window ? t('a.timer.windowDone') : t('a.timer.filled', { time: clock(elapsed, tenths) })}
        </T>
      ) : null}
      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={running ? t('a.timer.stop') : phase === 'done' ? t('a.timer.again') : t('a.timer.start')}
          onPress={running ? stop : start}
          style={({ pressed }) => [styles.big, running ? styles.stop : null, pressed ? { opacity: 0.8 } : null]}
        >
          <Text style={[styles.bigText, running ? { color: colors.text } : null]}>
            {(running ? t('a.timer.stop') : phase === 'done' ? t('a.timer.again') : t('a.timer.start')).toUpperCase()}
          </Text>
        </Pressable>
      </View>
      <StartCountdown value={phase === 'countdown' ? count : null} name={def?.name ?? ''} onSkip={begin} onCancel={() => { setCount(null); setPhase('idle'); }} />
    </Card>
  );
}

const styles = StyleSheet.create({
  clock: { fontSize: 56, lineHeight: 64, fontWeight: '300', color: colors.text, textAlign: 'center', fontVariant: ['tabular-nums'], marginVertical: space.md },
  actions: { alignItems: 'stretch' },
  big: { height: 56, borderRadius: radius.lg, backgroundColor: colors.gold, alignItems: 'center', justifyContent: 'center' },
  stop: { backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.lineStrong },
  bigText: { fontSize: 16, fontWeight: '700', letterSpacing: 2, color: colors.textInverse },
});
