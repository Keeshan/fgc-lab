// Lists of moves, one row each.
const toggleOpen = (m) => () => { view.open = view.open === m.id ? '' : m.id; render(); };
// What to call a string cut short, which the game data leaves unnamed.
const cutName = new WeakMap(), cutsOf = new WeakMap();
const hitsIn = (input) => input.split(/(?=[,>])/).filter((p) => /\d/.test(p)).length;
// They can stop a string early, so each shorter one is listed under it, as a move of its own.
function together(found) {
  // One hit alone, such as df+1, is a move in its own right and stays where it is.
  const spare = new Map(found.filter((m) => !m.name && hitsIn(m.input) > 1).map((m) => [M.command(m.input), m]));
  const under = new Map();
  for (const m of found.filter((x) => x.name)) {
    const cuts = S.stops(m.input).reverse().map((short) => spare.get(M.command(short))).filter(Boolean);
    for (const c of cuts) cutName.set(c, `First ${hitsIn(c.input)} hits`);
    under.set(m, cuts);
  }
  const moved = new Set([...under.values()].flat()), ticked = new Set();
  // Folded under their string until asked for, or until you tick one or search. Two strings can share one.
  return found.filter((m) => !moved.has(m)).flatMap((m) => {
    const cuts = under.get(m) || [], open = !!(view.cuts || {})[m.id];
    cutsOf.set(m, { count: cuts.length, open });
    return [m, ...cuts.filter((c) => open || search.practice || (picked(c) && !ticked.has(c) && ticked.add(c)))];
  });
}
const num = (m) => m.number ? h('span', { class: 'number' }, m.number + '. ') : null;
function duel(m, tick, known) {
  const open = view.open === m.id, g = dataOf.get(m) || {};
  const cuts = cutsOf.get(m);
  const more = cuts && cuts.count ? button(`${cuts.open ? '▾ Hide' : '▸ Show'} ${cuts.count} shorter`, () => {
    view.cuts = { ...view.cuts, [m.id]: !cuts.open };
    redraw();
  }, { class: 'shorter', 'aria-expanded': String(cuts.open) }) : null;
  return h('div', { class: 'move duel' + (cutName.has(m) ? ' cut' : '') },
    h('div', { class: 'duo' },
      tick ? tickBox(m) : h('span', { class: 'tick' }),
      h('button', { type: 'button', class: 'what theirs', 'aria-expanded': String(open), onclick: toggleOpen(m) },
        h('span', { class: 'name' }, num(m), cutName.has(m) ? '↳ ' + cutName.get(m) : m.name || '—', h('span', { class: 'chevron' }, open ? ' ▾' : ' ›'), starred(view.them, m.input) ? h('span', { class: 'key', title: 'Key move' }, ' ★') : null),
        h('span', { class: 'command' }, h('span', { class: 'input' }, m.input || '—'), chips(g.level, g)),
        theirFrames(m),
        dataOf.get(m) ? S.evade(dataOf.get(m), framesOf(view.me)).filter(fact).map(([what]) => h('span', { class: 'fact' }, what)) : null),
      yourSide(m, known)),
    more,
    open ? h('div', { class: 'more' },
      h('div', {}, m.mine && tag(true, 'Mine', 'mine')),
      list([...LABELS.map(([k, label]) => [label, k === 'level' ? chips(g.level, g) : g[k]]), ...Object.entries(m.frames), ...Object.entries(g.fields || {})]),
      h('div', { class: 'answer' }, answers(m)), ideas(m), written(view.them, m.input),
      extras(g).length || g.notes ? h('details', { class: 'alldata' }, h('summary', {}, 'All move data'),
        list([['Recovery', [g.recovery, g.state].filter(Boolean).join(' ')], ['Goes into', g.into], ...extras(g)]),
        g.notes ? h('div', { class: 'dim small lines' }, g.notes.replace(/^\* /gm, '• ')) : null) : null,
      m.notes ? h('div', { class: 'dim' }, m.notes) : null) : null);
}
function row(m, { answer, tick, known } = {}) {
  return answer ? duel(m, tick, known) : moveCard(m);
}
// Whatever else the wiki records about a move, where it says something.
const TEKKEN_EXTRAS = [['total', 'Total frames'], ['reach', 'Range'], ['left', 'Tracking left'], ['right', 'Tracking right'],
  ['crush', 'Crush'], ['alias', 'Also called'], ['alt', 'Also written'], ['num', 'Move list number']];
