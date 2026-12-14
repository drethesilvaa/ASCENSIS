import { Body, Controller, Delete, Get, Headers, HttpCode, Ip, Post } from '@nestjs/common';
import { Feature } from '../../common/features.js';
import { Throttle } from '@nestjs/throttler';
import { AllowUnverified, type AuthUser, CurrentUser, Public } from '../../common/auth.js';
import { toLang } from '../../common/i18n.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import { changeEmailSchema, changePasswordSchema, type LoginDto, loginSchema, refreshSchema, type RegisterDto, registerSchema, requestResetSchema, resetPasswordSchema, tokenSchema } from './auth.schemas.js';
import { AuthService, clientInfo } from './auth.service.js';
import { EmailChangeService } from './email-change.service.js';
import type { z } from 'zod';

// Credential endpoints get a much tighter limit than the rest of the API.
const AUTH_LIMIT = { default: { limit: 10, ttl: 60_000 } };

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly emailChanges: EmailChangeService,
  ) {}

  @Public()
  @Throttle(AUTH_LIMIT)
  @Feature('registration')
  @Post('register')
  async register(
    @Body(new ZodPipe(registerSchema)) body: RegisterDto,
    @Headers('user-agent') userAgent?: string,
    @Headers('accept-language') language?: string,
    @Headers('x-app-platform') platform?: string,
    @Headers('x-app-version') appVersion?: string,
  ) {
    // The new profile starts in the app's language, so the verification email is already in it.
    const result = await this.auth.register(body, userAgent, toLang(language));
    this.auth.recordClient(result.user.id, clientInfo(platform, appVersion));
    return result;
  }

  @Public()
  @Throttle(AUTH_LIMIT)
  @HttpCode(200)
  @Post('login')
  async login(@Body(new ZodPipe(loginSchema)) body: LoginDto, @Ip() ip: string | undefined, @Headers('user-agent') userAgent?: string, @Headers('x-app-platform') platform?: string, @Headers('x-app-version') appVersion?: string) {
    const client = clientInfo(platform, appVersion);
    // `ip` is the client's address: `trust proxy` reads it from the proxy's X-Forwarded-For.
    const result = await this.auth.login(body, userAgent, client, ip);
    this.auth.recordClient(result.user.id, client);
    return result;
  }

  @Public()
  @Throttle(AUTH_LIMIT)
  @HttpCode(200)
  @Post('refresh')
  refresh(@Body(new ZodPipe(refreshSchema)) body: z.infer<typeof refreshSchema>, @Headers('user-agent') userAgent?: string) {
    return this.auth.refresh(body.refreshToken, userAgent);
  }

  @Public()
  @HttpCode(204)
  @Post('logout')
  async logout(@Body(new ZodPipe(refreshSchema)) body: z.infer<typeof refreshSchema>): Promise<void> {
    await this.auth.logout(body.refreshToken);
  }

  @Throttle(AUTH_LIMIT)
  @HttpCode(204)
  @Post('change-password')
  async changePassword(@CurrentUser() user: AuthUser, @Body(new ZodPipe(changePasswordSchema)) body: z.infer<typeof changePasswordSchema>, @Ip() ip: string | undefined): Promise<void> {
    await this.auth.changePassword(user.id, body.currentPassword, body.newPassword, ip);
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(200)
  @Post('change-email')
  changeEmail(@CurrentUser() user: AuthUser, @Body(new ZodPipe(changeEmailSchema)) body: z.infer<typeof changeEmailSchema>, @Ip() ip: string | undefined): Promise<{ sent: boolean }> {
    return this.emailChanges.request(user.id, body.currentPassword, body.newEmail, ip);
  }

  @Get('change-email')
  pendingEmailChange(@CurrentUser() user: AuthUser): Promise<{ newEmail: string | null }> {
    return this.emailChanges.pending(user.id);
  }

  @HttpCode(204)
  @Delete('change-email')
  cancelEmailChange(@CurrentUser() user: AuthUser): Promise<void> {
    return this.emailChanges.cancel(user.id);
  }

  @AllowUnverified()
  @Get('session')
  session(@CurrentUser() user: AuthUser, @Headers('x-app-platform') platform?: string, @Headers('x-app-version') appVersion?: string) {
    // Called on every app start, so this keeps the athlete's platform and app version current.
    this.auth.recordClient(user.id, clientInfo(platform, appVersion));
    return this.auth.sessionUser(user.id);
  }

  @Public()
  @Throttle(AUTH_LIMIT)
  @HttpCode(204)
  @Post('request-password-reset')
  requestPasswordReset(@Body(new ZodPipe(requestResetSchema)) body: z.infer<typeof requestResetSchema>): Promise<void> {
    return this.auth.requestPasswordReset(body.email);
  }

  @Public()
  @Throttle(AUTH_LIMIT)
  @HttpCode(204)
  @Post('reset-password')
  resetPassword(@Body(new ZodPipe(resetPasswordSchema)) body: z.infer<typeof resetPasswordSchema>): Promise<void> {
    return this.auth.resetPassword(body.token, body.password);
  }

  @Public()
  @Throttle(AUTH_LIMIT)
  @HttpCode(204)
  @Post('verify-email')
  verifyEmail(@Body(new ZodPipe(tokenSchema)) body: z.infer<typeof tokenSchema>): Promise<void> {
    return this.auth.verifyEmail(body.token);
  }

  @AllowUnverified()
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @HttpCode(200)
  @Post('resend-verification')
  resendVerification(@CurrentUser() user: AuthUser): ReturnType<AuthService['resendVerification']> {
    return this.auth.resendVerification(user.id);
  }
}
