const automator = require('miniprogram-automator');
const path = require('path');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

(async () => {
  let mp;
  try {
    mp = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' });
    console.log('CONNECTED');

    const logs = [];
    mp.on('console', (msg) => {
      logs.push(`[${msg.type}] ${(msg.args || []).join(' ')}`);
    });

    let page = await mp.currentPage();
    if (!page) {
      await sleep(1500);
      page = await mp.currentPage();
    }
    if (!page) {
      console.log('NO_CURRENT_PAGE');
      process.exitCode = 3;
      return;
    }
    console.log('CURRENT_PAGE:', page.path);

    await page.waitFor('.title');
    const title = await (await page.$('.title')).text();
    const counterBefore = await (await page.$('.counter')).text();
    console.log('TITLE:', title);
    console.log('COUNTER_BEFORE:', counterBefore);

    const btn = await page.$('button');
    console.log('BUTTON_FOUND:', Boolean(btn));
    await btn.tap();
    await sleep(600);

    const counterAfter = await (await page.$('.counter')).text();
    console.log('COUNTER_AFTER:', counterAfter);

    const screenshotPath = path.join(__dirname, 'simulator-automator.png');
    try {
      await mp.screenshot({ path: screenshotPath });
      console.log('SCREENSHOT:', screenshotPath);
    } catch (e) {
      console.log('SCREENSHOT_ERROR:', e.message);
    }

    console.log('CONSOLE_LOGS:', JSON.stringify(logs));

    const passed =
      title.includes('Hello, WeChat Mini Program!') && counterAfter.includes('1');
    console.log('RESULT:', JSON.stringify({ title, counterBefore, counterAfter, passed }));
    if (!passed) process.exitCode = 2;
  } catch (e) {
    console.error('FAILED:', (e && e.stack) || e);
    process.exitCode = 1;
  } finally {
    if (mp) {
      try { await mp.disconnect(); } catch (e) {}
    }
  }
})();
