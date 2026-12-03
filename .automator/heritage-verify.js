const automator = require('miniprogram-automator');
const path = require('path');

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
    if (t && t.trim() === text) {
      await b.tap();
      return true;
    }
  }
  for (const b of buttons) {
    const t = await b.text();
    if (t && t.includes(text)) {
      await b.tap();
      return true;
    }
  }
  return false;
}

async function tapSelectorText(page, selector, text) {
  const found = await page.$$(selector);
  const els = Array.isArray(found) ? found : found ? [found] : [];
  for (const el of els) {
    const t = await el.text();
    if (t && t.includes(text)) {
      await el.tap();
      return true;
    }
  }
  return false;
}

async function tapCard(page, text) {
  const cards = await page.$$('.card');
  for (const c of cards) {
    const t = await c.text();
    if (t && t.includes(text)) {
      await c.tap();
      return true;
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

async function waitFor(page, predicate, timeoutMs = 15000) {
  const start = Date.now();
  let last = null;
  while (Date.now() - start < timeoutMs) {
    last = await page.data();
    if (predicate(last)) return last;
    await sleep(200);
  }
  throw new Error(`state wait timeout: ${JSON.stringify({ path: page.path, assets: last && last.assets && last.assets.length, handovers: last && last.handovers && last.handovers.length, versions: last && last.versions && last.versions.length })}`);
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
  const title = `传承演示${String(Date.now()).slice(-4)}`;
  try {
    if (!A || !PW) throw new Error('set E2E_A and E2E_PASSWORD');
    mp = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9421' });
    console.log('CONNECTED');
    await sleep(2000);

    let page = await loginUi(mp, A);
    const loginData = await page.data();
    console.log('AFTER LOGIN', page.path, JSON.stringify({ error: loginData.error, needBind: loginData.needBind }));
    await mp.navigateTo('/pages/projects/projects');
    await sleep(1200);
    page = await mp.currentPage();

    await tapButton(page, '新建');
    await sleep(400);
    await fill(page, '例如：十佳决赛协作', title);
    await tapButton(page, '创建项目');
    await sleep(1800);
    page = await mp.currentPage();
    check('进入项目详情', page.path.includes('project/project'), page.path);

    await fill(page, '例如：十佳策划', '策划案');
    await fill(page, '文本内容或链接', 'V1 初稿');
    await tapButton(page, '创建资产');
    let data = await waitFor(page, (d) => d.assets && d.assets.length === 1);
    check('资产 v1 已创建', data.assets[0].versions[0].content === 'V1 初稿', data.assets[0].versions[0].version);

    await tapSelectorText(page, '.item', '策划案');
    await sleep(1400);
    page = await mp.currentPage();
    check('进入资产页', page.path.includes('asset/asset'), page.path);

    await fill(page, '链接或文本内容', 'V2 修订');
    await tapButton(page, '保存为下一版');
    data = await waitFor(page, (d) => d.versions && d.versions.length === 2);
    check('版本 v2 已创建', data.versions[0].content === 'V2 修订', data.versions.map((v) => v.version));

    await mp.navigateBack();
    await sleep(1600);
    page = await mp.currentPage();
    data = await waitFor(page, (d) => d.assets && d.assets[0] && d.assets[0].versions[0].version === 2);
    check('回到项目并看到 v2', data.assets[0].versions[0].version === 2);

    await fill(page, '给下一届的经验与注意事项', '交接给下一届');
    await tapButton(page, '用当前各资产最新版本创建交接包');
    data = await waitFor(page, (d) => d.handovers && d.handovers.length === 1);
    check(
      '交接包固定 v2',
      data.handovers[0].refs[0].version === 2 && data.handovers[0].refs[0].content === 'V2 修订',
      data.handovers[0].refs[0],
    );

    await tapSelectorText(page, '.item', '策划案');
    await sleep(1400);
    page = await mp.currentPage();
    await fill(page, '链接或文本内容', 'V3 定稿');
    await tapButton(page, '保存为下一版');
    await waitFor(page, (d) => d.versions && d.versions.length === 3);

    await mp.navigateBack();
    await sleep(1600);
    page = await mp.currentPage();
    data = await waitFor(page, (d) => d.assets && d.assets[0] && d.assets[0].versions[0].version === 3);
    check('资产已到 v3', data.assets[0].versions[0].version === 3);

    await mp.navigateTo('/pages/handovers/handovers');
    await sleep(1400);
    page = await mp.currentPage();
    const opened = await tapCard(page, title);
    check('交接包列表可见', opened);
    await sleep(1400);
    page = await mp.currentPage();
    data = await page.data();
    check('交接包内容仍是 v2', data.item && data.item.refs[0].version === 2, data.item && data.item.refs[0]);

    const shot = path.join(__dirname, 'heritage-result.png');
    await mp.screenshot({ path: shot });
    console.log('SCREENSHOT:', shot);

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
