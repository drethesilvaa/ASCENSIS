import { getActivityType } from '@ascensis/engine';
import { router } from 'expo-router';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop, SvgXml } from 'react-native-svg';
import { Avatar } from '@/components/art/Avatar';
import { monoEmblemXml } from '@/components/art/ascensisMonoXml';
import type { ProfileBanner } from '@ascensis/engine';
import { sportHeaderArt } from '@/components/art/sportHeaders';
import { SummaryRing } from '@/components/session/SessionKit';
import { Button, Icon, T, Text, type IconName } from '@/components/ui';
import { formatNumber } from '@/lib/format';
import { tr, useT } from '@/lib/i18n';
import { colors, isDark, space } from '@/theme';

/** Photo height below the status bar: enough for the controls and the name, no more. */
const PHOTO_HEIGHT = 196;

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
 * sport's photo with glass controls, the athlete's name, today's XP ring, and the
 * two ways in (start that sport live, or log by hand).
 */
export function HomeHero({ typeKey, banner, name, kicker, level, photoUrl, sex, unread, xpToday, xpCap, sessionsToday }: {
  typeKey: string;
  /** The athlete's banner (useMyBanner), the same photo that heads their profile. */
  banner: ProfileBanner;
  name: string;
  kicker: string;
  level: number;
  photoUrl?: string | null;
  sex?: 'male' | 'female' | 'unspecified' | null;
  unread?: number;
  xpToday: number;
  /** Today's training and rest & fuel caps together; the ring fills against it. */
  xpCap: number;
  sessionsToday: number;
}) {
  const { t } = useT();
  const insets = useSafeAreaInsets();
  const trained = sessionsToday > 0;
  const sport = tr(getActivityType(typeKey)?.name ?? typeKey);
  return (
    <View>
      {/* Bleeds to the screen edges and under the status bar, like the session header. */}
      <View style={[styles.photo, { height: PHOTO_HEIGHT + insets.top, marginTop: -(insets.top + space.sm) }]}>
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
        <View style={[styles.controls, { marginTop: insets.top + 8 }]}>
          {/* Centred on the screen, whatever sits on either side. */}
          <View pointerEvents="none" style={styles.brand} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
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
            <Text style={styles.kicker} numberOfLines={1}>{kicker.toUpperCase()}</Text>
            <T style={styles.title} accessibilityRole="header" numberOfLines={1}>{name}</T>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={tr('Level {level}', { level })} onPress={() => router.push('/progress-log')} style={styles.pill}>
            <View style={styles.pillDot} />
            <Text style={styles.pillText}>{tr('LEVEL {level}', { level })}</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.ring}>
        <SummaryRing
          size={200}
          progress={xpToday / Math.max(1, xpCap)}
          label={tr('XP TODAY')}
          value={`+${formatNumber(xpToday)}`}
          sub={trained ? (sessionsToday === 1 ? tr('1 session') : tr('{count} sessions', { count: sessionsToday })) : tr('Nothing logged yet')}
          subTone={trained ? colors.success : colors.textMuted}
          tone={trained ? colors.success : colors.gold}
        />
      </View>
      <Button label={tr('Start {sport}', { sport: sport.toLowerCase() })} icon="clock" onPress={() => router.push({ pathname: '/start', params: { type: typeKey } })} />
      <Button label={t('a.dash.logWorkout')} icon="edit" variant="ghost" onPress={() => router.push('/log')} style={{ marginTop: space.xs }} />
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
  titleRow: { flexDirection: 'row', alignItems: 'flex-end', gap: space.md, paddingHorizontal: space.lg, paddingBottom: space.sm },
  kicker: { fontSize: 11, fontWeight: '600', letterSpacing: 1.8, color: colors.lume },
  title: { marginTop: 2, fontSize: 34, lineHeight: 40, fontWeight: '300', letterSpacing: -0.8, color: colors.text },
  pill: { height: 28, borderRadius: 14, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, marginBottom: 6, ...glass, borderColor: colors.lume },
  pillDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.lume },
  pillText: { fontSize: 10, fontWeight: '600', letterSpacing: 1.5, color: colors.lume },
  ring: { alignItems: 'center', marginTop: space.sm, marginBottom: space.md },
});
