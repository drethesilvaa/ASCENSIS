import { bjjSubmissionName, getActivityType, publicBjj } from '@ascensis/engine';
import { useRef, useState } from 'react';
import { type HostInstance, Image, Modal, Pressable, View, useWindowDimensions } from 'react-native';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';
import { errorMessage } from '@/api/client';
import { activityPhotoUri, useActivityPhoto, useInvite } from '@/api/hooks';
import type { ActivityDetail, ActivityPhoto } from '@/api/types';
import { AscensisLogo } from '@/components/art/AscensisLogo';
import { activityIcon, Button, Chip, Icon, Notice, Row, Segmented, T, Text } from '@/components/ui';
import { formatDate } from '@/lib/format';
import { tr, trMaybe } from '@/lib/i18n';
import { useScreenInsets } from '@/lib/screenInsets';
import { track } from '@/services/monitoring';
import { SHARE_FORMATS, shareViewAsImage, type ShareFormat } from '@/services/shareImage';
import { colors, fonts, radius, space } from '@/theme';
import { photoStats } from './ActivityPost';
import { RouteOutline } from './RouteMap';
import { MEDAL_NAMES } from './Bjj';

/** What goes on a share card. Built from your own session only. */
export interface ShareCardData {
  typeKey: string;
  title: string;
  startedAt: string;
  stats: { label: string; value: string }[];
  photoId?: string | null;
  caption?: string | null;
  route?: string | null;
  xp?: number | null;
  /** One line of pride, e.g. "New record · 5 km". */
  highlight?: string | null;
  athlete?: { name: string; rank?: string | null } | null;
}

/** Never on a card: they describe the athlete's body, not the session. */
const PRIVATE_STATS = new Set(['Avg heart rate', 'Max heart rate', 'Effort']);
const publicStats = (stats: { label: string; value: string }[]) => stats.filter((s) => !PRIVATE_STATS.has(s.label)).slice(0, 3);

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
    route: a.route ?? null,
    xp: a.xp ?? null,
    highlight: record ? `${tr('New record')} · ${record.label}` : bjjHighlight,
    athlete,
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
  };
}

/** The card is always drawn on the logo's night ground, whatever the app theme. */
const INK = { bg: '#0B0D14', text: '#EEEAF2', muted: '#B1A9BD', faint: '#857D93', gold: '#F2C97F', lume: '#B7A6C3', line: 'rgba(238,234,242,0.18)' };
/** Layout unit: the card is designed 360 wide and scales to any width. */
const BASE = 360;

/**
 * The image people post. Story (9:16) and post (4:5) share one layout: brand
 * on top, the photo (or the route, or the sport's mark) in the middle, the
 * numbers and the invitation at the bottom where Instagram leaves them clear.
 */
