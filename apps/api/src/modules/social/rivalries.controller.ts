import { addDays, DISCIPLINES, editionCopy, getDiscipline, RIVALRY_LIMITS, RIVALRY_METRICS } from '@ascensis/engine';
import { BadRequestException, Body, ConflictException, Controller, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { z } from 'zod';
import { type AuthUser, CurrentUser } from '../../common/auth.js';
import { PrismaService } from '../../common/prisma.service.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import type { Rivalry } from '../../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { assertNotBlocked } from '../moderation/safety.js';
import { ProgressionService } from '../progression/progression.service.js';
import { rivalryScore } from '../progression/social-sync.js';
import { cardsFor } from './players.js';

export const RIVALRY_RULES = { maxActivePerUser: 3 } as const;

const metricKeys = RIVALRY_METRICS.map((m) => m.key) as [string, ...string[]];
const disciplineKeys = DISCIPLINES.map((d) => d.key) as [string, ...string[]];

const createSchema = z
  .object({
    opponentId: z.uuid(),
    metric: z.enum(metricKeys),
    disciplineKey: z.enum(disciplineKeys).optional(),
    durationDays: z.number().int().min(RIVALRY_LIMITS.minDays).max(RIVALRY_LIMITS.maxDays),
    message: z.string().trim().max(200).optional(),
  })
  .refine((v) => v.metric !== 'discipline_minutes' || !!v.disciplineKey, { message: 'Choose the discipline to compete in.', path: ['disciplineKey'] });

function narrative(a: string, b: string, metric: string, days: number, seed: string): string {
  const copy = editionCopy();
  const place = copy.rivalryPlaces[[...seed].reduce((s, c) => s + c.charCodeAt(0), 0) % copy.rivalryPlaces.length]!;
  return copy.rivalryNarrative(a, b, metric, days, place);
}

@Controller('rivalries')
export class RivalriesController {
  constructor(
    private readonly prisma: PrismaService,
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
    const cutoff = new Date(Date.now() - 14 * 3600 * 1000).toISOString().slice(0, 10);
    const due = await this.prisma.rivalry.count({ where: { status: 'active', endsOn: { lt: cutoff }, OR: [{ challengerId: user.id }, { opponentId: user.id }] } });
    if (due > 0) await this.progression.recalculate(user.id, { type: 'rivalry_due' });
    else await this.progression.ensureFresh(user.id);
    const rows = await this.prisma.rivalry.findMany({ where: { OR: [{ challengerId: user.id }, { opponentId: user.id }], status: { not: 'cancelled' } }, orderBy: { createdAt: 'desc' }, take: 100 });
    const views = await Promise.all(rows.map((r) => this.view(r, user.id)));
    return {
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
    const rivalry = await this.prisma.rivalry.findFirst({ where: { id, OR: [{ challengerId: user.id }, { opponentId: user.id }] } });
    if (!rivalry) throw new NotFoundException('Rivalry not found.');
    return this.view(rivalry, user.id);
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

    const between = await this.prisma.rivalry.findFirst({
      where: { status: { in: ['pending', 'active'] }, OR: [{ challengerId: user.id, opponentId: body.opponentId }, { challengerId: body.opponentId, opponentId: user.id }] },
    });
    if (between) throw new ConflictException('You already have an open rivalry with this athlete.');
    await this.assertCapacity(user.id);

    const rivalry = await this.prisma.rivalry.create({
      data: { challengerId: user.id, opponentId: body.opponentId, metric: body.metric, disciplineKey: body.metric === 'discipline_minutes' ? body.disciplineKey : null, durationDays: body.durationDays, message: body.message },
    });
    const pending = await this.notifications.create([
      { userId: body.opponentId, category: 'rivalry', title: 'A rival steps forward', body: `${me.name} challenges you to ${body.durationDays} days of ${RIVALRY_METRICS.find((m) => m.key === body.metric)!.name}.`, data: { screen: 'rivalry', rivalryId: rivalry.id }, actorId: user.id },
    ]);
    void this.notifications.push(pending);
    return this.view(rivalry, user.id);
  }

  @HttpCode(200)
  @Post(':id/accept')
  async accept(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const rivalry = await this.prisma.rivalry.findFirst({ where: { id, opponentId: user.id, status: 'pending' } });
    if (!rivalry) throw new NotFoundException('Challenge not found.');
    await this.assertCapacity(user.id);
    await this.assertCapacity(rivalry.challengerId);

    const cards = await cardsFor(this.prisma, [rivalry.challengerId, rivalry.opponentId]);
    const baseline: Record<string, number> = {};
    for (const userId of [rivalry.challengerId, rivalry.opponentId]) {
      const snap = await this.prisma.powerSnapshot.findFirst({ where: { userId }, orderBy: { createdAt: 'desc' }, select: { overallIndex: true } });
      baseline[userId] = snap?.overallIndex ?? 0;
    }
    // Starts tomorrow (UTC) so both athletes get the same number of full days.
    const startsOn = addDays(new Date().toISOString().slice(0, 10), 1);
    const metric = RIVALRY_METRICS.find((m) => m.key === rivalry.metric)!;
    const updated = await this.prisma.rivalry.update({
      where: { id },
      data: {
        status: 'active', startsOn, endsOn: addDays(startsOn, rivalry.durationDays - 1), baseline,
        narrative: narrative(cards.get(rivalry.challengerId)?.name ?? 'One climber', cards.get(rivalry.opponentId)?.name ?? 'another', metric.name, rivalry.durationDays, id),
      },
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

  private async assertCapacity(userId: string): Promise<void> {
    const active = await this.prisma.rivalry.count({ where: { status: 'active', OR: [{ challengerId: userId }, { opponentId: userId }] } });
    if (active >= RIVALRY_RULES.maxActivePerUser) throw new ConflictException(`At most ${RIVALRY_RULES.maxActivePerUser} rivalries can run at once.`);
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
    const metric = RIVALRY_METRICS.find((m) => m.key === r.metric);
    const today = new Date().toISOString().slice(0, 10);
    const daysLeft = r.status === 'active' && r.endsOn ? Math.max(0, Math.round((Date.parse(r.endsOn) - Date.parse(today)) / 86_400_000) + 1) : null;
    return {
      id: r.id,
      status: r.status,
      metric: r.metric,
      metricName: metric?.name ?? r.metric,
      metricDescription: metric?.description,
      unit: metric?.unit,
      disciplineKey: r.disciplineKey,
      disciplineName: r.disciplineKey ? getDiscipline(r.disciplineKey)?.name : null,
      durationDays: r.durationDays,
      message: r.message,
      narrative: r.narrative,
      startsOn: r.startsOn,
      endsOn: r.endsOn,
      daysLeft,
      notStarted: r.status === 'active' && !!r.startsOn && r.startsOn > today,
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
