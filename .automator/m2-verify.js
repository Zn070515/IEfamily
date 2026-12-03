const automator = require('miniprogram-automator');
const path = require('path');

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

async function tapNth(page, text, n) {
  const buttons = await page.$$('button');
  let seen = 0;
  for (const b of buttons) {
    const t = await b.text();
    if (t && t.trim() === text) {
      if (seen === n) {
        await b.tap();
        return true;
      }
      seen += 1;
    }
  }
  return false;
}

async function loginUi(mp, username, password) {
  await mp.evaluate(() => {
    wx.clearStorageSync();
  });
  await mp.reLaunch('/pages/login/login');
  await sleep(1500);
  let page = await mp.currentPage();
  if (!page) {
    await sleep(1500);
    page = await mp.currentPage();
  }
  if (!page) throw new Error('login page not ready');
  const inputs = await page.$$('input');
  await inputs[0].input(username);
  await inputs[1].input(password);
  await tapButton(page, '登录');
  await sleep(1500);
  return mp.currentPage();
}

(async () => {
  let mp;
  try {
    mp = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9421' });
    console.log('CONNECTED');
    await sleep(2000);

    let page = await loginUi(mp, 'a1', 'pass-a1');
    const homeText = await page.$('.page').then((el) => el.text());
    check('首页显示文化区', homeText.includes('文化区'));
    check('首页显示工作区', homeText.includes('工作区'));

    await mp.navigateTo('/pages/workspace/workspace?code=wenyi');
    await sleep(1500);
    page = await mp.currentPage();
    let data = await page.data();
    check('默认布局为 work+members', JSON.stringify(data.layout.modules.map((m) => m.code)) === JSON.stringify(['work', 'members']), data.layout.modules.map((m) => m.code));
    check('本部门可编辑', data.editable === true, data.editable);

    await tapButton(page, '编辑布局');
    await sleep(1200);
    page = await mp.currentPage();
    check('进入编辑页', page.path.includes('layout'), page.path);

    await tapNth(page, '添加', 0);
    await sleep(400);
    await tapNth(page, '↑', 2);
    await sleep(400);
    await tapNth(page, '↑', 1);
    await sleep(400);
    data = await page.data();
    check('调整后顺序', JSON.stringify(data.modules.map((m) => m.code)) === JSON.stringify(['projects', 'work', 'members']), data.modules.map((m) => m.code));

    await tapButton(page, '保存布局');
    await sleep(2000);
    page = await mp.currentPage();
    check('保存后返回工作台', page.path.includes('workspace'), page.path);

    data = await page.data();
    check('布局已持久化', data.layout.source === 'saved' && JSON.stringify(data.layout.modules.map((m) => m.code)) === JSON.stringify(['projects', 'work', 'members']), { source: data.layout.source, codes: data.layout.modules.map((m) => m.code) });

    page = await loginUi(mp, 'b1', 'pass-b1');
    await mp.navigateTo('/pages/workspace/workspace?code=wenyi');
    await sleep(1500);
    page = await mp.currentPage();
    data = await page.data();
    check('跨部门看到同一布局', JSON.stringify(data.layout.modules.map((m) => m.code)) === JSON.stringify(['projects', 'work', 'members']), data.layout.modules.map((m) => m.code));
    check('跨部门不可编辑', data.editable === false, data.editable);

    const shot = path.join(__dirname, 'm2-result.png');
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
