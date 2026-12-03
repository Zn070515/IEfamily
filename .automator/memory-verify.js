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

async function fill(page, placeholder, value) {
  for (const tag of ['input', 'textarea']) {
    const els = await page.$$(tag);
    for (const el of els) {
      const ph = await el.attribute('placeholder');
      if (ph && ph.includes(placeholder)) {
        await el.input(value);
        return true;
      }
    }
  }
  return false;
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
  const topic = `记忆演示${String(Date.now()).slice(-4)}`;
  try {
    if (!A || !B || !PW) throw new Error('set E2E_A, E2E_B and E2E_PASSWORD');

    const loginA = await api('/auth/login', { method: 'POST', data: { username: A, password: PW } });
    const loginB = await api('/auth/login', { method: 'POST', data: { username: B, password: PW } });
    const members = await api(`/members?q=${encodeURIComponent(B)}`, { token: loginA.body.token });
    const target = (members.body || []).find((m) => m.displayName === B);
    check('找到交流对象', Boolean(target), members.body && members.body.length);

    const invite = await api('/connections', {
      method: 'POST',
      token: loginA.body.token,
      data: { toId: target.id, topic, message: '' },
    });
    check('创建交流', invite.status === 201, invite.body);
    await api(`/connections/${invite.body.id}/accept`, {
      method: 'POST',
      token: loginB.body.token,
      data: {},
    });
    await api(`/connections/${invite.body.id}/complete`, {
      method: 'POST',
      token: loginB.body.token,
      data: { note: '完成' },
    });

    mp = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9421' });
    console.log('CONNECTED');
    await sleep(1800);

    let page = await loginUi(mp, A);
    await mp.navigateTo('/pages/connections/connections');
    await sleep(1400);
    page = await mp.currentPage();
    await tapButton(page, '我发出的');
    await sleep(1500);
    page = await mp.currentPage();
    const tapped = await tapInCard(page, topic, '沉淀为共同记忆');
    check('找到共同记忆入口', tapped);
    await sleep(1400);
    page = await mp.currentPage();
    check('进入记忆记录页', page.path.includes('memory-create'), page.path);

    await fill(page, '第一次一起外拍', '这次交流很有收获');
    await tapButton(page, '确认沉淀');
    await sleep(2600);
    page = await mp.currentPage();
    check('进入共同记忆列表', page.path.includes('memories'), page.path);

    const text = await page.$('.page').then((el) => el.text());
    check('共同记忆已生成', text.includes(topic) && text.includes('这次交流很有收获'));

    const failed = results.filter((r) => !r.ok);
    console.log(`\nSUMMARY ${results.length - failed.length}/${results.length} passed`);
    if (failed.length) {
      console.log('FAILED:', failed.map((f) => f.name).join(', '));
      process.exitCode = 1;
    }
  } catch (e) {
    console.error('E2E ERROR', (e && e.stack) || e);
    process.exitCode = 2;
  } finally {
    if (mp) {
      try {
        await mp.disconnect();
      } catch (e) {}
    }
  }
})();
