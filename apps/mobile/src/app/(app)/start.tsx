import { ACTIVITY_TYPES } from '@ascensis/engine';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Animated, PanResponder, StyleSheet, Text, View } from 'react-native';
import { activityIcon, Button, Card, Chip, Field, Icon, Notice, Row, Screen, Section, T } from '@/components/ui';
import { SetsEditor } from '@/components/game/SetsEditor';
import { TemplateBar } from '@/components/game/TemplateBar';
import { activeSeconds, STALE_SESSION_MS, useLiveActivity } from '@/stores/liveActivity';
import { endLiveActivity, startLiveActivity, updateLiveActivity } from '@/services/liveActivity';
import { colors, space } from '@/theme';

const QUICK_TYPES = ['strength_training', 'wod', 'bodyweight_training', 'core_training', 'running', 'cycling', 'swimming', 'bjj', 'martial_arts', 'football', 'basketball', 'mobility'];
const SET_TYPES = new Set(['strength_training', 'wod', 'bodyweight_training', 'core_training']);
/** Everything that can be timed live: types with a duration or sets (not sleep, meals, water or habits). */
const TIMED_TYPES = ACTIVITY_TYPES.filter((t) => t.key !== 'sleep' && (t.requiresDuration || t.fields.includes('sets')));

function clock(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}

function sessionDate(timestamp: number | null): string | undefined {
  if (!timestamp) return undefined;
  const date = new Date(timestamp);
  return `${date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })} · Started ${date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`;
}

function SlideToFinish({ onFinish }: { onFinish: () => void }) {
  const [trackWidth, setTrackWidth] = useState(0);
  const offset = useMemo(() => new Animated.Value(0), []);
  const thumb = 60;
  const max = Math.max(0, trackWidth - thumb - 10);
  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderMove: (_, gesture) => offset.setValue(Math.max(0, Math.min(max, gesture.dx))),
    onPanResponderRelease: (_, gesture) => {
      if (max > 0 && gesture.dx >= max * 0.82) {
        Animated.timing(offset, { toValue: max, duration: 120, useNativeDriver: true }).start(onFinish);
      } else {
        Animated.spring(offset, { toValue: 0, useNativeDriver: true, bounciness: 8 }).start();
      }
    },
    onPanResponderTerminate: () => Animated.spring(offset, { toValue: 0, useNativeDriver: true }).start(),
  }), [max, offset, onFinish]);

  return (
    <View style={styles.sliderWrap}>
      <View style={styles.sliderTrack} onLayout={(event) => setTrackWidth(event.nativeEvent.layout.width)}>
        <Text style={styles.sliderLabel}>SLIDE TO FINISH</Text>
        <Animated.View
          {...pan.panHandlers}
          accessible
          accessibilityRole="button"
          accessibilityLabel="Finish session"
          accessibilityHint="Slide right, or double-tap, to finish and add details."
          accessibilityActions={[{ name: 'activate', label: 'Finish session' }]}
          onAccessibilityAction={(e) => {
            if (e.nativeEvent.actionName === 'activate') onFinish();
          }}
          style={[styles.sliderThumb, { transform: [{ translateX: offset }] }]}>
          <Icon name="chevronRight" size={28} color={colors.bg} />
        </Animated.View>
      </View>
    </View>
  );
}

