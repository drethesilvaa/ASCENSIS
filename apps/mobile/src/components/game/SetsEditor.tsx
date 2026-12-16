import { EXERCISES, getExercise, matchesExercise, SET_LIMITS, SET_STYLE_NAMES, stylesFor, TEMPO_PATTERN, type ExerciseDef, type ExerciseMode, type StrengthSet } from '@ascensis/engine';
import { useT, trMaybe } from '@/lib/i18n';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useScreenInsets } from '@/lib/screenInsets';
import { Button, Chip, Field, Icon, IconButton, NumberField, Row, T } from '@/components/ui';
import { colors, radius, space } from '@/theme';
import { fetchLastSets } from '@/api/training';
import type { TrackAKey } from '@/locales/track-a';
import { type CustomExercise, useCustomExercises } from '@/stores/exercises';
import { MusclePicker } from '@/components/game/MusclePicker';
import { emptyPick, type MusclePick } from '@/lib/musclePick';
import { parseWeight, useUnits, weightIn, weightLabel } from '@/lib/units';
import { getSecret, setSecret } from '@/api/storage';
import { focusTarget, insertSet, type FocusRequest } from '@/lib/setRows';

const GROUP_LABEL: Record<string, TrackAKey> = { legs: 'a.sets.group.legs', push: 'a.sets.group.push', pull: 'a.sets.group.pull', core: 'a.sets.group.core', olympic: 'a.sets.group.olympic', full_body: 'a.sets.group.full_body' };

/** A set counts once it has reps, or seconds for a hold. Empty sets are never saved. */
export const isSetFilled = (s: StrengthSet) => {
  if (getExercise(s.exerciseKey)?.mode === 'cardio') return !!(s.distanceM || s.calories);
  return s.holdSec != null ? s.holdSec > 0 : s.reps > 0;
};

/**
 * Reads a set count and reps typed into a custom exercise name, so
 * "Push ups x15" becomes "Push ups" with one set of 15, and "Dips 3x10"
 * three sets of 10. Anything else is left as typed.
 */
export function parseNameSets(raw: string): { name: string; sets: number; reps: number } | null {
  const m = raw.trim().match(/^(.*?)[\s,:-]*(?:(\d{1,2})\s*[x×*]\s*(\d{1,3})|[x×*]\s*(\d{1,3})|(\d{1,3})\s*(?:reps?|x))$/i);
  const name = m?.[1]?.trim();
  if (!m || !name) return null;
  const sets = m[2] ? Number(m[2]) : 1;
  const reps = Number(m[3] ?? m[4] ?? m[5]);
  if (!(sets > 0 && sets <= 20 && reps > 0)) return null;
  return { name, sets, reps };
}

const GUIDE_KEY = 'ascensis.setsGuideSeen';
type InputHandle = ComponentRef<typeof TextInput>;
/**
 * A set added from the exercise sheet takes focus once the sheet is gone: while it is
 * up it holds focus, and on web it hands focus back to its button as it closes. Web and
 * iOS report the close (`onDismiss`); Android may not, so there it waits the slide out.
 */
const fromSheet = (): Pick<NonNullable<FocusRequest>, 'afterSheet' | 'delayMs'> => (Platform.OS === 'android' ? { delayMs: 350 } : { afterSheet: true });

/** The three steps of logging strength work. Shown until dismissed, then a tap away. */
function SetsGuide({ onClose }: { onClose: () => void }) {
  const { t } = useT();
  return (
    <View style={styles.guide}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T variant="heading" style={{ flex: 1 }}>{t('a.sets.guideTitle')}</T>
        <IconButton name="close" label={t('a.sets.guideDone')} onPress={onClose} color={colors.textFaint} />
      </Row>
      {(['a.sets.guide1', 'a.sets.guide2', 'a.sets.guide3'] as const).map((key, i) => (
        <Row key={key} gap={space.sm} align="flex-start" style={{ marginTop: space.sm }}>
          <View style={styles.guideStep}><T variant="tiny" color={colors.gold}>{i + 1}</T></View>
          <T variant="small" style={{ flex: 1 }}>{t(key)}</T>
        </Row>
      ))}
      <Button label={t('a.sets.guideDone')} variant="ghost" small onPress={onClose} style={{ alignSelf: 'flex-start', marginTop: space.sm }} />
    </View>
  );
}

