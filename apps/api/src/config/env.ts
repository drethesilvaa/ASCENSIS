import { z } from 'zod';

const bool = (fallback: boolean) =>
  z
    .string()
    .optional()
    .transform((v) => (v === undefined || v === '' ? fallback : ['true', '1', 'yes'].includes(v.toLowerCase())));

const optional = z.preprocess((v) => (v === '' ? undefined : v), z.string().optional());
const appVersion = z.preprocess((v) => (v === '' ? undefined : v), z.string().regex(/^\d+(\.\d+){0,2}$/, 'App versions look like 1.4.2').optional());

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    /** Which product this deployment serves. Each edition has its own deployment and database. */
    EDITION: z.enum(['fantasy', 'reality']).default('fantasy'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3333),
    CORS_ORIGINS: z.string().default('*'),
    // Proxies in front of the API (Render's load balancer is one), so rate limits see each person's IP.
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(1),
    DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
    /** Connections this API instance may hold. Keep (instances × this) well under Postgres' max_connections (100 by default). */
    DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
    JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
    JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET must be at least 32 characters'),
    /** Shared between the Fantasy and Reality deployments; never reuse a login secret. */
    EDITION_TRANSFER_SECRET: optional,
    JWT_ACCESS_TTL: z.string().default('15m'),
    JWT_REFRESH_TTL: z.string().default('30d'),
    RESEND_API_KEY: optional,
    MAIL_FROM: z.string().default('Ascensis <no-reply@ascensis-mail.svidadev.com>'),
    /**
     * Public https address of this API (without /api/v1). Email links point here: every
     * mail client keeps https links, while app-scheme links (ascensis://) are stripped.
     * Falls back to Render's RENDER_EXTERNAL_URL.
     */
    PUBLIC_API_URL: z.string().url().default('http://localhost:3333'),
    /** App URL scheme the link pages open. Defaults to the edition's: ascensis / ascensisreality. */
    APP_SCHEME: z.preprocess((v) => (v === '' ? undefined : v), z.string().regex(/^[a-z][a-z0-9+.-]*$/, 'APP_SCHEME must be a bare scheme such as "ascensis"').optional()),
    /**
     * Store listing for creator links (/api/v1/r/:code). APP_STORE_ID is the numeric Apple ID from
     * App Store Connect; APP_STORE_PROVIDER_TOKEN is the "pt" value from App Analytics → campaign links,
     * which makes App Store Connect report downloads and proceeds per creator. Until APP_STORE_ID is set,
     * iPhone visitors see a page instead of the App Store.
     */
    APP_STORE_ID: z.preprocess((v) => (v === '' ? undefined : v), z.string().regex(/^\d+$/, 'APP_STORE_ID is the numeric Apple ID').optional()),
    APP_STORE_PROVIDER_TOKEN: optional,
    /** The data controller named in the privacy policy (person or company that publishes the app). */
    LEGAL_NAME: optional,
    /** Shown on the public account deletion page for people who can no longer sign in. */
    SUPPORT_EMAIL: z.preprocess((v) => (v === '' ? undefined : v), z.email().optional()),
    ANDROID_PACKAGE: z.string().default('com.ascensis.reality'),
    /**
     * Store update prompt (GET /api/v1/app/version). LATEST is the newest version live in that store:
     * older builds see a dismissible "update available" card. MIN is the oldest build still supported:
     * older builds are blocked until updated. Unset means no prompt. Bump LATEST only once the build is
     * live in that store, since Apple review and staged rollouts make the two stores go live at different times.
     */
    APP_LATEST_VERSION_IOS: appVersion,
    APP_LATEST_VERSION_ANDROID: appVersion,
    APP_MIN_VERSION_IOS: appVersion,
    APP_MIN_VERSION_ANDROID: appVersion,
    /**
     * Where the update button goes, instead of the store listing. For TestFlight testers use
     * "itms-beta://" (opens the TestFlight app); Play closed testers update from the normal listing.
     */
    APP_IOS_UPDATE_URL: optional,
    APP_ANDROID_UPDATE_URL: optional,
    /** Lets tools/release-mobile.mjs record uploaded builds (POST /app/releases). Unset turns that off. */
    RELEASE_TOKEN: z.preprocess((v) => (v === '' ? undefined : v), z.string().min(32, 'RELEASE_TOKEN must be at least 32 characters').optional()),
    PUSH_ENABLED: bool(false),
    /**
     * The cycle-gap health note (docs/plan/cycle-tracking.md, phase 6). Off until its wording
     * has been reviewed and signed off; turning it on needs no app build.
     */
    CYCLE_GAP_NOTE_ENABLED: bool(false),
    EXPO_ACCESS_TOKEN: optional,
    PUSH_DAILY_LIMIT: z.coerce.number().int().min(0).max(50).default(4),
    /** External OAuth imports stay off until provider credentials and callback URLs exist. */
    EXTERNAL_IMPORTS_ENABLED: bool(false),
    STRAVA_CLIENT_ID: optional,
    STRAVA_CLIENT_SECRET: optional,
    STRAVA_REDIRECT_URI: optional,
    GARMIN_CLIENT_ID: optional,
    GARMIN_CLIENT_SECRET: optional,
    GARMIN_REDIRECT_URI: optional,
    /**
     * When off (the default), paid features (challenges, coach) are open to everyone, for
     * internal testing. Turn on at launch: access then needs an active Entitlement.
     */
    BILLING_ENFORCED: bool(false),
    /**
     * Ascensis Pro (athletes), separate from BILLING_ENFORCED so each can go live on its own.
     * While off, everyone counts as Pro and no free limit applies.
     */
    PRO_ENFORCED: bool(false),
    /** End of the Founder's Lifetime offer (ISO date). The app shows the "Founder's" label until then; the price itself comes from the store. */
    LIFETIME_FOUNDER_UNTIL: z.iso.datetime({ offset: true }).optional(),
    /**
     * RevenueCat sells the Coach and Organisations subscriptions. The webhook secret is the exact
     * Authorization header value set on the RevenueCat webhook; the secret API key (sk_…) lets the
     * API read what a user has paid for. Both are required in production once billing is enforced.
     */
    REVENUECAT_WEBHOOK_SECRET: optional,
    REVENUECAT_SECRET_KEY: optional,
    REVENUECAT_API_URL: z.string().url().default('https://api.revenuecat.com/v1'),
    /** Sentry project DSN. Crash reporting is off when unset. */
    SENTRY_DSN: optional,
    /**
     * Cloudflare R2 bucket for event, profile and guild photos (private; the API signs links or serves the bytes).
     * All four are needed to turn it on; without them photos stay in Postgres. R2_ENDPOINT
     * is only for EU-jurisdiction buckets (https://<account>.eu.r2.cloudflarestorage.com).
     */
    R2_ACCOUNT_ID: optional,
    R2_ACCESS_KEY_ID: optional,
    R2_SECRET_ACCESS_KEY: optional,
    R2_BUCKET: optional,
    R2_ENDPOINT: optional,
    /** Move photos still in Postgres to R2 in the background after start-up. On by default once R2 is set. */
    R2_MIGRATE_ON_START: bool(true),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production') {
      if (env.CORS_ORIGINS === '*') ctx.addIssue({ code: 'custom', path: ['CORS_ORIGINS'], message: 'Set explicit origins in production' });
      for (const key of ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET'] as const) {
        if (env[key].startsWith('change-me')) ctx.addIssue({ code: 'custom', path: [key], message: 'Replace the placeholder secret in production' });
      }
      if (env.JWT_ACCESS_SECRET === env.JWT_REFRESH_SECRET) {
        ctx.addIssue({ code: 'custom', path: ['JWT_REFRESH_SECRET'], message: 'Access and refresh secrets must differ' });
      }
      if (!env.EDITION_TRANSFER_SECRET || env.EDITION_TRANSFER_SECRET.length < 32 || env.EDITION_TRANSFER_SECRET.startsWith('change-me')) ctx.addIssue({ code: 'custom', path: ['EDITION_TRANSFER_SECRET'], message: 'Set a dedicated shared edition-transfer secret in production' });
      if (!env.RESEND_API_KEY || env.RESEND_API_KEY === 're_replace-with-resend-api-key') ctx.addIssue({ code: 'custom', path: ['RESEND_API_KEY'], message: 'Set a real RESEND_API_KEY in production' });
      if (env.BILLING_ENFORCED || env.PRO_ENFORCED) {
        for (const key of ['REVENUECAT_WEBHOOK_SECRET', 'REVENUECAT_SECRET_KEY'] as const) {
          if (!env[key] || env[key].length < 16) ctx.addIssue({ code: 'custom', path: [key], message: `Set ${key} before enforcing billing in production` });
        }
      }
      if (!/^https:\/\//.test(env.PUBLIC_API_URL) || /localhost|127\.0\.0\.1/.test(env.PUBLIC_API_URL)) ctx.addIssue({ code: 'custom', path: ['PUBLIC_API_URL'], message: 'Set PUBLIC_API_URL to the public https address of this API in production (email links point to it)' });
    }
  });

export type Env = z.infer<typeof envSchema>;

export function validateEnv(config: Record<string, unknown>): Env {
  // On Render the service's public address is provided; use it unless set explicitly.
  const withDefaults = config.PUBLIC_API_URL || !config.RENDER_EXTERNAL_URL ? config : { ...config, PUBLIC_API_URL: config.RENDER_EXTERNAL_URL };
  const result = envSchema.safeParse(withDefaults);
  if (!result.success) {
    const lines = result.error.issues.map((i) => `  - ${i.path.join('.') || '(root)'}: ${i.message}`);
    throw new Error(`Invalid environment configuration:\n${lines.join('\n')}`);
  }
  return result.data;
}

/** "15m", "30d", "3600" → seconds. */
export function ttlToSeconds(ttl: string): number {
  const match = /^(\d+)\s*([smhd]?)$/i.exec(ttl.trim());
  if (!match) throw new Error(`Invalid TTL: ${ttl}`);
  const unit = (match[2] || 's').toLowerCase() as 's' | 'm' | 'h' | 'd';
  return Number(match[1]) * { s: 1, m: 60, h: 3600, d: 86400 }[unit];
}
