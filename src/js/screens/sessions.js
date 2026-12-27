// Practice sessions: their moves you want to answer, with the answers you chose. Made and changed only in Edit.
// ---- sessions of the matchup on screen
const sessionsOf = (data) => (data.sets || []).filter((s) => s.me === view.me && s.them === view.them);
// The cards for one of their moves, the recommended one first.
// Your power crushes you can start at any time: not from a stance, from Heat or as part of a string.
const myCrushes = () => (game.moves[view.me] || []).filter((x) => /(^| )pc/.test(x.tags || '') && !x.follows && !x.command.includes('.'))
  .map((x) => ({ input: x.command, name: x.name }));
function cardsFor(m) {
  const data = dataOf.get(m), book = game.rules.rulebook;
  return window.Answers.options({ move: m, data, advice: data ? advise(m) : null, rows: mineByCommand(), crushes: myCrushes(), stop: (l) => S.stop(l), damage: (d) => S.damage(d),
    combo: (input) => (input ? comboOf(view.me, input) : ''), rulebook: book, off: R.offFor(book, game.rules.mechanics, current().off, view.me, view.them, m.input) });
}
// What a session holds for a move. Where nothing was chosen, the recommended answer is the choice.
const answersFor = (s, m) => (s.answers || {})[m.id] || cardsFor(m).slice(0, 1).map((c) => c.text);
// ---- which type you are on: defence, or offence where the game has it
const kindNow = () => hasOffence() && view.kind === 'offence' ? 'offence' : 'defence';
const ofKind = (list) => list.filter((s) => (s.kind || 'defence') === kindNow());
const kindSwitch = (changed) => hasOffence() ? h('div', { class: 'row kinds', role: 'group', 'aria-label': 'Type of practice' },
  [['defence', 'Defence'], ['offence', 'Offence']].map(([k, label]) => button(label, () => { view.kind = k; changed(); }, { class: 'chip', 'aria-pressed': String(kindNow() === k) }))) : null;
