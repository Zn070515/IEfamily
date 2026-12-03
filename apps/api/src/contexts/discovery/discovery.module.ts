import { Module } from '@nestjs/common';
import { InboxModule } from './inbox/inbox.module';

/** Discovery context: read-only aggregation over other contexts (inbox, later search). */
@Module({
  imports: [InboxModule],
})
export class DiscoveryContextModule {}
