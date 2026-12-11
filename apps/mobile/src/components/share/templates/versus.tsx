import { View } from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { AscensisLogo } from '@/components/art/AscensisLogo';
import { Row, Text } from '@/components/ui';
import { formatDate } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { SHARE_FORMATS, type ShareFormat } from '@/services/shareImage';
import { fonts } from '@/theme';
import type { ShareCardData, ShareRivalry } from '../data';
import { fitHero } from '../hero';
import { BASE, INK } from '../ink';
import { BrandMark } from '../parts';
import { Ink, type StickerProps } from '../pieces';

/** The two sides' colours, as on the rivalry screen: you in gold, your rival in lume. */
const SIDE = { me: INK.gold, rival: INK.lume } as const;

/** The line over the result: what kind of finish it was. Losses are shared as "concluded", as the notification says. */
export function versusEyebrow(r: Pick<ShareRivalry, 'outcome' | 'duel'>): string {
  if (r.outcome === 'draw') return r.duel ? 'Test duel drawn' : 'Rivalry drawn';
  if (r.outcome === 'won') return r.duel ? 'Test duel won' : 'Rivalry won';
  return r.duel ? 'Test duel concluded' : 'Rivalry concluded';
}

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?';

/** One athlete: a ring with initials, the name, the score. The winner's side is lit, the other dimmed. */
function Side({ who, tone, lit, u, big }: { who: ShareRivalry['me']; tone: string; lit: boolean; u: number; big: number }) {
  const ring = big * 1.9 * u;
  return (
    <View style={{ flex: 1, alignItems: 'center', opacity: lit ? 1 : 0.62 }}>
      <View style={{ width: ring, height: ring, borderRadius: ring / 2, borderWidth: 2.5 * u, borderColor: tone, alignItems: 'center', justifyContent: 'center', backgroundColor: INK.panel }}>
        <Text allowFontScaling={false} style={{ fontFamily: fonts.poster, fontSize: big * 0.62 * u, color: INK.text }}>{initials(who.name)}</Text>
      </View>
      <Text allowFontScaling={false} numberOfLines={1} style={{ fontFamily: fonts.bodySemiBold, fontSize: 13 * u, color: INK.text, marginTop: 8 * u, maxWidth: 130 * u }}>{who.name}</Text>
      <Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: fonts.poster, fontSize: big * u, color: tone, marginTop: 2 * u, maxWidth: 140 * u, fontVariant: ['tabular-nums'] }}>{who.score}</Text>
    </View>
  );
}

/** The share of the combined score each side took, as on the rivalry screen's tug bar. */
function Tug({ r, u, width }: { r: ShareRivalry; u: number; width: number }) {
  const a = Math.max(0, r.me.value);
  const b = Math.max(0, r.rival.value);
  const share = a + b === 0 ? 0.5 : a / (a + b);
  return (
    <View style={{ width, height: 6 * u, borderRadius: 3 * u, overflow: 'hidden', flexDirection: 'row', backgroundColor: INK.line }}>
      <View style={{ flex: share, backgroundColor: SIDE.me }} />
      <View style={{ width: 2 * u, backgroundColor: INK.bg }} />
      <View style={{ flex: 1 - share, backgroundColor: SIDE.rival }} />
    </View>
  );
}

/**
 * A finished rivalry's own story or post: you and your rival face to face with
 * the final scores, the result and the margin, then the XP and your record
 * against them, with the brand like every card.
 */
