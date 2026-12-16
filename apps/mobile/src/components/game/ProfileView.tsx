import { getActivityType, SIGNATURE_TROPHIES, sourceAppName, testLogistics } from '@ascensis/engine';
import { router } from 'expo-router';
import { type ReactNode, useRef, useState } from 'react';
import { Image, Modal, Pressable, ScrollView, type ScrollViewInstance, StyleSheet, useWindowDimensions, View } from 'react-native';
import type { ProfileBanner } from '@ascensis/engine';
import { resolveBanner } from '@/components/art/banners';
import { sportHeaderArt } from '@/components/art/sportHeaders';
import { BannerPicker } from './BannerPicker';
import { mainSport } from './HomeHero';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { MetricGrid, sessionKicker, splitUnit } from '@/components/session/SessionKit';
import { useScreenInsets } from '@/lib/screenInsets';
import { testHref, trackPromptTap, usePromptSeen, useStarterTest } from '@/lib/assessmentLinks';
import { useSetFeaturedBadge } from '@/api/hooks';
import type { ActivityPhoto, PlayerCard, PublicJourneySummary, RecentActivity } from '@/api/types';
import { RankBadge } from '@/components/art/Crest';
import { ProfilePhoto } from '@/components/art/Avatar';
import { ProgressionBadge } from '@/components/art/ProgressionBadge';
import { TrophyMedal } from '@/components/art/TrophyMedal';
import { activityIcon, Button, Card, hasIcon, Icon, Pill, Row, Section, Segmented, T } from '@/components/ui';
import { formatAssessmentValue, formatDate, formatDuration, formatMonth, formatNumber, formatTime, sourceLabel } from '@/lib/format';
import { useUnits } from '@/lib/units';
import { colors, isDark, radius, space } from '@/theme';
import { ActivityPost, ExerciseList, photoStats, postTitle, PRIVATE_STATS } from './ActivityPost';
import { EventPhoto } from './EventPhoto';
import { KudosBar } from './Kudos';
import { SharingBanner, ShareSection } from './SharingHelper';
import { ShareActivitySheet, shareDataFromPhoto, type ShareCardData } from './ShareCard';
import { canShareImages } from '@/services/shareImage';
import { AttributeRing, Stat } from './index';
import { className, raceName, rankName } from '@/lib/names';
import { Belt } from './Belt';
import { ContentMenu } from './ReportContent';
import { tr, trMaybe, useT } from '@/lib/i18n';
import { PinnedSticker, StickerShelf } from '@/components/share/stickerBook';

type Tab = 'photos' | 'activities' | 'journey';

type HeaderProps = {
  player: PlayerCard;
  isMe: boolean;
  /** The creator whose code this athlete joined with, shown as a badge. */
  joinedWith?: { code: string; name: string } | null;
  /** Your own organisations and clubs. The API sends them on your own profile only. */
  organisations?: { id: string; name: string; kind: string }[];
  /** Present when the viewer may see the journey: it is you, or an accepted friend. */
  summary: PublicJourneySummary | null;
  /** Your own sex, for your placeholder picture. Never sent for other athletes. */
  sex?: 'male' | 'female' | 'unspecified';
  actions: ReactNode;
  /** Your own banner as Home shows it (useMyBanner); with it, the banner opens the picker. */
  banner?: { banner: ProfileBanner; chosen: ProfileBanner | null; mainSport: string };
  /** Makes the counts under the banner shortcuts (photos, friends, power). */
  onCount?: (count: 'photos' | 'friends' | 'power') => void;
};

/**
 * A climber's profile, laid out like a social profile: photo and counts up
 * top, actions below, then a photo grid and their journey. Used for other
 * players; your own profile composes the same header and feed into tabs.
 */
export function ProfileView({ footer, ...props }: HeaderProps & { footer?: ReactNode }) {
  return (
    <>
      <ProfileHeader {...props} />
      <ProfileFeed player={props.player} isMe={props.isMe} summary={props.summary} attributes />
      {footer}
    </>
  );
}

