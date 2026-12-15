import type { QuestObjective } from '@ascensis/engine';
import { shareText } from '@/lib/share';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { type HostInstance, Image, Linking, Modal, Pressable, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { errorMessage } from '@/api/client';
import {
  type ClubLeaderboard,
  type ClubLinks,
  type ClubPost,
  type OrganisationChallenge,
  type OrganisationDetail,
  useClubLeaderboard,
  useClubPosts,
  useCreateClubPost,
  useDeleteClubPost,
  usePinClubPost,
  useReactToClubPost,
  useSetClubLeaderboard,
} from '@/api/community';
import { useApiMutation } from '@/api/hooks';
import { AscensisLogo } from '@/components/art/AscensisLogo';
import { Avatar, photoUri } from '@/components/art/Avatar';
import { accentColor } from '@/components/art/Crest';
import { Button, Card, Chip, Field, Icon, type IconName, Notice, Pill, Row, Section, T, Toggle } from '@/components/ui';
import { challengeState, daysBetween, localToday, objectiveUnit } from '@/lib/challenges';
import { formatDate, formatNumber, relativeTime } from '@/lib/format';
import { tr, trMaybe } from '@/lib/i18n';
import { useScreenInsets } from '@/lib/screenInsets';
import { track } from '@/services/monitoring';
import { canShareImages, shareViewAsImage } from '@/services/shareImage';
import { colors, fonts, radius, space } from '@/theme';
import { formatProgress, PlayerRow } from './index';
import { dialog } from '@/lib/dialog';

/** The club's brand colour: the organiser's pick, or gold. */
export const clubAccent = (org: Pick<OrganisationDetail, 'profile'>): string => (org.profile?.accentColor ? accentColor(org.profile.accentColor) : colors.gold);

/** The club's round photo, or its initial on the brand colour. */
export function ClubAvatar({ photoUrl, name, accent, size = 64 }: { photoUrl?: string | null; name: string; accent: string; size?: number }) {
  const [failed, setFailed] = useState<string | null>(null);
  const showPhoto = !!photoUrl && failed !== photoUrl;
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, borderWidth: 2, borderColor: accent, padding: 2 }}>
      {showPhoto ? (
        <Image source={{ uri: photoUri(photoUrl) }} onError={() => setFailed(photoUrl)} resizeMode="cover" accessibilityIgnoresInvertColors
          style={{ flex: 1, borderRadius: size / 2, backgroundColor: colors.surfaceRaised }} />
      ) : (
        <View style={{ flex: 1, borderRadius: size / 2, backgroundColor: `${accent}33`, alignItems: 'center', justifyContent: 'center' }}>
          <T style={{ fontFamily: fonts.display, fontSize: size * 0.4, lineHeight: size * 0.5, color: accent }}>{name.trim().charAt(0).toUpperCase() || '?'}</T>
        </View>
      )}
    </View>
  );
}

const LINKS: { key: keyof ClubLinks; label: string; url: (v: string) => string }[] = [
  { key: 'instagram', label: 'Instagram', url: (v) => `https://instagram.com/${v}` },
  { key: 'tiktok', label: 'TikTok', url: (v) => `https://www.tiktok.com/@${v}` },
  { key: 'youtube', label: 'YouTube', url: (v) => `https://www.youtube.com/@${v}` },
  { key: 'website', label: 'Website', url: (v) => v },
];

/** Share the club's link (or its code, on older API builds). */
export function shareClub(org: OrganisationDetail): void {
  const code = org.creator?.code;
  const link = org.creator?.clubUrl;
  const message = link
    ? `Join ${org.organisation.name} on Ascensis: ${link}`
    : code ? `Join ${org.organisation.name} on Ascensis with the code ${code}.` : org.organisation.name;
  void shareText('club', message).then((sent) => { if (sent) track('club_shared', { via: 'link' }); });
}

/**
 * The top of a creator club: photo, name, who runs it, how many are in it,
 * the bio and social links, and the main actions.
 */
