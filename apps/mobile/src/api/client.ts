import * as Application from 'expo-application';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { getLocale } from '@/lib/i18n';
import { deleteSecret, getSecret, setSecret } from './storage';

/**
 * The API this build talks to, chosen per edition in app.config.ts.
 * `{host}` is replaced by the address of the computer running the dev
 * server, so a phone on the same Wi-Fi reaches a local API without
 * hard-coding an IP: `http://{host}:3334/api/v1`.
 */
function resolveApiUrl(): string {
  const configured = (Constants.expoConfig?.extra as { apiUrl?: string } | undefined)?.apiUrl ?? process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3333/api/v1';
  const host = Constants.expoConfig?.hostUri?.split(':')[0] ?? 'localhost';
  return configured.replace('{host}', host).replace(/\/$/, '');
}

export const API_URL = resolveApiUrl();

/** Sent on every request so the API knows which platform and build each athlete uses. */
const APP_VERSION = Application.nativeApplicationVersion ?? Constants.expoConfig?.version ?? 'unknown';

const ACCESS_KEY = 'ascensis.access';
const REFRESH_KEY = 'ascensis.refresh';

export interface ApiIssue {
  code?: string;
  severity?: 'error' | 'warning';
  field?: string;
  message: string;
}

/** An error response from the API, or a failure to reach it. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly issues: ApiIssue[] = [],
    readonly code?: string,
    readonly body?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  /** True when the request never reached the server. */
  get isNetwork(): boolean {
    return this.status === 0;
  }

  issueFor(field: string): string | undefined {
    return this.issues.find((i) => i.field === field)?.message;
  }
}

let accessToken: string | null = null;
let refreshToken: string | null = null;
let refreshing: Promise<boolean> | null = null;
let onSessionLost: (() => void) | null = null;

export function setSessionLostHandler(handler: () => void): void {
  onSessionLost = handler;
}

export async function loadTokens(): Promise<boolean> {
  [accessToken, refreshToken] = await Promise.all([getSecret(ACCESS_KEY), getSecret(REFRESH_KEY)]);
  return !!refreshToken;
}

export async function saveTokens(tokens: { accessToken: string; refreshToken: string }): Promise<void> {
  accessToken = tokens.accessToken;
  refreshToken = tokens.refreshToken;
  await Promise.all([setSecret(ACCESS_KEY, tokens.accessToken), setSecret(REFRESH_KEY, tokens.refreshToken)]);
}

export async function clearTokens(): Promise<void> {
  accessToken = null;
  refreshToken = null;
  await Promise.all([deleteSecret(ACCESS_KEY), deleteSecret(REFRESH_KEY)]);
}

export const currentRefreshToken = (): string | null => refreshToken;

async function parse(response: Response): Promise<unknown> {
  if (response.status === 204) return null;
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    // A failed request that is not JSON came from something in front of the API (a proxy,
    // a host's "service suspended" page), not from the API: never show that body to people.
    return response.ok ? { message: text } : null;
  }
}

async function raw(path: string, init: RequestInit, token: string | null): Promise<Response> {
  try {
    return await fetch(`${API_URL}${path}`, {
      ...init,
      headers: {
        accept: 'application/json',
        // Error messages and server-built text come back in the app's language.
        'accept-language': getLocale() === 'pt' ? 'pt-PT' : 'en',
        'x-app-platform': Platform.OS,
        'x-app-version': APP_VERSION,
        ...(init.body ? { 'content-type': 'application/json' } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...init.headers,
      },
    });
  } catch {
    throw new ApiError('You appear to be offline, or the Ascensis server cannot be reached.', 0);
  }
}

/** Exchange the refresh token for a new pair. Single-flight: concurrent 401s share one refresh. */
async function refresh(): Promise<boolean> {
  if (!refreshToken) return false;
  refreshing ??= (async () => {
    try {
      const response = await raw('/auth/refresh', { method: 'POST', body: JSON.stringify({ refreshToken }) }, null);
      if (!response.ok) return false;
      await saveTokens((await response.json()) as { accessToken: string; refreshToken: string });
      return true;
    } catch (error) {
      // A network failure is not a lost session: keep the tokens and let the caller surface "offline".
      if (error instanceof ApiError && error.isNetwork) throw error;
      return false;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

/**
 * Get a fresh access token now. Used right after the email is verified, so the
 * new token no longer carries the "unverified" flag. False when the session is gone.
 */
export const refreshTokens = async (): Promise<boolean> => {
  // A refresh already in flight (the app coming back to the foreground) may have started before
  // the email was verified, and would hand back a token still marked unverified: wait it out, then ask again.
  if (refreshing) await refreshing.catch(() => false);
  return refresh();
};

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined | null>;
  /** Skip the Authorization header (sign-in, registration). */
  anonymous?: boolean;
}

export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const query = options.query
    ? '?' +
      Object.entries(options.query)
        .filter(([, v]) => v !== undefined && v !== null && v !== '')
        .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
        .join('&')
    : '';
  const init: RequestInit = { method: options.method ?? 'GET', body: options.body === undefined ? undefined : JSON.stringify(options.body) };

  let response = await raw(path + query, init, options.anonymous ? null : accessToken);
  if (response.status === 401 && !options.anonymous) {
    if (await refresh()) {
      response = await raw(path + query, init, accessToken);
    } else {
      await clearTokens();
      onSessionLost?.();
    }
  }

  let data = (await parse(response)) as Record<string, unknown> | null;
  // The email may have been verified elsewhere (the link opens in a browser too): one refresh picks that up.
  if (response.status === 403 && data?.code === 'EMAIL_NOT_VERIFIED' && !options.anonymous && (await refresh())) {
    response = await raw(path + query, init, accessToken);
    data = (await parse(response)) as Record<string, unknown> | null;
  }
  if (!response.ok) {
    throw new ApiError(
      typeof data?.message === 'string'
        ? data.message
        : response.status >= 500
          ? 'The Ascensis server is unavailable right now. Try again in a few minutes.'
          : 'Something went wrong. Try again.',
      response.status,
      Array.isArray(data?.issues) ? (data.issues as ApiIssue[]) : [],
      typeof data?.code === 'string' ? data.code : undefined,
      data ?? undefined,
    );
  }
  return data as T;
}

export const errorMessage = (error: unknown): string =>
  error instanceof ApiError ? error.message : error instanceof Error ? error.message : 'Something went wrong. Try again.';
