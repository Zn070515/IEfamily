import { Controller, Get, Param, Query } from '@nestjs/common';
import { Public } from '../auth/public.decorator';
import { Current } from '../auth/current.decorator';
import { SessionAccount } from '../../../platform/session-account';
import { pageFrom } from '../../../platform/pagination';
import { DepartmentsService } from './departments.service';

@Controller('departments')
export class DepartmentsController {
  constructor(private readonly departments: DepartmentsService) {}

  @Public()
  @Get()
  list() {
    return this.departments.list();
  }

  @Get(':code/members')
  members(
    @Current() actor: SessionAccount,
    @Param('code') code: string,
    @Query() query: Record<string, unknown>,
  ) {
    return this.departments.members(actor, code, pageFrom(query, 100, 200));
  }
}
