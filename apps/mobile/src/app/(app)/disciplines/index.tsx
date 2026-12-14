import { getDiscipline } from '@ascensis/engine';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';
import { addToPathsHref, destinationHref, destinationLabel, type DisciplineEntry, type RecentProgressionItem, useDisciplinesOverview } from '@/api/disciplines';
import { Async, Button, Card, EmptyState, Icon, ListItem, Pill, ProgressBar, Row, Screen, Section, T } from '@/components/ui';
import { formatDate } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { nextTier, tierName } from '@/lib/profileWords';
import { track } from '@/services/monitoring';
import { colors, space } from '@/theme';

/** Your paths: an index over the hubs, belts and milestones that already exist. */
export default function DisciplinesScreen() {
  const overview = useDisciplinesOverview();
  useEffect(() => { track('disciplines_viewed'); }, []);
  return (
    <Screen title="Disciplines" subtitle="Your paths and progression" back refreshing={overview.isRefetching} onRefresh={() => void overview.refetch()}>
      <Async query={overview}>
        {(o) => (
          <>
            <Section title="Your paths">
              {o.active.length ? o.active.map((d) => <PathCard key={d.discipline} d={d} />) : (
                <EmptyState icon="compass" title="No paths yet" body="Choose your disciplines in your profile, or log a session: practising a sport starts its path." action="Choose disciplines" onAction={() => router.push('/profile/edit')} />
              )}
            </Section>

            {o.recentProgression.length ? (
              <Section title="Recent progression" style={{ marginTop: space.md }}>
                <Card style={{ paddingVertical: space.xs }}>
                  {o.recentProgression.map((e) => <ProgressionRow key={e.eventId} e={e} name={getDiscipline(e.discipline)?.name ?? e.discipline} />)}
                </Card>
              </Section>
            ) : null}

            {o.other.length ? (
              <Section title="Other paths" style={{ marginTop: space.md }}>
                <T variant="small" style={{ marginBottom: space.sm }}>Paths you have stepped away from. Their history is kept; logging a session in one brings it back to your paths.</T>
                {o.other.map((d) => <OtherRow key={d.discipline} d={d} />)}
              </Section>
            ) : null}
          </>
        )}
      </Async>
    </Screen>
  );
}

/** Sparse on purpose: name and path, power and hours, one progress line, one action. */
function PathCard({ d }: { d: DisciplineEntry }) {
  const open = () => {
    track('discipline_card_opened', { discipline: d.discipline, destination: d.destination.kind, active: true });
    router.push(destinationHref(d.destination));
  };
  const next = d.masteryHours !== null ? nextTier(d.masteryHours) : null;
  return (
    <Card onPress={open} accent={d.isPrimary ? colors.goldDeep : undefined} label={`${d.name}, ${destinationLabel(d.destination)}`} style={{ marginBottom: space.md }}>
      <Row>
        <View style={{ flex: 1 }}>
          <T variant="heading">{d.name}</T>
          <T variant="small" color={colors.textMuted}>{d.pathName}</T>
        </View>
        {d.isPrimary ? <Pill label="Main path" color={colors.gold} icon="star" /> : null}
      </Row>
      <Row style={{ marginTop: space.md }} gap={space.lg}>
        <Metric label="Power" value={d.power !== null ? String(d.power) : null} empty="Not measured yet" />
        <Metric label="Mastery" value={d.masteryHours !== null ? [`${Math.round(d.masteryHours)} h`, d.masteryTier ? tierName(d.masteryTier) : null].filter(Boolean).join(' · ') : null} empty="No sessions yet" />
      </Row>
      <View style={{ marginTop: space.md }}>
        {d.beltProgress ? (
          <T variant="small">{d.beltProgress.label}</T>
        ) : d.hasBeltLadder ? (
          <T variant="small" color={colors.textMuted}>Record your belt to start your belt path.</T>
        ) : next && d.masteryHours !== null ? (
          <>
            <ProgressBar value={d.masteryHours - next.from} max={next.minHours - next.from} />
            <T variant="tiny" style={{ marginTop: 2 }}>{`${Math.ceil(next.minHours - d.masteryHours)} h to ${next.name}`}</T>
          </>
        ) : d.masteryTier ? (
          <T variant="small">{tierName(d.masteryTier)}</T>
        ) : (
          <T variant="small" color={colors.textMuted}>Log a session to start this path.</T>
        )}
      </View>
      <Row style={{ marginTop: space.md, justifyContent: 'flex-end' }} gap={space.xs}>
        <T variant="label" color={colors.gold}>{destinationLabel(d.destination)}</T>
        <Icon name="chevronRight" size={16} color={colors.gold} />
      </Row>
    </Card>
  );
}

function Metric({ label, value, empty }: { label: string; value: string | null; empty: string }) {
  return (
    <View style={{ flex: 1 }}>
      <T variant="tiny">{label}</T>
      {value !== null ? <T variant="heading">{value}</T> : <T variant="small" color={colors.textFaint}>{empty}</T>}
    </View>
  );
}

function ProgressionRow({ e, name }: { e: RecentProgressionItem; name: string }) {
  const title = e.eventType === 'power' ? `Power ${e.delta !== undefined && e.delta > 0 ? '+' : ''}${e.delta ?? ''}` : e.title;
  return (
    <ListItem
      icon={e.eventType === 'belt' ? 'crest' : e.eventType === 'power' ? 'bolt' : 'trophy'}
      color={colors.gold}
      title={title}
      detail={`${tr(name)} · ${formatDate(e.occurredAt, false)}`}
      onPress={() => {
        track('discipline_progression_opened', { discipline: e.discipline, event: e.eventType, destination: e.destination.historical ? 'detail' : e.destination.kind });
        router.push(destinationHref(e.destination));
      }}
    />
  );
}

function OtherRow({ d }: { d: DisciplineEntry }) {
  // A removed path opens the detail view read-only; from there it links on to its hub or belt page.
  const open = () => {
    track('discipline_card_opened', { discipline: d.discipline, destination: 'detail', active: false });
    router.push(destinationHref(d.destination, true));
  };
  return (
    <Card onPress={open} label={`${d.name}, ${tr('View path')}`} style={{ marginBottom: space.sm, opacity: 0.8 }}>
      <Row>
        <View style={{ flex: 1 }}>
          <T variant="body">{d.name}</T>
          <T variant="tiny">{[d.pathName, d.masteryHours !== null ? `${Math.round(d.masteryHours)} h` : null].filter(Boolean).join(' · ')}</T>
        </View>
        <T variant="small" color={colors.textMuted}>View path</T>
        <Icon name="chevronRight" size={16} color={colors.textFaint} />
      </Row>
      <Button label="Add to paths" icon="plus" variant="secondary" small onPress={() => router.push(addToPathsHref(d.discipline))} style={{ marginTop: space.sm, alignSelf: 'flex-start' }} />
    </Card>
  );
}
