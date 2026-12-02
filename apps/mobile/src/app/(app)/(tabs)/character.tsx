import { getClass, getRace, getRank, POTENTIAL_CONFIG } from '@ascensis/engine';
import { router } from 'expo-router';
import { Share, StyleSheet, View } from 'react-native';
import { useInvite, useMe, useOverview, usePlayer, useProfileStats } from '@/api/hooks';
import { EvolutionCard, RankBadge, Stat } from '@/components/game';
import { EmailVerificationNotice } from '@/components/game/EmailVerificationNotice';
import { Belt } from '@/components/game/Belt';
import { useBelts } from '@/api/belts';
import { ProfileView } from '@/components/game/ProfileView';
import { BodyMap, ProgressChart, TrainingCalendar } from '@/components/profile/charts';
import { Avatar } from '@/components/art/Avatar';
import { useMyBanner } from '@/components/art/banners';
import type { PlayerCard } from '@/api/types';
import { copy, isReality } from '@/edition';
import { Async, Button, Card, Icon, IconButton, ListItem, Pill, ProgressBar, Row, Screen, Section, T, type IconName } from '@/components/ui';
import { nextTier, profileWords as w, tierName } from '@/lib/profileWords';
import { BeltGameLine } from '@/components/game/BjjGameCard';
import { hubsFor, SPORT_META } from '@/components/game/SportHub';
import { colors, space } from '@/theme';
import { dateLocale, useT } from '@/lib/i18n';
import { catalogueHref, testHref, trackPromptTap, useNextUnlock, usePromptSeen } from '@/lib/assessmentLinks';

const monthKey = (date: string) => date.slice(0, 7);
const previousMonth = (date: string) => {
  const [y, m] = date.split('-').map(Number) as [number, number];
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
};
const monthName = (key: string) => new Date(`${key}-15T12:00:00`).toLocaleDateString(dateLocale(), { month: 'long' });

/**
 * The athlete's profile: how friends see them first, then their progress
 * over time, then the measured detail (rank, attributes, practice hours).
 */
