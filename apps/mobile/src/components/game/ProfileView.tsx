import { getActivityType, getRace } from '@ascensis/engine';
import { router } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { Modal, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import type { ActivityPhoto, PlayerCard, PublicJourneySummary } from '@/api/types';
import { RankBadge } from '@/components/art/Crest';
import { ProfilePhoto } from '@/components/art/Avatar';
import { activityIcon, Button, Card, hasIcon, Icon, Pill, Row, Section, Segmented, T } from '@/components/ui';
import { formatDate, formatDuration, formatNumber, formatPace, formatTime, sourceLabel } from '@/lib/format';
import { colors, radius, space } from '@/theme';
import { EventPhoto } from './EventPhoto';
import { AttributeRing, Stat } from './index';

type Tab = 'photos' | 'journey';

/**
 * A climber's profile, laid out like a social profile: photo and counts up
 * top, actions below, then a photo grid and their journey. Used for your own
 * profile and for other players, so both look the same.
 */
export function ProfileView({ player: p, isMe, summary, actions, footer }: {
  player: PlayerCard;
  isMe: boolean;
  /** Present when the viewer may see the journey: it is you, or an accepted friend. */
  summary: PublicJourneySummary | null;
  actions: ReactNode;
  footer?: ReactNode;
}) {
  const [tab, setTab] = useState<Tab>('photos');
  const [open, setOpen] = useState<ActivityPhoto | null>(null);

  return (
    <>
      <Row align="center" gap={space.lg}>
        <View style={{ width: 92, height: 92, borderRadius: 46, overflow: 'hidden', backgroundColor: colors.surfaceRaised, borderWidth: 3, borderColor: p.rankColor ?? colors.gold }}>
          <ProfilePhoto photoUrl={p.photoUrl} width={92} height={92} label={isMe ? 'Your profile photo' : `${p.name}'s profile photo`} />
        </View>
        <Row style={{ flex: 1, justifyContent: 'space-around' }}>
          <Count value={summary?.photoCount ?? null} label="Photos" />
          <Count value={summary?.friendCount ?? null} label="Friends" />
          <Count value={p.overallPower} label="Power" />
        </Row>
      </Row>

      <View style={{ marginTop: space.md }}>
        <T variant="heading">{p.name}</T>
        {p.title ? <T variant="lore">{p.title}</T> : null}
        <Row gap={space.xs} style={{ marginTop: space.xs, flexWrap: 'wrap' }}>
          <Pill label={`${p.rankName} · Lv ${p.level}`} color={p.rankColor} icon="crest" />
          <Pill label={p.raceName} color={getRace(p.raceKey)?.palette.primary} icon="flame" />
          {p.className ? <Pill label={p.className} color={colors.textMuted} icon="sword" /> : null}
          {(p.guilds ?? (p.guild ? [p.guild] : [])).map((g) => <Pill key={g.id} label={`${g.name} [${g.tag}]`} color={colors.lume} icon="banner" />)}
        </Row>
        <T variant="tiny" style={{ marginTop: space.xs }}>
          {summary?.friendSince
            ? `Friends since ${formatDate(summary.friendSince, false)}`
            : summary
              ? `Member since ${formatDate(summary.memberSince, false)}`
              : 'Public character profile'}
          {!isMe && summary && summary.mutualFriends > 0 ? ` · ${summary.mutualFriends} mutual ${summary.mutualFriends === 1 ? 'friend' : 'friends'}` : ''}
        </T>
      </View>

      <View style={{ marginTop: space.md }}>{actions}</View>

      {summary?.topAttributes && summary.topAttributes.length > 0 ? (
        <Card style={{ marginTop: space.md, paddingVertical: space.lg }} label={isMe ? 'Your top attributes' : `${p.name}'s top attributes`}>
          <Row style={{ justifyContent: 'space-between' }}>
            {summary.topAttributes.map((a) => <AttributeRing key={a.key} attribute={a} onPress={isMe ? () => router.push(`/attributes/${a.key}`) : undefined} />)}
          </Row>
        </Card>
      ) : null}

      {summary ? (
        <>
          <View style={{ marginTop: space.lg, marginBottom: space.md }}>
            <Segmented<Tab> value={tab} onChange={setTab} options={[{ value: 'photos', label: 'Photos' }, { value: 'journey', label: 'Journey' }]} />
          </View>
          {tab === 'photos' ? <PhotoGrid summary={summary} isMe={isMe} name={p.name} onOpen={setOpen} /> : <Journey player={p} summary={summary} />}
        </>
      ) : (
        <Card style={{ marginTop: space.lg, alignItems: 'center', paddingVertical: space.xl }}>
          <Icon name="lock" color={colors.textMuted} />
          <T variant="heading" center style={{ marginTop: space.sm }}>Friends only</T>
          <T variant="small" center style={{ marginTop: space.xs }}>Become friends with {p.name} to see their photos and journey.</T>
        </Card>
      )}

      {footer}

      <PhotoViewer photo={open} onClose={() => setOpen(null)} />
    </>
  );
}

function Count({ value, label }: { value: number | null; label: string }) {
  return (
    <View style={{ alignItems: 'center', minWidth: 56 }} accessible accessibilityLabel={`${label}: ${value ?? 'hidden'}`}>
      <T variant="numberSmall">{value !== null ? formatNumber(value) : '—'}</T>
      <T variant="tiny">{label}</T>
    </View>
  );
}

const GAP = 3;

function PhotoGrid({ summary, isMe, name, onOpen }: { summary: PublicJourneySummary; isMe: boolean; name: string; onOpen: (photo: ActivityPhoto) => void }) {
  const [width, setWidth] = useState(0);
  const tile = width > 0 ? Math.floor((width - GAP * 2) / 3) : 0;

  if (summary.photos === null) {
    return (
      <Card style={{ alignItems: 'center', paddingVertical: space.xl }}>
        <Icon name="eye" color={colors.textMuted} />
        <T variant="small" center style={{ marginTop: space.sm }}>
          {isMe ? 'Your event photos are hidden from friends. Turn them on in Privacy settings.' : `${name} keeps their event photos private.`}
        </T>
        {isMe ? <Button label="Privacy settings" variant="secondary" small onPress={() => router.push('/settings/privacy')} style={{ marginTop: space.md }} /> : null}
      </Card>
    );
  }
  if (summary.photos.length === 0) {
    return (
      <Card style={{ alignItems: 'center', paddingVertical: space.xl }}>
        <Icon name="mountain" color={colors.textMuted} />
        <T variant="heading" center style={{ marginTop: space.sm }}>No photos yet</T>
        <T variant="small" center style={{ marginTop: space.xs }}>
          {isMe ? 'Add a photo to a completed workout or match and it appears here.' : `${name} has not shared any event photos yet.`}
        </T>
        {isMe ? <Button label="Open activities" variant="secondary" small onPress={() => router.push('/activities')} style={{ marginTop: space.md }} /> : null}
      </Card>
    );
  }
  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: GAP }}>
      {tile > 0
        ? summary.photos.map((photo) => (
          <Pressable key={photo.id} accessibilityRole="imagebutton" accessibilityLabel={`Open photo from ${formatDate(photo.activity.startedAt, false)}`} onPress={() => onOpen(photo)} style={({ pressed }) => ({ opacity: pressed ? 0.75 : 1 })}>
            <EventPhoto photoId={photo.photoId} width={tile} height={tile} label={`Event photo from ${formatDate(photo.activity.startedAt, false)}`} square />
          </Pressable>
        ))
        : null}
    </View>
  );
}

