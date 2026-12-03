const { WebSocketServer } = require('ws');

const wss = new WebSocketServer({ port: 3000 });
const rooms = new Map();

function getRoom(id) {
  if (!rooms.has(id)) {
    rooms.set(id, { version: 0, answers: {}, seen: new Set(), clients: new Map() });
  }
  return rooms.get(id);
}

function snapshot(room) {
  return { version: room.version, answers: { ...room.answers } };
}

function send(ws, payload) {
  if (ws.readyState === 1) ws.send(JSON.stringify(payload));
}

wss.on('connection', (ws, req) => {
  const path = new URL(req.url, 'http://localhost').pathname;

  if (path === '/ws') {
    let seq = 0;
    seq += 1;
    send(ws, { type: 'hello', conn: seq });
    ws.on('message', (buf) => send(ws, { type: 'echo', text: buf.toString() }));
    return;
  }

  if (path !== '/ws/room') {
    ws.close(1008, 'unknown path');
    return;
  }

  let joined = null;

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw.toString()); } catch (e) { return send(ws, { type: 'error', error: 'bad json' }); }

    if (msg.type === 'join') {
      if (!msg.roomId || !msg.clientId) return send(ws, { type: 'error', error: 'roomId and clientId required' });
      joined = { roomId: msg.roomId, clientId: msg.clientId };
      const room = getRoom(msg.roomId);
      room.clients.set(msg.clientId, ws);
      return send(ws, { type: 'joined', roomId: msg.roomId, clientId: msg.clientId, state: snapshot(room) });
    }

    if (msg.type === 'action') {
      if (!joined) return send(ws, { type: 'error', error: 'join first' });
      if (!msg.cmdId) return send(ws, { type: 'error', error: 'cmdId required' });
      const room = getRoom(joined.roomId);

      if (room.seen.has(msg.cmdId)) {
        return send(ws, { type: 'state', deduped: true, state: snapshot(room) });
      }
      room.seen.add(msg.cmdId);
      room.version += 1;
      room.answers[joined.clientId] = (room.answers[joined.clientId] || 0) + 1;

      const out = { type: 'state', state: snapshot(room) };
      for (const [, client] of room.clients) send(client, out);
    }
  });

  ws.on('close', () => {
    if (joined) {
      const room = getRoom(joined.roomId);
      if (room.clients.get(joined.clientId) === ws) room.clients.delete(joined.clientId);
    }
  });
});

console.log('sp-04 room + echo server listening on 3000');
