import { Module } from '@nestjs/common';
import { InboxModule } from './inbox/inbox.module';
import { AnchorsModule } from './anchors/anchors.module';

/** Discovery context: cross-context aggregation (inbox, anchors, later search). */
@Module({
  imports: [InboxModule, AnchorsModule],
})
export class DiscoveryContextModule {}
