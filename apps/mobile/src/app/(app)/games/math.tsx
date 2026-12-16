import { dailySeed, generateMathSprint, getMathLevel, MATH_SPRINT, newSeed, type GameLevelKey } from '@ascensis/engine';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as Haptics from 'expo-haptics';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useSubmitGame } from '@/api/hooks';
import { deviceToday } from '@/lib/games';
import { Button, Card, Icon, Loading, Notice, ProgressBar, Row, Screen, T } from '@/components/ui';
import { DailyEnded, DailyGate, useDailyEnded } from '@/components/game/DailyGate';
import { saveSlot, useGameSaves, type MathSave } from '@/stores/gameSaves';
import { colors, fonts, radius, space } from '@/theme';
import { trMaybe } from '@/lib/i18n';
import { startPractice } from '@/lib/practiceLimit';

const LEVELS: readonly GameLevelKey[] = ['easy', 'medium', 'hard'];
const SPRINT_MS = MATH_SPRINT.seconds * 1000;

/**
 * When the sprint is credited as played: when it ended. A daily sprint that
 * started before midnight and ran past it counts on the day it was started,
 * which is the only day it can count.
 */
function sprintPlayedAt(startedAt: number | null, daily: string | undefined): number {
  const ended = Math.min(Date.now(), (startedAt ?? Date.now()) + SPRINT_MS);
  return daily && startedAt !== null && deviceToday(new Date(ended)) > daily ? startedAt : ended;
}
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'del', '0', 'ok'] as const;
/** Phone-style keypad: three keys a row, the full width of the question card. */
const KEY_ROWS = [KEYS.slice(0, 3), KEYS.slice(3, 6), KEYS.slice(6, 9), KEYS.slice(9, 12)] as const;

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
  const { loaded, load } = useGameSaves();
  useEffect(() => void load(), [load]);
  if (!loaded) return <Screen title={MATH_SPRINT.name} back><Loading /></Screen>;
  return (
    <DailyGate key={slot} gameKey="math" daily={daily} slot={slot} title="Daily Math Sprint">
      <SprintHost levelKey={levelKey} daily={daily} slot={slot} />
    </DailyGate>
  );
}

/**
 * Picks the sprint once, when the saves are loaded: a saved game or the daily
 * puzzle decides the seed, else a random one. It is held from then on, so
 * clearing the save after the result is credited never swaps the sprint (and
 * its recap) away.
 */
