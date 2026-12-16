import { formatAssessmentValue } from '@/lib/format';
import { getRank } from '@ascensis/engine';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useEffect, type ReactNode } from 'react';
import { BackHandler, Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, { Easing, FadeIn, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { FullWindowOverlay } from 'react-native-screens';
import Svg, { Line } from 'react-native-svg';
import type { GameEvent } from '@/api/types';
import { ACHIEVEMENT_ART } from '@/components/art/achievementArt';
import { practiceArt } from '@/components/art/practiceArt';
import { RankBadge } from '@/components/art/Crest';
import { ProgressionBadge } from '@/components/art/ProgressionBadge';
import { Portrait } from '@/components/art/Portrait';
import { TrophyMedal } from '@/components/art/TrophyMedal';
import { Belt } from '@/components/game/Belt';
import { Button, containerRole, hasIcon, Icon, T, useLinger, type IconName } from '@/components/ui';
import { isLoss, useCelebrations } from '@/stores/celebrations';
import { askForReviewAfter, noteGoodMoment } from '@/services/review';
import { canShareImages } from '@/services/shareImage';
import { colors, isDark, space } from '@/theme';
import { copy, isReality } from '@/edition';
import { trMaybe } from '@/lib/i18n';
import { classWords } from '@/lib/profileWords';

interface Scene {
  eyebrow: string;
  title: string;
  body?: string;
  lore?: string;
  color: string;
  art: React.ReactNode;
  /** A finished challenge: Share opens its screen, which holds the card and opens the share sheet itself. */
  shareChallenge?: string;
}

function scene(event: GameEvent): Scene {
  const p = event.payload as Record<string, string | number | undefined> & { palette?: { glow?: string; primary?: string } };
  switch (event.type) {
    case 'rank_up': {
      const rank = getRank(String(p.to));
      return { eyebrow: 'Rank earned', title: rank?.name ?? String(p.name ?? ''), body: rank?.epithet ?? String(p.epithet ?? ''), lore: rank?.lore, color: rank?.color ?? colors.gold, art: <RankBadge rankKey={String(p.to)} size={150} /> };
    }
    case 'evolved':
      return {
        eyebrow: p.reattunement ? copy.reattunedEyebrow : copy.evolvedEyebrow,
        title: String(p.name),
        body: String(p.tagline ?? ''),
        lore: String(p.lore ?? ''),
        color: p.palette?.glow ?? colors.lume,
        art: isReality ? <Icon name="flame" size={88} color={colors.lume} strokeWidth={1.2} /> : <Portrait raceKey={String(p.toRaceKey)} size={150} />,
      };
    case 'level_up':
      return { eyebrow: 'Level up', title: `Level ${p.to}`, body: copy.levelUpBody, color: colors.gold, art: <T variant="display" color={colors.gold} style={{ fontSize: 72, lineHeight: 82 }}>{String(p.to)}</T> };
    case 'achievement_unlocked': {
      const icon = hasIcon(String(p.icon)) ? (String(p.icon) as IconName) : 'trophy';
      // Painted medals, and tiered trophies drawn from a rim and an emblem.
      const art = ACHIEVEMENT_ART[String(p.key)] || practiceArt(String(p.key))
        ? <TrophyMedal kind="achievement" category="journey" icon={icon} size={170} label={String(p.title)} artKey={String(p.key)} />
        : <Icon name={icon} size={88} color={colors.gold} strokeWidth={1.2} />;
      return { eyebrow: 'Achievement', title: String(p.title), body: String(p.description ?? ''), color: colors.gold, art };
    }
    case 'challenge_completed': {
      const xp = Number(p.xp ?? 0);
      return {
        eyebrow: 'Challenge complete',
        title: String(p.title ?? ''),
        body: xp > 0 ? `+${xp} XP` : undefined,
        color: colors.gold,
        art: <TrophyMedal kind="challenge" category={String(p.kind ?? 'activity_count')} icon="flag" size={170} label={String(p.title ?? '')} />,
        shareChallenge: typeof p.challengeId === 'string' ? p.challengeId : undefined,
      };
    }
    case 'class_unlocked':
      return { eyebrow: classWords.unlocked, title: String(p.name), body: String(p.tagline ?? ''), color: colors.lume, art: <ProgressionBadge kind="class" badgeKey={String(p.classKey)} size={120} label={String(p.name)} /> };
    case 'class_chosen':
      return { eyebrow: classWords.chosen, title: String(p.name), body: String(p.tagline ?? ''), color: String(p.color ?? colors.gold), art: <ProgressionBadge kind="class" badgeKey={String(p.classKey)} size={120} label={String(p.name)} /> };
    case 'evolution_available':
      return { eyebrow: copy.evolutionAvailableEyebrow, title: String(p.name), body: copy.evolutionAvailableBody, color: colors.lume, art: <Icon name="flame" size={88} color={colors.lume} strokeWidth={1.2} /> };
    case 'belt_promoted': {
      const belt = p.kind === 'belt';
      return {
        eyebrow: belt ? 'Promoted' : 'New stripe',
        title: String(p.label ?? ''),
        body: p.byCoach ? 'Recorded by your coach, and verified.' : `${p.disciplineName ?? ''}: ${belt ? 'a new belt on your journey.' : 'one step closer on your belt.'}`,
        color: colors.gold,
        art: <Belt disciplineKey={String(p.disciplineKey)} stepKey={String(p.stepKey)} stripes={Number(p.stripes ?? 0)} width={240} />,
      };
    }
    case 'rank_revised': {
      const from = getRank(String(p.from));
      const to = getRank(String(p.to));
      return {
        eyebrow: 'Rank recalculated',
        title: to?.name ?? String(p.name ?? ''),
        body: `You were ${from?.name ?? String(p.from ?? '')}. A result your rank rested on was deleted, changed or rejected. Log it again and the rank comes back.`,
        color: colors.textMuted,
        art: <RankBadge rankKey={String(p.to)} size={130} />,
      };
    }
    case 'achievement_removed': {
      const icon = hasIcon(String(p.icon)) ? (String(p.icon) as IconName) : 'trophy';
      const xp = Number(p.xp ?? 0);
      return {
        eyebrow: 'Achievement removed',
        title: String(p.title),
        body: `${xp ? `−${xp} XP. ` : ''}What it was earned on was deleted or changed. Earn it again and it comes back.`,
        color: colors.textMuted,
        art: <Icon name={icon} size={80} color={colors.textFaint} strokeWidth={1.2} />,
      };
    }
    case 'rediscovery_started':
      return { eyebrow: copy.rekindleEyebrow, title: String(p.name ?? 'Welcome back'), body: copy.rekindleBody, color: colors.warning, art: <Icon name="ember" size={88} color={colors.warning} strokeWidth={1.2} /> };
    default:
      return { eyebrow: 'Personal record', title: String(p.label ?? 'A line crossed'), body: p.value !== undefined ? formatAssessmentValue(Number(p.value), String(p.unit ?? '')) : undefined, color: colors.gold, art: <Icon name="bolt" size={88} color={colors.gold} strokeWidth={1.2} /> };
  }
}

/** Slowly turning rays behind the artwork. One shared animation, no per-ray work. */
function Rays({ color }: { color: string }) {
  const rotation = useSharedValue(0);
  useEffect(() => {
    rotation.value = withRepeat(withTiming(360, { duration: 40_000, easing: Easing.linear }), -1);
  }, [rotation]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${rotation.value}deg` }] }));
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }, style]} pointerEvents="none">
      <Svg width={420} height={420} viewBox="-210 -210 420 420">
        {Array.from({ length: 24 }, (_, i) => {
          const a = (i * Math.PI * 2) / 24;
          return <Line key={i} x1={Math.cos(a) * 90} y1={Math.sin(a) * 90} x2={Math.cos(a) * (i % 2 ? 150 : 205)} y2={Math.sin(a) * (i % 2 ? 150 : 205)} stroke={color} strokeWidth={i % 2 ? 1 : 1.6} opacity={i % 2 ? 0.18 : 0.32} strokeLinecap="round" />;
        })}
      </Svg>
    </Animated.View>
  );
}

/**
 * Draws above everything without presenting anything. A React Native <Modal>
 * presents a UIKit view controller on top of whatever is showing, and the log
 * screen is itself a native modal: a celebration opening over it, then the
 * log being dismissed underneath, could leave a stale presentation covering
 * the home screen and swallowing every touch (the app looked frozen).
 * On iOS the overlay lives in its own window; elsewhere a root sibling of the
 * navigator already sits above every screen.
 */
function Overlay({ children }: { children: ReactNode }) {
  if (Platform.OS === 'ios') return <FullWindowOverlay unstable_accessibilityContainerViewIsModal>{children}</FullWindowOverlay>;
  return <View style={StyleSheet.absoluteFill} accessibilityViewIsModal>{children}</View>;
}

/**
 * Full-screen moment for milestones only: level-ups, rank advancements,
 * evolutions, achievements, class unlocks, records. Mounted once at the root;
 * it plays whatever the celebration queue holds, one at a time.
 */
export function CelebrationHost() {
  const current = useCelebrations((s) => s.queue[0]);
  // The last one stays on screen while the modal fades out.
  const shown = useLinger(current);
  const remaining = useCelebrations((s) => s.queue.length);
  const dismissOne = useCelebrations((s) => s.dismiss);
  // Each celebration is a good moment; once the last one closes, the store's rating sheet may follow.
  const dismiss = () => {
    const closing = current;
    const last = remaining <= 1;
    dismissOne();
    if (!closing || isLoss(closing.type)) return;
    void noteGoodMoment().then(() => { if (last) askForReviewAfter(closing.type === 'belt_promoted' ? 'belt_promoted' : 'celebration', 900); });
  };

  const scale = useSharedValue(0.6);
  const opacity = useSharedValue(0);
  useEffect(() => {
    if (!current) return;
    scale.value = 0.6;
    opacity.value = 0;
    scale.value = withSequence(withSpring(1.08, { damping: 9, stiffness: 120 }), withSpring(1, { damping: 14 }));
    opacity.value = withDelay(120, withTiming(1, { duration: 420 }));
    if (Platform.OS !== 'web') void Haptics.notificationAsync(isLoss(current.type) ? Haptics.NotificationFeedbackType.Warning : Haptics.NotificationFeedbackType.Success).catch(() => undefined);
  }, [current, scale, opacity]);
  // Android back closes it, as the modal's onRequestClose did.
  useEffect(() => {
    if (!current || Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { dismiss(); return true; });
    return () => sub.remove();
  });

  // Fades the whole overlay out over the linger time once the queue is empty.
  const fade = useSharedValue(0);
  useEffect(() => {
    fade.value = withTiming(current ? 1 : 0, { duration: current ? 200 : 260 });
  }, [current, fade]);
  const fadeStyle = useAnimatedStyle(() => ({ opacity: fade.value }));

  const artStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const textStyle = useAnimatedStyle(() => ({ opacity: opacity.value, transform: [{ translateY: (1 - opacity.value) * 12 }] }));

  if (!shown) return null;
  const s = scene(shown);
  return (
    <Overlay>
      {/* While fading out, touches already go through to the screen below. */}
      <Animated.View style={[styles.backdrop, fadeStyle]} pointerEvents={current ? 'auto' : 'none'}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={dismiss}
          accessibilityRole={containerRole}
          accessibilityLabel={trMaybe(`${s.eyebrow}: ${s.title}. Tap to continue.`)}
        />
        <Animated.View entering={FadeIn.duration(250)} style={styles.center}>
          <View style={styles.artWrap}>
            {isLoss(shown.type) ? null : <Rays color={s.color} />}
            <Animated.View style={artStyle}>{s.art}</Animated.View>
          </View>
          <Animated.View style={[{ alignItems: 'center' }, textStyle]}>
            <T variant="label" color={s.color}>{s.eyebrow}</T>
            <T variant="display" center style={{ marginTop: space.xs }}>{s.title}</T>
            {s.body ? <T variant="body" color={colors.textMuted} center style={{ marginTop: space.sm, maxWidth: 320 }}>{s.body}</T> : null}
            {s.lore ? <T variant="lore" center style={{ marginTop: space.lg, maxWidth: 330 }}>{s.lore}</T> : null}
            {/* Share skips the rating prompt a closed celebration may bring: it would land on the share sheet. */}
            {s.shareChallenge && canShareImages && current ? (
              <Button label="Share" icon="share" onPress={() => { const id = s.shareChallenge!; dismissOne(); if (router.canDismiss()) router.dismissAll(); router.push({ pathname: '/challenges/[id]', params: { id, share: '1' } }); }} style={{ marginTop: space.xl, minWidth: 180 }} />
            ) : null}
            <Button label={remaining > 1 ? 'Next' : 'Continue'} onPress={dismiss} variant="secondary" style={{ marginTop: s.shareChallenge && canShareImages ? space.sm : space.xl, minWidth: 180 }} />
          </Animated.View>
        </Animated.View>
      </Animated.View>
    </Overlay>
  );
}

const styles = StyleSheet.create({
  backdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: isDark ? 'rgba(0, 0, 0, 0.78)' : 'rgba(43, 42, 39, 0.72)', alignItems: 'center', justifyContent: 'center', padding: space.xl },
  center: { alignItems: 'center', width: '100%', maxWidth: 390, backgroundColor: colors.surface, borderRadius: 24, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.lineStrong, paddingHorizontal: space.xl, paddingVertical: space.xl, shadowColor: colors.text, shadowOpacity: 0.2, shadowRadius: 24, shadowOffset: { width: 0, height: 10 }, elevation: 12 },
  artWrap: { width: 220, height: 180, alignItems: 'center', justifyContent: 'center', marginBottom: space.sm, overflow: 'hidden' },
});
