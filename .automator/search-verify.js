const automator = require('miniprogram-automator');

const BASE = 'https://xinxu-artflow.com';
const A = process.env.E2E_A;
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

(async () => {
  let mp;
  const title = `搜索演示${String(Date.now()).slice(-5)}`;
  try {
    if (!A || !PW) throw new Error('set E2E_A and E2E_PASSWORD');

    const login = await api('/auth/login', {
      method: 'POST',
      data: { username: A, password: PW },
    });
    const project = await api('/projects', {
      method: 'POST',
      token: login.body.token,
      data: { title, description: '', mode: 'public' },
    });
    check('准备搜索项目', project.status === 201, project.status);

    mp = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9421' });
    await sleep(1800);
    await mp.evaluate(() => wx.clearStorageSync());
    await mp.reLaunch('/pages/login/login');
    await sleep(1500);
    let page = await mp.currentPage();
    const inputs = await page.$$('input');
    await inputs[0].input(A);
    await inputs[1].input(PW);
    await tapButton(page, '密码登录');
    await sleep(1800);

    page = await mp.currentPage();
    const home = await page.$('.page').then((el) => el.text());
    check('首页有全局搜索入口', home.includes('全局搜索'));

    await mp.navigateTo('/pages/members/members');
    await sleep(1600);
    page = await mp.currentPage();
    const members = await waitFor(page, (d) => Array.isArray(d.members) && d.members.length > 0);
    check('成员列表展示完整名册', members.members.length >= 40, members.members.length);

    await mp.navigateTo('/pages/search/search');
    await sleep(1200);
    page = await mp.currentPage();
    const searchInputs = await page.$$('input');
    await searchInputs[0].input(title);
    await tapButton(page, '搜索');
    const found = await waitFor(page, (d) => d.items && d.items.length > 0);
    check('搜索命中新建项目', found.items.some((x) => x.type === 'project' && x.title === title));

    const cards = await page.$$('.card');
    for (const card of cards) {
      const text = await card.text();
      if (text && text.includes(title)) {
        await card.tap();
        break;
      }
    }
    await sleep(1500);
    page = await mp.currentPage();
    check('从搜索结果进入项目', page.path.includes('project/project'), page.path);

    console.log(JSON.stringify({ projectId: project.body.id }));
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
