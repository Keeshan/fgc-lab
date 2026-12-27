// Marks, added fields and Reset: move-editing R210, R215 to R220.
const assert = require('node:assert');
const path = require('path');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch();
  const open = async (windows) => {
    const context = await browser.newContext({ offline: true });
    await context.addInitScript((data) => { window.Sample = data; }, require('../fixtures/fixture.js'));
    // A stand-in for the Windows app, for what it says and asks for. The swap itself is tested in update.rs.
    if (windows) await context.addInitScript(() => {
      window.asked = [];
      window.__TAURI__ = { core: { invoke: async (command) => {
        window.asked.push(command);
        if (command === 'list') return [];
        if (command === 'reset_get' && window.offline) throw 'GitHub couldn’t be reached. Check you are online.';
        return null;
      } } };
    });
    const p = await context.newPage(), errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('dialog', (d) => d.accept());
    await p.goto('file://' + path.resolve(__dirname, '../../src/index.html'));
    await p.locator('body[data-ready]').waitFor();
    return { context, p, errors };
  };
  const ok = (name) => console.log('ok   ' + name);
  const { context, p, errors } = await open();
  const menu = async (id) => { await p.click('#more'); await p.click(id); };
  const tab = (name) => p.click(`nav >> button:text-is("${name}")`);
  const editing = async () => {
    await menu('#edit');
    await p.click('.edittabs button:text-is("Moves")');
    await p.locator('.editmove[data-command="1,2,2,2"]').first().locator('button[aria-expanded="false"]').click();
    return p.locator('.editmove.editing');
  };
  const done = () => p.click('#done');
  const practise = async () => {
    await tab('Practice');
    await p.locator('.move.choose', { has: p.locator('.input:text-is("1,2,2,2")') }).first().locator('input').check();
    await p.click('.go button');
  };
  // The icons under the hits, as the card of a practised move shows them.
  const icons = async () => {
    await practise();
    return (await p.locator('.drill:has(.theirs .input:text-is("1,2,2,2")) .theirs .hitmarks').allInnerTexts()).map((t) => t.replace(/\s+/g, ''));
  };
  const tap = (card, n) => card.getByRole('button', { name: `Hit ${n}`, exact: true }).click();
  const choice = (card, name) => card.locator('.hitpick').getByRole('button', { name, exact: true });

  // R216: a hit ducked only on Wavu's word is faded, can't be taken off, and picking Duckable makes it yours.
  await p.selectOption('header [aria-label="Opponent"]', 'Jin');
  await menu('#edit');
  await p.click('.edittabs button:text-is("Moves")');
  await p.locator('.editmove[data-command="f,F+3,1"]').first().locator('button[aria-expanded="false"]').click();
  let card = p.locator('.editmove.editing');
  assert.equal(await card.locator('.hitrow .mk.duck.wavu').count(), 1);
  await tap(card, 2);
  assert.equal(await choice(card, 'Duckable').getAttribute('aria-pressed'), 'false');
  await choice(card, 'Duckable').click();
  assert.equal(await card.locator('.hitrow button.hit .mk.duck.wavu').count(), 0);
  assert.equal(await choice(card, 'Duckable').getAttribute('aria-pressed'), 'true');
  await p.click('#cancel');
  ok('R216 a duck from Wavu’s note alone is yours once you pick it');
  await tab('Moves');
  assert.ok(await p.locator('.move .facts .mk.duck.wavu').count() > 0);
  assert.match(await p.locator('header .legend').innerText(), /Wavu’s word until you test it/);
  await tab('Practice');
  await p.locator('.move.choose', { has: p.locator('.input:text-is("f,F+3,1")') }).first().locator('input').check();
  await p.click('.go button');
  const tried = p.locator('.drill:has(.theirs .input:text-is("f,F+3,1"))');
  assert.equal(await tried.locator('.theirs .mk.duck.wavu').count(), 1);
  await tried.locator('button.alt').click();
  const duck = (what) => tried.getByRole('button', { name: new RegExp(`^Duck .*: ${what}$`) }).first();
  assert.equal(await duck('works').getAttribute('aria-pressed'), 'true', 'it starts as Wavu says');
  assert.match(await tried.locator('.alts').innerText(), /Wavu says it works, not tested/);
  await duck('does not work').click();
  assert.equal(await tried.locator('.theirs .mk.duck').count(), 0, 'a duck you tried and failed is not offered');
  await duck('not known').click();
  assert.equal(await tried.locator('.theirs .mk.duck.wavu').count(), 1);
  await p.click('button:text-is("‹ Change moves")');
  ok('R243 R252 R255 a Wavu-only duck says so, starts ticked, and a failed one is not offered');

  await p.selectOption('header [aria-label="Opponent"]', 'Law');
  card = await editing();
  await tap(card, 4);
  await choice(card, 'Duckable').click();
  await choice(card, 'Sidesteppable: right').click();
  await choice(card, 'Interruptible').click();
  await card.getByLabel('Interrupt with').selectOption('11');
  assert.equal(await p.locator('.legend:visible').count(), 1, 'edit');
  await card.locator('button:text-is("+ Add field")').click();
  await card.getByLabel('Field name').fill('Weakness');
  await card.getByLabel('Field value').fill('low parry');
  await card.locator('.newfield button:text-is("Add")').click();
  await done();
  assert.deepEqual(await icons(), ['highDRI11']);
  ok('R215 R216 R218 icons under the hit, several at once, and a faded D made yours');

  // R217: one legend wherever icons can appear.
  for (const name of ['Practice', 'Moves']) {
    if (name === 'Practice') await practise(); else await tab(name);
    assert.equal(await p.locator('.legend:visible').count(), 1, name);
  }
  await tab('Practice');
  ok('R217 one legend on Practice and Moves');

  // R223 R224: tapping a chosen icon takes it off, and Cancel drops what you did.
  const unstep = async () => { await tap(card, 4); await choice(card, 'Sidesteppable: right').click(); };
  card = await editing();
  await unstep();
  assert.equal(await card.locator('.hitrow button.hit .mk.sidestep').count(), 0);
  await p.click('#cancel');
  assert.deepEqual(await icons(), ['highDRI11']);
  card = await editing();
  await unstep();
  await done();
  assert.deepEqual(await icons(), ['highDI11']);
  ok('R223 R224 an icon is taken off by tapping it, and Cancel keeps what was there');

  // R219 R220: the field shows on the opened move, is offered by name elsewhere, and goes when emptied.
  await tab('Moves');
  await p.selectOption('[aria-label="Character"]', 'Law');
  const row = () => p.locator('.move', { has: p.locator('.input:text-is("1,2,2,2")') }).first();
  await p.reload();
  await p.locator('body[data-ready]').waitFor();
  await tab('Moves');
  await p.selectOption('[aria-label="Character"]', 'Law');
  await row().locator('button.what').click();
  assert.match(await row().innerText(), /weakness\s*low parry/i);
  card = await editing();
  assert.ok((await card.locator('input[aria-label="Weakness"]').count()) === 1);
  await card.locator('button:text-is("+ Add field")').click();
  assert.deepEqual(await card.locator('#fieldnames option').evaluateAll((all) => all.map((o) => o.value)), ['Weakness']);
  await card.getByLabel('Weakness', { exact: true }).fill('');
  await done();
  card = await editing();
  assert.equal(await card.locator('input[aria-label="Weakness"]').count(), 0);
  await done();
  ok('R219 R220 a field of your own is kept, shown, offered again, and removed when emptied');

  // R210 R214: Reset is in the menu, says what goes, and Settings has no other reset.
  await menu('#settings');
  assert.doesNotMatch(await p.locator('#main').innerText(), /Reset to original/);
  assert.deepEqual(errors, []);
  await context.close();
  ok('R214 Settings has no reset of its own');

  const windows = await open(true);
  const w = windows.p;
  const ask = async () => { await w.click('#more'); await w.click('#start-over'); return w.locator('#note'); };
  let note = await ask();
  assert.match(await note.innerText(), /Reset the whole app\?[\s\S]*files you added[\s\S]*haven’t sent to GitHub\. No backup is kept\. Needs a connection\./);
  await note.locator('button:text-is("Cancel")').click();
  assert.ok(!(await w.evaluate(() => window.asked)).includes('reset_get'));
  await w.evaluate(() => { window.offline = true; });
  await (await ask()).locator('button:has-text("Delete everything and reset")').click();
  await w.locator('#note', { hasText: 'GitHub couldn’t be reached' }).waitFor();
  assert.ok(!(await w.evaluate(() => window.asked)).includes('update_restart'));
  await w.evaluate(() => { window.offline = false; });
  await (await ask()).locator('button:has-text("Delete everything and reset")').click();
  await w.waitForFunction(() => window.asked.includes('update_restart'));
  assert.deepEqual(windows.errors, []);
  ok('R210 R212 the Windows app asks first, and a download that fails changes nothing');

  await browser.close();
})().catch((e) => { console.error('FAIL ' + e.stack); process.exit(1); });
