import { Body, Controller, Get, Patch } from '@nestjs/common';
import { z } from 'zod';
import { type AuthUser, CurrentUser } from '../../common/auth.js';
import { PrismaService } from '../../common/prisma.service.js';
import { ZodPipe } from '../../common/zod.pipe.js';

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
  })
  .strict();

export type PreferencesInput = z.infer<typeof preferencesSchema>;

const SELECT = {
  units: true,
  weightUnit: true,
  distanceUnit: true,
  swimUnit: true,
  hideBodyweightViews: true,
} as const;

@Controller('progression/preferences')
export class PreferencesController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  get(@CurrentUser() user: AuthUser) {
    return this.read(user.id);
  }

  @Patch()
  async update(@CurrentUser() user: AuthUser, @Body(new ZodPipe(preferencesSchema)) body: PreferencesInput) {
    await this.prisma.profile.update({ where: { userId: user.id }, data: body });
    return this.read(user.id);
  }

  private async read(userId: string) {
    const p = await this.prisma.profile.findUniqueOrThrow({ where: { userId }, select: SELECT });
    const imperial = p.units === 'imperial';
    return {
      ...p,
      /** Effective units after overrides — what every screen should use. */
      resolved: {
        weight: p.weightUnit ?? (imperial ? 'lb' : 'kg'),
        distance: p.distanceUnit ?? (imperial ? 'mi' : 'km'),
        swim: p.swimUnit ?? (imperial ? 'yd' : 'm'),
      },
    };
  }
}
