import { getActivityType, sourceAppName } from '@ascensis/engine';
import { router, useLocalSearchParams } from 'expo-router';
import { Pressable, View, useWindowDimensions } from 'react-native';
import { usePlayerActivity } from '@/api/hooks';
import { Avatar } from '@/components/art/Avatar';
import { ExerciseList, photoStats } from '@/components/game/ActivityPost';
import { BjjPostBlock } from '@/components/game/Bjj';
import { EventPhoto } from '@/components/game/EventPhoto';
import { KudosBar } from '@/components/game/Kudos';
import { ContentMenu } from '@/components/game/ReportContent';
import { RouteOutline } from '@/components/game/RouteMap';
import { activityIcon, Async, Card, Icon, Row, Screen, Section, T } from '@/components/ui';
import { formatDate, formatTime, sourceLabel } from '@/lib/format';
import { trMaybe } from '@/lib/i18n';
import { colors, radius, space } from '@/theme';

/** Never shown to anyone else: these describe the athlete's body, not the session. */
const PRIVATE_STATS = new Set(['Avg heart rate', 'Max heart rate', 'Effort']);

/**
 * A friend's session in full, with or without a photo: the numbers, the route when they
 * share it, and every exercise. Opened from the feed and from a friend's profile.
 * Route: /sessions/<activityId>?userId=<owner>.
 */
export default function FriendSession() {
  const { id, userId } = useLocalSearchParams<{ id: string; userId: string }>();
  const session = usePlayerActivity(userId, id);
  const { width } = useWindowDimensions();
  const contentWidth = width - space.lg * 2;

  return (
    <Screen title="Session" back refreshing={session.isRefetching} onRefresh={() => void session.refetch()}>
      <Async query={session}>
        {(item) => {
          const a = item.activity;
          const p = item.player;
          const title = a.stats?.label ?? getActivityType(a.typeKey)?.name ?? a.typeKey;
          const stats = photoStats(a).filter((s) => !PRIVATE_STATS.has(s.label) && !(a.bjj && s.label === 'Rounds'));
          const recordedWith = a.source && a.source !== 'manual'
            ? [sourceAppName(a.sourceApp) ?? sourceLabel[a.source], a.sourceDevice].filter(Boolean).join(' · ')
            : null;
          return (
            <>
              <Row style={{ marginBottom: space.md }}>
                <Pressable accessibilityRole="button" accessibilityLabel={trMaybe(`Open ${p.name}`)} onPress={() => router.push(`/players/${p.userId}`)} style={{ flex: 1 }}>
                  <Row>
                    <Avatar photoUrl={p.photoUrl} size={40} label={`${p.name}'s profile photo`} />
                    <View style={{ flex: 1 }}>
                      <T variant="bodyStrong" numberOfLines={1}>{p.name}</T>
                      <T variant="tiny">{formatDate(a.startedAt)} at {formatTime(a.startedAt)}{recordedWith ? ` · ${recordedWith}` : ''}</T>
                    </View>
                  </Row>
                </Pressable>
                <ContentMenu target={{ userId: p.userId, name: p.name, activityId: item.id, photoId: item.photo?.photoId }} />
              </Row>

              {item.photo ? (
                <View style={{ marginBottom: space.md }}>
                  <EventPhoto photoId={item.photo.photoId} width={contentWidth} label={`Photo from ${title}`} />
                  {item.photo.caption ? <T variant="body" style={{ marginTop: space.sm }}>{item.photo.caption}</T> : null}
                </View>
              ) : null}

              <Card>
                <Row>
                  <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.surfaceRaised, alignItems: 'center', justifyContent: 'center' }}>
                    <Icon name={activityIcon(a.typeKey)} size={20} color={colors.gold} />
                  </View>
                  <T variant="title" style={{ flex: 1 }} numberOfLines={2}>{title}</T>
                </Row>
                {stats.length > 0 ? (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: space.md, rowGap: space.md, padding: space.md, borderRadius: radius.md, backgroundColor: colors.surface }}>
                    {stats.map((s) => (
                      <View key={s.label} style={{ width: '33.33%' }}>
                        <T variant="label">{s.label}</T>
                        <T variant="heading" style={{ marginTop: 2 }}>{s.value}</T>
                      </View>
                    ))}
                  </View>
                ) : null}
                {a.bjj ? <BjjPostBlock bjj={a.bjj} /> : null}
              </Card>

              {item.route ? (
                <View style={{ marginTop: space.md }}>
                  <RouteOutline route={item.route} height={200} label={`Route of ${title}`} />
                </View>
              ) : null}

              {a.exercises?.length ? (
                <Section title="Exercises" style={{ marginTop: space.lg }}>
                  <Card><ExerciseList exercises={a.exercises} /></Card>
                </Section>
              ) : null}

              <View style={{ marginTop: space.md }}>
                <KudosBar activityId={item.id} reactions={item.reactions} canReact />
              </View>
            </>
          );
        }}
      </Async>
    </Screen>
  );
}
