// The web page as a release builds it, served over http: the i, the version, new versions and the removal of the old offline copy.
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const { execFileSync } = require('child_process');
const { chromium, devices } = require('playwright');
const ok = (name) => console.log('ok   ' + name);
const root = path.resolve(__dirname, '../..');

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'web-'));
  const release = (version) => execFileSync('python3', ['-B', path.join(root, 'scripts/site.py'), '--root', root, '--version', version, '--out', dir]);
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
  const server = http.createServer((req, res) => {
    const name = decodeURIComponent(req.url.split('?')[0]).replace(/^\/fgc-lab\//, '') || 'index.html';
    const file = path.join(dir, name);
    if (!file.startsWith(dir) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream', 'cache-control': 'max-age=600' });
    res.end(fs.readFileSync(file));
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

  // A browser left with the copy v2.2.0 kept: its worker answers from the store until it is removed.
  const old = `const CACHE = 'fgc-lab-v2.2.0';
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['index.html', 'js/version.js']))));
self.addEventListener('fetch', (e) => e.respondWith(caches.open(CACHE).then(async (c) => (await c.match(e.request, { ignoreSearch: true })) || fetch(e.request))));`;
  const removal = fs.readFileSync(path.join(dir, 'sw.js'));
  fs.writeFileSync(path.join(dir, 'sw.js'), old);
  await p.evaluate(() => navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready));
  await p.reload();
  await p.locator('body[data-ready]').waitFor();
  release('v9.1.0');
  assert.ok(removal.length > 0);
  await p.reload();
  await p.locator('body[data-ready]').waitFor();
  await p.waitForFunction(async () => !(await navigator.serviceWorker.getRegistration()) && !(await caches.keys()).length);
  await p.reload();
  await p.locator('body[data-ready]').waitFor();
  assert.equal(await version(p), 'Version v9.1.0');
  assert.ok(await p.locator('#more.dot').count(), 'your changes are still there');
  ok('R297 an old offline copy removes itself and your data stays');

  release('v9.2.0');
  await p.reload();
  await p.locator('body[data-ready]').waitFor();
  assert.equal(await version(p), 'Version v9.2.0');
  assert.equal(await p.evaluate(() => navigator.serviceWorker.getRegistrations().then((r) => r.length)), 0);
  ok('R296 a release shows on reload, and no copy is kept');

  assert.deepEqual(errors, []);
  await browser.close();
  server.close();
  fs.rmSync(dir, { recursive: true });
})().catch((e) => { console.error('FAIL ' + e.stack); process.exit(1); });
