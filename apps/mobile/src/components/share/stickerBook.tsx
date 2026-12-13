import { findSticker, SPORT_FAMILIES, SPORT_STICKERS, type SportStickerDef } from '@ascensis/engine';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Image, Pressable, View, type StyleProp, type ViewStyle } from 'react-native';
import { useMe, useStickers } from '@/api/hooks';
import { getSecret, setSecret } from '@/api/storage';
import { Card, Row, T } from '@/components/ui';
import { tr } from '@/lib/i18n';
import { track } from '@/services/monitoring';
import { colors, radius, space } from '@/theme';
import { stickerArt } from './mascot';

/** Sticker ids already announced to this account on this device, so a "New sticker" card shows once. */
const seenKey = (userId: string) => `ascensis.stickers.seen.v1.${userId}`;

export async function readSeenStickers(userId: string): Promise<Set<string> | null> {
  const raw = await getSecret(seenKey(userId)).catch(() => null);
  if (!raw) return null;
  try { return new Set(JSON.parse(raw) as string[]); } catch { return null; }
}

export async function markStickersSeen(userId: string, ids: string[]): Promise<void> {
  await setSecret(seenKey(userId), JSON.stringify(ids)).catch(() => undefined);
}

const familyName = (key: string) => tr(SPORT_FAMILIES.find((f) => f.key === key)?.name ?? key).toLowerCase();

/** What a locked sticker still needs, in the athlete's words. */
export function stickerHint(def: SportStickerDef, progress: { current: number; target: number } | undefined): string {
  const sport = def.families.map(familyName).join(tr(' or '));
  const left = Math.max(1, (progress?.target ?? 0) - (progress?.current ?? 0));
  return left === 1 ? tr('1 more {sport} day', { sport }) : tr('{n} more {sport} days', { n: left, sport });
}

/** One sticker: in colour when owned, a silhouette when not. */
export function StickerTile({ def, owned, pinned = false, size, onPress }: { def: SportStickerDef; owned: boolean; pinned?: boolean; size: number; onPress?: () => void }) {
  const art = stickerArt(def.id);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${tr(def.name)}${pinned ? ` · ${tr('Pinned')}` : owned ? '' : ` · ${tr('Locked')}`}`} onPress={onPress} disabled={!onPress}
      style={({ pressed }) => ({ width: size, height: size, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: pinned ? 2 : 1, borderColor: pinned ? colors.gold : colors.line, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.75 : 1 })}>
      {art ? (
        <Image source={art} style={{ width: size - 12, height: size - 12, ...(owned ? null : { tintColor: colors.line, opacity: 0.9 }) }} resizeMode="contain" fadeDuration={0} accessibilityIgnoresInvertColors />
      ) : null}
      {pinned ? (
        <View style={{ position: 'absolute', top: 4, right: 4, paddingHorizontal: 6, paddingVertical: 2, borderRadius: radius.pill, backgroundColor: colors.gold }}>
          <T variant="tiny" color="#14110A" style={{ fontSize: 10 }}>{tr('Pinned')}</T>
        </View>
      ) : null}
    </Pressable>
  );
}

/**
 * The profile's way into the sticker book. The first time, it says how many
 * stickers the athlete already earned (granted silently); after that, a new
 * sticker is announced once, then remembered on the device.
 */
export function StickerShelf() {
  const stickers = useStickers();
  const owned = stickers.data?.owned;
  const userId = useMe().data?.id;
  // Kept with the account it was read for, so a sign-in as someone else never shows the last account's record.
  const [loaded, setLoaded] = useState<{ userId: string; seen: Set<string> | null } | null>(null);
  // Read again on every return: the book, however it was opened, marks stickers as seen.
  useFocusEffect(useCallback(() => { if (userId) void readSeenStickers(userId).then((seen) => setLoaded({ userId, seen })); }, [userId]));
  if (!owned || !userId || loaded?.userId !== userId) return null;
  const seen = loaded.seen;
  const setSeen = (next: Set<string>) => setLoaded({ userId, seen: next });

  const fresh = seen ? owned.filter((id) => !seen.has(id)) : [];
  const first = SPORT_STICKERS.find((d) => d.id === fresh[0]);
  const title = !seen && owned.length > 0
    ? (owned.length === 1 ? tr('You have 1 sticker from your training') : tr('You have {n} stickers from your training', { n: owned.length }))
    : first
      ? (fresh.length === 1 ? tr('New sticker: {name}', { name: tr(first.name) }) : tr('{n} new stickers', { n: fresh.length }))
      : null;
  const open = () => {
    void markStickersSeen(userId, owned);
    setSeen(new Set(owned));
    // `announced`: what the card said ("first" for the backfill message, "new" for new stickers, "none").
    track('sticker_book_opened', { from: 'profile_card', owned: owned.length, announced: !seen && owned.length > 0 ? 'first' : fresh.length > 0 ? 'new' : 'none' });
    router.push('/stickers');
  };
  const preview = SPORT_STICKERS.filter((d) => owned.includes(d.id)).slice(-4).reverse();

  return (
    <Card style={{ marginTop: space.md }} onPress={open} accent={title ? colors.gold : undefined} label={tr('Stickers')}>
      <Row>
        <View style={{ flex: 1 }}>
          <T variant="heading">Stickers</T>
          <T variant="tiny" color={title ? colors.gold : undefined}>
            {title ?? tr('{n} of {total} earned', { n: owned.length, total: SPORT_STICKERS.length })}
          </T>
        </View>
        <Row gap={space.xs}>
          {preview.length > 0
            ? preview.map((d) => <StickerTile key={d.id} def={d} owned size={40} />)
            : <T variant="small" color={colors.gold}>{tr('View all')}</T>}
        </Row>
      </Row>
    </Card>
  );
}

/** The sticker pinned on a profile photo. On your own profile it opens the sticker book. */
export function PinnedSticker({ id, name, isMe, style }: { id: string; name: string; isMe: boolean; style?: StyleProp<ViewStyle> }) {
  const art = stickerArt(id);
  if (!art) return null;
  const label = isMe ? tr('Your pinned sticker: {name}', { name: tr(findSticker(id)?.name ?? id) }) : tr(findSticker(id)?.name ?? id);
  return (
    <Pressable accessibilityRole={isMe ? 'button' : 'image'} accessibilityLabel={label} disabled={!isMe} onPress={() => { track('sticker_book_opened', { from: 'pinned_sticker' }); router.push('/stickers'); }} hitSlop={6} style={style}>
      <Image source={art} style={{ width: 46, height: 46 }} resizeMode="contain" fadeDuration={0} accessibilityIgnoresInvertColors />
    </Pressable>
  );
}
