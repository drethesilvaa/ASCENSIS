import { dailySeed, generateSudokuForLevel, getSudokuLevel, GAMES_CONFIG, newSeed, SUDOKU, sudokuConflicts, type GameLevelKey } from '@ascensis/engine';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useSubmitGame } from '@/api/hooks';
import { Button, Card, Icon, Loading, Notice, Row, Screen, T } from '@/components/ui';
import { mmss } from '@/lib/games';
import { applyHint, enter, hintsLeft, isGiven, newSudokuState, notesOf, toggleNote, undo, type SudokuState } from '@/lib/sudokuState';
import { DailyEnded, DailyGate, useDailyEnded } from '@/components/game/DailyGate';
import { saveSlot, useGameSaves, type SudokuSave } from '@/stores/gameSaves';
import { colors, fonts, radius, space } from '@/theme';
import { trMaybe } from '@/lib/i18n';
import { startPractice } from '@/lib/practiceLimit';

const LEVELS: readonly GameLevelKey[] = ['easy', 'medium', 'hard'];

/**
 * One Sudoku, generated on the device. Free play deals a new board each
 * time; the daily puzzle (`?daily=YYYY-MM-DD`) is the same board for
 * everyone that day. A game in progress is saved, so it can be left and
 * picked up again.
 */
export default function Sudoku() {
  const params = useLocalSearchParams<{ level?: string; daily?: string }>();
  const daily = params.daily && /^\d{4}-\d{2}-\d{2}$/.test(params.daily) ? params.daily : undefined;
  const levelKey: GameLevelKey = daily ? SUDOKU.dailyLevel : LEVELS.includes(params.level as GameLevelKey) ? (params.level as GameLevelKey) : 'easy';
  const slot = saveSlot('sudoku', levelKey, daily);
  const { loaded, load } = useGameSaves();
  useEffect(() => void load(), [load]);
  if (!loaded) return <Screen title="Sudoku" back><Loading /></Screen>;
  return (
    <DailyGate key={slot} gameKey="sudoku" daily={daily} slot={slot} title="Daily Sudoku">
      <GameHost levelKey={levelKey} daily={daily} slot={slot} />
    </DailyGate>
  );
}

/**
 * Picks the board once, when the saves are loaded: a saved game or the daily
 * puzzle decides the seed, else a random one. It is held from then on, so
 * clearing the save after a solve is credited never swaps the board (and the
 * result) away.
 */