/** Headline numbers for the event behind a photo, in the order a runner or lifter scans them. */
function photoStats(a: ActivityPhoto['activity']): { label: string; value: string }[] {
  const st = a.stats;
  if (!st) return [];
  const out: { label: string; value: string }[] = [];
  const duration = a.durationSec ?? 0;
  if (st.distanceKm) out.push({ label: 'Distance', value: `${(Math.round(st.distanceKm * 100) / 100).toFixed(2)} km` });
  if (st.distanceKm && duration) {
    out.push(a.typeKey === 'cycling'
      ? { label: 'Avg speed', value: `${(st.distanceKm / (duration / 3600)).toFixed(1)} km/h` }
      : { label: 'Pace', value: formatPace(st.distanceKm, duration)! });
  }
  if (duration) out.push({ label: 'Time', value: formatDuration(duration) });
  if (st.elevationGainM) out.push({ label: 'Elevation', value: `${formatNumber(Math.round(st.elevationGainM))} m` });
  if (st.avgHeartRate) out.push({ label: 'Avg heart rate', value: `${Math.round(st.avgHeartRate)} bpm` });
  if (st.maxHeartRate) out.push({ label: 'Max heart rate', value: `${Math.round(st.maxHeartRate)} bpm` });
  if (st.avgPowerW) out.push({ label: 'Avg power', value: `${Math.round(st.avgPowerW)} W` });
  if (st.sets) out.push({ label: 'Sets', value: String(st.sets) });
  if (st.volumeKg) out.push({ label: 'Volume', value: `${formatNumber(Math.round(st.volumeKg))} kg` });
  if (st.rounds) out.push({ label: 'Rounds', value: String(st.rounds) });
  if (st.steps) out.push({ label: 'Steps', value: formatNumber(Math.round(st.steps)) });
  if (st.rpe) out.push({ label: 'Effort', value: `${st.rpe}/10` });
  return out;
}

