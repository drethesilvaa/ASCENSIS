/**
 * The 10-minute baseline's progress, kept on the device so the flow can be
 * left and resumed (R2). Results already sent stay sent; this only remembers
 * which steps are done, skipped or left for later. Pure: the store in
 * `stores/baseline.ts` saves it per account.
 */

export interface StepResult {
  score: number;
  xp: number;
}

export interface BaselineProgress {
  /** The tests, in order, chosen when the baseline started (standard or adaptive). */
  battery: string[];
  results: Record<string, StepResult>;
  skipped: string[];
  /** Steps the athlete will do another time, such as resting heart rate tomorrow morning. */
  later: string[];
  startedAt: string;
  /** Core attribute values when the baseline started, for the summary's "? → 46". */
  before?: Record<string, number | null>;
  /** Set once the summary has been seen. */
  finishedAt?: string | null;
}

export function startProgress(battery: readonly string[], now: string, before: Record<string, number | null> = {}): BaselineProgress {
  return { battery: [...battery], results: {}, skipped: [], later: [], startedAt: now, before, finishedAt: null };
}

const handled = (p: BaselineProgress, key: string) => key in p.results || p.skipped.includes(key) || p.later.includes(key);

/** Index of the step to show next, or -1 when every step is done, skipped or left for later. */
export function currentStep(p: BaselineProgress): number {
  return p.battery.findIndex((key) => !handled(p, key));
}

export function isComplete(p: BaselineProgress): boolean {
  return currentStep(p) === -1;
}

/** Worth offering "Resume": started, not finished, at least one step still open. */
export function canResume(p: BaselineProgress | null | undefined): p is BaselineProgress {
  return !!p && !p.finishedAt && !isComplete(p);
}

const without = (list: string[], key: string) => list.filter((k) => k !== key);

export function recordStep(p: BaselineProgress, key: string, result: StepResult): BaselineProgress {
  return { ...p, results: { ...p.results, [key]: result }, skipped: without(p.skipped, key), later: without(p.later, key) };
}

export function skipStep(p: BaselineProgress, key: string): BaselineProgress {
  return { ...p, skipped: [...without(p.skipped, key), key], later: without(p.later, key) };
}

export function laterStep(p: BaselineProgress, key: string): BaselineProgress {
  return { ...p, later: [...without(p.later, key), key], skipped: without(p.skipped, key) };
}

/** Steps skipped or left for later go back into the queue, in battery order. */
export function reopenOpenSteps(p: BaselineProgress): BaselineProgress {
  return { ...p, skipped: [], later: [], finishedAt: null };
}

export function totals(p: BaselineProgress): { done: number; xp: number } {
  const results = Object.values(p.results);
  return { done: results.length, xp: results.reduce((sum, r) => sum + r.xp, 0) };
}

// ───────────────────────── Home card ─────────────────────────

/** "Not now" on the Home baseline card: hidden for 3 days; dismissed twice, hidden for good. */
export interface CardDismissal {
  count: number;
  until: string | null;
}

export const NOT_NOW_DAYS = 3;
export const DISMISSALS_FOR_GOOD = 2;

export function dismissCard(d: CardDismissal | null | undefined, now: Date): CardDismissal {
  return { count: (d?.count ?? 0) + 1, until: new Date(now.getTime() + NOT_NOW_DAYS * 86_400_000).toISOString() };
}

export function cardHidden(d: CardDismissal | null | undefined, now: Date): boolean {
  if (!d) return false;
  if (d.count >= DISMISSALS_FOR_GOOD) return true;
  return !!d.until && Date.parse(d.until) > now.getTime();
}

/** Days since an ISO instant, in whole days (0 on the same day). */
export function daysSince(iso: string | null | undefined, now: Date): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : Math.floor((now.getTime() - t) / 86_400_000);
}
