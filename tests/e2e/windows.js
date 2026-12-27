// The built Windows app, driven through its web view: node tests/e2e/windows.js <unzipped folder> <screenshot folder>
const assert = require('assert/strict'), fs = require('fs'), os = require('os'), path = require('path');
const { spawn, execFileSync } = require('child_process');
const { chromium } = require('playwright');
const [install, shots] = process.argv.slice(2).map((p) => path.resolve(p));
const ok = (said) => console.log('ok   ' + said);
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const start = (folder) => spawn(path.join(folder, 'fgc-lab.exe'), [], { cwd: os.tmpdir(), stdio: 'inherit',
  env: { ...process.env, FGC_LAB_TEST_PORT: '9222' } });
const elsewhere = () => [process.env.LOCALAPPDATA, process.env.APPDATA].map((d) => path.join(d, 'lab.fgc.app')).filter((d) => fs.existsSync(d));

// What is running, said when the app can't be reached.
const running_ = () => { try { return execFileSync('powershell', ['-NoProfile', '-Command',
  "Get-CimInstance Win32_Process | Where-Object { $_.Name -match 'fgc-lab|msedgewebview2' } | ForEach-Object { $_.Name + ' ' + $_.CommandLine }"], { encoding: 'utf8' }); } catch (e) { return e.message; } };
async function open(folder) {
  const running = start(folder);
  let why = 'no page';
  for (let tries = 0; tries < 60; tries++) {
    await wait(1000);
    try {
      const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
      const page = browser.contexts()[0].pages()[0];
      if (page) return { running, browser, page };
    } catch (e) { why = e.message.split('\n')[0]; }
  }
  console.log(`exit code ${running.exitCode}\n${why}\n${running_()}`);
  running.kill();
  throw new Error('the app did not start');
}

