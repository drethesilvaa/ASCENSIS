import { addDays, getActivityType, WELLBEING_RESOURCE, wellbeingSignals } from '@ascensis/engine';
import { Controller, Get, HttpCode, Post } from '@nestjs/common';
import { type AuthUser, CurrentUser } from '../../common/auth.js';
import { Clock, todayFor } from '../../common/dates.js';
import { PrismaService } from '../../common/prisma.service.js';
import { toAthleteProfile, toEngineActivity } from './mappers.js';

/** A dismissed nudge stays away this long. */
const DISMISS_DAYS = 3;

/**
 * Wellbeing guardrails (A3): gentle, private nudges for the athlete's own
 * dashboard. They never change a score, XP or anything another athlete sees.
 */
@Controller('progression/wellbeing')
export class WellbeingController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
  ) {}

  @Get()
  async get(@CurrentUser() user: AuthUser) {
    const now = this.clock.now();
    const profile = await this.prisma.profile.findUniqueOrThrow({ where: { userId: user.id } });
    const today = todayFor(profile.utcOffsetMinutes, now);
    const rows = await this.prisma.activity.findMany({
      where: { userId: user.id, deletedAt: null, localDate: { gte: addDays(today, -13), lte: today } },
    });
    const dismissed = profile.restNudgeDismissedAt && now.getTime() - profile.restNudgeDismissedAt.getTime() < DISMISS_DAYS * 86_400_000;
    const signals = dismissed ? [] : wellbeingSignals(rows.map(toEngineActivity), toAthleteProfile(profile), today, (k) => getActivityType(k)?.category);
    return {
      signals,
      resource: WELLBEING_RESOURCE,
      hideBodyweightViews: profile.hideBodyweightViews,
      dismissedUntil: dismissed ? new Date(profile.restNudgeDismissedAt!.getTime() + DISMISS_DAYS * 86_400_000).toISOString() : null,
    };
  }

  /** "Thanks, I'm fine" — hides wellbeing nudges for a few days. */
  @Post('dismiss')
  @HttpCode(200)
  async dismiss(@CurrentUser() user: AuthUser) {
    await this.prisma.profile.update({ where: { userId: user.id }, data: { restNudgeDismissedAt: this.clock.now() } });
    return this.get(user);
  }
}
