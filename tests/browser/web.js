// The web page as a release builds it, served over http: the i, the version, use with no internet and new versions.
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const { execFileSync } = require('child_process');
const { chromium, devices } = require('playwright');
const ok = (name) => console.log('ok   ' + name);
const root = path.resolve(__dirname, '../..');

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'web-'));
  const release = (version) => execFileSync('python3', ['-B', path.join(root, 'scripts/site.py'), '--root', root, '--version', version, '--out', dir]);
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
  let down = false, spoiled = '';
  const server = http.createServer((req, res) => {
    const name = decodeURIComponent(req.url.split('?')[0]).replace(/^\/fgc-lab\//, '') || 'index.html';
    const file = path.join(dir, name);
    if (down || !file.startsWith(dir) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(down ? 503 : 404); return res.end(); }
    res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' });
    res.end(name === spoiled ? 'broken' : fs.readFileSync(file));
  });
  await new Promise((done) => server.listen(0, done));
  const url = `http://localhost:${server.address().port}/fgc-lab/`;
  const browser = await chromium.launch(), errors = [];
  release('v9.0.0');
  const context = await browser.newContext({ ...devices['iPhone 13'] });
  const open = async () => {
    const p = await context.newPage();
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(url);
    await p.locator('body[data-ready]').waitFor();
    return p;
  };
  const version = async (p) => { await p.click('#more'); const shown = await p.locator('#version').innerText(); await p.click('#more'); return shown; };
  const kept = (p) => p.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  let p = await open();

  assert.equal(await p.locator('.sheet').count(), 0, 'nothing is said until you ask');
  assert.equal(await p.locator('#disk, #update, #send').count(), 0);
  const centre = async (at) => { const r = await p.locator(at).boundingBox(); return { ...r, mid: r.y + r.height / 2 }; };
  const poc = await centre('#poc'), name = await centre('.brand b');
  assert.equal(await p.locator('#poc').innerText(), 'POC');
  assert.ok(Math.abs(poc.mid - name.mid) <= 2, 'level with the name');
  assert.ok(poc.x < 20 && poc.x + poc.width < name.x && poc.height <= 13, 'small, at the left, clear of the name');
  const size = p.viewportSize();
  for (const width of [320, 360, 480, 540, 1280]) {
    await p.setViewportSize({ width, height: size.height });
    const tag = await centre('#poc'), title = await centre('.brand b'), i = await centre('#info'), words = await centre('.brand span');
    assert.ok(Math.abs(tag.mid - title.mid) <= 2, `level at ${width}`);
    assert.ok(tag.x + tag.width < Math.min(title.x, words.x), `clear of the words at ${width}`);
    assert.ok(Math.max(title.x + title.width, words.x + words.width) <= i.x || words.y >= i.y + i.height, `clear of the i at ${width}`);
  }
  await p.setViewportSize(size);
  ok('R283 a small POC tag sits at the left, level with the app name');
  await p.click('#info');
  const said = await p.locator('.sheet.about').innerText();
  for (const text of ['Find what beats your opponent’s moves.', 'Tick the moves that hit you', 'The problem:', 'architecture governance', 'cloud sessions', 'View the code', 'Version v9.0.0']) assert.ok(said.includes(text), text);
  const box = await p.locator('#info').boundingBox();
  assert.ok(box.width <= 32 && box.height <= 32, 'the i is small');
  await p.click('.sheet.about [aria-label="Close"]');
  assert.equal(await p.locator('.sheet').count(), 0);
  ok('R275 R276 the small i opens what the app is and why it exists, and closes');
  assert.equal(await version(p), 'Version v9.0.0');
  ok('R272 the menu shows the released version');

  await p.click('#more');
  assert.match(await p.locator('#open').innerText(), /Pack or backup$/);
  assert.match(await p.locator('#save').innerText(), /Download your changes/);
  await p.click('#more');
  await p.locator('.move.choose').nth(2).click();
  await p.getByRole('button', { name: /Start practice/ }).click();
  await p.getByRole('button', { name: /Alternatives/ }).first().click();
  await p.getByRole('button', { name: /: works$/ }).first().click();
  assert.ok(await p.locator('#more.dot').count());
  await p.click('#more');
  assert.equal(await p.locator('#status').innerText(), 'Your changes are only in this browser. Save a copy.');
  await p.click('#more');
  ok('R281 after a change the dot shows and the menu says where it is');

  await kept(p);
  down = true;
  await context.setOffline(true);
  await p.reload();
  await p.locator('body[data-ready]').waitFor();
  await p.click('#tab-moves');
  assert.ok(await p.locator('#main').innerText().then((t) => t.length > 200));
  await p.selectOption('#game', 'sf6');
  await p.click('#tab-practice');
  assert.ok(await p.locator('#main').innerText().then((t) => t.length > 200));
  ok('R273 after one visit it opens and works with no internet');
  await context.setOffline(false);
  down = false;

  // A release with a file that isn't the one built is not taken: the old copy stays whole.
  release('v9.1.0');
  spoiled = 'js/screens/about.js';
  await p.reload();
  await p.locator('body[data-ready]').waitFor();
  await p.evaluate(() => navigator.serviceWorker.ready.then((r) => r.update()).catch(() => {}));
  await p.waitForTimeout(1500);
  assert.deepEqual(await p.evaluate(() => caches.keys().then((k) => k.filter((x) => x.endsWith('v9.0.0')))), ['fgc-lab-v9.0.0']);
  assert.equal(await version(p), 'Version v9.0.0');
  ok('R274 a release that arrives broken is not used');

  spoiled = '';
  await p.evaluate(() => navigator.serviceWorker.ready.then((r) => r.update()));
  await p.waitForFunction(() => navigator.serviceWorker.getRegistration().then((r) => !!r.waiting));
  await p.reload();
  await p.locator('body[data-ready]').waitFor();
  assert.equal(await version(p), 'Version v9.0.0', 'an open page is not changed under you');
  await p.close();
  const spare = await context.newPage();
  await spare.waitForTimeout(1500);
  p = await open();
  assert.equal(await version(p), 'Version v9.1.0');
  assert.deepEqual(await p.evaluate(() => caches.keys()), ['fgc-lab-v9.1.0']);
  ok('R274 a new release is used from the next opening, and the old copy goes');

  assert.deepEqual(errors, []);
  await browser.close();
  server.close();
  fs.rmSync(dir, { recursive: true });
})().catch((e) => { console.error('FAIL ' + e.stack); process.exit(1); });
