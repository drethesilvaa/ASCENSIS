/**
 * Cycle tracking is health data (docs/plan/cycle-tracking.md): these keep it out of crash
 * reports, analytics and the on-device offline copy. Pure, so they are unit-tested.
 */

/** True for a URL, route or message about cycle tracking: never sent to Sentry or analytics. */
export function mentionsCycle(value: unknown): boolean {
  return typeof value === 'string' && /(^|\/)cycle(\/|\?|$)/.test(value);
}

type ScrubbableEvent = {
  transaction?: string;
  tags?: Record<string, unknown>;
  request?: { url?: string };
  contexts?: Record<string, unknown>;
  breadcrumbs?: unknown[];
  exception?: { values?: { type?: string; value?: string }[] };
};

/**
 * An error raised on a cycle screen or while calling a cycle route keeps only its
 * type: no route, no tags, no breadcrumbs, no message (it could quote a stored value),
 * so a crash report never says the athlete uses cycle tracking. Same rule as the API.
 */
export function scrubCycleEvent<E extends ScrubbableEvent>(event: E): E {
  const tagged = Object.values(event.tags ?? {}).some(mentionsCycle);
  const inContext = /(^|\/)cycle(\/|\?|$|")/.test(JSON.stringify(event.contexts ?? {}));
  if (!mentionsCycle(event.transaction) && !mentionsCycle(event.request?.url) && !tagged && !inContext) return event;
  event.transaction = 'app';
  if (event.tags) event.tags = Object.fromEntries(Object.entries(event.tags).filter(([, v]) => !mentionsCycle(v)));
  if (event.request) delete event.request.url;
  delete event.contexts;
  event.breadcrumbs = [];
  for (const value of event.exception?.values ?? []) value.value = value.type ?? 'Error';
  return event;
}

/**
 * A gentle quest on the board means a cycle check-in today ("Gentle movement" on a symptom day),
 * so it is never written to the device with the rest of the quests. Offline it is simply absent.
 */
export function withoutCycleData(key: unknown, data: unknown): unknown {
  if (key === 'quests' && data && typeof data === 'object' && 'gentle' in data) {
    const { gentle: _gentle, ...rest } = data as Record<string, unknown>;
    return rest;
  }
  return data;
}
