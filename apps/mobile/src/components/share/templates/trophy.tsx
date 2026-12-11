import { View } from 'react-native';
import { tr, trMaybe } from '@/lib/i18n';
import { dateLocale } from '@/lib/i18n/state';
import { fonts } from '@/theme';
import { fitHero } from '../hero';
import { medalEyebrow } from '../data';
import { BASE, INK } from '../ink';
import { BrandMark, TrophyArt } from '../parts';
import { Ink, sportName, type StickerProps } from '../pieces';

/**
 * The trophy, large: the painted medal, "Trophy unlocked", its name and what it
 * took. On a session it is the first trophy that session unlocked, with the
 * sport and day under it; on a trophy card, the day it was earned.
 */
export function TrophySticker({ data, width }: StickerProps) {
  const u = width / BASE;
  const [first, ...others] = data.trophies ?? [];
  if (!first) return null;
  const title = trMaybe(first.title);
  const day = new Date(data.startedAt).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short', year: 'numeric' });
  const footer = data.kind === 'trophy' ? day : `${sportName(data)} · ${day}`;
  return (
    <View style={{ width, padding: 18 * u, alignItems: 'center', gap: 10 * u }}>
      <TrophyArt trophy={first} size={170 * u} />
      <Ink u={u} size={13} spacing={2.6} style={{ color: INK.gold }}>{`✦ ${tr(medalEyebrow(first)).toUpperCase()}`}</Ink>
      <Ink u={u} size={fitHero(title, '', 34, 310)} font={fonts.poster}>{title}</Ink>
      <Ink u={u} size={12.5} font={fonts.bodySemiBold} lines={2} style={{ opacity: 0.95, maxWidth: 310 * u, textAlign: 'center' }}>{trMaybe(first.description)}</Ink>
      {others.length ? <Ink u={u} size={11.5}>{tr('+{0} more', { 0: others.length })}</Ink> : null}
      {/* A challenge medal says what it took: the amount reached, the place, the XP. */}
      {data.kind === 'trophy' && data.stats.length ? (
        <Ink u={u} size={14} font={fonts.bodyBold} spacing={1} style={{ color: INK.gold }}>{data.stats.map((st) => (st.label === 'Place' ? `${tr('Place')} ${st.value}` : st.label === 'XP' ? `${st.value} XP` : st.label === 'Goal' ? null : st.value)).filter(Boolean).join('  ·  ').toUpperCase()}</Ink>
      ) : null}
      <Ink u={u} size={11} spacing={1.2} style={{ opacity: 0.9 }}>{footer.toUpperCase()}</Ink>
      <BrandMark u={u} size={1.2} center />
    </View>
  );
}

/**
 * A shelf of medals: every trophy earned in the shared trophy's section (or
 * every trophy a session unlocked), up to nine, with the count.
 */
export function ShelfSticker({ data, width }: StickerProps) {
  const u = width / BASE;
  const list = data.shelf?.trophies.length ? data.shelf.trophies : data.trophies ?? [];
  if (list.length < 2) return null;
  const shown = list.slice(0, 9);
  const columns = shown.length <= 4 ? 2 : 3;
  const size = (columns === 2 ? 118 : 88) * u;
  const title = data.shelf ? trMaybe(data.shelf.title) : tr('Trophies unlocked');
  const count = data.shelf?.of ? `${list.length}/${data.shelf.of}` : String(list.length);
  return (
    <View style={{ width, padding: 18 * u, alignItems: 'center', gap: 10 * u }}>
      <Ink u={u} size={13} spacing={2.6} style={{ color: INK.gold }}>{`✦ ${title.toUpperCase()} · ${count}`}</Ink>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', width: columns * (size + 12 * u), rowGap: 8 * u }}>
        {shown.map((t) => (
          <View key={t.key} style={{ width: size + 12 * u, alignItems: 'center', gap: 4 * u }}>
            <TrophyArt trophy={t} size={size} />
            <Ink u={u} size={columns === 2 ? 11.5 : 9.5} font={fonts.bodySemiBold} lines={2} style={{ textAlign: 'center', maxWidth: size + 8 * u }}>{trMaybe(t.title)}</Ink>
          </View>
        ))}
      </View>
      {list.length > shown.length ? <Ink u={u} size={11.5}>{tr('+{0} more', { 0: list.length - shown.length })}</Ink> : null}
      <BrandMark u={u} size={1.2} center />
    </View>
  );
}

/** One medal on its own, the one picked on the share sheet: just the medal and its name. */
export function PickSticker({ data, width }: StickerProps) {
  const u = width / BASE;
  const list = data.shelf?.trophies.length ? data.shelf.trophies : data.trophies ?? [];
  const t = list.find((x) => x.key === data.pick) ?? data.trophies?.[0] ?? list[0];
  if (!t) return null;
  const title = trMaybe(t.title);
  return (
    <View style={{ width, padding: 18 * u, alignItems: 'center', gap: 8 * u }}>
      <TrophyArt trophy={t} size={210 * u} />
      <Ink u={u} size={fitHero(title, '', 30, 310)} font={fonts.poster}>{title}</Ink>
      <BrandMark u={u} size={1.1} center />
    </View>
  );
}
