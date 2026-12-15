import { MAX_HYDRATION_TARGET_ML, MIN_HYDRATION_TARGET_ML, hydrationTargetMl, notApplicableIssues } from '@ascensis/engine';
import { Body, Controller, Get, Patch } from '@nestjs/common';
import { z } from 'zod';
import { type AuthUser, CurrentUser } from '../../common/auth.js';
import { PrismaService } from '../../common/prisma.service.js';
import { todayFor } from '../../common/dates.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import { ProgressionService } from './progression.service.js';

/**
 * Training preferences: how the athlete wants numbers shown and how the game
 * should treat them. Kept apart from the account profile (`/me/profile`) so the
 * core loop owns these settings end to end.
 */
const preferencesSchema = z
  .object({
    units: z.enum(['metric', 'imperial']).optional(),
    /** null follows `units`. */
    weightUnit: z.enum(['kg', 'lb']).nullish(),
    distanceUnit: z.enum(['km', 'mi']).nullish(),
    swimUnit: z.enum(['m', 'yd']).nullish(),
    /** Wellbeing: hide bodyweight numbers and bodyweight-relative views on this athlete's own screens. */
    hideBodyweightViews: z.boolean().optional(),
    /** Personal sleep target in hours (A8). Applies from today; past nights keep their XP. */
    sleepTargetHours: z.number().min(6).max(10).nullish(),
    /** Personal daily water target in ml; null follows bodyweight. Applies from today. */
    hydrationTargetMl: z.number().int().min(MIN_HYDRATION_TARGET_ML).max(MAX_HYDRATION_TARGET_ML).nullish(),
    /** Show age-graded scores beside raw scores (A9). */
    ageGrading: z.boolean().optional(),
    /** Adaptive athlete (A14): surfaces seated and adaptive tests and sports. */
    adaptiveAthlete: z.boolean().optional(),
    /** Attributes left out of power, ranks and retest prompts (A14). */
    notApplicableAttributes: z
      .array(z.string().max(80))
      .max(40)
      .optional()
      .superRefine((keys, ctx) => {
        for (const message of notApplicableIssues(keys ?? [])) ctx.addIssue({ code: 'custom', message });
      }),
  })
  .strict();

export type PreferencesInput = z.infer<typeof preferencesSchema>;

const SELECT = {
  units: true,
  weightUnit: true,
  distanceUnit: true,
  swimUnit: true,
  hideBodyweightViews: true,
  sleepTargetHours: true,
  hydrationTargetMl: true,
  bodyweightKg: true,
  ageGrading: true,
  birthYear: true,
  adaptiveAthlete: true,
  notApplicableAttributes: true,
} as const;

@Controller('progression/preferences')
export class PreferencesController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly progression: ProgressionService,
  ) {}

  @Get()
  get(@CurrentUser() user: AuthUser) {
    return this.read(user.id);
  }

  @Patch()
  async update(@CurrentUser() user: AuthUser, @Body(new ZodPipe(preferencesSchema)) body: PreferencesInput) {
    const profile = await this.prisma.profile.update({ where: { userId: user.id }, data: body });
    if (body.notApplicableAttributes !== undefined) {
      // Power and rank are recomputed at once; nothing about past XP changes.
      const character = await this.prisma.character.findUnique({ where: { userId: user.id }, select: { id: true } });
      if (character) await this.progression.recalculate(user.id, { type: 'not_applicable_updated' });
    }
    if (body.sleepTargetHours !== undefined) {
      // A new sleep band applies from today: recompute today's lifestyle XP and attributes only.
      const character = await this.prisma.character.findUnique({ where: { userId: user.id }, select: { id: true } });
      if (character) await this.progression.recalculate(user.id, { type: 'sleep_target_updated', dates: [todayFor(profile.utcOffsetMinutes)] });
    }
    if (body.hydrationTargetMl !== undefined) {
      // Applies from today: recompute today's lifestyle XP only; past days keep theirs.
      const character = await this.prisma.character.findUnique({ where: { userId: user.id }, select: { id: true } });
      if (character) await this.progression.recalculate(user.id, { type: 'hydration_target_updated', dates: [todayFor(profile.utcOffsetMinutes)] });
    }
    return this.read(user.id);
  }

  private async read(userId: string) {
    const p = await this.prisma.profile.findUniqueOrThrow({ where: { userId }, select: SELECT });
    const imperial = p.units === 'imperial';
    const { bodyweightKg, ...rest } = p;
    return {
      ...rest,
      /** Effective water target in ml: the personal one, else from bodyweight. */
      // A bodyweight-derived target would reveal bodyweight, so it stays hidden when the athlete hides bodyweight views.
      hydrationTargetResolvedMl: p.hydrationTargetMl || !p.hideBodyweightViews ? hydrationTargetMl({ sex: 'unspecified', bodyweightKg, hydrationTargetMl: p.hydrationTargetMl }) : null,
      /** Effective units after overrides: what every screen should use. */
      resolved: {
        weight: p.weightUnit ?? (imperial ? 'lb' : 'kg'),
        distance: p.distanceUnit ?? (imperial ? 'mi' : 'km'),
        swim: p.swimUnit ?? (imperial ? 'yd' : 'm'),
      },
    };
  }
}
