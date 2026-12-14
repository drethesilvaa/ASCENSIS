import { BadRequestException, ConflictException, HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { AppLinks } from '../../common/app-links.js';
import { hashPassword } from '../../common/argon.js';
import { toLang } from '../../common/i18n.js';
import { MailService } from '../../common/mail.service.js';
import { emailChangedMessage, emailChangeRequestedMessage, confirmNewEmailMessage, type RenderedEmail } from '../../common/mail-templates.js';
import { PrismaService } from '../../common/prisma.service.js';
import { AuthService } from './auth.service.js';
import { cancelPendingEmailChanges, CONFIRM_MS, emailReserved, REVERT_MS } from './email-change.rules.js';
import { LoginThrottleService } from './login-throttle.service.js';

/** Requests per account per hour. Stops the endpoint being used to mail strangers. */
const REQUESTS_PER_HOUR = 3;
const TAKEN = 'An account with this email already exists.';

const hash = (token: string): string => createHash('sha256').update(token).digest('hex');
const newToken = (): string => randomBytes(32).toString('base64url');

/**
 * Changing the sign-in email:
 * 1. The signed-in person gives their password and the new address.
 * 2. The new address gets a link to confirm it; the old one is told, with a "this wasn't me" link.
 * 3. Confirming moves the account and ends every session. The old address is told again and can
 *    undo the change for 72 hours, which also locks the password until it is reset.
 */
@Injectable()
export class EmailChangeService {
  private readonly logger = new Logger(EmailChangeService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly links: AppLinks,
    private readonly throttle: LoginThrottleService,
    private readonly auth: AuthService,
  ) {}

  /** `sent` is false when the confirmation email could not be delivered; nothing is left pending then. */
  async request(userId: string, currentPassword: string, newEmail: string, ip?: string): Promise<{ sent: boolean }> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true, emailVerifiedAt: true, passwordHash: true } });
    await this.auth.confirmPassword({ id: userId, ...user }, currentPassword, ip);
    if (newEmail === user.email) throw new BadRequestException('That is already your email.');
    if (await this.taken(newEmail, userId)) throw new ConflictException(TAKEN);
    const recent = await this.prisma.emailChange.count({ where: { userId, createdAt: { gt: new Date(Date.now() - 60 * 60_000) } } });
    if (recent >= REQUESTS_PER_HOUR) throw new HttpException('Too many email changes. Try again in an hour.', HttpStatus.TOO_MANY_REQUESTS);

    const confirm = newToken();
    // An address that was never verified may belong to a stranger, who must not get a link that moves the account.
    const cancel = user.emailVerifiedAt ? newToken() : null;
    // Only the latest request can be confirmed.
    await cancelPendingEmailChanges(this.prisma, userId);
    const row = await this.prisma.emailChange.create({
      data: { userId, oldEmail: user.email, newEmail, confirmTokenHash: hash(confirm), cancelTokenHash: cancel ? hash(cancel) : null, expiresAt: new Date(Date.now() + CONFIRM_MS) },
    });

    const p = await this.recipient(userId);
    const sent = await this.mail.send({ to: newEmail, ...confirmNewEmailMessage({ ...p, url: this.url('confirm', confirm, p.lang) }) });
    if (!sent) {
      await this.prisma.emailChange.update({ where: { id: row.id }, data: { cancelledAt: new Date() } });
      return { sent: false };
    }
    if (cancel) this.deliver(user.email, emailChangeRequestedMessage({ ...p, newEmail, url: this.url('undo', cancel, p.lang), at: new Date() }));
    return { sent: true };
  }

  /** The address a confirmation is waiting on, if any. */
  async pending(userId: string): Promise<{ newEmail: string | null }> {
    const row = await this.prisma.emailChange.findFirst({ where: { userId, confirmedAt: null, cancelledAt: null, expiresAt: { gt: new Date() } }, orderBy: { createdAt: 'desc' }, select: { newEmail: true } });
    return { newEmail: row?.newEmail ?? null };
  }

  async cancel(userId: string): Promise<void> {
    await cancelPendingEmailChanges(this.prisma, userId);
  }

  /** True when the confirm link can still be used. Changes nothing. */
  async canConfirm(token: string): Promise<boolean> {
    return !!(await this.confirmable(token));
  }

  async confirm(token: string): Promise<boolean> {
    const row = await this.confirmable(token);
    if (!row || (await this.taken(row.newEmail, row.userId))) return false;
    const now = new Date();
    const revert = row.cancelTokenHash ? newToken() : null;
    const done = await this.prisma.$transaction(async (tx) => {
      // Claims the row, so two taps (or a password reset in between) cannot both win.
      const claimed = await tx.emailChange.updateMany({ where: { id: row.id, confirmedAt: null, cancelledAt: null }, data: { confirmedAt: now, revertTokenHash: revert ? hash(revert) : null } });
      if (!claimed.count) return false;
      await tx.user.update({ where: { id: row.userId }, data: { email: row.newEmail, emailVerifiedAt: now } });
      // Links mailed to the old address stop working, and every device signs in again.
      await tx.passwordResetToken.deleteMany({ where: { userId: row.userId } });
      await tx.emailVerificationToken.deleteMany({ where: { userId: row.userId } });
      await tx.refreshToken.updateMany({ where: { userId: row.userId, revokedAt: null }, data: { revokedAt: now } });
      return true;
    });
    if (!done) return false;
    await this.throttle.clear(row.oldEmail);
    if (revert) {
      const p = await this.recipient(row.userId);
      this.deliver(row.oldEmail, emailChangedMessage({ ...p, newEmail: row.newEmail, url: this.url('undo', revert, p.lang), at: now }));
    }
    return true;
  }

  /** True when the "this wasn't me" link can still be used. Changes nothing. */
  async canUndo(token: string): Promise<boolean> {
    return !!(await this.undoable(token));
  }

  /**
   * "This wasn't me", from the old address. Whoever asked knew the password, so besides putting
   * the address back this ends every session, locks the password and mails a reset link.
   */
  async undo(token: string): Promise<boolean> {
    const row = await this.undoable(token);
    if (!row) return false;
    const holder = await this.prisma.user.findUnique({ where: { email: row.oldEmail }, select: { id: true } });
    if (holder && holder.id !== row.userId) return false;
    const now = new Date();
    const passwordHash = await hashPassword(newToken());
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: row.userId }, data: { email: row.oldEmail, emailVerifiedAt: now, passwordHash } });
      await tx.emailChange.update({ where: { id: row.id }, data: { revertedAt: now, cancelledAt: row.confirmedAt ? row.cancelledAt : now } });
      // Anything asked for afterwards was not the owner either: its links die with it.
      await tx.emailChange.updateMany({ where: { userId: row.userId, createdAt: { gt: row.createdAt } }, data: { cancelledAt: now, cancelTokenHash: null, revertTokenHash: null } });
      await tx.emailChange.updateMany({ where: { userId: row.userId, confirmedAt: null, cancelledAt: null }, data: { cancelledAt: now } });
      await tx.passwordResetToken.deleteMany({ where: { userId: row.userId } });
      await tx.emailVerificationToken.deleteMany({ where: { userId: row.userId } });
      await tx.refreshToken.updateMany({ where: { userId: row.userId, revokedAt: null }, data: { revokedAt: now } });
    });
    await this.throttle.clear(row.oldEmail);
    await this.auth.requestPasswordReset(row.oldEmail);
    return true;
  }

  private async confirmable(token: string) {
    const row = await this.prisma.emailChange.findUnique({ where: { confirmTokenHash: hash(token) } });
    return row && !row.confirmedAt && !row.cancelledAt && row.expiresAt > new Date() ? row : null;
  }

  private async undoable(token: string) {
    const tokenHash = hash(token);
    const row = await this.prisma.emailChange.findFirst({ where: { OR: [{ cancelTokenHash: tokenHash }, { revertTokenHash: tokenHash }] } });
    if (!row || row.revertedAt) return null;
    return Date.now() - (row.confirmedAt ?? row.createdAt).getTime() < REVERT_MS ? row : null;
  }

  private async taken(email: string, userId: string): Promise<boolean> {
    const holder = await this.prisma.user.findUnique({ where: { email }, select: { id: true } });
    return (!!holder && holder.id !== userId) || emailReserved(this.prisma, email, userId);
  }

  private url(action: 'confirm' | 'undo', token: string, lang: 'en' | 'pt'): string {
    return this.links.emailChangeLink(action, token, lang);
  }

  private async recipient(userId: string) {
    const profile = await this.prisma.profile.findUnique({ where: { userId }, select: { displayName: true, language: true } });
    return { product: this.links.product, logoUrl: this.links.emailLogoUrl, name: profile?.displayName, lang: toLang(profile?.language) };
  }

  /** Off the response path: the change does not wait for the old address's notice. */
  private deliver(to: string, message: RenderedEmail): void {
    void this.mail.send({ to, ...message }).catch((error: unknown) => this.logger.warn(`Email change notice could not be sent: ${error instanceof Error ? error.name : 'unknown error'}`));
  }
}
