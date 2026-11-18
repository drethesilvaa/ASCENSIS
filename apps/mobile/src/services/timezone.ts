import { api } from '@/api/client';
import { queryClient } from '@/api/query';
import type { Me } from '@/api/types';

/**
 * Keeps the athlete's calendar day honest (A7, report I15): the stored UTC
 * offset and IANA zone follow the device after travel and daylight-saving
 * changes, so daily caps, quests and rest-day logic use the right "today".
 * Called on launch and whenever the app returns to the foreground.
 */
export async function syncTimezone(): Promise<boolean> {
  try {
    const me = queryClient.getQueryData<Me>(['me']) ?? (await api<Me>('/me'));
    const offset = -new Date().getTimezoneOffset();
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || me.profile.timezone;
    if (me.profile.utcOffsetMinutes === offset && me.profile.timezone === zone) return false;
    await api('/me/profile', { method: 'PATCH', body: { utcOffsetMinutes: offset, timezone: zone.slice(0, 64) } });
    void queryClient.invalidateQueries();
    return true;
  } catch {
    // Offline or signed out: try again on the next foreground.
    return false;
  }
}
