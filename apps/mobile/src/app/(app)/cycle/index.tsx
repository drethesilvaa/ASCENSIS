import { addDays, CYCLE_FLOWS, CYCLE_SYMPTOMS, periods, weekStart, type CycleFlow, type CycleMood, type CycleSymptom } from '@ascensis/engine';
import { Redirect, router } from 'expo-router';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, FadeInLeft, FadeInRight, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Image, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import {
  useCycleDays,
  useCycleSettings,
  useCycleSummary,
  useDeleteCycleDay,
  useLogCyclePeriod,
  useSaveCycleDay,
  useUpdateCycleSettings,
  type CycleDay,
  type CycleSummary,
} from '@/api/cycle';
import { errorMessage } from '@/api/client';
import { Blossom, cyclePalette as P, CycleHero, Heart } from '@/components/cycle/Blossom';
import { removed, saved, tick } from '@/lib/cycleHaptics';
import { CycleGuide } from '@/components/cycle/CycleGuide';
import { AgendaAddBar, DayAgenda, nowTime, type Draft } from '@/components/cycle/DayAgenda';
import { MOOD_STICKERS, MoodPicker } from '@/components/cycle/MoodPicker';
import { CheckInCard, cycleUsable, GapNoteCard, useCycleBlocked, useCycleReminderSync, useEarlierPeriodsPrompt } from '@/components/cycle/CycleCards';
import { Async, Button, Card, Chip, DateField, EmptyState, Field, Icon, IconButton, Notice, Row, Screen, Segmented, T } from '@/components/ui';
import { formatDate, formatMonth } from '@/lib/format';
import { getLocale, useT } from '@/lib/i18n';
import { colors, radius, space } from '@/theme';

const monthOf = (day: string) => day.slice(0, 7);
function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return d.toISOString().slice(0, 7);
}

/** Monday-first weeks covering the month. */
function monthGrid(month: string): string[] {
  const start = weekStart(`${month}-01`);
  const days = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  // Drop a last week that lies wholly in the next month.
  return days.slice(35).every((d) => monthOf(d) !== month) ? days.slice(0, 35) : days;
}

/**
 * Cycle calendar (docs/plan/cycle-tracking.md, phase 2): period days, logged
 * symptoms and the estimated window (dashed, labelled "estimate"), a quick log
 * for any day up to today, and the feature's settings. Owner-only data, never
 * cached on disk.
 */
export default function CycleScreen() {
  const settings = useCycleSettings();
  const blocked = useCycleBlocked();
  const { t } = useT();
  const s = settings.data;
  const [guide, setGuide] = useState(false);
  if (blocked) return <Redirect href="/" />;
  // Data kept but consent outdated: the consent screen again (the history is still there).
  if (s?.enabled && s.consent.status === 'outdated') return <Redirect href="/cycle/consent" />;
  return (
    <Screen
      title={t('c.screen.title')}
      back
      right={
        <Row gap={space.xs}>
          <IconButton name="help" label={t('c.help.label')} onPress={() => setGuide(true)} />
          {s?.enabled ? <IconButton name="gear" label={t('c.settingsLabel')} onPress={() => router.push('/cycle/settings')} /> : null}
        </Row>
      }
    >
      <CycleGuide open={guide} onClose={() => setGuide(false)} />
      <Async query={settings}>
        {(current) =>
          current.enabled ? (
            <CycleBody />
          ) : (
            <EmptyState icon="leaf" title={t('c.prefs.toggle')} body={t('c.prefs.detail')} action={t('c.consent.accept')} onAction={() => router.push('/cycle/consent')} />
          )
        }
      </Async>
    </Screen>
  );
}

function CycleBody() {
  const settings = useCycleSettings();
  const usable = cycleUsable(settings.data);
  const summary = useCycleSummary(usable);
  useCycleReminderSync(settings.data, summary.data);
  return (
    <Async query={summary}>
      {(sum) => <CycleContent summary={sum} fetchedAt={summary.dataUpdatedAt} />}
    </Async>
  );
}

/** The one line that matters most, in the banner: the current period, the next estimate, or what unlocks it. */
const minutesOf = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

