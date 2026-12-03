import { Module } from '@nestjs/common';
import { WorkModule } from './work/work.module';
import { ProjectsModule } from './projects/projects.module';
import { ScheduleModule } from './schedule/schedule.module';
import { AnchorsModule } from './anchors/anchors.module';

/** Collaboration context: department work and shared projects. */
@Module({
  imports: [WorkModule, ProjectsModule, ScheduleModule, AnchorsModule],
  exports: [ProjectsModule],
})
export class CollaborationContextModule {}