export default function ProfileTab() {
  const me = useMe();
  const player = usePlayer(me.data?.id);
  const overview = useOverview();
  const belts = useBelts();
  const stats = useProfileStats();
  const invite = useInvite();
  const banner = useMyBanner();

  const refresh = () => { void player.refetch(); void overview.refetch(); void stats.refetch(); };
  const share = () => { if (invite.data) void Share.share({ message: invite.data.message }); };

  return (
    <Screen
      title={copy.characterTab}
      right={<IconButton name="gear" label="Settings" onPress={() => router.push('/settings')} />}
      bottomInset={space.md}
      refreshing={player.isRefetching || stats.isRefetching}
      onRefresh={refresh}
      glow={getRace(overview.data?.character.raceKey ?? 'human')?.palette.glow}>
      <EmailVerificationNotice />
      <Async query={player}>
        {({ player: p, publicSummary, joinedWith, organisations }) => (
          <ProfileView
            player={p}
            isMe
            sex={me.data?.profile.sex}
            summary={publicSummary}
            joinedWith={joinedWith}
            organisations={organisations}
            banner={banner}
            actions={(
              <Row gap={space.sm}>
                {/* Small type so both labels fit side by side in Portuguese, but a full 44 pt target. */}
                <Button label="Edit profile" icon="edit" variant="secondary" small onPress={() => router.push('/profile/edit')} style={styles.action} />
                <Button label="Invite a friend" icon="users" variant="secondary" small disabled={!invite.data} onPress={share} style={styles.action} />
              </Row>
            )}
          />
        )}
      </Async>

      <Section title={w.progress}>
        <Async query={stats}>
          {(s) => (
            <View style={{ gap: space.md }}>
              <ProgressChart data={s} title={w.chart} />
              <TrainingCalendar calendar={s.calendar} title={w.calendar} />
              <Reviews today={s.today} />
              {s.nextTrophies.length > 0 ? <NextTrophies items={s.nextTrophies} /> : null}
              {s.puzzleFriends.length > 0 ? <PuzzleFriends items={s.puzzleFriends} /> : null}
              <BodyMap sets={s.body.sets} muscles={s.body.muscles} days={s.body.days} title={w.body} />
            </View>
          )}
        </Async>
      </Section>

      <Async query={overview}>
        {(o) => {
          const race = getRace(o.character.raceKey);
          const cls = o.character.classKey ? getClass(o.character.classKey) : null;
          const unlockedClasses = o.classes.filter((c) => c.unlocked);
          const assessed = o.attributes.filter((a) => a.layer === 'core' && a.current !== null).length;
          const toPotential = Math.max(0, POTENTIAL_CONFIG.minAssessedForBand - assessed);
          return (
            <>
              <Section title={isReality ? 'Rank and power' : 'Power and rank'}>
                <Card onPress={() => router.push('/power')} label="Power and rank">
                  <Row style={{ justifyContent: 'space-between' }}>
                    <RankBadge rankKey={o.character.rankKey} />
                    <Icon name="chevronRight" size={16} color={colors.textFaint} />
                  </Row>
                  <View style={[styles.stats, { marginTop: space.md }]}>
                    <Stat label="Overall" value={o.power.overall} />
                    <Stat label="Physical" value={o.power.physical} />
                    <Stat label={w.potential} value={o.potential.band === 'uncharted' ? '?' : o.potential.score} color={colors.lume} />
                  </View>
                  {o.potential.band === 'uncharted' && toPotential > 0 ? (
                    <PotentialPrompt left={toPotential} />
                  ) : null}
                </Card>
                <EvolutionCard raceKey={o.character.raceKey} evolutions={o.evolutions} style={{ marginTop: space.md }} />
              </Section>

              <Section title={w.mastery}>
                {o.disciplineMastery.length === 0 ? (
                  <Card><T variant="small" center>{w.masteryEmpty}</T></Card>
                ) : (
                  <Card style={{ paddingVertical: space.sm }}>
                    {o.disciplineMastery.map((m) => {
                      const next = nextTier(m.hours);
                      return (
                        <View key={m.disciplineKey} style={{ paddingVertical: space.sm }}>
                          <Row>
                            <Icon name="book" size={18} color={colors.textMuted} />
                            <T variant="body" style={{ flex: 1 }}>{m.name}</T>
                            <T variant="small">{Math.round(m.hours)} h</T>
                            <Pill label={tierName(m.tier)} color={m.hours >= 100 ? colors.gold : colors.textMuted} />
                          </Row>
                          {next ? (
                            <View style={{ marginTop: space.xs, marginLeft: 18 + space.md }}>
                              <ProgressBar value={m.hours - next.from} max={next.minHours - next.from} />
                              <T variant="tiny" style={{ marginTop: 2 }}>{Math.ceil(next.minHours - m.hours)} h to {next.name}</T>
                            </View>
                          ) : null}
                        </View>
                      );
                    })}
                  </Card>
                )}
              </Section>

              {(belts.data?.items ?? []).length ? (
                <Section title="Belts">
                  {belts.data!.items.map((b) => (
                    <Card key={b.disciplineKey} onPress={() => router.push({ pathname: '/belt/[discipline]', params: { discipline: b.disciplineKey } })} style={{ marginBottom: space.md }}>
                      <T variant="label">{b.disciplineName}</T>
                      {b.current ? (
                        <>
                          <Belt disciplineKey={b.disciplineKey} stepKey={b.current.stepKey} stripes={b.current.stripes} width={200} style={{ marginVertical: space.sm }} />
                          <T variant="heading">{b.current.label}</T>
                          <T variant="small">{`${b.outlook?.monthsAtBelt ?? 0} months at this belt · ${b.matHoursAtBelt} h on the mat since${b.current.verified ? ' · verified' : ''}`}</T>
                        </>
                      ) : (
                        <T variant="small" style={{ marginTop: space.xs }}>Record your belt to start your belt journey.</T>
                      )}
                      {b.disciplineKey === 'bjj' ? <BeltGameLine enabled /> : null}
                    </Card>
                  ))}
                </Section>
              ) : null}

              {hubsFor(me.data?.disciplines).length ? (
                <Section title="My sports">
                  <Card style={{ paddingVertical: space.xs }}>
                    {hubsFor(me.data?.disciplines).map((h) => <ListItem key={h} icon={SPORT_META[h].icon} title={SPORT_META[h].title} detail={SPORT_META[h].sport} onPress={() => router.push(SPORT_META[h].route)} />)}
                  </Card>
                </Section>
              ) : null}

              <Section title={w.journey}>
                <Card style={{ paddingVertical: space.xs }}>
                  <ListItem icon="bolt" title="My attributes" detail={`${assessed} of ${o.attributes.filter((a) => a.layer === 'core').length} physical attributes assessed`} onPress={() => router.push('/attributes')} />
                  <ListItem icon="sword" title={w.classLabel} detail={cls ? `${cls.name}: ${cls.tagline}` : unlockedClasses.length ? `${unlockedClasses.length} unlocked. Choose one.` : w.noClass} onPress={() => router.push('/classes')} />
                  <ListItem icon="flame" title={copy.evolutionTitle} detail={`${race?.name} · ${race?.aspect}`} onPress={() => router.push('/evolution')} />
                  <ListItem icon="ruler" title="Assessments" detail="Standardized tests that establish your attributes." onPress={() => router.push(catalogueHref('profile_journey'))} />
                  <ListItem icon="crest" title="Milestones" detail="Belts, competitions and certifications." onPress={() => router.push('/milestones')} />
                  <ListItem icon="bolt" title="Personal records" onPress={() => router.push('/records')} />
                  <ListItem icon="flame" title="Progress history" detail="Where your XP came from, and your highlights." onPress={() => router.push('/progress-log')} />
                  <ListItem icon="clock" title="Why my numbers changed" detail="Every calculation, explained." onPress={() => router.push('/history')} />
                </Card>
              </Section>
              <T variant="tiny" center style={{ marginTop: space.lg }}>{getRank(o.character.rankKey)?.lore}</T>
            </>
          );
        }}
      </Async>
    </Screen>
  );
}

