import { NotFoundException } from '@nestjs/common';
import type { Tx } from '../../common/prisma.service.js';

/**
 * What blocking and muting mean, enforced wherever two athletes meet.
 *
 * Block (either direction): the two cannot see each other's profile, find each
 * other in search, send friend requests, start rivalries or receive
 * organisation invitations from each other. Blocking also ends an existing
 * friendship and cancels pending rivalries between them. The blocked athlete is
 * never told; to them it looks like the other account does not exist.
 *
 * Mute (one direction): the muter stops getting notifications caused by the
 * muted athlete, and the muted athlete's workouts leave the muter's friends
 * feed. Nothing else changes, and the muted athlete is not told.
 */

/** True when either athlete has blocked the other. */
export async function isBlockedBetween(db: Tx, a: string, b: string): Promise<boolean> {
  if (a === b) return false;
  const found = await db.block.findFirst({ where: { OR: [{ blockerId: a, blockedId: b }, { blockerId: b, blockedId: a }] }, select: { blockerId: true } });
  return found !== null;
}

/** Throws the same "not found" a missing account gives, so a block is never revealed. */
export async function assertNotBlocked(db: Tx, a: string, b: string, message = 'Athlete not found.'): Promise<void> {
  if (await isBlockedBetween(db, a, b)) throw new NotFoundException(message);
}

/**
 * Of `recipientIds`, the ones who should not hear from `actorId`: they muted
 * the actor, or a block stands between them.
 */
export async function silencedRecipients(db: Tx, actorId: string, recipientIds: readonly string[]): Promise<Set<string>> {
  if (recipientIds.length === 0) return new Set();
  const [mutes, blocks] = await Promise.all([
    db.mute.findMany({ where: { mutedId: actorId, muterId: { in: [...recipientIds] } }, select: { muterId: true } }),
    db.block.findMany({ where: { OR: [{ blockerId: actorId, blockedId: { in: [...recipientIds] } }, { blockedId: actorId, blockerId: { in: [...recipientIds] } }] }, select: { blockerId: true, blockedId: true } }),
  ]);
  return new Set([...mutes.map((m) => m.muterId), ...blocks.map((b) => (b.blockerId === actorId ? b.blockedId : b.blockerId))]);
}
