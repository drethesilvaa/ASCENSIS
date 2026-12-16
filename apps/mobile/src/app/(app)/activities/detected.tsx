import { ACTIVITY_TYPES, getActivityType } from '@ascensis/engine';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useActivities, useConfirmAllDetected, useConfirmDetected, useDetectedActivities, useDiscardDetected } from '@/api/hooks';
import type { DetectedActivity } from '@/api/types';
import { markDetectedSeen } from '@/components/game/DetectedActivitiesPrompt';
import { RouteMap } from '@/components/game/RouteMap';
import { EntryFooter, SheetGroup } from '@/components/session/EntryCard';
import { MetricGrid, sessionKicker, SessionCard, SessionPage, SessionSection, SummaryRing, ValueSheet } from '@/components/session/SessionKit';
import { activityIcon, Button, Chip, EmptyState, Field, Icon, Loading, Notice, Row, T, Text } from '@/components/ui';
import { formatClock, formatDate, formatNumber, formatTime } from '@/lib/format';
import { tr, trMaybe, useT } from '@/lib/i18n';
import { distanceIn, useUnits } from '@/lib/units';
import { healthProvider } from '@/services/health/provider';
import { colors, space } from '@/theme';
import { dialog } from '@/lib/dialog';

/** Types a held workout can become: sessions only, never daily totals, sleep, water or meals. */
const SESSION_TYPES = ACTIVITY_TYPES.filter((type) => type.category !== 'lifestyle' && type.key !== 'steps');

/** Offered first in the sport sheet when the athlete has no history yet. */
const COMMON_TYPES = ['running', 'cycling', 'strength_training', 'walking', 'swimming', 'hiit'];

/** "THU 3 DEC 12:20": when a card is added on its own. */
const when = (iso: string) => `${formatDate(iso)} ${formatTime(iso)}`;

/**
 * One held workout, laid out like an entry of "Log the week": the sport and when on a line
 * that opens a sheet (sport, title, note), then what the watch measured on the thin-line
 * grid. The measurements are the device's and cannot be changed, as for any import.
 * `last`: the only card left, so adding it opens the new session.
 */
