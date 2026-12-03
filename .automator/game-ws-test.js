const WebSocket = require('ws');

const BASE = process.env.BASE || 'https://xinxu-artflow.com';
const A = process.env.E2E_A;
const B = process.env.E2E_B;
const PW = process.env.E2E_PASSWORD;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];

function check(name, ok, detail) {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail !== undefined ? '  ' + JSON.stringify(detail) : ''}`);
}

async function api(pathname, options = {}) {
  const res = await fetch(BASE + pathname, {
    method: options.method || 'GET',
    headers: {
      'content-type': 'application/json',
      ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
    },
    body: options.data ? JSON.stringify(options.data) : undefined,
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}

function connect(token, code) {
  const ws = new WebSocket(
    BASE.replace('https://', 'wss://') + `/ws/game?code=${code}`,
    { headers: { authorization: `Bearer ${token}` } },
  );
  const queue = [];
  ws.on('message', (raw) => {
    queue.push(JSON.parse(raw.toString()));
  });
  return {
    ws,
    open: () =>
      new Promise((resolve, reject) => {
        ws.on('open', resolve);
        ws.on('error', reject);
      }),
    send: (obj) => ws.send(JSON.stringify(obj)),
    next: async (type, timeoutMs = 15000) => {
      const start = Date.now();
      while (Date.now() - start < timeoutMs) {
        const idx = queue.findIndex((m) => !type || m.type === type);
        if (idx >= 0) return queue.splice(idx, 1)[0];
        await sleep(50);
      }
      throw new Error(`timeout waiting ${type}`);
    },
    close: () => ws.close(),
  };
}

(async () => {
  if (!A || !B || !PW) throw new Error('set E2E_A, E2E_B and E2E_PASSWORD');

  const loginA = await api('/auth/login', {
    method: 'POST',
    data: { username: A, password: PW },
  });
  const loginB = await api('/auth/login', {
    method: 'POST',
    data: { username: B, password: PW },
  });
  check('两账号登录', loginA.status === 201 && loginB.status === 201);

  const room = await api('/games', { method: 'POST', data: {}, token: loginA.body.token });
  check('创建房间', room.status === 201 && /^[A-Z0-9]{6}$/.test(room.body.code), room.body);

  const ca = connect(loginA.body.token, room.body.code);
  const cb = connect(loginB.body.token, room.body.code);
  await Promise.all([ca.open(), cb.open()]);

  await ca.next('hello');
  await cb.next('hello');
  const stateA = await ca.next('state');
  const stateB = await cb.next('state');
  check('两人进入同一房间', stateA.state.roomId === stateB.state.roomId, stateA.state.code);
  check('房间有两名玩家', stateB.state.players.length === 2, stateB.state.players.map((p) => p.id));

  ca.send({ type: 'start' });
  let finished = false;
  let rounds = 0;
  let finalScores = null;

  while (!finished) {
    const round = await ca.next('round', 20000);
    rounds += 1;
    check(
      `第 ${rounds} 轮题目`,
      Boolean(round.state.question),
      { round: round.state.round, text: round.state.question && round.state.question.text },
    );

    await sleep(300);
    ca.send({ type: 'answer', round: round.state.round, choice: 0 });
    cb.send({ type: 'answer', round: round.state.round, choice: 0 });

    const result = await ca.next('result', 20000);
    check(
      `第 ${rounds} 轮结算`,
      result.result && Array.isArray(result.result.majority),
      {
        round: result.result && result.result.round,
        majority: result.result && result.result.majority,
        finished: result.finished,
      },
    );
    finished = result.finished === true;
    if (finished) finalScores = result.scores;
  }

  check('共 5 轮', rounds === 5, rounds);
  check(
    '双人默契得分',
    finalScores && finalScores.length === 2 && finalScores.every((s) => s.score === 5),
    finalScores,
  );

  ca.close();
  cb.close();

  const failed = results.filter((r) => !r.ok);
  console.log(`\nSUMMARY ${results.length - failed.length}/${results.length} passed`);
  if (failed.length) console.log('FAILED:', failed.map((f) => f.name).join(', '));
  setTimeout(() => process.exit(failed.length ? 1 : 0), 100);
})().catch((e) => {
  console.error('WS TEST ERROR', e.message);
  setTimeout(() => process.exit(2), 100);
});
