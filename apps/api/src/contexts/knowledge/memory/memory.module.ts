import { Module } from '@nestjs/common';
import { SocialContextModule } from '../../social/social.module';
import { ExperienceContextModule } from '../../experience/experience.module';
import { MemoryController } from './memory.controller';
import { MemoryService } from './memory.service';

@Module({
  imports: [SocialContextModule, ExperienceContextModule],
  controllers: [MemoryController],
  providers: [MemoryService],
  exports: [MemoryService],
})
export class MemoryModule {}
