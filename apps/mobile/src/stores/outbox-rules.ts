/**
 * Pure rules for the offline outbox (A13), kept free of React Native imports
 * so they can be unit-tested.
 */
export type OutboxKind = 'log' | 'edit' | 'delete' | 'claim' | 'game';

export interface OutboxItem {
  localId: string;
  kind?: OutboxKind;
  path?: string;
  rejection?: string;
}

/** Items left after queuing `op`: a later edit replaces an earlier queued edit of the same record; a delete replaces its queued edits; a repeat claim replaces the first. */
export function queueAfter<T extends OutboxItem>(items: readonly T[], op: { kind: OutboxKind; path: string }): T[] {
  return items.filter((i) => !(i.path === op.path && !i.rejection && (i.kind === 'edit' || (op.kind === 'claim' && i.kind === 'claim'))));
}

/** Statuses that say "not now" rather than "no". */
const TRANSIENT = new Set([429, 502, 503, 504]);

/** What a failed send means: keep it (offline), drop it (it already happened), or show it as refused. */
export function failureOutcome(item: Pick<OutboxItem, 'kind'>, error: { isNetwork: boolean; status: number; code?: string }): 'keep' | 'done' | 'reject' {
  if (error.isNetwork) return 'keep';
  // The server is briefly unreachable (a deploy, maintenance, a proxy timeout) or asked to slow down: try again later.
  // A plain 500 is a real error and is still shown, so a request the server cannot handle is not retried forever.
  if (TRANSIENT.has(error.status)) return 'keep';
  if (error.code === 'duplicate_activity') return 'done';
  // A game result sent twice (the first reply was lost) is already credited.
  if (item.kind === 'game' && error.status === 409) return 'done';
  if (item.kind === 'delete' && error.status === 404) return 'done';
  return 'reject';
}
