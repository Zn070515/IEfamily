import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { z } from 'zod';
import { Current } from '../auth/current.decorator';
import { SessionAccount } from '../../../platform/session-account';
import { AdminService } from './admin.service';

const EndDateBody = z.object({ endsAt: z.string().datetime() });

@Controller('admin')
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @Get('members')
  listMembers(@Current() actor: SessionAccount) {
    return this.admin.listMembers(actor);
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
