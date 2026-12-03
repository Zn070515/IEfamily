import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { AppController } from './app.controller';
import { AuthGuard } from './contexts/membership/auth/auth.guard';
import { ZodExceptionFilter } from './platform/zod.filter';
import { DbExceptionFilter } from './platform/db-error.filter';
import { MembershipContextModule } from './contexts/membership/membership.module';
import { SocialContextModule } from './contexts/social/social.module';
import { CollaborationContextModule } from './contexts/collaboration/collaboration.module';
import { CompositionContextModule } from './contexts/composition/composition.module';
import { ExperienceContextModule } from './contexts/experience/experience.module';
import { KnowledgeContextModule } from './contexts/knowledge/knowledge.module';
import { DiscoveryContextModule } from './contexts/discovery/discovery.module';

/**
 * Application host. It wires contexts and global concerns only; each context
 * owns its modules, data and contracts.
 */
@Module({
  imports: [
    MembershipContextModule,
    SocialContextModule,
    CollaborationContextModule,
    CompositionContextModule,
    ExperienceContextModule,
    KnowledgeContextModule,
    DiscoveryContextModule,
  ],
  controllers: [AppController],
  providers: [
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_FILTER, useClass: ZodExceptionFilter },
    { provide: APP_FILTER, useClass: DbExceptionFilter },
  ],
})
export class AppModule {}