/** Who the athlete is: banner, photo and counts, name and badges, and the actions. */
export function ProfileHeader({ player: p, isMe, summary, sex, actions, joinedWith, organisations, banner: myBanner, onCount }: HeaderProps) {
  const [badgeOpen, setBadgeOpen] = useState(false);
  const badges = badgeOptions(p);
  const featured = badges.find((b) => b.kind === p.featuredBadge) ?? badges[0]!;
  const [bannerOpen, setBannerOpen] = useState(false);
  const banner = myBanner?.banner ?? resolveBanner(p.bannerKey, mainSport((summary?.recentActivities ?? []).map((a) => a.activity.typeKey)));
  const canEditBanner = isMe && !!myBanner;

  return (
    <>
      <View style={styles.banner}>
        <Image source={sportHeaderArt(banner, isDark ? 'dark' : 'light')} style={styles.bannerArt} resizeMode="cover" accessibilityIgnoresInvertColors />
        {canEditBanner ? (
          <Pressable accessibilityRole="button" accessibilityLabel={trMaybe('Change banner')} onPress={() => setBannerOpen(true)} hitSlop={6} style={({ pressed }) => [styles.bannerEdit, pressed ? { opacity: 0.7 } : null]}>
            <Icon name="edit" size={16} color={colors.text} />
            <T variant="tiny" color={colors.text}>Banner</T>
          </Pressable>
        ) : null}
      </View>
      {/* The photo overlaps the banner's lower edge; the counts sit below it. */}
      <Row align="flex-end" gap={space.lg} style={{ marginTop: -46, paddingLeft: space.sm }}>
        <View style={{ width: 92, height: 92 }}>
          <View style={{ width: 92, height: 92, borderRadius: 46, overflow: 'hidden', backgroundColor: colors.surfaceRaised, borderWidth: 3, borderColor: p.rankColor ?? colors.gold }}>
            <ProfilePhoto photoUrl={p.photoUrl} sex={isMe ? sex : undefined} width={92} height={92} label={isMe ? 'Your profile photo' : `${p.name}'s profile photo`} />
          </View>
          {/* One badge, chosen by the athlete, pinned to the avatar's bottom-right edge. */}
          <BadgeButton
            badge={featured}
            size={44}
            style={{ position: 'absolute', bottom: -6, right: -8 }}
            onPress={() => setBadgeOpen(true)}
          />
          {/* An earned sport sticker the athlete pinned, at the opposite edge. */}
          {p.pinnedSticker ? <PinnedSticker id={p.pinnedSticker} name={p.name} isMe={isMe} style={{ position: 'absolute', bottom: -6, left: -10 }} /> : null}
        </View>
        <Row style={{ flex: 1, justifyContent: 'space-around' }}>
          <Count value={summary?.photoCount ?? null} label="Photos" onPress={onCount ? () => onCount('photos') : undefined} />
          <Count value={summary?.friendCount ?? null} label="Friends" onPress={onCount ? () => onCount('friends') : undefined} />
          <Count value={p.overallPower} label="Power" onPress={onCount ? () => onCount('power') : undefined} />
        </Row>
      </Row>

      <View style={{ marginTop: space.md }}>
        <T variant="heading">{p.name}</T>
        {p.title ? <T variant="lore">{p.title}</T> : null}
        <Row gap={space.xs} style={{ marginTop: space.xs, flexWrap: 'wrap' }}>
          <Pill label={`${rankName(p.rankKey, p.rankName)} · Lv ${p.level}`} color={p.rankColor} icon="crest" />
          {(p.guilds ?? (p.guild ? [p.guild] : [])).map((g) => <Pill key={g.id} label={`${g.name} [${g.tag}]`} color={colors.lume} icon="banner" />)}
          {joinedWith ? <Pill label={`Joined with ${joinedWith.name}`} color={colors.gold} icon="star" /> : null}
          {(organisations ?? []).map((o) => (
            <Pressable key={o.id} accessibilityRole="button" accessibilityLabel={trMaybe(`Open ${o.name}`)} onPress={() => router.push(`/organisations/${o.id}`)}>
              <Pill label={o.name} color={o.kind === 'creator' ? colors.gold : colors.textMuted} icon={o.kind === 'creator' ? 'star' : 'users'} />
            </Pressable>
          ))}
        </Row>
        {(p.belts ?? []).map((b) => (
          <Row key={b.disciplineKey} gap={space.sm} style={{ marginTop: space.sm }}>
            <Belt disciplineKey={b.disciplineKey} stepKey={b.stepKey} stripes={b.stripes} width={84} />
            <T variant="tiny">{`${b.label} · ${b.disciplineName}${b.verified ? ' · verified' : ''}`}</T>
          </Row>
        ))}
        {summary?.duelRecord ? <DuelRecord record={summary.duelRecord} onPress={isMe ? () => router.push('/rivalries') : undefined} /> : null}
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

      {isMe && summary ? <SharingBanner summary={summary} /> : null}

      {isMe && myBanner ? <BannerPicker open={bannerOpen} chosen={myBanner.chosen} mainSport={myBanner.mainSport} onClose={() => setBannerOpen(false)} /> : null}
      <BadgePreview open={badgeOpen} badges={badges} featured={featured.kind} canChoose={isMe} onClose={() => setBadgeOpen(false)} />
    </>
  );
}

