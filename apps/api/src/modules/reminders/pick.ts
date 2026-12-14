import { addDays } from '@ascensis/engine';

/**
 * Daily reminders: what to nudge an athlete about, and when.
 *
 * Pure: the service gathers the facts, this decides. Every reminder points at
 * something the athlete can gain today (XP waiting, a goal nearly done, a
 * puzzle streak to extend, a fresh week, a test ready to retest for XP).
 * None is about a day they missed,
 * and none asks anyone to train: rest days stay free. The one exception is a
 * workout the athlete's own coach planned for today, which they asked for.
 *
 * At most one reminder per slot per local day: one on Monday morning (the
 * recap), and one in the evening, chosen by priority.
 */

export type ReminderKind = 'coach_workout' | 'monthly_report' | 'weekly_recap' | 'claim_expiring' | 'almost_there' | 'puzzle_streak' | 'claim_waiting' | 'retest_due' | 'log_nudge';
export type ReminderSlot = 'morning' | 'evening';

/** Local hours (inclusive start, exclusive end) when each slot may send. */
/** End date of quests with no window (milestones): they never expire. */
export const OPEN_ENDED_WINDOW_END = '9999-12-31';

/**
 * Last day a finished quest can be claimed, or null when it never expires. Date
 * arithmetic past year 9999 yields "+010000-…", which sorts before every real date
 * as text, so open-ended quests must never go through addDays.
 */
export function lastClaimDay(windowEnd: string, claimGraceDays: number): string | null {
  return windowEnd >= OPEN_ENDED_WINDOW_END ? null : addDays(windowEnd, claimGraceDays);
}

/**
 * Last day a finished quest may still be reminded about, or null for never. A dated quest:
 * its last claim day. An open-ended one (a milestone) can be claimed forever, but is only
 * reminded about for the same grace after the day it was finished, so an unclaimed
 * milestone does not send a push every evening for ever. Without a completion day, never.
 */
export function lastReminderDay(windowEnd: string, completedOn: string | null, claimGraceDays: number): string | null {
  if (windowEnd < OPEN_ENDED_WINDOW_END) return addDays(windowEnd, claimGraceDays);
  return completedOn ? addDays(completedOn, claimGraceDays) : null;
}

export const REMINDER_WINDOWS: Record<ReminderSlot, { from: number; to: number }> = {
  morning: { from: 8, to: 11 },
  evening: { from: 18, to: 21 },
};

/** Waking hours for rivalry lead changes. Outside them the change waits for the morning. */
export const RIVALRY_HOURS = { from: 9, to: 21 };

export const SLOT_OF: Record<ReminderKind, ReminderSlot> = {
  coach_workout: 'morning',
  monthly_report: 'morning',
  weekly_recap: 'morning',
  claim_expiring: 'evening',
  almost_there: 'evening',
  puzzle_streak: 'evening',
  claim_waiting: 'evening',
  retest_due: 'evening',
  log_nudge: 'evening',
};

/** Evening priority: rewards about to be lost first, plain "XP waiting" next, a retest, then the plain "log something" nudge. */
const EVENING_ORDER: ReminderKind[] = ['claim_expiring', 'almost_there', 'puzzle_streak', 'claim_waiting', 'retest_due', 'log_nudge'];

/** The "log something" nudge only goes to athletes who opened the app within this many days; long-gone athletes are not pestered nightly. */
export const LOG_NUDGE_ACTIVE_DAYS = 14;

/** A retest reminder goes out at most once in this many days (R7). */
export const RETEST_EVERY_DAYS = 7;

/** A quest goal counts as "almost there" from this share of its target. */
export const ALMOST_THERE_SHARE = 0.5;
/** A puzzle streak worth protecting starts at this many days. */
export const PUZZLE_STREAK_MIN = 3;

export interface ReminderQuest {
  id: string;
  title: string;
  category: string;
  status: 'active' | 'completed';
  progress: number;
  target: number;
  windowEnd: string;
  xp: number;
}

