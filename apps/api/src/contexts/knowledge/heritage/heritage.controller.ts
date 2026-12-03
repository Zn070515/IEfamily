import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { z } from 'zod';
import { Current } from '../../membership/auth/current.decorator';
import type { SessionAccount } from '../../../platform/session-account';
import { HeritageService } from './heritage.service';

const AssetBody = z.object({
  title: z.string().min(1).max(120),
  kind: z.enum(['link', 'text']),
  content: z.string().min(1).max(5000),
  note: z.string().max(500).default(''),
});

const VersionBody = z.object({
  kind: z.enum(['link', 'text']),
  content: z.string().min(1).max(5000),
  note: z.string().max(500).default(''),
});

const HandoverBody = z.object({
  summary: z.string().trim().min(1).max(2000),
  refs: z
    .array(z.object({ assetId: z.string().uuid(), version: z.number().int().min(1) }))
    .max(30),
  successorDepartmentCode: z.string().max(40).nullish(),
});

@Controller()
export class HeritageController {
  constructor(private readonly heritage: HeritageService) {}

  @Post('projects/:id/assets')
  createAsset(@Current() actor: SessionAccount, @Param('id') id: string, @Body() body: unknown) {
    return this.heritage.createAsset(actor, id, AssetBody.parse(body));
  }

  @Get('projects/:id/assets')
  listAssets(@Current() actor: SessionAccount, @Param('id') id: string) {
    return this.heritage.listAssets(actor, id);
  }

  @Get('assets/:id')
  getAsset(@Current() actor: SessionAccount, @Param('id') id: string) {
    return this.heritage.getAsset(actor, id);
  }

  @Post('assets/:id/versions')
  addVersion(@Current() actor: SessionAccount, @Param('id') id: string, @Body() body: unknown) {
    return this.heritage.addVersion(actor, id, VersionBody.parse(body));
  }

  @Post('projects/:id/handovers')
  createHandover(@Current() actor: SessionAccount, @Param('id') id: string, @Body() body: unknown) {
    return this.heritage.createHandover(actor, id, HandoverBody.parse(body));
  }

  @Get('projects/:id/handovers')
  listHandovers(@Current() actor: SessionAccount, @Param('id') id: string) {
    return this.heritage.listHandovers(actor, id);
  }

  @Get('handovers')
  listVisible(@Current() actor: SessionAccount) {
    return this.heritage.listVisibleHandovers(actor);
  }

  @Get('handovers/:id')
  getHandover(@Current() actor: SessionAccount, @Param('id') id: string) {
    return this.heritage.getHandover(actor, id);
  }
}