/** Every attribute as a ring, strongest first; swipe sideways for the rest. */
export function AttributesCard({ player: p, isMe, summary, style }: { player: PlayerCard; isMe: boolean; summary: PublicJourneySummary | null; style?: object }) {
  if (!summary?.topAttributes || summary.topAttributes.length === 0) return null;
  return (
    <Card style={[{ marginTop: space.md, paddingVertical: space.lg, paddingHorizontal: 0 }, style]} label={isMe ? 'Your attributes' : `${p.name}'s attributes`}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: space.lg, gap: space.md }}>
        {summary.topAttributes.map((a) => (isMe ? <MyAttributeRing key={a.key} attribute={a} /> : <AttributeRing key={a.key} attribute={a} />))}
      </ScrollView>
    </Card>
  );
}

/**
 * What the athlete shares: trophies, then photos, sessions and their timeline. With
 * `attributes`, the attribute rings come first (other players' profiles).
 */
export function ProfileFeed({ player: p, isMe, summary, attributes = false }: { player: PlayerCard; isMe: boolean; summary: PublicJourneySummary | null; attributes?: boolean }) {
  const [tab, setTab] = useState<Tab>('photos');
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const [sharing, setSharing] = useState<ShareCardData | null>(null);
  // A photo from the activities tab that is not in the grid (older than the grid shows).
  const [single, setSingle] = useState<ActivityPhoto | null>(null);
  const photos = summary?.photos ?? [];
  const athlete = { name: p.name, rank: `${rankName(p.rankKey, p.rankName)} · Lv ${p.level}` };
  const units = useUnits();
  const openPhoto = (photo: ActivityPhoto) => {
    const i = photos.findIndex((x) => x.photoId === photo.photoId);
    if (i >= 0) setOpenIndex(i); else setSingle(photo);
  };

  return (
    <>
      {attributes ? <AttributesCard player={p} isMe={isMe} summary={summary} /> : null}

      {summary?.trophies
        ? <TrophyShelf userId={p.userId} isMe={isMe} name={p.name} trophies={summary.trophies} />
        : isMe && summary?.trophies === null
          ? <View style={{ marginTop: space.md }}><ShareSection field="publicRecognition" icon="trophy" body="Your trophies are hidden from friends." /></View>
          : null}

      {isMe ? <StickerShelf /> : null}
      {!isMe && summary?.friendSince && summary.trophies ? (
        <Card style={{ marginTop: space.md }} onPress={() => router.push(`/stickers/${p.userId}`)} label={tr('Stickers')}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T variant="heading">Stickers</T>
            <T variant="small" color={colors.gold}>View all</T>
          </Row>
        </Card>
      ) : null}

      {summary ? (
        <>
          <View style={{ marginTop: space.lg, marginBottom: space.md }}>
            {/* "Timeline", not "Journey": the profile's Stats tab has its own journey shortcuts. */}
            <Segmented<Tab> value={tab} onChange={setTab} options={[{ value: 'photos', label: 'Photos' }, { value: 'activities', label: 'Activities' }, { value: 'journey', label: 'Timeline' }]} />
          </View>
          {tab === 'photos'
            ? <PhotoGrid summary={summary} isMe={isMe} name={p.name} onOpen={openPhoto} />
            : tab === 'activities'
              ? <RecentActivities items={summary.recentActivities ?? null} isMe={isMe} name={p.name} userId={p.userId} onOpenPhoto={openPhoto} />
              : <Journey player={p} summary={summary} />}
        </>
      ) : (
        <Card style={{ marginTop: space.lg, alignItems: 'center', paddingVertical: space.xl }}>
          <Icon name="lock" color={colors.textMuted} />
          <T variant="heading" center style={{ marginTop: space.sm }}>Friends only</T>
          <T variant="small" center style={{ marginTop: space.xs }}>Become friends with {p.name} to see their photos and journey.</T>
        </Card>
      )}

      <PhotoViewer
        photos={single ? [single] : photos}
        index={single ? 0 : openIndex}
        isMe={isMe}
        owner={{ userId: p.userId, name: p.name }}
        onClose={() => { setOpenIndex(null); setSingle(null); }}
        onShare={(photo) => setSharing(shareDataFromPhoto(photo, athlete, units))}
      >
        {/* Inside the viewer's modal: iOS cannot present a second sibling modal. */}
        <ShareActivitySheet data={sharing} onClose={() => setSharing(null)} />
      </PhotoViewer>
    </>
  );
}

