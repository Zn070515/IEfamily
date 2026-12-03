import { Module } from '@nestjs/common';
import { CollaborationContextModule } from '../../collaboration/collaboration.module';
import { HeritageController } from './heritage.controller';
import { HeritageService } from './heritage.service';

@Module({
  imports: [CollaborationContextModule],
  controllers: [HeritageController],
  providers: [HeritageService],
  exports: [HeritageService],
})
export class HeritageModule {}