export function ClubHero({ org, onManage }: { org: OrganisationDetail; onManage?: () => void }) {
  const accent = clubAccent(org);
  const links = org.profile?.links ?? {};
  const members = org.memberCount ?? org.members.length;
  return (
    <View style={{ borderRadius: radius.lg, overflow: 'hidden', borderWidth: 1, borderColor: `${accent}44`, marginBottom: space.md }}>
      <Svg width="100%" height="100%" style={{ position: 'absolute' }} preserveAspectRatio="none">
        <Defs>
          <LinearGradient id="clubGlow" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={accent} stopOpacity={0.28} />
            <Stop offset="1" stopColor={accent} stopOpacity={0.04} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={colors.surface} />
        <Rect width="100%" height="100%" fill="url(#clubGlow)" />
      </Svg>
      <View style={{ padding: space.lg }}>
        <Row gap={space.lg} align="center">
          <ClubAvatar photoUrl={org.profile?.photoUrl} name={org.organisation.name} accent={accent} size={76} />
          <View style={{ flex: 1 }}>
            <T variant="heading" style={{ fontSize: 20, lineHeight: 26 }} numberOfLines={2}>{org.organisation.name}</T>
            {org.creator ? <T variant="small">{`by ${org.creator.name}`}</T> : null}
            <T variant="tiny" style={{ marginTop: space.xxs }}>{members === 1 ? '1 member' : `${formatNumber(members)} members`}</T>
          </View>
        </Row>
        <Row gap={space.xs} style={{ flexWrap: 'wrap', marginTop: space.md }}>
          {org.isOwner ? <Pill label="Owner" color={accent} /> : org.myRole === 'organiser' ? <Pill label="Organiser" color={accent} /> : <Pill label="Member" color={accent} />}
          {org.foundingMember ? <Pill label="Founding member" icon="star" color={colors.gold} /> : null}
        </Row>
        {org.profile?.bio ? <T style={{ marginTop: space.md }}>{org.profile.bio}</T> : null}
        {LINKS.some((l) => links[l.key]) ? (
          <Row gap={space.sm} style={{ flexWrap: 'wrap', marginTop: space.md }}>
            {LINKS.filter((l) => links[l.key]).map((l) => (
              <Chip key={l.key} label={l.label} icon="link" onPress={() => void Linking.openURL(l.url(links[l.key]!)).catch(() => undefined)} />
            ))}
          </Row>
        ) : null}
        <Row gap={space.sm} style={{ marginTop: space.lg }}>
          <Button label="Invite fans" icon="share" small variant={onManage ? 'secondary' : 'primary'} onPress={() => shareClub(org)} style={{ flex: 1 }} />
          {onManage ? <Button label="Manage club" icon="gear" small onPress={onManage} style={{ flex: 1 }} /> : null}
        </Row>
      </View>
    </View>
  );
}

/** A thin progress ring with the value in the middle. */
export function ProgressRing({ value, max, size = 84, color = colors.gold, children }: { value: number; max: number; size?: number; color?: string; children?: React.ReactNode }) {
  const stroke = 7;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const share = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={colors.line} strokeWidth={stroke} fill="none" />
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={stroke} fill="none" strokeLinecap="round" strokeDasharray={`${c} ${c}`} strokeDashoffset={c * (1 - share)} />
      </Svg>
      {children}
    </View>
  );
}

/** The challenge to show off: the one running that ends soonest, or the next to start. */
export function featuredChallenge(challenges: OrganisationChallenge[], today = localToday()): OrganisationChallenge | null {
  const state = (c: OrganisationChallenge) => c.state ?? challengeState(c.startsOn, c.endsOn, today);
  const running = challenges.filter((c) => state(c) === 'running').sort((a, b) => a.endsOn.localeCompare(b.endsOn));
  const upcoming = challenges.filter((c) => state(c) === 'upcoming').sort((a, b) => a.startsOn.localeCompare(b.startsOn));
  return running[0] ?? upcoming[0] ?? null;
}

