import * as Sentry from '@sentry/react-native';
import Constants from 'expo-constants';
import PostHog from 'posthog-react-native';
import type { ComponentType } from 'react';
import { Platform } from 'react-native';
import { getSecret, setSecret } from '@/api/storage';
import { mentionsCycle, scrubCycleEvent } from '@/lib/cyclePrivacy';

/**
 * Crash reporting (Sentry) and product analytics (PostHog).
 *
 * Both are switched off unless their key is set in the EAS environment:
 *   EXPO_PUBLIC_SENTRY_DSN     Sentry project DSN
 *   EXPO_PUBLIC_POSTHOG_KEY    PostHog project API key
 *   EXPO_PUBLIC_POSTHOG_HOST   optional, defaults to PostHog's EU cloud
 *
 * Privacy rules (Ascensis handles health data):
 *  - Never send health values, notes, photos, names or emails. Events carry
 *    what happened ("activity_logged") and coarse context (category), never data.
 *  - Sentry is on for everyone (crash reports are needed to keep the app working),
 *    without personal data: no IP, no request bodies, only the internal account id.
 *  - PostHog is opt-in. Nothing is sent until the athlete turns on
 *    "Share usage analytics" (first-run sheet or Settings › Privacy).
 *    Events from before the athlete has answered (e.g. signed_up, which comes
 *    before the first-run sheet) wait in memory and are sent only on a yes.
 *  - Country and city come from PostHog's GeoIP lookup at ingestion. Turn on
 *    "Discard client IP data" in the PostHog project settings so the IP itself
 *    is never stored; the coarse location is kept.
 */

const SENTRY_DSN = process.env.EXPO_PUBLIC_SENTRY_DSN;
const POSTHOG_KEY = process.env.EXPO_PUBLIC_POSTHOG_KEY;
const POSTHOG_HOST = process.env.EXPO_PUBLIC_POSTHOG_HOST || 'https://eu.i.posthog.com';
const ANALYTICS_KEY = 'ascensis.analytics-consent.v1';

const edition = (Constants.expoConfig?.extra as { edition?: string } | undefined)?.edition ?? 'fantasy';
const enabled = Platform.OS !== 'web' && !__DEV__;

// ───────────────────────── Sentry ─────────────────────────

export const sentryEnabled = enabled && !!SENTRY_DSN;

if (sentryEnabled) {
  Sentry.init({
    dsn: SENTRY_DSN,
    environment: edition,
    // Templated route names only (e.g. /activities/[id]); concrete paths and params stay on the device.
    sendDefaultPii: false,
    // Sentry is only on in release builds, so this is the production rate: 10% of navigations and requests.
    tracesSampleRate: 0.1,
    integrations: [Sentry.expoRouterIntegration({ enableTimeToInitialDisplay: true })],
    enableNativeFramesTracking: true,
    enableLogs: true,
    beforeSend(event) {
      // Request bodies and cookies can hold health data or tokens: never send them.
      if (event.request) {
        delete event.request.data;
        delete event.request.cookies;
        delete event.request.headers;
      }
      if (event.user) event.user = { id: event.user.id };
      return scrubCycleEvent(event);
    },
    beforeSendTransaction(event) {
      // Cycle tracking is health data: no trace of its screens, and no span that names its API (dates are in the URL).
      if (mentionsCycle(event.transaction)) return null;
      if (event.spans) event.spans = event.spans.filter((span) => !mentionsCycle(span.description) && !mentionsCycle(span.data?.url) && !mentionsCycle(span.data?.['http.url']));
      return event;
    },
    beforeBreadcrumb(crumb) {
      // Cycle tracking is health data: not even a visit to its screen or a call to its API is recorded.
      if (mentionsCycle(crumb.data?.url) || mentionsCycle(crumb.data?.to) || mentionsCycle(crumb.data?.from) || mentionsCycle(crumb.message)) return null;
      // Keep the route of API calls, drop query strings (they can carry dates and ids).
      if ((crumb.category === 'fetch' || crumb.category === 'xhr') && typeof crumb.data?.url === 'string') {
        crumb.data = { ...crumb.data, url: crumb.data.url.split('?')[0] };
      }
      return crumb;
    },
  });
  Sentry.setTag('edition', edition);
}

