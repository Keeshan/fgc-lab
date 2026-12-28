// How long the app takes to be ready, and how much it transfers, on a slow phone-like connection.
// usage: node scripts/loadtime.js <url> [saved-data.json]
// An empty cache each run: 150 ms latency, 1.6 Mbit/s down, processor slowed 4 times. 1 KB is 1,000 bytes.
const fs = require('fs');
const { chromium, devices } = require('playwright');
const [url, data] = process.argv.slice(2);
const proxy = process.env.HTTPS_PROXY && !/\/\/(localhost|127\.)/.test(url) ? { server: process.env.HTTPS_PROXY } : undefined;

(async () => {
  const browser = await chromium.launch({ proxy });
  const saved = data && fs.readFileSync(data, 'utf8');
  for (let run = 1; run <= 3; run++) {
    const context = await browser.newContext({ ...devices['iPhone 13'] });
    // Saved data is in the browser before the app starts, as on a later visit, with nothing cached.
    if (saved) await context.addInitScript((text) => localStorage.setItem('matchup-data', text), saved);
    const page = await context.newPage(), cdp = await context.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 750e3 / 8 });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const urls = new Map(), sizes = new Map();
    cdp.on('Network.requestWillBeSent', (e) => urls.set(e.requestId, e.request.url));
    cdp.on('Network.loadingFinished', (e) => sizes.set(e.requestId, e.encodedDataLength));
    const began = Date.now();
    await page.goto(url, { timeout: 120000 });
    await page.locator('body[data-ready]').waitFor({ timeout: 120000 });
    const seconds = (Date.now() - began) / 1000;
    const got = [...sizes].filter(([id]) => /^https?:/.test(urls.get(id) || ''));
    const total = (list) => Math.round(list.reduce((sum, [, n]) => sum + n, 0) / 1000);
    const game = got.filter(([id]) => /js\/packs\//.test(urls.get(id)));
    console.log(`run ${run}: ready ${seconds.toFixed(1)} s, ${got.length} files, ${total(got)} KB, of it game data ${total(game)} KB in ${game.length} files`);
    await context.close();
  }
  await browser.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
