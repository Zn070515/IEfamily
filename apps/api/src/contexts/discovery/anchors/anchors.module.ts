import { Module } from '@nestjs/common';
import { CollaborationContextModule } from '../../collaboration/collaboration.module';
import { KnowledgeContextModule } from '../../knowledge/knowledge.module';
import { AnchorsController } from './anchors.controller';
import { AnchorsService } from './anchors.service';

@Module({
  imports: [CollaborationContextModule, KnowledgeContextModule],
  controllers: [AnchorsController],
  providers: [AnchorsService],
  exports: [AnchorsService],
})
export class AnchorsModule {}
