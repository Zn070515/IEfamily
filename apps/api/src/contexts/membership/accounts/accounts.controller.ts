import { Body, Controller, Get, Param, Post, Req } from '@nestjs/common';
import { z } from 'zod';
import { Current } from '../auth/current.decorator';
import { Public } from '../auth/public.decorator';
import { AccountsService } from './accounts.service';
import { SessionAccount } from '../../../platform/session-account';

const RegisterBody = z.object({
  username: z.string().trim().min(2).max(40),
  displayName: z.string().trim().min(1).max(40),
  departmentCode: z.string().trim().min(1).max(40),
  password: z.string().min(8).max(128),
});

@Controller()
export class AccountsController {
  constructor(private readonly accounts: AccountsService) {}

  @Public()
  @Post('registrations')
  async register(@Body() body: unknown, @Req() req: any) {
    return this.accounts.register(RegisterBody.parse(body), String(req.ip || ''));
  }

  @Get('departments/:code/pending')
  async pending(@Current() actor: SessionAccount, @Param('code') code: string) {
    return this.accounts.listPending(actor, code);
  }

  @Post('accounts/:id/verify')
  async verify(@Current() actor: SessionAccount, @Param('id') id: string) {
    return this.accounts.verify(actor, id);
  }
}