/** Month so far, last month, and the year in review. */
function Reviews({ today }: { today: string }) {
  const thisMonth = monthKey(today);
  const lastMonth = previousMonth(today);
  const year = today.slice(0, 4);
  const items: { title: string; detail: string; period: string; icon: IconName }[] = [
    { title: `${monthName(lastMonth)} in review`, detail: 'Your highlights, ready to share', period: lastMonth, icon: 'star' },
    { title: `${monthName(thisMonth)} so far`, detail: 'Sessions, time and records this month', period: thisMonth, icon: 'clock' },
    { title: `${year} in review`, detail: Number(today.slice(5, 7)) >= 12 ? 'Your year, wrapped up' : 'Your year so far', period: year, icon: 'trophy' },
  ];
  return (
    <Card style={{ paddingVertical: space.xs }} label={w.report}>
      {items.map((i) => <ListItem key={i.period} icon={i.icon} title={i.title} detail={i.detail} onPress={() => router.push({ pathname: '/report', params: { period: i.period } })} />)}
    </Card>
  );
}

function NextTrophies({ items }: { items: { key: string; title: string; description: string; current: number; target: number }[] }) {
  return (
    <Card label={w.nextTrophies} onPress={() => router.push('/achievements')}>
      <Row style={{ justifyContent: 'space-between', marginBottom: space.sm }}>
        <T variant="label">{w.nextTrophies}</T>
        <Icon name="chevronRight" size={16} color={colors.textFaint} />
      </Row>
      <View style={{ gap: space.md }}>
        {items.map((t) => (
          <View key={t.key}>
            <Row>
              <Icon name="trophy" size={16} color={colors.gold} />
              <T variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>{t.title}</T>
              <T variant="small">{t.current} / {t.target}</T>
            </Row>
            <T variant="tiny" style={{ marginVertical: 3 }} numberOfLines={1}>{t.description}</T>
            <ProgressBar value={t.current} max={t.target} />
          </View>
        ))}
      </View>
    </Card>
  );
}

/** Friends doing the daily puzzle on the same days. Shown as company, never as something to lose. */
function PuzzleFriends({ items }: { items: { player: PlayerCard; days: number }[] }) {
  return (
    <Card label={w.puzzleFriends} onPress={() => router.push('/games')}>
      <T variant="label" style={{ marginBottom: space.sm }}>{w.puzzleFriends}</T>
      <View style={{ gap: space.sm }}>
        {items.map(({ player, days }) => (
          <Row key={player.userId} gap={space.sm}>
            <Avatar photoUrl={player.photoUrl} appearance={player.appearance} raceKey={player.raceKey} size={28} />
            <T variant="body" style={{ flex: 1 }} numberOfLines={1}>You and {player.name}</T>
            <Pill label={`${days} days together`} color={colors.gold} icon="flame" />
          </Row>
        ))}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  stats: { flexDirection: 'row' },
  action: { flex: 1, minHeight: 44, paddingHorizontal: space.sm },
});

/**
 * "Assess N more attributes to see your potential", with a button straight
 * into the next starter test (the catalogue when none fits).
 */
function PotentialPrompt({ left }: { left: number }) {
  const { t } = useT();
  const next = useNextUnlock();
  usePromptSeen('profile_potential', next?.attributeKey);
  return (
    <Row gap={space.sm} style={{ marginTop: space.md }}>
      <T variant="small" style={{ flex: 1 }}>{left === 1 ? t('a.potential.one') : t('a.potential.many', { count: left })}</T>
      <Button
        label={next ? t('a.unlock.label') : 'Assess'}
        small
        variant="secondary"
        onPress={() => {
          if (next) {
            trackPromptTap('profile_potential', 'test', next.attributeKey);
            router.push(testHref(next.typeKey, 'profile_potential'));
          } else {
            trackPromptTap('profile_potential', 'catalogue');
            router.push(catalogueHref('profile_potential', 'new'));
          }
        }}
      />
    </Row>
  );
}
