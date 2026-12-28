// Your work is never lost: code review F12 to F20. Each check starts fresh and
// reports on its own.
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const { chromium } = require('playwright');
const app = 'file://' + path.resolve(__dirname, '../../src/index.html');

(async () => {
  const browser = await chromium.launch();
  const failed = [];
  async function check(name, run) {
    if (process.env.ONLY && !name.includes(process.env.ONLY)) return;
    const context = await browser.newContext({ offline: true, acceptDownloads: true });
    const p = await context.newPage(), errors = [];
    p.setDefaultTimeout(5000); 
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('dialog', (d) => d.accept());
    const t = { p,
      ready: () => p.locator('body[data-ready]').waitFor(),
      // Some things fetch a game's files first: wait until nothing is still coming.
      settled: () => p.locator('body:not([data-loading])').waitFor(),
      async open(id) { await p.click('#more'); await p.click(id); await t.settled(); },
      async press(text, within = '#main') { await p.click(`${within} button:text-is("${text}")`); await p.waitForTimeout(300); },
      said: async () => await p.locator('#note').innerText().catch(() => ''),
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
      async load(obj) { await p.setInputFiles('#chosen', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(typeof obj === 'string' ? obj : JSON.stringify(obj)) }); await p.waitForTimeout(300); await t.settled(); },
      async reload() { await p.reload(); await t.ready(); } };
    try {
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
  }
  const game = (name, moves) => ({ pack: 1, id: 'mine', name, characters: [{ name: 'A', moves }, { name: 'B', moves: [] }] });
  const stored = (p, id) => p.evaluate((want) => new Promise((done) => {
    const o = indexedDB.open('matchup');
    o.onsuccess = () => { const g = o.result.transaction('packs').objectStore('packs').get(want); g.onsuccess = () => { done(g.result); o.result.close(); }; };
  }), id);

  const two = (name, moves) => ({ pack: 1, id: 'mine', name, characters: [{ name: 'A', moves }, { name: 'B', moves: [{ input: '4' }] }] });
  const picker = (scope, label) => scope.locator(`details[aria-label="${label}"]`);
  const choose = async (scope, label, find) => {
    const box = picker(scope, label);
    await box.locator('summary').click();
    await box.locator('input[type=search]').fill(find);
  };
  const shoot = (p, name) => process.env.SHOTS ? p.screenshot({ path: `${process.env.SHOTS}/${name}.png` }) : null;
  const saveMine = async (t) => {
    await t.p.click('#more');
    await t.p.click('#save');
    const [d] = await Promise.all([t.p.waitForEvent('download'), t.p.click('#save-mine')]);
    return JSON.parse(fs.readFileSync(await d.path(), 'utf8'));
  };
  const withoutStamps = ({ lastExport, ...data }) => data;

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

  await check('R158 a saved file brings back everything you did to a game that came with the app', async (t) => {
    const { p } = t;
    await t.answer('round trip answer');
    await t.edit('Moves');
    await p.selectOption('#main [aria-label="Character"]', 'Law');
    await t.settled();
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
    await t.settled();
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
