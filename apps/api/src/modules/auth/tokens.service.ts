import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomUUID } from 'node:crypto';
import type { AccessTokenPayload } from '../../common/auth.js';
import { PrismaService } from '../../common/prisma.service.js';
import { type Env, ttlToSeconds } from '../../config/env.js';
import type { Role } from '../../generated/prisma/client.js';

interface RefreshPayload {
  sub: string;
  jti: string;
  fam: string;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  /** Seconds until the access token expires. */
  expiresIn: number;
}

const hash = (value: string): string => createHash('sha256').update(value).digest('hex');

/**
 * Short-lived access tokens + rotating refresh tokens.
 *
 * Each refresh token is single-use. Presenting one that was already rotated
 * means it was copied, so the whole family (every token descended from that
 * sign-in) is revoked and the user must sign in again.
 */
@Injectable()
export class TokensService {
  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService<Env, true>,
    private readonly prisma: PrismaService,
  ) {}

  async issue(user: { id: string; role: Role; emailVerificationRequired?: boolean; emailVerifiedAt?: Date | null }, opts: { familyId?: string; userAgent?: string } = {}): Promise<TokenPair> {
    const accessTtl = ttlToSeconds(this.config.get('JWT_ACCESS_TTL', { infer: true }));
    const refreshTtl = ttlToSeconds(this.config.get('JWT_REFRESH_TTL', { infer: true }));

    const unverified = !!user.emailVerificationRequired && !user.emailVerifiedAt;
    const payload: AccessTokenPayload = unverified ? { sub: user.id, role: user.role, unv: true } : { sub: user.id, role: user.role };
    const accessToken = await this.jwt.signAsync(payload, {
      secret: this.config.get('JWT_ACCESS_SECRET', { infer: true }),
      expiresIn: accessTtl,
    });

    const jti = randomUUID();
    const familyId = opts.familyId ?? randomUUID();
    const refreshToken = await this.jwt.signAsync({ sub: user.id, jti, fam: familyId } satisfies RefreshPayload, {
      secret: this.config.get('JWT_REFRESH_SECRET', { infer: true }),
      expiresIn: refreshTtl,
    });
    await this.prisma.refreshToken.create({
      data: { userId: user.id, tokenHash: hash(jti), familyId, expiresAt: new Date(Date.now() + refreshTtl * 1000), userAgent: opts.userAgent?.slice(0, 255) },
    });
    return { accessToken, refreshToken, expiresIn: accessTtl };
  }

  /** Consume a refresh token. Returns the user id and token family to continue. */
  async rotate(token: string): Promise<{ userId: string; familyId: string }> {
    const payload = await this.verify(token);
    const stored = await this.prisma.refreshToken.findUnique({ where: { tokenHash: hash(payload.jti) } });
    if (!stored || stored.userId !== payload.sub || stored.expiresAt < new Date()) {
      throw new UnauthorizedException('Your session has expired. Sign in again.');
    }
    if (stored.revokedAt) {
      // Reuse of a rotated token: assume theft and end every session in the family.
      await this.prisma.refreshToken.updateMany({ where: { familyId: stored.familyId, revokedAt: null }, data: { revokedAt: new Date() } });
      throw new UnauthorizedException('This session was ended for your security. Sign in again.');
    }
    // Taken only if still unused, so of several requests arriving at once a single one gets a new
    // token. The others are refused without ending the family: that is two tabs or a retry racing.
    const { count } = await this.prisma.refreshToken.updateMany({ where: { id: stored.id, revokedAt: null }, data: { revokedAt: new Date() } });
    if (count === 0) throw new UnauthorizedException('Your session has expired. Sign in again.');
    return { userId: stored.userId, familyId: stored.familyId };
  }

  /** Sign-out: revoke the family the token belongs to. Invalid tokens are ignored, the caller is signing out anyway. */
  async revoke(token: string): Promise<void> {
    let payload: RefreshPayload;
    try {
      payload = await this.verify(token);
    } catch {
      return;
    }
    await this.prisma.refreshToken.updateMany({ where: { familyId: payload.fam, userId: payload.sub, revokedAt: null }, data: { revokedAt: new Date() } });
  }

  async revokeAll(userId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
  }

  private async verify(token: string): Promise<RefreshPayload> {
    try {
      return await this.jwt.verifyAsync<RefreshPayload>(token, { secret: this.config.get('JWT_REFRESH_SECRET', { infer: true }) });
    } catch {
      throw new UnauthorizedException('Your session has expired. Sign in again.');
    }
  }
}
