import { Body, Controller, Get, HttpException, Param, Post } from '@nestjs/common';
import { z } from 'zod';
import { Current } from '../../membership/auth/current.decorator';
import { SessionAccount } from '../../../platform/session-account';
import { allowWithin } from '../../../platform/rate-limit';
import { GamesService } from './games.service';

const JoinBody = z.object({ code: z.string().min(4).max(8) });
const CREATE_PER_MINUTE = Number(process.env.GAME_CREATE_PER_MINUTE || 10);

@Controller('games')
export class GamesController {
  constructor(private readonly games: GamesService) {}

  @Post()
  create(@Current() actor: SessionAccount) {
    // Rooms are persistent rows; one account must not flood the table.
    if (!allowWithin(`game-create:${actor.id}`, CREATE_PER_MINUTE, 60_000)) {
      throw new HttpException('too many rooms created', 429);
    }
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
