import { router } from 'expo-router';
import { Image, View } from 'react-native';
import { useDailyBoard, useGames } from '@/api/hooks';
import type { DailyBoard, GameSummary, GamesOverview } from '@/api/types';
import { MIND_BADGE } from '@/components/art/ProgressionBadge';
import { Button, Card, Dotted, Icon, ProgressBar, Row, Section, T } from '@/components/ui';
import { deviceToday, mmss } from '@/lib/games';
import { colors, space } from '@/theme';
import { useT, trMaybe } from '@/lib/i18n';

/** The Mind traits' colours, shared with the games hub. */
export const TRAIT_COLOR: Record<string, string> = { logic: colors.lume, quickness: colors.gold, focus: colors.success };

const SHORT: Record<string, string> = { logic: 'Logic', quickness: 'Quick', focus: 'Focus' };

/**
 * Two half-width cards for Home: the daily puzzle streak, and the Mind score
 * with its three traits. The whole section stays hidden until the games
 * overview has loaded, so Home never shows an empty heading.
 */
export function MindCards() {
  const games = useGames();
  if (!games.data) return null;
  return (
    <Section title="Mind games" action="All games" onAction={() => router.push('/games')}>
      <Row align="stretch" gap={space.md}>
        <StreakCard data={games.data} />
        <MindScoreCard data={games.data} />
      </Row>
      <LeaderboardStrip />
    </Section>
  );
}

/**
 * Reality: Mind games as one line on Home (streak, Mind score, today's
 * puzzle), instead of the two cards and the leaderboard. While today's puzzle
 * is still to play it says so, in gold, with Play right there.
 */
export function MindRow() {
  const games = useGames();
  const { t } = useT();
  if (!games.data) return null;
  const { current, doneToday } = games.data.streak;
  const scored = games.data.traits.filter((x) => x.current !== null);
  const score = scored.length ? Math.round(scored.reduce((sum, x) => sum + x.current!, 0) / scored.length) : null;
  const waiting = doneToday ? undefined : games.data.games.find((g) => !g.daily.done);
  return (
    <Card onPress={() => router.push('/games')} style={{ marginTop: space.xl }} accent={waiting ? colors.gold : undefined} label={t('a.dash.mindRow')}>
      <Row>
        <Image source={MIND_BADGE} style={{ width: 28, height: 28 }} accessibilityIgnoresInvertColors />
        <View style={{ flex: 1 }}>
          <T variant="bodyStrong">{t('a.dash.mindRow')}</T>
          <T variant="tiny">
            {t('a.dash.mindStreak', { count: current })}{score !== null ? ` · ${t('a.dash.mindScore', { score })}` : ''}
          </T>
          {waiting ? <T variant="tiny" color={colors.gold}>{t('a.dash.mindWaiting')}</T> : null}
        </View>
        {waiting ? (
          <Button label={t('a.dash.mindPlay')} small onPress={() => playDailyGame(waiting)} />
        ) : (
          <>
            {doneToday ? <Icon name="check" size={16} color={colors.success} strokeWidth={2.2} /> : null}
            <Icon name="chevronRight" size={16} color={colors.textFaint} />
          </>
        )}
      </Row>
    </Card>
  );
}

function StreakCard({ data }: { data: GamesOverview }) {
  const { current, best, doneToday } = data.streak;
  const waiting = data.games.find((g) => !g.daily.done);
  const lit = current > 0;
  return (
    <Card onPress={() => router.push('/games')} style={{ flex: 1 }} label={`${current} day streak${doneToday ? ', done today' : ''}`}>
      <Row gap={space.xs}>
        <Icon name="flame" size={18} color={lit ? colors.gold : colors.textFaint} />
        <T variant="label">Daily streak</T>
      </Row>
      <Row align="flex-end" gap={space.xs} style={{ marginTop: space.sm }}>
        <T variant="number" color={lit ? colors.text : colors.textMuted}>{current}</T>
        <T variant="small" style={{ marginBottom: 6 }}>{current === 1 ? 'day' : 'days'}</T>
      </Row>
      <View style={{ flex: 1 }} />
      {doneToday ? (
        <Row gap={space.xs} style={{ marginTop: space.sm }}>
          <Icon name="check" size={14} color={colors.success} strokeWidth={2.2} />
          <T variant="tiny" color={colors.success}>Done today</T>
        </Row>
      ) : (
        <T variant="tiny" color={colors.gold} style={{ marginTop: space.sm }} numberOfLines={1}>
          {waiting ? `Play today’s ${waiting.name}` : 'Play today’s puzzle'}
        </T>
      )}
      <T variant="tiny" numberOfLines={1}>Best {best}</T>
    </Card>
  );
}

