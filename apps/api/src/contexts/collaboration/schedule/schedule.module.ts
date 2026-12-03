import { Module } from '@nestjs/common';
import { SocialContextModule } from '../../social/social.module';
import { ProjectsModule } from '../projects/projects.module';
import { ScheduleController } from './schedule.controller';
import { ScheduleService } from './schedule.service';

@Module({
  imports: [SocialContextModule, ProjectsModule],
  controllers: [ScheduleController],
  providers: [ScheduleService],
})
export class ScheduleModule {}
