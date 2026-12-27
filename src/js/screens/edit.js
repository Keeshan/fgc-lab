// Edit: one editor for everything, kept until Done. The moves part.
// ---- Edit: one editor for everything, kept until Done
const EDIT_TABS = [['moves', 'Moves'], ['matchup', 'Matchup'], ['sessions', 'Sessions'], ['characters', 'Characters'], ['rules', 'Rules']];
// The game's pack as it is kept now, or null where the game can't be changed here.
const packNow = () => (disk.get(game.id) || {}).pack || (Games.preloaded(game.id) ? null : shelf.get(game.id) || null);
const edited = () => !!draft && JSON.stringify([draftPack, draft]) !== opened;
// A copy of your data to change: nothing is kept until Save.
function startDraft() {
  if (store.locked || held()) { say(store.problem || held()); return false; }
  const pack = packNow();
  draft = M.clone(store.data);
  draftPack = pack && M.clone(pack);
  opened = JSON.stringify([draftPack, draft]);
  return true;
}
function startEditing(tab) {
  menu(false);
  if (draft && (screen === 'edit' || edited())) return;
  draft = draftPack = null;
  if (!startDraft()) return;
  const inMoves = view.tab === 'moves';
  screen = 'edit';
  ui = { tab: tab || (inMoves ? 'moves' : 'matchup'), char: (inMoves && view.who) || view.them, open: '', find: '' };
  view.run = false;
  render();
  window.scrollTo(0, 0);
}
function stopEditing() {
  draft = draftPack = null;
  screen = '';
  ui = {};
  reenter();
}
// Puts a pack where the game is kept. store.change() then writes it to the files with your data.
async function setPack(pack) {
  if (!Games.preloaded(pack.id)) await shelf.put(pack);
  const d = disk.get(pack.id);
  if (d) d.pack = pack;
}
// The ready-made advice your rule changes would stop.
const stopped = (data) => {
  if (!Games.preloaded(game.id)) return [];
  const book = game.rules.rulebook, now = R.listed(book, { ...Games.original(game.id), ...Games.changes(game.id, data.gameRules) }.mechanics);
  return R.listed(book, Games.original(game.id).mechanics).filter((r) => !now.some((x) => x.id === r.id)).map((r) => r.name);
};
async function finishEditing(sure) {
  // The suggested session, opened and left as it was, is not saved.
  if (ui.untouched && JSON.stringify(ui.untouched[0]) === ui.untouched[1]) draft.sets = draft.sets.filter((s) => s !== ui.untouched[0]);
  // A defence session with no moves is not kept, and each needs a name of its own.
  if (draft.sets) {
    draft.sets = draft.sets.filter((s) => s.kind === 'offence' || s.ids.length);
    if (!draft.sets.length && !JSON.parse(opened)[1].sets) delete draft.sets;
  }
  const names = new Set();
  for (const s of draft.sets || []) {
    s.name = s.name.trim();
    const key = JSON.stringify([s.name, s.me, s.them]);
    if (!s.name || names.has(key)) return say(s.name ? `Two sessions are called ${s.name}.` : 'Give the session a name.');
    names.add(key);
  }
  if (!edited()) return stopEditing();
  // What you typed stays on screen until it can be kept.
  if (held()) return say(held());
  const lost = stopped(draft).filter((name) => !stopped(store.data).includes(name));
  if (lost.length && !sure) return ask(`This stops advice: ${lost.join(', ')}. Save anyway?`, [['Save anyway', () => finishEditing(true)], ['Keep editing', () => {}]]);
  const [packWas] = JSON.parse(opened);
  if (draftPack) {
    // Lines left empty are dropped.
    for (const c of draftPack.characters) c.moves = c.moves.filter((m) => m.input || m.name);
    for (const c of draftPack.characters) for (const m of c.moves) if (!m.input) return say(`Give ${c.name}’s move “${m.name}” a command.`);
    if (draftPack.rules && draftPack.rules.levels) draftPack.rules.levels = draftPack.rules.levels.filter(([name]) => name.trim());
  }
  const packChanged = !!draftPack && JSON.stringify(draftPack) !== JSON.stringify(packWas);
  if (packChanged) {
    if (JSON.stringify(packNow()) !== JSON.stringify(packWas)) return say('The game changed since you opened Edit, so nothing was saved. Press Cancel and try again.');
    const problem = window.Pack.check(draftPack) || (JSON.stringify(draftPack).length > Games.MAX_PACK ? 'That makes the game too large to keep.' : '');
    if (problem) return say(problem);
  }
  // Lines left empty are dropped, and a doubtful move is never practiced.
  draft.moves.filter((m) => !m.input && !m.name).forEach((m) => M.removeMove(draft, m.id));
  draft.notes = draft.notes.filter((n) => n.text);
  draft.focus = draft.focus.filter((id) => !draft.moves.some((m) => m.id === id && m.unconfirmed));
  const next = draft, nextPack = draftPack, before = store.snapshot(), beforePack = packNow();
  if (packChanged) try { await setPack(nextPack); } catch (e) { return say(refusedPack()); }
  draft = draftPack = null;
  screen = '';
  ui = {};
  const refused = store.change((d) => {
    for (const key of Object.keys(d)) if (!(key in next)) delete d[key];
    Object.assign(d, next);
  });
  reenter();
  if (refused) return say(refused);
  say('Saved.', async () => {
    // A corrected value went into the game itself, so the game goes back as well.
    if (beforePack) try { await setPack(beforePack); } catch (e) { return say(refusedPack()); }
    store.restore(before);
    $('note').hidden = true;
    reenter();
  });
}
// A change to the pack being edited. also(data) carries your notes along.
function editPack(fn, message, also) {
  const next = M.clone(draftPack);
  fn(next);
  const problem = window.Pack.check(next);
  if (problem) return say(problem);
  draftPack = next;
  if (also) also(draft);
  readMoves(draftPack);
  render();
  say(message);
}

