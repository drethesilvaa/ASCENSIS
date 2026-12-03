/**
 * Profile banners: the sport photos the app ships (one per sport family, in a dark and a
 * light version). The athlete may pick one; it then heads both their profile and Home.
 * With none chosen, the banner follows their main sport.
 */
export const PROFILE_BANNERS = [
  'run',
  'hike',
  'cycle',
  'swim',
  'row',
  'strength',
  'conditioning',
  'crossfit',
  'grapple',
  'wrestling',
  'strike',
  'field',
  'rugby',
  'court',
  'volleyball',
  'handball',
  'tennis',
  'racket',
  'climb',
  'surf',
  'snow',
  'dance',
  'mind',
  'para_swim',
  'adaptive_road',
  'handcycling',
  'adaptive_strength',
  'adaptive_court',
  'wheelchair_rugby',
  'sitting_volleyball',
  'boccia',
  'other',
] as const;

export type ProfileBanner = (typeof PROFILE_BANNERS)[number];

export function isProfileBanner(value: unknown): value is ProfileBanner {
  return typeof value === 'string' && (PROFILE_BANNERS as readonly string[]).includes(value);
}
