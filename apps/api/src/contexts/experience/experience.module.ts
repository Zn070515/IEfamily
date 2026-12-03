import { Module } from '@nestjs/common';
import { GamesModule } from './games/games.module';

/** Experience context: activities and realtime interactions. */
@Module({
  imports: [GamesModule],
  exports: [GamesModule],
})
export class ExperienceContextModule {}
