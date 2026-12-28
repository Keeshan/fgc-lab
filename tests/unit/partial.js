// R311 With only some characters fetched, saved data reads and writes exactly as with the whole game.
const test = require('node:test');
const assert = require('node:assert');
const M = require('../../src/js/core/model.js');
const Split = require('../../src/js/core/split.js');
const Games = require('../../src/js/core/games.js');
const PackFiles = require('../../src/js/core/packfiles.js');
const fixture = require('../fixtures/fixture.js');

// The game as the browser holds it after fetching for this saved text: its rules and the characters it names.
function part(id, text, extra = []) {
  const game = PackFiles.files[id + '/game.js'];
  const own = Object.entries(PackFiles.files).filter(([p]) => p.startsWith(id + '/') && !p.includes('/characters/') && !p.endsWith('/game.js')).map(([, v]) => v);
  const names = Object.keys(PackFiles.names).filter((p) => p.startsWith(id + '/')).map((p) => PackFiles.names[p]);
  const who = new Set([...Games.mentioned(id, text + JSON.stringify([own, game.settings || ''])), ...extra]);
  const files = Object.fromEntries(Object.entries(PackFiles.files).filter(([p]) => p.startsWith(id + '/') && (!p.includes('/characters/') || PackFiles.holds.includes(p) || who.has(PackFiles.names[p])))
    .map(([p, v]) => [p.slice(id.length + 1), v]));
  return { pack: Split.join(JSON.parse(JSON.stringify(files))).pack, who, names };
}
const same = (id, saved, label) => {
  const whole = Games.built[id].moves, doc = Split.write(saved, whole);
  const some = part(id, JSON.stringify(doc));
  assert.ok(some.who.size < some.names.length, label + ': the test must leave characters out');
  assert.deepStrictEqual(Split.write(saved, some.pack), doc, label + ': writing');
  assert.deepStrictEqual(Split.read(doc, some.pack), Split.read(doc, whole), label + ': reading');
  assert.deepStrictEqual(Split.write(Split.read(doc, some.pack), some.pack), Split.write(Split.read(doc, whole), whole), label + ': round trip');
  return some;
};

test('R311 the test matchup', () => same('tekken8', M.clone(fixture), 'fixture'));

// Something of every kind that names a character or a move, on characters that are not on screen.
for (const [id, me, them, third] of [['tekken8', 'King', 'Nina', 'Paul'], ['sf6', 'Ryu', 'Ken', 'Cammy']]) {
  test(`R311 ${id}: ticks, sets, results, facts, advice rules and tried results`, () => {
    const whole = Games.built[id].moves;
    const move = (c, n = 0) => { const m = whole.characters.find((x) => x.name === c).moves.filter((x) => x.input)[n]; return { id: m.id, command: (m.follows || '') + m.input }; };
    const data = M.empty();
    Object.assign(data, { me, them });
    data.frames = {
      [them]: { [move(them).command]: { [`punish_${me}`]: move(me).command, [`after_${third}`]: move(third, 1).command, tried: `step left ${third}=win;jab ${me}=loss`, fields: { note: third } } },
      [third]: { [move(third).command]: { block: '-12' } },
    };
    data.moves.push(M.move({ by: me, vs: third, input: move(me, 2).command }));
    // A tick or set id names the move's character, then you, then the command.
    const tick = (c, you, n) => `f:${c}:${you}:${move(c, n).command}`;
    data.focus = [tick(them, me, 3), tick(third, me, 7)];
    data.sets = [{ me, them: third, ids: [tick(third, me, 2)], name: 'drill', answers: { [tick(third, me, 2)]: ['x'] } }];
    data.progress = { [tick(third, me, 4)]: 'got' };
    data.notes = [{ me, them: third, text: 'note' }, { me: '', them: third, text: 'tip', kind: 'tips' }];
    data.rules = [{ id: 'r1', name: 'x', because: 'y', when: { moves: { [third]: [move(third, 5).command] } } }];
    data.off = [`${me}|x|${third}|${move(third, 6).command}`];
    same(id, data, id);
  });
}

test('R311 pre-ID data is not read in part', () => {
  // Data with no matchup list is the older layout: the app fetches the whole game for it.
  assert.ok(!Split.isDoc(JSON.parse(JSON.stringify(fixture))));
});

test('R311 the index lists every character file under the name inside it', () => {
  const files = Object.keys(PackFiles.files).filter((p) => p.includes('/characters/'));
  assert.ok(files.length > 70);
  // A character file in the folder but not in the list would never be fetched.
  const fs = require('fs'), at = __dirname + '/../../src/js/packs/';
  const there = ['tekken8', 'sf6'].flatMap((id) => fs.readdirSync(at + id + '/characters').map((f) => `${id}/characters/${f}`));
  assert.deepStrictEqual(files.slice().sort(), there.sort());
  assert.deepStrictEqual(Object.keys(PackFiles.names).sort(), files.sort());
  for (const p of files) assert.equal(PackFiles.names[p], PackFiles.files[p].name, p);
  for (const id of ['tekken8', 'sf6']) assert.equal(PackFiles.titles[id], PackFiles.files[id + '/game.js'].screen.name);
});

test('R311 the comparison can fail: a character left out changes what is read', () => {
  const whole = Games.built.tekken8.moves, data = M.clone(fixture);
  const paul = whole.characters.find((c) => c.name === 'Paul').moves.find((m) => m.input);
  data.focus = [`f:Paul:King:${(paul.follows || '') + paul.input}`];
  data.me = 'King';
  const doc = Split.write(data, whole);
  const short = { ...whole, characters: whole.characters.filter((c) => c.name !== 'Paul') };
  assert.notDeepStrictEqual(Split.read(doc, short), Split.read(doc, whole));
});

test('R311 the index lists every character file that holds entries of yours', () => {
  const holds = Object.keys(PackFiles.names).filter((p) => Split.yours({ 'characters/x.js': PackFiles.files[p] }));
  assert.deepStrictEqual(PackFiles.holds.slice().sort(), holds.sort());
});
