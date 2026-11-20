import { dailySeed, generateMathSprint, getMathLevel, MATH_SPRINT, newSeed, type GameLevelKey } from '@ascensis/engine';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useSubmitGame } from '@/api/hooks';
import { Button, Card, Loading, Notice, ProgressBar, Row, Screen, T } from '@/components/ui';
import { saveSlot, useGameSaves, type MathSave } from '@/stores/gameSaves';
import { colors, fonts, radius, space } from '@/theme';

const LEVELS: readonly GameLevelKey[] = ['easy', 'medium', 'hard'];
const SPRINT_MS = MATH_SPRINT.seconds * 1000;
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'del', '0', 'ok'] as const;

/**
 * A math sprint: as many answers as possible in 60 seconds. Questions come
 * from a seed (the daily sprint's seed is the same for everyone that day).
 * The clock is wall time from the start: leaving the app does not stop it.
 */
export default function MathSprint() {
  const params = useLocalSearchParams<{ level?: string; daily?: string }>();
  const daily = params.daily && /^\d{4}-\d{2}-\d{2}$/.test(params.daily) ? params.daily : undefined;
  const levelKey: GameLevelKey = daily ? MATH_SPRINT.dailyLevel : LEVELS.includes(params.level as GameLevelKey) ? (params.level as GameLevelKey) : 'easy';
  const slot = saveSlot('math', levelKey, daily);
  const { loaded, load, saves, remove } = useGameSaves();
  // Free play deals a random board; a saved game or the daily puzzle decides the seed instead.
  const [randomSeed, setRandomSeed] = useState(newSeed);
  useEffect(() => void load(), [load]);
  const saved = saves[slot];
  const seed = !loaded ? null : saved?.game === 'math' ? saved.seed : daily ? dailySeed('math', daily) : randomSeed;

  if (seed === null) return <Screen title={MATH_SPRINT.name} back><Loading /></Screen>;
  return (
    <Sprint
      key={`${slot}-${seed}`}
      levelKey={levelKey}
      seed={seed}
      daily={daily}
      slot={slot}
      saved={saved?.game === 'math' && saved.seed === seed ? saved : undefined}
      onNext={() => {
        remove(slot);
        setRandomSeed(newSeed());
      }}
    />
  );
}

