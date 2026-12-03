import { WebSocket, WebSocketServer } from 'ws';
import { verifySession } from '../../membership/auth/session.service';
import { pool } from '../../../platform/db';
import { ANSWER_MS, GamesService } from './games.service';

type Conn = {
  ws: WebSocket;
  accountId: string;
  roomId: string | null;
};

type Actor = { id: string; kind: 'member' | 'observer' | 'admin'; departmentCode: null };

const BETWEEN_ROUNDS_MS = 3000;

export function attachGameGateway(wss: WebSocketServer, games: GamesService) {
  const conns = new Map<WebSocket, Conn>();
  const timers = new Map<string, NodeJS.Timeout>();

  function send(ws: WebSocket, payload: object) {
    if (ws.readyState === 1) ws.send(JSON.stringify(payload));
  }

  function broadcast(roomId: string, payload: object) {
    const text = JSON.stringify(payload);
    for (const [ws, conn] of conns) {
      if (conn.roomId === roomId && ws.readyState === 1) ws.send(text);
    }
  }

  function clearTimer(roomId: string) {
    const timer = timers.get(roomId);
    if (timer) {
      clearTimeout(timer);
      timers.delete(roomId);
    }
  }

  function armAnswerTimer(roomId: string, round: number, delayMs: number = ANSWER_MS) {
    clearTimer(roomId);
    timers.set(
      roomId,
      setTimeout(() => {
        timers.delete(roomId);
        reveal(roomId, round).catch((e) => console.error('game reveal failed', e));
      }, Math.max(0, delayMs)),
    );
  }

  function armAdvance(roomId: string) {
    clearTimer(roomId);
    timers.set(
      roomId,
      setTimeout(() => {
        timers.delete(roomId);
        advance(roomId).catch((e) => console.error('game advance failed', e));
      }, BETWEEN_ROUNDS_MS),
    );
  }

  async function reveal(roomId: string, expectedRound?: number) {
    clearTimer(roomId);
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

  async function joinAndSend(conn: Conn, actor: Actor, code: string) {
    const state = await games.join(actor, code);
    conn.roomId = state.roomId;
    const pub = await games.publicState(state.roomId);
    broadcast(state.roomId, { type: 'state', state: pub });
    send(conn.ws, { type: 'state', state: await games.state(actor, state.roomId), selfId: actor.id });
    await ensureFlow(state.roomId);
  }

  wss.on('connection', async (ws: WebSocket, req: any) => {
    const url = new URL(req.url || '', 'http://localhost');
    const header = String(req.headers?.authorization || '');
    if (!header.startsWith('Bearer ')) {
      ws.close(4401, 'unauthorized');
      return;
    }

    let payload;
    try {
      payload = await verifySession(header.slice(7));
    } catch {
      ws.close(4401, 'unauthorized');
      return;
    }
    const actor = await actorFor(payload);
    if (!actor) {
      ws.close(4401, 'unauthorized');
      return;
    }

    const conn: Conn = { ws, accountId: actor.id, roomId: null };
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
      let msg: any;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return send(ws, { type: 'error', message: 'bad json' });
      }

      try {
        if (msg.type === 'join') {
          if (!msg.code) return send(ws, { type: 'error', message: 'code required' });
          return await joinAndSend(conn, actor, String(msg.code));
        }
        if (!conn.roomId) return send(ws, { type: 'error', message: 'join a room first' });

        if (msg.type === 'start') {
          await games.start(actor, conn.roomId);
          const state = await games.publicState(conn.roomId);
          broadcast(conn.roomId, { type: 'round', state });
          await ensureFlow(conn.roomId);
          return;
        }

        if (msg.type === 'answer') {
          const res = await games.answer(
            actor,
            conn.roomId,
            Number(msg.round),
            Number(msg.choice),
          );
          broadcast(conn.roomId, {
            type: 'answered',
            answered: res.answered,
            total: res.total,
          });
          if (res.allAnswered) await reveal(conn.roomId, Number(msg.round));
          return;
        }

        if (msg.type === 'state') {
          send(ws, {
            type: 'state',
            state: await games.state(actor, conn.roomId),
            selfId: actor.id,
          });
          return;
        }
      } catch (e: any) {
        send(ws, { type: 'error', message: e?.message || 'request failed' });
      }
    });

    ws.on('close', () => {
      conns.delete(ws);
    });
  });
}