function MindScoreCard({ data }: { data: GamesOverview }) {
  const scored = data.traits.filter((t) => t.current !== null);
  // The Mind score is the mean of the traits that have a value yet.
  const score = scored.length ? Math.round(scored.reduce((sum, t) => sum + t.current!, 0) / scored.length) : null;
  return (
    <Card onPress={() => router.push('/games')} style={{ flex: 1 }} label={`Mind score ${score ?? 'not set yet'}`}>
      <Row gap={space.xs}>
        <Image source={MIND_BADGE} style={{ width: 18, height: 18 }} accessibilityIgnoresInvertColors />
        <T variant="label">Mind</T>
      </Row>
      <T variant="number" color={score !== null ? colors.text : colors.textMuted} style={{ marginTop: space.sm }}>{score ?? '-'}</T>
      <View style={{ flex: 1 }} />
      <View style={{ marginTop: space.sm, gap: space.xs }}>
        {data.traits.map((t) => (
          <View key={t.key} accessible accessibilityLabel={trMaybe(`${t.name} ${t.current !== null ? Math.round(t.current) : 'not set'}`)}>
            <Row style={{ justifyContent: 'space-between' }}>
              <T variant="tiny">{SHORT[t.key] ?? t.name}</T>
              <T variant="tiny" color={colors.text}>{t.current !== null ? Math.round(t.current) : '-'}</T>
            </Row>
            <ProgressBar value={t.current ?? 0} color={TRAIT_COLOR[t.key]} height={3} />
          </View>
        ))}
      </View>
    </Card>
  );
}

const BOARD_GAMES = [{ key: 'sudoku', name: 'Sudoku' }, { key: 'math', name: 'Math Sprint' }] as const;

/** Your place among friends on today's daily puzzles, one line per game. */
function LeaderboardStrip() {
  const sudoku = useDailyBoard('sudoku');
  const math = useDailyBoard('math');
  const boards = [sudoku.data, math.data];
  const places = BOARD_GAMES.map((g, i) => {
    const board = boards[i];
    const mine = board?.entries.find((e) => e.me);
    return { ...g, rank: mine?.rank ?? null, of: board?.entries.length ?? 0 };
  });
  // Open the board where you placed best; Sudoku when you have not played yet.
  const best = places.filter((p) => p.rank !== null).sort((a, b) => a.rank! - b.rank!)[0];
  const open = () => router.push({ pathname: '/games/daily', params: { game: best?.key ?? 'sudoku' } });
  const label = places.map((p) => `${p.name}: ${p.rank !== null ? `place ${p.rank} of ${p.of}` : 'not played'}`).join(', ');

  return (
    <Card onPress={open} style={{ marginTop: space.md }} label={`Today's leaderboard. ${label}`}>
      <Row>
        <Icon name="trophy" size={18} color={best?.rank === 1 ? colors.gold : colors.textMuted} />
        <T variant="label" style={{ flex: 1 }}>Today’s leaderboard</T>
        <Icon name="chevronRight" size={16} color={colors.textFaint} />
      </Row>
      <Row style={{ marginTop: space.sm }} gap={space.lg}>
        {places.map((p) => (
          <View key={p.key} style={{ flex: 1 }}>
            <T variant="tiny">{p.name}</T>
            {p.rank !== null ? (
              <Row align="flex-end" gap={space.xs}>
                <T variant="numberSmall" color={p.rank === 1 ? colors.gold : colors.text}>#{p.rank}</T>
                <T variant="tiny" style={{ marginBottom: 3 }}>of {p.of}</T>
              </Row>
            ) : (
              <T variant="small" color={colors.textMuted} style={{ marginTop: 2 }}>Not played</T>
            )}
          </View>
        ))}
      </Row>
    </Card>
  );
}

/** Today's board for a game, only when it is for the same day as the game's daily. */
function todaysBoard(game: GameSummary, board: DailyBoard | undefined): DailyBoard | undefined {
  return board && board.date === game.daily.date ? board : undefined;
}

/** Open today's daily of a game straight away. */
export function playDailyGame(game: GameSummary) {
  router.push({ pathname: `/games/${game.key}`, params: { daily: game.daily.date ?? deviceToday() } });
}
const openBoard = (gameKey: string) => router.push({ pathname: '/games/daily', params: { game: gameKey } });
const doneDetail = (game: GameSummary) => {
  const done = game.daily.done;
  if (!done) return '';
  return game.kind === 'sprint' ? `${done.score ?? 0} correct` : mmss(done.durationSeconds);
};

/**
 * Social: today's daily puzzles, the streak and where you stand among
 * friends, with Play one tap away. Once every daily is done it folds to a
 * single line. Hidden until the games overview has loaded.
 */
