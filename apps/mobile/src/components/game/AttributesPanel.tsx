import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { AttributeResult } from '@ascensis/engine';
import type { Overview } from '@/api/types';
import { Card, EmptyState, Icon, ProgressBar, Row, Segmented, T, attributeIcon, type IconName } from '@/components/ui';
import { starterTestFor, testLogistics } from '@ascensis/engine';
import { useTrainingPreferences } from '@/api/training';
import { testHref, trackPromptTap, usePromptSeen } from '@/lib/assessmentLinks';
import { trMaybe, useT } from '@/lib/i18n';
import { colors, confidenceColor, confidenceLabel, space } from '@/theme';

type Layer = 'core' | 'specialization' | 'lifestyle' | 'mind';

const LAYERS: { value: Layer; label: string }[] = [
  { value: 'core', label: 'Physical' },
  { value: 'specialization', label: 'Discipline' },
  { value: 'lifestyle', label: 'Lifestyle' },
  { value: 'mind', label: 'Mind' },
];

const ABOUT: Record<Layer, string> = {
  core: 'General capacities, measured the same way whatever your sport.',
  specialization: 'Qualities of the disciplines you practise. Each discipline has its own power.',
  lifestyle: 'Consistency of habits. These are not athletic measurements, and rest counts in your favour.',
  mind: 'Puzzles solved in the app. Harder puzzles count for more. Not part of your power.',
};

const COLOR: Record<Layer, string> = { core: colors.gold, specialization: colors.lume, lifestyle: colors.success, mind: colors.lume };

const open = (a: AttributeResult) => router.push(`/attributes/${a.key}`);
const hasPeak = (a: AttributeResult) => a.peak !== null && a.current !== null && a.peak - a.current >= 1;

/**
 * One assessed attribute on a single compact row: name and tier on the left,
 * a short bar (peak as a tick) and the score on the right.
 */
function AttributeRow({ attribute: a, color, first }: { attribute: AttributeResult; color: string; first: boolean }) {
  const icon: IconName = a.layer === 'specialization' ? 'sparkle' : attributeIcon(a.key);
  const score = Math.round(a.current!);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={trMaybe(`${a.name}: ${score}, ${confidenceLabel[a.confidenceLevel]}`)}
      onPress={() => open(a)}
      style={({ pressed }) => [styles.row, first ? null : styles.divider, pressed ? { opacity: 0.6 } : null]}>
      <Icon name={icon} size={18} color={color} />
      <View style={{ flex: 1 }}>
        <Row gap={6}>
          <T variant="bodyStrong" numberOfLines={1} style={{ flexShrink: 1 }}>{a.name}</T>
          {a.needsReassessment ? <Icon name="refresh" size={13} color={colors.warning} /> : null}
        </Row>
        <T variant="tiny" numberOfLines={1}>
          <T variant="tiny" color={confidenceColor[a.confidenceLevel]}>{confidenceLabel[a.confidenceLevel]}</T>
          {a.masteryTier !== 'Untested' ? <>{' · '}<T variant="tiny">{a.masteryTier}</T></> : null}
          {hasPeak(a) ? <>{' · '}<T variant="tiny">{`Peak ${Math.round(a.peak!)}`}</T></> : null}
        </T>
      </View>
      <View style={styles.bar}>
        <ProgressBar value={a.current ?? 0} marker={hasPeak(a) ? a.peak : null} color={color} />
      </View>
      <T variant="numberSmall" style={styles.score}>{score}</T>
    </Pressable>
  );
}

