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
  return false;
}

async function loginUi(mp, username, password) {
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
  await inputs[1].input(password);
  await tapButton(page, '登录');
  await sleep(1600);
  return mp.currentPage();
}

async function logoutUi(mp) {
  await mp.reLaunch('/pages/home/home');
  await sleep(1000);
  const page = await mp.currentPage();
  await tapButton(page, '退出登录');
  await sleep(1200);
  return mp.currentPage();
}

(async () => {
  let mp;
  const title = `十佳协作${String(Date.now()).slice(-4)}`;
  try {
    mp = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9421' });
    console.log('CONNECTED');
    await sleep(1500);

    let page = await loginUi(mp, 'a1', 'pass-a1');
    await mp.navigateTo('/pages/projects/projects');
    await sleep(1400);
    page = await mp.currentPage();
    check('进入共享项目页', page.path.includes('projects'), page.path);

    await tapButton(page, '新建');
    await sleep(400);
    await fillByPlaceholder(page, '例如：十佳决赛协作', title);
    await tapButton(page, '创建项目');
    await sleep(1800);
    page = await mp.currentPage();
    let data = await page.data();
    check('创建后进入项目详情', page.path.includes('project/project'), page.path);
    check('创建者是负责人', data.project && data.project.canManage === true, data.project && data.project.canManage);

    await fillByPlaceholder(page, '任务标题', '拍摄素材');
    await tapButton(page, '添加任务');
    await sleep(1500);
    data = await page.data();
    check('任务已创建', data.tasks.length === 1, data.tasks.length);

    await fillByPlaceholder(page, '按姓名搜索', 'B1');
    await tapButton(page, '搜索');
    await sleep(1200);
    const added = await tapButton(page, '添加');
    await sleep(1500);
    data = await page.data();
    check('参与者已添加', data.participants.length === 2, data.participants.map((p) => p.displayName));

    await logoutUi(mp);
    page = await loginUi(mp, 'b1', 'pass-b1');
    await mp.navigateTo('/pages/projects/projects');
    await sleep(1400);
    page = await mp.currentPage();
    const opened = await tapCard(page, title);
    check('b1 能看到公开项目', opened);
    await sleep(1600);
    page = await mp.currentPage();
    data = await page.data();
    check('b1 作为参与者可写', data.project && data.project.canWrite === true, data.project && data.project.canWrite);

    await fillByPlaceholder(page, '任务标题', '剪辑成片');
    await tapButton(page, '添加任务');
    await sleep(1500);
    data = await page.data();
    check('b1 新增任务', data.tasks.length === 2, data.tasks.length);

    await tapButton(page, '完成');
    await sleep(1400);
    data = await page.data();
    check('任务标记完成', data.tasks.some((t) => t.status === 'done'), data.tasks.map((t) => t.status));

    await logoutUi(mp);
    page = await loginUi(mp, 'a1', 'pass-a1');
    await mp.navigateTo('/pages/projects/projects');
    await sleep(1400);
    page = await mp.currentPage();
    await tapCard(page, title);
    await sleep(1600);
    page = await mp.currentPage();
    data = await page.data();
    check('双方任务都可见', data.tasks.length === 2, data.tasks.length);

    await tapButton(page, '结束项目');
    await sleep(1500);
    data = await page.data();
    check('项目已结束', data.project.status === 'completed', data.project.status);

    const textarea = await page.$('textarea');
    if (textarea) await textarea.input('沟通充分，物料准备提前。');
    await tapButton(page, '保存复盘');
    await sleep(1500);
    data = await page.data();
    check('复盘已保存', String(data.project.retrospective || '').includes('沟通充分'), data.project.retrospective);

    const a1 = await api('/auth/login', {
      method: 'POST',
      data: { username: 'a1', password: 'pass-a1' },
    });
    const b1 = await api('/auth/login', {
      method: 'POST',
      data: { username: 'b1', password: 'pass-b1' },
    });
    const internal = await api('/projects', {
      method: 'POST',
      token: a1.token,
      data: { title: `内部${String(Date.now()).slice(-4)}`, description: '', mode: 'internal' },
    });
    const b1List = await api('/projects', { token: b1.token });
    check('内部项目对非参与者不可见', !b1List.some((p) => p.id === internal.id), internal.id);

    const shot = path.join(__dirname, 'projects-result.png');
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
