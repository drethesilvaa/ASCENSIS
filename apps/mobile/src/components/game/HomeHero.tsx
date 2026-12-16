import { getActivityType } from '@ascensis/engine';
import { router } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useHeaderEndPadding, useScreenInsets } from '@/lib/screenInsets';
import Svg, { Defs, LinearGradient, Rect, Stop, SvgXml } from 'react-native-svg';
import { Avatar } from '@/components/art/Avatar';
import { monoEmblemXml } from '@/components/art/ascensisMonoXml';
import type { ProfileBanner } from '@ascensis/engine';
import { sportHeaderArt } from '@/components/art/sportHeaders';
import { Arc } from '@/components/session/SessionKit';
import type { XpDayMeter } from '@/api/training';
import { Button, Icon, T, Text, type IconName } from '@/components/ui';
import { formatNumber } from '@/lib/format';
import { tr, useT } from '@/lib/i18n';
import { colors, isDark, space } from '@/theme';

/** Photo height below the status bar: enough for the controls and the name, no more. */
const PHOTO_HEIGHT = 128;

/**
 * The athlete's main sport: the training type they log most among recent sessions
 * (meals, sleep and other lifestyle entries do not count). Running when there is none yet.
 */
export function mainSport(typeKeys: string[]): string {
  const counts = new Map<string, number>();
  for (const key of typeKeys) {
    if (getActivityType(key)?.category === 'lifestyle') continue;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  let best = 'running';
  let most = 0;
  for (const [key, n] of counts) if (n > most) { best = key; most = n; }
  return best;
}

/**
 * Reality Home, top of the page, in the same style as the session screens: the main
 * sport's photo with glass controls, the athlete's name, today's three XP rings, the
 * next goal, and the two ways in (start that sport live, or log by hand).
 */
export function HomeHero({ typeKey, banner, name, kicker, photoUrl, sex, unread, xpToday, xpCap, sessionsToday, meter, profileReady, insight, goal }: {
  typeKey: string;
  /** The athlete's banner (useMyBanner), the same photo that heads their profile. */
  banner: ProfileBanner;
  name: string;
  kicker: string;
  photoUrl?: string | null;
  sex?: 'male' | 'female' | 'unspecified' | null;
  unread?: number;
  xpToday: number;
  /** Today's training and rest & fuel caps together; the ring fills against it. */
  xpCap: number;
  sessionsToday: number;
  /** Today's training and rest & fuel XP against their caps (absent on older APIs). */
  meter?: XpDayMeter;
  /** The name of a new athlete profile that is ready: the kicker gets a dot and says so to screen readers. */
  profileReady?: string;
  /** One line on what today is worth, under the rings (todayLine on Home). */
  insight?: string | null;
  /** The next-goal row, between the rings and the buttons. */
  goal?: ReactNode;
}) {
  const { t } = useT();
  const insets = useSafeAreaInsets();
  // What the screen padded the page by: more than the safe area under the Duo's status bubble.
  const screenTop = useScreenInsets().top;
  const endPadding = useHeaderEndPadding(space.lg);
  const trained = sessionsToday > 0;
  const sport = tr(getActivityType(typeKey)?.name ?? typeKey);
  return (
    <View>
      {/* Bleeds to the screen edges and under the status bar, like the session header. */}
      <View style={[styles.photo, { height: PHOTO_HEIGHT + insets.top, marginTop: -(screenTop + space.sm) }]}>
        <Image source={sportHeaderArt(banner, isDark ? 'dark' : 'light')} style={styles.art} resizeMode="cover" accessibilityIgnoresInvertColors />
        <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" preserveAspectRatio="none">
          <Defs>
            <LinearGradient id="homeFade" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={colors.bg} stopOpacity={0.55} />
              <Stop offset="0.3" stopColor={colors.bg} stopOpacity={0} />
              <Stop offset="0.5" stopColor={colors.bg} stopOpacity={0} />
              <Stop offset="1" stopColor={colors.bg} stopOpacity={1} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill="url(#homeFade)" />
        </Svg>
        <View style={[styles.controls, { marginTop: insets.top + 8, paddingRight: endPadding }]}>
          {/* Centred on the screen; between the buttons when they move beside a corner region. */}
          <View pointerEvents="none" style={[styles.brand, endPadding > space.lg && { left: space.lg + 44, right: endPadding + 96 }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <SvgXml xml={monoEmblemXml(colors.text)} width={22} height={22} />
            <Text style={styles.brandWord}>ASCENSIS</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={t('a.dash.profile')} onPress={() => router.navigate('/character')} style={styles.avatar}>
            <Avatar photoUrl={photoUrl} sex={sex ?? undefined} size={44} label={t('a.dash.profilePhoto')} />
          </Pressable>
          <View style={styles.end}>
            <GlassButton icon="bell" label={unread ? tr('Notifications, {count} unread', { count: unread }) : t('a.dash.notifications')} onPress={() => router.push('/notifications')} badge={unread} />
            <GlassButton icon="gear" label={t('a.dash.settings')} onPress={() => router.push('/settings')} />
          </View>
        </View>
        <View style={styles.titleRow}>
          <View style={{ flex: 1 }}>
            {/* The athlete profile: Home's card no longer has its own row for it. */}
            {kicker ? (
              <Pressable accessibilityRole="button" accessibilityLabel={profileReady ? `${kicker}, ${t('a.dash.profileReady', { name: profileReady })}` : kicker} hitSlop={8} onPress={() => router.push('/evolution')} style={styles.kickerRow}>
                <Text style={[styles.kicker, { flexShrink: 1 }]} numberOfLines={1}>{kicker.toUpperCase()}</Text>
                <Icon name="chevronRight" size={12} color={colors.lume} />
                {profileReady ? <View style={styles.readyDot} /> : null}
              </Pressable>
            ) : null}
            <T style={styles.title} accessibilityRole="header" numberOfLines={1}>{name}</T>
          </View>
        </View>
      </View>

      <View style={styles.rings}>
        <MiniRing
          label={tr('XP today')}
          value={`+${formatNumber(xpToday)}`}
          share={xpToday / Math.max(1, xpCap)}
          tone={trained ? colors.success : colors.gold}
          sub={trained ? (sessionsToday === 1 ? tr('1 session') : tr('{count} sessions', { count: sessionsToday })) : tr('Nothing logged yet')}
        />
        <MiniRing
          delay={80}
          label={tr('Training')}
          value={meter ? formatNumber(meter.activity.earned) : '–'}
          share={meter ? meter.activity.earned / Math.max(1, meter.activity.cap) : 0}
          tone={colors.lume}
          sub={meter ? tr('of {cap} XP', { cap: formatNumber(meter.activity.cap) }) : null}
        />
        <MiniRing
          delay={160}
          label={tr('Rest & fuel')}
          value={meter ? formatNumber(meter.lifestyle.earned) : '–'}
          share={meter ? meter.lifestyle.earned / Math.max(1, meter.lifestyle.cap) : 0}
          tone={colors.success}
          sub={meter ? tr('of {cap} XP', { cap: formatNumber(meter.lifestyle.cap) }) : null}
        />
      </View>
      {insight ? <Text style={styles.insight} numberOfLines={1}>{insight}</Text> : null}
      {goal}
      <View style={styles.actions}>
        <Button small label={tr('Start {sport}', { sport: sport.toLowerCase() })} icon="clock" onPress={() => router.push({ pathname: '/start', params: { type: typeKey } })} style={{ flex: 1 }} />
        <Button small label={t('a.dash.logWorkout')} icon="edit" variant="secondary" onPress={() => router.push('/log')} style={styles.outline} />
      </View>
    </View>
  );
}

const MINI = 72;

/** A 6-digit hex colour at low opacity, for a ring's track. */
const faint = (hex: string) => (/^#[0-9a-f]{6}$/i.test(hex) ? `${hex}2E` : colors.lumeSoft);

/** One of Home's three small rings: a number inside, what it counts below. `sub` is read by screen readers only. */
function MiniRing({ label, value, share, tone, sub, delay = 0 }: { label: string; value: string; share: number; tone: string; sub?: string | null; /** ms before the first fill, for a left-to-right cascade. */ delay?: number }) {
  // Starts empty and fills once mounted, like the session summary ring; later changes animate
  // from the current value. Arc jumps instead when Reduce Motion is on.
  const target = Math.max(0, Math.min(1, share));
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const timer = setTimeout(() => setShown(target), 60 + delay);
    return () => clearTimeout(timer);
  }, [target, delay]);
  return (
    <View style={styles.mini} accessible accessibilityLabel={[label, value, sub].filter(Boolean).join(', ')}>
      <View style={{ width: MINI, height: MINI }}>
        <Arc size={MINI} stroke={6} share={shown} tone={tone} track={faint(tone)} />
        <View style={styles.miniInner}>
          <Text numberOfLines={1} adjustsFontSizeToFit style={styles.miniValue}>{value}</Text>
        </View>
      </View>
      <Text style={styles.miniLabel} numberOfLines={1}>{label}</Text>
    </View>
  );
}

/** A round glass button with its icon dead centre, like the session header's close button. */
function GlassButton({ icon, label, onPress, badge }: { icon: IconName; label: string; onPress: () => void; badge?: number }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={6} onPress={onPress} style={({ pressed }) => [styles.glass, pressed ? { opacity: 0.7 } : null]}>
      <Icon name={icon} size={20} color={colors.text} />
      {badge ? <View style={styles.badge}><Text style={styles.badgeText}>{badge > 9 ? '9+' : badge}</Text></View> : null}
    </Pressable>
  );
}

const glass = { borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: isDark ? 'rgba(11,13,20,0.55)' : 'rgba(245,243,247,0.7)' } as const;

const styles = StyleSheet.create({
  photo: { marginHorizontal: -space.lg, overflow: 'hidden', justifyContent: 'space-between' },
  art: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.lg },
  avatar: { width: 44, height: 44, borderRadius: 22, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', ...glass },
  brand: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  brandWord: { fontSize: 11, fontWeight: '600', letterSpacing: 4, color: colors.text },
  end: { flexDirection: 'row', gap: 8 },
  glass: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', ...glass },
  badge: { position: 'absolute', top: -2, right: -2, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, backgroundColor: colors.gold, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontSize: 10, fontWeight: '700', color: colors.bg },
  titleRow: { flexDirection: 'row', alignItems: 'flex-end', gap: space.md, paddingHorizontal: space.lg, paddingBottom: 4 },
  kickerRow: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', maxWidth: '100%' },
  readyDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.gold, marginLeft: 2 },
  kicker: { fontSize: 11, fontWeight: '600', letterSpacing: 1.8, color: colors.lume },
  title: { marginTop: 2, fontSize: 26, lineHeight: 32, fontWeight: '300', letterSpacing: -0.8, color: colors.text },
  rings: { flexDirection: 'row', justifyContent: 'space-around', marginTop: space.lg, marginBottom: space.md },
  insight: { textAlign: 'center', fontSize: 13, color: colors.lume, marginBottom: space.lg },
  actions: { flexDirection: 'row', gap: space.sm },
  outline: { flex: 1, backgroundColor: 'transparent', borderWidth: 1, borderColor: colors.lineStrong },
  mini: { alignItems: 'center', flex: 1 },
  miniInner: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  miniValue: { fontSize: 19, fontWeight: '600', color: colors.text },
  miniLabel: { marginTop: 6, fontSize: 11, fontWeight: '600', letterSpacing: 1, color: colors.textMuted, textTransform: 'uppercase' },
});
