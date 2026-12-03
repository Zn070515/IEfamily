import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { Current } from '../auth/current.decorator';
import { SessionAccount } from '../../../platform/session-account';
import { pageFrom } from '../../../platform/pagination';
import { AdminService } from './admin.service';

const EndDateBody = z.object({ endsAt: z.string().datetime() });

@Controller('admin')
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @Get('members')
  listMembers(@Current() actor: SessionAccount, @Query() query: Record<string, unknown>) {
    return this.admin.listMembers(actor, pageFrom(query, 200, 500));
  }

  @Post('members/:id/end-date')
  setEndDate(
    @Current() actor: SessionAccount,
    @Param('id') accountId: string,
    @Body() body: unknown,
  ) {
    return this.admin.setEndDate(actor, accountId, EndDateBody.parse(body).endsAt);
  }
}