type BadgeKind = 'profile' | 'class' | 'recruiter' | 'trophy';
type BadgeOption = { kind: BadgeKind; key: string; name: string };

function badgeOptions(p: PlayerCard): BadgeOption[] {
  const options: BadgeOption[] = [{ kind: 'profile', key: p.raceKey, name: raceName(p.raceKey, p.raceName) }];
  if (p.classKey && p.className) options.push({ kind: 'class', key: p.classKey, name: className(p.classKey, p.className) ?? p.className });
  // Earned by bringing friends in: the key is the tier, which sets the metal.
  if ((p.recruiterTier ?? 0) > 0) options.push({ kind: 'recruiter', key: String(p.recruiterTier), name: 'Recruiter' });
  // The best signature sport trophy they hold (picked by the API).
  if (p.trophyKey) options.push({ kind: 'trophy', key: p.trophyKey, name: signatureTitle(p.trophyKey) });
  return options;
}

function BadgeButton({ badge, size, style, onPress }: { badge: BadgeOption; size: number; style?: object; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={trMaybe(`View ${badge.name} badge`)}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [{ alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 }, style]}
    >
      <ProgressionBadge kind={badge.kind} badgeKey={badge.key} size={size} label={badge.name} />
    </Pressable>
  );
}

/**
 * Full-size badge artwork. On your own profile it doubles as the picker for
 * which badge sits on your photo.
 */
function BadgePreview({ open, badges, featured, canChoose, onClose }: { open: boolean; badges: BadgeOption[]; featured: BadgeKind; canChoose: boolean; onClose: () => void }) {
  const [selected, setSelected] = useState<BadgeKind>(featured);
  const save = useSetFeaturedBadge();
  const insets = useScreenInsets();
  if (!open) return null;
  const current = badges.find((b) => b.kind === selected) ?? badges[0]!;
  const choosing = canChoose && badges.length > 1;
  const close = () => { setSelected(featured); save.reset(); onClose(); };
  const confirm = () => save.mutate(current.kind, { onSuccess: onClose });

  return (
    <Modal visible animationType="fade" onRequestClose={close}>
      <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', padding: space.xl }}>
        <Pressable accessibilityRole="button" accessibilityLabel={trMaybe('Close badge preview')} onPress={close} hitSlop={12} style={{ position: 'absolute', top: insets.top + space.sm, right: space.lg, padding: space.sm, zIndex: 1 }}>
          <Icon name="close" size={24} color={colors.text} />
        </Pressable>
        <ProgressionBadge kind={current.kind} badgeKey={current.key} size={240} label={current.name} />
        <T variant="tiny" color={colors.gold} style={{ marginTop: space.lg }}>{current.kind === 'profile' ? 'ATHLETE PROFILE' : current.kind === 'recruiter' ? 'RECRUITER' : current.kind === 'trophy' ? 'SPORT TROPHY' : 'CLASS'}</T>
        <T variant="display" center style={{ marginTop: space.xs }}>{current.name}</T>

        {choosing ? (
          <>
            <T variant="small" color={colors.textMuted} center style={{ marginTop: space.lg }}>Choose the badge shown on your photo.</T>
            <Row gap={space.md} style={{ marginTop: space.md }}>
              {badges.map((b) => {
                const active = b.kind === selected;
                return (
                  <Pressable
                    key={b.kind}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: active }}
                    accessibilityLabel={trMaybe(`${b.name} badge`)}
                    onPress={() => setSelected(b.kind)}
                    style={{ alignItems: 'center', padding: space.sm, borderRadius: radius.lg, borderWidth: 2, borderColor: active ? colors.gold : colors.line, backgroundColor: active ? colors.surfaceRaised : colors.surface, width: 112 }}
                  >
                    <ProgressionBadge kind={b.kind} badgeKey={b.key} size={56} label={b.name} />
                    <T variant="tiny" color={active ? colors.gold : colors.textMuted} center style={{ marginTop: space.xs }} numberOfLines={1}>{b.name}</T>
                  </Pressable>
                );
              })}
            </Row>
            {save.error ? <T variant="small" color={colors.danger} center style={{ marginTop: space.sm }}>{save.error.message}</T> : null}
            <Button
              label={selected === featured ? 'Shown on your photo' : 'Show on my photo'}
              disabled={selected === featured || save.isPending}
              loading={save.isPending}
              onPress={confirm}
              style={{ marginTop: space.lg, alignSelf: 'stretch' }}
            />
          </>
        ) : (
          <Pressable accessibilityRole="button" onPress={close} style={{ marginTop: space.xl, paddingHorizontal: space.lg, paddingVertical: space.sm, borderRadius: 999, backgroundColor: colors.surfaceRaised }}>
            <T variant="bodyStrong">Close</T>
          </Pressable>
        )}
      </View>
    </Modal>
  );
}

