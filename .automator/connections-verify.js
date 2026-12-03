const automator = require('miniprogram-automator');
const path = require('path');

const A = process.env.E2E_A;
const B = process.env.E2E_B;
const PW = process.env.E2E_PASSWORD || 'xxtx123456';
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

async function fillByPlaceholder(page, placeholder, value) {
  const inputs = await page.$$('input');
  for (const el of inputs) {
    const ph = await el.attribute('placeholder');
    if (ph && ph.includes(placeholder)) {
      await el.input(value);
      return true;
    }
  }
  const textareas = await page.$$('textarea');
  for (const el of textareas) {
    const ph = await el.attribute('placeholder');
    if (ph && ph.includes(placeholder)) {
      await el.input(value);
      return true;
    }
  }
  return false;
}

async function loginUi(mp, username) {
  await mp.evaluate(() => {
    wx.clearStorageSync();
  });
  await mp.reLaunch('/pages/login/login');
  await sleep(1400);
  let page = await mp.currentPage();
  if (!page) {
    await sleep(1200);
    page = await mp.currentPage();
  }
  const inputs = await page.$$('input');
  await inputs[0].input(username);
  await inputs[1].input(PW);
  await tapButton(page, '密码登录');
  await sleep(1600);
  return mp.currentPage();
}

(async () => {
  let mp;
  try {
    if (!A || !B) throw new Error('set E2E_A and E2E_B environment variables');
    mp = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9421' });
    console.log('CONNECTED');
    await sleep(1500);

    let page = await loginUi(mp, A);
    await mp.navigateTo('/pages/members/members');
    await sleep(1200);
    page = await mp.currentPage();
    await tapButton(page, '我的名片');
    await sleep(1200);
    page = await mp.currentPage();
    check('进入名片编辑', page.path.includes('card'), page.path);

    await fillByPlaceholder(page, '会拍照的文艺部成员', '会拍照的成员');
    await fillByPlaceholder(page, '用顿号或逗号分隔', '摄影、剪辑');
    await tapButton(page, '保存名片');
    await sleep(1800);

    await loginUi(mp, B);
    await mp.navigateTo('/pages/members/members');
    await sleep(1200);
    page = await mp.currentPage();
    await fillByPlaceholder(page, '搜索姓名', '摄影');
    await tapButton(page, '搜索');
    await sleep(1400);
    const opened = await tapCard(page, A);
    check('B 通过技能找到 A', opened);
    await sleep(1400);
    page = await mp.currentPage();
    check('进入 A 的名片', page.path.includes('member/member'), page.path);

    await tapButton(page, '发送邀请');
    await sleep(1600);
    let data = await page.data();
    check('邀请已发送', data.sent === true, data.sent);

    await loginUi(mp, A);
    await mp.navigateTo('/pages/connections/connections');
    await sleep(1400);
    page = await mp.currentPage();
    data = await page.data();
    check('A 收到邀请', data.items.some((c) => c.counterpartName === B), data.items.map((c) => c.counterpartName));

    await tapButton(page, '接受');
    await sleep(1600);
    data = await page.data();
    check('A 接受邀请', data.items.some((c) => c.status === 'accepted'), data.items.map((c) => c.status));

    await tapButton(page, '完成并记录');
    await sleep(1600);
    data = await page.data();
    check('交流已完成', data.items.some((c) => c.status === 'completed'), data.items.map((c) => c.status));

    const shot = path.join(__dirname, 'connections-result.png');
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
