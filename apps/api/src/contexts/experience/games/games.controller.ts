import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { z } from 'zod';
import { Current } from '../../membership/auth/current.decorator';
import { SessionAccount } from '../../../platform/session-account';
import { GamesService } from './games.service';

const JoinBody = z.object({ code: z.string().min(4).max(8) });

@Controller('games')
export class GamesController {
  constructor(private readonly games: GamesService) {}

  @Post()
  create(@Current() actor: SessionAccount) {
    return this.games.create(actor);
  }

  @Post('join')
  join(@Current() actor: SessionAccount, @Body() body: unknown) {
    return this.games.join(actor, JoinBody.parse(body).code);
  }

  @Get(':id')
  state(@Current() actor: SessionAccount, @Param('id') id: string) {
    return this.games.state(actor, id);
  }
}
