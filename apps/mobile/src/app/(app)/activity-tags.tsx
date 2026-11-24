import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useAcceptActivityTag, useActivityTags, useDeclineActivityTag } from '@/api/hooks';
import type { ActivityTagInvite } from '@/api/types';
import { ProfilePhoto } from '@/components/art/Avatar';
import { activityIcon, Appear, Async, Button, Card, EmptyState, Icon, Notice, Row, Screen, T } from '@/components/ui';
import { formatDate, formatDuration, formatTime, relativeTime } from '@/lib/format';
import { formatDistance, useUnits } from '@/lib/units';
import { colors, space } from '@/theme';

/**
 * Workouts friends tagged you in. Adding one logs it as your own session, a
 * normal activity you can edit or delete like any other.
 */
export default function ActivityTags() {
  const tags = useActivityTags();
  return (
    <Screen title="Tagged workouts" subtitle="Friends who trained with you. Add a session to log it as your own, then change anything that was different for you." back refreshing={tags.isRefetching} onRefresh={() => void tags.refetch()}>
      <Async query={tags}>
        {({ items }) =>
          items.length === 0
            ? <EmptyState icon="users" title="Nothing waiting" body="When a friend tags you in a workout, it shows up here for you to add to your log." />
            : <>{items.map((tag) => <Appear key={tag.id} enter={false}><Invite tag={tag} /></Appear>)}</>
        }
      </Async>
    </Screen>
  );
}

function Invite({ tag }: { tag: ActivityTagInvite }) {
  const units = useUnits();
  const accept = useAcceptActivityTag();
  const decline = useDeclineActivityTag();
  const [problem, setProblem] = useState<string | null>(null);
  const a = tag.activity;
  const facts = [
    a.durationSec ? formatDuration(a.durationSec) : null,
    a.distanceKm ? formatDistance(a.distanceKm, units.distance) : null,
    a.sets ? `${a.sets} sets` : null,
  ].filter(Boolean).join(' · ');

  const add = () => {
    setProblem(null);
    accept.mutate(tag.id, {
      // Straight to the new session, where it can be edited.
      onSuccess: (result) => router.push(`/activities/${result.activity.id}`),
      onError: (error) => setProblem(errorMessage(error)),
    });
  };

  return (
    <Card style={{ marginBottom: space.md }}>
      <Row>
        <View style={{ width: 36, height: 36, borderRadius: 18, overflow: 'hidden', backgroundColor: colors.surfaceRaised }}>
          <ProfilePhoto photoUrl={tag.from.photoUrl} width={36} height={36} label={tag.from.name} />
        </View>
        <View style={{ flex: 1 }}>
          <T variant="bodyStrong">{tag.from.name} tagged you</T>
          <T variant="tiny">{relativeTime(tag.createdAt)}</T>
        </View>
      </Row>
      <Row style={{ marginTop: space.md, padding: space.md, borderRadius: 12, backgroundColor: colors.surfaceRaised }}>
        <Icon name={activityIcon(a.typeKey)} color={colors.gold} />
        <View style={{ flex: 1 }}>
          <T variant="heading">{a.label ?? a.typeName}</T>
          <T variant="small">{formatDate(a.startedAt)} at {formatTime(a.startedAt)}</T>
          {facts ? <T variant="small" color={colors.text}>{facts}</T> : null}
        </View>
      </Row>
      {problem ? <View style={{ marginTop: space.md }}><Notice tone="warning">{problem}</Notice></View> : null}
      <Row style={{ marginTop: space.md }}>
        <Button label="Not me" variant="ghost" small disabled={accept.isPending} loading={decline.isPending} onPress={() => decline.mutate(tag.id, { onError: (error) => setProblem(errorMessage(error)) })} style={{ flex: 1 }} />
        <Button label="Add to my log" icon="plus" small disabled={decline.isPending} loading={accept.isPending} onPress={add} style={{ flex: 2 }} />
      </Row>
    </Card>
  );
}
