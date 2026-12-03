import { Body, Controller, Get, Param, Put } from '@nestjs/common';
import { z } from 'zod';
import { Current } from '../../membership/auth/current.decorator';
import { SessionAccount } from '../../../platform/session-account';
import { WorkspaceService } from './workspace.service';

const LayoutBody = z.object({
  version: z.number().int().min(0),
  modules: z
    .array(
      z.object({
        code: z.string().min(1),
        visible: z.boolean().optional(),
      }),
    )
    .max(20),
});

@Controller()
export class WorkspaceController {
  constructor(private readonly workspace: WorkspaceService) {}

  @Get('modules')
  modules() {
    return this.workspace.modules();
  }

  @Get('departments/:code/layout')
  layout(@Current() actor: SessionAccount, @Param('code') code: string) {
    return this.workspace.getLayout(actor, code);
  }

  @Put('departments/:code/layout')
  save(
    @Current() actor: SessionAccount,
    @Param('code') code: string,
    @Body() body: unknown,
  ) {
    return this.workspace.saveLayout(actor, code, LayoutBody.parse(body));
  }
}