function GameHost({ levelKey, daily, slot }: { levelKey: GameLevelKey; daily?: string; slot: string }) {
  const remove = useGameSaves((s) => s.remove);
  const [resume] = useState(() => {
    const s = useGameSaves.getState().saves[slot];
    return s?.game === 'sudoku' ? s : undefined;
  });
  const [seed, setSeed] = useState(() => resume?.seed ?? (daily ? dailySeed('sudoku', daily) : newSeed()));
  return (
    <Game
      // A new seed remounts the game, so every puzzle starts from a clean board, timer and submission.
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

function Game({ levelKey, seed, daily, slot, saved, onNext }: { levelKey: GameLevelKey; seed: number; daily?: string; slot: string; saved?: SudokuSave; onNext: () => void }) {
  const level = getSudokuLevel(levelKey)!;
  const put = useGameSaves((s) => s.put);
  const removeSave = useGameSaves((s) => s.remove);
  // Generation takes a few milliseconds; a saved game skips it.
  const [s, setS] = useState<SudokuState>(() => {
    if (saved) return saved.state;
    const p = generateSudokuForLevel(levelKey, seed);
    return newSudokuState(p.puzzle, p.solution);
  });
  const [selected, setSelected] = useState<number | null>(null);
  const [notesMode, setNotesMode] = useState(false);
  const [paused, setPaused] = useState(false);
  const submit = useSubmitGame('sudoku', daily ? `Daily Sudoku (${daily})` : `Sudoku ${level.name}`);

  const conflicts = useMemo(() => sudokuConflicts(s.board), [s.board]);
  const complete = !s.board.includes('0') && conflicts.size === 0;

  // ── active play time: runs only while the board is shown ──
  const clock = useRef({ base: saved?.elapsedMs ?? 0, since: null as number | null });
  const now = useCallback(() => clock.current.base + (clock.current.since === null ? 0 : Date.now() - clock.current.since), []);
  const [elapsed, setElapsed] = useState(Math.floor((saved?.elapsedMs ?? 0) / 1000));
  const running = !paused && !complete;
  useEffect(() => {
    if (!running) return;
    clock.current.since = Date.now();
    const id = setInterval(() => setElapsed(Math.floor(now() / 1000)), 1000);
    return () => {
      clearInterval(id);
      clock.current = { base: now(), since: null };
      setElapsed(Math.floor(clock.current.base / 1000));
    };
  }, [running, now]);
  // Leaving the app pauses the game.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => state !== 'active' && setPaused(true));
    return () => sub.remove();
  }, []);

  // ── saving: every change, and on pause (not once the result is sent) ──
  const sent = useRef(false);
  const latest = useRef(s);
  latest.current = s;
  const persist = useCallback(() => {
    if (sent.current) return;
    put(slot, { game: 'sudoku', level: levelKey, seed, daily, state: latest.current, elapsedMs: now(), savedAt: new Date().toISOString() });
  }, [put, slot, levelKey, seed, daily, now]);
  useEffect(() => {
    if (s.moves.length > 0 || s.notes.some(Boolean)) persist();
  }, [s, persist]);
  useEffect(() => {
    if (paused) persist();
  }, [paused, persist]);
  useEffect(() => persist, [persist]); // and when the screen closes

  // Moving on discards this board: without this, the save-on-close above would
  // write it straight back as the board unmounts, and the old puzzle would return.
  const next = () => {
    sent.current = true;
    onNext();
  };

  // ── submission: the moment the grid is full and clash-free, once ──
  const { mutate } = submit;
  const send = useCallback(() => {
    mutate(
      { level: levelKey, puzzle: s.puzzle, solution: s.board, moves: s.moves, playedAt: new Date().toISOString(), ...(daily ? { daily } : {}) },
      { onSuccess: () => removeSave(slot) },
    );
  }, [mutate, levelKey, s.puzzle, s.board, s.moves, daily, removeSave, slot]);
  useEffect(() => {
    if (!complete || sent.current) return;
    sent.current = true;
    send();
  }, [complete, send]);

  // ── midnight: an unfinished daily can no longer count, so it is closed and its save dropped ──
  const dailyOver = useDailyEnded(daily) && !complete;
  useEffect(() => {
    if (!dailyOver) return;
    sent.current = true; // stops the save-on-close from writing the board back
    setPaused(true);
    removeSave(slot);
  }, [dailyOver, removeSave, slot]);

  const press = (digit: number) => {
    if (selected === null || isGiven(s, selected) || complete || paused) return;
    setS((cur) => (notesMode && digit !== 0 ? toggleNote(cur, selected, digit) : enter(cur, selected, digit, now())));
  };
  const hint = () => {
    const { state, cell } = applyHint(s, selected, now());
    if (cell === null) return;
    setS(state);
    setSelected(cell);
  };

  const { width } = useWindowDimensions();
  const cell = Math.floor(Math.min(width - space.lg * 2, 460) / 9);
  const sel = selected === null ? null : { r: Math.floor(selected / 9), c: selected % 9, d: s.board[selected] };
  const placed = useMemo(() => {
    const n = Array.from({ length: 10 }, () => 0);
    // Only clash-free placements count: a wrongly placed digit must not mark it as finished.
    s.board.split('').forEach((ch, i) => { if (!conflicts.has(i)) n[Number(ch)]!++; });
    return n;
  }, [s.board, conflicts]);
  const result = submit.data;

  if (dailyOver && daily) return <DailyEnded gameKey="sudoku" daily={daily} title="Daily Sudoku" />;

  return (
    <Screen title={daily ? 'Daily Sudoku' : `Sudoku · ${level.name}`} subtitle={daily ? `${level.name} · ${daily}` : undefined} back>
      <Row style={{ justifyContent: 'space-between', marginBottom: space.md }}>
        <T variant="small">{level.points} point{level.points === 1 ? '' : 's'} · {level.xp} XP{s.hints > 0 ? ` · ${s.hints} hint${s.hints === 1 ? '' : 's'}` : ''}</T>
        <Row gap={space.sm}>
          <T variant="bodyStrong" style={{ fontVariant: ['tabular-nums'] }}>{mmss(elapsed)}</T>
          {!complete ? <Button label={paused ? 'Resume' : 'Pause'} small variant="ghost" icon={paused ? 'chevronRight' : 'clock'} onPress={() => setPaused((p) => !p)} /> : null}
        </Row>
      </Row>

      {paused ? (
        <Card style={{ alignSelf: 'center', width: cell * 9 + 4, height: cell * 9 + 4, alignItems: 'center', justifyContent: 'center' }}>
          <T variant="heading" center>Paused</T>
          <T variant="small" center style={{ marginTop: space.xs }}>The clock is stopped and your board is saved.</T>
          <Button label="Resume" onPress={() => setPaused(false)} style={{ marginTop: space.md }} />
        </Card>
      ) : (
        <View style={[styles.board, { width: cell * 9 + 4, alignSelf: 'center' }]} accessibilityLabel={trMaybe('Sudoku board')}>
          {[...s.board].map((ch, i) => {
            const r = Math.floor(i / 9);
            const c = i % 9;
            const given = isGiven(s, i);
            const isSel = i === selected;
            const related = sel !== null && (sel.r === r || sel.c === c || (Math.floor(sel.r / 3) === Math.floor(r / 3) && Math.floor(sel.c / 3) === Math.floor(c / 3)));
            const same = sel !== null && sel.d !== '0' && ch === sel.d;
            const notes = ch === '0' ? notesOf(s.notes[i]!) : [];
            const clash = ch !== '0' && conflicts.has(i) && !given;
            return (
              <Pressable
                key={i}
                onPress={() => setSelected(i)}
                accessibilityRole="button"
                accessibilityLabel={`Row ${r + 1}, column ${c + 1}, ${ch === '0' ? (notes.length ? `notes ${notes.join(' ')}` : 'empty') : ch}${given ? ', given' : ''}${clash ? ', clashes' : ''}`}
                accessibilityState={{ selected: isSel }}
                style={{
                  width: cell,
                  height: cell,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: isSel ? colors.goldSoft : same ? colors.lumeSoft : related ? colors.surfaceRaised : colors.surface,
                  borderRightWidth: c === 8 ? 0 : c % 3 === 2 ? 2 : StyleSheet.hairlineWidth,
                  borderBottomWidth: r === 8 ? 0 : r % 3 === 2 ? 2 : StyleSheet.hairlineWidth,
                  // Box edges use the control outline colour (3:1 on every surface); the thin lines inside a box stay quiet.
                  borderRightColor: c % 3 === 2 ? colors.field : colors.line,
                  borderBottomColor: r % 3 === 2 ? colors.field : colors.line,
                }}>
                {/* The selected cell gets a gold ring, not only a tint, so it stands out from the highlighted row and column. */}
                {isSel ? <View pointerEvents="none" style={styles.selected} /> : null}
                {ch !== '0' ? (
                  <>
                    <T style={{ fontSize: cell * 0.5, lineHeight: cell * 0.62, fontFamily: given || clash ? fonts.bodyBold : fonts.body, color: clash ? colors.danger : given ? colors.text : colors.gold }}>{ch}</T>
                    {/* A clash is marked by a bar under the digit as well as by colour, for colour-blind players. */}
                    {clash ? <View pointerEvents="none" style={[styles.clash, { bottom: cell * 0.1, width: cell * 0.42 }]} /> : null}
                  </>
                ) : notes.length ? (
                  <View style={styles.notes}>
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => (
                      <T key={d} style={{ width: '33.3%', textAlign: 'center', fontSize: cell * 0.22, lineHeight: cell * 0.3, color: colors.textMuted }}>{notes.includes(d) ? d : ' '}</T>
                    ))}
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      )}

      {complete ? (
        <Card style={{ marginTop: space.lg }}>
          {submit.isPending || submit.isIdle ? <T variant="body" center>Checking…</T> : null}
          {result?.queued ? (
            <>
              <T variant="heading" center>Solved in {mmss(elapsed)}</T>
              <T variant="small" center style={{ marginTop: space.xs }}>You’re offline. The result is saved and will be credited when you’re back online.</T>
            </>
          ) : null}
          {result && !result.queued ? (
            <>
              <T variant="heading" center>Solved in {mmss(result.response.result.durationSeconds)}</T>
              <T variant="small" center style={{ marginTop: space.xs }}>
                +{result.response.pointsAwarded} point{result.response.pointsAwarded === 1 ? '' : 's'} · {result.response.xpAwarded > 0 ? `+${result.response.xpAwarded} XP` : 'Daily game XP reached'}
              </T>
              {s.hints > 0 ? <T variant="tiny" center style={{ marginTop: space.xs }}>Hinted solves don’t set a best time{daily ? ' or join the leaderboard' : ''}.</T> : null}
            </>
          ) : null}
          {submit.isError ? <Notice tone="warning" title="Not credited">{errorMessage(submit.error)}</Notice> : null}
          <Row style={{ marginTop: space.md, justifyContent: 'center', flexWrap: 'wrap' }}>
            {submit.isError ? <Button label="Try again" variant="ghost" onPress={send} /> : null}
            {daily ? <Button label="Leaderboard" icon="trophy" onPress={() => router.replace({ pathname: '/games/daily', params: { game: 'sudoku' } })} /> : <Button label="Next puzzle" onPress={next} />}
            <Button label="Games" variant="ghost" onPress={() => router.back()} />
          </Row>
        </Card>
      ) : paused ? null : (
        <>
          <View style={styles.pad}>
            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => {
              // All nine placed: marked with a check, but still clearly readable and tappable.
              const done = placed[d]! >= 9 && !notesMode;
              return (
                <Pressable key={d} onPress={() => press(d)} accessibilityRole="button" accessibilityLabel={trMaybe(notesMode ? `Note ${d}` : done ? `Enter ${d}, all nine placed` : `Enter ${d}`)} style={[styles.key, { width: cell * 0.95, height: cell * 1.15, borderColor: notesMode ? colors.lume : 'transparent' }, done ? { backgroundColor: colors.successSoft } : null]}>
                  <T style={{ fontSize: notesMode ? 16 : 22, fontFamily: fonts.bodySemiBold, color: notesMode ? colors.lume : done ? colors.success : colors.text }}>{d}</T>
                  {done ? <View style={{ position: 'absolute', top: 3, right: 3 }}><Icon name="check" size={11} color={colors.success} strokeWidth={2.4} /></View> : null}
                </Pressable>
              );
            })}
          </View>
          <Row style={{ justifyContent: 'center', marginTop: space.md, flexWrap: 'wrap' }} gap={space.xs}>
            <Button label="Undo" small variant="ghost" icon="chevronLeft" disabled={s.undo.length === 0} onPress={() => setS((cur) => undo(cur, now()))} />
            <Button label="Erase" small variant="ghost" icon="close" onPress={() => press(0)} />
            <Button label={notesMode ? 'Notes on' : 'Notes'} small variant={notesMode ? 'secondary' : 'ghost'} icon="edit" onPress={() => setNotesMode((n) => !n)} />
            <Button label={`Hint (${hintsLeft(s)})`} small variant="ghost" icon="sparkle" disabled={hintsLeft(s) <= 0} onPress={hint} />
            {!daily ? <Button label="New puzzle" small variant="ghost" icon="refresh" onPress={next} /> : null}
          </Row>
          {conflicts.size > 0 ? <T variant="tiny" center style={{ marginTop: space.sm }}>Underlined red numbers clash with a row, column or box.</T> : null}
          <T variant="tiny" center style={{ marginTop: space.sm }}>
            Up to {GAMES_CONFIG.maxHints} hints. A hinted solve still earns points, but sets no best time.
          </T>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  board: { flexDirection: 'row', flexWrap: 'wrap', borderWidth: 2, borderColor: colors.field, borderRadius: radius.sm, overflow: 'hidden', backgroundColor: colors.surface },
  selected: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderWidth: 2, borderColor: colors.gold },
  clash: { position: 'absolute', height: 2, borderRadius: 1, backgroundColor: colors.danger },
  notes: { flexDirection: 'row', flexWrap: 'wrap', width: '100%', paddingHorizontal: 1 },
  pad: { flexDirection: 'row', justifyContent: 'center', gap: space.xxs, marginTop: space.lg },
  key: { alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm, backgroundColor: colors.surfaceRaised, borderWidth: 1 },
});
