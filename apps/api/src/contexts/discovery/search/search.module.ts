import { Module } from '@nestjs/common';
import { SocialContextModule } from '../../social/social.module';
import { CollaborationContextModule } from '../../collaboration/collaboration.module';
import { KnowledgeContextModule } from '../../knowledge/knowledge.module';
import { AnchorsModule } from '../anchors/anchors.module';
import { SearchController } from './search.controller';
import { SearchService } from './search.service';

@Module({
  imports: [SocialContextModule, CollaborationContextModule, KnowledgeContextModule, AnchorsModule],
  controllers: [SearchController],
  providers: [SearchService],
})
export class SearchModule {}