const SHELF_MEDAL = 76;

/** The front of the trophy room: the latest medals, newest first, with a way into the whole room. */
function TrophyShelf({ userId, isMe, name, trophies }: { userId: string; isMe: boolean; name: string; trophies: NonNullable<PublicJourneySummary['trophies']> }) {
  const open = () => router.push(`/trophies/${userId}`);
  return (
    <Card style={{ marginTop: space.md, paddingHorizontal: 0, paddingVertical: space.lg }} label={isMe ? 'Your trophies' : `${name}'s trophies`}>
      <Row style={{ paddingHorizontal: space.lg, marginBottom: space.md }}>
        <View style={{ flex: 1 }}>
          <T variant="heading">Trophies</T>
          <T variant="tiny">{trophies.earned === 1 ? '1 trophy earned' : `${trophies.earned} trophies earned`}</T>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={trMaybe(isMe ? 'Open your trophy room' : `Open ${name}'s trophy room`)} hitSlop={12} onPress={open}>
          <T variant="small" color={colors.gold}>View all</T>
        </Pressable>
      </Row>
      {trophies.recent.length === 0 ? (
        <Pressable accessibilityRole="button" onPress={open} style={{ paddingHorizontal: space.lg }}>
          <T variant="small">{isMe ? 'No medals yet. Finish a challenge or reach an achievement and it takes its place here.' : `${name} has not earned a medal yet.`}</T>
        </Pressable>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: space.lg, gap: space.md }}>
          {trophies.recent.map((t) => (
            <Pressable key={`${t.kind}-${t.id}`} accessibilityRole="button" onPress={open} style={({ pressed }) => ({ width: SHELF_MEDAL + space.md, alignItems: 'center', opacity: pressed ? 0.75 : 1 })}>
              <TrophyMedal kind={t.kind} category={t.category} icon={t.icon} size={SHELF_MEDAL} label={t.title} artKey={t.kind === 'achievement' ? t.id : undefined} />
              <T variant="small" color={colors.text} center numberOfLines={2} style={{ marginTop: space.sm }}>{t.title}</T>
              <T variant="tiny" center>{formatMonth(t.at)}</T>
            </Pressable>
          ))}
        </ScrollView>
      )}
    </Card>
  );
}

/** Lifetime record of finished duels against other athletes, on your own profile a shortcut to the duels list. */
function DuelRecord({ record, onPress }: { record: { won: number; lost: number; drawn: number }; onPress?: () => void }) {
  const text = record.won + record.lost + record.drawn === 0
    ? tr('No duels yet')
    : tr('Duels: {won} won · {lost} lost · {drawn} drawn', { won: record.won, lost: record.lost, drawn: record.drawn });
  const body = (
    <Row gap={space.sm} style={{ marginTop: space.sm }}>
      <Icon name="swords" size={16} color={colors.textMuted} />
      <T variant="tiny">{text}</T>
    </Row>
  );
  if (!onPress) return body;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={text} onPress={onPress} hitSlop={6} style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
      {body}
    </Pressable>
  );
}

function Count({ value, label, onPress }: { value: number | null; label: string; onPress?: () => void }) {
  const body = (
    <>
      <T variant="numberSmall">{value !== null ? formatNumber(value) : '-'}</T>
      <T variant="tiny">{label}</T>
    </>
  );
  if (!onPress) return <View style={{ alignItems: 'center', minWidth: 56 }} accessible accessibilityLabel={trMaybe(`${label}: ${value ?? 'hidden'}`)}>{body}</View>;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={trMaybe(`${label}: ${value ?? 'hidden'}`)} onPress={onPress} hitSlop={4} style={({ pressed }) => ({ alignItems: 'center', justifyContent: 'center', minWidth: 56, minHeight: 44, opacity: pressed ? 0.7 : 1 })}>
      {body}
    </Pressable>
  );
}

const GAP = 3;

/** Three rows of photos before "Show all", so the grid never buries the rest of the profile. */
const GRID_PREVIEW = 9;

