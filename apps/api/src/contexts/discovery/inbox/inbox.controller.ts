import { Controller, Get } from '@nestjs/common';
import { Current } from '../../membership/auth/current.decorator';
import type { SessionAccount } from '../../../platform/session-account';
import { InboxService } from './inbox.service';

@Controller('inbox')
export class InboxController {
  constructor(private readonly inbox: InboxService) {}

  @Get('me')
  me(@Current() actor: SessionAccount) {
    return this.inbox.me(actor);
  }
}
