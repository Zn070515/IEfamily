const automator = require('miniprogram-automator');

const BASE = 'https://xinxu-artflow.com';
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

async function tapButton(page, text) {
  const buttons = await page.$$('button');
  for (const b of buttons) {
    const t = await b.text();
    if (t && t.includes(text)) {
      await b.tap();
      return true;
    }
  }
  return false;
}

async function tapInCard(page, cardText, buttonText) {
  const cards = await page.$$('.card');
  for (const card of cards) {
    const t = await card.text();
    if (!t || !t.includes(cardText)) continue;
    const buttons = await card.$$('button');
    for (const b of buttons) {
      const bt = await b.text();
      if (bt && bt.includes(buttonText)) {
        await b.tap();
        return true;
      }
    }
  }
  return false;
}

async function waitFor(page, predicate, timeoutMs = 12000) {
  const start = Date.now();
  let last = null;
  while (Date.now() - start < timeoutMs) {
    last = await page.data();
    if (predicate(last)) return last;
    await sleep(200);
  }
  throw new Error(`state wait timeout: ${JSON.stringify(last)}`);
}

async function loginUi(mp, username) {
  for (let i = 0; i < 20; i += 1) {
    const p = await mp.currentPage().catch(() => null);
    if (p) break;
    await sleep(500);
  }
  await mp.evaluate(() => {
    wx.clearStorageSync();
  });
  await mp.reLaunch('/pages/login/login');
  await sleep(1500);
  const page = await mp.currentPage();
  const inputs = await page.$$('input');
  await inputs[0].input(username);
  await inputs[1].input(PW);
  await tapButton(page, '密码登录');
  await sleep(1600);
  return mp.currentPage();
}

(async () => {
  let mp;
  const topic = `日程演示${String(Date.now()).slice(-4)}`;
  try {
    if (!A || !B || !PW) throw new Error('set E2E_A, E2E_B and E2E_PASSWORD');

    const loginA = await api('/auth/login', { method: 'POST', data: { username: A, password: PW } });
    const loginB = await api('/auth/login', { method: 'POST', data: { username: B, password: PW } });
    const members = await api(`/members?q=${encodeURIComponent(B)}`, { token: loginA.body.token });
    const target = (members.body || []).find((m) => m.displayName === B);
    const invite = await api('/connections', {
      method: 'POST',
      token: loginA.body.token,
      data: { toId: target.id, topic, message: '' },
    });
    await api(`/connections/${invite.body.id}/accept`, {
      method: 'POST',
      token: loginB.body.token,
      data: {},
    });
    check('创建并接受交流', invite.status === 201, invite.body);

    mp = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9421' });
    console.log('CONNECTED');
    await sleep(1800);

    let page = await loginUi(mp, A);
    await mp.navigateTo('/pages/connections/connections');
    await sleep(1400);
    page = await mp.currentPage();
    await tapButton(page, '我发出的');
    await sleep(1400);
    page = await mp.currentPage();
    const opened = await tapInCard(page, topic, '约时间');
    check('找到约时间入口', opened);
    await sleep(1400);
    page = await mp.currentPage();
    check('进入约时间页', page.path.includes('slots'), page.path);

    await tapButton(page, '提议这个时间');
    const data = await waitFor(page, (d) => d.slots && d.slots.length >= 1);
    check('时间已提议', data.slots[0].status === 'proposed', data.slots[0].status);
    check('自己的提议等待对方确认', data.slots[0].mine === true);

    const confirmed = await api(`/connections/${invite.body.id}/slots/${data.slots[0].id}/confirm`, {
      method: 'POST',
      token: loginB.body.token,
      data: {},
    });
    check('由对方确认时间', confirmed.status === 201);

    await mp.navigateTo('/pages/schedule/schedule');
    await sleep(1600);
    page = await mp.currentPage();
    const text = await page.$('.page').then((el) => el.text());
    check('日程包含交流', text.includes(topic), text.slice(0, 120));

    const failed = results.filter((r) => !r.ok);
    console.log(`\nSUMMARY ${results.length - failed.length}/${results.length} passed`);
    if (failed.length) console.log('FAILED:', failed.map((f) => f.name).join(', '));
    process.exitCode = failed.length ? 1 : 0;
  } catch (e) {
    console.error('E2E ERROR', (e && e.stack) || e);
    process.exitCode = 2;
  } finally {
    if (mp) {
      try {
        await mp.disconnect();
      } catch (e) {}
    }
    setTimeout(() => process.exit(process.exitCode || 0), 100);
  }
})();