export function ShareCard({ data, format, width, photoUri, onPhotoLoad }: { data: ShareCardData; format: ShareFormat; width: number; photoUri: string | null; onPhotoLoad?: () => void }) {
  const u = width / BASE;
  const { width: pw, height: ph } = SHARE_FORMATS[format];
  const height = Math.round(width * (ph / pw));
  const story = format === 'story';
  // Stories put their own controls over the top and bottom 14%: keep the content inside.
  const padTop = (story ? 56 : 22) * u;
  const padBottom = (story ? 64 : 22) * u;
  const pad = 22 * u;
  const kicker = `${tr(getActivityType(data.typeKey)?.name ?? data.title).toUpperCase()} · ${formatDate(data.startedAt, false).toUpperCase()}`;
  const title = data.title;

  return (
    <View style={{ width, height, backgroundColor: INK.bg, overflow: 'hidden' }}>
      {photoUri ? (
        <Image source={{ uri: photoUri }} resizeMode="cover" onLoad={onPhotoLoad} style={{ position: 'absolute', width, height }} />
      ) : (
        <NoPhotoArt data={data} width={width} height={height} u={u} story={story} />
      )}

      {/* Shades so white text reads on any photo. */}
      <Svg width={width} height={height} style={{ position: 'absolute' }}>
        <Defs>
          <LinearGradient id="top" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={INK.bg} stopOpacity={photoUri ? 0.7 : 0} />
            <Stop offset="1" stopColor={INK.bg} stopOpacity={0} />
          </LinearGradient>
          <LinearGradient id="bottom" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={INK.bg} stopOpacity={0} />
            <Stop offset="0.45" stopColor={INK.bg} stopOpacity={photoUri ? 0.72 : 0.5} />
            <Stop offset="1" stopColor={INK.bg} stopOpacity={0.94} />
          </LinearGradient>
        </Defs>
        <Rect x={0} y={0} width={width} height={height * 0.28} fill="url(#top)" />
        <Rect x={0} y={height * (story ? 0.4 : 0.3)} width={width} height={height * (story ? 0.6 : 0.7)} fill="url(#bottom)" />
      </Svg>

      <View style={{ flex: 1, paddingTop: padTop, paddingBottom: padBottom, paddingHorizontal: pad, justifyContent: 'space-between' }}>
        <Row gap={8 * u} align="center">
          <AscensisLogo size={30 * u} />
          <Text allowFontScaling={false} style={{ fontFamily: fonts.wordmark, fontSize: 14 * u, letterSpacing: 3.2 * u, color: INK.text }}>ASCENSIS</Text>
        </Row>

        <View>
          <Text allowFontScaling={false} numberOfLines={1} style={{ fontFamily: fonts.bodySemiBold, fontSize: 10.5 * u, letterSpacing: 1.6 * u, color: INK.gold }}>{kicker}</Text>
          <Text allowFontScaling={false} numberOfLines={2} style={{ fontFamily: fonts.display, fontSize: (story ? 34 : 30) * u, lineHeight: (story ? 39 : 34) * u, letterSpacing: -0.6 * u, color: INK.text, marginTop: 4 * u }}>{title}</Text>
          {data.caption && story ? (
            <Text allowFontScaling={false} numberOfLines={2} style={{ fontFamily: fonts.lore, fontSize: 14 * u, lineHeight: 19 * u, color: INK.muted, marginTop: 6 * u }}>{data.caption}</Text>
          ) : null}

          {data.stats.length > 0 ? (
            <Row gap={0} style={{ marginTop: 16 * u }}>
              {data.stats.map((s, i) => (
                <View key={s.label} style={{ flex: 1, paddingLeft: i === 0 ? 0 : 12 * u, borderLeftWidth: i === 0 ? 0 : 1, borderLeftColor: INK.line }}>
                  <Text allowFontScaling={false} numberOfLines={1} style={{ fontFamily: fonts.bodyMedium, fontSize: 9.5 * u, letterSpacing: 1.2 * u, color: INK.muted }}>{tr(s.label).toUpperCase()}</Text>
                  <Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: fonts.bodyBold, fontSize: 22 * u, lineHeight: 28 * u, color: INK.text, marginTop: 2 * u, fontVariant: ['tabular-nums'] }}>{s.value}</Text>
                </View>
              ))}
            </Row>
          ) : null}

          {(data.xp ?? 0) > 0 || data.highlight ? (
            <Row gap={6 * u} style={{ marginTop: 14 * u, flexWrap: 'wrap' }}>
              {(data.xp ?? 0) > 0 ? <CardPill u={u} label={`+${data.xp} XP`} /> : null}
              {data.highlight ? <CardPill u={u} label={data.highlight} /> : null}
            </Row>
          ) : null}

          <View style={{ height: 1, backgroundColor: INK.line, marginTop: 18 * u, marginBottom: 14 * u }} />
          <Row gap={10 * u} align="center">
            <View style={{ flex: 1 }}>
              <Text allowFontScaling={false} numberOfLines={1} style={{ fontFamily: fonts.bodySemiBold, fontSize: 16 * u, color: INK.gold }}>{tr('Join me in Ascensis')}</Text>
              <Text allowFontScaling={false} numberOfLines={1} style={{ fontFamily: fonts.body, fontSize: 10.5 * u, color: INK.muted, marginTop: 2 * u }}>
                {data.athlete ? [data.athlete.name, data.athlete.rank].filter(Boolean).join(' · ') : tr('Train. Level up. Ascend.')}
              </Text>
            </View>
            <Text allowFontScaling={false} style={{ fontFamily: fonts.body, fontSize: 9.5 * u, color: INK.faint, textAlign: 'right' }}>{tr('App Store · Google Play')}</Text>
          </Row>
        </View>
      </View>
    </View>
  );
}

