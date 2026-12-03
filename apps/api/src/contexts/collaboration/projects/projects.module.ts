import { Module } from '@nestjs/common';
import { ProjectsController } from './projects.controller';
import { ProjectsService } from './projects.service';
import { ProjectsAccessService } from './projects-access.service';
import { OpenTasksService } from './open-tasks.service';

@Module({
  controllers: [ProjectsController],
  providers: [ProjectsService, ProjectsAccessService, OpenTasksService],
  exports: [ProjectsAccessService, OpenTasksService],
})
export class ProjectsModule {}
