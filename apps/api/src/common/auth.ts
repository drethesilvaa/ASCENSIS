import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import type { Env } from '../config/env.js';
import type { Role } from '../generated/prisma/client.js';

export interface AuthUser {
  id: string;
  role: Role;
}

export interface AccessTokenPayload {
  sub: string;
  role: Role;
  /** Set while the account must verify its email first (see User.emailVerificationRequired). */
  unv?: true;
}

/** Error `code` returned while an account's email is not verified yet. */
export const EMAIL_NOT_VERIFIED = 'EMAIL_NOT_VERIFIED';

const PUBLIC_KEY = 'ascensis:public';
const ALLOW_UNVERIFIED_KEY = 'ascensis:allow-unverified';
const ROLES_KEY = 'ascensis:roles';

/** Marks a route as reachable without an access token. */
export const Public = () => SetMetadata(PUBLIC_KEY, true);

/**
 * Lets a signed-in account whose email is not verified yet reach this route.
 * Everything else answers 403 EMAIL_NOT_VERIFIED until the email is verified.
 */
export const AllowUnverified = () => SetMetadata(ALLOW_UNVERIFIED_KEY, true);

/** Restricts a route to the given roles. */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);

/** The authenticated user. Only ever derived from a verified token, never from the request body. */
export const CurrentUser = createParamDecorator((_data: unknown, ctx: ExecutionContext): AuthUser => {
  const request = ctx.switchToHttp().getRequest<Request & { user?: AuthUser }>();
  if (!request.user) throw new UnauthorizedException('Not signed in.');
  return request.user;
});

/** Global guard: every route requires a valid access token unless marked @Public(). */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(PUBLIC_KEY, [context.getHandler(), context.getClass()]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    const header = request.headers.authorization;
    if (!header?.startsWith('Bearer ')) throw new UnauthorizedException('Not signed in.');

    let payload: AccessTokenPayload;
    try {
      payload = await this.jwt.verifyAsync<AccessTokenPayload>(header.slice(7), {
        secret: this.config.get('JWT_ACCESS_SECRET', { infer: true }),
      });
      request.user = { id: payload.sub, role: payload.role };
    } catch {
      throw new UnauthorizedException('Your session has expired. Sign in again.');
    }

    // New accounts are let in only once their email is verified. The flag lives in the access token,
    // so verifying takes effect at the next token refresh (the app refreshes right after verifying).
    if (payload.unv && !this.reflector.getAllAndOverride<boolean>(ALLOW_UNVERIFIED_KEY, [context.getHandler(), context.getClass()])) {
      throw new ForbiddenException({ message: 'Verify your email to continue. Check your inbox for the link.', code: EMAIL_NOT_VERIFIED });
    }

    const roles = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES_KEY, [context.getHandler(), context.getClass()]);
    if (roles && roles.length > 0 && !roles.includes(request.user.role)) {
      throw new ForbiddenException('You do not have access to this.');
    }
    return true;
  }
}
