import { Throttle } from '@nestjs/throttler';
import { addDays, BONUS_QUEST_KEYS, conditionProgress, isBonusQuest, questWindow, withParams, type AchievementCondition, type AchievementFacts, type QuestParams } from '@ascensis/engine';
import { Feature } from '../../common/features.js';
import { Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { type AuthUser, CurrentUser } from '../../common/auth.js';
import { todayFor } from '../../common/dates.js';
import { PrismaService } from '../../common/prisma.service.js';
import { ProgressionService } from '../progression/progression.service.js';
import { friendQuestShares, friendWeek } from '../progression/friend-quests.js';
import { toAthleteProfile } from '../progression/mappers.js';
import { QUEST_SLOTS, regularDailyKeys, toEngineQuest } from '../progression/quest-sync.js';
import { cardsFor, friendIds, type PlayerCard } from '../social/players.js';
import { activeGoalKeys, guildGoalTarget } from '../social/guild-rules.js';

/** How many friend faces each quest carries; the rest are only counted. */
const FRIEND_FACES = 3;

@Controller()
export class QuestsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly progression: ProgressionService,
  ) {}

  /** The athlete's current quests, grouped by category, plus collective goals. */
  @Get('quests')
  async list(@CurrentUser() user: AuthUser) {
    await this.progression.ensureFresh(user.id);
    await this.progression.ensureFriendQuest(user.id);
    const profile = await this.prisma.profile.findUniqueOrThrow({ where: { userId: user.id } });
    const today = todayFor(profile.utcOffsetMinutes);

    const rows = await this.prisma.userQuest.findMany({
      where: { userId: user.id, OR: [{ status: { in: ['active', 'completed'] } }, { status: 'claimed', windowEnd: { gte: today } }] },
      include: { quest: true },
      orderBy: [{ windowEnd: 'asc' }, { createdAt: 'asc' }],
    });
    const open = rows
      // Milestones already claimed are history, not open quests.
      .filter((q) => !(q.quest.category === 'milestone' && q.status === 'claimed'));
    // Gentle quests are private: never matched against friends' quests, in either direction.
    const friendsDone = await this.friendsWhoFinished(user.id, open.filter((q) => q.quest.category !== 'gentle'));
    const view = open
      .map((q) => {
        const def = toEngineQuest(q.quest);
        const params = q.params as QuestParams | null;
        const objective = withParams(def.objective, params);
        const adaptive = objective.kind === 'step_days' && Boolean(params?.steps);
        return {
        id: q.id,
        key: q.questKey,
        category: q.quest.category,
        title: q.quest.title,
        description: adaptive && objective.kind === 'step_days' ? `Take ${objective.steps.toLocaleString('en-US')} steps today, a little above your recent average.` : q.quest.description,
        objective,
        /** The target was set from the athlete's own history. */
        adaptive,
        bonus: isBonusQuest(def),
        lore: q.quest.lore,
        reward: q.quest.reward,
        status: q.status,
        progress: q.progress,
        target: q.target,
        windowStart: q.windowStart,
        windowEnd: q.windowEnd,
        disciplineKey: q.quest.disciplineKey,
        friendsDone: friendsDone.get(`${q.questKey}|${q.periodKey}`) ?? { total: 0, players: [] },
        };
      });

    const memberships = await this.prisma.guildMember.findMany({ where: { userId: user.id }, orderBy: { joinedAt: 'asc' }, include: { guild: { select: { id: true, name: true, tag: true, goalKeys: true, nextGoalKeys: true, nextGoalsFrom: true, _count: { select: { members: true } } } } } });
    const definitions = await this.prisma.questDefinition.findMany({ where: { active: true, category: { in: memberships.length ? ['guild', 'community'] : ['community'] } } });
    // Community quests are shared by the realm; guild quests run once per guild you are in.
    // Each guild works on the two goals its leader picked, sized to its membership.
    const targets: { def: (typeof definitions)[number]; scope: 'guild' | 'community'; scopeId: string; guild: { id: string; name: string; tag: string } | null; members?: number }[] = [];
    for (const def of definitions) {
      if (def.category === 'guild') {
        for (const m of memberships) {
          if (activeGoalKeys(m.guild, today).includes(def.key)) targets.push({ def, scope: 'guild', scopeId: m.guildId, guild: { id: m.guild.id, name: m.guild.name, tag: m.guild.tag }, members: m.guild._count.members });
        }
      } else targets.push({ def, scope: 'community', scopeId: 'common_realm', guild: null });
    }
    const collective = [];
    for (const { def, scope, scopeId, guild, members } of targets) {
      const engine = toEngineQuest(def);
      const window = questWindow(engine, today);
      const where = { scope, scopeId, questKey: def.key, periodKey: window.periodKey };
      const [total, mine, contributors] = await Promise.all([
        this.prisma.collectiveContribution.aggregate({ where, _sum: { amount: true } }),
        this.prisma.collectiveContribution.findFirst({ where: { ...where, userId: user.id } }),
        this.prisma.collectiveContribution.count({ where: { ...where, amount: { gt: 0 } } }),
      ]);
      const target = scope === 'guild' ? guildGoalTarget(engine.objective, members ?? 1) : ((engine.objective as { target?: number }).target ?? 0);
      const progress = Math.min(target, total._sum.amount ?? 0);
      collective.push({
        key: def.key, scope, scopeId, guild, category: def.category, title: def.title, description: def.description, lore: def.lore, reward: def.reward,
        progress, target, myContribution: mine?.amount ?? 0, contributors, completed: progress >= target, windowStart: window.start, windowEnd: window.end,
      });
    }

    // ── bonus quests for the current day and week ──
    const set = view.find((q) => q.key === BONUS_QUEST_KEYS.set && q.windowStart === today) ?? null;
    const stampQuest = view.find((q) => q.key === BONUS_QUEST_KEYS.stamps && q.windowStart <= today && q.windowEnd >= today) ?? null;
    const dailyKeys = regularDailyKeys((await this.prisma.questDefinition.findMany({ where: { category: 'daily' } })).map(toEngineQuest));
    let stamps = null;
    if (stampQuest) {
      const done = await this.prisma.userQuest.findMany({
        where: { userId: user.id, questKey: { in: [...dailyKeys] }, periodKey: { gte: stampQuest.windowStart, lte: stampQuest.windowEnd }, swappedAt: null, completedAt: { not: null } },
        select: { periodKey: true },
      });
      const stamped = new Set(done.map((d) => d.periodKey));
      stamps = { ...stampQuest, days: Array.from({ length: 7 }, (_, i) => addDays(stampQuest.windowStart, i)).map((date) => ({ date, stamped: stamped.has(date) })) };
    }
    const swapsUsed = await this.prisma.userQuest.count({ where: { userId: user.id, periodKey: today, swappedAt: { not: null } } });

    // ── this week's friend quest ──
    const week = friendWeek(today);
    const membership = await this.prisma.friendQuestMember.findUnique({ where: { periodKey_userId: { periodKey: week.periodKey, userId: user.id } }, include: { pair: { include: { members: true } } } });
    const friendView = membership ? view.find((q) => q.key === membership.pair.questKey && q.windowStart === week.start) : undefined;
    const partnerId = membership?.pair.members.find((m) => m.userId !== user.id)?.userId;
    let friendQuest = null;
    if (membership && friendView && partnerId) {
      const def = toEngineQuest(await this.prisma.questDefinition.findUniqueOrThrow({ where: { key: membership.pair.questKey } }));
      const [{ shares }, cards] = await Promise.all([
        friendQuestShares(this.prisma, def, week, [user.id, partnerId], toAthleteProfile(profile)),
        cardsFor(this.prisma, [partnerId]),
      ]);
      const partner = cards.get(partnerId);
      if (partner) friendQuest = { quest: friendView, partner, mine: shares.get(user.id) ?? 0, theirs: shares.get(partnerId) ?? 0 };
    }

    // Current bonus and friend quests have their own places; leftovers from past periods stay claimable in the lists.
    const placed = new Set([set?.id, stampQuest?.id, friendQuest?.quest.id].filter(Boolean));
    const listed = view.filter((q) => !placed.has(q.id));
    const of = (...categories: string[]) => listed.filter((q) => categories.includes(q.category));
    // Easiest first: a quick first win starts the day.
    const daily = of('daily').sort((a, b) => (a.reward as { xp: number }).xp - (b.reward as { xp: number }).xp);
    return {
      // Gentle quests sit beside the dailies in their own list: never counted in the daily set.
      // Older app builds ignore this field and do not show them (they cannot ask for one either).
      today, daily, gentle: of('gentle'), weekly: of('weekly', 'friends'), monthly: of('monthly'), milestones: of('milestone'), events: of('event'), collective,
      bonus: { set, stamps },
      dailySwap: { left: Math.max(0, QUEST_SLOTS.dailySwaps - swapsUsed) },
      friendQuest,
    };
  }

  /**
   * Friends who finished the same quest in the same window, keyed by
   * `questKey|periodKey`. Only friends who share their recognition appear;
   * muted and blocked athletes never do. Most recent finishers come first.
   */
  private async friendsWhoFinished(userId: string, quests: { questKey: string; periodKey: string }[]) {
    const out = new Map<string, { total: number; players: PlayerCard[] }>();
    const friends = await friendIds(this.prisma, userId);
    if (friends.length === 0 || quests.length === 0) return out;
    const [sharing, mutes, blocks] = await Promise.all([
      this.prisma.profile.findMany({ where: { userId: { in: friends }, publicRecognition: true }, select: { userId: true } }),
      this.prisma.mute.findMany({ where: { muterId: userId, mutedId: { in: friends } }, select: { mutedId: true } }),
      this.prisma.block.findMany({ where: { OR: [{ blockerId: userId, blockedId: { in: friends } }, { blockedId: userId, blockerId: { in: friends } }] }, select: { blockerId: true, blockedId: true } }),
    ]);
    const hidden = new Set([...mutes.map((m) => m.mutedId), ...blocks.map((b) => (b.blockerId === userId ? b.blockedId : b.blockerId))]);
    const visible = sharing.map((p) => p.userId).filter((id) => !hidden.has(id));
    if (visible.length === 0) return out;

    const wanted = new Set(quests.map((q) => `${q.questKey}|${q.periodKey}`));
    const finished = await this.prisma.userQuest.findMany({
      where: {
        userId: { in: visible },
        questKey: { in: [...new Set(quests.map((q) => q.questKey))].filter((k) => !k.startsWith('gentle_')) },
        periodKey: { in: [...new Set(quests.map((q) => q.periodKey))] },
        completedAt: { not: null },
      },
      select: { userId: true, questKey: true, periodKey: true },
      orderBy: { completedAt: 'desc' },
    });
    const byQuest = new Map<string, string[]>();
    for (const f of finished) {
      const key = `${f.questKey}|${f.periodKey}`;
      if (!wanted.has(key)) continue;
      byQuest.set(key, [...(byQuest.get(key) ?? []), f.userId]);
    }
    const faces = [...new Set([...byQuest.values()].flatMap((ids) => ids.slice(0, FRIEND_FACES)))];
    const cards = await cardsFor(this.prisma, faces);
    for (const [key, ids] of byQuest) {
      out.set(key, { total: ids.length, players: ids.slice(0, FRIEND_FACES).flatMap((id) => cards.get(id) ?? []) });
    }
    return out;
  }

  /** Claim every completed quest at once. */
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Feature('quest_claims')
  @Post('quests/claim-all')
  async claimAll(@CurrentUser() user: AuthUser) {
    const outcome = await this.progression.claimAllQuests(user.id);
    return { claimed: outcome.claimed, progress: { events: outcome.events, xp: outcome.xp, level: outcome.level, power: outcome.power, rank: outcome.rank } };
  }

  /** Swap one of today's unfinished daily quests for another (once a day). */
  @Post('quests/:id/swap')
  async swap(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const outcome = await this.progression.swapDailyQuest(user.id, id);
    return { progress: { events: outcome.events, xp: outcome.xp, level: outcome.level, power: outcome.power, rank: outcome.rank } };
  }

  /** Claim the reward of a completed quest. */
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Feature('quest_claims')
  @Post('quests/:id/claim')
  async claim(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const outcome = await this.progression.claimQuest(user.id, id);
    return { claimed: outcome.claimed, progress: { events: outcome.events, xp: outcome.xp, level: outcome.level, power: outcome.power, rank: outcome.rank } };
  }

  @Get('achievements')
  async achievements(@CurrentUser() user: AuthUser) {
    const [definitions, unlocked, character] = await Promise.all([
      this.prisma.achievementDefinition.findMany({ where: { active: true }, orderBy: [{ category: 'asc' }, { xp: 'asc' }] }),
      this.prisma.userAchievement.findMany({ where: { userId: user.id } }),
      this.prisma.character.findUnique({ where: { userId: user.id }, select: { achievementFacts: true } }),
    ]);
    const facts = character?.achievementFacts as unknown as AchievementFacts | null;
    const byKey = new Map(unlocked.map((u) => [u.key, u.unlockedAt]));
    return {
      unlocked: unlocked.length,
      total: definitions.length,
      items: definitions.map((d) => ({
        key: d.key, title: d.title, description: d.description, category: d.category, xp: d.xp, icon: d.icon,
        condition: d.condition as unknown as AchievementCondition, unlockedAt: byKey.get(d.key) ?? null,
        // Additive: `current` of `target` for counted conditions, so older app versions simply ignore it.
        progress: facts ? conditionProgress(d.condition as unknown as AchievementCondition, facts) : null,
      })),
    };
  }
}
