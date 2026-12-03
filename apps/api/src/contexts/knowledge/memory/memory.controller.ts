import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { Current } from '../../membership/auth/current.decorator';
import type { SessionAccount } from '../../../platform/session-account';
import { pageFrom } from '../../../platform/pagination';
import { MemoryService } from './memory.service';

const SummaryBody = z.object({ summary: z.string().trim().min(1).max(2000) });

@Controller()
export class MemoryController {
  constructor(private readonly memory: MemoryService) {}

  @Post('connections/:id/memory')
  fromConnection(@Current() actor: SessionAccount, @Param('id') id: string, @Body() body: unknown) {
    return this.memory.createFromConnection(actor, id, SummaryBody.parse(body).summary);
  }

  @Post('games/:id/memory')
  fromGame(@Current() actor: SessionAccount, @Param('id') id: string, @Body() body: unknown) {
    return this.memory.createFromGame(actor, id, SummaryBody.parse(body).summary);
  }

  @Post('memories/:id/contributions')
  contribute(@Current() actor: SessionAccount, @Param('id') id: string, @Body() body: unknown) {
    return this.memory.addContribution(actor, id, SummaryBody.parse(body).summary);
  }

  @Get('memories')
  list(@Current() actor: SessionAccount, @Query() query: Record<string, unknown>) {
    return this.memory.list(actor, pageFrom(query, 50, 100));
  }

  @Get('memories/:id')
  get(@Current() actor: SessionAccount, @Param('id') id: string) {
    return this.memory.get(actor, id);
  }
}
