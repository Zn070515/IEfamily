const automator = require('miniprogram-automator');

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

(async () => {
  let mp;
  try {
    mp = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9421' });
    console.log('CONNECTED');
    await sleep(2500);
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
    const tapped = await tapButton(page, '微信一键登录');
    check('找到微信登录按钮', tapped);
    await sleep(5000);

    page = await mp.currentPage();
    const data = await page.data();
    check('微信登录进入首次绑定', data.needBind === true, { needBind: data.needBind });
    check('未出现登录错误', !data.error, data.error);

    const failed = results.filter((r) => !r.ok);
    console.log(`\nSUMMARY ${results.length - failed.length}/${results.length} passed`);
    if (failed.length) process.exitCode = 1;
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
