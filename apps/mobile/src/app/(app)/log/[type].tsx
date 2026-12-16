import { isWorkingSet } from '@ascensis/engine';
import { canHavePhoto, getActivityType, hasMatch, hasWodScore, isEditableSource, KM_PER_MI, sourceAppName, WOD_LIMITS, type ActivityField, type BjjSession, type MatchDetails, type Meal, type StrengthSet } from '@ascensis/engine';
import { askForReviewAfter, noteGoodMoment } from '@/services/review';
import { dateLocale, tr, useT, trMaybe } from '@/lib/i18n';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Image, Pressable, View } from 'react-native';
import { ApiError, errorMessage } from '@/api/client';
import { useActivity, useLogActivity, useMe, useUpdateActivity, useUploadActivityPhoto } from '@/api/hooks';
import type { ActivityWriteResponse } from '@/api/types';
import { useLastActivity, useTrainingPreferences, type XpReport } from '@/api/training';
import { TagFriendsPicker } from '@/components/game/Kudos';
import { LogReward } from '@/components/game/LogReward';
import { SessionRecap } from '@/components/game/SessionRecap';
import { BaselineNudge } from '@/components/game/BaselineCard';
import { BjjEditor, cleanBjj, partnerFriendIds } from '@/components/game/BjjEditor';
import { WodFields, wodFromDraft, type WodDraft } from '@/components/game/WodFields';
import { MatchFields, matchFromDraft } from '@/components/game/MatchFields';
import { isSetFilled, SetsEditor } from '@/components/game/SetsEditor';
import { setsFromTemplate, TemplateBar } from '@/components/game/TemplateBar';
import { useMyCoachWorkout, type CoachWorkout } from '@/api/coachWorkouts';
import { WorkoutView } from '@/components/coach/WorkoutView';
import { activityIcon, Button, Card, Chip, DateField, DurationField, EmptyState, Field, Icon, Loading, Notice, NumberField, Row, Screen, Section, T, TimeField, Toggle } from '@/components/ui';
import { MetricGrid, RouteTraceCard, sessionKicker, sessionMetrics, SessionPage, SessionSection, SplitsCard, SummaryRing, ValueSheet } from '@/components/session/SessionKit';
import { formatClock, sourceLabel } from '@/lib/format';
import { repeatWod } from '@/lib/repeatWod';
import { distanceIn, formatPaceIn, hintForDistance, parseDistance, parseSwim, swimIn, useUnits } from '@/lib/units';
import { useOutbox } from '@/stores/outbox';
import { tracksPhoneGps, useLiveActivity } from '@/stores/liveActivity';
import { colors, radius, space } from '@/theme';
import { pickEventPhoto, type PickedPhoto } from '@/services/photo';
import { canShareImages } from '@/services/shareImage';
import { dialog } from '@/lib/dialog';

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

const MEAL_NAMES = ['Breakfast', 'Lunch', 'Dinner', 'Snack'] as const;
/** Types that can be indoors (treadmill, trainer, pool) or motor-assisted (e-bike). */
const INDOOR_TYPES = new Set(['running', 'walking', 'cycling', 'swimming', 'rowing']);
const ASSISTED_TYPES = new Set(['cycling']);
/** Manual entries logged more than this many days late earn no XP (engine ACTIVITY_LIMITS.xpBackdateDays). */
const XP_WINDOW_DAYS = 7;
const WATER_STEPS = [250, 330, 500, 750];
const RECOVERY_KINDS = ['rest', 'sauna', 'massage', 'cold', 'meditation', 'nap'] as const;

export default function LogActivity() {
  const { t } = useT();
  const { type: typeKey, id, durationSec: startedDuration, startedAt: timerStartedAt, sets: startedSets, rounds: startedRounds, coachWorkoutId } = useLocalSearchParams<{ type: string; id?: string; durationSec?: string; startedAt?: string; sets?: string; rounds?: string; coachWorkoutId?: string }>();
  const type = getActivityType(typeKey);
  const editing = useActivity(id);
  // Units come from the profile; wait for it so the form starts in the athlete's own units.
  const me = useMe();
  // Logging a workout from the athlete's coach: its plan is shown and its sets filled in.
  const coachWorkout = useMyCoachWorkout(id ? undefined : coachWorkoutId);
  if (!type) return <Screen title={t('a.log.title')} back="close"><EmptyState icon="warning" title={t('a.form.unknown')} body={t('a.form.unknownBody')} /></Screen>;
  if ((id && editing.isLoading) || me.isLoading || (coachWorkoutId && !id && coachWorkout.isLoading)) return <Screen title={type.name} back="close"><Loading /></Screen>;
  // Remount when the record to edit arrives, so the form starts from its values.
  return <Form key={`${editing.data?.id ?? 'new'}-${startedDuration ?? ''}-${coachWorkout.data?.id ?? ''}`} typeKey={type.key} existing={id ? editing.data : undefined} startedDuration={startedDuration ? Number(startedDuration) : undefined} timerStartedAt={timerStartedAt} startedSets={startedSets} startedRounds={startedRounds} coachWorkout={!id && coachWorkout.data?.status !== 'done' ? coachWorkout.data : undefined} />;
}