// ---- the pieces of the editor
// A fold that stays as you left it when the screen is drawn again. The click is kept at once: the toggle
// event comes later, and a change made in between would draw the fold shut.
const holdFold = (key, title, kids, initially = false, cls) => {
  const el = h('details', { class: cls, open: ui[key] ?? initially },
    h('summary', { onclick: () => { ui[key] = !el.open; } }, title), ...kids);
  return el;
};
const labelled_ = (label, el, cls) => h('label', { class: cls }, h('span', {}, label), el);
const input = (label, value, set, props) => {
  const el = h('input', { type: 'text', 'aria-label': label, autocapitalize: 'off', spellcheck: 'false', ...props });
  el.value = value ?? '';
  el.addEventListener('input', () => set(el.value));
  return labelled_(label, el);
};
const area = (label, value, set, placeholder = '') => {
  const el = textarea(label, value || '', { rows: 2, placeholder });
  el.addEventListener('input', () => set(el.value));
  return labelled_(label, el);
};
const tickbox = (label, on, set) => h('label', { class: 'choice' }, h('input', { type: 'checkbox', checked: !!on, onchange: (e) => set(e.target.checked) }), label);
const choice = (label, choices, value, set) => labelled_(label, select({ 'aria-label': label }, keeping(choices, value), value, set));
// Your entry for a move of character c, under its command.
const entryOf = (c, cmd) => (((draft.frames || {})[c]) || {})[keyOf(c, cmd)] || {};
function setEntry(c, cmd, key, value) {
  const all = draft.frames || (draft.frames = {}), moves = all[c] || (all[c] = {}), at = keyOf(c, cmd);
  const entry = moves[at] || (moves[at] = {});
  if (value === '' || value === undefined) delete entry[key]; else entry[key] = value;
  if (!Object.keys(entry).length) delete moves[at];
  if (!Object.keys(moves).length) delete all[c];
}
const resolves = (rows, cmd) => !cmd || !rows.length || M.meant(rows, cmd).length === 1;
const askedWhy = (rows, cmd) => `‘${cmd}’ matches ${M.meant(rows, cmd).length ? 'more than one move' : 'no move'} in the list: pick it.`;