/** Attributes with no measurement yet: one short line each, so they don't push measured ones off screen. */
function Unassessed({ items }: { items: AttributeResult[] }) {
  const { t } = useT();
  const prefs = useTrainingPreferences().data;
  // Each row opens the one starter test for that attribute (R1); attributes without one open their page.
  const testFor = (a: AttributeResult) => starterTestFor(a.key, { adaptive: prefs?.adaptiveAthlete ?? false, notApplicable: prefs?.notApplicableAttributes ?? [] });
  usePromptSeen('attribute', null, items.some((a) => !!testFor(a)));
  if (items.length === 0) return null;
  return (
    <View style={{ marginTop: space.lg }}>
      <T variant="label" color={colors.textMuted} style={{ marginBottom: space.sm }}>{`Not assessed (${items.length})`}</T>
      <Card style={{ paddingVertical: space.xs }}>
        {items.map((a, i) => {
          const test = testFor(a);
          const minutes = test ? (testLogistics(test)?.minutes ?? 2) : 0;
          return (
            <Pressable
              key={a.key}
              accessibilityRole="button"
              accessibilityLabel={test ? t('a.unlock.a11y', { name: a.name, min: minutes }) : trMaybe(`${a.name}: not assessed`)}
              onPress={() => {
                if (!test) return open(a);
                trackPromptTap('attribute', 'test', a.key);
                router.push(testHref(test, 'attribute'));
              }}
              style={({ pressed }) => [styles.slim, i === 0 ? null : styles.divider, pressed ? { opacity: 0.6 } : null]}>
              <Icon name={a.layer === 'specialization' ? 'sparkle' : attributeIcon(a.key)} size={16} color={colors.textFaint} />
              <View style={{ flex: 1 }}>
                <T variant="body" color={colors.textMuted} numberOfLines={1}>{a.name}</T>
                {test ? <T variant="tiny" numberOfLines={1}>{t('a.unlock.hint', { min: minutes })}</T> : null}
              </View>
              {test ? <Icon name="lock" size={14} color={colors.gold} /> : null}
              <T variant="small" color={colors.gold}>{test ? t('a.unlock.label') : 'Assess'}</T>
              <Icon name="chevronRight" size={14} color={colors.gold} />
            </Pressable>
          );
        })}
      </Card>
    </View>
  );
}

function AttributeList({ items, color }: { items: AttributeResult[]; color: string }) {
  return <>{items.map((a, i) => <AttributeRow key={a.key} attribute={a} color={color} first={i === 0} />)}</>;
}

/** Attribute rows by layer (physical, discipline, lifestyle, mind). Each row opens its attribute page. */
export function AttributesPanel({ overview: o }: { overview: Overview }) {
  const [layer, setLayer] = useState<Layer>('core');
  const all = o.attributes.filter((a) => a.layer === layer);
  const assessed = all.filter((a) => a.current !== null);
  const missing = all.filter((a) => a.current === null);
  const retest = assessed.filter((a) => a.needsReassessment).length;
  const color = COLOR[layer];
  const groups = layer === 'specialization'
    ? o.power.specializations.map((s) => ({ key: s.disciplineKey, name: s.name, power: s.power, items: assessed.filter((a) => a.disciplineKey === s.disciplineKey) }))
    : null;

  return (
    <>
      <Segmented<Layer> value={layer} onChange={setLayer} options={LAYERS} />

      {all.length > 0 ? (
        <Row gap={space.sm} style={{ marginTop: space.md, marginBottom: space.sm, flexWrap: 'wrap' }}>
          <T variant="small" color={colors.text}>{`${assessed.length} of ${all.length} assessed`}</T>
          {retest > 0 ? (
            <Row gap={4}>
              <Icon name="refresh" size={13} color={colors.warning} />
              <T variant="small" color={colors.warning}>{`${retest} to re-test`}</T>
            </Row>
          ) : null}
        </Row>
      ) : <View style={{ height: space.md }} />}

      {groups ? (
        groups.length === 0 ? (
          <Card><EmptyState icon="compass" title="No discipline yet" body="Log an activity or add a discipline in your profile, and its attributes appear here." action="Edit disciplines" onAction={() => router.push('/profile/edit')} /></Card>
        ) : (
          groups.filter((g) => g.items.length > 0).map((g) => (
            <Card key={g.key} style={{ marginBottom: space.md, paddingVertical: space.xs }}>
              <Row style={{ justifyContent: 'space-between', paddingVertical: space.sm }}>
                <T variant="heading" style={{ flex: 1 }} numberOfLines={1}>{g.name}</T>
                <T variant="numberSmall" color={colors.gold}>{g.power}</T>
              </Row>
              <View style={styles.divider} />
              <AttributeList items={g.items} color={color} />
            </Card>
          ))
        )
      ) : assessed.length > 0 ? (
        <Card style={{ paddingVertical: space.xs }}>
          <AttributeList items={assessed} color={color} />
        </Card>
      ) : null}

      <Unassessed items={missing} />

      <T variant="tiny" style={{ marginTop: space.lg }}>
        {ABOUT[layer]}{' '}<T variant="tiny">The bar is where you are now; the tick is your peak.</T>{' '}<T variant="tiny">Tap an attribute for its history and how it is measured.</T>
      </T>
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, minHeight: 56 },
  slim: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm, minHeight: 44 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  bar: { width: 72 },
  score: { width: 34, textAlign: 'right' },
});