/** Wrap the root component: catches render crashes and adds navigation breadcrumbs. */
export function withMonitoring<C extends ComponentType<Record<string, unknown>>>(component: C): C {
  return sentryEnabled ? (Sentry.wrap(component) as unknown as C) : component;
}

/** Report an error that was handled but should not have happened. */
export function reportError(error: unknown, context?: Record<string, string>) {
  if (sentryEnabled) Sentry.captureException(error, context ? { tags: context } : undefined);
}

// ───────────────────────── PostHog ─────────────────────────

export const analyticsAvailable = enabled && !!POSTHOG_KEY;

export const posthog: PostHog | null = analyticsAvailable
  ? new PostHog(POSTHOG_KEY!, {
      host: POSTHOG_HOST,
      // Opt-in: nothing is captured until consent is given.
      defaultOptIn: false,
      captureAppLifecycleEvents: true,
      personProfiles: 'identified_only',
      enableSessionReplay: false,
      // Needed for country/city. The IP is dropped by the project's "Discard client IP data" setting.
      disableGeoip: false,
    })
  : null;

if (posthog) posthog.register({ edition });

/** The athlete's analytics choice on this device: true, false, or null when never asked. */
export async function analyticsConsent(): Promise<boolean | null> {
  const value = await getSecret(ANALYTICS_KEY).catch(() => null);
  return value === null ? null : value === 'yes';
}

/** null until the stored choice is read or the athlete answers; events wait meanwhile. */
let consent: boolean | null = null;
let pending: { event: string; properties?: Props }[] = [];
let currentUserId: string | null = null;

async function applyConsent(allowed: boolean) {
  consent = allowed;
  if (!posthog) return;
  if (allowed) {
    await posthog.optIn();
    // identify() calls made while opted out were dropped: link the account now.
    if (currentUserId) posthog.identify(currentUserId);
    for (const e of pending) posthog.capture(e.event, e.properties);
  } else {
    await posthog.optOut();
    posthog.reset();
  }
  pending = [];
}

/** At launch: re-apply the stored choice (PostHog's own state does not survive a reinstall). */
export async function restoreAnalyticsConsent(): Promise<void> {
  if (!posthog) return;
  const stored = await analyticsConsent();
  if (stored !== null) await applyConsent(stored);
}

export async function setAnalyticsConsent(allowed: boolean): Promise<void> {
  await setSecret(ANALYTICS_KEY, allowed ? 'yes' : 'no').catch(() => undefined);
  await applyConsent(allowed);
}

/** Events Ascensis records. Properties must never contain health values or free text. */
type AnalyticsEvent =
  // Disciplines overview (decides which paths earn a dedicated hub)
  | 'disciplines_viewed'
  | 'discipline_card_opened'
  | 'discipline_progression_opened'
  | 'discipline_detail_viewed'
  // Account and setup
  | 'signed_up'
  | 'signed_in'
  | 'signed_out'
  | 'character_created'
  | 'permissions_prompt_answered'
  | 'health_connected'
  | 'health_checked'
  | 'troubleshoot_health_checked'
  | 'troubleshoot_details_copied'
  | 'import_completed'
  // Training
  | 'activity_logged'
  | 'activity_edited'
  | 'event_photo_added'
  | 'activity_shared'
  // Sticker book (docs/plan/sticker-packs.md): opened from the profile card or the pinned sticker; a sticker pinned or unpinned
  | 'sticker_book_opened'
  | 'sticker_pinned'
  | 'sticker_unpinned'
  | 'template_created'
  | 'assessment_recorded'
  // Assessment funnel: a prompt was shown or tapped, a test opened, left without a result (see lib/assessmentLinks)
  | 'assessment_prompt_seen'
  | 'assessment_prompt_tapped'
  | 'assessment_opened'
  | 'assessment_abandoned'
  | 'assessment_started'
  | 'assessment_retested'
  | 'assessment_coach_verified'
  // The 10-minute baseline flow (app/(app)/assessments/baseline.tsx)
  | 'baseline_started'
  | 'baseline_step'
  | 'baseline_completed'
  // The app opened from a retest reminder push (R7)
  | 'retest_reminder_opened'
  // A test result shared as an image (R9)
  | 'assessment_shared'
  | 'trophy_shared'
  | 'rivalry_shared'
  // A test duel: the duel screen opened from a test, a duel sent (R9)
  | 'test_duel_opened'
  | 'test_duel_sent'
  | 'milestone_added'
  | 'review_requested'
  | 'progression_paused'
  // Game
  | 'quest_claimed'
  | 'game_played'
  | 'class_chosen'
  | 'character_evolved'
  | 'level_up'
  | 'rank_up'
  | 'achievement_unlocked'
  | 'class_unlocked'
  | 'personal_record'
  /** The store's rate-the-app sheet was requested (the store decides whether it shows). */
  | 'store_review_prompted'
  // Social
  | 'challenge_created'
  | 'challenge_joined'
  | 'challenge_left'
  | 'friend_request_sent'
  | 'friend_request_answered'
  | 'rivalry_started'
  | 'rivalry_answered'
  | 'guild_created'
  | 'guild_joined'
  | 'guild_left'
  | 'guild_disbanded'
  | 'organisation_created'
  | 'organisation_invite_answered'
  | 'club_joined'
  | 'club_shared'
  | 'text_shared'
  | 'club_posted'
  | 'club_leaderboard_set'
  | 'coach_invited'
  | 'coach_consent_given'
  | 'user_reported'
  | 'user_blocked';

