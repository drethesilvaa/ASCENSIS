import { getActivityType, SPORT_STICKERS, sportFamilyOf, suggestVibe, vibeOutcome, type VibeId } from '@ascensis/engine';
import * as Haptics from 'expo-haptics';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { type HostInstance, Image, Modal, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import Animated, { Easing, FadeIn, FadeInDown, useReducedMotion } from 'react-native-reanimated';
import Svg, { Circle, Defs, G, Line, LinearGradient, Path, Pattern, RadialGradient, Rect, Stop } from 'react-native-svg';
import { errorMessage } from '@/api/client';
import { activityPhotoUri, useActivityPhoto, useInvite, useStickers } from '@/api/hooks';
import { getSecret, setSecret } from '@/api/storage';
import { AscensisLogo } from '@/components/art/AscensisLogo';
import { medalEyebrow, trophyChoices, type ShareCardData } from '@/components/share/data';
import { fitHero, fitStat, heroOf } from '@/components/share/hero';
import { accentFor, BASE, INK } from '@/components/share/ink';
import { availableStickers, defaultSticker, fitLabel, hasRoundTally, hasWeights, tileLabel, withHeartRate, withWeights, type StickerId } from '@/components/share/logic';
import { canDrawMaps, MapShot } from '@/components/share/MapShot';
import { LegList, LiftList, Medal, RollTape, RoundTally, TrophyArt, WodList } from '@/components/share/parts';
import { sportName } from '@/components/share/pieces';
import { usePlace } from '@/components/share/place';
import { Sticker } from '@/components/share/registry';
import { isMascotLayout, MASCOT_LAYOUTS, MascotPicker, WithMascot, type MascotLayout } from '@/components/share/mascot';
import { StickerGrid } from '@/components/share/StickerGrid';
import { BrandedMapCard, FullMapCard, mapPicture, type MapLook } from '@/components/share/templates/maps';
import { RivalryCard } from '@/components/share/templates/versus';
import { Button, Chip, Icon, Loading, Notice, Row, Segmented, T, Text, Toggle } from '@/components/ui';
import { formatDate } from '@/lib/format';
import { tr, trMaybe } from '@/lib/i18n';
import { useScreenInsets } from '@/lib/screenInsets';
import { track } from '@/services/monitoring';
import { canCopySticker, canSaveImages, copyViewAsSticker, SHARE_FORMATS, saveViewAsImage, saveViewAsSticker, shareViewAsImage, shareViewAsSticker, type ShareFormat } from '@/services/shareImage';
import { colors, fonts, radius, space } from '@/theme';
import { Belt } from './Belt';
import { RouteOutline } from './RouteMap';
import { useHasPro } from '@/components/billing/ProPaywall';
import { showProLimit } from '@/lib/proLimit';

export { shareDataFromAssessment, shareDataFromBaseline, shareDataFromBrick, shareDataFromDetail, shareDataFromWeek, shareDataFromPhoto, shareDataFromTrophy, type ShareCardData } from '@/components/share/data';

/** `activity_shared`, `assessment_shared` for a test result, or `trophy_shared` for a trophy card. */
function sharedEvent(data: ShareCardData, props: { format: string; photo: boolean; design?: string; mascot?: string; suggested?: string; outcome?: string; layout?: string }) {
  if (data.kind === 'trophy') track('trophy_shared', { format: props.format, key: data.trophies?.[0]?.key ?? '' });
  else if (data.kind === 'rivalry') track('rivalry_shared', { format: props.format, outcome: data.rivalry?.outcome ?? '', duel: !!data.rivalry?.duel });
  else if (data.kind === 'assessment') track('assessment_shared', { format: props.format, typeKey: data.typeKey });
  else track('activity_shared', { ...props, type: data.typeKey });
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
  if (data.kind === 'trophy') return <TrophyCard data={data} format={format} width={width} />;
  if (data.kind === 'rivalry') return <RivalryCard data={data} format={format} width={width} />;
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
  const brick = !!data.legs?.length;
  const sport = sportName(data);
  const customTitle = !data.group && data.title !== (getActivityType(data.typeKey)?.name ?? data.title) ? data.title : null;
  const hero = heroOf(data);
  const poster = !photoUri;
  // A sheet of lifts, a board or a worn belt takes room under the number, so the number steps back for it.
  // A trophy line takes room from the middle too, so with one the sheet and the number shrink further.
  const hasTrophy = !!data.trophies?.length;
  const posterHero = brick ? (story ? 96 : 64) : data.lifts?.length || data.wod?.movements.length || data.bjj?.belt ? (story ? (hasTrophy ? 84 : 96) : data.bjj ? (hasTrophy ? 64 : 76) : hasTrophy ? 48 : 60) : story ? (hasTrophy ? 120 : 136) : hasTrophy ? 88 : 104;
  // Rows the lift or board sheet may show: fewer when a highlight or trophy line sits below it.
  const sheetMax = story ? (hasTrophy ? 6 : 7) : hasTrophy ? 3 : data.highlight ? 4 : 5;
  const heroSize = fitHero(hero.value, tr(hero.unit), (poster ? posterHero : story ? 72 : 60) * u, width - pad * 2);
  const tape = poster && data.bjj && !data.bjj.competition && data.bjj.strip.length > 0 ? data.bjj.strip : null;
  const medal = poster ? data.bjj?.competition?.medal ?? null : null;
  const showRoute = poster && !!data.route && !tape && !medal;
  const belt = poster ? data.bjj?.belt ?? null : null;
  const technique = poster && story ? data.bjj?.technique?.trim() || null : null;
  const tally = poster && hasRoundTally(data.typeKey) ? Number(data.stats.find((s) => s.label === 'Rounds')?.value ?? 0) : 0;
  const lifts = poster && !!data.lifts?.length;
  const board = poster ? data.wod ?? null : null;
  // On the board the name is written large above the clock, not again with the details.
  const boardName = board?.name ?? null;
  // A trophy the session unlocked: a line with a small medal above the details, on a story as on a post.
  const trophy = data.trophies?.[0] ?? null;
  // The trophy line already says it; the highlight stays only for a record.
  const highlight = trophy && !data.records?.length ? null : data.highlight;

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
          <AscensisLogo size={22 * u} color="#FFFFFF" />
          <Text allowFontScaling={false} style={{ flex: 1, fontFamily: fonts.wordmark, fontSize: 11 * u, letterSpacing: 2.8 * u, color: INK.text }}>ASCENSIS</Text>
          <Text allowFontScaling={false} style={{ fontFamily: fonts.bodySemiBold, fontSize: 10.5 * u, letterSpacing: 1.4 * u, color: INK.muted }}>{(data.dateLabel ?? formatDate(data.startedAt, false)).toUpperCase()}</Text>
        </Row>

        {/* The number */}
        <View style={{ flex: 1, minHeight: 0, overflow: 'hidden', justifyContent: poster ? 'center' : 'flex-end', paddingTop: 10 * u, paddingBottom: 14 * u }}>
          <Text allowFontScaling={false} numberOfLines={1} style={{ fontFamily: fonts.bodyBold, fontSize: 11.5 * u, letterSpacing: 2.2 * u, color: accent }}>{sport.toUpperCase()}</Text>
          {boardName ? <Text allowFontScaling={false} numberOfLines={1} style={{ fontFamily: fonts.display, fontSize: fitHero(boardName, '', (story ? 40 : 28) * u, width - pad * 2), color: INK.text, marginTop: 4 * u }}>{boardName}</Text> : null}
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

          {tape ? <RollTape strip={tape} u={u} width={width - pad * 2} tall={story && !belt} live={live} /> : null}
          {brick ? <View style={{ marginTop: (story ? 22 : 8) * u }}><LegList data={data} u={u} accent={accent} /></View> : null}
          {lifts ? <View style={{ marginTop: (story ? 22 : 8) * u }}><LiftList data={data} u={u} max={sheetMax} accent={accent} /></View> : null}
          {board?.movements.length ? <View style={{ marginTop: (story ? 22 : 8) * u }}><WodList data={data} u={u} max={sheetMax} accent={accent} /></View> : null}
          {medal ? <Medal medal={medal} u={u} size={story ? 104 : 60} live={live} /> : null}
          {tally > 0 ? <View style={{ marginTop: (story ? 22 : 10) * u }}><RoundTally rounds={tally} u={u * (story ? 1 : 0.7)} color={accent} width={width - pad * 2} /></View> : null}
          {belt ? <View style={{ marginTop: (story ? 20 : 10) * u }}><Belt disciplineKey="bjj" stepKey={belt.stepKey} stripes={belt.stripes} width={(story ? 170 : 110) * u} /></View> : null}
          {technique ? <Text allowFontScaling={false} numberOfLines={2} style={{ fontFamily: fonts.bodySemiBold, fontSize: 13 * u, color: INK.muted, marginTop: 14 * u }}>{`${tr('Technique of the day')} · ${technique}`}</Text> : null}
          {showRoute ? (
            <Animated.View entering={live ? FadeIn.delay(500).duration(1000) : undefined} style={{ marginTop: (story ? 18 : 10) * u, alignItems: 'center' }}>
              <RouteOutline route={data.route} width={width - pad * 2} height={(story ? 170 : 76) * u} stroke={accent} background="transparent" strokeWidth={3.5 * u} label="Route" />
            </Animated.View>
          ) : null}
        </View>

        {/* Details */}
        <View>
          {customTitle && !boardName ? <Text allowFontScaling={false} numberOfLines={2} style={{ fontFamily: fonts.display, fontSize: 22 * u, lineHeight: 26 * u, letterSpacing: -0.4 * u, color: INK.text, marginBottom: 8 * u }}>{customTitle}</Text> : null}
          {data.caption && story ? <Text allowFontScaling={false} numberOfLines={2} style={{ fontFamily: fonts.lore, fontSize: 13.5 * u, lineHeight: 18 * u, color: INK.muted, marginBottom: 10 * u }}>{data.caption}</Text> : null}
          {trophy ? (
            <Rise live={live} delay={1150}>
              <Row gap={9 * u} align="center" style={{ marginBottom: 12 * u }}>
                <TrophyArt trophy={trophy} size={(story ? 52 : 40) * u} />
                <View style={{ flex: 1 }}>
                  <Text allowFontScaling={false} numberOfLines={1} style={{ fontFamily: fonts.bodyBold, fontSize: 10 * u, letterSpacing: 1.6 * u, color: INK.gold }}>{tr('Trophy unlocked').toUpperCase()}</Text>
                  <Text allowFontScaling={false} numberOfLines={1} style={{ fontFamily: fonts.bodySemiBold, fontSize: 13.5 * u, color: INK.text }}>
                    {`${trMaybe(trophy.title)}${(data.trophies?.length ?? 0) > 1 ? ` ${tr('+{0} more', { 0: data.trophies!.length - 1 })}` : ''}`}
                  </Text>
                </View>
              </Row>
            </Rise>
          ) : null}
          {highlight ? (
            <Rise live={live} delay={1250}>
              <Row gap={7 * u} align="center" style={{ marginBottom: 12 * u }}>
                <Text allowFontScaling={false} style={{ fontSize: 13 * u, color: accent }}>✦</Text>
                <Text allowFontScaling={false} numberOfLines={1} style={{ flex: 1, fontFamily: fonts.bodySemiBold, fontSize: 13.5 * u, color: INK.text }}>{highlight}</Text>
              </Row>
            </Rise>
          ) : null}
          {hero.rest.length > 0 ? (
            <Row gap={8 * u} align="stretch">
              {hero.rest.slice(0, 3).map((s, i) => {
                const room = (width - pad * 2 - 8 * u * (Math.min(3, hero.rest.length) - 1)) / Math.min(3, hero.rest.length) - 26 * u;
                const name = tr(tileLabel(s.label)).toUpperCase();
                const label = fitLabel(name, 9.5, 1.3, room / u);
                return (
                  <Rise key={s.label} live={live} delay={850 + i * 110} style={{ flex: 1, paddingVertical: 10 * u, paddingHorizontal: 12 * u, borderRadius: 14 * u, backgroundColor: INK.panel, borderWidth: 1, borderColor: INK.line }}>
                    <Text allowFontScaling={false} numberOfLines={1} style={{ fontFamily: fonts.bodySemiBold, fontSize: label.size * u, letterSpacing: label.spacing * u, color: INK.muted }}>{name}</Text>
                    <TileValue text={s.value} u={u} room={room} />
                  </Rise>
                );
              })}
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
 * A trophy's own story or post: the painted medal large on the dark ground,
 * "Trophy unlocked", its name, what it took and the day it was earned, with
 * the athlete and the brand like every card.
 */
function TrophyCard({ data, format, width }: { data: ShareCardData; format: ShareFormat; width: number }) {
  const trophy = data.trophies?.[0];
  const u = width / BASE;
  const { width: pw, height: ph } = SHARE_FORMATS[format];
  const height = Math.round(width * (ph / pw));
  const story = format === 'story';
  const pad = 24 * u;
  const title = trophy ? trMaybe(trophy.title) : data.title;
  return (
    <View style={{ width, height, backgroundColor: INK.bg, overflow: 'hidden' }}>
      {/* A soft gold glow behind the medal. */}
      <Svg width={width} height={height} style={{ position: 'absolute' }}>
        <Defs>
          <RadialGradient id="trophyGlow" cx="50%" cy={story ? '42%' : '40%'} r="55%">
            <Stop offset="0" stopColor={INK.gold} stopOpacity={0.22} />
            <Stop offset="1" stopColor={INK.bg} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect x={0} y={0} width={width} height={height} fill="url(#trophyGlow)" />
      </Svg>
      <View style={{ flex: 1, paddingTop: (story ? 54 : 22) * u, paddingBottom: (story ? 62 : 22) * u, paddingHorizontal: pad }}>
        <Row gap={7 * u} align="center">
          <AscensisLogo size={22 * u} color="#FFFFFF" />
          <Text allowFontScaling={false} style={{ flex: 1, fontFamily: fonts.wordmark, fontSize: 11 * u, letterSpacing: 2.8 * u, color: INK.text }}>ASCENSIS</Text>
          <Text allowFontScaling={false} style={{ fontFamily: fonts.bodySemiBold, fontSize: 10.5 * u, letterSpacing: 1.4 * u, color: INK.muted }}>{formatDate(data.startedAt, false).toUpperCase()}</Text>
        </Row>
        <View style={{ flex: 1, minHeight: 0, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
          {trophy ? <TrophyArt trophy={trophy} size={(story ? 250 : 170) * u} /> : null}
          <Text allowFontScaling={false} numberOfLines={1} style={{ fontFamily: fonts.bodyBold, fontSize: 12 * u, letterSpacing: 2.4 * u, color: INK.gold, marginTop: (story ? 26 : 14) * u }}>{`✦ ${tr(trophy ? medalEyebrow(trophy) : 'Trophy unlocked').toUpperCase()}`}</Text>
          <Text allowFontScaling={false} numberOfLines={2} style={{ fontFamily: fonts.poster, fontSize: fitHero(title, '', (story ? 44 : 34) * u, width - pad * 2), color: INK.text, textAlign: 'center', marginTop: 6 * u }}>{title}</Text>
          {trophy?.description ? <Text allowFontScaling={false} numberOfLines={3} style={{ fontFamily: fonts.bodySemiBold, fontSize: 14 * u, lineHeight: 19 * u, color: INK.muted, textAlign: 'center', marginTop: 8 * u }}>{trMaybe(trophy.description)}</Text> : null}
        </View>
        {/* A challenge medal carries its result: what was reached, the goal, the place and the XP. */}
        {data.stats.length ? (
          <Row gap={0} style={{ alignItems: 'flex-start', marginBottom: (story ? 22 : 14) * u }}>
            {data.stats.map((st, i) => {
              const room = (width - pad * 2) / data.stats.length - 12 * u;
              return (
                <View key={st.label} style={{ flex: 1, alignItems: 'center', borderLeftWidth: i ? 1 : 0, borderLeftColor: INK.line }}>
                  <Text allowFontScaling={false} numberOfLines={1} style={{ fontFamily: fonts.bodyBold, fontSize: 9.5 * u, letterSpacing: 1.6 * u, color: st.label === 'XP' ? INK.gold : INK.muted }}>{tr(st.label).toUpperCase()}</Text>
                  <TileValue text={st.value} u={u} room={room} />
                </View>
              );
            })}
          </Row>
        ) : null}
        <Row gap={10 * u} align="center" style={{ paddingTop: 12 * u, borderTopWidth: 1, borderTopColor: INK.line }}>
          <View style={{ flex: 1 }}>
            <Text allowFontScaling={false} numberOfLines={1} style={{ fontFamily: fonts.bodySemiBold, fontSize: 13 * u, color: INK.text }}>{data.athlete?.name ?? tr('Join me in Ascensis')}</Text>
            <Text allowFontScaling={false} numberOfLines={1} style={{ fontFamily: fonts.body, fontSize: 10.5 * u, color: INK.muted, marginTop: 1 * u }}>{data.athlete?.rank ?? tr('Train. Level up. Ascend.')}</Text>
          </View>
        </Row>
      </View>
    </View>
  );
}

/** A number in one of the card's tiles, whole however narrow the tile. */
function TileValue({ text, u, room }: { text: string; u: number; room: number }) {
  const { value, unit, size } = fitStat(text, 24 * u, room);
  return (
    <Text allowFontScaling={false} numberOfLines={1} style={{ fontFamily: fonts.poster, fontSize: size, lineHeight: 29 * u, letterSpacing: -0.5 * u, color: INK.text, marginTop: 2 * u, fontVariant: ['tabular-nums'] }}>
      {value}{unit ? <Text allowFontScaling={false} style={{ fontSize: size * 0.55, color: INK.muted }}>{` ${unit}`}</Text> : null}
    </Text>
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

/**
 * The share sheet: pick story or post, keep or drop the photo, see the image
 * exactly as it will be posted, then hand it to the system share sheet.
 */
type ShareMode = ShareFormat | 'sticker';
/** What a story or post card is made of. */
type Look = 'photo' | 'poster' | MapLook;

/** Device preference: whether stickers may show average heart rate. Off until switched on. */
const HEART_RATE_KEY = 'ascensis.share.heart-rate.v1';
/** Device preference: whether a lift sheet shows the weights. On until switched off. */
const WEIGHTS_KEY = 'ascensis.share.weights.v1';
/** Device preference: where the mascot sits on a sticker. */
const MASCOT_LAYOUT_KEY = 'ascensis.share.mascot-layout.v1';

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
  // Sticker exports are part of Ascensis Pro (the story and post cards stay free).
  const hasPro = useHasPro();
  const format: ShareFormat = mode === 'sticker' ? 'story' : mode;
  const sticker = mode === 'sticker';
  const stickerRef = useRef<HostInstance>(null);
  const [stickerSize, setStickerSize] = useState<{ width: number; height: number } | null>(null);
  const [heartRate, setHeartRate] = useState(false);
  useEffect(() => { void getSecret(HEART_RATE_KEY).then((v) => setHeartRate(v === 'on')).catch(() => undefined); }, []);
  const [weights, setWeights] = useState(true);
  useEffect(() => { void getSecret(WEIGHTS_KEY).then((v) => setWeights(v !== 'off')).catch(() => undefined); }, []);
  const weighted = hasWeights(data);
  const cardData = withWeights(data, weights);
  const { place, needsPermission, allow } = usePlace(data.route, sticker);
  const [pickKey, setPickKey] = useState<string | null>(null);
  const choices = trophyChoices(data);
  const stickerData = { ...withHeartRate(cardData, heartRate), place, pick: pickKey ?? data.trophies?.[0]?.key ?? null };
  const designs = availableStickers(stickerData);
  // The sheet of splits or lifts, the board or a record leads when the session has one: it is the sticker people post.
  const [picked, setPicked] = useState<StickerId>(() => defaultSticker(data));
  const design = designs.includes(picked) ? picked : 'bold';
  // The mascot: the suggested vibe is on by default; "No mascot" is one tap away.
  const suggested = useMemo<VibeId>(() => suggestVibe({
    typeKey: data.typeKey,
    kind: data.kind === 'rivalry' ? undefined : data.kind,
    hasRecord: !!data.records?.length,
    hasTrophy: !!data.trophies?.length,
    competition: data.bjj?.competition ? { medal: !!data.bjj.competition.medal } : null,
    durationSec: data.durationSec,
    startHour: data.kind === 'trophy' ? null : new Date(data.startedAt).getHours(),
  }), [data]);
  const [vibe, setVibe] = useState<string | null>(suggested);
  // Earned sport stickers join the row, this session's sport first. Signed out or offline, the row is just the vibes.
  const stickers = useStickers();
  const earned = useMemo(() => {
    const family = sportFamilyOf(data.typeKey);
    const owned = new Set(stickers.data?.owned ?? []);
    const mine = SPORT_STICKERS.filter((d) => owned.has(d.id));
    return [...mine.filter((d) => family && d.families.includes(family)), ...mine.filter((d) => !family || !d.families.includes(family))].map((d) => d.id);
  }, [stickers.data, data.typeKey]);
  const [mascotLayout, setMascotLayout] = useState<MascotLayout>('peek');
  useEffect(() => { void getSecret(MASCOT_LAYOUT_KEY).then((v) => { if (isMascotLayout(v)) setMascotLayout(v); }).catch(() => undefined); }, []);
  const chooseMascotLayout = (next: MascotLayout) => { setMascotLayout(next); setCopied(false); setSaved(null); void setSecret(MASCOT_LAYOUT_KEY, next).catch(() => undefined); };
  const mascotProps = { mascot: vibe ?? 'none', suggested, outcome: vibeOutcome(suggested, vibe), ...(vibe ? { layout: mascotLayout } : {}) };
  const chooseHeartRate = (on: boolean) => { setHeartRate(on); setCopied(false); setSaved(null); void setSecret(HEART_RATE_KEY, on ? 'on' : 'off').catch(() => undefined); };
  const [copied, setCopied] = useState(false);
  const [look, setLook] = useState<Look>(data.photoId ? 'photo' : 'poster');
  const [loaded, setLoaded] = useState(false);
  const [saved, setSaved] = useState<'saved' | 'denied' | null>(null);
  const chooseWeights = (on: boolean) => { setWeights(on); setCopied(false); setSaved(null); void setSecret(WEIGHTS_KEY, on ? 'on' : 'off').catch(() => undefined); };
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const captureRef = useRef<HostInstance>(null);
  const photo = useActivityPhoto(data.photoId ?? undefined);
  const invite = useInvite();

  const hasPhoto = !!data.photoId;
  const withPhoto = hasPhoto && look === 'photo';
  const photoUri = withPhoto ? activityPhotoUri(photo.data) : null;
  const waitingForPhoto = withPhoto && (!photo.data || !loaded);

  // The two map designs are made from a picture of the map, taken once per design and size.
  const hasMaps = !!data.route && canDrawMaps();
  const mapLook: MapLook | null = !sticker && (look === 'map' || look === 'mapCard') ? look : null;
  const mapKey = mapLook ? `${mapLook}-${format}` : null;
  const [shot, setShot] = useState<{ key: string; uri: string | null } | null>(null);
  const [shownMap, setShownMap] = useState<string | null>(null);
  const [mapTry, setMapTry] = useState(0);
  const mapShot = mapKey && shot?.key === mapKey ? shot : null;
  const mapFailed = !!mapShot && !mapShot.uri;
  const waitingForMap = !!mapLook && (!mapShot?.uri || shownMap !== mapShot.uri);
  const chooseLook = (next: Look) => { if (next === look) return; setLook(next); setSaved(null); setProblem(null); setLoaded(false); };

  const card = (width: number, onLoad?: () => void) => {
    if (!mapLook) return <ShareCard data={cardData} format={format} width={width} photoUri={photoUri} onPhotoLoad={onLoad ? () => setLoaded(true) : undefined} />;
    if (!mapShot?.uri) {
      return (
        <View style={{ width, height: Math.round(width * ratio), backgroundColor: INK.bg, alignItems: 'center', justifyContent: 'center' }}>
          {mapFailed ? <Icon name="warning" size={28} color={INK.muted} /> : <Loading />}
        </View>
      );
    }
    const MapCard = mapLook === 'map' ? FullMapCard : BrandedMapCard;
    return <MapCard data={cardData} format={format} width={width} mapUri={mapShot.uri} onLoad={onLoad ? () => setShownMap(mapShot.uri) : undefined} />;
  };

  const ratio = SHARE_FORMATS[format].height / SHARE_FORMATS[format].width;
  const controlsH = 210 + (hasMaps ? 40 : 0) + (weighted ? 44 : 0) + (canSaveImages ? 44 : 0);
  const availH = sh - insets.top - insets.bottom - controlsH - 56 - space.lg * 2;
  const previewW = Math.floor(Math.min(sw - space.xl * 2, availH / ratio));

  const copySticker = async () => {
    if (!stickerSize) return;
    setProblem(null);
    setBusy(true);
    try {
      await copyViewAsSticker(stickerRef, stickerSize);
      setCopied(true);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      sharedEvent(data, { format: 'sticker', photo: false, design, ...mascotProps });
    } catch (error) {
      setProblem(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (sticker && !stickerSize) return;
    setProblem(null);
    setSaved(null);
    setBusy(true);
    try {
      const result = sticker ? await saveViewAsSticker(stickerRef, stickerSize!) : await saveViewAsImage(captureRef, format);
      setSaved(result);
      if (result === 'saved') {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
        sharedEvent(data, sticker ? { format: 'sticker', photo: false, design, ...mascotProps } : { format, photo: !!photoUri, design: mapLook ?? undefined });
      }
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
        if (result === 'shared') sharedEvent(data, { format: 'sticker', photo: false, design, ...mascotProps });
        return;
      }
      const message = invite.data ? `${tr('Join me in Ascensis')} ${invite.data.url}` : tr('Join me in Ascensis');
      const result = await shareViewAsImage(captureRef, format, message);
      if (result === 'shared') sharedEvent(data, { format, photo: !!photoUri, design: mapLook ?? undefined });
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
        {mapLook && mapKey && !mapShot ? (
          <View style={{ position: 'absolute' }}>
            <MapShot key={`${mapKey}-${mapTry}`} route={data.route!} stroke={accentFor(data)} {...mapPicture(mapLook, format)} onDone={(uri) => setShot({ key: mapKey, uri })} />
          </View>
        ) : null}
        <View ref={captureRef} collapsable={false} style={{ backgroundColor: INK.bg }}>
          {card(BASE, () => undefined)}
        </View>
        {canCopySticker ? (
          <View ref={stickerRef} collapsable={false} onLayout={(e) => setStickerSize({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })} style={{ backgroundColor: 'transparent' }}>
            <WithMascot vibe={vibe} layout={mascotLayout} stickerWidth={BASE}>
              <Sticker data={stickerData} width={BASE} design={design} />
            </WithMascot>
          </View>
        ) : null}
      </View>

      <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: insets.top, paddingBottom: insets.bottom + space.md }}>
        <Row style={{ paddingHorizontal: space.lg, height: 56 }}>
          <T variant="heading" style={{ flex: 1 }}>{data.kind === 'rivalry' ? 'Share your rivalry' : data.kind === 'trophy' ? (data.trophies?.[0]?.medal === 'challenge' ? 'Share your challenge' : 'Share your trophy') : 'Share your session'}</T>
          <Pressable accessibilityRole="button" accessibilityLabel={trMaybe('Close')} hitSlop={12} onPress={onClose} style={{ padding: space.xs }}>
            <Icon name="close" size={24} />
          </Pressable>
        </Row>

        {/* The grid fills the width; the card preview is centred. */}
        <View style={{ flex: 1, alignItems: sticker ? 'stretch' : 'center', justifyContent: 'center', paddingVertical: space.lg }}>
          {sticker ? (
            <StickerGrid data={stickerData} options={designs} selected={design} onSelect={(s) => { setPicked(s); setCopied(false); setSaved(null); }} mascot={vibe ? { vibe, layout: mascotLayout } : null} />
          ) : (
            <View style={{ borderRadius: radius.md, overflow: 'hidden', borderWidth: 1, borderColor: colors.line }}>
              {card(previewW)}
            </View>
          )}
        </View>

        <View style={{ paddingHorizontal: space.lg, gap: space.md }}>
          <Segmented<ShareMode>
            value={mode}
            onChange={(m) => { if (m === 'sticker' && !hasPro) { showProLimit('stickers', 0); return; } setMode(m); setCopied(false); setSaved(null); setProblem(null); }}
            options={[{ value: 'story', label: 'Story' }, { value: 'post', label: 'Post' }, ...(canCopySticker ? [{ value: 'sticker' as const, label: 'Sticker' }] : [])]}
          />
          {(hasPhoto || hasMaps) && !sticker ? (
            <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
              {hasPhoto ? <Chip label="With photo" icon="mountain" selected={look === 'photo'} onPress={() => chooseLook('photo')} /> : null}
              {data.stats.length || data.route ? <Chip label={hasPhoto ? 'Stats only' : 'Poster'} icon="bolt" selected={look === 'poster'} onPress={() => chooseLook('poster')} /> : null}
              {hasMaps ? <Chip label="Map" icon="compass" selected={look === 'map'} onPress={() => chooseLook('map')} /> : null}
              {hasMaps ? <Chip label="Map card" icon="flag" selected={look === 'mapCard'} onPress={() => chooseLook('mapCard')} /> : null}
            </Row>
          ) : null}
          {mapFailed ? (
            <>
              <Notice tone="danger">The map could not be drawn. Check your connection and try again.</Notice>
              <Button label="Try again" icon="refresh" variant="ghost" small onPress={() => { setShot(null); setMapTry((n) => n + 1); }} />
            </>
          ) : null}
          {sticker ? <MascotPicker value={vibe} suggested={suggested} earned={earned} onChange={(v) => { setVibe(v); setCopied(false); setSaved(null); }} /> : null}
          {sticker && vibe ? <Segmented<MascotLayout> value={mascotLayout} onChange={chooseMascotLayout} options={MASCOT_LAYOUTS} /> : null}
          {sticker && design === 'pick' && choices.length > 1 ? (
            <View style={{ gap: space.xs }}>
              <T variant="label">Choose the trophy</T>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
                {choices.map((t) => {
                  const on = t.key === stickerData.pick;
                  return (
                    <Pressable key={t.key} accessibilityRole="button" accessibilityLabel={trMaybe(t.title)} accessibilityState={{ selected: on }} onPress={() => { setPickKey(t.key); setCopied(false); setSaved(null); }}
                      style={{ padding: 3, borderRadius: 40, borderWidth: 2, borderColor: on ? colors.gold : 'transparent' }}>
                      <TrophyArt trophy={t} size={52} />
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          ) : null}
          {sticker && data.heartRate ? <Toggle label="Show average heart rate" value={heartRate} onChange={chooseHeartRate} /> : null}
          {weighted ? <Toggle label="Show weights" value={weights} onChange={chooseWeights} /> : null}
          {sticker && needsPermission ? <Button label="Add the town sticker" icon="compass" variant="ghost" small onPress={() => void allow()} /> : null}
          {problem ? <Notice tone="danger">{problem}</Notice> : null}
          {saved === 'saved' ? <Notice tone="success">Saved to your photos.</Notice> : null}
          {saved === 'denied' ? <Notice tone="danger">Allow Ascensis to add photos in your phone’s settings, then try again.</Notice> : null}
          {sticker ? (
            <>
              {copied ? <Notice tone="success" title="Sticker copied">Open a story on Instagram with your own photo, then tap and hold and choose Paste.</Notice> : null}
              <Button label={copied ? 'Copy again' : 'Copy sticker'} icon="copy" loading={busy} disabled={!stickerSize} onPress={() => void copySticker()} />
              {canSaveImages ? (
                <Row gap={space.sm}>
                  <Button label="Save to photos" icon="download" variant="ghost" small style={{ flex: 1 }} disabled={busy || !stickerSize} onPress={() => void save()} />
                  <Button label="More" icon="share" variant="ghost" small style={{ flex: 1 }} disabled={busy || !stickerSize} onPress={() => void share()} />
                </Row>
              ) : (
                <Button label="Save or share" icon="share" variant="ghost" small disabled={busy || !stickerSize} onPress={() => void share()} />
              )}
            </>
          ) : (
            <>
              <Button label="Share" icon="share" loading={busy} disabled={waitingForPhoto || waitingForMap} onPress={() => void share()} />
              {canSaveImages ? <Button label="Save to photos" icon="download" variant="ghost" small disabled={busy || waitingForPhoto || waitingForMap} onPress={() => void save()} /> : null}
            </>
          )}
          <T variant="tiny" center>{sticker ? 'Clear background: it sits on top of your own photo.' : mapLook ? 'The map shows where you were. The start and end of the route are trimmed.' : 'Heart rate and effort are never on the image.'}</T>
        </View>
      </View>
    </View>
  );
}
