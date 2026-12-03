import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { z } from 'zod';
import { Current } from '../../membership/auth/current.decorator';
import type { SessionAccount } from '../../../platform/session-account';
import { AnchorsService } from './anchors.service';

const AnchorBody = z.object({
  title: z.string().trim().min(1).max(80),
  description: z.string().max(500).default(''),
});

const LinkBody = z
  .object({
    kind: z.enum(['project', 'memory', 'handover', 'asset', 'external']),
    refId: z.string().uuid().nullish(),
    url: z.string().trim().max(500).regex(/^https?:\/\//).nullish(),
    label: z.string().trim().min(1).max(120),
  })
  .refine((x) => (x.kind === 'external' ? Boolean(x.url) : Boolean(x.refId)), {
    message: 'external links need a url; other links need refId',
  });

@Controller('anchors')
export class AnchorsController {
  constructor(private readonly anchors: AnchorsService) {}

  @Get()
  list(@Current() actor: SessionAccount) {
    return this.anchors.list(actor);
  }

  @Post()
  create(@Current() actor: SessionAccount, @Body() body: unknown) {
    return this.anchors.create(actor, AnchorBody.parse(body));
  }

  @Get(':id')
  get(@Current() actor: SessionAccount, @Param('id') id: string) {
    return this.anchors.get(actor, id);
  }

  @Post(':id/links')
  addLink(
    @Current() actor: SessionAccount,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.anchors.addLink(actor, id, LinkBody.parse(body));
  }
}
