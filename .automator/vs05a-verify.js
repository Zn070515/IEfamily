const automator = require('miniprogram-automator');
const path = require('path');

const BASE = 'https://xinxu-artflow.com';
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
  return res.json();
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

async function loginUi(mp, username, password) {
  await mp.evaluate(() => {
    wx.clearStorageSync();
  });
  await mp.reLaunch('/pages/login/login');
  await sleep(800);
  const page = await mp.currentPage();
  const inputs = await page.$$('input');
  await inputs[0].input(username);
  await inputs[1].input(password);
  await tapButton(page, '登录');
  await sleep(1600);
  return mp.currentPage();
}

(async () => {
  let mp;
  try {
    mp = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9421' });
    console.log('CONNECTED');

    await mp.evaluate(() => {
      wx.clearStorageSync();
    });
    await sleep(500);

    const newUser = `n${String(Date.now()).slice(-7)}`;
    const newPass = `pass-${newUser}`;
    const reg = await api('/registrations', {
      method: 'POST',
      data: {
        username: newUser,
        displayName: `新成员 ${newUser}`,
        departmentCode: 'wenyi',
        password: newPass,
      },
    });
    check('创建待核验账号', reg.status === 'pending', reg);

    let page = await loginUi(mp, 'a1', 'pass-a1');
    let home = await page.data();
    check('a1 登录进入首页', page.path.includes('home'), page.path);
    check('a1 显示现任', home.statusText === '现任', home.statusText);

    await tapButton(page, '查看待核验成员');
    await sleep(1200);
    page = await mp.currentPage();
    let verifyData = await page.data();
    check(
      '待核验列表包含新账号',
      Array.isArray(verifyData.pending) && verifyData.pending.some((p) => p.username === newUser),
      (verifyData.pending || []).map((p) => p.username),
    );

    const verifyButtons = await page.$$('button');
    let tapped = false;
    for (const b of verifyButtons) {
      const t = await b.text();
      if (t && t.trim() === '核验') {
        await b.tap();
        tapped = true;
        break;
      }
    }
    check('找到核验按钮', tapped);
    await sleep(1800);
    page = await mp.currentPage();
    verifyData = await page.data();
    check('核验后待核验清空', verifyData.pending.length === 0, verifyData.pending);

    const a1 = await api('/auth/login', {
      method: 'POST',
      data: { username: 'a1', password: 'pass-a1' },
    });
    await api('/work/wenyi', {
      method: 'POST',
      token: a1.token,
      data: { title: '公开：十佳分工', visibility: 'normal' },
    });
    await api('/work/wenyi', {
      method: 'POST',
      token: a1.token,
      data: { title: '内部：预算草稿', visibility: 'internal' },
    });

    await mp.navigateTo('/pages/work/work?code=wenyi');
    await sleep(1500);
    page = await mp.currentPage();
    let workData = await page.data();
    check('a1 可编辑本部门', workData.readOnly === false, workData.readOnly);
    check(
      'a1 可见内部工作',
      workData.items.some((i) => i.visibility === 'internal'),
      workData.items.map((i) => i.visibility),
    );

    await mp.reLaunch('/pages/home/home');
    await sleep(800);
    page = await mp.currentPage();
    await tapButton(page, '退出登录');
    await sleep(1200);

    page = await loginUi(mp, 'b1', 'pass-b1');
    home = await page.data();
    check('b1 登录显示现任', home.statusText === '现任', home.statusText);

    await mp.navigateTo('/pages/work/work?code=wenyi');
    await sleep(1500);
    page = await mp.currentPage();
    workData = await page.data();
    check('b1 跨部门只读', workData.readOnly === true, workData.readOnly);
    check(
      'b1 看不到内部工作',
      workData.items.length > 0 && workData.items.every((i) => i.visibility === 'normal'),
      workData.items.map((i) => i.visibility),
    );

    page = await loginUi(mp, newUser, newPass);
    home = await page.data();
    check('新账号核验后成为现任', home.statusText === '现任', home.statusText);

    await mp.navigateTo('/pages/work/work?code=wenyi');
    await sleep(1500);
    page = await mp.currentPage();
    workData = await page.data();
    check('新账号可编辑本部门', workData.readOnly === false, workData.readOnly);
    check(
      '新账号可见内部工作',
      workData.items.some((i) => i.visibility === 'internal'),
      workData.items.map((i) => i.visibility),
    );

    const shot = path.join(__dirname, 'vs05a-result.png');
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
