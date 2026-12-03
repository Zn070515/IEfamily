import { Module } from '@nestjs/common';
import { ProjectsController } from './projects.controller';
import { ProjectsService } from './projects.service';
import { ProjectsAccessService } from './projects-access.service';

@Module({
  controllers: [ProjectsController],
  providers: [ProjectsService, ProjectsAccessService],
  exports: [ProjectsAccessService],
})
export class ProjectsModule {}
