// The Practice screen: choose their moves, then answer them.
// ---- your ticks are kept in your data (focus). The cards you have open last only as long as the practice you are in.
// `ticks` is what the screen draws: read from your data, or on its own where your data can't be read.
let ticks = new Set(), sheet = null;
const unfolded = new Set(), picks = new Map(), hitAt = new Map(), wide = new Set(), outOpen = new Set();
// Called on the way to any other screen, tab, character or game.
function leavePractice() {
  ticks = new Set();
  sheet = null;
  unfolded.clear();
  picks.clear();
  hitAt.clear();
  wide.clear();
  outOpen.clear();
  search.practice = '';
  if (view) Object.assign(view, { run: false, more: false });
}
// ---- which type you are on: defence, or offence where the game has it
const hasOffence = () => game.rules.rulebook === 'tekken8';
const kindNow = () => hasOffence() && view.kind === 'offence' ? 'offence' : 'defence';
const kindSwitch = () => hasOffence() ? h('div', { class: 'row kinds', role: 'group', 'aria-label': 'Type of practice' },
  [['defence', 'Defence'], ['offence', 'Offence']].map(([k, label]) => button(label, () => { view.kind = k; leavePractice(); redraw(); }, { class: 'chip', 'aria-pressed': String(kindNow() === k) }))) : null;
