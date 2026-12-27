// The sheets that open over a practice: a check to try, the answers to pick from, and all about their move.
// Every tap here is saved at once, with Undo.
// Saves a change to your data and offers it back. False where it was refused.
function saveTap(fn, saved = 'Saved.') {
  undoable(saved, () => {
    const refused = store.change(fn);
    if (refused) { say(refused); return false; }
    render();
  });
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
const MARKED = { duck: 'duck', sidestep: 'sidestep', jab: 'interrupt' };
// detail is what a mark holds when it worked, or null when it didn't.
// What a tap found, said back to you.
const SAVED = {
  duck: (c, v) => v === 'yes' ? `you can duck the ${nth(c.hit)} hit` : `you can’t duck the ${nth(c.hit)} hit`,
  sidestep: (c, v) => ({ left: 'stepping left works', right: 'stepping right works', both: 'stepping either way works', no: 'stepping does not work' })[v],
  jab: (c, v) => v === 'yes' ? 'your jab gets in between' : 'your jab does not get in',
  punish: (c, v) => v === 'yes' ? `${c.command} punishes it` : `${c.command} does not punish it`,
};
function result(found, check, value, detail) {
  saveTap((d) => onEntry(d, found.m, (e) => {
    const tried = e.tried;
    // Marks you had from before stay, now that results are kept one by one.
    e.tried = window.Checks.record(tried, check.key, value);
    if (MARKED[check.kind]) e.beatenBy = Split.setMark(e.beatenBy || found.g.beatenBy, MARKED[check.kind], check.hit, detail);
  }), `Saved: ${SAVED[check.kind](check, value)}`);
}
function testAgain(m) {
  sheet = null;
  saveTap((d) => onEntry(d, m, (e) => {
    delete e.beatenBy;
    delete e.checked;
    e.tried = window.Checks.forget(e.tried, view.me);
  }));
}
// ---- the check: what to press in the game, and what happened
const STEPS = {
  duck: (c) => [`Block the hits before the ${nth(c.hit)}`, 'Right away, hold down', `Did the ${nth(c.hit)} hit go over your head?`],
  sidestep: (c) => [c.hit > 1 ? `Block the hits before the ${nth(c.hit)}` : 'Wait for the move to start', 'Tap up or down once to step', 'Try both sides'],
  jab: () => ['Block the 1st hit', 'Right away, press 1', 'Did your jab hit before their next one?'],
  punish: (c) => ['Block all of it', /^ws/i.test(c.command) ? `Press ${c.command.slice(2)} as you stand up` : `Press ${c.command} at once`, 'Did it hit them?'],
};
function answers_(found, check) {
  const say_ = (label, value, detail, cls) => button(label, () => result(found, check, value, detail), cls ? { class: cls } : {});
  if (check.kind === 'duck') return [say_('Yes, it missed', 'yes', {}, 'primary'), say_('No, it hit me', 'no', null)];
  if (check.kind === 'sidestep') return [say_('Left worked', 'left', { side: 'left' }), say_('Right worked', 'right', { side: 'right' }),
    say_('Both', 'both', { side: 'either' }), say_('Neither', 'no', null)];
  if (check.kind === 'jab') return [say_('Yes, my jab hit', 'yes', { frames: jabStartup() }, 'primary'), say_('No, it did not', 'no', null)];
  return [say_('Yes, it landed', 'yes', null, 'primary'), say_('No, it did not', 'no', null)];
}
function checkSheet(found) {
  const left = pending(found).filter((c) => !sheet.skipped.includes(c.key));
  const check = left[0];
  if (!check) return null;
  const done = found.checks.length - pending(found).length;
  return [h('small', { class: 'dim' }, `${found.m.name || ''} ${found.m.input} · step ${done + 1} of ${found.checks.length}`),
    h('h3', {}, 'Test options'),
    h('ol', {}, h('li', {}, `In practice mode, set ${view.them} to repeat ${found.m.input}`), STEPS[check.kind](check).map((t) => h('li', {}, t))),
    h('div', { class: 'choices' }, answers_(found, check)),
    button('Not sure, skip', () => { sheet.skipped.push(check.key); render(); }, { class: 'link' })];
}
// ---- the answers: one is picked, and it is yours
function answerSheet(found) {
  const { m, cards, said } = found, known = mineByCommand();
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
  return [h('small', { class: 'dim' }, `${m.name || ''} ${m.input}`), h('h3', {}, 'Change answer'),
    own.length ? h('label', { class: 'option' }, h('input', { type: 'radio', name: 'answer', checked: true }), h('div', {}, own.map((t) => h('div', {}, said_(t))), h('div', { class: 'small dim' }, 'You wrote this'))) : null,
    cards.map(option), write,
    written.length ? button('Use the app’s answer', () => set([]), { class: 'link' }) : null];
}
function moveSheet(found) {
  const { m, g } = found;
  return [h('small', { class: 'dim' }, view.them), h('h3', {}, `${m.name || ''} ${m.input}`), detail(m, dataOf.get(m), view.them)];
}
function sheetFor(found) {
  const body = sheet.type === 'check' ? checkSheet(found) : sheet.type === 'answer' ? answerSheet(found) : moveSheet(found);
  if (!body) { sheet = null; return null; }
  const close = () => { sheet = null; render(); };
  return [h('div', { class: 'backdrop', onclick: close }),
    h('div', { class: 'sheet', role: 'dialog', 'aria-label': { check: 'Test options', answer: 'Change answer', move: 'Move details' }[sheet.type] },
      button('✕', close, { class: 'close', 'aria-label': 'Close' }), body)];
}
