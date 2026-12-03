import { Module } from '@nestjs/common';
import { HeritageModule } from './heritage/heritage.module';

/** Knowledge context: asset versions, heritage and handover packages. */
@Module({
  imports: [HeritageModule],
})
export class KnowledgeContextModule {}