export interface ReminderFacts {
  /** The athlete's local date and hour. */
  today: string;
  hour: number;
  /** Open quests: active or completed-but-unclaimed. */
  quests: ReminderQuest[];
  /** Days a completed quest stays claimable after its window closes. */
  claimGraceDays: number;
  puzzle: { current: number; doneToday: boolean };
  /** Monday only: last week's totals and this week's fresh weekly quests. */
  lastWeek?: { xp: number; sessions: number; newWeekly: number; guild?: { name: string; trained: number; members: number; streakKept: boolean } };
  /** The 1st of the month only: last month's (or, on 1 January, last year's) totals. */
  lastPeriod?: { period: string; sessions: number; activeDays: number };
  /** Workouts from the athlete's coach due today and not done yet. */
  coachToday?: { id: string; name: string; coach: string; count: number };
  /** The most overdue test the athlete has taken before, ready to retest (R7). `xp` is 0 when the XP cooldown has not passed. */
  retest?: { typeKey: string; name: string; days: number; xp: number };
  /** Local date of the last retest reminder, if any. */
  retestLastSent?: string | null;
  /** True when the athlete has not opened the app today and has logged nothing today (and was active recently). */
  quietToday?: boolean;
  /** Kinds already sent today (from the reminder log). */
  sentToday: ReadonlySet<string>;
}

export interface Reminder {
  kind: ReminderKind;
  title: string;
  body: string;
  data: Record<string, unknown>;
}

export interface ReminderWords {
  /** "quest" or "goal". */
  one: string;
  /** "quests" or "goals". */
  many: string;
}

export const localHour = (now: Date, utcOffsetMinutes: number): number => {
  const minutes = now.getUTCHours() * 60 + now.getUTCMinutes() + utcOffsetMinutes;
  return Math.floor((((minutes % 1440) + 1440) % 1440) / 60);
};

export const isMonday = (localDate: string): boolean => new Date(`${localDate}T12:00:00Z`).getUTCDay() === 1;

const inWindow = (hour: number, slot: ReminderSlot) => hour >= REMINDER_WINDOWS[slot].from && hour < REMINDER_WINDOWS[slot].to;
const slotUsed = (sent: ReadonlySet<string>, slot: ReminderSlot) => [...sent].some((k) => SLOT_OF[k as ReminderKind] === slot);
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/** The guild sentence of the Monday recap: what the group did together, never who did not. */
function guildLine(g: { name: string; trained: number; members: number; streakKept: boolean } | undefined): string {
  if (!g || g.members < 2 || g.trained === 0) return '';
  return g.streakKept ? ` ${g.name}: ${g.trained} of ${g.members} trained, streak kept.` : ` ${g.name}: ${g.trained} of ${g.members} trained.`;
}

