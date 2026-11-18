import { getActivityType, KM_PER_MI, type ActivityField, type Meal, type StrengthSet } from '@ascensis/engine';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { ApiError, errorMessage } from '@/api/client';
import { useActivity, useLogActivity, useMe, useUpdateActivity } from '@/api/hooks';
import type { ActivityWriteResponse } from '@/api/types';
import { useLastActivity, type XpReport } from '@/api/training';
import { SetsEditor } from '@/components/game/SetsEditor';
import { TemplateBar } from '@/components/game/TemplateBar';
import { activityIcon, Button, Card, Chip, DateField, DurationField, EmptyState, Field, Icon, Loading, Notice, NumberField, Row, Screen, Section, T, TimeField, Toggle } from '@/components/ui';
import { formatClock, formatNumber } from '@/lib/format';
import { distanceIn, formatPaceIn, hintForDistance, parseDistance, parseSwim, swimIn, useUnits } from '@/lib/units';
import { useOutbox } from '@/stores/outbox';
import { colors, space } from '@/theme';

type When = 'now' | 'today' | 'yesterday' | 'custom';

const pad = (n: number) => String(n).padStart(2, '0');
const toDateInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toTimeInput = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const parseTime = (t: string): { h: number; m: number } | null => {
  const match = /^(\d{1,2})[:.h]?(\d{2})$/.exec(t.trim());
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  return h <= 23 && m <= 59 ? { h, m } : null;
};
/** "5:10, 5:05 5:12" → seconds per kilometre. */
const parseSplits = (text: string): number[] | null => {
  const parts = text.split(/[\s,;]+/).filter(Boolean);
  if (parts.length === 0) return [];
  const out: number[] = [];
  for (const p of parts) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(p);
    if (!m) return null;
    out.push(Number(m[1]) * 60 + Number(m[2]));
  }
  return out;
};

const MEAL_NAMES = ['Breakfast', 'Lunch', 'Dinner', 'Snack'];
/** Types that can be indoors (treadmill, trainer, pool) or motor-assisted (e-bike). */
const INDOOR_TYPES = new Set(['running', 'walking', 'cycling', 'swimming', 'rowing']);
const ASSISTED_TYPES = new Set(['cycling']);
/** Manual entries logged more than this many days late earn no XP (engine ACTIVITY_LIMITS.xpBackdateDays). */
const XP_WINDOW_DAYS = 7;
const WATER_STEPS = [250, 330, 500, 750];
const RECOVERY_KINDS = ['Rest and breathing', 'Sauna', 'Massage', 'Cold exposure', 'Meditation', 'Nap'];

export default function LogActivity() {
  const { type: typeKey, id, durationSec: startedDuration, startedAt: timerStartedAt, sets: startedSets } = useLocalSearchParams<{ type: string; id?: string; durationSec?: string; startedAt?: string; sets?: string }>();
  const type = getActivityType(typeKey);
  const editing = useActivity(id);
  // Units come from the profile; wait for it so the form starts in the athlete's own units.
  const me = useMe();
  if (!type) return <Screen title="Log an activity" back="close"><EmptyState icon="warning" title="Unknown activity" body="This activity type does not exist." /></Screen>;
  if ((id && editing.isLoading) || me.isLoading) return <Screen title={type.name} back="close"><Loading /></Screen>;
  // Remount when the record to edit arrives, so the form starts from its values.
  return <Form key={`${editing.data?.id ?? 'new'}-${startedDuration ?? ''}`} typeKey={type.key} existing={id ? editing.data : undefined} startedDuration={startedDuration ? Number(startedDuration) : undefined} timerStartedAt={timerStartedAt} startedSets={startedSets} />;
}

