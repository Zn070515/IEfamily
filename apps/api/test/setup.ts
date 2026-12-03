import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';

export async function createApp() {
  const app = await NestFactory.create(AppModule, { logger: ['error'] });
  await app.init();
  return app.getHttpServer();
}
