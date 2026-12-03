import 'reflect-metadata';
import { WebSocketServer } from 'ws';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { runMigrations } from './platform/db';
import { GamesService } from './contexts/experience/games/games.service';
import { attachGameGateway } from './contexts/experience/games/gateway';

async function bootstrap() {
  await runMigrations();
  const app = await NestFactory.create(AppModule);
  app.enableShutdownHooks();

  const server = (await app.listen(Number(process.env.PORT || 3000), '0.0.0.0')) as any;
  const wss = new WebSocketServer({ noServer: true });
  attachGameGateway(wss, app.get(GamesService));

  server.on('upgrade', (req: any, socket: any, head: Buffer) => {
    const url = new URL(req.url || '', 'http://localhost');
    if (url.pathname !== '/ws/game') {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  });
}

bootstrap().catch((e) => {
  console.error(e);
  process.exit(1);
});