export function RivalryCard({ data, format, width }: { data: ShareCardData; format: ShareFormat; width: number }) {
  const r = data.rivalry;
  const u = width / BASE;
  const { width: pw, height: ph } = SHARE_FORMATS[format];
  const height = Math.round(width * (ph / pw));
  const story = format === 'story';
  const pad = 24 * u;
  if (!r) return <View style={{ width, height, backgroundColor: INK.bg }} />;
  const glow = r.outcome === 'won' ? INK.gold : INK.lume;
  const headline = tr(versusEyebrow(r));
  const meeting = r.record.won + r.record.lost + r.record.drawn;
  const tiles = [
    ...(r.xp > 0 ? [{ label: 'XP', value: `+${r.xp}`, tone: INK.gold }] : []),
    { label: meeting > 1 ? 'Head to head' : 'First meeting', value: `${r.record.won}–${r.record.lost}${r.record.drawn ? `–${r.record.drawn}` : ''}`, tone: INK.text },
    { label: 'Length', value: tr(r.days === 1 ? '1 day' : '{count} days', { count: r.days }), tone: INK.text },
  ];
  return (
    <View style={{ width, height, backgroundColor: INK.bg, overflow: 'hidden' }}>
      <Svg width={width} height={height} style={{ position: 'absolute' }}>
        <Defs>
          <RadialGradient id="versusGlow" cx="50%" cy={story ? '40%' : '38%'} r="60%">
            <Stop offset="0" stopColor={glow} stopOpacity={0.2} />
            <Stop offset="1" stopColor={INK.bg} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect x={0} y={0} width={width} height={height} fill="url(#versusGlow)" />
      </Svg>
      <View style={{ flex: 1, paddingTop: (story ? 54 : 22) * u, paddingBottom: (story ? 62 : 22) * u, paddingHorizontal: pad }}>
        <Row gap={7 * u} align="center">
          <AscensisLogo size={22 * u} color="#FFFFFF" />
          <Text allowFontScaling={false} style={{ flex: 1, fontFamily: fonts.wordmark, fontSize: 11 * u, letterSpacing: 2.8 * u, color: INK.text }}>ASCENSIS</Text>
          <Text allowFontScaling={false} style={{ fontFamily: fonts.bodySemiBold, fontSize: 10.5 * u, letterSpacing: 1.4 * u, color: INK.muted }}>{formatDate(data.startedAt, false).toUpperCase()}</Text>
        </Row>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <Text allowFontScaling={false} numberOfLines={1} style={{ fontFamily: fonts.bodyBold, fontSize: 12 * u, letterSpacing: 2.4 * u, color: r.outcome === 'won' ? INK.gold : INK.lume }}>{`✦ ${headline.toUpperCase()}`}</Text>
          <Text allowFontScaling={false} numberOfLines={1} style={{ fontFamily: fonts.poster, fontSize: fitHero(r.measure, '', (story ? 38 : 30) * u, width - pad * 2), color: INK.text, textAlign: 'center', marginTop: 6 * u }}>{r.measure}</Text>
          <Row align="center" style={{ marginTop: (story ? 34 : 18) * u, alignSelf: 'stretch' }}>
            <Side who={r.me} tone={SIDE.me} lit={r.outcome !== 'lost'} u={u} big={story ? 40 : 32} />
            <Text allowFontScaling={false} style={{ fontFamily: fonts.bodyBold, fontSize: 13 * u, letterSpacing: 2 * u, color: INK.faint }}>{tr('VS')}</Text>
            <Side who={r.rival} tone={SIDE.rival} lit={r.outcome !== 'won'} u={u} big={story ? 40 : 32} />
          </Row>
          <View style={{ marginTop: (story ? 22 : 14) * u }}>
            <Tug r={r} u={u} width={width - pad * 2} />
          </View>
          <Text allowFontScaling={false} numberOfLines={1} style={{ fontFamily: fonts.bodySemiBold, fontSize: 14 * u, color: INK.muted, marginTop: 10 * u }}>{r.margin}</Text>
        </View>
        <Row gap={0} style={{ alignItems: 'flex-start', marginBottom: (story ? 22 : 14) * u }}>
          {tiles.map((t, i) => (
            <View key={t.label} style={{ flex: 1, alignItems: 'center', borderLeftWidth: i ? 1 : 0, borderLeftColor: INK.line }}>
              <Text allowFontScaling={false} numberOfLines={1} style={{ fontFamily: fonts.bodyBold, fontSize: 9.5 * u, letterSpacing: 1.6 * u, color: t.label === 'XP' ? INK.gold : INK.muted }}>{tr(t.label).toUpperCase()}</Text>
              <Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: fonts.poster, fontSize: 24 * u, color: t.tone, marginTop: 2 * u, fontVariant: ['tabular-nums'] }}>{t.value}</Text>
            </View>
          ))}
        </Row>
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

/** The head-to-head on a transparent ground: the result, the two names and scores, the margin. */
export function VersusSticker({ data, width }: StickerProps) {
  const r = data.rivalry;
  if (!r) return null;
  const u = width / BASE;
  return (
    <View style={{ width, padding: 18 * u, alignItems: 'center', gap: 8 * u }}>
      <Ink u={u} size={13} spacing={2.6} style={{ color: INK.gold }}>{`✦ ${tr(versusEyebrow(r)).toUpperCase()}`}</Ink>
      <Ink u={u} size={fitHero(r.measure, '', 26, 310)} font={fonts.poster}>{r.measure}</Ink>
      <Row align="center" style={{ alignSelf: 'stretch' }}>
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Ink u={u} size={13} font={fonts.bodySemiBold}>{r.me.name}</Ink>
          <Ink u={u} size={34} font={fonts.poster} style={{ color: SIDE.me }}>{r.me.score}</Ink>
        </View>
        <Ink u={u} size={13} spacing={2} style={{ opacity: 0.8 }}>{tr('VS')}</Ink>
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Ink u={u} size={13} font={fonts.bodySemiBold}>{r.rival.name}</Ink>
          <Ink u={u} size={34} font={fonts.poster} style={{ color: SIDE.rival }}>{r.rival.score}</Ink>
        </View>
      </Row>
      <Ink u={u} size={12.5} font={fonts.bodySemiBold}>{r.margin}</Ink>
      <BrandMark u={u} size={1.2} center />
    </View>
  );
}
