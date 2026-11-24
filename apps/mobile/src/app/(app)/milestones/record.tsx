import { checkGrade, DISCIPLINES, getDiscipline, gradeLabel, marksFor, maxStripesFor, offeredSteps, type GradeRecord } from '@ascensis/engine';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useBelts, type BeltJourney } from '@/api/belts';
import { useCreateMilestone, useMe, type MilestoneWriteResponse } from '@/api/hooks';
import type { CompetitionResult } from '@/api/types';
import { Belt } from '@/components/game/Belt';
import { Button, Card, Chip, DateField, Field, Icon, Notice, ProgressBar, Row, Screen, T } from '@/components/ui';
import { formatDate } from '@/lib/format';
import { competitionLabel, dayToIso, KINDS, kindMeta, MEDALS, RESULT_TYPES, resultComplete, slug, todayKey, validDay, type MilestoneKind } from '@/lib/milestones';
import { colors, space } from '@/theme';
import { trMaybe } from '@/lib/i18n';

type Step = 'kind' | 'discipline' | 'details' | 'date' | 'review' | 'done';
const FLOW: Step[] = ['kind', 'discipline', 'details', 'date', 'review'];
const SELECTED = { borderWidth: 1.5, borderColor: colors.gold } as const;

/** The athlete's belt history in one discipline, as the engine's grade records. */
const historyOf = (journey: BeltJourney | undefined): GradeRecord[] =>
  journey?.timeline.flatMap((t) => t.marks.map((m) => ({ id: m.id, stepKey: t.stepKey, stripes: m.stripes, achievedAt: m.achievedAt, verified: m.verified, flagged: m.flagged, byCoach: !!m.coachName }))) ?? [];

/**
 * Record a milestone, one question at a time: what it is, which discipline,
 * the details, when, then a review before saving. Opened with `kind` and
 * `discipline` (and for a belt, `step` and `stripes`) it starts further in.
 */
