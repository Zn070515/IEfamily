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
    if (t && t.includes(text)) {
      await b.tap();
      return true;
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
  throw new Error(`state wait timeout: ${JSON.stringify({ phase: last && last.phase, round: last && last.question && last.question.round, result: Boolean(last && last.result) })}`);
}

async function ensurePage(mp) {
  for (let i = 0; i < 20; i += 1) {
    try {
      const page = await mp.currentPage();
      if (page) return page;
    } catch (e) {}
    await sleep(500);
  }
  throw new Error('simulator page not ready');
}

async function loginUi(mp, username) {
  await ensurePage(mp);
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
    if (!A || !PW) throw new Error('set E2E_A and E2E_PASSWORD');
    mp = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9421' });
    mp.on('console', (m) => console.log('PAGE', m.type, (m.args || []).join(' ')));
    console.log('CONNECTED');
    await sleep(2500);

    let page = await loginUi(mp, A);
    const text = await page.$('.page').then((el) => el.text());
    check('首页可进入共同活动', text.includes('共同活动'));

    await mp.navigateTo('/pages/games/games');
    await sleep(1200);
    page = await mp.currentPage();
    check('进入游戏入口', page.path.includes('games'), page.path);

    await tapButton(page, '创建房间');
    await sleep(1800);
    page = await mp.currentPage();
    check('进入房间', page.path.includes('game/game'), page.path);

    let data = await waitFor(page, (d) => d.connected === true && d.phase === 'waiting');
    check('房间已连接', data.connected === true);
    check('房主是自己', data.hostId === data.selfId);

    await tapButton(page, '开始游戏');
    await sleep(800);

    for (let round = 1; round <= 5; round += 1) {
      data = await waitFor(
        page,
        (d) => d.phase === 'answering' && d.question && d.question.round === round,
      );
      check(`第 ${round} 轮出题`, Boolean(data.question.text), data.question.text);

      const options = await page.$$('.option');
      await options[0].tap();
      await sleep(300);
      data = await waitFor(page, (d) => d.phase === 'revealed' || d.phase === 'finished');
      check(
        `第 ${round} 轮结算`,
        Array.isArray(data.options) && data.options.some((o) => o.isMajority),
        data.options.map((o) => o.count),
      );
    }

    data = await waitFor(page, (d) => d.phase === 'finished');
    check('游戏结束', data.phase === 'finished');
    check('单人得分 5', data.scores.length === 1 && data.scores[0].score === 5, data.scores);

    const shot = path.join(__dirname, 'game-ui-result.png');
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
