import { BadRequestException, ConflictException, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { DUMMY_HASH, hashPassword, verifyPassword } from '../../common/argon.js';
import { createHash, randomBytes } from 'node:crypto';
import { PrismaService } from '../../common/prisma.service.js';
import { MailService } from '../../common/mail.service.js';
import { AppLinks } from '../../common/app-links.js';
import { type Lang, toLang } from '../../common/i18n.js';
import { failedPasswordChecksMessage, failedSignInsMessage, newSignInMessage, passwordChangedMessage, type RenderedEmail, resetPasswordMessage, verifyEmailMessage } from '../../common/mail-templates.js';
import type { LoginDto, RegisterDto } from './auth.schemas.js';
import { findActiveInfluencer, findInviter, markReferral } from '../referrals/codes.js';
import { type TokenPair, TokensService } from './tokens.service.js';
import { LoginThrottleService } from './login-throttle.service.js';
import { cancelPendingEmailChanges, emailReserved } from './email-change.rules.js';

/** Kept for older imports; the hash now lives with the other Argon2 helpers. */
export { DUMMY_HASH };

/** Reset and verification emails per account per hour; more are not sent. */
const MAIL_PER_HOUR = 3;
/** A sign-in this soon after sign-up is the same person finishing it: no notice. */
const NEW_ACCOUNT_MS = 10 * 60_000;

export interface SessionUser {
  id: string;
  email: string;
  role: string;
  displayName: string;
  onboarded: boolean;
  hasCharacter: boolean;
  emailVerified: boolean;
  /** True while this account cannot use the app because its email is not verified yet. */
  mustVerifyEmail: boolean;
}

export interface AuthResult extends TokenPair {
  user: SessionUser;
}

export interface RegisterResult extends AuthResult {
  /** False when the verification email could not be sent; the app offers to resend it. */
  verificationEmailSent: boolean;
}

/** The device the app runs on, sent by the app as x-app-platform / x-app-version on every request. */
export interface ClientInfo {
  platform?: string;
  appVersion?: string;
}

const PLATFORMS = new Set(['ios', 'android', 'web']);

/** Reads the client headers, dropping anything that is not a known platform or a short version string. */
export function clientInfo(platform?: string | string[], appVersion?: string | string[]): ClientInfo {
  const p = (Array.isArray(platform) ? platform[0] : platform)?.trim().toLowerCase();
  const v = (Array.isArray(appVersion) ? appVersion[0] : appVersion)?.trim();
  return {
    platform: p && PLATFORMS.has(p) ? p : undefined,
    appVersion: v && /^[\w.+-]{1,32}$/.test(v) ? v : undefined,
  };
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokensService,
    private readonly mail: MailService,
    private readonly links: AppLinks,
    private readonly throttle: LoginThrottleService,
  ) {}

  async register(dto: RegisterDto, userAgent?: string, language: Lang = 'en'): Promise<RegisterResult> {
    const existing = await this.prisma.user.findUnique({ where: { email: dto.email }, select: { id: true } });
    if (existing || (await emailReserved(this.prisma, dto.email))) throw new ConflictException('An account with this email already exists.');
    const influencer = dto.referralCode ? await findActiveInfluencer(this.prisma, dto.referralCode) : null;
    // Not a creator's code: it may be a friend's invite code.
    const inviter = dto.referralCode && !influencer ? await findInviter(this.prisma, dto.referralCode) : null;
    if (dto.referralCode && !influencer && !inviter) throw new BadRequestException({ message: 'That creator code was not found. Check it, or leave it empty.', code: 'REFERRAL_CODE_NOT_FOUND' });

    const user = await this.prisma.user.create({
      data: {
        email: dto.email,
        passwordHash: await hashPassword(dto.password),
        emailVerificationRequired: true,
        ...(inviter ? { invitedBy: { create: { inviterId: inviter.userId } } } : {}),
        ...(influencer ? { referral: { create: { influencerId: influencer.id, accountCreatedAt: new Date() } } } : {}),
        // A brand-new account has no blocks yet, so there is nothing to check before joining.
        ...(influencer?.club && dto.joinCreatorClub ? { organisationMemberships: { create: { organisationId: influencer.club.id } } } : {}),
        profile: { create: { displayName: dto.displayName, utcOffsetMinutes: dto.utcOffsetMinutes, timezone: dto.timezone, language } },
      },
    });
    const verificationEmailSent = await this.issueVerificationEmail(user.id, user.email);
    const pair = await this.tokens.issue(user, { userAgent });
    return { ...pair, user: await this.sessionUser(user.id), verificationEmailSent };
  }

  async login(dto: LoginDto, userAgent?: string, client: ClientInfo = {}, ip?: string): Promise<AuthResult> {
    // Paused after repeated failures: answer before spending a hash on it.
    // Without an address (never expected behind the proxy) every such client shares one count.
    await this.throttle.assertAllowed(dto.email, ip);
    const user = await this.prisma.user.findUnique({ where: { email: dto.email } });
    const ok = await verifyPassword(user?.passwordHash ?? DUMMY_HASH, dto.password);
    if (!user || !ok) {
      const alert = await this.throttle.recordFailure(dto.email, ip);
      if (alert && user) this.notify(user.id, (p) => failedSignInsMessage({ ...p, at: new Date() }));
      throw new UnauthorizedException('Email or password is incorrect.');
    }
    await this.throttle.recordSuccess(dto.email, ip);
    if (Date.now() - user.createdAt.getTime() > NEW_ACCOUNT_MS) {
      this.notify(user.id, (p) => newSignInMessage({ ...p, platform: client.platform, at: new Date() }));
    }
    const pair = await this.tokens.issue(user, { userAgent });
    return { ...pair, user: await this.sessionUser(user.id) };
  }

  async refresh(refreshToken: string, userAgent?: string): Promise<AuthResult> {
    const { userId, familyId } = await this.tokens.rotate(refreshToken);
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException('Your session has expired. Sign in again.');
    const pair = await this.tokens.issue(user, { familyId, userAgent });
    return { ...pair, user: await this.sessionUser(user.id) };
  }

  async logout(refreshToken: string): Promise<void> {
    await this.tokens.revoke(refreshToken);
  }

  async changePassword(userId: string, currentPassword: string, newPassword: string, ip?: string): Promise<void> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    await this.confirmPassword(user, currentPassword, ip);
    await this.prisma.user.update({ where: { id: userId }, data: { passwordHash: await hashPassword(newPassword) } });
    await cancelPendingEmailChanges(this.prisma, userId);
    // Changing the password ends every other session.
    await this.tokens.revokeAll(userId);
    this.notify(userId, (p) => passwordChangedMessage({ ...p, at: new Date() }));
  }

  /**
   * The current password, asked again from a signed-in person. Wrong answers count, pause and
   * warn the owner like wrong sign-ins do: a stolen session must not become unlimited guessing.
   */
  async confirmPassword(user: { id: string; email: string; passwordHash: string }, password: string, ip?: string): Promise<void> {
    await this.throttle.assertAllowed(user.email, ip);
    if (!(await verifyPassword(user.passwordHash, password))) {
      if (await this.throttle.recordFailure(user.email, ip)) this.notify(user.id, (p) => failedPasswordChecksMessage({ ...p, at: new Date() }));
      // 400, not 401: the app reads 401 as an expired session and sends the request again.
      throw new BadRequestException({ message: 'Your current password is incorrect.', code: 'CURRENT_PASSWORD_INCORRECT' });
    }
    await this.throttle.recordSuccess(user.email, ip);
  }

  async requestPasswordReset(email: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { email }, select: { id: true, profile: { select: { displayName: true, language: true } } } });
    // Keep this endpoint indistinguishable for unknown addresses, and for failed deliveries: both answer
    // right after the one lookup, and the token and email are produced off the response path, so the
    // response time does not reveal whether the address has an account.
    if (!user) return;
    void this.sendPasswordReset(user.id, email, user.profile?.displayName, toLang(user.profile?.language)).catch((error: unknown) => {
      this.logger.error(`Password reset email could not be prepared: ${error instanceof Error ? error.name : 'unknown error'}`);
    });
  }

  /** False when delivery failed. Also used by scripts/send-email.ts. */
  private async sendPasswordReset(userId: string, email: string, name: string | undefined, lang: Lang): Promise<boolean> {
    if (await this.mailCapReached('passwordResetToken', userId)) return false;
    const raw = await this.issueToken('passwordResetToken', userId, 60 * 60 * 1000);
    const message = resetPasswordMessage({ product: this.links.product, logoUrl: this.links.emailLogoUrl, name, url: this.links.emailLink('reset-password', raw, lang), lang });
    return this.mail.send({ to: email, ...message });
  }

  async resetPassword(rawToken: string, newPassword: string): Promise<void> {
    const tokenHash = this.hashToken(rawToken);
    const row = await this.prisma.passwordResetToken.findUnique({ where: { tokenHash } });
    if (!row || row.consumedAt || row.expiresAt <= new Date()) throw new UnauthorizedException('That reset link is invalid or has expired.');
    // Hashed before the transaction, so no database transaction waits for a hashing slot.
    const passwordHash = await hashPassword(newPassword);
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: row.userId }, data: { passwordHash } });
      await tx.passwordResetToken.update({ where: { id: row.id }, data: { consumedAt: new Date() } });
      await tx.refreshToken.updateMany({ where: { userId: row.userId, revokedAt: null }, data: { revokedAt: new Date() } });
    });
    await cancelPendingEmailChanges(this.prisma, row.userId);
    // A reset also clears any sign-in pause, so the owner can get straight back in.
    const owner = await this.prisma.user.findUnique({ where: { id: row.userId }, select: { email: true } });
    if (owner) await this.throttle.clear(owner.email);
    this.notify(row.userId, (p) => passwordChangedMessage({ ...p, at: new Date() }));
  }

  async verifyEmail(rawToken: string): Promise<void> {
    const tokenHash = this.hashToken(rawToken);
    const row = await this.prisma.emailVerificationToken.findUnique({ where: { tokenHash } });
    // The same link often arrives twice: the link page opens the app on its own, then the
    // person taps "Open the app" too. Once a token has verified its account, using it again
    // is a success, not an error, so the second open does not tell a verified person otherwise.
    if (row?.consumedAt) {
      const user = await this.prisma.user.findUnique({ where: { id: row.userId }, select: { emailVerifiedAt: true } });
      if (user?.emailVerifiedAt) return;
    }
    if (!row || row.consumedAt || row.expiresAt <= new Date()) throw new UnauthorizedException('That verification link is invalid or has expired.');
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: row.userId }, data: { emailVerifiedAt: now } }),
      this.prisma.emailVerificationToken.update({ where: { id: row.id }, data: { consumedAt: now } }),
      markReferral(this.prisma, row.userId, 'verifiedAt', now),
    ]);
  }

  /** Send a new verification email. `sent` is false when delivery failed, so the app can say so. */
  async resendVerification(userId: string): Promise<{ sent: boolean; alreadyVerified: boolean; limited?: true }> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true, emailVerifiedAt: true } });
    if (user.emailVerifiedAt) return { sent: false, alreadyVerified: true };
    if (await this.mailCapReached('emailVerificationToken', userId)) {
      // The app says why; old builds show their generic "try again later".
      return { sent: false, alreadyVerified: false, limited: true };
    }
    return { sent: await this.issueVerificationEmail(userId, user.email), alreadyVerified: false };
  }

  /**
   * Remembers which device and app version the athlete last used. Best effort: a failure here
   * never blocks signing in. Requests without the headers (old builds, scripts) change nothing.
   */
  recordClient(userId: string, client: ClientInfo): void {
    if (!client.platform) return;
    void this.prisma.profile
      .updateMany({ where: { userId }, data: { lastPlatform: client.platform, lastAppVersion: client.appVersion ?? null, lastSeenAt: new Date() } })
      .catch((error: unknown) => this.logger.warn(`Could not record the client for ${userId}: ${String(error)}`));
  }

  async sessionUser(userId: string): Promise<SessionUser> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { id: true, email: true, emailVerifiedAt: true, emailVerificationRequired: true, role: true, profile: { select: { displayName: true, onboardedAt: true } }, character: { select: { id: true } } },
    });
    return {
      id: user.id,
      email: user.email,
      role: user.role,
      displayName: user.profile?.displayName ?? '',
      onboarded: !!user.profile?.onboardedAt,
      hasCharacter: !!user.character,
      emailVerified: !!user.emailVerifiedAt,
      mustVerifyEmail: user.emailVerificationRequired && !user.emailVerifiedAt,
    };
  }

  /** True once this account was sent MAIL_PER_HOUR emails of this kind in the last hour. Stops mail bombing and spam relaying. */
  private async mailCapReached(model: 'emailVerificationToken' | 'passwordResetToken', userId: string): Promise<boolean> {
    const where = { userId, createdAt: { gt: new Date(Date.now() - 60 * 60_000) } };
    const sent = model === 'emailVerificationToken' ? await this.prisma.emailVerificationToken.count({ where }) : await this.prisma.passwordResetToken.count({ where });
    return sent >= MAIL_PER_HOUR;
  }

  /**
   * Security notice to the account's owner, off the response path. Only to verified
   * addresses: an unverified one may not belong to whoever created the account.
   */
  private notify(userId: string, build: (p: { product: string; logoUrl: string; name?: string; lang: Lang }) => RenderedEmail): void {
    void (async () => {
      const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { email: true, emailVerifiedAt: true, profile: { select: { displayName: true, language: true } } } });
      if (!user?.emailVerifiedAt) return;
      await this.mail.send({ to: user.email, ...build({ product: this.links.product, logoUrl: this.links.emailLogoUrl, name: user.profile?.displayName, lang: toLang(user.profile?.language) }) });
    })().catch((error: unknown) => this.logger.warn(`Security notice could not be sent: ${error instanceof Error ? error.name : 'unknown error'}`));
  }

  private hashToken(token: string): string { return createHash('sha256').update(token).digest('hex'); }

  private async issueToken(model: 'emailVerificationToken' | 'passwordResetToken', userId: string, ttlMs: number): Promise<string> {
    const raw = randomBytes(32).toString('base64url');
    const data = { userId, tokenHash: this.hashToken(raw), expiresAt: new Date(Date.now() + ttlMs) };
    if (model === 'emailVerificationToken') await this.prisma.emailVerificationToken.create({ data });
    else await this.prisma.passwordResetToken.create({ data });
    return raw;
  }

  private async issueVerificationEmail(userId: string, email: string): Promise<boolean> {
    const raw = await this.issueToken('emailVerificationToken', userId, 24 * 60 * 60 * 1000);
    const profile = await this.prisma.profile.findUnique({ where: { userId }, select: { displayName: true, language: true } });
    const lang = toLang(profile?.language);
    const message = verifyEmailMessage({ product: this.links.product, logoUrl: this.links.emailLogoUrl, name: profile?.displayName, url: this.links.emailLink('verify-email', raw, lang), lang });
    return this.mail.send({ to: email, ...message });
  }
}
