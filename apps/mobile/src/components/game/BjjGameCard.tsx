import { publicBjjGame, type PublicBjjGame } from '@ascensis/engine';
import { router } from 'expo-router';
import { type StyleProp, View, type ViewStyle } from 'react-native';
import { useBjjSummary, type BjjSummary } from '@/api/bjj';
import { BjjBand, MEDAL_COLOURS, SubmissionMap } from '@/components/game/Bjj';
import { HubHomeCard, HubStartCard, SPORT_META } from '@/components/game/SportHub';
import { Button, Card, Chip, Dotted, Pill, Row, Section, T } from '@/components/ui';
import { colors, space } from '@/theme';

/**
 * "Your game" outside its own screen: a compact card for Home and the
 * Profile tab, and the friend-safe version for someone else's profile.
 * Everything here reads `PublicBjjGame`, so a friend's card can never show
 * a partner or what caught them.
 */

type Belt = { stepKey: string; stripes: number } | null;

const giOf = (g: PublicBjjGame) => (g.gi + g.nogi === 0 ? null : g.gi >= g.nogi ? 'gi' : 'nogi');

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={{ flex: 1 }}>
      <T variant="numberSmall">{value}</T>
      <T variant="tiny" color={colors.textMuted}>{label}</T>
    </View>
  );
}

/** The athlete's own game on Home, in the shared hub frame. Renders nothing while loading or when disabled. */
export function MyBjjGameCard({ enabled, style }: { enabled: boolean; style?: StyleProp<ViewStyle> }) {
  const summary = useBjjSummary(enabled);
  if (!enabled || !summary.data) return null;
  return <MyGame s={summary.data} style={style} />;
}

function MyGame({ s, style }: { s: BjjSummary; style?: StyleProp<ViewStyle> }) {
  const meta = SPORT_META.bjj;
  if (s.sessions === 0) return <HubStartCard meta={meta} body="Log a class with your rolls and your game starts to take shape." action="Log BJJ" typeKey="bjj" style={style} />;
  const game = publicBjjGame(s);
  const waiting = s.waitingForRolls.length;
  // This month if there is anything in it, otherwise all time.
  const month = game.thisMonth.sessions > 0;
  return (
    <HubHomeCard
      meta={meta}
      style={style}
      statsLabel={month ? 'This month' : 'All time'}
      stats={[
        { value: String(month ? game.thisMonth.sessions : game.sessions), label: 'sessions' },
        { value: String(month ? game.thisMonth.rolls : game.rolls), label: 'rolls' },
        { value: String(month ? game.thisMonth.subs : game.subs), label: 'subs' },
      ]}
      highlight={game.subOfTheMonth ? `Sub of the month: ${game.subOfTheMonth.name}` : null}
      nudge={waiting ? { text: waiting === 1 ? '1 session waiting for rolls' : `${waiting} sessions waiting for rolls`, action: 'Add rolls', onPress: () => router.push({ pathname: '/bjj/rolls/[id]', params: { id: s.waitingForRolls[0]!.id } }) } : null}>
      <View style={{ marginTop: space.sm }}><BjjBand gi={giOf(game)} belt={s.belt} height={28} /></View>
      <T variant="tiny" style={{ marginTop: space.xs }}>{`${game.matHours} h on the mat`}</T>
    </HubHomeCard>
  );
}

/** A small line for the belt card on the Profile tab, with the way into Your game. */
export function BeltGameLine({ enabled }: { enabled: boolean }) {
  const summary = useBjjSummary(enabled);
  const s = summary.data;
  return (
    <View style={{ marginTop: space.md, gap: space.sm }}>
      {s && s.sessions > 0 ? (
        <T variant="small"><Dotted parts={[`${s.rolls} rolls`, `${s.subs} subs`, s.favourites[0] ? `Favourite: ${s.favourites[0].name}` : null]} /></T>
      ) : null}
      <Button label="Your game: rolls, subs and body map" icon="swords" variant="secondary" small onPress={() => router.push('/bjj')} style={{ alignSelf: 'flex-start' }} />
    </View>
  );
}

/** A friend's game, in counts and finishes only. */
export function FriendBjjGame({ name, game, belt }: { name: string; game: PublicBjjGame; belt: Belt }) {
  const comps = game.competitions;
  const medals = (['gold', 'silver', 'bronze'] as const).filter((m) => comps[m] > 0);
  return (
    <Section title={`${name}'s game`} style={{ marginTop: space.lg }}>
      <Card>
        <BjjBand gi={giOf(game)} belt={belt} height={32} />
        <Row style={{ marginTop: space.md }}>
          <Stat value={`${game.matHours} h`} label="on the mat" />
          <Stat value={String(game.sessions)} label="sessions" />
          <Stat value={String(game.subs)} label="subs" />
        </Row>
        {game.matHoursMilestone || medals.length ? (
          <Row gap={space.sm} style={{ marginTop: space.md, flexWrap: 'wrap' }}>
            {game.matHoursMilestone ? <Pill label={`${game.matHoursMilestone} mat hours`} color={colors.gold} icon="clock" /> : null}
            {medals.map((m) => <Pill key={m} label={`${comps[m]} ${m}`} color={MEDAL_COLOURS[m]} icon="trophy" />)}
          </Row>
        ) : null}
        {game.favourites.length ? (
          <>
            <T variant="label" style={{ marginTop: space.lg }}>Favourite finishes</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.sm }}>
              {game.favourites.map((f) => <Chip key={f.key} label={`${f.name} · ${f.count}`} />)}
            </View>
          </>
        ) : null}
        {game.subOfTheMonth ? (
          <T variant="small" style={{ marginTop: space.md }}><Dotted parts={['Sub of the month', game.subOfTheMonth.name]} /></T>
        ) : null}
        {Object.keys(game.finishAreas).length ? (
          <>
            <T variant="label" style={{ marginTop: space.lg, marginBottom: space.sm }}>Where they finish</T>
            <SubmissionMap areas={{ finish: game.finishAreas, caught: {} }} finishOnly width={96} />
          </>
        ) : null}
      </Card>
    </Section>
  );
}
