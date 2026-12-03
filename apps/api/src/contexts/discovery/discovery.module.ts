import { Module } from '@nestjs/common';
import { InboxModule } from './inbox/inbox.module';
import { AnchorsModule } from './anchors/anchors.module';
import { SearchModule } from './search/search.module';

/** Discovery context: cross-context aggregation (inbox, anchors, search). */
@Module({
  imports: [InboxModule, AnchorsModule, SearchModule],
})
export class DiscoveryContextModule {}
