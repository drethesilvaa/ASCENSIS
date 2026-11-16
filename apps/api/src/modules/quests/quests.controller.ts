import { questWindow, type AchievementCondition } from '@ascensis/engine';
import { Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { type AuthUser, CurrentUser } from '../../common/auth.js';
import { todayFor } from '../../common/dates.js';
import { PrismaService } from '../../common/prisma.service.js';
import { ProgressionService } from '../progression/progression.service.js';
import { toEngineQuest } from '../progression/quest-sync.js';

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
    const profile = await this.prisma.profile.findUniqueOrThrow({ where: { userId: user.id } });
    const today = todayFor(profile.utcOffsetMinutes);

    const rows = await this.prisma.userQuest.findMany({
      where: { userId: user.id, OR: [{ status: { in: ['active', 'completed'] } }, { status: 'claimed', windowEnd: { gte: today } }] },
      include: { quest: true },
      orderBy: [{ windowEnd: 'asc' }, { createdAt: 'asc' }],
    });
    const view = rows
      // Milestones already claimed are history, not open quests.
      .filter((q) => !(q.quest.category === 'milestone' && q.status === 'claimed'))
      .map((q) => ({
        id: q.id,
        key: q.questKey,
        category: q.quest.category,
        title: q.quest.title,
        description: q.quest.description,
        lore: q.quest.lore,
        reward: q.quest.reward,
        status: q.status,
        progress: q.progress,
        target: q.target,
        windowStart: q.windowStart,
        windowEnd: q.windowEnd,
        disciplineKey: q.quest.disciplineKey,
      }));

    const memberships = await this.prisma.guildMember.findMany({ where: { userId: user.id }, orderBy: { joinedAt: 'asc' }, include: { guild: { select: { id: true, name: true, tag: true } } } });
    const definitions = await this.prisma.questDefinition.findMany({ where: { active: true, category: { in: memberships.length ? ['guild', 'community'] : ['community'] } } });
    // Community quests are shared by the realm; guild quests run once per guild you are in.
    const targets: { def: (typeof definitions)[number]; scope: 'guild' | 'community'; scopeId: string; guild: { id: string; name: string; tag: string } | null }[] = [];
    for (const def of definitions) {
      if (def.category === 'guild') for (const m of memberships) targets.push({ def, scope: 'guild', scopeId: m.guildId, guild: m.guild });
      else targets.push({ def, scope: 'community', scopeId: 'common_realm', guild: null });
    }
    const collective = [];
    for (const { def, scope, scopeId, guild } of targets) {
      const engine = toEngineQuest(def);
      const window = questWindow(engine, today);
      const where = { scope, scopeId, questKey: def.key, periodKey: window.periodKey };
      const [total, mine, contributors] = await Promise.all([
        this.prisma.collectiveContribution.aggregate({ where, _sum: { amount: true } }),
        this.prisma.collectiveContribution.findFirst({ where: { ...where, userId: user.id } }),
        this.prisma.collectiveContribution.count({ where: { ...where, amount: { gt: 0 } } }),
      ]);
      const target = (engine.objective as { target?: number }).target ?? 0;
      const progress = Math.min(target, total._sum.amount ?? 0);
      collective.push({
        key: def.key, scope, scopeId, guild, category: def.category, title: def.title, description: def.description, lore: def.lore, reward: def.reward,
        progress, target, myContribution: mine?.amount ?? 0, contributors, completed: progress >= target, windowStart: window.start, windowEnd: window.end,
      });
    }

    const of = (category: string) => view.filter((q) => q.category === category);
    return { today, daily: of('daily'), weekly: of('weekly'), monthly: of('monthly'), milestones: of('milestone'), events: of('event'), collective };
  }

  /** Claim the reward of a completed quest. */
  @Post('quests/:id/claim')
  async claim(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const outcome = await this.progression.claimQuest(user.id, id);
    return { claimed: outcome.claimed, progress: { events: outcome.events, xp: outcome.xp, level: outcome.level, power: outcome.power, rank: outcome.rank } };
  }

  @Get('achievements')
  async achievements(@CurrentUser() user: AuthUser) {
    const [definitions, unlocked] = await Promise.all([
      this.prisma.achievementDefinition.findMany({ where: { active: true }, orderBy: [{ category: 'asc' }, { xp: 'asc' }] }),
      this.prisma.userAchievement.findMany({ where: { userId: user.id } }),
    ]);
    const byKey = new Map(unlocked.map((u) => [u.key, u.unlockedAt]));
    return {
      unlocked: unlocked.length,
      total: definitions.length,
      items: definitions.map((d) => ({
        key: d.key, title: d.title, description: d.description, category: d.category, xp: d.xp, icon: d.icon,
        condition: d.condition as unknown as AchievementCondition, unlockedAt: byKey.get(d.key) ?? null,
      })),
    };
  }
}
