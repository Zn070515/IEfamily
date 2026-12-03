import { Controller, Get } from '@nestjs/common';
import { Public } from './contexts/membership/auth/public.decorator';

@Controller()
export class AppController {
  @Public()
  @Get('healthz')
  health() {
    return { ok: true };
  }
}