function SprintHost({ levelKey, daily, slot }: { levelKey: GameLevelKey; daily?: string; slot: string }) {
  const remove = useGameSaves((s) => s.remove);
  const [resume] = useState(() => {
    const s = useGameSaves.getState().saves[slot];
    return s?.game === 'math' ? s : undefined;
  });
  const [seed, setSeed] = useState(() => resume?.seed ?? (daily ? dailySeed('math', daily) : newSeed()));
  return (
    <Sprint
      key={`${slot}-${seed}`}
      levelKey={levelKey}
      seed={seed}
      daily={daily}
      slot={slot}
      saved={resume?.seed === seed ? resume : undefined}
      onNext={() => startPractice(() => {
        remove(slot);
        setSeed(newSeed());
      })}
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
      { level: levelKey, seed, answers, playedAt: new Date(sprintPlayedAt(startedAt, daily)).toISOString(), ...(daily ? { daily } : {}) },
      { onSuccess: () => removeSave(slot) },
    );
  }, [mutate, levelKey, seed, answers, startedAt, daily, removeSave, slot]);
  useEffect(() => {
    if (!finished || sent.current) return;
    sent.current = true;
    if (answers.length === 0) {
      // Nothing to send. A daily keeps its save, so reopening it shows this empty sprint
      // instead of the same questions again (the daily is played once).
      if (!daily) removeSave(slot);
      return;
    }
    send();
  }, [finished, answers.length, send, removeSave, slot, daily]);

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
      const right = value === q.answer;
      setFlash(right ? 'right' : 'wrong');
      // Felt as well as seen: right and wrong differ by more than the border colour.
      if (Platform.OS !== 'web') void Haptics.notificationAsync(right ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error).catch(() => undefined);
      setTimeout(() => setFlash(null), 250);
      return;
    }
    setTyped((v) => (v.length >= 5 ? v : v + k));
  };

  const correct = answers.filter(([v], i) => v === questions[i]!.answer).length;
  const remaining = startedAt === null ? MATH_SPRINT.seconds : Math.max(0, Math.ceil((SPRINT_MS - (now - startedAt)) / 1000));
  const result = submit.data;
  const dailyOver = useDailyEnded(daily);
  const title = daily ? 'Daily Math Sprint' : `${MATH_SPRINT.name} · ${level.name}`;

  if (startedAt === null && dailyOver && daily) return <DailyEnded gameKey="math" daily={daily} title={title} />;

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
    const wrong = answers.length - correct;
    const accuracy = answers.length ? correct / answers.length : 0;
    const enoughRight = correct >= level.pass;
    const accurateEnough = accuracy >= MATH_SPRINT.minAccuracy;
    const passed = enoughRight && accurateEnough;
    const credited = result && !result.queued ? result.response : null;
    const mistakes = answers.flatMap(([v], i) => (v === questions[i]!.answer ? [] : [{ i, q: questions[i]!, given: v }]));
    const verdict = answers.length === 0
      ? 'No answers this time.'
      : passed
        ? 'Passed'
        : !enoughRight
          ? `Not passed: ${level.pass - correct} more correct needed`
          : `Not passed: accuracy below ${Math.round(MATH_SPRINT.minAccuracy * 100)}%`;
    return (
      <Screen title={title} back>
        <Card accent={answers.length ? (passed ? colors.success : colors.warning) : undefined}>
          <T variant="heading" center color={answers.length ? (passed ? colors.success : colors.warning) : colors.text}>{verdict}</T>
          <Row style={{ marginTop: space.lg, justifyContent: 'space-around' }}>
            <Figure label="Correct" value={`${correct}`} detail={`${level.pass} needed`} good={enoughRight} />
            <Figure label="Wrong" value={`${wrong}`} />
            <Figure label="Accuracy" value={`${Math.round(accuracy * 100)}%`} detail={`${Math.round(MATH_SPRINT.minAccuracy * 100)}% needed`} good={answers.length ? accurateEnough : undefined} />
          </Row>

          {answers.length > 0 ? (
            <View style={{ marginTop: space.lg, paddingTop: space.md, borderTopWidth: 1, borderTopColor: colors.line }}>
              {submit.isPending || submit.isIdle ? <T variant="small" center>Sending your result…</T> : null}
              {result?.queued ? <T variant="small" center>You’re offline. The result is saved and will be credited when you’re back online.</T> : null}
              {credited ? (
                <T variant="bodyStrong" center color={credited.pointsAwarded > 0 ? colors.gold : colors.textMuted}>
                  {credited.pointsAwarded > 0
                    ? `+${credited.pointsAwarded} Quickness point${credited.pointsAwarded === 1 ? '' : 's'} · ${credited.xpAwarded > 0 ? `+${credited.xpAwarded} XP` : 'daily game XP already reached'}`
                    : 'Recorded. No points this time.'}
                </T>
              ) : null}
              {submit.isError ? <Notice tone="warning" title="Not credited">{errorMessage(submit.error)}</Notice> : null}
            </View>
          ) : null}

          <Row style={{ marginTop: space.md, justifyContent: 'center', flexWrap: 'wrap' }}>
            {submit.isError ? <Button label="Try again" variant="ghost" onPress={send} /> : null}
            {daily ? <Button label="Leaderboard" icon="trophy" onPress={() => router.replace({ pathname: '/games/daily', params: { game: 'math' } })} /> : <Button label="Play again" onPress={onNext} />}
            <Button label="Games" variant="ghost" onPress={() => router.back()} />
          </Row>
        </Card>

        {mistakes.length > 0 ? (
          <Card style={{ marginTop: space.md }}>
            <T variant="label">Mistakes</T>
            {mistakes.slice(0, 12).map(({ i, q, given }) => (
              <Row key={i} style={{ paddingVertical: space.xs }}>
                <T variant="body" style={{ flex: 1, fontVariant: ['tabular-nums'] }}>{q.text} = {q.answer}</T>
                <T variant="small" color={colors.danger} style={{ fontVariant: ['tabular-nums'] }}>you: {given}</T>
              </Row>
            ))}
            {mistakes.length > 12 ? <T variant="tiny" style={{ marginTop: space.xs }}>and {mistakes.length - 12} more</T> : null}
          </Card>
        ) : null}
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
        {flash ? (
          <View pointerEvents="none" style={styles.flash} accessibilityLabel={trMaybe(flash === 'right' ? 'Correct' : 'Wrong')} accessibilityLiveRegion="assertive">
            <Icon name={flash === 'right' ? 'check' : 'close'} size={22} color={flash === 'right' ? colors.success : colors.danger} strokeWidth={2.6} />
          </View>
        ) : null}
        <T style={{ fontSize: 40, lineHeight: 50, fontFamily: fonts.bodyBold, color: colors.text }} accessibilityLiveRegion="polite">{q.text}</T>
        <T style={{ fontSize: 32, lineHeight: 42, fontFamily: fonts.bodySemiBold, color: colors.gold, marginTop: space.sm, minHeight: 42, fontVariant: ['tabular-nums'] }}>{typed || ' '}</T>
      </Card>

      <View style={styles.pad}>
        {KEY_ROWS.map((row) => (
          <View key={row.join('')} style={styles.row}>
            {row.map((k) => (
              <Pressable
                key={k}
                onPress={() => key(k)}
                accessibilityRole="button"
                accessibilityLabel={trMaybe(k === 'del' ? 'Delete' : k === 'ok' ? 'Submit answer' : k)}
                style={({ pressed }) => [styles.key, k === 'ok' ? { backgroundColor: colors.goldSoft } : null, pressed ? { opacity: 0.6 } : null]}>
                {k === 'del' ? <Icon name="backspace" size={26} color={colors.text} />
                  : k === 'ok' ? <Icon name="check" size={26} color={colors.gold} strokeWidth={2.2} />
                  : <T style={{ fontSize: 26, lineHeight: 32, fontFamily: fonts.bodySemiBold, color: colors.text, fontVariant: ['tabular-nums'] }}>{k}</T>}
              </Pressable>
            ))}
          </View>
        ))}
      </View>
    </Screen>
  );
}

/** One number on the recap; `good` colours it pass (true) or fail (false). */
function Figure({ label, value, detail, good }: { label: string; value: string; detail?: string; good?: boolean }) {
  return (
    <View style={{ alignItems: 'center', minWidth: 80 }}>
      <T style={{ fontSize: 28, lineHeight: 34, fontFamily: fonts.bodyBold, fontVariant: ['tabular-nums'], color: good === undefined ? colors.text : good ? colors.success : colors.warning }}>{value}</T>
      <T variant="label" style={{ marginTop: space.xxs }}>{label}</T>
      {detail ? <T variant="tiny">{detail}</T> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  pad: { gap: space.sm, marginTop: space.lg },
  flash: { position: 'absolute', top: space.sm, right: space.sm },
  row: { flexDirection: 'row', gap: space.sm },
  key: { flex: 1, height: 60, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, backgroundColor: colors.surfaceRaised },
});
