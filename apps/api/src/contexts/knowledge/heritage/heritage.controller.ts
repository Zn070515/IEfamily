import { createReadStream } from 'node:fs';
import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { pageFrom } from '../../../platform/pagination';
import { FileInterceptor } from '@nestjs/platform-express';
import { z } from 'zod';
import { Current } from '../../membership/auth/current.decorator';
import { config } from '../../../platform/config';
import type { SessionAccount } from '../../../platform/session-account';
import { HeritageService } from './heritage.service';
import { uploadPath } from './file-storage';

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

const FileAssetBody = z.object({
  title: z.string().trim().min(1).max(120),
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
  listAssets(
    @Current() actor: SessionAccount,
    @Param('id') id: string,
    @Query() query: Record<string, unknown>,
  ) {
    return this.heritage.listAssets(actor, id, pageFrom(query, 200, 500));
  }

  @Get('assets/:id')
  getAsset(@Current() actor: SessionAccount, @Param('id') id: string) {
    return this.heritage.getAsset(actor, id);
  }

  @Post('assets/:id/versions')
  addVersion(@Current() actor: SessionAccount, @Param('id') id: string, @Body() body: unknown) {
    return this.heritage.addVersion(actor, id, VersionBody.parse(body));
  }

  @Post('projects/:id/assets/file')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: config.maxUploadBytes } }))
  createFileAsset(
    @Current() actor: SessionAccount,
    @Param('id') id: string,
    @UploadedFile() file: any,
    @Body() body: any,
  ) {
    const input = FileAssetBody.parse({ title: body.title, note: body.note || '' });
    return this.heritage.createFileAsset(actor, id, input, file);
  }

  @Post('assets/:id/versions/file')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: config.maxUploadBytes } }))
  addFileVersion(
    @Current() actor: SessionAccount,
    @Param('id') id: string,
    @UploadedFile() file: any,
    @Body() body: any,
  ) {
    return this.heritage.addFileVersion(actor, id, body.note || '', file);
  }

  @Get('files/:id')
  async download(
    @Current() actor: SessionAccount,
    @Param('id') id: string,
    @Res({ passthrough: true }) res: any,
  ) {
    const meta = await this.heritage.fileForDownload(actor, z.string().uuid().parse(id));
    res.set({
      'Content-Type': meta.mime,
      'Content-Length': String(meta.bytes),
      'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(meta.originalName)}`,
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': 'sandbox',
      'Cache-Control': 'private, max-age=60',
    });
    return new StreamableFile(createReadStream(uploadPath(meta.storageKey)));
  }

  @Post('projects/:id/handovers')
  createHandover(@Current() actor: SessionAccount, @Param('id') id: string, @Body() body: unknown) {
    return this.heritage.createHandover(actor, id, HandoverBody.parse(body));
  }

  @Get('projects/:id/handovers')
  listHandovers(
    @Current() actor: SessionAccount,
    @Param('id') id: string,
    @Query() query: Record<string, unknown>,
  ) {
    return this.heritage.listHandovers(actor, id, pageFrom(query, 50, 100));
  }

  @Get('handovers')
  listVisible(@Current() actor: SessionAccount, @Query() query: Record<string, unknown>) {
    return this.heritage.listVisibleHandovers(actor, pageFrom(query, 50, 100));
  }

  @Get('handovers/:id')
  getHandover(@Current() actor: SessionAccount, @Param('id') id: string) {
    return this.heritage.getHandover(actor, id);
  }
}