/** The club's live (or next) challenge, big: countdown, prize, your progress and one button. */
export function ChallengeHero({ challenge, accent }: { challenge: OrganisationChallenge; accent: string }) {
  const join = useApiMutation<void>(() => ({ path: `/challenges/${challenge.id}/join`, method: 'POST' }));
  const today = localToday();
  const state = challenge.state ?? challengeState(challenge.startsOn, challenge.endsOn, today);
  const inIt = challenge.myStatus === 'joined' || challenge.myStatus === 'completed';
  const done = challenge.myStatus === 'completed';
  const target = challenge.target ?? 0;
  const unit = challenge.objective ? objectiveUnit(challenge.objective as unknown as QuestObjective) : '';
  const left = daysBetween(today, challenge.endsOn) + 1;
  const timing = state === 'upcoming'
    ? `Starts ${formatDate(challenge.startsOn, false)}`
    : left <= 1 ? 'Last day' : `Ends in ${left} days`;
  return (
    <Card accent={accent} style={{ marginBottom: space.md }}>
      <Row gap={space.sm} style={{ marginBottom: space.sm }}>
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: state === 'running' ? colors.success : colors.warning }} />
        <T variant="label" color={state === 'running' ? colors.success : colors.warning} style={{ flex: 1 }}>{state === 'running' ? 'Live challenge' : 'Next challenge'}</T>
        <T variant="tiny">{timing}</T>
      </Row>
      <Row gap={space.lg} align="center">
        <View style={{ flex: 1 }}>
          <T variant="heading" style={{ fontSize: 18, lineHeight: 24 }}>{challenge.title}</T>
          {challenge.description ? <T variant="small" numberOfLines={3} style={{ marginTop: space.xxs }}>{challenge.description}</T> : null}
          <T variant="tiny" style={{ marginTop: space.xs }}>{`${formatNumber(challenge.participants)} taking part${challenge.rewardXp ? ` · ${challenge.rewardXp} XP` : ''}`}</T>
        </View>
        {inIt && target > 0 ? (
          <ProgressRing value={challenge.myProgress ?? 0} max={target} color={done ? colors.success : accent}>
            {done ? <Icon name="check" size={26} color={colors.success} /> : (
              <>
                <T variant="bodyStrong">{formatProgress(challenge.myProgress ?? 0)}</T>
                <T variant="tiny">{`of ${formatProgress(target)}${unit ? ` ${unit}` : ''}`}</T>
              </>
            )}
          </ProgressRing>
        ) : null}
      </Row>
      {challenge.prize ? (
        <Row gap={space.sm} style={{ marginTop: space.md, padding: space.sm, borderRadius: radius.sm, backgroundColor: colors.goldSoft }}>
          <Icon name="trophy" size={16} color={colors.gold} />
          <T variant="small" color={colors.text} style={{ flex: 1 }}>{challenge.prize}</T>
        </Row>
      ) : null}
      {join.error ? <Notice tone="danger">{errorMessage(join.error)}</Notice> : null}
      <Row gap={space.sm} style={{ marginTop: space.md }}>
        {!inIt ? <Button label="Join challenge" icon="flag" small loading={join.isPending} onPress={() => join.mutate()} style={{ flex: 1 }} /> : null}
        <Button label={inIt ? 'See standings' : 'Details'} small variant={inIt ? 'primary' : 'ghost'} onPress={() => router.push(`/challenges/${challenge.id}`)} style={{ flex: 1 }} />
      </Row>
    </Card>
  );
}

// ───────────── Posts ─────────────

