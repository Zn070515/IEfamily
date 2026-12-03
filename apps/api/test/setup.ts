import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';

export async function createNestApp() {
  const app = await NestFactory.create(AppModule, { logger: ['error'] });
  // Mirror main.ts: tests that exercise client IPs send X-Forwarded-For.
  app.getHttpAdapter().getInstance().set('trust proxy', 1);
  await app.init();
  return app;
}

export async function createApp() {
  const app = await createNestApp();
  return app.getHttpServer();
}