function CardPill({ u, label }: { u: number; label: string }) {
  return (
    <View style={{ paddingHorizontal: 10 * u, paddingVertical: 4 * u, borderRadius: 999, backgroundColor: 'rgba(242,201,127,0.16)', borderWidth: 1, borderColor: 'rgba(242,201,127,0.35)' }}>
      <Text allowFontScaling={false} numberOfLines={1} style={{ fontFamily: fonts.bodySemiBold, fontSize: 11 * u, color: INK.gold }}>{label}</Text>
    </View>
  );
}

/** Without a photo: the route if there is one, otherwise the sport's mark in a gold halo. */
function NoPhotoArt({ data, width, height, u, story }: { data: ShareCardData; width: number; height: number; u: number; story: boolean }) {
  const artH = height * (story ? 0.46 : 0.42);
  const artTop = height * (story ? 0.12 : 0.1);
  return (
    <>
      <Svg width={width} height={height} style={{ position: 'absolute' }}>
        <Defs>
          <RadialGradient id="glow" cx="50%" cy={story ? '34%' : '32%'} rx="70%" ry="45%">
            <Stop offset="0" stopColor={INK.gold} stopOpacity={0.22} />
            <Stop offset="0.55" stopColor={INK.lume} stopOpacity={0.08} />
            <Stop offset="1" stopColor={INK.bg} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect x={0} y={0} width={width} height={height} fill="url(#glow)" />
      </Svg>
      <View style={{ position: 'absolute', top: artTop, left: 0, width, height: artH, alignItems: 'center', justifyContent: 'center' }}>
        {data.route ? (
          <RouteOutline route={data.route} width={width - 48 * u} height={artH} stroke={INK.gold} background="transparent" strokeWidth={4 * u} label="Route" />
        ) : (
          <View style={{ width: 150 * u, height: 150 * u, borderRadius: 75 * u, borderWidth: 1.5, borderColor: 'rgba(242,201,127,0.45)', backgroundColor: 'rgba(242,201,127,0.08)', alignItems: 'center', justifyContent: 'center' }}>
            <Icon name={activityIcon(data.typeKey)} size={72 * u} color={INK.gold} strokeWidth={1.4} />
          </View>
        )}
      </View>
    </>
  );
}

/**
 * The share sheet: pick story or post, keep or drop the photo, see the image
 * exactly as it will be posted, then hand it to the system share sheet.
 */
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
  const [format, setFormat] = useState<ShareFormat>('story');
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

  const share = async () => {
    setProblem(null);
    setBusy(true);
    try {
      const message = invite.data ? `${tr('Join me in Ascensis')} ${invite.data.url}` : tr('Join me in Ascensis');
      const result = await shareViewAsImage(captureRef, format, message);
      if (result === 'shared') track('activity_shared', { format, photo: !!photoUri, type: data.typeKey });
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
      </View>

      <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: insets.top, paddingBottom: insets.bottom + space.md }}>
        <Row style={{ paddingHorizontal: space.lg, height: 56 }}>
          <T variant="heading" style={{ flex: 1 }}>Share your session</T>
          <Pressable accessibilityRole="button" accessibilityLabel={trMaybe('Close')} hitSlop={12} onPress={onClose} style={{ padding: space.xs }}>
            <Icon name="close" size={24} />
          </Pressable>
        </Row>

        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ borderRadius: radius.md, overflow: 'hidden', borderWidth: 1, borderColor: colors.line }}>
            <ShareCard data={data} format={format} width={previewW} photoUri={photoUri} />
          </View>
        </View>

        <View style={{ paddingHorizontal: space.lg, gap: space.md }}>
          <Segmented<ShareFormat> value={format} onChange={setFormat} options={[{ value: 'story', label: 'Story' }, { value: 'post', label: 'Post' }]} />
          {hasPhoto ? (
            <Row gap={space.sm}>
              <Chip label="With photo" icon="mountain" selected={withPhoto} onPress={() => setWithPhoto(true)} />
              <Chip label="Stats only" icon="bolt" selected={!withPhoto} onPress={() => setWithPhoto(false)} />
            </Row>
          ) : null}
          {problem ? <Notice tone="danger">{problem}</Notice> : null}
          <Button label="Share" icon="share" loading={busy} disabled={waitingForPhoto} onPress={() => void share()} />
          <T variant="tiny" center>Heart rate and effort are never on the image.</T>
        </View>
      </View>
    </View>
  );
}
