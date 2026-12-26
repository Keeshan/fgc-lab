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
function newSession() {
  const taken = new Set(sessionsOf(draft).map((s) => s.name));
  let n = 1;
  while (taken.has(`Against ${view.them} ${n}`)) n++;
  const s = { name: `Against ${view.them} ${n}`, me: view.me, them: view.them, ids: [], answers: {} };
  (draft.sets || (draft.sets = [])).push(s);
  ui.session = s;
  ui.find = '';
}
// The one way in from Practice: the editor, on a new session.
function startSession() {
  startEditing('sessions');
  if (!draft) return;
  newSession();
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
function sessionsEditor() {
  const side = (key, label) => h('label', {}, h('span', {}, label), chooser('s-' + key, label, view[key], (c) => {
    view[key] = c;
    draft.me = view.me;
    draft.them = view.them;
    ui.session = null;
    render();
  }));
  const mine = sessionsOf(draft);
  const s = mine.includes(ui.session) ? ui.session : (ui.session = mine[0] || null);
  const top = [h('div', { class: 'frameboxes sides' }, side('me', 'You'), side('them', 'Opponent')),
    h('div', { class: 'row tools' }, mine.map((x) => button(x.name || 'Unnamed', () => { ui.session = x; render(); }, { class: 'chip', 'aria-pressed': String(x === s) })),
      button('+ New session', () => { newSession(); render(); }, { class: 'chip' }))];
  if (!s) return top;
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
  const name = h('input', { type: 'text', 'aria-label': 'Session name', value: s.name, oninput: (e) => { s.name = e.target.value; } });
  const chip = button('Punishable', () => { ui.punish = !ui.punish; render(); }, { class: 'chip', 'aria-pressed': String(!!ui.punish) });
  return [...top, h('div', { class: 'row' }, name, remove('Delete session ' + s.name, () => { draft.sets = draft.sets.filter((x) => x !== s); ui.session = null; render(); })),
    h('p', { class: 'small dim' }, 'Tick their moves. The recommended answer is already chosen. Level is a rough guide, not from the data.'),
    h('div', { class: 'row tools' }, chip),
    finder(`Search ${view.them}’s moves`, sortedBy(moves.filter((m) => !ui.punish || punishes(m)), (m) => m.number), (m) => `${m.number} ${m.name} ${searched(m)} ${m.input}`, row)];
}
// ---- practising a session: theirs on the left, your answers on the right
function sessionRun(s, moves) {
  const known = mineByCommand();
  const heads = h('div', { class: 'versus heads' }, h('b', {}, `${view.them} does`), h('b', {}, 'You answer'));
  return [heads, s.ids.map((id) => moves.find((m) => m.id === id)).filter(Boolean).map((m) => card('drill versus',
    h('div', {}, h('div', {}, num(m), m.name), h('div', { class: 'input' }, m.input), h('span', { class: 'frames' }, quick(m))),
    h('div', {}, answersFor(s, m).map((t) => h('div', { class: 'answer' }, known.has(t) ? myMove(known, { input: t, name: (known.get(t) || [])[1] }) : linked(known, t))))))];
}
