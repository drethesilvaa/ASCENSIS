import { DISCIPLINES, getDiscipline } from '@ascensis/engine';
import { useState } from 'react';
import { View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useApiMutation, useMe, useMilestones } from '@/api/hooks';
import { Async, Button, Card, Chip, DateField, EmptyState, Field, Icon, IconButton, Notice, Pill, Row, Screen, Section, Segmented, T } from '@/components/ui';
import { formatDate } from '@/lib/format';
import { colors, space } from '@/theme';

type Kind = 'belt' | 'competition' | 'certification';

export default function Milestones() {
  const milestones = useMilestones();
  const me = useMe();
  const create = useApiMutation<Record<string, unknown>>((body) => ({ path: '/milestones', method: 'POST', body }));
  const remove = useApiMutation<string>((id) => ({ path: `/milestones/${id}`, method: 'DELETE' }));

  const [adding, setAdding] = useState(false);
  const [disciplineKey, setDisciplineKey] = useState<string>('');
  const [kind, setKind] = useState<Kind>('competition');
  const [belt, setBelt] = useState<string>('');
  const [stripes, setStripes] = useState(0);
  const [label, setLabel] = useState('');
  const [federation, setFederation] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));

  const discipline = getDiscipline(disciplineKey);
  const ladder = discipline?.milestoneLadder;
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
      { onSuccess: () => { setAdding(false); setLabel(''); setBelt(''); setStripes(0); setFederation(''); } },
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
                    {ladder.steps.map((s) => <Chip key={s.key} label={s.name} selected={belt === s.key} onPress={() => setBelt(s.key)} />)}
                  </View>
                  {ladder.maxStripes > 0 ? (
                    <>
                      <T variant="label" style={{ marginBottom: space.sm }}>Stripes</T>
                      <Row gap={space.sm} style={{ marginBottom: space.lg }}>{Array.from({ length: ladder.maxStripes + 1 }, (_, i) => <Chip key={i} label={String(i)} selected={stripes === i} onPress={() => setStripes(i)} />)}</Row>
                    </>
                  ) : <View style={{ height: space.md }} />}
                  <Notice>A belt informs Technical Mastery in {discipline.name} only. It is never converted into strength or any physical attribute, and it counts as self-reported until verified.</Notice>
                </>
              ) : (
                <Field label={kind === 'competition' ? 'Event and result' : 'Certification'} value={label} onChangeText={setLabel} placeholder={kind === 'competition' ? 'City half marathon — 1:42:10' : 'Level 2 coach'} maxLength={120} />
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