function Cell({ label, value, onChange, decimal, flex = 1, missing, inputRef }: { label: string; value: string; onChange: (v: string) => void; decimal?: boolean; flex?: number; missing?: boolean; inputRef?: (input: InputHandle | null) => void }) {
  // Keep what is being typed ("102." must stay "102.") and follow outside changes (copied sets, unit switch).
  const [text, setText] = useState(value);
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    if (Number(text || 0) !== Number(value || 0)) setText(value);
  }
  return (
    <View style={{ flex }}>
      <TextInput
        ref={inputRef}
        accessibilityLabel={trMaybe(label)}
        value={text}
        onChangeText={(t) => {
          const cleaned = t.replace(',', '.').replace(decimal ? /[^0-9.]/g : /[^0-9]/g, '').slice(0, 6);
          setText(cleaned);
          onChange(cleaned);
        }}
        keyboardType={decimal ? 'decimal-pad' : 'number-pad'}
        placeholder={trMaybe('0')}
        placeholderTextColor={colors.textFaint}
        selectionColor={colors.gold}
        style={[styles.cell, missing ? { borderColor: colors.warning } : null]}
      />
      <T variant="tiny" center>{label}</T>
    </View>
  );
}

/** Called from press handlers only. */
const restEnd = (sec: number) => Date.now() + sec * 1000;
/** Moves the end of a rest by `deltaSec` (−15 s, +15 s); never into the past. */
export const adjustRest = (rest: { until: number; total: number }, deltaSec: number) => ({ until: Math.max(Date.now(), rest.until + deltaSec * 1000), total: Math.max(15, rest.total + deltaSec) });

/** Effort for one set, 0–100. Empty clears it. The API converts it to the engine's RPE. */
const parseEffort = (v: string): number | null => (v === '' ? null : Math.min(100, Math.max(0, Math.round(Number(v)))));

/** Rest countdown shown after a set is added (A12). Time is wall-clock, so it survives re-renders and backgrounding. */
function RestTimer({ until, total, onDone, onAdjust }: { until: number; total: number; onDone: () => void; onAdjust: (deltaSec: number) => void }) {
  const { t } = useT();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, []);
  const left = Math.max(0, Math.ceil((until - now) / 1000));
  const done = left === 0;
  return (
    <View accessibilityLiveRegion="polite" style={[styles.rest, done ? { borderColor: colors.success } : null]}>
      <Icon name="clock" size={18} color={done ? colors.success : colors.gold} />
      <View style={{ flex: 1 }}>
        <T variant="bodyStrong" color={done ? colors.success : colors.text}>{done ? t('a.sets.restDone') : t('a.sets.rest', { time: `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` })}</T>
        <View style={[styles.restTrack]}><View style={[styles.restFill, { width: `${Math.round((1 - left / Math.max(1, total)) * 100)}%` }]} /></View>
      </View>
      {!done ? <Button label="−15s" variant="ghost" small onPress={() => onAdjust(-15)} /> : null}
      {!done ? <Button label="+15s" variant="ghost" small onPress={() => onAdjust(15)} /> : null}
      <IconButton name="close" label={done ? t('a.sets.dismissRest') : t('a.sets.skipRest')} onPress={onDone} color={colors.textFaint} />
    </View>
  );
}

