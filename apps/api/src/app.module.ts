import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { SentryModule } from '@sentry/nestjs/setup';
import { JwtAuthGuard } from './common/auth.js';
import { FeatureGuard } from './common/features.js';
import { FeaturesModule } from './modules/features/features.module.js';
import { PrismaModule } from './common/prisma.module.js';
import { PhotoStorageModule } from './common/photo-storage.js';
import { validateEnv } from './config/env.js';
import { ActivitiesModule } from './modules/activities/activities.module.js';
import { BjjModule } from './modules/bjj/bjj.module.js';
import { SportsModule } from './modules/sports/sports.module.js';
import { AssessmentsModule } from './modules/assessments/assessments.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { CatalogModule } from './modules/catalog/catalog.module.js';
import { CharactersModule } from './modules/characters/characters.module.js';
import { ContentModule } from './modules/content/content.module.js';
import { IntegrationsModule } from './modules/integrations/integrations.module.js';
import { ModerationModule } from './modules/moderation/moderation.module.js';
import { BillingModule } from './modules/billing/billing.module.js';
import { CoachModule } from './modules/coach/coach.module.js';
import { SchedulerModule } from './modules/scheduler/scheduler.module.js';
import { ImportsModule } from './modules/imports/imports.module.js';
import { EditionsModule } from './modules/editions/editions.module.js';
import { GamesModule } from './modules/games/games.module.js';
import { NotificationsModule } from './modules/notifications/notifications.module.js';
import { OrgsModule } from './modules/orgs/orgs.module.js';
import { ProfileModule } from './modules/profile/profile.module.js';
import { ProgressionModule } from './modules/progression/progression.module.js';
import { QuestsModule } from './modules/quests/quests.module.js';
import { ReferralsModule } from './modules/referrals/referrals.module.js';
import { RoutesModule } from './modules/routes/routes.module.js';
import { SocialModule } from './modules/social/social.module.js';
import { StaffModule } from './modules/staff/staff.module.js';
import { UsersModule } from './modules/users/users.module.js';
import { CycleModule } from './modules/cycle/cycle.module.js';

@Module({
  imports: [
    // Sentry request isolation and tracing; inert when SENTRY_DSN is unset.
    SentryModule.forRoot(),
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    // Global ceiling per client; credential endpoints set a much lower one.
    ThrottlerModule.forRoot({
      throttlers: [{ name: 'default', ttl: 60_000, limit: 300 }],
      // The integration suite registers many accounts from one address.
      skipIf: () => process.env.NODE_ENV === 'test',
    }),
    PrismaModule,
    FeaturesModule,
    PhotoStorageModule,
    BillingModule,
    AuthModule,
    NotificationsModule,
    StaffModule,
    OrgsModule,
    ProgressionModule,
    CycleModule,
    ProfileModule,
    CatalogModule,
    UsersModule,
    ReferralsModule,
    CharactersModule,
    ActivitiesModule,
    RoutesModule,
    BjjModule,
    SportsModule,
    AssessmentsModule,
    QuestsModule,
    SocialModule,
    ContentModule,
    IntegrationsModule,
    ModerationModule,
    CoachModule,
    SchedulerModule,
    ImportsModule,
    EditionsModule,
    GamesModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    // After the auth guard: staff accounts pass every kill switch.
    { provide: APP_GUARD, useClass: FeatureGuard },
  ],
})
export class AppModule {}
