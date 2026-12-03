import { Module } from '@nestjs/common';
import { SocialContextModule } from '../../social/social.module';
import { CollaborationContextModule } from '../../collaboration/collaboration.module';
import { KnowledgeContextModule } from '../../knowledge/knowledge.module';
import { InboxController } from './inbox.controller';
import { InboxService } from './inbox.service';

@Module({
  imports: [SocialContextModule, CollaborationContextModule, KnowledgeContextModule],
  controllers: [InboxController],
  providers: [InboxService],
})
export class InboxModule {}
