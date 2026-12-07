import * as Haptics from 'expo-haptics';
import { memo } from 'react';
import { FlatList, Pressable, View, useWindowDimensions } from 'react-native';
import Svg, { Defs, Pattern, Rect } from 'react-native-svg';
import { Icon } from '@/components/ui';
import { tr } from '@/lib/i18n';
import { colors, radius, space } from '@/theme';
import type { ShareCardData } from './data';
import { INK } from './ink';
import { STICKER_NAMES, type StickerId } from './logic';
import { Sticker } from './registry';

/** Tall enough for the tallest design (the side numbers, 560 on a 360 wide sticker). */
const TILE_RATIO = 1.65;

/** A checkerboard, the usual sign for "clear background", under each preview. */
function Checkerboard({ width, height }: { width: number; height: number }) {
  return (
    <Svg width={width} height={height} style={{ position: 'absolute' }}>
      <Defs>
        <Pattern id="check" width={20} height={20} patternUnits="userSpaceOnUse">
          <Rect x={0} y={0} width={20} height={20} fill="#3A3744" />
          <Rect x={0} y={0} width={10} height={10} fill="#4B4757" />
          <Rect x={10} y={10} width={10} height={10} fill="#4B4757" />
        </Pattern>
      </Defs>
      <Rect x={0} y={0} width={width} height={height} fill="url(#check)" />
    </Svg>
  );
}

const Tile = memo(function Tile({ data, design, width, selected, onSelect }: { data: ShareCardData; design: StickerId; width: number; selected: boolean; onSelect: (s: StickerId) => void }) {
  const height = Math.round(width * TILE_RATIO);
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={`${tr(STICKER_NAMES[design])} · ${tr('Sticker')}`}
      onPress={() => { onSelect(design); void Haptics.selectionAsync().catch(() => undefined); }}
      style={{ width, height, borderRadius: radius.lg, overflow: 'hidden', borderWidth: 3, borderColor: selected ? colors.gold : 'transparent', justifyContent: 'center', alignItems: 'center' }}>
      <Checkerboard width={width} height={height} />
      <View pointerEvents="none">
        <Sticker data={data} width={width - 6} design={design} />
      </View>
      {selected ? (
        <View style={{ position: 'absolute', top: space.sm, right: space.sm, width: 24, height: 24, borderRadius: 12, backgroundColor: colors.gold, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="check" size={15} color={INK.bg} strokeWidth={2.4} />
        </View>
      ) : null}
    </Pressable>
  );
});

/** Every sticker the session has, two to a row: tap one to pick it. */
export function StickerGrid({ data, options, selected, onSelect }: { data: ShareCardData; options: StickerId[]; selected: StickerId; onSelect: (s: StickerId) => void }) {
  const { width } = useWindowDimensions();
  const tile = Math.floor((Math.min(width, 640) - space.lg * 2 - space.md) / 2);
  return (
    <FlatList
      data={options}
      numColumns={2}
      keyExtractor={(id) => id}
      extraData={`${selected}|${data.stats.length}|${data.place?.town ?? ''}`}
      initialNumToRender={6}
      windowSize={5}
      accessibilityRole="radiogroup"
      // A lone design on the last row stays in the left column.
      columnWrapperStyle={{ gap: space.md }}
      contentContainerStyle={{ gap: space.md, paddingHorizontal: space.lg, paddingBottom: space.md, alignSelf: 'center' }}
      renderItem={({ item }) => <Tile data={data} design={item} width={tile} selected={item === selected} onSelect={onSelect} />}
    />
  );
}
