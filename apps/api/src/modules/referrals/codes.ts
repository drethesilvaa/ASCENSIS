import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import type { Tx } from '../../common/prisma.service.js';

/** Creator codes are matched without case or surrounding spaces: " maria " is MARIA. */
export const normaliseCode = (code: string): string => code.trim().toUpperCase();

/** What a creator code may look like: 3–20 letters and digits. */
export const CODE = /^[A-Z0-9]{3,20}$/;

export const codeSchema = z.string().trim().max(40).transform(normaliseCode).pipe(z.string().regex(CODE, 'Creator codes are 3–20 letters and digits.'));

/** A code can still be added this long after the account was created. Then it is locked. */
export const REFERRAL_WINDOW_DAYS = 7;

export const hashReportToken = (token: string): string => createHash('sha256').update(token).digest('hex');
export const newReportToken = (): string => randomBytes(32).toString('base64url');

/**
 * Mark a referral milestone the first time it happens. Call it where the milestone
 * happens (email verified, profile set up, first store purchase): the Referral row
 * keeps it after the account is deleted, so the creator keeps the credit.
 * No-op for accounts without a creator code.
 */
export function markReferral(db: Pick<Tx, 'referral'>, userId: string, milestone: 'verifiedAt' | 'setUpAt' | 'firstPaidAt', at = new Date()) {
  return db.referral.updateMany({ where: { userId, [milestone]: null }, data: { [milestone]: at } });
}

/** The active creator with this code, or null. */
export async function findActiveInfluencer(db: Pick<Tx, 'influencer'>, code: string) {
  const normalised = normaliseCode(code);
  if (!CODE.test(normalised)) return null;
  return db.influencer.findFirst({ where: { code: normalised, active: true }, select: { id: true, code: true, name: true, club: { select: { id: true, name: true, ownerId: true } } } });
}
