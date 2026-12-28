// Only the files you need are fetched: a release served over http, and the one-file page.
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const { execFileSync } = require('child_process');
const { chromium } = require('playwright');
const Games = require('../../src/js/core/games.js');
const ok = (name) => console.log('ok   ' + name);
const root = path.resolve(__dirname, '../..');

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'load-'));
  const release = (version) => execFileSync('python3', ['-B', path.join(root, 'scripts/site.py'), '--root', root, '--version', version, '--out', dir]);
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
  const server = http.createServer((req, res) => {
    const name = decodeURIComponent(req.url.split('?')[0]).replace(/^\//, '') || 'index.html';
    const file = path.join(dir, name);
    if (!file.startsWith(dir) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(fs.readFileSync(file));
  });
  await new Promise((done) => server.listen(0, done));
  const url = `http://localhost:${server.address().port}/`;
  const browser = await chromium.launch(), errors = [];
  release('v9.0.0');

  // A page of its own, with the game files it asked for. saved goes into storage before the app starts.
  const open = async (saved) => {
    const context = await browser.newContext({ acceptDownloads: true });
    const p = await context.newPage(), asked = [];
    p.setDefaultTimeout(10000);
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('request', (r) => { const f = /js\/packs\/(.+\.js)/.exec(r.url()); if (f && f[1] !== 'files.js') asked.push(f[1]); });
    if (saved) await context.addInitScript((data) => { if (!localStorage.getItem('matchup-data')) localStorage.setItem('matchup-data', data); }, saved);
    await p.goto(url);
    await p.locator('body[data-ready]').waitFor();
    return { p, context, asked };
  };
  const failed = [];
  const check = async (name, run) => {
    try { await run(); ok(name); } catch (e) { failed.push(name); console.log(`FAIL ${name}: ${e.message.split('\n').slice(0, 4).join(' | ')}`); }
  };
  const settled = (p) => p.locator('body:not([data-loading])').waitFor();
  const opponent = (p) => p.locator('header select[aria-label="Opponent"]');
  const note = (p) => p.locator('#note');
  const characters = (asked) => asked.filter((f) => f.includes('/characters/')).map((f) => f.split('/').pop()).sort();
  const download = async (p, button) => {
    await p.click('#more'); await p.click('#save');
    const [d] = await Promise.all([p.waitForEvent('download'), p.click(button)]);
    return fs.readFileSync(await d.path(), 'utf8');
  };
  const all = Object.values(require('../../src/js/core/packfiles.js').names).length;

  let t = await open();
  assert.deepStrictEqual(characters(t.asked), ['jin.js', 'law.js']);
  assert.deepStrictEqual(t.asked.filter((f) => !f.includes('/characters/')), ['tekken8/game.js']);
  assert.ok(all > 70);
  ok('R307 a first visit fetches the game’s rules and the two characters on screen');
  const listed = Games.built.tekken8.moves.characters.map((c) => c.name).sort();
  assert.deepStrictEqual((await opponent(t.p).locator('option').allInnerTexts()).sort(), listed);
  ok('R308 the menus list every character from the start');

  // Held, then failed, then let through.
  let held = [];
  await t.context.route(/characters\/(king|nina)\.js/, (route) => held.push(route));
  const before = await t.p.locator('#main').innerText();
  await opponent(t.p).selectOption('King');
  assert.equal(await note(t.p).innerText(), 'Loading King…');
  assert.equal(await t.p.locator('#main').innerText(), before);
  await opponent(t.p).selectOption('Nina');
  assert.equal(await note(t.p).innerText(), 'Loading Nina…');
  await t.p.waitForTimeout(200);
  assert.equal(held.length, 2);
  await held[1].continue();
  await settled(t.p);
  await held[0].continue();
  await t.p.waitForTimeout(300);
  assert.equal(await opponent(t.p).inputValue(), 'Nina');
  assert.ok(await note(t.p).isHidden());
  await t.context.unroute(/characters\/(king|nina)\.js/);
  ok('R309 Loading keeps the screen, and the last pick wins');

  await t.context.setOffline(true);
  await opponent(t.p).selectOption('Paul');
  await note(t.p).locator('button', { hasText: 'Try again' }).waitFor();
  assert.match(await note(t.p).innerText(), /Couldn’t load Paul/);
  assert.equal(await opponent(t.p).inputValue(), 'Nina');
  await t.context.setOffline(false);
  await t.p.click('#note button:text-is("Try again")');
  await settled(t.p);
  await t.p.waitForFunction(() => document.querySelector('header select[aria-label="Opponent"]').value === 'Paul');
  ok('R309 a failed fetch offers Try again');

  await t.context.setOffline(true);
  const count = t.asked.length;
  assert.equal(JSON.parse(await download(t.p, '#save-mine')).game, 'tekken8');
  assert.equal(t.asked.length, count);
  ok('R310 Save with my notes works offline, fetching nothing');
  await t.p.click('#more'); await t.p.click('#save'); await t.p.click('#save-plain');
  await note(t.p).locator('button', { hasText: 'Try again' }).waitFor();
  await t.context.setOffline(false);
  const [file] = await Promise.all([t.p.waitForEvent('download'), t.p.click('#note button:text-is("Try again")')]);
  const whole = Games.toPack(Games.of('tekken8'), null, []);
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(await file.path(), 'utf8')), JSON.parse(JSON.stringify(whole)));
  ok('R310 Save without notes fetches the rest and saves what the whole game would');
  await t.context.close();

  t = await open();
  held = [];
  await t.context.route(/packs\/sf6\/game\.js/, (route) => held.push(route));
  const was = await t.p.locator('#main').innerText();
  await t.p.selectOption('#game', 'sf6');
  assert.equal(await note(t.p).innerText(), 'Loading Street Fighter 6…');
  assert.equal(await t.p.locator('#main').innerText(), was);
  await t.p.waitForTimeout(200);
  await held[0].continue();
  await settled(t.p);
  await t.p.waitForFunction(() => document.getElementById('game').value === 'sf6');
  assert.equal(characters(t.asked).length, 4);
  ok('R309 picking a game shows Loading, then fetches its rules and two characters');
  await t.p.click('#more'); await t.p.click('#edit');
  await t.p.locator('.edittabs').waitFor();
  assert.equal(t.asked.filter((f) => f.startsWith('sf6/characters/')).length, Object.keys(Games.built.sf6.moves.characters).length);
  ok('R310 Edit fetches the rest of the game first');
  await t.context.close();

  // Saved data that names characters who are not on screen.
  const paul = Games.built.tekken8.moves.characters.find((c) => c.name === 'Paul').moves.find((m) => m.input);
  const saved = JSON.stringify({ data: require('../../src/js/core/split.js').write({ ...require('../../src/js/core/model.js').empty(),
    focus: [`f:Paul:King:${(paul.follows || '') + paul.input}`] }, Games.built.tekken8.moves) });
  t = await open(saved);
  assert.deepStrictEqual(characters(t.asked), ['jin.js', 'king.js', 'law.js', 'paul.js']);
  assert.equal(await t.p.evaluate(() => localStorage.getItem('matchup-data')), saved);
  ok('R307 R311 the characters your saved data names are fetched too, and it is left as it was');

  // Another tab saves something that names one more.
  const other = await t.context.newPage();
  await other.goto(url);
  await other.locator('body[data-ready]').waitFor();
  await other.evaluate((text) => localStorage.setItem('matchup-data', text), saved.replace(/Paul/g, 'Nina'));
  await t.p.waitForFunction(() => !document.body.dataset.loading);
  await t.p.waitForTimeout(500);
  assert.ok(characters(t.asked).includes('nina.js'));
  ok('R311 what another tab saved is fetched before it is read');

  release('v9.0.1');
  await opponent(t.p).selectOption('King');
  await opponent(t.p).selectOption('Yoshimitsu');
  await note(t.p).locator('button', { hasText: 'Reload' }).waitFor();
  assert.match(await note(t.p).innerText(), /new version/i);
  assert.notEqual(await opponent(t.p).inputValue(), 'Yoshimitsu');
  await Promise.all([t.p.waitForEvent('load'), t.p.click('#note button:text-is("Reload")')]);
  await t.p.locator('body[data-ready]').waitFor();
  ok('R314 a file from a newer release is refused, and you are asked to reload');
  await t.context.close();


  // ---- code review F1 to F6
  const stored = (p, key = 'matchup-data') => p.evaluate((k) => localStorage.getItem(k), key);
  const named = (c) => saved.replace(/Paul/g, c);
  const say = async (p, re) => p.waitForFunction((source) => new RegExp(source).test(document.getElementById('note').textContent), re.source);
  const elsewhere = async (context) => { const p = await context.newPage(); await p.goto(url); await p.locator('body[data-ready]').waitFor(); return p; };
  const loadFile = async (p, body) => p.setInputFiles('#chosen', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(body) });
  release('v9.1.0');

  await check('F1 nothing is written over another tab’s save while it is being fetched', async () => {
    t = await open(saved);
    // Something with an Undo, that needs nothing more fetched.
    await t.p.locator('#main .move.choose input').first().check();
    await t.p.click('button:text-is("Clear all")');
    const tab2 = await elsewhere(t.context);
    const held = [];
    await t.context.route(/characters\/nina\.js/, (route) => held.push(route));
    await tab2.evaluate((text) => localStorage.setItem('matchup-data', text), named('Nina'));
    await t.p.waitForTimeout(300);
    await t.p.click('#note button:text-is("Undo")');
    assert.equal(await stored(t.p), named('Nina'), 'Undo');
    await download(t.p, '#save-mine');
    assert.equal(await stored(t.p), named('Nina'), 'Save with my notes');
    // The fetch fails: it can be tried again, and until then nothing is written.
    await held.shift().abort();
    await t.p.locator('#note button', { hasText: 'Try again' }).waitFor();
    await download(t.p, '#save-mine');
    assert.equal(await stored(t.p), named('Nina'), 'after a failure');
    // Asking to write started the fetch again. Let that one fail as well.
    await t.p.waitForTimeout(300);
    assert.equal(held.length, 1);
    await held.shift().abort();
    await t.context.unroute(/characters\/nina\.js/);
    await t.p.locator('#note button', { hasText: 'Try again' }).click();
    await t.p.waitForTimeout(800);
    await download(t.p, '#save-mine');
    const after = JSON.parse(await stored(t.p));
    assert.ok(after.file, 'written again once read');
    const Split = require('../../src/js/core/split.js'), moves = Games.built.tekken8.moves;
    assert.deepStrictEqual(Split.read(after.data, moves).focus, Split.read(JSON.parse(named('Nina')).data, moves).focus);
    await t.context.close();
  });

  await check('F2 a character whose files arrived late is shown with its moves', async () => {
    t = await open();
    const held = [];
    await t.context.route(/characters\/(king|nina)\.js/, (route) => held.push(route));
    await opponent(t.p).selectOption('King');
    await opponent(t.p).selectOption('Nina');
    await t.p.waitForTimeout(300);
    await held[1].continue();
    await settled(t.p);
    await held[0].continue();
    await t.p.waitForTimeout(300);
    await opponent(t.p).selectOption('King');
    await settled(t.p);
    assert.ok(await t.p.locator('#main .move').count() > 20, 'King has moves');
    await t.context.close();
  });

  const mine = JSON.stringify({ pack: 1, id: 'mine', name: 'Mine', characters: [{ name: 'A', moves: [{ input: '1' }] }, { name: 'B', moves: [] }] });
  const gameIs = (p, id) => p.waitForFunction((v) => document.getElementById('game').value === v && !document.body.dataset.loading, id);

  await check('F3 F4 a game of yours is removed only once Tekken 8 is here, and its Undo stays', async () => {
    t = await open();
    await loadFile(t.p, mine);
    await gameIs(t.p, 'mine');
    await t.p.reload();
    await t.p.locator('body[data-ready]').waitFor();
    await t.context.route(/characters\/(jin|law)\.js/, (route) => route.abort());
    await t.p.click('#more'); await t.p.click('#remove-game');
    await t.p.locator('#note button', { hasText: 'Try again' }).waitFor();
    assert.equal(await t.p.locator('#game').inputValue(), 'mine');
    assert.equal(await t.p.locator('#game option[value="mine"]').count(), 1);
    await t.context.unroute(/characters\/(jin|law)\.js/);
    await t.p.click('#note button:text-is("Try again")');
    await gameIs(t.p, 'tekken8');
    await say(t.p, /Removed Mine/);
    await opponent(t.p).selectOption('Paul');
    await settled(t.p);
    assert.equal(await opponent(t.p).inputValue(), 'Paul');
    assert.match(await note(t.p).innerText(), /Removed Mine/);
    await t.p.click('#note button:text-is("Undo")');
    await gameIs(t.p, 'mine');
    await t.context.close();
  });

  await check('F5 a game of your own can be copied before the game it follows is fetched', async () => {
    t = await open();
    await loadFile(t.p, JSON.stringify({ ...JSON.parse(mine), rules: { rulebook: 'sf6' } }));
    await gameIs(t.p, 'mine');
    await t.p.selectOption('#game', 'tekken8');
    await gameIs(t.p, 'tekken8');
    await t.p.reload();
    await t.p.locator('body[data-ready]').waitFor();
    await t.p.click('#more'); await t.p.click('#new');
    await t.p.locator('#main input').fill('Again');
    await t.p.locator('#main select').selectOption('mine');
    await t.p.click('#main button:text-is("Create")');
    await t.p.waitForFunction(() => document.getElementById('game').selectedOptions[0].textContent === 'Again', null, { timeout: 5000 });
    await t.context.close();
  });

  await check('F6 what you keep in a character’s file is read though that character is not on screen', async () => {
    const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'kept-'));
    fs.cpSync(path.join(root, 'src'), path.join(copy, 'src'), { recursive: true });
    const at = path.join(copy, 'src/js/packs/tekken8/characters/paul.js');
    const Split = require('../../src/js/core/split.js');
    const paulFile = Split.parse(fs.readFileSync(at, 'utf8'));
    paulFile.added = [{ id: 'zz1', command: 'Zzadd', answer: [{ text: 'mine' }] }];
    fs.writeFileSync(at, Split.text('tekken8/characters/paul.js', paulFile, 'Wavu Wiki'));
    execFileSync('python3', ['-B', '-c', 'import sys,pathlib; sys.path.insert(0, sys.argv[1]); import packfile; packfile.manifest(pathlib.Path(sys.argv[2]))',
      path.join(root, 'scripts'), path.join(copy, 'src/js/packs')]);
    const context = await browser.newContext({ acceptDownloads: true });
    const p = await context.newPage();
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto('file://' + path.join(copy, 'src/index.html'));
    await p.locator('body[data-ready]').waitFor();
    assert.match(await download(p, '#save-mine'), /Zzadd/);
    await context.close();
    fs.rmSync(copy, { recursive: true, force: true });
  });

  const one = path.join(dir, 'one.html');
  execFileSync('python3', ['-B', path.join(root, 'scripts/bundle.py'), one]);
  const page = await browser.newPage(), requests = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (r) => requests.push(r.url()));
  await page.goto('file://' + one);
  await page.locator('body[data-ready]').waitFor();
  await page.selectOption('header select[aria-label="Opponent"]', 'Paul');
  assert.equal(await page.locator('header select[aria-label="Opponent"]').inputValue(), 'Paul');
  assert.equal(requests.length, 1);
  ok('R310 the one-file page holds every file and fetches nothing');

  assert.deepStrictEqual(failed, []);
  assert.deepStrictEqual(errors, []);
  await browser.close();
  server.close();
  fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error(e); process.exit(1); });
