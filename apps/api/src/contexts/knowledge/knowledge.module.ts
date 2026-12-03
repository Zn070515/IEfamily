import { Module } from '@nestjs/common';
import { HeritageModule } from './heritage/heritage.module';
import { MemoryModule } from './memory/memory.module';

/** Knowledge context: asset versions, heritage, handover and memory. */
@Module({
  imports: [HeritageModule, MemoryModule],
  exports: [HeritageModule, MemoryModule],
})
export class KnowledgeContextModule {}
