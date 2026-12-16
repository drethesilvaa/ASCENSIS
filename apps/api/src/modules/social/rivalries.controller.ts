import { addDays, countsForDuel, DISCIPLINES, duelTarget, duelValuesShareable, editionCopy, getAssessmentType, getDiscipline, RIVALRY_LIMITS, RIVALRY_METRICS, TEST_DUEL } from '@ascensis/engine';
import { Feature } from '../../common/features.js';
import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { z } from 'zod';
import { type AuthUser, CurrentUser } from '../../common/auth.js';
import { todayFor } from '../../common/dates.js';
import { PrismaService, type Tx } from '../../common/prisma.service.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import { Prisma, type Rivalry } from '../../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { assertNotBlocked, isBlockedBetween } from '../moderation/safety.js';
import { ProgressionService } from '../progression/progression.service.js';
import { toAthleteProfile } from '../progression/mappers.js';
import { rivalryScore, rivalrySeries } from '../progression/social-sync.js';
import { cardsFor } from './players.js';
import { EntitlementsService } from '../billing/entitlements.service.js';

export const RIVALRY_RULES = { maxActivePerUser: 3 } as const;

/** Hours after the last UTC day before a rivalry is settled: the last day has then ended everywhere. */
const SETTLE_GRACE_MS = 14 * 3600 * 1000;

const metricKeys: [string, ...string[]] = [TEST_DUEL.metric, ...RIVALRY_METRICS.map((m) => m.key)];
const disciplineKeys = DISCIPLINES.map((d) => d.key) as [string, ...string[]];

const createSchema = z
  .object({
    opponentId: z.uuid(),
    metric: z.enum(metricKeys),
    disciplineKey: z.enum(disciplineKeys).optional(),
    /** Test duel: the standardized test both athletes take. */
    testKey: z.string().max(60).optional(),
    /** A test duel always runs for `TEST_DUEL.days`; any value sent is ignored. */
    durationDays: z.number().int().min(RIVALRY_LIMITS.minDays).max(RIVALRY_LIMITS.maxDays).optional(),
    message: z.string().trim().max(200).optional(),
    /** Test duel: the sender was told the other will see their values and attempts. */
    shareValues: z.boolean().optional(),
  })
  .refine((v) => v.metric !== 'discipline_minutes' || !!v.disciplineKey, { message: 'Choose the discipline to compete in.', path: ['disciplineKey'] })
  .refine((v) => v.metric !== TEST_DUEL.metric || !!getAssessmentType(v.testKey ?? '')?.standardized, { message: 'Choose a standardized test to duel on.', path: ['testKey'] })
  .refine((v) => v.metric === TEST_DUEL.metric || v.durationDays !== undefined, { message: 'Choose how many days the rivalry runs.', path: ['durationDays'] });

const acceptSchema = z.object({ shareValues: z.boolean().optional() });

/** Why an attempt at the duel's test does not count, or null when it does. */
function uncounted(a: { localDate: string; source: string; status: string; activityId: string | null; milestoneId: string | null }, startsOn: string) {
  if (a.localDate < startsOn) return 'before_start';
  if (a.activityId || a.milestoneId) return 'from_session';
  if (a.status === 'flagged') return 'held';
  if (a.status === 'rejected') return 'rejected';
  if (a.source === 'self_reported') return 'estimate';
  return countsForDuel(a as Parameters<typeof countsForDuel>[0]) ? null : 'not_protocol';
}

/** Name, description and unit of a rivalry's measure; a test duel names its test. */
function measureOf(r: Pick<Rivalry, 'metric' | 'testKey'>) {
  if (r.metric === TEST_DUEL.metric) {
    const test = getAssessmentType(r.testKey ?? '');
    return { name: TEST_DUEL.name, description: TEST_DUEL.description, unit: TEST_DUEL.unit, testName: test?.name ?? r.testKey ?? null };
  }
  const metric = RIVALRY_METRICS.find((m) => m.key === r.metric);
  return { name: metric?.name ?? r.metric, description: metric?.description, unit: metric?.unit, testName: null };
}

/** Test duels are between accepted friends only. */
async function areFriends(tx: Tx, a: string, b: string): Promise<boolean> {
  return !!(await tx.friendship.findFirst({ where: { status: 'accepted', OR: [{ requesterId: a, addresseeId: b }, { requesterId: b, addresseeId: a }] }, select: { id: true } }));
}

