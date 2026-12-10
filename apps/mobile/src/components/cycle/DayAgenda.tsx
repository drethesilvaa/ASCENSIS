import { CYCLE_FLOWS, CYCLE_SYMPTOMS, type CycleFlow, type CycleMood, type CycleSymptom } from '@ascensis/engine';
import { Image, Pressable, View } from 'react-native';
import { useDeleteCycleEntry, useSaveCycleEntry, type CycleEntry } from '@/api/cycle';
import { errorMessage } from '@/api/client';
import { Button, Chip, Field, Notice, Row, T, TimeField } from '@/components/ui';
import { removed, saved, tick } from '@/lib/cycleHaptics';
import { useT } from '@/lib/i18n';
import { colors, radius, space } from '@/theme';
import { cyclePalette as P } from './Blossom';
import { MOOD_STICKERS, MoodPicker } from './MoodPicker';

const pad = (n: number) => String(n).padStart(2, '0');
/** Quick times for logging earlier in the day. */
const QUICK_TIMES = [
  { key: 'morning', time: '08:00' },
  { key: 'afternoon', time: '14:00' },
  { key: 'evening', time: '20:00' },
] as const;

export interface Draft {
  id?: string;
  time: string;
  flow: CycleFlow | null;
  mood: CycleMood | null;
  symptoms: CycleSymptom[];
  note: string;
}

export const nowTime = () => {
  const d = new Date();
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/**
 * What she felt and when, as a list in time order: "Add entry" starts at the current time (or midday on
 * a past day) and the time can be changed. Entries save on their own; the Day tab's Save only covers the
 * whole-day fields. Symptoms in an entry make the day a symptom day, like symptoms on the day itself.
 */
export const newDraft = (isToday: boolean, time?: string, now?: string): Draft => ({ time: time ?? (isToday ? now ?? nowTime() : '12:00'), flow: null, mood: null, symptoms: [], note: '' });

/** The list of the day's entries, and the form when one is being added or edited. */
export function DayAgenda({ date, entries, draft, onDraft }: { date: string; entries: CycleEntry[]; draft: Draft | null; onDraft: (d: Draft | null) => void }) {
  const { t } = useT();
  const sorted = [...entries].sort((a, b) => a.time.localeCompare(b.time));
  const edit = (e: CycleEntry) => onDraft({ id: e.id, time: e.time, flow: e.flow ?? null, mood: e.mood, symptoms: e.symptoms, note: e.note ?? '' });
  const moods = sorted.map((e) => e.mood).filter((m): m is CycleMood => !!m);
  const last = sorted[sorted.length - 1];

  return (
    <View>
      <T variant="tiny" color={colors.textMuted} style={{ marginBottom: space.lg }}>{t('c.agenda.hint')}</T>
      {draft ? <EntryForm key={draft.id ?? 'new'} date={date} draft={draft} onChange={onDraft} onClose={() => onDraft(null)} /> : null}
      {sorted.length > 0 ? (
        <View style={{ marginTop: draft ? space.lg : 0, paddingBottom: space.md }}>
          <T variant="label" style={{ marginBottom: space.xs }}>{t('c.agenda.title')}</T>
          <T variant="tiny" color={colors.textMuted} style={{ marginBottom: space.md }}>
            {t(sorted.length === 1 ? 'c.agenda.count.one' : 'c.agenda.count.other', { n: String(sorted.length), time: last!.time })}
            {moods.length > 0 ? ` · ${t(`c.mood.${mostCommon(moods)}`)}` : ''}
          </T>
          <View style={{ gap: space.sm }}>
            {sorted.map((e) => <EntryBlock key={e.id} entry={e} active={draft?.id === e.id} onPress={() => { tick(); edit(e); }} />)}
          </View>
        </View>
      ) : draft ? null : (
        <T variant="small" color={colors.textMuted} style={{ marginTop: space.lg, textAlign: 'center' }}>{t('c.agenda.empty')}</T>
      )}
    </View>
  );
}

/** Pinned under the list so the main action stays in thumb reach however long the day gets. `now` is the athlete's local time from the API; the phone's clock only when it is missing. */
export function AgendaAddBar({ isToday, now, onStart }: { isToday: boolean; now?: string; onStart: (d: Draft) => void }) {
  const { t } = useT();
  const quick = QUICK_TIMES.filter((q) => !isToday || q.time <= (now ?? nowTime()));
  const start = (time?: string) => { tick(); onStart(newDraft(isToday, time, now)); };
  return (
    <View style={{ gap: space.md, paddingTop: space.md, marginTop: space.sm, borderTopWidth: 1, borderTopColor: colors.line }}>
      {quick.length > 0 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, alignItems: 'center' }}>
          <T variant="tiny" color={colors.textMuted}>{t('c.agenda.otherTime')}</T>
          {quick.map((q) => <Chip key={q.key} label={`${t(`c.agenda.${q.key}`)} · ${q.time}`} onPress={() => start(q.time)} />)}
        </View>
      ) : null}
      <Button label={t(isToday ? 'c.agenda.addNow' : 'c.agenda.add')} icon="plus" style={{ backgroundColor: P.rose }} onPress={() => start()} />
    </View>
  );
}

