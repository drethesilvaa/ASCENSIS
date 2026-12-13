import { SPORT_STICKERS, stickerBook } from '@ascensis/engine';
import { useLocalSearchParams } from 'expo-router';
import { useWindowDimensions, View } from 'react-native';
import { useFriendStickers } from '@/api/hooks';
import { StickerTile } from '@/components/share/stickerBook';
import { Async, Card, ProgressBar, Screen, Section, T, type ScreenRow } from '@/components/ui';
import { tr } from '@/lib/i18n';
import { colors, space } from '@/theme';

const PER_ROW = 4;

/** A friend's sticker book, read-only: what they earned, with the rest as silhouettes. */
export default function FriendStickers() {
  const { userId } = useLocalSearchParams<{ userId: string }>();
  const stickers = useFriendStickers(userId);
  const { width } = useWindowDimensions();
  const tile = Math.floor((Math.min(width, 560) - space.lg * 2 - space.sm * (PER_ROW - 1)) / PER_ROW);
  const data = stickers.data?.visible ? stickers.data : null;
  const owned = new Set(data?.owned ?? []);

  const rows: ScreenRow[] = data ? stickerBook().flatMap((section) => [
    { key: `s:${section.key}`, render: () => <Section title={section.title} /> },
    {
      key: `g:${section.key}`,
      render: () => (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {section.stickers.map((d) => (
            <View key={d.id} style={{ width: tile, alignItems: 'center' }}>
              <StickerTile def={d} owned={owned.has(d.id)} pinned={data.pinned === d.id} size={tile} />
              <T variant="tiny" center numberOfLines={3} color={owned.has(d.id) ? colors.text : undefined} style={{ marginTop: 4 }}>{tr(d.name)}</T>
            </View>
          ))}
        </View>
      ),
    },
  ]) : [];

  return (
    <Screen title="Stickers" back rows={rows} refreshing={stickers.isRefetching} onRefresh={() => void stickers.refetch()}>
      <Async query={stickers}>
        {(book) => (
          <Card style={{ marginTop: space.md }}>
            {book.visible ? (
              <>
                <T variant="heading" style={{ marginBottom: space.sm }}>{tr('{n} of {total} earned', { n: book.owned.length, total: SPORT_STICKERS.length })}</T>
                <ProgressBar value={book.owned.length} max={SPORT_STICKERS.length} />
              </>
            ) : (
              <T variant="small">Their stickers are private.</T>
            )}
          </Card>
        )}
      </Async>
    </Screen>
  );
}
