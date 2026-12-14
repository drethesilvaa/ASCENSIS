import { z } from 'zod';
import { codeSchema } from '../referrals/codes.js';

export const email = z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address.').max(254));

/** At least 10 characters. Length beats composition rules; a 128 cap bounds hashing cost. */
export const password = z.string().min(10, 'Use at least 10 characters.').max(128, 'Use at most 128 characters.');

export const registerSchema = z.object({
  email,
  password,
  displayName: z.string().trim().min(2, 'Use at least 2 characters.').max(40),
  utcOffsetMinutes: z.number().int().min(-720).max(840).default(0),
  timezone: z.string().max(64).default('UTC'),
  /** Optional creator code (influencer promo). Unknown codes are refused so a typo is not silently lost. */
  referralCode: z.union([z.literal(''), codeSchema]).nullish(),
  /**
   * Also join the creator's club. Off unless the person ticks it: joining shows
   * their character name to the creator, so it is their choice, never a default.
   */
  joinCreatorClub: z.boolean().default(false),
});

export const loginSchema = z.object({ email, password: z.string().min(1).max(128) });
export const refreshSchema = z.object({ refreshToken: z.string().min(20).max(2048) });
export const changePasswordSchema = z.object({ currentPassword: z.string().min(1).max(128), newPassword: password });
export const changeEmailSchema = z.object({ newEmail: email, currentPassword: z.string().min(1).max(128) });
export const tokenSchema = z.object({ token: z.string().min(20).max(256) });
export const requestResetSchema = z.object({ email });
export const resetPasswordSchema = z.object({ token: z.string().min(20).max(256), password });

export type RegisterDto = z.infer<typeof registerSchema>;
export type LoginDto = z.infer<typeof loginSchema>;