export default function RecordMilestone() {
  const params = useLocalSearchParams<{ kind?: MilestoneKind; discipline?: string; step?: string; stripes?: string }>();
  const me = useMe();
  const belts = useBelts();
  const create = useCreateMilestone();

  const prefilledBelt = params.kind === 'belt' && !!params.discipline && !!params.step;
  const [kind, setKind] = useState<MilestoneKind | null>(params.kind ?? null);
  const [disciplineKey, setDisciplineKey] = useState(params.discipline ?? '');
  const [step, setStep] = useState<Step>(prefilledBelt ? 'date' : params.kind && params.discipline ? 'details' : params.kind ? 'discipline' : 'kind');
  const [belt, setBelt] = useState(params.step ?? '');
  const [stripes, setStripes] = useState(Number(params.stripes ?? 0) || 0);
  const [label, setLabel] = useState('');
  const [event, setEvent] = useState('');
  const [result, setResult] = useState<CompetitionResult>({ type: 'medal', value: 'gold' });
  const [day, setDay] = useState(kind === 'belt' ? '' : todayKey());
  const [federation, setFederation] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [saved, setSaved] = useState<MilestoneWriteResponse | null>(null);

  const discipline = getDiscipline(disciplineKey);
  const mine = me.data?.disciplines.map((d) => d.disciplineKey) ?? [];
  const fits = (key: string) => kind !== 'belt' || !!getDiscipline(key)?.milestoneLadder;
  const yours = mine.filter(fits);
  const others = DISCIPLINES.map((d) => d.key).filter((k) => fits(k) && !mine.includes(k));

  const journey = belts.data?.items.find((i) => i.disciplineKey === disciplineKey);
  const offered = discipline ? offeredSteps(discipline, belts.data?.birthYear, new Date().toISOString()) : { adult: [], youth: [] };
  const maxMarks = discipline && belt ? maxStripesFor(discipline, belt) : 0;
  const markWord = discipline && belt ? marksFor(discipline, belt) : 'stripe';
  const gradeName = discipline && belt ? gradeLabel(discipline, belt, stripes) : '';

  const title = kind === 'belt' ? gradeName : kind === 'competition' ? competitionLabel(event, result) : label.trim();
  const detailsDone = kind === 'belt' ? !!belt : kind === 'competition' ? event.trim().length > 0 && resultComplete(result) : label.trim().length > 0;

  // Federation rules, checked before saving rather than after.
  const issues = kind === 'belt' && discipline && belt && validDay(day)
    ? checkGrade(discipline, { stepKey: belt, stripes, achievedAt: dayToIso(day) }, historyOf(journey), { birthYear: belts.data?.birthYear })
    : [];

  const index = FLOW.indexOf(step);
  const go = (to: Step) => setStep(to);
  const back = () => {
    if (index <= 0 || (prefilledBelt && step === 'date')) return router.back();
    go(FLOW[index - 1]!);
  };

  const pickKind = (k: MilestoneKind) => {
    setKind(k);
    if (k === 'belt') setDay('');
    else if (!day) setDay(todayKey());
    const options = mine.filter((key) => k !== 'belt' || !!getDiscipline(key)?.milestoneLadder);
    // Only one discipline that fits: no need to ask.
    if (options.length === 1) { setDisciplineKey(options[0]!); setBelt(''); go('details'); }
    else { if (disciplineKey && !(k !== 'belt' || getDiscipline(disciplineKey)?.milestoneLadder)) setDisciplineKey(''); go('discipline'); }
  };
  const pickDiscipline = (key: string) => { if (key !== disciplineKey) { setBelt(''); setStripes(0); } setDisciplineKey(key); go('details'); };

  const submit = () => {
    if (!kind || !discipline) return;
    const base = { disciplineKey, kind, achievedAt: dayToIso(day), federation: federation.trim() || undefined };
    const body =
      kind === 'belt' ? { ...base, key: belt, stripes }
      : kind === 'competition' ? { ...base, key: slug(event), label: title, event: event.trim(), result: { ...result, value: result.value?.trim() || undefined, category: result.category?.trim() || undefined } }
      : { ...base, key: slug(label), label: label.trim() };
    create.mutate(body, { onSuccess: (res) => { setSaved(res); go('done'); } });
  };

  const reset = () => {
    setSaved(null); create.reset(); setKind(null); setBelt(''); setStripes(0); setLabel(''); setEvent(''); setFederation('');
    setResult({ type: 'medal', value: 'gold' }); setDay(''); go('kind');
  };

  const footer =
    step === 'done' ? null : (
      <Row>
        <Button label={index <= 0 ? 'Cancel' : 'Back'} variant="ghost" onPress={back} style={{ flex: 1 }} />
        {step === 'details' ? <Button label="Next" onPress={() => go('date')} disabled={!detailsDone} style={{ flex: 2 }} /> : null}
        {step === 'date' ? <Button label="Next" onPress={() => go('review')} disabled={!validDay(day)} style={{ flex: 2 }} /> : null}
        {step === 'review' ? <Button label="Save milestone" icon="check" onPress={submit} loading={create.isPending} style={{ flex: 2 }} /> : null}
      </Row>
    );

  const heading: Record<Step, string> = {
    kind: 'What did you achieve?',
    discipline: 'Which discipline?',
    details: kind === 'belt' ? 'Which belt?' : kind === 'competition' ? 'Which event, and how did it go?' : 'What is the certification?',
    date: kind === 'belt' ? 'When were you promoted?' : 'When was it?',
    review: 'Check and save',
    done: 'Saved',
  };

  return (
    <Screen title="Record a milestone" back footer={footer}>
      {step !== 'done' ? (
        <View style={{ marginBottom: space.lg }}>
          <ProgressBar value={index + 1} max={FLOW.length} />
          <T variant="tiny" color={colors.textMuted} style={{ marginTop: space.xs }}>{`Step ${index + 1} of ${FLOW.length}`}</T>
          <T variant="title" style={{ marginTop: space.md }}>{heading[step]}</T>
        </View>
      ) : null}

      {step === 'kind' ? KINDS.map((k) => (
        <Card key={k.key} onPress={() => pickKind(k.key)} label={k.title} style={[{ marginBottom: space.md }, kind === k.key ? SELECTED : null]}>
          <Row>
            <Icon name={k.icon} color={colors.gold} size={26} />
            <View style={{ flex: 1 }}>
              <T variant="heading">{k.title}</T>
              <T variant="small" color={colors.textMuted}>{k.body}</T>
            </View>
            <Icon name="chevronRight" color={colors.textFaint} />
          </Row>
        </Card>
      )) : null}

      {step === 'discipline' ? (
        <>
          {yours.length ? (
            <>
              <T variant="label" style={{ marginBottom: space.sm }}>Your disciplines</T>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginBottom: space.lg }}>
                {yours.map((k) => <Chip key={k} label={getDiscipline(k)?.name ?? k} selected={disciplineKey === k} onPress={() => pickDiscipline(k)} />)}
              </View>
            </>
          ) : null}
          {others.length ? (
            yours.length && !showAll && kind !== 'belt' ? (
              <Button label={`Show all disciplines (${others.length} more)`} variant="ghost" small onPress={() => setShowAll(true)} />
            ) : (
              <>
                <T variant="label" style={{ marginBottom: space.sm }}>{yours.length ? 'Other disciplines' : 'Disciplines'}</T>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                  {others.map((k) => <Chip key={k} label={getDiscipline(k)?.name ?? k} selected={disciplineKey === k} onPress={() => pickDiscipline(k)} />)}
                </View>
              </>
            )
          ) : null}
        </>
      ) : null}

      {step === 'details' && kind === 'belt' && discipline ? (
        <>
          {belt ? <Belt disciplineKey={disciplineKey} stepKey={belt} stripes={stripes} width={240} style={{ alignSelf: 'center', marginBottom: space.md }} /> : null}
          {/* The marks sit with the preview, so they are seen before the list scrolls away. */}
          {belt && maxMarks > 0 ? (
            <>
              <T variant="label" style={{ marginBottom: space.sm }}>{markWord === 'degree' ? 'How many degrees?' : markWord === 'dan' ? 'Which dan grade?' : 'How many stripes?'}</T>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginBottom: space.lg }}>
                {Array.from({ length: maxMarks + 1 }, (_, i) => (
                  <Chip key={i} selected={stripes === i} onPress={() => setStripes(i)}
                    label={markWord === 'dan' ? gradeLabel(discipline, belt, i).replace(/^.*, /, '') : i === 0 ? `No ${markWord}s` : `${i} ${markWord}${i > 1 ? 's' : ''}`} />
                ))}
              </View>
            </>
          ) : null}
          {journey?.current ? <T variant="small" color={colors.textMuted} style={{ marginBottom: space.md }}>{`Your current belt: ${journey.current.label}.`}</T> : null}
          {[{ title: offered.youth.length ? 'Adult belts' : null, steps: offered.adult }, { title: 'Youth belts (under 16)', steps: offered.youth }].filter((g) => g.steps.length).map((g) => (
            <View key={g.title ?? 'adult'} style={{ marginBottom: space.md }}>
              {g.title ? <T variant="label" style={{ marginBottom: space.sm }}>{g.title}</T> : null}
              {g.steps.map((s) => (
                <Card key={s.key} onPress={() => { setBelt(s.key); setStripes(0); }} label={s.name} style={[{ marginBottom: space.sm, paddingVertical: space.sm }, belt === s.key ? SELECTED : null]}>
                  <Row>
                    <Belt disciplineKey={disciplineKey} stepKey={s.key} width={84} />
                    <T variant="heading" style={{ flex: 1 }}>{s.name}</T>
                    {belt === s.key ? <Icon name="check" color={colors.gold} /> : null}
                  </Row>
                </Card>
              ))}
            </View>
          ))}
        </>
      ) : null}

      {step === 'details' && kind === 'competition' ? (
        <>
          <Field label="Event" value={event} onChangeText={setEvent} placeholder={trMaybe('Lisbon Open, City half marathon…')} maxLength={100} autoFocus />
          <T variant="label" style={{ marginBottom: space.sm }}>Result</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginBottom: space.md }}>
            {RESULT_TYPES.map((r) => <Chip key={r.key} label={r.label} selected={result.type === r.key} onPress={() => setResult({ type: r.key, value: r.key === 'medal' ? 'gold' : '', category: result.category })} />)}
          </View>
          {result.type === 'medal' ? (
            <View style={{ flexDirection: 'row', gap: space.sm, marginBottom: space.md }}>
              {MEDALS.map((m) => <Chip key={m.key} label={m.label} icon="trophy" color={m.color} selected={result.value === m.key} onPress={() => setResult({ ...result, value: m.key })} />)}
            </View>
          ) : result.type !== 'finished' ? (
            <Field label={result.type === 'place' ? 'Place' : result.type === 'time' ? 'Time' : 'Result'} value={result.value ?? ''} onChangeText={(value) => setResult({ ...result, value })}
              placeholder={RESULT_TYPES.find((r) => r.key === result.type)?.placeholder} keyboardType={result.type === 'place' ? 'number-pad' : 'default'} maxLength={40} />
          ) : null}
          <Field label="Category (optional)" value={result.category ?? ''} onChangeText={(category) => setResult({ ...result, category })} placeholder={trMaybe('Blue belt, -76 kg · Men 30–34')} maxLength={80} />
        </>
      ) : null}

      {step === 'details' && kind === 'certification' ? (
        <Field label="Certification" value={label} onChangeText={setLabel} placeholder={trMaybe('Level 2 coach, First aid…')} maxLength={120} autoFocus />
      ) : null}

      {step === 'date' ? (
        <>
          <DateField label="Date" value={day} onChange={setDay} placeholder={trMaybe('Choose a date')} />
          <T variant="small" color={colors.textMuted}>
            {kind === 'belt' ? 'Use the day you were promoted, even if it was years ago. Your journey is built from these dates.' : 'The day of the event or when it was awarded.'}
          </T>
          {day && !validDay(day) ? <Notice tone="danger">A milestone cannot be in the future.</Notice> : null}
        </>
      ) : null}

      {step === 'review' && kind && discipline ? (
        <>
          <Card>
            {kind === 'belt' ? <Belt disciplineKey={disciplineKey} stepKey={belt} stripes={stripes} width={220} style={{ alignSelf: 'center', marginBottom: space.md }} /> : null}
            <Row align="flex-start">
              <Icon name={kindMeta(kind).icon} color={colors.gold} />
              <View style={{ flex: 1 }}>
                <T variant="heading">{title}</T>
                <T variant="small" color={colors.textMuted}>{`${discipline.name} · ${formatDate(dayToIso(day), false)}`}</T>
                {kind === 'competition' && result.category?.trim() ? <T variant="small" color={colors.textMuted}>{result.category.trim()}</T> : null}
              </View>
            </Row>
            <Button label="Change" variant="ghost" small onPress={() => go('details')} style={{ marginTop: space.sm, alignSelf: 'flex-start' }} />
          </Card>
          <View style={{ height: space.lg }} />
          <Field label={kind === 'belt' ? 'Academy or federation (optional)' : kind === 'competition' ? 'Organiser (optional)' : 'Issued by (optional)'} value={federation} onChangeText={setFederation} maxLength={120} />
          {issues.length ? (
            <Notice tone={issues.some((i) => i.severity === 'flag') ? 'warning' : 'info'} title={issues.some((i) => i.severity === 'flag') ? 'This will be held for review' : 'Worth knowing'}>
              {`${issues.map((i) => i.message).join('\n')}${issues.some((i) => i.severity === 'flag') ? '\nYou can still save it. It counts in full once a coach confirms it.' : ''}`}
            </Notice>
          ) : null}
          {kind === 'belt' ? <T variant="tiny" color={colors.textFaint}>Self-reported until a coach confirms it.</T> : null}
          {create.error ? <Notice tone="danger">{errorMessage(create.error)}</Notice> : null}
        </>
      ) : null}

      {step === 'done' && saved ? (
        <>
          <View style={{ alignItems: 'center', marginVertical: space.xl }}>
            {kind === 'belt' ? <Belt disciplineKey={disciplineKey} stepKey={belt} stripes={stripes} width={240} style={{ marginBottom: space.lg }} /> : <Icon name={kindMeta(kind ?? 'competition').icon} color={colors.gold} size={48} />}
            <T variant="title" center style={{ marginTop: space.md }}>{saved.milestone.label}</T>
            <T variant="small" center color={colors.textMuted} style={{ marginTop: space.xs }}>Added to your milestones.</T>
          </View>
          {saved.issues.length ? <Notice tone="warning" title="Saved, held for review">{saved.issues.map((i) => i.message).join('\n')}</Notice> : null}
          {kind === 'belt' ? <Button label="View belt journey" icon="crest" onPress={() => router.replace({ pathname: '/belt/[discipline]', params: { discipline: disciplineKey } })} /> : null}
          <Button label="Record another" icon="plus" variant="secondary" onPress={reset} style={{ marginTop: space.sm }} />
          <Button label="Done" variant="ghost" onPress={() => router.back()} style={{ marginTop: space.sm }} />
        </>
      ) : null}
    </Screen>
  );
}

