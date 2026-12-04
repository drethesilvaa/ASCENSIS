import type { ImageSourcePropType } from 'react-native';

/** Shield crests for the guild leagues, by league key. */
export const LEAGUE_ART: Record<string, ImageSourcePropType> = {
  bronze: require('../../../assets/badges/leagues/bronze.webp'),
  silver: require('../../../assets/badges/leagues/silver.webp'),
  gold: require('../../../assets/badges/leagues/gold.webp'),
  platinum: require('../../../assets/badges/leagues/platinum.webp'),
  diamond: require('../../../assets/badges/leagues/diamond.webp'),
};
