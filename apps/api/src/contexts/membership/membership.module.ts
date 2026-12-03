import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { AccountsModule } from './accounts/accounts.module';
import { AdminModule } from './admin/admin.module';
import { DepartmentsModule } from './departments/departments.module';

/** Membership & Governance context: identity, verification, organization, lifecycle. */
@Module({
  imports: [AuthModule, AccountsModule, AdminModule, DepartmentsModule],
})
export class MembershipContextModule {}
