import { getActivityType, type QuestObjective } from '@ascensis/engine';
import type { ImageSourcePropType } from 'react-native';
import { GOAL_HEADER, sportHeader } from '@/components/art/sportHeaders';
import { tr } from '@/lib/i18n';

/**
 * How a challenge looks and what it asks you to do, by the kind of goal. Challenges can ask
 * for distance, sessions, minutes, days trained, rest days, or a habit (sleep, water, meals),
 * for one sport or for training in general, so the header art, the ring and the buttons follow
 * the goal rather than assuming a run.
 */
export type ChallengeLook = {
  /** The header photo for both themes. */
  art: { dark: ImageSourcePropType; light: ImageSourcePropType };
  /** Caps over the ring's number: "RUN SO FAR", "SESSIONS", "NIGHTS". */
  ringLabel: string;
  /**
   * Whole things (sessions, days, nights) with a small target are drawn as one segment each;
   * distance and minutes fill a smooth arc.
   */
  segmented: boolean;
  /** Show a per-day figure in the grid (distance and minutes only). */
  perDay: boolean;
  /** The single sport the goal is for, when it names exactly one. */
  typeKey: string | null;
  /** What to do next: start live and log by hand, or log a habit. Null when nothing can be logged (rest days). */
  actions: { primary: { label: string; icon: 'clock' | 'plus' | 'moon' | 'drop' | 'utensils' | 'edit'; href: string | { pathname: string; params: Record<string, string> } }; secondary?: { label: string; href: string } } | null;
  /** One line on what counts, shown under "How it counts". */
  counts: string;
};

const sportArt = (typeKey: string) => ({ dark: sportHeader(typeKey, 'dark'), light: sportHeader(typeKey, 'light') });

/** The one activity type a goal's filter names, if it names exactly one. */
function singleType(objective: QuestObjective): string | null {
  const filter = 'filter' in objective ? objective.filter : undefined;
  const keys = filter?.typeKeys;
  return keys?.length === 1 ? keys[0]! : null;
}

export function challengeLook(objective: QuestObjective, target: number): ChallengeLook {
  const typeKey = singleType(objective);
  const type = typeKey ? getActivityType(typeKey) : undefined;
  const sport = type ? tr(type.name).toLowerCase() : null;
  const filter = 'filter' in objective ? objective.filter : undefined;
  const recovery = !!filter?.recoveryOnly;
  const minimum = filter?.minDurationMin;
  const small = target <= 14;

  // Start live and log by hand, for one sport or for training in general.
  const trainActions: ChallengeLook['actions'] = typeKey
    ? { primary: { label: tr('Start {sport}', { sport: sport ?? '' }), icon: 'clock', href: { pathname: '/start', params: { type: typeKey } } }, secondary: { label: tr('Log by hand'), href: `/log/${typeKey}` } }
    : { primary: { label: tr('Start a workout'), icon: 'clock', href: '/start' }, secondary: { label: tr('Log by hand'), href: '/log' } };
  const trainArt = typeKey ? sportArt(typeKey) : recovery ? sportArt('yoga') : sportArt('wod');
  const which = sport ?? (recovery ? tr('mobility or stretching') : tr('training'));

  switch (objective.kind) {
    case 'distance_km':
      return {
        art: typeKey ? sportArt(typeKey) : sportArt('running'),
        ringLabel: typeKey === 'running' ? tr('RUN SO FAR') : typeKey === 'cycling' ? tr('RIDDEN SO FAR') : typeKey === 'walking' ? tr('WALKED SO FAR') : tr('DISTANCE'),
        segmented: false,
        perDay: true,
        typeKey,
        actions: trainActions,
        counts: tr('The distance of every {sport} session you record or log counts, up to a per-session cap.', { sport: sport ?? tr('distance') }),
      };
    case 'activity_minutes':
      return { art: trainArt, ringLabel: tr('MINUTES'), segmented: false, perDay: true, typeKey, actions: trainActions, counts: tr('Every minute of {what} you record or log counts, up to a per-session cap.', { what: which }) };
    case 'activity_count':
      return {
        art: trainArt,
        ringLabel: tr('SESSIONS'),
        segmented: small,
        perDay: false,
        typeKey,
        actions: trainActions,
        counts: minimum ? tr('Each {what} session of at least {min} minutes counts once.', { what: which, min: minimum }) : tr('Each {what} session counts once.', { what: which }),
      };
    case 'active_days':
      return { art: trainArt, ringLabel: tr('DAYS TRAINED'), segmented: small, perDay: false, typeKey, actions: trainActions, counts: tr('A day counts once you log any {what} on it, however many sessions you do.', { what: which }) };
    case 'rest_days':
      return { art: GOAL_HEADER.rest, ringLabel: tr('REST DAYS'), segmented: small, perDay: false, typeKey: null, actions: null, counts: tr('A day with no training logged counts as rest. There is nothing to log: rest is the work.') };
    case 'habit_days':
      if (objective.habit === 'sleep_in_band') {
        return { art: GOAL_HEADER.sleep, ringLabel: tr('NIGHTS'), segmented: small, perDay: false, typeKey: null, actions: { primary: { label: tr('Log sleep'), icon: 'moon', href: '/log/sleep' } }, counts: tr('A night counts when you sleep between 7 and 9 hours, logged or synced from your health app.') };
      }
      if (objective.habit === 'hydration_goal') {
        return { art: GOAL_HEADER.hydration, ringLabel: tr('DAYS'), segmented: small, perDay: false, typeKey: null, actions: { primary: { label: tr('Log water'), icon: 'drop', href: '/log/hydration' } }, counts: tr('A day counts when you reach your daily water target.') };
      }
      return { art: GOAL_HEADER.nutrition, ringLabel: tr('DAYS'), segmented: small, perDay: false, typeKey: null, actions: { primary: { label: tr('Log a meal'), icon: 'utensils', href: '/log/nutrition' } }, counts: tr('A day counts when you log your meals on it.') };
    default:
      // Older or staff-made goals: a plain ring and the general log.
      return { art: sportArt('other_sport'), ringLabel: tr('PROGRESS'), segmented: small, perDay: false, typeKey: null, actions: { primary: { label: tr('Log activity'), icon: 'plus', href: '/log' } }, counts: tr('Progress comes from your accepted activities.') };
  }
}