function Form({ typeKey, existing, startedDuration, timerStartedAt, startedSets }: { typeKey: string; existing?: ReturnType<typeof useActivity>['data']; startedDuration?: number; timerStartedAt?: string; startedSets?: string }) {
  const type = getActivityType(typeKey)!;
  const has = (f: ActivityField) => type.fields.includes(f);
  const isSleep = typeKey === 'sleep';
  const instant = !type.requiresDuration && !has('sets'); // nutrition, hydration, habit
  const imported = !!existing && existing.source !== 'manual';

  const started = existing ? new Date(existing.startedAt) : null;
  const m0 = existing?.metrics ?? {};
  const [when, setWhen] = useState<When>(existing ? 'custom' : isSleep ? 'today' : 'now');
  const [date, setDate] = useState(toDateInput(started ?? new Date()));
  const [time, setTime] = useState(started ? toTimeInput(started) : '');
  const [durationSec, setDurationSec] = useState<number | null>(existing?.durationSec || startedDuration || null);
  const [bed, setBed] = useState(started && isSleep ? toTimeInput(started) : '23:00');
  const [wake, setWake] = useState(started && isSleep ? toTimeInput(new Date(started.getTime() + (existing?.durationSec ?? 0) * 1000)) : '07:00');
  const units = useUnits();
  const isSwim = typeKey === 'swimming';
  // The distance box holds the athlete's own unit (km/mi, or m/yd for swimming); it is converted to km on submit.
  const [distance, setDistance] = useState<number | null>(() =>
    m0.distanceKm == null ? null : isSwim ? swimIn(m0.distanceKm * 1000, units.swim) : distanceIn(m0.distanceKm, units.distance),
  );
  const distanceKm = distance === null ? null : isSwim ? parseSwim(distance, units.swim) / 1000 : parseDistance(distance, units.distance);
  const distanceUnitLabel = isSwim ? units.swim : units.distance;
  const distanceHint = !isSwim && ['running', 'walking', 'hiking', 'cycling'].includes(typeKey) ? hintForDistance(distance, units.distance, durationSec) : null;
  const [avgHeartRate, setAvgHeartRate] = useState<number | null>(m0.avgHeartRate ?? null);
  const [maxHeartRate, setMaxHeartRate] = useState<number | null>(m0.maxHeartRate ?? null);
  const [elevationGainM, setElevation] = useState<number | null>(m0.elevationGainM ?? null);
  const [avgPowerW, setPower] = useState<number | null>(m0.avgPowerW ?? null);
  const [rounds, setRounds] = useState<number | null>(m0.rounds ?? null);
  const [rpe, setRpe] = useState<number | null>(m0.rpe ?? null);
  const [sleepQuality, setSleepQuality] = useState<number | null>(m0.sleepQuality ?? null);
  const [steps, setSteps] = useState<number | null>(m0.steps ?? null);
  const [waterMl, setWaterMl] = useState<number | null>(m0.waterMl ?? (typeKey === 'hydration' ? 500 : null));
  const [label, setLabel] = useState(m0.label ?? '');
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const mileSplits = units.distance === 'mi';
  const [splits, setSplits] = useState(m0.splitsSecPerKm?.map((s) => formatClock(mileSplits ? s * KM_PER_MI : s)).join(', ') ?? '');
  const [sets, setSets] = useState<StrengthSet[]>(() => {
    if (existing?.sets) return existing.sets.map(({ exerciseKey, reps, weightKg, holdSec, isWarmup }) => ({ exerciseKey, reps, weightKg, holdSec, isWarmup }));
    if (!startedSets) return [];
    try {
      const parsed = JSON.parse(startedSets) as StrengthSet[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [meals, setMeals] = useState<Meal[]>(m0.meals ?? []);
  const [more, setMore] = useState(!!existing);
  const [indoor, setIndoor] = useState<boolean>((existing as { indoor?: boolean } | undefined)?.indoor ?? false);
  const [assisted, setAssisted] = useState<boolean>((existing as { assisted?: boolean } | undefined)?.assisted ?? false);
  const last = useLastActivity(!existing && !startedDuration && !instant && !isSleep ? typeKey : undefined);
  const lastSession = last.data?.activity ?? null;
  /** "Repeat last session": copy its duration, distance, effort, flags and sets — times stay as chosen. */
  const repeatLast = () => {
    if (!lastSession) return;
    setDurationSec(lastSession.durationSec || null);
    const km = lastSession.metrics.distanceKm;
    if (km) setDistance(isSwim ? swimIn(km * 1000, units.swim) : distanceIn(km, units.distance));
    if (lastSession.metrics.rpe) setRpe(lastSession.metrics.rpe);
    setIndoor(!!lastSession.indoor);
    setAssisted(!!lastSession.assisted);
    if (lastSession.sets.length) setSets(lastSession.sets.map(({ exerciseKey, reps, weightKg, holdSec, isWarmup }) => ({ exerciseKey, reps, weightKg, holdSec, isWarmup })));
  };
  const [localError, setLocalError] = useState<string | null>(null);
  const [force, setForce] = useState(false);
  const [result, setResult] = useState<(ActivityWriteResponse & XpReport) | null>(null);
  const [queued, setQueued] = useState(false);

  const create = useLogActivity();
  const update = useUpdateActivity(existing?.id ?? '');
  const mutation = existing ? update : create;
  const addToOutbox = useOutbox((s) => s.add);
  const enqueue = useOutbox((s) => s.enqueue);
  const apiError = mutation.error instanceof ApiError ? mutation.error : null;
  const duplicate = apiError?.code === 'duplicate_activity';

  const pace = useMemo(() => (typeKey === 'running' && distanceKm && durationSec ? formatPaceIn(distanceKm, durationSec, units.distance) : null), [typeKey, distanceKm, durationSec, units.distance]);

  /** Resolve the chosen "when" into a start instant and a duration. */
  const resolve = (): { startedAt: Date; duration: number } | string => {
    const now = new Date();
    if (isSleep) {
      const b = parseTime(bed);
      const w = parseTime(wake);
      if (!b || !w) return 'Enter bedtime and wake-up time as HH:MM.';
      const wakeDay = when === 'yesterday' ? new Date(now.getTime() - 86_400_000) : when === 'custom' ? new Date(`${date}T12:00:00`) : now;
      if (Number.isNaN(wakeDay.getTime())) return 'Enter the date as YYYY-MM-DD.';
      const wakeAt = new Date(wakeDay.getFullYear(), wakeDay.getMonth(), wakeDay.getDate(), w.h, w.m);
      let minutes = w.h * 60 + w.m - (b.h * 60 + b.m);
      if (minutes <= 0) minutes += 1440;
      return { startedAt: new Date(wakeAt.getTime() - minutes * 60_000), duration: minutes * 60 };
    }
    const duration = durationSec ?? 0;
    if (when === 'now') return { startedAt: timerStartedAt ? new Date(timerStartedAt) : new Date(now.getTime() - duration * 1000 - (instant ? 0 : 60_000)), duration };
    const base = when === 'today' ? now : when === 'yesterday' ? new Date(now.getTime() - 86_400_000) : new Date(`${date}T12:00:00`);
    if (Number.isNaN(base.getTime())) return 'Enter the date as YYYY-MM-DD.';
    const t = parseTime(time);
    if (!t) return 'Enter the start time as HH:MM.';
    return { startedAt: new Date(base.getFullYear(), base.getMonth(), base.getDate(), t.h, t.m), duration };
  };

  const submit = async (forced = force) => {
    setLocalError(null);
    const resolved = resolve();
    if (typeof resolved === 'string') return setLocalError(resolved);
    const splitsParsed = has('splits') ? parseSplits(splits) : [];
    if (splitsParsed === null) return setLocalError('Enter splits as minutes:seconds, separated by commas — for example 5:10, 5:05, 5:12.');
    if (type.requiresDuration && resolved.duration <= 0) return setLocalError('Add how long it lasted.');

    const metrics: Record<string, unknown> = {};
    const put = (key: string, value: unknown) => {
      if (value !== null && value !== undefined && value !== '') metrics[key] = value;
    };
    if (has('distance')) put('distanceKm', distanceKm);
    if (has('heartRate')) {
      put('avgHeartRate', avgHeartRate);
      put('maxHeartRate', maxHeartRate);
    }
    if (has('rpe')) put('rpe', rpe);
    if (has('elevation')) put('elevationGainM', elevationGainM);
    if (has('power')) put('avgPowerW', avgPowerW);
    if (has('rounds')) put('rounds', rounds);
    if (has('splits') && splitsParsed.length) put('splitsSecPerKm', mileSplits ? splitsParsed.map((x) => Math.round(x / KM_PER_MI)) : splitsParsed);
    if (has('sets') && sets.length) put('sets', sets.filter((s) => s.reps > 0 || (s.holdSec ?? 0) > 0));
    if (has('sleepQuality')) put('sleepQuality', sleepQuality);
    if (has('water')) put('waterMl', waterMl);
    if (has('steps')) put('steps', steps);
    if (has('meals') && meals.length) put('meals', meals.filter((x) => x.name.trim()));
    if (has('label')) put('label', label.trim());

    const body: Record<string, unknown> = existing
      ? imported
        ? { notes: notes.trim() || null }
        : { startedAt: resolved.startedAt.toISOString(), durationSec: Math.round(resolved.duration), utcOffsetMinutes: -resolved.startedAt.getTimezoneOffset(), metrics, notes: notes.trim() || null }
      : { typeKey, startedAt: resolved.startedAt.toISOString(), durationSec: Math.round(resolved.duration), utcOffsetMinutes: -resolved.startedAt.getTimezoneOffset(), metrics, notes: notes.trim() || null, force: forced, indoor, assisted };
    if (existing && !imported) Object.assign(body, { indoor, assisted });

    try {
      setResult(await mutation.mutateAsync(body));
    } catch (error) {
      // Offline: keep it on the device and send it later — a new log, or an edit (A13).
      if (error instanceof ApiError && error.isNetwork) {
        if (existing) await enqueue({ kind: 'edit', method: 'PATCH', path: `/activities/${existing.id}`, label: `Edit ${type.name}`, body });
        else await addToOutbox(body);
        setQueued(true);
      }
    }
  };

  // ───────────── result ─────────────
  if (queued) {
    return (
      <Screen title={type.name} back="close">
        <Card accent={colors.warning}>
          <Row><Icon name="link" color={colors.warning} /><View style={{ flex: 1 }}><T variant="heading">Saved on this device</T><T variant="small">{existing ? 'You are offline. The change will be sent — and XP recounted — as soon as you are connected.' : 'You are offline. This will be sent — and its XP counted — as soon as you are connected.'}</T></View></Row>
        </Card>
        <Button label="Done" onPress={() => router.dismissAll()} style={{ marginTop: space.lg }} />
      </Screen>
    );
  }
  if (result) {
    const gained = result.progress.xp.gained;
    const warnings = result.validation.issues.filter((i) => i.severity === 'warning');
    const noted = result.progress.events.filter((e) => ['quest_completed', 'personal_record', 'collective_quest_completed', 'challenge_completed', 'quest_reward_revoked'].includes(e.type));
    return (
      <Screen title={existing ? 'Saved' : 'Logged'} back="close">
        <Card accent={colors.gold} style={{ alignItems: 'center', paddingVertical: space.xl }}>
          <Icon name={activityIcon(typeKey)} size={36} color={colors.gold} />
          <T variant="heading" style={{ marginTop: space.sm }}>{type.name}</T>
          <T variant="number" color={gained > 0 ? colors.gold : colors.textMuted} style={{ marginTop: space.sm }}>{gained > 0 ? '+' : ''}{formatNumber(gained)} XP</T>
          {result.progress.power.after !== result.progress.power.before ? (
            <T variant="small">Overall power {formatNumber(result.progress.power.before)} → {formatNumber(result.progress.power.after)}</T>
          ) : null}
        </Card>
        {result.validation.status === 'flagged' ? (
          <Notice tone="warning" title="Held for review">This entry is unusual enough that it is recorded but not yet counted for XP or toward your peak. Nothing else is affected.</Notice>
        ) : null}
        {result.xpExplanation ? (
          <Notice title={result.xpExplanation.amount > 0 ? 'XP for this entry' : 'Recorded, without XP'}>
            <View>
              <T variant="small" color={colors.text}>{result.xpExplanation.amount > 0 ? `+${result.xpExplanation.amount} XP — ` : ''}{result.xpExplanation.reason}</T>
              {result.xpDay ? (
                <T variant="tiny" style={{ marginTop: space.xs }}>
                  Today: {result.xpDay.activity.earned} / {result.xpDay.activity.cap} training XP · {result.xpDay.lifestyle.earned} / {result.xpDay.lifestyle.cap} rest & fuel XP
                </T>
              ) : null}
            </View>
          </Notice>
        ) : gained === 0 && type.xpPerMinute > 0 && !existing ? (
          <Notice title="Recorded, without XP">XP is not paid for a third session in a day, for entries logged more than a week late, or once the daily cap is reached. It still counts in your history.</Notice>
        ) : null}
        {warnings.map((w) => <Notice key={w.code} tone="warning">{w.message}</Notice>)}
        {noted.length > 0 ? (
          <Section title="Along the way" style={{ marginTop: space.md }}>
            {noted.map((e, i) => (
              <Row key={i} style={{ paddingVertical: space.xs }}>
                <Icon name={e.type === 'personal_record' ? 'bolt' : e.type === 'quest_reward_revoked' ? 'info' : 'scroll'} size={18} color={colors.gold} />
                <T variant="body" style={{ flex: 1 }}>
                  {e.type === 'personal_record' ? `Personal record — ${String(e.payload.label)}` : e.type === 'quest_reward_revoked' ? `Quest reopened — ${String(e.payload.title)}` : `Quest complete — ${String(e.payload.title)}`}
                </T>
              </Row>
            ))}
          </Section>
        ) : null}
        <Button label="Done" onPress={() => router.dismissAll()} style={{ marginTop: space.xl }} />
        {!existing ? <Button label="Log another" variant="ghost" onPress={() => router.replace('/log')} style={{ marginTop: space.sm }} /> : null}
      </Screen>
    );
  }

  // ───────────── form ─────────────
  const whenOptions: { value: When; label: string }[] = isSleep
    ? [{ value: 'today', label: 'Last night' }, { value: 'yesterday', label: 'Night before' }, { value: 'custom', label: 'Another night' }]
    : [{ value: 'now', label: instant ? 'Now' : 'Just finished' }, { value: 'today', label: 'Earlier today' }, { value: 'yesterday', label: 'Yesterday' }, { value: 'custom', label: 'Another day' }];

  return (
    <Screen
      title={existing ? `Edit ${type.name.toLowerCase()}` : type.verb}
      back="close"
      glow={false}
      footer={<Button label={existing ? 'Save changes' : 'Log it'} onPress={() => void submit()} loading={mutation.isPending} />}>
      {imported ? <Notice title="Imported activity">Its measurements come from {existing?.sourceApp ?? 'your health app'} and cannot be edited here. You can add a note.</Notice> : null}
      {localError ? <Notice tone="danger">{localError}</Notice> : null}
      {mutation.error && !duplicate && !(mutation.error instanceof ApiError && mutation.error.isNetwork && !existing) ? (
        <Notice tone="danger" title={errorMessage(mutation.error)}>
          {apiError?.issues.length ? <View>{apiError.issues.map((i, k) => <T key={k} variant="small" color={colors.text}>• {i.message}</T>)}</View> : 'Nothing was saved.'}
        </Notice>
      ) : null}
      {duplicate ? (
        <Notice tone="warning" title="Already logged?">
          <View>
            <T variant="small" color={colors.text}>This overlaps an activity you have already recorded. Logging it twice would not earn anything extra.</T>
            <Button label="It is a different session — log it" variant="secondary" small onPress={() => { setForce(true); void submit(true); }} style={{ marginTop: space.sm, alignSelf: 'flex-start' }} />
          </View>
        </Notice>
      ) : null}

      {!imported ? (
        <>
          <T variant="label" style={{ marginBottom: space.sm }}>When</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginBottom: space.lg }}>
            {whenOptions.map((o) => <Chip key={o.value} label={o.label} selected={when === o.value} onPress={() => setWhen(o.value)} />)}
          </View>
          {when === 'custom' ? <DateField label="Date" value={date} onChange={setDate} /> : null}
          {!existing && when === 'custom' ? <XpWindowNote date={date} /> : null}
          {lastSession ? (
            <Button label={`Repeat last session (${lastSession.localDate})`} icon="refresh" variant="secondary" small onPress={repeatLast} style={{ alignSelf: 'flex-start', marginBottom: space.lg }} />
          ) : null}

          {isSleep ? (
            <Row align="flex-start">
              <View style={{ flex: 1 }}><TimeField label="Fell asleep" value={bed} onChange={setBed} /></View>
              <View style={{ flex: 1 }}><TimeField label="Woke up" value={wake} onChange={setWake} /></View>
            </Row>
          ) : (
            <>
              {when !== 'now' ? <TimeField label={instant ? 'Time' : 'Start time'} value={time} onChange={setTime} /> : null}
              {has('sets') && !existing ? <TemplateBar typeKey={typeKey} sets={sets} onApply={setSets} /> : null}
              {has('sets') ? <SetsEditor sets={sets} onChange={setSets} bodyweightOnly={typeKey === 'bodyweight_training'} /> : null}
              {has('duration') ? (
                <DurationField
                  label={type.requiresDuration ? 'Duration' : 'Duration (optional)'}
                  seconds={durationSec}
                  onChange={setDurationSec}
                  showSeconds={['running', 'swimming', 'cycling'].includes(typeKey)}
                  error={apiError?.issueFor('durationSec')}
                />
              ) : null}
              {has('distance') ? (
                <>
                  <NumberField label="Distance" unit={distanceUnitLabel} value={distance} onChange={setDistance} error={apiError?.issueFor('distanceKm')} hint={pace ? `Pace ${pace}` : undefined} />
                  {distanceHint ? (
                    <Notice tone="warning" title="Check the unit">
                      <View>
                        <T variant="small" color={colors.text}>{distanceHint.message}</T>
                        <T variant="tiny" style={{ marginTop: space.xs }}>Your distance unit is {units.distance}. You can change it in Training preferences.</T>
                      </View>
                    </Notice>
                  ) : null}
                </>
              ) : null}
              {has('label') ? (
                <>
                  <Field label={typeKey === 'habit' ? 'Habit' : typeKey === 'recovery' ? 'What kind' : typeKey === 'other_sport' ? 'Sport' : 'Label (optional)'} value={label} onChangeText={setLabel} maxLength={80} error={apiError?.issueFor('label')} />
                  {typeKey === 'recovery' ? (
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: -space.sm, marginBottom: space.lg }}>
                      {RECOVERY_KINDS.map((k) => <Chip key={k} label={k} selected={label === k} onPress={() => setLabel(k)} />)}
                    </View>
                  ) : null}
                </>
              ) : null}
              {has('steps') ? <NumberField label="Steps" value={steps} onChange={setSteps} decimals={false} error={apiError?.issueFor('steps')} hint="4,000+, 7,000+ and 10,000+ steps each earn a little XP — once a day, from your highest count." /> : null}
              {has('rounds') ? <NumberField label="Rounds (optional)" value={rounds} onChange={setRounds} decimals={false} /> : null}
              {INDOOR_TYPES.has(typeKey) ? (
                <Toggle label={typeKey === 'swimming' ? 'Pool' : typeKey === 'cycling' ? 'Indoor (trainer)' : 'Indoor (treadmill or machine)'} description={typeKey === 'cycling' ? 'Trainer distance is an estimate, so it does not count toward distance records.' : undefined} value={indoor} onChange={setIndoor} />
              ) : null}
              {ASSISTED_TYPES.has(typeKey) ? (
                <Toggle label="E-bike or motor assisted" description="Still earns XP. Not used as evidence for endurance or speed, and never flagged for speed." value={assisted} onChange={setAssisted} />
              ) : null}
            </>
          )}

          {has('sleepQuality') ? (
            <View style={{ marginBottom: space.lg }}>
              <T variant="label" style={{ marginBottom: space.sm }}>How did you sleep? (optional)</T>
              <Row gap={space.sm}>{[1, 2, 3, 4, 5].map((q) => <Chip key={q} label={['Poor', 'Light', 'Fair', 'Good', 'Deep'][q - 1]!} selected={sleepQuality === q} onPress={() => setSleepQuality(sleepQuality === q ? null : q)} />)}</Row>
            </View>
          ) : null}

          {has('meals') ? (
            <View style={{ marginBottom: space.lg }}>
              <T variant="label" style={{ marginBottom: space.sm }}>Meals</T>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                {MEAL_NAMES.map((name) => {
                  const on = meals.some((x) => x.name === name);
                  return <Chip key={name} label={name} selected={on} onPress={() => setMeals(on ? meals.filter((x) => x.name !== name) : [...meals, { name, items: [] }])} />;
                })}
              </View>
              {meals.map((meal, index) => (
                <View key={meal.name} style={{ marginTop: space.md }}>
                  <Field
                    label={`${meal.name} — what you ate (optional)`}
                    value={(meal.items ?? []).map((i) => i.name).join(', ')}
                    onChangeText={(text) => setMeals(meals.map((x, i) => (i === index ? { ...x, items: text.split(',').map((s) => ({ name: s.trimStart() })).filter((it, k, all) => it.name || k === all.length - 1) } : x)))}
                    placeholder="Oats, banana, coffee"
                    style={{ marginBottom: -space.sm }}
                  />
                </View>
              ))}
              <T variant="tiny" style={{ marginTop: space.sm }}>Logging is what counts. Ascensis never scores you on eating less.</T>
            </View>
          ) : null}

          {has('water') ? (
            <View style={{ marginBottom: space.sm }}>
              <T variant="label" style={{ marginBottom: space.sm }}>Water{typeKey === 'nutrition' ? ' (optional)' : ''}</T>
              <Row gap={space.sm} style={{ flexWrap: 'wrap', marginBottom: space.sm }}>
                {WATER_STEPS.map((ml) => <Chip key={ml} label={`${ml} ml`} icon="drop" selected={waterMl === ml} onPress={() => setWaterMl(waterMl === ml && typeKey === 'nutrition' ? null : ml)} />)}
              </Row>
              <NumberField label="Amount" unit="ml" value={waterMl} onChange={setWaterMl} decimals={false} error={apiError?.issueFor('waterMl')} />
            </View>
          ) : null}

          {has('rpe') ? (
            <View style={{ marginBottom: space.lg }}>
              <T variant="label" style={{ marginBottom: space.sm }}>Effort (optional)</T>
              <Row gap={space.xs} style={{ flexWrap: 'wrap' }}>
                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((v) => <Chip key={v} label={String(v)} selected={rpe === v} onPress={() => setRpe(rpe === v ? null : v)} />)}
              </Row>
              <T variant="tiny" style={{ marginTop: space.xs }}>1 = very easy · 10 = everything you had</T>
            </View>
          ) : null}
        </>
      ) : null}

      {/* Everything below is optional and tucked away so a quick log stays quick. */}
      {!more && !imported ? (
        <Button label="More details" variant="ghost" icon="chevronDown" small onPress={() => setMore(true)} style={{ alignSelf: 'flex-start', marginBottom: space.md }} />
      ) : (
        <>
          {!imported && has('heartRate') ? (
            <Row align="flex-start">
              <View style={{ flex: 1 }}><NumberField label="Avg heart rate" unit="bpm" value={avgHeartRate} onChange={setAvgHeartRate} decimals={false} error={apiError?.issueFor('avgHeartRate')} /></View>
              <View style={{ flex: 1 }}><NumberField label="Max heart rate" unit="bpm" value={maxHeartRate} onChange={setMaxHeartRate} decimals={false} error={apiError?.issueFor('maxHeartRate')} /></View>
            </Row>
          ) : null}
          {!imported && has('splits') ? <Field label={mileSplits ? 'Mile splits' : 'Kilometre splits'} value={splits} onChangeText={setSplits} placeholder="5:10, 5:05, 5:12" hint="Optional. With three or more splits, your pace consistency is measured." error={apiError?.issueFor('splitsSecPerKm')} /> : null}
          {!imported && has('elevation') ? <NumberField label="Elevation gain" unit="m" value={elevationGainM} onChange={setElevation} decimals={false} /> : null}
          {!imported && has('power') ? <NumberField label="Average power" unit="W" value={avgPowerW} onChange={setPower} decimals={false} hint="With a 20–70 minute effort and your bodyweight, this estimates threshold power." /> : null}
          <Field label="Notes" value={notes} onChangeText={setNotes} multiline maxLength={2000} style={{ minHeight: 88, paddingTop: space.md, textAlignVertical: 'top' }} />
        </>
      )}
    </Screen>
  );
}

/** D09: say up front whether a backdated entry still earns XP. */
function XpWindowNote({ date }: { date: string }) {
  const d = new Date(`${date}T12:00:00`);
  if (Number.isNaN(d.getTime())) return null;
  const daysAgo = Math.floor((Date.now() - d.getTime()) / 86_400_000);
  if (daysAgo < 0) return null;
  const left = XP_WINDOW_DAYS - daysAgo;
  return (
    <T variant="tiny" style={{ marginTop: -space.sm, marginBottom: space.md }}>
      {left > 0 ? `Earns XP if logged within ${left} more day${left === 1 ? '' : 's'}.` : 'More than a week ago: kept in your history and attributes, without XP.'}
    </T>
  );
}
