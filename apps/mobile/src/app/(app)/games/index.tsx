import { router } from 'expo-router';
import { useEffect, useMemo } from 'react';
import { Image, View } from 'react-native';
import { MIND_BADGE } from '@/components/art/ProgressionBadge';
import { ApiError } from '@/api/client';
import { useGames } from '@/api/hooks';
import type { GameSummary, GamesOverview } from '@/api/types';
import { Async, Button, Card, Icon, Notice, Pill, ProgressBar, Row, Screen, Section, T } from '@/components/ui';
import { deviceToday, mmss, offlineOverview } from '@/lib/games';
import { saveSlot, useGameSaves } from '@/stores/gameSaves';
import { colors, space } from '@/theme';
import { startPractice } from '@/lib/practiceLimit';
import { t } from '@/lib/i18n';

const TRAIT_COLOR: Record<string, string> = { logic: colors.lume, quickness: colors.gold, focus: colors.success };

/** The games hub: Mind traits, today's daily puzzles and streak, then each game with its levels. */
export default function Games() {
  const games = useGames();
  const { load, saves } = useGameSaves();
  useEffect(() => void load(), [load]);
  // Offline, the games still open: the hub falls back to the engine's catalogue.
  const offline = !games.data && games.error instanceof ApiError && games.error.isNetwork;
  const query = useMemo(() => (offline ? { data: offlineOverview(), error: null, isLoading: false, refetch: games.refetch } : games), [offline, games]);

  return (
    <Screen title="Games" subtitle="Train your mind. Games build Logic, Quickness and Focus, and earn a little XP." back refreshing={games.isRefetching} onRefresh={() => void games.refetch()}>
      <Async query={query}>
        {(data) => (
          <>
            {offline ? <Notice tone="info" title="You’re offline">Games still work. Results are saved and credited when you’re back online.</Notice> : null}
            <Traits data={data} />

            <Section title="Daily" action={offline ? undefined : 'Leaderboard'} onAction={offline ? undefined : () => router.push('/games/daily')}>
              <Card style={{ marginBottom: space.sm }}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <Row gap={space.sm}>
                    <Icon name="flame" size={20} color={data.streak.current > 0 ? colors.gold : colors.textFaint} />
                    <T variant="heading">{data.streak.current} day streak</T>
                  </Row>
                  <T variant="tiny">Best {data.streak.best}</T>
                </Row>
                <T variant="tiny" style={{ marginTop: space.xs }}>
                  {data.streak.doneToday ? 'Done for today. Come back tomorrow to keep it going.' : data.streak.current > 0 ? 'Play a daily puzzle today to keep your streak.' : 'Play a daily puzzle to start a streak.'}
                </T>
              </Card>
              {data.games.map((g) => <DailyCard key={g.key} game={g} inProgress={Boolean(saves[saveSlot(g.key, g.daily.level, g.daily.date)])} />)}
            </Section>

            {data.games.map((g) => (
              <Section key={g.key} title={g.name}>
                <T variant="small" style={{ marginBottom: space.md }}>{g.description}</T>
                {data.practice && data.practice.limit !== null ? (
                  <T variant="tiny" color={colors.textMuted} style={{ marginBottom: space.sm }}>{t('pro.games.left', { left: Math.max(0, data.practice.limit - data.practice.today), limit: data.practice.limit })}</T>
                ) : null}
                {g.levels.map((l) => {
                  const best = g.kind === 'puzzle' ? (l.bestSeconds !== null ? `best ${mmss(l.bestSeconds)}` : null) : l.bestScore !== null ? `best ${l.bestScore}` : null;
                  const resume = Boolean(saves[saveSlot(g.key, l.key)]);
                  return (
                    <Card key={l.key} onPress={() => (resume ? router.push({ pathname: `/games/${g.key}`, params: { level: l.key } }) : startPractice(() => router.push({ pathname: `/games/${g.key}`, params: { level: l.key } })))} label={`${g.name} ${l.name}`} style={{ marginBottom: space.sm }}>
                      <Row>
                        <View style={{ flex: 1 }}>
                          <Row gap={space.sm}>
                            <T variant="heading">{l.name}</T>
                            {resume ? <Pill label="In progress" color={colors.lume} /> : null}
                          </Row>
                          <T variant="small">
                            {l.points} point{l.points === 1 ? '' : 's'} · {l.xp} XP{g.kind === 'sprint' ? ` · ${l.pass} to pass` : ''} · {l.solved} {g.kind === 'sprint' ? 'played' : 'solved'}{best ? ` · ${best}` : ''}
                          </T>
                        </View>
                        <Icon name="chevronRight" size={16} color={colors.textFaint} />
                      </Row>
                    </Card>
                  );
                })}
                <T variant="tiny" style={{ marginTop: space.xs }}>{g.totalPoints} {g.name} points all time</T>
              </Section>
            ))}
          </>
        )}
      </Async>
    </Screen>
  );
}

