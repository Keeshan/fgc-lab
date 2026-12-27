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
  await has(/Furious Rush[\s\S]*How to practice[\s\S]*Beating Law[\s\S]*Notes[\s\S]*More/);
  await move('Furious Rush').locator('.what').click();
  await has(/Guard it, grab with 1\+3[\s\S]*To try: Block it, then punish with[\s\S]*Why, and more ideas/);
  await hasNot(/On block|Ducking|Players punish/);
  await move('Furious Rush').locator('summary', { hasText: 'Why' }).click();
  await has(/Ducking is a gamble[\s\S]*Wavu Wiki punishes with/);
  assert.ok(await page.locator('.why a.word').count() > 0);
  await move('Furious Rush').locator('summary', { hasText: 'Why' }).click();
  await move('Furious Rush').locator('.what').click();
  await tab('Moves');
  assert.match(await page.locator('.headings').innerText(), /Startup\s+On block\s+On hit\s+Counter\s+Damage/);
  await move('Furious Rush').locator('.what').click();
  await has(/Counter hit[\s\S]*Recovery[\s\S]*Hit level[\s\S]*Goes into/);
  await move('Furious Rush').locator('.what').click();
  await tab('Practice');
  ok('R62 to R64 minimal by default, the rest one tap down');
  await has(/Frame data: Wavu Wiki \(wavu\.wiki\), fetched \d{4}-\d\d-\d\d\. Newest game patch the wiki listed then: \d+\.\d+/);
  await hasNot(/tekkendocs|Video/i);
  ok('R99 R102 R108 credited, dated, nothing from a guide');
  assert.equal(await page.title(), 'FGC Lab');
  assert.match(await page.locator('.brand').innerText(), /FGC Lab\s+Matchup practice for fighting games/);
  await has(/Unofficial fan tool, not affiliated with Bandai Namco\./);
  ok('R110 named FGC Lab, marked unofficial');
  const rush = move('Furious Rush');
  assert.match(await page.locator('.names').innerText(), /Opponent[\s\S]*You/);
  assert.deepEqual(await rush.locator('.theirs .level').allInnerTexts(), ['h', 'h', 'm']);
  assert.equal(await rush.locator('.theirs .frames').innerText(), 'OB -12');
  assert.equal(await rush.locator('.frames b.punish').evaluate((e) => getComputedStyle(e).color), 'rgb(255, 123, 114)');
  assert.equal(await move('Heat Burst').locator('.theirs b.punish').count(), 0);
  assert.equal(await rush.locator('.alternatives summary').innerText(), 'More');
  await rush.locator('.alternatives summary').click();
  assert.match(await rush.locator('.chosen').innerText(), /^Your answer\n/);
  assert.doesNotMatch(await rush.locator('.chosen').innerText(), /You have|Best punish/);
  assert.match(await rush.locator('.alternatives').innerText(), /Safe\s+Block first[\s\S]*Shun Maten\s+\d+ dmg/);
  assert.doesNotMatch(await rush.locator('.alternatives').innerText(), /Don’t|Homing|Tracks/);
  await rush.locator('.alternatives .link').first().click();
  assert.match(await rush.locator('.alternatives .peek').first().innerText(), /OB [-+]?\d+/);
  const fist = page.locator('.move:has(.theirs .input:text-is("1,2,2,2"))').first();
  await fist.locator('.alternatives summary').click();
  assert.doesNotMatch(await fist.locator('.yours').innerText(), /Duck/);
  // R203 R205: tick the last hit, and the duck is the answer, said on the hit too.
  await editing('Moves');
  let marked = await command('1,2,2,2');
  // R223: a hit offers only what it can take.
  const tap = (n) => marked.getByRole('button', { name: `Hit ${n}`, exact: true }).click();
  const choice = (name) => marked.locator('.hitpick').getByRole('button', { name, exact: true });
  await tap(3);
  assert.equal(await choice('Duckable').count(), 0);
  await tap(1);
  assert.equal(await choice('Duckable').count() + await choice('Interruptible').count(), 0);
  await tap(4);
  await choice('Duckable').click();
  await choice('Interruptible').click();
  await marked.getByLabel('Interrupt with').selectOption('12');
  await choice('Interruptible').click();
  await done();
  // Your own answer still comes first. Without it, the duck is the answer.
  assert.match(await fist.locator('.yours').innerText(), /Crouch under the last punch/);
  await editing('Matchup');
  await page.locator('.editmove[data-command="1,2,2,2"] .movehead').click();
  await openCard().locator('button:text-is("Use app’s answer")').click();
  await done();
  assert.match(await fist.locator('.yours').textContent(), /Duck\s*Duck hit 4[\s\S]*ws2/i);
  assert.deepEqual(await fist.locator('.theirs .level').allInnerTexts(), ['h', 'h', 'm', 'h']);
  // R215 R217: the icon is under its hit, and the legend says what it is, once.
  assert.deepEqual(await fist.locator('.theirs .hitmarks').allInnerTexts().then((x) => x.map((t) => t.replace(/\s+/g, ''))), ['hD']);
  assert.equal(await page.locator('#main .legend').count(), 1);
  assert.match(await page.locator('#main .legend').innerText(), /Duckable/);
  // R226: only what is on screen is explained.
  assert.doesNotMatch(await page.locator('#main .legend').innerText(), /Interruptible|Sidesteppable/);
  const storm = move('b+1,2,2');
  assert.match(await storm.locator('.yours').innerText(), /f\+1\+2\s+\d+ dmg/);
  assert.equal(await storm.locator('.chosen-why').isVisible(), false);
  assert.equal(await storm.locator('.chosen-label').isVisible(), false);
  await storm.locator('.alternatives summary').click();
  assert.match(await storm.locator('.chosen').innerText(), /^Best punish\n[\s\S]*f\+1\+2[\s\S]*You have \d+ frames after blocking/);
  await storm.locator('.alternatives summary').click();
  await storm.locator('.alternatives summary').click();
  assert.match(await storm.locator('.tier.gamble').innerText(), /Gamble[\s\S]*Throw, i\d+[\s\S]*Can be broken/);
  await storm.locator('.alternatives summary').click();
  await storm.locator('.yours .link').first().click();
  assert.ok(await storm.locator('.yours .peek').first().isVisible());
  await editing();
  let card = await match('Furious Rush');
  assert.match(await card.innerText(), /Your answer[\s\S]*Suggested moves/);
  await card.locator('summary', { hasText: 'Suggested moves' }).click();
  assert.match(await card.innerText(), /Punish[\s\S]*b\+1,2 Shun Maten[\s\S]*Defence[\s\S]*Movement/);
  await card.getByLabel('Your answer').fill('wait');
  await card.locator('button.chip', { hasText: 'Shun Maten' }).first().click();
  await done();
  assert.match(await rush.locator('.reply').innerText(), /wait, b\+1,2/);
  await page.click('#note >> text=Undo');
  assert.match(await rush.locator('.reply').innerText(), /Guard it, grab with 1\+3/);
  await editing();
  card = await match('Furious Rush');
  await card.locator('button:text-is("Use app’s answer")').click();
  await done();
  assert.match(await rush.locator('.reply').innerText(), /Shun Maten/);
  await page.click('#note >> text=Undo');
  warned = 0;
  await page.evaluate(() => window.scrollTo(0, 0));
  // Correct the opponent's frame data: the answer follows it, and it is marked as yours.
  const feint = page.locator('.move:has(.theirs .input:text-is("3,3"))').first();
  await editing('Moves');
  card = await command('3,3');
  await card.getByLabel('On block').fill('+1');
  await done();
  assert.match(await feint.locator('.theirs').innerText(), /OB \+1\s+edited/);
  assert.doesNotMatch(await feint.locator('.yours').innerText(), /dmg/);
  await page.click('#note >> text=Undo');
  assert.match(await feint.locator('.theirs').innerText(), /OB -14/);
  assert.match(await feint.locator('.yours').innerText(), /f\+1\+2/);
  await page.evaluate(() => window.scrollTo(0, 0));
  // Your own mark: advice shows it, labelled as yours.
  await editing('Moves');
  card = await command('3,3');
  await card.getByRole('button', { name: 'Hit 2', exact: true }).click();
  await card.getByRole('button', { name: 'Sidesteppable: left', exact: true }).click();
  // R219: a field of your own, with any name, on any move.
  await card.locator('button:text-is("+ Add field")').click();
  await card.getByLabel('Field name').fill('startup');
  await card.locator('.newfield button:text-is("Add")').click();
  assert.match(await page.locator('#note').innerText(), /another name/);
  await card.getByLabel('Field name').fill('Weakness');
  await card.getByLabel('Field value').fill('low parry');
  await card.locator('.newfield button:text-is("Add")').click();
  assert.equal(await card.getByLabel('Weakness').inputValue(), 'low parry');
  await onTab('Matchup');
  await page.locator('.editmove[data-command="3,3"] .movehead').click();
  await pickMove(openCard(), 'Follow-up', 'd+3+4');
  await done();
  await feint.locator('.alternatives summary').click();
  assert.match(await feint.locator('.alternatives').innerText(), /Sidestep left hit 2, d\+3\+4[\s\S]*your mark/);
  await page.click('#note >> text=Undo');
  assert.doesNotMatch(await feint.locator('.yours').textContent(), /your mark/);
  await page.evaluate(() => window.scrollTo(0, 0));
  const every = await rows();
  assert.equal(await page.locator('.move.cut').count(), 0);
  await rush.locator('button.shorter').click();
  const listed = await page.locator('.list .theirs .input').allInnerTexts();
  const at = listed.indexOf('1,1,1');
  assert.deepEqual(listed.slice(at + 1, at + 2), ['1,1']);
  assert.match(await page.locator('.move.cut', { hasText: 'First 2 hits' }).innerText(), /OB -8/);
  // Nothing is starred yet, so there is nothing to put first.
  assert.equal(await page.locator('button.chip:text-is("Key first")').count(), 0);
  await page.click('button.chip:text-is("Punishable")');
  assert.ok(await rows() < every);
  assert.equal(await page.locator('.move:not(:has(b.punish))').count(), 0);
  await page.click('button.chip:text-is("Punishable")');
  await rush.locator('button.shorter').click();
  assert.equal(await rows(), every);
  ok('R71 to R76 two sides: levels, on block, your answer, alternatives, links, punishable only, key first, strings cut short');
  const look = async () => { await settings(); await open('Look'); };
  await look();
  for (const box of await page.locator('.look label').filter({ hasNotText: /How to practice|Beating|Combos/ }).locator('input[type=checkbox]').all()) await box.check();
  await page.reload();
  await page.locator('body[data-ready]').waitFor();
  assert.equal(await page.locator('header select[aria-label="Show"]').count(), 1);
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
  await has(/Guard it, grab with 1\+3/);
  await pick('Show', '*');
  assert.equal(await rows(), 17);
  await pick('Show', '');
  assert.equal(await page.locator('#menu').isVisible(), false);
  ok('two tabs, Practice first, file buttons tucked away');
  assert.equal(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(14, 20, 33)');
  ok('R20 dark with the system set to light');

  await page.setViewportSize({ width: 375, height: 700 });
  const box = (sel) => page.locator(sel).boundingBox();
  const [theirs, yours] = [await box('[aria-label="Opponent"]'), await box('[aria-label="Your character"]')];
  assert.ok(theirs.y === yours.y && theirs.x < yours.x && theirs.width >= 100);
  await page.evaluate(() => window.scrollTo(0, 0));
  const [everyBox, tick] = [await box('input.all'), await box('.list input[type=checkbox] >> nth=0')];
  assert.ok(Math.abs(everyBox.x - tick.x) < 1 && everyBox.y > theirs.y && everyBox.y < tick.y);
  const lefts = await page.locator('.list .theirs').evaluateAll((els) => new Set(els.map((e) => e.getBoundingClientRect().x)).size);
  assert.equal(lefts, 1);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.click('[aria-label="Search"]');
  await page.fill('[aria-label="Search moves or responses"]', 'furious');
  assert.equal(await rows(), 1);
  await move('Furious Rush').locator('.what').click();
  await has(/Level[\s\S]*Block[\s\S]*To try[\s\S]*Read \(i10\): Duck the high hit[\s\S]*After 1,1 they can end with[\s\S]*gamble[\s\S]*on block, yours is i1[0-2]/);
  await hasNot(/Heat Engager/);
  const idea = await page.locator('.idea').first().innerText();
  assert.ok(idea && await page.locator('#main button.idea').count() === 0);
  await move('Furious Rush').locator('.what').click();
  await page.fill('[aria-label="Search moves or responses"]', '');
  await page.click('[aria-label="Search"]');
  assert.equal(await page.locator('input[type=search]').count(), 0);
  await pick('Show', 'Duck');
  assert.equal(await rows(), 3);
  await pick('Show', '');
  ok('column headings; R21 R23 search and group filters');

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
  await has(/d\+4[\s\S]*low parry, punish with ws4/);
  assert.match(await move('Furious Rush').innerText(), /Furious Rush[\s\S]*1,1,1/);
  await has(/<img src=x onerror=alert\(1\)>/);
  assert.equal(await page.locator('#main img').count(), 0);
  assert.equal(warned, 1);
  ok('R6 R8 one Edit adds a move; it survives a reload, markup stays text, leaving unsaved warns');

  await editing();
  await (await match('Furious Rush')).locator('button:text-is("Delete my answer and notes")').click();
  await page.click('#cancel');
  await pick('Show', '*');
  assert.equal(await rows(), 18);
  await pick('Show', '');
  await editing();
  await (await match('<img src=x')).locator('button:text-is("Delete my answer and notes")').click();
  await onTab('Moves');
  await page.locator('.editmove [aria-label="Name"]').first().fill('Renamed');
  await onTab('Matchup');
  await done();
  await hasNot(/low parry/);
  await has(/Renamed/);
  await page.click('#note >> text=Undo');
  await has(/low parry/);
  await hasNot(/Renamed/);
  ok('Cancel drops edits; one Done keeps both tabs’ edits, and can be undone');

  await hasNot(/Practice \d/);
  for (const name of ['1,1,1', '4,3>4']) await move(name).locator('input[type=checkbox]').check();
  await page.click('text=Practice 2 moves');
  assert.equal(await page.locator('.drill').count(), 2);
  await has(/1,1,1[\s\S]*Guard it, grab with 1\+3/);
  await hasNot(/Got it|Caught me|low parry/);
  await page.reload();
  await page.locator('body[data-ready]').waitFor();
  assert.equal(await page.locator('.drill').count(), 0);
  assert.equal(await page.locator('#main input[type=checkbox]:checked').count(), 2);
  assert.ok(await page.locator('input.all').evaluate((e) => e.indeterminate));
  await page.click('input.all');
  assert.equal(await page.locator('#main input[type=checkbox]:checked').count(), 0);
  await page.click('input.all');
  assert.ok(await page.locator('#main input[type=checkbox]:checked').count() > 100);
  await page.click('#note >> text=Undo');
  assert.equal(await page.locator('#main input[type=checkbox]:checked').count(), 0);
  for (const name of ['1,1,1', '4,3>4']) await move(name).locator('input[type=checkbox]').check();
  ok('R9 R11 tick moves and practice just those, remembered after a reload');

  // A move only the game data knows: tick it, then add your own response.
  const plain = page.locator('.move', { has: page.locator('.input', { hasText: /^df\+1$/ }) }).first();
  await plain.locator('input[type=checkbox]').check();
  await editing();
  await page.locator('.editmove[data-command="df+1"] .movehead').click();
  await openCard().getByLabel('Your answer').fill('sidestep left');
  await done();
  await has(/sidestep left/);
  assert.ok(await plain.locator('input[type=checkbox]').isChecked());
  await pick('Show', '*');
  assert.equal(await rows(), 19);
  await pick('Show', '');
  ok('game data moves can be ticked and annotated');

  await editing();
  await page.fill('[aria-label="New group name"]', 'Lab this');
  await page.click('text=+ Add group');
  await done();
  await pick('Show', 'Lab this');
  await pick('Show', '');
  ok('R39 your own group');

  // The data as it stands, put back when these checks are done.
  const keep = await save();
  // Your own content: nothing until you type it, then it shows where it belongs, and can be undone.
  await open('Beating Law');
  await hasNot(/Their key moves|Move by move|Tips\n/);
  await editing();
  await open('Matchup tips');
  await page.click('text=+ Add to tips against law');
  await page.locator('[aria-label="Tips against Law"]').last().fill('Wait him out <b>here</b>');
  await done();
  await has(/Tips\n[\s\S]*Wait him out <b>here<\/b>/);
  assert.equal(await page.locator('#main b', { hasText: /^here$/ }).count(), 0);
  const df1 = () => page.locator('.move:has(.theirs .input:text-is("df+2"))').first();
  await editing();
  await page.locator('.editmove[data-command="df+2"] .movehead').click();
  await openCard().getByLabel('How to beat this move').fill('Step it');
  await pickMove(openCard(), 'Punish pick', 'df+1');
  await onTab('Moves');
  await (await command('df+2')).getByLabel('Key move').check();
  await done();
  await df1().locator('.what').click();
  assert.match(await df1().locator('.yours').textContent(), /Your punish pick[\s\S]*df\+1/);
  assert.match(await df1().locator('.theirs').innerText(), /★/);
  await has(/Your advice: Step it[\s\S]*Their key moves[\s\S]*df\+2[\s\S]*Move by move[\s\S]*Step it/);
  await df1().locator('.what').click();
  await page.click('text=Key first');
  assert.equal((await page.locator('.list .theirs .input').allInnerTexts())[0], 'df+2');
  await page.click('text=Key first');
  ok('R104 to R106 key star, advice, punish pick and tips, typed by you');

  // Your combo, saved on your move, shows in Moves and after a duck that uses it.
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
  await open('Punishes');
  await has(/Your picks[\s\S]*Law df\+2[\s\S]*Wavu Wiki: standing/);
  await tab('Practice');
  const fist2 = page.locator('.move:has(.theirs .input:text-is("1,2,2,2"))').first();
  await fist2.locator('.alternatives summary').click();
  assert.match(await fist2.locator('.yours').innerText(), /Duck hit 4[\s\S]*WS2[\s\S]*Your combo: df\+1, 1\+2/i);
  await fist2.locator('.alternatives summary').click();
  await tab('Moves');
  await pick('Character', 'Law');
  await tab('Practice');
  ok('R103 your combo shows in Moves and after the duck');

  const typed = await save();
  assert.match(typed.text, /Wait him out[\s\S]*/);
  await reset();
  await hasNot(/Wait him out|Step it/);
  await load('typed.json', typed.text);
  // A fresh app has its folds shut.
  await page.locator('#main details:has(.tip)').first().locator('> summary').click();
  await has(/Wait him out/);
  await editing();
  await open('Matchup tips');
  await page.locator('.noterow').filter({ has: page.locator('[aria-label="Tips against Law"]') }).last().locator('button').click();
  await done();
  await hasNot(/Wait him out/);
  await page.click('#note >> text=Undo');
  await has(/Wait him out/);
  ok('R107 what you type is in the backup, and can be undone');

  // A backup made by the old app.
  await load('old.json', fs.readFileSync(__dirname + '/../fixtures/old-backup.json', 'utf8'));
  await has(/hop, then jab[\s\S]*/);
  await has(/My own note/);
  assert.equal(await page.locator('#main .list input[type=checkbox]:checked').count(), 3);
  const moved = opened((await save()).text);
  assert.ok(moved.focus.includes('f:Claudio:Jin:4,STB.2'));
  await load('keep.json', keep.text);
  ok('R101 an old backup loads with its ticks and notes matched');

  // Saving a move keeps what you stored, even where the game data no longer offers it.
  const held = { beatenBy: { sidestep: [{ side: 'left', hits: [5] }], interrupt: [{ frames: 8, hits: [5] }] }, after_Jin: 'zz+9', punish_Jin: 'zz+8' };
  const odd = opened(keep.text);
  odd.frames = { ...odd.frames, Law: { ...(odd.frames || {}).Law, '1,1,1': held } };
  await load('odd.json', JSON.stringify(odd));
  const stored = async () => opened((await save()).text).frames.Law['1,1,1'];
  await editing();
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
  await open('How to practice');
  await has(/React from 10 frames[\s\S]*My own guide/);
  await page.locator('summary', { hasText: 'How to practice' }).click();
  await move('Furious Rush').locator('input[type=checkbox]').check();
  await page.click('.go button.primary');
  await has(/How to practice[\s\S]*My own guide/);
  await page.click('button:has-text("Change")');
  await move('Furious Rush').locator('input[type=checkbox]').uncheck();
  ok('R50 and R51 reaction line and guide');

  // A session: made in the editor from Practice, its answers chosen there, then practised.
  await page.click('button:has-text("+ New session")');
  assert.equal(await page.inputValue('[aria-label="Session name"]'), 'Against Law 1');
  const picking = page.locator('.pickmove', { hasText: 'Furious Rush' }).first();
  await picking.locator('input[aria-label^="Answer"]').check();
  assert.equal(await picking.locator('.option input:checked').count(), 1);
  assert.match(await picking.locator('.option').first().innerText(), /Recommended[\s\S]*Reward:[\s\S]*Risk:[\s\S]*Use it when:/);
  await picking.locator('[aria-label="Write my own answer"]').fill('Backdash and wait');
  await picking.locator('[aria-label="Write my own answer"]').press('Enter');
  await page.click('#done');
  await page.click('[aria-label="Start Against Law 1"]');
  await has(/Furious Rush[\s\S]*Backdash and wait[\s\S]*How to practice/);
  await page.click('#main button:text-is("Back")');
  await has(/Against Law 1\s*1 move/);
  ok('R183 to R187 practice sessions');

  // The switch: a ready session of either type starts in one click, and offence has its own.
  const type = (name) => page.click(`.kinds button:text-is("${name}")`);
  await page.click('[aria-label="Start Suggested"]');
  assert.ok(await page.locator('#main .drill').count() > 0);
  await page.click('#main button:text-is("Back")');
  await page.click('[aria-label="Change Suggested"]');
  await done();
  assert.equal(await page.locator('[aria-label^="Start Against Law"]').count(), 1, 'an unchanged suggestion is not saved');
  await type('Offence');
  assert.equal(await page.locator('.pickmove, .move').count(), 0);
  await page.click('[aria-label="Start Suggested"]');
  assert.equal(await page.locator('.quad .card').count(), 4);
  await has(/Fast poke[\s\S]*Counter hit move[\s\S]*How to attack/);
  await page.click('#main button:text-is("Back")');
  await page.click('#main button:has-text("+ New session")');
  assert.equal(await page.locator('[data-slot]').count(), 4);
  await pickMove(page.locator('[data-slot="poke"]'), 'Fast poke', '2');
  await done();
  await page.locator('[aria-label^="Start Offence with"]').click();
  await has(/Your choice/);
  await page.click('#main button:text-is("Back")');
  await page.locator('[aria-label^="Change Offence with"]').click();
  await page.locator('[aria-label^="Delete session Offence"]').click();
  await done();
  await type('Defence');
  ok('R192 to R196 offence sessions');

  await editing();
  await page.locator('.editmove .movehead').first().click();
  await openCard().locator('summary', { hasText: 'Suggested moves' }).click();
  await pickMove(openCard(), 'Choose a move', 'Sidestep left');
  await pickMove(openCard(), '+ Then', '1');
  assert.match(await openCard().getByLabel('Your answer').inputValue(), /Sidestep left then 1$/);
  await done();
  const first = page.locator('.move').first();
  await first.locator('.what').click();
  assert.match(await first.locator('.answer').innerText(), /Sidestep left then 1[\s\S]*i10/);
  await first.locator('.what').click();
  await page.click('#note >> text=Undo');
  ok('R53 to R55 responses built from moves');

  // Key moves are the ones you star.
  const all = await page.locator('.move').count();
  assert.equal(await page.locator('header select[aria-label="Show"] option[value="!"]').count(), 0);
  const starred = move('Furious Rush');
  await editing('Moves');
  await (await command('1,1,1')).getByLabel('Key move').check();
  await done();
  await pick('Show', '!');
  assert.ok(await page.locator('.move').count() < all);
  await pick('Show', '');
  await page.locator('a.word >> visible=true').first().click();
  await has(/Glossary[\s\S]*Back to where you were/);
  ok('R56 to R58 glossary links and key moves');
  await pick('Show', '*');
  await pick('Show', '');


  await tab('Moves');
  assert.equal(await page.locator('header select[aria-label="Opponent"]').count(), 0);
  await has(/Furious Rush/);
  await hasNot(/Block, throw/);
  const faceOf = () => move('Furious Rush').innerText();
  assert.match(await faceOf(), /^\d+\.\s*Furious Rush/);
  assert.match(await faceOf(), /Heat engager[\s\S]*1,1,1[\s\S]*i10\s+-12\s+\S+\s+\S+\s+30/);
  assert.match(await page.locator('button.section').allInnerTexts().then((t) => t.join('\n')), /Heat and Rage[\s\S]*Standing[\s\S]*ws[\s\S]*Dragon Sign Stance[\s\S]*Throws/);
  await page.click('button.section:has-text("Dragon Sign")');
  await has(/Dragon Knuckle/);
  await page.click('.headings button.block');
  assert.equal(await page.locator('button.section').count(), 0);
  assert.match(await page.locator('.move').first().innerText(), /-[2-9]\d/);
  await page.click('.headings button.block');
  assert.match(await page.locator('.move .cols .block').first().innerText(), /\+/);
  await page.click('button.chip:has-text("Filter")');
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
  await has(/You can punish it \(-12\)[\s\S]*Practise this/);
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
  const top = async (sel) => (await page.locator('.list .move').first().locator(sel).boundingBox()).y;
  assert.ok(Math.abs(await top('.name') - await top('.reply')) < 4);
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
  const sweep = () => page.locator('.move:has(.theirs .input:text-is("2HK"))').first();
  assert.match(await sweep().locator('.yours').innerText(), /\((?:\d*)(LP|MP|HP|LK|MK|HK)\)|\b\d*(LP|MP|HP|LK|MK|HK)\b/);
  await sweep().locator('.alternatives > summary').click();
  assert.match(await sweep().locator('.alternatives').innerText(), /Safe[\s\S]*on block, yours starts in \d+/);
  assert.match(await sweep().locator('.alternatives .chosen-why, .chosen-why').first().innerText(), /You have \d+ frames after blocking.*may not reach/);
  await sweep().locator('.what').click();
  assert.match(await sweep().innerText(), /To try: Block low, then punish with/);
  assert.doesNotMatch(await screen(), tekkenish);
  await sweep().locator('.what').click();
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
  await hasNot(/zz sweep answer/);
  await has(/Furious Rush/);
  await pick('Game', 'sf6');
  await has(/zz sweep answer/);
  await page.reload();
  await page.locator('body[data-ready]').waitFor();
  await shownGame('sf6');
  await has(/zz sweep answer/);
  ok('R112 R113 games are picked at the top and keep their own notes');

  // Another game's backup switches to it, and Undo goes back.
  const sfBackup = await save();
  assert.match(sfBackup.name, /^fgc-lab-sf6-ryu-vs-ken-\d{4}-\d\d-\d\d\.json$/);
  await reset();
  await hasNot(/zz sweep answer/);
  await pick('Game', 'tekken8');
  await load('sf.json', sfBackup.text);
  await shownGame('sf6');
  await has(/zz sweep answer/);
  await page.click('#note >> text=Undo');
  await shownGame('tekken8');
  await pick('Game', 'sf6');
  await hasNot(/zz sweep answer/);
  await load('sf.json', sfBackup.text);
  await has(/zz sweep answer/);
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
  await has(/zz sweep answer/);
  await load('pack.json', packed.text);
  await page.locator('#note', { hasText: 'Update it?' }).waitFor();
  await page.click('#note button:text-is("Update")');
  await page.locator('#note', { hasText: 'Replace your notes' }).waitFor();
  await page.click('#note button:text-is("Keep mine")');
  await has(/zz sweep answer/);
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
    const rowOf = (input) => p.locator(`.move:has(.theirs .input:text-is("${input}"))`);
    assert.match(await rowOf('d+4').locator('.yours').innerText(), /Hook\s*f\+2/);
    // A move with no frame data gets no punish.
    assert.doesNotMatch(await rowOf('2').locator('.yours').innerText(), /Hook|Jab/);
    await fits();
    ok('R118 R121 a small game is built on a phone screen and practised');

    // Game rules change the advice.
    assert.match(await rowOf('d+4').locator('.yours .chosen-why').innerText(), /14 frames/);
    await editor('Rules');
    await p.locator('#main .level-row').nth(2).locator('[aria-label="How it is blocked"]').selectOption('stand');
    await done();
    await noted('Saved');
    await rowOf('d+4').locator('.what').click();
    assert.match(await rowOf('d+4').innerText(), /To try: Block standing/);
    await rowOf('d+4').locator('.what').click();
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
    assert.match(await rowOf('2').locator('.yours').innerText(), /Jab\s*1[\s\S]*Your rule: Jab the shove/);
    assert.match(await rowOf('d+4').locator('.yours').innerText(), /Watch and duck[\s\S]*Your rule: Wait for slow ones/);
    // Your own answer comes first.
    await editor('Matchup');
    await p.locator('.editmove[data-command="2"] .movehead').click();
    await card().locator('[aria-label="Your answer"]').fill('just block');
    await done();
    assert.match(await rowOf('2').locator('.reply').innerText(), /just block/);
    ok('R124 R126 rules by picked moves and by conditions, named, under your own answer');

    // Off for one move changes only that move.
    const rulesOfMove = async (label) => {
      await editor('Matchup');
      await p.locator('.editmove[data-command="d+4"] .movehead').click();
      await card().locator(`button[aria-label^="${label}: Wait for slow ones"]`).click();
      await done();
    };
    await rulesOfMove('Off for this move');
    assert.doesNotMatch(await rowOf('d+4').locator('.yours').innerText(), /Watch and duck/);
    await rulesOfMove('Turn on');
    assert.match(await rowOf('d+4').locator('.yours').innerText(), /Watch and duck/);
    // Off for the whole game, and on again.
    await open('#settings');
    const rule = (name) => p.locator(`#main .card.rule:has(b:text-is("${name}"))`);
    await rule('Wait for slow ones').locator('label:text-is("On") input').uncheck();
    await noted('Rule off');
    await press('Done', '#controls');
    assert.doesNotMatch(await rowOf('d+4').locator('.yours').innerText(), /Watch and duck/);
    // Ready-made: listed, switched off for one matchup, edited and copied.
    await open('#settings');
    await rule('Punish when minus').locator('label:has-text("On for Ann against Bo") input').uncheck();
    await press('Done', '#controls');
    assert.doesNotMatch(await rowOf('d+4').locator('.yours').innerText(), /Hook/);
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
    assert.match(await rowOf('d+4').locator('.yours').innerText(), /Hook/);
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
    assert.match(await rowOf('2').locator('.reply').innerText(), /just block/);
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
    assert.match(await p.locator('#main').innerText(), /private answer/);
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
      assert.ok(await p.locator('.list .theirs').count() > 10, game);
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
})().catch((e) => { console.error('FAIL ' + e.message); process.exit(1); });
