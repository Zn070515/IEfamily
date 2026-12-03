const automator = require('miniprogram-automator');
const path = require('path');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

(async () => {
  let mp;
  try {
    mp = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' });
    console.log('CONNECTED');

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
    console.log('TITLE:', await (await page.$('.title')).text());

    const buttons = await page.$$('button');
    console.log('BUTTONS:', buttons.length);

    await buttons[0].tap();
    await sleep(3000);
    const httpsStatus = await (await page.$('#https-status')).text();
    console.log('HTTPS_STATUS:', httpsStatus);

    await buttons[1].tap();
    await sleep(3000);
    const wssStatus = await (await page.$('#wss-status')).text();
    console.log('WSS_STATUS:', wssStatus);

    const shot = path.join(__dirname, 'sp-01-result.png');
    try {
      await mp.screenshot({ path: shot });
      console.log('SCREENSHOT:', shot);
    } catch (e) {
      console.log('SCREENSHOT_ERROR:', e.message);
    }

    const passed = httpsStatus.includes('HTTP 200') && wssStatus.includes('"echo"');
    console.log('RESULT:', JSON.stringify({ httpsStatus, wssStatus, passed }));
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