function PhotoGrid({ summary, isMe, name, onOpen }: { summary: PublicJourneySummary; isMe: boolean; name: string; onOpen: (photo: ActivityPhoto) => void }) {
  const [width, setWidth] = useState(0);
  const [all, setAll] = useState(false);
  const tile = width > 0 ? Math.floor((width - GAP * 2) / 3) : 0;

  if (summary.photos === null) {
    if (isMe) return <ShareSection field="publicActivityPhotos" body="Your event photos are hidden from friends." />;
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
  const shown = all ? summary.photos : summary.photos.slice(0, GRID_PREVIEW);
  const hidden = summary.photos.length - shown.length;
  return (
    <>
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: GAP }}>
      {tile > 0
        ? shown.map((photo) => (
          <Pressable key={photo.id} accessibilityRole="imagebutton" accessibilityLabel={trMaybe(`Open photo from ${formatDate(photo.activity.startedAt, false)}`)} onPress={() => onOpen(photo)} style={({ pressed }) => ({ opacity: pressed ? 0.75 : 1 })}>
            <EventPhoto photoId={photo.photoId} width={tile} height={Math.round(tile * 4 / 3)} label={`Event photo from ${formatDate(photo.activity.startedAt, false)}`} square />
            {/* The sport at a glance, like a reel or carousel marker on Instagram. */}
            <View style={{ position: 'absolute', top: 6, right: 6, width: 22, height: 22, borderRadius: 11, backgroundColor: 'rgba(11,13,20,0.55)', alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={activityIcon(photo.activity.typeKey)} size={13} color="#EEEAF2" />
            </View>
          </Pressable>
        ))
        : null}
    </View>
    {hidden > 0 ? <Button label={tr('Show all {count} photos', { count: summary.photos.length })} variant="ghost" onPress={() => setAll(true)} style={{ marginTop: space.sm }} /> : null}
    </>
  );
}

/**
 * The athlete's latest events, Strava-style: what, when, the headline numbers
 * and the photo if there is one. Your own rows open the full activity.
 */
function RecentActivities({ items, isMe, name, userId, onOpenPhoto }: { items: RecentActivity[] | null; isMe: boolean; name: string; userId: string; onOpenPhoto: (photo: ActivityPhoto) => void }) {
  if (items === null) {
    if (isMe) return <ShareSection field="publicRecentActivities" icon="run" body="Your recent activities are hidden from friends." />;
    return (
      <Card style={{ alignItems: 'center', paddingVertical: space.xl }}>
        <Icon name="eye" color={colors.textMuted} />
        <T variant="small" center style={{ marginTop: space.sm }}>
          {isMe ? 'Your recent activities are hidden from friends. Turn them on in Privacy settings.' : `${name} keeps their activities private.`}
        </T>
        {isMe ? <Button label="Privacy settings" variant="secondary" small onPress={() => router.push('/settings/privacy')} style={{ marginTop: space.md }} /> : null}
      </Card>
    );
  }
  if (items.length === 0) {
    return (
      <Card style={{ alignItems: 'center', paddingVertical: space.xl }}>
        <Icon name="run" color={colors.textMuted} />
        <T variant="heading" center style={{ marginTop: space.sm }}>No activities yet</T>
        <T variant="small" center style={{ marginTop: space.xs }}>{isMe ? 'Log a workout or a match and it shows up here for your friends.' : `${name} has not logged a workout yet.`}</T>
        {isMe ? <Button label="Log an activity" variant="secondary" small onPress={() => router.push('/log')} style={{ marginTop: space.md }} /> : null}
      </Card>
    );
  }
  return (
    <>
      {items.map((item) => (
        <ActivityPost
          key={item.id}
          item={item}
          canReact={!isMe}
          onPress={isMe ? () => router.push(`/activities/${item.id}`) : item.photo ? () => onOpenPhoto({ ...item.photo!, activityId: item.id, reactions: item.reactions, activity: item.activity }) : () => router.push(`/sessions/${item.id}?userId=${userId}`)}
        />
      ))}
    </>
  );
}

/**
 * A photo opened from the profile, Instagram-style: the picture first and full
 * width, then what the session was. Swipe sideways through the grid. On your
 * own photos it leads to the activity and to a share card.
 */
function PhotoViewer({ photos, index, isMe, owner, onClose, onShare, children }: { photos: ActivityPhoto[]; index: number | null; isMe: boolean; owner: { userId: string; name: string }; onClose: () => void; onShare: (photo: ActivityPhoto) => void; children?: ReactNode }) {
  const { width } = useWindowDimensions();
  const pager = useRef<ScrollViewInstance>(null);
  const insets = useScreenInsets();
  const [page, setPage] = useState(index ?? 0);
  const [openedAt, setOpenedAt] = useState(index);
  if (index !== openedAt) { setOpenedAt(index); setPage(index ?? 0); }
  const current = photos[page];

  return (
    <Modal visible={index !== null} animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <Row style={{ paddingTop: insets.top + space.sm, paddingHorizontal: space.lg, paddingBottom: space.sm }}>
          <Pressable accessibilityRole="button" accessibilityLabel={trMaybe('Close photo')} hitSlop={6} onPress={onClose} style={viewerStyles.glass}>
            <Icon name="close" size={18} color={colors.text} />
          </Pressable>
          <View style={{ flex: 1, alignItems: 'center' }}>
            {photos.length > 1 ? (
              <View style={viewerStyles.counter} accessibilityLabel={tr('Photo {n} of {count}', { n: page + 1, count: photos.length })}>
                <T style={viewerStyles.counterText}>{`${page + 1} / ${photos.length}`}</T>
              </View>
            ) : null}
          </View>
          {isMe && current ? (
            <Pressable accessibilityRole="button" accessibilityLabel={trMaybe('Share this session')} hitSlop={6} onPress={() => onShare(current)} style={viewerStyles.glass}>
              <Icon name="share" size={18} color={colors.text} />
            </Pressable>
          ) : current ? (
            // Someone else's photo: report it or block them.
            <View style={viewerStyles.glass}><ContentMenu target={{ ...owner, activityId: current.activityId, photoId: current.photoId }} onBlocked={onClose} /></View>
          ) : <View style={{ width: 44 }} />}
        </Row>
        {index !== null ? (
          <ScrollView
            ref={pager}
            horizontal
            pagingEnabled
            onLayout={() => pager.current?.scrollTo({ x: index * width, animated: false })}
            showsHorizontalScrollIndicator={false}
            contentOffset={{ x: index * width, y: 0 }}
            onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / width))}
          >
            {photos.map((photo, i) => (
              <View key={photo.id} style={{ width }}>
                {/* Only the photos either side of the open one are fetched. */}
                {Math.abs(i - page) <= 1 ? <PhotoPage photo={photo} width={width} isMe={isMe} ownerId={owner.userId} bottom={insets.bottom} onShare={() => onShare(photo)} onClose={onClose} /> : null}
              </View>
            ))}
          </ScrollView>
        ) : null}
        {children}
      </View>
    </Modal>
  );
}

