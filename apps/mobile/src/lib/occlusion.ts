export type Region = { x: number; y: number; width: number; height: number };

/** Regions that start in the top quarter of the screen push content below them. */
const TOP_BAND = 0.25;

/** Height below the safe area of the header row a top-right corner region can collide with. */
const HEADER_ROW = 68;

/**
 * How much of the right edge a top-right corner region takes from a header row
 * that starts at `safeTop`, so its controls can sit beside it (0 when none).
 */
export function cornerOcclusion(regions: Region[], screenWidth: number, safeTop: number): number {
  return regions.reduce((reach, r) => (r.y < safeTop + HEADER_ROW && r.y + r.height > safeTop && r.x > screenWidth / 2 ? Math.max(reach, screenWidth - r.x) : reach), 0);
}

/** How far down system regions near the top edge reach, in points (0 when there are none). */
export function topOcclusion(regions: Region[], screenHeight: number): number {
  return regions.reduce((reach, r) => (r.y < screenHeight * TOP_BAND ? Math.max(reach, r.y + r.height) : reach), 0);
}
