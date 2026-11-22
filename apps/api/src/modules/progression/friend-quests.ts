import { evaluateObjective, questSafetyIssues, questWindow, seededPick, type ActivityRecord, type AthleteProfile, type QuestDefinition as EngineQuest, type QuestWindow } from '@ascensis/engine';
import type { Tx } from '../../common/prisma.service.js';
import { friendIds } from '../social/players.js';
import { toEngineActivity } from './mappers.js';
import { applyEvaluation, toEngineQuest } from './quest-sync.js';
import type { SyncContext } from './types.js';

/** The current week's friend-quest window. */
export const friendWeek = (today: string): QuestWindow => questWindow({ category: 'friends', key: '' }, today);

async function weekActivities(tx: Tx, userId: string, window: QuestWindow): Promise<ActivityRecord[]> {
  const rows = await tx.activity.findMany({
    where: { userId, deletedAt: null, status: 'accepted', localDate: { gte: window.start, lte: window.end } },
    include: { sets: true },
  });
  return rows.map(toEngineActivity);
}

/**
 * Each member's share of a friend quest this week. The quest counts the sum,
 * capped at the target. Only accepted activities count, as for any quest.
 */
export async function friendQuestShares(
  tx: Tx,
  def: Pick<EngineQuest, 'objective'>,
  window: QuestWindow,
  memberIds: readonly string[],
  profile: AthleteProfile,
  known: ReadonlyMap<string, readonly ActivityRecord[]> = new Map(),
): Promise<{ shares: Map<string, number>; progress: number; target: number; completed: boolean }> {
  const shares = new Map<string, number>();
  let target = 0;
  for (const id of memberIds) {
    const activities = known.get(id) ?? (await weekActivities(tx, id, window));
    const result = evaluateObjective(def.objective, window, { activities, assessments: [], records: [], profile });
    shares.set(id, result.progress);
    target = result.target;
  }
  const progress = Math.min(target, [...shares.values()].reduce((a, b) => a + b, 0));
  return { shares, progress, target, completed: target > 0 && progress >= target };
}

/**
 * Pair the athlete with one friend for the week, if neither is paired yet.
 * Both must share their recognition with friends; blocked athletes are never
 * paired. Inserts use ON CONFLICT so two friends syncing at the same moment
 * cannot end up in two pairs.
 */
export async function pairUp(ctx: SyncContext, window: QuestWindow): Promise<boolean> {
  const { tx, userId } = ctx;
  const defs = (await tx.questDefinition.findMany({ where: { active: true, category: 'friends' } }))
    .map(toEngineQuest)
    .filter((d) => questSafetyIssues(d).length === 0)
    .sort((a, b) => a.key.localeCompare(b.key));
  if (defs.length === 0) return false;
  const me = await tx.profile.findUnique({ where: { userId }, select: { publicRecognition: true } });
  if (!me?.publicRecognition) return false;
  const friends = await friendIds(tx, userId);
  if (friends.length === 0) return false;

  const [sharing, blocks, taken] = await Promise.all([
    tx.profile.findMany({ where: { userId: { in: friends }, publicRecognition: true }, select: { userId: true } }),
    tx.block.findMany({ where: { OR: [{ blockerId: userId, blockedId: { in: friends } }, { blockedId: userId, blockerId: { in: friends } }] }, select: { blockerId: true, blockedId: true } }),
    tx.friendQuestMember.findMany({ where: { periodKey: window.periodKey, userId: { in: friends } }, select: { userId: true } }),
  ]);
  const excluded = new Set([...blocks.flatMap((b) => [b.blockerId, b.blockedId]), ...taken.map((t) => t.userId)]);
  const candidates = sharing.map((p) => p.userId).filter((id) => !excluded.has(id)).sort();
  const [partner] = seededPick(candidates, 1, `${userId}:${window.periodKey}:partner`);
  if (!partner) return false;
  const [def] = seededPick(defs, 1, `${[userId, partner].sort().join(':')}:${window.periodKey}`);
  if (!def) return false;

  const pair = await tx.friendQuestPair.create({ data: { periodKey: window.periodKey, questKey: def.key } });
  const joined = await tx.$queryRaw<{ userId: string }[]>`
    INSERT INTO "FriendQuestMember" ("pairId", "userId", "periodKey")
    VALUES (${pair.id}::uuid, ${userId}::uuid, ${window.periodKey}), (${pair.id}::uuid, ${partner}::uuid, ${window.periodKey})
    ON CONFLICT ("periodKey", "userId") DO NOTHING
    RETURNING "userId"`;
  if (joined.length < 2) {
    // One of the two was paired elsewhere in the meantime.
    await tx.friendQuestPair.delete({ where: { id: pair.id } });
    return false;
  }

  for (const id of [userId, partner]) {
    await tx.userQuest.upsert({
      where: { userId_questKey_periodKey: { userId: id, questKey: def.key, periodKey: window.periodKey } },
      create: { userId: id, questKey: def.key, periodKey: window.periodKey, target: (def.objective as { target: number }).target, windowStart: window.start, windowEnd: window.end },
      update: {},
    });
  }
  const names = await tx.character.findMany({ where: { userId: { in: [userId, partner] } }, select: { userId: true, name: true } });
  const nameOf = (id: string) => names.find((n) => n.userId === id)?.name ?? 'A friend';
  ctx.notifications.push({ userId: partner, category: 'quest', title: 'New friend quest', body: `You and ${nameOf(userId)} share a quest this week: ${def.title}.`, data: { screen: 'quests' }, actorId: userId });
  return true;
}

/**
 * Pair the athlete for the week if needed, then evaluate the shared quest for
 * both members from both members' activities. Paused athletes are not paired.
 */
export async function syncFriendQuest(ctx: SyncContext, opts: { paused: boolean }): Promise<void> {
  const { tx, userId, today } = ctx;
  const window = friendWeek(today);
  const find = () => tx.friendQuestMember.findUnique({ where: { periodKey_userId: { periodKey: window.periodKey, userId } }, include: { pair: { include: { members: true } } } });
  let member = await find();
  if (!member && !opts.paused && (await pairUp(ctx, window))) member = await find();
  if (!member || member.pair.members.length < 2) return;

  const row = await tx.questDefinition.findUnique({ where: { key: member.pair.questKey } });
  if (!row) return;
  const def = toEngineQuest(row);
  const memberIds = member.pair.members.map((m) => m.userId);
  const own = ctx.activities.filter((a) => a.localDate >= window.start && a.localDate <= window.end);
  const { progress, completed } = await friendQuestShares(tx, def, window, memberIds, ctx.profile, new Map([[userId, own]]));

  const quests = await tx.userQuest.findMany({ where: { questKey: def.key, periodKey: window.periodKey, userId: { in: memberIds }, status: { in: ['active', 'completed', 'claimed'] } } });
  for (const quest of quests) await applyEvaluation(ctx, quest, def, progress, completed, 'An activity that counted toward your shared quest was changed or removed.');
}
