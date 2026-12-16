import { stickerBook, SPORT_STICKERS, type SportStickerDef } from '@ascensis/engine';
import { useEffect, useMemo, useState } from 'react';
import { Image, Modal, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useMe, usePinSticker, useStickers } from '@/api/hooks';
import { stickerArt } from '@/components/share/mascot';
import { markStickersSeen, StickerTile, stickerHint } from '@/components/share/stickerBook';
import { Async, Button, Card, ProgressBar, Row, Screen, Section, T, type ScreenRow } from '@/components/ui';
import { removed, saved } from '@/lib/cycleHaptics';
import { tr } from '@/lib/i18n';
import { track } from '@/services/monitoring';
import { colors, radius, space } from '@/theme';
import { ProGate, useHasPro } from '@/components/billing/ProPaywall';

const PER_ROW = 4;

/**
 * The sticker book (docs/plan/sticker-packs.md, phase 2): sport stickers
 * earned by training, grouped like the trophy room. Owned ones in colour,
 * locked ones as silhouettes with what they still need. Sports without art
 * yet are listed so no sport is left out.
 */
/** The sticker book is part of Ascensis Pro. Stickers keep being earned either way and show up with Pro. */
export default function Stickers() {
  if (!useHasPro()) {
    return (
      <Screen title="Stickers" back>
        <ProGate>{null}</ProGate>
      </Screen>
    );
  }
  return <StickerBook />;
}

function StickerBook() {
  const stickers = useStickers();
  const { width } = useWindowDimensions();
  const tile = Math.floor((Math.min(width, 560) - space.lg * 2 - space.sm * (PER_ROW - 1)) / PER_ROW);
  const [open, setOpen] = useState<SportStickerDef | null>(null);
  const pin = usePinSticker();
  const owned = useMemo(() => new Set(stickers.data?.owned ?? []), [stickers.data]);
  const me = useMe().data;
  const userId = me?.id;
  const hidden = me?.profile?.publicRecognition === false;
  const [pinError, setPinError] = useState(false);
  useEffect(() => { if (stickers.data && userId) void markStickersSeen(userId, stickers.data.owned); }, [stickers.data, userId]);

  const rows: ScreenRow[] = stickers.data ? stickerBook().flatMap((section) => [
    { key: `s:${section.key}`, render: () => <Section title={section.title} /> },
    {
      key: `g:${section.key}`,
      render: () => (
        <View style={{ gap: space.sm }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {section.stickers.map((d) => {
              const have = owned.has(d.id);
              return (
                <View key={d.id} style={{ width: tile, alignItems: 'center' }}>
                  <StickerTile def={d} owned={have} pinned={stickers.data?.pinned === d.id} size={tile} onPress={() => { setPinError(false); setOpen(d); }} />
                  <T variant="tiny" center numberOfLines={3} color={have ? colors.text : undefined} style={{ marginTop: 4 }}>
                    {have ? (stickers.data?.pinned === d.id && !hidden ? `${tr(d.name)} · ${tr('On your profile')}` : tr(d.name)) : stickerHint(d, stickers.data?.progress[d.id])}
                  </T>
                </View>
              );
            })}
          </View>
          {section.waiting.length > 0 ? (
            <T variant="tiny">{tr('Art on the way: {sports}', { sports: section.waiting.map((w) => tr(w.name)).join(', ') })}</T>
          ) : null}
        </View>
      ),
    },
  ]) : [];

  return (
    <Screen title="Stickers" back rows={rows} refreshing={stickers.isRefetching} onRefresh={() => void stickers.refetch()}>
      <Async query={stickers}>
        {({ owned: list }) => (
          <Card style={{ marginTop: space.md }}>
            <Row style={{ justifyContent: 'space-between', marginBottom: space.sm }}>
              <T variant="heading">{tr('{n} of {total} earned', { n: list.length, total: SPORT_STICKERS.length })}</T>
            </Row>
            <ProgressBar value={list.length} max={SPORT_STICKERS.length} />
            <T variant="tiny" style={{ marginTop: space.sm }}>5 days of a sport earn its sticker; more days earn the variants. Use them in the Ascensi row when you share a session.</T>
          </Card>
        )}
      </Async>
      <StickerModal
        def={open}
        owned={open ? owned.has(open.id) : false}
        pinned={!!open && stickers.data?.pinned === open.id}
        pinning={pin.isPending}
        pinError={pinError}
        hidden={hidden}
        onPin={(on) => {
          if (!open) return;
          const sticker = open.id;
          setPinError(false);
          pin.mutate(on ? sticker : null, { onError: () => setPinError(true), onSuccess: () => { if (on) saved(); else removed(); track(on ? 'sticker_pinned' : 'sticker_unpinned', { sticker }); void stickers.refetch(); } });
        }}
        hint={open ? stickerHint(open, stickers.data?.progress[open.id]) : ''}
        onClose={() => setOpen(null)}
      />
    </Screen>
  );
}

function StickerModal({ def, owned, pinned, pinning, pinError, hidden, onPin, hint, onClose }: { def: SportStickerDef | null; owned: boolean; pinned: boolean; pinning: boolean; pinError: boolean; hidden: boolean; onPin: (on: boolean) => void; hint: string; onClose: () => void }) {
  const art = def ? stickerArt(def.id) : undefined;
  return (
    <Modal visible={!!def} transparent animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center', padding: space.lg }}>
        <Pressable accessibilityRole="button" accessibilityLabel={tr('Close')} onPress={onClose} style={StyleSheet.absoluteFill} />
        {def ? (
          <View style={{ width: '100%', maxWidth: 360, backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.lg, alignItems: 'center', gap: space.sm }}>
            {art ? <Image source={art} style={{ width: 220, height: 220, ...(owned ? null : { tintColor: colors.line }) }} resizeMode="contain" accessibilityIgnoresInvertColors /> : null}
            <T variant="heading" center>{tr(def.name)}</T>
            <T variant="small" center>{owned ? tr('Earned. Pick it in the Ascensi row when you share a session.') : hint}</T>
            {owned ? (
              <Button label={pinned ? 'Unpin from profile' : 'Pin to profile'} icon="crest" variant={pinned ? 'secondary' : 'primary'} loading={pinning} onPress={() => onPin(!pinned)} style={{ alignSelf: 'stretch', marginTop: space.sm }} />
            ) : null}
            {pinError ? <T variant="tiny" center color={colors.danger}>{"Couldn't update your profile. Try again."}</T> : null}
            {pinned ? <T variant="tiny" center>{hidden ? "Pinned, but it doesn't show while your trophies are private." : 'On your profile photo, for friends to see.'}</T> : null}
            <Button label="Close" variant="secondary" onPress={onClose} style={{ alignSelf: 'stretch' }} />
          </View>
        ) : null}
      </View>
    </Modal>
  );
}
