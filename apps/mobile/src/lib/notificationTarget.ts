import type { Href } from 'expo-router';

/**
 * Where a notification leads, from its `data`. Shared by the inbox and by
 * taps on a push, so both open the same screen. Unknown targets return null.
 */
export function notificationTarget(data: Record<string, unknown> | null | undefined): Href | null {
  const d = data ?? {};
  switch (d.screen) {
    case 'quests': return '/quests';
    // A local cycle reminder: neutral name on purpose.
    case 'checkin': return '/cycle';
    case 'games': return '/games';
    case 'log': return '/log';
    case 'report': return typeof d.period === 'string' ? { pathname: '/report', params: { period: d.period } } : '/report';
    case 'power': return '/power';
    case 'baseline': return { pathname: '/assessments/baseline', params: { from: 'push' } };
    case 'test': return typeof d.typeKey === 'string' ? { pathname: '/assessments/[type]', params: { type: d.typeKey, from: 'push' } } : { pathname: '/assessments', params: { from: 'push' } };
    case 'evolution': return '/evolution';
    case 'classes': return '/classes';
    case 'achievements': return '/achievements';
    case 'friends': return '/friends';
    case 'activity-tags': return '/activity-tags';
    case 'activity': return typeof d.activityId === 'string' ? `/activities/${d.activityId}` : null;
    case 'rivalry': return typeof d.rivalryId === 'string' ? `/rivalries/${d.rivalryId}` : '/rivalries';
    case 'challenge': return typeof d.challengeId === 'string' ? `/challenges/${d.challengeId}` : '/challenges';
    case 'organisation-invitations': return '/organisation-invitations';
    case 'coaching': return '/coaching';
    case 'meal-plan': return '/meal-plan';
    case 'coach-workout': return typeof d.id === 'string' ? { pathname: '/coach-workouts/[id]', params: { id: d.id } } : '/coaching';
    case 'coach-plan': return typeof d.id === 'string' ? { pathname: '/coach-plans/[id]', params: { id: d.id } } : '/coaching';
    case 'coach-workout-result': return typeof d.id === 'string' ? { pathname: '/coaching/sent/[id]', params: { id: d.id } } : '/coaching';
    case 'reviews': return '/reviews';
    case 'detected-activities': return '/activities/detected';
    case 'staff-reviews': return '/staff/reviews';
    case 'staff-verification': return '/staff/verification';
    case 'staff-reports': return '/staff/reports';
    case 'organisation': return typeof d.organisationId === 'string' ? `/organisations/${d.organisationId}` : '/organisations';
    case 'belt': return typeof d.disciplineKey === 'string' ? { pathname: '/belt/[discipline]', params: { discipline: d.disciplineKey } } : '/milestones';
    case 'guild':
      if (typeof d.guildId !== 'string') return '/guilds';
      return typeof d.tab === 'string' ? { pathname: '/guilds/[id]', params: { id: d.guildId, tab: d.tab } } : `/guilds/${d.guildId}`;
    default: return null;
  }
}
