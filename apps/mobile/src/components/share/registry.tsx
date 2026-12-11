import type { ComponentType } from 'react';
import type { StickerId } from './logic';
import type { StickerProps } from './pieces';
import { LegsSticker } from './templates/legs';
import { LiftsSticker } from './templates/lifts';
import { BeltSticker, PodiumSticker, RoundsSticker, TapeSticker, TechniqueSticker } from './templates/fight';
import { RecordSticker } from './templates/record';
import { PickSticker, ShelfSticker, TrophySticker } from './templates/trophy';
import { VersusSticker } from './templates/versus';
import { SportSticker } from './templates/sport';
import { WodSticker } from './templates/wod';
import { BigSticker, BoldSticker, SplitsSticker } from './templates/classic';
import { CapsulesSticker, GridSticker, RouteRowSticker, RouteSticker, RowSticker, StackSticker } from './templates/layouts';
import { PlaceSticker, ReceiptSticker, StartTimeSticker } from './templates/moments';
import { RouteSideSticker, RouteStackSticker, RouteTableSticker, SideSticker, TableSticker } from './templates/tables';

const DESIGNS: Record<StickerId, ComponentType<StickerProps>> = {
  trophy: TrophySticker,
  shelf: ShelfSticker,
  pick: PickSticker,
  versus: VersusSticker,
  legs: LegsSticker,
  wod: WodSticker,
  lifts: LiftsSticker,
  splits: SplitsSticker,
  record: RecordSticker,
  podium: PodiumSticker,
  tape: TapeSticker,
  rounds: RoundsSticker,
  belt: BeltSticker,
  technique: TechniqueSticker,
  bold: BoldSticker,
  sport: SportSticker,
  routeRow: RouteRowSticker,
  big: BigSticker,
  route: RouteSticker,
  row: RowSticker,
  grid: GridSticker,
  stack: StackSticker,
  capsules: CapsulesSticker,
  edge: SideSticker,
  routeEdge: RouteSideSticker,
  routeTable: RouteTableSticker,
  table: TableSticker,
  routeStack: RouteStackSticker,
  startTime: StartTimeSticker,
  place: PlaceSticker,
  receipt: ReceiptSticker,
};

export function Sticker({ design, ...props }: StickerProps & { design: StickerId }) {
  const Design = DESIGNS[design];
  return <Design {...props} />;
}