function PhotoViewer({ photo, onClose }: { photo: ActivityPhoto | null; onClose: () => void }) {
  const { width, height } = useWindowDimensions();
  const size = Math.min(width - space.lg * 2, 600);
  const a = photo?.activity;
  const stats = a ? photoStats(a) : [];
  const recordedWith = a?.source && a.source !== 'manual'
    ? [a.sourceApp ?? sourceLabel[a.source], a.sourceDevice].filter(Boolean).join(' · ')
    : null;
  const title = a ? a.stats?.label ?? getActivityType(a.typeKey)?.name ?? a.typeKey : '';
  return (
    <Modal visible={!!photo} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable accessibilityRole="button" accessibilityLabel="Close photo" onPress={onClose} style={{ flex: 1, backgroundColor: colors.overlay, alignItems: 'center', justifyContent: 'center', padding: space.lg }}>
        {photo && a ? (
          <Pressable onPress={() => undefined} style={{ backgroundColor: colors.surface, borderRadius: radius.lg, overflow: 'hidden', width: size, maxHeight: height - space.xl * 3 }}>
            <ScrollView bounces={false}>
              <Row style={{ padding: space.md }}>
                <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.surfaceRaised, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name={activityIcon(a.typeKey)} size={20} color={colors.text} />
                </View>
                <View style={{ flex: 1 }}>
                  <T variant="heading" numberOfLines={1}>{title}</T>
                  <T variant="tiny">{formatDate(a.startedAt)} at {formatTime(a.startedAt)}{recordedWith ? ` · ${recordedWith}` : ''}</T>
                </View>
              </Row>
              {photo.caption ? <T variant="small" style={{ paddingHorizontal: space.md, paddingBottom: space.md }}>{photo.caption}</T> : null}
              {stats.length > 0 ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: space.md, paddingBottom: space.md, rowGap: space.md }}>
                  {stats.map((item) => (
                    <View key={item.label} style={{ width: '33.33%' }}>
                      <T variant="label">{item.label}</T>
                      <T variant="heading" style={{ marginTop: 2 }}>{item.value}</T>
                    </View>
                  ))}
                </View>
              ) : null}
              <EventPhoto photoId={photo.photoId} width={size} height={size} label={`Event photo from ${formatDate(a.startedAt, false)}`} square />
            </ScrollView>
          </Pressable>
        ) : null}
      </Pressable>
    </Modal>
  );
}

