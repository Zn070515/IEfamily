import { WebSocket, WebSocketServer } from 'ws';
import { verifySession } from '../../membership/auth/session.service';
import { pool } from '../../../platform/db';
import { allowWithin } from '../../../platform/rate-limit';
import { onSessionRevoked } from '../../../platform/session-events';
import { ANSWER_MS, GamesService } from './games.service';

type Conn = {
  ws: WebSocket;
  accountId: string;
  token: string;
  tokenVersion: number;
  expiresAt: number;
  roomId: string | null;
};

type Actor = { id: string; kind: 'member' | 'observer' | 'admin'; departmentCode: null };

const BETWEEN_ROUNDS_MS = Number(process.env.GAME_BETWEEN_ROUNDS_MS || 3000);
const WS_MAX_PAYLOAD = Number(process.env.WS_MAX_PAYLOAD_BYTES || 16 * 1024);
const WS_MAX_MESSAGES = Number(process.env.WS_MESSAGES_PER_10S || 60);
const WS_MAX_CONNECTIONS = Number(process.env.WS_MAX_CONNECTIONS || 5);
const WS_SWEEP_MS = Number(process.env.WS_SWEEP_MS || 30000);

export function attachGameServer(server: any, games: GamesService) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: WS_MAX_PAYLOAD });
  (wss as any).dispose = attachGameGateway(wss, games);
  server.on('upgrade', (req: any, socket: any, head: Buffer) => {
    const url = new URL(req.url || '', 'http://localhost');
    if (url.pathname !== '/ws/game') {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  });
  return wss;
}