function PhotoPage({ photo, width, isMe, ownerId, bottom, onShare, onClose }: { photo: ActivityPhoto; width: number; isMe: boolean; ownerId: string; bottom: number; onShare: () => void; onClose: () => void }) {
  const a = photo.activity;
  // Effort and heart rate describe the athlete's body: only they see them.
  const stats = photoStats(a).filter((st) => isMe || !PRIVATE_STATS.has(st.label));
  const recordedWith = a.source && a.source !== 'manual'
    ? [sourceAppName(a.sourceApp) ?? sourceLabel[a.source], a.sourceDevice].filter(Boolean).join(' · ')
    : null;
  const sport = trMaybe(getActivityType(a.typeKey)?.name ?? a.typeKey);
  const title = postTitle(a);
  const open = photo.activityId ? () => { onClose(); router.push(isMe ? `/activities/${photo.activityId}` : `/sessions/${photo.activityId}?userId=${ownerId}`); } : undefined;
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: bottom + space.xl }}>
      <View>
        <EventPhoto photoId={photo.photoId} width={width} label={`Event photo from ${formatDate(a.startedAt, false)}`} square />
        {/* Melts the photo's lower edge into the page, like the session headers. */}
        <Svg pointerEvents="none" style={viewerStyles.fade} width="100%" height={72} preserveAspectRatio="none">
          <Defs>
            <LinearGradient id="photoFade" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={colors.bg} stopOpacity={0} />
              <Stop offset="1" stopColor={colors.bg} stopOpacity={1} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill="url(#photoFade)" />
        </Svg>
      </View>
      <View style={{ paddingHorizontal: space.lg, paddingTop: space.xs }}>
        <View style={{ paddingHorizontal: space.sm }}>
          <T style={viewerStyles.kicker} numberOfLines={1}>{sessionKicker([title !== sport ? sport : null, formatDate(a.startedAt), formatTime(a.startedAt), recordedWith])}</T>
          <T style={viewerStyles.title} accessibilityRole="header" numberOfLines={2} verbatim>{title}</T>
          {photo.caption ? <T variant="body" style={{ marginTop: space.sm }}>{photo.caption}</T> : null}
        </View>
        {stats.length > 0 ? <View style={{ marginTop: space.lg }}><MetricGrid items={stats.map((st) => ({ label: trMaybe(st.label).toUpperCase(), ...splitUnit(st.value) }))} /></View> : null}
        {a.exercises?.length ? (
          <View style={{ marginTop: space.md, padding: space.md, borderRadius: radius.md, backgroundColor: colors.surface }}>
            <T variant="label" style={{ marginBottom: space.sm }}>{tr('EXERCISES')}</T>
            <ExerciseList exercises={a.exercises} />
          </View>
        ) : null}
        {photo.activityId ? <View style={{ marginTop: space.sm, paddingHorizontal: space.sm }}><KudosBar activityId={photo.activityId} reactions={photo.reactions} canReact={!isMe} /></View> : null}
        <View style={{ marginTop: space.xl, gap: space.sm }}>
          {isMe && canShareImages ? <Button label={tr('Share')} icon="share" onPress={onShare} /> : null}
          {open ? <Button label={isMe ? tr('View activity') : tr('View session')} icon="chevronRight" variant={isMe && canShareImages ? 'secondary' : 'primary'} onPress={open} /> : null}
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  banner: { height: 128, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.surfaceSunken },
  bannerArt: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
  bannerEdit: {
    position: 'absolute', top: space.sm, right: space.sm, minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingHorizontal: space.md, borderRadius: radius.pill,
    borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: isDark ? 'rgba(11,13,20,0.6)' : 'rgba(245,243,247,0.8)',
  },
});

