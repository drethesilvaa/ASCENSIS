import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service.js';

/** Error `code` while sign-in is paused after repeated failures. */
export const LOGIN_THROTTLED = 'LOGIN_THROTTLED';

interface Rule {
  /** Failures in a streak before the first pause. */
  free: number;
  /** Pause after the first, second and later failures past `free`. */
  pausesMs: number[];
}

/** One email from one IP: someone guessing one account. Paused quickly, but only for that IP. */
const PAIR: Rule = { free: 5, pausesMs: [60_000, 5 * 60_000, 15 * 60_000] };
/**
 * One email from any IP: guessing spread over many addresses. Set high, so that an attacker
 * cannot cheaply lock the owner out, which a low email-wide limit would allow.
 */
const EMAIL: Rule = { free: 50, pausesMs: [15 * 60_000] };
/** The owner is emailed when the account sees this many failures in a streak, from any IP. */
const ALERT_AT = 5;
/** A streak ends after this long without a failure. */
const STREAK_MS = 60 * 60_000;
const DAY_MS = 24 * 60 * 60_000;

/**
 * The client as the pause sees it. An IPv6 user is normally given a whole /64, so one
 * attacker could otherwise move to a fresh address on every guess: IPv6 is counted per /64.
 * IPv4-mapped IPv6 ("::ffff:1.2.3.4") is read as the IPv4 address.
 */
export function clientKey(ip: string | undefined): string {
  const raw = (ip ?? '').trim().toLowerCase();
  if (!raw) return 'unknown';
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(raw);
  if (mapped) return mapped[1]!;
  if (!raw.includes(':')) return raw;
  const [head = '', tail] = raw.split('%')[0]!.split('::') as [string, string | undefined];
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups = tail === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  return `${groups.slice(0, 4).map((g) => (g || '0').replace(/^0+(?=.)/, '')).join(':')}::/64`;
}

const pairKey = (email: string, ip: string | undefined): string => `${clientKey(ip)} ${email}`;

/**
 * Per-account slow-down for sign-in, on top of the per-IP request limit.
 *
 * Accounts are never locked. Five wrong passwords for an email from one IP pause sign-in
 * for that email from that IP (1, 5, then 15 minutes); the owner signing in from anywhere
 * else is not affected. Fifty wrong passwords for an email from any mix of IPs pause it
 * everywhere for 15 minutes. A pause answers 429 at once, without checking the password,
 * so it costs nothing and never holds a connection open. Unknown emails are counted the
 * same way, so the answer does not reveal whether an account exists.
 */
@Injectable()
export class LoginThrottleService {
  private readonly logger = new Logger(LoginThrottleService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** Throws 429 while sign-in for this email is paused, from this IP or everywhere. */
  async assertAllowed(email: string, ip: string | undefined): Promise<void> {
    const rows = await this.prisma.loginThrottle.findMany({ where: { key: { in: [email, pairKey(email, ip)] } }, select: { nextAllowedAt: true } });
    const wait = Math.max(0, ...rows.map((r) => (r.nextAllowedAt ? r.nextAllowedAt.getTime() - Date.now() : 0)));
    if (wait > 0) throw throttled(wait);
  }

  /**
   * Counts a wrong password. Returns true when the owner should be told someone is
   * trying to get in (the streak just reached ALERT_AT, and no alert in 24 h).
   */
  async recordFailure(email: string, ip: string | undefined): Promise<boolean> {
    this.prune();
    await this.count(pairKey(email, ip), email, PAIR);
    const { failures, alertedAt } = await this.count(email, email, EMAIL);
    const alert = failures === ALERT_AT && (!alertedAt || Date.now() - alertedAt.getTime() > DAY_MS);
    if (alert) await this.prisma.loginThrottle.update({ where: { key: email }, data: { alertedAt: new Date() } });
    return alert;
  }

  /** A correct password ends this IP's streak. The email-wide count runs out on its own. */
  async recordSuccess(email: string, ip: string | undefined): Promise<void> {
    await this.prisma.loginThrottle.deleteMany({ where: { key: pairKey(email, ip) } });
  }

  /** After a password reset nobody is guessing the old password any more: clear every count. */
  async clear(email: string): Promise<void> {
    await this.prisma.loginThrottle.deleteMany({ where: { email } });
  }

  private async count(key: string, email: string, rule: Rule): Promise<{ failures: number; alertedAt: Date | null }> {
    // One statement, so parallel attempts cannot lose a count.
    const [row] = await this.prisma.$queryRaw<Array<{ failures: number; alertedAt: Date | null }>>`
      INSERT INTO "LoginThrottle" ("key", "email", "failures", "lastFailedAt") VALUES (${key}, ${email}, 1, now())
      ON CONFLICT ("key") DO UPDATE SET
        "failures" = CASE WHEN "LoginThrottle"."lastFailedAt" < now() - make_interval(secs => ${STREAK_MS / 1000}) THEN 1 ELSE "LoginThrottle"."failures" + 1 END,
        "lastFailedAt" = now()
      RETURNING "failures", "alertedAt"`;
    const failures = row?.failures ?? 1;
    if (failures >= rule.free) {
      const pause = rule.pausesMs[Math.min(failures - rule.free, rule.pausesMs.length - 1)]!;
      await this.prisma.loginThrottle.update({ where: { key }, data: { nextAllowedAt: new Date(Date.now() + pause) } });
    }
    return { failures, alertedAt: row?.alertedAt ?? null };
  }

  /** Now and then, drop streaks that ended a day ago, so the table stays small. */
  private prune(): void {
    if (Math.random() > 0.02) return;
    void this.prisma.loginThrottle
      .deleteMany({ where: { lastFailedAt: { lt: new Date(Date.now() - DAY_MS) } } })
      .catch((error: unknown) => this.logger.warn(`Could not prune login throttles: ${String(error)}`));
  }
}

function throttled(waitMs: number): HttpException {
  const minutes = Math.max(1, Math.ceil(waitMs / 60_000));
  const message = minutes === 1
    ? 'Too many wrong passwords. Wait a minute, or reset your password.'
    : `Too many wrong passwords. Wait ${minutes} minutes, or reset your password.`;
  return new HttpException({ message, code: LOGIN_THROTTLED, retryAfter: Math.ceil(waitMs / 1000) }, HttpStatus.TOO_MANY_REQUESTS);
}