/** Pick the one reminder to send now, or null. */
export function pickReminder(f: ReminderFacts, words: ReminderWords): Reminder | null {
  const candidates = new Map<ReminderKind, Reminder>();

  if (inWindow(f.hour, 'morning') && !slotUsed(f.sentToday, 'morning') && f.coachToday) {
    const { id, name, coach, count } = f.coachToday;
    candidates.set('coach_workout', {
      kind: 'coach_workout',
      title: 'Today from your coach',
      body: count === 1 ? `${coach} planned ${name} for today.` : `${coach} planned ${count} workouts for today, starting with ${name}.`,
      data: count === 1 ? { screen: 'coach-workout', id } : { screen: 'coaching' },
    });
  }

  if (inWindow(f.hour, 'morning') && !slotUsed(f.sentToday, 'morning') && f.today.endsWith('-01') && f.lastPeriod && f.lastPeriod.sessions > 0) {
    const { period, sessions, activeDays } = f.lastPeriod;
    const year = period.length === 4;
    candidates.set('monthly_report', {
      kind: 'monthly_report',
      title: year ? `Your ${period} in review` : 'Your month in review',
      body: `${plural(sessions, 'session', 'sessions')} on ${plural(activeDays, 'day', 'days')}. See your highlights${year ? ' of the year' : ''} and share them.`,
      data: { screen: 'report', period },
    });
  }

  if (inWindow(f.hour, 'morning') && !slotUsed(f.sentToday, 'morning') && isMonday(f.today) && f.lastWeek) {
    const { xp, sessions, newWeekly } = f.lastWeek;
    const ready = newWeekly > 0 ? `${plural(newWeekly, `new weekly ${words.one}`, `new weekly ${words.many}`)} ${newWeekly === 1 ? 'is' : 'are'} ready.` : 'A new week starts today.';
    candidates.set('weekly_recap', {
      kind: 'weekly_recap',
      title: 'Your week in review',
      body: (xp > 0 ? `Last week: ${xp} XP across ${plural(sessions, 'session', 'sessions')}. ${ready}` : `Fresh start. ${ready}`) + guildLine(f.lastWeek.guild),
      data: { screen: 'quests' },
    });
  }

  if (inWindow(f.hour, 'evening') && !slotUsed(f.sentToday, 'evening')) {
    const claimable = f.quests.filter((q) => q.status === 'completed');
    // The last claimable day is windowEnd + grace; warn on the day before and on that day.
    const expiring = claimable.filter((q) => {
      const last = lastClaimDay(q.windowEnd, f.claimGraceDays);
      return last !== null && last <= addDays(f.today, 1);
    });
    const waitingXp = claimable.reduce((sum, q) => sum + q.xp, 0);

    if (expiring.length > 0) {
      const xp = expiring.reduce((sum, q) => sum + q.xp, 0);
      candidates.set('claim_expiring', {
        kind: 'claim_expiring',
        title: `${xp} XP expires soon`,
        body: expiring.length === 1 ? `Claim "${expiring[0]!.title}" before it's gone.` : `Claim ${plural(expiring.length, `finished ${words.one}`, `finished ${words.many}`)} before they're gone.`,
        data: { screen: 'quests' },
      });
    }

    const near = f.quests
      .filter((q) => q.status === 'active' && q.target > 0 && q.progress / q.target >= ALMOST_THERE_SHARE && q.progress < q.target)
      // Only goals that close today (daily) or by tomorrow (weekly, monthly): a nudge with a deadline.
      .filter((q) => q.windowEnd <= addDays(f.today, q.category === 'daily' ? 0 : 1))
      .sort((a, b) => b.progress / b.target - a.progress / a.target);
    const best = near[0];
    if (best) {
      const left = best.target - best.progress;
      const when = best.windowEnd === f.today ? 'tonight' : 'tomorrow';
      candidates.set('almost_there', {
        kind: 'almost_there',
        title: 'Almost there',
        body: `${Math.round((best.progress / best.target) * 100)}% of "${best.title}" done, ${fmt(left)} to go. It ends ${when}, +${best.xp} XP.`,
        data: { screen: 'quests', questId: best.id },
      });
    }

    if (f.puzzle.current >= PUZZLE_STREAK_MIN && !f.puzzle.doneToday) {
      candidates.set('puzzle_streak', {
        kind: 'puzzle_streak',
        title: `Day ${f.puzzle.current + 1} is waiting`,
        body: `Keep your ${f.puzzle.current}-day puzzle streak going. Today's puzzle takes a couple of minutes.`,
        data: { screen: 'games' },
      });
    }

    if (waitingXp > 0) {
      candidates.set('claim_waiting', {
        kind: 'claim_waiting',
        title: `${waitingXp} XP waiting for you`,
        body: claimable.length === 1 ? `"${claimable[0]!.title}" is done. Claim your reward.` : `${plural(claimable.length, `finished ${words.one}`, `finished ${words.many}`)} ready to claim.`,
        data: { screen: 'quests' },
      });
    }
  }

  if (inWindow(f.hour, 'evening') && !slotUsed(f.sentToday, 'evening') && f.retest && !(f.retestLastSent && addDays(f.retestLastSent, RETEST_EVERY_DAYS) > f.today)) {
    const { typeKey, name, days, xp } = f.retest;
    const since = days >= 14 ? `It's been ${Math.floor(days / 7)} weeks.` : `It's been ${days} days.`;
    candidates.set('retest_due', {
      kind: 'retest_due',
      title: `${name} test ready`,
      body: xp > 0 ? `${since} Retest to see if you've moved and earn +${xp} XP.` : `${since} Retest to see if you've moved.`,
      data: { screen: 'test', typeKey },
    });
  }

  if (inWindow(f.hour, 'evening') && !slotUsed(f.sentToday, 'evening') && f.quietToday) {
    candidates.set('log_nudge', {
      kind: 'log_nudge',
      title: 'Nothing logged today',
      body: 'Did something today? Log it, even a short walk counts.',
      data: { screen: 'log' },
    });
  }

  for (const kind of ['coach_workout', 'monthly_report', 'weekly_recap', ...EVENING_ORDER] as ReminderKind[]) {
    const r = candidates.get(kind);
    if (r && !f.sentToday.has(kind)) return r;
  }
  return null;
}

/** Who to tell about a lead change: the athlete who just fell behind, or nobody. */
export function overtaken(previousLeader: string | null, scores: { a: { id: string; score: number }; b: { id: string; score: number } }): { leader: string | null; notify: string | null } {
  const { a, b } = scores;
  const leader = a.score === b.score ? null : a.score > b.score ? a.id : b.id;
  if (leader === null || leader === previousLeader) return { leader, notify: null };
  return { leader, notify: leader === a.id ? b.id : a.id };
}
