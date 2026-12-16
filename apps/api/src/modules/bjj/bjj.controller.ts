import { bjjGameSummary, localDateFor, publicBjj, publicBjjGame, type BjjSession } from '@ascensis/engine';
import { Controller, Get, NotFoundException, Param, ParseUUIDPipe } from '@nestjs/common';
import { type AuthUser, CurrentUser } from '../../common/auth.js';
import { PrismaService } from '../../common/prisma.service.js';
import { isBlockedBetween } from '../moderation/safety.js';
import { cardsFor, friendIds } from '../social/players.js';
import { currentBjjBelt } from './bjj-belt.js';

/** Sessions of the same class start within this of each other. */
export const CLASS_WINDOW_MS = 90 * 60_000;

const bjjOf = (metrics: unknown): BjjSession | null => {
  const b = (metrics as { bjj?: unknown } | null)?.bjj;
  return b && typeof b === 'object' ? (b as BjjSession) : null;
};

/**
 * Brazilian Jiu-Jitsu views built from logged sessions: the athlete's own
 * game, how often two friends have rolled together, and the class recap.
 * Results against a named partner never leave the athlete's own summary.
 */
@Controller('bjj')
export class BjjController {
  constructor(private readonly prisma: PrismaService) {}

  /** "Your game": totals, favourite finishes, the body map, months, milestones and training partners. Yours only. */
  @Get('summary')
  async summary(@CurrentUser() user: AuthUser) {
    const { summary, belt } = await this.gameOf(user.id);
    // Partners who are friends show with their current card (name and photo).
    const cards = await cardsFor(this.prisma, summary.partners.flatMap((p) => (p.userId ? [p.userId] : [])));
    return {
      ...summary,
      belt,
      partners: summary.partners.map((p) => ({ ...p, player: p.userId ? cards.get(p.userId) ?? null : null })),
    };
  }

  /**
   * A friend's game, as `publicBjjGame` shapes it: counts, favourite finishes
   * and where they land. Open to the athlete and accepted friends, unless the
   * athlete keeps their training summary private. Partners, taps and what
   * caught them never leave their own summary.
   */
  @Get('players/:userId')
  async playerGame(@CurrentUser() user: AuthUser, @Param('userId', ParseUUIDPipe) userId: string) {
    if (userId !== user.id) {
      if (!(await friendIds(this.prisma, user.id)).includes(userId) || (await isBlockedBetween(this.prisma, user.id, userId))) {
        throw new NotFoundException('Athlete not found.');
      }
      const profile = await this.prisma.profile.findUnique({ where: { userId }, select: { publicActivitySummary: true } });
      if (profile && !profile.publicActivitySummary) return { shared: false, game: null, belt: null };
    }
    const { summary, belt } = await this.gameOf(userId);
    return { shared: true, game: summary.sessions > 0 ? publicBjjGame(summary) : null, belt };
  }

  private async gameOf(userId: string) {
    const [profile, rows, belt] = await Promise.all([
      this.prisma.profile.findUnique({ where: { userId }, select: { utcOffsetMinutes: true } }),
      this.prisma.activity.findMany({
        where: { userId, typeKey: 'bjj', deletedAt: null, status: 'accepted' },
        orderBy: { startedAt: 'asc' },
        select: { id: true, startedAt: true, localDate: true, durationSec: true, source: true, metrics: true },
      }),
      currentBjjBelt(this.prisma, userId),
    ]);
    const today = localDateFor(new Date(), profile?.utcOffsetMinutes ?? 0);
    const summary = bjjGameSummary(rows.map((r) => ({ id: r.id, startedAt: r.startedAt.toISOString(), localDate: r.localDate, durationSec: r.durationSec, source: r.source, bjj: bjjOf(r.metrics) })), today);
    return { summary, belt };
  }

  /**
   * How much two friends have trained together: sessions and rolls, never who
   * tapped whom. Counts sessions either of them tagged the other in, and rolls
   * either logged with the other as partner.
   */
  @Get('together/:userId')
  async together(@CurrentUser() user: AuthUser, @Param('userId', ParseUUIDPipe) otherId: string) {
    if (otherId === user.id || !(await friendIds(this.prisma, user.id)).includes(otherId) || (await isBlockedBetween(this.prisma, user.id, otherId))) {
      throw new NotFoundException('Athlete not found.');
    }
    const [mine, theirs, tags] = await Promise.all([
      this.prisma.activity.findMany({ where: { userId: user.id, typeKey: 'bjj', deletedAt: null, status: 'accepted' }, select: { localDate: true, metrics: true } }),
      this.prisma.activity.findMany({ where: { userId: otherId, typeKey: 'bjj', deletedAt: null, status: 'accepted' }, select: { localDate: true, metrics: true } }),
      this.prisma.activityTag.findMany({
        where: { status: { in: ['pending', 'accepted'] }, activity: { typeKey: 'bjj', deletedAt: null, status: 'accepted' }, OR: [{ taggerId: user.id, taggedUserId: otherId }, { taggerId: otherId, taggedUserId: user.id }] },
        select: { activity: { select: { localDate: true } } },
      }),
    ]);
    return togetherCounts(mine, theirs, user.id, otherId, tags.map((t) => t.activity.localDate));
  }