function narrative(a: string, b: string, metric: string, days: number, seed: string): string {
  const copy = editionCopy();
  const place = copy.rivalryPlaces[[...seed].reduce((s, c) => s + c.charCodeAt(0), 0) % copy.rivalryPlaces.length]!;
  return copy.rivalryNarrative(a, b, metric, days, place);
}

@Feature('rivalries')
@Controller('rivalries')
export class RivalriesController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly entitlements: EntitlementsService,
    private readonly progression: ProgressionService,
    private readonly notifications: NotificationsService,
  ) {}

  @Get('metrics')
  metrics() {
    return { metrics: RIVALRY_METRICS, limits: RIVALRY_LIMITS };
  }

  @Get()
  async list(@CurrentUser() user: AuthUser) {
    // Recalculating settles any rivalry of mine that has run its course.
    const cutoff = new Date(Date.now() - SETTLE_GRACE_MS).toISOString().slice(0, 10);
    const due = await this.prisma.rivalry.count({ where: { status: 'active', endsOn: { lt: cutoff }, OR: [{ challengerId: user.id }, { opponentId: user.id }] } });
    if (due > 0) await this.progression.recalculate(user.id, { type: 'rivalry_due' });
    else await this.progression.ensureFresh(user.id);
    const rows = await this.prisma.rivalry.findMany({ where: { OR: [{ challengerId: user.id }, { opponentId: user.id }], status: { not: 'cancelled' } }, orderBy: { createdAt: 'desc' }, take: 100 });
    const views = await Promise.all(rows.map((r) => this.view(r, user.id)));
    return {
      slots: { used: views.filter((v) => v.status === 'active').length, max: RIVALRY_RULES.maxActivePerUser },
      active: views.filter((v) => v.status === 'active'),
      incoming: views.filter((v) => v.status === 'pending' && !v.iChallenged),
      outgoing: views.filter((v) => v.status === 'pending' && v.iChallenged),
      history: views.filter((v) => v.status === 'completed' || v.status === 'declined'),
      record: {
        won: views.filter((v) => v.status === 'completed' && v.outcome === 'won').length,
        lost: views.filter((v) => v.status === 'completed' && v.outcome === 'lost').length,
        drawn: views.filter((v) => v.status === 'completed' && v.outcome === 'draw').length,
      },
    };
  }

  @Get(':id')
  async get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    // Scoped to the two participants: anyone else gets a 404.
    const where = { id, OR: [{ challengerId: user.id }, { opponentId: user.id }] };
    let rivalry = await this.prisma.rivalry.findFirst({ where });
    if (!rivalry) throw new NotFoundException('Rivalry not found.');
    // Opened straight from a push after the grace period: settle it now rather than show a stale live score.
    if (rivalry.status === 'active' && rivalry.endsOn && rivalry.endsOn < new Date(Date.now() - SETTLE_GRACE_MS).toISOString().slice(0, 10)) {
      await this.progression.recalculate(user.id, { type: 'rivalry_due' });
      rivalry = (await this.prisma.rivalry.findFirst({ where })) ?? rivalry;
    }
    return { ...(await this.view(rivalry, user.id)), ...(await this.details(rivalry, user.id)) };
  }

  /**
   * A one-tap word of encouragement (or a nudge) to the rival during a live
   * rivalry. One a day per rivalry, so it never turns into spam.
   */
  @HttpCode(200)
  @Post(':id/cheer')
  async cheer(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const rivalry = await this.prisma.rivalry.findFirst({ where: { id, status: 'active', OR: [{ challengerId: user.id }, { opponentId: user.id }] } });
    if (!rivalry) throw new NotFoundException('Rivalry not found.');
    const rivalId = rivalry.challengerId === user.id ? rivalry.opponentId : rivalry.challengerId;
    await assertNotBlocked(this.prisma, user.id, rivalId, 'Rivalry not found.');
    const profile = await this.prisma.profile.findUnique({ where: { userId: user.id }, select: { utcOffsetMinutes: true } });
    try {
      await this.prisma.reminderLog.create({ data: { userId: user.id, kind: `rivalry-cheer:${id}`, localDate: todayFor(profile?.utcOffsetMinutes ?? 0) } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new ConflictException('You already sent a word today. Try again tomorrow.');
      throw error;
    }
    const me = await this.prisma.character.findUnique({ where: { userId: user.id }, select: { name: true } });
    const pending = await this.notifications.create([
      { userId: rivalId, category: 'rivalry', title: `${me?.name ?? 'Your rival'} salutes you`, body: 'Your rival sends a word from the trail. See you at the finish.', data: { screen: 'rivalry', rivalryId: id }, actorId: user.id },
    ]);
    void this.notifications.push(pending);
    return { ok: true };
  }

  /** Challenge another athlete. Nothing starts until they accept. */
  @Post()
  async create(@CurrentUser() user: AuthUser, @Body(new ZodPipe(createSchema)) body: z.infer<typeof createSchema>) {
    if (body.opponentId === user.id) throw new BadRequestException('You cannot challenge yourself.');
    await assertNotBlocked(this.prisma, user.id, body.opponentId, 'Character not found.');
    const [me, opponent] = await Promise.all([
      this.prisma.character.findUnique({ where: { userId: user.id }, select: { name: true } }),
      this.prisma.character.findUnique({ where: { userId: body.opponentId }, select: { name: true } }),
    ]);
    if (!me) throw new ConflictException('Create your character first.');
    if (!opponent) throw new NotFoundException('Character not found.');
    const duel = body.metric === TEST_DUEL.metric;
    if (duel && !(await areFriends(this.prisma, user.id, body.opponentId))) throw new ForbiddenException('You can only duel your friends.');

    // One open rivalry and one open test duel per pair: a duel is a week-long side bet, not a rivalry slot fight.
    const between = await this.prisma.rivalry.findFirst({
      where: {
        status: { in: ['pending', 'active'] },
        metric: duel ? TEST_DUEL.metric : { not: TEST_DUEL.metric },
        OR: [{ challengerId: user.id, opponentId: body.opponentId }, { challengerId: body.opponentId, opponentId: user.id }],
      },
    });
    if (between) throw new ConflictException(duel ? 'You already have an open test duel with this friend.' : 'You already have an open rivalry with this athlete.');
    await this.assertCapacity(user.id, 'self');

    const durationDays = duel ? TEST_DUEL.days : body.durationDays!;
    const rivalry = await this.prisma.$transaction(async (tx) => {
      if (!duel) await this.entitlements.assertFreeLimitLocked(tx, user, 'activeRivalries', () =>
        tx.rivalry.count({ where: { status: { in: ['pending', 'active'] }, metric: { not: TEST_DUEL.metric }, OR: [{ challengerId: user.id }, { opponentId: user.id }] } }));
      return tx.rivalry.create({
        data: {
          challengerId: user.id, opponentId: body.opponentId, metric: body.metric, disciplineKey: body.metric === 'discipline_minutes' ? body.disciplineKey : null,
          testKey: duel ? body.testKey! : null, durationDays, message: body.message,
          shareValues: duel && body.shareValues === true && duelValuesShareable(body.testKey!),
        },
      });
    });
    const measure = measureOf(rivalry);
    const pending = await this.notifications.create([
      duel
        ? { userId: body.opponentId, category: 'rivalry', title: 'A test duel', body: `${me.name} challenges you to a duel on ${measure.testName}: best score in ${durationDays} days wins.`, data: { screen: 'rivalry', rivalryId: rivalry.id }, actorId: user.id }
        : { userId: body.opponentId, category: 'rivalry', title: 'A rival steps forward', body: `${me.name} challenges you to ${durationDays} days of ${measure.name}.`, data: { screen: 'rivalry', rivalryId: rivalry.id }, actorId: user.id },
    ]);
    void this.notifications.push(pending);
    return this.view(rivalry, user.id);
  }

  @HttpCode(200)
  @Post(':id/accept')
  async accept(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(acceptSchema)) body: z.infer<typeof acceptSchema>) {
    const rivalry = await this.prisma.rivalry.findFirst({ where: { id, opponentId: user.id, status: 'pending' } });
    if (!rivalry) throw new NotFoundException('Challenge not found.');
    // A friendship ended since the duel was sent: it cannot start.
    if (rivalry.metric === TEST_DUEL.metric && !(await areFriends(this.prisma, user.id, rivalry.challengerId))) throw new ForbiddenException('You can only duel your friends.');
    await this.assertCapacity(user.id, 'self');
    await this.assertCapacity(rivalry.challengerId, 'other');
    // The free limit is the accepting athlete's own; the challenger's was checked when they sent it.

    const cards = await cardsFor(this.prisma, [rivalry.challengerId, rivalry.opponentId]);
    const baseline: Record<string, number> = {};
    for (const userId of [rivalry.challengerId, rivalry.opponentId]) {
      const snap = await this.prisma.powerSnapshot.findFirst({ where: { userId }, orderBy: { createdAt: 'desc' }, select: { overallIndex: true } });
      baseline[userId] = snap?.overallIndex ?? 0;
    }
    // Starts tomorrow (UTC) so both athletes get the same number of full days.
    const startsOn = addDays(new Date().toISOString().slice(0, 10), 1);
    const measure = measureOf(rivalry);
    const updated = await this.prisma.$transaction(async (tx) => {
      if (rivalry.metric !== TEST_DUEL.metric) await this.entitlements.assertFreeLimitLocked(tx, user, 'activeRivalries', () =>
        tx.rivalry.count({ where: { status: 'active', metric: { not: TEST_DUEL.metric }, OR: [{ challengerId: user.id }, { opponentId: user.id }] } }));
      const result = await tx.rivalry.updateMany({
        where: { id, status: 'pending' },
        data: {
          // Shared only when both agreed: an older app accepts without the flag.
          shareValues: rivalry.shareValues && body.shareValues === true,
          status: 'active', startsOn, endsOn: addDays(startsOn, rivalry.durationDays - 1), baseline,
          narrative: narrative(cards.get(rivalry.challengerId)?.name ?? 'One climber', cards.get(rivalry.opponentId)?.name ?? 'another', measure.testName ?? measure.name, rivalry.durationDays, id),
        },
      });
      if (result.count !== 1) throw new ConflictException('Challenge is no longer pending.');
      return tx.rivalry.findUniqueOrThrow({ where: { id } });
    });
    const pending = await this.notifications.create([
      { userId: rivalry.challengerId, category: 'rivalry', title: 'Rivalry accepted', body: `${cards.get(user.id)?.name ?? 'Your rival'} accepted. It begins tomorrow.`, data: { screen: 'rivalry', rivalryId: id }, actorId: user.id },
    ]);
    void this.notifications.push(pending);
    return this.view(updated, user.id);
  }

  @HttpCode(200)
  @Post(':id/decline')
  async decline(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const rivalry = await this.prisma.rivalry.findFirst({ where: { id, opponentId: user.id, status: 'pending' } });
    if (!rivalry) throw new NotFoundException('Challenge not found.');
    return this.view(await this.prisma.rivalry.update({ where: { id }, data: { status: 'declined' } }), user.id);
  }

  @HttpCode(200)
  @Post(':id/cancel')
  async cancel(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const rivalry = await this.prisma.rivalry.findFirst({ where: { id, challengerId: user.id, status: 'pending' } });
    if (!rivalry) throw new NotFoundException('Challenge not found.');
    return this.view(await this.prisma.rivalry.update({ where: { id }, data: { status: 'cancelled' } }), user.id);
  }

  /** Rivalries (not test duels) the athlete is in that are running, or also waiting for an answer. Counted for the free limit. */
  private openRivalries(userId: string, only?: 'active'): Promise<number> {
    return this.prisma.rivalry.count({ where: { status: only ? 'active' : { in: ['pending', 'active'] }, metric: { not: TEST_DUEL.metric }, OR: [{ challengerId: userId }, { opponentId: userId }] } });
  }

  private async assertCapacity(userId: string, who: 'self' | 'other'): Promise<void> {
    const active = await this.prisma.rivalry.count({ where: { status: 'active', OR: [{ challengerId: userId }, { opponentId: userId }] } });
    if (active < RIVALRY_RULES.maxActivePerUser) return;
    throw new ConflictException(who === 'self'
      ? `At most ${RIVALRY_RULES.maxActivePerUser} rivalries can run at once. Finish one first.`
      : `Your challenger already has ${RIVALRY_RULES.maxActivePerUser} rivalries running. Accept once one of theirs ends.`);
  }

  /** What only the detail screen needs: the day-by-day race, today's gains, the record between the two and the XP earned. */
  private async details(r: Rivalry, me: string) {
    const rivalId = r.challengerId === me ? r.opponentId : r.challengerId;
    const [won, lost, drawn] = await Promise.all([
      this.prisma.rivalry.count({ where: { status: 'completed', winnerId: me, OR: [{ challengerId: me, opponentId: rivalId }, { challengerId: rivalId, opponentId: me }] } }),
      this.prisma.rivalry.count({ where: { status: 'completed', winnerId: rivalId, OR: [{ challengerId: me, opponentId: rivalId }, { challengerId: rivalId, opponentId: me }] } }),
      this.prisma.rivalry.count({ where: { status: 'completed', winnerId: null, OR: [{ challengerId: me, opponentId: rivalId }, { challengerId: rivalId, opponentId: me }] } }),
    ]);
    // A live rivalry runs its course after a block, but neither sees the other's detail.
    const blocked = await isBlockedBetween(this.prisma, me, rivalId);
    let daily: { date: string; me: number; rival: number }[] = [];
    let cheeredToday = false;
    if ((r.status === 'active' || r.status === 'completed') && r.startsOn) {
      // Days are only listed with both sides, so nothing is listed across a block.
      const profile = await this.prisma.profile.findUnique({ where: { userId: me }, select: { utcOffsetMinutes: true } });
      const today = todayFor(profile?.utcOffsetMinutes ?? 0);
      const until = r.status === 'completed' ? r.endsOn! : today;
      const [mine, theirs] = await Promise.all([rivalrySeries(this.prisma, r, me, until), rivalrySeries(this.prisma, r, rivalId, until)]);
      daily = blocked ? [] : mine.map((d, i) => ({ date: d.date, me: d.score, rival: theirs[i]?.score ?? 0 }));
      if (r.status === 'active') cheeredToday = !!(await this.prisma.reminderLog.findFirst({ where: { userId: me, kind: `rivalry-cheer:${r.id}`, localDate: today }, select: { id: true } }));
    }
    const xp = r.status === 'completed' ? await this.prisma.xpEntry.findFirst({ where: { userId: me, sourceType: 'rivalry', sourceId: r.id }, select: { amount: true } }) : null;
    return {
      daily, headToHead: { won, lost, drawn }, cheeredToday, xpEarned: xp?.amount ?? 0,
      ...(await this.ledger(r, me, rivalId, blocked)),
      ...(blocked ? { message: null } : {}),
    };
  }

  /**
   * Test duel only: every attempt at the duel's test, and the value that would
   * catch the rival. My own attempts are always listed; the rival's only when
   * both agreed to share, they are still friends and neither has blocked.
   */
  private async ledger(r: Rivalry, me: string, rivalId: string, blocked: boolean) {
    const nothing = { attempts: [], rivalAttemptsVisible: false, target: null };
    if (r.metric !== TEST_DUEL.metric || !r.testKey || !r.startsOn || !r.endsOn || (r.status !== 'active' && r.status !== 'completed')) return nothing;
    const visible = r.shareValues && !blocked && (await areFriends(this.prisma, me, rivalId));
    const rows = await this.prisma.assessment.findMany({
      where: {
        typeKey: r.testKey, deletedAt: null,
        // A settled duel's list does not grow afterwards.
        ...(r.completedAt ? { createdAt: { lte: r.completedAt } } : {}),
        OR: [
          // My own from the day before too, to explain a test taken on the day of acceptance.
          { userId: me, localDate: { gte: addDays(r.startsOn, -1), lte: r.endsOn } },
          // The rival's only when taken as a test: never values from their training, milestones or health imports.
          ...(visible ? [{ userId: rivalId, localDate: { gte: r.startsOn, lte: r.endsOn }, activityId: null, milestoneId: null, source: { in: ['standardized_test' as const, 'self_reported' as const, 'verified_competition' as const] } }] : []),
        ],
      },
      orderBy: { measuredAt: 'desc' },
      take: 100,
      // Never the bodyweight, note or protocol details.
      select: { userId: true, rawValue: true, unit: true, score: true, measuredAt: true, localDate: true, source: true, status: true, activityId: true, milestoneId: true },
    });
    const attempts = rows.map((a) => {
      let reason: ReturnType<typeof uncounted> | 'after_settlement' = uncounted(a, r.startsOn!);
      // Approved after the result was settled: it beats the stored final score, so it was not in it.
      const final = a.userId === r.challengerId ? r.challengerScore : r.opponentScore;
      if (!reason && r.status === 'completed' && Math.round(a.score) > final) reason = 'after_settlement';
      return { mine: a.userId === me, date: a.localDate, measuredAt: a.measuredAt, value: a.rawValue, unit: a.unit, points: reason ? null : Math.round(a.score), reason };
    });

    let target: { draw: number | null; lead: number | null } | null = null;
    const profile = await this.prisma.profile.findUnique({ where: { userId: me } });
    // Nothing left to chase once my last day is over.
    if (r.status === 'active' && profile && todayFor(profile.utcOffsetMinutes) <= r.endsOn) {
      const [mine, theirs] = [await rivalryScore(this.prisma, r, me), await rivalryScore(this.prisma, r, rivalId)];
      if (theirs > 0 && mine <= theirs) {
        const ctx = { profile: toAthleteProfile(profile), source: 'standardized_test' as const, bodyweightKg: profile.bodyweightKg };
        target = { draw: mine < theirs ? duelTarget(r.testKey, theirs, ctx) : null, lead: duelTarget(r.testKey, theirs + 1, ctx) };
      }
    }
    return { attempts, rivalAttemptsVisible: visible, target };
  }

  private async view(r: Rivalry, me: string) {
    const cards = await cardsFor(this.prisma, [r.challengerId, r.opponentId]);
    const iChallenged = r.challengerId === me;
    const rivalId = iChallenged ? r.opponentId : r.challengerId;
    let challengerScore = r.challengerScore;
    let opponentScore = r.opponentScore;
    if (r.status === 'active') {
      // Live scores are computed from each athlete's own records, never submitted.
      [challengerScore, opponentScore] = [await rivalryScore(this.prisma, r, r.challengerId), await rivalryScore(this.prisma, r, r.opponentId)];
    }
    const myScore = iChallenged ? challengerScore : opponentScore;
    const rivalScore = iChallenged ? opponentScore : challengerScore;
    const measure = measureOf(r);
    const today = new Date().toISOString().slice(0, 10);
    const daysLeft = r.status === 'active' && r.endsOn ? Math.max(0, Math.round((Date.parse(r.endsOn) - Date.parse(today)) / 86_400_000) + 1) : null;
    // The last day is over (in UTC) but has not ended everywhere yet: the result is being settled.
    const settling = r.status === 'active' && !!r.endsOn && r.endsOn < today;
    const settlesAt = r.endsOn ? new Date(Date.parse(`${r.endsOn}T00:00:00Z`) + 86_400_000 + SETTLE_GRACE_MS).toISOString() : null;
    return {
      id: r.id,
      status: r.status,
      metric: r.metric,
      metricName: measure.name,
      metricDescription: measure.description,
      unit: measure.unit,
      disciplineKey: r.disciplineKey,
      /** Test duel: the test both take, by key and name. Measured values appear only in the detail's `attempts`. */
      testKey: r.testKey,
      testName: measure.testName,
      shareValues: r.shareValues,
      valuesShareable: r.metric === TEST_DUEL.metric && duelValuesShareable(r.testKey ?? ''),
      rivalId,
      disciplineName: r.disciplineKey ? getDiscipline(r.disciplineKey)?.name : null,
      durationDays: r.durationDays,
      message: r.message,
      narrative: r.narrative,
      startsOn: r.startsOn,
      endsOn: r.endsOn,
      daysLeft,
      notStarted: r.status === 'active' && !!r.startsOn && r.startsOn > today,
      settling,
      settlesAt,
      iChallenged,
      rival: cards.get(rivalId) ?? null,
      me: cards.get(me) ?? null,
      myScore,
      rivalScore,
      outcome: r.status === 'completed' ? (r.winnerId === null ? 'draw' : r.winnerId === me ? 'won' : 'lost') : null,
      completedAt: r.completedAt,
      createdAt: r.createdAt,
    };
  }
}
