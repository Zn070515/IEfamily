import { Body, Controller, Get, Param, Post, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import { Current } from '../../membership/auth/current.decorator';
import { SessionAccount } from '../../../platform/session-account';
import { pageFrom } from '../../../platform/pagination';
import { ConnectionsService } from './connections.service';

const CardBody = z.object({
  headline: z.string().max(80).default(''),
  skills: z.array(z.string().max(40)).max(10).default([]),
  bio: z.string().max(500).default(''),
});

const InviteBody = z.object({
  toId: z.string().uuid(),
  topic: z.string().min(1).max(100),
  message: z.string().max(500).default(''),
});

const NoteBody = z.object({ note: z.string().max(500).default('') });

const SlotBody = z.object({
  startsAt: z.string().datetime(),
  minutes: z.number().int().min(15).max(480).default(60),
});

@Controller()
export class ConnectionsController {
  constructor(private readonly connections: ConnectionsService) {}

  @Get('me/card')
  card(@Current() actor: SessionAccount) {
    return this.connections.getCard(actor);
  }

  @Put('me/card')
  saveCard(@Current() actor: SessionAccount, @Body() body: unknown) {
    return this.connections.saveCard(actor, CardBody.parse(body));
  }

  @Get('connections')
  list(
    @Current() actor: SessionAccount,
    @Query('box') box?: string,
    @Query() query: Record<string, unknown> = {},
  ) {
    return this.connections.list(
      actor,
      box === 'outgoing' ? 'outgoing' : 'incoming',
      pageFrom(query, 50, 100),
    );
  }

  @Post('connections')
  invite(@Current() actor: SessionAccount, @Body() body: unknown) {
    return this.connections.invite(actor, InviteBody.parse(body));
  }

  @Post('connections/:id/accept')
  accept(@Current() actor: SessionAccount, @Param('id') id: string) {
    return this.connections.respond(actor, id, true);
  }

  @Post('connections/:id/decline')
  decline(@Current() actor: SessionAccount, @Param('id') id: string) {
    return this.connections.respond(actor, id, false);
  }

  @Post('connections/:id/slots')
  proposeSlot(@Current() actor: SessionAccount, @Param('id') id: string, @Body() body: unknown) {
    const parsed = SlotBody.parse(body);
    return this.connections.proposeSlot(actor, id, new Date(parsed.startsAt), parsed.minutes);
  }

  @Get('connections/:id/slots')
  listSlots(@Current() actor: SessionAccount, @Param('id') id: string) {
    return this.connections.listSlots(actor, id);
  }

  @Post('connections/:id/slots/:slotId/confirm')
  confirmSlot(
    @Current() actor: SessionAccount,
    @Param('id') id: string,
    @Param('slotId') slotId: string,
  ) {
    return this.connections.confirmSlot(actor, id, slotId);
  }

  @Post('connections/:id/slots/:slotId/cancel')
  cancelSlot(
    @Current() actor: SessionAccount,
    @Param('id') id: string,
    @Param('slotId') slotId: string,
  ) {
    return this.connections.cancelSlot(actor, id, slotId);
  }

  @Post('connections/:id/complete')
  complete(@Current() actor: SessionAccount, @Param('id') id: string, @Body() body: unknown) {
    return this.connections.complete(actor, id, NoteBody.parse(body).note);
  }
}
