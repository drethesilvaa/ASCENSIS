import { generateSudoku, getGameLevel, sudokuConflicts, type GameLevelKey } from '@ascensis/engine';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useSolveSudoku } from '@/api/hooks';
import { Button, Card, Notice, Row, Screen, T } from '@/components/ui';
import { colors, fonts, radius, space } from '@/theme';

const LEVELS: readonly GameLevelKey[] = ['easy', 'medium', 'hard'];
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

const newSeed = () => Math.floor(Math.random() * 2 ** 32);

/** One Sudoku, generated on the device. A full grid with no conflicts is sent to the API to be credited. */
export default function Sudoku() {
  const params = useLocalSearchParams<{ level?: string }>();
  const levelKey: GameLevelKey = LEVELS.includes(params.level as GameLevelKey) ? (params.level as GameLevelKey) : 'easy';
  const [seed, setSeed] = useState(newSeed);
  // A new seed remounts the game, so every puzzle starts from a clean board, timer and submission.
  return <Game key={`${levelKey}-${seed}`} levelKey={levelKey} seed={seed} onNext={() => setSeed(newSeed())} />;
}

function Game({ levelKey, seed, onNext }: { levelKey: GameLevelKey; seed: number; onNext: () => void }) {
  const level = getGameLevel('sudoku', levelKey)!;
  // Generation takes a fraction of a second.
  const [puzzle] = useState(() => generateSudoku(level.clues, seed));
  const [board, setBoard] = useState(puzzle.puzzle);
  const [selected, setSelected] = useState<number | null>(null);
  const [startedAt] = useState(() => Date.now());
  const [elapsed, setElapsed] = useState(0);
  const solve = useSolveSudoku();
  const { mutate } = solve;

  const conflicts = useMemo(() => sudokuConflicts(board), [board]);
  const complete = !board.includes('0') && conflicts.size === 0;

  useEffect(() => {
    if (complete) return;
    const id = setInterval(() => setElapsed(Math.floor((Date.now() - startedAt) / 1000)), 1000);
    return () => clearInterval(id);
  }, [complete, startedAt]);

  const submit = useCallback(() => {
    const durationSeconds = Math.floor((Date.now() - startedAt) / 1000);
    setElapsed(durationSeconds);
    mutate({ level: levelKey, puzzle: puzzle.puzzle, solution: board, durationSeconds });
  }, [mutate, levelKey, puzzle.puzzle, board, startedAt]);

  // The moment the grid is full and clash-free, it is sent once to be credited.
  const sent = useRef(false);
  useEffect(() => {
    if (!complete || sent.current) return;
    sent.current = true;
    submit();
  }, [complete, submit]);

  const enter = (digit: number) => {
    if (selected === null || puzzle.puzzle[selected] !== '0'  || complete) return;
    setBoard((b) => b.slice(0, selected) + String(digit) + b.slice(selected + 1));
  };

  const { width } = useWindowDimensions();
  const cell = Math.floor(Math.min(width - space.lg * 2, 460) / 9);
  const sel = selected === null ? null : { r: Math.floor(selected / 9), c: selected % 9, d: board[selected] };

  return (
    <Screen title={`Sudoku · ${level.name}`} back>
      <Row style={{ justifyContent: 'space-between', marginBottom: space.md }}>
        <T variant="small">{level.points} point{level.points === 1 ? '' : 's'} · {level.xp} XP</T>
        <T variant="bodyStrong" style={{ fontVariant: ['tabular-nums'] }}>{mmss(elapsed)}</T>
      </Row>

      <View style={[styles.board, { width: cell * 9 + 4, alignSelf: 'center' }]} accessibilityLabel="Sudoku board">
        {[...board].map((ch, i) => {
          const r = Math.floor(i / 9);
          const c = i % 9;
          const given = puzzle.puzzle[i] !== '0';
          const isSel = i === selected;
          const related = sel !== null && (sel.r === r || sel.c === c || (Math.floor(sel.r / 3) === Math.floor(r / 3) && Math.floor(sel.c / 3) === Math.floor(c / 3)));
          const same = sel !== null && sel.d !== '0' && ch === sel.d;
          return (
            <Pressable
              key={i}
              onPress={() => setSelected(i)}
              accessibilityRole="button"
              accessibilityLabel={`Row ${r + 1}, column ${c + 1}, ${ch === '0' ? 'empty' : ch}${given ? ', given' : ''}`}
              style={{
                width: cell,
                height: cell,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: isSel ? colors.goldSoft : same ? colors.lumeSoft : related ? colors.surfaceRaised : colors.surface,
                borderRightWidth: c === 8 ? 0 : c % 3 === 2 ? 2 : StyleSheet.hairlineWidth,
                borderBottomWidth: r === 8 ? 0 : r % 3 === 2 ? 2 : StyleSheet.hairlineWidth,
                borderColor: c % 3 === 2 || r % 3 === 2 ? colors.lineStrong : colors.line,
              }}>
              {ch !== '0' ? (
                <T style={{ fontSize: cell * 0.5, lineHeight: cell * 0.62, fontFamily: given ? fonts.bodyBold : fonts.body, color: conflicts.has(i) && !given ? colors.danger : given ? colors.text : colors.gold }}>{ch}</T>
              ) : null}
            </Pressable>
          );
        })}
      </View>

      {complete ? (
        <Card style={{ marginTop: space.lg }}>
          {solve.isPending || solve.isIdle ? <T variant="body" center>Checking…</T> : null}
          {solve.isSuccess ? (
            <>
              <T variant="heading" center>Solved in {mmss(solve.data.result.durationSeconds)}</T>
              <T variant="small" center style={{ marginTop: space.xs }}>
                +{solve.data.pointsAwarded} point{solve.data.pointsAwarded === 1 ? '' : 's'} · {solve.data.xpAwarded > 0 ? `+${solve.data.xpAwarded} XP` : 'Daily game XP reached'}
              </T>
            </>
          ) : null}
          {solve.isError ? <Notice tone="warning" title="Not credited">{errorMessage(solve.error)}</Notice> : null}
          <Row style={{ marginTop: space.md, justifyContent: 'center' }}>
            {solve.isError ? <Button label="Try again" variant="ghost" onPress={submit} /> : null}
            <Button label="Next puzzle" onPress={onNext} />
            <Button label="Games" variant="ghost" onPress={() => router.back()} />
          </Row>
        </Card>
      ) : (
        <>
          <View style={styles.pad}>
            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => (
              <Pressable key={d} onPress={() => enter(d)} accessibilityRole="button" accessibilityLabel={`Enter ${d}`} style={[styles.key, { width: cell * 0.95, height: cell * 1.15 }]}>
                <T style={{ fontSize: 22, fontFamily: fonts.bodySemiBold, color: colors.text }}>{d}</T>
              </Pressable>
            ))}
          </View>
          <Row style={{ justifyContent: 'center', marginTop: space.md }}>
            <Button label="Erase" small variant="ghost" icon="close" onPress={() => selected !== null && puzzle.puzzle[selected] === '0' && setBoard((b) => b.slice(0, selected) + '0' + b.slice(selected + 1))} />
            <Button label="New puzzle" small variant="ghost" icon="refresh" onPress={onNext} />
          </Row>
          {conflicts.size > 0 ? <T variant="tiny" center style={{ marginTop: space.sm }}>Numbers in red clash with a row, column or box.</T> : null}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  board: { flexDirection: 'row', flexWrap: 'wrap', borderWidth: 2, borderColor: colors.lineStrong, borderRadius: radius.sm, overflow: 'hidden', backgroundColor: colors.surface },
  pad: { flexDirection: 'row', justifyContent: 'center', gap: space.xxs, marginTop: space.lg },
  key: { alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm, backgroundColor: colors.surfaceRaised },
});
