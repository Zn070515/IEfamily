import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ZodExceptionFilter } from './zod.filter';
import { AppController } from './app.controller';
import { AuthController } from './auth/auth.controller';
import { AuthGuard } from './auth/auth.guard';
import { AccountsController } from './accounts/accounts.controller';
import { AccountsService } from './accounts/accounts.service';
import { WorkController } from './work/work.controller';
import { WorkService } from './work/work.service';
import { AdminController } from './admin/admin.controller';
import { DepartmentsController } from './departments/departments.controller';
import { WorkspaceController } from './workspace/workspace.controller';
import { WorkspaceService } from './workspace/workspace.service';
import { ProjectsController } from './projects/projects.controller';
import { ProjectsService } from './projects/projects.service';
import { MembersController } from './members/members.controller';
import { ConnectionsController } from './connections/connections.controller';
import { ConnectionsService } from './connections/connections.service';
import { GamesController } from './games/games.controller';
import { GamesService } from './games/games.service';

@Module({
  controllers: [
    AppController,
    AuthController,
    AccountsController,
    WorkController,
    AdminController,
    DepartmentsController,
    WorkspaceController,
    ProjectsController,
    MembersController,
    ConnectionsController,
    GamesController,
  ],
  providers: [
    AccountsService,
    WorkService,
    WorkspaceService,
    ProjectsService,
    ConnectionsService,
    GamesService,
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_FILTER, useClass: ZodExceptionFilter },
  ],
})
export class AppModule {}
