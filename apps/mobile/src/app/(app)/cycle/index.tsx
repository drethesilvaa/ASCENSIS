import { addDays, CYCLE_FLOWS, CYCLE_SYMPTOMS, periods, weekStart, type CycleFlow, type CycleSymptom } from '@ascensis/engine';
import { Redirect, router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import {
  useCycleDays,
  useCycleSettings,
  useCycleSummary,
  useDeleteCycleDay,
  useSaveCycleDay,
  useUpdateCycleSettings,
  type CycleDay,
  type CycleSummary,
} from '@/api/cycle';
import { errorMessage } from '@/api/client';
import { Blossom, cyclePalette as P, CycleHero, Heart } from '@/components/cycle/Blossom';
import { CheckInCard, cycleUsable, GapNoteCard, useCycleBlocked, useCycleReminderSync } from '@/components/cycle/CycleCards';
import { Async, Button, Card, Chip, EmptyState, Field, Icon, IconButton, Notice, Row, Screen, T } from '@/components/ui';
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
  if (blocked) return <Redirect href="/" />;
  // Data kept but consent outdated: the consent screen again (the history is still there).
  if (s?.enabled && s.consent.status === 'outdated') return <Redirect href="/cycle/consent" />;
  return (
    <Screen
      title={t('c.screen.title')}
      back
      right={s?.enabled ? <IconButton name="gear" label={t('c.settingsLabel')} onPress={() => router.push('/cycle/settings')} /> : undefined}
    >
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
      {(sum) => <CycleContent summary={sum} />}
    </Async>
  );
}

/** The one line that matters most, in the banner: the current period, the next estimate, or what unlocks it. */
function statusLine(summary: CycleSummary, t: ReturnType<typeof useT>['t']): string {
  const est = summary.estimate;
  if (summary.currentPeriod) return t('c.current', { date: formatDate(summary.currentPeriod.start, false) });
  if (est === null) return t('c.estimate.off');
  if (est.confidence === 'none' || !est.windowStart || !est.windowEnd) return t('c.estimate.none');
  return t('c.hero.next', { start: formatDate(est.windowStart, false), end: formatDate(est.windowEnd, false) });
}

/**
 * One screen, one job: see the month and log a day. The banner answers "what's next";
 * the check-in shows only on a hard day; details and the pattern fold away; settings
 * live behind the gear.
 */
function CycleContent({ summary }: { summary: CycleSummary }) {
  const { t } = useT();
  const settings = useCycleSettings();
  const update = useUpdateCycleSettings();
  const [month, setMonth] = useState(monthOf(summary.today));
  const [editing, setEditing] = useState<string | null>(null);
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
      <CheckInCard summary={summary} tone="rose" />
      <GapNoteCard summary={summary} />

      <Card style={{ marginTop: space.md }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <IconButton name="chevronLeft" label="Previous month" onPress={() => setMonth(shiftMonth(month, -1))} />
          <T variant="heading">{formatMonth(`${month}-15T12:00:00`)}</T>
          <IconButton name="chevronRight" label="Next month" onPress={() => setMonth(shiftMonth(month, 1))} />
        </Row>
        <View style={{ flexDirection: 'row', marginTop: space.sm }}>
          {weekdays.map((w, i) => (
            <T key={i} variant="tiny" color={colors.textMuted} center style={{ flex: 1 }}>{w}</T>
          ))}
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: space.xs }}>
          {grid.map((date) => (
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
        <Row gap={space.md} style={{ marginTop: space.sm, flexWrap: 'wrap' }}>
          <Legend swatch={<View style={[styles.swatch, { backgroundColor: P.rose }]} />} label={t('c.legend.period')} />
          <Legend swatch={<Blossom size={12} color={P.petalDeep} center={P.rose} />} label={t('c.legend.symptoms')} />
          <Legend swatch={<View style={[styles.swatch, styles.dashed]} />} label={t('c.legend.estimate')} />
        </Row>
        <Button label={t('c.logToday')} icon="plus" onPress={() => setEditing(summary.today)} style={{ marginTop: space.md, backgroundColor: P.rose }} />
      </Card>

      <Details summary={summary} />

      {editing ? <DaySheet date={editing} today={summary.today} onClose={() => setEditing(null)} /> : null}
    </>
  );
}

/** Progressive disclosure: how the estimate is made, recent lengths and the personal pattern, one tap away. */
function Details({ summary }: { summary: CycleSummary }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const est = summary.estimate;
  const hasEstimate = !!est && est.confidence !== 'none' && !!est.windowStart;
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
        <T variant="bodyStrong" style={{ flex: 1 }}>{t('c.details')}</T>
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
  const symptoms = (day?.symptoms.length ?? 0) > 0;
  return (
    <Pressable
      onPress={future ? undefined : onPress}
      disabled={future}
      accessibilityRole="button"
      accessibilityLabel={formatDate(date)}
      style={{ width: `${100 / 7}%`, aspectRatio: 1, padding: 2 }}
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
        {symptoms ? (period ? <Heart size={8} color={P.onRose} style={{ marginTop: 1 }} /> : <Blossom size={10} color={P.petalDeep} center={P.rose} style={{ marginTop: 1 }} />) : null}
      </View>
    </Pressable>
  );
}

/**
 * Quick log for one day. Saving replaces the whole day, so the form opens only once that
 * day's saved log has loaded: never blank over a day that already has one (the month on
 * screen may still be loading, or not contain the day at all).
 */
function DaySheet({ date, today, onClose }: { date: string; today: string; onClose: () => void }) {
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
  return <DayForm date={date} today={today} day={query.data.days.find((d) => d.date === date)} onClose={onClose} />;
}

function DayForm({ date, today, day, onClose }: { date: string; today: string; day: CycleDay | undefined; onClose: () => void }) {
  const { t } = useT();
  const save = useSaveCycleDay();
  const remove = useDeleteCycleDay();
  const [flow, setFlow] = useState<CycleFlow | null>(day?.flow ?? null);
  const [symptoms, setSymptoms] = useState<CycleSymptom[]>(day?.symptoms ?? []);
  const [note, setNote] = useState(day?.note ?? '');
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
            <T variant="label" style={{ marginBottom: space.sm }}>{t('c.flow')}</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
              {CYCLE_FLOWS.map((f) => <Chip key={f} label={t(`c.flow.${f}`)} selected={flow === f} color={P.rose} onPress={() => setFlow(flow === f ? null : f)} />)}
            </View>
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
            <Button label={t('c.save')} style={{ marginTop: space.md, backgroundColor: P.rose }} onPress={() => save.mutate({ date, flow, symptoms, note: note.trim() || null }, { onSuccess: onClose })} loading={save.isPending} />
            {day ? <Button label={t('c.clear')} variant="ghost" onPress={() => remove.mutate(date, { onSuccess: onClose })} loading={remove.isPending} style={{ marginTop: space.sm }} /> : null}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = {
  cell: { flex: 1, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
  dashed: { borderWidth: 1.5, borderStyle: 'dashed', borderColor: P.rose },
  swatch: { width: 14, height: 14, borderRadius: 4 },
  dot: { width: 5, height: 5, borderRadius: 3 },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, padding: space.lg, maxHeight: '90%' },
} as const;
