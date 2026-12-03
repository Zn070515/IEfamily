import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { assertProductionConfig } from './platform/config';
import { runMigrations } from './platform/db';
import { GamesService } from './contexts/experience/games/games.service';
import { attachGameServer } from './contexts/experience/games/gateway';

async function bootstrap() {
  assertProductionConfig();
  await runMigrations();
  const app = await NestFactory.create(AppModule);
  app.enableShutdownHooks();
  // The API is only reachable through Caddy; trust one proxy hop so req.ip is
  // the real client (used by the login throttle). Never expose the API directly.
  app.getHttpAdapter().getInstance().set('trust proxy', 1);

  const server = await app.listen(Number(process.env.PORT || 3000), '0.0.0.0');
  const wss = attachGameServer(server, app.get(GamesService));

  const shutdown = () => {
    try {
      (wss as any).dispose?.();
      for (const client of wss.clients) client.terminate();
      wss.close();
    } catch {
      // best effort during shutdown
    }
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

bootstrap().catch((e) => {
  console.error(e);
  process.exit(1);
});
