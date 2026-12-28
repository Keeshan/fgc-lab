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
    return [m, ...cuts.filter((c) => open || search.practice || (ticks.has(c.id) && !ticked.has(c) && ticked.add(c)))];
  });
}
// Whatever else the wiki records about a move, where it says something.
const TEKKEN_EXTRAS = [['total', 'Total frames'], ['reach', 'Range'], ['left', 'Tracking left'], ['right', 'Tracking right'],
  ['crush', 'Crush'], ['alias', 'Also called'], ['alt', 'Also written'], ['num', 'Move list number']];
const extras = (g) => {
  const known = game.extras || TEKKEN_EXTRAS;
  return [...known, ...(game.fields || []).filter((f) => !known.some(([k]) => k === f)).map((f) => [f, f])].map(([key, label]) => [label, g[key]]).filter(([, v]) => v);
};
// ---- a move, shown the same way on every screen: name, command, then its hits and numbers small
const COLUMNS = [['startup', 'Startup'], ['block', 'On block'], ['hit', 'On hit'], ['counter', 'Counter'], ['damage', 'Damage']];
const last = (v) => String(v || '').split(',').pop().trim().split(/[ (]/)[0];
// Damage is given hit by hit, as the game data lists it.
const numbers = (g) => [String(g.startup || '').split(/[\s,]/)[0], g.block && `block ${last(g.block)}`, g.hit && `hit ${last(g.hit)}`,
  g.damage && `damage ${String(g.damage).split(',').map((d) => d.trim()).join(', ')}`].filter(Boolean).join(' · ');
// Icons go with their moves only: what gets past one of yours is not what you are practising.
const factsLine = (g, marked = true) => g ? h('span', { class: 'facts' }, chips(g.level, marked ? g : undefined, true), numbers(g) ? h('span', {}, numbers(g)) : null) : null;
// Your move, from its row in the game data.
const rowData = (r) => ({ level: r[2], damage: r[3], startup: r[4], block: r[5], hit: r[6] });
const moveBlock = (name, input, g, marked) => h('span', { class: 'mv' }, name ? h('b', {}, name) : null, h('span', { class: 'input' }, input || '—'), factsLine(g, marked));
const yourMove = (known, input) => { const r = known.get(input); return r ? moveBlock(r[1], input, rowData(r), false) : null; };
const num = (m) => m.number ? h('span', { class: 'number' }, m.number + '. ') : null;
function moveCard(m) {
  const g = dataOf.get(m), open = view.open === m.id, by = m.by || view.them;
  const band = !g ? '' : S.punishable(g) ? ' bad' : C.values(g).block > 0 ? ' good' : '';
  return h('div', { class: 'move full' + band },
    h('button', { type: 'button', class: 'what', 'aria-expanded': String(open), onclick: toggleOpen(m) },
      h('span', { class: 'title' }, num(m), h('b', { class: 'name' }, m.name || m.input || '—'), starred(by, m.input) ? h('span', { class: 'key', title: 'Key move' }, '★') : null, tag(m.unconfirmed, 'Unconfirmed', 'unconfirmed'),
        g ? C.properties(g.tags).filter(([c]) => ['he', 'hs', 'hb', 'ra', 'hom', 'pc', 'armor', 'invuln'].includes(c)).map(([, label]) => h('em', {}, label)) : null),
      h('span', { class: 'command' }, h('code', { class: 'input' }, m.input || '—'), g && corrected(by, m.input) ? h('span', { class: 'dim small' }, 'edited') : null),
      g ? factsLine(g) : h('span', { class: 'own dim small' }, frames(m))),
    open ? detail(m, g, by) : null);
}
// Everything known about a move.
function detail(m, g, by) {
  const n = g ? C.values(g).block : undefined;
  const sentence = !g ? '' : [n === undefined ? '' : S.punishable(g) ? `You can punish it (${n}).` : n > 0 ? `It keeps the turn on block (+${n}).` : `Safe on block (${n}).`,
    g.into ? `Continues into ${g.into}.` : ''].filter(Boolean).join(' ');
  const tiles = g ? [['Startup', g.startup], ['On block', g.block], ['On hit', g.hit], [labelled('counter', 'Counter hit'), g.counter], ['Damage', g.damage],
    ['Recovery', [g.recovery, g.state].filter(Boolean).join(' ')], ['Hit level', chips(g.level, g, true)], ...(steps() ? [['Goes into', g.into]] : []), ...extras(g), ...Object.entries(g.fields || {})] : [];
  return h('div', { class: 'more' },
    m.mine ? h('div', {}, tag(true, 'Mine', 'mine')) : null,
    sentence ? h('p', {}, sentence) : null,
    g ? h('div', { class: 'tiles' }, tiles.map(([k, v]) => h('div', {}, h('small', {}, k), h('b', {}, v || '–')))) : null,
    list(Object.entries(m.frames)),
    g && C.properties(g.tags).length ? h('p', { class: 'props' }, C.properties(g.tags).map(([, label]) => h('span', {}, label))) : null,
    g && g.notes ? h('div', { class: 'dim small lines' }, g.notes.replace(/^\* /gm, '• ')) : null,
    m.notes ? h('div', { class: 'dim' }, m.notes) : null,
    written(by, m.input));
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
const movesOf = (c) => moveList(c, current().moves.filter((m) => m.by === c), '');
const noted = (m) => current().moves.includes(m);
const known = () => [...new Set([...(game.file ? [] : Games.names(game.id)), ...Object.keys(rows), view.me, view.them, ...current().moves.flatMap((m) => [m.by, m.vs])])].filter(Boolean).sort();
const chooser = (id, label, value, pick) => select({ id, 'aria-label': label }, known().map((c) => [c]), value,
  (c) => withCharacter(c, () => { view.open = ''; pick(c); }));
// A character not fetched yet is fetched first. The screen stays as it is meanwhile, and the last pick wins.
function withCharacter(c, then) {
  const id = game.id;
  const here = !!game.file || !Games.preloaded(id) || !Games.names(id).includes(c) || (Games.has(id, [c]) && !!rows[c]);
  return withFiles(here, c, () => Games.get(id, Games.wanted(id, [c])), () => {
    if (game.id !== id) return false;
    if (!here) readMoves();
    return then();
  }, () => render());
}
const redraw = () => { remember(); render(); };
const fold = (key, title, ...kids) => foldAs('', key, title, ...kids);
const foldAs = (open, key, title, ...kids) => h('details', { open: view[key] ?? shows(open), ontoggle: (e) => { view[key] = e.target.open; remember(); } }, h('summary', {}, title), ...kids);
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
