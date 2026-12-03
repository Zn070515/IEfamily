import { Controller, Get } from '@nestjs/common';
import { Current } from '../../membership/auth/current.decorator';
import type { SessionAccount } from '../../../platform/session-account';
import { ScheduleService } from './schedule.service';

@Controller('schedule')
export class ScheduleController {
  constructor(private readonly schedule: ScheduleService) {}

  @Get('me')
  me(@Current() actor: SessionAccount) {
    return this.schedule.me(actor);
  }
}
