import { EXERCISES, getExercise, type ExerciseDef, type ExerciseMode, type StrengthSet } from '@ascensis/engine';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Button, Chip, Field, Icon, IconButton, Row, T } from '@/components/ui';
import { colors, radius, space } from '@/theme';
import { useCustomExercises } from '@/stores/exercises';

const GROUP_LABEL: Record<string, string> = { legs: 'Legs', push: 'Push', pull: 'Pull', core: 'Core', olympic: 'Olympic', full_body: 'Full body' };

function Cell({ label, value, onChange, decimal }: { label: string; value: string; onChange: (v: string) => void; decimal?: boolean }) {
  return (
    <View style={{ flex: 1 }}>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={(t) => onChange(t.replace(',', '.').replace(decimal ? /[^0-9.]/g : /[^0-9]/g, '').slice(0, 6))}
        keyboardType={decimal ? 'decimal-pad' : 'number-pad'}
        placeholder="0"
        placeholderTextColor={colors.textFaint}
        selectionColor={colors.gold}
        style={styles.cell}
      />
      <T variant="tiny" center>{label}</T>
    </View>
  );
}

/**
 * Strength set editor: pick an exercise, then add sets. "Add set" copies the
 * previous set, so a typical 3×5 is three taps.
 */
export function SetsEditor({ sets, onChange, bodyweightOnly, compactPicker = false }: { sets: StrengthSet[]; onChange: (sets: StrengthSet[]) => void; bodyweightOnly?: boolean; compactPicker?: boolean }) {
  const [picking, setPicking] = useState(false);
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customGroup, setCustomGroup] = useState<ExerciseDef['group']>('full_body');
  const [customMode, setCustomMode] = useState<ExerciseMode>('load');
  const customExercises = useCustomExercises((s) => s.items);
  const addCustomExercise = useCustomExercises((s) => s.add);

  const exerciseKeys = [...new Set(sets.map((s) => s.exerciseKey))];
  const update = (index: number, patch: Partial<StrengthSet>) => onChange(sets.map((s, i) => (i === index ? { ...s, ...patch } : s)));
  const addSet = (exerciseKey: string) => {
    const last = [...sets].reverse().find((s) => s.exerciseKey === exerciseKey);
    const mode = getExercise(exerciseKey)?.mode ?? customExercises.find((e) => e.key === exerciseKey)?.mode;
    const next: StrengthSet = last ? { ...last, isWarmup: false } : { exerciseKey, reps: mode === 'hold' ? 1 : 0, weightKg: 0, holdSec: mode === 'hold' ? 0 : null };
    // Keep sets of one exercise together.
    const lastIndex = sets.map((s) => s.exerciseKey).lastIndexOf(exerciseKey);
    onChange(lastIndex === -1 ? [...sets, next] : [...sets.slice(0, lastIndex + 1), next, ...sets.slice(lastIndex + 1)]);
  };

  const options = [...EXERCISES, ...customExercises].filter((e) => (!bodyweightOnly || e.mode !== 'load') && e.name.toLowerCase().includes(search.trim().toLowerCase()));
  const groups = [...new Set(options.map((e) => e.group))];

  return (
    <View style={{ marginBottom: space.lg }}>
      <T variant="label" style={{ marginBottom: space.sm }}>Exercises and sets</T>
      {exerciseKeys.map((key) => {
        const exercise = getExercise(key) ?? customExercises.find((e) => e.key === key);
        return (
          <View key={key} style={styles.exercise}>
            <Row style={{ justifyContent: 'space-between', marginBottom: space.sm }}>
              <T variant="heading" style={{ flex: 1 }}>{exercise?.name ?? key}</T>
              <IconButton name="trash" label={`Remove ${exercise?.name}`} onPress={() => onChange(sets.filter((s) => s.exerciseKey !== key))} color={colors.textFaint} />
            </Row>
            {sets.map((set, index) =>
              set.exerciseKey !== key ? null : (
                <Row key={index} gap={space.sm} align="flex-start" style={{ marginBottom: space.sm }}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={set.isWarmup ? 'Warm-up set. Tap to mark as a working set.' : 'Working set. Tap to mark as warm-up.'}
                    onPress={() => update(index, { isWarmup: !set.isWarmup })}
                    style={[styles.setIndex, set.isWarmup ? { borderColor: colors.textFaint } : null]}>
                    <T variant="tiny" color={set.isWarmup ? colors.textFaint : colors.gold}>{set.isWarmup ? 'W' : sets.slice(0, index + 1).filter((s) => s.exerciseKey === key && !s.isWarmup).length}</T>
                  </Pressable>
                  {exercise?.mode === 'hold' ? (
                    <Cell label="seconds held" value={set.holdSec ? String(set.holdSec) : ''} onChange={(v) => update(index, { holdSec: Number(v) || 0, reps: 1 })} />
                  ) : (
                    <>
                      <Cell label="reps" value={set.reps ? String(set.reps) : ''} onChange={(v) => update(index, { reps: Number(v) || 0 })} />
                      <Cell label={exercise?.mode === 'bodyweight' ? '+ kg (optional)' : 'kg'} value={set.weightKg ? String(set.weightKg) : ''} onChange={(v) => update(index, { weightKg: Number(v) || 0 })} decimal />
                    </>
                  )}
                  <IconButton name="close" label="Remove set" onPress={() => onChange(sets.filter((_, i) => i !== index))} color={colors.textFaint} />
                </Row>
              ),
            )}
            <Button label="Add set" icon="plus" variant="ghost" small onPress={() => addSet(key)} style={{ alignSelf: 'flex-start' }} />
          </View>
        );
      })}
      <Button label={exerciseKeys.length ? 'Add another exercise' : 'Add an exercise'} icon="plus" variant="secondary" onPress={() => setPicking(true)} />
      {exerciseKeys.length > 0 ? <T variant="tiny" style={{ marginTop: space.xs }}>Tap a set number to mark it as a warm-up. Warm-ups are kept but never used to estimate your max.</T> : null}

      <Modal visible={picking} animationType="fade" onRequestClose={() => setPicking(false)} transparent statusBarTranslucent>
        <View style={styles.overlay}>
          <View style={[styles.sheet, { maxHeight: compactPicker ? '58%' : '72%' }]}>
          <Row style={{ justifyContent: 'space-between', marginBottom: space.md }}>
            <T variant="title">Choose an exercise</T>
            <IconButton name="close" label="Close" onPress={() => setPicking(false)} />
          </Row>
          <Field label="Search" value={search} onChangeText={setSearch} autoCorrect={false} placeholder="Squat, pull-up, plank…" />
          <Button label={creating ? 'Back to exercise list' : 'Create a custom exercise'} icon={creating ? 'chevronLeft' : 'plus'} variant="secondary" small onPress={() => setCreating(!creating)} style={{ marginBottom: space.md }} />
          {creating ? (
            <View style={styles.createBox}>
              <T variant="heading">Your exercise</T>
              <Field label="Name" value={customName} onChangeText={setCustomName} placeholder="Cable lateral raise" autoCorrect={false} />
              <T variant="label" style={{ marginBottom: space.sm }}>Category</T>
              <View style={styles.chips}>
                {(['legs', 'push', 'pull', 'core', 'olympic', 'full_body'] as const).map((group) => <Chip key={group} label={GROUP_LABEL[group] ?? group} selected={customGroup === group} onPress={() => setCustomGroup(group)} />)}
              </View>
              <T variant="label" style={{ marginBottom: space.sm, marginTop: space.md }}>Track as</T>
              <View style={styles.chips}>
                {([['load', 'Weight + reps'], ['bodyweight', 'Reps only'], ['hold', 'Time held']] as const).map(([mode, label]) => <Chip key={mode} label={label} selected={customMode === mode} onPress={() => setCustomMode(mode)} />)}
              </View>
              <Button
                label="Save and add exercise"
                disabled={!customName.trim()}
                onPress={() => {
                  void addCustomExercise({ name: customName.trim(), group: customGroup, mode: customMode }).then((created) => {
                    addSet(created.key);
                    setCustomName('');
                    setCreating(false);
                    setPicking(false);
                    setSearch('');
                  });
                }}
                style={{ marginTop: space.lg }}
              />
              <T variant="tiny" style={{ marginTop: space.sm }}>Custom exercises are saved on this phone and available offline.</T>
            </View>
          ) : null}
          {!creating ? <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            {groups.map((group) => (
              <View key={group} style={{ marginBottom: space.lg }}>
                <T variant="label" style={{ marginBottom: space.sm }}>{GROUP_LABEL[group] ?? group}</T>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                  {options.filter((e) => e.group === group).map((e) => (
                    <Chip
                      key={e.key}
                      label={e.name}
                      icon={e.benchmark ? 'ruler' : undefined}
                      selected={exerciseKeys.includes(e.key)}
                      onPress={() => {
                        if (!exerciseKeys.includes(e.key)) addSet(e.key);
                        setPicking(false);
                        setSearch('');
                      }}
                    />
                  ))}
                </View>
              </View>
            ))}
            {options.length === 0 ? <T variant="small" center>No exercise matches “{search}”.</T> : null}
            <Row gap={space.xs} style={{ marginBottom: space.xxl }}><Icon name="ruler" size={14} color={colors.textMuted} /><T variant="tiny">Benchmark exercises: their sets also count as evidence for your attributes.</T></Row>
          </ScrollView> : null}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  exercise: { borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line, borderRadius: radius.md, padding: space.md, marginBottom: space.md, backgroundColor: colors.surface },
  cell: { minHeight: 44, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surfaceSunken, color: colors.text, fontSize: 16, textAlign: 'center' },
  setIndex: { width: 32, height: 44, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.goldDeep, alignItems: 'center', justifyContent: 'center' },
  overlay: { flex: 1, justifyContent: 'flex-end' },
  sheet: { backgroundColor: colors.bg, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, borderTopWidth: 1, borderTopColor: colors.line, padding: space.lg, paddingTop: space.xl },
  createBox: { borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line, borderRadius: radius.md, padding: space.md, marginBottom: space.lg, backgroundColor: colors.surface },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
