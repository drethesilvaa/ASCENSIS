import { useState } from 'react';
import { Alert, Platform, useWindowDimensions, View } from 'react-native';
import { errorMessage } from '@/api/client';
import { type StaffReport, useRemoveReportedPhoto, useReportDecision, useStaffReports } from '@/api/staff';
import { EventPhoto } from '@/components/game/EventPhoto';
import { SnoozeButton } from '@/components/staff/actions';
import { Async, Button, Card, EmptyState, Notice, Pill, Row, Screen, Segmented, T } from '@/components/ui';
import { colors, space } from '@/theme';
import { dateLocale, trMaybe } from '@/lib/i18n';

const CATEGORY: Record<string, string> = { harassment: 'Harassment', spam: 'Spam', unsafe: 'Unsafe', impersonation: 'Impersonation', other: 'Other' };
const STATUS_COLOR: Record<StaffReport['status'], string> = { open: colors.warning, triaged: colors.warning, resolved: colors.success, dismissed: colors.textFaint };
const who = (p: StaffReport['reporter']) => p.player?.name ? `${p.player.name} (${p.email})` : p.email;

/**
 * Reports about athletes, their posts and their photos. Staff resolve them
 * (action taken), dismiss them, or take a reported photo down.
 */
export default function StaffReports() {
  const [status, setStatus] = useState<'open' | 'all'>('open');
  const reports = useStaffReports(status);
  const decision = useReportDecision();
  const removal = useRemoveReportedPhoto();
  const { width } = useWindowDimensions();

  const removePhoto = (id: string) =>
    Alert.alert(trMaybe('Remove this photo?'), trMaybe('It is deleted for good. Every open report about it is resolved, and the athlete is told a photo broke the rules.'), [
      { text: trMaybe('Cancel'), style: 'cancel' },
      { text: trMaybe('Remove photo'), style: 'destructive', onPress: () => removal.mutate({ id }) },
    ]);

  const decide = (id: string, outcome: 'resolved' | 'dismissed') => {
    const title = outcome === 'resolved' ? 'Mark as resolved?' : 'Dismiss this report?';
    const message = outcome === 'resolved' ? 'Use this when you took action, such as removing content or contacting the user.' : 'Use this when nothing breaks the rules.';
    if (Platform.OS === 'ios') {
      Alert.prompt(trMaybe(title), trMaybe(`${message} Add an optional private note.`), [
        { text: trMaybe('Cancel'), style: 'cancel' },
        { text: trMaybe(outcome === 'resolved' ? 'Resolve' : 'Dismiss'), onPress: (note?: string) => decision.mutate({ id, status: outcome, note: note?.trim() || undefined }) },
      ], 'plain-text');
      return;
    }
    Alert.alert(title, message, [
      { text: 'Cancel', style: 'cancel' },
      { text: outcome === 'resolved' ? 'Resolve' : 'Dismiss', onPress: () => decision.mutate({ id, status: outcome }) },
    ]);
  };

  return (
    <Screen title="Reports" subtitle="Athletes, posts and photos reported by users" back refreshing={reports.isRefetching} onRefresh={() => void reports.refetch()}>
      <Segmented options={[{ value: 'open', label: 'Waiting' }, { value: 'all', label: 'All' }]} value={status} onChange={setStatus} />
      {(decision.error ?? removal.error) ? <View style={{ marginTop: space.md }}><Notice tone="danger">{errorMessage(decision.error ?? removal.error)}</Notice></View> : null}
      <View style={{ height: space.md }} />
      <Async query={reports} empty={<EmptyState icon="check" title="No reports" body={status === 'open' ? 'Nothing is waiting. New reports also arrive as notifications.' : 'No user has been reported yet.'} />}>
        {(items) => <>
          {items.map((r) => {
            const open = r.status === 'open' || r.status === 'triaged';
            return (
              <Card key={r.id} style={{ marginBottom: space.md }}>
                <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <View style={{ flex: 1 }}>
                    <T variant="heading">{who(r.reported)}</T>
                    <T variant="tiny">{`Reported by ${who(r.reporter)} · ${new Date(r.createdAt).toLocaleString(dateLocale())}`}</T>
                  </View>
                  <Pill label={r.status.toUpperCase()} color={STATUS_COLOR[r.status]} />
                </Row>
                <Row style={{ marginTop: space.sm }} gap={space.sm}>
                  <Pill label={CATEGORY[r.category] ?? r.category} color={colors.danger} />
                  {r.photoId ? <Pill label="PHOTO" color={colors.textMuted} /> : r.activityId ? <Pill label="POST" color={colors.textMuted} /> : null}
                  {r.reportsAgainst > 1 ? <Pill label={`${r.reportsAgainst} reports in total`} color={colors.warning} /> : null}
                </Row>
                {r.photoId && r.photoExists ? (
                  <View style={{ marginTop: space.md }}>
                    <EventPhoto photoId={r.photoId} width={Math.min(width - space.lg * 4, 240)} label="Reported photo" />
                  </View>
                ) : null}
                {r.photoId && !r.photoExists ? <T variant="tiny" style={{ marginTop: space.sm }}>{r.contentRemovedAt ? 'Photo removed by staff.' : 'The athlete has already removed this photo.'}</T> : null}
                {r.details ? <T variant="small" style={{ marginTop: space.sm }}>{`“${r.details}”`}</T> : null}
                {!open && r.resolutionNote ? <T variant="tiny" style={{ marginTop: space.sm }}>{`Note: ${r.resolutionNote}`}</T> : null}
                {open ? (
                  <Row style={{ marginTop: space.md }} gap={space.sm}>
                    <Button label="Dismiss" variant="secondary" small loading={decision.isPending && decision.variables?.id === r.id && decision.variables.status === 'dismissed'} onPress={() => decide(r.id, 'dismissed')} style={{ flex: 1 }} />
                    <SnoozeButton kind="report" itemId={r.id} style={{ flex: 1 }} />
                    <Button label="Resolve" small loading={decision.isPending && decision.variables?.id === r.id && decision.variables.status === 'resolved'} onPress={() => decide(r.id, 'resolved')} style={{ flex: 1 }} />
                  </Row>
                ) : null}
                {open && r.photoId && r.photoExists ? (
                  <Button label="Remove photo" variant="danger" small icon="warning" loading={removal.isPending && removal.variables?.id === r.id} onPress={() => removePhoto(r.id)} style={{ marginTop: space.sm }} />
                ) : null}
              </Card>
            );
          })}
        </>}
      </Async>
    </Screen>
  );
}