function Journey({ player: p, summary }: { player: PlayerCard; summary: PublicJourneySummary }) {
  return (
    <>
      <Card>
        <Row>
          <RankBadge rankKey={p.rankKey} size={56} />
          <View style={{ flex: 1 }}><T variant="heading" color={p.rankColor}>{p.rankName}</T><T variant="tiny">Level {p.level}</T></View>
          <View style={{ alignItems: 'flex-end' }}>
            <T variant="numberSmall">{p.overallPower !== null ? formatNumber(p.overallPower) : '—'}</T>
            <T variant="label">Overall power</T>
          </View>
        </Row>
        {p.overallPower === null ? <T variant="tiny" style={{ marginTop: space.sm }}>The rating is still provisional, so it is not shown.</T> : null}
      </Card>

      {summary.activity ? (
        <Section title="The last 28 days" style={{ marginTop: space.lg }}>
          <Card>
            <Row>
              <Stat label="Active days" value={summary.activity.activeDays} hint="of 28" />
              <Stat label="Sessions" value={summary.activity.sessions} />
              <Stat label="Training time" value={formatDuration(summary.activity.trainingMinutes * 60)} />
            </Row>
          </Card>
        </Section>
      ) : null}

      {summary.activity && summary.activity.disciplines.length > 0 ? (
        <Section title="Training focus">
          <Card>
            <Row style={{ flexWrap: 'wrap' }}>
              {summary.activity.disciplines.map((d) => (
                <Pill key={d.key} label={`${d.name}${d.sessions ? ` · ${d.sessions}` : ''}`} color={d.primary ? colors.gold : colors.textMuted} icon="sparkle" />
              ))}
            </Row>
            <T variant="tiny" style={{ marginTop: space.sm }}>Session counts are shared in aggregate. Details, locations and health data stay private.</T>
          </Card>
        </Section>
      ) : null}

      {summary.recognition && summary.recognition.length > 0 ? (
        <Section title="Recent recognition">
          {summary.recognition.map((item) => (
            <Card key={`${item.kind}-${item.at}-${item.title}`} style={{ marginBottom: space.sm }}>
              <Row align="flex-start">
                <Icon name={hasIcon(item.icon) ? item.icon : item.kind === 'evolution' ? 'sparkle' : 'trophy'} color={item.kind === 'evolution' ? colors.lume : colors.gold} />
                <View style={{ flex: 1 }}>
                  <T variant="heading">{item.title}</T>
                  <T variant="small">{item.detail}</T>
                  <T variant="tiny" style={{ marginTop: space.xs }}>{formatDate(item.at, false)}</T>
                </View>
              </Row>
            </Card>
          ))}
        </Section>
      ) : null}

      {summary.records && summary.records.length > 0 ? (
        <Section title="Selected records">
          <Card>
            {summary.records.map((record, index) => (
              <Row key={`${record.label}-${record.achievedAt}`} style={{ paddingVertical: space.sm, borderTopWidth: index === 0 ? 0 : 1, borderTopColor: colors.line }}>
                <Icon name="trophy" color={colors.gold} />
                <View style={{ flex: 1 }}>
                  <T variant="heading">{record.label}</T>
                  <T variant="tiny">{formatDate(record.achievedAt, false)}</T>
                </View>
                <T variant="bodyStrong">{record.value} {record.unit}</T>
              </Row>
            ))}
          </Card>
        </Section>
      ) : null}

      {summary.timeline && summary.timeline.length > 0 ? (
        <Section title="Journey">
          <Card>
            {summary.timeline.map((event, index) => (
              <Row key={`${event.kind}-${event.at}-${event.title}`} align="flex-start" style={{ paddingVertical: space.sm, borderTopWidth: index === 0 ? 0 : 1, borderTopColor: colors.line }}>
                <View style={{ width: 10, height: 10, borderRadius: 5, marginTop: 5, backgroundColor: event.kind === 'rank' ? colors.gold : colors.lume }} />
                <View style={{ flex: 1 }}>
                  <T variant="heading">{event.title}</T>
                  <T variant="small">{event.detail}</T>
                  <T variant="tiny">{formatDate(event.at, false)}</T>
                </View>
              </Row>
            ))}
          </Card>
        </Section>
      ) : null}
    </>
  );
}
