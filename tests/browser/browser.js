// Opens the app from disk, offline, in Chromium.
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');

// A backup, as the screens read it.
const opened = (text) => require('../../src/js/core/split.js').read(JSON.parse(text), require('../../src/js/core/games.js').built.tekken8.moves);
(async () => {
  const browser = await chromium.launch();
  // The app ships no notes: each page here is handed the tests' matchup, unless it asks for the app as it comes.
  const fresh = browser.newContext.bind(browser);
  browser.newContext = async (options) => {
    const made = await fresh(options);
    await made.addInitScript((data) => { window.Sample = data; }, require('../fixtures/fixture.js'));
    return made;
  };
  const context = await browser.newContext({ offline: true, colorScheme: 'light', acceptDownloads: true });
  const page = await context.newPage();
  const errors = [], outside = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('request', (r) => { if (!/^(file|blob):/.test(r.url())) outside.push(r.url()); });
  // The only pop-up allowed is the browser's own warning about leaving unsaved changes.
  let warned = 0;
  page.on('dialog', (d) => {
    if (d.type() === 'beforeunload') { warned++; return d.accept(); }
    errors.push('pop-up: ' + d.message());
    d.dismiss();
  });
  const ready = () => page.locator('body[data-ready]').waitFor();
  // Waits for the game on screen: packs are saved before they show.
  const shownGame = (id) => page.waitForFunction((v) => document.getElementById('game').value === v, id);
  await page.goto('file://' + path.resolve(__dirname, '../../src/index.html'));
  await ready();
  const main = page.locator('#main');
  const ok = (name) => console.log('ok   ' + name);
  const has = async (re) => assert.match(await main.innerText(), re);
  const hasNot = async (re) => assert.doesNotMatch(await main.innerText(), re);
  const rows = () => page.locator('.move').count();
  const move = (text) => page.locator('.move', { hasText: text }).first();
  const pickMove = async (scope, label, command) => {
    const picker = scope.locator(`details[aria-label="${label}"]`);
    await picker.locator('summary').click();
    await picker.locator('input[type=search]').fill(command);
    await picker.locator('.pickrow', { hasText: new RegExp('^' + command.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '( ·|$)') }).first().click();
  };
  const tab = (name) => page.click(`nav >> button:text-is("${name}")`);
  const pick = (label, value) => page.selectOption(`header select[aria-label="${label}"]`, value);
  const menu = async (item) => { if (await page.locator('#menu').isHidden()) await page.click('#more'); if (item) await page.click(item); };
  const load = async (name, body) => {
    await page.evaluate(() => { document.getElementById('note').textContent = ''; });
    await page.setInputFiles('#chosen', { name, mimeType: 'application/json', buffer: Buffer.from(body) });
    await page.waitForFunction(() => document.getElementById('note').textContent);
  };
  // Edit opens on Matchup from Practice and on Moves from Moves.
  const editing = async (which) => { await menu('#edit'); if (which) await onTab(which); };
  const onTab = (name) => page.click(`.edittabs button:text-is("${name}")`);
  const openCard = () => page.locator('.editmove.editing');
  // Opens one move in the editor, by its name or command on Matchup, by its command on Moves.
  const match = async (text) => {
    await page.locator('.editmove .movehead', { hasText: text }).first().click();
    return openCard();
  };
  const command = async (input) => {
    await page.locator(`.editmove[data-command="${input}"]`).first().locator('button[aria-expanded="false"]').click();
    return openCard();
  };
  const settings = async () => { await menu('#settings'); };
  const leave = () => page.click('#controls button:text-is("Done")');
  const reset = async () => {
    await menu('#start-over');
    await Promise.all([page.waitForEvent('load'), page.click('#note button:has-text("Clear and reset")')]);
    await ready();
  };
  const done = () => page.click('#done');
  // Practice, from nothing ticked, with the moves of these commands. Strings are opened to reach the shorter ones.
  const tick = (p, command) => p.locator('.move.choose', { has: p.locator(`.input:text-is("${command}")`) }).first().locator('input').check();
  const practise = async (...commands) => {
    await tab('Practice');
    for (const c of commands) await tick(page, c);
    await page.click('.go button');
  };
  const drill = (command, p = page) => p.locator(`.drill:has(.theirs .input:text-is("${command}"))`);
  const change = () => page.click('button:text-is("‹ Change moves")');
  const shut = () => page.click('.sheet .close');
  const open = async (summary) => { const d = page.locator(`#main details:has(> summary:has-text("${summary}"))`); if (!(await d.getAttribute('open') !== null)) await d.locator('> summary').click(); };
  const save = async () => {
    await menu();
    await page.click('#save');
    const [d] = await Promise.all([page.waitForEvent('download'), page.click('#save-mine')]);
    return { name: d.suggestedFilename(), text: fs.readFileSync(await d.path(), 'utf8') };
  };

  assert.deepEqual(await page.locator('nav button').allInnerTexts(), ['Practice', 'Moves']);
  assert.equal(await page.locator('header select[aria-label="Show"]').count(), 0);
  assert.equal(await page.locator('a.word').count(), 0);
  assert.deepEqual(await page.locator('#menu > button').evaluateAll((els) => els.filter((e) => !e.hidden).map((e) => e.id)), ['new', 'open', 'save', 'edit', 'settings', 'start-over']);
  for (const [name, selected] of [['Moves', 'Moves'], ['Practice', 'Matchup']]) {
    await page.click(`nav >> button:text-is("${name}")`);
    assert.equal(await page.locator('#main textarea, #main .pencil').count(), 0, name + ' only shows');
    await page.click('#more');
    await page.click('#edit');
    assert.equal(await page.locator('.edittabs [aria-selected="true"]').innerText(), selected);
    await page.click('#cancel');
  }
  console.log('ok   R150 R153 R156 the menu in order, Practice and Moves only show, Edit opens where you are');
  await hasNot(/Start here|Sample\n|Get away from him/);
  await tab('Moves');
  assert.equal(await page.locator('.headings, .move .cols').count(), 0);
  assert.match(await move('Furious Rush').locator('.facts').innerText(), /h\s+h\s+m[\s\S]*i10 · block -12 · hit \S+ · damage \d+, \d+, \d+/);
  await move('Furious Rush').locator('.what').click();
  await has(/Counter hit[\s\S]*Recovery[\s\S]*Hit level[\s\S]*Goes into/);
  await move('Furious Rush').locator('.what').click();
  await practise('1,1,1');
  ok('R62 to R64 minimal by default, the rest one tap down');
  await has(/Frame data: Wavu Wiki \(wavu\.wiki\), fetched \d{4}-\d\d-\d\d\. Newest game patch the wiki listed then: \d+\.\d+/);
  await hasNot(/tekkendocs|Video/i);
  ok('R99 R102 R108 credited, dated, nothing from a guide');
  assert.equal(await page.title(), 'FGC Lab');
  assert.match(await page.locator('.brand').innerText(), /FGC Lab\s+Matchup practice for fighting games/);
  await has(/Unofficial fan tool, not affiliated with Bandai Namco\./);
  ok('R110 named FGC Lab, marked unofficial');
  // ---- practice-flow: choose their moves, then answer them.
  await change();
  await tick(page, '1,1,1');
  await tab('Moves');
  await tab('Practice');
  const ticked = () => page.locator('.choose input:checked').count();
  assert.equal(await ticked(), 0);
  assert.ok(await page.locator('.go button').isDisabled());
  await tick(page, '1,1,1');
  await tick(page, '4,3>4');
  await pick('Opponent', 'King');
  await pick('Opponent', 'Law');
  assert.equal(await ticked(), 0);
  await tick(page, '1,1,1');
  await page.reload();
  await ready();
  assert.equal(await ticked(), 0);
  await tick(page, '1,1,1');
  await tick(page, '4,3>4');
  await page.click('.go button');
  await change();
  assert.equal(await ticked(), 2);
  ok('R227 nothing is ticked on arrival, and Change moves keeps your ticks');

  assert.ok(await page.locator('input[type=search]').isVisible());
  assert.equal(await page.locator('#main .answer, #main details, #main .session, #main input.all, .legend:visible, .icon-btn, button.chip:text-is("Punishable")').count(), 0);
  await hasNot(/How to practice|Glossary|Matchup rules|Lessons|Guard it|Beating|Select all|Suggested|session/i);
  assert.match(await page.locator('.choose', { has: page.locator('.input:text-is("1,1,1")') }).innerText(), /Furious Rush\s+1,1,1/);
  assert.equal(await page.locator('.choose .facts, .choose .level').count(), 0);
  assert.equal(await page.locator('.choose .input').first().evaluate((e) => getComputedStyle(e).fontSize), '15px');
  assert.equal(await page.locator('#tab-practice').evaluate((e) => getComputedStyle(e).fontSize), '16px');
  const every = await rows();
  await page.fill('input[type=search]', 'furious');
  assert.equal(await rows(), 1);
  await page.fill('input[type=search]', '');
  const rush = page.locator('.choose', { has: page.locator('.input:text-is("1,1,1")') });
  await rush.locator('button.shorter').click();
  assert.match(await page.locator('.choose.cut', { hasText: 'First 2 hits' }).innerText(), /↳ First 2 hits/);
  await rush.locator('button.shorter').click();
  assert.equal(await rows(), every);
  ok('R228 the first screen: matchup, switch, search showing, their moves and Start practice');

  await page.click('.go button');
  assert.equal(await page.locator('.drill').count(), 2);
  assert.match(await page.locator('.versus.heads').innerText(), /Law does\s+You answer/);
  assert.match(await drill('1,1,1').innerText(), /Furious Rush[\s\S]*Guard it, grab with 1\+3[\s\S]*Change answer/);
  await hasNot(/Got it|Caught me/);
  await page.setViewportSize({ width: 375, height: 740 });
  const [left, right] = [await drill('1,1,1').locator('.theirs').boundingBox(), await drill('1,1,1').locator('.yours').boundingBox()];
  assert.ok(right.x > left.x + 60);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await page.setViewportSize({ width: 1280, height: 720 });
  ok('R229 the ticked moves only, what they do beside what you answer');

  await drill('1,1,1').locator('.move-name').click();
  assert.match(await page.locator('.sheet').innerText(), /Startup[\s\S]*On block[\s\S]*On hit[\s\S]*Damage/);
  await shut();
  assert.equal(await page.locator('.sheet').count(), 0);
  ok('R230 tapping their move shows all its data');

  const more = page.locator('#main > details');
  assert.equal(await more.count(), 1);
  assert.equal(await more.getAttribute('open'), null);
  assert.equal(await more.locator('> summary').innerText(), 'More');
  await more.locator('> summary').click();
  await has(/How to practice[\s\S]*Beating Law/);
  await has(/Frame data: Wavu Wiki/);
  await page.reload();
  await ready();
  await tick(page, '1,1,1');
  await page.click('.go button');
  assert.equal(await more.getAttribute('open'), null, 'More is shut again after a restart');
  ok('R231 everything else is under one More, shut until tapped');

  // Your own answer: written over by picking one, saved at once, with Undo.
  await practise('db+4');
  const low = drill('db+4');
  assert.match(await low.innerText(), /Crouch and hold back, then press \S+ as you stand up/);
  await low.locator('button:text-is("Change answer ›")').click();
  const options = page.locator('.sheet .option');
  assert.match(await options.first().innerText(), /Recommended/);
  const second = await options.nth(1).locator('.input').innerText();
  await options.nth(1).locator('input').click();
  assert.equal(await low.locator('.yours .input').innerText(), second);
  assert.match(await low.innerText(), /Your choice/);
  await page.reload();
  await ready();
  await practise('db+4');
  assert.match(await low.innerText(), /Your choice/);
  await editing('Matchup');
  await page.locator('.editmove[data-command="db+4"] .movehead').click();
  assert.equal(await openCard().getByLabel('Your answer').inputValue(), second);
  await page.click('#cancel');
  await practise('db+4');
  await low.locator('button:text-is("Change answer ›")').click();
  await page.locator('.sheet button:text-is("Use the app’s answer")').click();
  assert.doesNotMatch(await low.innerText(), /Your choice/);
  await low.locator('button:text-is("Change answer ›")').click();
  await page.locator('.sheet input[aria-label="Write my own"]').fill('wait and see');
  await page.locator('.sheet input[aria-label="Write my own"]').press('Enter');
  assert.match(await low.locator('.answer').innerText(), /wait and see/);
  await page.click('#note >> text=Undo');
  assert.doesNotMatch(await low.innerText(), /wait and see/);
  await low.locator('button:text-is("Change answer ›")').click();
  await page.locator('.sheet .option', { hasText: 'Low parry' }).locator('input').click();
  assert.match(await low.innerText(), /Low parry[\s\S]*Tap down-forward as the low comes/);
  await page.click('#note >> text=Undo');
  await low.locator('button:text-is("Change answer ›")').click();
  await page.locator('.sheet input[aria-label="Write my own"]').fill('f+4');
  await page.locator('.sheet input[aria-label="Write my own"]').press('Enter');
  await low.locator('button:text-is("Change answer ›")').click();
  assert.equal(await page.locator('.sheet .option', { hasText: 'You wrote this' }).locator('.facts').count(), 1, 'your own move shows its numbers');
  await page.locator('.sheet button:text-is("Use the app’s answer")').click();
  ok('R238 an answer is picked or written, saved at once with Undo, and can go back to the app’s');

  // Alternatives: a homing low at -37 can only be punished.
  await change();
  await tick(page, 'db+4');
  await page.click('.go button');
  const alt = (card) => card.locator('button.alt'), lines = (card) => card.locator('.line-try');
  const tapOn = (card, name) => card.getByRole('button', { name, exact: true }).click();
  const pressed = async (card, name) => card.getByRole('button', { name, exact: true }).getAttribute('aria-pressed');
  const sheet = page.locator('.sheet');
  assert.match(await page.locator('.intro').innerText(), /^Alternatives: /);
  assert.equal(await alt(low).innerText(), 'Alternatives ⌄');
  await alt(low).click();
  assert.equal(await sheet.count(), 0, 'it opens in the card');
  assert.deepEqual(await lines(low).locator('b').allInnerTexts(), ['Punish']);
  assert.match(await low.locator('.alts').innerText(), /Set Law to repeat db\+4[\s\S]*frame data says it works, not tested[\s\S]*Close/);
  await low.locator('button.shut').click();
  assert.equal(await lines(low).count(), 0);
  ok('R233 R251 a homing low at -37 offers the punish only, inside its card');

  await change();
  for (const c of ['db+4', 'df+1,2']) await tick(page, c);
  await page.click('.go button');
  const claw = drill('df+1,2');
  assert.equal(await page.locator('.banner').count(), 0);
  assert.match(await page.locator('header .legend').innerText(), /h high · m mid|m mid/);
  assert.equal(await page.locator('header .legend .mk').count(), 0);
  await alt(claw).click();
  assert.deepEqual(await lines(claw).locator('b').allInnerTexts(), ['Duck 2nd hit', 'Sidestep']);
  assert.equal(await pressed(claw, 'Duck 2nd hit: not known'), 'true');
  const y = async () => (await claw.boundingBox()).y;
  await claw.getByRole('button', { name: 'Duck 2nd hit: works' }).evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const was = await y();
  await tapOn(claw, 'Duck 2nd hit: works');
  await tapOn(claw, 'Sidestep: left');
  assert.ok(Math.abs(await y() - was) < 2, 'the card stays where it is');
  assert.ok(await page.locator('#note').isHidden(), 'no message for a result');
  assert.match(await claw.innerText(), /duck 2nd[\s\S]*you checked/i);
  assert.match((await claw.locator('.theirs .facts').innerText()).replace(/\s+/g, ' '), /^m h D L i1/);
  const legend = page.locator('header .legend');
  assert.match(await legend.innerText(), /Duckable[\s\S]*left[\s\S]*h high · m mid/);
  await tapOn(claw, 'Sidestep: right');
  assert.match((await claw.locator('.theirs .facts').innerText()).replace(/\s+/g, ' '), /^m h D B /);
  await tapOn(claw, 'Sidestep: left');
  assert.match((await claw.locator('.theirs .facts').innerText()).replace(/\s+/g, ' '), /^m h D R /);
  await claw.locator('.on-hit button:text-is("1st")').click();
  assert.equal(await pressed(claw, 'Sidestep: not known'), 'true', 'each hit keeps its own result');
  await claw.locator('.on-hit button:text-is("2nd")').click();
  assert.equal(await pressed(claw, 'Sidestep: right'), 'true');
  await tapOn(claw, 'Sidestep: does not work');
  assert.equal(await pressed(claw, 'Sidestep: right'), 'false');
  assert.equal(await claw.locator('.theirs .facts .mk.sidestep').count(), 0);
  await tapOn(claw, 'Duck 2nd hit: not known');
  assert.equal(await claw.locator('.theirs .facts .mk').count(), 0);
  assert.equal(await pressed(claw, 'Duck 2nd hit: not known'), 'true');
  assert.equal(await claw.locator('button.alt').count(), 0, 'open, the button makes way for Close');
  await claw.locator('button.shut').click();
  assert.equal(await alt(claw).innerText(), 'Alternatives ⌄', 'one line still unknown');
  await alt(claw).click();
  await tapOn(claw, 'Duck 2nd hit: works');
  await claw.locator('button.shut').click();
  assert.equal(await alt(claw).innerText(), 'Tested ✓ · Change results');
  await page.setViewportSize({ width: 320, height: 640 });
  await alt(claw).click();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await claw.locator('button.shut').click();
  await page.setViewportSize({ width: 1280, height: 720 });
  ok('R249 R252 R255 R256 R258 a tap saves at once without moving the card, ? takes it back, and Tested needs every line');
  await page.reload();
  await ready();
  await practise('df+1,2', 'db+4');
  assert.match(await claw.innerText(), /duck 2nd/i);
  assert.equal(await alt(claw).innerText(), 'Tested ✓ · Change results');

  // ---- move-format: one look for a move.
  const block = async (where) => (await where.innerText()).replace(/\s+/g, ' ').trim();
  const facts = await block(claw.locator('.theirs .facts'));
  assert.match(facts, /damage 10, 24/);
  assert.match(await claw.locator('.yours').innerText(), /Block 1st, duck 2nd/);
  assert.match(await block(low.locator('.yours .facts')), /i\d+\S* · block \S+ · hit \S+ · damage \d+/);
  const size = (sel) => page.locator(sel).first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  assert.equal(await size('.drill .theirs .input'), 18);
  assert.equal(await size('.drill .theirs .move-name'), 13);
  await alt(low).click();
  const offered = await low.locator('.punishers label').count();
  assert.ok(offered > 1, 'more than one punish to pick from');
  await low.locator('button:has-text("Show all")').click();
  const listed = await low.locator('.punishers label').count();
  assert.ok(listed > offered, 'every punish that fits can be listed');
  const damages = await low.locator('.punishers label').evaluateAll((all) => all.map((l) => [/launches/.test(l.innerText), +(/(\d+) damage/.exec(l.innerText) || [])[1]]));
  assert.deepEqual(damages, [...damages].sort((a, b) => b[0] - a[0] || b[1] - a[1]), 'launchers first, then most damage');
  await low.locator('button:text-is("Show fewer")').click();
  assert.equal(await low.locator('.punishers label').count(), offered);
  const first = await low.locator('.punishers .input').first().innerText();
  await tapOn(low, 'Punish: whiffs');
  assert.ok(!(await low.locator('.punishers .input').allInnerTexts()).includes(first), 'one that whiffs is off the list');
  assert.notEqual(await low.locator('.yours .input').innerText(), first);
  assert.match(await low.locator('.hidden-punish').innerText(), /whiffs here, hidden/);
  await low.locator('button:text-is("Change answer ›")').click();
  assert.ok(!(await page.locator('.sheet .option .input').allInnerTexts()).includes(first), 'nor is it offered in Change answer');
  await page.locator('.sheet .close').click();
  await tapOn(low, `Bring back ${first}`);
  assert.equal(await low.locator('.punishers .input').first().innerText(), first);
  const other = await low.locator('.punishers .input').nth(1).innerText();
  await low.locator('.punishers input').nth(1).check();
  await tapOn(low, 'Punish: works');
  assert.equal(await low.locator('.yours .input').innerText(), other, 'the punish you found to work is the answer');
  await tapOn(low, 'Punish: not known');
  assert.notEqual(await low.locator('.yours .input').innerText(), other);
  await low.locator('button.shut').click();
  ok('R254 R257 your punishes are listed to pick from, and the one that works is the answer');
  // A message lies over the top and pushes nothing; every icon on screen has its line in the legend.
  const top = async () => (await low.boundingBox()).y;
  await low.locator('button:text-is("Change answer ›")').click();
  await page.locator('.sheet .option input').nth(1).click();
  assert.equal(await page.locator('#note').evaluate((el) => getComputedStyle(el).position), 'fixed');
  const shown = await top();
  await page.locator('#note').evaluate((el) => { el.hidden = true; });
  assert.ok(Math.abs(await top() - shown) < 1, 'the card is where it was with no message');
  await page.locator('#note').evaluate((el) => { el.hidden = false; });
  await page.click('#note >> text=Undo');
  const explained = await page.evaluate(() => {
    const names = (at) => new Set([...document.querySelectorAll(at)].filter((e) => e.checkVisibility()).map((e) => [...e.classList].find((c) => ['duck', 'sidestep', 'interrupt'].includes(c)) + e.textContent));
    const legend = names('#legend .mk');
    return [...names('#main .mk')].every((n) => legend.has(n));
  });
  assert.ok(explained && await page.locator('#main .mk').count() > 0, 'no unexplained icon');
  ok('R250 R258 a message shifts nothing, and the legend explains every icon on screen');
  // A question outlives a tap on a result and a short message.
  await page.evaluate(() => ask('An update?', [['Later', () => {}]]));
  if (!(await low.locator('button.shut').count())) await alt(low).click();
  await tapOn(low, 'Punish: does not work');
  assert.match(await page.locator('#note').innerText(), /An update\?/, 'a result leaves the question up');
  await low.locator('button:text-is("Change answer ›")').click();
  await page.locator('.sheet .option input').nth(1).click();
  assert.match(await page.locator('#note').innerText(), /Saved\.\s*Undo/);
  await page.click('#note >> text=Undo');
  assert.match(await page.locator('#note').innerText(), /An update\?/, 'and it comes back after a short message');
  await page.click('#note >> text=Later');
  assert.ok(await page.locator('#note').isHidden());
  await tapOn(low, 'Punish: not known');
  ok('R262 a message waiting for you stays through a result and comes back after a short one');
  // The legend never gets shorter while you practise, so nothing under it moves.
  await page.setViewportSize({ width: 320, height: 640 });
  const tall = () => page.locator('#legend').evaluate((el) => el.offsetHeight);
  const short = await tall();
  await page.evaluate(() => { $('legend').append(h('span', { class: 'wide' }, 'x'.repeat(60))); holdHeight($('legend')); });
  const grown = await tall();
  assert.ok(grown > short);
  await page.evaluate(() => drawLegend());
  assert.equal(await tall(), grown);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.evaluate(() => drawLegend());
  assert.ok(await tall() < grown, 'another width starts again');
  ok('R265 the legend keeps its height while you practise');
  // Your own ✗ takes Wavu’s icon away in Practice. Moves names nobody, so it keeps it.
  const stepped = { level: 'm', notes: '* Whiffs vs SSR from start', tags: 'stp:SSR', tried: 'sidestep Jin 1=no;jab Jin 1=no' };
  assert.deepEqual(await page.evaluate((g) => [hitMarks({ ...g, me: 'Jin' }, 1).length, hitMarks({ ...g, me: 'Paul' }, 1).length, hitMarks(g, 1).length], stepped), [0, 1, 1]);
  ok('R267 R268 your ✗ hides Wavu’s icon for your character only');
  await tab('Moves');
  assert.equal(await block(move('df+1,2').locator('.facts')), facts, 'the same on Moves');
  await page.click('button.chip:has-text("Filter")');
  await page.selectOption('[aria-label="Sort by"]', 'damage');
  await page.click('.filters button:text-is("Done")');
  await page.locator('.move .what').first().click();
  await has(/Counter hit/);
  await page.click('button.chip:has-text("Filter")');
  await page.click('.filters button:text-is("Clear")');
  await practise('df+1,2');
  ok('R241 R242 R247 R248 a move reads the same everywhere, as the game’s letters, command bigger than name, sorting in Filter');
  await change();

  // Offence: four moves, and nothing to start.
  const type = (name) => page.click(`.kinds button:text-is("${name}")`);
  await type('Offence');
  assert.equal(await page.locator('.quad .card').count(), 4);
  await has(/Fast poke[\s\S]*Counter hit move[\s\S]*How to attack/);
  assert.equal(await page.locator('#main button, #main .move').count(), 0);
  await type('Defence');
  ok('R232 offence lists four suggested moves and How to attack, with nothing to start');

  // Sessions are gone, and what was saved is left alone.
  await hasNot(/session|Suggested\b/i);
  await editing();
  assert.deepEqual(await page.locator('.edittabs button').allInnerTexts(), ['Moves', 'Matchup', 'Characters', 'Rules']);
  await page.click('#cancel');
  const before_ = await save(), old = JSON.parse(before_.text);
  const sets = [{ name: 'Old one', me: 'Jin', them: 'Law', ids: ['s24'], answers: {} }];
  const Split = require('../../src/js/core/split.js'), pack = require('../../src/js/core/games.js').built.tekken8.moves;
  const data = Split.read(old, pack);
  data.sets = sets;
  await load('old.json', JSON.stringify(Split.write(data, pack)));
  await tab('Practice');
  await hasNot(/Old one/);
  assert.deepEqual(opened((await save()).text).sets.map((x) => x.name), ['Old one']);
  await load('back.json', before_.text);
  ok('R237 no sessions on screen or in Edit, and saved session data is kept');

  const look = async () => { await settings(); await open('Look'); };
  await look();
  for (const box of await page.locator('.look label').filter({ hasNotText: /How to practice|Beating|Combos/ }).locator('input[type=checkbox]').all()) await box.check();
  await page.reload();
  await page.locator('body[data-ready]').waitFor();
  await look();
  assert.ok(await page.locator('.look label', { hasText: 'Underline glossary words' }).locator('input').isChecked());
  await leave();
  warned = 0;
  ok('R65 your layout is saved with your data');
  const paint = () => page.evaluate(() => getComputedStyle(document.body).color);
  assert.equal(await paint(), 'rgb(255, 255, 255)');
  await look();
  await page.fill('[aria-label="Main text"]', '#ff0000');
  await page.locator('[aria-label="Main text"]').dispatchEvent('change');
  await page.reload();
  await page.locator('body[data-ready]').waitFor();
  assert.equal(await paint(), 'rgb(255, 0, 0)');
  const localWas = await page.evaluate(() => ({ ...localStorage }));
  await reset();
  assert.equal(await paint(), 'rgb(255, 255, 255)');
  // The rest of these tests go on from where they were.
  await page.evaluate((kept) => Object.assign(localStorage, kept), localWas);
  await page.reload();
  await ready();
  assert.equal(await paint(), 'rgb(255, 0, 0)');
  ok('R69 your own text colours, saved and reset');
  await look();
  await page.fill('[aria-label="Theme name"]', 'Red');
  await page.click('text=Save theme');
  await page.selectOption('[aria-label="Theme"]', '');
  assert.equal(await paint(), 'rgb(255, 255, 255)');
  await page.reload();
  await page.locator('body[data-ready]').waitFor();
  await look();
  await page.selectOption('[aria-label="Theme"]', 'Red');
  assert.equal(await paint(), 'rgb(255, 0, 0)');
  await page.click('text=Delete theme');
  assert.deepEqual(await page.locator('[aria-label="Theme"] option').allInnerTexts(), ['Default', 'Not saved yet']);
  await leave();
  warned = 0;
  ok('R70 save, pick and delete a theme');
  assert.ok(await rows() > 140);
  assert.equal(await page.locator('#menu').isVisible(), false);
  ok('two tabs, Practice first, file buttons tucked away');
  assert.equal(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(14, 20, 33)');
  ok('R20 dark with the system set to light');

  await page.setViewportSize({ width: 375, height: 700 });
  const box = (sel) => page.locator(sel).boundingBox();
  const [theirs, yours] = [await box('[aria-label="Opponent"]'), await box('[aria-label="Your character"]')];
  assert.ok(theirs.y === yours.y && theirs.x < yours.x && theirs.width >= 100);
  const lefts = await page.locator('.list .what-theirs').evaluateAll((els) => new Set(els.map((e) => e.getBoundingClientRect().x)).size);
  assert.equal(lefts, 1);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.fill('input[type=search]', 'furious');
  assert.equal(await rows(), 1);
  await page.fill('input[type=search]', '');
  ok('R23 search, showing from the start');

  const edits = () => page.locator('#main button', { hasText: /^(Edit|Delete|Add)(?! tip)/ }).count();
  assert.equal(await edits(), 0);
  await editing();
  assert.equal(await page.locator('#more').isVisible(), false);
  await page.click('text=+ Add move');
  await openCard().locator('[aria-label="Name"]').fill('<img src=x onerror=alert(1)>');
  await pickMove(openCard(), 'Command', 'd+4');
  await openCard().getByLabel('Your answer').fill('low parry | block\npunish with ws4');
  await done();
  await page.reload();
  await page.locator('body[data-ready]').waitFor();
  const answerTo = (c) => drill(c).locator('.answer').innerText();
  await practise('d+4');
  assert.match(await answerTo('d+4'), /low parry, punish with ws4/);
  assert.match(await drill('d+4').innerText(), /<img src=x onerror=alert\(1\)>/);
  assert.equal(await page.locator('#main img').count(), 0);
  assert.equal(warned, 1);
  ok('R6 R8 one Edit adds a move; it survives a reload, markup stays text, leaving unsaved warns');

  const mineNow = async () => opened((await save()).text);
  const kept = (await mineNow()).moves.length;
  await editing('Matchup');
  await (await match('Furious Rush')).locator('button:text-is("Delete my answer and notes")').click();
  await page.click('#cancel');
  assert.equal((await mineNow()).moves.length, kept);
  await editing('Matchup');
  await (await match('<img src=x')).locator('button:text-is("Delete my answer and notes")').click();
  await onTab('Moves');
  await page.locator('.editmove [aria-label="Name"]').first().fill('Renamed');
  await onTab('Matchup');
  await done();
  assert.doesNotMatch(JSON.stringify(await mineNow()), /low parry/);
  assert.match(JSON.stringify(await mineNow()), /Renamed/);
  await page.click('#note >> text=Undo');
  assert.match(JSON.stringify(await mineNow()), /low parry/);
  assert.doesNotMatch(JSON.stringify(await mineNow()), /Renamed/);
  ok('Cancel drops edits; one Done keeps both tabs’ edits, and can be undone');

  // A move only the game data knows: add your own response, and practise it.
  await tab('Practice');
  await editing('Matchup');
  await page.locator('.editmove[data-command="df+1"] .movehead').click();
  await openCard().getByLabel('Your answer').fill('sidestep left');
  await done();
  await practise('df+1');
  assert.match(await answerTo('df+1'), /sidestep left/);
  ok('game data moves can be ticked and annotated');

  await editing('Matchup');
  await page.fill('[aria-label="New group name"]', 'Lab this');
  await page.click('text=+ Add group');
  await done();
  await editing('Matchup');
  assert.equal(await page.locator('[aria-label="Show"] option', { hasText: 'Lab this' }).count(), 1);
  await page.click('#cancel');
  ok('R39 your own group');

  // The data as it stands, put back when these checks are done.
  const keep = await save();
  // Your own content: nothing until you type it, then it shows under More, and can be undone.
  const openMore = async () => { await practise('1,1,1'); await open('More'); };
  await openMore();
  await hasNot(/Their key moves|Move by move|Tips\n/);
  await editing('Matchup');
  await open('Matchup tips');
  await page.click('text=+ Add to tips against law');
  await page.locator('[aria-label="Tips against Law"]').last().fill('Wait him out <b>here</b>');
  await done();
  await openMore();
  await has(/Tips\n[\s\S]*Wait him out <b>here<\/b>/);
  assert.equal(await page.locator('#main b', { hasText: /^here$/ }).count(), 0);
  await editing('Matchup');
  await page.locator('.editmove[data-command="df+2"] .movehead').click();
  await openCard().getByLabel('How to beat this move').fill('Step it');
  await onTab('Moves');
  await (await command('df+2')).getByLabel('Key move').check();
  await done();
  await openMore();
  await has(/Their key moves[\s\S]*df\+2[\s\S]*Move by move[\s\S]*Step it/);
  ok('R104 to R106 key star, advice and tips, typed by you');

  // Your combo, saved on your move, shows in Moves and under an answer that uses it.
  await tab('Moves');
  await hasNot(/Combos\n|Your picks/);
  await pick('Character', 'Jin');
  await page.fill('[aria-label="Search Jin’s moves"]', 'ws2');
  await editing();
  await (await command('ws2')).getByLabel('Combo from this move').fill('df+1, 1+2');
  await done();
  await page.fill('[aria-label="Search Jin’s moves"]', '');
  await open('Combos');
  await has(/Combos[\s\S]*ws2[\s\S]*df\+1, 1\+2/);
  await pick('Character', 'Law');
  await practise('db+4');
  assert.match(await drill('db+4').innerText(), /ws2[\s\S]*Your combo: df\+1, 1\+2/);
  ok('R103 your combo shows in Moves and under the answer');

  const typed = await save();
  assert.match(typed.text, /Wait him out[\s\S]*/);
  await reset();
  await openMore();
  await hasNot(/Wait him out|Step it/);
  await load('typed.json', typed.text);
  await openMore();
  await has(/Wait him out/);
  await editing('Matchup');
  await open('Matchup tips');
  await page.locator('.noterow').filter({ has: page.locator('[aria-label="Tips against Law"]') }).last().locator('button').click();
  await done();
  await page.click('#note >> text=Undo');
  await openMore();
  await has(/Wait him out/);
  ok('R107 what you type is in the backup, and can be undone');

  // A backup made by the old app: its ticks are kept, though no longer shown.
  await load('old.json', fs.readFileSync(__dirname + '/../fixtures/old-backup.json', 'utf8'));
  await tab('Practice');
  assert.equal(await page.locator('.choose input:checked').count(), 0);
  const moved = await mineNow();
  assert.ok(moved.focus.includes('f:Claudio:Jin:4,STB.2'));
  assert.match(JSON.stringify(moved), /hop, then jab/);
  assert.match(JSON.stringify(moved), /My own note/);
  await load('keep.json', keep.text);
  ok('R101 an old backup loads with its ticks and notes matched');

  // Saving a move keeps what you stored, even where the game data no longer offers it.
  const held = { beatenBy: { sidestep: [{ side: 'left', hits: [5] }], interrupt: [{ frames: 8, hits: [5] }] }, after_Jin: 'zz+9', punish_Jin: 'zz+8' };
  const odd = opened(keep.text);
  odd.frames = { ...odd.frames, Law: { ...(odd.frames || {}).Law, '1,1,1': held } };
  odd.cleared = 1; // Marks set since results began to name your character, which are kept.
  await load('odd.json', JSON.stringify(odd));
  const stored = async () => (await mineNow()).frames.Law['1,1,1'];
  await editing('Matchup');
  await (await match('Furious Rush')).getByLabel('Your answer').fill('hold');
  await done();
  assert.deepEqual(await stored(), held);
  await editing('Moves');
  await (await command('1,1,1')).locator('summary', { hasText: 'Marks and notes' }).click();
  await done();
  assert.deepEqual(await stored(), held);
  await load('keep.json', keep.text);
  ok('R101 saving a move keeps a follow-up, pick or hit number the data does not offer');

  // All that Wavu records about a move, and the list sorted and filtered by it.
  await tab('Moves');
  await pick('Character', 'Paul');
  await page.click('button.chip:has-text("Filter")');
  await page.selectOption('[aria-label="Range"]', '2');
  await page.selectOption('[aria-label="Sort by"]', 'reach');
  assert.ok(await rows() > 0);
  await page.locator('.move .what').first().click();
  await has(/Range\n[\d.∞]+/);
  await page.locator('.move .what').first().click();
  await page.click('.filters >> text=Clear');
  await pick('Character', 'Law');
  await tab('Practice');
  ok('R109 reach shows, filters and sorts');

  await settings();
  await page.fill('[aria-label="React from frames"]', '10');
  await page.fill('[aria-label="Reaction guide"]', 'My own guide');
  await leave();
  await openMore();
  await has(/How to practice[\s\S]*My own guide/);
  await change();
  ok('R50 and R51 reaction line and guide');

  await editing('Matchup');
  await (await match('Furious Rush')).locator('summary', { hasText: 'Suggested moves' }).click();
  await openCard().getByLabel('Your answer').fill('');
  await pickMove(openCard(), 'Choose a move', 'Sidestep left');
  await pickMove(openCard(), '+ Then', '1');
  assert.match(await openCard().getByLabel('Your answer').inputValue(), /Sidestep left then 1$/);
  await done();
  await practise('1,1,1');
  assert.match(await answerTo('1,1,1'), /Sidestep left then 1/);
  ok('R53 to R55 responses built from moves');

  // Key moves are the ones you star.
  await tab('Moves');
  await editing('Moves');
  await (await command('1,1,1')).getByLabel('Key move').check();
  await done();
  await has(/★/);
  await openMore();
  await page.locator('a.word >> visible=true').first().click();
  await has(/Glossary[\s\S]*Back to where you were/);
  ok('R56 to R58 glossary links and key moves');


  await tab('Moves');
  assert.equal(await page.locator('header select[aria-label="Opponent"]').count(), 0);
  await has(/Furious Rush/);
  await hasNot(/Block, throw/);
  const faceOf = () => move('Furious Rush').innerText();
  assert.match(await faceOf(), /^\d+\.\s*Furious Rush/);
  assert.match(await faceOf(), /Heat engager[\s\S]*1,1,1[\s\S]*i10 · block -12 · hit \S+ · damage \d+, \d+, \d+/);
  assert.match(await page.locator('button.section').allInnerTexts().then((t) => t.join('\n')), /Heat and Rage[\s\S]*Standing[\s\S]*ws[\s\S]*Dragon Sign Stance[\s\S]*Throws/);
  await page.click('button.section:has-text("Dragon Sign")');
  await has(/Dragon Knuckle/);
  await page.click('button.chip:has-text("Filter")');
  await page.selectOption('[aria-label="Sort by"]', 'block');
  await page.click('.filters button:text-is("Done")');
  assert.equal(await page.locator('button.section').count(), 0);
  assert.match(await page.locator('.move').first().innerText(), /-[2-9]\d/);
  await page.click('button.chip:has-text("Filter")');
  await page.click('.filters button:text-is("Reverse order")');
  assert.match(await page.locator('.move .facts').first().innerText(), /block \+/);
  await page.selectOption('[aria-label="Sort by"]', 'learn');
  await has(/Quick safe pokes first/);
  await page.selectOption('[aria-label="Sort by"]', 'number');
  await page.selectOption('[aria-label="Property"]', 'he');
  await page.selectOption('[aria-label="On block"]', 'punish');
  assert.ok(await rows() >= 2 && await rows() < 6);
  assert.equal(await page.locator('.move:not(.bad)').count(), 0);
  await page.click('.filters >> text=Clear');
  await page.fill('[aria-label="Search Law’s moves"]', 'homing');
  assert.ok(await rows() >= 8);
  await page.fill('[aria-label="Search Law’s moves"]', '');
  await move('Furious Rush').locator('.what').click();
  await has(/You can punish it \(-12\)/);
  await hasNot(/Practise this|In practice/);
  await move('Furious Rush').locator('.what').click();
  await pick('Character', 'Jin');
  assert.ok(await rows() > 60);
  await pick('Character', 'Law');
  ok('Moves: one character’s own moves, sorted by frames');

  await tab('Practice');
  await pick('Opponent', 'King');
  assert.equal(await page.locator('header select[aria-label="Opponent"]').inputValue(), 'King');
  assert.ok(await rows() > 100);
  await pick('Opponent', 'Law');
  await has(/1,1,1/);
  ok('choosing the characters changes what is shown');

  await editing();
  await open('Add from notes');
  await page.fill('[aria-label="Paste notes"]', fs.readFileSync(__dirname + '/../fixtures/pasted.txt', 'utf8'));
  await page.click('text=Read notes');
  await has(/No move list heading|Heading text|No input found/);
  await onTab('Moves');
  await open('Add frame data');
  await page.fill('[aria-label="Paste a table"]', 'Move | Input | Startup\nZzjab | 1 | i10');
  await page.click('text=Add table');
  await done();
  await tab('Moves');
  await has(/Zzjab[\s\S]*i10/);
  ok('R13 R22 notes and table paste');

  // The whole round trip: save, reset, load.
  const unreset = await save();
  await reset();
  await tab('Moves');
  await hasNot(/Zzjab/);
  await load('before.json', unreset.text);
  await has(/Zzjab/);
  const mine = await save();
  assert.match(mine.name, /^fgc-lab-jin-vs-law-\d{4}-\d\d-\d\d\.json$/);
  assert.match(await page.locator('#status').textContent(), /Backed up to fgc-lab-jin-vs-law/);
  await reset();
  await hasNot(/Zzjab/);
  const defaults = await save();
  const { game: backupOf } = JSON.parse(defaults.text), backed = opened(defaults.text);
  assert.equal(backupOf, 'tekken8');
  // Storing moves a few records about, so they are compared in the order of their IDs.
  const byId = (d) => ({ ...d, moves: [...d.moves].sort((a, b) => a.id.localeCompare(b.id)) });
  assert.deepEqual(byId(backed), byId(JSON.parse(await page.evaluate(() => JSON.stringify(window.Sample)))));
  await tab('Moves');
  await load('mine.json', mine.text);
  await has(/Zzjab/);
  await page.click('#note >> text=Undo');
  await hasNot(/Zzjab/);
  await load('mine.json', mine.text);
  await has(/Zzjab/);
  await load('bad.json', 'not data');
  await page.locator('#note', { hasText: 'not an FGC Lab backup' }).waitFor();
  await has(/Zzjab/);
  ok('save, reset, load and undo');

  const speed = await page.evaluate(() => {
    const moves = Array.from({ length: 2000 }, (_, i) => window.Model.move({ name: 'move ' + i, input: 'df+1' }));
    const t = performance.now(); window.Model.search(moves, 'move 1999'); return performance.now() - t;
  });
  assert.ok(speed < 100, speed + ' ms');
  ok('search over 2,000 moves: ' + speed.toFixed(1) + ' ms');

  await page.setViewportSize({ width: 1200, height: 800 });
  await tab('Practice');
  const side = async (sel) => page.locator('.list .move').first().locator(sel).boundingBox();
  const [named, input] = [await side('.what-theirs'), await side('.input')];
  assert.ok(input.x > named.x + named.width - 4 && input.y < named.y + named.height);
  ok('wide screens: one line per move');
  for (const width of [320, 375, 430]) {
    await page.setViewportSize({ width, height: 700 });
    for (const name of ['Moves', 'Practice']) {
      await tab(name);
      await menu();
      const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
      assert.ok(await fits(), `${name} scrolls sideways at ${width}`);
      await page.click('#edit');
      assert.ok(await fits(), `editing ${name} scrolls sideways at ${width}`);
      await page.click('#cancel');
    }
  }
  ok('phone widths: nothing scrolls sideways');

  // ---- games and packs
  await page.setViewportSize({ width: 375, height: 700 });
  await reset();
  await tab('Practice');
  const screen = async () => (await page.locator('#controls').innerText()) + '\n' + (await main.innerText());
  assert.deepEqual(await page.locator('#game option').allInnerTexts(), ['Tekken 8', 'Street Fighter 6']);
  await shownGame('tekken8');
  await pick('Game', 'sf6');
  await has(/SuperCombo Wiki \(wiki\.supercombo\.gg\), CC BY-SA 4\.0[\s\S]*unconfirmed[\s\S]*not affiliated with Capcom/);
  assert.equal(await page.locator('header select[aria-label="Opponent"]').inputValue(), 'Ken');
  assert.equal(await page.locator('header select[aria-label="Your character"]').inputValue(), 'Ryu');
  const tekkenish = /side ?step|side ?walk|Jin\b|Heat engager|Wavu|Tekken|while standing|Observe = |WS2/i;
  assert.doesNotMatch(await screen(), tekkenish);
  await practise('2HK');
  const sweep = () => drill('2HK');
  // The answers you hold for the game on screen, read without leaving it.
  const data_ = () => page.evaluate(() => localStorage.getItem('matchup-data:' + document.getElementById('game').value) || '');
  assert.match(await sweep().locator('.yours').innerText(), /\b\d*(LP|MP|HP|LK|MK|HK)\b/);
  await sweep().locator('button:text-is("Change answer ›")').click();
  assert.match(await page.locator('.sheet').innerText(), /on block, yours starts in \d+/);
  assert.doesNotMatch(await screen(), tekkenish);
  await shut();
  assert.match(await sweep().innerText(), /Crouch and hold back, then press/);
  ok('R117 R120 R123 Street Fighter shows a punish with a reason, and no sidestep');

  await tab('Moves');
  await has(/Normals[\s\S]*Specials/);
  await page.click('button.chip:has-text("Filter")');
  assert.equal(await page.locator('[aria-label^="Sidestep"]').count(), 0);
  await page.selectOption('[aria-label="Property"]', 'driveimpact');
  assert.equal(await rows(), 1);
  await page.click('.filters >> text=Clear');
  await move('Standing Heavy Punch').locator('.what').click();
  await has(/Punish counter[\s\S]*Drive damage on block/);
  assert.equal(await move('Standing Heavy Punch').locator('[aria-label^="Sidestep"]').count(), 0);
  assert.doesNotMatch(await screen(), tekkenish);
  await move('Standing Heavy Punch').locator('.what').click();
  await tab('Practice');

  // A note in one game never shows in the other.
  await editing();
  await page.locator('.editmove[data-command="2HK"] .movehead').click();
  await openCard().getByLabel('Your answer').fill('zz sweep answer');
  await done();
  assert.ok(await page.locator('#note button').isVisible());
  await pick('Game', 'tekken8');
  // The Street Fighter Undo can't be used on Tekken's data.
  assert.equal(await page.locator('#note button').count(), 0);
  assert.doesNotMatch(await data_(), /zz sweep answer/);
  await has(/Furious Rush/);
  await pick('Game', 'sf6');
  assert.match(await data_(), /zz sweep answer/);
  await page.reload();
  await page.locator('body[data-ready]').waitFor();
  await shownGame('sf6');
  assert.match(await data_(), /zz sweep answer/);
  ok('R112 R113 games are picked at the top and keep their own notes');

  // Another game's backup switches to it, and Undo goes back.
  const sfBackup = await save();
  assert.match(sfBackup.name, /^fgc-lab-sf6-ryu-vs-ken-\d{4}-\d\d-\d\d\.json$/);
  await reset();
  assert.doesNotMatch(await data_(), /zz sweep answer/);
  await pick('Game', 'tekken8');
  await load('sf.json', sfBackup.text);
  await shownGame('sf6');
  assert.match(await data_(), /zz sweep answer/);
  await page.click('#note >> text=Undo');
  await shownGame('tekken8');
  await pick('Game', 'sf6');
  assert.doesNotMatch(await data_(), /zz sweep answer/);
  await load('sf.json', sfBackup.text);
  assert.match(await data_(), /zz sweep answer/);
  ok('R114 R115 a backup opens its own game, with Undo');

  // A pack, with notes: added and picked; loaded again it asks first.
  const share = async () => {
    await menu('#save');
    const [d] = await Promise.all([page.waitForEvent('download'), page.click('#save-plain')]);
    return { name: d.suggestedFilename(), text: fs.readFileSync(await d.path(), 'utf8') };
  };
  const plain_ = await share();
  assert.equal(plain_.name, 'fgc-lab-pack-sf6-copy.json');
  assert.equal(JSON.parse(plain_.text).data, undefined);
  // A pack that carries notes still loads.
  const { game: from, ...sfData } = JSON.parse(sfBackup.text);
  const packed = { text: JSON.stringify({ ...JSON.parse(plain_.text), data: sfData }) };
  await load('pack.json', packed.text);
  await shownGame('sf6-copy');
  assert.match(await data_(), /zz sweep answer/);
  await load('pack.json', packed.text);
  await page.locator('#note', { hasText: 'Update it?' }).waitFor();
  await page.click('#note button:text-is("Update")');
  await page.locator('#note', { hasText: 'Replace your notes' }).waitFor();
  await page.click('#note button:text-is("Keep mine")');
  assert.match(await data_(), /zz sweep answer/);
  await page.click('#note >> text=Undo');
  await shownGame('sf6-copy');
  await load('pre.json', JSON.stringify({ ...JSON.parse(packed.text), id: 'tekken8' }));
  await page.locator('#note', { hasText: 'can’t replace Tekken 8' }).waitFor();
  await load('broken.json', '{"pack":1,"id":"x","characters":[{}]}');
  await page.locator('#note', { hasText: 'damaged' }).waitFor();
  const before = await page.locator('#game option').allInnerTexts();
  // Markup in a pack is only ever text.
  await load('odd.json', JSON.stringify({ pack: 1, id: 'odd', name: '<img src=x onerror=alert(1)>', characters: [{ name: '<b>A</b>', moves: [{ input: '<img src=y>', name: '<script>alert(2)</script>', level: 'm' }] }] }));
  await shownGame('odd');
  assert.equal(await page.locator('#main img, #main script, #controls img, header b b').count(), 0);
  await has(/<img src=y>/);
  assert.equal((await page.locator('#game option').count()), before.length + 1);
  await page.click('#note >> text=Undo');
  await page.waitForFunction((n) => document.querySelectorAll('#game option').length === n, before.length);
  ok('R115 R116 packs save and load; a bad one changes nothing');
  await pick('Game', 'sf6');
  await reset();
  await pick('Game', 'tekken8');

  // review F6: the app's own backup of a pack it accepted loads again.
  {
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.locator('body[data-ready]').waitFor();
    // Many small moves, so that indenting adds the most. They belong to a character who is not on screen.
    const many = Array.from({ length: 58000 }, (_, i) => ({ input: String(i), notes: 'x'.repeat(40) }));
    const big = JSON.stringify({ pack: 1, id: 'big', name: 'Big', characters: [{ name: 'A', moves: [] }, { name: 'B', moves: [] }, { name: 'C', moves: many }] });
    assert.ok(big.length > 3.8e6 && big.length < 4e6, String(big.length));
    await load('big.json', big);
    await page.locator('#note', { hasText: 'Loaded the pack big.json' }).waitFor();
    await shownGame('big');
    const backup = await save();
    assert.ok(backup.text.length > 4e6, `${big.length} ${backup.text.length}`);
    await load('big-backup.json', backup.text);
    await page.locator('#note', { hasText: 'Loaded big-backup.json' }).waitFor();
    await load('huge.json', JSON.stringify({ ...JSON.parse(big), id: 'huge', owner: 'y'.repeat(9e6) }));
    await page.locator('#note', { hasText: 'too large' }).waitFor();
    ok('review F6 a large pack’s backup loads again');

    // R127: the big game is removed at once, with Undo and its backup offered. No pop-up.
    const stored = () => page.evaluate(() => new Promise((done) => {
      const open = indexedDB.open('matchup');
      open.onsuccess = () => { const all = open.result.transaction('packs').objectStore('packs').getAll(); all.onsuccess = () => { done(all.result.map((x) => x.id)); open.result.close(); }; };
    }));
    assert.ok((await stored()).includes('big'));
    // The pack is in the database, not beside your notes.
    assert.ok(await page.evaluate(() => Object.keys(localStorage).every((k) => !k.startsWith('matchup-pack:'))));
    await menu('#remove-game');
    await page.locator('#note', { hasText: 'Removed Big' }).waitFor();
    await shownGame('tekken8');
    assert.ok(!(await stored()).includes('big'));
    assert.equal(await page.evaluate(() => localStorage.getItem('matchup-data:big')), null);
    assert.ok(!(await page.locator('#game option').allInnerTexts()).includes('Big'));
    assert.equal(await page.locator('#note button[aria-label="Close"]').count(), 1, 'R263 Removed can be closed');
    const [gone] = await Promise.all([page.waitForEvent('download'), page.click('#note button:text-is("Download its backup")')]);
    assert.equal(JSON.parse(fs.readFileSync(await gone.path(), 'utf8')).pack.id, 'big');
    await page.click('#note button:text-is("Undo")');
    await page.waitForFunction(() => document.getElementById('game').value === 'big');
    assert.ok((await stored()).includes('big'));
    await menu('#remove-game');
    await page.locator('#note', { hasText: 'Removed Big' }).waitFor();
    for (const id of ['tekken8', 'sf6']) {
      await pick('Game', id);
      assert.ok(await page.locator('#remove-game').evaluate((el) => el.hidden), id);
    }
    ok('R127 a loaded game is removed with Undo; the games that come with the app are not');

    // Packs saved by the last version move to the database.
    await page.evaluate(() => localStorage.setItem('matchup-pack:old', JSON.stringify({ pack: 1, id: 'old', name: 'Old one', characters: [{ name: 'A', moves: [{ input: '1' }] }] })));
    await page.reload();
    await ready();
    assert.ok((await stored()).includes('old'));
    assert.equal(await page.evaluate(() => localStorage.getItem('matchup-pack:old')), null);
    assert.ok((await page.locator('#game option').allInnerTexts()).includes('Old one'));
    await page.reload();
    await ready();
    assert.ok((await page.locator('#game option').allInnerTexts()).includes('Old one'));
    ok('step 4 packs in local storage move to the database with nothing lost');
  }

  // ---- step 4: a game built from nothing on a phone, and advice rules
  {
    const phone = await browser.newContext({ offline: true, viewport: { width: 375, height: 740 }, acceptDownloads: true });
    const p = await phone.newPage();
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    p.on('dialog', (d) => { if (d.type() !== 'beforeunload') errors.push('pop-up: ' + d.message()); d.accept(); });
    await p.goto('file://' + path.resolve(__dirname, '../../src/index.html'));
    await p.locator('body[data-ready]').waitFor();
    const fits = async () => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth) <= 375);
    const open = async (id) => { await p.click('#more'); await p.click(id); };
    const press = (name, within = '#main') => p.click(`${within} button:text-is("${name}")`);
    const fill = (label, v) => p.fill(`#main [aria-label="${label}"]`, v);
    const noted = (text) => p.locator('#note', { hasText: text }).waitFor();
    const text = () => p.locator('#main').innerText();

    const editor = async (name) => { if (await p.locator('#done').isHidden()) await open('#edit'); if (name) await p.click(`.edittabs button:text-is("${name}")`); };
    const done = () => p.click('#done');
    const card = () => p.locator('.editmove.editing');
    await open('#new');
    await fill('Name', 'Brawl');
    await press('Create');
    await noted('Made Brawl');
    for (const who of ['Ann', 'Bo']) {
      await fill('New character name', who);
      await press('Add character');
      await noted(`Added ${who}`);
    }
    await editor('Moves');
    const addMove = async (who, values) => {
      await p.selectOption('#main [aria-label="Character"]', who);
      await press('+ Add move');
      for (const [label, v] of Object.entries(values)) {
        await card().locator(`[aria-label="${label}"]`).fill(v);
        if (label === 'Command') await card().locator('[aria-label="Command"]').press('Tab');
      }
      await fits();
    };
    await addMove('Ann', { Command: '1', Name: 'Jab', 'Hit level': 'high', Startup: '8', 'On block': '+1', Damage: '5' });
    await addMove('Ann', { Command: 'f+2', Name: 'Hook', 'Hit level': 'mid', Startup: '12', 'On block': '-3', Damage: '20' });
    await addMove('Bo', { Command: 'd+4', Name: 'Sweep', 'Hit level': 'low', Startup: '30', 'On block': '-14', Damage: '15' });
    await addMove('Bo', { Command: '2', Name: 'Shove', 'Hit level': 'mid' });
    // A field of your own.
    await card().locator('summary', { hasText: 'Marks and notes' }).click();
    await fill('New field name', 'Range');
    await press('Add field');
    await noted('Added the field Range');
    await fill('Range', 'long');
    await done();
    await noted('Saved');
    await p.selectOption('header [aria-label="Your character"]', 'Ann');
    await p.selectOption('header [aria-label="Opponent"]', 'Bo');
    // The card for one move, practising both of theirs.
    const rowOf = (input) => drill(input, p);
    const practising = async () => {
      await p.click('nav >> button:text-is("Practice")');
      for (const c of ['d+4', '2']) await tick(p, c);
      await p.click('.go button');
    };
    await practising();
    assert.match(await rowOf('d+4').locator('.yours').innerText(), /f\+2/);
    // A move with no frame data gets no punish.
    assert.doesNotMatch(await rowOf('2').locator('.yours').innerText(), /f\+2|press 1\b/);
    await fits();
    ok('R118 R121 a small game is built on a phone screen and practised');

    // Game rules change the advice.
    await rowOf('d+4').locator('button:text-is("Change answer ›")').click();
    assert.match(await p.locator('.sheet').innerText(), /-14 on block, yours starts in 12/);
    await p.click('.sheet .close');
    await editor('Rules');
    await p.locator('#main .level-row').nth(2).locator('[aria-label="How it is blocked"]').selectOption('stand');
    await done();
    await noted('Saved');
    await practising();
    assert.match(await rowOf('d+4').innerText(), /Stand and hold back/);
    ok('R119 changing how a level is blocked changes the advice');

    // A rule made only by picking moves.
    await open('#settings');
    await press('+ New rule');
    await fill('Rule name', 'Jab the shove');
    await p.selectOption('#main [aria-label="Their move"]', 'moves');
    await p.check('#main label:has-text("2 Shove")');
    await p.selectOption('#main [aria-label="What to suggest"]', 'moves');
    await p.selectOption('#main [aria-label="Your character"]', 'Ann');
    await p.check('#main label:has-text("1 Jab")');
    await fits();
    await press('Save rule');
    await noted('Rule saved');
    // And one using conditions.
    await press('+ New rule');
    await fill('Rule name', 'Wait for slow ones');
    await p.selectOption('#main [aria-label="What"]', 'reactable');
    await fill('What to do', 'Watch and duck');
    await press('Save rule');
    await noted('Rule saved');
    await fits();
    await press('Done', '#controls');
    await practising();
    assert.match(await rowOf('2').locator('.yours').innerText(), /\b1\b[\s\S]*Your rule: Jab the shove/);
    assert.match(await rowOf('d+4').locator('.yours').innerText(), /Watch and duck[\s\S]*Your rule: Wait for slow ones/);
    // Your own answer comes first.
    await editor('Matchup');
    await p.locator('.editmove[data-command="2"] .movehead').click();
    await card().locator('[aria-label="Your answer"]').fill('just block');
    await done();
    await practising();
    assert.match(await rowOf('2').locator('.answer').innerText(), /just block/);
    ok('R124 R126 rules by picked moves and by conditions, named, under your own answer');

    // Off for one move changes only that move.
    const rulesOfMove = async (label) => {
      await editor('Matchup');
      await p.locator('.editmove[data-command="d+4"] .movehead').click();
      await card().locator(`button[aria-label^="${label}: Wait for slow ones"]`).click();
      await done();
    };
    await rulesOfMove('Off for this move');
    await practising();
    assert.doesNotMatch(await rowOf('d+4').locator('.yours').innerText(), /Watch and duck/);
    await rulesOfMove('Turn on');
    await practising();
    assert.match(await rowOf('d+4').locator('.yours').innerText(), /Watch and duck/);
    // Off for the whole game, and on again.
    await open('#settings');
    const rule = (name) => p.locator(`#main .card.rule:has(b:text-is("${name}"))`);
    await rule('Wait for slow ones').locator('label:text-is("On") input').uncheck();
    await noted('Rule off');
    await press('Done', '#controls');
    await practising();
    assert.doesNotMatch(await rowOf('d+4').locator('.yours').innerText(), /Watch and duck/);
    // Ready-made: listed, switched off for one matchup, edited and copied.
    await open('#settings');
    await rule('Punish when minus').locator('label:has-text("On for Ann against Bo") input').uncheck();
    await press('Done', '#controls');
    await practising();
    assert.doesNotMatch(await rowOf('d+4').locator('.yours').innerText(), /f\+2/);
    await open('#settings');
    await rule('Punish when minus').locator('label:has-text("On for Ann against Bo") input').check();
    await rule('Break the throw').locator('button:text-is("Copy")').click();
    await press('Save rule');
    await noted('Rule saved');
    await rule('How to block').locator('button:text-is("Edit")').click();
    await fill('What to do', 'Hold back');
    await press('Save rule');
    await noted('Rule saved');
    assert.ok(!(await rule('How to block').first().locator('label:text-is("On") input').isChecked()) || await rule('How to block').count() === 2);
    await fits();
    await press('Done', '#controls');
    await practising();
    assert.match(await rowOf('d+4').locator('.yours').innerText(), /f\+2/);
    ok('R125 R126 ready rules are listed, switched off and on, copied and edited');

    // Renaming carries your answer; removing can be undone; it all survives a reload.
    await editor('Characters');
    await fill('Name of Bo', 'Bob');
    await p.click('#main .row:has([aria-label="Name of Bo"]) button:text-is("Rename")');
    await noted('Renamed to Bob');
    await done();
    await noted('Saved');
    await editor('Characters');
    await p.click('#main [aria-label="Remove Bob"]');
    await noted('Removed Bob');
    await p.click('#cancel');
    await editor('Characters');
    await p.locator('#main [aria-label="Name of Bob"]').waitFor();
    await p.click('#cancel');
    await p.reload();
    await p.locator('body[data-ready]').waitFor();
    await practising();
    assert.match(await rowOf('2').locator('.answer').innerText(), /just block/);
    // The pack carries the rules, with or without notes.
    await p.click('#more');
    await p.click('#save');
    const [d] = await Promise.all([p.waitForEvent('download'), p.click('#save-plain')]);
    const out = JSON.parse(fs.readFileSync(await d.path(), 'utf8'));
    assert.ok(out.advice.some((r) => r.name === 'Jab the shove') && out.fields.includes('Range') && !out.data);
    ok('R116 R118 R124 renaming, Undo, reload and the saved pack keep it all');

    // A preloaded game: a rule of your own, and a copy to change.
    await p.selectOption('#game', 'sf6');
    await open('#settings');
    assert.ok(await p.locator('#main .card.rule').count() === 7);
    await fits();
    await press('Done', '#controls');
    await editor('Characters');
    await press('Make a copy');
    await noted('Made Street Fighter 6 (copy)');
    await editor('Moves');
    await p.selectOption('#main [aria-label="Character"]', 'Ryu');
    assert.ok(await p.locator('#main .editmove').count() > 30);
    await p.locator('#main .editmove button[aria-expanded="false"]').first().click();
    assert.equal(await p.locator('#main input[aria-label="Command"]').count(), 1);
    await fits();
    ok('R118 R125 a preloaded game lists its rules and can be copied to change');
    await phone.close();

    // Without the browser's database, packs are kept as before and you are told.
    const bare = await browser.newContext({ offline: true });
    await bare.addInitScript(() => Object.defineProperty(window, 'indexedDB', { value: undefined }));
    const q = await bare.newPage();
    q.on('pageerror', (e) => errors.push(e.message));
    await q.goto('file://' + path.resolve(__dirname, '../../src/index.html'));
    await q.locator('body[data-ready]').waitFor();
    await q.setInputFiles('#chosen', { name: 'm.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ pack: 1, id: 'mine', characters: [{ name: 'A', moves: [] }] })) });
    await q.locator('#note', { hasText: 'larger storage' }).waitFor();
    assert.ok(await q.evaluate(() => !!localStorage.getItem('matchup-pack:mine')));
    await q.reload();
    await q.locator('body[data-ready]').waitFor();
    assert.equal(await q.locator('#game').inputValue(), 'mine');
    await q.click('#more');
    assert.match(await q.locator('#shelf').innerText(), /larger storage/);
    ok('step 4 without IndexedDB packs stay in local storage, with a message');
    await bare.close();
  }

  // ---- R160 to R163: the rules of a preloaded game.
  {
    const own = await browser.newContext({ offline: true, viewport: { width: 375, height: 740 }, acceptDownloads: true });
    const p = await own.newPage();
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto('file://' + path.resolve(__dirname, '../../src/index.html'));
    await p.locator('body[data-ready]').waitFor();
    const rulesTab = async () => { await p.click('#more'); await p.click('#edit'); await p.click('.edittabs button:text-is("Rules")'); };
    const gameName = () => p.locator('#game option').first().innerText();
    await rulesTab();
    await p.fill('[aria-label="Game name"]', 'My Tekken');
    await p.locator('.level-row [aria-label="Level name"]').first().fill('high');
    await p.locator('label:has-text("Ducking") input').uncheck();
    assert.match(await p.locator('.rulewarnings').innerText(), /still use ‘h’[\s\S]*this advice stops: Duck highs/);
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await p.click('#done');
    await p.locator('#note', { hasText: 'This stops advice: Duck highs' }).waitFor();
    await p.click('#note button:text-is("Keep editing")');
    assert.ok(await p.locator('#done').isVisible());
    await p.click('#done');
    await p.click('#note button:text-is("Save anyway")');
    assert.equal(await gameName(), 'My Tekken');
    await p.reload();
    await p.locator('body[data-ready]').waitFor();
    assert.equal(await gameName(), 'My Tekken');
    await p.selectOption('#game', 'sf6');
    assert.equal(await gameName(), 'My Tekken');
    await p.selectOption('#game', 'tekken8');
    await p.click('#more');
    await p.click('#settings');
    assert.match(await p.locator('#main').innerText(), /Stopped by what is unticked under Edit, Rules: Duck highs/);
    await p.click('#more');
    await p.click('#save');
    const [d] = await Promise.all([p.waitForEvent('download'), p.click('#save-mine')]);
    assert.equal(JSON.parse(fs.readFileSync(await d.path(), 'utf8')).settings.rules.name, 'My Tekken');
    await rulesTab();
    await p.click('button:text-is("Back to the original rules")');
    await p.click('#done');
    assert.equal(await gameName(), 'Tekken 8');
    assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('matchup-data')).data.settings.rules), undefined);
    console.log('ok   R160 to R163 preloaded rules are changed, warned about, saved and put back');
    await own.close();
  }

  // ---- R128 R129 R132: working on the files in a clone opened from disk. The browser's file pickers can't be
  // driven here, so they hand back stand-ins that read and write the real files.
  {
    const os = require('os'), { execFileSync } = require('child_process');
    const clone = fs.mkdtempSync(path.join(os.tmpdir(), 'clone-')), root = path.resolve(__dirname, '../..');
    for (const f of ['src', '.gitignore', '.gitattributes']) if (fs.existsSync(path.join(root, f))) fs.cpSync(path.join(root, f), path.join(clone, f), { recursive: true });
    const git = (...args) => execFileSync('git', ['-c', 'user.email=a@b', '-c', 'user.name=t', ...args], { cwd: clone, encoding: 'utf8' });
    git('init', '-q');
    git('add', '.');
    git('commit', '-qm', 'start');
    const disk = await browser.newContext({ offline: true });
    const p = await disk.newPage();
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    p.on('dialog', (d) => { if (d.type() !== 'beforeunload') errors.push('pop-up: ' + d.message()); d.accept(); });
    const at = (name) => path.join(clone, 'src', name);
    const stand = require('./folder.js');
    await stand.expose(p, stand.disk(clone));
    const start = async () => { await p.goto('file://' + at('index.html')); await p.locator('body[data-ready]').waitFor(); };
    await start();
    const press = async (name, within = '#main') => { await p.click(`${within} button:text-is("${name}")`); };
    const open = async (id) => { await p.click('#more'); await p.click(id); };
    const said = (text) => p.locator('#disk', { hasText: text }).waitFor();
    const read = (name) => fs.readFileSync(at(name), 'utf8');
    const status = () => git('status', '--porcelain', '-uall');
    const ALISA = 'js/packs/tekken8/characters/alisa.js', MATCHUP = 'js/packs/tekken8/matchups/jin/vs-law.js';
    await press('Choose the app folder', '#disk');
    await said('Saved in the files.');
    await p.waitForTimeout(300);
    assert.equal(status(), '', 'picking the folder changes nothing');
    const card = () => p.locator('.editmove.editing');
    const notesOfFirst = async () => {
      await open('#edit');
      await p.click('.edittabs button:text-is("Moves")');
      await p.selectOption('#main [aria-label="Character"]', 'Alisa');
      await p.locator('#main .editmove button[aria-expanded="false"]').first().click();
      await card().locator('summary', { hasText: 'Marks and notes' }).click();
      return card().locator('[aria-label="Move notes"]');
    };
    const done = () => p.click('#done');
    await (await notesOfFirst()).fill('typed in the app');
    await done();
    // The write is on its way: wait for the file, then for the app to say so.
    const written = async (file, re) => {
      const there = () => { try { return re.test(read(file)); } catch (e) { return false; } };
      for (let tries = 0; tries < 100 && !there(); tries++) await p.waitForTimeout(100);
      await said('Saved in the files.');
    };
    await written(ALISA, /typed in the app/);
    assert.match(read(ALISA), /typed in the app/);
    assert.equal(status(), ` M src/${ALISA}\n`);
    assert.match(git('diff', '--numstat'), /^1\t1\t/);
    ok('R129 an edit to one move changes one line of one character file');
    await open('#edit');
    await p.locator('.editmove .movehead').first().click();
    await card().locator('[aria-label="Your answer"]').fill('private answer');
    await done();
    // The example's command that matches no move waits in unplaced.js, so that is a file too.
    await written(MATCHUP, /private answer/);
    assert.match(read(MATCHUP), /private answer/);
    assert.equal(status(), ` M src/js/packs/files.js\n M src/${ALISA}\n?? src/${MATCHUP}\n?? src/js/packs/tekken8/unplaced.js\n`);
    assert.ok(!read(ALISA).includes('private answer'));
    ok('R128 R132 an answer goes into the matchup’s own file, ready to commit');

    // Changed outside the app: nothing is written over it until you choose.
    const file = at(ALISA);
    fs.writeFileSync(file, read(ALISA).replace('typed in the app', 'typed in an editor'));
    await (await notesOfFirst()).fill('second change');
    await done();
    await said('was changed outside the app');
    assert.ok(read(ALISA).includes('typed in an editor') && !read(ALISA).includes('second change'));
    await press('Use the files', '#disk');
    await said('Saved in the files.');
    assert.equal(await (await notesOfFirst()).inputValue(), 'typed in an editor');
    await p.click('#cancel');
    ok('R128 a file changed outside the app is not overwritten without asking');

    // Opened again with leave still given, the app reads the files.
    await start();
    await said('Saved in the files.');
    assert.equal(await (await notesOfFirst()).inputValue(), 'typed in an editor');
    await p.click('#cancel');
    await open('#edit');
    await p.click('.edittabs button:text-is("Matchup")');
    await p.locator('.editmove .movehead').first().click();
    assert.equal(await card().locator('[aria-label="Your answer"]').inputValue(), 'private answer');
    await p.click('#cancel');
    ok('R128 the app loads the edited files when opened');
    await disk.close();
    fs.rmSync(clone, { recursive: true });

    const other = await browser.newContext({ offline: true });
    await other.addInitScript(() => { window.showDirectoryPicker = undefined; });
    const q = await other.newPage();
    await q.goto('file://' + path.resolve(__dirname, '../../src/index.html'));
    await q.locator('body[data-ready]').waitFor();
    await q.click('#more');
    await q.click('#open');
    assert.match(await q.locator('#main').innerText(), /can’t write to files[\s\S]*Save under/);
    ok('R128 a browser that can’t write files says so');
    await other.close();
  }

  // ---- R169 R170: the Update button, in a stand-in for the Windows app. The real one is Rust, and talks to GitHub.
  {
    const app = path.resolve(__dirname, '../../src');
    const run = async (answers) => {
      const context = await browser.newContext({ offline: true });
      const p = await context.newPage(), asked = [];
      p.on('pageerror', (e) => errors.push(e.message));
      await p.exposeFunction('wrapper', (command, args = {}) => {
        const at = args.path && path.join(app, args.path);
        if (command === 'list') return fs.existsSync(at) ? fs.readdirSync(at, { recursive: true }).filter((f) => fs.statSync(path.join(at, f)).isFile()).map((f) => `${args.path}/${f.split(path.sep).join('/')}`).sort() : [];
        if (command === 'read') return fs.existsSync(at) && fs.statSync(at).isFile() ? fs.readFileSync(at, 'utf8') : null;
        // Nothing of the repo is written by this stand-in.
        if (command === 'write' || command === 'remove') return null;
        asked.push(command);
        const said = answers[command];
        return Array.isArray(said) ? said.shift() : said === undefined ? null : said;
      });
      await p.addInitScript(() => { window.__TAURI__ = { core: { invoke: (command, args) => window.wrapper(command, args) } }; });
      await p.goto('file://' + path.join(app, 'index.html'));
      await p.locator('body[data-ready]').waitFor();
      const tap = async () => { await p.click('#more'); await p.click('#update'); };
      return { p, context, asked, tap, says: (text) => p.locator('#note', { hasText: text }).waitFor() };
    };
    const none = await run({ update_ready: { version: 'v1.0.0', kept: ['css/app.css'] }, update_check: { current: 'v1.0.0', latest: 'v1.0.0', newer: false } });
    await none.says('Updated to v1.0.0. Your own version was kept of: css/app.css.');
    await none.p.click('#more');
    assert.equal(await none.p.locator('#version').innerText(), 'Version dev');
    await none.p.click('#more');
    assert.deepEqual(none.asked, ['update_ready'], 'nothing goes online unasked');
    await none.tap();
    await none.says('You have the newest version, v1.0.0.');
    await none.context.close();
    ok('R169 the Update button says when there is nothing newer, and the version is shown');

    const later = await run({ update_check: { current: 'v1.0.0 · 1111111', latest: 'v1.0.0 · 2222222', newer: false, waiting: true } });
    await later.tap();
    await later.says('You have v1.0.0 · 1111111. GitHub has changes that need a new program: they come with the next release.');
    assert.deepEqual(later.asked, ['update_ready', 'update_check', 'update_check'], 'nothing is downloaded');
    await later.context.close();
    ok('R171 changes that need a new program wait for its release');

    const on = await run({ update_check: { current: 'v1.0.0', latest: 'v1.1.0', newer: true }, update_get: 'v1.1.0' });
    await on.tap();
    await on.says('v1.1.0 is ready. Restart to finish.');
    await on.p.click('#note button:text-is("Restart")');
    await on.p.waitForTimeout(100);
    assert.deepEqual(on.asked, ['update_ready', 'update_check', 'update_check', 'update_get', 'update_restart']);
    await on.context.close();
    ok('R169 R171 Update downloads and restarts, with no sign-in');

    const offered = await run({ update_check: [{ current: 'v1.0.0', latest: 'v1.1.0', newer: true }] });
    await offered.says('v1.1.0 is available.');
    await offered.p.click('#note button:text-is("Later")');
    assert.deepEqual(offered.asked, ['update_ready', 'update_check'], 'nothing is downloaded until you say');
    await offered.context.close();
    ok('a newer version is offered as the app opens');

    const sent = await run({ send_collect: [{ files: [] }, { files: ['js/a.js'], newer: null, moved: false, both: [], kept: [] },
      { files: ['js/a.js'], newer: 'v1.1.0', moved: true, both: ['js/a.js'], kept: [] }] });
    const send = async () => { await sent.p.click('#more'); await sent.p.click('#send'); };
    await send();
    await sent.says('Nothing to send');
    await send();
    await sent.says('Drag its src folder onto the GitHub page');
    await send();
    await sent.says('v1.1.0 is out: tap Update first.');
    await sent.says('write over newer work in: js/a.js');
    assert.deepEqual(sent.asked, ['update_ready', 'update_check', 'send_collect', 'send_collect', 'send_open', 'send_collect'], 'a warning opens nothing until you say');
    await sent.context.close();
    ok('R175 Send to GitHub gathers, warns, and opens the upload page');

    const plain = await browser.newContext({ offline: true });
    const q = await plain.newPage();
    await q.goto('file://' + path.join(app, 'index.html'));
    await q.locator('body[data-ready]').waitFor();
    assert.ok(await q.locator('#update').evaluate((e) => e.hidden) && await q.locator('#send').evaluate((e) => e.hidden));
    await plain.close();
    ok('R169 the browser has no Update button');
  }

  // ---- R177 R178: as the app comes, with no notes. The app's own picks show, and nothing is left of a sample.
  {
    const context = await fresh({ offline: true });
    const p = await context.newPage();
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await p.goto('file://' + path.resolve(__dirname, '../../src/index.html'));
    await p.locator('body[data-ready]').waitFor();
    for (const game of ['sf6', 'tekken8']) {
      await p.selectOption('#game', game);
      for (const tab of ['moves', 'practice']) {
        await p.click('#tab-' + tab);
        const shown = await p.locator('#main').innerText();
        assert.ok(shown.length > 200, `${game} ${tab}`);
        assert.doesNotMatch(shown, /Sample|samples|undefined|NaN/);
      }
      assert.ok(await p.locator('.list .what-theirs').count() > 10, game);
    }
    // What an earlier version left in this browser. An entry that says only the app's own punish, f+1+2, is one of
    // its starter notes word for word and goes. The same entry once you have changed it stays.
    const Store = require('../../src/js/core/store.js'), mine = JSON.parse(JSON.stringify(require('../fixtures/fixture.js')));
    mine.moves.find((m) => m.id === 's24').responses = [{ text: 'my own words', alt: '' }];
    await p.evaluate(([key, data]) => localStorage.setItem(key, JSON.stringify({ data, rev: 3, exportedRev: 0, file: '' })), [Store.KEY, mine]);
    await p.reload();
    await p.locator('body[data-ready]').waitFor();
    const kept = JSON.parse(await p.evaluate((key) => localStorage.getItem(key), Store.KEY)).data;
    const left = opened(JSON.stringify(kept)).moves.map((m) => m.id);
    assert.deepEqual(mine.moves.map((m) => m.id).filter((id) => !left.includes(id)), ['s8', 's49', 's83']);
    await p.click('#tab-practice');
    await tick(p, mine.moves.find((m) => m.id === 's24').input);
    await p.click('.go button');
    assert.match(await p.locator('#main').innerText(), /my own words/);
    await context.close();
    ok('R177 R178 no notes ship, practice still answers, and an unchanged starter note goes');
  }

  for (const f of [...fs.readdirSync(path.resolve(__dirname, '../../src/js/screens')).map((n) => 'js/screens/' + n), 'index.html']) assert.doesNotMatch(fs.readFileSync(path.resolve(__dirname, '../../src', f), 'utf8'), /showModal|<dialog|window\.(alert|confirm|prompt)/);
  ok('no pop-ups anywhere');
  assert.deepEqual(errors, []);
  assert.deepEqual(outside, []);
  ok('R2 STD-001 offline, no requests, no errors');
  await browser.close();
})().catch((e) => { console.error("FAIL " + e.message + "\n" + (e.stack.match(/[a-z]+\.js:\d+:\d+/g) || []).join(" ")); process.exit(1); });
