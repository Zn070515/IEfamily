import { Body, Controller, Get, Post, Req } from '@nestjs/common';
import { Current } from './current.decorator';
import { Public } from './public.decorator';
import { SessionAccount } from '../../../platform/session-account';
import { AuthService } from './auth.service';

@Controller()
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('auth/login')
  login(@Body() body: unknown, @Req() req: any) {
    return this.auth.login(body, String(req.ip || ''));
  }

  @Public()
  @Post('auth/wechat')
  wechatLogin(@Body() body: unknown, @Req() req: any) {
    return this.auth.wechatLogin(body, String(req.ip || ''));
  }

  @Post('auth/password')
  changePassword(@Current() account: SessionAccount, @Body() body: unknown) {
    return this.auth.changePassword(account, body);
  }

  @Get('me')
  me(@Current() account: SessionAccount) {
    return this.auth.me(account);
  }
}
