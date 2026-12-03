import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { initDb } from './db';

async function bootstrap() {
  await initDb();
  const app = await NestFactory.create(AppModule);
  app.enableShutdownHooks();
  await app.listen(Number(process.env.PORT || 3000), '0.0.0.0');
  console.log(`sp-03 api listening on ${process.env.PORT || 3000}`);
}

bootstrap().catch((e) => {
  console.error('bootstrap failed', e);
  process.exit(1);
});
