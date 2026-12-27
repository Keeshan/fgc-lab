// Your work is never lost: code review F12 to F20 and the app folder (R128). Each check starts fresh and
// reports on its own.
// The folder picker can't be driven here, so stand-ins read and write real files in a copy of the app's folder.
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const { chromium } = require('playwright');
const app = 'file://' + path.resolve(__dirname, '../../src/index.html');
const standIns = require('./folder.js');

(async () => {
  const browser = await chromium.launch();
  const failed = [];
  async function check(name, run) {
    if (process.env.ONLY && !name.includes(process.env.ONLY)) return;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'review-'));
    const context = await browser.newContext({ offline: true, acceptDownloads: true });
    const p = await context.newPage(), errors = [];
    p.setDefaultTimeout(5000); 
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('dialog', (d) => d.accept());
    const disk = standIns.disk(dir);
    fs.cpSync(path.resolve(__dirname, '../../src'), path.join(dir, 'src'), { recursive: true });
    const t = { p, dir, disk: disk.read, put: disk.write, drop: (n) => fs.rmSync(path.join(dir, n)), exists: (n) => fs.existsSync(path.join(dir, n)),
      ready: () => p.locator('body[data-ready]').waitFor(),
      async open(id) { await p.click('#more'); await p.click(id); },
      // Until no file is still being read or written.
      async settle() {
        await p.waitForTimeout(300);
        await p.waitForFunction(() => !/reading the files…|saving…/i.test(document.getElementById('disk').textContent));
      },
      async press(text, within = '#main') { await p.click(`${within} button:text-is("${text}")`); await t.settle(); },
      async choose(where = '') {
        await p.evaluate((w) => { window.picking = w; }, where);
        await t.open('#open');
        await t.press((await p.locator('#main button:text-is("Choose the app folder")').count()) ? 'Choose the app folder' : 'Choose another folder');
        await t.open('#open');
        await p.click('#tab-practice');
      },
      said: async () => `${await p.locator('#disk').innerText()} | ${await p.locator('#note').innerText().catch(() => '')}`,
      // Edit, on one tab. Nothing happens where the app won't let you change anything.
      async edit(tab) {
        if (await p.locator('#controls button:text-is("Done")').count()) await p.click('#controls button:text-is("Done")');
        await p.click('#tab-practice');
        await t.open('#edit');
        if (!await p.locator('#done').isVisible()) return false;
        if (tab) await p.click(`.edittabs button:text-is("${tab}")`);
        return true;
      },
      card: () => p.locator('#main .editmove.editing'),
      async done() { await p.click('#done'); await p.waitForTimeout(300); },
      async answer(text) {
        if (!await t.edit()) return;
        await p.locator('#main .editmove .movehead').first().click();
        await t.card().locator('[aria-label="Your answer"]').fill(text);
        await t.done();
      },
      // The notes box of one move of the game pack, open in Edit.
      async moveNotes(who, command) {
        await t.edit('Moves');
        await p.selectOption('#main [aria-label="Character"]', who);
        const at = command === undefined ? p.locator('#main .editmove').first() : p.locator(`#main .editmove[data-command="${command}"]`);
        await at.locator('button[aria-expanded="false"]').click();
        await t.card().locator('summary', { hasText: 'Marks and notes' }).click();
        return t.card().locator('[aria-label="Move notes"]');
      },
      notes: () => p.evaluate(() => localStorage.getItem('matchup-data') || ''),
      async load(obj) { await p.setInputFiles('#chosen', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(typeof obj === 'string' ? obj : JSON.stringify(obj)) }); await p.waitForTimeout(300); },
      async reload() { await p.reload(); await t.ready(); await t.settle(); },
      // Reload with leave to write gone, as after closing the browser.
      async reopen() { await p.addInitScript(() => { window.allow = false; }); await t.reload(); },
      async click(text, within) {
        await p.click(`${within} button:text-is("${text}")`);
        if (text === 'Reconnect') await p.waitForFunction(() => !/not connected/.test(document.getElementById('disk').textContent));
        await t.settle();
      } };
    try {
      await standIns.expose(p, disk);
      await p.goto(app);
      await t.ready();
      await run(t);
      assert.deepStrictEqual(errors, []);
      console.log('ok   ' + name);
    } catch (e) {
      failed.push(name);
      console.log(`FAIL ${name}: ${e.message.split('\n').slice(0, 16).join(' | ')}`);
      if (process.env.ONLY) console.log(await t.said(), await p.locator('#controls').innerText(), (await p.locator('#main').innerText()).slice(0, 700), errors);
    }
    await context.close();
    fs.rmSync(dir, { recursive: true });
  }
  const game = (name, moves) => ({ pack: 1, id: 'mine', name, characters: [{ name: 'A', moves }, { name: 'B', moves: [] }] });
  const stored = (p, id) => p.evaluate((want) => new Promise((done) => {
    const o = indexedDB.open('matchup');
    o.onsuccess = () => { const g = o.result.transaction('packs').objectStore('packs').get(want); g.onsuccess = () => { done(g.result); o.result.close(); }; };
  }), id);

  await check('review F12 saving a move keeps its sidestep tags and everything you did not change', async (t) => {
    const { p } = t;
    await t.edit('Characters');
    await t.press('Make a copy');
    await p.locator('#done').waitFor();
    const before = await stored(p, 'tekken8-copy');
    const who = before.characters.find((c) => c.moves.some((m) => /stp:SSR/.test(m.tags || '') && m.follows === undefined));
    const at = who.moves.findIndex((m) => /stp:SSR/.test(m.tags || '') && m.follows === undefined), move = who.moves[at];
    const followAt = who.moves.findIndex((m) => m.follows !== undefined);
    const commandOf = (m) => (m.follows || '') + m.input;
    await t.done();
    for (const i of [at, followAt]) {
      await (await t.moveNotes(who.name, commandOf(who.moves[i]))).fill('mine');
      await t.done();
    }
    const after = (await stored(p, 'tekken8-copy')).characters.find((c) => c.name === who.name).moves;
    assert.deepStrictEqual(after[at], { ...move, notes: 'mine' });
    assert.deepStrictEqual(after[followAt], { ...who.moves[followAt], notes: 'mine' });
    await t.moveNotes(who.name, commandOf(move));
    await t.card().locator('[aria-label="Can it be stepped?"]').selectOption({ label: 'To the left' });
    await t.done();
    assert.match((await stored(p, 'tekken8-copy')).characters.find((c) => c.name === who.name).moves[at].tags, /(^| )stp:SSL( |$)/);
  });

  const PACKS = 'src/js/packs', MATCHUP = `${PACKS}/tekken8/matchups/jin/vs-law.js`, MINE = `${PACKS}/mine`, NOTES = 'notes/tekken8.notes.json';
  const mine = (t) => ['game.js', 'characters/a.js'].map((f) => t.disk(`${MINE}/${f}`) || '').join('');

  await check('review F13 choosing the folder writes over nothing already there', async (t) => {
    t.put(NOTES, 'precious');
    await t.answer('in the browser');
    await t.choose();
    assert.strictEqual(t.disk(NOTES), 'precious');
    assert.match(await t.said(), /can’t be read/);
    assert.match(t.disk(MATCHUP), /in the browser/);
  });

  await check('R135 notes kept by the earlier version are carried in once, and left where they were', async (t) => {
    const old = JSON.stringify({ game: 'tekken8', notes: [{ id: 'n1', kind: 'tips', me: 'Jin', them: 'Law', text: 'from the old notes file' }] });
    t.put(NOTES, old);
    await t.choose();
    assert.match(t.disk(MATCHUP), /from the old notes file/);
    assert.strictEqual(t.disk(NOTES), old);
    t.put(MATCHUP, t.disk(MATCHUP).replace('from the old notes file', 'edited since'));
    await t.reload();
    assert.match(t.disk(MATCHUP), /edited since/);
    assert.doesNotMatch(t.disk(MATCHUP), /from the old notes file/);
  });

  await check('R128 a folder that isn’t the app’s is refused and nothing is written in it', async (t) => {
    t.put('other/readme.txt', 'mine');
    await t.answer('in the browser');
    await t.p.evaluate(() => { window.picking = 'other'; });
    await t.open('#open');
    await t.press('Choose the app folder');
    assert.match(await t.said(), /isn’t the app’s folder, so nothing was written/);
    assert.deepStrictEqual(fs.readdirSync(t.dir + '/other'), ['readme.txt']);
    assert.strictEqual(t.disk(MATCHUP), null);
  });

  await check('review F14 a file the app can’t read is left as it is', async (t) => {
    await t.choose();
    await t.answer('keep me');
    t.put(MATCHUP, 'junk');
    await t.reload();
    assert.match(await t.said(), /vs-law\.js can’t be read/);
    await t.answer('over it');
    assert.match(await t.said(), /Not changed/);
    assert.strictEqual(t.disk(MATCHUP), 'junk');
  });

  await check('review F15 a change that never reached its file is not written over a newer one, and is kept', async (t) => {
    await t.choose();
    await t.answer('first');
    const other = t.disk(MATCHUP).replace('first', 'from elsewhere');
    t.put(MATCHUP, other);
    await t.answer('second');
    assert.match(await t.said(), /changed outside the app/);
    await t.reload();
    assert.strictEqual(t.disk(MATCHUP), other);
    assert.match(await t.said(), /set aside/);
    const got = t.p.waitForEvent('download');
    await t.click('Download it', '#disk');
    assert.match(fs.readFileSync(await (await got).path(), 'utf8'), /second/);
  });

  await check('review F16 a character file that is gone is never said to be saved, or made again', async (t) => {
    const ryu = `${PACKS}/sf6/characters/ryu.js`;
    await t.choose();
    t.drop(ryu);
    await t.reload();
    await t.p.selectOption('#game', 'sf6');
    await t.settle();
    assert.match(await t.said(), /ryu\.js can’t be read/);
    assert.doesNotMatch(await t.said(), /Saved in the files/);
    assert.strictEqual(t.disk(ryu), null);
  });

  await check('review F17 a loaded pack goes into the files, and Undo puts the earlier one back', async (t) => {
    const { p } = t;
    await t.choose();
    await t.load(game('One', [{ input: '1' }]));
    await t.settle();
    assert.match(mine(t), /"One"/);
    await t.load(game('Update', [{ input: '3' }]));
    await t.click('Update', '#note');
    await p.waitForTimeout(300);
    assert.match(mine(t), /"Update"/);
    assert.strictEqual((await stored(p, 'mine')).name, 'Update');
    await t.click('Undo', '#note');
    assert.match(mine(t), /"One"/);
  });

  await check('review F18 reading the files again, or overwriting them, loses neither copy without being asked', async (t) => {
    await t.choose();
    await t.answer('one');
    t.put(MATCHUP, t.disk(MATCHUP).replace('"one"', '"from elsewhere"'));
    await t.answer('two');
    await t.click('Use the files', '#disk');
    assert.match(t.disk(MATCHUP), /from elsewhere/);
    assert.match(await t.said(), /set aside/);
    t.put(MATCHUP, t.disk(MATCHUP).replace('from elsewhere', 'again'));
    await t.answer('three');
    await t.click('Overwrite the file', '#disk');
    assert.match(t.disk(MATCHUP), /three/);
  });

  await check('R213 Reset never touches the files on your disk, and forgets the folder', async (t) => {
    await t.choose();
    await t.answer('years of notes');
    await t.settle();
    const was = t.disk(MATCHUP);
    await t.open('#start-over');
    assert.match(await t.p.locator('#note').innerText(), /Files on disk are not changed/);
    await t.p.click('#note button:has-text("Cancel")');
    assert.match(await t.notes(), /years of notes/);
    await t.open('#start-over');
    await Promise.all([t.p.waitForEvent('load'), t.p.click('#note button:has-text("Clear and reset")')]);
    await t.p.locator('body[data-ready]').waitFor();
    assert.equal(t.disk(MATCHUP), was);
    assert.equal(await t.p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('matchup') && k !== 'matchup-data-view').length), 0);
    assert.doesNotMatch(await t.p.locator('#status').textContent(), /files/);
  });

  await check('R128 until the folder is reconnected you can practise but not change, and one click reconnects', async (t) => {
    const { p } = t;
    await t.choose();
    await t.answer('saved');
    const file = t.disk(MATCHUP);
    await t.reopen();
    assert.match(await t.said(), /not connected\. You can practise, but nothing can be changed/);
    assert.strictEqual(await p.locator('#disk button').count(), 1);
    await t.answer('not kept');
    assert.match(await t.said(), /Not changed: the app’s files aren’t read yet/);
    await t.load(game('One', [{ input: '1' }]));
    assert.strictEqual(t.disk(MATCHUP), file);
    assert.strictEqual(t.exists(MINE), false);
    await p.click('#tab-practice');
    assert.ok(await p.locator('#main .move').count());
    await t.click('Reconnect', '#disk');
    assert.match(await t.said(), /Saved in the files/);
  });

  await check('R128 your games get folders, a fresh browser finds them, and a removed one stays removed', async (t) => {
    const { p } = t;
    await t.choose();
    await t.load(game('Mine', [{ input: '1' }]));
    await t.settle();
    assert.match(mine(t), /"Mine"/);
    await t.open('#open');
    await t.press('Stop using the folder');
    await p.evaluate(() => new Promise((done) => {
      const o = indexedDB.open('matchup');
      o.onsuccess = () => { const tx = o.result.transaction('packs', 'readwrite'); tx.objectStore('packs').clear(); tx.oncomplete = () => { o.result.close(); done(); }; };
    }));
    await p.evaluate(() => localStorage.clear());
    await t.reload();
    assert.strictEqual(await p.locator('#game option[value="mine"]').count(), 0);
    await t.choose();
    assert.strictEqual(await p.locator('#game option[value="mine"]').count(), 1);
    await p.selectOption('#game', 'mine');
    await t.open('#remove-game');
    await p.waitForTimeout(300);
    await t.reload();
    assert.strictEqual(await p.locator('#game option[value="mine"]').count(), 0);
    assert.match(mine(t), /"Mine"/);
  });

  await check('R128 the folder is offered once, and practising without it stays as it was', async (t) => {
    assert.match(await t.said(), /Keep your changes in files/);
    await t.press('Not now', '#disk');
    await t.reload();
    assert.strictEqual(await t.p.locator('#disk').isVisible(), false);
    await t.answer('browser only');
    assert.match(await t.notes(), /browser only/);
  });

  const two = (name, moves) => ({ pack: 1, id: 'mine', name, characters: [{ name: 'A', moves }, { name: 'B', moves: [{ input: '4' }] }] });
  const A = `${MINE}/characters/a.js`;
  const movesIn = (t) => [...t.disk(A).matchAll(/"command":"([^"]*)"/g)].map((m) => m[1]);
  await check('review F21 an edit left open never saves over a file that changed meanwhile', async (t) => {
    const { p } = t;
    await t.choose();
    await t.load(two('Mine', [{ input: '1', name: 'one' }, { input: '2', name: 'two' }]));
    await t.settle();
    await (await t.moveNotes('A', '1')).fill('typed');
    const changed = t.disk(A).replace('"one"', '"from disk"');
    t.put(A, changed);
    await t.done();
    await t.settle();
    assert.strictEqual(t.disk(A), changed);
    assert.match(await t.said(), /changed outside the app/);
    await p.click('#tab-practice');
  });

  await check('review F25 with browser storage full the change still reaches the file, and stays there', async (t) => {
    const { p } = t;
    await t.choose();
    await t.answer('before');
    await p.evaluate(() => { const set = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === 'matchup-data') throw new Error('full'); return set.call(this, k, v); }; });
    await t.answer('while full');
    assert.match(t.disk(MATCHUP), /while full/);
    await p.selectOption('#game', 'sf6');
    await t.settle();
    await p.selectOption('#game', 'tekken8');
    await t.settle();
    assert.match(t.disk(MATCHUP), /while full/);
    await t.reload();
    assert.match(t.disk(MATCHUP), /while full/);
  });

  await check('review F26 a pack’s notes never replace your notes without asking, and Undo puts them back', async (t) => {
    const { p } = t;
    await t.choose();
    await t.load(two('Mine', [{ input: '1' }]));
    await t.settle();
    await t.answer('my own notes');
    const file = `${MINE}/matchups/any/vs-b.js`;
    const notes = () => fs.readdirSync(`${t.dir}/${MINE}/matchups`, { recursive: true }).filter((f) => f.endsWith('.js'))
      .map((f) => t.disk(`${MINE}/matchups/${f}`)).join('');
    const data = await p.evaluate(() => JSON.parse(localStorage.getItem('matchup-data:mine')).data);
    const replaced = JSON.parse(JSON.stringify(data).replace('my own notes', 'from the pack'));
    await t.load({ ...two('Update', [{ input: '1' }]), data: replaced });
    await t.click('Update', '#note');
    assert.match(await t.said(), /Replace your notes/);
    assert.match(notes(), /my own notes/);
    await t.click('Replace my notes', '#note');
    assert.match(notes(), /from the pack/);
    await t.click('Undo', '#note');
    assert.match(notes(), /my own notes/);
    assert.doesNotMatch(notes(), /from the pack/);
  });

  // A change to Tekken 8 that is waiting on a question: it is held only in memory.
  async function waiting(t) {
    const { p } = t;
    await t.choose();
    const alisa = `${PACKS}/tekken8/characters/alisa.js`;
    t.put(alisa, t.disk(alisa).replace('PackFiles.add', 'PackFiles.add '));
    await (await t.moveNotes('Alisa')).fill('not in the file');
    await t.done();
    assert.match(await t.said(), /changed outside the app/);
  }

  await check('review F27 Use the files leaves what you are typing', async (t) => {
    const { p } = t;
    await waiting(t);
    await p.click('#tab-practice');
    // Edit is refused while a change is waiting, so the question is answered first.
    await t.open('#edit');
    assert.match(await t.said(), /isn’t ready/);
    assert.strictEqual(await p.locator('#done').isVisible(), false);
  });

  await check('review F27 Use the files leaves what you are typing', async (t) => {
    const { p } = t;
    await t.choose();
    await t.answer('one');
    t.put(MATCHUP, t.disk(MATCHUP).replace('"one"', '"from elsewhere"'));
    await t.answer('two');
    assert.match(await t.said(), /changed outside the app/);
    assert.strictEqual(await t.edit(), false);
    await p.selectOption('#game', 'sf6');
    await t.settle();
    await t.edit();
    await p.locator('#main .editmove .movehead').first().click();
    await t.card().locator('[aria-label="Your answer"]').fill('half typed');
    if (await p.locator('#disk button:text-is("Use the files")').count()) await t.click('Use the files', '#disk');
    assert.strictEqual(await t.card().locator('[aria-label="Your answer"]').inputValue({ timeout: 1000 }), 'half typed');
  });

  await check('review F27 leaving the folder does not drop a change that is not in its file', async (t) => {
    await waiting(t);
    await t.open('#open');
    await t.press('Stop using the folder');
    assert.match(await t.said(), /Not stopped/);
    assert.match(await t.said(), /changed outside the app/);
  });

  const kept = (p, key) => p.evaluate((k) => localStorage.getItem(k) || '', key);
  const refuse = (p, start) => p.evaluate((s) => { const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) { if (k.startsWith(s)) throw new Error('full'); return set.call(this, k, v); }; }, start);

  await check('review F1 a corrected value that never reached its file is still in the browser’s copy', async (t) => {
    const { p } = t;
    await t.choose();
    const law = `${PACKS}/tekken8/characters/law.js`;
    t.put(law, t.disk(law).replace('PackFiles.add', 'PackFiles.add '));
    await t.edit('Moves');
    await p.selectOption('#main [aria-label="Character"]', 'Law');
    await p.locator('#main .editmove').first().locator('button[aria-expanded="false"]').click();
    await t.card().locator('[aria-label="On block"]').fill('-77');
    await t.done();
    await t.settle();
    assert.match(await t.said(), /changed outside the app/);
    assert.match(await t.notes(), /-77/);
  });

  await check('review F2 a browser too full to keep your copy is not written over, and offers it', async (t) => {
    const { p } = t;
    await t.answer('only in the browser');
    await refuse(p, 'matchup-before-files:');
    await t.choose();
    assert.match(await t.said(), /too full/);
    assert.match(await t.notes(), /only in the browser/);
    assert.ok(!t.exists(MATCHUP) || !/only in the browser/.test(t.disk(MATCHUP)));
    await t.click('Write the files', '#disk');
    assert.match(t.disk(MATCHUP), /only in the browser/);
  });

  await check('review F2 a second copy set aside is added beside the first', async (t) => {
    await t.choose();
    for (const text of ['first edit', 'second edit']) {
      await t.answer('saved');
      await t.settle();
      t.put(MATCHUP, t.disk(MATCHUP).replace('"moves":[', '"moves":[ '));
      await t.answer(text);
      await t.settle();
      await t.click('Use the files', '#disk');
    }
    const { copies } = JSON.parse(await kept(t.p, 'matchup-set-aside:tekken8'));
    assert.equal(copies.length, 2);
    assert.match(copies[0], /first edit/);
    assert.match(copies[1], /second edit/);
  });

  await check('review F8 a pack that replaces a game’s files names them and sets them aside', async (t) => {
    const { p } = t;
    await t.choose();
    await t.load(two('Mine', [{ input: '1', block: '-77' }]));
    await t.settle();
    await t.load(two('Update', [{ input: '1', block: '-1' }]));
    await t.click('Update', '#note');
    assert.match(await t.said(), /Replaced: A/);
    assert.match(await kept(p, 'matchup-set-aside:mine'), /-77/);
  });

  const picker = (scope, label) => scope.locator(`details[aria-label="${label}"]`);
  const choose = async (scope, label, find) => {
    const box = picker(scope, label);
    await box.locator('summary').click();
    await box.locator('input[type=search]').fill(find);
  };
  const shoot = (p, name) => process.env.SHOTS ? p.screenshot({ path: `${process.env.SHOTS}/${name}.png` }) : null;

  await check('R147 a move is picked from the list, and one it lacks only by choosing so, unconfirmed', async (t) => {
    const { p } = t;
    await p.setViewportSize({ width: 390, height: 844 });
    await t.edit();
    await p.click('text=+ Add move');
    const added = t.card();
    await choose(added, 'Command', 'uf+4');
    const found = await picker(added, 'Command').locator('.pickrow').allInnerTexts();
    assert.ok(found.some((x) => /^uf\+4 · .*on block/.test(x)) && found.some((x) => /^UF\+4 · .*on block/.test(x)), found.join(' | '));
    await picker(added, 'Command').scrollIntoViewIfNeeded();
    await shoot(p, '1-picker');
    await picker(added, 'Command').locator('.pickrow', { hasText: /^UF\+4 ·/ }).click();
    assert.match(await picker(added, 'Command').locator('summary').innerText(), /UF\+4/);
    assert.ok(!(await added.getByLabel('Unconfirmed').isChecked()));
    await choose(added, 'Command', 'zz+9');
    await picker(added, 'Command').locator('button:text-is("Not in the list")').click();
    assert.match(await picker(added, 'Command').locator('summary').innerText(), /zz\+9 \(not in the list\)/);
    assert.ok(await added.getByLabel('Unconfirmed').isChecked());
  });

  await check('R148 a punish the data says can’t work is pointed out, and still saved', async (t) => {
    const { p } = t;
    await p.setViewportSize({ width: 390, height: 844 });
    await t.edit();
    await p.locator('#main .editmove .movehead', { hasText: 'Left Right Combo' }).first().click();
    const box = t.card();
    await box.locator('[aria-label="Your answer"]').fill('df+1');
    assert.match(await box.innerText(), /not punishable, so df\+1 is not a guaranteed punish/);
    await shoot(p, '2-warning');
    await t.done();
    assert.match(await t.notes(), /"text":"df\+1"/);
  });

  await check('R149 pasted commands that match no move, or two, are listed to pick', async (t) => {
    const { p } = t;
    await p.setViewportSize({ width: 390, height: 844 });
    await t.edit();
    await p.click('summary:has-text("Add from notes")');
    await p.fill('[aria-label="Paste notes"]', '14f options 90 Flip Uf+4 -> block 91 Nothing b+9+9 -> block');
    await p.click('button:text-is("Read notes")');
    const card = p.locator('#main .card', { hasText: 'Commands to pick' });
    assert.match(await card.innerText(), /Uf\+4[\s\S]*b\+9\+9/i);
    await card.scrollIntoViewIfNeeded();
    await shoot(p, '3-to-pick');
  });

  // Save with notes, and Open the file again.
  const saveMine = async (t) => {
    await t.p.click('#more');
    await t.p.click('#save');
    const [d] = await Promise.all([t.p.waitForEvent('download'), t.p.click('#save-mine')]);
    return JSON.parse(fs.readFileSync(await d.path(), 'utf8'));
  };
  const withoutStamps = ({ lastExport, ...data }) => data;

  await check('R158 a saved file brings back everything you did to a game that came with the app', async (t) => {
    const { p } = t;
    await t.answer('round trip answer');
    await t.edit('Moves');
    await p.selectOption('#main [aria-label="Character"]', 'Law');
    const first = p.locator('#main .editmove').first();
    await first.locator('[aria-label="No."]').fill('99');
    await first.locator('[aria-label="Name"]').fill('My jab');
    await first.locator('button[aria-expanded="false"]').click();
    await t.card().locator('[aria-label="On block"]').fill('-31');
    await t.card().locator('[aria-label="Combo from this move"]').fill('df+1, 2');
    await t.done();
    await t.open('#settings');
    await p.fill('[aria-label="React from frames"]', '17');
    await p.locator('[aria-label="React from frames"]').press('Tab');
    await p.click('#controls button:text-is("Done")');
    const saved = await saveMine(t);
    await t.open('#start-over');
    await Promise.all([p.waitForEvent('load'), p.click('#note button:has-text("Clear and reset")')]);
    await p.locator('body[data-ready]').waitFor();
    assert.doesNotMatch(await t.notes(), /round trip answer|My jab|-31/);
    await t.load(saved);
    const again = await saveMine(t);
    assert.deepStrictEqual(withoutStamps(again), withoutStamps(saved));
    await p.click('#tab-moves');
    await p.selectOption('[aria-label="Character"]', 'Law');
    await p.fill('[aria-label="Search Law’s moves"]', 'My jab');
    assert.match(await p.locator('#main').innerText(), /99\.\s*My jab[\s\S]*-31/);
  });

  await check('R158 a saved file brings back the moves of a game of your own, asking where they differ', async (t) => {
    const { p } = t;
    await t.load(two('Mine', [{ input: '1', name: 'one', block: '-3' }]));
    await p.waitForTimeout(300);
    const saved = await saveMine(t);
    await (await t.moveNotes('A', '1')).fill('changed later');
    await t.done();
    await t.load(saved);
    assert.match(await t.said(), /Use its moves\?/);
    await p.click('#note button:text-is("Use its moves")');
    await p.waitForTimeout(500);
    assert.deepStrictEqual((await stored(p, 'mine')).characters, saved.pack.characters);
    await t.open('#remove-game');
    await p.waitForTimeout(300);
    await t.load(saved);
    await p.waitForTimeout(500);
    assert.deepStrictEqual((await stored(p, 'mine')).characters, saved.pack.characters);
  });

  await browser.close();
  if (failed.length) { console.error(`${failed.length} failed`); process.exit(1); }
})();