(async () => {
  fs.mkdirSync(shots, { recursive: true });
  // The files as they were unzipped, for the update at the end.
  const listed = JSON.parse(fs.readFileSync(path.join(install, 'app/manifest.json'), 'utf8')).files;
  const shipped = Object.fromEntries(Object.keys(listed).map((f) => [f, fs.readFileSync(path.join(install, 'app', f), 'utf8')]));
  // R142: with no app folder beside it, it says so and creates nothing.
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'empty-'));
  fs.copyFileSync(path.join(install, 'fgc-lab.exe'), path.join(empty, 'fgc-lab.exe'));
  const alone = start(empty);
  await wait(5000);
  assert.equal(alone.exitCode, null, 'it waits for the message to be read');
  alone.kill();
  assert.deepEqual(fs.readdirSync(empty), ['fgc-lab.exe']);
  ok('R142 without app/ it creates nothing');

  let app = await open(install);
  try {
    const { page } = app, errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.setDefaultTimeout(20000);
    await page.reload();
    await page.locator('body[data-ready]').waitFor();
    await page.locator('#disk', { hasText: 'Saved in the files.' }).waitFor();
    assert.deepEqual(await page.locator('#game option').allInnerTexts(), ['Tekken 8', 'Street Fighter 6']);
    await page.screenshot({ path: path.join(shots, 'opened.png') });
    await page.click('#more');
    assert.ok(await page.locator('#update').isVisible());
    assert.equal(await page.locator('#version').innerText(), 'Version v0.0.0');
    await page.click('#more');
    ok('R137 R144 the unzipped app opens with both games and asks nothing');

    await page.click('#more');
    await page.click('#edit');
    await page.locator('#main .editmove .movehead').first().click();
    await page.locator('#main .editmove.editing [aria-label="Your answer"]').fill('written by the Windows app');
    await page.click('#done');
    const matchup = path.join(install, 'app/js/packs/tekken8/matchups/jin/vs-law.js');
    const written = () => fs.existsSync(matchup) && fs.readFileSync(matchup, 'utf8').includes('written by the Windows app');
    for (let tries = 0; tries < 100 && !written(); tries++) await wait(200);
    await page.locator('#disk', { hasText: 'Saved in the files.' }).waitFor();
    assert.match(fs.readFileSync(matchup, 'utf8'), /written by the Windows app/);
    await page.screenshot({ path: path.join(shots, 'saved.png') });
    ok('R131 an edit reaches its file');

    const outside = await page.evaluate(async () => {
      const call = window.__TAURI__.core.invoke;
      return [await call('read', { path: '../fgc-lab.exe' }), await call('write', { path: '../x.txt', text: 'x' }).then(() => 'written', () => 'refused')];
    });
    assert.deepEqual(outside, [null, 'refused']);
    assert.ok(!fs.existsSync(path.join(install, 'x.txt')));
    ok('R141 a path outside app/ is refused');
    assert.deepEqual(errors, []);
  } catch (e) {
    await app.page.screenshot({ path: path.join(shots, 'failed.png') }).catch(() => {});
    console.log(await app.page.locator('body').innerText().catch(() => ''));
    throw e;
  } finally {
    app.running.kill();
  }

  // R140: a changed file in app/ shows when the same exe is opened again.
  await wait(3000);
  const css = path.join(install, 'app/css/app.css');
  fs.appendFileSync(css, '\n.brand { outline: 3px solid red; }\n');
  app = await open(install);
  try {
    await app.page.locator('body[data-ready]').waitFor({ timeout: 30000 });
    assert.equal(await app.page.locator('.brand').evaluate((e) => getComputedStyle(e).outlineStyle), 'solid');
    await app.page.locator('#main', { hasText: 'written by the Windows app' }).waitFor({ timeout: 30000 });
    ok('R140 a change in app/ shows after reopening the same exe');
  } finally {
    app.running.kill();
  }
  await wait(3000);

  // R172 R173: a waiting download is put in at start, and the way back when the new version does not open. The
  // download itself needs a GitHub sign-in, so here it is laid out by hand, as github.rs leaves it.
  const crypto = require('crypto');
  const sha = (file) => crypto.createHash('sha256').update(fs.readFileSync(file, 'latin1').replace(/\r\n/g, '\n'), 'latin1').digest('hex');
  const at = (name) => path.join(install, 'app', name);
  const manifest = () => JSON.parse(fs.readFileSync(at('manifest.json'), 'utf8'));
  const exe = path.join(install, 'fgc-lab.exe');
  const stage = (version, changes) => {
    const next = manifest(), staged = (name) => at('.update/new/app/' + name);
    next.version = version;
    // The same build stands in for a newer program, so that the running one is swapped as it would be.
    next.exe = version;
    for (const name of Object.keys(next.files)) {
      fs.mkdirSync(path.dirname(staged(name)), { recursive: true });
      // As shipped, not as it is here now.
      fs.writeFileSync(staged(name), changes[name] ?? shipped[name]);
      next.files[name] = sha(staged(name));
    }
    fs.writeFileSync(staged('manifest.json'), JSON.stringify(next));
    // Told apart by its bytes, and still runs.
    fs.copyFileSync(exe, at('.update/new/fgc-lab.exe'));
    fs.appendFileSync(at('.update/new/fgc-lab.exe'), version);
    fs.writeFileSync(at('.update/go'), version);
  };
  const run = async (said) => {
    const next = await open(install);
    try {
      // The window can be a new version that is about to be closed and replaced: look again until it says so.
      let page = next.page, seen = false;
      for (const until = Date.now() + 150000; !seen && Date.now() < until;) {
        try {
          await page.locator('#note', { hasText: said }).waitFor({ timeout: 3000 });
          seen = true;
        } catch (e) {
          try { page = (await chromium.connectOverCDP('http://127.0.0.1:9222')).contexts()[0].pages()[0] || page; } catch (again) { await wait(1000); }
        }
      }
      assert.ok(seen, `the app never said: ${said}\n${running_()}`);
    } finally {
      next.running.kill();
      // The app that was opened by the one that installed it.
      try { execFileSync('taskkill', ['/F', '/IM', 'fgc-lab.exe'], { stdio: 'ignore' }); } catch (e) { /* none left */ }
      await wait(3000);
    }
  };
  // The css was changed above, on this PC: it is yours.
  const mine = fs.readFileSync(css, 'utf8');
  stage('v9.0.1', { 'css/app.css': shipped['css/app.css'] + '\n.brand { color: red; }\n', 'js/version.js': "window.APP_VERSION = 'v9.0.1';\n" });
  await run('Your own version was kept of: css/app.css');
  assert.equal(manifest().version, 'v9.0.1');
  assert.equal(fs.readFileSync(css, 'utf8'), mine);
  assert.match(fs.readFileSync(at('js/version.js'), 'utf8'), /v9\.0\.1/);
  assert.match(fs.readFileSync(at('js/packs/tekken8/matchups/jin/vs-law.js'), 'utf8'), /written by the Windows app/);
  assert.ok(!fs.existsSync(at('.update/journal')) && !fs.existsSync(at('.update/backup')));
  ok('R172 an update goes in at start, and what you changed is kept');

  // Everything of the app as it is now, to be found again after the way back.
  const installed = () => Object.fromEntries([...Object.keys(manifest().files), 'manifest.json'].map((f) => [f, sha(at(f))]));
  const before = installed(), program = fs.readFileSync(exe);
  assert.ok(program.toString('latin1').endsWith('v9.0.1'), 'the program was not swapped');
  stage('v9.0.2', { 'js/screens/render.js': 'this is not javascript (' });
  await run('v9.0.2 didn’t open properly');
  assert.equal(manifest().version, 'v9.0.1');
  assert.deepEqual(installed(), before);
  assert.ok(fs.readFileSync(exe).equals(program), 'the old program is not back');
  for (const left of ['journal', 'backup', 'new', 'go']) assert.ok(!fs.existsSync(at('.update/' + left)), left);
  ok('R173 a version that does not open is rolled back');
  // R211: a reset, with the fresh app put where a download would leave it: nothing of yours is left.
  const mineAt = 'mine.txt';
  fs.writeFileSync(at(mineAt), 'a file of your own');
  const staging = at('.update/reset');
  for (const f of [...Object.keys(listed), 'manifest.json']) {
    const to = path.join(staging, 'app', f);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.writeFileSync(to, shipped[f] ?? fs.readFileSync(at(f)));
  }
  fs.copyFileSync(exe, path.join(staging, 'fgc-lab.exe'));
  fs.writeFileSync(at('.update/reset.go'), 'v9.0.1');
  const resetting = start(install);
  const settled = () => !fs.existsSync(path.join(install, 'reset.json')) && !fs.existsSync(path.join(install, 'app.old'))
    && !fs.existsSync(at('.update/reset.go')) && !fs.existsSync(at(mineAt));
  for (const until = Date.now() + 150000; !settled() && Date.now() < until;) await wait(1000);
  await wait(3000);
  const found = (p) => fs.existsSync(p) ? fs.readFileSync(p, 'utf8').slice(0, 300) : 'none';
  assert.ok(settled(), `the reset did not finish: beside app/: ${fs.readdirSync(install)}; report: ${found(at('.update/report.json'))}; go: ${fs.existsSync(at('.update/reset.go'))}; yours: ${fs.existsSync(at(mineAt))}; download: ${fs.existsSync(path.join(staging, 'app/index.html'))}; exit: ${resetting.exitCode}\n${running_()}`);
  assert.equal(fs.readFileSync(css, 'utf8'), shipped['css/app.css']);
  resetting.kill();
  try { execFileSync('taskkill', ['/F', '/IM', 'fgc-lab.exe'], { stdio: 'ignore' }); } catch (e) { /* none left */ }
  await wait(3000);
  ok('R211 a reset swaps the whole app/ folder at start, and keeps nothing of yours');
  assert.ok(fs.existsSync(path.join(install, 'app/.app-data')));
  assert.deepEqual(elsewhere(), []);
  assert.deepEqual(fs.readdirSync(install).sort(), ['app', 'fgc-lab.exe']);
  ok('R143 nothing of the app is kept outside app/');
  process.exit(0);
})().catch((e) => { console.error('FAIL ' + e.message); process.exit(1); });
