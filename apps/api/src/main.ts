import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { runMigrations } from './platform/db';
import { GamesService } from './contexts/experience/games/games.service';
import { attachGameServer } from './contexts/experience/games/gateway';

async function bootstrap() {
  await runMigrations();
  const app = await NestFactory.create(AppModule);
  app.enableShutdownHooks();

  const server = await app.listen(Number(process.env.PORT || 3000), '0.0.0.0');
  attachGameServer(server, app.get(GamesService));
}

bootstrap().catch((e) => {
  console.error(e);
  process.exit(1);
});
