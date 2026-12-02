import { bjjSubmissionName, friendVisibleRoute, getActivityType, publicBjj, type PublicBjj } from '@ascensis/engine';
import * as Haptics from 'expo-haptics';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { type HostInstance, Image, Modal, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import Animated, { Easing, FadeIn, FadeInDown, FadeInUp, useReducedMotion, ZoomIn } from 'react-native-reanimated';
import Svg, { Circle, Defs, G, Line, LinearGradient, Path, Pattern, RadialGradient, Rect, Stop } from 'react-native-svg';
import { errorMessage } from '@/api/client';
import { activityPhotoUri, useActivityPhoto, useInvite } from '@/api/hooks';
import type { ActivityDetail, ActivityPhoto } from '@/api/types';
import { AscensisLogo } from '@/components/art/AscensisLogo';
import { Button, Chip, Icon, Notice, Row, Segmented, T, Text } from '@/components/ui';
import { formatClock, formatDate } from '@/lib/format';
import { tr, trMaybe } from '@/lib/i18n';
import { useScreenInsets } from '@/lib/screenInsets';
import { track } from '@/services/monitoring';
import { canCopySticker, copyViewAsSticker, SHARE_FORMATS, shareViewAsImage, shareViewAsSticker, type ShareFormat } from '@/services/shareImage';
import { colors, fonts, radius, space } from '@/theme';
import { photoStats } from './ActivityPost';
import { RouteOutline } from './RouteMap';
import { beltColour, MEDAL_COLOURS, MEDAL_NAMES } from './Bjj';

/** What goes on a share card. Built from your own session only. */
export interface ShareCardData {
  /** `assessment`: a test result (R9); `typeKey` is then the test's key. */
  kind?: 'activity' | 'assessment';
  typeKey: string;
  title: string;
  startedAt: string;
  stats: { label: string; value: string }[];
  photoId?: string | null;
  caption?: string | null;
  /** Encoded polyline with its ends trimmed (friendVisibleRoute), never the full route. */
  route?: string | null;
  xp?: number | null;
  /** One line of pride, e.g. "New record · 5 km". */
  highlight?: string | null;
  athlete?: { name: string; rank?: string | null } | null;
  /** Session length, for the big time numeral. */
  durationSec?: number | null;
  /** BJJ: counts, roll strip and belt (never a partner). */
  bjj?: PublicBjj | null;
  /** Moving time of each full kilometre (runs and walks with a GPS route, or entered by hand). */
  splits?: number[] | null;
}

/** Never on a card: they describe the athlete's body, not the session. */
const PRIVATE_STATS = new Set(['Avg heart rate', 'Max heart rate', 'Effort']);
const publicStats = (stats: { label: string; value: string }[]) => stats.filter((s) => !PRIVATE_STATS.has(s.label)).slice(0, 3);

/** `activity_shared`, or `assessment_shared` for a test result. */
function sharedEvent(data: ShareCardData, props: { format: string; photo: boolean }) {
  if (data.kind === 'assessment') track('assessment_shared', { format: props.format, typeKey: data.typeKey });
  else track('activity_shared', { ...props, type: data.typeKey });
}

/**
 * A test result's card (R9): the score leads, then the measured value; the
 * attribute it feeds and any age-graded score go on the highlight line. The
 * athlete's rank sits in the footer as on every card.
 */
export function shareDataFromAssessment(r: {
  typeKey: string; name: string; score: number; value: string; measuredAt: string; xp?: number | null;
  attribute?: string | null; ageGraded?: { gradedScore: number; bracket: { label: string } } | null;
}, athlete?: ShareCardData['athlete']): ShareCardData {
  const graded = r.ageGraded ? `${tr('Age-graded')} ${Math.round(r.ageGraded.gradedScore)} · ${r.ageGraded.bracket.label}` : null;
  return {
    kind: 'assessment',
    typeKey: r.typeKey,
    title: r.name,
    startedAt: r.measuredAt,
    stats: [{ label: 'Score', value: String(Math.round(r.score)) }, { label: 'Result', value: r.value }],
    xp: r.xp ?? null,
    highlight: [r.attribute ? trMaybe(r.attribute) : null, graded].filter(Boolean).join(' · ') || null,
    athlete: athlete ?? null,
  };
}

/** The baseline summary's card: its best three scores, the best leading. */
export function shareDataFromBaseline(results: { name: string; score: number }[], xp: number, at: string, athlete?: ShareCardData['athlete']): ShareCardData {
  const best = [...results].sort((a, b) => b.score - a.score).slice(0, 3);
  return {
    kind: 'assessment',
    typeKey: 'baseline',
    title: 'My baseline',
    startedAt: at,
    stats: best.map((r) => ({ label: r.name, value: String(Math.round(r.score)) })),
    xp,
    highlight: tr(`${results.length} tests`),
    athlete: athlete ?? null,
  };
}

/** The card from the activity screen, where the full session is known. */
export function shareDataFromDetail(a: ActivityDetail, athlete?: ShareCardData['athlete']): ShareCardData {
  const m = a.metrics ?? {};
  const sets = (a.sets ?? []).filter((s) => !s.isWarmup);
  const volume = sets.reduce((sum, s) => sum + (s.weightKg ?? 0) * (s.reps ?? 0), 0);
  const stats = photoStats({
    typeKey: a.typeKey, startedAt: a.startedAt, localDate: a.localDate, durationSec: a.durationSec,
    stats: {
      distanceKm: m.distanceKm ?? null, elevationGainM: m.elevationGainM ?? null, avgPowerW: m.avgPowerW ?? null,
      steps: m.steps ?? null, rounds: m.rounds ?? null, rpe: null, label: m.label ?? null,
      avgHeartRate: null, maxHeartRate: null, sets: sets.length || null, volumeKg: volume || null,
    },
  });
  const record = a.records.find((r) => r.isRecord);
  // BJJ: time, rolls and subs, with the medal or the favourite finish as the line of pride. Never a partner.
  const bjj = a.typeKey === 'bjj' ? publicBjj(m.bjj) : null;
  const bjjStats = bjj ? [
    ...stats.filter((s) => s.label === 'Time'),
    ...(bjj.rolls ? [{ label: 'Rolls', value: String(bjj.rolls) }] : []),
    ...(bjj.rolls || bjj.subs ? [{ label: 'Subs', value: String(bjj.subs) }] : []),
  ] : null;
  const bjjHighlight = bjj?.competition?.medal
    ? `${tr(MEDAL_NAMES[bjj.competition.medal])}${bjj.competition.event ? ` · ${bjj.competition.event}` : ''}`
    : bjj?.favourite ? `${tr('Favourite finish')} · ${tr(bjjSubmissionName(bjj.favourite))}` : null;
  return {
    typeKey: a.typeKey,
    title: m.label ?? getActivityType(a.typeKey)?.name ?? a.typeKey,
    startedAt: a.startedAt,
    stats: publicStats(bjjStats ?? stats),
    photoId: a.photos?.[0]?.id ?? null,
    caption: a.photos?.[0]?.caption ?? null,
    // Ends trimmed, as friends see it, on every card style: a shared route never points at a front door.
    route: friendVisibleRoute(a.route),
    xp: a.xp ?? null,
    highlight: record ? `${tr('New record')} · ${record.label}` : bjjHighlight,
    athlete,
    durationSec: a.durationSec,
    bjj,
    splits: m.splitsSecPerKm?.length ? m.splitsSecPerKm : null,
  };
}

/** The card from a photo on your profile. */
export function shareDataFromPhoto(photo: ActivityPhoto, athlete?: ShareCardData['athlete']): ShareCardData {
  const a = photo.activity;
  return {
    typeKey: a.typeKey,
    title: a.stats?.label ?? getActivityType(a.typeKey)?.name ?? a.typeKey,
    startedAt: a.startedAt,
    stats: publicStats(photoStats(a)),
    photoId: photo.photoId,
    caption: photo.caption,
    athlete,
    durationSec: a.durationSec ?? null,
    bjj: a.bjj ?? null,
  };
}

/** The card is always drawn on the logo's night ground, whatever the app theme. */
const INK = { bg: '#0B0D14', text: '#EEEAF2', muted: '#B1A9BD', faint: '#857D93', gold: '#F2C97F', lume: '#B7A6C3', line: 'rgba(238,234,242,0.14)', panel: 'rgba(238,234,242,0.06)' };
const OUTCOME_INK = { win: INK.gold, loss: '#E08A80', even: 'rgba(238,234,242,0.28)' } as const;
/** Layout unit: the card is designed 360 wide and scales to any width. */
const BASE = 360;

/** Mix a colour toward white, so dark belt colours still read on the night ground. */
function lighten(hex: string, amount: number): string {
  const n = Number.parseInt(hex.replace('#', ''), 16);
  const mix = (c: number) => Math.round(c + (255 - c) * amount);
  return `rgb(${mix((n >> 16) & 255)},${mix((n >> 8) & 255)},${mix(n & 255)})`;
}

/** The card's accent: the belt worn for BJJ (white reads as gold, black as its red bar), gold otherwise. */
function accentFor(data: ShareCardData): string {
  const step = data.bjj?.belt?.stepKey;
  if (!step || step === 'white' || step.startsWith('grey') || step.startsWith('yellow')) return INK.gold;
  if (step === 'black') return '#E2675F';
  const base = beltColour(step);
  return base ? lighten(base, 0.38) : INK.gold;
}

/** A repeatable random stream from the session, so its art is the same every time it is shared. */
function seeded(key: string) {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

/** The number the card is about: rolls, distance or volume, else the time. */
/** The final number written with fewer of its digits filled in: `t` of the way up from zero, same separators. */
function countedTo(final: string, t: number): string {
  const digits = final.replace(/\D/g, '');
  if (t >= 1 || !digits || /[–-]/.test(final)) return final;
  const now = String(Math.round(Number(digits) * t)).padStart(digits.length, '0');
  let i = 0;
  return final.replace(/\d/g, () => now[i++]!).replace(/^0+(?=\d)/, '');
}

type Hero = { value: string; unit: string; label: string; rest: ShareCardData['stats']; count?: (t: number) => string };

function heroOf(data: ShareCardData): Hero {
  // A competition is about the result: the match record leads, the time moves down.
  const comp = data.bjj?.competition;
  if (comp && comp.won + comp.lost > 0) return { value: `${comp.won}–${comp.lost}`, unit: '', label: 'Match record', rest: data.stats };
  const order = ['Distance', 'Volume', 'Rolls', 'Steps', 'Time', 'Sets'];
  const pick = order.map((l) => data.stats.find((s) => s.label === l)).find(Boolean) ?? data.stats[0];
  const rest = data.stats.filter((s) => s !== pick);
  if (!pick) return { value: '', unit: '', label: '', rest };
  if (pick.label === 'Time' && data.durationSec) {
    const m = Math.round(data.durationSec / 60);
    // Time counts in minutes, so 1:30 never passes through 0:99.
    const clock = (mins: number) => (m >= 60 ? `${Math.floor(mins / 60)}:${String(mins % 60).padStart(2, '0')}` : String(mins));
    return { value: clock(m), unit: m >= 60 ? 'h' : 'min', label: 'Time', rest, count: (t) => clock(Math.round(m * t)) };
  }
  // Digits may be grouped with a (narrow) no-break space in Portuguese: "12 345 steps" is one number.
  const match = /^(\d[\d.,:]*(?:[\s\u00a0\u202f]\d{3})*)\s*(.*)$/.exec(pick.value);
  return match
    ? { value: match[1]!, unit: match[2] ?? '', label: pick.label, rest, count: (t) => countedTo(match[1]!, t) }
    : { value: pick.value, unit: '', label: pick.label, rest };
}

/** Inter Black's rough advance per character, in ems: narrow for punctuation. */
const glyphWidth = (text: string) => [...text].reduce((w, c) => w + (/[.,:]/.test(c) ? 0.3 : /[–-]/.test(c) ? 0.55 : 0.66), 0);

/** The largest numeral size (up to `max`) that keeps the number and its unit on one line. */
function fitHero(value: string, unit: string, max: number, room: number): number {
  const at = (size: number) => size * glyphWidth(value) + (unit ? size * 0.24 * unit.length * 0.62 + size * 0.06 : 0);
  return Math.min(max, max * (room / at(max)));
}

/** Text that counts up to its final value once, after `delay` ms. Draws the final value at once when still. */
function Counting({ live, delay, duration = 1100, render, onDone, style }: { live: boolean; delay: number; duration?: number; render: (t: number) => string; onDone?: () => void; style: object }) {
  const [t, setT] = useState(live ? 0 : 1);
  useEffect(() => {
    if (!live) return;
    let frame = 0;
    const began = Date.now() + delay;
    const step = () => {
      const k = Math.max(0, Math.min(1, (Date.now() - began) / duration));
      setT(1 - Math.pow(1 - k, 3));
      if (k < 1) frame = requestAnimationFrame(step);
      else onDone?.();
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
    // Runs once: the count is the arrival, not a reaction to new values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live]);
  return <Text allowFontScaling={false} numberOfLines={1} style={style}>{render(t)}</Text>;
}

/** Arrives with a short rise after `delay` ms when the card is live; just there otherwise. */
function Rise({ live, delay, children, style }: { live: boolean; delay: number; children: ReactNode; style?: object }) {
  return <Animated.View entering={live ? FadeInDown.delay(delay).duration(420).easing(Easing.out(Easing.cubic)) : undefined} style={style}>{children}</Animated.View>;
}

/**
 * The image people post. Story (9:16) and post (4:5) share one layout: brand
 * and date on top, one big number, the session's own art, then the details
 * and who trained, where Instagram leaves them clear.
 *
 * Without a photo it is a poster: a giant numeral over contour lines drawn
 * from the session (no two sessions look alike), tinted with the belt for
 * jiu-jitsu, with the rolls laid out as a tape or the medal.
 *
 * `animate` plays it in as the recap after logging: the number counts up, the
 * rolls rise one by one, the details follow. The image that is shared is
 * always drawn still.
 */
export function ShareCard({ data, format, width, photoUri, onPhotoLoad, animate = false }: { data: ShareCardData; format: ShareFormat; width: number; photoUri: string | null; onPhotoLoad?: () => void; animate?: boolean }) {
  const reduceMotion = useReducedMotion();
  const live = animate && !reduceMotion;
  const u = width / BASE;
  const { width: pw, height: ph } = SHARE_FORMATS[format];
  const height = Math.round(width * (ph / pw));
  const story = format === 'story';
  // Stories put their own controls over the top and bottom 14%: keep the content inside.
  const padTop = (story ? 54 : 22) * u;
  const padBottom = (story ? 62 : 22) * u;
  const pad = 24 * u;
  const accent = accentFor(data);
  const sport = tr(getActivityType(data.typeKey)?.name ?? data.title);
  const customTitle = data.title !== (getActivityType(data.typeKey)?.name ?? data.title) ? data.title : null;
  const hero = heroOf(data);
  const poster = !photoUri;
  const heroSize = fitHero(hero.value, tr(hero.unit), (poster ? (story ? 136 : 104) : story ? 72 : 60) * u, width - pad * 2);
  const tape = poster && data.bjj && !data.bjj.competition && data.bjj.strip.length > 0 ? data.bjj.strip : null;
  const medal = poster ? data.bjj?.competition?.medal ?? null : null;
  const showRoute = poster && !!data.route && !tape && !medal;

  return (
    <View style={{ width, height, backgroundColor: INK.bg, overflow: 'hidden' }}>
      {photoUri ? (
        <>
          <Image source={{ uri: photoUri }} resizeMode="cover" onLoad={onPhotoLoad} style={{ position: 'absolute', width, height }} />
          {/* Shades so white text reads on any photo. */}
          <Svg width={width} height={height} style={{ position: 'absolute' }}>
            <Defs>
              <LinearGradient id="top" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={INK.bg} stopOpacity={0.65} />
                <Stop offset="1" stopColor={INK.bg} stopOpacity={0} />
              </LinearGradient>
              <LinearGradient id="bottom" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={INK.bg} stopOpacity={0} />
                <Stop offset="0.5" stopColor={INK.bg} stopOpacity={0.75} />
                <Stop offset="1" stopColor={INK.bg} stopOpacity={0.95} />
              </LinearGradient>
            </Defs>
            <Rect x={0} y={0} width={width} height={height * 0.22} fill="url(#top)" />
            <Rect x={0} y={height * (story ? 0.42 : 0.32)} width={width} height={height * (story ? 0.58 : 0.68)} fill="url(#bottom)" />
          </Svg>
        </>
      ) : (
        <Animated.View entering={live ? FadeIn.duration(900) : undefined} style={{ position: 'absolute', width, height }}>
          <PosterGround data={data} width={width} height={height} u={u} accent={accent} />
        </Animated.View>
      )}

      <View style={{ flex: 1, paddingTop: padTop, paddingBottom: padBottom, paddingHorizontal: pad }}>
        {/* Brand and date */}
        <Row gap={7 * u} align="center">
          <AscensisLogo size={22 * u} />
          <Text allowFontScaling={false} style={{ flex: 1, fontFamily: fonts.wordmark, fontSize: 11 * u, letterSpacing: 2.8 * u, color: INK.text }}>ASCENSIS</Text>
          <Text allowFontScaling={false} style={{ fontFamily: fonts.bodySemiBold, fontSize: 10.5 * u, letterSpacing: 1.4 * u, color: INK.muted }}>{formatDate(data.startedAt, false).toUpperCase()}</Text>
        </Row>

        {/* The number */}
        <View style={{ flex: 1, justifyContent: poster ? 'center' : 'flex-end', paddingBottom: 14 * u }}>
          <Text allowFontScaling={false} numberOfLines={1} style={{ fontFamily: fonts.bodyBold, fontSize: 11.5 * u, letterSpacing: 2.2 * u, color: accent }}>{sport.toUpperCase()}</Text>
          {hero.value ? (
            <Row gap={6 * u} align="flex-end" style={{ marginTop: 2 * u }}>
              <Counting
                live={live && !!hero.count}
                delay={250}
                render={(t) => (hero.count ? hero.count(t) : hero.value)}
                onDone={() => void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined)}
                style={{ fontFamily: fonts.poster, fontSize: heroSize, lineHeight: heroSize * 1.02, letterSpacing: -heroSize * (hero.value.includes('–') ? 0.01 : 0.045), paddingRight: heroSize * 0.06, color: INK.text, fontVariant: ['tabular-nums'] }}
              />
              {hero.unit ? <Text allowFontScaling={false} style={{ fontFamily: fonts.bodyBold, fontSize: heroSize * 0.24, color: INK.muted, marginBottom: heroSize * 0.16, marginLeft: -heroSize * 0.06 }}>{tr(hero.unit)}</Text> : null}
            </Row>
          ) : null}
          {/* With a route drawn, the caption is dropped so the card keeps its header clear. */}
          {hero.label && hero.unit !== tr(hero.label).toLowerCase() && !showRoute ? (
            <Text allowFontScaling={false} style={{ fontFamily: fonts.bodySemiBold, fontSize: 11 * u, letterSpacing: 1.6 * u, color: INK.faint, marginTop: 2 * u }}>{tr(hero.label).toUpperCase()}</Text>
          ) : null}

          {tape ? <RollTape strip={tape} u={u} width={width - pad * 2} tall={story} live={live} /> : null}
          {medal ? <Medal medal={medal} u={u} size={story ? 104 : 60} live={live} /> : null}
          {showRoute ? (
            <Animated.View entering={live ? FadeIn.delay(500).duration(1000) : undefined} style={{ marginTop: (story ? 18 : 10) * u, alignItems: 'center' }}>
              <RouteOutline route={data.route} width={width - pad * 2} height={(story ? 170 : 76) * u} stroke={accent} background="transparent" strokeWidth={3.5 * u} label="Route" />
            </Animated.View>
          ) : null}
        </View>

        {/* Details */}
        <View>
          {customTitle ? <Text allowFontScaling={false} numberOfLines={2} style={{ fontFamily: fonts.display, fontSize: 22 * u, lineHeight: 26 * u, letterSpacing: -0.4 * u, color: INK.text, marginBottom: 8 * u }}>{customTitle}</Text> : null}
          {data.caption && story ? <Text allowFontScaling={false} numberOfLines={2} style={{ fontFamily: fonts.lore, fontSize: 13.5 * u, lineHeight: 18 * u, color: INK.muted, marginBottom: 10 * u }}>{data.caption}</Text> : null}
          {data.highlight ? (
            <Rise live={live} delay={1250}>
              <Row gap={7 * u} align="center" style={{ marginBottom: 12 * u }}>
                <Text allowFontScaling={false} style={{ fontSize: 13 * u, color: accent }}>✦</Text>
                <Text allowFontScaling={false} numberOfLines={1} style={{ flex: 1, fontFamily: fonts.bodySemiBold, fontSize: 13.5 * u, color: INK.text }}>{data.highlight}</Text>
              </Row>
            </Rise>
          ) : null}
          {hero.rest.length > 0 ? (
            <Row gap={8 * u}>
              {hero.rest.slice(0, 3).map((s, i) => (
                <Rise key={s.label} live={live} delay={850 + i * 110} style={{ flex: 1, paddingVertical: 10 * u, paddingHorizontal: 12 * u, borderRadius: 14 * u, backgroundColor: INK.panel, borderWidth: 1, borderColor: INK.line }}>
                  <Text allowFontScaling={false} numberOfLines={1} style={{ fontFamily: fonts.bodySemiBold, fontSize: 9.5 * u, letterSpacing: 1.3 * u, color: INK.muted }}>{tr(s.label).toUpperCase()}</Text>
                  <Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: fonts.poster, fontSize: 24 * u, lineHeight: 29 * u, letterSpacing: -0.5 * u, color: INK.text, marginTop: 2 * u, fontVariant: ['tabular-nums'] }}>{s.value}</Text>
                </Rise>
              ))}
            </Row>
          ) : null}

          <Row gap={10 * u} align="center" style={{ marginTop: 16 * u, paddingTop: 12 * u, borderTopWidth: 1, borderTopColor: INK.line }}>
            <View style={{ flex: 1 }}>
              <Text allowFontScaling={false} numberOfLines={1} style={{ fontFamily: fonts.bodySemiBold, fontSize: 13 * u, color: INK.text }}>{data.athlete?.name ?? tr('Join me in Ascensis')}</Text>
              <Text allowFontScaling={false} numberOfLines={1} style={{ fontFamily: fonts.body, fontSize: 10.5 * u, color: INK.muted, marginTop: 1 * u }}>
                {data.athlete?.rank ?? tr('Train. Level up. Ascend.')}
              </Text>
            </View>
            {(data.xp ?? 0) > 0 ? (
              <View style={{ alignItems: 'flex-end' }}>
                <Counting live={live} delay={1400} duration={800} render={(t) => `+${Math.round((data.xp ?? 0) * t)} XP`} style={{ fontFamily: fonts.poster, fontSize: 15 * u, color: accent, fontVariant: ['tabular-nums'] }} />
                <Text allowFontScaling={false} style={{ fontFamily: fonts.body, fontSize: 9.5 * u, color: INK.faint, marginTop: 1 * u }}>{tr('on Ascensis')}</Text>
              </View>
            ) : null}
          </Row>
        </View>
      </View>
    </View>
  );
}

/**
 * The night ground of a card without a photo: a soft glow in the accent,
 * contour lines drawn from the session, and a fine grain, so it reads as
 * print, not as an app screen.
 */
function PosterGround({ data, width, height, u, accent }: { data: ShareCardData; width: number; height: number; u: number; accent: string }) {
  const art = useMemo(() => {
    const rnd = seeded(`${data.startedAt}|${data.typeKey}|${data.stats.map((s) => s.value).join()}`);
    const cx = width * (0.55 + rnd() * 0.3);
    const cy = height * (0.28 + rnd() * 0.14);
    const phase = [rnd() * 6.28, rnd() * 6.28, rnd() * 6.28];
    const rings = Array.from({ length: 11 }, (_, k) => {
      const r = (34 + k * 26) * u;
      const pts = Array.from({ length: 64 }, (_, i) => {
        const a = (i / 64) * Math.PI * 2;
        const wobble = 1 + 0.13 * Math.sin(3 * a + phase[0]! + k * 0.22) + 0.07 * Math.sin(5 * a + phase[1]! - k * 0.15) + 0.04 * Math.sin(8 * a + phase[2]!);
        return [cx + Math.cos(a) * r * wobble, cy + Math.sin(a) * r * wobble * 0.92] as const;
      });
      const mid = (i: number) => { const p = pts[i % 64]!; const q = pts[(i + 1) % 64]!; return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; };
      let d = `M${mid(0).join(',')}`;
      for (let i = 1; i <= 64; i++) d += ` Q${pts[i % 64]!.join(',')} ${mid(i).join(',')}`;
      return { d: `${d} Z`, opacity: 0.2 - k * 0.014 };
    });
    const grain = Array.from({ length: 260 }, () => ({ x: rnd() * width, y: rnd() * height, r: (0.35 + rnd() * 0.55) * u, o: 0.05 + rnd() * 0.08 }));
    return { cx, cy, rings, grain };
  }, [data.startedAt, data.typeKey, data.stats, width, height, u]);

  const weave = data.bjj?.gi === 'gi' ? 'gi' : data.bjj?.gi === 'nogi' ? 'nogi' : null;
  return (
    <Svg width={width} height={height} style={{ position: 'absolute' }}>
      <Defs>
        <RadialGradient id="glow" cx={art.cx} cy={art.cy} r={width * 0.85} gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor={accent} stopOpacity={0.26} />
          <Stop offset="0.5" stopColor={INK.lume} stopOpacity={0.06} />
          <Stop offset="1" stopColor={INK.bg} stopOpacity={0} />
        </RadialGradient>
        <LinearGradient id="floor" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={INK.bg} stopOpacity={0} />
          <Stop offset="1" stopColor={INK.bg} stopOpacity={0.9} />
        </LinearGradient>
        {weave === 'gi' ? (
          <Pattern id="weave" width={7 * u} height={7 * u} patternUnits="userSpaceOnUse">
            <Line x1={0} y1={3.5 * u} x2={7 * u} y2={3.5 * u} stroke={INK.text} strokeOpacity={0.05} strokeWidth={1} />
            <Line x1={3.5 * u} y1={0} x2={3.5 * u} y2={7 * u} stroke={INK.text} strokeOpacity={0.05} strokeWidth={1} />
          </Pattern>
        ) : weave === 'nogi' ? (
          <Pattern id="weave" width={22 * u} height={22 * u} patternUnits="userSpaceOnUse" patternTransform="rotate(-28)">
            <Rect x={0} y={0} width={8 * u} height={22 * u} fill={INK.text} fillOpacity={0.035} />
          </Pattern>
        ) : null}
      </Defs>
      <Rect x={0} y={0} width={width} height={height} fill="url(#glow)" />
      {weave ? <Rect x={0} y={0} width={width} height={height} fill="url(#weave)" /> : null}
      <G fill="none" stroke={accent} strokeWidth={1.1 * u}>
        {art.rings.map((ring, i) => <Path key={i} d={ring.d} strokeOpacity={Math.max(0.04, ring.opacity)} />)}
      </G>
      <G fill={INK.text}>
        {art.grain.map((g, i) => <Circle key={i} cx={g.x} cy={g.y} r={g.r} fillOpacity={g.o} />)}
      </G>
      <Rect x={0} y={height * 0.55} width={width} height={height * 0.45} fill="url(#floor)" />
    </Svg>
  );
}

/** Every roll of the session as a bar in the partner's belt colour, capped with how it went. */
function RollTape({ strip, u, width, tall, live = false, legend }: { strip: NonNullable<ShareCardData['bjj']>['strip']; u: number; width: number; tall: boolean; live?: boolean; /** Text style for the key, e.g. white with a shadow on a sticker. */ legend?: object }) {
  const gap = 6 * u;
  const barW = Math.min(30 * u, (width - gap * (strip.length - 1)) / strip.length);
  const barH = (tall ? 84 : 40) * u;
  return (
    <View style={{ marginTop: (tall ? 26 : 12) * u }}>
      <Row gap={gap} align="flex-end">
        {strip.map((s, i) => (
          // One roll after another, rising like a tally.
          <Animated.View key={i} entering={live ? FadeInUp.delay(450 + i * 120).springify().damping(13).stiffness(160) : undefined} style={{ width: barW, height: barH, borderRadius: 6 * u, overflow: 'hidden', backgroundColor: beltColour(s.belt) ?? '#2B2838', borderWidth: 1, borderColor: 'rgba(238,234,242,0.16)' }}>
            <View style={{ flex: 1 }} />
            <View style={{ height: 9 * u, backgroundColor: OUTCOME_INK[s.outcome] }} />
          </Animated.View>
        ))}
      </Row>
      <Row gap={12 * u} style={{ marginTop: 8 * u }}>
        {(['win', 'loss', 'even'] as const).filter((o) => strip.some((s) => s.outcome === o)).map((o) => (
          <Row key={o} gap={5 * u} align="center">
            <View style={{ width: 7 * u, height: 7 * u, borderRadius: 4 * u, backgroundColor: OUTCOME_INK[o] }} />
            <Text allowFontScaling={false} style={{ fontFamily: fonts.bodyMedium, fontSize: 9.5 * u, letterSpacing: 1 * u, color: INK.muted, ...legend }}>{tr(o === 'win' ? 'Won' : o === 'loss' ? 'Lost' : 'Even').toUpperCase()}</Text>
          </Row>
        ))}
      </Row>
    </View>
  );
}

function Medal({ medal, u, size, live = false }: { medal: keyof typeof MEDAL_COLOURS; u: number; size: number; live?: boolean }) {
  const s = size * u;
  return (
    <Animated.View entering={live ? ZoomIn.delay(600).springify().damping(9).stiffness(140) : undefined} style={{ marginTop: 18 * u, alignSelf: 'flex-start' }}>
      <Svg width={s} height={s} viewBox="0 0 64 64" accessibilityLabel={trMaybe(`${MEDAL_NAMES[medal]} medal`)}>
        <Path d="M20 2 L32 26 L44 2 Z" fill="#C8463F" />
        <Circle cx={32} cy={41} r={21} fill={MEDAL_COLOURS[medal]} />
        <Circle cx={32} cy={41} r={15} fill="none" stroke="#FFFFFF" strokeOpacity={0.5} strokeWidth={1.6} />
        <Path d="M32 31.5 l3 6.2 6.8 1 -4.9 4.8 1.2 6.8 -6.1 -3.2 -6.1 3.2 1.2 -6.8 -4.9 -4.8 6.8 -1 Z" fill="#FFFFFF" fillOpacity={0.85} />
      </Svg>
    </Animated.View>
  );
}

/**
 * The share sheet: pick story or post, keep or drop the photo, see the image
 * exactly as it will be posted, then hand it to the system share sheet.
 */
/**
 * The sticker: only the numbers, white on a clear background, to paste over
 * your own photo in an Instagram story (like Strava's stats stickers). A soft
 * shadow keeps it readable on bright photos.
 */
export function ShareSticker({ data, width }: { data: ShareCardData; width: number }) {
  const u = width / BASE;
  const pad = 18 * u;
  const hero = heroOf(data);
  const sport = tr(getActivityType(data.typeKey)?.name ?? data.title);
  const heroSize = fitHero(hero.value, tr(hero.unit), 100 * u, width - pad * 2);
  const shade = { textShadowColor: 'rgba(0,0,0,0.5)', textShadowOffset: { width: 0, height: 1 * u }, textShadowRadius: 10 * u };
  const tape = data.bjj && !data.bjj.competition && data.bjj.strip.length > 0 ? data.bjj.strip : null;
  return (
    <View style={{ width, padding: pad }}>
      <Row gap={6 * u} align="center">
        <AscensisLogo size={18 * u} />
        <Text allowFontScaling={false} style={{ fontFamily: fonts.wordmark, fontSize: 10 * u, letterSpacing: 2.6 * u, color: '#FFFFFF', ...shade }}>ASCENSIS</Text>
      </Row>
      <Text allowFontScaling={false} numberOfLines={1} style={{ fontFamily: fonts.bodyBold, fontSize: 12 * u, letterSpacing: 2 * u, color: '#FFFFFF', marginTop: 12 * u, ...shade }}>{sport.toUpperCase()}</Text>
      {hero.value ? (
        <Row gap={5 * u} align="flex-end">
          <Text allowFontScaling={false} numberOfLines={1} style={{ fontFamily: fonts.poster, fontSize: heroSize, lineHeight: heroSize * 1.04, letterSpacing: -heroSize * (hero.value.includes('–') ? 0.01 : 0.045), paddingRight: heroSize * 0.06, color: '#FFFFFF', fontVariant: ['tabular-nums'], ...shade }}>{hero.value}</Text>
          {hero.unit ? <Text allowFontScaling={false} style={{ fontFamily: fonts.bodyBold, fontSize: heroSize * 0.24, color: '#FFFFFF', marginBottom: heroSize * 0.16, marginLeft: -heroSize * 0.06, ...shade }}>{tr(hero.unit)}</Text> : null}
        </Row>
      ) : null}
      {hero.label && hero.unit !== tr(hero.label).toLowerCase() ? (
        <Text allowFontScaling={false} style={{ fontFamily: fonts.bodyBold, fontSize: 11 * u, letterSpacing: 1.6 * u, color: '#FFFFFF', ...shade }}>{tr(hero.label).toUpperCase()}</Text>
      ) : null}
      {tape ? <RollTape strip={tape} u={u * 0.8} width={(width - pad * 2) / 0.8} tall={false} legend={{ color: '#FFFFFF', fontFamily: fonts.bodyBold, fontSize: 10 * u, ...shade }} /> : null}
      {hero.rest.length > 0 ? (
        <Row gap={18 * u} style={{ marginTop: 14 * u }}>
          {hero.rest.slice(0, 3).map((s) => (
            <View key={s.label}>
              <Text allowFontScaling={false} style={{ fontFamily: fonts.bodyBold, fontSize: 9.5 * u, letterSpacing: 1.3 * u, color: '#FFFFFF', opacity: 0.85, ...shade }}>{tr(s.label).toUpperCase()}</Text>
              <Text allowFontScaling={false} style={{ fontFamily: fonts.poster, fontSize: 22 * u, color: '#FFFFFF', fontVariant: ['tabular-nums'], ...shade }}>{s.value}</Text>
            </View>
          ))}
        </Row>
      ) : null}
      {data.highlight ? (
        <Text allowFontScaling={false} numberOfLines={1} style={{ fontFamily: fonts.bodyBold, fontSize: 12.5 * u, color: '#FFFFFF', marginTop: 12 * u, ...shade }}>✦ {data.highlight}</Text>
      ) : null}
    </View>
  );
}

export type StickerStyle = 'bold' | 'stats' | 'splits';

const STICKER_SHADE = (u: number) => ({ textShadowColor: 'rgba(0,0,0,0.5)', textShadowOffset: { width: 0, height: 1 * u }, textShadowRadius: 10 * u });

/** Which sticker styles a session has the numbers for. */
export function stickerStyles(data: ShareCardData): StickerStyle[] {
  return ['bold', ...(data.stats.length >= 2 || data.route ? ['stats' as const] : []), ...(data.splits?.length ? ['splits' as const] : [])];
}

/** Small and stacked, for a photo's corner: distance, pace, time and the route's shape. */
export function StatsSticker({ data, width }: { data: ShareCardData; width: number }) {
  const u = width / BASE;
  const shade = STICKER_SHADE(u);
  // Already trimmed by shareDataFromDetail; trimming again would cut more off.
  const route = data.route;
  return (
    <View style={{ padding: 18 * u, alignSelf: 'center', alignItems: 'center', minWidth: 150 * u }}>
      {data.stats.map((s) => (
        <View key={s.label} style={{ alignItems: 'center', marginBottom: 8 * u }}>
          <Text allowFontScaling={false} style={{ fontFamily: fonts.bodyBold, fontSize: 9 * u, color: '#FFFFFF', opacity: 0.9, ...shade }}>{tr(s.label)}</Text>
          <Text allowFontScaling={false} style={{ fontFamily: fonts.poster, fontSize: 22 * u, color: '#FFFFFF', fontVariant: ['tabular-nums'], ...shade }}>{s.value}</Text>
        </View>
      ))}
      {route ? <RouteOutline route={route} width={64 * u} height={64 * u} stroke={accentFor(data)} background="transparent" strokeWidth={3 * u} label="Route" /> : null}
      <Row gap={5 * u} align="center" style={{ marginTop: 8 * u }}>
        <AscensisLogo size={13 * u} />
        <Text allowFontScaling={false} style={{ fontFamily: fonts.wordmark, fontSize: 8 * u, letterSpacing: 2 * u, color: '#FFFFFF', ...shade }}>ASCENSIS</Text>
      </Row>
    </View>
  );
}

/** Long runs are shown in 5 km blocks, so a half or a marathon still fits a story. */
function splitRows(splits: number[]): { mark: number; pace: number }[] {
  if (splits.length <= 15) return splits.map((s, i) => ({ mark: i + 1, pace: s }));
  const rows: { mark: number; pace: number }[] = [];
  for (let i = 0; i + 5 <= splits.length; i += 5) rows.push({ mark: i + 5, pace: splits.slice(i, i + 5).reduce((a, b) => a + b, 0) / 5 });
  return rows;
}

/** Per-km splits as bars: the faster the kilometre, the longer its bar. */
export function SplitsSticker({ data, width }: { data: ShareCardData; width: number }) {
  const u = width / BASE;
  const shade = STICKER_SHADE(u);
  const rows = splitRows(data.splits ?? []);
  const blocks = (data.splits?.length ?? 0) > 15;
  const fastest = Math.min(...rows.map((r) => r.pace));
  const slowest = Math.max(...rows.map((r) => r.pace));
  const accent = accentFor(data);
  const barRoom = width - 36 * u - 28 * u - 52 * u;
  return (
    <View style={{ width, padding: 18 * u }}>
      <Text allowFontScaling={false} style={{ fontFamily: fonts.bodyBold, fontSize: 21 * u, color: '#FFFFFF', marginBottom: 12 * u, ...shade }}>{tr(blocks ? 'Splits per 5 km' : 'Splits per km')}</Text>
      {rows.map((r) => {
        const share = slowest === fastest ? 1 : 0.4 + 0.6 * ((slowest - r.pace) / (slowest - fastest));
        return (
          <Row key={r.mark} align="center" style={{ height: 19 * u }}>
            <Text allowFontScaling={false} style={{ width: 28 * u, fontFamily: fonts.bodyBold, fontSize: 11 * u, color: '#FFFFFF', fontVariant: ['tabular-nums'], ...shade }}>{r.mark}</Text>
            <View style={{ width: barRoom }}>
              <View style={{ width: barRoom * share, height: 8 * u, borderRadius: 4 * u, backgroundColor: accent, shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 6 * u, shadowOffset: { width: 0, height: 1 * u } }} />
            </View>
            <Text allowFontScaling={false} style={{ width: 52 * u, textAlign: 'right', fontFamily: fonts.bodyBold, fontSize: 11 * u, color: '#FFFFFF', fontVariant: ['tabular-nums'], ...shade }}>{formatClock(r.pace)}</Text>
          </Row>
        );
      })}
      <Row gap={6 * u} align="center" style={{ marginTop: 12 * u, alignSelf: 'center' }}>
        <AscensisLogo size={16 * u} />
        <Text allowFontScaling={false} style={{ fontFamily: fonts.wordmark, fontSize: 10 * u, letterSpacing: 2.6 * u, color: '#FFFFFF', ...shade }}>ASCENSIS</Text>
      </Row>
    </View>
  );
}

function StyledSticker({ data, width, style }: { data: ShareCardData; width: number; style: StickerStyle }) {
  if (style === 'splits' && data.splits?.length) return <SplitsSticker data={data} width={width} />;
  if (style === 'stats') return <StatsSticker data={data} width={width} />;
  return <ShareSticker data={data} width={width} />;
}

const STICKER_NAMES: Record<StickerStyle, string> = { bold: 'Bold', stats: 'Stats', splits: 'Splits' };

/** Every sticker the session has, side by side: tap one to pick it. */
function StickerPicker({ data, options, selected, height, onSelect }: { data: ShareCardData; options: StickerStyle[]; selected: StickerStyle; height: number; onSelect: (s: StickerStyle) => void }) {
  const { width: sw } = useWindowDimensions();
  const gap = space.md;
  const room = sw - space.lg * 2;
  // Two fit side by side; with three, the third peeks in so the row reads as scrollable.
  const tileW = Math.floor(options.length <= 2 ? (room - gap * (options.length - 1)) / options.length : (room - gap) / 2.3);
  const tileH = Math.min(height, Math.round(tileW * 1.9));
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: space.lg, gap, alignItems: 'center', flexGrow: 1, justifyContent: 'center' }}>
      {options.map((s) => {
        const on = s === selected;
        return (
          <Pressable key={s} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={trMaybe(`${STICKER_NAMES[s]} sticker`)} onPress={() => { onSelect(s); void Haptics.selectionAsync().catch(() => undefined); }} style={{ alignItems: 'center', gap: space.sm }}>
            <View style={{ width: tileW, height: tileH, borderRadius: radius.md, overflow: 'hidden', justifyContent: 'center', alignItems: 'center', borderWidth: 2, borderColor: on ? colors.gold : 'transparent', opacity: on ? 1 : 0.6 }}>
              <Checkerboard width={tileW} height={tileH} />
              <StyledSticker data={data} width={tileW - 4} style={s} />
              {on ? (
                <View style={{ position: 'absolute', top: space.sm, right: space.sm, width: 22, height: 22, borderRadius: 11, backgroundColor: colors.gold, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="check" size={14} color={INK.bg} strokeWidth={2.4} />
                </View>
              ) : null}
            </View>
            <T variant="small" color={on ? colors.text : colors.textMuted}>{STICKER_NAMES[s]}</T>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** A checkerboard, the usual sign for "clear background", under the sticker preview. */
function Checkerboard({ width, height }: { width: number; height: number }) {
  return (
    <Svg width={width} height={height} style={{ position: 'absolute' }}>
      <Defs>
        <Pattern id="check" width={20} height={20} patternUnits="userSpaceOnUse">
          <Rect x={0} y={0} width={20} height={20} fill="#5B5668" />
          <Rect x={0} y={0} width={10} height={10} fill="#77718A" />
          <Rect x={10} y={10} width={10} height={10} fill="#77718A" />
        </Pattern>
      </Defs>
      <Rect x={0} y={0} width={width} height={height} fill="url(#check)" />
    </Svg>
  );
}

type ShareMode = ShareFormat | 'sticker';

export function ShareActivitySheet({ data, onClose }: { data: ShareCardData | null; onClose: () => void }) {
  return (
    <Modal visible={!!data} animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
      {data ? <SheetBody data={data} onClose={onClose} /> : null}
    </Modal>
  );
}

function SheetBody({ data, onClose }: { data: ShareCardData; onClose: () => void }) {
  const insets = useScreenInsets();
  const { width: sw, height: sh } = useWindowDimensions();
  const [mode, setMode] = useState<ShareMode>('story');
  const format: ShareFormat = mode === 'sticker' ? 'story' : mode;
  const sticker = mode === 'sticker';
  const stickerRef = useRef<HostInstance>(null);
  const [stickerSize, setStickerSize] = useState<{ width: number; height: number } | null>(null);
  const stickerOptions = stickerStyles(data);
  // Splits lead when the run has them: it is the sticker runners post.
  const [stickerStyle, setStickerStyle] = useState<StickerStyle>(stickerOptions.includes('splits') ? 'splits' : 'bold');
  const [copied, setCopied] = useState(false);
  const [withPhoto, setWithPhoto] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const captureRef = useRef<HostInstance>(null);
  const photo = useActivityPhoto(data.photoId ?? undefined);
  const invite = useInvite();

  const hasPhoto = !!data.photoId;
  const photoUri = hasPhoto && withPhoto ? activityPhotoUri(photo.data) : null;
  const waitingForPhoto = hasPhoto && withPhoto && (!photo.data || !loaded);

  const ratio = SHARE_FORMATS[format].height / SHARE_FORMATS[format].width;
  const controlsH = 210;
  const availH = sh - insets.top - insets.bottom - controlsH - 56;
  const previewW = Math.floor(Math.min(sw - space.xl * 2, availH / ratio));

  const copySticker = async () => {
    if (!stickerSize) return;
    setProblem(null);
    setBusy(true);
    try {
      await copyViewAsSticker(stickerRef, stickerSize);
      setCopied(true);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      sharedEvent(data, { format: 'sticker', photo: false });
    } catch (error) {
      setProblem(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const share = async () => {
    setProblem(null);
    setBusy(true);
    try {
      if (sticker) {
        if (!stickerSize) return;
        const result = await shareViewAsSticker(stickerRef, stickerSize);
        if (result === 'shared') sharedEvent(data, { format: 'sticker', photo: false });
        return;
      }
      const message = invite.data ? `${tr('Join me in Ascensis')} ${invite.data.url}` : tr('Join me in Ascensis');
      const result = await shareViewAsImage(captureRef, format, message);
      if (result === 'shared') sharedEvent(data, { format, photo: !!photoUri });
    } catch (error) {
      setProblem(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {/* Drawn at the design size for the snapshot, hidden under the sheet. */}
      <View style={{ position: 'absolute', top: 0, left: 0 }} pointerEvents="none">
        <View ref={captureRef} collapsable={false}>
          <ShareCard data={data} format={format} width={BASE} photoUri={photoUri} onPhotoLoad={() => setLoaded(true)} />
        </View>
        {canCopySticker ? (
          <View ref={stickerRef} collapsable={false} onLayout={(e) => setStickerSize({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })} style={{ backgroundColor: 'transparent' }}>
            <StyledSticker data={data} width={BASE} style={stickerStyle} />
          </View>
        ) : null}
      </View>

      <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: insets.top, paddingBottom: insets.bottom + space.md }}>
        <Row style={{ paddingHorizontal: space.lg, height: 56 }}>
          <T variant="heading" style={{ flex: 1 }}>Share your session</T>
          <Pressable accessibilityRole="button" accessibilityLabel={trMaybe('Close')} hitSlop={12} onPress={onClose} style={{ padding: space.xs }}>
            <Icon name="close" size={24} />
          </Pressable>
        </Row>

        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          {sticker ? (
            <StickerPicker data={data} options={stickerOptions} selected={stickerStyle} height={Math.round(previewW * ratio)} onSelect={(s) => { setStickerStyle(s); setCopied(false); }} />
          ) : (
            <View style={{ borderRadius: radius.md, overflow: 'hidden', borderWidth: 1, borderColor: colors.line }}>
              <ShareCard data={data} format={format} width={previewW} photoUri={photoUri} />
            </View>
          )}
        </View>

        <View style={{ paddingHorizontal: space.lg, gap: space.md }}>
          <Segmented<ShareMode>
            value={mode}
            onChange={(m) => { setMode(m); setCopied(false); setProblem(null); }}
            options={[{ value: 'story', label: 'Story' }, { value: 'post', label: 'Post' }, ...(canCopySticker ? [{ value: 'sticker' as const, label: 'Sticker' }] : [])]}
          />
          {hasPhoto && !sticker ? (
            <Row gap={space.sm}>
              <Chip label="With photo" icon="mountain" selected={withPhoto} onPress={() => setWithPhoto(true)} />
              <Chip label="Stats only" icon="bolt" selected={!withPhoto} onPress={() => setWithPhoto(false)} />
            </Row>
          ) : null}
          {problem ? <Notice tone="danger">{problem}</Notice> : null}
          {sticker ? (
            <>
              {copied ? <Notice tone="success" title="Sticker copied">Open a story on Instagram with your own photo, then tap and hold and choose Paste.</Notice> : null}
              <Button label={copied ? 'Copy again' : 'Copy sticker'} icon="copy" loading={busy} disabled={!stickerSize} onPress={() => void copySticker()} />
              <Button label="Save or share" icon="share" variant="ghost" small disabled={busy || !stickerSize} onPress={() => void share()} />
            </>
          ) : (
            <Button label="Share" icon="share" loading={busy} disabled={waitingForPhoto} onPress={() => void share()} />
          )}
          <T variant="tiny" center>{sticker ? 'Clear background: it sits on top of your own photo.' : 'Heart rate and effort are never on the image.'}</T>
        </View>
      </View>
    </View>
  );
}
