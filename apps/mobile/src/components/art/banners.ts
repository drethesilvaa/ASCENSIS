import { isProfileBanner, PROFILE_BANNERS, type ProfileBanner } from '@ascensis/engine';
import { useActivities, useOverview } from '@/api/hooks';
import { mainSport } from '@/components/game/HomeHero';
import { SPORT_HEADER } from './sportHeaders';

/**
 * Profile banners are the sport photos the app already ships (see sportHeaders). The one an
 * athlete picks is saved on their character, and it heads both their profile and Home.
 * With none picked, the banner follows their main sport.
 */
export const BANNER_NAMES: Record<ProfileBanner, string> = {
  run: 'Running',
  hike: 'Walking and hiking',
  cycle: 'Cycling',
  swim: 'Swimming',
  row: 'Rowing',
  strength: 'Strength',
  conditioning: 'Conditioning',
  crossfit: 'CrossFit',
  grapple: 'Grappling',
  wrestling: 'Wrestling',
  strike: 'Striking',
  field: 'Football',
  rugby: 'Rugby',
  court: 'Basketball',
  volleyball: 'Volleyball',
  handball: 'Handball',
  tennis: 'Tennis',
  racket: 'Padel',
  climb: 'Climbing',
  surf: 'Surfing',
  snow: 'Snow sports',
  dance: 'Dance',
  mind: 'Yoga and mobility',
  para_swim: 'Para swimming',
  adaptive_road: 'Wheelchair racing',
  handcycling: 'Handcycling',
  adaptive_strength: 'Seated strength',
  adaptive_court: 'Wheelchair basketball',
  wheelchair_rugby: 'Wheelchair rugby',
  sitting_volleyball: 'Sitting volleyball',
  boccia: 'Boccia',
  other: 'Other sports',
};

export { PROFILE_BANNERS };

/** The banner for a sport: the family whose header art it uses. */
export function bannerForSport(typeKey: string): ProfileBanner {
  return SPORT_HEADER[typeKey] ?? 'other';
}

/** The chosen banner, or the main sport's when there is none (or it is no longer shipped). */
export function resolveBanner(bannerKey: string | null | undefined, mainSportKey: string): ProfileBanner {
  return isProfileBanner(bannerKey) ? bannerKey : bannerForSport(mainSportKey);
}

/**
 * Your own banner, worked out the same way wherever it is shown, so Home and your profile
 * never disagree: the saved choice, else the sport you log most among recent sessions.
 */
export function useMyBanner(): { banner: ProfileBanner; chosen: ProfileBanner | null; mainSport: string } {
  const overview = useOverview();
  const recent = useActivities();
  const sport = mainSport((recent.data?.items ?? []).map((a) => a.typeKey));
  const saved = overview.data?.character.bannerKey;
  return { banner: resolveBanner(saved, sport), chosen: isProfileBanner(saved) ? saved : null, mainSport: sport };
}
