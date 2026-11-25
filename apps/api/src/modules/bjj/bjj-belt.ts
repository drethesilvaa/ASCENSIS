import { currentGrade, getDiscipline, type BjjSession } from '@ascensis/engine';
import type { Tx } from '../../common/prisma.service.js';
import { toGradeRecord } from '../assessments/belts.js';
import { friendIds } from '../social/players.js';

/** The athlete's BJJ belt at an instant (now by default), for the snapshot a session keeps. */
export async function currentBjjBelt(db: Tx, userId: string, at?: Date): Promise<{ stepKey: string; stripes: number } | null> {
  const discipline = getDiscipline('bjj');
  if (!discipline) return null;
  const rows = await db.milestone.findMany({ where: { userId, kind: 'belt', disciplineKey: 'bjj', deletedAt: null, ...(at ? { achievedAt: { lte: at } } : {}) }, include: { assessments: { select: { status: true } } } });
  const grade = currentGrade(discipline, rows.map(toGradeRecord));
  return grade ? { stepKey: grade.stepKey, stripes: grade.stripes } : null;
}

/**
 * BJJ details as stored: the server's snapshot of the belt worn on the day of
 * the session, and a partner link only for an actual friend.
 */
export async function storedBjj(db: Tx, userId: string, bjj: BjjSession | null | undefined, opts: { at?: Date; keepBelt?: BjjSession['belt'] } = {}): Promise<BjjSession> {
  const belt = opts.keepBelt !== undefined ? opts.keepBelt : await currentBjjBelt(db, userId, opts.at);
  const rolls = bjj?.rolls ?? [];
  const linked = rolls.some((r) => r.partnerUserId);
  const friends = linked ? new Set(await friendIds(db, userId)) : new Set<string>();
  return {
    ...bjj,
    ...(bjj?.rolls ? { rolls: rolls.map((r) => ({ ...r, partnerUserId: r.partnerUserId && friends.has(r.partnerUserId) ? r.partnerUserId : null })) } : {}),
    belt,
  };
}
