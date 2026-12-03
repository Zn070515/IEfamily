import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { Current } from '../../membership/auth/current.decorator';
import { SessionAccount } from '../../../platform/session-account';
import { pageFrom } from '../../../platform/pagination';
import { WorkService } from './work.service';

const CreateBody = z.object({
  title: z.string().min(1).max(200),
  visibility: z.enum(['normal', 'internal']).default('normal'),
});

@Controller('work')
export class WorkController {
  constructor(private readonly work: WorkService) {}

  @Get(':departmentCode')
  list(
    @Current() actor: SessionAccount,
    @Param('departmentCode') code: string,
    @Query() query: Record<string, unknown>,
  ) {
    return this.work.list(actor, code, pageFrom(query, 100, 200));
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