function DetectedCard({ item, last, recentTypes }: { item: DetectedActivity; last: boolean; recentTypes: string[] }) {
  const { t } = useT();
  const units = useUnits();
  const confirm = useConfirmDetected();
  const discard = useDiscardDetected();
  const [typeKey, setTypeKey] = useState(item.typeKey);
  const [title, setTitle] = useState(item.title ?? '');
  const [notes, setNotes] = useState('');
  const [editing, setEditing] = useState(false);
  const [allSports, setAllSports] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const typeName = tr(getActivityType(typeKey)?.name ?? typeKey);
  // Like Log the week: the sports this athlete does first, every sport one tap away.
  const options = useMemo(() => {
    const all = [...SESSION_TYPES].sort((a, b) => tr(a.name).localeCompare(tr(b.name))).map((o) => o.key);
    if (allSports) return all;
    return [...new Set([typeKey, item.typeKey, ...recentTypes, ...COMMON_TYPES])].filter((k) => all.includes(k)).slice(0, 8);
  }, [allSports, typeKey, item.typeKey, recentTypes]);
  const line = sessionKicker([formatDate(item.startedAt), formatTime(item.startedAt), item.sourceApp]);

  const add = () => {
    setError(null);
    confirm.mutate(
      { id: item.id, typeKey: typeKey !== item.typeKey ? typeKey : undefined, title: title.trim() !== (item.title ?? '') ? title.trim() || null : undefined, notes: notes.trim() || undefined },
      {
        onSuccess: (res) => { if (last && res.activityId) router.replace(`/activities/${res.activityId}`); },
        onError: (e) => setError(errorMessage(e)),
      },
    );
  };

  const askDiscard = () =>
    dialog.alert(t('a.detected.discardTitle'), t('a.detected.discardBody', { provider: healthProvider.name }), [
      { text: t('a.detected.cancel'), style: 'cancel' },
      { text: t('a.detected.discard'), style: 'destructive', onPress: () => discard.mutate(item.id, { onError: (e) => setError(errorMessage(e)) }) },
    ]);

  const metrics = [
    { key: 'time', label: tr('TIME'), value: formatClock(item.durationSec) },
    ...(item.distanceKm ? [{ key: 'distance', label: tr('DISTANCE'), value: String(distanceIn(item.distanceKm, units.distance)), unit: units.distance }] : []),
    ...(item.avgHeartRate ? [{ key: 'hr', label: tr('AVG HEART RATE'), value: String(item.avgHeartRate), unit: 'bpm' }] : []),
    ...(item.elevationGainM ? [{ key: 'climb', label: tr('CLIMB'), value: String(item.elevationGainM), unit: 'm' }] : []),
  ];

  return (
    <SessionCard style={error ? { borderWidth: 1, borderColor: colors.danger } : undefined}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${title.trim() || typeName}, ${line}`}
        accessibilityHint={tr('Change the sport, title or note')}
        onPress={() => setEditing(true)}
        style={({ pressed }) => [styles.head, pressed ? { opacity: 0.7 } : null]}>
        <View style={styles.dot}><Icon name={activityIcon(typeKey)} size={20} color={colors.gold} /></View>
        <View style={{ flex: 1 }}>
          <T variant="heading" numberOfLines={1}>{title.trim() || typeName}</T>
          <Row gap={4} style={{ marginTop: 2 }}>
            <Text style={styles.line} numberOfLines={1}>{line}</Text>
            <Icon name="chevronDown" size={12} color={colors.lume} />
          </Row>
        </View>
      </Pressable>

      <View style={{ marginTop: space.md, marginHorizontal: -space.sm }}>
        <MetricGrid items={metrics} />
      </View>
      {item.route ? <View style={{ marginTop: space.md }}><RouteMap route={item.route} sport={item.typeKey} height={150} interactive={false} label={`${typeName}, ${formatDate(item.startedAt, false)}`} /></View> : null}
      {notes.trim() ? <T variant="small" style={{ marginTop: space.sm }}>{notes.trim()}</T> : null}
      {item.alsoFrom.length ? <T variant="tiny" color={colors.textMuted} style={{ marginTop: space.sm }}>{t('a.detected.also', { apps: item.alsoFrom.join(', ') })}</T> : null}
      {error ? <View style={{ marginTop: space.sm }}><Notice tone="danger">{error}</Notice></View> : null}

      <Row style={{ marginTop: space.md }}>
        <Button label={t('a.detected.discard')} variant="ghost" small loading={discard.isPending} disabled={confirm.isPending} onPress={askDiscard} style={{ flex: 1 }} />
        <Button label={t('a.detected.add')} icon="check" small loading={confirm.isPending} disabled={discard.isPending} onPress={add} style={{ flex: 2 }} />
      </Row>

      <ValueSheet visible={editing} title={typeName} onClose={() => setEditing(false)}>
        <SheetGroup label={tr('Sport')}>
          {options.map((k) => <Chip key={k} label={tr(getActivityType(k)?.name ?? k)} icon={activityIcon(k)} selected={k === typeKey} onPress={() => setTypeKey(k)} />)}
          {!allSports ? <Chip label={tr('More sports')} icon="more" onPress={() => setAllSports(true)} /> : null}
        </SheetGroup>
        <Field label={t('a.detected.name')} placeholder={t('a.detected.namePlaceholder')} value={title} onChangeText={setTitle} maxLength={80} />
        <Field label={t('a.detected.notes')} placeholder={t('a.detected.notesPlaceholder')} value={notes} onChangeText={setNotes} maxLength={2000} multiline style={{ minHeight: 88, paddingTop: space.md, textAlignVertical: 'top' }} />
      </ValueSheet>
    </SessionCard>
  );
}

/** "New activities": watch sessions found in Apple Health / Health Connect, waiting to be added or discarded. */
export default function DetectedActivities() {
  const { t } = useT();
  const units = useUnits();
  const list = useDetectedActivities();
  // Why the pop-up could not add it.
  const { problem } = useLocalSearchParams<{ problem?: string }>();
  const recent = useActivities();
  const recentTypes = useMemo(() => [...new Set((recent.data?.items ?? []).map((a) => a.typeKey))].filter((k) => SESSION_TYPES.some((t) => t.key === k)).slice(0, 6), [recent.data]);
  const addAll = useConfirmAllDetected();
  const items = list.data?.items ?? [];
  // Seen here: the "New activity detected" sheet does not announce them again after leaving.
  const ids = items.map((i) => i.id).join(',');
  useEffect(() => { if (ids) markDetectedSeen(ids.split(',')); }, [ids]);

  const total = items.reduce((s, i) => s + i.durationSec, 0);
  const distance = items.reduce((s, i) => s + (i.distanceKm ?? 0), 0);
  const count = items.length;
  const sessions = count === 1 ? tr('1 session') : tr('{count} sessions', { count });
  const firstAuto = items.filter((i) => !i.needsAttention).map((i) => i.autoConfirmAt).sort()[0];

  return (
    <SessionPage
      header={{
        typeKey: items[0]?.typeKey ?? 'running',
        title: t('a.detected.title'),
        kicker: sessionKicker([healthProvider.name, sessions]),
        pill: count ? { label: tr('{count} TO REVIEW', { count }), tone: colors.gold } : { label: tr('DONE'), tone: colors.success },
        leading: 'back',
        onLeading: () => router.back(),
      }}
      refreshing={list.isRefetching}
      onRefresh={() => void list.refetch()}
      footer={count > 1 ? (
        <EntryFooter missing={firstAuto ? t('a.detected.auto', { when: when(firstAuto) }) : null}>
          <Button label={`${t('a.detected.addAll')} (${count})`} icon="check" loading={addAll.isPending} onPress={() => addAll.mutate()} />
        </EntryFooter>
      ) : undefined}>
      {problem ? <Notice tone="danger" title={t('a.detected.addFailed')}>{trMaybe(problem)}</Notice> : null}
      {list.isLoading ? <Loading /> : list.error ? <Notice tone="danger">{errorMessage(list.error)}</Notice> : count === 0 ? (
        <EmptyState icon="check" title={t('a.detected.emptyTitle')} body={t('a.detected.emptyBody')} />
      ) : (
        <>
          {addAll.data?.skipped ? <Notice tone="danger">{t('a.detected.skipped')}</Notice> : null}
          {addAll.error ? <Notice tone="danger">{errorMessage(addAll.error)}</Notice> : null}
          <SummaryRing size={200} label={tr('TOTAL TIME')} value={formatClock(total)} sub={[sessions, distance ? `${formatNumber(distanceIn(distance, units.distance, 1))} ${units.distance}` : null].filter(Boolean).join(' · ')} />
          <SessionSection label={tr('Sessions')}>
            <View style={{ gap: space.md }}>
              {items.map((item) => <DetectedCard key={item.id} item={item} last={count === 1} recentTypes={recentTypes} />)}
            </View>
          </SessionSection>
          <T variant="tiny" color={colors.textMuted} center>{t('a.detected.subtitle', { provider: healthProvider.name })}</T>
          {count === 1 && firstAuto ? <T variant="tiny" color={colors.textMuted} center>{t('a.detected.auto', { when: when(firstAuto) })}</T> : null}
        </>
      )}
    </SessionPage>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  dot: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.lumeSoft },
  line: { fontSize: 11, fontWeight: '600', letterSpacing: 1.5, color: colors.lume, flexShrink: 1 },
});
