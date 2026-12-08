/**
 * Send one account email to one user by hand, with the same templates, tokens
 * and links the API uses.
 *
 *   pnpm --filter @ascensis/api email:send verify user@example.com   # new verification link (24 h)
 *   pnpm --filter @ascensis/api email:send reset  user@example.com   # password reset link (1 h)
 *
 * The address can also be a user id. Reads DATABASE_URL, RESEND_API_KEY,
 * MAIL_FROM, PUBLIC_API_URL, APP_SCHEME and EDITION from the environment
 * (or apps/api/.env). Point them at production to email a real user:
 * PUBLIC_API_URL must be the live https address or the link will not open.
 */
import { LoginThrottleService } from '../src/modules/auth/login-throttle.service.js';
import 'dotenv/config';
import type { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { AppLinks } from '../src/common/app-links.js';
import { toLang } from '../src/common/i18n.js';
import { MailService } from '../src/common/mail.service.js';
import type { PrismaService } from '../src/common/prisma.service.js';
import type { Env } from '../src/config/env.js';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { AuthService } from '../src/modules/auth/auth.service.js';
import type { TokensService } from '../src/modules/auth/tokens.service.js';

const [kind, who] = process.argv.slice(2);
if ((kind !== 'verify' && kind !== 'reset') || !who) {
  console.error('Usage: email:send <verify|reset> <email or user id>');
  process.exit(1);
}

const url = process.env.DATABASE_URL;
if (!url) throw new Error('Set DATABASE_URL.');
// Render's internal address (bare "dpg-…-a" host) only resolves inside Render.
if (/@dpg-[^./:]+(?=[:/]|$)/.test(url)) throw new Error('DATABASE_URL is Render\'s internal address. Use the External Database URL (…-postgres.render.com) from the database\'s Connect menu.');
if (!process.env.RESEND_API_KEY) throw new Error('Set RESEND_API_KEY.');
if (!process.env.PUBLIC_API_URL) throw new Error('Set PUBLIC_API_URL (the https address email links point to).');

// Only the settings mail and links read; the rest of the API env is not needed here.
const defaults: Record<string, string> = { MAIL_FROM: 'Ascensis <no-reply@ascensis-mail.svidadev.com>' };
const config = { get: (key: string) => process.env[key] || defaults[key] } as unknown as ConfigService<Env, true>;

// Render's external connections require TLS; a local database usually has none.
const local = /@(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(url);
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url, ...(local ? {} : { ssl: true }) }) });
// Sending these emails never touches sessions, so the tokens service is not needed.
const auth = new AuthService(prisma as unknown as PrismaService, null as unknown as TokensService, new MailService(config), new AppLinks(config), new LoginThrottleService(prisma as unknown as PrismaService));

try {
  const user = await prisma.user.findFirst({
    where: who.includes('@') ? { email: who.trim().toLowerCase() } : { id: who },
    select: { id: true, email: true, emailVerifiedAt: true, profile: { select: { displayName: true, language: true } } },
  });
  if (!user) throw new Error(`No user found for ${who}.`);
  const lang = toLang(user.profile?.language);
  console.log(`User ${user.id} <${user.email}> · language ${lang} · ${user.emailVerifiedAt ? 'verified' : 'not verified'}`);

  if (kind === 'verify') {
    const result = await auth.resendVerification(user.id);
    if (result.alreadyVerified) console.log('Already verified: no email sent.');
    else console.log(result.sent ? 'Verification email sent.' : 'Verification email FAILED (see the error above).');
    process.exitCode = result.sent || result.alreadyVerified ? 0 : 1;
  } else {
    const sent = await auth['sendPasswordReset'](user.id, user.email, user.profile?.displayName, lang);
    console.log(sent ? 'Password reset email sent.' : 'Password reset email FAILED (see the error above).');
    process.exitCode = sent ? 0 : 1;
  }
} finally {
  await prisma.$disconnect();
}
