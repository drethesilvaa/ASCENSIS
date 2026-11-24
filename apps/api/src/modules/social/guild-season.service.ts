import { addDays, getGuildLeague, GUILD_MIN_RANKED_MEMBERS, guildStreakNeeded, leagueOutcome, weekStart } from '@ascensis/engine';
import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service.js';
import { NotificationsService, type NewNotification } from '../notifications/notifications.service.js';
import { ProgressionService } from '../progression/progression.service.js';
import { duelScores } from './guild-duels.controller.js';
import { guildWeekStats, logGuild } from './guild-rules.js';

/** A week (or duel) settles once its last day has ended everywhere on Earth. */
const SETTLE_LAG_MS = 14 * 3_600_000;
/** A duel challenge nobody answers lapses after this long. */
const PENDING_DUEL_MS = 3 * 86_400_000;

/**
 * The guild calendar, run by the scheduler after athletes are refreshed:
 * settles last week's leagues and streaks, settles finished duels, and lets
 * unanswered duel challenges lapse. Everything is written once (GuildWeek is
 * keyed by guild and week; a duel only leaves "active" once), so overlapping
 * ticks change nothing. Rewards are paid by each athlete's own recalculation.
 */
@Injectable()
export class GuildSeasonService {
  private readonly logger = new Logger('GuildSeason');

  constructor(private readonly prisma: PrismaService, private readonly progression: ProgressionService, private readonly notifications: NotificationsService) {}

  async runOnce(now: Date = new Date()): Promise<{ guildWeeks: number; duels: number }> {
    const pay = new Set<string>();
    let guildWeeks = 0;
    let duels = 0;
    try { guildWeeks = await this.settleWeek(now, pay); }
    catch (error) { this.logger.error(`League settlement failed: ${(error as Error).message}`); }
    try { duels = await this.settleDuels(now, pay); }
    catch (error) { this.logger.error(`Duel settlement failed: ${(error as Error).message}`); }
    await this.prisma.guildDuel.updateMany({ where: { status: 'pending', createdAt: { lt: new Date(now.getTime() - PENDING_DUEL_MS) } }, data: { status: 'cancelled', respondedAt: now } });
    for (const userId of pay) {
      try { await this.progression.recalculate(userId, { type: 'guild_settled' }); }
      catch (error) { this.logger.error(`Guild payout failed for ${userId}: ${(error as Error).message}`); }
    }
    return { guildWeeks, duels };
  }

  /** The most recent Monday–Sunday week that has fully ended everywhere. */
  static lastSettleableWeek(now: Date): string {
    const cutoff = new Date(now.getTime() - SETTLE_LAG_MS).toISOString().slice(0, 10);
    return addDays(weekStart(cutoff), -7);
  }

