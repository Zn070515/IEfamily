import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { z } from 'zod';
import { Current } from '../../membership/auth/current.decorator';
import { SessionAccount } from '../../../platform/session-account';
import { WorkService } from './work.service';

const CreateBody = z.object({
  title: z.string().min(1).max(200),
  visibility: z.enum(['normal', 'internal']).default('normal'),
});

@Controller('work')
export class WorkController {
  constructor(private readonly work: WorkService) {}

  @Get(':departmentCode')
  list(@Current() actor: SessionAccount, @Param('departmentCode') code: string) {
    return this.work.list(actor, code);
  }

  @Post(':departmentCode')
  create(
    @Current() actor: SessionAccount,
    @Param('departmentCode') code: string,
    @Body() body: unknown,
  ) {
    return this.work.create(actor, code, CreateBody.parse(body));
  }
}
