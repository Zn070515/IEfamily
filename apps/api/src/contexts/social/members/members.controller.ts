import { Controller, Get, Param, Query } from '@nestjs/common';
import { Current } from '../../membership/auth/current.decorator';
import { SessionAccount } from '../../../platform/session-account';
import { pageFrom } from '../../../platform/pagination';
import { MembersService } from './members.service';

@Controller('members')
export class MembersController {
  constructor(private readonly members: MembersService) {}

  @Get(':id')
  detail(@Current() actor: SessionAccount, @Param('id') id: string) {
    return this.members.detail(actor, id);
  }

  @Get()
  search(
    @Current() actor: SessionAccount,
    @Query('q') q: string | undefined,
    @Query() query: Record<string, unknown> = {},
  ) {
    return this.members.search(actor, q, pageFrom(query, 50, 100));
  }
}