function setTicks(ids, on) {
  if (store.locked) { for (const id of ids) if (on) ticks.add(id); else ticks.delete(id); render(); return; }
  change((d) => { d.focus = d.focus.filter((id) => !ids.includes(id)); if (on) d.focus.push(...ids); });
}
// Every tick of the matchup on screen goes, shown or not. Undo puts back only those.
function clearTicks(ids) {
  setTicks(ids, false);
  say('Ticks cleared', () => { unsay(); setTicks(ids, true); });
}
function practiceTab() {
  if (!store.locked) ticks = new Set(current().focus);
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
    const back = button('‹ Change moves', () => { view.run = false; sheet = null; unfolded.clear(); picks.clear(); redraw(); }, { class: 'link' });
    return { controls: [matchupRow, h('div', { class: 'row' }, back)], body: practiceRun(found) };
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
  const ticked = moves.filter((m) => ticks.has(m.id)).map((m) => m.id);
  const go = button(count ? `Start practice (${count}) ›` : '1. Tick the moves that hit you', () => { view.run = true; redraw(); window.scrollTo(0, 0); });
  go.disabled = !count;
  return { controls: [matchupRow, kindSwitch(), h('div', { class: 'row' }, box, ticked.length ? button('Clear all', () => clearTicks(ticked), { class: 'link clearall' }) : null), moves.length ? h('div', { class: 'banner go' }, go) : null], body: [list] };
}
// One of their moves to tick: its name and command, and nothing about answering it.
function choiceRow(m) {
  const cuts = cutsOf.get(m);
  const name = cutName.has(m) ? '↳ ' + cutName.get(m) : m.name || '';
  const tickIt = h('input', { type: 'checkbox', checked: ticks.has(m.id), 'aria-label': 'Practice ' + (m.name || m.input),
    onchange: (e) => setTicks([m.id], e.target.checked) });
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
// Looked up without building the whole list of your moves: every icon asks.
const jabStartup = () => { const r = gameRows(view.me).find((x) => x[0] === '1'); return r ? +((/\d+/.exec((corrections(view.me, '1').startup) || r[4] || '') || [])[0] || 0) : 0; };
// One of your punishes, as its line shows it.
function punisher(input, known = mineByCommand()) {
  const r = known.get(input) || [];
  return { input, name: r[1] || '', frames: +((/\d+/.exec(r[4] || '') || [])[0] || 0), damage: S.damage(r[3] || ''), launch: /\d\s*[ad](?![a-z])/i.test(r[6] || '') };
}
// Everything about one of their moves: its checks, the answer in force and how to do it.
function study(m) {
  const data = dataOf.get(m), row = checkRow(m), shared = (data || {}).beatenBy, entry = row ? myEntry(m) : {};
  // Their move as your character sees it: your own sidestep and jab results are part of its marks.
  const marks = window.Checks.mineOver(shared, entry.tried, view.me, jabStartup());
  const g = { ...(data || {}), tried: entry.tried, me: view.me, beatenBy: marks };
  const advice = data ? advise(m) : null, res = advice && advice.res;
  const found = res ? [...new Set([res.pick, ...res.punishes, ...res.listed, ...(res.groups ? res.groups.safe : [])].filter(Boolean).map((p) => p.input))] : [];
  // Launchers first, then what does the most damage.
  const known = mineByCommand(), every = [...new Set([...found, ...((res && res.all) || [])])].map((input) => punisher(input, known));
  const punishes = every.sort((a, b) => b.launch - a.launch || b.damage - a.damage || a.frames - b.frames).map((p) => p.input);
  const list = row ? window.Checks.checks({ level: row[2], notes: g.notes, tags: g.tags, beatenBy: marks, entry, me: view.me, duck: ducks(), sidestep: steps(),
    duckable: ducks() ? S.duckable(g) : [], jab: ducks() ? jabStartup() : 0, punishable: S.punishable(g), punishes, pick: picks.get(m.id), at: hitAt.get(m.id) }) : [];
  const cards = cardsFor(m, advice).filter((c) => c.why !== 'You wrote this');
  const last = levelsOf(g.level).length;
  const way = advice && advice.ways.find(([what]) => what === `Duck hit ${last}` || what === 'Duck it');
  const stop = (res && res.first) || (data ? S.stop(g.level) : 'Block it');
  const said = window.Checks.answer({ level: g.level, written: m.responses.map((r) => r.text), beatenBy: marks, follow: way && way[2], cards: cards.map((c) => c.text),
    punishes, tried: entry.tried, me: view.me, stop: advice ? advice.words(stop) : stop });
  return { m, g, shared, entry, row, checks: list, cards, said };
}
// Every line has a result of your own.
const isTested = (found) => found.checks.length > 0 && found.checks.every((c) => c.yours);
const works = (found) => {
  const marked = (action) => Split.marked(found.g.beatenBy, action).length;
  const punished = [...window.Checks.read(found.entry.tried)].some(([k, v]) => v === 'yes' && k.startsWith(`punish ${view.me} `));
  return found.said.from === 'you' ? 'Your choice'
    : [marked('duck') && 'Duck works', marked('sidestep') && 'Sidestep works', marked('interrupt') && 'Jab works', punished && 'Punish works'].filter(Boolean).join(', ');
};
// Where the answer is only to block and their move leaves you ahead.
function yourTurn({ said, g, m }) {
  if (!S.turn || said.from !== 'app' || said.input || !/^(Block it|Block, watching for the low|Stand and hold back(, watching for the low)?)$/.test(said.text)) return null;
  const theirJab = framesOf(view.them).find((r) => r[0] === '1');
  const next = S.turn(framesOf(view.me), g, +((/\d+/.exec((theirJab || [])[4] || '') || [])[0] || 10));
  return next && h('div', { class: 'turn' }, h('b', {}, `Then it is your turn (+${next.plus})`),
    next.moves.map((x) => h('div', {}, moveBlock(x.name, x.input, x.level.startsWith('t') ? { ...rowData(x.row), block: '' } : rowData(x.row), false),
      h('div', { class: 'small' }, x.why))),
    h('div', { class: 'small dim' }, 'Not guaranteed: they can still duck, step or block'));
}
function answerCard(found) {
  const { m, g, said, checks } = found, known = mineByCommand();
  const ok = works(found), open = unfolded.has(m.id);
  const combo = said.input && comboOf(view.me, said.input);
  const picked_ = found.cards.find((c) => c.text === (said.input || said.text) || c.text === said.text);
  const rule = said.from === 'app' && picked_ && picked_.rule;
  const hits = levelsOf(g.level).length;
  const doubtful = window.Checks.doubt({ text: said.text, hits, wavu: ducks() ? S.duckable(g).filter((n) => !S.marked(g.beatenBy).includes(n)) : [], card: said.from === 'check' ? null : picked_ });
  const way = said.from === 'check' && !said.punish ? '' : window.Checks.how(g.level, said.input, (l) => S.stop(l), said.text, picked_);
  // The move your answer presses, if it presses one, is shown like any other; the words before it lead to it.
  const pressed = [said.input, said.text, said.text.split(', then ').pop()].find((c) => c && known.get(c));
  const lead = !pressed ? said.text : said.text === pressed ? '' : said.text.replace(`, then ${pressed}`, '');
  const el = card('drill versus',
    h('div', { class: 'theirs' }, button([h('span', {}, m.name || m.input), ' ›'], () => { sheet = { type: 'move', id: m.id }; render(); }, { class: 'link move-name' }),
      h('div', { class: 'input' }, m.input), factsLine(g)),
    h('div', { class: 'yours' }, lead ? h('div', { class: 'answer' }, said.from === 'you' && !said.input ? linked(known, lead) : lead) : null,
      pressed ? yourMove(known, pressed) : null,
      way ? h('div', { class: 'small dim' }, way) : null,
      doubtful ? tag(true, doubtful, 'unconfirmed') : null,
      ok ? h('div', { class: 'small ok' }, `✓ ${ok}${said.from === 'you' ? '' : ', you checked'}`) : null,
      rule ? h('div', { class: 'small dim' }, ruleTitle(rule)) : null,
      combo ? h('div', { class: 'small dim lines' }, `Your combo: ${combo}`) : null,
      // Open, it is under the card; its Close is there.
      checks.length && !open ? button(isTested(found) ? 'Tested ✓ · Change results' : 'Alternatives ⌄', () => { unfolded.add(m.id); render(); },
        { class: isTested(found) ? 'alt tested' : 'alt' }) : null,
      button('Change answer ›', () => { sheet = { type: 'answer', id: m.id }; render(); }, { class: 'link' })),
    open ? alternatives(found) : yourTurn(found));
  el.dataset.id = m.id;
  return el;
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
    found.some((f) => f.checks.length) ? h('p', { class: 'small dim intro' }, 'Alternatives: try other ways to beat a move and save what works.') : null,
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
