import { Module } from '@nestjs/common';
import { ProjectsController } from './projects.controller';
import { ProjectsService } from './projects.service';
import { ProjectsAccessService } from './projects-access.service';
import { OpenTasksService } from './open-tasks.service';
import { ProjectSearchService } from './project-search.service';

@Module({
  controllers: [ProjectsController],
  providers: [ProjectsService, ProjectsAccessService, OpenTasksService, ProjectSearchService],
  exports: [ProjectsAccessService, OpenTasksService, ProjectSearchService],
})
export class ProjectsModule {}
