import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { AppController } from './app.controller';
import { AuthGuard } from './auth/auth.guard';
import { ZodExceptionFilter } from './zod.filter';
import { AuthModule } from './auth/auth.module';
import { AccountsModule } from './accounts/accounts.module';
import { WorkModule } from './work/work.module';
import { WorkspaceModule } from './workspace/workspace.module';
import { ProjectsModule } from './projects/projects.module';
import { ConnectionsModule } from './connections/connections.module';
import { GamesModule } from './games/games.module';
import { DepartmentsModule } from './departments/departments.module';
import { MembersModule } from './members/members.module';
import { AdminModule } from './admin/admin.module';

/**
 * Application host. Each feature module owns its controllers, services and data;
 * cross-module calls must go through an exported service or an explicit contract.
 */
@Module({
  imports: [
    AuthModule,
    AccountsModule,
    WorkModule,
    WorkspaceModule,
    ProjectsModule,
    ConnectionsModule,
    GamesModule,
    DepartmentsModule,
    MembersModule,
    AdminModule,
  ],
  controllers: [AppController],
  providers: [
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_FILTER, useClass: ZodExceptionFilter },
  ],
})
export class AppModule {}
