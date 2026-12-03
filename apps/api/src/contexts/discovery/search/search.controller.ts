import { Controller, Get, Query } from '@nestjs/common';
import { Current } from '../../membership/auth/current.decorator';
import type { SessionAccount } from '../../../platform/session-account';
import { SearchService } from './search.service';

@Controller('search')
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  @Get()
  search(@Current() actor: SessionAccount, @Query('q') q?: string) {
    return this.searchService.search(actor, q);
  }
}