export function PostCard({ orgId, post, canManage, accent }: { orgId: string; post: ClubPost; canManage: boolean; accent: string }) {
  const react = useReactToClubPost(orgId);
  const pin = usePinClubPost(orgId);
  const remove = useDeleteClubPost(orgId);
  // Shown straight away; the server's count replaces it when the request returns.
  const [mine, setMine] = useState<{ reacted: boolean; reactions: number } | null>(null);
  const reacted = mine?.reacted ?? post.reacted;
  const reactions = mine?.reactions ?? post.reactions;
  const toggle = () => {
    const on = !reacted;
    setMine({ reacted: on, reactions: Math.max(0, reactions + (on ? 1 : -1)) });
    react.mutate({ postId: post.id, on }, { onSuccess: (r) => setMine(r), onError: () => setMine(null) });
  };
  const manage = () => {
    dialog.menu('Post', undefined, [
      { text: post.pinned ? 'Unpin' : 'Pin to the top', onPress: () => pin.mutate({ postId: post.id, pinned: !post.pinned }) },
      { text: 'Delete post', style: 'destructive', onPress: () => remove.mutate(post.id) },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };
  return (
    <Card accent={post.pinned ? accent : undefined} style={{ marginBottom: space.sm }}>
      <Row gap={space.sm}>
        {post.author ? <Avatar photoUrl={post.author.photoUrl} appearance={post.author.appearance} raceKey={post.author.raceKey} size={32} /> : null}
        <View style={{ flex: 1 }}>
          <T variant="bodyStrong" numberOfLines={1}>{post.author?.name ?? 'Organiser'}</T>
          <T variant="tiny">{relativeTime(post.createdAt)}</T>
        </View>
        {post.pinned ? <Pill label="Pinned" icon="star" color={accent} /> : null}
        {canManage ? (
          <Pressable accessibilityRole="button" accessibilityLabel={trMaybe('Post options')} hitSlop={12} onPress={manage}>
            <Icon name="more" size={18} color={colors.textMuted} />
          </Pressable>
        ) : null}
      </Row>
      <T style={{ marginTop: space.sm }}>{post.body}</T>
      <Pressable accessibilityRole="button" accessibilityState={{ selected: reacted }} accessibilityLabel={trMaybe(reacted ? 'Remove your fire' : 'Give it a fire')} onPress={toggle} hitSlop={8}
        style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs, alignSelf: 'flex-start', marginTop: space.md, paddingHorizontal: space.md, paddingVertical: space.xs, borderRadius: radius.pill, backgroundColor: reacted ? `${accent}26` : colors.surfaceSunken }}>
        <Icon name="flame" size={16} color={reacted ? accent : colors.textMuted} />
        <T variant="small" color={reacted ? accent : colors.textMuted}>{reactions ? formatNumber(reactions) : 'Fire'}</T>
      </Pressable>
    </Card>
  );
}

/** Organisers write to the whole club. One-way: members react, they do not reply. */
export function PostComposer({ orgId }: { orgId: string }) {
  const create = useCreateClubPost(orgId);
  const [body, setBody] = useState('');
  const [pinned, setPinned] = useState(false);
  const [notify, setNotify] = useState(true);
  const [open, setOpen] = useState(false);
  if (!open) {
    return <Button label="Write to your club" icon="edit" variant="secondary" small onPress={() => setOpen(true)} style={{ alignSelf: 'flex-start', marginBottom: space.md }} />;
  }
  return (
    <Card style={{ marginBottom: space.md }}>
      <Field label="Post" value={body} onChangeText={setBody} maxLength={1000} multiline placeholder={trMaybe('Tonight: guard retention drills. Log it and tag the club challenge!')}
        style={{ minHeight: 96, paddingTop: space.md, textAlignVertical: 'top' }} hint={`${body.length}/1000`} />
      <Toggle label="Pin to the top" value={pinned} onChange={setPinned} />
      <Toggle label="Notify members" description="Members get a notification. Use it for news, not every post." value={notify} onChange={setNotify} />
      {create.error ? <Notice tone="danger">{errorMessage(create.error)}</Notice> : null}
      <Row gap={space.sm} style={{ marginTop: space.md }}>
        <Button label="Cancel" variant="ghost" small onPress={() => setOpen(false)} style={{ flex: 1 }} />
        <Button label="Post" small disabled={!body.trim()} loading={create.isPending} style={{ flex: 1 }}
          onPress={() => create.mutate({ body: body.trim(), pinned, notify }, { onSuccess: () => { setBody(''); setPinned(false); setOpen(false); } })} />
      </Row>
    </Card>
  );
}

/** The club's posts, newest first, with the pinned post on top. */
export function ClubPosts({ org, accent }: { org: OrganisationDetail; accent: string }) {
  const posts = useClubPosts(org.organisation.id);
  const list = posts.data?.posts;
  // Older API builds have no posts: hide the section rather than show an error.
  if (posts.error || (!list && !posts.isLoading)) return null;
  return (
    <Section title="From the club">
      {org.canManage ? <PostComposer orgId={org.organisation.id} /> : null}
      {list && list.length === 0 ? (
        <Card><T variant="small" center>{org.canManage ? 'Nothing posted yet. Say hello, share tonight’s drill or announce a challenge.' : 'No posts yet.'}</T></Card>
      ) : list?.map((p) => <PostCard key={p.id} orgId={org.organisation.id} post={p} canManage={org.canManage} accent={accent} />)}
    </Section>
  );
}