// ---- Moves: one character's moves, everything about the move itself
// Each item: a move of the game with your entries for it, or a move only you wrote down.
function charItems(c) {
  const rows = framesOf(c), inPack = draftPack && draftPack.characters.find((x) => x.name === c);
  const find = M.byCommand(rows, (r) => r[0]);
  const own = draft.moves.filter((m) => m.by === c);
  const used = new Set();
  const items = rows.map((r, i) => {
    const mine = own.filter((m) => m.input && find.get(m.input) === r).sort((a, b) => !!a.vs - !!b.vs);
    mine.forEach((m) => used.add(m));
    return { key: inPack ? 'p' + i : 'r' + r[0], row: r, at: inPack ? i : null, mine };
  });
  return [...items, ...own.filter((m) => !used.has(m)).map((m) => ({ key: m.id, row: null, at: null, mine: [m] }))];
}
const firstOf = (item, key) => (item.mine.find((m) => m[key]) || {})[key] || '';
const numberOf = (c, item) => firstOf(item, 'number') || (item.row ? entryOf(c, item.row[0]).num || '' : '');
const nameOf = (item) => firstOf(item, 'name') || (item.row && item.row[1]) || '';
const commandOf = (item) => item.row ? item.row[0] : item.mine[0].input;
const packMove = (c, item) => draftPack.characters.find((x) => x.name === c).moves[item.at];
function headBoxes(c, item) {
  return [input('No.', numberOf(c, item), (v) => {
    item.mine.forEach((m) => { m.number = v.trim(); });
    if (!item.mine.length) setEntry(c, item.row[0], 'num', v.trim());
  }),
  input('Name', nameOf(item), (v) => {
    const name = v.trim();
    item.mine.forEach((m) => { m.name = name; });
    if (item.at !== null) { packMove(c, item).name = name; item.row[1] = name; readMoves(draftPack); }
    else if (item.row && !item.mine.length) setEntry(c, item.row[0], 'title', name);
  })];
}
// The command defines a move of a game you can change; a move of your own is picked from the list.
function commandBox(c, item) {
  const rows = framesOf(c);
  if (item.at !== null) {
    const move = packMove(c, item), was = item.row[0];
    const rename = (value) => {
      const next = value.trim(), all = draftPack.characters.find((x) => x.name === c).moves;
      if (next === (move.follows || '') + move.input) return;
      if (next && all.some((m, i) => i !== item.at && M.command((m.follows || '') + m.input) === M.command(next))) {
        render();
        return say('Another move has that command.');
      }
      delete move.follows;
      move.input = next;
      item.mine.forEach((m) => { m.input = next; });
      if (was && next) {
        M.renameMove(draft, c, was, next);
        // The punisher list names commands too.
        for (const p of (draftPack.punishers || {})[c] || []) if (M.command(p[0]) === M.command(was)) p[0] = next;
      }
      readMoves(draftPack);
      render();
    };
    const box = h('input', { type: 'text', 'aria-label': 'Command', autocapitalize: 'off', spellcheck: 'false', onchange: (e) => rename(e.target.value) });
    box.value = was;
    const chips = ['f', 'b', 'd', 'u', '+', ',', ...(game.rules.buttons || []), ...(game.rules.stances || []).map((s) => s + '.')];
    return h('div', {}, labelled_('Command', box), h('div', { class: 'chips', 'aria-label': 'Directions and buttons' },
      chips.map((v) => button(v, () => rename(box.value + v), { class: 'chip' }))));
  }
  if (item.row) {
    return h('div', {}, labelled_('Command', h('input', { type: 'text', 'aria-label': 'Command', value: item.row[0], disabled: true })),
      h('p', { class: 'small dim' }, `${game.name} comes with the app: make a copy under Characters to change its commands.`));
  }
  return pickCommand(rows, item.mine[0]);
}
// The command of a move you wrote down, picked from the list. What the list lacks is marked unconfirmed.
function pickCommand(rows, m) {
  const asked = h('div', { class: 'small doubt' }, resolves(rows, m.input) ? '' : askedWhy(rows, m.input));
  const box = movePick('Command', rows, { value: m.input, other: true, find: resolves(rows, m.input) ? '' : m.input, pick: (value, r) => {
    if (!noted(m)) draft.moves.push(m);
    m.input = value;
    if (!r) m.unconfirmed = true;
    else if (!m.name && r[1]) m.name = r[1];
    render();
  } });
  return h('div', {}, box, asked);
}
const VALUE_BOXES = [['level', 'Hit level'], ['damage', 'Damage'], ['startup', 'Startup'], ['block', 'On block'], ['hit', 'On hit'], ['counter', 'Counter']];
function valueBoxes(c, item) {
  const at = item.row[0], was = (gameRows(c).find((r) => r[0] === at) || []);
  return h('div', { class: 'frameboxes' }, VALUE_BOXES.map(([k, label]) => {
    const i = LABELS.findIndex(([key]) => key === k) + 2;
    return input(labelled(k, label), item.row[i], (v) => {
      const value = v.trim();
      // A game that comes with the app keeps a corrected value with your data too, until its file holds it.
      if (item.at === null || Games.preloaded(game.id)) return setEntry(c, at, k, value === (was[i] || '') ? undefined : value);
      const move = packMove(c, item);
      if (value) move[k] = value; else delete move[k];
      setEntry(c, at, k, undefined);
      readMoves(draftPack);
    });
  }), rangeBox(c, item), ownFields(c, item));
}
// How far the move hits from. The data has it for some moves only, so you can type it in.
function rangeBox(c, item) {
  const at = item.row[0], was = ((gameRows(c).find((r) => r[0] === at) || [])[14] || {}).reach || '';
  return input('Range', ((item.row[14] || {}).reach) || '', (v) => {
    const value = v.trim();
    if (item.at === null || Games.preloaded(game.id)) return setEntry(c, at, 'reach', value === was ? undefined : value);
    const move = packMove(c, item), extra = { ...(move.extra || {}) };
    if (value) extra.reach = value; else delete extra.reach;
    move.extra = extra;
    setEntry(c, at, 'reach', undefined);
    readMoves(draftPack);
  });
}
const STEP_TAGS = [['', 'No, or not known'], ['stp:SSL', 'To the left'], ['stp:SSR', 'To the right'], ['stp:SS', 'Either way']];
// What you have learned beats it: each hit, with what it can be beaten by. Kept as the move's beatenBy.
const SPEEDS = [10, 11, 12, 13, 14, 15];
function hitRow(c, item) {
  const at = item.row[0], marks = entryOf(c, at).beatenBy;
  const levels = String(item.row[2]).split(',').map((l) => l.trim()).filter(Boolean);
  const g = { level: item.row[2], notes: (gameRows(c).find((r) => r[0] === at) || [])[8], beatenBy: marks };
  const set = (action, hit, detail) => setEntry(c, at, 'beatenBy', Split.setMark(entryOf(c, at).beatenBy, action, hit, detail));
  // Picking anything, Nothing included, means you have tried it.
  const tried = () => { setEntry(c, at, 'checked', 'yes'); render(); };
  const hits = levels.length ? levels : ['?'];
  const open = ui.hit && ui.hit[0] === at ? ui.hit[1] : 0;
  const picker = () => {
    const n = open, on = hitMarks(g, n).filter((m) => !m.wavu), level = hits[n - 1] || '';
    const has = (action, key) => on.find((m) => m.action === action && (!key || m.icon === key));
    const pick = (mark, name, held, value) => h('button', { type: 'button', class: 'pickmark', 'aria-label': name, 'aria-pressed': String(!!held),
      onclick: () => { set(mark.action, n, held ? null : value); tried(); } }, icon(mark));
    const cut = has('interrupt');
    const duck = ducks() && n > 1 && level.toLowerCase().startsWith('h');
    return h('div', { class: 'hitpick', role: 'group', 'aria-label': `Hit ${n}` },
      duck ? pick({ action: 'duck', icon: 'D', name: 'Duckable' }, 'Duckable', has('duck'), {}) : null,
      steps() ? Object.entries(SIDES).map(([side, [text, short]]) => pick({ action: 'sidestep', icon: short, name: `Sidesteppable: ${text.toLowerCase()}` },
        `Sidesteppable: ${text.toLowerCase()}`, has('sidestep', short), { side })) : null,
      n > 1 ? pick({ action: 'interrupt', icon: 'I', name: 'Interruptible' }, 'Interruptible', cut, { frames: SPEEDS[0] }) : null,
      button('Nothing', () => { for (const a of ['duck', 'sidestep', 'interrupt']) set(a, n, null); tried(); }, { class: 'pickmark' }),
      cut ? select({ 'aria-label': 'Interrupt with', class: 'speed' }, SPEEDS.map((f) => [String(f), `i${f} or faster`]), cut.speed, (v) => { set('interrupt', n, { frames: +v }); tried(); }) : null);
  };
  return h('div', { class: 'hitrow', role: 'group', 'aria-label': 'Hits' }, h('small', {}, 'Hits'), h('div', {}, hits.map((level, i) => {
    const n = i + 1;
    return h('button', { type: 'button', class: 'hit', 'aria-label': `Hit ${n}`, 'aria-expanded': String(open === n),
      onclick: () => { ui.hit = open === n ? null : [at, n]; render(); } },
      h('span', { class: 'hitmarks' }, levelChip(level), hitMarks(g, n).map((m) => [icon(m), m.speed ? h('small', {}, m.speed) : null])));
  })), open ? picker() : null);
}
// Anything else you want to keep about a move: a name of your choosing and its value.
function ownFields(c, item) {
  const at = item.row[0], held = () => entryOf(c, at).fields || {};
  const put = (name, value) => {
    const fields = { ...held() };
    if (value.trim()) fields[name] = value.trim(); else delete fields[name];
    setEntry(c, at, 'fields', Object.keys(fields).length ? fields : undefined);
  };
  const boxes = Object.entries(held()).map(([name, value]) => input(name, value, (v) => put(name, v)));
  if (ui.adding !== at) return [boxes, button('+ Add field', () => { ui.adding = at; render(); }, { class: 'addfield' })];
  const used = [...new Set(Object.values(draft.frames || {}).flatMap((moves) => Object.values(moves).flatMap((e) => Object.keys(e.fields || {}))))];
  const name = h('input', { 'aria-label': 'Field name', list: 'fieldnames', placeholder: 'Such as Weakness' });
  const value = h('input', { 'aria-label': 'Field value' });
  const add = () => {
    const n = name.value.trim();
    const reserved = [...R.THEIR.map(([k]) => k), ...VALUE_BOXES.map(([, label]) => label), 'name', 'input', 'notes', 'recovery', 'state', 'into', 'range'];
    if (!n || n in Object.prototype || reserved.some((r) => r.toLowerCase() === n.toLowerCase())) return say('Pick another name for the field.');
    if (!value.value.trim()) return say('Give the field a value.');
    put(n, value.value);
    ui.adding = '';
    render();
  };
  return [boxes, h('div', { class: 'newfield' }, labelled_('Field name', name), h('datalist', { id: 'fieldnames' }, used.map((u) => h('option', { value: u }))),
    labelled_('Field value', value), button('Add', add, { class: 'primary' }))];
}
function moveFields(c, item) {
  const at = item.row && item.row[0], pack = item.at !== null ? packMove(c, item) : null;
  const entry = item.row ? entryOf(c, at) : {}, m = item.mine[0];
  const open = (key, title, ...kids) => holdFold(key, title, kids);
  const fields = game.fields || [];
  const added = h('input', { 'aria-label': 'New field name', placeholder: 'New field, such as Range' });
  const addField = () => {
    const name = added.value.trim();
    const reserved = [...R.THEIR.map(([k]) => k), 'name', 'input', 'notes', 'recovery', 'state', 'into'];
    if (!name || fields.includes(name) || reserved.includes(name.toLowerCase()) || name in Object.prototype) return say('Pick another name for the field.');
    editPack((p) => { p.fields = [...(p.fields || []), name]; }, `Added the field ${name}.`);
  };
  // Something about a move you wrote down, not tied to a move of the game.
  const own = !item.row;
  const rest = [commandBox(c, item),
    item.row ? [valueBoxes(c, item),
      area('Combo from this move', entry.combo, (v) => setEntry(c, at, 'combo', v.trim()), 'What follows when it lands'),
      tickbox('Key move ★', entry.key, (on) => setEntry(c, at, 'key', on ? '1' : undefined))] : null,
    open('marks', 'Marks and notes',
      pack && steps() ? choice('Can it be stepped?', STEP_TAGS, String(pack.tags || '').split(/\s+/).filter((t) => t.startsWith('stp:')).join(' '), (v) => {
        pack.tags = [...String(pack.tags || '').split(/\s+/).filter((t) => t && !t.startsWith('stp:')), v].filter(Boolean).join(' ');
        readMoves(draftPack);
      }) : null,
      pack ? area('Move notes', pack.notes, (v) => { if (v) pack.notes = v; else delete pack.notes; readMoves(draftPack); }) : null,
      item.row ? area('Your note', entry.mynote, (v) => setEntry(c, at, 'mynote', v.trim())) : null,
      own ? [area('Notes', m.notes, (v) => { m.notes = v.trim(); }),
        area('Frame data, one "Name: value" per line', Object.entries(m.frames).map(([k, v]) => k + ': ' + v).join('\n'), (v) => { m.frames = toFrames(v); }, 'Punish: 12f')] : null,
      pack ? [fields.map((name) => input(name, (pack.extra || {})[name], (v) => {
        pack.extra = { ...(pack.extra || {}) };
        if (v.trim()) pack.extra[name] = v.trim(); else delete pack.extra[name];
        readMoves(draftPack);
      })), h('div', { class: 'row' }, added, button('Add field', addField))] : null,
      item.row && item.at === null && corrected(c, at) ? button('Game values', () => {
        for (const k of EDITS) setEntry(c, at, k, undefined);
        render();
      }, { class: 'shorter' }) : null),
    item.mine.length && item.mine.some((x) => x.unconfirmed) ? tickbox('Unconfirmed', true, (on) => item.mine.forEach((x) => { x.unconfirmed = on; })) : null,
    own ? tickbox('Unconfirmed', m.unconfirmed, (on) => { m.unconfirmed = on; }) : null,
    pack ? button('Delete move', () => editPack((p) => { p.characters.find((x) => x.name === c).moves.splice(item.at, 1); ui.open = ''; }, 'Move removed. Save keeps that.'), { class: 'shorter' })
      : item.mine.length ? button(own ? 'Delete move' : 'Delete my answer and notes', () => {
        item.mine.forEach((x) => M.removeMove(draft, x.id));
        ui.open = '';
        render();
      }, { class: 'shorter' }) : null];
  // Hits first, the rest under one fold: open in Edit, shut while you practise.
  return item.row ? [hitRow(c, item), holdFold('all', 'Frame data, notes and fields', rest, screen === 'edit', 'allfields')] : rest;
}
const openItem = (key) => () => { ui.open = ui.open === key ? '' : key; render(); };
// Rows filled into a list that a search box narrows without redrawing the box.
function finder(label, items, words, row) {
  const list = h('div', { class: 'list' });
  const fill = () => {
    const q = (ui.find || '').toLowerCase().split(/\s+/).filter(Boolean);
    const found = items.filter((x) => { const text = words(x).toLowerCase(); return q.every((w) => text.includes(w)); });
    list.replaceChildren(...(found.length ? found.map(row) : [h('p', { class: 'dim' }, items.length ? 'No move matches.' : 'No moves yet.')]));
  };
  fill();
  return [h('input', { type: 'search', class: 'wide', placeholder: label, 'aria-label': label, value: ui.find || '', oninput: (e) => { ui.find = e.target.value; fill(); } }), list];
}
function addMove(c) {
  ui.find = '';
  if (draftPack && draftPack.characters.some((x) => x.name === c)) {
    const list = draftPack.characters.find((x) => x.name === c).moves;
    list.push({ input: '' });
    ui.open = 'p' + (list.length - 1);
    readMoves(draftPack);
  } else {
    const m = M.move({ by: c, mine: c === view.me });
    draft.moves.push(m);
    ui.open = m.id;
  }
  render();
  document.querySelector('.editing [aria-label="Name"]').focus();
}
// Commands you wrote that match no move, or more than one: listed for you to pick, never guessed.
function toPick(moves, rows) {
  const odd = moves.filter((m) => !resolves(rows, m.input));
  return odd.length ? h('div', { class: 'card' }, h('b', {}, 'Commands to pick'),
    h('p', { class: 'small' }, 'These match no move, or more than one. Open each and pick its command.'),
    h('ul', {}, odd.map((m) => h('li', {}, h('code', {}, m.input), ' ' + (m.name || ''))))) : null;
}
function movesEditor() {
  const names = known();
  if (!names.includes(ui.char)) ui.char = names[0] || '';
  const c = ui.char;
  if (!c) return [h('p', {}, 'This game has no characters yet. Add one under Characters.')];
  const items = charItems(c);
  const row = (item) => {
    const open = ui.open === item.key;
    return h('div', { class: 'card editmove' + (open ? ' editing' : ''), 'data-command': commandOf(item) },
      h('div', { class: 'frameboxes head' }, headBoxes(c, item)),
      open ? [moveFields(c, item), button('▾ Close', openItem(item.key), { class: 'shorter', 'aria-expanded': 'true' })]
        : button([h('span', {}, '▸ Open '), h('code', {}, commandOf(item) || 'new move'), firstOf(item, 'unconfirmed') ? tag(true, 'Unconfirmed', 'unconfirmed') : null],
          openItem(item.key), { class: 'shorter', 'aria-expanded': 'false' }));
  };
  return [labelled_('Character', select({ 'aria-label': 'Character' }, names.map((n) => [n]), c, (v) => { ui.char = v; ui.open = ''; ui.find = ''; render(); })),
    toPick(draft.moves.filter((m) => m.by === c && m.input), framesOf(c)),
    finder(`Search ${c}’s moves`, items, (x) => `${commandOf(x)} ${nameOf(x)} ${numberOf(c, x)}`, row),
    h('div', { class: 'row' }, button('+ Add move', () => addMove(c))),
    holdFold('table', `Add frame data for ${c}`, [
      paste('Paste a table', 'First line names the columns, for example: Move, Input, Startup, Block. Separate with tabs or |', 'Add table', (text) => {
        const { rows: found, unplaced } = I.parseTable(text);
        const r = I.addTable(draft, found, c, c === view.me, gameRows(c));
        draft.unplaced.push(...unplaced);
        say(`${r.added} moves added, ${r.filled} empty fields filled, ${unplaced.length} lines unplaced, ${r.ask} commands to pick.`);
      })])];
}