export function attachGameGateway(wss: WebSocketServer, games: GamesService) {
  const conns = new Map<WebSocket, Conn>();
  /** accountId -> open sockets, so one account cannot exhaust the process. */
  const accountConns = new Map<string, number>();

  // Password changes revoke sessions; close matching sockets immediately so a
  // silent connection cannot keep receiving room broadcasts.
  const unsubscribe = onSessionRevoked((accountId) => {
    for (const [ws, conn] of conns) {
      if (conn.accountId === accountId) ws.close(4401, 'session revoked');
    }
  });

  /** roomId -> generation token + timer. Only the owning generation may fire. */
  const timers = new Map<string, { token: number; timeout: NodeJS.Timeout }>();
  let timerSeq = 0;
  let sweeper: NodeJS.Timeout | null = null;

  const dispose = () => {
    unsubscribe();
    if (sweeper) clearInterval(sweeper);
    for (const entry of timers.values()) clearTimeout(entry.timeout);
    timers.clear();
    for (const ws of conns.keys()) {
      try {
        ws.terminate();
      } catch {
        // already closed
      }
    }
  };
  wss.on('close', dispose);

  // Close sockets whose JWT expired or whose token_version was changed by
  // another process (rotation script, admin tooling). Broadcasts check expiry
  // too, so an idle room does not depend on this sweep alone.
  sweeper = setInterval(async () => {
    const now = Date.now();
    const versions = new Map<string, number>();
    for (const [ws, conn] of conns) {
      if (conn.expiresAt && conn.expiresAt <= now) {
        ws.close(4401, 'session expired');
        continue;
      }
      versions.set(conn.accountId, conn.tokenVersion);
    }
    if (versions.size === 0) return;
    try {
      const r = await pool.query(
        'SELECT id, token_version FROM accounts WHERE id = ANY($1::uuid[])',
        [[...versions.keys()]],
      );
      const current = new Map(r.rows.map((x) => [x.id, x.token_version]));
      for (const [ws, conn] of conns) {
        const expected = versions.get(conn.accountId);
        if (expected === undefined) continue;
        if ((current.get(conn.accountId) ?? -1) !== expected) {
          ws.close(4401, 'session revoked');
        }
      }
    } catch {
      // A transient DB error must not take the gateway down; next sweep retries.
    }
  }, WS_SWEEP_MS);
  sweeper.unref?.();

  function send(ws: WebSocket, payload: object) {
    if (ws.readyState === 1) ws.send(JSON.stringify(payload));
  }

  function broadcast(roomId: string, payload: object, except?: WebSocket) {
    const text = JSON.stringify(payload);
    const now = Date.now();
    for (const [ws, conn] of conns) {
      if (ws === except) continue;
      if (conn.expiresAt && conn.expiresAt <= now) {
        ws.close(4401, 'session expired');
        continue;
      }
      if (conn.roomId === roomId && ws.readyState === 1) ws.send(text);
    }
  }

  function clearTimer(roomId: string, token?: number) {
    const entry = timers.get(roomId);
    if (!entry) return;
    if (token !== undefined && entry.token !== token) return;
    clearTimeout(entry.timeout);
    timers.delete(roomId);
  }

  function armAnswerTimer(roomId: string, round: number, delayMs: number = ANSWER_MS) {
    clearTimer(roomId);
    const token = ++timerSeq;
    const timeout = setTimeout(() => {
      const entry = timers.get(roomId);
      if (!entry || entry.token !== token) return;
      timers.delete(roomId);
      reveal(roomId, round).catch((e) => console.error('game reveal failed', e));
    }, Math.max(0, delayMs));
    timers.set(roomId, { token, timeout });
  }

  function armAdvance(roomId: string) {
    clearTimer(roomId);
    const token = ++timerSeq;
    const timeout = setTimeout(() => {
      const entry = timers.get(roomId);
      if (!entry || entry.token !== token) return;
      timers.delete(roomId);
      advance(roomId).catch((e) => console.error('game advance failed', e));
    }, BETWEEN_ROUNDS_MS);
    timers.set(roomId, { token, timeout });
  }

  async function reveal(roomId: string, expectedRound?: number) {
    // Callers own timer cancellation; a stale generation never reaches here.
    const res = await games.reveal(null, roomId, expectedRound);
    if (res.skipped) return;
    broadcast(roomId, {
      type: 'result',
      result: res.result,
      scores: res.scores || [],
      finished: res.finished,
    });
    if (!res.finished) armAdvance(roomId);
  }

  async function advance(roomId: string) {
    const question = await games.advance(roomId);
    if (!question) return;
    const state = await games.publicState(roomId);
    broadcast(roomId, { type: 'round', state });
    await ensureFlow(roomId);
  }

  async function ensureFlow(roomId: string) {
    const room = await games.room(roomId);
    if (room.status !== 'playing') return;

    if (room.phase === 'answering') {
      const deadline = room.answer_deadline
        ? new Date(room.answer_deadline).getTime()
        : Date.now() + ANSWER_MS;
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        clearTimer(roomId);
        await reveal(roomId, room.round);
        return;
      }
      if (!timers.has(roomId)) armAnswerTimer(roomId, room.round, remaining);
    } else if (room.phase === 'revealed' && !timers.has(roomId)) {
      armAdvance(roomId);
    }
  }

  async function actorFor(payload: { sub: string; ver: number }): Promise<Actor | null> {
    const r = await pool.query(
      'SELECT id, kind, token_version FROM accounts WHERE id = $1',
      [payload.sub],
    );
    if (r.rowCount === 0) return null;
    if ((payload.ver ?? 0) !== r.rows[0].token_version) return null;
    return { id: r.rows[0].id, kind: r.rows[0].kind, departmentCode: null };
  }

  /** Re-check signature/expiry and token_version on every command. */
  async function revalidate(conn: Conn): Promise<Actor | null> {
    try {
      const payload = await verifySession(conn.token);
      return actorFor(payload);
    } catch {
      return null;
    }
  }

  async function joinAndSend(conn: Conn, actor: Actor, code: string) {
    const state = await games.join(actor, code);
    conn.roomId = state.roomId;
    const pub = await games.publicState(state.roomId);
    send(conn.ws, { type: 'state', state: await games.state(actor, state.roomId), selfId: actor.id });
    broadcast(state.roomId, { type: 'state', state: pub }, conn.ws);
    await ensureFlow(state.roomId);
  }

  wss.on('connection', async (ws: WebSocket, req: any) => {
    const url = new URL(req.url || '', 'http://localhost');
    const header = String(req.headers?.authorization || '');
    if (!header.startsWith('Bearer ')) {
      ws.close(4401, 'unauthorized');
      return;
    }

    const token = header.slice(7);
    let payload;
    try {
      payload = await verifySession(token);
    } catch {
      ws.close(4401, 'unauthorized');
      return;
    }
    const actor = await actorFor(payload);
    if (!actor) {
      ws.close(4401, 'unauthorized');
      return;
    }

    const openSockets = accountConns.get(actor.id) || 0;
    if (openSockets >= WS_MAX_CONNECTIONS) {
      ws.close(4429, 'too many connections');
      return;
    }
    accountConns.set(actor.id, openSockets + 1);

    ws.on('error', () => {
      // Oversized frames and abrupt disconnects are handled by close events.
    });

    const conn: Conn = {
      ws,
      accountId: actor.id,
      token,
      tokenVersion: Number(payload.ver ?? 0),
      expiresAt: payload.exp ? payload.exp * 1000 : 0,
      roomId: null,
    };
    conns.set(ws, conn);
    send(ws, { type: 'hello', selfId: actor.id });

    const code = url.searchParams.get('code');
    if (code) {
      try {
        await joinAndSend(conn, actor, code);
      } catch (e: any) {
        send(ws, { type: 'error', message: e?.message || 'join failed' });
      }
    }

    ws.on('message', async (raw) => {
      if (!allowWithin(`ws:${conn.accountId}`, WS_MAX_MESSAGES, 10_000)) {
        send(ws, { type: 'error', message: 'too many messages' });
        ws.close(4429, 'rate limited');
        return;
      }

      let msg: any;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return send(ws, { type: 'error', message: 'bad json' });
      }

      // Every command revalidates the session: password change or expiry closes
      // an already-open connection instead of trusting the handshake actor.
      const current = await revalidate(conn);
      if (!current) {
        ws.close(4401, 'session revoked');
        return;
      }

      try {
        if (msg.type === 'join') {
          if (!msg.code) return send(ws, { type: 'error', message: 'code required' });
          return await joinAndSend(conn, current, String(msg.code));
        }
        if (!conn.roomId) return send(ws, { type: 'error', message: 'join a room first' });

        if (msg.type === 'start') {
          await games.start(current, conn.roomId);
          const state = await games.publicState(conn.roomId);
          broadcast(conn.roomId, { type: 'round', state });
          await ensureFlow(conn.roomId);
          return;
        }

        if (msg.type === 'answer') {
          const res = await games.answer(
            current,
            conn.roomId,
            Number(msg.round),
            Number(msg.choice),
          );
          broadcast(conn.roomId, {
            type: 'answered',
            answered: res.answered,
            total: res.total,
          });
          if (res.allAnswered) {
            clearTimer(conn.roomId);
            await reveal(conn.roomId, Number(msg.round));
          }
          return;
        }

        if (msg.type === 'state') {
          send(ws, {
            type: 'state',
            state: await games.state(current, conn.roomId),
            selfId: current.id,
          });
          return;
        }
      } catch (e: any) {
        send(ws, { type: 'error', message: e?.message || 'request failed' });
      }
    });

    ws.on('close', () => {
      conns.delete(ws);
      const remaining = (accountConns.get(actor.id) || 1) - 1;
      if (remaining <= 0) accountConns.delete(actor.id);
      else accountConns.set(actor.id, remaining);
    });
  });

  return dispose;
}
