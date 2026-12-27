// The Practice screen: choose their moves, then answer them.
// ---- ticks last only as long as the practice you are in
let ticks = new Set(), sheet = null;
// Called on the way to any other screen, tab, character or game.
function leavePractice() {
  ticks = new Set();
  sheet = null;
  search.practice = '';
  if (view) Object.assign(view, { run: false, more: false });
}
// ---- which type you are on: defence, or offence where the game has it
const hasOffence = () => game.rules.rulebook === 'tekken8';
const kindNow = () => hasOffence() && view.kind === 'offence' ? 'offence' : 'defence';
const kindSwitch = () => hasOffence() ? h('div', { class: 'row kinds', role: 'group', 'aria-label': 'Type of practice' },
  [['defence', 'Defence'], ['offence', 'Offence']].map(([k, label]) => button(label, () => { view.kind = k; leavePractice(); redraw(); }, { class: 'chip', 'aria-pressed': String(kindNow() === k) }))) : null;
const WORDS = { h: 'high', m: 'mid', l: 'low', t: 'throw', sm: 'special mid', sp: 'special' };
function practiceTab() {
  const { me, them } = view, moves = opponent(), chosen = moves.filter((m) => !m.unconfirmed && ticks.has(m.id));
  const side = (key, label, caption) => h('div', { class: 'side ' + key }, h('small', {}, caption), chooser(key, label, view[key], (c) => {
    view[key] = c;
    leavePractice();
    change((d) => { d.me = view.me; d.them = view.them; });
  }));
  const matchupRow = h('div', { class: 'duo names' }, h('span', { class: 'tick' }), side('them', 'Opponent', 'Opponent'), side('me', 'Your character', 'You'));
  if (kindNow() === 'offence') return { controls: [matchupRow, kindSwitch()], body: offenceList() };
  if (view.run && chosen.length) {
    const found = sortedBy(chosen, (m) => m.number).map(study);
    return { controls: [matchupRow, progress(found)], body: practiceRun(found) };
  }
  view.run = false;
  const list = h('div', { class: 'list' });
  const fill = () => {
    const found = together(sortedBy(M.search(moves, search.practice, searched), (m) => m.number));
    list.replaceChildren(...(found.length ? found.map(choiceRow) : [h('p', { class: 'dim' }, moves.length ? 'No move matches.' : `No ${them} moves for ${me} yet. Add them under ••• then Edit.`)]));
    linkWords(list);
  };
  fill();
  const box = h('input', { type: 'search', placeholder: `Search ${them}’s moves`, 'aria-label': `Search ${them}’s moves`, value: search.practice,
    oninput: (e) => { search.practice = e.target.value; fill(); } });
  const count = chosen.length;
  const go = button(count ? `Start practice (${count}) ›` : '1. Tick the moves that hit you', () => { view.run = true; redraw(); window.scrollTo(0, 0); });
  go.disabled = !count;
  return { controls: [matchupRow, kindSwitch(), h('div', { class: 'row' }, box), moves.length ? h('div', { class: 'banner go' }, go) : null], body: [list] };
}
// One of their moves to tick: its name and command, and nothing about answering it.
function choiceRow(m) {
  const cuts = cutsOf.get(m);
  const name = cutName.has(m) ? '↳ ' + cutName.get(m) : m.name || '';
  const tickIt = h('input', { type: 'checkbox', checked: ticks.has(m.id), 'aria-label': 'Practice ' + (m.name || m.input),
    onchange: (e) => { if (e.target.checked) ticks.add(m.id); else ticks.delete(m.id); render(); } });
  return h('div', { class: 'move choose' + (cutName.has(m) ? ' cut' : '') },
    h('label', {}, m.unconfirmed ? h('span', { class: 'tick' }) : tickIt,
      h('span', { class: 'what-theirs' }, name ? h('b', {}, name) : null, tag(m.unconfirmed, 'Unconfirmed', 'unconfirmed')),
      h('span', { class: 'input' }, m.input || '—')),
    cuts && cuts.count ? button(`${cuts.open ? '▾ Hide' : '▸ Show'} ${cuts.count} shorter`, () => {
      view.cuts = { ...view.cuts, [m.id]: !cuts.open };
      redraw();
    }, { class: 'shorter', 'aria-expanded': String(cuts.open) }) : null);
}
// ---- what the app can answer with
// Your power crushes you can start at any time: not from a stance, from Heat or as part of a string.
const myCrushes = () => (game.moves[view.me] || []).filter((x) => /(^| )pc/.test(x.tags || '') && !x.follows && !x.command.includes('.'))
  .map((x) => ({ input: x.command, name: x.name }));