export function PuzzlesToday() {
  const games = useGames();
  const sudoku = useDailyBoard('sudoku');
  const math = useDailyBoard('math');
  if (!games.data) return null;
  const boards: Record<string, DailyBoard | undefined> = { sudoku: sudoku.data, math: math.data };
  const { current, doneToday } = games.data.streak;
  const rows = games.data.games.map((g) => {
    const board = todaysBoard(g, boards[g.key]);
    const mine = board?.entries.find((e) => e.me);
    const others = board ? board.entries.filter((e) => !e.me).length + (board.unranked ?? []).filter((u) => !u.me).length : 0;
    return { g, rank: mine?.rank ?? null, of: board?.entries.length ?? 0, others };
  });
  const allDone = rows.length > 0 && rows.every((r) => r.g.daily.done);
  const streak = current > 0 ? `${current}-day streak` : 'Start a streak';

  if (allDone) {
    // Best place among friends, when there was anyone to race.
    const best = rows.filter((r) => r.rank !== null && r.of > 1).sort((a, b) => a.rank! - b.rank!)[0];
    // Parts are translated one by one: a whole "… · #1 of 5 in Sudoku" line would not match the dictionary.
    const detail = [streak, best ? `#${best.rank} of ${best.of} in ${best.g.name}` : null];
    return (
      <Section title="Today’s puzzles" action="All games" onAction={() => router.push('/games')}>
        <Card onPress={() => openBoard(best?.g.key ?? rows[0]!.g.key)} label="Today’s leaderboard">
          <Row>
            <Icon name="puzzle" color={colors.success} />
            <View style={{ flex: 1 }}>
              <T variant="bodyStrong">Done for today</T>
              <T variant="tiny"><Dotted parts={detail} /></T>
            </View>
            <Icon name="trophy" size={16} color={best?.rank === 1 ? colors.gold : colors.textFaint} />
            <Icon name="chevronRight" size={16} color={colors.textFaint} />
          </Row>
        </Card>
      </Section>
    );
  }

  return (
    <Section title="Today’s puzzles" action="All games" onAction={() => router.push('/games')}>
      <Card>
        <Row>
          <Icon name="puzzle" color={colors.gold} />
          <View style={{ flex: 1 }}>
            <T variant="heading">Daily puzzles</T>
            <T variant="tiny">{doneToday ? 'Streak kept for today.' : current > 0 ? 'Play one today to keep your streak.' : 'A couple of minutes each, the same puzzle for you and your friends.'}</T>
          </View>
          <Row gap={4}>
            <Icon name="flame" size={16} color={current > 0 ? colors.gold : colors.textFaint} />
            <T variant="tiny" color={current > 0 ? colors.gold : colors.textMuted}>{streak}</T>
          </Row>
        </Row>
        {rows.map(({ g, rank, of, others }) => {
          const done = g.daily.done;
          const detail = done
            ? ['Done', doneDetail(g), rank !== null && of > 1 ? `#${rank} of ${of}` : null]
            : [others > 0 ? (others === 1 ? '1 friend played' : `${others} friends played`) : `${g.daily.level[0]!.toUpperCase()}${g.daily.level.slice(1)}`];
          return (
            <Row key={g.key} style={{ marginTop: space.md, paddingTop: space.md, borderTopWidth: 1, borderTopColor: colors.line }}>
              <View style={{ flex: 1 }}>
                <T variant="bodyStrong">{g.name}</T>
                <T variant="tiny" color={done ? colors.success : colors.textMuted}><Dotted parts={detail} /></T>
              </View>
              {done
                ? <Button label="Ranks" small variant="ghost" icon="trophy" onPress={() => openBoard(g.key)} />
                : <Button label="Play" small onPress={() => playDailyGame(g)} />}
            </Row>
          );
        })}
      </Card>
    </Section>
  );
}

/**
 * A friend's result on a daily you have not played yet, as a friendly dare
 * for "Waiting for you": the fastest friend on Sudoku, the best score on Math
 * Sprint. One at most, so the section never fills with puzzles.
 */
export function usePuzzleDare(): { game: GameSummary; title: string } | null {
  const games = useGames();
  const sudoku = useDailyBoard('sudoku');
  const math = useDailyBoard('math');
  if (!games.data) return null;
  const boards: Record<string, DailyBoard | undefined> = { sudoku: sudoku.data, math: math.data };
  for (const game of games.data.games) {
    if (game.daily.done) continue;
    const leader = todaysBoard(game, boards[game.key])?.entries.find((e) => !e.me);
    if (!leader) continue;
    const name = leader.player.name;
    const title = game.kind === 'sprint'
      ? `${name} got ${leader.score ?? 0} right in today’s ${game.name}`
      : `${name} did today’s ${game.name} in ${mmss(leader.durationSeconds)}`;
    return { game, title };
  }
  return null;
}
