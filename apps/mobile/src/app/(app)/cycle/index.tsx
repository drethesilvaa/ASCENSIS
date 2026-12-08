import { addDays, CYCLE_CONTEXTS, CYCLE_FLOWS, CYCLE_SYMPTOMS, periods, weekStart, type CycleFlow, type CycleSymptom } from '@ascensis/engine';
import { Redirect, router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import {
  useCycleDays,
  useCycleSettings,
  useCycleSummary,
  useDeleteCycleDay,
  useSaveCycleDay,
  useUpdateCycleSettings,
  useWipeCycle,
  type CycleDay,
  type CycleSummary,
} from '@/api/cycle';
import { errorMessage } from '@/api/client';
import { CheckInCard, confirmTurnOff, cycleUsable, GapNoteCard, useCycleReminderSync } from '@/components/cycle/CycleCards';
import { Async, Button, Card, Chip, EmptyState, Field, IconButton, ListItem, Notice, Row, Screen, Section, T, Toggle } from '@/components/ui';
import { formatDate, formatMonth } from '@/lib/format';
import { getLocale, useT } from '@/lib/i18n';
import { cancelCycleReminders } from '@/services/cycleReminders';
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
  const { t } = useT();
  const s = settings.data;
  // Data kept but consent outdated: the consent screen again (the history is still there).
  if (s?.enabled && s.consent.status === 'outdated') return <Redirect href="/cycle/consent" />;
  return (
    <Screen title={t('c.screen.title')} back>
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

function CycleContent({ summary }: { summary: CycleSummary }) {
  const { t } = useT();
  const settings = useCycleSettings();
  const update = useUpdateCycleSettings();
  const wipe = useWipeCycle();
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
  const error = update.error ?? wipe.error;

  const acceptNotice = () => update.mutate({ consent: true, consentVersion: s.consent.currentVersion });
  const turnOff = () =>
    confirmTurnOff(t, (change, after) =>
      update.mutate(change, {
        onSuccess: () => {
          after();
          router.back();
        },
      }),
    );
  const deleteAll = () => {
    const go = () =>
      wipe.mutate(undefined, {
        onSuccess: () => {
          void cancelCycleReminders();
          router.back();
        },
      });
    if (Platform.OS === 'web') {
      if (globalThis.confirm?.(t('c.deleteAllConfirm'))) go();
      return;
    }
    Alert.alert(t('c.deleteAll'), t('c.deleteAllConfirm'), [
      { text: t('c.cancel'), style: 'cancel' },
      { text: t('c.delete'), style: 'destructive', onPress: go },
    ]);
  };

  const weekdays = getLocale() === 'pt' ? ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'] : ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

  return (
    <>
      {summary.consentNotice ? (
        <Notice tone="info">
          {t('c.consent.notice')}
        </Notice>
      ) : null}
      {summary.consentNotice ? <Button label={t('c.consent.noticeOk')} variant="ghost" small onPress={acceptNotice} style={{ alignSelf: 'flex-start', marginBottom: space.md }} /> : null}
      {error ? <Notice tone="danger">{errorMessage(error)}</Notice> : null}

      <CheckInCard summary={summary} />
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
          <Legend swatch={<View style={[styles.swatch, { backgroundColor: colors.lume }]} />} label={t('c.legend.period')} />
          <Legend swatch={<View style={[styles.dot, { backgroundColor: colors.gold }]} />} label={t('c.legend.symptoms')} />
          <Legend swatch={<View style={[styles.swatch, styles.dashed]} />} label={t('c.legend.estimate')} />
        </Row>
        <Button label={t('c.logToday')} icon="plus" onPress={() => setEditing(summary.today)} style={{ marginTop: space.md }} />
      </Card>

      <Section title={t('c.estimate.title')}>
        <Card>
          {summary.currentPeriod ? <T variant="bodyStrong" style={{ marginBottom: space.xs }}>{t('c.current', { date: formatDate(summary.currentPeriod.start, false) })}</T> : null}
          {est === null ? (
            <T variant="small">{t('c.estimate.off')}</T>
          ) : est.confidence === 'none' || !est.windowStart || !est.windowEnd ? (
            <T variant="small">{t('c.estimate.none')}</T>
          ) : (
            <>
              <T variant="body">{t('c.estimate.window', { start: formatDate(est.windowStart, false), end: formatDate(est.windowEnd, false) })}</T>
              <T variant="small" style={{ marginTop: space.xs }}>
                {est.confidence === 'irregular' ? t('c.estimate.varied') : est.confidence === 'preliminary' ? t('c.estimate.preliminary') : ''} {t('c.estimate.basedOn', { count: est.basedOn })}
              </T>
            </>
          )}
          {summary.cycleLengths.length > 0 ? <T variant="tiny" style={{ marginTop: space.sm }}>{t('c.lengths', { lengths: summary.cycleLengths.join(', ') })}</T> : null}
          <T variant="tiny" color={colors.textMuted} style={{ marginTop: space.sm }}>{t('c.rest')}</T>
        </Card>
      </Section>

      {summary.insight ? (
        <Section title={t('c.insight.title')}>
          <Card>
            <T variant="body">
              {t('c.insight.body', {
                cycles: summary.insight.cycles,
                period: summary.insight.periodSessions,
                other: summary.insight.otherSessions,
                periodMin: summary.insight.periodAvgMin,
                otherMin: summary.insight.otherAvgMin,
              })}
            </T>
            <T variant="tiny" color={colors.textMuted} style={{ marginTop: space.xs }}>{t('c.insight.note')}</T>
          </Card>
        </Section>
      ) : null}

      <Section title={t('c.settings')}>
        <Card>
          <T variant="label" style={{ marginBottom: space.sm }}>{t('c.context')}</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
            {CYCLE_CONTEXTS.map((c) => (
              <Chip
                key={c}
                label={t(`c.context.${c}`)}
                selected={s.context === c}
                onPress={() =>
                  update.mutate({ context: c }, { onSuccess: () => { if (c !== 'none') void cancelCycleReminders(); } })
                }
              />
            ))}
          </View>
          <T variant="tiny" style={{ marginTop: space.sm }}>{t('c.contextNote')}</T>
          {s.context === 'none' ? (
            <View style={{ marginTop: space.md }}>
              <Toggle label={t('c.reminders')} description={t('c.remindersDetail')} value={s.remindersOn} onChange={(v) => update.mutate({ remindersOn: v }, { onSuccess: () => { if (!v) void cancelCycleReminders(); } })} />
            </View>
          ) : null}
        </Card>
        <Card style={{ marginTop: space.sm }}>
          <ListItem icon="close" title={t('c.turnOff')} onPress={turnOff} />
          <ListItem icon="trash" title={t('c.deleteAll')} onPress={deleteAll} destructive />
        </Card>
      </Section>

      {editing ? <DaySheet date={editing} today={summary.today} day={byDate.get(editing)} onClose={() => setEditing(null)} /> : null}
    </>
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
          period && { backgroundColor: colors.lume },
          estimated && !period && styles.dashed,
          date === today && { borderWidth: 2, borderColor: colors.gold, borderStyle: 'solid' },
        ]}
      >
        <T variant="small" color={period ? colors.textInverse : future || !inMonth ? colors.textFaint : colors.text} style={{ opacity: inMonth ? 1 : 0.5 }}>
          {Number(date.slice(8))}
        </T>
        {symptoms ? <View style={[styles.dot, { backgroundColor: period ? colors.textInverse : colors.gold, marginTop: 2 }]} /> : null}
      </View>
    </Pressable>
  );
}

