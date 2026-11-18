import * as Sentry from '@sentry/react-native';
import Constants from 'expo-constants';
import PostHog from 'posthog-react-native';
import type { ComponentType } from 'react';
import { Platform } from 'react-native';
import { getSecret, setSecret } from '@/api/storage';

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
 *    "Share usage analytics" (first-run prompt or Settings › Privacy).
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
      return event;
    },
    beforeBreadcrumb(crumb) {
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
      disableGeoip: true,
    })
  : null;

if (posthog) posthog.register({ edition });

/** The athlete's analytics choice on this device: true, false, or null when never asked. */
export async function analyticsConsent(): Promise<boolean | null> {
  const value = await getSecret(ANALYTICS_KEY).catch(() => null);
  return value === null ? null : value === 'yes';
}

export async function setAnalyticsConsent(allowed: boolean): Promise<void> {
  await setSecret(ANALYTICS_KEY, allowed ? 'yes' : 'no').catch(() => undefined);
  if (!posthog) return;
  if (allowed) await posthog.optIn();
  else {
    await posthog.optOut();
    posthog.reset();
  }
}

/** Events Ascensis records. Properties must never contain health values or free text. */
type AnalyticsEvent =
  | 'signed_up'
  | 'signed_in'
  | 'signed_out'
  | 'permissions_prompt_answered'
  | 'health_connected'
  | 'activity_logged'
  | 'event_photo_added'
  | 'quest_claimed';

export function track(event: AnalyticsEvent, properties?: Record<string, string | number | boolean>) {
  posthog?.capture(event, properties);
}

/** "/activities/3f2a…" → "/activities/[id]" so screens group together and ids never leave the device. */
export function trackScreen(pathname: string) {
  if (!posthog) return;
  const name = pathname.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '[id]').replace(/\/\d+(?=\/|$)/g, '/[n]') || '/';
  posthog.screen(name);
}

/** Link reports to the account (internal id only), or clear the link on sign-out. */
export function identify(userId: string | null) {
  if (sentryEnabled) Sentry.setUser(userId ? { id: userId } : null);
  if (!posthog) return;
  if (userId) posthog.identify(userId);
  else posthog.reset();
}

/** Map a successful API write to an analytics event. Only the kind of write is sent, never its body. */
export function trackWrite(method: string | undefined, path: string, body?: unknown) {
  if (!posthog || method !== 'POST') return;
  if (path === '/activities') {
    const category = (body as { category?: unknown } | undefined)?.category;
    track('activity_logged', typeof category === 'string' ? { category } : undefined);
  } else if (/^\/activities\/[^/]+\/photos$/.test(path)) track('event_photo_added');
  else if (/^\/quests\/[^/]+\/claim$/.test(path)) track('quest_claimed');
}
