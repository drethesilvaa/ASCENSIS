import type { PrismaService } from '../../common/prisma.service.js';

/** Zones that mean "the device did not say", not a real choice: never used to move an offset. */
const UNKNOWN_ZONES = new Set(['UTC', 'Etc/UTC', 'GMT', 'Etc/GMT']);

/** Minutes east of UTC for an IANA zone at `at` (Lisbon in winter: 0, in summer: 60). Null for an unknown zone. */
export function offsetIn(timeZone: string, at: Date): number | null {
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(at);
    const get = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((p) => p.type === type)?.value);
    const wall = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
    const instant = Math.floor(at.getTime() / 1000) * 1000;
    const minutes = Math.round((wall - instant) / 60_000);
    return Number.isFinite(minutes) && minutes >= -720 && minutes <= 840 ? minutes : null;
  } catch {
    return null;
  }
}

/**
 * Keep each athlete's stored UTC offset in step with daylight-saving time.
 * The offset decides the athlete's calendar day (daily quest reset, streaks,
 * XP day caps) but was only set at registration and onboarding, so after a
 * DST change everyone in that zone was an hour off until they re-onboarded.
 * The IANA zone the app sent at registration says what the offset is now.
 *
 * One query per distinct zone, so the cost does not grow with athletes.
 * Returns how many profiles moved.
 */
export async function syncTimezoneOffsets(prisma: PrismaService, now: Date): Promise<number> {
  const zones = await prisma.profile.groupBy({ by: ['timezone'] });
  let moved = 0;
  for (const { timezone } of zones) {
    if (UNKNOWN_ZONES.has(timezone)) continue;
    const offset = offsetIn(timezone, now);
    if (offset === null) continue;
    moved += (await prisma.profile.updateMany({ where: { timezone, utcOffsetMinutes: { not: offset } }, data: { utcOffsetMinutes: offset } })).count;
  }
  return moved;
}