type Props = Record<string, string | number | boolean>;

export function track(event: AnalyticsEvent, properties?: Props) {
  if (!posthog || consent === false) return;
  if (consent === null) { if (pending.length < 50) pending.push({ event, properties }); return; }
  posthog.capture(event, properties);
}

/** "/activities/3f2a…" → "/activities/[id]" so screens group together and ids never leave the device. */
export function trackScreen(pathname: string) {
  if (!posthog || mentionsCycle(pathname)) return;
  const name = pathname.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '[id]').replace(/\/\d+(?=\/|$)/g, '/[n]') || '/';
  posthog.screen(name);
}

/** Link reports to the account (internal id only), or clear the link on sign-out. */
export function identify(userId: string | null) {
  if (sentryEnabled) Sentry.setUser(userId ? { id: userId } : null);
  currentUserId = userId;
  if (!posthog || consent !== true) return;
  if (userId) posthog.identify(userId);
  else posthog.reset();
}

const str = (v: unknown) => (typeof v === 'string' ? v : undefined);
const pick = (body: unknown, key: string) => str((body as Record<string, unknown> | undefined)?.[key]);
const flag = (body: unknown, key: string) => { const v = (body as Record<string, unknown> | undefined)?.[key]; return typeof v === 'boolean' ? v : undefined; };
/** Only defined values, so an event never carries a missing or non-string field. */
const props = (entries: Record<string, string | number | boolean | undefined>): Props | undefined => {
  const out = Object.fromEntries(Object.entries(entries).filter(([, v]) => v !== undefined)) as Props;
  return Object.keys(out).length ? out : undefined;
};

/**
 * Successful API writes that map to an analytics event. The path decides the
 * event; properties are limited to enum-like fields (category, scope, kind…),
 * never values, names or free text.
 */