function Form({ typeKey, existing, startedDuration, timerStartedAt, startedSets, startedRounds, coachWorkout }: { typeKey: string; existing?: ReturnType<typeof useActivity>['data']; startedDuration?: number; timerStartedAt?: string; startedSets?: string; startedRounds?: string; coachWorkout?: CoachWorkout }) {
  const { t } = useT();
  /** Meal names are stored in English; only the label is translated. */
  const mealName = (name: string) => ((MEAL_NAMES as readonly string[]).includes(name) ? t(`a.form.meal.${name as (typeof MEAL_NAMES)[number]}`) : name);
  const type = getActivityType(typeKey)!;
  const has = (f: ActivityField) => type.fields.includes(f);
  const isSleep = typeKey === 'sleep';
  const instant = !type.requiresDuration && !has('sets'); // nutrition, hydration, habit
  const imported = !!existing && !isEditableSource(existing.source);

  const started = existing ? new Date(existing.startedAt) : null;
  const m0 = existing?.metrics ?? {};
  const storedPendingRun = useLiveActivity((state) => state.pendingRun);
  // Only the run that was just finished on the live screen pre-fills this form, never an older one.
  const pendingRun = !existing && tracksPhoneGps(typeKey) && timerStartedAt && storedPendingRun?.sessionStartedAt === Date.parse(timerStartedAt) ? storedPendingRun : null;
  const clearPendingRun = useLiveActivity((state) => state.clearPendingRun);
  // Finished on the live screen: the session-complete screen. It saves as recorded unless its time or distance is changed.
  const fromLive = !existing && !!timerStartedAt && !!startedDuration;
  const [fixing, setFixing] = useState(false);
  const [touchedRecording, setTouchedRecording] = useState(false);
  const markRecording = () => { if (fromLive) setTouchedRecording(true); };
  const [sheet, setSheet] = useState<SheetKey | null>(null);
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
    {
      const km = m0.distanceKm ?? pendingRun?.distanceKm ?? null;
      return km == null ? null : isSwim ? swimIn(km * 1000, units.swim) : distanceIn(km, units.distance);
    },
  );
  const distanceKm = distance === null ? null : isSwim ? parseSwim(distance, units.swim) / 1000 : parseDistance(distance, units.distance);
  const distanceUnitLabel = isSwim ? units.swim : units.distance;
  const distanceHint = !isSwim && ['running', 'walking', 'hiking', 'cycling'].includes(typeKey) ? hintForDistance(distance, units.distance, durationSec) : null;
  const [avgHeartRate, setAvgHeartRate] = useState<number | null>(m0.avgHeartRate ?? null);
  const [maxHeartRate, setMaxHeartRate] = useState<number | null>(m0.maxHeartRate ?? null);
  const [elevationGainM, setElevation] = useState<number | null>(m0.elevationGainM ?? pendingRun?.elevationGainM ?? null);
  const [avgPowerW, setPower] = useState<number | null>(m0.avgPowerW ?? null);
  const [rounds, setRounds] = useState<number | null>(m0.rounds ?? (Number(startedRounds) > 0 ? Number(startedRounds) : null));
  const [rpe, setRpe] = useState<number | null>(m0.rpe ?? null);
  const [sleepQuality, setSleepQuality] = useState<number | null>(m0.sleepQuality ?? null);
  const [steps, setSteps] = useState<number | null>(m0.steps ?? null);
  const waterTargetMl = useTrainingPreferences().data?.hydrationTargetResolvedMl ?? null;
  const [waterMl, setWaterMl] = useState<number | null>(m0.waterMl ?? (typeKey === 'hydration' ? 500 : null));
  const [label, setLabel] = useState(m0.label ?? (coachWorkout?.kind === 'hybrid' || coachWorkout?.kind === 'bjj' ? coachWorkout.name : ''));
  const [grade, setGrade] = useState<string>(m0.grade ?? '');
  // BJJ: rolls, gi or no-gi, technique of the day, competition (replaces the bare rounds count).
  const isBjj = typeKey === 'bjj';
  const [bjj, setBjj] = useState<BjjSession>(() => m0.bjj ?? { gi: 'gi', kind: 'class', rolls: [] });
  // Team and racket sports: how the match went (the result and score also decide each other).
  const [match, setMatch] = useState<MatchDetails>(() => m0.match ?? {});
  // WOD format, scaling and score. A coach's workout brings its format with it.
  const [wod, setWod] = useState<WodDraft>(() => m0.wod ?? (coachWorkout?.kind === 'hybrid' ? { format: coachFormat(coachWorkout.payload), blocks: coachBlocks(coachWorkout.payload) } : {}));
  const [notes, setNotes] = useState(existing?.notes ?? '');
  // Friends who trained too (new workouts and sports only).
  const canTag = !existing && type.isTraining;
  const [tagged, setTagged] = useState<string[]>([]);
  // An event photo, picked while the session is fresh and sent once it is saved.
  const canPhoto = !existing && canHavePhoto(typeKey);
  const [photo, setPhoto] = useState<PickedPhoto | null>(null);
  const [caption, setCaption] = useState('');
  const [photoState, setPhotoState] = useState<'idle' | 'sending' | 'done' | 'failed' | 'held'>('idle');
  const sendPhoto = useUploadActivityPhoto();
  const choosePhoto = async () => {
    setLocalError(null);
    try {
      const picked = await pickEventPhoto();
      if (picked) setPhoto(picked);
    } catch (error) {
      setLocalError(errorMessage(error));
    }
  };
  const attachPhoto = async (activityId: string) => {
    if (!photo) return;
    setPhotoState('sending');
    try {
      await sendPhoto.mutateAsync({ id: activityId, data: photo.base64, caption: caption.trim() || undefined });
      setPhotoState('done');
    } catch {
      setPhotoState('failed');
    }
  };
  const mileSplits = units.distance === 'mi';
  const [splits, setSplits] = useState((m0.splitsSecPerKm ?? pendingRun?.splitsSecPerKm)?.map((s) => formatClock(mileSplits ? s * KM_PER_MI : s)).join(', ') ?? '');
  const [sets, setSets] = useState<StrengthSet[]>(() => {
    if (existing?.sets) return existing.sets.filter((s) => !s.fromWod).map(({ exerciseKey, reps, weightKg, holdSec, effort, isWarmup, distanceM, calories, style, tempo, percent1rm, heightCm, complex }) => ({ exerciseKey, reps, weightKg, holdSec, effort, isWarmup, distanceM, calories, style, tempo, percent1rm, heightCm, complex }));
    if (coachWorkout?.kind === 'strength') return setsFromTemplate({ payload: coachWorkout.payload } as never);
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
  /** "Repeat last session": copy its duration, distance, effort, flags and sets, times stay as chosen. */
  const repeatLast = () => {
    if (!lastSession) return;
    setDurationSec(lastSession.durationSec || null);
    const km = lastSession.metrics.distanceKm;
    if (km) setDistance(isSwim ? swimIn(km * 1000, units.swim) : distanceIn(km, units.distance));
    if (lastSession.metrics.rpe) setRpe(lastSession.metrics.rpe);
    setIndoor(!!lastSession.indoor);
    setAssisted(!!lastSession.assisted);
    if (hasWodScore(typeKey)) {
      const again = repeatWod(lastSession.metrics as Parameters<typeof repeatWod>[0]);
      setLabel(again.label);
      setRounds(again.rounds);
      setWod(again.wod);
    }
    if (isBjj && lastSession.metrics.bjj) setBjj((b) => ({ ...b, gi: lastSession.metrics.bjj?.gi ?? b.gi, kind: lastSession.metrics.bjj?.kind === 'competition' ? b.kind : lastSession.metrics.bjj?.kind ?? b.kind }));
    if (lastSession.sets.length) setSets(lastSession.sets.filter((s) => !s.fromWod).map(({ exerciseKey, reps, weightKg, holdSec, isWarmup, distanceM, calories, style, tempo, percent1rm, heightCm, complex }) => ({ exerciseKey, reps, weightKg, holdSec, isWarmup, distanceM, calories, style, tempo, percent1rm, heightCm, complex })));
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
      if (!b || !w) return t('a.form.errSleepTimes');
      const wakeDay = when === 'yesterday' ? new Date(now.getTime() - 86_400_000) : when === 'custom' ? new Date(`${date}T12:00:00`) : now;
      if (Number.isNaN(wakeDay.getTime())) return t('a.form.errDate');
      const wakeAt = new Date(wakeDay.getFullYear(), wakeDay.getMonth(), wakeDay.getDate(), w.h, w.m);
      let minutes = w.h * 60 + w.m - (b.h * 60 + b.m);
      if (minutes <= 0) minutes += 1440;
      return { startedAt: new Date(wakeAt.getTime() - minutes * 60_000), duration: minutes * 60 };
    }
    const duration = durationSec ?? 0;
    if (when === 'now') return { startedAt: timerStartedAt ? new Date(timerStartedAt) : new Date(now.getTime() - duration * 1000 - (instant ? 0 : 60_000)), duration };
    const base = when === 'today' ? now : when === 'yesterday' ? new Date(now.getTime() - 86_400_000) : new Date(`${date}T12:00:00`);
    if (Number.isNaN(base.getTime())) return t('a.form.errDate');
    const start = parseTime(time);
    if (!start) return t('a.form.errTime');
    return { startedAt: new Date(base.getFullYear(), base.getMonth(), base.getDate(), start.h, start.m), duration };
  };

  // Friends picked as roll partners are tagged in the session too.
  const tagIds = [...new Set([...tagged, ...(canTag && isBjj ? partnerFriendIds(bjj) : [])])].slice(0, 10);

  const submit = async (forced = force) => {
    setLocalError(null);
    const resolved = resolve();
    if (typeof resolved === 'string') return setLocalError(resolved);
    const splitsParsed = has('splits') ? parseSplits(splits) : [];
    if (splitsParsed === null) return setLocalError(t('a.form.errSplits'));
    if (type.requiresDuration && resolved.duration <= 0) return setLocalError(t('a.form.errDuration'));
    if (has('sets') && sets.some((s) => !isSetFilled(s))) return setLocalError(t('a.form.errEmptySets'));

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
    if (isBjj) {
      const cleaned = cleanBjj(bjj);
      put('bjj', cleaned);
      put('rounds', cleaned.rolls?.length || rounds);
    } else if (has('rounds')) put('rounds', rounds);
    if (hasWodScore(typeKey)) {
      const score = wodFromDraft(wod);
      if (score) metrics.wod = score;
      // Clearing it on an edit has to say so: a form without a score keeps the stored one.
      else if (existing?.metrics?.wod) metrics.wod = null;
    }
    if (hasMatch(typeKey)) {
      const cleaned = matchFromDraft(match);
      if (cleaned) metrics.match = cleaned;
      // Clearing it on an edit has to say so: a form without a match keeps the stored one.
      else if (existing?.metrics?.match) metrics.match = null;
    }
    if (has('splits') && splitsParsed.length && !touchedRecording) put('splitsSecPerKm', mileSplits ? splitsParsed.map((x) => Math.round(x / KM_PER_MI)) : splitsParsed);
    if (has('sets') && sets.length) put('sets', sets.filter(isSetFilled).map((s) => ({ ...s, distanceM: s.distanceM ?? null, calories: s.calories ?? null, style: s.style ?? null, tempo: s.tempo ?? null, percent1rm: s.percent1rm ?? null, heightCm: s.heightCm ?? null, complex: s.complex ?? null })));
    if (has('sleepQuality')) put('sleepQuality', sleepQuality);
    if (has('water')) put('waterMl', waterMl);
    if (has('steps')) put('steps', steps);
    if (has('meals') && meals.length) put('meals', meals.filter((x) => x.name.trim()));
    if (has('label')) put('label', label.trim());
    if (has('grade')) put('grade', grade.trim());
    // Measured by the device that recorded the session; the form has no field for it, so an edit keeps it.
    put('caloriesKcal', m0.caloriesKcal);

    const body: Record<string, unknown> = existing
      ? imported
        ? { notes: notes.trim() || null }
        : { startedAt: resolved.startedAt.toISOString(), durationSec: Math.round(resolved.duration), utcOffsetMinutes: -resolved.startedAt.getTimezoneOffset(), metrics, notes: notes.trim() || null }
      : { typeKey, startedAt: resolved.startedAt.toISOString(), durationSec: Math.round(resolved.duration), utcOffsetMinutes: -resolved.startedAt.getTimezoneOffset(), metrics, notes: notes.trim() || null, force: forced, indoor, assisted };
    if (pendingRun?.route && !touchedRecording) {
      body.route = pendingRun.route;
      if (pendingRun.gps) body.gps = pendingRun.gps;
    }
    if (fromLive && !touchedRecording) body.live = true;
    if (pendingRun?.savedRouteId) body.savedRouteId = pendingRun.savedRouteId;
    if (canTag && tagIds.length > 0) body.tagUserIds = tagIds;
    if (coachWorkout && !existing) body.coachWorkoutId = coachWorkout.id;
    if (existing && !imported) Object.assign(body, { indoor, assisted });

    try {
      const saved = await mutation.mutateAsync(body);
      setResult(saved);
      if (pendingRun) clearPendingRun();
      // Held sessions take a photo only once they are reviewed (the API refuses it before).
      if (photo && !existing) {
        if (saved.activity.status === 'accepted') void attachPhoto(saved.activity.id);
        else setPhotoState('held');
      }
    } catch (error) {
      // Offline: keep it on the device and send it later, a new log, or an edit (A13).
      if (error instanceof ApiError && error.isNetwork) {
        if (existing) await enqueue({ kind: 'edit', method: 'PATCH', path: `/activities/${existing.id}`, label: t('a.form.queuedEdit', { name: type.name }), body });
        else await addToOutbox(body);
        if (pendingRun) clearPendingRun();
        setQueued(true);
      }
    }
  };

  // ───────────── result ─────────────
  if (queued) {
    return (
      <Screen key="queued" title={type.name} back="close">
        <Card accent={colors.warning}>
          <Row><Icon name="link" color={colors.warning} /><View style={{ flex: 1 }}><T variant="heading">{t('a.form.savedDevice')}</T><T variant="small">{existing ? t('a.form.offlineEdit') : t('a.form.offlineNew')}</T></View></Row>
        </Card>
        {photo ? <View style={{ marginTop: space.md }}><Notice>{t('a.form.photoLater')}</Notice></View> : null}
        <Button label={t('a.common.done')} onPress={() => router.dismissAll()} style={{ marginTop: space.lg }} />
      </Screen>
    );
  }
  if (result) {
    const gained = result.progress.xp.gained;
    const warnings = result.validation.issues.filter((i) => i.severity === 'warning');
    const noted = result.progress.events.filter((e) => ['quest_completed', 'personal_record', 'collective_quest_completed', 'challenge_completed', 'quest_reward_revoked', 'challenge_reward_revoked'].includes(e.type));
    const icon = (type: string) => (type === 'personal_record' ? 'bolt' : type === 'quest_reward_revoked' || type === 'challenge_reward_revoked' ? 'info' : type === 'challenge_completed' ? 'flag' : 'scroll');
    const line = (e: (typeof noted)[number]) => {
      const title = String(e.payload.title);
      switch (e.type) {
        case 'personal_record': return t('a.form.pr', { label: String(e.payload.label) });
        case 'quest_reward_revoked': return t('a.form.questReopened', { title });
        case 'challenge_completed': return t('a.form.challengeDone', { title });
        case 'challenge_reward_revoked': return t('a.form.challengeReopened', { title });
        default: return t('a.form.questDone', { title });
      }
    };
    // A finished challenge is shared from its own screen, where its card is; the sheet opens there on its own.
    const shareChallenge = (challengeId: string) => { router.dismissAll(); router.push({ pathname: '/challenges/[id]', params: { id: challengeId, share: '1' } }); };
    // A new training session gets its recap: the share card, played in. Held sessions wait for review first.
    const recap = !existing && type.isTraining && result.activity.status === 'accepted';
    const along = noted.length > 0 ? (
      <Section title={t('a.form.along')} style={{ marginBottom: space.md }}>
        {noted.map((e, i) => (
          <Row key={i} style={{ paddingVertical: space.xs }}>
            <Icon name={icon(e.type)} size={18} color={e.type.endsWith('_revoked') ? colors.textMuted : colors.gold} />
            <T variant="body" style={{ flex: 1 }}>{line(e)}</T>
            {e.type === 'challenge_completed' && canShareImages && typeof e.payload.challengeId === 'string' ? (
              <Button label="Share" icon="share" variant="secondary" small onPress={() => shareChallenge(String(e.payload.challengeId))} />
            ) : null}
          </Row>
        ))}
      </Section>
    ) : null;
    const done = () => {
      router.dismissAll();
      // A new session that earned XP and was not held is a good moment to ask for a rating (rarely; see services/review).
      if (!existing && gained > 0 && result.validation.status !== 'flagged') void noteGoodMoment().then(() => askForReviewAfter('session_logged'));
    };
    return (
      // Its own key: a fresh screen starts at the top, not where the form was scrolled to.
      // Done stays pinned: the recap card is tall, and the way out should never be below the fold.
      <Screen
        key="result"
        title={existing ? t('a.form.saved') : t('a.form.logged')}
        back="close"
        footer={(
          <Row gap={space.sm}>
            {!existing ? <Button label={t('a.form.logAnother')} variant="secondary" onPress={() => router.replace('/log')} style={{ flex: 1 }} /> : null}
            <Button label={t('a.common.done')} onPress={done} style={{ flex: 1 }} />
          </Row>
        )}
      >
        {result.coachWorkoutDone ? <View style={{ marginBottom: space.md }}><Notice title="Sent to your coach">Your coach can now see how this workout went.</Notice></View> : null}
        {/* Held first: it changes what the numbers below mean. */}
        {result.validation.status === 'flagged' ? (
          <View style={{ marginBottom: space.md }}><Notice tone="warning" title={t('a.form.heldTitle')}>{t('a.form.heldBody')}</Notice></View>
        ) : null}
        {recap ? (
          <>
            {/* The payoff first (XP, level, power, what was unlocked), then the card to keep or share. */}
            <LogReward progress={result.progress} explanation={result.xpExplanation} day={result.xpDay} training />
            {along}
            <SessionRecap activityId={result.activity.id} photoDone={photoState === 'done'} shareable={photoState !== 'sending'} />
            <BaselineNudge />
          </>
        ) : (
          <>
            <Card accent={colors.gold} style={{ alignItems: 'center', paddingVertical: space.xl, marginBottom: space.md }}>
              <Icon name={activityIcon(typeKey)} size={36} color={colors.gold} />
              <T variant="heading" style={{ marginTop: space.sm }}>{type.name}</T>
              <LogReward progress={result.progress} explanation={result.validation.status === 'flagged' ? undefined : result.xpExplanation} day={result.xpDay} training={type.isTraining} framed={false} />
            </Card>
            {along}
          </>
        )}
        {/* The reason for the XP (or for none) is in the reward panel; this covers an older API that sends none. */}
        {!result.xpExplanation && gained === 0 && type.xpPerMinute > 0 && !existing ? (
          <Notice title={t('a.form.noXpTitle')}>{t('a.form.noXpBody')}</Notice>
        ) : null}
        {photo && photoState !== 'idle' ? (
          <Card style={{ marginTop: space.md }}>
            <Row>
              <Image source={{ uri: photo.uri }} style={{ width: 48, height: 60, borderRadius: radius.sm }} accessibilityIgnoresInvertColors />
              <T variant="small" style={{ flex: 1 }}>
                {photoState === 'sending' ? t('a.form.photoSending') : photoState === 'done' ? t('a.form.photoAdded') : photoState === 'held' ? t('a.form.photoHeld') : t('a.form.photoFailed')}
              </T>
              {photoState === 'failed' ? <Button label={t('a.form.retry')} small variant="secondary" onPress={() => void attachPhoto(result.activity.id)} /> : null}
              {photoState === 'done' ? <Icon name="check" color={colors.success} /> : null}
            </Row>
          </Card>
        ) : null}
        {warnings.map((w) => <View key={w.code} style={{ marginTop: space.sm }}><Notice tone="warning">{w.message}</Notice></View>)}
        {!existing && tagIds.length > 0 ? (
          <View style={{ marginTop: space.sm }}>
            <Notice tone="success" title={tagIds.length === 1 ? 'Friend tagged' : `${tagIds.length} friends tagged`}>
              They can add this session to their own log and edit it there.
            </Notice>
          </View>
        ) : null}
        {/* Training shares from its recap above. A meal is only worth sharing with its photo. */}
        {!existing && !recap && canShareImages && result.activity.status === 'accepted' && photoState === 'done' ? (
          <Button
            label={t('a.act.share')}
            icon="share"
            variant="secondary"
            onPress={() => { const id = result.activity.id; router.dismissAll(); router.push({ pathname: '/activities/[id]', params: { id, share: '1' } }); }}
            style={{ marginTop: space.sm }}
          />
        ) : null}
      </Screen>
    );
  }

  // ───────────── form ─────────────
  const whenOptions: { value: When; label: string }[] = isSleep
    ? [{ value: 'today', label: t('a.form.lastNight') }, { value: 'yesterday', label: t('a.form.nightBefore') }, { value: 'custom', label: t('a.form.anotherNight') }]
    : [{ value: 'now', label: instant ? t('a.form.now') : t('a.form.justFinished') }, { value: 'today', label: t('a.form.earlierToday') }, { value: 'yesterday', label: t('a.common.yesterday') }, { value: 'custom', label: t('a.form.anotherDay') }];

  // The header line: when it happened, and how it was recorded.
  const at = existing ? new Date(existing.startedAt) : timerStartedAt ? new Date(timerStartedAt) : null;
  const day = (d: Date) => d.toLocaleDateString(dateLocale(), { weekday: 'short', day: 'numeric', month: 'short' });
  const hour = (d: Date) => d.toLocaleTimeString(dateLocale(), { hour: '2-digit', minute: '2-digit' });
  const kicker = fromLive && at
    ? sessionKicker([pendingRun?.route ? `${tr('Outdoor')} · GPS` : tr('Timed live'), day(at), hour(at)])
    : existing && at
      ? sessionKicker([sourceLabel[existing.source] ?? existing.source, day(at), hour(at)])
      : sessionKicker([whenOptions.find((o) => o.value === when)?.label, when === 'custom' ? date : null, when !== 'now' && !isSleep ? time : null]);
  const pill = fromLive
    ? { label: tr(touchedRecording ? 'CHANGED' : 'COMPLETE'), tone: touchedRecording ? colors.lume : colors.success }
    : { label: tr(imported ? 'IMPORTED' : existing ? 'EDITING' : 'BY HAND'), tone: colors.lume };
  const closeLive = () => dialog.alert(tr('Discard this session?'), tr('It has not been saved. Close it without saving, or keep it to save.'), [
    { text: tr('Keep it'), style: 'cancel' },
    { text: tr('Discard'), style: 'destructive', onPress: () => { if (pendingRun) clearPendingRun(); router.canGoBack() ? router.back() : router.replace('/'); } },
  ]);

  // Numbers are tiles of the session grid; tapping one (by hand, or after "Fix something") changes it.
  const editable = !imported && (!fromLive || fixing);
  const timed = !isSleep && !instant && has('duration');
  const sleepMinutes = (() => {
    const b = parseTime(bed);
    const w = parseTime(wake);
    if (!b || !w) return null;
    const minutes = w.h * 60 + w.m - (b.h * 60 + b.m);
    return minutes <= 0 ? minutes + 1440 : minutes;
  })();
  const tileKeys = [has('elevation') ? 'elevation' : null, has('heartRate') ? 'heartRate' : null, has('heartRate') ? 'maxHeartRate' : null, has('power') ? 'power' : null, has('rounds') && !isBjj ? 'rounds' : null, has('steps') ? 'steps' : null].filter((k): k is string => !!k);
  const volumeKg = sets.reduce((sum, set) => sum + (isWorkingSet(set) ? (set.reps ?? 0) * (set.weightKg ?? 0) : 0), 0);
  const grid = (instant && !has('steps')) || isSleep ? [] : sessionMetrics(
    { typeKey, durationSec, distanceKm: has('distance') ? distanceKm : null, elevationGainM, avgHeartRate, maxHeartRate, avgPowerW, energyKcal: m0.caloriesKcal, rounds: isBjj ? null : rounds, steps, setCount: sets.filter(isSetFilled).length || null, volumeKg: volumeKg || null },
    units,
    { distanceSport: has('distance'), always: editable ? tileKeys : [] },
  ).map((item) => (editable && SHEET_KEYS.includes(item.key as SheetKey) ? { ...item, onPress: () => setSheet(item.key as SheetKey) } : item));
  const sheetTitle: Record<SheetKey, string> = {
    distance: t('a.form.distance'), elevation: t('a.form.elevation'), heartRate: t('a.form.avgHr'), maxHeartRate: t('a.form.maxHr'), power: t('a.form.power20'), rounds: t('a.form.rounds'), steps: t('a.form.steps'),
  };
  const recordedSplits = fromLive && !touchedRecording ? pendingRun?.splitsSecPerKm ?? null : null;
  const ringValue = timed ? (durationSec ? formatClock(durationSec) : '0:00') : isSleep ? (sleepMinutes ? `${Math.floor(sleepMinutes / 60)}:${String(sleepMinutes % 60).padStart(2, '0')}` : '0:00') : null;
  const ringLabel = fromLive ? tr('ACTIVE TIME') : isSleep ? tr('ASLEEP') : tr('DURATION');
  const ringSub = fromLive ? tr(touchedRecording ? 'Changed by hand' : 'Recorded on this phone') : editable && timed ? tr('Tap the time to change it') : null;

  return (
    <SessionPage
      header={{ typeKey, title: tr(type.name), kicker, pill, onLeading: fromLive ? closeLive : undefined, leadingLabel: fromLive ? tr('Close without saving') : undefined }}
      footer={
        <View>
          {localError ? <View style={{ marginBottom: space.sm }}><Notice tone="danger">{localError}</Notice></View> : null}
          <Button label={fromLive ? tr('Save session') : existing ? t('a.form.saveChanges') : t('a.form.logIt')} icon={fromLive ? 'check' : undefined} onPress={() => void submit()} loading={mutation.isPending} />
        </View>
      }>
      {imported ? <Notice title={t('a.form.importedTitle')}>{t('a.form.importedBody', { source: sourceAppName(existing?.sourceApp) ?? t('a.form.yourHealthApp') })}</Notice> : null}
      {mutation.error && !duplicate && !(mutation.error instanceof ApiError && mutation.error.isNetwork && !existing) ? (
        <Notice tone="danger" title={errorMessage(mutation.error)}>
          {apiError?.issues.length ? <View>{apiError.issues.map((i, k) => <T key={k} variant="small" color={colors.text}>• {i.message}</T>)}</View> : t('a.common.nothingSaved')}
        </Notice>
      ) : null}
      {duplicate ? (
        <Notice tone="warning" title={t('a.form.dupTitle')}>
          <View>
            <T variant="small" color={colors.text}>{t('a.form.dupBody')}</T>
            <Button label={t('a.form.dupForce')} variant="secondary" small onPress={() => { setForce(true); void submit(true); }} style={{ marginTop: space.sm, alignSelf: 'flex-start' }} />
          </View>
        </Notice>
      ) : null}

      {coachWorkout ? (
        <View>
          <T variant="label" style={{ marginBottom: space.sm }}>{`From your coach: ${coachWorkout.name}`}</T>
          {coachWorkout.kind === 'strength' ? (coachWorkout.note ? <Notice>{`“${coachWorkout.note}”`}</Notice> : null) : <WorkoutView workout={coachWorkout} />}
          <T variant="tiny" style={{ marginTop: space.xs }}>Your coach will see this session.</T>
        </View>
      ) : null}

      {/* When: a new entry typed by hand picks its day; a recorded one already knows. */}
      {!imported && !fromLive ? (
        <SessionSection label={t('a.form.when')} style={{ marginTop: 0 }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginBottom: space.md }}>
            {whenOptions.map((o) => <Chip key={o.value} label={o.label} selected={when === o.value} onPress={() => setWhen(o.value)} />)}
          </View>
          {when === 'custom' ? <DateField label={t('a.form.date')} value={date} onChange={setDate} /> : null}
          {!existing && when === 'custom' ? <XpWindowNote date={date} /> : null}
          {!isSleep && when !== 'now' ? <TimeField label={instant ? t('a.form.time') : t('a.form.startTime')} value={time} onChange={setTime} /> : null}
          {isSleep ? (
            <Row align="flex-start">
              <View style={{ flex: 1 }}><TimeField label={t('a.form.fellAsleep')} value={bed} onChange={setBed} /></View>
              <View style={{ flex: 1 }}><TimeField label={t('a.form.wokeUp')} value={wake} onChange={setWake} /></View>
            </Row>
          ) : null}
          {lastSession ? (
            <Button label={t('a.form.repeat', { date: lastSession.localDate })} icon="refresh" variant="secondary" small onPress={repeatLast} style={{ alignSelf: 'flex-start' }} />
          ) : null}
        </SessionSection>
      ) : null}

      {/* The ring: the session's time, the same one the live screen counted. */}
      {ringValue ? (
        editable && timed ? (
          <DurationField
            label={fromLive ? tr('Active time') : tr('How long it lasted')}
            seconds={durationSec}
            onChange={(v) => { setDurationSec(v); markRecording(); }}
            showSeconds={!!type.preciseDuration || fromLive}
            error={apiError?.issueFor('durationSec')}
            trigger={(open) => <SummaryRing label={ringLabel} value={ringValue} sub={ringSub} subTone={colors.textMuted} tone={fromLive && !touchedRecording ? colors.success : colors.gold} onPressValue={open} />}
          />
        ) : (
          <SummaryRing label={ringLabel} value={ringValue} sub={ringSub} subTone={fromLive && !touchedRecording ? colors.success : colors.textMuted} tone={fromLive && !touchedRecording ? colors.success : colors.gold} />
        )
      ) : null}

      {grid.length ? <MetricGrid items={grid} /> : null}
      {editable && grid.some((item) => item.onPress) ? <T variant="tiny" color={colors.textMuted} center>{tr('Tap a number to change it.')}</T> : null}
      {!imported && distanceHint ? (
        <Notice tone="warning" title={t('a.form.checkUnit')}>
          <View>
            <T variant="small" color={colors.text}>{distanceHint.message}</T>
            <T variant="tiny" style={{ marginTop: space.xs }}>{t('a.form.unitNote', { unit: units.distance })}</T>
          </View>
        </Notice>
      ) : null}

      {fromLive && tracksPhoneGps(typeKey) ? <RouteTraceCard route={touchedRecording ? null : pendingRun?.route ?? null} distanceKm={distanceKm ?? 0} units={units} finished /> : null}
      {recordedSplits?.length ? <SplitsCard splitsSecPerKm={recordedSplits} units={units} /> : null}
      {fromLive && touchedRecording ? <T variant="tiny" color={colors.textMuted} center>{tr('You changed the recorded time or distance, so this is saved as logged by hand, without its GPS route.')}</T> : null}

      {!imported ? (
        <>
          {has('sets') ? (
            <SessionSection label={tr('Sets')}>
              {!existing ? <TemplateBar typeKey={typeKey} sets={sets} onApply={setSets} /> : null}
              <SetsEditor sets={sets} onChange={setSets} bodyweightOnly={typeKey === 'bodyweight_training'} />
            </SessionSection>
          ) : null}
          {has('grade') ? <Field label={t('a.form.grade')} value={grade} onChangeText={setGrade} maxLength={12} placeholder="V4, 6b+" /> : null}
          {has('label') ? (
            <View>
              <Field label={typeKey === 'habit' ? t('a.form.habit') : typeKey === 'recovery' ? t('a.form.whatKind') : typeKey === 'other_sport' ? t('a.form.sport') : t('a.form.labelOptional')} value={label} onChangeText={setLabel} maxLength={80} error={apiError?.issueFor('label')} hint={hasWodScore(typeKey) ? t('a.wod.nameHint') : undefined} />
              {typeKey === 'recovery' ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: -space.sm }}>
                  {RECOVERY_KINDS.map((k) => { const name = t(`a.form.rec.${k}`); return <Chip key={k} label={name} selected={label === name} onPress={() => setLabel(name)} />; })}
                </View>
              ) : null}
            </View>
          ) : null}
          {hasWodScore(typeKey) && !imported ? <WodFields value={wod} onChange={setWod} onBenchmark={setLabel} /> : null}
          {isBjj ? <BjjEditor value={bjj} onChange={setBjj} /> : null}
          {hasMatch(typeKey) && !imported ? <MatchFields typeKey={typeKey} value={match} onChange={setMatch} /> : null}
          {editable && INDOOR_TYPES.has(typeKey) && !(fromLive && pendingRun?.route) ? (
            <Toggle label={typeKey === 'swimming' ? t('a.form.pool') : typeKey === 'cycling' ? t('a.form.indoorTrainer') : t('a.form.indoorMachine')} description={typeKey === 'cycling' ? t('a.form.trainerNote') : undefined} value={indoor} onChange={setIndoor} />
          ) : null}
          {editable && ASSISTED_TYPES.has(typeKey) ? <Toggle label={t('a.form.assisted')} description={t('a.form.assistedNote')} value={assisted} onChange={setAssisted} /> : null}

          {has('sleepQuality') ? (
            <SessionSection label={t('a.form.sleepQuality')}>
              <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>{[1, 2, 3, 4, 5].map((q) => <Chip key={q} label={t(`a.form.q${q as 1 | 2 | 3 | 4 | 5}`)} selected={sleepQuality === q} onPress={() => setSleepQuality(sleepQuality === q ? null : q)} />)}</Row>
            </SessionSection>
          ) : null}

          {has('meals') ? (
            <SessionSection label={t('a.form.meals')}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                {MEAL_NAMES.map((name) => {
                  const on = meals.some((x) => x.name === name);
                  return <Chip key={name} label={mealName(name)} selected={on} onPress={() => setMeals(on ? meals.filter((x) => x.name !== name) : [...meals, { name, items: [] }])} />;
                })}
              </View>
              {meals.map((meal, index) => (
                <View key={meal.name} style={{ marginTop: space.md }}>
                  <Field
                    label={t('a.form.mealItems', { meal: mealName(meal.name) })}
                    value={(meal.items ?? []).map((i) => i.name).join(', ')}
                    onChangeText={(text) => setMeals(meals.map((x, i) => (i === index ? { ...x, items: text.split(',').map((s) => ({ name: s.trimStart() })).filter((it, k, all) => it.name || k === all.length - 1) } : x)))}
                    placeholder={t('a.form.mealPlaceholder')}
                    style={{ marginBottom: -space.sm }}
                  />
                </View>
              ))}
              <T variant="tiny" style={{ marginTop: space.sm }}>{t('a.form.mealNote')}</T>
            </SessionSection>
          ) : null}

          {has('water') ? (
            <SessionSection label={`Water${typeKey === 'nutrition' ? ' (optional)' : ''}`}>
              <Row gap={space.sm} style={{ flexWrap: 'wrap', marginBottom: space.sm }}>
                {WATER_STEPS.map((ml) => <Chip key={ml} label={`${ml} ml`} icon="drop" selected={waterMl === ml} onPress={() => setWaterMl(waterMl === ml && typeKey === 'nutrition' ? null : ml)} />)}
              </Row>
              <NumberField label={t('a.form.amount')} unit="ml" value={waterMl} onChange={setWaterMl} decimals={false} error={apiError?.issueFor('waterMl')} />
              {waterTargetMl ? <T variant="tiny" style={{ marginTop: space.sm }}>{t('a.form.waterTarget', { ml: waterTargetMl })}</T> : null}
            </SessionSection>
          ) : null}

          {has('rpe') ? (
            <SessionSection label={fromLive ? tr('How did it feel?') : t('a.form.effort')}>
              <Row gap={space.xs} style={{ flexWrap: 'wrap' }}>
                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((v) => <Chip key={v} label={String(v)} selected={rpe === v} onPress={() => setRpe(rpe === v ? null : v)} />)}
              </Row>
              <T variant="tiny" style={{ marginTop: space.xs }}>{t('a.form.effortScale')}</T>
            </SessionSection>
          ) : null}
        </>
      ) : null}

      {canPhoto ? (
        <SessionSection label={t('a.form.photo')}>
          {photo ? (
            <Row align="flex-start" gap={space.md}>
              <Image source={{ uri: photo.uri }} style={{ width: 96, height: 120, borderRadius: radius.md, backgroundColor: colors.surfaceRaised }} accessibilityIgnoresInvertColors />
              <View style={{ flex: 1 }}>
                <Field label={t('a.form.caption')} value={caption} onChangeText={setCaption} maxLength={160} placeholder={trMaybe('Optional')} />
                <Row gap={space.sm} style={{ marginTop: -space.sm }}>
                  <Chip label={t('a.act.changePhoto')} icon="edit" onPress={() => void choosePhoto()} />
                  <Chip label={t('a.act.removePhoto')} icon="trash" onPress={() => { setPhoto(null); setCaption(''); }} />
                </Row>
              </View>
            </Row>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('a.act.addPhoto')}
              onPress={() => void choosePhoto()}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.md, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.lineStrong, backgroundColor: colors.surface, opacity: pressed ? 0.7 : 1 })}
            >
              <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.goldSoft, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="plus" color={colors.gold} />
              </View>
              <View style={{ flex: 1 }}>
                <T variant="bodyStrong">{t('a.act.addPhoto')}</T>
                <T variant="tiny">{t('a.form.photoHint')}</T>
              </View>
            </Pressable>
          )}
        </SessionSection>
      ) : null}

      {/* A recorded session shows its notes and friends straight away; a quick log tucks them away. */}
      {fromLive || more || imported ? (
        <View style={{ marginTop: space.md }}>
          {!imported && !fromLive && has('splits') ? <Field label={mileSplits ? t('a.form.mileSplits') : t('a.form.kmSplits')} value={splits} onChangeText={setSplits} placeholder={trMaybe('5:10, 5:05, 5:12')} hint={t('a.form.splitsHint')} error={apiError?.issueFor('splitsSecPerKm')} /> : null}
          {canTag ? <TagFriendsPicker selected={tagged} onChange={setTagged} /> : null}
          <Field label={t('a.form.notes')} value={notes} onChangeText={setNotes} multiline maxLength={2000} style={{ minHeight: 88, paddingTop: space.md, textAlignVertical: 'top' }} />
        </View>
      ) : (
        <Button label={t('a.form.more')} variant="ghost" icon="chevronDown" small onPress={() => setMore(true)} style={{ alignSelf: 'flex-start' }} />
      )}
      {fromLive && !fixing ? (
        <Button label={tr('Fix something')} variant="ghost" icon="edit" small onPress={() => setFixing(true)} style={{ alignSelf: 'center' }} />
      ) : null}

      <ValueSheet visible={sheet !== null} title={sheet ? sheetTitle[sheet] : ''} onClose={() => setSheet(null)}>
        {sheet === 'distance' ? <NumberField label={t('a.form.distance')} unit={distanceUnitLabel} value={distance} onChange={(v) => { setDistance(v); markRecording(); }} error={apiError?.issueFor('distanceKm')} hint={pace ? t('a.form.pace', { pace }) : undefined} /> : null}
        {sheet === 'elevation' ? <NumberField label={t('a.form.elevation')} unit="m" value={elevationGainM} onChange={(v) => { setElevation(v); markRecording(); }} decimals={false} /> : null}
        {sheet === 'heartRate' ? <NumberField label={t('a.form.avgHr')} unit="bpm" value={avgHeartRate} onChange={setAvgHeartRate} decimals={false} error={apiError?.issueFor('avgHeartRate')} /> : null}
        {sheet === 'maxHeartRate' ? <NumberField label={t('a.form.maxHr')} unit="bpm" value={maxHeartRate} onChange={setMaxHeartRate} decimals={false} error={apiError?.issueFor('maxHeartRate')} /> : null}
        {sheet === 'power' ? <NumberField label={t('a.form.power20')} unit="W" value={avgPowerW} onChange={setPower} decimals={false} hint={t('a.form.powerHint')} /> : null}
        {sheet === 'rounds' ? <NumberField label={t('a.form.rounds')} value={rounds} onChange={setRounds} decimals={false} /> : null}
        {sheet === 'steps' ? <NumberField label={t('a.form.steps')} value={steps} onChange={setSteps} decimals={false} error={apiError?.issueFor('steps')} hint={t('a.form.stepsHint')} /> : null}
      </ValueSheet>
    </SessionPage>
  );
}

