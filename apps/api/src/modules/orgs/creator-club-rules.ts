import type { Tx } from '../../common/prisma.service.js';
import { isMinor } from '../social/guild-rules.js';

/**
 * A creator who hides from minors has no minors in their club. Joining with the
 * code checks this, but sign-up can't (no birth year yet), so it is checked again
 * whenever a birth year is saved.
 */
export async function leaveClubsClosedToMinors(db: Tx, userId: string): Promise<void> {
  const profile = await db.profile.findUnique({ where: { userId }, select: { birthYear: true } });
  if (!isMinor(profile?.birthYear)) return;
  const memberships = await db.organisationMember.findMany({
    where: { userId, organisation: { influencer: { isNot: null }, ownerId: { not: userId } } },
    select: { organisationId: true, organisation: { select: { owner: { select: { profile: { select: { birthYear: true, hideFromMinors: true } } } } } } },
  });
  const closed = memberships.filter(({ organisation: { owner: { profile: owner } } }) => owner?.hideFromMinors && !isMinor(owner.birthYear)).map((m) => m.organisationId);
  if (closed.length > 0) await db.organisationMember.deleteMany({ where: { userId, organisationId: { in: closed } } });
}

/** A block between a creator and a member ends that membership, whichever of them blocked. */
export function endCreatorClubMemberships(db: Tx, a: string, b: string) {
  return db.organisationMember.deleteMany({
    where: { OR: [{ userId: a, organisation: { ownerId: b, influencer: { isNot: null } } }, { userId: b, organisation: { ownerId: a, influencer: { isNot: null } } }] },
  });
}