const viewerStyles = StyleSheet.create({
  glass: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: isDark ? 'rgba(11,13,20,0.55)' : 'rgba(245,243,247,0.7)', alignItems: 'center', justifyContent: 'center' },
  counter: { height: 26, borderRadius: 13, borderWidth: 1, borderColor: colors.lume, paddingHorizontal: 10, justifyContent: 'center' },
  counterText: { fontSize: 10, fontWeight: '600', letterSpacing: 1.5, color: colors.lume, fontVariant: ['tabular-nums'] },
  fade: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  kicker: { fontSize: 11, fontWeight: '600', letterSpacing: 1.8, color: colors.lume },
  title: { marginTop: 2, fontSize: 30, lineHeight: 36, fontWeight: '300', letterSpacing: -0.6, color: colors.text },
});

function Journey({ player: p, summary }: { player: PlayerCard; summary: PublicJourneySummary }) {
  return (
    <>
      <Card>
        <Row>
          <RankBadge rankKey={p.rankKey} size={56} />
          <View style={{ flex: 1 }}><T variant="heading" color={p.rankColor}>{rankName(p.rankKey, p.rankName)}</T><T variant="tiny">Level {p.level}</T></View>
          <View style={{ alignItems: 'flex-end' }}>
            <T variant="numberSmall">{p.overallPower !== null ? formatNumber(p.overallPower) : '-'}</T>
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
                <T variant="bodyStrong">{formatAssessmentValue(record.value, record.unit)}</T>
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

/**
 * One of your own attribute rings. Measured: opens the attribute. Not yet
 * measured: shows "Unlock" and opens the one starter test for it (R1 in
 * docs/ASSESSMENT_ENGAGEMENT_AUDIT.md).
 */
function MyAttributeRing({ attribute: a }: { attribute: NonNullable<PublicJourneySummary['topAttributes']>[number] }) {
  const { t } = useT();
  const test = useStarterTest(a.current === null ? a.key : null);
  const minutes = test ? (testLogistics(test)?.minutes ?? 2) : 2;
  usePromptSeen('profile_ring', a.key, !!test);
  if (!test) return <AttributeRing attribute={a} onPress={() => router.push(`/attributes/${a.key}`)} />;
  return (
    <AttributeRing
      attribute={a}
      unlock={t('a.unlock.label')}
      unlockA11y={t('a.unlock.a11y', { name: a.name, min: minutes })}
      onPress={() => { trackPromptTap('profile_ring', 'test', a.key); router.push(testHref(test, 'profile_ring')); }}
    />
  );
}

/** A signature trophy's English title (translated where shown); the key itself if this build does not know it. */
function signatureTitle(key: string): string {
  return SIGNATURE_TROPHIES.find((t) => t.key === key)?.title ?? key;
}