/** The log form's format for a coach's hybrid workout; "rounds" is rounds for time. */
function coachFormat(payload: unknown): WodDraft['format'] {
  const format = (payload as { format?: string } | null)?.format;
  return format === 'amrap' || format === 'emom' ? format : 'for_time';
}

/** A coach's "rounds" workout writes one round: repeat it, so every round is logged. */
function coachBlocks(payload: unknown): WodDraft['blocks'] {
  const { format, rounds, blocks } = (payload ?? {}) as { format?: string; rounds?: number; blocks?: NonNullable<WodDraft['blocks']> };
  return blocks && format === 'rounds' && rounds ? Array.from({ length: rounds }, () => blocks).flat().slice(0, WOD_LIMITS.blocksMax) : blocks;
}

type SheetKey = 'distance' | 'elevation' | 'heartRate' | 'maxHeartRate' | 'power' | 'rounds' | 'steps';
const SHEET_KEYS: readonly SheetKey[] = ['distance', 'elevation', 'heartRate', 'maxHeartRate', 'power', 'rounds', 'steps'];

/** D09: say up front whether a backdated entry still earns XP. */
function XpWindowNote({ date }: { date: string }) {
  const { t } = useT();
  const d = new Date(`${date}T12:00:00`);
  if (Number.isNaN(d.getTime())) return null;
  const daysAgo = Math.floor((Date.now() - d.getTime()) / 86_400_000);
  if (daysAgo < 0) return null;
  const left = XP_WINDOW_DAYS - daysAgo;
  return (
    <T variant="tiny" style={{ marginTop: -space.sm, marginBottom: space.md }}>
      {left > 0 ? t('a.form.xpLeft', { count: left }) : t('a.form.xpGone')}
    </T>
  );
}
