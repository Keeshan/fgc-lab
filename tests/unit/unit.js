const test = require('node:test');
const assert = require('node:assert');
const M = require('../../src/js/core/model.js');
const I = require('../../src/js/core/import.js');
const Store = require('../../src/js/core/store.js');
const sample = require('../fixtures/fixture.js');
const fs = require('fs');

const mem = (init) => { const m = new Map(Object.entries(init || {})); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
const squash = (s) => s.replace(/\s+/g, '');

test('R5 matchups are directional', () => {
  assert.ok(M.matchup(sample, 'Jin', 'Law').length);
  assert.equal(M.matchup(sample, 'Law', 'Jin').length, 0);
});
test('R7 own moves stay marked through export and import', () => {
  const a = Store.create(mem(), sample);
  a.change((d) => d.moves.push(M.move({ by: 'Jin', input: 'df+1', mine: true })));
  const b = Store.create(mem(), sample);
  b.openFile(a.exportText(), 'a.json');
  assert.ok(b.data.moves.find((m) => m.input === 'df+1').mine);
});
test('R10 sample moves appear under every built-in group', () => {
  for (const g of M.GROUPS) assert.ok(sample.moves.some((m) => m.group === g && m.responses.length), g);
});
test('R11 practice takes any number of moves, never an unconfirmed one', () => {
  const d = M.clone(sample);
  for (const id of ['s17', 's26', 's29']) assert.equal(M.toggleFocus(d, d.moves.find((m) => m.id === id)), '');
  assert.equal(M.toggleFocus(d, d.moves.find((m) => m.id === 's14')), '');
  assert.match(M.toggleFocus(d, d.moves.find((m) => m.id === 's48')), /Confirm/);
});
test('R13 STD-010 every part of pasted notes is stored or unplaced', () => {
  // The pasted notes, kept beside the app as a test fixture.
  const text = fs.readFileSync(__dirname + '/../fixtures/pasted.txt', 'utf8');
  const r = I.parseNotes(text, 'Jin', 'Law');
  const got = r.moves.map((m) => m.notes).concat(r.unplaced.map((u) => u.text)).map(squash);
  for (const line of text.split('\n').filter((l) => l.trim())) {
    let rest = squash(line);
    for (const part of got) rest = rest.replace(part, '');
    assert.equal(rest, '', 'lost from: ' + line);
  }
  for (const n of ['17', '14', '16', '8', '24', '48', '49', '83', '28', '31', '38', '85', '75']) assert.ok(r.moves.some((m) => m.number === n), 'move ' + n);
  assert.equal(r.moves.find((m) => m.number === '8').input, 'b+1,2,2');
});
test('R14 doubtful moves are flagged', () => {
  const r = I.parseNotes('12f options 16 left right combo 1,2 = ??jab here?', 'Jin', 'Law');
  assert.ok(r.moves[0].unconfirmed);
  assert.deepEqual(sample.moves.filter((m) => m.unconfirmed).map((m) => m.number), ['48']);
});
test('R16 save, load into an empty browser, export: same data', () => {
  const a = Store.create(mem(), sample);
  a.change((d) => { M.removeMove(d, 's6'); M.toggleFocus(d, d.moves.find((m) => m.id === 's17')); d.groups.push({ id: 'g1', name: 'Mine', me: 'Jin', them: 'Law' }); });
  const b = Store.create(mem(), sample);
  b.openFile(a.exportText(), 'a.json');
  assert.equal(b.exportText(), a.exportText());
});
test('R22 a table fills only empty fields and keeps every column', () => {
  const d = M.clone(sample);
  const t = I.parseTable('Move\tInput\tStartup\tBlock\tPunish\nRush\t1,1,1\ti10\t-12\t10f\nNew\tdf+1\ti13\t+1\t\nbad\t\t9\t\t');
  const r = I.addTable(d, t.rows, 'Law');
  const old = d.moves.find((m) => m.id === 's14');
  assert.equal(old.name, 'Furious Rush');
  assert.equal(old.frames.Punish, '12f');
  assert.equal(old.frames.Startup, 'i10');
  assert.match(old.notes, /Punish: 10f/);
  assert.match(old.notes, /name: Rush/);
  assert.equal(r.added, 1);
  assert.equal(t.unplaced.length, 1);
  assert.equal(I.parseTable('a  b\n1  2').unplaced.length, 2);
});
test('R25 knows when changes are not exported', () => {
  const s = Store.create(mem(), sample);
  assert.equal(s.dirty(), false);
  s.change(() => {});
  assert.equal(s.dirty(), true);
  s.markExported();
  assert.equal(s.dirty(), false);
});
test('design: unreadable or newer data is never overwritten; failed saves are reported', () => {
  for (const raw of ['not json', JSON.stringify({ data: { ...M.empty(), version: 99 } })]) {
    const st = mem({ [Store.KEY]: raw });
    const s = Store.create(st, sample);
    s.change((d) => d.moves.push(M.move({ by: 'x' })));
    assert.equal(st.getItem(Store.KEY), raw);
    assert.ok(s.problem);
  }
  const full = Store.create({ getItem: () => null, setItem: () => { throw new Error('quota'); } }, sample);
  full.change(() => {});
  assert.match(full.problem, /Saving failed/);
});
test('R19 only the data module touches storage', () => {
  for (const f of ['model.js', 'import.js']) assert.doesNotMatch(fs.readFileSync(__dirname + '/../../src/js/core/' + f, 'utf8'), /localStorage/);
  const screens = __dirname + '/../../src/js/screens/';
  assert.equal(fs.readdirSync(screens).map((f) => fs.readFileSync(screens + f, 'utf8')).join('').match(/window\.localStorage/g).length, 1);
});

test('review F1 to F3: the pasted sample keeps inputs whole and flags doubtful moves', () => {
  const r = I.parseNotes(fs.readFileSync(__dirname + '/../fixtures/pasted.txt', 'utf8'), 'Jin', 'Law');
  const of = (n) => r.moves.find((m) => m.number === n);
  assert.equal(of('48').input, 'df+1+2 > 1');
  assert.match(of('48').responses[0] ? of('48').notes : of('48').notes, /then jab twice/);
  assert.equal(of('1'), undefined);
  assert.equal(of('38').input, 'df34');
  assert.ok(of('16').unconfirmed && of('83').unconfirmed);
});
test('review F6: unreadable data is copied as it is, not the sample', () => {
  assert.equal(Store.create(mem({ [Store.KEY]: 'broken' }), sample).exportText(), 'broken');
});
test('review F7 F8: sample notes are labelled, unclear ones flagged', () => {
  assert.ok(sample.notes.every((n) => n.sample));
  assert.equal(sample.notes.filter((n) => n.unconfirmed).length, 2);
  assert.ok(sample.moves.every((m) => m.sample));
});
test('review F9: a table without outer pipes keeps its columns', () => {
  const r = I.parseTable('Move | Input | Startup\n | df+1 | i10').rows[0];
  assert.deepEqual([r.name, r.input, r.frames.Startup], ['', 'df+1', 'i10']);
});
test('STD-010 importing over existing data changes nothing already there', () => {
  const d = M.clone(sample), before = d.moves.map(JSON.stringify);
  const r = I.parseNotes(fs.readFileSync(__dirname + '/../fixtures/pasted.txt', 'utf8'), 'Jin', 'Law');
  d.moves.push(...r.moves);
  assert.deepEqual(d.moves.slice(0, before.length).map(JSON.stringify), before);
});
test('STD-001 STD-002 no remote addresses and no secrets in the app', () => {
  const app = __dirname + '/../../src/';
  const scripts = fs.readdirSync(app + 'js', { recursive: true }).filter((f) => f.endsWith('.js') && !/packs[\\/].*[\\/](characters|matchups)/.test(f)).map((f) => 'js/' + f);
  for (const f of ['index.html', 'css/app.css', ...scripts]) {
    // The Windows app's own channel to itself is the one address allowed.
    const text = fs.readFileSync(app + f, 'utf8').replace('connect-src ipc: http://ipc.localhost;', '');
    assert.doesNotMatch(text, /https?:\/\/|fetch\(|XMLHttpRequest/, f);
    assert.doesNotMatch(text, /AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*KEY|(password|api[_-]?key|secret)\s*[:=]\s*['"]/i, f);
  }
});

test('opening a file replaces the data; a bad file changes nothing', () => {
  const mem = () => { const m = {}; return { getItem: (k) => m[k] || null, setItem: (k, v) => { m[k] = v; } }; };
  const Store = require('../../src/js/core/store.js');
  const sample = require('../fixtures/fixture.js');
  const storage = mem();
  const s = Store.create(storage, sample);
  s.change((d) => d.moves.pop());
  const before = s.exportText();
  assert.ok(s.openFile('nonsense', 'x.json'));
  assert.equal(s.exportText(), before);
  const other = { game: 'tekken8', version: 2, characters: {}, matchups: [] };
  assert.equal(s.openFile(JSON.stringify(other), 'mine.json'), '');
  assert.equal(s.data.moves.length, 0);
  assert.equal(s.dirty(), false);
  assert.equal(Store.create(storage, sample).file, 'mine.json');
});

test('your notes lie over the matching game move; the rest of the list comes from the data', () => {
  const Frames = require('../fixtures/frames.js');
  assert.ok(Object.keys(Frames).length === 43);
  const list = M.movelist(Frames.Law, M.matchup(sample, 'Jin', 'Law'), 'Law', 'Jin');
  const of = (input) => list.find(([m]) => m.input === input);
  assert.equal(of('1,1,1')[0].id, 's14');
  assert.match(of('1,1,1')[1].block, /-12/);
  assert.equal(of('4,3>4')[0].number, '26');
  for (const m of M.matchup(sample, 'Jin', 'Law')) assert.equal(list.filter(([x]) => x === m).length, 1, m.name);
  assert.ok(list.length > 160);
});

test('R32 to R35 suggestions fit the speed, the position and the outcome', () => {
  const { suggest } = require('../../src/js/advice/tekken8/suggest.js');
  const row = (input, level, damage, startup, hit = '+1') => [input, input, level, damage, startup, '', hit];
  const yours = [row('1', 'h', '10', 'i10'), row('df+1', 'm', '13', 'i12'), row('df+2', 'm', '15', 'i14', '+30a'),
    row('ws4', 'm', '16', 'i11'), row('ws1', 'm', '40', 'i13'), row('f,f+2', 'm', '50', 'i12'), row('1,2,3', 'h,h,m', '60', 'i10'), row('df+3', 'm', '30', 'i11')];
  const inputs = (level, block) => suggest({ level, block }, yours).punishes.map((p) => p.input);
  assert.deepEqual(inputs('m', '-12'), ['df+3', 'df+1', '1']);
  assert.deepEqual(inputs('m', '-14'), ['df+2', 'df+3', 'df+1']);
  assert.deepEqual(inputs('m', '-13~-11'), ['df+3', '1']) ;
  assert.deepEqual(inputs('m, l', '-13'), ['ws1', 'ws4']);
  assert.ok(!inputs('m', '-12c').includes('1'));
  const safe = suggest({ level: 'h', block: '+1' }, yours);
  assert.deepEqual([safe.punishes.length, safe.hints, /safe/.test(safe.note)], [0, ['Duck the high hit'], true]);
  assert.deepEqual(suggest({ level: 't', block: '' }, yours).hints, ['Break the throw']);
  assert.match(suggest({ level: 'm', block: '-5' }, yours).note, /none of yours/);
});

test('R40 crushing moves: warned about theirs, offered from yours', () => {
  const { suggest } = require('../../src/js/advice/tekken8/suggest.js');
  const row = (input, tags) => [input, input, 'm', '20', 'i14', '', '', '', '', tags];
  const yours = [row('d+1', 'cs6~'), row('uf+4', 'js9~'), row('df+1+2', 'pc8~'), row('b+1', '')];
  const offered = (level) => suggest({ level, block: '' }, yours).crushes.map((c) => [c.label, c.moves[0].input]);
  assert.deepEqual(offered('h'), [['High crush', 'd+1'], ['Power crush', 'df+1+2']]);
  assert.deepEqual(offered('l'), [['Low crush', 'uf+4']]);
  assert.deepEqual(offered('t'), []);
  assert.ok(suggest({ level: 'm', block: '', tags: 'pc8~' }, []).hints.some((h) => /power crushes/.test(h)));
});

test('R41 homing and the throw break are called out', () => {
  const { suggest } = require('../../src/js/advice/tekken8/suggest.js');
  assert.ok(suggest({ level: 'm', tags: 'hom' }, []).hints.includes('Homing'));
  assert.deepEqual(suggest({ level: 't', notes: '* Homing\n* Throw break: 1 or 2\n* Side switch' }, []).hints, ['Break the throw: 1 or 2']);
});

test('R6 R27 notes made on Moves show in the matchup, matchup notes first', () => {
  const M = require('../../src/js/core/model.js');
  const d = M.empty();
  d.moves.push(M.move({ id: 'any', by: 'Law', input: '1' }), M.move({ id: 'jin', by: 'Law', vs: 'Jin', input: '1' }), M.move({ id: 'other', by: 'Law', vs: 'King', input: '1' }));
  assert.deepEqual(M.matchup(d, 'Jin', 'Law').map((m) => m.id), ['jin', 'any']);
});

test('R41 throw break without a colon, R7 pasted moves of yours are marked', () => {
  const { suggest } = require('../../src/js/advice/tekken8/suggest.js');
  assert.deepEqual(suggest({ level: 't', notes: '* Throw break 1 or 2' }, []).hints, ['Break the throw: 1 or 2']);
  const I = require('../../src/js/core/import.js'), M = require('../../src/js/core/model.js');
  const d = M.empty();
  I.addTable(d, [{ input: '1', frames: {} }], 'Jin', true);
  assert.equal(d.moves[0].mine, true);
});

test('R43 R47 your punish pick and Wavu’s list; step and string notes', () => {
  const { suggest, reason, doThis } = require('../../src/js/advice/tekken8/suggest.js');
  const list = [['standing', 10, '1,1'], ['standing', 12, '3,4'], ['standing', 15, 'uf+4'], ['crouching', 11, 'ws4']];
  const listed = (level, block) => suggest({ level, block }, [], { list }).listed.map((p) => p.input);
  assert.deepEqual(listed('m', '-13'), ['3,4', '1,1']);
  assert.deepEqual(listed('l', '-13'), ['ws4']);
  assert.deepEqual(listed('m', '+2'), []);
  const their = { level: 'm', block: '+2' }, picked = suggest(their, [['b+4', 'Kick']], { pick: 'b+4' });
  assert.deepEqual([picked.pick.input, picked.pick.name, picked.note], ['b+4', 'Kick', '']);
  assert.equal(reason(their, picked).label, 'Your punish pick');
  assert.equal(doThis(their, picked), 'Block it, then punish with b+4');
  assert.match(reason({ level: 'm', block: '-12' }, suggest({ level: 'm', block: '-12' }, [], { list })).text, /Wavu Wiki lists it for -12/);
  assert.deepEqual(suggest({ notes: '* Jail from 1st attack\n* Balcony Break\n* Can be ducked on hit' }, []).hints, ['Jail from 1st attack', 'Can be ducked on hit']);
});

test('R48 React or Read by the first hit; R49 the other ways a string can end', () => {
  const { suggest, followups } = require('../../src/js/advice/tekken8/suggest.js');
  const hint = (level, startup) => suggest({ level, startup }, []).hints[0];
  assert.equal(hint('h', 'i25'), 'React (i25): Duck the high hit');
  assert.match(hint('h', 'i23'), /^Read/);
  assert.match(hint('l', 'i21'), /^Borderline/);
  assert.match(hint('l', 'i20'), /^Read/);
  assert.match(suggest({ level: 'h', startup: 'i20' }, [], {}, 20).hints[0], /^React/);
  assert.equal(hint('l', 'i12~13'), 'Read (i12): Block or parry the low hit');
  // Past the first hit a high is called duckable only where it is known to be.
  assert.equal(hint('m, h', 'i25, i30'), undefined);
  assert.equal(suggest({ level: 'm, h', startup: 'i25', beatenBy: { duck: [{ hits: [2] }] } }, []).hints[0], 'Hit 2: Duck the high hit');
  const rows = [['1,1,1', '', 'h, h, m', '', '', '-12'], ['1,1,2', '', 'h, h, h', '', '', '-6'], ['1,1', '', 'h, h', '', '', '-8']];
  const f = followups(rows, '1,1,1');
  assert.deepEqual([f.after, f.ends.map((e) => e.input + ' ' + e.level)], ['1,1', ['1 mid', '2 high']]);
  assert.match(f.duck, /gamble/);
  assert.equal(followups(rows, '4'), null);
});

test('R48 R49 motions are not strings, buttons keep their +, short data is not guessed', () => {
  const { suggest, followups } = require('../../src/js/advice/tekken8/suggest.js');
  const rows = [['f,F+3', '', 'm'], ['f,F+4', '', 'h'], ['df+3,2,1', '', 'm, h'], ['df+3,2,uf+1+2', '', 'm, h, m']];
  assert.equal(followups(rows, 'f,F+3'), null);
  const f = followups(rows, 'df+3,2,1');
  assert.deepEqual(f.ends.map((e) => e.input + ' ' + e.level), ['1 level not listed', 'uf+1+2 mid']);
  assert.equal(f.duck, '');
  assert.match(suggest({ level: 'l, h', startup: '16, i20' }, []).hints.join(), /Read \(i16\): Block or parry the low/);
});

test('R237 saved session data is still carried: answers stored against each move and brought back', () => {
  const M = require('../../src/js/core/model.js'), Split = require('../../src/js/core/split.js');
  const pack = { characters: [{ name: 'Jin', moves: [] }, { name: 'Law', moves: [{ id: 'lawa', input: 'df+1' }] }] };
  const d = M.empty(), id = 'f:Law:Jin:df+1';
  d.sets = [{ name: 'One', me: 'Jin', them: 'Law', ids: [id], answers: { [id]: ['Block it'] } }];
  const stored = Split.write(d, pack), kept = stored.matchups[0].practice.sets[0];
  assert.deepEqual(Object.keys(kept.answers), kept.ids);
  assert.deepEqual(Split.read(stored, pack).sets, d.sets);
  M.removeMove(d, id);
  assert.deepEqual([d.sets[0].ids, d.sets[0].answers], [[], {}]);
});

test('R186 the answers offered fit the move: nothing to punish or parry unless the data allows it', () => {
  const { options } = require('../../src/js/advice/common/answers.js');
  const S = require('../../src/js/advice/tekken8/suggest.js');
  const yours = [['1', 'Jab', 'h', '5', 'i10', '+1', '+8', '', ''], ['df+1', 'Poke', 'm', '13', 'i13', '-1', '+5', '', '']];
  const rows = new Map(yours.map((r) => [r[0], r]));
  const cards = (data) => {
    const res = S.suggest(data, yours, {}), ways = S.evade(data, yours);
    return options({ move: { responses: [] }, data, advice: { res, ways, mine: [], extras: [], words: (t) => t }, rows, stop: S.stop, damage: S.damage, combo: () => '', rulebook: 'tekken8' });
  };
  const texts = (data) => cards(data).map((c) => c.text);
  // Into -12 the i10 jab fits and the i13 poke does not.
  const punished = texts({ level: 'm', block: '-12' });
  assert.equal(punished[0], '1');
  assert.ok(!punished.includes('df+1'));
  const safe = texts({ level: 'm', block: '+4' });
  assert.equal(safe[0], 'Block it');
  assert.ok(!safe.includes('1') && !safe.includes('df+1') && !safe.includes('Low parry'));
  assert.ok(texts({ level: 'l', block: '-12' }).includes('Low parry'));
  assert.ok(!texts({ level: 'l', block: '-12', notes: '* Unparryable' }).includes('Low parry'));
  assert.ok(!texts({ level: 'm', block: '-5', tags: 'hom' }).some((t) => t.startsWith('Sidestep')));
  assert.equal(cards({ level: 'm' }).find((c) => c.text === 'Block it').unverified, true);
});

test('R188 a move you can’t punish offers what to try next, with what beats it', () => {
  const { options } = require('../../src/js/advice/common/answers.js');
  const rows = new Map([['1', ['1', 'Jab', 'h', '5', 'i10', '+1', '+8', '', '']]]);
  const cards = (block) => options({ move: { responses: [] }, data: { level: 'm', block }, advice: { res: null, ways: [], mine: [], extras: [], words: (t) => t },
    rows, stop: () => 'Block it', damage: (d) => d, combo: () => '', rulebook: 'tekken8', crushes: [{ input: 'd+1', name: 'Crush' }] });
  const plus = cards('+1');
  assert.deepEqual(plus.map((c) => c.text), ['Block it', 'Block, then 1', 'Block, then sidestep', 'Block, then back dash (b,b)', 'Block, then duck', 'Block, then d+1']);
  assert.match(plus[1].risk, /i11/);
  assert.ok(!cards('-12').some((c) => c.text.startsWith('Block, then')));
});

test('R190 a throw that punishes a blocked Rage Art is not said to be breakable', () => {
  const { options } = require('../../src/js/advice/common/answers.js');
  const card = options({ move: { responses: [] }, data: { level: 'm', block: '-18', tags: 'ra rbr' }, rows: new Map(), stop: () => 'Block it', damage: (d) => d, combo: () => '', rulebook: 'tekken8',
    advice: { res: { minus: 18, punishes: [], listed: [], throws: [{ input: '1+3', name: 'Throw', frames: '12', slowest: 12, damage: 35, note: 'Can be broken with 1', risk: '' }] }, ways: [], mine: [], extras: [], words: (t) => t } }).find((c) => c.text === '1+3');
  assert.equal(card.risk, 'Can’t be broken');
  assert.doesNotMatch(card.why, /broken with/);
});

test('R191 Tekken: the further ahead they are, the less is offered; a high throw can be ducked', () => {
  const { options } = require('../../src/js/advice/common/answers.js');
  const rows = new Map([['1', ['1', 'Jab', 'h', '5', 'i10', '+1', '+8', '', '']]]);
  const texts = (data, rulebook = 'tekken8') => options({ move: { responses: [] }, data, advice: { res: null, ways: [], mine: [], extras: [], words: (t) => t },
    rows, stop: (l) => (l === 't' ? 'Break it' : 'Block it'), damage: (d) => d, combo: () => '', rulebook }).map((c) => c.text);
  assert.deepEqual(texts({ level: 'm', block: '+6' }), ['Block it', 'Block, then back dash (b,b)', 'Block, then duck']);
  assert.deepEqual(texts({ level: 'm', block: '+9' }), ['Block it']);
  assert.ok(texts({ level: 'th' }).includes('Duck it'));
  assert.ok(!texts({ level: 'tm' }).includes('Duck it'));
  assert.ok(!texts({ level: 'th' }, 'sf6').includes('Duck it'));
});

test('R53 to R55 responses name real moves; grounded notes; knockdowns', () => {
  const { refs, grounded, COMMON } = require('../../src/js/advice/tekken8/suggest.js');
  const rows = [['uf+2', 'Kick', 'm', '20', 'i15', '-13', '+20d', '', ''], ['1', 'Jab', 'h', '7', 'i10', '+1', '+8', '', '* Can hit grounded']];
  assert.deepEqual(refs('Block, throw uf+2 then 1.', rows).map((r) => [r.input, r.down]), [['uf+2', true], ['1', false]]);
  assert.deepEqual(refs('the 2nd kick', rows), []);
  assert.deepEqual(grounded(rows), [{ input: '1', name: 'Jab', note: 'Can hit grounded' }]);
  assert.ok(COMMON.includes('Sidestep left'));
});

test('R56 glossary words are found in text, and only whole words', () => {
  const { split, terms } = require('../../src/js/ui/terms.js');
  const words = (t) => split(t).filter(Array.isArray).map(([w, i]) => w + '=' + terms[i][0]);
  assert.deepEqual(words('Duck the high hit, i15, -12 on block'), ['high=Level', 'i15=Startup', 'on block=On block']);
  assert.deepEqual(words('highlight already spread'), []);
  assert.equal(split('a low crush').join(''), split('a low crush').join(''));
  assert.deepEqual(words('a low crush'), ['low crush=Crush']);
});

test('R61 Learn first: safe quick pokes, then safe, then punishers, then the rest', () => {
  const { learnRank } = require('../../src/js/advice/tekken8/suggest.js');
  const rank = (input, block, startup, damage = '10', hit = '+1') => learnRank({ level: 'm', block, startup, damage, hit }, input);
  const order = [rank('df+1', '-3', 'i13'), rank('df+4', '-9', 'i15'), rank('f+3', '+4', 'i20'), rank('df+2', '-12', 'i15', '13', '+30a'), rank('H.1', '+1', 'i10')];
  assert.deepEqual(order.map((n) => Math.floor(n / 1000)), [1, 1, 2, 3, 4]);
  assert.ok(order[0] < order[1]);
  assert.equal(Math.floor(rank('b+1', '-12~-8', 'i12') / 1000), 4);
});

test('R62 to R64 the layout is minimal by default, and what to do is one line', () => {
  const L = require('../../src/js/ui/layout.js');
  const d = {};
  assert.ok(!L.shows(d, 'top.combos') && !L.shows(d, 'all.links'));
  L.toggle(d, 'top.combos', true);
  assert.ok(L.shows(d, 'top.combos') && !L.shows(d, 'all.links'));
  const { suggest, doThis } = require('../../src/js/advice/tekken8/suggest.js');
  const yours = [['1,2', 'x', 'h', '10', 'i10', '', '+1']];
  const say = (level, block) => doThis({ level, block }, suggest({ level, block }, yours));
  assert.equal(say('h, h, m', '-12'), 'Block it, then punish with 1,2');
  assert.equal(say('h', '+1'), 'Duck it, or block. It is safe, so don’t punish');
  assert.equal(say('t', ''), 'Break the throw');
  assert.equal(say('l', '-5'), 'Block low. None of your moves is fast enough to punish');
});

test('R72 punishable means -10 or worse on block, and never a throw', () => {
  const { punishable, stop } = require('../../src/js/advice/tekken8/suggest.js');
  const is = (block, level = 'm') => punishable({ level, block });
  assert.deepEqual([is('-10'), is('-13~12'), is('-9'), is('+1'), is(''), is('-12', 't')], [true, true, false, false, false, false]);
  assert.deepEqual([stop('h'), stop('m, l'), stop('t')], ['Duck it, or block', 'Block low', 'Break the throw']);
});

test('R79 the places a string can be cut short', () => {
  const { stops } = require('../../src/js/advice/tekken8/suggest.js');
  assert.deepEqual([stops('1,1,1'), stops('f,F+3'), stops('df+1')], [['1,1', '1'], [], []]);
});

test('R81 ducking and sidestepping are offered as far as the data says', () => {
  const { evade } = require('../../src/js/advice/tekken8/suggest.js');
  assert.deepEqual(evade({ level: 'h, h, m' }), []);
  const row = (input, dmg, hit) => [input, '', 'm', dmg, 'i14', '', hit, '', '', ''];
  const yours = [row('ws3', '20', '+10g'), row('ws2', '14', '+39a'), row('ws4,4', '28', '+4')];
  assert.deepEqual(evade({ level: 'h, h, m, h', beatenBy: { duck: [{ hits: [4] }] } }, yours), [['Duck hit 4', 'your mark', 'ws2', true]]);
  assert.deepEqual(evade({ level: 'h' }), [['Duck it', '', undefined, false]]);
  assert.deepEqual(evade({ level: 'm', tags: 'hom', notes: '* Has good left sidestep tracking\n* Sidesteps to the right' }), [['Homing', ''], ['Tracks left', '']]);
  assert.deepEqual(evade({ level: 'm, m', notes: '* Whiffs vs SSL, SWL and SWR from 1st block' }), [['Sidestep left hit 2', '']]);
  assert.deepEqual(evade({ level: 't' }), []);
  // Bryan's Anaconda Rage: stepped either way after the 2nd hit, and interruptible.
  const jab = [['1', 'Jab', 'h', '5', 'i10', '', '+8', '', '', '']];
  const anaconda = evade({ level: 'm, h, m', tags: 'stp:SS intr:10', notes: '* Interrupt with i10 from 2nd block\n* Whiffs vs SS, SW from 2nd block' }, jab).map((w) => [w[0], w[2]]);
  assert.deepEqual(anaconda, [['Sidestep hit 3', undefined], ['Interrupt after hit 2', '1']]);
});

test('R84 moves group by stance as in the game, and filter and sort by any value', () => {
  const C = require('../../src/js/core/catalog.js'), F = require('../fixtures/frames.js').Law;
  const g = (c) => { const r = F.find((x) => x[0] === c); return { level: r[2], damage: r[3], startup: r[4], block: r[5], hit: r[6], counter: r[7], tags: r[9], recovery: r[10], into: r[12] }; };
  assert.deepEqual(['H.2+3', '1', 'ws4', 'DSS.1', 'BT.1'].map((c) => C.section(c, g(c))),
    ['Heat and Rage', 'Standing', 'While standing up (ws)', 'Dragon Sign Stance (DSS)', 'Back turned (BT)']);
  assert.equal(C.section('x', undefined), 'Your own moves');
  assert.ok(C.passes(g('1,1,1'), { property: 'he', block: 'punish' }) && !C.passes(g('1'), { block: 'punish' }));
  assert.ok(C.passes(g('1,1,2'), { into: 'DSS', startup: '10' }) && !C.passes(g('1,1,2'), { level: 'l' }));
  assert.equal(C.values(g('1,1,2')).recovery, 24);
  assert.match(C.words('1', { level: 'm', tags: 'stp:SSR hom' }), /Homing[\s\S]*Sidestep right[\s\S]*side steppable/);
  assert.doesNotMatch(C.words('1', { level: 'm', tags: 'hom', notes: '* Has good right sidestep tracking' }), /sidestep|side step/i);
  assert.ok(C.passes({ tags: 'stp:SS' }, { step: 'any' }) && !C.passes(g('1'), { step: 'any' }));
});

test('R89 R103 your follow-up after a duck or sidestep, with your combo', () => {
  const { evade } = require('../../src/js/advice/tekken8/suggest.js');
  const combo = (input) => ({ 'd+3+4': 'df+2, 4' })[input];
  const their = { level: 'm, h, m', notes: '* Whiffs vs SS, SW from 2nd block' };
  const step = evade(their, [], 'd+3+4', combo).find((w) => w[0] === 'Sidestep hit 3');
  assert.deepEqual([step[2], step[4]], ['d+3+4', 'df+2, 4']);
  // None of yours is guessed after a step.
  assert.equal(evade(their, [], undefined, combo)[0][2], undefined);
});

test('R93 the reason matches why the answer was picked', () => {
  const { suggest, reason } = require('../../src/js/advice/tekken8/suggest.js');
  const why = (their, yours = []) => reason(their, suggest(their, yours));
  const row = (input, start, onHit) => [input, input, 'm', '20', start, '-5', onHit];
  const their = { level: 'm', block: '-12' };
  assert.deepEqual(why(their, [row('b+1,2', 'i12', '+5')]), { label: 'Best punish', text: 'You have 12 frames after blocking. b+1,2 starts in 12 and does the most damage of the quick moves checked.' });
  assert.match(why(their, [row('df+2', 'i12', '+30a')]).text, /and launches\.$/);
  assert.match(why(their, [row('df+4', 'i12', '+9d')]).text, /and knocks down\.$/);
  assert.equal(why({ level: 'm', block: '+3' }).text, '+3 on block: safe, don’t punish.');
  assert.match(why(their, [row('f+4', 'i30', '+5')]).text, /none of yours is fast enough/);
  assert.match(why({ level: 'h', block: '' }).text, /ducking makes it miss/);
  assert.equal(why({ level: 'm', block: '' }), null);
  // The requirement's example, on the real frame data.
  const F = require('../fixtures/frames.js'), rage = F.Bryan.find((r) => r[0] === '3,3,4');
  assert.match(why({ level: rage[2], block: rage[5] }, F.Jin).text, /^You have 12 frames after blocking\. \S+ starts in \d+ and/);
});

test('R95 to R98 throws are offered as a gamble', () => {
  const { suggest } = require('../../src/js/advice/tekken8/suggest.js');
  const t = (input, start, dmg, notes = '* Throw break 1+2', level = 't') => [input, input, level, dmg, start, '', '', '', notes];
  const yours = [t('uf+1+2', 'i12', '40'), t('1+3', 'i12~14', '35', 'Throw break 1 or 2'), t('Back throw', 'i12', '50'), t('(Back Throw)', 'i12', '55'), t('db+1+3', 'i20', '60')];
  const at = (block, level = 'm', tags) => suggest({ level, block, tags }, yours).throws;
  assert.deepEqual(at('-14').map((x) => [x.input, x.note]), [['uf+1+2', 'Can be broken with 1+2'], ['1+3', 'Can be broken with 1 or 2']]);
  assert.deepEqual(at('-12').map((x) => x.input), ['uf+1+2']);
  assert.match(at('-14', 'm', 'pc')[0].note, /after a power crush$/);
  assert.equal(at('-5').length, 0);
  assert.equal(at('-14', 'l').length, 0);
  assert.match(at('+4')[0].risk, /They are \+4/);
  assert.equal(at('+4')[0].input, 'uf+1+2');
  assert.equal(at('+4c').length, 0);
  assert.equal(at('-9~+6').length, 0);
  assert.equal(suggest({ level: 'm', block: '-14' }, [t('2+4', 'i12', '40(45)/70,5', '* Throw break: 1+2\n* Unbreakable during Heat')]).throws[0].note, 'Can be broken with 1+2');
  // On the real data.
  const F = require('../fixtures/frames.js'), rage = F.Bryan.find((r) => r[0] === '3,3,4');
  assert.ok(suggest({ level: rage[2], block: rage[5] }, F.Jin).throws.length);
});

test('R70 save your colours as a theme and pick it again', () => {
  const L = require('../../src/js/ui/layout.js');
  const d = { colors: { text: '#ff0000' } };
  assert.equal(L.themeName(d), null);
  L.saveTheme(d, 'Red');
  assert.equal(L.themeName(d), 'Red');
  L.useTheme(d, '');
  assert.equal(L.themeName(d), '');
  L.useTheme(d, 'Red');
  assert.equal(d.colors.text, '#ff0000');
  L.removeTheme(d, 'Red');
  assert.deepEqual([d.themes, L.themeName(d)], [{}, null]);
});

const frames = require('../fixtures/frames.js');
const upgrade = (d) => M.renamed(d, frames);
const oldBackup = () => fs.readFileSync(__dirname + '/../fixtures/old-backup.json', 'utf8');

test('R99 R108 moves come from Wavu for all 43 characters, with the date and listed patch', () => {
  assert.equal(Object.keys(frames).length, 43);
  assert.ok(Object.values(frames).every((rows) => rows.length > 80));
  assert.match(frames.source.fetched, /^\d{4}-\d\d-\d\d$/);
  assert.match(frames.source.patch, /^\d+(\.\d+)+$/);
  assert.ok(Object.values(frames.punishers).flat().every(([, f, input]) => f > 0 && input));
  const rush = frames.Law.find((r) => r[0] === '1,1,1');
  assert.deepEqual([rush[1], rush[2], rush[3], rush[5]], ['Furious Rush', 'h, h, m', '5, 5, 20', '-12']);
  // No markup or entities get through.
  const text = Object.values(frames).flat().flatMap((r) => [...r.slice(0, 13), ...Object.values(r[14])]);
  assert.deepEqual(text.filter((v) => /<\/?[a-z]+[^<>]*>|&lt;|&amp;|\[\[|\{\{|UNIQ/i.test(v)), []);
});
test('R100 nothing of TekkenDocs or a video is shipped', () => {
  for (const f of ['src/index.html', 'README.md', ...fs.readdirSync(__dirname + '/../../src/js', { recursive: true }).filter((x) => x.endsWith('.js')).map((x) => 'src/js/' + x)]) {
    assert.doesNotMatch(fs.readFileSync(__dirname + '/../../' + f, 'utf8'), /tekkendocs|rbnorway|youtu\.?be|player guide/i, f);
  }
  assert.ok(!fs.existsSync(__dirname + '/../../src/js/core/guides.js'));
});
test('R101 a backup from the old app loads with nothing lost, renamed commands matched', () => {
  const before = JSON.parse(oldBackup());
  const s = Store.create(mem(), sample, upgrade);
  assert.equal(s.openFile(oldBackup(), 'old.json'), '');
  const d = s.data;
  assert.equal(d.moves.length, before.moves.length);
  assert.deepEqual(d.moves.map((m) => [m.id, m.responses, m.notes]), before.moves.map((m) => [m.id, m.responses, m.notes]));
  assert.deepEqual([d.notes, d.react, d.layout], [before.notes, before.react, before.layout]);
  assert.equal(d.focus.length, before.focus.length);
  assert.deepEqual(d.frames.Claudio['b+4,3,STB.2'], { block: '-14', after_Jin: 'CD.df+1' });
  assert.deepEqual(d.frames.Jin['CD.DF+4'], { startup: 'i13' });
  // Every tick, set entry and noted move finds its move again.
  const list = M.movelist(frames.Claudio, M.matchup(d, 'Jin', 'Claudio'), 'Claudio', 'Jin');
  const ids = new Set(list.filter(([, g]) => g).map(([m]) => m.id));
  for (const id of d.sets[0].ids) assert.ok(ids.has(id), id);
  assert.ok(list.find(([m]) => m.input === 'd+1,STB.2')[1], 'noted move has its frames');
  assert.ok(list.some(([m, g]) => !g && m.id === 'mine1'), 'unmatched note is kept');
  // Loading again changes nothing.
  assert.deepEqual(M.renamed(M.clone(d), frames), d);
  // The sample is as it was.
  assert.deepEqual(M.renamed(M.clone(sample), frames), sample);
});
test('R101 a tick with no new match stays, as one of your moves', () => {
  const d = M.empty();
  d.focus = ['f:Law:Jin:zz+9'];
  d.frames = { Law: { 'zz+9': { block: '-1' } } };
  M.renamed(d, frames);
  assert.deepEqual([d.focus, d.moves.map((m) => [m.id, m.input]), d.frames.Law['zz+9']], [['f:Law:Jin:zz+9'], [['f:Law:Jin:zz+9', 'zz+9']], { block: '-1' }]);
});
test('R107 what you type is checked, and survives a backup', () => {
  const a = Store.create(mem(), sample, upgrade);
  a.change((d) => {
    d.frames = { Jin: { 'b+1,2': { combo: 'df+1\n1,2', key: '1' } }, Law: { '1,1,1': { advice: 'duck', punish_Jin: 'b+1,2', after_Jin: 'ws2' } } };
    d.notes.push({ id: 't1', kind: 'tips', me: '', them: 'Law', text: 'Wait him out' });
  });
  const b = Store.create(mem(), sample, upgrade);
  assert.equal(b.openFile(a.exportText(), 'a.json'), '');
  assert.equal(b.exportText(), a.exportText());
  for (const bad of [{ frames: { Law: { 1: { combo: 5 } } } }, { frames: { Law: null } }, { frames: [] }, { notes: [{ kind: 'tips', text: 'x' }] }]) {
    assert.match(b.openFile(JSON.stringify({ ...M.empty(), ...bad }), 'x.json'), /not an FGC Lab backup/);
  }
});
test('R109 the rest of what Wavu records is carried, searched, filtered and sorted', () => {
  const C = require('../../src/js/core/catalog.js');
  const data = M.movelist(frames.Law, [], 'Law', '').map(([, g]) => g);
  for (const k of ['total', 'reach', 'left', 'right', 'crush', 'alias', 'alt', 'num']) {
    assert.ok(Object.values(frames).some((rows) => rows.some((r) => r[14][k])), k);
  }
  const far = data.find((g) => C.values(g).total);
  assert.ok(C.passes(far, { total: '60' }) || C.values(far).total > 60);
  assert.ok(C.passes({ reach: '2.60', left: '12' }, { reach: '2.5', tracking: 'left' }));
  assert.ok(!C.passes({}, { reach: '2' }) && !C.passes({ right: '5' }, { tracking: 'right' }));
  assert.match(C.words('1', { level: 'h', alias: 'Magic 4', reach: '2.60' }), /Magic 4[\s\S]*2\.60|2\.60[\s\S]*Magic 4/);
});
test('R101 a renamed command inside your answer is rewritten; words are left alone', () => {
  const d = M.empty();
  d.moves = [M.move({ id: 'a', by: 'Claudio', vs: 'Jin', input: 'df+1', responses: [{ text: 'duck (f,n,d,df+1), then ws2. Snake parry', alt: 'f,n,d,DF+4' }] })];
  M.renamed(d, frames);
  assert.deepEqual(d.moves[0].responses, [{ text: 'duck (CD.df+1), then ws2. Snake parry', alt: 'CD.DF+4' }]);
});
test('R109 recovery text is not dropped', () => {
  const states = new Set(Object.values(frames).flat().map((r) => r[11]));
  assert.ok(states.has('1SS') && states.has('FDFA'), [...states].join(' '));
});

test('saved data under an earlier app name is moved across with nothing lost', () => {
  const m = new Map(), st = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } };
  const data = { ...Store.create(mem(), sample).data, guide: 'mine' };
  const raw = JSON.stringify({ data, rev: 3, exportedRev: 1, file: 'a.json' });
  m.set('someone-else', 'not json'); m.set('earlier', raw); m.set('earlier-view', '{"a":1}');
  const s = Store.create(st, sample);
  assert.equal(s.data.guide, 'mine');
  assert.equal(s.rev, 3);
  assert.deepEqual(s.view(), { a: 1 });
  assert.equal(st.getItem('earlier'), null);
  assert.equal(st.getItem('someone-else'), 'not json');
  const full = { ...st, setItem: () => { throw new Error('quota'); } };
  m.clear(); m.set('earlier', raw);
  Store.create(full, sample);
  assert.equal(st.getItem('earlier'), raw);
});

test('R122 the pack holds each string hit once and rebuilds the same moves', () => {
  const Pack = require('../../src/js/core/pack.js'), pack = require('../../src/js/core/games.js').built.tekken8.moves, Frames = require('../fixtures/frames.js');
  assert.equal(Pack.check(pack), '');
  const law = pack.characters.find((c) => c.name === 'Law');
  assert.ok(law.moves.some((m) => m.follows && m.input.startsWith(',')));
  assert.ok(law.moves.every((m) => !m.follows || Frames.Law.some((r) => r[0] === m.follows)));
  // tests/commands.json is every full command the one-file pack rebuilt. A refresh that drops moves updates it.
  const before = require('../fixtures/commands.json'), now = Pack.rows(pack);
  assert.equal(Object.values(before).flat().length, 6679);
  for (const [name, commands] of Object.entries(before)) {
    const held = new Set((now[name] || []).map((r) => r[0]));
    assert.deepEqual(commands.filter((c) => !held.has(c)), [], name);
  }
});
test('R115 a damaged pack is refused with a reason', () => {
  const Pack = require('../../src/js/core/pack.js');
  for (const bad of [null, {}, { pack: 1, id: 'x', characters: [{ name: 'A' }] }, { pack: 1, id: 'x', characters: [{ name: 'A', moves: [{ input: 1 }] }] }]) assert.ok(Pack.check(bad));
});

test('review F1: the import script can refresh a pack that is already there', () => {
  const os = require('os'), path = require('path'), { execFileSync } = require('child_process');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pack-'));
  fs.mkdirSync(path.join(dir, 'scripts'));
  fs.mkdirSync(path.join(dir, 'src/js/packs'), { recursive: true });
  for (const f of ['frames.py', 'packfile.py']) fs.copyFileSync(__dirname + '/../../scripts/' + f, path.join(dir, 'scripts', f));
  const row = (id, input, parent) => ({ id: 'Law-' + id, input, name: id, target: 'h', damage: '5', startup: 'i10', parent: parent && 'Law-' + parent });
  const source = { fetched: '2026-01-01', patch: '', patched: '', punishers: {}, rows: [row('1', '1'), row('1,2', ',2', '1'), row('1,2,3', ',3', '1,2')] };
  fs.writeFileSync(path.join(dir, 'source.json'), JSON.stringify(source));
  const run = () => execFileSync('python3', ['-B', 'scripts/frames.py', 'source.json'], { cwd: dir, encoding: 'utf8' });
  run();
  assert.doesNotMatch(run(), /lost from/);
  fs.rmSync(dir, { recursive: true });
});

const Games = require('../../src/js/core/games.js'), Pack = require('../../src/js/core/pack.js'), C = require('../../src/js/core/catalog.js');
const sf6 = require('../../src/js/advice/sf6/rules.js'), sfMoves = Pack.rows(Games.built.sf6.moves);
const sfGame = (rows, input) => M.movelist(rows, [], 'x', '').find(([m]) => m.input === input)[1];

test('R112 R117 Street Fighter 6 is preloaded, built from SuperCombo and credited', () => {
  assert.deepEqual([Games.FIRST, Object.keys(Games.built)], ['tekken8', ['tekken8', 'sf6']]);
  assert.equal(Pack.check(Games.built.sf6.moves), '');
  assert.equal(Pack.check(Games.built.tekken8.moves), '');
  assert.equal(Object.keys(sfMoves).length, 32);
  assert.ok(Object.values(sfMoves).every((rows) => rows.length > 30));
  assert.deepEqual([sfMoves.source.name, sfMoves.source.licence], ['SuperCombo Wiki', 'CC BY-SA 4.0']);
  // No markup, address or blank marker gets through, and each command is one of a kind.
  const all = JSON.stringify(Games.built.sf6.moves);
  assert.doesNotMatch(all, /https?:|\{\{|\[\[|<\/?[a-z]+[ >\/]|\\u003c\/?span|File:/i);
  for (const [name, rows] of Object.entries(sfMoves)) assert.equal(new Set(rows.map((r) => M.command(r[0]))).size, rows.length, name);
});
test('R123 R121 a minus Street Fighter move gets a punish and a reason, and nothing is guessed', () => {
  const their = sfGame(sfMoves.Ken, '2HK'), res = sf6.suggest(their, sfMoves.Ryu);
  assert.ok(res.punishes.length && res.punishes.every((p) => p.frames <= res.minus));
  assert.ok(res.punishes[0].starter, 'a move that can be cancelled comes first');
  assert.match(sf6.reason(their, res).text, new RegExp(`You have ${res.minus} frames after blocking.*\\(.+\\).*may not reach`));
  assert.match(sf6.doThis(their, res), /^Block low, then punish with .+ \(.+\)$/);
  // No block value, no punish.
  const bare = sf6.suggest({ level: 'm' }, sfMoves.Ryu);
  assert.deepEqual([bare.punishes, bare.groups.safe, bare.groups.reward, bare.groups.gamble, sf6.reason({ level: 'm' }, bare)], [[], [], [], [], null]);
  assert.equal(sf6.startup('3+8'), null);
  assert.equal(sf6.startup('210 (total)'), null);
  assert.equal(sf6.damage('400x2 (1000)'), 800);
  // 3 minus is safe: nothing starts in 3.
  assert.ok(!sf6.punishable({ level: 'm', block: '-3' }) && sf6.punishable({ level: 'm', block: '-4' }) && !sf6.punishable({ level: 'm', block: '-6(+3)' }));
});
test('R123 R125 Street Fighter keeps to the basics: Drive Impact, jumps, grabs and blocking', () => {
  const drive = sfGame(sfMoves.Ken, 'HPHK'), di = sf6.suggest(drive, sfMoves.Ryu);
  assert.ok(di.groups.reward.some((x) => x.input === 'HPHK'));
  assert.equal(di.first, 'Answer with your own Drive Impact');
  const jump = sf6.suggest(sfGame(sfMoves.Ken, 'j.HK'), sfMoves.Ryu);
  assert.deepEqual(jump.punishes, []);
  assert.ok(jump.groups.reward.some((x) => x.input.startsWith('623') && /Anti-air/.test(x.why)));
  assert.equal(sf6.suggest(sfGame(sfMoves.Ken, 'LPLK'), sfMoves.Ryu).first, 'Tech the throw: LP and LK');
  // Nothing beyond the basics is offered: no knockdown, string or rush ideas.
  const plain = sf6.suggest({ level: 'm, m', block: '-2', hit: 'KD +30', tags: 'driverush' }, sfMoves.Ryu);
  assert.deepEqual(Object.values(plain.groups).flat(), []);
  const R = require('../../src/js/advice/common/rules.js');
  assert.deepEqual(R.listed('sf6').map((r) => r.id), ['punish', 'highlow', 'tech', 'antiair', 'impact', 'react', 'miss']);
});
test('R120 nothing Tekken is said in Street Fighter, for any move of any character', () => {
  const ryu = sfMoves.Ryu;
  for (const [name, rows] of Object.entries(sfMoves)) {
    for (const [m, g] of M.movelist(rows, [], name, 'Ryu')) {
      const res = sf6.suggest(g, ryu);
      const said = JSON.stringify([res, sf6.reason(g, res), sf6.doThis(g, res), sf6.evade(g, ryu), sf6.followups(rows, m.input), sf6.stops(m.input)]);
      assert.doesNotMatch(said, /side ?step|side ?walk|while standing|duck|homing|Heat|Rage|low parry/i, `${name} ${m.input}`);
    }
  }
  const game = Games.of('sf6'), catalog = C.for(game, sf6);
  assert.ok(!catalog.FILTERS.some(([k]) => ['step', 'tracking'].includes(k)));
  assert.equal(catalog.section('5LP', sfGame(ryu, '5LP')), 'Normals');
  assert.ok(catalog.passes(sfGame(ryu, 'HPHK'), { property: 'driveimpact' }));
  assert.equal(C.for(Games.of('tekken8'), null), C);
  require('../../src/js/ui/terms.js').use(game.terms);
  assert.ok(!require('../../src/js/ui/terms.js').split('sidestep and heat').some(Array.isArray));
  require('../../src/js/ui/terms.js').use();
});
test('R113 R114 each game keeps its own data, and older data is never taken from another game', () => {
  const storage = mem();
  const tk = Store.create(storage, sample);
  tk.change((d) => { d.react = 21; });
  const other = Store.create(storage, M.empty(), undefined, { id: 'sf6' });
  assert.equal(other.data.moves.length, 0);
  other.change((d) => { d.react = 18; });
  assert.equal(Store.create(storage, sample).data.react, 21);
  assert.deepEqual([Store.KEY, other.key], ['matchup-data', 'matchup-data:sf6']);
  // With no Tekken entry, the start-up step leaves every matchup- entry alone.
  const listable = () => { const m = new Map(); return { get length() { return m.size; }, key: (i) => [...m.keys()][i], getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; };
  const only = listable();
  Store.create(only, M.empty(), undefined, { id: 'sf6' }).change((d) => { d.react = 18; });
  const held = only.getItem('matchup-data:sf6');
  assert.equal(Store.create(only, sample).data.react, undefined);
  assert.deepEqual([only.getItem('matchup-data:sf6'), only.getItem('matchup-data')], [held, null]);
  // A backup says which game it is, and another game's is refused by this one.
  assert.equal(JSON.parse(other.exportText()).game, 'sf6');
  assert.match(tk.openFile(other.exportText(), 'x.json'), /another game/);
  assert.equal(Games.read(oldBackup()).game, 'tekken8');
});
const listed = () => { const m = new Map(); return { m, get length() { return m.size; }, key: (i) => [...m.keys()][i], getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; };
// The four calls store.js makes of the browser's database.
const fakeDb = (init = []) => { const m = new Map(init.map((p) => [p.id, p])), copy = (x) => x && JSON.parse(JSON.stringify(x)); return { m, all: async () => [...m.values()].map(copy), get: async (id) => copy(m.get(id)), put: async (p) => { m.set(p.id, copy(p)); }, delete: async (id) => { m.delete(id); } }; };
test('R116 a load into another game can be put back, and packs are listed', async () => {
  const storage = listed(), db = fakeDb(), shelf = await Store.shelf(storage, db);
  const pack = { pack: 1, id: 'mine', characters: [] };
  const held = Store.capture(shelf, storage, 'mine');
  await shelf.put(pack);
  Store.create(storage, M.empty(), undefined, { id: 'mine', pack }).change((d) => { d.react = 9; });
  assert.deepEqual(shelf.list(), [pack]);
  assert.ok(Store.hasData(storage, 'mine') && db.m.has('mine') && !storage.getItem('matchup-pack:mine'));
  await Store.putBack(shelf, storage, held);
  assert.deepEqual([shelf.list(), db.m.size, Store.hasData(storage, 'mine'), Store.chosen(storage)], [[], 0, false, 'tekken8']);
});
test('step 4 packs already in local storage move to the database, and are removed only once read back', async () => {
  const pack = { pack: 1, id: 'sf6-copy', name: 'Mine', characters: [{ name: 'A', moves: [{ input: '5LP', extra: { x: 'é' } }] }] };
  const before = () => { const storage = listed(); storage.setItem('matchup-pack:sf6-copy', JSON.stringify(pack)); storage.setItem('matchup-data:sf6-copy', 'notes'); return storage; };
  const storage = before(), db = fakeDb(), shelf = await Store.shelf(storage, db);
  assert.deepEqual([db.m.get('sf6-copy'), shelf.get('sf6-copy'), shelf.database], [pack, pack, true]);
  assert.deepEqual([...storage.m], [['matchup-data:sf6-copy', 'notes']]);
  // Refused, or not read back as written: the old entry stays.
  for (const broken of [{ ...fakeDb(), put: async () => { throw new Error('full'); } }, { ...fakeDb(), get: async () => undefined }]) {
    const kept = before(), held = await Store.shelf(kept, broken);
    assert.deepEqual([held.get('sf6-copy'), JSON.parse(kept.getItem('matchup-pack:sf6-copy'))], [pack, pack]);
  }
  // One saved while there was no database is newer than the database's, and replaces it.
  const old = fakeDb([{ ...pack, name: 'Old' }]);
  assert.equal((await Store.shelf(before(), old)).get('sf6-copy').name, 'Mine');
  assert.equal(old.m.get('sf6-copy').name, 'Mine');
});
test('step 4 without a database packs stay in local storage, as before', async () => {
  const storage = listed();
  assert.equal(await Store.openDb(undefined), null);
  assert.equal(await Store.openDb({ open: () => ({}) }, 5), null);
  const shelf = await Store.shelf(storage, null);
  await shelf.put({ pack: 1, id: 'mine', characters: [] });
  assert.deepEqual([shelf.database, !!storage.getItem('matchup-pack:mine'), shelf.list().length], [false, true, 1]);
  storage.setItem = () => { throw new Error('full'); };
  await assert.rejects(shelf.put({ pack: 1, id: 'other', characters: [] }));
  assert.equal(shelf.get('other'), undefined);
  await shelf.drop('mine');
  assert.deepEqual([shelf.list(), storage.m.has('matchup-pack:mine')], [[], false]);
});
test('R115 R116 a file is a backup, a pack or neither, and a pack carries its game', () => {
  assert.match(Games.read('nope').error, /not an FGC Lab backup or game pack/);
  assert.match(Games.read('{"pack":1,"id":"x","characters":[{"name":"__proto__","moves":[]}]}').error, /damaged/);
  assert.match(Games.read('{"pack":1,"id":"Bad Id","characters":[]}').error, /not a game pack/);
  assert.match(Games.read('{"pack":1,"id":"x","characters":[{"name":"A","moves":[{"input":"1","extra":{"a":{}}}]}]}').error, /damaged/);
  const game = Games.of('sf6'), out = Games.toPack(game, M.empty());
  const found = Games.read(JSON.stringify(out));
  assert.deepEqual([found.kind, found.pack.id, found.pack.name, !!found.data], ['pack', 'sf6-copy', 'Street Fighter 6 (copy)', true]);
  assert.ok(Games.preloaded('sf6') && !Games.preloaded('sf6-copy') && !Games.preloaded('toString'));
  const copy = Games.of(found.pack.id, found.pack);
  assert.deepEqual([copy.rules.rulebook, Object.keys(Pack.rows(copy.moves)).length, copy.defaults], ['sf6', 32, { me: 'Ryu', them: 'Ken' }]);
  // A pack with no rules it knows gets the shared advice: no sidestep, and no screens from the file.
  const made = Games.of('mine', { pack: 1, id: 'mine', characters: [{ name: 'A', moves: [] }], terms: [['x', 'y', '(a+)+']] });
  assert.deepEqual([made.rules.rulebook, made.terms, made.defaults], ['shared', [], { me: 'A', them: 'A' }]);
});

const sfSaid = (name, input) => sf6.suggest(sfGame(sfMoves[name], input), sfMoves.Ryu);

test('review F4 a grab that only catches you in the air is never answered with a jump', () => {
  for (const [name, input] of [['Zangief', 'j.360+K'], ['Zangief', 'j.360+KK'], ['Zangief', '236236K'], ['Kimberly', 'j.236P']]) {
    assert.equal(sfSaid(name, input).first, 'It only grabs you in the air: stay on the ground', `${name} ${input}`);
  }
  assert.match(sfSaid('Zangief', '360+LP').first, /can’t be teched: jump it/);
  assert.match(sfSaid('Zangief', '720+P').first, /jump before the super freeze/);
});
test('review F5 a follow-up inside a super is never offered as a move of its own', () => {
  // Startup 1 and full invincibility would otherwise make these the first pick.
  assert.ok(sfMoves['Dee Jay'].some((r) => r[0] === '~HK (End) (2)' && r[4] === '1'));
  const res = sf6.suggest({ level: 'm', block: '-30', hit: 'KD +30', tags: 'air' }, sfMoves['Dee Jay']);
  const punish = sf6.suggest({ level: 'm', block: '-30', hit: 'KD +30' }, sfMoves['Dee Jay']);
  const offered = [res, punish].flatMap((r) => Object.values(r.groups).flat()).map((x) => x.input);
  assert.ok(offered.length && !offered.some((i) => i.startsWith('~')), offered.join(' '));
});
test('review F8 a normal that cancels only into a super is not called a combo starter', () => {
  const row = (input, damage, cancel) => [input, input, 'm', damage, '5', '', '', '', '', 'normal', '', '', '', [], { cancel }];
  const res = sf6.suggest({ level: 'm', block: '-10' }, [row('5HK', '900', 'SA2 SA3'), row('5HP', '700', 'Sp SA'), row('5MP', '600', 'SA3')]);
  assert.deepEqual(res.punishes.map((p) => [p.input, p.starter]), [['5HP', true], ['5HK', false], ['5MP', false]]);
});
test('review F9 a backup that storage refuses changes nothing', () => {
  const storage = mem();
  const store = Store.create(storage, sample);
  store.change((d) => { d.react = 21; });
  const before = store.exportText();
  storage.setItem = () => { throw new Error('full'); };
  assert.match(store.openFile(JSON.stringify({ ...JSON.parse(before), react: 12 }), 'x.json'), /storage is full/);
  assert.deepEqual([store.exportText(), store.file, store.problem], [before, '', '']);
});
test('R127 only a loaded or copied game is removed, its pack and notes freed, and can be put back', async () => {
  const storage = listed(), db = fakeDb(), shelf = await Store.shelf(storage, db);
  const pack = { pack: 1, id: 'sf6-copy', characters: [] };
  Store.create(storage, sample).change((d) => { d.react = 21; });
  Store.create(storage, M.empty(), undefined, { id: 'sf6' }).change((d) => { d.react = 18; });
  const before = [...storage.m];
  await shelf.put(pack);
  const copy = Store.create(storage, M.empty(), undefined, { id: 'sf6-copy', pack });
  copy.change((d) => { d.react = 9; });
  copy.setView({ tab: 'moves' });
  const full = [...storage.m];
  for (const id of ['tekken8', 'sf6']) assert.equal(await Store.remove(shelf, storage, id), null, id);
  assert.deepEqual([...storage.m], full);
  const held = await Store.remove(shelf, storage, 'sf6-copy');
  assert.deepEqual([[...storage.m].filter(([k]) => k !== Store.PACKS_CHANGED), db.m.size], [before, 0]);
  await Store.putBack(shelf, storage, held);
  assert.deepEqual([[...storage.m].sort().filter(([k]) => k !== Store.PACKS_CHANGED), db.m.get('sf6-copy')], [full.sort().filter(([k]) => k !== Store.PACKS_CHANGED), pack]);
});
test('R127 a full storage message points to Remove game when there is one to remove', () => {
  const m = new Map(), storage = { get length() { return m.size; }, key: (i) => [...m.keys()][i], getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
  const store = Store.create(storage, sample);
  const full = () => { storage.setItem = () => { throw new Error('full'); }; store.change((d) => { d.react = 1; }); return store.problem; };
  assert.doesNotMatch(full(), /choose Delete/);
  m.set('matchup-pack:mine', '{"pack":1,"id":"mine","characters":[]}');
  assert.match(full(), /Saving failed.*choose Delete/);
});
test('review F11 a character can’t take a name the app’s own objects already answer to', () => {
  for (const name of ['toString', 'valueOf', 'hasOwnProperty', '__proto__', 'constructor', 'prototype']) {
    assert.match(Pack.check({ pack: 1, id: 'x', characters: [{ name, moves: [] }] }), /damaged/, name);
  }
});

// ---- step 4: your own games and advice rules
const R = require('../../src/js/advice/common/rules.js'), shared = require('../../src/js/advice/common/shared.js'), S = require('../../src/js/advice/tekken8/suggest.js');
const row = (input, o = {}) => [input, o.name || '', o.level || 'm', o.damage || '', o.startup || '', o.block || '', o.hit || '', '', o.notes || '', o.tags || '', '', '', '', [], o.extra || {}];
const yours = [row('1', { name: 'Jab', startup: '10', damage: '7', level: 'h' }), row('2', { name: 'Poke', startup: '12', damage: '20' }), row('f+2', { name: 'Big', startup: '15', damage: '30' }), row('b+3', { startup: '', damage: '40' })];
const rule = (o) => ({ id: 'r1', name: 'R', because: 'so', group: 'safe', when: [{ field: 'block', op: 'atMost', value: -10 }], suggest: { text: 'Do it' }, ...o });
const applied = (r, their, more = {}) => R.apply([r], { their, them: 'Ken', me: 'Ryu', yours, react: 24, ...more });

test('R124 a rule picks by their moves or by conditions, and suggests moves, your matching moves or text', () => {
  const picked = rule({ when: { moves: { Ken: ['5HP'] } }, suggest: { moves: { Ryu: ['2'], any: ['1'] } } });
  assert.ok(R.check(picked));
  // Only move names: no frame value anywhere.
  assert.deepEqual(applied(picked, { input: '5 HP' })[0].items.map((x) => x.input), ['2', '1']);
  assert.deepEqual(applied(picked, { input: '5LP' }), []);
  const best = rule({ suggest: { pick: [{ field: 'startup', op: 'atMost', value: 'their.minus' }], best: 'damage', show: 2 } });
  assert.ok(R.check(best));
  assert.deepEqual(applied(best, { input: 'x', block: '-12' })[0].items.map((x) => x.input), ['2', '1']);
  assert.deepEqual(applied({ ...best, suggest: { ...best.suggest, best: 'fastest', show: 1 } }, { input: 'x', block: '-15' })[0].items.map((x) => x.input), ['1']);
  const react = rule({ when: [{ field: 'reactable', op: 'is', value: 'yes' }] });
  assert.equal(applied(react, { startup: 'i25' })[0].text, 'Do it');
  assert.deepEqual([applied(react, { startup: 'i15' }), applied(react, {}), applied(react, { startup: '3+8' })], [[], [], []]);
  assert.equal(applied(react, { startup: 'i15' }, { react: 15 }).length, 1);
});
test('R121 R124 a missing or unreadable value makes a condition false', () => {
  for (const [field, op, value] of [['block', 'atMost', 0], ['startup', 'atLeast', 0], ['damage', 'atLeast', 0], ['level', 'isNot', 'h'], ['range', 'atMost', 5], ['range', 'isNot', 'far']]) {
    assert.equal(R.holds({ field, op, value }, {}, { react: 24, minus: null }), false, field + op);
  }
  assert.ok(R.holds({ field: 'range', op: 'atMost', value: '5' }, { range: '3' }, {}));
  assert.ok(R.holds({ field: 'tags', op: 'isNot', value: 'hom' }, { tags: 'he' }, {}));
  assert.ok(!R.holds({ field: 'startup', op: 'atMost', value: 'their.minus' }, { startup: '10' }, { minus: null }));
  // The last hit of a string, and the value worst for you.
  assert.ok(!R.holds({ field: 'block', op: 'atMost', value: -10 }, { block: '-14,-12~+2' }, {}));
});
test('R124 a rule is data from a fixed set: anything else is refused', () => {
  for (const bad of [{ group: 'x' }, { when: [] }, { when: [{ field: 'a', op: 'eval', value: 1 }] }, { when: { moves: {} } }, { suggest: { pick: [], best: 'damage', show: 1 } }, { suggest: { text: 4 } }, { id: 'A B' }, { because: 5 }]) {
    assert.equal(R.check(rule(bad)), false, JSON.stringify(bad));
  }
  assert.match(Pack.check({ pack: 1, id: 'x', characters: [], advice: [rule({ group: 'x' })] }), /advice rules/);
  assert.match(Store.check(JSON.stringify({ ...M.empty(), rules: [rule({ group: 'x' })] })), /backup/);
});
test('R125 every ready-made rule is listed per game and can be copied as a rule', () => {
  for (const [book, list] of Object.entries(R.READY)) {
    assert.equal(new Set(list.map((r) => r.id)).size, list.length, book);
    for (const r of list) assert.ok(R.check({ ...r.as, id: 'r-x' }), `${book} ${r.id}`);
  }
  assert.ok(!R.listed('tekken8', ['duck']).some((r) => ['step', 'throw', 'break'].includes(r.id)));
});
test('R122 R125 with every ready rule on, Tekken 8 advice is as it was; each one off takes its advice away', () => {
  const none = R.offFor('tekken8', Games.of('tekken8').rules.mechanics, [], 'Jin', 'Law', '1');
  assert.equal(none.size, 0);
  const everything = new Set(R.READY.tekken8.map((r) => r.id)), hit = new Set();
  let count = 0;
  for (const [them, moves] of Object.entries(frames)) {
    for (const [m, g] of M.movelist(moves, [], them, 'Jin')) {
      const res = S.suggest(g, frames.Jin, { list: frames.punishers.Jin }), ways = S.evade(g, frames.Jin);
      const all = R.tekken(none, g, res, ways);
      assert.deepEqual([all.res, all.ways], [res, ways], `${them} ${m.input}`);
      assert.equal(all.words(S.doThis(g, all.res)), S.doThis(g, res));
      const gone = R.tekken(everything, g, res, ways);
      assert.deepEqual([gone.res.punishes, gone.res.listed, gone.res.crushes, gone.res.throws], [[], [], [], []], `${them} ${m.input}`);
      assert.ok(!(gone.res.all || []).length, 'nor are the rest of your punishes offered');
      assert.ok(!gone.ways.some(([w]) => /^(Sidestep|Duck|Interrupt)/.test(w)));
      assert.doesNotMatch(gone.res.hints.join(' '), /Duck the high|parry the low|Break the throw|power crushes|ducks highs/);
      all.used.forEach((id) => hit.add(id));
      count++;
    }
  }
  assert.ok(count > 5000);
  // 'miss' adds a line of its own, so Tekken's own advice never mentions it.
  assert.deepEqual([...hit, 'miss'].sort(), [...everything].sort());
});
test('R125 R126 Street Fighter rules switch off one at a time, for the game, a matchup or one move', () => {
  const their = sfGame(sfMoves.Ken, '2HK');
  const on = sf6.suggest(their, sfMoves.Ryu), off = sf6.suggest(their, sfMoves.Ryu, { off: new Set(['punish']) });
  assert.ok(on.punishes.length && on.used.has('punish') && !off.punishes.length);
  const di = sfGame(sfMoves.Ken, 'HPHK');
  assert.ok(sf6.suggest(di, sfMoves.Ryu, { off: new Set(['impact', 'string', 'punish', 'wake']) }).groups.gamble.length === 0);
  const move = [R.offKey.move('punish', 'Ken', '2 HK')];
  assert.ok(R.isOff(move, 'punish', 'Ryu', 'Ken', '2HK') && !R.isOff(move, 'punish', 'Ryu', 'Ken', '2HP') && !R.isOff(move, 'punish', 'Ryu', 'Guile', '2HK'));
  const matchup = [R.offKey.matchup('punish', 'Ryu', 'Ken')];
  assert.ok(R.isOff(matchup, 'punish', 'Ryu', 'Ken', '5LP') && !R.isOff(matchup, 'punish', 'Ken', 'Ryu', '5LP'));
  assert.ok(R.isOff(['punish'], 'punish', 'a', 'b', 'c'));
});
test('R119 changing a made game’s rules changes the advice', () => {
  const guard = [['High', 'stand'], ['Low', 'crouch'], ['Mid', 'either'], ['Grab', 'none']];
  const book = (mechanics, levels = guard) => shared.of({ levels, mechanics, stances: ['SNK'] });
  const their = { level: 'low', block: '-12', tags: 'stp:ssl' };
  assert.equal(book([]).suggest(their, yours).first, 'Block crouching');
  assert.equal(book([], [['Low', 'stand']]).suggest(their, yours).first, 'Block standing');
  assert.deepEqual(book(['sidestep']).suggest(their, yours).hints, ['Sidestep left']);
  assert.deepEqual(book([]).suggest(their, yours).hints, []);
  assert.equal(book(['throws']).suggest({ level: 'grab' }, yours).first, 'Break the throw');
  assert.equal(book([]).suggest({ level: 'grab' }, yours).first, 'It can’t be blocked');
  assert.deepEqual(book([]).suggest(their, [...yours, row('SNK.1', { startup: '5', damage: '99' })]).punishes.map((p) => p.input), ['2', '1']);
  assert.equal(book([]).suggest({ level: 'unknown', block: '' }, yours).first, '');
  assert.deepEqual(book([]).suggest(their, yours, { off: new Set(['punish', 'guard']) }).punishes, []);
});
test('R118 R124 R126 a made game is a pack, and its rules travel with it', () => {
  const made = Games.blank('my-1', 'My game');
  assert.equal(Pack.check(made), '');
  const game = Games.of('my-1', made);
  assert.deepEqual([game.rules.rulebook, game.levels.map(([k]) => k), game.defence.includes('Break the throw')], ['shared', ['high', 'mid', 'low', 'throw'], true]);
  made.advice = [rule({ id: 'came', because: 'old' })];
  const out = Games.toPack(game, null, [rule({ id: 'mine' })]);
  assert.deepEqual([out.id, out.advice.map((r) => r.id), out.rules.levels.length, out.data], ['my-1', ['mine', 'came'], 4, undefined]);
  assert.equal(Games.read(JSON.stringify(out)).pack.advice.length, 2);
  // A rule of yours with the same id replaces the one that came with the game.
  assert.deepEqual(Games.toPack(game, null, [rule({ id: 'came', because: 'new' })]).advice.map((r) => r.because), ['new']);
  // Preloaded games are saved as copies with your rules in them.
  assert.deepEqual(Games.toPack(Games.of('sf6'), null, [rule({})]).advice.length, 1);
});
test('R118 renaming a character or a command takes your notes and rules with it', () => {
  const d = { ...M.empty(), me: 'A', them: 'B', moves: [M.move({ by: 'B', vs: 'A', input: '1' })], notes: [{ kind: 'tips', them: 'B', me: '', text: 't' }],
    frames: { B: { 1: { combo: 'c', punish_A: '2' } } }, rules: [rule({ when: { moves: { B: ['1'] } } })], off: ['punish||B|1', 'punish|A|B'] };
  M.renameCharacter(d, 'B', 'Bee');
  M.renameMove(d, 'Bee', '1', 'f+1');
  assert.deepEqual([d.them, d.moves[0].by, d.moves[0].input, d.notes[0].them, d.frames.Bee['f+1'].combo, d.rules[0].when.moves, d.off], ['Bee', 'Bee', 'f+1', 'Bee', 'c', { Bee: ['f+1'] }, ['punish||Bee|f+1', 'punish|A|Bee']]);
});

test('review F12 saving a move changes only what you changed', () => {
  const was = { input: 'f+1', block: '-3 ', tags: 'hom stp:SSR', follows: 'b+1,', extra: { Range: 'long' } };
  const form = { input: 'b+1,f+1', name: '', level: '', damage: '', startup: '', block: '-3 ', hit: '', notes: '', step: 'stp:SSR', extra: { Range: 'long' } };
  assert.deepEqual(Pack.edit(was, form, { ...form, extra: { ...form.extra } }, ['Range']), was);
  const shown = { ...form, extra: { ...form.extra } };
  assert.deepEqual(Pack.edit(was, { ...form, notes: 'n' }, shown, ['Range']), { ...was, notes: 'n' });
  assert.equal(Pack.edit(was, { ...form, step: 'stp:SSL' }, shown, ['Range']).tags, 'hom stp:SSL');
  assert.equal(Pack.edit(was, { ...form, step: '' }, shown, ['Range']).tags, 'hom');
  assert.deepEqual(Pack.edit(was, { ...form, extra: { Range: '' } }, shown, ['Range']).extra, {});
  const renamed = Pack.edit(was, { ...form, input: 'd+2' }, shown, ['Range']);
  assert.deepEqual([renamed.input, renamed.follows], ['d+2', undefined]);
  // A side written either way is read by a game of your own.
  for (const tag of ['stp:SSL', 'stp:ssl', 'stp:SWL']) assert.deepEqual(shared.of({ mechanics: ['sidestep'], levels: [['High', 'stand']] }).suggest({ level: 'high', tags: tag }, []).hints, ['Sidestep left'], tag);
});
test('review F19 every preloaded game has ready rules for a slow move and a miss', () => {
  for (const book of ['tekken8', 'sf6']) {
    const ids = R.READY[book].map((r) => r.id);
    assert.ok(ids.includes('react') && ids.includes('miss'), book);
    const about = (their, off = []) => R.extras(book, { their, them: 'x', me: 'y', yours: [], react: 24, off }).map((r) => r.id);
    assert.deepEqual(about({ input: '1', startup: 'i30', recovery: 'r35' }), ['react', 'miss']);
    assert.deepEqual(about({ input: '1', startup: 'i10', recovery: '12' }), []);
    assert.deepEqual(about({ input: '1' }), []);
    assert.deepEqual(about({ input: '1', startup: 'i30', recovery: '35' }, ['react', R.offKey.move('miss', 'x', '1')]), []);
  }
  // Switching the slow-move rule off also takes Tekken's "React" cue away.
  const res = { hints: ['React (i26): Block or parry the low hit'], punishes: [], listed: [], crushes: [], throws: [], note: '', minus: null };
  assert.deepEqual(R.tekken(new Set(['react']), { level: 'l' }, res).res.hints, ['Block or parry the low hit']);
});

// ---- the games as folders of small files
const Split = require('../../src/js/core/split.js'), Sync = require('../../src/js/core/sync.js');
const fs2 = require('fs'), os2 = require('os'), path2 = require('path'), { execFileSync } = require('child_process');
const APP = path2.join(__dirname, '../../src');
// The four file calls over a real folder, as app/ is reached.
function folderAt(root) {
  const at = (p) => path2.join(root, p);
  return {
    list: async (p) => fs2.existsSync(at(p)) ? fs2.readdirSync(at(p), { recursive: true, withFileTypes: true }).filter((e) => e.isFile())
      .map((e) => path2.relative(root, path2.join(e.parentPath || e.path, e.name)).split(path2.sep).join('/')).sort() : [],
    read: async (p) => fs2.existsSync(at(p)) ? fs2.readFileSync(at(p), 'utf8') : null,
    write: async (p, text) => { fs2.mkdirSync(path2.dirname(at(p)), { recursive: true }); fs2.writeFileSync(at(p), text); },
    remove: async (p) => fs2.rmSync(at(p), { force: true }),
  };
}
const copyApp = () => { const dir = fs2.mkdtempSync(path2.join(os2.tmpdir(), 'app-')); fs2.cpSync(APP, path2.join(dir, 'src'), { recursive: true }); return dir; };
const everyFile = (dir) => Object.fromEntries(fs2.readdirSync(dir, { recursive: true }).filter((f) => fs2.statSync(path2.join(dir, f)).isFile()).sort()
  .map((f) => [f, fs2.readFileSync(path2.join(dir, f), 'utf8')]));

test('R129 the shipped files are written exactly as the app writes them, and hold nothing of yours', () => {
  assert.ok(!fs2.readdirSync(path2.join(APP, 'js/packs'), { recursive: true }).some((f) => /matchups|settings|unplaced/.test(f)));
  for (const id of ['tekken8', 'sf6']) {
    const { moves: pack, data, game: screen } = Games.built[id];
    for (const [name, value] of Object.entries(Split.split(pack, data, screen))) {
      assert.equal(Split.text(`${id}/${name}`, value, pack.source.name), fs2.readFileSync(path2.join(APP, 'js/packs', id, name), 'utf8'), name);
    }
  }
});
test('R129 R130 a first answer makes one matchup file, and a corrected value replaces the one in the move', async () => {
  const dir = copyApp(), sync = Sync.create(folderAt(path2.join(dir, 'src')), { listed: ['tekken8', 'sf6'] });
  const { pack, data, screen } = await sync.load('tekken8');
  data.notes.push({ id: 'n1', kind: 'tips', me: 'Jin', them: 'Law', text: 'mine' });
  assert.equal((await sync.save('tekken8', pack, data, screen)).state, 'saved');
  assert.deepEqual(sync.changed(), ['js/packs/files.js', 'js/packs/tekken8/matchups/jin/vs-law.js']);
  const law = pack.characters.find((c) => c.name === 'Law'), move = law.moves.find((m) => m.startup && !m.follows);
  data.frames = { Law: { [M.command(move.input)]: { startup: 'i99' } } };
  const fixed = Split.join(Split.split(pack, data, screen));
  assert.equal(fixed.pack.characters.find((c) => c.name === 'Law').moves.find((m) => m.input === move.input).startup, 'i99');
  assert.equal(fixed.data.frames, undefined);
  fs2.rmSync(dir, { recursive: true });
});
test('R133 an older copy is carried in with nothing lost, and what differed is listed', () => {
  const { moves: pack, data } = Games.built.tekken8;
  const other = { ...M.empty(), notes: [{ id: 'o1', kind: 'tips', me: 'Jin', them: 'Law', text: 'from the browser' }], focus: ['x'] };
  const carried = Sync.carry(pack, data, [{ data: other }]);
  assert.ok(carried.data.notes.some((n) => n.text === 'from the browser'));
  assert.ok(carried.data.focus.includes('x'));
});
test('R134 a refresh leaves a character you edited byte for byte, and says so', () => {
  const dir = fs2.mkdtempSync(path2.join(os2.tmpdir(), 'pack-'));
  fs2.mkdirSync(path2.join(dir, 'scripts'));
  fs2.mkdirSync(path2.join(dir, 'src/js/packs'), { recursive: true });
  for (const f of ['frames.py', 'packfile.py']) fs2.copyFileSync(path2.join(__dirname, '../../scripts', f), path2.join(dir, 'scripts', f));
  const row = (who, input, damage) => ({ id: who + '-' + input, input, name: 'n' + input, target: 'h', damage, startup: 'i10' });
  const source = (damage) => fs2.writeFileSync(path2.join(dir, 'source.json'), JSON.stringify({ fetched: '2026-01-01', patch: '', patched: '', punishers: {},
    rows: [row('Law', '1', damage), row('Jin', '1', damage)] }));
  const run = (...more) => execFileSync('python3', ['-B', 'scripts/frames.py', 'source.json', ...more], { cwd: dir, encoding: 'utf8' });
  source('5');
  run();
  const law = path2.join(dir, 'src/js/packs/tekken8/characters/law.js'), jin = law.replace('law.js', 'jin.js');
  fs2.writeFileSync(law, fs2.readFileSync(law, 'utf8').replace('"5"', '"77"'));
  const mine = fs2.readFileSync(law, 'utf8');
  source('6');
  assert.match(run(), /Law/);
  assert.equal(fs2.readFileSync(law, 'utf8'), mine);
  assert.match(fs2.readFileSync(jin, 'utf8'), /"6"/);
  run('--overwrite');
  assert.match(fs2.readFileSync(law, 'utf8'), /"6"/);
  fs2.rmSync(dir, { recursive: true });
});
test('review F23 a refresh keeps a character you added and a source you edited by hand', () => {
  const py = `
import sys, json, pathlib
sys.path.insert(0, sys.argv[1]); import packfile
game = pathlib.Path(sys.argv[2]) / 'src/js/packs/tekken8'
pack = {'pack': 1, 'id': 'tekken8', 'source': {'name': 'x'}, 'punishers': {'Law': [['1', 10, 'n']]}, 'characters': [{'name': 'Law', 'moves': [{'input': '1'}]}]}
packfile.save(game, pack)
(game / 'characters/me.js').write_text(packfile.text('tekken8/characters/me.js', {'name': 'Me', 'moves': []}))
law = game / 'characters/law.js'
law.write_text(law.read_text().replace('10,"n"', '12,"n"'))
head = game / 'game.js'
head.write_text(head.read_text().replace('"name":"x"', '"name":"mine"'))
kept = packfile.save(game, pack)
print(json.dumps([kept, (game / 'characters/me.js').exists(), '12,"n"' in law.read_text(), '"name":"mine"' in head.read_text()]))
`;
  const dir = fs2.mkdtempSync(path2.join(os2.tmpdir(), 'keep-'));
  const out = execFileSync('python3', ['-B', '-c', py, path2.join(__dirname, '../../scripts'), dir], { encoding: 'utf8' }).trim().split('\n').pop();
  assert.deepEqual(JSON.parse(out), [['Law', 'Me'], true, true, true]);
  fs2.rmSync(dir, { recursive: true });
});
test('review F22 fields added to a preloaded game show without the files being connected', () => {
  const pack = Games.built.tekken8.moves;
  pack.fields = ['Range'];
  try { assert.deepEqual(Games.of('tekken8').fields, ['Range']); } finally { delete pack.fields; }
  assert.deepEqual(Games.of('tekken8').fields, []);
});
test('review F7 anti-air and wake-up picks say what they cost, from the data only', () => {
  const rows = (name, input, extra, notes, tags) => [[input, name, 'm', '10', '5', '-20', '', '', notes, tags, '', '', '', [], extra]];
  const jump = { input: 'j.HP', level: 'oh', tags: 'air' };
  const why = (yours) => sf6.suggest(jump, yours).groups.reward.map((p) => p.why).join(' ');
  const air = { invuln: '1-8 Air' };
  assert.match(why(rows('OD Upper', '623PP', { ...air, driveGain: '-20000' }, '', 'drive')), /Needs Drive gauge \(2 bars\)/);
  assert.match(why(rows('Art', '236236K', { ...air, superGainHit: '-10000' }, '', 'super')), /Needs Super gauge \(1 bar\)/);
  assert.match(why(rows('Wind', '623K', air, 'Consumes 1 Windclad stock.', 'special')), /Needs 1 Windclad stock/);
  assert.doesNotMatch(why(rows('Upper', '623P', { ...air, driveGain: '1000' }, '', 'special')), /Needs/);
});

test('R144 R145 the release zip holds everything in app/, your notes included', () => {
  const dir = copyApp(), tool = path2.join(__dirname, '../../scripts/release.py'), out = path2.join(dir, 'out');
  const notes = path2.join(dir, 'src/js/packs/tekken8/matchups/jin/vs-law.js');
  fs2.mkdirSync(path2.dirname(notes), { recursive: true });
  fs2.writeFileSync(notes, Split.text('tekken8/matchups/jin/vs-law.js', { me: 'Jin', them: 'Law', notes: [{ id: 'n', text: 'secretnote' }] }));
  const shipped = path2.join(dir, 'src/js/packs/tekken8/game.js'), plain = fs2.readFileSync(shipped, 'utf8').replace(/\r\n/g, '\n');
  fs2.writeFileSync(shipped, plain.replace(/\n\}\);\n$/, ',\n"settings":{"me":"Law"}\n});\n'));
  fs2.mkdirSync(path2.join(dir, 'src/.app-data'), { recursive: true });
  fs2.writeFileSync(path2.join(dir, 'src/.app-data/profile'), 'private');
  fs2.writeFileSync(path2.join(dir, 'x.exe'), 'exe');
  execFileSync('python3', ['-B', tool, '--root', dir, '--exe', path2.join(dir, 'x.exe'), '--exe-source', 'abc', '--version', 'v1', '--out', out]);
  execFileSync('python3', ['-I', '-m', 'zipfile', '-e', path2.join(out, 'fgc-lab.zip'), path2.join(out, 'full/fgc-lab')]);
  const held = everyFile(path2.join(out, 'full/fgc-lab'));
  assert.ok(held['fgc-lab.exe'] && held['app/index.html'] && held['app/js/packs/sf6/game.js']);
  assert.match(held['app/js/packs/tekken8/matchups/jin/vs-law.js'], /secretnote/);
  assert.ok(!Object.keys(held).some((f) => f.includes('.app-data')));
  // R171 R172: what the Update button compares with, and the checksum it verifies.
  const crypto = require('crypto'), sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
  const manifest = JSON.parse(held['app/manifest.json']);
  assert.deepEqual([manifest.version, manifest.exe], ['v1', 'abc']);
  assert.deepEqual(manifest.bare, { 'js/packs/tekken8/game.js': sha(plain) });
  assert.deepEqual(Object.keys(manifest.files).sort(), Object.keys(held).filter((f) => f.startsWith('app/') && f !== 'app/manifest.json').map((f) => f.slice(4)).sort());
  for (const [f, sum] of Object.entries(manifest.files)) assert.equal(sha(held['app/' + f].replace(/\r\n/g, '\n')), sum, f);
  assert.match(held['app/js/version.js'], /APP_VERSION = "v1"/);
  const zip = path2.join(out, 'fgc-lab.zip');
  assert.equal(fs2.readFileSync(zip + '.sha256', 'utf8').split(' ')[0], sha(fs2.readFileSync(zip)));
  // An exe is taken from an earlier release only when built from the same source.
  const reuse = (source) => execFileSync('python3', ['-B', tool, '--reuse', zip, '--exe-source', source, '--exe', path2.join(out, 'again.exe')], { stdio: 'pipe' });
  reuse('abc');
  assert.equal(fs2.readFileSync(path2.join(out, 'again.exe'), 'utf8'), 'exe');
  assert.throws(() => reuse('other'));
  // R171: the commit, shown with the version, and each file as git knows it, to tell what main has changed since.
  const commit = 'abcdef0123456789abcdef0123456789abcdef01';
  execFileSync('python3', ['-B', tool, '--root', dir, '--exe', path2.join(dir, 'x.exe'), '--exe-source', 'abc', '--version', 'v2', '--commit', commit, '--out', out]);
  execFileSync('python3', ['-I', '-m', 'zipfile', '-e', path2.join(out, 'fgc-lab.zip'), path2.join(out, 'two/fgc-lab')]);
  const two = everyFile(path2.join(out, 'two/fgc-lab')), second = JSON.parse(two['app/manifest.json']);
  assert.equal(second.commit, commit);
  assert.match(two['app/js/version.js'], /APP_VERSION = "v2 · abcdef0"/);
  assert.equal(second.blobs['index.html'], execFileSync('git', ['hash-object', '--no-filters', path2.join(dir, 'src/index.html')], { encoding: 'utf8' }).trim());
  assert.ok(!('js/version.js' in second.blobs));
  fs2.rmSync(dir, { recursive: true });
});
test('R172 a game.js holding your settings is the shipped one once they are cut off, as the updater does it', () => {
  const shipped = fs2.readFileSync(path2.join(APP, 'js/packs/tekken8/game.js'), 'utf8').replace(/\r\n/g, '\n');
  const { moves: pack, data, game: screen } = Games.built.tekken8;
  const mine = Split.text('tekken8/game.js', Split.split(pack, { ...data, me: 'Law', react: 20 }, screen)['game.js'], pack.source.name);
  const at = mine.lastIndexOf(',\n"settings":');
  assert.ok(at > 0 && mine.endsWith('\n});\n'));
  assert.equal(mine.slice(0, at) + '\n});\n', shipped);
});

// Capitals mean a direction or button is held: they make two different moves.
const twins = [['uf+4', 'plain'], ['UF+4', 'held'], ['df+3', 'only one']].map(([input, name]) => [input, name, 'm', '10', 'i12', '-12', '', '', '', '', '', '', '', [], {}]);
test('first-version F11 moves differing only in capitals are kept apart, and a wrong case finds the only one', () => {
  assert.notEqual(M.command('UF+4'), M.command('uf+4'));
  const list = M.movelist(twins, [M.move({ id: 'a', by: 'Law', vs: 'Jin', input: 'UF+4' }), M.move({ id: 'b', by: 'Law', vs: 'Jin', input: 'DF+3' })], 'Law', 'Jin');
  assert.deepEqual(list.map(([m, g]) => [m.id, !!g]), [['f:Law:Jin:uf+4', true], ['a', true], ['b', true]]);
  assert.deepEqual([M.meant(twins, 'Uf+4').length, M.meant(twins, 'uf+4').length, M.meant(twins, 'DF+3')[0][0], M.meant(twins, 'b+1').length], [2, 1, 'df+3', 0]);
  const d = M.empty();
  const r = I.addTable(d, [{ input: 'uf+4', name: 'a', frames: {} }, { input: 'UF+4', name: 'b', frames: {} }, { input: 'Uf+4', name: 'c', frames: {} }], 'Law', false, twins);
  assert.deepEqual([d.moves.map((m) => [m.input, m.unconfirmed]), r.ask], [[['uf+4', false], ['UF+4', false], ['Uf+4', true]], 1]);
});
test('first-version F11 data saved in lower case goes to the lower case move, else to the only one, and none is lost', () => {
  const d = { ...M.empty(), frames: { Law: { 'uf+4': { block: '-1' }, 'DF+3': { combo: 'x' }, 'zz': { key: '1' } }, Jin: { '1': { punish_Law: 'DF+3' } } }, off: ['r||Law|DF+3'] };
  const before = JSON.stringify(d.frames.Law['uf+4']);
  M.recase(d, { Law: twins, Jin: [] });
  assert.equal(JSON.stringify(d.frames.Law['uf+4']), before);
  assert.deepEqual(Object.keys(d.frames.Law).sort(), ['df+3', 'uf+4', 'zz']);
  assert.deepEqual([d.frames.Jin['1'].punish_Law, d.off], ['df+3', ['r||Law|df+3']]);
});
const lawPack = () => Games.built.tekken8.moves;
test('STD-010 Law’s two 1+2+3+4 moves are told apart', () => {
  const both = lawPack().characters.find((c) => c.name === 'Law').moves.filter((m) => /^Ki Charge/.test(m.name));
  assert.equal(new Set(both.map((m) => M.command(m.input))).size, 2);
});
const small = (moves, more) => ({ pack: 1, id: 'g', characters: [{ name: 'A', moves, ...more }, { name: 'B', moves: [] }] });
test('review F7 a correction for a command two moves share writes over neither', () => {
  const pack = small([{ input: '1', name: 'x', damage: '5' }, { input: '1', name: 'y', damage: '9' }]);
  const data = { ...M.empty(), frames: { A: { 1: { damage: '7', key: '1' } } } };
  const got = Split.join(Split.split(pack, data, []));
  assert.deepEqual(got.pack.characters[0].moves.map((m) => m.damage), ['5', '9']);
  assert.equal(got.data.frames.A['1'].damage, '7');
  assert.ok(!Split.unfolded(pack, data));
});
test('review F3 an older copy of a game keeps its punisher lists and every character field', () => {
  const now = small([{ input: '1' }]), old = { ...small([{ input: '1' }], { about: 'mine', added: ['z'] }), punishers: { A: [['1', 10, 'n']] } };
  now.characters[0].added = ['y'];
  const data = { ...M.empty() };
  const out = Split.mergeMoves(now, old, data);
  assert.deepEqual([out.punishers.A.length, out.characters[0].about, out.characters[0].added], [1, 'mine', ['z']]);
  assert.match(data.unplaced.map((u) => u.text).join(), /\["y"\]/);
});
test('review F14 a source named like a built-in word still writes a readable file', () => {
  for (const source of ['constructor', 'toString']) assert.doesNotMatch(Split.text('g/characters/a.js', { name: 'A', moves: [] }, source), /function|native/);
});
test('first-version F12 pasted notes keep the name written after the command, and list commands to pick', () => {
  const r = I.parseNotes('14f options 24 3,3 - Feint > Middle Kick = f+1+2 85 x UF+4 9 y Uf+4 10 z b+9', 'Jin', 'Law', twins);
  assert.equal(r.moves[0].name, 'Feint > Middle Kick');
  assert.deepEqual(r.moves.map((m) => [m.input, m.unconfirmed]), [['3,3', true], ['UF+4', false], ['Uf+4', true], ['b+9', true]]);
  assert.equal(r.ask, 3);
});
test('R160 to R163 a preloaded game’s rules can be changed, and its advice keeps working', () => {
  const Games = require('../../src/js/core/games.js'), R = require('../../src/js/advice/common/rules.js'), S = require('../../src/js/advice/tekken8/suggest.js');
  const { relevel } = require('../../src/js/advice/common/shared.js');
  assert.equal(Games.changes('tekken8', Games.original('tekken8')), null);
  assert.equal(Games.changes('tekken8', { name: '', levels: [['l', 'sideways']], mechanics: 'all' }), null);
  const wanted = { name: 'Mine', levels: [['high', 'stand'], ['m', 'stand'], ['l', 'either'], ['t', 'none']], mechanics: ['sidestep', 'throws', 'stances'] };
  assert.deepEqual(Games.missing('tekken8', wanted), { levels: ['h'], mechanics: ['duck'] });
  const game = Games.dressed(Games.of('tekken8'), wanted);
  assert.equal(game.name, 'Mine');
  assert.deepEqual(game.rules.buttons, ['1', '2', '3', '4']);
  const book = relevel(S, Games.BUILT_RULES.tekken8.levels, game.rules.levels, game.rules.mechanics);
  assert.equal(book.stop('l'), 'Block it');
  // A level the moves use stays understood though you renamed it.
  assert.equal(book.stop('h'), S.stop('h'));
  assert.equal(relevel(S, Games.BUILT_RULES.tekken8.levels, Games.BUILT_RULES.tekken8.levels, []), S);
  const res = book.suggest({ level: 'l', block: '-14' }, []);
  assert.match(book.doThis({ level: 'l', block: '-14' }, res), /^Block it/);
  // Kept in game.js with the folder, and read back.
  const { pack, data } = Games.built.tekken8 && { pack: Games.built.tekken8.moves, data: require('../../src/js/core/model.js').empty() };
  const Split = require('../../src/js/core/split.js');
  const files = Split.split(pack, { ...data, gameRules: wanted });
  assert.deepEqual(files['game.js'].settings.rules, wanted);
  assert.deepEqual(Split.join(files).data.gameRules, wanted);
  assert.ok(Split.yours(files));
  assert.ok(R.listed('tekken8', game.rules.mechanics).every((r) => r.id !== 'duck'));
});

// ---- R164 on: move IDs, one record of each move, and nothing lost in the change.
const byKey = (a) => [...(a || [])].map((x) => JSON.stringify(require('../../src/js/core/split.js').sorted(x))).sort();
function everyKind() {
  const Split = require('../../src/js/core/split.js');
  const pack = JSON.parse(JSON.stringify(Games.built.tekken8.moves));
  const [a, b] = pack.characters.find((c) => c.name === 'Law').moves.filter((m) => !m.follows);
  const jin = pack.characters.find((c) => c.name === 'Jin').moves.find((m) => !m.follows).input;
  const note = (id, kind, me, them) => ({ id, kind, me, them, text: id });
  const rec = (id, vs, input, more) => M.move({ id, by: 'Law', vs, input, name: 'mine', number: '7', responses: [{ text: id, alt: 'b' }], ...more });
  const data = { ...M.empty(),
    moves: [rec('r1', 'Jin', a.input), rec('r2', 'Jin', 'zz+9'), rec('r3', 'Jin', 'qq', { unconfirmed: true }), rec('r4', '', b.input, { mine: true }), rec('r5', '', b.input)],
    notes: [note('n1', 'tips', 'Jin', 'Law'), note('n2', 'tips', '', 'Law'), note('n3', 'rules', 'Jin', 'Law'), note('n4', 'glossary', '', '')],
    unplaced: [{ id: 'u', text: 'a line', why: 'why' }], focus: ['r1', `f:Law:Jin:${b.input}`, 'gone'], progress: { r1: 'ok', [`f:Law:Jin:${a.input}`]: 'no' },
    sets: [{ name: 's', me: 'Jin', them: 'Law', ids: ['r1', `f:Law:Jin:${b.input}`] }], me: 'Jin', them: 'Law',
    frames: { Law: { [M.command(a.input)]: { block: '-9', combo: 'c', key: '1', title: 't', num: '3', mynote: 'n', advice: 'duck', punish_Jin: jin, after_Jin: 'zz' }, 'nope+1': { key: '1' } } },
    rules: [{ id: 'mine-1', name: 'R', when: { moves: { Law: [a.input] } }, suggest: {} }], off: [`duck||Law|${M.command(a.input)}`] };
  return { Split, pack, data, a, b };
}
const sameData = (got, want) => {
  for (const k of ['moves', 'notes', 'unplaced', 'focus', 'sets']) assert.deepEqual(byKey(got[k]), byKey(want[k]), k);
  for (const k of ['frames', 'progress', 'rules', 'off', 'me', 'them']) assert.deepEqual(got[k], want[k], k);
};
test('R164 R165 notes point to a move by its ID, and every kind comes back from storage and from files', () => {
  const { Split, pack, data, a } = everyKind();
  const doc = JSON.parse(JSON.stringify(Split.write(data, pack)));
  const stored = doc.matchups[0].moves.find((x) => x.id === 'r1');
  assert.equal(stored.move, a.id);
  assert.ok(!('input' in stored) && !('command' in stored));
  sameData(Split.read(doc, pack), data);
  const files = Split.split(pack, data, {});
  assert.ok(!Object.keys(files).some((f) => /settings|matchups\/any/.test(f)));
  assert.equal(files['unplaced.js'].waiting[0].command, 'qq');
  const law = files['characters/law.js'].moves.find((m) => m.id === a.id);
  assert.deepEqual([law.command, law.combo, law.advice, law.title, law.number, law.myNote], [a.input, 'c', 'duck', 't', '3', 'n']);
  const back = Split.join(Object.fromEntries(Object.entries(files).map(([n, v]) => [n, Split.parse(Split.text('tekken8/' + n, v))])));
  // A value corrected in the move itself is the move's from then on.
  const want = JSON.parse(JSON.stringify(data));
  delete want.frames.Law[M.command(a.input)].block;
  sameData(back.data, want);
  assert.equal(back.pack.characters.find((c) => c.name === 'Law').moves.find((m) => m.id === a.id).block, '-9');
});
test('R166 a new command or name, or a move that goes, breaks nothing', () => {
  const { Split, pack, data, a } = everyKind();
  const doc = Split.write(data, pack);
  const changed = JSON.parse(JSON.stringify(pack)), move = changed.characters.find((c) => c.name === 'Law').moves.find((m) => m.id === a.id);
  move.input = 'b+4,4';
  const got = Split.read(doc, changed);
  assert.equal(got.moves.find((m) => m.id === 'r1').input, 'b+4,4');
  assert.equal(got.frames.Law['b+4,4'].combo, 'c');
  assert.ok(got.focus.includes('r1') && got.progress['f:Law:Jin:b+4,4'] === 'no');
  assert.deepEqual([got.rules[0].when.moves.Law, got.off], [['b+4,4'], ['duck||Law|b+4,4']]);
  const without = JSON.parse(JSON.stringify(pack));
  without.characters.find((c) => c.name === 'Law').moves = without.characters.find((c) => c.name === 'Law').moves.filter((m) => m.id !== a.id);
  Split.retire(pack, without);
  assert.equal(Split.read(doc, without).moves.find((m) => m.id === 'r1').input, a.input);
});
test('R167 files laid out as before are read with nothing lost', () => {
  const Split = require('../../src/js/core/split.js');
  const move = (input) => ({ input, name: 'n' + input, block: '-1' });
  const record = M.move({ id: 'r', by: 'A', vs: 'B', input: '1', name: 'mine', responses: [{ text: 't', alt: '' }] });
  const got = Split.join({
    'game.js': { screen: {}, pack: { pack: 1, id: 'g' }, order: ['A', 'B'], rules: [{ id: 'x', name: 'x', when: {}, suggest: {} }], off: ['o'] },
    'settings.js': { version: 1, me: 'B', them: 'A', react: 20, groups: [{ id: 'g1', name: 'G', me: 'B', them: 'A' }] },
    'characters/a.js': { name: 'A', moves: [{ ...move('1'), combo: 'c', key: '1' }], added: [{ ...record, id: 'mine', vs: '' }] },
    'characters/b.js': { name: 'B', moves: [move('2')] },
    'matchups/b/vs-a.js': { me: 'B', them: 'A', answers: [record], notes: [{ id: 'n', kind: 'tips', me: 'B', them: 'A', text: 'tip' }], ticks: ['r'], results: { r: 'ok' },
      sets: [{ name: 's', me: 'B', them: 'A', ids: ['r'] }], punish: { 1: '2' }, after: { 1: '2' } },
    'matchups/any/vs-a.js': { me: '', them: 'A', advice: { 1: 'duck' }, frames: { '9': { combo: 'odd' } } },
    'unplaced.js': { unplaced: [{ id: 'u', text: 'x', why: 'y' }] },
  });
  assert.ok(got.old);
  assert.deepEqual(got.data.frames.A, { 1: { combo: 'c', key: '1', punish_B: '2', after_B: '2', advice: 'duck' }, 9: { combo: 'odd' } });
  assert.deepEqual([got.data.moves.map((m) => m.id).sort(), got.data.notes[0].text, got.data.focus, got.data.progress.r, got.data.sets[0].ids, got.data.unplaced.length,
    got.data.react, got.data.groups.length, got.data.rules.length, got.data.off], [['mine', 'r'], 'tip', ['r'], 'ok', ['r'], 1, 20, 1, 1, ['o']]);
  const again = Split.join(Split.split(got.pack, got.data, got.screen));
  assert.ok(!again.old);
  sameData(again.data, got.data);
});
test('R168 a refresh keeps every move’s ID, through a new command', () => {
  const py = `
import sys, json, pathlib
sys.path.insert(0, sys.argv[1]); import packfile
game = pathlib.Path(sys.argv[2]) / 'src/js/packs/tekken8'
pack = lambda *moves: {'pack': 1, 'id': 'tekken8', 'source': {'name': 'x'}, 'characters': [{'name': 'Law', 'moves': list(moves)}]}
ids = lambda: {m['command']: m['id'] for m in packfile.read(game / 'characters/law.js')['moves']}
packfile.save(game, pack({'input': '1', 'name': 'Jab'}, {'input': '2', 'name': 'Cross'}, {'input': '3', 'name': 'Kick'}))
was = ids()
packfile.save(game, pack({'input': '1', 'name': 'Jab'}, {'input': 'b+2', 'name': 'Cross'}))
print(json.dumps([was, ids(), packfile.read(game / 'characters/law.js')['retired']]))
`;
  const dir = fs2.mkdtempSync(path2.join(os2.tmpdir(), 'ids-'));
  const [was, now, retired] = JSON.parse(execFileSync('python3', ['-B', '-c', py, path2.join(__dirname, '../../scripts'), dir], { encoding: 'utf8' }).trim().split('\n').pop());
  assert.deepEqual([now['1'], now['b+2'], retired], [was['1'], was['2'], { [was['3']]: '3' }]);
  // The app and the tool give a command the same ID.
  const Split = require('../../src/js/core/split.js');
  assert.equal(Split.ids({ characters: [{ name: 'Law', moves: [{ input: '1' }] }] }).characters[0].moves[0].id, was['1']);
  fs2.rmSync(dir, { recursive: true });
});
test('R177 no notes, matchup or practice tip come with the app', () => {
  const app = __dirname + '/../../src';
  for (const f of fs.readdirSync(app, { recursive: true })) assert.doesNotMatch(f, /matchups|unplaced|sample/, f);
  assert.doesNotMatch(fs.readFileSync(app + '/index.html', 'utf8'), /sample/);
  for (const g of ['tekken8', 'sf6']) assert.doesNotMatch(fs.readFileSync(`${app}/js/packs/${g}/game.js`, 'utf8'), /"(tip|settings)":/);
});
test('R178 a starter note left in a browser goes only while unchanged and never ticked or practised', () => {
  // The app knows its old starter notes by a mark of each. These marks are of made-up ones.
  const fnv = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.codePointAt(0), 16777619) >>> 0; return h.toString(36); };
  const said = (m) => JSON.stringify([m.group, m.responses.map((r) => [r.text, r.alt || '']), m.notes || '', m.frames, m.unconfirmed]);
  const marks = new Map([...sample.moves.map((m) => [m.id, fnv(said(m))]), ...sample.notes.map((n) => [n.id, fnv(n.text)])]);
  const left = (change = () => {}) => {
    const d = M.clone(sample);
    change(d);
    const out = Split.withoutStarter(d, marks);
    return [out.moves.map((m) => m.id), out.notes.map((n) => n.id)];
  };
  assert.deepEqual(left(), [[], []]);
  assert.deepEqual(left((d) => { d.moves[0].responses = [{ text: 'changed', alt: '' }]; d.notes[0].text = 'changed'; }), [['s17'], ['s-glossary0']]);
  assert.deepEqual(left((d) => { d.focus = ['s26']; d.progress = { s29: 'ok' }; d.sets = [{ name: 'x', me: 'Jin', them: 'Law', ids: ['s14'] }]; }), [['s26', 's29', 's14'], []]);
  // By the app's own marks, a move or note that says something else stays.
  const other = M.clone(sample);
  for (const m of other.moves) m.notes = 'changed';
  assert.deepEqual(Split.withoutStarter(other), other);
});

test('R192 R193 offence suggests a poke, a mid, a low and a counter hit move from frame data', () => {
  const O = require('../../src/js/advice/tekken8/offence.js'), Games = require('../../src/js/core/games.js'), Pack = require('../../src/js/core/pack.js');
  const all = Pack.rows(Games.built.tekken8.moves);
  for (const [name, rows] of Object.entries(all)) {
    const got = O.suggest(rows);
    assert.deepEqual(got.map((x) => x.key), ['poke', 'mid', 'low', 'counter']);
    const inputs = got.map((x) => x.input).filter(Boolean);
    assert.equal(new Set(inputs).size, inputs.length, name);
    assert.ok(!inputs.some((i) => i === '2+3' || /[.,]/.test(i)), name + ' ' + inputs);
    assert.ok(got.slice(0, 3).every((x) => x.input), name + ' has a poke, mid and low');
  }
  assert.equal(O.suggest(all.Law)[0].input, '1');
});

test('R202 R209 several hits of a move can be marked, each sidestep with its side and interrupt with its speed', () => {
  const Split = require('../../src/js/core/split.js');
  let m;
  for (const [action, hit, detail] of [['duck', 4, {}], ['duck', 2, {}], ['sidestep', 2, { side: 'left' }], ['sidestep', 4, { side: 'right' }], ['interrupt', 3, { frames: 10 }]]) {
    m = Split.setMark(m, action, hit, detail);
  }
  assert.deepEqual(m, { duck: [{ hits: [2, 4] }], sidestep: [{ side: 'left', hits: [2] }, { side: 'right', hits: [4] }], interrupt: [{ frames: 10, hits: [3] }] });
  assert.ok(Split.isMarks(m));
  assert.deepEqual(Split.marked(m, 'sidestep'), [{ side: 'left', hit: 2 }, { side: 'right', hit: 4 }]);
  assert.deepEqual(Split.setMark(m, 'sidestep', 2, { side: 'right' }).sidestep, [{ side: 'right', hits: [2, 4] }]);
  assert.equal(Split.setMark({ duck: [{ hits: [4] }] }, 'duck', 4, null), undefined);
});

test('R203 R204 a duck is the answer only where the last hit is known to be duckable', () => {
  const S = require('../../src/js/advice/tekken8/suggest.js');
  const row = (input, hit) => [input, '', 'm', '14', 'i14', '', hit, '', '', ''];
  const yours = [row('ws2', '+39a')];
  const their = { level: 'h, h, m, h', block: '-9', notes: '* Delay-able' };
  const answer = (g) => { const way = S.ducking(g, S.evade(g, yours)); return S.doThis(g, S.suggest(g, yours), way); };
  assert.equal(answer(their), 'Block it. None of your moves is fast enough to punish');
  assert.equal(answer({ ...their, beatenBy: { duck: [{ hits: [4] }] } }), 'Duck hit 4, then punish with ws2');
  // An earlier hit is offered, but is not the answer.
  const early = { ...their, beatenBy: { duck: [{ hits: [2] }] } };
  assert.equal(answer(early), 'Block it. None of your moves is fast enough to punish');
  assert.deepEqual(S.evade(early, yours).map((w) => [w[0], w[2]]), [['Duck hit 2', undefined]]);
  // A mid is never ducked, whatever is kept.
  assert.deepEqual(S.duckable({ ...their, beatenBy: { duck: [{ hits: [3, 9] }] } }), []);
  const said = (notes) => S.duckable({ level: 'h, h, h', notes });
  assert.deepEqual([said('* Duckable'), said('* Duckable from 2nd block'), said('* Duckable on 1st block'), said('* Duckable on normal hit'), said('* Duckable from 2nd block (by normal bodies)'), said('* -19 if entire string is ducked')],
    [[3], [3], [2], [], [], []]);
  assert.equal(S.evade({ level: 'h, h', notes: '* Duckable' })[0][1], 'Wavu’s note, not confirmed');
  const all = [['1,1', '', 'h, h', '', '', '-8'], ['1,2', '', 'h, h', '', '', '-6']];
  assert.equal(S.followups(all, '1,1').duck, '');
});

test('R207 R208 marks saved the old way are read the new way, and what cannot be read is listed', () => {
  const Split = require('../../src/js/core/split.js');
  // cleared: these are marks that are kept, set since results began to name your character.
  const old = { ...M.clone(sample), cleared: 1 };
  old.frames = { Law: { '1,2,2,2': { step: 'left', stepHit: '4', intr: '8', intrHit: '2' }, '1,1': { intr: '10' }, df1: { step: 'right' }, '2,2': { intr: 'soon', intrHit: '1' } } };
  const read = Split.read(old);
  assert.deepEqual(read.frames.Law['1,2,2,2'], { beatenBy: { sidestep: [{ side: 'left', hits: [4] }], interrupt: [{ frames: 8, hits: [3] }] } });
  assert.deepEqual(read.frames.Law['1,1'], { beatenBy: { interrupt: [{ frames: 10, hits: [2] }] } });
  // No hit and no move to count: listed, not dropped.
  assert.deepEqual(read.unplaced.map((u) => u.text).filter((t) => /^Law/.test(t)), ['Law df1: {"step":"right"}', 'Law 2,2: {"intr":"soon","intrHit":"1"}']);
  assert.deepEqual(Split.read(M.clone(read)).frames, read.frames);
  const b = Store.create(mem(), sample);
  assert.equal(b.openFile(JSON.stringify(old), 'old.json') || '', '');
  assert.deepEqual(b.data.frames.Law['1,1'], read.frames.Law['1,1']);
});

test('R206 R208 marks live on the move in its character file, old ones converted on the way in', () => {
  const Split = require('../../src/js/core/split.js');
  const pack = { pack: 2, id: 'tekken8', characters: [{ name: 'Law', moves: [{ input: '1,2', level: 'h, h' }] }] };
  const files = Split.split(pack, M.empty());
  const file = files['characters/law.js'];
  Object.assign(file.moves[0], { step: 'left', intr: '10', intrHit: '1' });
  files['game.js'].settings = { cleared: 1 };
  const joined = Split.join(M.clone(files));
  const marks = { sidestep: [{ side: 'left', hits: [2] }], interrupt: [{ frames: 10, hits: [2] }] };
  assert.deepEqual(joined.data.frames.Law['1,2'], { beatenBy: marks });
  const written = Split.split(joined.pack, joined.data)['characters/law.js'].moves[0];
  assert.deepEqual([written.beatenBy, written.step, written.intr, written.intrHit], [marks, undefined, undefined, undefined]);
});

test('R206 R208 a frame data refresh keeps beatenBy, and converts what was saved the old way', () => {
  const { execFileSync } = require('node:child_process');
  const py = 'import sys,json; sys.path.insert(0, sys.argv[1]); import packfile; '
    + 'new={"name":"Law","moves":[{"command":"1,2","level":"h, h"},{"command":"2","level":"h"}]}; '
    + 'mine={"name":"Law","moves":[{"id":"a","command":"1,2","level":"h, h","step":"left","intr":"10","intrHit":"1"},{"id":"b","command":"2","beatenBy":{"duck":[{"hits":[1]}]}}]}; '
    + 'print(json.dumps(packfile.carried(new, mine)["moves"]))';
  const moves = JSON.parse(execFileSync('python3', ['-B', '-c', py, __dirname + '/../../scripts'], { encoding: 'utf8' }));
  assert.deepEqual(moves[0].beatenBy, { sidestep: [{ side: 'left', hits: [2] }], interrupt: [{ frames: 10, hits: [2] }] });
  assert.deepEqual([moves[0].step, moves[0].intr, moves[0].intrHit], [undefined, undefined, undefined]);
  assert.deepEqual(moves[1].beatenBy, { duck: [{ hits: [1] }] });
});

test('STD-010 carrying over another copy adds its marks to yours, and lists what it replaced', () => {
  const Split = require('../../src/js/core/split.js');
  const held = { ...M.empty(), frames: { Law: { '1,2': { beatenBy: { duck: [{ hits: [2] }], sidestep: [{ side: 'left', hits: [2] }] } } } } };
  const other = { ...M.empty(), frames: { Law: { '1,2': { beatenBy: { sidestep: [{ side: 'right', hits: [2] }] } } } } };
  const out = Split.merge(held, other);
  assert.deepEqual(out.frames.Law['1,2'].beatenBy, { duck: [{ hits: [2] }], sidestep: [{ side: 'right', hits: [2] }] });
  assert.match(out.unplaced[0].text, /"side":"left"/);
  const pack = (beatenBy) => ({ characters: [{ name: 'Law', moves: [{ input: '1,2', ...(beatenBy ? { beatenBy } : {}) }] }] });
  const data = M.empty();
  assert.deepEqual(Split.mergeMoves(pack({ duck: [{ hits: [2] }] }), pack({ interrupt: [{ frames: 10, hits: [2] }] }), data).characters[0].moves[0].beatenBy,
    { duck: [{ hits: [2] }], interrupt: [{ frames: 10, hits: [2] }] });
});

test('STD-010 a mark a write replaces is listed', () => {
  const Split = require('../../src/js/core/split.js');
  const pack = { pack: 2, id: 'tekken8', characters: [{ name: 'Law', moves: [{ input: '1,2', level: 'h, h', beatenBy: { sidestep: [{ side: 'left', hits: [2] }] } }] }] };
  const data = { ...M.empty(), frames: { Law: { '1,2': { beatenBy: { sidestep: [{ side: 'right', hits: [2] }] } } } } };
  const files = Split.split(pack, data);
  assert.match(JSON.stringify(files['unplaced.js']), /left/);
  assert.equal(files['characters/law.js'].moves[0].beatenBy.sidestep[0].side, 'right');
});

test('R220 added fields go with your data: saving, loading, merging, writing files and a frame data refresh', () => {
  const Split = require('../../src/js/core/split.js');
  const held = { Law: { '1,2': { fields: { Weakness: 'low parry', Range: 'far' } } } };
  const a = Store.create(mem(), sample);
  a.change((d) => { d.frames = JSON.parse(JSON.stringify(held)); });
  assert.equal(a.problem, '');
  const b = Store.create(mem(), sample);
  b.openFile(a.exportText(), 'a.json');
  assert.deepEqual(b.data.frames.Law['1,2'].fields, held.Law['1,2'].fields);
  // Loading another copy joins by name; the loaded one wins, and what it replaced is listed.
  const out = Split.merge({ ...M.empty(), frames: held }, { ...M.empty(), frames: { Law: { '1,2': { fields: { Weakness: 'duck' } } } } });
  assert.deepEqual(out.frames.Law['1,2'].fields, { Weakness: 'duck', Range: 'far' });
  assert.match(out.unplaced[0].text, /low parry/);
  // Written into the files: yours over the move's own, and an empty value takes it off.
  const pack = { pack: 2, id: 'tekken8', characters: [{ name: 'Law', moves: [{ input: '1,2', fields: { Note: 'x', Range: 'near' } }] }] };
  const files = Split.split(pack, { ...M.empty(), frames: { Law: { '1,2': { fields: { Range: '', Weakness: 'duck' } } } } });
  assert.deepEqual(files['characters/law.js'].moves[0].fields, { Note: 'x', Weakness: 'duck' });
  // Read back from the files, they are on the move again.
  assert.deepEqual(Split.join(files).data.frames.Law['1,2'].fields, { Note: 'x', Weakness: 'duck' });
  const { execFileSync } = require('node:child_process');
  const py = 'import sys,json; sys.path.insert(0, sys.argv[1]); import packfile; '
    + 'print(json.dumps(packfile.carried({"name":"Law","moves":[{"command":"1"}]}, {"name":"Law","moves":[{"id":"a","command":"1","fields":{"A":"b"}}]})["moves"]))';
  const moves = JSON.parse(execFileSync('python3', ['-B', '-c', py, __dirname + '/../../scripts'], { encoding: 'utf8' }));
  assert.deepEqual(moves[0].fields, { A: 'b' });
});

test('R233 a check is offered only where the data allows it could work', () => {
  const C = require('../../src/js/advice/common/checks.js');
  const base = { me: 'Jin', duck: true, sidestep: true, jab: 10, entry: {} };
  const kinds = (about) => C.checks({ ...base, ...about }).map((c) => c.key);
  assert.deepEqual(kinds({ level: 'l', tags: 'hom', punishable: true, punishes: ['ws2'] }), ['punish Jin ws2']);
  assert.deepEqual(kinds({ level: 'm, h', notes: '* Interrupt with i2' }), ['duck 2', 'sidestep Jin 2']);
  assert.deepEqual(kinds({ level: 'm, m', notes: '* Interrupt with i13' }), ['sidestep Jin 2', 'jab Jin 2']);
  assert.deepEqual(kinds({ level: 'h' }), ['sidestep Jin 1']);
  assert.deepEqual(kinds({ level: 'm', punishable: false, punishes: ['1'] }), ['sidestep Jin 1']);
});
test('R252 a result is kept by name, a punish with the move and your character, and ? takes it back', () => {
  const C = require('../../src/js/advice/common/checks.js'), Split = require('../../src/js/core/split.js');
  let tried = C.record(C.record(undefined, 'duck 2', 'yes'), 'punish Devil Jin ws2', 'yes');
  const about = { level: 'm, h', me: 'Jin', duck: true, sidestep: true, entry: { tried }, punishable: true, punishes: ['ws2', 'ws4'] };
  assert.deepEqual(C.checks(about).map((c) => [c.kind, c.yours, c.data]), [['duck', 'yes', undefined], ['sidestep', undefined, undefined], ['punish', undefined, 'yes']]);
  assert.equal(C.record(tried, 'duck 2', ''), 'punish Devil Jin ws2=yes');
  // Marks made before, or in Edit, are results too. An old "checked" with no result is not.
  const marks = Split.setMark(Split.setMark(undefined, 'sidestep', 2, { side: 'either' }), 'duck', 2, {});
  assert.deepEqual(C.checks({ ...about, entry: {}, beatenBy: marks }).map((c) => c.yours), ['yes', 'both', undefined]);
  assert.ok(C.checks({ ...about, entry: { checked: 'yes' } }).every((c) => !c.yours));
});
test('R254 the punish line is on the best one you found to work, else the best there is, or the one you look at', () => {
  const C = require('../../src/js/advice/common/checks.js');
  const at = (tried, pick) => C.checks({ level: 'l', tags: 'hom', me: 'Jin', entry: { tried }, punishable: true, punishes: ['a', 'b', 'c'], pick })[0];
  assert.equal(at().command, 'a');
  assert.equal(at('punish Jin c=yes;punish Jin b=yes').command, 'b');
  assert.equal(at('punish Jin a=no').command, 'a');
  assert.equal(at('punish Jin b=yes', 'c').command, 'c');
  assert.deepEqual(at().commands, ['a', 'b', 'c']);
});
test('R260 a duck or a sidestep can be tried on any of its hits, one picked for you', () => {
  const C = require('../../src/js/advice/common/checks.js'), Split = require('../../src/js/core/split.js');
  const about = { level: 'h, h, h', me: 'Jin', duck: true, sidestep: true };
  const shown = (more) => C.checks({ ...about, ...more }).map((c) => [c.kind, c.hit, c.hits]);
  assert.deepEqual(shown(), [['duck', 2, [2, 3]], ['sidestep', 3, [1, 2, 3]]]);
  assert.deepEqual(shown({ at: { duck: 3, sidestep: 1 } }).map((c) => c[1]), [3, 1]);
  assert.deepEqual(shown({ beatenBy: Split.setMark(undefined, 'sidestep', 2, { side: 'left' }), entry: { tried: 'duck 3=yes' } }).map((c) => c[1]), [3, 2]);
  assert.deepEqual(shown({ entry: { tried: 'duck 2=no;duck 3=yes;sidestep Jin 1=no' } }).map((c) => c[1]), [3, 1]);
});
test('R252 R258 a sidestep and a jab start from what the data says, and every mark has a line', () => {
  const C = require('../../src/js/advice/common/checks.js'), Split = require('../../src/js/core/split.js');
  assert.deepEqual(C.says('* Whiffs vs SSR, SWR from 1st block', '', 3, 10), { sides: { 2: 'right' }, jabs: {} });
  assert.deepEqual(C.says('* Interrupt with i13 from 2nd block', 'stp:SS', 3, 10), { sides: { 3: 'both' }, jabs: { 3: 13 } });
  assert.deepEqual(C.says('* Yours: Whiffs vs SSR from 1st block', 'stp:SSL', 3, 10).sides, { 3: 'left' }, 'your own mark is not data');
  assert.deepEqual(C.says('* Yours: Interrupt with i13 from 1st block\n* Interrupt with i2', '', 3, 10).jabs, {});
  const about = { level: 'm, m, m', me: 'Jin', duck: true, sidestep: true, jab: 10 };
  const lines = (more) => C.checks({ ...about, ...more }).map((c) => [c.kind, c.hit, c.data]);
  assert.deepEqual(lines({ notes: '* Whiffs vs SSL from 1st block' }), [['sidestep', 2, 'left'], ['jab', 2, undefined]]);
  const marks = Split.setMark(Split.setMark(undefined, 'interrupt', 3, { frames: 10 }), 'sidestep', 2, { side: 'left' });
  assert.deepEqual(C.checks({ ...about, tags: 'hom', beatenBy: marks }).map((c) => [c.kind, c.hit, c.yours]), [['sidestep', 2, 'left'], ['jab', 3, 'yes']]);
});
test('R261 a punish that whiffs is off this move’s list until brought back, and the next takes its place', () => {
  const C = require('../../src/js/advice/common/checks.js');
  const line = (tried) => C.checks({ level: 'l', tags: 'hom', me: 'Jin', entry: { tried }, punishable: true, punishes: ['a', 'b'] })[0];
  assert.deepEqual([line('punish Jin a=whiffs').commands, line('punish Jin a=whiffs').hidden, line('punish Jin a=whiffs').command], [['b'], ['a'], 'b']);
  assert.equal(line('punish Jin a=whiffs;punish Jin b=whiffs').yours, 'no');
  assert.deepEqual(line('punish Kazuya a=whiffs').hidden, []);
  const said = (tried) => C.answer({ level: 'm', me: 'Jin', stop: 'Block it', cards: ['a'], punishes: ['a', 'b'], tried }).text;
  assert.equal(said(''), 'Block it, then a');
  assert.equal(said('punish Jin a=whiffs'), 'Block it, then b');
  assert.equal(said('punish Jin a=whiffs;punish Jin b=whiffs'), 'Block it');
});
test('R253 a duck starts from what the notes say: duckable, jails or unknown', () => {
  const C = require('../../src/js/advice/common/checks.js');
  const jails = (note, n = 4) => C.jails(note, n);
  for (const note of ['* Jails', 'Jails', '* Jails from 1st block', '* Jail from 1st attack with 2f delay', '* Jail from 1st block?', '* Jails on block with 5f? delay',
    '* Jails on 1st block', '* Both hits jail on block', '* Jails if any hit is blocked', '* Jail from any attack', '* Jails from first attack', '* Jails from 1st to 4st attack',
    '** Jail from 1st block', '* Jail from 1st or 2nd block with ?F delay']) assert.deepEqual(jails(note), [2, 3, 4], note);
  assert.deepEqual(jails('* Jail from 3rd block'), [4]);
  assert.deepEqual(jails('text\n* Jail from 2nd attack\nmore'), [3, 4]);
  for (const note of ['* Jails from 1st hit', '* jails on hit', '* Jail on 1st hit', '* Jail from 2nd normal hit', '* Jails attack inputs from 1st block',
    '* Jails attack inputs (movement bufferable)', '* Not jail on block', 'Does not jail', '', undefined]) assert.deepEqual(jails(note), [], String(note));
  const duck = (notes, duckable) => C.checks({ level: 'h, h', me: 'Jin', duck: true, notes, duckable })[0];
  assert.equal(duck('* Jail from 1st block').data, 'no');
  assert.equal(duck('* Jail from 1st block', [2]).data, 'yes', 'a duckable note wins');
  assert.equal(duck('').data, undefined);
});
test('R229 R257 the answer is yours, then what you found, then the app’s, then how to stop it', () => {
  const C = require('../../src/js/advice/common/checks.js'), Split = require('../../src/js/core/split.js');
  const base = { level: 'm, h', me: 'Jin', stop: 'Block it', cards: ['ws2', 'ws4'], punishes: ['ws2', 'ws4'] };
  const duck = Split.setMark(undefined, 'duck', 2, {});
  assert.equal(C.answer({ ...base, written: ['ws4'], beatenBy: duck }).text, 'Block it, then ws4');
  assert.equal(C.answer({ ...base, beatenBy: duck, follow: 'ws2' }).text, 'Block 1st, duck 2nd, then ws2');
  assert.equal(C.answer({ ...base, beatenBy: Split.setMark(undefined, 'sidestep', 2, { side: 'left' }) }).text, 'Block 1st, sidestep left');
  assert.equal(C.answer({ ...base, tried: 'punish Jin ws2=no' }).text, 'Block it, then ws4');
  assert.equal(C.answer({ ...base, cards: [] }).text, 'Block it');
  // A punish you found to work comes before the app's answer, after any way past.
  assert.equal(C.answer({ ...base, tried: 'punish Jin ws4=yes' }).text, 'Block it, then ws4');
  assert.equal(C.answer({ ...base, beatenBy: duck, tried: 'punish Jin ws4=yes' }).text, 'Block 1st, duck 2nd');
  assert.equal(C.how('l', 'ws2'), 'Crouch and hold back, then press 2 as you stand up');
  assert.equal(C.how('m, l'), 'Stand, then crouch');
  assert.equal(C.how('t', ''), 'Break the throw');
});
test('R235 tried is written with the move, and read back from a backup', () => {
  const Split = require('../../src/js/core/split.js');
  const pack = { characters: [{ name: 'Jin', moves: [] }, { name: 'Law', moves: [{ id: 'lawa', input: 'df+1' }] }] };
  const d = M.empty();
  d.frames = { Law: { 'df+1': { tried: 'duck 2=no' } } };
  const stored = Split.write(d, pack);
  assert.match(JSON.stringify(stored), /duck 2=no/);
  assert.deepEqual(Split.read(stored, pack).frames, d.frames);
});
test('R229 the how-to line agrees with the answer', () => {
  const C = require('../../src/js/advice/common/checks.js');
  const how = (text, input) => C.how('m, h', input, undefined, text);
  assert.equal(how('Block 1st, duck 2nd, then ws2', 'ws2'), 'Hold down to crouch under it');
  assert.equal(how('Sidestep left'), 'Tap up or down once to step');
  assert.equal(how('Block 1st, jab before the 2nd'), 'Press 1 to jab');
  assert.equal(how('Block it'), 'Stand and hold back');
  assert.equal(how('Block it, then 1,2', '1,2'), 'Stand and hold back, then press 1,2');
  assert.equal(how('wait and see'), '');
});
test('STD-004 an answer the data does not confirm says so', () => {
  const C = require('../../src/js/advice/common/checks.js');
  const note = (text, extra) => C.doubt({ text, hits: 2, wavu: [2], ...extra });
  assert.equal(note('Duck hit 2, then ws2'), 'Not confirmed: from Wavu’s note');
  assert.equal(note('Duck it'), 'Not confirmed: from Wavu’s note');
  assert.equal(note('Duck hit 2', { wavu: [] }), '');
  assert.equal(note('Low parry', { card: { unverified: true } }), 'Unverified');
  assert.equal(note('Block it'), '');
});
test('R229 every answer of the app says how: the right button for an interrupt, and no line lost', () => {
  const C = require('../../src/js/advice/common/checks.js');
  const how = (text, card, input) => C.how('m, h', input, undefined, text, card);
  assert.equal(how('Interrupt after hit 2, then df+1'), 'Press df+1 right after you block the 2nd hit');
  assert.equal(how('Block 1st, jab before the 2nd'), 'Press 1 to jab');
  assert.equal(how('1+3'), 'Press 1+3');
  assert.equal(how('ub+4', { when: 'When you read it coming' }), 'Press ub+4');
  assert.equal(how('Wake-up kick', { when: 'When you expect this move' }), 'When you expect this move');
  assert.equal(how('wait and see'), '');
});
test('R229 parry, backdash and sidewalk say what to press', () => {
  const C = require('../../src/js/advice/common/checks.js');
  const how = (text) => C.how('l', undefined, undefined, text);
  assert.equal(how('Low parry'), 'Tap down-forward as the low comes');
  assert.equal(how('Backdash'), 'Tap back twice');
  assert.equal(how('Sidewalk left'), 'Tap up or down twice and hold');
});

const packOf = () => ({ pack: 2, id: 'tekken8', characters: ['Law', 'Jin', 'Devil Jin', 'Paul'].map((name) => ({ name, moves: name === 'Law' ? [{ id: 'm1', input: '1,1,1', level: 'h, h, m' }] : [{ id: name, input: 'b+1,2', level: 'm' }] })) });
const TRIED = 'duck 2=yes;sidestep Jin 3=right;jab Jin 2=yes;punish Jin b+1,2=yes;sidestep Devil Jin 3=no';

test('R266 R270 your results are written in the matchup file, a duck with their character, and read back', () => {
  const Split = require('../../src/js/core/split.js');
  const data = { ...M.empty(), frames: { Law: { '1,1,1': { tried: TRIED } } } };
  const doc = Split.write(data, packOf());
  assert.equal(doc.characters.Law.moves.m1.tried, 'duck 2=yes');
  const of = (you) => doc.matchups.find((x) => x.you === you && x.opponent === 'Law').tried;
  assert.deepEqual(of('Jin'), { '#m1': 'sidestep Jin 3=right;jab Jin 2=yes;punish Jin b+1,2=yes' });
  assert.deepEqual(of('Devil Jin'), { '#m1': 'sidestep Devil Jin 3=no' });
  assert.equal(doc.settings.cleared, undefined, 'nothing to flag without a mark');
  const back = Split.read(M.clone(doc), packOf()).frames.Law['1,1,1'].tried;
  assert.deepEqual(back.split(';').sort(), TRIED.split(';').sort());
  const files = Split.split(packOf(), data);
  assert.ok(files['matchups/jin/vs-law.js'].tried && !/Jin/.test(JSON.stringify(files['characters/law.js'])));
  assert.equal(Split.join(M.clone(files)).data.frames.Law['1,1,1'].tried.split(';').length, 5);
});

test('R267 the marks as your character sees them: yours over the ones everyone has, another’s changes nothing', () => {
  const C = require('../../src/js/advice/common/checks.js'), Split = require('../../src/js/core/split.js');
  const shared = Split.setMark(undefined, 'sidestep', 3, { side: 'left' });
  const mine = (tried, me = 'Jin') => C.mineOver(shared, tried, me, 10);
  assert.equal(mine('sidestep Jin 3=no'), undefined);
  assert.deepEqual(Split.marked(mine('sidestep Jin 3=right'), 'sidestep'), [{ side: 'right', hit: 3 }]);
  assert.deepEqual(Split.marked(mine('jab Jin 2=yes'), 'interrupt'), [{ frames: 10, hit: 2 }]);
  assert.deepEqual(mine('sidestep Devil Jin 3=no'), shared);
  const line = (tried, me) => C.checks({ level: 'h, h, m', me, sidestep: true, beatenBy: shared, entry: { tried } })[0].yours;
  assert.deepEqual([line('sidestep Jin 3=no', 'Jin'), line('sidestep Jin 3=no', 'Paul')], ['no', 'left']);
});

test('R269 results and marks that name nobody are deleted once; duck, punish and later marks stay', () => {
  const Split = require('../../src/js/core/split.js');
  const beatenBy = { duck: [{ hits: [2] }], sidestep: [{ side: 'left', hits: [3] }], interrupt: [{ frames: 10, hits: [2] }] };
  const old = { ...M.empty(), frames: { Law: { '1,1,1': { beatenBy, tried: 'duck 2=yes;sidestep 3=no;jab=no;jab 3=yes;punish Jin b+1,2=yes' } }, Paul: { df1: { tried: 'jab=yes' } } } };
  const read = Split.read(M.clone(old), packOf());
  assert.deepEqual(read.frames, { Law: { '1,1,1': { beatenBy: { duck: [{ hits: [2] }] }, tried: 'duck 2=yes;punish Jin b+1,2=yes' } }, Paul: {} });
  // A mark set from now on is kept, however often it is read.
  read.frames.Law['1,1,1'].beatenBy.sidestep = beatenBy.sidestep;
  const doc = Split.write(read, packOf());
  assert.equal(doc.settings.cleared, 1);
  assert.deepEqual(Split.read(M.clone(doc), packOf()).frames.Law['1,1,1'].beatenBy.sidestep, beatenBy.sidestep);
});

test('R269 marks still in the layout before the matchup files are deleted too', () => {
  const Split = require('../../src/js/core/split.js');
  const files = Split.split(packOf(), M.empty());
  files['settings.js'] = { version: M.VERSION };
  files['matchups/jin/vs-law.js'] = { me: 'Jin', them: 'Law', frames: { '1,1,1': { beatenBy: { sidestep: [{ side: 'left', hits: [3] }], duck: [{ hits: [2] }] }, tried: 'jab=no' } } };
  assert.deepEqual(Split.join(M.clone(files)).data.frames.Law['1,1,1'], { beatenBy: { duck: [{ hits: [2] }] } });
});
