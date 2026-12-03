import { Module } from '@nestjs/common';
import { WorkspaceModule } from './layout/workspace.module';

/** Composition context: workspace modules and department layouts. */
@Module({
  imports: [WorkspaceModule],
})
export class CompositionContextModule {}