function statusLine(summary: CycleSummary, t: ReturnType<typeof useT>['t']): string {
  const est = summary.estimate;
  if (summary.currentPeriod) return t('c.current', { date: formatDate(summary.currentPeriod.start, false) });
  if (est === null) return t('c.estimate.off');
  if (est.confidence === 'none' || !est.windowStart || !est.windowEnd) return t('c.estimate.none');
  if (summary.overdueDays) return t('c.hero.late', { date: formatDate(est.windowEnd, false) });
  return t('c.hero.next', { start: formatDate(est.windowStart, false), end: formatDate(est.windowEnd, false) });
}

/**
 * One screen, one job: see the month and log a day. The banner answers "what's next";
 * the check-in shows only on a hard day; details and the pattern fold away; settings
 * live behind the gear.
 */
function CycleContent({ summary, fetchedAt }: { summary: CycleSummary; fetchedAt: number }) {
  const { t } = useT();
  const settings = useCycleSettings();
  const update = useUpdateCycleSettings();
  const [month, setMonth] = useState(monthOf(summary.today));
  // Which way the month moved, so the new one slides in from that side.
  const [direction, setDirection] = useState<1 | -1>(1);
  const reduceMotion = useReducedMotion();
  const drag = useSharedValue(0);
  const earlier = useEarlierPeriodsPrompt();
  // The summary's local time is from when it was fetched; keep its gap to the phone's clock then and apply it to the live one.
  const clockGap = useMemo(() => {
    if (!summary.time) return null;
    const at = new Date(fetchedAt);
    return minutesOf(summary.time) - (at.getHours() * 60 + at.getMinutes());
  }, [summary, fetchedAt]);
  const athleteNow = () => {
    if (clockGap === null) return undefined;
    const m = (((minutesOf(nowTime()) + clockGap) % 1440) + 1440) % 1440;
    return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  };
  const go = (by: 1 | -1) => {
    setDirection(by);
    setMonth((m) => shiftMonth(m, by));
  };
  // Swipe left for the next month, right for the previous. The grid follows the finger a little and
  // springs back; a sideways drag only counts once it is clearly horizontal so scrolling still works.
  const swipe = Gesture.Pan()
    .runOnJS(true)
    .activeOffsetX([-18, 18])
    .failOffsetY([-14, 14])
    .onUpdate((e) => {
      drag.value = e.translationX * 0.3;
    })
    .onEnd((e) => {
      if (Math.abs(e.translationX) > 60 || Math.abs(e.velocityX) > 700) go(e.translationX < 0 ? 1 : -1);
    })
    .onFinalize(() => {
      drag.value = withTiming(0, { duration: 180, easing: Easing.out(Easing.cubic) });
    });
  const dragStyle = useAnimatedStyle(() => ({ transform: [{ translateX: drag.value }], opacity: 1 - Math.min(Math.abs(drag.value) / 160, 0.35) }));
  const monthIn = reduceMotion ? undefined : (direction > 0 ? FadeInRight : FadeInLeft).duration(260).easing(Easing.out(Easing.cubic));
  const [editing, setEditing] = useState<string | null>(null);
  const [logPeriod, setLogPeriod] = useState(false);
  const grid = useMemo(() => monthGrid(month), [month]);
  const from = grid[0]!;
  const to = grid[grid.length - 1]!;
  // A little before the visible weeks too, so a period that began last month joins up.
  const days = useCycleDays(addDays(from, -10), to, true);
  const byDate = useMemo(() => new Map((days.data?.days ?? []).map((d) => [d.date, d])), [days.data]);
  const periodDays = useMemo(() => {
    const set = new Set<string>();
    for (const p of periods(days.data?.days ?? [])) for (let d = p.start; d <= p.end; d = addDays(d, 1)) set.add(d);
    return set;
  }, [days.data]);
  const est = summary.estimate;
  const s = settings.data!;
  const acceptNotice = () => update.mutate({ consent: true, consentVersion: s.consent.currentVersion });
  const weekdays = getLocale() === 'pt' ? ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'] : ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

  return (
    <>
      {summary.consentNotice ? (
        <Notice tone="info">
          {t('c.consent.notice')}
        </Notice>
      ) : null}
      {summary.consentNotice ? <Button label={t('c.consent.noticeOk')} variant="ghost" small onPress={acceptNotice} style={{ alignSelf: 'flex-start', marginBottom: space.md }} /> : null}
      {update.error ? <Notice tone="danger">{errorMessage(update.error)}</Notice> : null}

      <CycleHero title={t('c.hero.title')} body={statusLine(summary, t)} />
      {!summary.currentPeriod && summary.cycleLengths.length === 0 && !earlier.hidden ? (
        <Card style={{ marginTop: space.md, marginBottom: space.md }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T variant="heading" style={{ flex: 1 }}>{summary.periodsLogged ? t('c.more.title') : t('c.first.title')}</T>
            <IconButton name="close" label={t('c.dismiss')} onPress={earlier.dismiss} />
          </Row>
          <T variant="small" color={colors.textMuted} style={{ marginTop: space.xs }}>{summary.periodsLogged ? t('c.more.body') : t('c.first.body')}</T>
          <Button label={t('c.period.add')} icon="plus" onPress={() => setLogPeriod(true)} style={{ marginTop: space.md, backgroundColor: P.rose }} />
        </Card>
      ) : null}
      <CheckInCard summary={summary} tone="rose" />
      <GapNoteCard summary={summary} />

      <Card style={{ marginTop: space.md }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <IconButton name="chevronLeft" label="Previous month" onPress={() => go(-1)} />
          <T variant="heading">{formatMonth(`${month}-15T12:00:00`)}</T>
          <IconButton name="chevronRight" label="Next month" onPress={() => go(1)} />
        </Row>
        <GestureDetector gesture={swipe}>
          <Animated.View style={dragStyle}>
        <View style={{ flexDirection: 'row', marginTop: space.sm }}>
          {weekdays.map((w, i) => (
            <T key={i} variant="tiny" color={colors.textMuted} center style={{ flex: 1 }}>{w}</T>
          ))}
        </View>
            <Animated.View key={month} entering={monthIn}>
        <View style={{ marginTop: space.xs }}>
          {Array.from({ length: Math.ceil(grid.length / 7) }, (_, w) => grid.slice(w * 7, w * 7 + 7)).map((week) => (
          <View key={week[0]} style={{ flexDirection: 'row' }}>
          {week.map((date) => (
            <DayCell
              key={date}
              date={date}
              inMonth={monthOf(date) === month}
              today={summary.today}
              day={byDate.get(date)}
              period={periodDays.has(date)}
              estimated={!!est?.windowStart && !!est.windowEnd && date >= est.windowStart && date <= est.windowEnd && date > summary.today}
              onPress={() => setEditing(date)}
            />
          ))}
          </View>
          ))}
        </View>
            </Animated.View>
          </Animated.View>
        </GestureDetector>
        <Row gap={space.md} style={{ marginTop: space.sm, flexWrap: 'wrap' }}>
          <Legend swatch={<View style={[styles.swatch, { backgroundColor: P.rose }]} />} label={t('c.legend.period')} />
          <Legend swatch={<Blossom size={12} color={P.petalDeep} center={P.rose} />} label={t('c.legend.symptoms')} />
          <Legend swatch={<View style={[styles.swatch, styles.dashed]} />} label={t('c.legend.estimate')} />
        </Row>
        <Button label={t('c.logToday')} icon="plus" onPress={() => setEditing(summary.today)} style={{ marginTop: space.md, backgroundColor: P.rose }} />
        <Button label={t('c.period.add')} icon="edit" variant="ghost" onPress={() => setLogPeriod(true)} style={{ marginTop: space.xs }} />
      </Card>

      <Details summary={summary} />

      {logPeriod ? <PeriodSheet today={summary.today} onClose={() => setLogPeriod(false)} /> : null}
      {editing ? <DaySheet date={editing} today={summary.today} now={athleteNow()} onClose={() => setEditing(null)} /> : null}
    </>
  );
}

/** Progressive disclosure: how the estimate is made, recent lengths and the personal pattern, one tap away. */
function Details({ summary }: { summary: CycleSummary }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const est = summary.estimate;
  const hasEstimate = !!est && est.confidence !== 'none' && !!est.windowStart;
  const left = summary.periodsToEstimate ?? 0;
  return (
    <Card style={{ marginTop: space.sm }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={t('c.details')}
        onPress={() => setOpen((o) => !o)}
        style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44 }}
      >
        <Blossom size={16} />
        <View style={{ flex: 1 }}>
          <T variant="bodyStrong">{t('c.details')}</T>
          {left > 0 ? <T variant="tiny" color={colors.textMuted}>{t(left === 1 ? 'c.left.one' : 'c.left.other', { count: left })}</T> : null}
        </View>
        <View style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}>
          <Icon name="chevronDown" size={18} color={colors.textMuted} />
        </View>
      </Pressable>
      {open ? (
        <View style={{ marginTop: space.xs }}>
          {hasEstimate ? (
            <T variant="small">
              {est.confidence === 'irregular' ? t('c.estimate.varied') : est.confidence === 'preliminary' ? t('c.estimate.preliminary') : ''} {t('c.estimate.basedOn', { count: est.basedOn })}
            </T>
          ) : (
            <T variant="small">{est === null ? t('c.estimate.off') : t('c.estimate.none')}</T>
          )}
          {summary.cycleLengths.length > 0 ? <T variant="tiny" style={{ marginTop: space.sm }}>{t('c.lengths', { lengths: summary.cycleLengths.join(', ') })}</T> : null}
          {summary.insight ? (
            <View style={{ marginTop: space.md }}>
              <T variant="label">{t('c.insight.title')}</T>
              <T variant="small" style={{ marginTop: space.xs }}>
                {t('c.insight.body', {
                  cycles: summary.insight.cycles,
                  period: summary.insight.periodSessions,
                  other: summary.insight.otherSessions,
                  periodMin: summary.insight.periodAvgMin,
                  otherMin: summary.insight.otherAvgMin,
                })}
              </T>
              <T variant="tiny" color={colors.textMuted} style={{ marginTop: space.xs }}>{t('c.insight.note')}</T>
            </View>
          ) : null}
          <T variant="tiny" color={colors.textMuted} style={{ marginTop: space.sm }}>{t('c.rest')}</T>
        </View>
      ) : null}
    </Card>
  );
}

