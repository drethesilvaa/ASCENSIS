import { ACTIVITY_TYPES } from '@ascensis/engine';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Animated, PanResponder, StyleSheet, Text, View } from 'react-native';
import { activityIcon, Button, Card, Chip, Icon, Screen, Section, T } from '@/components/ui';
import { HeroAction } from '@/components/art/HeroAction';
import { SetsEditor } from '@/components/game/SetsEditor';
import { useLiveActivity } from '@/stores/liveActivity';
import { endLiveActivity, startLiveActivity, updateLiveActivity } from '@/services/liveActivity';
import { colors, space } from '@/theme';

const QUICK_TYPES = ['strength_training', 'wod', 'bodyweight_training', 'core_training', 'running', 'cycling', 'swimming', 'bjj', 'martial_arts', 'football', 'basketball', 'mobility'];
const SET_TYPES = new Set(['strength_training', 'wod', 'bodyweight_training', 'core_training']);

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
        <Animated.View {...pan.panHandlers} style={[styles.sliderThumb, { transform: [{ translateX: offset }] }]}> 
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
  const [elapsed, setElapsed] = useState(0);
  const running = startedAt !== null;
  const types = useMemo(() => QUICK_TYPES.map((key) => ACTIVITY_TYPES.find((type) => type.key === key)).filter(Boolean), []);

  useEffect(() => {
    if (!startedAt) return;
    const update = () => setElapsed(Math.max(0, Math.floor((Date.now() - startedAt) / 1000)));
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [startedAt]);

  useEffect(() => {
    if (!startedAt) return;
    void updateLiveActivity({ activityName: ACTIVITY_TYPES.find((type) => type.key === typeKey)?.name ?? 'Activity', startedAt, setCount: sets.length });
  }, [sets.length, startedAt, typeKey]);

  useEffect(() => {
    if (!startedAt) return;
    const timer = setInterval(() => {
      void updateLiveActivity({ activityName: ACTIVITY_TYPES.find((type) => type.key === typeKey)?.name ?? 'Activity', startedAt, setCount: sets.length });
    }, 1000);
    return () => clearInterval(timer);
  }, [sets.length, startedAt, typeKey]);

  const finish = () => {
    if (!startedAt) return;
    const durationSec = Math.max(1, Math.floor((Date.now() - startedAt) / 1000));
    router.replace({ pathname: `/log/${typeKey}`, params: { durationSec: String(durationSec), startedAt: new Date(startedAt).toISOString(), sets: sets.length ? JSON.stringify(sets) : undefined } });
    endLiveActivity();
    clear();
  };

  return (
    <Screen title={running ? (ACTIVITY_TYPES.find((type) => type.key === typeKey)?.name ?? 'Activity') : 'Start activity'} subtitle={running ? sessionDate(startedAt) : undefined} back="close" glow={false} footer={running ? <SlideToFinish onFinish={finish} /> : undefined}>
      <Card accent={running ? colors.gold : colors.line} style={styles.timerCard}>
        <View style={[styles.timerIcon, running ? { backgroundColor: colors.goldSoft } : null]}>
          <Icon name={activityIcon(typeKey)} size={24} color={running ? colors.gold : colors.textMuted} />
        </View>
        <View style={styles.timerCopy}>
          <T variant="number" color={running ? colors.text : colors.textMuted} style={styles.timer}>{clock(elapsed)}</T>
          <T variant="small" color={colors.textMuted}>{running ? 'Session in progress' : 'Choose an activity to begin'}</T>
        </View>
        {running ? <T variant="label" color={colors.gold}>LIVE</T> : null}
      </Card>

      {!running ? (
        <>
          <Section title="Activity type" style={{ marginTop: space.xl }}>
            <View style={styles.grid}>
              {types.map((type) => type ? <Chip key={type.key} label={type.name} icon={activityIcon(type.key)} selected={type.key === typeKey} onPress={() => chooseType(type.key)} /> : null)}
            </View>
          </Section>
          <Button label="Begin session" onPress={() => { setElapsed(0); begin(); void startLiveActivity({ activityName: ACTIVITY_TYPES.find((type) => type.key === typeKey)?.name ?? 'Activity', startedAt: Date.now(), setCount: 0 }); }} icon="run" style={{ marginTop: space.xl }} />
          <T variant="tiny" color={colors.textMuted} center style={{ marginTop: space.md }}>You can add sets, distance, effort and notes after you stop the timer.</T>
        </>
      ) : (
        <>
          {SET_TYPES.has(typeKey) ? (
            <View style={{ marginTop: space.xl }}>
              <SetsEditor sets={sets} onChange={setSets} bodyweightOnly={typeKey === 'bodyweight_training'} compactPicker />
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
