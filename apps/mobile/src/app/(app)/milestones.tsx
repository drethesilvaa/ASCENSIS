import { DISCIPLINES, getDiscipline, gradeLabel, maxStripesFor, marksFor, offeredSteps } from '@ascensis/engine';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useApiMutation, useMe, useMilestones } from '@/api/hooks';
import { useBelts, type BeltWriteResponse } from '@/api/belts';
import { Belt } from '@/components/game/Belt';
import { Async, Button, Card, Chip, DateField, EmptyState, Field, Icon, IconButton, Notice, Pill, Row, Screen, Section, Segmented, T } from '@/components/ui';
import { formatDate } from '@/lib/format';
import { colors, space } from '@/theme';

type Kind = 'belt' | 'competition' | 'certification';

export default function Milestones() {
  const params = useLocalSearchParams<{ discipline?: string; kind?: Kind }>();
  const milestones = useMilestones();
  const me = useMe();
  const belts = useBelts();
  const create = useApiMutation<Record<string, unknown>, BeltWriteResponse>((body) => ({ path: '/milestones', method: 'POST', body }));
  const remove = useApiMutation<string>((id) => ({ path: `/milestones/${id}`, method: 'DELETE' }));

  const [adding, setAdding] = useState(!!params.discipline);
  const [disciplineKey, setDisciplineKey] = useState<string>(params.discipline ?? '');
  const [kind, setKind] = useState<Kind>(params.kind ?? (params.discipline && getDiscipline(params.discipline)?.milestoneLadder ? 'belt' : 'competition'));
  const [belt, setBelt] = useState<string>('');
  const [stripes, setStripes] = useState(0);
  const [label, setLabel] = useState('');
  const [federation, setFederation] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));

  const discipline = getDiscipline(disciplineKey);
  const ladder = discipline?.milestoneLadder;
  const offered = discipline ? offeredSteps(discipline, belts.data?.birthYear, new Date().toISOString()) : { adult: [], youth: [] };
  const maxMarks = discipline && belt ? maxStripesFor(discipline, belt) : 0;
  const markWord = discipline && belt ? marksFor(discipline, belt) : 'stripe';
  const pickBelt = (key: string) => { setBelt(key); setStripes(0); };
  const options = [...(me.data?.disciplines.map((d) => d.disciplineKey) ?? []), ...DISCIPLINES.map((d) => d.key)].filter((k, i, all) => all.indexOf(k) === i);
  const valid = !!discipline && /^\d{4}-\d{2}-\d{2}$/.test(date) && (kind === 'belt' ? !!belt : label.trim().length > 0);

  const submit = () =>
    create.mutate(
      {
        disciplineKey,
        kind,
        key: kind === 'belt' ? belt : label.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 60) || 'milestone',
        label: kind === 'belt' ? undefined : label.trim(),
        stripes: kind === 'belt' ? stripes : undefined,
        federation: federation.trim() || undefined,
        achievedAt: new Date(`${date}T12:00:00`).toISOString(),
      },
      {
        onSuccess: (res) => {
          setAdding(false); setLabel(''); setBelt(''); setStripes(0); setFederation('');
          // A belt goes straight to its journey, where any check result is shown too.
          if (kind === 'belt' && !res.issues?.length) router.push({ pathname: '/belt/[discipline]', params: { discipline: disciplineKey } });
        },
      },
    );

  return (
    <Screen title="Milestones" subtitle="Belts, competition results and certifications. They are part of your history and are never removed by the game." back refreshing={milestones.isRefetching} onRefresh={() => void milestones.refetch()}>
      {!adding ? <Button label="Record a milestone" icon="plus" variant="secondary" onPress={() => setAdding(true)} /> : (
        <Card>
          <T variant="heading" style={{ marginBottom: space.md }}>New milestone</T>
          {create.error ? <Notice tone="danger">{errorMessage(create.error)}</Notice> : null}
          <T variant="label" style={{ marginBottom: space.sm }}>Discipline</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginBottom: space.lg }}>
            {options.map((k) => <Chip key={k} label={getDiscipline(k)?.name ?? k} selected={disciplineKey === k} onPress={() => { setDisciplineKey(k); setKind(getDiscipline(k)?.milestoneLadder ? 'belt' : 'competition'); }} />)}
          </View>
          {discipline ? (
            <>
              <Segmented<Kind> value={kind} onChange={setKind} options={[...(ladder ? [{ value: 'belt' as const, label: 'Belt' }] : []), { value: 'competition', label: 'Competition' }, { value: 'certification', label: 'Certification' }]} />
              <View style={{ height: space.lg }} />
              {kind === 'belt' && ladder ? (
                <>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginBottom: space.md }}>
                    {offered.adult.map((s) => <Chip key={s.key} label={s.name} selected={belt === s.key} onPress={() => pickBelt(s.key)} />)}
                  </View>
                  {offered.youth.length ? (
                    <>
                      <T variant="label" style={{ marginBottom: space.sm }}>Youth belts (under 16)</T>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginBottom: space.md }}>
                        {offered.youth.map((s) => <Chip key={s.key} label={s.name} selected={belt === s.key} onPress={() => pickBelt(s.key)} />)}
                      </View>
                    </>
                  ) : null}
                  {belt ? <Belt disciplineKey={disciplineKey} stepKey={belt} stripes={stripes} width={220} style={{ alignSelf: 'center', marginVertical: space.md }} /> : null}
                  {belt && maxMarks > 0 ? (
                    <>
                      <T variant="label" style={{ marginBottom: space.sm }}>{markWord === 'degree' ? 'Degrees' : markWord === 'dan' ? 'Dan grade' : 'Stripes'}</T>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginBottom: space.lg }}>
                        {Array.from({ length: maxMarks + 1 }, (_, i) => <Chip key={i} label={markWord === 'dan' ? gradeLabel(discipline, belt, i).replace(/^.*, /, '') : String(i)} selected={stripes === i} onPress={() => setStripes(i)} />)}
                      </View>
                    </>
                  ) : <View style={{ height: space.md }} />}
                  {ladder.rulesSource ? <T variant="tiny" color={colors.textFaint} style={{ marginBottom: space.sm }}>{`Entries are checked against the ${ladder.rulesSource} minimum ages and times. One that breaks them is recorded and held for review, or counts in full once your coach confirms it.`}</T> : null}
                  <Notice>A belt informs Technical Mastery in {discipline.name} only. It is never converted into strength or any physical attribute, and it counts as self-reported until verified.</Notice>
                </>
              ) : (
                <Field label={kind === 'competition' ? 'Event and result' : 'Certification'} value={label} onChangeText={setLabel} placeholder={kind === 'competition' ? 'City half marathon, 1:42:10' : 'Level 2 coach'} maxLength={120} />
              )}
              <Field label="Federation or organiser (optional)" value={federation} onChangeText={setFederation} maxLength={120} />
              <DateField label="Date" value={date} onChange={setDate} />
            </>
          ) : null}
          <Row>
            <Button label="Cancel" variant="ghost" onPress={() => setAdding(false)} style={{ flex: 1 }} />
            <Button label="Record" onPress={submit} loading={create.isPending} disabled={!valid} style={{ flex: 2 }} />
          </Row>
        </Card>
      )}

      {!adding && create.data?.issues?.length ? (
        <Notice tone="warning" title="Recorded, with a note">{create.data.issues.map((i) => i.message).join('\n')}</Notice>
      ) : null}
      {(belts.data?.items ?? []).filter((b) => b.current).map((b) => (
        <Card key={b.disciplineKey} onPress={() => router.push({ pathname: '/belt/[discipline]', params: { discipline: b.disciplineKey } })} style={{ marginTop: space.md }}>
          <T variant="label">{`${b.disciplineName} · belt journey`}</T>
          <Belt disciplineKey={b.disciplineKey} stepKey={b.current!.stepKey} stripes={b.current!.stripes} width={180} style={{ marginVertical: space.sm }} />
          <T variant="heading">{b.current!.label}</T>
        </Card>
      ))}

      <Section title="On record">
        <Async query={milestones}>
          {({ items }) =>
            items.length === 0 ? (
              <EmptyState icon="crest" title="No milestones yet" body="Record a belt, a race result or a certification to mark it in your ledger." />
            ) : (
              <>
                {remove.error ? <Notice tone="danger">{errorMessage(remove.error)}</Notice> : null}
                {items.map((m) => (
                  <Card key={m.id} style={{ marginBottom: space.md }}>
                    <Row align="flex-start">
                      <Icon name={m.kind === 'belt' ? 'crest' : m.kind === 'competition' ? 'trophy' : 'book'} color={colors.gold} />
                      <View style={{ flex: 1 }}>
                        <T variant="heading">{m.label}</T>
                        <T variant="small">{m.disciplineName} · {formatDate(m.achievedAt, false)}{m.data?.federation ? ` · ${m.data.federation}` : ''}</T>
                        <View style={{ marginTop: space.sm }}><Pill label={m.verification === 'verified' ? 'Verified' : 'Self-reported'} color={m.verification === 'verified' ? colors.success : colors.textMuted} icon={m.verification === 'verified' ? 'check' : undefined} /></View>
                      </View>
                      <IconButton name="trash" label={`Remove ${m.label}`} color={colors.textFaint} onPress={() => remove.mutate(m.id)} />
                    </Row>
                  </Card>
                ))}
              </>
            )
          }
        </Async>
      </Section>
    </Screen>
  );
}