function Legend({ swatch, label }: { swatch: React.ReactNode; label: string }) {
  return (
    <Row gap={space.xs}>
      {swatch}
      <T variant="tiny" color={colors.textMuted}>{label}</T>
    </Row>
  );
}

function DayCell({ date, inMonth, today, day, period, estimated, onPress }: { date: string; inMonth: boolean; today: string; day: CycleDay | undefined; period: boolean; estimated: boolean; onPress: () => void }) {
  const future = date > today;
  const entries = day?.entries ?? [];
  const symptoms = (day?.symptoms.length ?? 0) > 0 || entries.some((e) => e.symptoms.length > 0);
  // The day's own mood, else the latest one logged on the agenda.
  const mood = day?.mood ?? [...entries].reverse().find((e) => e.mood)?.mood ?? null;
  return (
    <Pressable
      onPress={future ? undefined : onPress}
      disabled={future}
      accessibilityRole="button"
      accessibilityLabel={formatDate(date)}
      style={{ flex: 1, aspectRatio: 1, padding: 2 }}
    >
      <View
        style={[
          styles.cell,
          period && { backgroundColor: P.rose },
          estimated && !period && styles.dashed,
          date === today && { borderWidth: 2, borderColor: P.rose, borderStyle: 'solid' },
        ]}
      >
        <T variant="small" color={period ? P.onRose : future || !inMonth ? colors.textFaint : colors.text} style={{ opacity: inMonth ? 1 : 0.5 }}>
          {Number(date.slice(8))}
        </T>
        {symptoms || mood ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 1, marginTop: 1 }}>
            {mood ? <Image source={MOOD_STICKERS[mood]} style={{ width: 14, height: 14 }} resizeMode="contain" fadeDuration={0} accessibilityIgnoresInvertColors /> : null}
            {symptoms ? (period ? <Heart size={8} color={P.onRose} /> : <Blossom size={10} color={P.petalDeep} center={P.rose} />) : null}
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

/** "My period was from X to Y": one sheet instead of one day at a time. Leave the end empty while it is going on. */
function PeriodSheet({ today, onClose }: { today: string; onClose: () => void }) {
  const { t } = useT();
  const log = useLogCyclePeriod();
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [flow, setFlow] = useState<'light' | 'medium' | 'heavy'>('medium');
  const problem = start && start > today ? t('c.period.future') : start && end && end < start ? t('c.period.order') : null;
  return (
    <Modal transparent animationType="slide" visible onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: colors.overlay }}>
        <View style={styles.sheet}>
          <ScrollView keyboardShouldPersistTaps="handled">
            <Row style={{ justifyContent: 'space-between', marginBottom: space.md }}>
              <Row gap={space.xs} style={{ flex: 1 }}>
                <Blossom size={20} />
                <T variant="heading" style={{ flex: 1 }}>{t('c.period.add')}</T>
              </Row>
              <IconButton name="close" label={t('c.close')} onPress={onClose} />
            </Row>
            <DateField label={t('c.period.start')} value={start} onChange={setStart} placeholder={t('c.period.pick')} />
            <View style={{ height: space.md }} />
            <DateField label={t('c.period.end')} value={end} onChange={setEnd} placeholder={t('c.period.pick')} />
            <T variant="tiny" color={colors.textMuted} style={{ marginTop: space.xs }}>{t('c.period.endHint')}</T>
            <T variant="label" style={{ marginTop: space.lg, marginBottom: space.sm }}>{t('c.period.flow')}</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
              {(['light', 'medium', 'heavy'] as const).map((f) => <Chip key={f} label={t(`c.flow.${f}`)} selected={flow === f} color={P.rose} onPress={() => setFlow(f)} />)}
            </View>
            <T variant="tiny" color={colors.textMuted} style={{ marginTop: space.xs }}>{t('c.period.flowHint')}</T>
            {problem ? <Notice tone="danger">{problem}</Notice> : null}
            {log.error ? <Notice tone="danger">{errorMessage(log.error)}</Notice> : null}
            <Button
              label={t('c.save')}
              style={{ marginTop: space.md, backgroundColor: P.rose }}
              disabled={!start || !!problem}
              loading={log.isPending}
              onPress={() => log.mutate({ start, ...(end ? { end } : {}), flow }, { onSuccess: () => { saved(); onClose(); } })}
            />
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

/**
 * Quick log for one day. Saving replaces the whole day, so the form opens only once that
 * day's saved log has loaded: never blank over a day that already has one (the month on
 * screen may still be loading, or not contain the day at all).
 */
function DaySheet({ date, today, now, onClose }: { date: string; today: string; now?: string; onClose: () => void }) {
  const query = useCycleDays(date, date, true);
  const { t } = useT();
  if (!query.data) {
    return (
      <Modal transparent animationType="slide" visible onRequestClose={onClose}>
        <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: colors.overlay }}>
          <View style={styles.sheet}>
            <Row style={{ justifyContent: 'flex-end' }}>
              <IconButton name="close" label={t('c.close')} onPress={onClose} />
            </Row>
            {query.error ? <Notice tone="danger">{errorMessage(query.error)}</Notice> : <ActivityIndicator color={P.rose} style={{ marginVertical: space.xl }} />}
          </View>
        </View>
      </Modal>
    );
  }
  return <DayForm date={date} today={today} now={now} day={query.data.days.find((d) => d.date === date)} onClose={onClose} />;
}

