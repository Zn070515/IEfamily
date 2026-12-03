import { Module } from '@nestjs/common';
import { MembersModule } from './members/members.module';
import { ConnectionsModule } from './connections/connections.module';

/** Social context: member discovery, cards and mentoring. */
@Module({
  imports: [MembersModule, ConnectionsModule],
  exports: [MembersModule, ConnectionsModule],
})
export class SocialContextModule {}