// ───────────── Leaderboard ─────────────

/**
 * This week's club table. Only members who turned it on are listed, by
 * character name and XP. Hidden members see where they would be.
 */
export function ClubLeaderboardSection({ org, accent }: { org: OrganisationDetail; accent: string }) {
  const board = useClubLeaderboard(org.organisation.id);
  const set = useSetClubLeaderboard(org.organisation.id);
  const [sharing, setSharing] = useState(false);
  const data = board.data;
  if (board.error || (!data && !board.isLoading)) return null;
  if (!data) return null;
  const me = data.me;
  const top = data.entries.slice(0, 10);
  const meInTop = top.some((e) => e.isMe);
  return (
    <Section title="This week’s leaderboard">
      {!me.shown ? (
        <Card accent={accent} style={{ marginBottom: space.sm }}>
          <Row gap={space.md}>
            <Icon name="trophy" size={22} color={accent} />
            <View style={{ flex: 1 }}>
              <T variant="bodyStrong">{me.position ? `You’d be #${me.position} this week` : 'Get on the board'}</T>
              <T variant="small">Show your character name and this week’s XP to the club. Your training stays private.</T>
            </View>
          </Row>
          {set.error ? <Notice tone="danger">{errorMessage(set.error)}</Notice> : null}
          <Button label="Show me on the leaderboard" small loading={set.isPending} onPress={() => set.mutate(true)} style={{ marginTop: space.md, alignSelf: 'flex-start' }} />
        </Card>
      ) : null}
      <Card style={{ paddingVertical: space.xs }}>
        {top.length === 0 ? (
          <T variant="small" center style={{ paddingVertical: space.lg }}>No one on the board yet this week. Log a session to be first.</T>
        ) : top.map((e) => (
          <PlayerRow key={e.player.userId} player={e.player} position={e.position} highlight={e.isMe}
            right={<T variant="bodyStrong" color={e.position <= 3 ? accent : colors.text}>{`${formatNumber(e.xp)} XP`}</T>} />
        ))}
        {me.shown && me.position && !meInTop && me.player ? (
          <View style={{ borderTopWidth: 1, borderTopColor: colors.line }}>
            <PlayerRow player={me.player} position={me.position} highlight right={<T variant="bodyStrong">{`${formatNumber(me.xp)} XP`}</T>} />
          </View>
        ) : null}
      </Card>
      <Row gap={space.sm} style={{ marginTop: space.sm }}>
        <T variant="tiny" style={{ flex: 1 }}>{`Week of ${formatDate(data.week.start, false)} · resets Monday · ${data.ranked} on the board`}</T>
        {me.shown ? (
          <Pressable accessibilityRole="button" hitSlop={8} onPress={() => set.mutate(false)}>
            <T variant="tiny" color={colors.textMuted}>Hide me</T>
          </Pressable>
        ) : null}
      </Row>
      {me.shown && me.position && canShareImages ? (
        <Button label="Share my rank" icon="share" variant="secondary" small onPress={() => setSharing(true)} style={{ marginTop: space.md, alignSelf: 'flex-start' }} />
      ) : null}
      <ClubRankShareSheet visible={sharing} onClose={() => setSharing(false)} org={org} board={data} accent={accent} />
    </Section>
  );
}

// ───────────── Share card ─────────────

const CARD_W = 360;
const CARD_H = 640;

