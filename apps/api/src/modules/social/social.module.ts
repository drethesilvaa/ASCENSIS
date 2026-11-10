import { Module } from '@nestjs/common';
import { ChallengesController } from './challenges.controller.js';
import { FriendsController } from './friends.controller.js';
import { GuildsController } from './guilds.controller.js';
import { LeaderboardsController } from './leaderboards.controller.js';
import { RivalriesController } from './rivalries.controller.js';

@Module({ controllers: [FriendsController, GuildsController, RivalriesController, ChallengesController, LeaderboardsController] })
export class SocialModule {}
