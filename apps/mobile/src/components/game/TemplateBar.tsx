import type { StrengthSet } from '@ascensis/engine';
import { useState } from 'react';
import { View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useCreateTemplate, useDeleteTemplate, useTemplates, useUseTemplate, type WorkoutTemplate } from '@/api/training';
import { Button, Chip, Field, IconButton, Notice, Row, T } from '@/components/ui';
import { useT, trMaybe } from '@/lib/i18n';
import { colors, space } from '@/theme';

/** Template payload → editable sets. */
export function setsFromTemplate(t: WorkoutTemplate): StrengthSet[] {
  return t.payload.exercises.flatMap((e) => e.sets.map((s) => ({ exerciseKey: e.exerciseKey, reps: s.reps, weightKg: s.weightKg ?? 0, holdSec: s.holdSec ?? null, distanceM: s.distanceM ?? null, calories: s.calories ?? null, isWarmup: false })));
}

export function payloadFrom(sets: StrengthSet[]): WorkoutTemplate['payload'] {
  const order = [...new Set(sets.map((s) => s.exerciseKey))];
  return {
    exercises: order.map((exerciseKey) => ({
      exerciseKey,
      sets: sets.filter((s) => s.exerciseKey === exerciseKey && !s.isWarmup).map((s) => ({ reps: s.reps, ...(s.weightKg ? { weightKg: s.weightKg } : {}), ...(s.holdSec ? { holdSec: s.holdSec } : {}), ...(s.distanceM ? { distanceM: s.distanceM } : {}), ...(s.calories ? { calories: s.calories } : {}) })),
    })).filter((e) => e.sets.length > 0),
  };
}

/**
 * Workout templates (A12, report F10/H01): start a routine in one tap, or save
 * the sets on screen as one. Applying a template replaces the sets only when
 * none have been entered yet.
 */
export function TemplateBar({ typeKey, sets, onApply }: { typeKey: string; sets: StrengthSet[]; onApply: (sets: StrengthSet[], template: WorkoutTemplate) => void }) {
  const templates = useTemplates();
  const create = useCreateTemplate();
  const used = useUseTemplate();
  const remove = useDeleteTemplate();
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState('');
  const [editing, setEditing] = useState(false);
  const { t } = useT();
  const mine = (templates.data?.items ?? []).filter((tpl) => tpl.typeKey === typeKey);
  const payload = payloadFrom(sets);

  return (
    <View style={{ marginBottom: space.lg }}>
      {mine.length > 0 ? (
        <>
          <Row style={{ justifyContent: 'space-between' }}>
            <T variant="label" style={{ marginBottom: space.sm }}>{t('a.tpl.title')}</T>
            <Button label={editing ? t('a.common.done') : t('a.common.edit')} variant="ghost" small onPress={() => setEditing(!editing)} />
          </Row>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
            {mine.map((tpl) =>
              editing ? (
                <Row key={tpl.id} gap={0}>
                  <Chip label={tpl.name} />
                  <IconButton name="trash" label={t('a.tpl.delete', { name: tpl.name })} color={colors.textFaint} onPress={() => remove.mutate(tpl.id)} />
                </Row>
              ) : (
                <Chip
                  key={tpl.id}
                  label={tpl.name}
                  icon="dumbbell"
                  onPress={() => {
                    onApply(setsFromTemplate(tpl), tpl);
                    used.mutate(tpl.id);
                  }}
                />
              ),
            )}
          </View>
          {sets.length > 0 && !editing ? <T variant="tiny" style={{ marginTop: space.xs }}>{t('a.tpl.replaceNote')}</T> : null}
        </>
      ) : null}
      {payload.exercises.length > 0 ? (
        saving ? (
          <View style={{ marginTop: space.md }}>
            {create.error ? <Notice tone="danger">{errorMessage(create.error)}</Notice> : null}
            <Field label={t('a.tpl.name')} value={name} onChangeText={setName} placeholder={trMaybe('Push day')} autoFocus />
            <Row gap={space.sm}>
              <Button label={t('a.common.cancel')} variant="ghost" small onPress={() => setSaving(false)} />
              <Button
                label={t('a.tpl.save')}
                small
                disabled={!name.trim()}
                loading={create.isPending}
                onPress={() => create.mutate({ name: name.trim(), typeKey, payload, restSec: null }, { onSuccess: () => { setSaving(false); setName(''); } })}
              />
            </Row>
          </View>
        ) : (
          <Button label={t('a.tpl.saveCurrent')} icon="plus" variant="ghost" small onPress={() => setSaving(true)} style={{ alignSelf: 'flex-start', marginTop: space.sm }} />
        )
      ) : null}
    </View>
  );
}
