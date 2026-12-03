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
  try {
    if (!A || !PW) throw new Error('set E2E_A and E2E_PASSWORD');
    const login = await fetch(`${BASE}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: A, password: PW }),
    }).then((r) => r.json());

    const layout = await fetch(`${BASE}/departments/wenyi/layout`, {
      headers: { authorization: `Bearer ${login.token}` },
    }).then((r) => r.json());
    check('主席团可编辑文艺部布局', layout.editable === true, layout.editable);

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

    await mp.navigateTo('/pages/work/work?code=wenyi');
    await sleep(1600);
    page = await mp.currentPage();
    const work = await waitFor(page, (d) => d.loading === false);
    check('主席团跨部门工作可编辑', work.readOnly === false, work.readOnly);

    await mp.navigateTo('/pages/verify/verify');
    await sleep(1600);
    page = await mp.currentPage();
    const verify = await waitFor(page, (d) => d.loading === false && d.isPresidium === true);
    check('核验页出现部门选择器', verify.deptOptions.length > 5, verify.deptOptions.length);

    await mp.navigateTo('/pages/depts/depts');
    await sleep(1400);
    page = await mp.currentPage();
    const text = await page.$('.page').then((el) => el.text());
    check('部门目录有工作台入口', text.includes('工作台'));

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