/** The details CrossFit boards write next to a set. All optional. */
function SetOptions({ set, mode, tall, onChange }: { set: StrengthSet; mode: ExerciseMode; tall: boolean; onChange: (p: Partial<StrengthSet>) => void }) {
  const { t } = useT();
  const [tempo, setTempo] = useState(set.tempo ?? '');
  return (
    <View style={{ marginBottom: space.md, gap: space.sm }}>
      <View style={styles.chips}>
        {stylesFor(mode).map((style) => <Chip key={style} label={SET_STYLE_NAMES[style]} selected={set.style === style} onPress={() => onChange({ style: set.style === style ? null : style })} />)}
      </View>
      {mode === 'load' ? (
        <Row gap={space.sm} align="flex-start">
          <View style={{ flex: 1 }}><NumberField label={t('a.sets.percent')} unit="%" value={set.percent1rm ?? null} onChange={(v) => onChange({ percent1rm: v ? Math.min(SET_LIMITS.percent1rmMax, v) : null })} decimals={false} /></View>
          <View style={{ flex: 1 }}><Field label={t('a.sets.tempo')} value={tempo} onChangeText={(text) => { const next = text.toUpperCase(); setTempo(next); onChange({ tempo: TEMPO_PATTERN.test(next) ? next : null }); }} placeholder="31X1" maxLength={4} autoCapitalize="characters" /></View>
        </Row>
      ) : null}
      {tall ? <NumberField label={t('a.sets.height')} unit="cm" value={set.heightCm ?? null} onChange={(v) => onChange({ heightCm: v ? Math.min(SET_LIMITS.heightCmMax, v) : null })} decimals={false} /> : null}
      {mode === 'load' ? <Field label={t('a.sets.complex')} value={set.complex ?? ''} onChangeText={(complex) => onChange({ complex: complex || null })} placeholder={t('a.sets.complexPlaceholder')} maxLength={SET_LIMITS.complexMax} /> : null}
    </View>
  );
}

/**
 * Strength set editor: pick an exercise, then add sets. "Add set" copies the
 * previous set, so a typical 3×5 is three taps. A newly picked exercise is
 * pre-filled with its working sets from last time (A12). With `restSec`, a
 * rest timer starts each time a set is added.
 */
export type RestState = { until: number; total: number } | null;