function Traits({ data }: { data: GamesOverview }) {
  const { traits, window, xp } = data;
  return (
    <Card label="Mind traits">
      <Row gap={space.sm} style={{ marginBottom: space.md }}>
        <Image source={MIND_BADGE} style={{ width: 40, height: 40 }} accessibilityIgnoresInvertColors />
        <T variant="heading">Mind</T>
      </Row>
      {traits.map((t) => (
        <Card key={t.key} onPress={() => router.push(`/attributes/${t.key}`)} label={t.name} style={{ marginBottom: space.xs, paddingVertical: space.sm }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T variant="bodyStrong">{t.name}</T>
            <T variant="numberSmall" color={TRAIT_COLOR[t.key]}>{t.current !== null ? Math.round(t.current) : '-'}</T>
          </Row>
          <View style={{ marginTop: space.xs }}>
            <ProgressBar value={t.current ?? 0} marker={t.peak} color={TRAIT_COLOR[t.key]} height={4} />
          </View>
        </Card>
      ))}
      <T variant="tiny" style={{ marginTop: space.sm }}>
        Logic and Quickness: points from the last {window.days} days ({window.pointsForFull} for full). Focus: {window.daysPlayed} of {window.daysForFull} days played. {xp.today}/{xp.dailyCap} game XP today.
      </T>
    </Card>
  );
}

function DailyCard({ game, inProgress }: { game: GameSummary; inProgress: boolean }) {
  const { daily } = game;
  // The server's date for the athlete; offline, the screen falls back to the device's.
  const date = daily.date ?? deviceToday();
  const done = daily.done;
  const detail = done
    ? game.kind === 'sprint'
      ? `Done · ${done.score} correct`
      : `Done · ${mmss(done.durationSeconds)}${done.hints ? ` with ${done.hints} hint${done.hints === 1 ? '' : 's'}` : ''}`
    : `${daily.level[0]!.toUpperCase()}${daily.level.slice(1)} · the same ${game.kind === 'sprint' ? 'sprint' : 'puzzle'} for everyone today`;
  return (
    <Card onPress={() => (done ? router.push({ pathname: '/games/daily', params: { game: game.key } }) : router.push({ pathname: `/games/${game.key}`, params: { daily: date } }))} label={`Daily ${game.name}`} style={{ marginBottom: space.sm }}>
      <Row>
        <View style={{ flex: 1 }}>
          <Row gap={space.sm}>
            <T variant="heading">Daily {game.name}</T>
            {done ? <Pill label="Done" icon="check" color={colors.success} /> : inProgress ? <Pill label="In progress" color={colors.lume} /> : null}
          </Row>
          <T variant="small">{detail}</T>
        </View>
        {done ? <Button label="Ranks" small variant="ghost" icon="trophy" onPress={() => router.push({ pathname: '/games/daily', params: { game: game.key } })} /> : <Icon name="chevronRight" size={16} color={colors.textFaint} />}
      </Row>
    </Card>
  );
}
