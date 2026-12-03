import { Module } from '@nestjs/common';
import { CollaborationContextModule } from '../../collaboration/collaboration.module';
import { HeritageModule } from '../heritage/heritage.module';
import { KnowledgeSearchService } from './knowledge-search.service';

@Module({
  imports: [CollaborationContextModule, HeritageModule],
  providers: [KnowledgeSearchService],
  exports: [KnowledgeSearchService],
})
export class KnowledgeSearchModule {}
