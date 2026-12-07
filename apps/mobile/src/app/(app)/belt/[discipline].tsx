import { formatMonths, getDiscipline, gradeLabel, maxStripesFor, marksFor } from '@ascensis/engine';
import { shareText } from '@/lib/share';
import { router, useLocalSearchParams } from 'expo-router';
import { Pressable, View } from 'react-native';
import { useBelts, type BeltJourney } from '@/api/belts';
import { Belt } from '@/components/game/Belt';
import { Async, Button, Card, EmptyState, Icon, Notice, Pill, Row, Screen, Section, T } from '@/components/ui';
import { formatDate } from '@/lib/format';
import { colors, space } from '@/theme';
import { tr, trMaybe } from '@/lib/i18n';

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={{ flex: 1 }}>
      <T variant="title">{value}</T>
      <T variant="tiny" color={colors.textMuted}>{label}</T>
    </View>
  );
}

function status(m: { verified: boolean; flagged: boolean; coachName?: string | null }) {
  if (m.verified) return <Pill label={m.coachName ? `Verified by ${m.coachName}` : 'Verified'} color={colors.success} icon="check" />;
  if (m.flagged) return <Pill label="Under review" color={colors.warning} icon="warning" />;
  return <Pill label="Self-reported" />;
}

function Journey({ item }: { item: BeltJourney }) {
  const discipline = getDiscipline(item.disciplineKey)!;
  const current = item.current!;
  const outlook = item.outlook;
  const marks = marksFor(discipline, current.stepKey);
  const canMark = current.stripes < maxStripesFor(discipline, current.stepKey);
  const markWord = marks === 'dan' ? 'dan grade' : marks;
  const rules = item.rulesSource ?? 'federation';

  // Both open the same short flow, with the belt filled in and the date asked.
  const addMark = () => router.push({ pathname: '/milestones/record', params: { kind: 'belt', discipline: item.disciplineKey, step: current.stepKey, stripes: String(current.stripes + 1) } });
  const promote = () => router.push({ pathname: '/milestones/record', params: { kind: 'belt', discipline: item.disciplineKey } });

  const share = () => {
    const lines = [`${current.label} · ${item.disciplineName}`, `${formatMonths(outlook?.monthsAtBelt ?? 0)} at this belt, ${item.matHoursAtBelt} mat hours since my last promotion.`];
    if (item.timeline.length > 1) lines.push(`My path: ${item.timeline.map((t) => tr(t.name.replace(/ belt.*$/, ''))).join(' → ')}`);
    void shareText('belt', `${lines.join('\n')}\nTracked on Ascensis.`);
  };

  const next = outlook?.next;
  const nextLabel = next ? gradeLabel(discipline, next.stepKey, next.stripes) : null;
  const met = outlook?.minimumMetAt ? new Date(outlook.minimumMetAt) <= new Date() : false;

  return (
    <>
      {item.youthTransitionDue ? (
        <Notice tone="info" title="Time for an adult belt">
          {'At 16, jiu-jitsu athletes move to the adult belts. Your professor decides which one: white, blue, or purple if you held a green belt. Record it when they tell you.'}
        </Notice>
      ) : null}

      <Card>
        <Belt disciplineKey={item.disciplineKey} stepKey={current.stepKey} stripes={current.stripes} width={260} style={{ alignSelf: 'center', marginVertical: space.md }} />
        <T variant="title" center>{current.label}</T>
        <View style={{ alignItems: 'center', marginTop: space.sm }}>{status(current)}</View>
        <Row style={{ marginTop: space.lg }}>
          <Stat value={formatMonths(outlook?.monthsAtBelt ?? 0)} label="at this belt" />
          <Stat value={`${item.matHoursAtBelt} h`} label="on the mat since" />
          <Stat value={`${item.matHoursTotal} h`} label="on the mat in total" />
        </Row>
        <T variant="tiny" color={colors.textFaint} style={{ marginTop: space.sm }}>{`Since ${formatDate(current.since, false)}. Mat hours count the ${item.disciplineName} sessions you log.`}</T>
      </Card>

      {next ? (
        <Section title="What comes next">
          <Card>
            <T variant="heading">{nextLabel}</T>
            {outlook?.minimumMonths ? (
              <T variant="small" style={{ marginTop: space.xs }}>
                {met
                  ? `You meet the ${rules} minimum time for this (${formatMonths(outlook.minimumMonths)}).`
                  : `The ${rules} minimum is ${formatMonths(outlook.minimumMonths)}, met on ${formatDate(outlook.minimumMetAt!, false)}.`}
              </T>
            ) : (
              <T variant="small" style={{ marginTop: space.xs }}>{`${outlook?.monthsSinceLastMark ?? 0} months since your last ${current.stripes > 0 ? markWord : 'promotion'}.`}</T>
            )}
            <T variant="tiny" color={colors.textFaint} style={{ marginTop: space.sm }}>Promotion is your instructor’s decision. These are federation minimums, not a countdown.</T>
          </Card>
        </Section>
      ) : null}

      <Row style={{ marginTop: space.lg }}>
        {canMark ? <Button label={`Add a ${markWord}`} icon="plus" variant="secondary" onPress={addMark} style={{ flex: 1 }} /> : null}
        <Button label="Record a promotion" icon="crest" variant="secondary" onPress={promote} style={{ flex: 1 }} />
      </Row>
      <Button label="Share" icon="link" variant="ghost" onPress={share} style={{ marginTop: space.sm }} />
      {item.disciplineKey === 'bjj' ? <Button label="Your game: rolls, subs and body map" icon="swords" variant="secondary" onPress={() => router.push('/bjj')} style={{ marginTop: space.sm }} /> : null}

      <Section title="Your path">
        {[...item.timeline].reverse().map((t) => (
          <Card key={`${t.stepKey}-${t.from}`} style={{ marginBottom: space.md }}>
            <Belt disciplineKey={item.disciplineKey} stepKey={t.stepKey} stripes={t.marks[t.marks.length - 1]?.stripes ?? 0} width={140} />
            <T variant="heading" style={{ marginTop: space.sm }}>{t.name}</T>
            <T variant="small">{`${formatDate(t.from, false)} – ${t.to ? formatDate(t.to, false) : 'now'}`}</T>
            {t.marks.map((m) => (
              <Pressable key={m.id} accessibilityRole="button" accessibilityLabel={trMaybe(`${m.label}, edit or remove`)} onPress={() => router.push({ pathname: '/milestones/[id]', params: { id: m.id } })}>
                <Row style={{ marginTop: space.sm }} align="center">
                  <View style={{ flex: 1 }}>
                    <T variant="small">{m.label}</T>
                    <T variant="tiny" color={colors.textFaint}>{formatDate(m.achievedAt, false)}</T>
                  </View>
                  {status(m)}
                  <Icon name="chevronRight" size={16} color={colors.textFaint} />
                </Row>
              </Pressable>
            ))}
          </Card>
        ))}
      </Section>
      <T variant="tiny" color={colors.textFaint} style={{ marginTop: space.sm }}>Tap an entry to edit or remove it. Belts count toward Technical Mastery only, in full once a coach confirms them.</T>
    </>
  );
}

/** One discipline's belt journey: the belt worn now, the time and mat hours at it, and the path so far. */
export default function BeltJourneyScreen() {
  const { discipline: key } = useLocalSearchParams<{ discipline: string }>();
  const belts = useBelts();
  const name = getDiscipline(key)?.name ?? 'Belt';
  return (
    <Screen title="Belt journey" subtitle={name} back refreshing={belts.isRefetching} onRefresh={() => void belts.refetch()}>
      <Async query={belts}>
        {({ items }) => {
          const item = items.find((i) => i.disciplineKey === key);
          if (!item?.current) {
            return <EmptyState icon="crest" title="No belt recorded yet" body={`Record your ${name} belt, with the date you were promoted, and your journey starts here.`} action="Record your belt" onAction={() => router.push({ pathname: '/milestones/record', params: { discipline: key, kind: 'belt' } })} />;
          }
          return <Journey item={item} />;
        }}
      </Async>
    </Screen>
  );
}
