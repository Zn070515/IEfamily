import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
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

@Module({
  controllers: [
    AppController,
    AuthController,
    AccountsController,
    WorkController,
    AdminController,
    DepartmentsController,
    WorkspaceController,
  ],
  providers: [
    AccountsService,
    WorkService,
    WorkspaceService,
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
})
export class AppModule {}
