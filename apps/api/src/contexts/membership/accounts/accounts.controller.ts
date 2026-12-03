import { Body, Controller, Get, Param, Post, Req } from '@nestjs/common';
import { z } from 'zod';
import { Current } from '../auth/current.decorator';
import { Public } from '../auth/public.decorator';
import { AccountsService } from './accounts.service';
import { SessionAccount } from '../../../platform/session-account';

const RegisterBody = z.object({
  username: z.string().min(2),
  displayName: z.string().min(1),
  departmentCode: z.string().min(1),
  password: z.string().min(6),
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
