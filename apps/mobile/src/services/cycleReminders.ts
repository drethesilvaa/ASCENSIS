import type { CycleSummary } from '@/api/cycle';
import { deleteSecret, getSecret, setSecret } from '@/api/storage';
import { tr } from '@/lib/i18n';
import { cancelLocal, scheduleLocalAt } from './push';

/**
 * The optional cycle check-in reminder (docs/plan/cycle-tracking.md, phase 2).
 *
 * Neutral on the lock screen: "Time for your check-in", never a word about periods.
 * The scheduled notification ids are kept (keychain) so cancelling is exact.
 *
 * Cancel: feature off, wipe, reminders off, context other than none, sign-out.
 * Reschedule: whenever the estimate changes (a period start logged, edited or deleted).
 */
const IDS_KEY = 'ascensis.cycle-reminders';
/** What the last schedule was for, so an unchanged estimate is not rescheduled. */
const FOR_KEY = 'ascensis.cycle-reminders-for';
const REMIND_HOUR = 9;

async function storedIds(): Promise<string[]> {
  try {
    const raw = await getSecret(IDS_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

/** Cancel every cycle reminder this device scheduled. */
export async function cancelCycleReminders(): Promise<void> {
  await cancelLocal(await storedIds());
  await deleteSecret(IDS_KEY).catch(() => undefined);
  await deleteSecret(FOR_KEY).catch(() => undefined);
}

/**
 * Bring the scheduled reminder in line with the settings and the estimate:
 * one reminder at 09:00 on the first day of the estimated window, if that is
 * still ahead. Off, or no estimate, cancels; an unknown estimate (summary not
 * loaded) leaves the schedule as it is.
 */
export async function syncCycleReminders(input: { enabled: boolean; remindersOn: boolean; summary: CycleSummary | undefined }): Promise<void> {
  const { enabled, remindersOn, summary } = input;
  if (!enabled || !remindersOn) {
    await cancelCycleReminders();
    return;
  }
  // Not loaded yet, offline or an error: the estimate is unknown, so keep what is scheduled.
  // The summary is never cached on disk, so it is always missing for a moment at launch.
  if (!summary) return;
  const start = summary.estimate?.windowStart ?? null;
  if (summary.context !== 'none' || !start) {
    await cancelCycleReminders();
    return;
  }
  if ((await getSecret(FOR_KEY).catch(() => null)) === start && (await storedIds()).length > 0) return;
  await cancelLocal(await storedIds());
  const [y, m, d] = start.split('-').map(Number) as [number, number, number];
  const at = new Date(y, m - 1, d, REMIND_HOUR, 0, 0);
  const ids: string[] = [];
  if (at.getTime() > Date.now()) {
    const id = await scheduleLocalAt(at, tr('Time for your check-in'), tr('A quick note on how you feel today.'), { screen: 'checkin' });
    if (id) ids.push(id);
  }
  await setSecret(IDS_KEY, JSON.stringify(ids));
  await setSecret(FOR_KEY, start);
}
