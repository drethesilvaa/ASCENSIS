import type { Href } from 'expo-router';

/**
 * Where a notification leads, from its `data`. Shared by the inbox and by
 * taps on a push, so both open the same screen. Unknown targets return null.
 */
export function notificationTarget(data: Record<string, unknown> | null | undefined): Href | null {
  const d = data ?? {};
  switch (d.screen) {
    case 'quests': return '/quests';
    case 'games': return '/games';
    case 'report': return typeof d.period === 'string' ? { pathname: '/report', params: { period: d.period } } : '/report';
    case 'power': return '/power';
    case 'evolution': return '/evolution';
    case 'classes': return '/classes';
    case 'achievements': return '/achievements';
    case 'friends': return '/friends';
    case 'activity-tags': return '/activity-tags';
    case 'activity': return typeof d.activityId === 'string' ? `/activities/${d.activityId}` : null;
    case 'rivalry': return typeof d.rivalryId === 'string' ? `/rivalries/${d.rivalryId}` : '/rivalries';
    case 'challenge': return typeof d.challengeId === 'string' ? `/challenges/${d.challengeId}` : '/challenges';
    case 'organisation-invitations': return '/organisation-invitations';
    case 'organisation': return typeof d.organisationId === 'string' ? `/organisations/${d.organisationId}` : '/organisations';
    case 'belt': return typeof d.disciplineKey === 'string' ? { pathname: '/belt/[discipline]', params: { discipline: d.disciplineKey } } : '/milestones';
    case 'guild':
      if (typeof d.guildId !== 'string') return '/guilds';
      return typeof d.tab === 'string' ? { pathname: '/guilds/[id]', params: { id: d.guildId, tab: d.tab } } : `/guilds/${d.guildId}`;
    default: return null;
  }
}
