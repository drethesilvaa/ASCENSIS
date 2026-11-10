import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { hash, verify } from '@node-rs/argon2';
import { PrismaService } from '../../common/prisma.service.js';
import type { LoginDto, RegisterDto } from './auth.schemas.js';
import { type TokenPair, TokensService } from './tokens.service.js';

// OWASP-recommended Argon2id parameters (m = 19 MiB, t = 2, p = 1).
// `algorithm: 2` is Argon2id (the enum is a const enum, unusable under isolatedModules).
const ARGON2 = { algorithm: 2, memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

// Verified against when the email is unknown, so sign-in takes the same time either way.
const DUMMY_HASH = await hash('ascensis-timing-equaliser', ARGON2);

export interface SessionUser {
  id: string;
  email: string;
  role: string;
  displayName: string;
  onboarded: boolean;
  hasCharacter: boolean;
}

export interface AuthResult extends TokenPair {
  user: SessionUser;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokensService,
  ) {}

  async register(dto: RegisterDto, userAgent?: string): Promise<AuthResult> {
    const existing = await this.prisma.user.findUnique({ where: { email: dto.email }, select: { id: true } });
    if (existing) throw new ConflictException('An account with this email already exists.');

    const user = await this.prisma.user.create({
      data: {
        email: dto.email,
        passwordHash: await hash(dto.password, ARGON2),
        profile: { create: { displayName: dto.displayName, utcOffsetMinutes: dto.utcOffsetMinutes, timezone: dto.timezone } },
      },
    });
    const pair = await this.tokens.issue(user, { userAgent });
    return { ...pair, user: await this.sessionUser(user.id) };
  }

  async login(dto: LoginDto, userAgent?: string): Promise<AuthResult> {
    const user = await this.prisma.user.findUnique({ where: { email: dto.email } });
    const ok = await verify(user?.passwordHash ?? DUMMY_HASH, dto.password).catch(() => false);
    if (!user || !ok) throw new UnauthorizedException('Email or password is incorrect.');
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

  async changePassword(userId: string, currentPassword: string, newPassword: string): Promise<void> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!(await verify(user.passwordHash, currentPassword).catch(() => false))) {
      throw new UnauthorizedException('Your current password is incorrect.');
    }
    await this.prisma.user.update({ where: { id: userId }, data: { passwordHash: await hash(newPassword, ARGON2) } });
    // Changing the password ends every other session.
    await this.tokens.revokeAll(userId);
  }

  async sessionUser(userId: string): Promise<SessionUser> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { id: true, email: true, role: true, profile: { select: { displayName: true, onboardedAt: true } }, character: { select: { id: true } } },
    });
    return {
      id: user.id,
      email: user.email,
      role: user.role,
      displayName: user.profile?.displayName ?? '',
      onboarded: !!user.profile?.onboardedAt,
      hasCharacter: !!user.character,
    };
  }
}
