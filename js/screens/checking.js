// What to try against their move, inside its card, and the sheets that open over a practice: the answers
// to pick from, and all about their move. Every tap is saved at once.
// Saves a change to your data and offers it back. False where it was refused.
function saveTap(fn, saved = 'Saved.') {
  let done = false;
  undoable(saved, () => {
    const refused = store.change(fn);
    if (refused) { say(refused); return false; }
    done = true;
    render();
  });
  if (done) $('note').dataset.kind = 'practice';
}
// Your entry for one of their moves, made if need be and dropped once it holds nothing.
function onEntry(d, m, fn) {
  const all = d.frames || (d.frames = {}), moves = all[view.them] || (all[view.them] = {}), at = keyOf(view.them, m.input);
  const entry = moves[at] || (moves[at] = {});
  fn(entry);
  for (const k of Object.keys(entry)) if (entry[k] === '' || entry[k] === undefined) delete entry[k];
  if (!Object.keys(entry).length) delete moves[at];
  if (!Object.keys(moves).length) delete all[view.them];
}
// What a duck mark holds for a result, or null where it did not work.
const markFor = (check, value) => value === 'yes' ? {} : null;
// Saves a result, or takes it back where value is empty. No message, and the card stays where it is on screen.
function result(found, check, value) {
  const at = () => { const el = $('main').querySelector(`.drill[data-id="${CSS.escape(found.m.id)}"]`); return el ? el.getBoundingClientRect().top : 0; };
  const before = at();
  const refused = store.change((d) => onEntry(d, found.m, (e) => {
    e.tried = window.Checks.record(e.tried, check.key, value);
    // Only a duck is true for everyone: a sidestep or a jab stays your own result.
    if (check.kind === 'duck') e.beatenBy = Split.setMark(e.beatenBy || found.shared, 'duck', check.hit, markFor(check, value));
  }));
  if (refused) return say(refused);
  // An Undo still on offer for practice would take this back with it. Anything else stays.
  if ($('note').dataset.kind === 'practice') unsay();
  render();
  window.scrollBy(0, at() - before);
}
// ---- what to try in the game, one line each, and what happened
const before = (n) => n === 1 ? 'as it starts' : n === 2 ? 'block 1st' : `block the first ${n - 1}`;
// The name of a line and how to try it. With more than one hit to choose from, the buttons under it say which.
const LINES = {
  duck: (c) => [c.hits.length > 1 ? 'Duck' : `Duck ${nth(c.hit)} hit`, `${before(c.hit)}, then hold down`],
  sidestep: (c) => [c.hits.length > 1 ? 'Sidestep' : 'Sidestep it', c.hit > 1 ? `${before(c.hit)}, then step` : 'tap up or down'],
  jab: (c) => [c.hits.length > 1 ? 'Jab' : `Jab ${nth(c.hit)} hit`, `${before(c.hit)}, then press 1`],
  punish: (c) => ['Punish', c.command ? 'after blocking it all' : 'none left to try'],
};
function alternatives(found) {
  const { m, checks } = found;
  const tap = (check, label, on, value, name) => button(label, () => result(found, check, value), { 'aria-pressed': String(on), 'aria-label': name });
  const line = (check) => {
    const [title, how] = LINES[check.kind](check);
    const state = check.yours || check.data;
    const buttons = check.kind === 'sidestep'
      ? ['left', 'right'].map((side) => {
        const on = state === side || state === 'both', other = side === 'left' ? 'right' : 'left';
        // Each side goes on and off on its own. A tap on what only the data says makes it yours.
        const mine = check.yours === side || check.yours === 'both';
        const next = mine ? (check.yours === 'both' ? other : '') : check.yours === other ? 'both' : side;
        return tap(check, side === 'left' ? 'Left' : 'Right', on, next, `${title}: ${side}`);
      })
      : [tap(check, '✓', state === 'yes', 'yes', `${title}: works`)];
    buttons.push(tap(check, '✗', state === 'no', 'no', `${title}: does not work`), tap(check, '?', !state, '', `${title}: not known`));
    // Out of reach is not the same as not working: it takes the punish off this move’s list.
    if (check.kind === 'punish') buttons.splice(-1, 0, button('Whiffs', () => result(found, check, 'whiffs'), { class: 'whiffs', 'aria-label': `${title}: whiffs` }));
    if (check.kind === 'punish' && !check.command) buttons.length = 0;
    return h('div', { class: 'line-try', role: 'group', 'aria-label': title },
      h('div', {}, h('b', {}, title), h('small', {}, how), !check.yours && check.why ? h('small', {}, `${check.why}, not tested`) : null),
      h('div', { class: 'taps' }, buttons),
      (check.hits || []).length > 1 ? h('div', { class: 'on-hit', role: 'group', 'aria-label': `${title} on hit` }, 'On hit', check.hits.map((n) => button(nth(n), () => {
        hitAt.set(m.id, { ...hitAt.get(m.id), [check.kind]: n });
        render();
      }, { 'aria-pressed': String(n === check.hit) }))) : null);
  };
  const punishes = (check) => {
    // The best three, and the one you are looking at, until you ask for all.
    const all = wide.has(m.id), more = check.commands.length > 3, open = outOpen.has(m.id);
    const shown = check.commands.filter((c, i) => all || i < 3 || c === check.command);
    const tried = window.Checks.read(found.entry.tried), mark = (input) => tried.get(`punish ${view.me} ${input}`);
    const move = (input) => {
      const p = punisher(input);
      return h('span', { class: 'mv' }, h('span', { class: 'input' }, input), p.name ? h('b', {}, p.name) : null,
        h('span', { class: 'facts' }, [p.frames && `i${p.frames}`, p.damage && `${p.damage} damage`, p.launch && 'launches'].filter(Boolean).join(' · ')));
    };
    return h('div', { class: 'punishers', role: 'radiogroup', 'aria-label': 'Your punishes' }, shown.map((input) =>
      h('label', {}, h('input', { type: 'radio', name: `punish-${m.id}`, checked: input === check.command, onchange: () => { picks.set(m.id, input); render(); } }),
        move(input), h('span', { class: mark(input) === 'yes' ? 'mark works' : 'mark' }, mark(input) === 'yes' ? '✓' : '?'))),
    more ? button(all ? 'Show fewer' : `Show all (${check.commands.length})`, () => { if (all) wide.delete(m.id); else wide.add(m.id); render(); }, { class: 'link', 'aria-expanded': String(all) }) : null,
    check.hidden.length ? button(`Ruled out (${check.hidden.length}) ${open ? '⌃' : '⌄'}`, () => { if (open) outOpen.delete(m.id); else outOpen.add(m.id); render(); }, { class: 'link', 'aria-expanded': String(open) }) : null,
    open ? check.hidden.map((input) => h('div', { class: 'ruled-out' }, move(input), h('span', { class: 'mark' }, mark(input) === 'whiffs' ? 'Whiffs' : '✗'),
      button('Restore', () => result(found, { kind: 'punish', key: `punish ${view.me} ${input}` }, ''), { class: 'link', 'aria-label': `Restore ${input}` }))) : null);
  };
  return h('div', { class: 'alts' },
    h('p', {}, `Set ${view.them} to repeat `, h('span', { class: 'input' }, m.input), ', then try:'),
    checks.map((c) => [line(c), c.kind === 'punish' ? punishes(c) : null]),
    button('Close ⌃', () => { unfolded.delete(m.id); picks.delete(m.id); hitAt.delete(m.id); wide.delete(m.id); outOpen.delete(m.id); render(); }, { class: 'shut' }));
}
// ---- the answers: one is picked, and it is yours
function answerSheet(found) {
  const { m, said, entry } = found, known = mineByCommand();
  // A punish that whiffs is not offered here either, and the app’s answer comes first.
  const tried = window.Checks.read(entry.tried);
  const cards = found.cards.filter((c) => tried.get(`punish ${view.me} ${c.text}`) !== 'whiffs');
  if (said.from === 'app' && said.input) {
    const at = cards.findIndex((c) => c.text === said.input);
    cards.unshift(at < 0 ? { text: said.input, why: 'The next punish that may reach' } : cards.splice(at, 1)[0]);
  }
  const written = m.responses.map((r) => r.text);
  const set = (texts) => {
    sheet = null;
    saveTap((d) => {
      let mine = d.moves.find((x) => x.id === m.id);
      if (!mine) d.moves.push(mine = { ...m, responses: [] });
      mine.responses = texts.map((text) => ({ text, alt: '' }));
      Object.assign(mine, { unconfirmed: false, sample: false });
    });
  };
  const picked_ = written.length === 1 ? written[0] : written.length || said.from === 'check' ? '' : said.input || said.text;
  // A move shows as it does everywhere; an answer in words keeps its words, with the move it presses under them.
  const said_ = (text) => {
    const pressed = [text, text.split(', then ').pop()].find((t) => known.get(t));
    return [pressed === text ? null : h('b', {}, text), pressed ? yourMove(known, pressed) : null];
  };
  const option = (c, i) => {
    return h('label', { class: 'option' }, h('input', { type: 'radio', name: 'answer', checked: picked_ === c.text, onchange: () => set([c.text]) }),
      h('div', {}, said_(c.text), i === 0 ? tag(true, 'Recommended', 'mine') : null, tag(c.unverified, 'Unverified', 'unconfirmed'),
        h('div', { class: 'small dim' }, [c.why, c.reward && `Reward: ${c.reward}`, c.risk && `Risk: ${c.risk}`].filter(Boolean).join('. '))));
  };
  const own = written.filter((t) => !cards.some((c) => c.text === t));
  const write = h('input', { type: 'text', 'aria-label': 'Write my own', placeholder: '+ Write my own', autocapitalize: 'off',
    onchange: (e) => { const text = e.target.value.trim(); if (text) set([text]); } });
  return [h('span', { class: 'mv' }, m.name ? h('b', {}, m.name) : null, h('span', { class: 'input' }, m.input)), h('h3', {}, 'Change answer'),
    own.length ? h('label', { class: 'option' }, h('input', { type: 'radio', name: 'answer', checked: true }), h('div', {}, own.map((t) => h('div', {}, said_(t))), h('div', { class: 'small dim' }, 'You wrote this'))) : null,
    cards.map(option), write,
    written.length ? button('Use the app’s answer', () => set([]), { class: 'link' }) : null];
}
function moveSheet(found) {
  const { m, g } = found;
  return [h('small', { class: 'dim' }, view.them), h('h3', { class: 'mv' }, m.name ? h('b', {}, m.name) : null, h('span', { class: 'input' }, m.input)), detail(m, dataOf.get(m) && g, view.them)];
}
function sheetFor(found) {
  const body = sheet.type === 'answer' ? answerSheet(found) : moveSheet(found);
  const close = () => { sheet = null; render(); };
  return [h('div', { class: 'backdrop', onclick: close }),
    h('div', { class: 'sheet', role: 'dialog', 'aria-label': { answer: 'Change answer', move: 'Move details' }[sheet.type] },
      button('✕', close, { class: 'close', 'aria-label': 'Close' }), body)];
}
