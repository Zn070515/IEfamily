const automator = require('miniprogram-automator');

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
  const stamp = String(Date.now()).slice(-5);
  try {
    if (!A || !PW) throw new Error('set E2E_A and E2E_PASSWORD');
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
    const homeText = await page.$('.page').then((el) => el.text());
    check('首页出现我的待办', homeText.includes('我的待办'));
    check('首页出现业务锚点', homeText.includes('业务锚点'));

    await mp.navigateTo('/pages/inbox/inbox');
    await sleep(1600);
    page = await mp.currentPage();
    const inboxText = await page.$('.page').then((el) => el.text());
    check('待办页可打开', inboxText.includes('我的待办'), inboxText.slice(0, 60));

    await mp.navigateTo('/pages/anchors/anchors');
    await sleep(1600);
    page = await mp.currentPage();
    const anchorInputs = await page.$$('input');
    check('锚点页有创建表单', anchorInputs.length >= 2, anchorInputs.length);
    await anchorInputs[0].input(`自动化锚点${stamp}`);
    await anchorInputs[1].input('界面验收');
    const created = await tapButton(page, '创建锚点');
    check('点击创建锚点', created);
    await sleep(1800);
    page = await mp.currentPage();
    check('进入锚点详情', page.path.includes('anchor/anchor'), page.path);

    await waitFor(page, (d) => d.anchor && d.canWrite);
    const detailInputs = await page.$$('input');
    check('详情页有外部链接输入', detailInputs.length >= 2, detailInputs.length);
    await detailInputs[detailInputs.length - 2].input('https://artflow.example/ui-check');
    await detailInputs[detailInputs.length - 1].input('界面验收链接');
    await tapButton(page, '添加外部链接');
    const data = await waitFor(page, (d) => d.links && d.links.some((l) => l.kind === 'external'));
    check('外部链接已添加', data.links.some((l) => l.label === '界面验收链接'));
    const detailText = await page.$('.page').then((el) => el.text());
    check('详情展示外部链接', detailText.includes('界面验收链接'));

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
