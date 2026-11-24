import { getActivityType, getDiscipline, type ActivityFilter, type QuestObjective } from '@ascensis/engine';
import { dateLocale } from './i18n/state';

function filterText(filter: ActivityFilter | undefined, fallback: string): string {
  if (!filter) return fallback;
  if (filter.typeKeys?.length) return filter.typeKeys.map((k) => getActivityType(k)?.name.toLowerCase() ?? k).join(' or ');
  if (filter.disciplineKeys?.length) return filter.disciplineKeys.map((k) => getDiscipline(k)?.name ?? k).join(' or ');
  if (filter.recoveryOnly) return 'recovery';
  if (filter.trainingOnly) return 'training';
  return fallback;
}

/** A challenge or quest objective in plain words. */
export function describeObjective(objective: QuestObjective): string {
  switch (objective.kind) {
    case 'activity_count':
      return `${objective.target} ${filterText(objective.filter, 'activity')} sessions`;
    case 'activity_minutes':
      return `${objective.target} minutes of ${filterText(objective.filter, 'activity')}`;
    case 'distance_km':
      return `${objective.target} km of ${filterText(objective.filter, 'distance')}`;
    case 'active_days':
      return `Train on ${objective.target} days`;
    case 'rest_days':
      return `Take ${objective.target} rest days`;
    case 'habit_days':
      return `${objective.target} days of ${{ sleep_in_band: 'a full night of sleep', hydration_goal: 'reaching your water target', nutrition_logged: 'logging meals' }[objective.habit]}`;
    case 'sleep_regularity':
      return `${objective.minNights} nights with a regular bedtime`;
    case 'assessment_completed':
      return `${objective.target} assessment${objective.target === 1 ? '' : 's'}`;
    case 'personal_record':
      return `${objective.target} personal record${objective.target === 1 ? '' : 's'}`;
    case 'step_days':
      return objective.target === 1 ? `${objective.steps.toLocaleString(dateLocale())} steps` : `${objective.steps.toLocaleString(dateLocale())} steps on ${objective.target} days`;
    case 'daily_set':
      return 'Every daily finished';
    case 'daily_days':
      return `A daily finished on ${objective.target} days`;
  }
}

/**
 * Where to go to work on an objective: the Log form for its activity type,
 * the type picker, or assessments. Null when there is nothing to start
 * (rest days, bonus quests, steps that arrive from the health app).
 */
export function objectiveAction(objective: QuestObjective | undefined): { label: string; href: string } | null {
  if (!objective) return null;
  switch (objective.kind) {
    case 'activity_count':
    case 'activity_minutes':
    case 'distance_km':
    case 'active_days': {
      const typeKey = 'filter' in objective && objective.filter?.typeKeys?.length === 1 ? objective.filter.typeKeys[0] : objective.kind === 'distance_km' ? objective.filter?.typeKeys?.[0] : undefined;
      const type = typeKey ? getActivityType(typeKey) : undefined;
      return type ? { label: 'Start', href: `/log/${type.key}` } : { label: 'Log', href: '/log' };
    }
    case 'habit_days':
      return { label: 'Log', href: `/log/${{ sleep_in_band: 'sleep', hydration_goal: 'hydration', nutrition_logged: 'nutrition' }[objective.habit]}` };
    case 'sleep_regularity':
      return { label: 'Log', href: '/log/sleep' };
    case 'step_days':
      return { label: 'Log', href: '/log/steps' };
    case 'assessment_completed':
      return { label: 'Test', href: '/assessments' };
    case 'personal_record':
      return { label: 'Log', href: '/log' };
    case 'rest_days':
    case 'daily_set':
    case 'daily_days':
      return null;
  }
}

export interface ObjectiveTemplate {
  key: string;
  label: string;
  unit: string;
  /** Sensible default and ceiling for a week; multi-week challenges scale these. */
  weeklyDefault: number;
  weeklyMax: number;
  build: (target: number) => QuestObjective;
}

/** The objectives offered when an athlete creates a challenge. Ceilings match the server's safety limits. */
export const OBJECTIVE_TEMPLATES: ObjectiveTemplate[] = [
  { key: 'sessions', label: 'Training sessions', unit: 'sessions', weeklyDefault: 3, weeklyMax: 6, build: (target) => ({ kind: 'activity_count', filter: { trainingOnly: true, minDurationMin: 20 }, target }) },
  { key: 'active_days', label: 'Days trained', unit: 'days', weeklyDefault: 3, weeklyMax: 6, build: (target) => ({ kind: 'active_days', target }) },
  { key: 'run_km', label: 'Running distance', unit: 'km', weeklyDefault: 15, weeklyMax: 75, build: (target) => ({ kind: 'distance_km', filter: { typeKeys: ['running'] }, target }) },
  { key: 'ride_km', label: 'Cycling distance', unit: 'km', weeklyDefault: 60, weeklyMax: 300, build: (target) => ({ kind: 'distance_km', filter: { typeKeys: ['cycling'] }, target }) },
  { key: 'walk_km', label: 'Walking distance', unit: 'km', weeklyDefault: 20, weeklyMax: 75, build: (target) => ({ kind: 'distance_km', filter: { typeKeys: ['walking'] }, target }) },
  { key: 'mobility', label: 'Mobility or stretching sessions', unit: 'sessions', weeklyDefault: 3, weeklyMax: 6, build: (target) => ({ kind: 'activity_count', filter: { recoveryOnly: true, minDurationMin: 10 }, target }) },
  { key: 'sleep', label: 'Nights of 7–9 h sleep', unit: 'nights', weeklyDefault: 5, weeklyMax: 7, build: (target) => ({ kind: 'habit_days', habit: 'sleep_in_band', target }) },
  { key: 'water', label: 'Days reaching water target', unit: 'days', weeklyDefault: 5, weeklyMax: 7, build: (target) => ({ kind: 'habit_days', habit: 'hydration_goal', target }) },
  { key: 'rest', label: 'Rest days taken', unit: 'days', weeklyDefault: 2, weeklyMax: 7, build: (target) => ({ kind: 'rest_days', target }) },
];
