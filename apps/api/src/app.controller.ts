import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { Public } from './contexts/membership/auth/public.decorator';
import { databaseReady } from './platform/health';

@Controller()
export class AppController {
  @Public()
  @Get('healthz')
  async health() {
    if (!(await databaseReady())) {
      throw new ServiceUnavailableException('database unavailable');
    }
    return { ok: true, db: true };
  }
}
