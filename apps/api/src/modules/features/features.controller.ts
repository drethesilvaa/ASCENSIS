import { Body, Controller, Get, Param, Put } from '@nestjs/common';
import { z } from 'zod';
import { type AuthUser, CurrentUser, Roles } from '../../common/auth.js';
import { FEATURE_DEFAULT_MESSAGE, FEATURE_KEYS, type FeatureKey, FeatureSwitches } from '../../common/features.js';
import { PrismaService } from '../../common/prisma.service.js';
import { ZodPipe } from '../../common/zod.pipe.js';

const switchSchema = z.object({ enabled: z.boolean(), message: z.string().trim().max(280).nullish() });

/**
 * Staff-only kill switches. A change reaches every request within ~15 seconds
 * (the guard's cache), on this instance at once.
 */
@Controller('admin/features')
@Roles('ADMIN')
export class FeaturesController {
  constructor(private readonly prisma: PrismaService, private readonly switches: FeatureSwitches) {}

  @Get()
  async list() {
    const rows = new Map((await this.prisma.featureSwitch.findMany()).map((r) => [r.key, r]));
    return {
      features: FEATURE_KEYS.map((key) => {
        const row = rows.get(key);
        return { key, enabled: row?.enabled ?? true, message: row?.message ?? null, defaultMessage: FEATURE_DEFAULT_MESSAGE[key], updatedAt: row?.updatedAt ?? null, updatedBy: row?.updatedBy ?? null };
      }),
    };
  }

  @Put(':key')
  async set(@CurrentUser() user: AuthUser, @Param('key', new ZodPipe(z.enum(FEATURE_KEYS))) key: FeatureKey, @Body(new ZodPipe(switchSchema)) body: z.infer<typeof switchSchema>) {
    const row = await this.prisma.featureSwitch.upsert({
      where: { key },
      create: { key, enabled: body.enabled, message: body.message ?? null, updatedBy: user.id },
      update: { enabled: body.enabled, message: body.message ?? null, updatedBy: user.id },
    });
    this.switches.invalidate();
    return { key: row.key, enabled: row.enabled, message: row.message, updatedAt: row.updatedAt };
  }
}
