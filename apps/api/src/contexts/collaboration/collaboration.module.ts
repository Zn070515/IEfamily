import { Module } from '@nestjs/common';
import { WorkModule } from './work/work.module';
import { ProjectsModule } from './projects/projects.module';

/** Collaboration context: department work and shared projects. */
@Module({
  imports: [WorkModule, ProjectsModule],
  exports: [ProjectsModule],
})
export class CollaborationContextModule {}
