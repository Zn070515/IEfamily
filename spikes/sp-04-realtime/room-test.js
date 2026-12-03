const WebSocket = require('ws');

const URL = process.env.WS_URL || 'wss://xinxu-artflow.com/ws/room';
const results = [];

function check(name, ok, detail) {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + JSON.stringify(detail) : ''}`);
}

function connect() {
  const ws = new WebSocket(URL);
  const queue = [];
  const waiters = [];
  ws.on('message', (m) => {
    const msg = JSON.parse(m.toString());
    if (waiters.length) waiters.shift()(msg);
    else queue.push(msg);
  });
  return {
    ws,
    open: () => new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); }),
    send: (o) => ws.send(JSON.stringify(o)),
    next: (timeoutMs = 3000) =>
      new Promise((res, rej) => {
        if (queue.length) return res(queue.shift());
        const t = setTimeout(() => rej(new Error('timeout')), timeoutMs);
        waiters.push((m) => { clearTimeout(t); res(m); });
      }),
    none: (ms = 800) => new Promise((res) => setTimeout(() => res(!queue.length), ms)),
    close: () => ws.close(),
  };
}

(async () => {
  const c1 = connect();
  const c2 = connect();
  const c3 = connect();
  await Promise.all([c1.open(), c2.open(), c3.open()]);

  c1.send({ type: 'join', roomId: 'room-1', clientId: 'client-1' });
  const j1 = await c1.next();
  check('c1 加入房间', j1.type === 'joined' && j1.state.version === 0, j1.state);

  c2.send({ type: 'join', roomId: 'room-1', clientId: 'client-2' });
  const j2 = await c2.next();
  check('c2 加入同一房间', j2.type === 'joined', j2.roomId);

  c3.send({ type: 'join', roomId: 'room-2', clientId: 'client-3' });
  const j3 = await c3.next();
  check('c3 加入另一房间', j3.type === 'joined', j3.roomId);

  c1.send({ type: 'action', cmdId: 'cmd-1' });
  const s1 = await c1.next();
  const s2 = await c2.next();
  check('同房间双端收到状态', s1.state.version === 1 && s2.state.version === 1, { v1: s1.state.version, v2: s2.state.version });
  const isolated = await c3.none();
  check('跨房间无泄漏', isolated);

  c1.send({ type: 'action', cmdId: 'cmd-1' });
  const dup = await c1.next();
  check('重复提交被去重', dup.deduped === true && dup.state.version === 1, dup.state);

  c2.close();
  await new Promise((r) => setTimeout(r, 300));

  const c2b = connect();
  await c2b.open();
  c2b.send({ type: 'join', roomId: 'room-1', clientId: 'client-2' });
  const rejoin = await c2b.next();
  check('断线重连恢复状态', rejoin.type === 'joined' && rejoin.state.version === 1, rejoin.state);

  c1.send({ type: 'action', cmdId: 'cmd-2' });
  const s3 = await c1.next();
  const s4 = await c2b.next();
  check('重连后继续收敛', s3.state.version === 2 && s4.state.version === 2, { v1: s3.state.version, v2: s4.state.version });

  c1.close(); c2b.close(); c3.close();

  const failed = results.filter((r) => !r.ok);
  console.log(`\nSUMMARY ${results.length - failed.length}/${results.length} passed`);
  if (failed.length) process.exitCode = 1;
})().catch((e) => {
  console.error('ROOM TEST ERROR', e.message);
  process.exitCode = 2;
});
