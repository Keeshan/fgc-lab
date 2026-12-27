// Picking a move from a move list.
// Each response, with the frames of the moves it names, and what hits them if they are knocked down.
const answers = (m, full = shows('move.used')) => m.responses.map((r) => {
  const yours = framesOf(view.me), used = full ? S.refs(r.text + ' ' + r.alt, yours) : [];
  const down = used.some((u) => u.down) ? S.grounded(yours) : [];
  return h('div', {}, r.text, r.alt ? h('small', { class: 'dim' }, ' or ' + r.alt) : null,
    used.map((u) => h('div', { class: 'dim small' }, `${u.input} ${u.name}`.trim(), u.level ? [' · ', chipsOf(view.me, u.input, u.level)] : null,
      [u.startup, u.block && u.block + ' on block'].filter(Boolean).map((t) => ' · ' + t))),
    down.length ? h('details', {}, h('summary', {}, 'They’re down: moves noted about grounded opponents'),
      down.map((g) => h('div', { class: 'small' }, `${g.input} ${g.name}: ${g.note}`))) : null);
});
// A move is picked from a move list, so it is written the way the game writes it. Each choice shows what tells
// two apart: command (capitals count), name, level and on block. Rows are [command, name, level, , , on block].
const describe = (r) => [r[0], r[1], r[2], r[5] && 'on block ' + r[5]].filter(Boolean).join(' · ');
// pick(command, row) takes the choice. `first` is the choice for none. `other` allows a move the list
// hasn't got, as a choice of its own. `find` is what to search for on opening.
function movePick(label, rows, { value = '', first, other, find = '', pick = () => {}, keeps = true } = {}) {
  const known = () => M.byCommand(rows, (r) => r[0]).get(value);
  const shown = h('span', { class: 'chosen' }), list = h('div', { class: 'picklist' });
  const tell = () => { shown.textContent = !value ? first || '' : known() ? describe(known()) : `${value} (not in the list)`; };
  const choose = (v, r) => {
    if (keeps) { value = v; tell(); }
    el.open = false;
    pick(v, r);
    el.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const fill = () => {
    const q = search.value.trim().toLowerCase();
    const found = rows.filter((r) => `${r[0]} ${r[1] || ''}`.toLowerCase().includes(q));
    const option = (text, v, r) => h('button', { type: 'button', class: 'pickrow', onclick: () => choose(v, r) }, text);
    list.replaceChildren(...[first && !q ? option(first, '') : null, ...found.slice(0, 100).map((r) => option(describe(r), r[0], r)),
      found.length > 100 ? h('p', { class: 'small dim' }, `${found.length - 100} more: search to narrow them down.`) : null,
      found.length ? null : h('p', { class: 'small dim' }, 'No move found.')].filter(Boolean));
  };
  const search = h('input', { type: 'search', 'aria-label': `Find: ${label}`, placeholder: 'Command or name', value: find,
    oninput: (e) => { e.stopPropagation(); fill(); }, onchange: (e) => e.stopPropagation() });
  const typed = h('input', { type: 'text', hidden: true, 'aria-label': `${label}, not in the list`, placeholder: 'Type the command',
    onchange: (e) => { e.stopPropagation(); const v = e.target.value.trim(); if (v) choose(v); } });
  const el = h('details', { class: 'movepick', 'aria-label': label, ontoggle: () => { if (el.open) fill(); } },
    h('summary', {}, h('b', {}, label), ' ', shown), search, list,
    other ? h('div', {}, button('Not in the list', () => { const v = search.value.trim(); if (v) return choose(v); typed.hidden = false; typed.focus(); }, { class: 'shorter' }), typed) : null);
  Object.defineProperty(el, 'value', { get: () => value, set: (v) => { value = v; tell(); } });
  tell();
  return el;
}
// Add a move to a response: yours, the common movement and defence, and what is noted about grounded opponents.
function responsePick(label, add) {
  const yours = framesOf(view.me);
  const own = current().moves.filter((x) => x.by === view.me && x.input && !yours.some((r) => r[0] === x.input)).map((x) => [x.input, x.name]);
  const down = S.grounded(yours).map((g) => [g.input, `${g.name} (on a grounded opponent)`]);
  return movePick(label, [...S.COMMON.map((c) => [c]), ...yours, ...own, ...down], { pick: add, keeps: false });
}
// Advice at entry, never a refusal: your moves offered as a punish where the data says they can't be.
function doubts(input, text) {
  const theirs = input && M.byCommand(framesOf(view.them), (r) => r[0]).get(input);
  const block = theirs ? C.values({ block: theirs[5] }).block : undefined;
  // What follows a duck, a sidestep or a whiff is not a punish on block.
  if (block === undefined || /duck|side ?step|\bSS[LR]?\b|whiff|\bif\b/i.test(text)) return [];
  const safe = !S.punishable({ level: theirs[2], block: theirs[5] });
  return S.refs(text, framesOf(view.me)).map((u) => {
    const startup = C.values({ startup: u.startup }).startup;
    return safe ? `${theirs[0]} is ${theirs[5]} on block: not punishable, so ${u.input} is not a guaranteed punish.`
      : startup > -block ? `${u.input} is i${startup}: too slow to punish ${block} on block.` : '';
  }).filter(Boolean);
}
const warn = (texts) => texts.map((t) => h('div', { class: 'small doubt', role: 'status' }, t));