/** Quick log for one day. Symptoms never need a flow. */
function DaySheet({ date, today, day, onClose }: { date: string; today: string; day: CycleDay | undefined; onClose: () => void }) {
  const { t } = useT();
  const save = useSaveCycleDay();
  const remove = useDeleteCycleDay();
  const [flow, setFlow] = useState<CycleFlow | null>(day?.flow ?? null);
  const [symptoms, setSymptoms] = useState<CycleSymptom[]>(day?.symptoms ?? []);
  const [note, setNote] = useState(day?.note ?? '');
  const error = save.error ?? remove.error;
  const toggle = (k: CycleSymptom) => setSymptoms((list) => (list.includes(k) ? list.filter((x) => x !== k) : [...list, k]));
  const title = date === today ? t('c.logToday') : day ? t('c.editDay', { date: formatDate(date, false) }) : t('c.logDay', { date: formatDate(date, false) });

  return (
    <Modal transparent animationType="slide" visible onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: colors.overlay }}>
        <View style={styles.sheet}>
          <ScrollView keyboardShouldPersistTaps="handled">
            <Row style={{ justifyContent: 'space-between', marginBottom: space.md }}>
              <T variant="heading">{title}</T>
              <IconButton name="close" label={t('c.close')} onPress={onClose} />
            </Row>
            <T variant="label" style={{ marginBottom: space.sm }}>{t('c.flow')}</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
              {CYCLE_FLOWS.map((f) => <Chip key={f} label={t(`c.flow.${f}`)} selected={flow === f} onPress={() => setFlow(flow === f ? null : f)} />)}
            </View>
            <T variant="label" style={{ marginTop: space.lg, marginBottom: space.xs }}>{t('c.symptoms')}</T>
            <T variant="tiny" color={colors.textMuted} style={{ marginBottom: space.sm }}>{t('c.symptomsHint')}</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
              {CYCLE_SYMPTOMS.map((k) => <Chip key={k} label={t(`c.sym.${k}`)} selected={symptoms.includes(k)} onPress={() => toggle(k)} />)}
            </View>
            <View style={{ marginTop: space.lg }}>
              <Field label={t('c.note')} value={note} onChangeText={setNote} maxLength={280} multiline />
            </View>
            {error ? <Notice tone="danger">{errorMessage(error)}</Notice> : null}
            <Button label={t('c.save')} onPress={() => save.mutate({ date, flow, symptoms, note: note.trim() || null }, { onSuccess: onClose })} loading={save.isPending} />
            {day ? <Button label={t('c.clear')} variant="ghost" onPress={() => remove.mutate(date, { onSuccess: onClose })} loading={remove.isPending} style={{ marginTop: space.sm }} /> : null}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = {
  cell: { flex: 1, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
  dashed: { borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.lume },
  swatch: { width: 14, height: 14, borderRadius: 4 },
  dot: { width: 5, height: 5, borderRadius: 3 },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, padding: space.lg, maxHeight: '90%' },
} as const;
