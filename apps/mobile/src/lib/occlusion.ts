export type Region = { x: number; y: number; width: number; height: number };

/** Regions that start in the top quarter of the screen push content below them. */
const TOP_BAND = 0.25;

/** How far down system regions near the top edge reach, in points (0 when there are none). */
export function topOcclusion(regions: Region[], screenHeight: number): number {
  return regions.reduce((reach, r) => (r.y < screenHeight * TOP_BAND ? Math.max(reach, r.y + r.height) : reach), 0);
}