export function SetsEditor({ sets, onChange, bodyweightOnly, compactPicker = false, restSec, rest: restProp, onRestChange }: {
  sets: StrengthSet[];
  onChange: (sets: StrengthSet[]) => void;
  bodyweightOnly?: boolean;
  compactPicker?: boolean;
  restSec?: number;
  /** With `onRestChange`, the caller owns the rest timer and shows it itself (the live screen's ring). */
  rest?: RestState;
  onRestChange?: (rest: RestState) => void;
}) {
  const { t } = useT();
  const [picking, setPicking] = useState(false);
  /** The set whose options (style, tempo, %1RM, height, complex) are open. */
  const [detail, setDetail] = useState<number | null>(null);
  const units = useUnits();
  const insets = useScreenInsets();
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customGroup, setCustomGroup] = useState<ExerciseDef['group']>('full_body');
  const [customMode, setCustomMode] = useState<ExerciseMode>('load');
  const [customMuscles, setCustomMuscles] = useState<MusclePick>(emptyPick());
  const customExercises = useCustomExercises((s) => s.items);
  const addCustomExercise = useCustomExercises((s) => s.add);
  const updateCustomExercise = useCustomExercises((s) => s.update);
  /** The custom exercise being edited (name and muscles), if any. */
  const [editing, setEditing] = useState<CustomExercise | null>(null);
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState(false);
  const openEdit = (e: CustomExercise) => {
    setEditing(e);
    setCustomName(e.name);
    setCustomMuscles({ primary: e.muscles ?? [], secondary: e.secondaryMuscles ?? [] });
    setEditError(false);
  };
  const closeEdit = () => {
    setEditing(null);
    setCustomName('');
    setCustomMuscles(emptyPick());
  };
  const saveEdit = () => {
    if (!editing?.id) return;
    setSaving(true);
    setEditError(false);
    updateCustomExercise(editing.id, { name: customName.trim(), muscles: customMuscles.primary, secondaryMuscles: customMuscles.secondary })
      .then(closeEdit)
      .catch(() => setEditError(true))
      .finally(() => setSaving(false));
  };

  const [restLocal, setRestLocal] = useState<RestState>(null);
  const controlled = onRestChange !== undefined;
  const rest = controlled ? restProp ?? null : restLocal;
  const setRest = (next: RestState) => (controlled ? onRestChange(next) : setRestLocal(next));
  const [lastTime, setLastTime] = useState<Record<string, string>>({});
  // First-time guide: open until dismissed once, then reopened from "How it works".
  const [guide, setGuide] = useState(false);
  useEffect(() => {
    void getSecret(GUIDE_KEY).then((seen) => { if (!seen) setGuide(true); }).catch(() => undefined);
  }, []);
  const closeGuide = () => {
    setGuide(false);
    void setSecret(GUIDE_KEY, '1').catch(() => undefined);
  };
  const parsedName = parseNameSets(customName);
  const exerciseKeys = [...new Set(sets.map((s) => s.exerciseKey))];
  const update = (index: number, patch: Partial<StrengthSet>) => onChange(sets.map((s, i) => (i === index ? { ...s, ...patch } : s)));
  // The first field of each set row, by index, so a newly added set can take the keyboard.
  const firstInputs = useRef(new Map<number, InputHandle>());
  const focusRequest = useRef<FocusRequest>(null);
  /** Bumped when the exercise sheet has finished closing, to serve a focus request waiting on it. */
  const [sheetClosed, setSheetClosed] = useState(0);
  // Only "add" actions ask for focus: the first render and template or watch fills never do.
  // Runs once the parent hands the new list back, after the new row's field has mounted.
  useEffect(() => {
    const request = focusRequest.current;
    const action = focusTarget(request, sets);
    if (action === 'wait' || !request || request.afterSheet) return;
    if (action === 'drop') {
      focusRequest.current = null;
      return;
    }
    const focus = () => {
      // Focusing the new field moves the keyboard off the old one; on web it also scrolls it into view.
      firstInputs.current.get(request.index)?.focus();
      focusRequest.current = null;
    };
    if (!request.delayMs) return focus();
    const id = setTimeout(focus, request.delayMs);
    return () => clearTimeout(id);
  }, [sets, sheetClosed]);
  const onSheetDismiss = () => {
    if (!focusRequest.current?.afterSheet) return;
    focusRequest.current = { ...focusRequest.current, afterSheet: false };
    setSheetClosed((n) => n + 1);
  };
  const addSet = (exerciseKey: string, sheet?: ReturnType<typeof fromSheet>) => {
    const last = [...sets].reverse().find((s) => s.exerciseKey === exerciseKey);
    const mode = getExercise(exerciseKey)?.mode ?? customExercises.find((e) => e.key === exerciseKey)?.mode;
    const next: StrengthSet = last ? { ...last, isWarmup: false } : { exerciseKey, reps: mode === 'hold' ? 1 : 0, weightKg: 0, holdSec: mode === 'hold' ? 0 : null };
    setDetail(null);
    // Keep sets of one exercise together.
    const added = insertSet(sets, next);
    onChange(added.sets);
    focusRequest.current = { index: added.index, exerciseKey, ...sheet };
    if (restSec && last) setRest({ until: restEnd(restSec), total: restSec });
  };

  /** Add a newly picked exercise, pre-filled from the last session that had it. */
  const addExercise = (exerciseKey: string) => {
    addSet(exerciseKey, fromSheet());
    const before = sets;
    void fetchLastSets([exerciseKey])
      .then(({ exercises }) => {
        const prev = exercises[exerciseKey];
        if (!prev?.sets.length) return;
        // Replaces the blank set just added. The lookup is one quick request; edits made in that instant are overwritten.
        onChange([...before, ...prev.sets.map((p) => ({ exerciseKey, reps: p.reps, weightKg: p.weightKg, holdSec: p.holdSec, distanceM: p.distanceM, calories: p.calories, isWarmup: false }))]);
        setLastTime((m) => ({ ...m, [exerciseKey]: prev.startedAt.slice(0, 10) }));
      })
      .catch(() => undefined);
  };

  const firstInputRef = (index: number) => (input: InputHandle | null) => {
    if (input) firstInputs.current.set(index, input);
    else firstInputs.current.delete(index);
  };

  const options = [...EXERCISES, ...customExercises].filter((e) => (!bodyweightOnly || e.mode !== 'load') && matchesExercise(e, search));
  const groups = [...new Set(options.map((e) => e.group))];

  return (
    <View style={{ marginBottom: space.lg }}>
      <Row style={{ justifyContent: 'space-between', marginBottom: space.sm }}>
        <T variant="label">{t('a.sets.title')}</T>
        {!guide ? <Button label={t('a.sets.guideOpen')} icon="book" variant="ghost" small onPress={() => setGuide(true)} /> : null}
      </Row>
      {guide ? <SetsGuide onClose={closeGuide} /> : null}
      {exerciseKeys.map((key) => {
        const exercise = getExercise(key) ?? customExercises.find((e) => e.key === key);
        return (
          <View key={key} style={styles.exercise}>
            <Row style={{ justifyContent: 'space-between', marginBottom: space.sm }}>
              <T variant="heading" style={{ flex: 1 }}>{exercise?.name ?? key}</T>
              <IconButton name="trash" label={t('a.sets.removeExercise', { name: exercise?.name ?? key })} onPress={() => { setDetail(null); onChange(sets.filter((s) => s.exerciseKey !== key)); }} color={colors.textFaint} />
            </Row>
            {sets.map((set, index) =>
              set.exerciseKey !== key ? null : (
                <View key={index}>
                <Row gap={space.sm} align="flex-start" style={{ marginBottom: space.sm }}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={trMaybe(set.isWarmup ? t('a.sets.warmupSet') : t('a.sets.workingSet'))}
                    onPress={() => update(index, { isWarmup: !set.isWarmup })}
                    style={[styles.setIndex, set.isWarmup ? { borderColor: colors.textFaint } : null]}>
                    <T variant="tiny" color={set.isWarmup ? colors.textFaint : colors.gold}>{set.isWarmup ? 'W' : sets.slice(0, index + 1).filter((s) => s.exerciseKey === key && !s.isWarmup).length}</T>
                  </Pressable>
                  {exercise?.mode === 'hold' ? (
                    <Cell label={t('a.sets.seconds')} value={set.holdSec ? String(set.holdSec) : ''} onChange={(v) => update(index, { holdSec: Number(v) || 0, reps: 1 })} missing={!isSetFilled(set)} inputRef={firstInputRef(index)} />
                  ) : exercise?.mode === 'cardio' ? (
                    <>
                      <Cell label={t('a.sets.metres')} value={set.distanceM ? String(set.distanceM) : ''} onChange={(v) => update(index, { distanceM: Number(v) || null, reps: Number(v) || set.calories ? 1 : 0 })} missing={!isSetFilled(set)} inputRef={firstInputRef(index)} />
                      <Cell label={t('a.sets.cals')} value={set.calories ? String(set.calories) : ''} onChange={(v) => update(index, { calories: Number(v) || null, reps: Number(v) || set.distanceM ? 1 : 0 })} missing={!isSetFilled(set)} />
                    </>
                  ) : (
                    <>
                      <Cell label={t('a.sets.reps')} value={set.reps ? String(set.reps) : ''} onChange={(v) => update(index, { reps: Number(v) || 0 })} missing={!isSetFilled(set)} inputRef={firstInputRef(index)} />
                      <Cell label={weightLabel(units.weight, exercise?.mode === 'bodyweight')} value={set.weightKg ? String(weightIn(set.weightKg, units.weight, 2)) : ''} onChange={(v) => update(index, { weightKg: parseWeight(Number(v) || 0, units.weight) })} decimal />
                      {getExercise(set.exerciseKey)?.carry ? <Cell label={t('a.sets.metres')} value={set.distanceM ? String(set.distanceM) : ''} onChange={(v) => update(index, { distanceM: Number(v) || null, reps: set.reps || (Number(v) ? 1 : 0) })} /> : null}
                    </>
                  )}
                  <Cell label={t('a.sets.rpe')} value={set.effort != null ? String(set.effort) : ''} onChange={(v) => update(index, { effort: parseEffort(v), rpe: undefined })} flex={0.75} />
                  {exercise?.mode !== 'cardio' ? <IconButton name="edit" label={t('a.sets.options')} onPress={() => setDetail(detail === index ? null : index)} color={set.style || set.tempo || set.percent1rm || set.heightCm || set.complex ? colors.gold : colors.textFaint} /> : null}
                  <IconButton name="close" label={t('a.sets.removeSet')} onPress={() => { setDetail(null); onChange(sets.filter((_, i) => i !== index)); }} color={colors.textFaint} />
                </Row>
                {detail === index ? <SetOptions set={set} mode={exercise?.mode ?? 'load'} tall={key.includes('box')} onChange={(p) => update(index, p)} /> : null}
                </View>
              ),
            )}
            {sets.some((s) => s.exerciseKey === key && !isSetFilled(s)) ? <T variant="tiny" color={colors.warning} style={{ marginBottom: space.xs }}>{exercise?.mode === 'hold' ? t('a.sets.emptyHold') : exercise?.mode === 'cardio' ? t('a.sets.emptyCardio') : t('a.sets.emptyReps')}</T> : null}
            {lastTime[key] ? <T variant="tiny" style={{ marginBottom: space.xs }}>{t('a.sets.prefilled', { date: lastTime[key] })}</T> : null}
            <Button label={t('a.sets.addSet')} icon="plus" variant="ghost" small onPress={() => addSet(key)} style={{ alignSelf: 'flex-start' }} />
          </View>
        );
      })}
      {rest && !controlled ? <RestTimer until={rest.until} total={rest.total} onDone={() => setRest(null)} onAdjust={(d) => setRest(adjustRest(rest, d))} /> : null}
      <Button label={exerciseKeys.length ? t('a.sets.addAnother') : t('a.sets.addFirst')} icon="plus" variant="secondary" onPress={() => { if (editing) closeEdit(); setPicking(true); }} />
      {exerciseKeys.length > 0 ? <T variant="tiny" style={{ marginTop: space.xs }}>{t('a.sets.warmupNote')}</T> : null}
      {exerciseKeys.length > 0 ? <T variant="tiny" style={{ marginTop: space.xs }}>{t('a.sets.rpeNote')}</T> : null}

      <Modal visible={picking} transparent animationType="slide" onRequestClose={() => setPicking(false)} onDismiss={onSheetDismiss} statusBarTranslucent>
        <KeyboardAvoidingView style={styles.sheetRoot} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('a.sets.closeBrowser')} style={StyleSheet.absoluteFill} onPress={() => setPicking(false)} />
        <View style={[styles.sheet, { marginTop: insets.top + space.xl }]}>
          <View style={styles.handle} />
          <View style={styles.pickerHeader}>
            <IconButton name="close" label={t('a.sets.closeBrowser')} onPress={() => setPicking(false)} />
            <T variant="title" style={{ flex: 1, textAlign: 'center' }}>{t('a.sets.exercises')}</T>
            {editing ? (
              <IconButton name="chevronLeft" label={t('a.sets.back')} onPress={closeEdit} />
            ) : (
              <IconButton name={creating ? 'chevronLeft' : 'plus'} label={creating ? t('a.sets.back') : t('a.sets.createCustom')} onPress={() => setCreating(!creating)} />
            )}
          </View>

          {editing ? (
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxxl + insets.bottom }}>
              <T variant="heading">{t('a.sets.editCustom', { name: editing.name })}</T>
              <T variant="small" style={{ marginTop: space.xs, marginBottom: space.lg }}>{t('a.sets.editNote')}</T>
              <View style={styles.createBox}>
                <Field label={t('a.sets.name')} value={customName} onChangeText={setCustomName} autoCorrect={false} />
                <MusclePicker value={customMuscles} onChange={setCustomMuscles} />
                {editError ? <T variant="small" color={colors.danger} style={{ marginTop: space.md }}>{t('a.sets.editOffline')}</T> : null}
                <Button label={t('a.sets.saveChanges')} disabled={customName.trim().length < 2} loading={saving} onPress={saveEdit} style={{ marginTop: space.lg }} />
              </View>
            </ScrollView>
          ) : creating ? (
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxxl + insets.bottom }}>
              <T variant="heading">{t('a.sets.createCustom')}</T>
              <T variant="small" style={{ marginTop: space.xs, marginBottom: space.lg }}>{t('a.sets.customNote')}</T>
              <View style={styles.createBox}>
                <Field label={t('a.sets.name')} value={customName} onChangeText={setCustomName} placeholder={t('a.sets.namePlaceholder')} autoCorrect={false} />
                <T variant="tiny" color={parsedName && customMode !== 'hold' ? colors.gold : colors.textMuted} style={{ marginTop: -space.xs, marginBottom: space.md }}>
                  {parsedName && customMode !== 'hold' ? t('a.sets.nameParsed', { name: parsedName.name, sets: parsedName.sets, reps: parsedName.reps }) : t('a.sets.nameOnly')}
                </T>
                <T variant="label" style={{ marginBottom: space.sm }}>{t('a.sets.category')}</T>
                <View style={styles.chips}>
                  {(['legs', 'push', 'pull', 'core', 'olympic', 'full_body'] as const).map((group) => <Chip key={group} label={GROUP_LABEL[group] ? t(GROUP_LABEL[group]) : group} selected={customGroup === group} onPress={() => setCustomGroup(group)} />)}
                </View>
                <T variant="label" style={{ marginBottom: space.sm, marginTop: space.md }}>{t('a.sets.trackAs')}</T>
                <View style={styles.chips}>
                  {(['load', 'bodyweight', 'hold', 'cardio'] as const).map((mode) => <Chip key={mode} label={t(`a.sets.mode.${mode}`)} selected={customMode === mode} onPress={() => setCustomMode(mode)} />)}
                </View>
                <View style={{ marginTop: space.lg }}>
                  <MusclePicker value={customMuscles} onChange={setCustomMuscles} />
                </View>
                <Button
                  label={t('a.sets.saveAdd')}
                  disabled={(parsedName && customMode !== 'hold' ? parsedName.name : customName).trim().length < 2}
                  onPress={() => {
                    const parsed = customMode !== 'hold' ? parsedName : null;
                    void addCustomExercise({ name: parsed?.name ?? customName.trim(), group: customGroup, mode: customMode, muscles: customMuscles.primary, secondaryMuscles: customMuscles.secondary }).then((created) => {
                      if (parsed) {
                        onChange([...sets, ...Array.from({ length: parsed.sets }, () => ({ exerciseKey: created.key, reps: parsed.reps, weightKg: 0, holdSec: null, isWarmup: false }))]);
                        focusRequest.current = { index: sets.length, exerciseKey: created.key, ...fromSheet() };
                      } else addSet(created.key, fromSheet());
                      setCustomName('');
                      setCustomMuscles(emptyPick());
                      setCreating(false);
                      setPicking(false);
                      setSearch('');
                    });
                  }}
                  style={{ marginTop: space.lg }}
                />
              </View>
            </ScrollView>
          ) : (
            <>
              <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: 112 + insets.bottom }}>
                {groups.map((group) => (
                  <View key={group} style={{ marginBottom: space.lg }}>
                    <T variant="label" style={{ marginBottom: space.sm }}>{GROUP_LABEL[group] ? t(GROUP_LABEL[group]) : group}</T>
                    <View style={styles.exerciseList}>
                      {options.filter((e) => e.group === group).map((e) => (
                        <Pressable
                          key={e.key}
                          accessibilityRole="button"
                          accessibilityLabel={t('a.sets.addExercise', { name: e.name })}
                          onPress={() => {
                            if (!exerciseKeys.includes(e.key)) addExercise(e.key);
                            setPicking(false);
                            setSearch('');
                          }}
                          style={({ pressed }) => [styles.exerciseOption, pressed ? { backgroundColor: colors.surfaceRaised } : null]}>
                          <View style={{ flex: 1 }}>
                            <T variant="heading">{e.name}</T>
                            <T variant="small">{t(`a.sets.focus.${e.mode}`)}</T>
                            <T variant="tiny">{e.benchmark ? t('a.sets.benchmark') : t('a.sets.strengthLog')}</T>
                          </View>
                          {'id' in e && e.id ? <IconButton name="edit" label={t('a.sets.editCustom', { name: e.name })} onPress={() => openEdit(e as CustomExercise)} /> : null}
                          {exerciseKeys.includes(e.key) ? <Icon name="check" color={colors.success} /> : <Icon name="chevronRight" color={colors.textFaint} />}
                        </Pressable>
                      ))}
                    </View>
                  </View>
                ))}
                {options.length === 0 ? <T variant="small" center style={{ paddingVertical: space.xl }}>{t('a.sets.noMatch', { search })}</T> : null}
                <Row gap={space.xs}><Icon name="ruler" size={14} color={colors.textMuted} /><T variant="tiny">{t('a.sets.benchmarkNote')}</T></Row>
              </ScrollView>
              <View style={[styles.searchDock, { paddingBottom: space.lg + insets.bottom }]}>
                <Field label={t('a.sets.search')} value={search} onChangeText={setSearch} autoCorrect={false} placeholder={t('a.sets.searchPlaceholder')} returnKeyType="search" />
              </View>
            </>
          )}
        </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  exercise: { borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line, borderRadius: radius.md, padding: space.md, marginBottom: space.md, backgroundColor: colors.surface },
  cell: { minHeight: 44, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.field, backgroundColor: colors.surfaceSunken, paddingHorizontal: space.xs, paddingVertical: space.sm, color: colors.text, fontSize: 16, textAlign: 'center', textAlignVertical: 'center' },
  setIndex: { width: 32, height: 44, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.goldDeep, alignItems: 'center', justifyContent: 'center' },
  sheetRoot: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.overlay },
  sheet: { flex: 1, maxHeight: '88%', backgroundColor: colors.bg, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, overflow: 'hidden' },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.lineStrong, marginTop: space.sm },
  rest: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.sm, marginBottom: space.md, borderWidth: 1, borderColor: colors.gold, borderRadius: radius.md, backgroundColor: colors.surface },
  restTrack: { height: 3, borderRadius: 2, backgroundColor: colors.line, marginTop: 4, overflow: 'hidden' },
  restFill: { height: 3, backgroundColor: colors.gold },
  pickerHeader: { minHeight: 60, paddingHorizontal: space.md, flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line, backgroundColor: colors.surface },
  exerciseList: { backgroundColor: colors.surface, borderRadius: radius.lg, overflow: 'hidden' },
  exerciseOption: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 92, paddingHorizontal: space.lg, paddingVertical: space.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  searchDock: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: space.lg, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, backgroundColor: colors.surface },
  createBox: { borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line, borderRadius: radius.md, padding: space.md, marginBottom: space.lg, backgroundColor: colors.surface },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  guide: { borderWidth: 1, borderColor: colors.goldDeep, borderRadius: radius.md, padding: space.md, marginBottom: space.md, backgroundColor: colors.surface },
  guideStep: { width: 22, height: 22, borderRadius: 11, borderWidth: 1, borderColor: colors.goldDeep, alignItems: 'center', justifyContent: 'center' },
});