  /**
   * The class behind a session: friends from the athlete's own clubs who
   * share their sessions and trained BJJ at the same time. Club members who
   * are not friends never show, as clubs promise members do not see each
   * other's training.
   */
  @Get('class/:activityId')
  async classRecap(@CurrentUser() user: AuthUser, @Param('activityId', ParseUUIDPipe) activityId: string) {
    const activity = await this.prisma.activity.findFirst({ where: { id: activityId, userId: user.id, typeKey: 'bjj', deletedAt: null }, select: { startedAt: true, metrics: true } });
    if (!activity) throw new NotFoundException('Activity not found.');
    const mine = bjjOf(activity.metrics);
    if (mine?.kind === 'competition') return { recap: null };
    const memberships = await this.prisma.organisationMember.findMany({ where: { userId: user.id }, select: { organisationId: true, organisation: { select: { id: true, name: true } } } });
    if (memberships.length === 0) return { recap: null };
    const friends = await friendIds(this.prisma, user.id);
    const teammates = await this.prisma.organisationMember.findMany({
      where: { organisationId: { in: memberships.map((m) => m.organisationId) }, userId: { in: friends }, user: { profile: { publicRecentActivities: true, publicSessionDetails: true }, blocksGiven: { none: { blockedId: user.id } }, blocksReceived: { none: { blockerId: user.id } } } },
      select: { userId: true, organisationId: true },
    });
    if (teammates.length === 0) return { recap: null };
    const at = activity.startedAt.getTime();
    const sessions = await this.prisma.activity.findMany({
      where: { userId: { in: [...new Set(teammates.map((t) => t.userId))] }, typeKey: 'bjj', deletedAt: null, status: 'accepted', startedAt: { gte: new Date(at - CLASS_WINDOW_MS), lte: new Date(at + CLASS_WINDOW_MS) } },
      orderBy: { startedAt: 'asc' },
      select: { id: true, userId: true, metrics: true },
    });
    const attended = sessions.filter((s) => bjjOf(s.metrics)?.kind !== 'competition');
    if (attended.length === 0) return { recap: null };
    // The club most of them share with the athlete names the class.
    const byOrg = new Map<string, number>();
    const who = new Set(attended.map((s) => s.userId));
    for (const t of teammates) if (who.has(t.userId)) byOrg.set(t.organisationId, (byOrg.get(t.organisationId) ?? 0) + 1);
    const orgId = [...byOrg.entries()].sort((a, b) => b[1] - a[1])[0]![0];
    const organisation = memberships.find((m) => m.organisationId === orgId)!.organisation;
    const cards = await cardsFor(this.prisma, [...who]);
    const techniques = [...new Set([mine?.technique, ...attended.map((s) => bjjOf(s.metrics)?.technique)].map((t) => t?.trim()).filter((t): t is string => !!t))];
    return {
      recap: {
        organisation,
        attendees: attended.filter((s) => cards.has(s.userId)).map((s) => ({ player: cards.get(s.userId)!, activityId: s.id, session: publicBjj(bjjOf(s.metrics)) })),
        techniques,
        rolls: attended.reduce((n, s) => n + (bjjOf(s.metrics)?.rolls?.length ?? 0), mine?.rolls?.length ?? 0),
      },
    };
  }
}

type Row = { localDate: string; metrics: unknown };

/**
 * Sessions and rolls two athletes share. A day either logged the other (as a
 * roll partner or a tag) counts once; rolls take the larger of the two logs
 * that day, so a roll both of them logged is not counted twice.
 */
export function togetherCounts(mine: Row[], theirs: Row[], meId: string, otherId: string, taggedDates: string[]) {
  const rollsWith = (rows: Row[], partnerId: string) => {
    const out = new Map<string, number>();
    for (const r of rows) {
      const n = (bjjOf(r.metrics)?.rolls ?? []).filter((roll) => roll.partnerUserId === partnerId).length;
      if (n > 0) out.set(r.localDate, (out.get(r.localDate) ?? 0) + n);
    }
    return out;
  };
  const a = rollsWith(mine, otherId);
  const b = rollsWith(theirs, meId);
  const days = [...new Set([...a.keys(), ...b.keys(), ...taggedDates])].sort();
  return {
    sessions: days.length,
    rolls: days.reduce((n, d) => n + Math.max(a.get(d) ?? 0, b.get(d) ?? 0), 0),
    since: days[0] ?? null,
    last: days[days.length - 1] ?? null,
  };
}