function Sprint({ levelKey, seed, daily, slot, saved, onNext }: { levelKey: GameLevelKey; seed: number; daily?: string; slot: string; saved?: MathSave; onNext: () => void }) {
  const level = getMathLevel(levelKey)!;
  const questions = useMemo(() => generateMathSprint(levelKey, seed), [levelKey, seed]);
  const put = useGameSaves((s) => s.put);
  const removeSave = useGameSaves((s) => s.remove);
  const submit = useSubmitGame('math', daily ? `Daily Math Sprint (${daily})` : `Math Sprint ${level.name}`);

  const [startedAt, setStartedAt] = useState<number | null>(saved?.startedAt ?? null);
  const [answers, setAnswers] = useState<[number, number][]>(saved?.answers ?? []);
  const [typed, setTyped] = useState('');
  const [flash, setFlash] = useState<'right' | 'wrong' | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const finished = startedAt !== null && now - startedAt >= SPRINT_MS;

  useEffect(() => {
    if (startedAt === null || finished) return;
    const id = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(id);
  }, [startedAt, finished]);

  useEffect(() => {
    if (startedAt !== null && !finished) put(slot, { game: 'math', level: levelKey, seed, daily, startedAt, answers, savedAt: new Date().toISOString() });
  }, [startedAt, answers, finished, put, slot, levelKey, seed, daily]);

  const sent = useRef(false);
  const { mutate } = submit;
  const send = useCallback(() => {
    mutate(
      { level: levelKey, seed, answers, playedAt: new Date(Math.min(Date.now(), (startedAt ?? Date.now()) + SPRINT_MS)).toISOString(), ...(daily ? { daily } : {}) },
      { onSuccess: () => removeSave(slot) },
    );
  }, [mutate, levelKey, seed, answers, startedAt, daily, removeSave, slot]);
  useEffect(() => {
    if (!finished || sent.current) return;
    sent.current = true;
    if (answers.length === 0) {
      removeSave(slot);
      return;
    }
    send();
  }, [finished, answers.length, send, removeSave, slot]);

  const start = () => {
    const t = Date.now();
    setStartedAt(t);
    setNow(t);
  };
  const key = (k: (typeof KEYS)[number]) => {
    if (startedAt === null || finished) return;
    if (k === 'del') return setTyped((v) => v.slice(0, -1));
    if (k === 'ok') {
      if (!typed) return;
      const value = Number(typed);
      const q = questions[answers.length]!;
      setAnswers((a) => [...a, [value, Date.now() - startedAt]]);
      setTyped('');
      setFlash(value === q.answer ? 'right' : 'wrong');
      setTimeout(() => setFlash(null), 250);
      return;
    }
    setTyped((v) => (v.length >= 5 ? v : v + k));
  };

  const correct = answers.filter(([v], i) => v === questions[i]!.answer).length;
  const remaining = startedAt === null ? MATH_SPRINT.seconds : Math.max(0, Math.ceil((SPRINT_MS - (now - startedAt)) / 1000));
  const result = submit.data;
  const title = daily ? 'Daily Math Sprint' : `${MATH_SPRINT.name} · ${level.name}`;

  if (startedAt === null) {
    return (
      <Screen title={title} subtitle={daily ? `${level.name} · ${daily}` : undefined} back>
        <Card>
          <T variant="heading">{MATH_SPRINT.seconds} seconds</T>
          <T variant="small" style={{ marginTop: space.xs }}>
            {level.ops.map((o) => (o === '-' ? '−' : o)).join(' ')} · {level.pass} correct to earn {level.points} point{level.points === 1 ? '' : 's'} and {level.xp} XP, with at least {Math.round(MATH_SPRINT.minAccuracy * 100)}% right.
          </T>
          <T variant="tiny" style={{ marginTop: space.sm }}>The clock doesn’t stop once you start, even if you leave the app.</T>
          <Button label="Start" onPress={start} style={{ marginTop: space.lg }} />
        </Card>
      </Screen>
    );
  }

  if (finished) {
    return (
      <Screen title={title} back>
        <Card>
          <T variant="heading" center>{correct} correct</T>
          <T variant="small" center style={{ marginTop: space.xs }}>{answers.length - correct} wrong · {level.pass} needed to pass</T>
          {answers.length === 0 ? <T variant="small" center style={{ marginTop: space.sm }}>No answers this time.</T> : null}
          {answers.length > 0 && (submit.isPending || submit.isIdle) ? <T variant="body" center style={{ marginTop: space.sm }}>Checking…</T> : null}
          {result?.queued ? <T variant="small" center style={{ marginTop: space.sm }}>You’re offline. The result is saved and will be credited when you’re back online.</T> : null}
          {result && !result.queued ? (
            <T variant="small" center style={{ marginTop: space.sm }}>
              {result.response.pointsAwarded > 0 ? `+${result.response.pointsAwarded} point${result.response.pointsAwarded === 1 ? '' : 's'} · ${result.response.xpAwarded > 0 ? `+${result.response.xpAwarded} XP` : 'Daily game XP reached'}` : 'Below the pass mark: recorded, but no points this time.'}
            </T>
          ) : null}
          {submit.isError ? <Notice tone="warning" title="Not credited">{errorMessage(submit.error)}</Notice> : null}
          <Row style={{ marginTop: space.md, justifyContent: 'center', flexWrap: 'wrap' }}>
            {submit.isError ? <Button label="Try again" variant="ghost" onPress={send} /> : null}
            {daily ? <Button label="Leaderboard" icon="trophy" onPress={() => router.replace({ pathname: '/games/daily', params: { game: 'math' } })} /> : <Button label="Play again" onPress={onNext} />}
            <Button label="Games" variant="ghost" onPress={() => router.back()} />
          </Row>
        </Card>
      </Screen>
    );
  }

  const q = questions[answers.length]!;
  return (
    <Screen title={title} back scroll={false}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T variant="small">{correct} correct · {answers.length - correct} wrong</T>
        <T variant="bodyStrong" color={remaining <= 10 ? colors.warning : colors.text} style={{ fontVariant: ['tabular-nums'] }}>{remaining}s</T>
      </Row>
      <View style={{ marginTop: space.sm }}>
        <ProgressBar value={remaining} max={MATH_SPRINT.seconds} color={remaining <= 10 ? colors.warning : colors.lume} height={4} />
      </View>

      <Card style={{ marginTop: space.lg, alignItems: 'center', borderColor: flash === 'right' ? colors.success : flash === 'wrong' ? colors.danger : undefined, borderWidth: flash ? 2 : undefined }}>
        <T style={{ fontSize: 40, lineHeight: 50, fontFamily: fonts.bodyBold, color: colors.text }} accessibilityLiveRegion="polite">{q.text}</T>
        <T style={{ fontSize: 32, lineHeight: 42, fontFamily: fonts.bodySemiBold, color: colors.gold, marginTop: space.sm, minHeight: 42, fontVariant: ['tabular-nums'] }}>{typed || ' '}</T>
      </Card>

      <View style={styles.pad}>
        {KEYS.map((k) => (
          <Pressable
            key={k}
            onPress={() => key(k)}
            accessibilityRole="button"
            accessibilityLabel={k === 'del' ? 'Delete' : k === 'ok' ? 'Submit answer' : k}
            style={[styles.key, k === 'ok' ? { backgroundColor: colors.goldSoft } : null]}>
            <T style={{ fontSize: 24, fontFamily: fonts.bodySemiBold, color: colors.text }}>{k === 'del' ? '⌫' : k === 'ok' ? '↵' : k}</T>
          </Pressable>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pad: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.xs, marginTop: space.lg },
  key: { width: '30%', height: 60, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm, backgroundColor: colors.surfaceRaised },
});