  private async settleWeek(now: Date, pay: Set<string>): Promise<number> {
    const start = GuildSeasonService.lastSettleableWeek(now);
    const end = addDays(start, 6);
    if (await this.prisma.guildWeek.findFirst({ where: { weekStart: start }, select: { guildId: true } })) return 0;

    const guilds = await this.prisma.guild.findMany({ where: { createdAt: { lt: new Date(`${addDays(end, 1)}T00:00:00Z`) } } });
    if (guilds.length === 0) return 0;
    const stats = await guildWeekStats(this.prisma, guilds.map((g) => g.id), { start, end });

    // Rank each tier on its own; guilds too small to rank keep their tier.
    const results = new Map<string, { position: number | null; ranked: number; outcome: 'promoted' | 'relegated' | 'stayed' }>();
    for (const tier of new Set(guilds.map((g) => g.leagueTier))) {
      const ranked = guilds
        .filter((g) => g.leagueTier === tier && (stats.get(g.id)?.members ?? 0) >= GUILD_MIN_RANKED_MEMBERS)
        .sort((a, b) => stats.get(b.id)!.score - stats.get(a.id)!.score || stats.get(b.id)!.xp - stats.get(a.id)!.xp || a.createdAt.getTime() - b.createdAt.getTime());
      ranked.forEach((g, i) => results.set(g.id, { position: i + 1, ranked: ranked.length, outcome: leagueOutcome(i + 1, ranked.length, tier, stats.get(g.id)!.score) }));
    }

    const notes: NewNotification[] = [];
    await this.prisma.$transaction(async (tx) => {
      for (const g of guilds) {
        const s = stats.get(g.id)!;
        const r = results.get(g.id) ?? { position: null, ranked: 0, outcome: 'stayed' as const };
        const streakKept = s.members >= 2 && s.trained >= guildStreakNeeded(s.members);
        const streakWeeks = streakKept ? g.streakWeeks + 1 : 0;
        const tier = Math.max(1, Math.min(5, g.leagueTier + (r.outcome === 'promoted' ? 1 : r.outcome === 'relegated' ? -1 : 0)));
        await tx.guildWeek.create({
          data: { guildId: g.id, weekStart: start, members: s.members, trained: s.trained, xp: s.xp, score: s.score, tier: g.leagueTier, position: r.position, rankedInTier: r.ranked, outcome: r.outcome, streakKept, streakWeeks, trainedUserIds: s.trainedUserIds },
        });
        await tx.guild.update({ where: { id: g.id }, data: { leagueTier: tier, streakWeeks, bestStreakWeeks: Math.max(g.bestStreakWeeks, streakWeeks) } });
        await logGuild(tx, g.id, 'week', { weekStart: start, trained: s.trained, members: s.members, streakKept, streakWeeks, outcome: r.outcome, position: r.position, ranked: r.ranked, from: getGuildLeague(g.leagueTier).name, to: getGuildLeague(tier).name });
        if (r.outcome === 'promoted') for (const u of s.trainedUserIds) pay.add(u);

        const members = [...s.xpByMember.keys()];
        const line = r.outcome === 'promoted' ? `Promoted to ${getGuildLeague(tier).name}.` : r.outcome === 'relegated' ? `Back to ${getGuildLeague(tier).name} for now.` : r.position ? `Finished #${r.position} of ${r.ranked} in ${getGuildLeague(tier).name}.` : `${getGuildLeague(tier).name} league.`;
        const streak = streakKept ? `Streak: ${streakWeeks} week${streakWeeks === 1 ? '' : 's'}.` : s.members >= 2 ? `${s.trained} of ${s.members} trained. A new streak starts this week.` : '';
        // Promotion members hear about from their payout; everyone else gets the weekly line in the inbox.
        for (const userId of members) {
          if (r.outcome === 'promoted' && s.trainedUserIds.includes(userId)) continue;
          notes.push({ userId, category: 'guild', title: `${g.name}: your week`, body: `${line} ${streak}`.trim(), data: { screen: 'guild', guildId: g.id } });
        }
      }
    }, { timeout: 120_000, maxWait: 15_000 });
    void this.notifications.push(await this.notifications.create(notes));
    return guilds.length;
  }

  private async settleDuels(now: Date, pay: Set<string>): Promise<number> {
    const cutoff = new Date(now.getTime() - SETTLE_LAG_MS).toISOString().slice(0, 10);
    const due = await this.prisma.guildDuel.findMany({ where: { status: 'active', endsOn: { lt: cutoff } }, include: { challenger: { select: { name: true } }, opponent: { select: { name: true } } } });
    for (const d of due) {
      const s = await duelScores(this.prisma, d);
      const winnerId = s.challenger.score === s.opponent.score ? null : s.challenger.score > s.opponent.score ? d.challengerId : d.opponentId;
      const updated = await this.prisma.guildDuel.updateMany({
        where: { id: d.id, status: 'active' },
        data: { status: 'completed', challengerScore: s.challenger.score, opponentScore: s.opponent.score, winnerId, challengerUserIds: s.challenger.contributors, opponentUserIds: s.opponent.contributors, completedAt: now },
      });
      if (updated.count === 0) continue;
      for (const u of [...s.challenger.contributors, ...s.opponent.contributors]) pay.add(u);
      for (const [guildId, rival, ours, theirs] of [[d.challengerId, d.opponent.name, s.challenger.score, s.opponent.score], [d.opponentId, d.challenger.name, s.opponent.score, s.challenger.score]] as const) {
        const outcome = winnerId === null ? 'draw' : winnerId === guildId ? 'won' : 'lost';
        await logGuild(this.prisma, guildId, 'duel_result', { duelId: d.id, rival, outcome, ours, theirs });
        const members = await this.prisma.guildMember.findMany({ where: { guildId }, select: { userId: true } });
        const title = outcome === 'won' ? `Duel won against ${rival}` : outcome === 'draw' ? `Duel drawn with ${rival}` : `${rival} took the duel`;
        void this.notifications.push(await this.notifications.create(members.map((m) => ({ userId: m.userId, category: 'guild' as const, title, body: `${ours} to ${theirs} XP per member.`, data: { screen: 'guild', guildId } }))));
      }
    }
    return due.length;
  }
}
