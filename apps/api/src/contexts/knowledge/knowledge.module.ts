import { Module } from '@nestjs/common';
import { HeritageModule } from './heritage/heritage.module';
import { MemoryModule } from './memory/memory.module';
import { KnowledgeSearchModule } from './search/knowledge-search.module';

/** Knowledge context: asset versions, heritage, handover and memory. */
@Module({
  imports: [HeritageModule, MemoryModule, KnowledgeSearchModule],
  exports: [HeritageModule, MemoryModule, KnowledgeSearchModule],
})
export class KnowledgeContextModule {}