export default function StartActivity() {
  const startedAt = useLiveActivity((state) => state.startedAt);
  const typeKey = useLiveActivity((state) => state.typeKey);
  const sets = useLiveActivity((state) => state.sets);
  const chooseType = useLiveActivity((state) => state.chooseType);
  const begin = useLiveActivity((state) => state.begin);
  const setSets = useLiveActivity((state) => state.setSets);
  const clear = useLiveActivity((state) => state.clear);
  const pausedAt = useLiveActivity((state) => state.pausedAt);
  const pausedMs = useLiveActivity((state) => state.pausedMs);
  const pause = useLiveActivity((state) => state.pause);
  const resume = useLiveActivity((state) => state.resume);
  const [elapsed, setElapsed] = useState(() => activeSeconds({ startedAt, pausedAt, pausedMs }));
  const [search, setSearch] = useState('');
  const [showAll, setShowAll] = useState(false);
  /** Rest between sets (A12): a template's own, else 90 s. */
  const [restSec, setRestSec] = useState(90);
  const running = startedAt !== null;
  const paused = pausedAt !== null;
  // Still running from a launch before the app was closed — likely forgotten.
  const [stale] = useState(() => !!startedAt && Date.now() - startedAt > STALE_SESSION_MS);
  const typeName = ACTIVITY_TYPES.find((type) => type.key === typeKey)?.name ?? 'Activity';
  const needle = search.trim().toLowerCase();
  const types = useMemo(() => {
    if (needle) return TIMED_TYPES.filter((t) => `${t.name} ${t.key}`.toLowerCase().includes(needle));
    if (showAll) return TIMED_TYPES;
    const quick = QUICK_TYPES.map((key) => TIMED_TYPES.find((type) => type.key === key)).filter((t) => t !== undefined);
    // Keep a type chosen from the full list visible after collapsing it.
    const chosen = TIMED_TYPES.find((t) => t.key === typeKey);
    return chosen && !quick.includes(chosen) ? [chosen, ...quick] : quick;
  }, [needle, showAll, typeKey]);

  useEffect(() => {
    if (!startedAt) return;
    const update = () => setElapsed(activeSeconds({ startedAt, pausedAt, pausedMs }));
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [startedAt, pausedAt, pausedMs]);

  useEffect(() => {
    if (!startedAt) return;
    // The widget counts from a start instant; shift it by the paused time so it shows active time.
    const push = () => void updateLiveActivity({ activityName: paused ? `${typeName} (paused)` : typeName, startedAt: Date.now() - activeSeconds({ startedAt, pausedAt, pausedMs }) * 1000, setCount: sets.length });
    push();
    if (paused) return;
    const timer = setInterval(push, 1000);
    return () => clearInterval(timer);
  }, [sets.length, startedAt, typeName, paused, pausedAt, pausedMs]);

  const discard = () => {
    endLiveActivity();
    clear();
  };

  const finish = () => {
    if (!startedAt) return;
    const durationSec = Math.max(1, activeSeconds({ startedAt, pausedAt, pausedMs }));
    router.replace({ pathname: `/log/${typeKey}`, params: { durationSec: String(durationSec), startedAt: new Date(startedAt).toISOString(), sets: sets.length ? JSON.stringify(sets) : undefined } });
    endLiveActivity();
    clear();
  };

  return (
    <Screen
      title={running ? typeName : 'Start activity'}
      subtitle={running ? sessionDate(startedAt) : undefined}
      back="close"
      glow={false}
      footer={running ? (
        <View style={{ gap: space.sm }}>
          <SlideToFinish onFinish={finish} />
          <Row gap={space.sm} style={{ justifyContent: 'center' }}>
            <Button label={paused ? 'Resume' : 'Pause'} icon={paused ? 'run' : 'clock'} variant="secondary" small onPress={paused ? resume : pause} />
            <Button label="Finish" icon="check" variant="secondary" small onPress={finish} />
          </Row>
        </View>
      ) : undefined}>
      <Card accent={running ? colors.gold : colors.line} style={styles.timerCard}>
        <View style={[styles.timerIcon, running ? { backgroundColor: colors.goldSoft } : null]}>
          <Icon name={activityIcon(typeKey)} size={24} color={running ? colors.gold : colors.textMuted} />
        </View>
        <View style={styles.timerCopy}>
          <T variant="number" color={running ? colors.text : colors.textMuted} style={styles.timer}>{clock(elapsed)}</T>
          <T variant="small" color={colors.textMuted} accessibilityLiveRegion="polite">{running ? (paused ? 'Paused — the clock is stopped' : 'Session in progress') : 'Choose an activity to begin'}</T>
        </View>
        {running ? <T variant="label" color={paused ? colors.textMuted : colors.gold}>{paused ? 'PAUSED' : 'LIVE'}</T> : null}
      </Card>
      {running && stale ? (
        <Notice tone="warning" title="Still running from earlier">
          <View>
            <T variant="small" color={colors.text}>This session started {sessionDate(startedAt)?.split(' · ')[0]} and is still open — probably the app was closed. Finish it and correct the duration on the next screen, or discard it.</T>
            <Button label="Discard session" variant="ghost" small onPress={discard} style={{ alignSelf: 'flex-start', marginTop: space.sm }} />
          </View>
        </Notice>
      ) : null}

      {!running ? (
        <>
          <Section title="Activity type" style={{ marginTop: space.xl }}>
            <Field label="Search all activities" value={search} onChangeText={setSearch} placeholder="Rowing, judo, climbing…" autoCorrect={false} returnKeyType="search" />
            <View style={styles.grid}>
              {types.map((type) => <Chip key={type.key} label={type.name} icon={activityIcon(type.key)} selected={type.key === typeKey} onPress={() => chooseType(type.key)} />)}
            </View>
            {types.length === 0 ? <T variant="small" style={{ marginTop: space.sm }}>No activity matches “{search}”.</T> : null}
            {!needle ? <Button label={showAll ? 'Show fewer' : `All ${TIMED_TYPES.length} activities`} variant="ghost" small icon={showAll ? 'close' : 'chevronDown'} onPress={() => setShowAll(!showAll)} style={{ alignSelf: 'flex-start', marginTop: space.sm }} /> : null}
          </Section>
          <Button label={`Begin ${typeName.toLowerCase()}`} onPress={() => { setElapsed(0); begin(); void startLiveActivity({ activityName: typeName, startedAt: Date.now(), setCount: 0 }); }} icon="run" style={{ marginTop: space.xl }} />
          <T variant="tiny" color={colors.textMuted} center style={{ marginTop: space.md }}>You can pause, and add sets, distance, effort and notes after you stop the timer. The session survives closing the app.</T>
        </>
      ) : (
        <>
          {SET_TYPES.has(typeKey) ? (
            <View style={{ marginTop: space.xl }}>
              {sets.length === 0 ? <TemplateBar typeKey={typeKey} sets={sets} onApply={(next, template) => { setSets(next); setRestSec(template.restSec ?? 90); }} /> : null}
              <SetsEditor sets={sets} onChange={setSets} bodyweightOnly={typeKey === 'bodyweight_training'} compactPicker restSec={restSec} />
              <T variant="tiny" color={colors.textMuted} style={{ marginTop: space.xs }}>A {restSec} s rest timer starts each time you add a set.</T>
            </View>
          ) : (
            <T variant="lore" center style={{ marginTop: space.xl }}>Stay present. Ascensis will keep the time while you train. You can add distance, effort and notes when you finish.</T>
          )}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  timerAction: { position: 'absolute', right: 8, top: 4 },
  timerCard: { flexDirection: 'row', alignItems: 'center', paddingVertical: space.lg, paddingHorizontal: space.lg },
  timerIcon: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  timerCopy: { flex: 1, marginLeft: space.md },
  timer: { fontSize: 40, lineHeight: 44, fontVariant: ['tabular-nums'] },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  sliderWrap: { width: '100%', alignItems: 'center' },
  sliderTrack: { width: 230, height: 70, borderRadius: 35, paddingLeft: 60, backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.goldDeep, justifyContent: 'center', alignItems: 'center', overflow: 'hidden' },
  sliderLabel: { color: colors.textMuted, fontSize: 11, fontWeight: '700', letterSpacing: 1.2 },
  sliderThumb: { position: 'absolute', left: 5, width: 60, height: 60, borderRadius: 30, backgroundColor: colors.gold, alignItems: 'center', justifyContent: 'center' },
});