// The session that is always there, filled in: five of their moves to learn first, or your four offence moves.
function suggested() {
  const s = { name: 'Suggested', me: view.me, them: view.them, ids: [], answers: {} };
  if (kindNow() === 'offence') return { ...s, kind: 'offence', picks: {} };
  return { ...s, ids: focusFirst(opponent().filter((m) => !m.unconfirmed && cardsFor(m).length)).slice(0, 5).map((m) => m.id) };
}
// Change on the Practice screen: that session in the editor. The suggested one becomes yours only if you alter it.
function changeSession(s) {
  const name = s && s.name;
  startEditing('sessions');
  if (!draft) return;
  if (name) ui.session = sessionsOf(draft).find((x) => x.name === name) || null;
  else {
    const copy = newSession(kindNow() === 'offence' ? 'offence' : undefined);
    const five = suggested();
    copy.ids = five.ids;
    for (const id of copy.ids) copy.answers[id] = answersFor(five, opponent().find((m) => m.id === id));
    ui.untouched = [copy, JSON.stringify(copy)];
  }
  render();
}
function newSession(kind) {
  const taken = new Set(sessionsOf(draft).map((s) => s.name));
  const base = kind === 'offence' ? `Offence with ${view.me}` : `Against ${view.them}`;
  let n = 1;
  while (taken.has(`${base} ${n}`)) n++;
  const s = { name: `${base} ${n}`, me: view.me, them: view.them, ids: [], answers: {}, ...(kind ? { kind, picks: {} } : {}) };
  (draft.sets || (draft.sets = [])).push(s);
  ui.session = s;
  ui.find = '';
  return s;
}
// The one way in from Practice: the editor, on a new session.
function startSession() {
  startEditing('sessions');
  if (!draft) return;
  newSession(kindNow() === 'offence' ? 'offence' : undefined);
  render();
}
function answerPicker(s, m) {
  const cards = cardsFor(m), chosen = answersFor(s, m);
  const set = (text, on) => {
    (s.answers || (s.answers = {}))[m.id] = on ? [...chosen, text] : chosen.filter((t) => t !== text);
    render();
  };
  const card_ = (c, i) => h('label', { class: 'option' }, h('input', { type: 'checkbox', checked: chosen.includes(c.text), onchange: (e) => set(c.text, e.target.checked) }),
    h('div', {}, h('div', {}, h('b', {}, c.name ? `${c.name} (${c.text})` : c.text), i === 0 ? tag(true, 'Recommended', 'mine') : null,
      c.level ? h('span', { class: 'dim small' }, ' ' + c.level) : null, tag(c.unverified, 'Unverified', 'unconfirmed')),
    h('div', { class: 'small' }, `Reward: ${c.reward}. Risk: ${c.risk}.`),
    h('div', { class: 'small dim' }, `Use it when: ${c.when}. ${c.why ? 'Why: ' + c.why : ''}`)));
  const own = chosen.filter((t) => !cards.some((c) => c.text === t));
  const write = h('input', { type: 'text', 'aria-label': 'Write my own answer', placeholder: '+ Write my own', autocapitalize: 'off',
    onchange: (e) => { const text = e.target.value.trim(); if (text && !chosen.includes(text)) set(text, true); } });
  return h('div', { class: 'options' }, own.map((t) => card_({ text: t, reward: 'Your own call', risk: 'Not judged by the app', when: 'As you decide', level: '' }, -1)),
    cards.map(card_), cards.length ? null : h('p', { class: 'dim small' }, 'No frame data for this move: unverified, so nothing is suggested.'), write);
}
// ---- offence: four of your moves, suggested from frame data, each yours to swap. Tekken 8 only.
const hasOffence = () => game.rules.rulebook === 'tekken8';
// The session's four moves: your swap where you made one, else the suggestion.
function offencePicks(s) {
  const known = mineByCommand();
  return window.Offence.suggest(framesOf(view.me)).map((slot) => {
    const own = (s.picks || {})[slot.key];
    return own ? { ...slot, input: own, name: (known.get(own) || [])[1] || '', facts: '', why: 'Your choice' } : slot;
  });
}
const basics = () => h('details', { class: 'card basics' }, h('summary', {}, 'How to attack'), h('ol', {}, window.Offence.BASICS.map((t) => h('li', {}, t))));
function offenceEditor(s) {
  return [basics(), h('p', { class: 'small dim' }, 'Suggested from frame data: the best on paper, not a pro’s pick. Reach and ease of use are not judged. Change any.'),
    offencePicks(s).map((slot) => h('div', { class: 'card', 'data-slot': slot.key }, h('b', {}, slot.title), h('div', { class: 'small dim' }, [slot.why, slot.facts].filter(Boolean).join('. ')),
      movePick(slot.title, framesOf(view.me), { value: (s.picks || {})[slot.key] || '',
        first: slot.input && !(s.picks || {})[slot.key] ? `Suggested: ${slot.name} (${slot.input})` : slot.input ? 'Suggested move' : 'Nothing in the data fits: pick your own',
        pick: (value) => { const picks = s.picks || (s.picks = {}); if (value) picks[slot.key] = value; else delete picks[slot.key]; render(); } })))];
}
function offenceRun(s) {
  return [h('div', { class: 'quad' }, offencePicks(s).filter((x) => x.input).map((x) => card('drill',
    h('div', { class: 'dim' }, x.title), h('div', { class: 'input' }, x.input), h('div', { class: 'answer' }, x.name),
    h('div', { class: 'small dim' }, x.why), x.facts ? h('span', { class: 'frames' }, x.facts) : null))), basics()];
}
// What to work on first: moves you can punish, then lows, then moves that leave them plus, then throws, then the rest.
function focusRank(m) {
  const g = dataOf.get(m);
  if (!g) return 5;
  const hit = String(g.level || '').toLowerCase().split(',').map((x) => x.trim()).filter(Boolean);
  const block = /[+-]?\d+/.exec(String(g.block || '').split(',').pop());
  return S.punishable(g) ? 1 : hit.some((l) => !l.startsWith('t') && l.endsWith('l')) ? 2 : block && +block[0] > 0 ? 3 : hit.some((l) => l.startsWith('t')) ? 4 : 5;
}
const focusFirst = (list) => sortedBy(list, (m) => m.number).sort((a, b) => focusRank(a) - focusRank(b));
function sessionsEditor() {
  const side = (key, label) => h('label', {}, h('span', {}, label), chooser('s-' + key, label, view[key], (c) => {
    view[key] = c;
    draft.me = view.me;
    draft.them = view.them;
    ui.session = null;
    render();
  }));
  if (ui.session && sessionsOf(draft).includes(ui.session)) view.kind = ui.session.kind || 'defence';
  const mine = ofKind(sessionsOf(draft));
  const s = mine.includes(ui.session) ? ui.session : (ui.session = mine[0] || null);
  const top = [h('div', { class: 'frameboxes sides' }, side('me', 'You'), side('them', 'Opponent')),
    kindSwitch(() => { ui.session = null; render(); }),
    h('div', { class: 'row tools' }, mine.map((x) => button(x.name || 'Unnamed', () => { ui.session = x; render(); }, { class: 'chip', 'aria-pressed': String(x === s) })),
      button('+ New session', () => { newSession(kindNow() === 'offence' ? 'offence' : undefined); render(); }, { class: 'chip' }))];
  if (!s) return top;
  const name = h('input', { type: 'text', 'aria-label': 'Session name', value: s.name, oninput: (e) => { s.name = e.target.value; } });
  const head = h('div', { class: 'row' }, name, remove('Delete session ' + s.name, () => { draft.sets = draft.sets.filter((x) => x !== s); ui.session = null; render(); }));
  if (s.kind === 'offence') return [...top, head, ...offenceEditor(s)];
  const moves = opponent().filter((m) => !m.unconfirmed);
  const punishes = (m) => !!dataOf.get(m) && S.punishable(dataOf.get(m));
  const row = (m) => {
    const on = s.ids.includes(m.id);
    return h('div', { class: 'card pickmove', 'data-command': m.input },
      h('label', { class: 'choice' }, h('input', { type: 'checkbox', checked: on, 'aria-label': 'Answer ' + (m.name || m.input), onchange: () => {
        if (on) { s.ids = s.ids.filter((id) => id !== m.id); if (s.answers) delete s.answers[m.id]; }
        else { const first = answersFor(s, m); s.ids.push(m.id); (s.answers || (s.answers = {}))[m.id] = first; }
        render();
      } }), num(m), m.name, ' ', h('code', {}, m.input), ' ', theirFrames(m)),
      on ? answerPicker(s, m) : null);
  };
  const chip = button('Punishable', () => { ui.punish = !ui.punish; render(); }, { class: 'chip', 'aria-pressed': String(!!ui.punish) });
  return [...top, head,
    h('p', { class: 'small dim' }, 'Tick their moves, listed with the ones to learn first at the top. The recommended answer is already chosen. Level is a rough guide, not from the data.'),
    h('div', { class: 'row tools' }, chip),
    finder(`Search ${view.them}’s moves`, focusFirst(moves.filter((m) => !ui.punish || punishes(m))), (m) => `${m.number} ${m.name} ${searched(m)} ${m.input}`, row)];
}
// ---- checking a move while you practise: the editor's own component, opened in place
let checking = '';
// Their move as the game lists it, where it has hits to check.
function checkRow(m) {
  const row = M.byCommand(framesOf(view.them), (r) => r[0]).get(m.input);
  return row && levelsOf(row[2]).length ? row : null;
}
const isChecked = (row) => { const e = (((current().frames || {})[view.them]) || {})[keyOf(view.them, row[0])] || {}; return !!(e.checked || e.beatenBy); };
function checkedCount(moves) {
  const rows = moves.map(checkRow).filter(Boolean);
  return rows.length ? h('p', { class: 'dim small' }, `${rows.filter(isChecked).length} of ${rows.length} moves checked`) : null;
}
function checkBox(m) {
  const row = checkRow(m);
  if (!row) return null;
  if (checking === m.id && draft) {
    const item = charItems(view.them).find((x) => x.row && x.row[0] === row[0]);
    if (item) return h('div', { class: 'checkmove editmove editing' }, moveFields(view.them, item),
      button('▾ Close', () => { checking = ''; render(); }, { class: 'shorter', 'aria-expanded': 'true' }));
  }
  const done = isChecked(row);
  return h('div', { class: 'checkmove' }, button(done ? 'Try something else ›' : 'Try it: what beats this move? ›', () => {
    if (!draft && !startDraft()) return;
    checking = m.id;
    ui.hit = null;
    render();
  }, { class: done ? 'link' : 'try', 'aria-expanded': 'false' }));
}
// Said under a duck that rests on Wavu's note alone.
function unsure(g, answers) {
  const hits = answers.map((t) => +((/^Duck hit (\d+)/.exec(t) || [])[1] || 0));
  return g && ducks() && hits.some((n) => n && !S.marked(g.beatenBy).includes(n)) ? h('div', { class: 'small dim' }, 'Ducking is from Wavu’s note: not confirmed') : null;
}
// ---- practising a session: theirs on the left, your answers on the right
function sessionRun(s, moves) {
  if (s.kind === 'offence') return offenceRun(s);
  const known = mineByCommand();
  const heads = h('div', { class: 'versus heads' }, h('b', {}, `${view.them} does`), h('b', {}, 'You answer'));
  const list = s.ids.map((id) => moves.find((m) => m.id === id)).filter(Boolean).sort((a, b) => focusRank(a) - focusRank(b));
  return [checkedCount(list), heads, list.map((m) => card('drill versus',
    h('div', {}, h('div', {}, num(m), m.name), h('div', { class: 'input' }, m.input), dataOf.get(m) ? chips(dataOf.get(m).level, dataOf.get(m)) : null, h('span', { class: 'frames' }, quick(m))),
    h('div', {}, answersFor(s, m).map((t) => h('div', { class: 'answer' }, known.has(t) ? myMove(known, { input: t, name: (known.get(t) || [])[1] }) : linked(known, t))), unsure(dataOf.get(m), answersFor(s, m))), checkBox(m)))];
}