/** A story-sized card: "#3 in Nia's club this week", with the club and the app's mark. */
function ClubRankCard({ org, board, accent, width }: { org: OrganisationDetail; board: ClubLeaderboard; accent: string; width: number }) {
  const k = width / CARD_W;
  const me = board.me;
  return (
    <View style={{ width, height: width * (CARD_H / CARD_W), backgroundColor: colors.bgDeep, overflow: 'hidden' }}>
      <Svg width="100%" height="100%" style={{ position: 'absolute' }}>
        <Defs>
          <LinearGradient id="rankGlow" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={accent} stopOpacity={0.55} />
            <Stop offset="0.6" stopColor={accent} stopOpacity={0.08} />
            <Stop offset="1" stopColor={accent} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#rankGlow)" />
      </Svg>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28 * k }}>
        <ClubAvatar photoUrl={org.profile?.photoUrl} name={org.organisation.name} accent={accent} size={96 * k} />
        <T variant="label" color={colors.text} center style={{ marginTop: 18 * k, fontSize: 12 * k, lineHeight: 16 * k }}>{org.organisation.name}</T>
        <T center style={{ fontFamily: fonts.display, fontSize: 128 * k, lineHeight: 140 * k, color: accent, marginTop: 8 * k }}>{`#${me.position ?? '–'}`}</T>
        <T variant="heading" center style={{ fontSize: 20 * k, lineHeight: 26 * k }}>this week</T>
        <T variant="small" center style={{ fontSize: 15 * k, lineHeight: 20 * k, marginTop: 6 * k }}>{`${formatNumber(me.xp)} XP · ${board.ranked} on the board`}</T>
        {me.player ? <T variant="small" center color={colors.text} style={{ marginTop: 28 * k, fontSize: 14 * k, lineHeight: 18 * k }}>{me.player.name}</T> : null}
      </View>
      <View style={{ alignItems: 'center', paddingBottom: 28 * k }}>
        <AscensisLogo size={22 * k} />
        {org.creator?.code ? <T variant="tiny" center color={colors.textMuted} style={{ marginTop: 6 * k, fontSize: 11 * k, lineHeight: 14 * k }}>{`Join with code ${org.creator.code}`}</T> : null}
      </View>
    </View>
  );
}

function ClubRankShareSheet({ visible, onClose, org, board, accent }: { visible: boolean; onClose: () => void; org: OrganisationDetail; board: ClubLeaderboard; accent: string }) {
  const insets = useScreenInsets();
  const ref = useRef<HostInstance>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const share = async () => {
    setBusy(true);
    setProblem(null);
    try {
      const link = org.creator?.clubUrl;
      const message = link ? tr(`Join ${org.organisation.name} on Ascensis: ${link}`) : tr('Join me in Ascensis');
      const result = await shareViewAsImage(ref, 'story', message);
      if (result === 'shared') track('club_shared', { via: 'rank' });
    } catch (e) {
      setProblem(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: insets.top, paddingBottom: insets.bottom + space.md }}>
        <View style={{ position: 'absolute', top: 0, left: 0 }} pointerEvents="none">
          <View ref={ref} collapsable={false}><ClubRankCard org={org} board={board} accent={accent} width={CARD_W} /></View>
        </View>
        <View style={{ flex: 1, backgroundColor: colors.bg }}>
          <Row style={{ paddingHorizontal: space.lg, height: 56 }}>
            <T variant="heading" style={{ flex: 1 }}>Share your rank</T>
            <Pressable accessibilityRole="button" accessibilityLabel={trMaybe('Close')} hitSlop={12} onPress={onClose} style={{ padding: space.xs }}>
              <Icon name="close" size={24} />
            </Pressable>
          </Row>
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ borderRadius: radius.md, overflow: 'hidden', borderWidth: 1, borderColor: colors.line }}>
              <ClubRankCard org={org} board={board} accent={accent} width={240} />
            </View>
          </View>
          <View style={{ paddingHorizontal: space.lg }}>
            {problem ? <Notice tone="danger">{problem}</Notice> : null}
            <Button label="Share" icon="share" loading={busy} onPress={() => void share()} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

/** A row of stat tiles for the insights screen. */
export function InsightTile({ label, value, hint, icon, accent }: { label: string; value: string; hint?: string; icon: IconName; accent: string }) {
  return (
    <Card style={{ flex: 1, minWidth: 140 }}>
      <Icon name={icon} size={18} color={accent} />
      <T variant="numberSmall" style={{ marginTop: space.sm }}>{value}</T>
      <T variant="small" color={colors.text}>{label}</T>
      {hint ? <T variant="tiny">{hint}</T> : null}
    </Card>
  );
}
