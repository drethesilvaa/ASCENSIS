import { AppLinks } from '../../common/app-links.js';
import { Module } from '@nestjs/common';
import { ChallengesController } from './challenges.controller.js';
import { FriendsController } from './friends.controller.js';
import { GuildDuelsController } from './guild-duels.controller.js';
import { GuildEventsController } from './guild-events.controller.js';
import { GuildSeasonService } from './guild-season.service.js';
import { GuildsController } from './guilds.controller.js';
import { LeaderboardsController } from './leaderboards.controller.js';
import { RivalriesController } from './rivalries.controller.js';

@Module({
  // Duels and sessions first: their two-segment routes (`duels/:id`, `events/:id`) must not be shadowed.
  controllers: [FriendsController, GuildDuelsController, GuildEventsController, GuildsController, RivalriesController, ChallengesController, LeaderboardsController],
  providers: [GuildSeasonService, AppLinks],
  exports: [GuildSeasonService],
})
export class SocialModule {}
