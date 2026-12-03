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

@Module({
  controllers: [AppController, AuthController, AccountsController, WorkController, AdminController],
  providers: [
    AccountsService,
    WorkService,
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
})
export class AppModule {}