const WRITES: { method: string; path: RegExp; event: AnalyticsEvent; props?: (body: unknown, match: RegExpMatchArray) => Props | undefined }[] = [
  { method: 'POST', path: /^\/activities$/, event: 'activity_logged', props: (b) => props({ category: pick(b, 'category') }) },
  { method: 'POST', path: /^\/activities\/batch$/, event: 'activity_logged', props: () => ({ batch: true }) },
  { method: 'PATCH', path: /^\/activities\/[^/]+$/, event: 'activity_edited' },
  { method: 'POST', path: /^\/activities\/[^/]+\/photos$/, event: 'event_photo_added' },
  { method: 'POST', path: /^\/activities\/templates$/, event: 'template_created' },
  { method: 'POST', path: /^\/assessments$/, event: 'assessment_recorded', props: (b) => props({ typeKey: pick(b, 'typeKey'), source: pick(b, 'source'), from: pick(b, 'from'), firstTime: flag(b, 'firstTime'), inBaseline: flag(b, 'inBaseline') }) },
  { method: 'POST', path: /^\/milestones$/, event: 'milestone_added', props: (b) => props({ kind: pick(b, 'kind'), discipline: pick(b, 'disciplineKey') }) },
  { method: 'POST', path: /^\/me\/reviews$/, event: 'review_requested' },
  { method: 'POST', path: /^\/progression\/pause$/, event: 'progression_paused' },
  { method: 'POST', path: /^\/quests\/[^/]+\/claim$/, event: 'quest_claimed' },
  { method: 'POST', path: /^\/games\/([^/]+)\/solves$/, event: 'game_played', props: (b, m) => props({ game: m[1], level: pick(b, 'level') }) },
  { method: 'POST', path: /^\/character\/class$/, event: 'class_chosen', props: (b) => props({ classKey: pick(b, 'classKey') }) },
  { method: 'POST', path: /^\/character\/evolve$/, event: 'character_evolved', props: (b) => props({ raceKey: pick(b, 'raceKey') }) },
  { method: 'POST', path: /^\/challenges$/, event: 'challenge_created', props: (b) => props({ scope: pick(b, 'scope') }) },
  { method: 'POST', path: /^\/challenges\/[^/]+\/join$/, event: 'challenge_joined' },
  { method: 'POST', path: /^\/challenges\/[^/]+\/leave$/, event: 'challenge_left' },
  { method: 'POST', path: /^\/friends\/requests$/, event: 'friend_request_sent' },
  { method: 'POST', path: /^\/friends\/requests\/[^/]+\/([a-z]+)$/, event: 'friend_request_answered', props: (_, m) => props({ decision: m[1] }) },
  { method: 'POST', path: /^\/rivalries$/, event: 'rivalry_started' },
  { method: 'POST', path: /^\/rivalries\/[^/]+\/([a-z]+)$/, event: 'rivalry_answered', props: (_, m) => props({ action: m[1] }) },
  { method: 'POST', path: /^\/guilds$/, event: 'guild_created' },
  { method: 'POST', path: /^\/guilds\/[^/]+\/join$/, event: 'guild_joined' },
  { method: 'POST', path: /^\/guilds\/[^/]+\/leave$/, event: 'guild_left' },
  { method: 'DELETE', path: /^\/guilds\/[^/]+$/, event: 'guild_disbanded' },
  { method: 'POST', path: /^\/organisations$/, event: 'organisation_created' },
  { method: 'POST', path: /^\/organisations\/invitations\/[^/]+\/(accept|decline)$/, event: 'organisation_invite_answered', props: (_, m) => props({ decision: m[1] }) },
  { method: 'POST', path: /^\/organisations\/join$/, event: 'club_joined' },
  { method: 'POST', path: /^\/organisations\/[^/]+\/posts$/, event: 'club_posted' },
  { method: 'PUT', path: /^\/organisations\/[^/]+\/leaderboard$/, event: 'club_leaderboard_set' },
  { method: 'POST', path: /^\/coach\/attestations\/invite$/, event: 'coach_invited' },
  { method: 'POST', path: /^\/coach\/consent$/, event: 'coach_consent_given' },
  { method: 'POST', path: /^\/safety\/report$/, event: 'user_reported', props: (b) => props({ category: pick(b, 'category') }) },
  { method: 'POST', path: /^\/safety\/block$/, event: 'user_blocked' },
];

/** Map a successful API write to an analytics event. Only the kind of write is sent, never its body. */
export function trackWrite(method: string | undefined, path: string, body?: unknown) {
  if (!posthog || !method || mentionsCycle(path)) return;
  for (const w of WRITES) {
    if (w.method !== method) continue;
    const match = path.match(w.path);
    if (match) return track(w.event, w.props?.(body, match));
  }
}

/** Progression moments returned by the server (level-ups, ranks…). Only ids and numbers, never titles or lore. */
export function trackProgressEvents(events: { type: string; payload: Record<string, unknown> }[]) {
  if (!posthog) return;
  for (const e of events) {
    const p = e.payload ?? {};
    if (e.type === 'level_up') track('level_up', props({ level: typeof p.to === 'number' ? p.to : undefined }));
    else if (e.type === 'rank_up') track('rank_up', props({ rank: str(p.to) }));
    else if (e.type === 'achievement_unlocked') track('achievement_unlocked', props({ achievement: str(p.key) }));
    else if (e.type === 'class_unlocked') track('class_unlocked', props({ classKey: str(p.classKey) }));
    else if (e.type === 'personal_record') track('personal_record');
  }
}