function cardsFor(m, advice) {
  const data = dataOf.get(m), book = game.rules.rulebook;
  return window.Answers.options({ move: m, data, advice: data ? advice || advise(m) : null, rows: mineByCommand(), crushes: myCrushes(), stop: (l) => S.stop(l), damage: (d) => S.damage(d),
    combo: (input) => (input ? comboOf(view.me, input) : ''), rulebook: book, off: R.offFor(book, game.rules.mechanics, current().off, view.me, view.them, m.input) });
}
// Their move as the game lists it, where it has hits to check.
function checkRow(m) {
  const row = M.byCommand(framesOf(view.them), (r) => r[0]).get(m.input);
  return row && levelsOf(row[2]).length ? row : null;
}
const myEntry = (m) => (((current().frames || {})[view.them]) || {})[keyOf(view.them, m.input)] || {};
const jabStartup = () => { const r = mineByCommand().get('1'); return r ? +((/\d+/.exec(r[4] || '') || [])[0] || 0) : 0; };
// Everything about one of their moves: its checks, the answer in force and how to do it.
function study(m) {
  const data = dataOf.get(m), row = checkRow(m), g = data || {}, entry = row ? myEntry(m) : {};
  const advice = data ? advise(m) : null, res = advice && advice.res;
  const punishes = res ? [...new Set([res.pick, ...res.punishes, ...res.listed, ...(res.groups ? res.groups.safe : [])].filter(Boolean).map((p) => p.input))] : [];
  const marks = g.beatenBy;
  const list = row ? window.Checks.checks({ level: row[2], notes: g.notes, tags: g.tags, beatenBy: marks, entry, me: view.me, duck: ducks(), sidestep: steps(),
    duckable: ducks() ? S.duckable(g) : [], jab: ducks() ? jabStartup() : 0, punishable: S.punishable(g), punishes }) : [];
  const cards = cardsFor(m, advice).filter((c) => c.why !== 'You wrote this');
  const last = levelsOf(g.level).length;
  const way = advice && advice.ways.find(([what]) => what === `Duck hit ${last}` || what === 'Duck it');
  const stop = (res && res.first) || (data ? S.stop(g.level) : 'Block it');
  const said = window.Checks.answer({ level: g.level, written: m.responses.map((r) => r.text), beatenBy: marks, follow: way && way[2], cards: cards.map((c) => c.text),
    punishes, tried: entry.tried, me: view.me, stop: advice ? advice.words(stop) : stop });
  return { m, g, entry, row, checks: list, cards, said };
}
// The checks still to do, those you skipped last time you looked left till last.
const pending = (found) => found.checks.filter((c) => !c.done);
const isChecked = (found) => found.checks.length > 0 && !pending(found).length;
const ASKS = { duck: (c) => `can you duck the ${nth(c.hit)} hit?`, sidestep: () => 'can you sidestep it?', jab: () => 'can you jab between the hits?', punish: () => 'can you punish it?' };
const works = (found) => {
  const marked = (action) => Split.marked(found.g.beatenBy, action).length;
  const punished = [...window.Checks.read(found.entry.tried)].some(([k, v]) => v === 'yes' && k.startsWith(`punish ${view.me} `));
  return found.said.from === 'you' ? 'Your choice'
    : [marked('duck') && 'Duck works', marked('sidestep') && 'Sidestep works', marked('interrupt') && 'Jab works', punished && 'Punish works'].filter(Boolean).join(', ');
};
function answerCard(found) {
  const { m, g, said, checks, entry } = found, known = mineByCommand();
  const tried = window.Checks.started(entry.tried, view.me) || !!(entry.checked || entry.beatenBy);
  const next = pending(found)[0], ok = works(found);
  const done = checks.length - pending(found).length;
  const combo = said.input && comboOf(view.me, said.input);
  const picked_ = found.cards.find((c) => c.text === (said.input || said.text) || c.text === said.text);
  const rule = said.from === 'app' && picked_ && picked_.rule;
  const hits = levelsOf(g.level).length;
  const doubtful = window.Checks.doubt({ text: said.text, hits, wavu: ducks() ? S.duckable(g).filter((n) => !S.marked(g.beatenBy).includes(n)) : [], card: said.from === 'check' ? null : picked_ });
  const way = said.from === 'check' ? '' : window.Checks.how(g.level, said.input, (l) => S.stop(l), said.text, picked_);
  // The move your answer presses, if it presses one, is shown like any other; the words before it lead to it.
  const pressed = [said.input, said.text, said.text.split(', then ').pop()].find((c) => c && known.get(c));
  const lead = !pressed ? said.text : said.text === pressed ? '' : said.text.replace(`, then ${pressed}`, '');
  return card('drill versus',
    h('div', { class: 'theirs' }, button([h('span', {}, m.name || m.input), ' ›'], () => { sheet = { type: 'move', id: m.id }; render(); }, { class: 'link move-name' }),
      h('div', { class: 'input' }, m.input), factsLine(dataOf.get(m))),
    h('div', { class: 'yours' }, lead ? h('div', { class: 'answer' }, said.from === 'you' && !said.input ? linked(known, lead) : lead) : null,
      pressed ? yourMove(known, pressed) : null,
      way ? h('div', { class: 'small dim' }, way) : null,
      doubtful ? tag(true, doubtful, 'unconfirmed') : null,
      ok ? h('div', { class: 'small ok' }, `✓ ${ok}${said.from === 'you' ? '' : ', you checked'}`) : null,
      rule ? h('div', { class: 'small dim' }, ruleTitle(rule)) : null,
      combo ? h('div', { class: 'small dim lines' }, `Your combo: ${combo}`) : null,
      button('Change answer ›', () => { sheet = { type: 'answer', id: m.id }; render(); }, { class: 'link' })),
    next ? h('div', { class: 'checkmove' }, button(['Test options ›', tried ? h('small', {}, ` ${pending(found).length} left`) : null], () => { sheet = { type: 'check', id: m.id, skipped: [] }; render(); }, { class: 'try' })) : null,
    next && tried ? h('div', { class: 'checkmove' }, button('Test again', () => testAgain(m), { class: 'link small' })) : null,
    !next && checks.length ? h('div', { class: 'checkmove' }, button('Tested ✓ · Test again', () => testAgain(m), { class: 'tested' })) : null);
}
// What to do next, and how far you have got. It stays at the top.
function progress(found) {
  const checkable = found.filter((f) => f.checks.length), done = checkable.filter(isChecked).length, all = checkable.length;
  const next = checkable.find((f) => !isChecked(f));
  const text = !all ? `Set ${view.them} to each move and try your answer` : !next ? (all === 1 ? 'Your move is tested ✓' : `All ${all} moves tested ✓`)
    : done ? `Next: test ${next.m.name || next.m.input}` : `Set ${view.them} to each move and test your answer`;
  return h('div', { class: 'banner progress' }, h('span', {}, text), all ? h('b', { class: 'count' }, `${done} of ${all} tested`) : null,
    button('‹ Change moves', () => { view.run = false; sheet = null; redraw(); }, { class: 'link' }));
}
function practiceRun(found) {
  const notes = (kind, title) => {
    const mine = current().notes.filter((n) => n.kind === kind && n.me === view.me && n.them === view.them);
    return [mine.length ? h('h2', {}, title) : null, mine.map((n) => card('', n.text, tags(n)))];
  };
  const unread = current().unplaced.map((u) => card('', h('div', {}, u.text), h('div', { class: 'dim' }, u.why)));
  const open = found.find((f) => sheet && f.m.id === sheet.id);
  return [
    h('div', { class: 'versus heads' }, h('b', { class: 'them' }, `${view.them} does`), h('b', { class: 'me' }, 'You answer')),
    found.map(answerCard),
    fold('more', 'More', h('h2', {}, 'How to practice'), howTo(), beating(view.them),
      notes('glossary', 'Glossary'), notes('rules', 'Matchup rules'), notes('lessons', 'Lessons learned'),
      unread.length ? [h('h2', {}, `Unread lines (${unread.length})`), unread] : null, window.Terms.panel()),
    open ? sheetFor(open) : null,
  ];
}
// ---- offence: four of your moves, suggested from frame data. Tekken 8 only.
function offenceList() {
  return [h('p', { class: 'small dim' }, 'Suggested from frame data: the best on paper, not a pro’s pick. Reach and ease of use are not judged.'),
    h('div', { class: 'quad' }, window.Offence.suggest(framesOf(view.me)).filter((x) => x.input).map((x) => card('drill',
      h('div', { class: 'dim' }, x.title), yourMove(mineByCommand(), x.input),
      h('div', { class: 'small dim' }, x.why)))),
    h('details', { class: 'card basics' }, h('summary', {}, 'How to attack'), h('ol', {}, window.Offence.BASICS.map((t) => h('li', {}, t))))];
}