function DayForm({ date, today, now, day, onClose }: { date: string; today: string; now?: string; day: CycleDay | undefined; onClose: () => void }) {
  const { t } = useT();
  const save = useSaveCycleDay();
  const remove = useDeleteCycleDay();
  const [flow, setFlow] = useState<CycleFlow | null>(day?.flow ?? null);
  const [symptoms, setSymptoms] = useState<CycleSymptom[]>(day?.symptoms ?? []);
  const [mood, setMood] = useState<CycleMood | null>(day?.mood ?? null);
  const [note, setNote] = useState(day?.note ?? '');
  const [tab, setTab] = useState<'day' | 'agenda'>('day');
  const [draft, setDraft] = useState<Draft | null>(null);
  // Clearing a day also removes its agenda entries: ask once before doing that.
  const [confirmClear, setConfirmClear] = useState(false);
  const entryCount = day?.entries?.length ?? 0;
  // The note is optional: folded until asked for, open when one exists.
  const [noteOpen, setNoteOpen] = useState(!!day?.note);
  const error = save.error ?? remove.error;
  const toggle = (k: CycleSymptom) => setSymptoms((list) => (list.includes(k) ? list.filter((x) => x !== k) : [...list, k]));
  const title = date === today ? t('c.logToday') : day ? t('c.editDay', { date: formatDate(date, false) }) : t('c.logDay', { date: formatDate(date, false) });

  return (
    <Modal transparent animationType="slide" visible onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: colors.overlay }}>
        <View style={styles.sheet}>
          <ScrollView keyboardShouldPersistTaps="handled">
            <Row style={{ justifyContent: 'space-between', marginBottom: space.md }}>
              <Row gap={space.xs} style={{ flex: 1 }}>
                <Blossom size={20} />
                <T variant="heading" style={{ flex: 1 }}>{title}</T>
              </Row>
              <IconButton name="close" label={t('c.close')} onPress={onClose} />
            </Row>
            <View style={{ marginBottom: space.md }}>
            <Segmented
              options={[{ value: 'day', label: t('c.tab.day') }, { value: 'agenda', label: t('c.tab.agenda'), dot: (day?.entries?.length ?? 0) > 0 }]}
              value={tab}
              onChange={(v) => { tick(); setTab(v); }}
            />
            </View>
            {tab === 'agenda' ? <DayAgenda date={date} entries={day?.entries ?? []} draft={draft} onDraft={setDraft} /> : (
              <View>
            <T variant="label" style={{ marginBottom: space.sm }}>{t('c.flow')}</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
              {CYCLE_FLOWS.map((f) => <Chip key={f} label={t(`c.flow.${f}`)} selected={flow === f} color={P.rose} onPress={() => setFlow(flow === f ? null : f)} />)}
            </View>
            <T variant="label" style={{ marginTop: space.lg, marginBottom: space.sm }}>{t('c.mood')}</T>
            <MoodPicker value={mood} onChange={setMood} />
            <T variant="label" style={{ marginTop: space.lg, marginBottom: space.xs }}>{t('c.symptoms')}</T>
            <T variant="tiny" color={colors.textMuted} style={{ marginBottom: space.sm }}>{t('c.symptomsHint')}</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
              {CYCLE_SYMPTOMS.map((k) => <Chip key={k} label={t(`c.sym.${k}`)} selected={symptoms.includes(k)} color={P.rose} onPress={() => toggle(k)} />)}
            </View>
            {noteOpen ? (
              <View style={{ marginTop: space.lg }}>
                <Field label={t('c.note')} value={note} onChangeText={setNote} maxLength={280} multiline />
              </View>
            ) : (
              <Button label={t('c.note.add')} icon="edit" variant="ghost" small onPress={() => setNoteOpen(true)} style={{ alignSelf: 'flex-start', marginTop: space.md }} />
            )}
            {error ? <Notice tone="danger">{errorMessage(error)}</Notice> : null}
            <Button label={t('c.save')} style={{ marginTop: space.md, backgroundColor: P.rose }} onPress={() => save.mutate({ date, flow, symptoms, note: note.trim() || null, mood }, { onSuccess: () => { saved(); onClose(); } })} loading={save.isPending} />
            {confirmClear ? <Notice tone="danger">{t('c.clear.confirm', { n: String(entryCount) })}</Notice> : null}
            {day ? <Button label={t('c.clear')} variant="ghost" onPress={() => (entryCount > 0 && !confirmClear ? setConfirmClear(true) : remove.mutate(date, { onSuccess: () => { removed(); onClose(); } }))} loading={remove.isPending} style={{ marginTop: space.sm }} /> : null}
              </View>
            )}
          </ScrollView>
          {tab === 'agenda' && !draft ? <AgendaAddBar isToday={date === today} now={now} onStart={setDraft} /> : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = {
  cell: { flex: 1, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  dashed: { borderWidth: 1.5, borderStyle: 'dashed', borderColor: P.rose },
  swatch: { width: 14, height: 14, borderRadius: 7 },
  dot: { width: 5, height: 5, borderRadius: 3 },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, padding: space.lg, maxHeight: '90%' },
} as const;