function mostCommon(list: CycleMood[]): CycleMood {
  const counts = new Map<CycleMood, number>();
  for (const m of list) counts.set(m, (counts.get(m) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]![0];
}

function EntryBlock({ entry, active, onPress }: { entry: CycleEntry; active: boolean; onPress: () => void }) {
  const { t } = useT();
  const what = [entry.flow && entry.flow !== 'none' ? t(`c.flow.${entry.flow}`) : null, ...entry.symptoms.map((k) => t(`c.sym.${k}`))].filter(Boolean).join(', ');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${entry.time} ${entry.mood ? t(`c.mood.${entry.mood}`) : ''} ${what}`.trim()}
      onPress={onPress}
      style={{ flexDirection: 'row', gap: space.md, alignItems: 'center', backgroundColor: active ? P.roseSoft : P.blush, borderRadius: radius.md, borderWidth: active ? 1.5 : 1, borderColor: active ? P.rose : P.roseSoft, paddingVertical: space.md, paddingHorizontal: space.md }}
    >
      {entry.mood ? <Image source={MOOD_STICKERS[entry.mood]} style={{ width: 36, height: 36 }} resizeMode="contain" fadeDuration={0} accessibilityIgnoresInvertColors /> : null}
      <View style={{ flex: 1 }}>
        <T variant="bodyStrong">{entry.time}{entry.mood ? ` · ${t(`c.mood.${entry.mood}`)}` : ''}</T>
        {what ? <T variant="tiny" color={colors.textMuted}>{what}</T> : null}
        {entry.note ? <T variant="tiny" color={colors.textMuted}>{entry.note}</T> : null}
      </View>
    </Pressable>
  );
}

function EntryForm({ date, draft, onChange, onClose }: { date: string; draft: Draft; onChange: (d: Draft) => void; onClose: () => void }) {
  const { t } = useT();
  const save = useSaveCycleEntry();
  const remove = useDeleteCycleEntry();
  const error = save.error ?? remove.error;
  const empty = !draft.flow && !draft.mood && draft.symptoms.length === 0 && !draft.note.trim();
  const validTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(draft.time);
  const toggle = (k: CycleSymptom) => onChange({ ...draft, symptoms: draft.symptoms.includes(k) ? draft.symptoms.filter((x) => x !== k) : [...draft.symptoms, k] });
  return (
    <View style={{ backgroundColor: colors.surfaceSunken, borderRadius: radius.md, padding: space.md, marginBottom: space.sm }}>
      <T variant="bodyStrong">{draft.id ? t('c.entry.edit') : t('c.entry.new')}</T>
      <View style={{ marginTop: space.sm }}>
        <TimeField label={t('c.entry.time')} value={draft.time} onChange={(time) => onChange({ ...draft, time })} placeholder="HH:MM" />
      </View>
      <T variant="label" style={{ marginBottom: space.sm }}>{t('c.flow')}</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, marginBottom: space.md }}>
        {CYCLE_FLOWS.map((f) => <Chip key={f} label={t(`c.flow.${f}`)} selected={draft.flow === f} color={P.rose} onPress={() => onChange({ ...draft, flow: draft.flow === f ? null : f })} />)}
      </View>
      <T variant="label" style={{ marginBottom: space.sm }}>{t('c.mood')}</T>
      <MoodPicker value={draft.mood} onChange={(mood) => onChange({ ...draft, mood })} />
      <T variant="label" style={{ marginTop: space.md, marginBottom: space.sm }}>{t('c.symptoms')}</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
        {CYCLE_SYMPTOMS.map((k) => <Chip key={k} label={t(`c.sym.${k}`)} selected={draft.symptoms.includes(k)} color={P.rose} onPress={() => toggle(k)} />)}
      </View>
      <View style={{ marginTop: space.md }}>
        <Field label={t('c.note')} value={draft.note} onChangeText={(note) => onChange({ ...draft, note })} maxLength={280} multiline />
      </View>
      {!validTime ? <Notice tone="danger">{t('c.entry.badTime')}</Notice> : null}
      {empty ? <T variant="tiny" color={colors.textMuted}>{t('c.entry.empty')}</T> : null}
      {error ? <Notice tone="danger">{errorMessage(error)}</Notice> : null}
      <Row gap={space.sm} style={{ marginTop: space.sm, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
        {draft.id ? <Button label={t('c.entry.delete')} variant="ghost" small onPress={() => remove.mutate(draft.id!, { onSuccess: () => { removed(); onClose(); } })} loading={remove.isPending} /> : null}
        <Button label={t('c.cancel')} variant="ghost" small onPress={onClose} />
        <Button
          label={t('c.save')}
          small
          style={{ backgroundColor: P.rose }}
          disabled={empty || !validTime}
          loading={save.isPending}
          onPress={() => save.mutate({ ...(draft.id ? { id: draft.id } : {}), date, time: draft.time, flow: draft.flow, mood: draft.mood, symptoms: draft.symptoms, note: draft.note.trim() || null }, { onSuccess: () => { saved(); onClose(); } })}
        />
      </Row>
    </View>
  );
}
