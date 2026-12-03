import { Module } from '@nestjs/common';
import { WorkModule } from './work/work.module';
import { ProjectsModule } from './projects/projects.module';
import { ScheduleModule } from './schedule/schedule.module';

/** Collaboration context: department work and shared projects. */
@Module({
  imports: [WorkModule, ProjectsModule, ScheduleModule],
  exports: [ProjectsModule],
})
export class CollaborationContextModule {}