const extras = (g) => {
  const known = game.extras || TEKKEN_EXTRAS;
  return [...known, ...(game.fields || []).filter((f) => !known.some(([k]) => k === f)).map((f) => [f, f])].map(([key, label]) => [label, g[key]]).filter(([, v]) => v);
};
// ---- Moves: one move, with its five numbers in the same columns as every other
const COLUMNS = [['startup', 'Startup'], ['block', 'On block'], ['hit', 'On hit'], ['counter', 'Counter'], ['damage', 'Damage']];
const shown = (g) => ({ startup: String(g.startup || '').split(/[\s,]/)[0], block: String(g.block || '').split(',').pop().trim().split(/[ (]/)[0],
  hit: String(g.hit || '').split(',').pop().trim().split(/[ (]/)[0], counter: String(g.counter || '').split(',').pop().trim().split(/[ (]/)[0], damage: S.damage(g.damage) || '' });
function moveCard(m) {
  const g = dataOf.get(m), open = view.open === m.id, by = m.by || view.them;
  const band = !g ? '' : S.punishable(g) ? ' bad' : C.values(g).block > 0 ? ' good' : '';
  const five = g && shown(g);
  return h('div', { class: 'move full' + band },
    h('button', { type: 'button', class: 'what', 'aria-expanded': String(open), onclick: toggleOpen(m) },
      h('span', { class: 'title' }, num(m), h('b', { class: 'name' }, m.name || m.input || '—'), starred(by, m.input) ? h('span', { class: 'key', title: 'Key move' }, '★') : null, tag(m.unconfirmed, 'Unconfirmed', 'unconfirmed'),
        g ? C.properties(g.tags).filter(([c]) => ['he', 'hs', 'hb', 'ra', 'hom', 'pc', 'armor', 'invuln'].includes(c)).map(([, label]) => h('em', {}, label)) : null),
      h('span', { class: 'command' }, h('code', { class: 'input' }, m.input || '—'), g ? chips(g.level, g) : null,
        g && corrected(by, m.input) ? h('span', { class: 'dim small' }, 'edited') : null),
      g ? h('span', { class: 'cols' }, COLUMNS.map(([k]) => h('span', { class: k }, five[k] || '–')))
        : h('span', { class: 'own dim small' }, frames(m))),
    open ? detail(m, g, by) : null);
}
// Everything known about a move.
function detail(m, g, by) {
  const theirs = M.byCommand(opponent().filter((x) => !x.unconfirmed), (x) => x.input).get(m.input);
  const n = g ? C.values(g).block : undefined;
  const sentence = !g ? '' : [n === undefined ? '' : S.punishable(g) ? `You can punish it (${n}).` : n > 0 ? `It keeps the turn on block (+${n}).` : `Safe on block (${n}).`,
    g.into ? `Continues into ${g.into}.` : ''].filter(Boolean).join(' ');
  const tiles = g ? [['Startup', g.startup], ['On block', g.block], ['On hit', g.hit], [labelled('counter', 'Counter hit'), g.counter], ['Damage', g.damage],
    ['Recovery', [g.recovery, g.state].filter(Boolean).join(' ')], ['Hit level', chips(g.level, g)], ...(steps() ? [['Goes into', g.into]] : []), ...extras(g), ...Object.entries(g.fields || {})] : [];
  return h('div', { class: 'more' },
    m.mine ? h('div', {}, tag(true, 'Mine', 'mine')) : null,
    sentence ? h('p', {}, sentence) : null,
    g ? h('div', { class: 'tiles' }, tiles.map(([k, v]) => h('div', {}, h('small', {}, k), h('b', {}, v || '–')))) : null,
    list(Object.entries(m.frames)),
    g && C.properties(g.tags).length ? h('p', { class: 'props' }, C.properties(g.tags).map(([, label]) => h('span', {}, label))) : null,
    g && g.notes ? h('div', { class: 'dim small lines' }, g.notes.replace(/^\* /gm, '• ')) : null,
    m.notes ? h('div', { class: 'dim' }, m.notes) : null,
    written(by, m.input),
    theirs ? h('div', { class: 'acts' },
      button(picked(theirs) ? '✓ In practice' : '+ Practise this', () => change((d) => { M.toggleFocus(d, theirs); }), { 'aria-pressed': String(picked(theirs)) })) : null);
}

// What a search looks in: the move, its frame data and everything behind the taps.
const searched = (m) => [dataOf.get(m) ? C.words(m.input, dataOf.get(m)) : '', m.notes, ...Object.values(m.frames), ...m.responses.flatMap((r) => [r.text, r.alt])].join(' ');

// The game's data for each move shown, and your notes over it.
const dataOf = new WeakMap();
const moveList = (by, mine, vs) => M.movelist(framesOf(by), mine, by, vs).map(([m, data]) => {
  if (data) dataOf.set(m, data);
  // A number you gave a game move shows, without making it one of your moves.
  if (data && !m.number) m.number = corrections(by, m.input).num || '';
  return m;
});
const opponent = () => moveList(view.them, M.matchup(current(), view.me, view.them), view.me);
const picks = () => M.sortBy(opponent().filter((m) => !m.unconfirmed && picked(m)), (m) => m.number, 1);
const movesOf = (c) => moveList(c, current().moves.filter((m) => m.by === c), '');
const noted = (m) => current().moves.includes(m);
const known = () => [...new Set([...Object.keys(rows), view.me, view.them, ...current().moves.flatMap((m) => [m.by, m.vs])])].filter(Boolean).sort();
const chooser = (id, label, value, pick) => select({ id, 'aria-label': label }, known().map((c) => [c]), value,
  (c) => { view.open = ''; pick(c); });
const redraw = () => { remember(); render(); };
const fold = (key, title, ...kids) => foldAs('', key, title, ...kids);
const foldAs = (open, key, title, ...kids) => h('details', { open: view[key] ?? shows(open), ontoggle: (e) => { view[key] = e.target.open; remember(); } }, h('summary', {}, title), ...kids);
// The rows, and a search box that shows when asked for. Typing redraws only the rows, so the keyboard stays up.
function searchList(key, label, moves, pick, opts, none) {
  const list = h('div', { class: 'list' });
  const fill = () => {
    const found = pick(M.search(moves, search[key], searched));
    list.replaceChildren(...(found.length ? found.map((m) => row(m, opts(m))) : [h('p', { class: 'dim' }, moves.length ? 'No move matches.' : none)]));
    linkWords(list);
  };
  fill();
  const box = h('input', { type: 'search', placeholder: label, 'aria-label': label, value: search[key], oninput: (e) => { search[key] = e.target.value; fill(); } });
  const shown = view.finding || !!search[key];
  const find = button('🔍', () => {
    view.finding = !shown;
    if (shown) search[key] = '';
    redraw();
    if (view.finding) document.querySelector('input[type="search"]').focus();
  }, { class: 'find', 'aria-label': 'Search', 'aria-pressed': String(shown) });
  if (key === 'practice') find.textContent = 'Search';
  return { find, box: shown ? h('div', { class: 'row' }, box) : null, list };
}
// A box to paste into, and the button that reads it.
function paste(label, placeholder, action, read) {
  const box = textarea(label, '', { placeholder });
  return [box, bar(button(action, () => {
    if (!box.value.trim()) return;
    read(box.value);
    render();
  }))];
}
// Moves with no value go last.
const sortedBy = (moves, value) => { const has = (m) => value(m) !== undefined && value(m) !== ''; return [...M.sortBy(moves.filter(has), value, 1), ...moves.filter((m) => !has(m))]; };
