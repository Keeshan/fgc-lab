// One move: your answer to it, and what else the app has to say.
// ---- what the app says about a move
const frames = (m) => Object.entries(m.frames).map(([k, v]) => k + ' ' + v).join('  ·  ');
const LABELS = [['level', 'Level'], ['damage', 'Damage'], ['startup', 'Startup'], ['block', 'Block'], ['hit', 'Hit'], ['counter', 'Counter']];
const labelled = (key, label) => (game.labels || {})[key] || label;
const steps = () => game.rules.mechanics.includes('sidestep');
const list = (pairs) => {
  const all = pairs.filter(([, v]) => v);
  return all.length ? h('dl', {}, all.map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v)))) : null;
};
// The game's frame data with your corrections over it. Only what differs is kept.
const gameRows = (c) => rows[c] || [];
// The key your entry for a move is kept under: its command as the game writes it, capitals and all.
const commandsOf = new WeakMap();
const keyOf = (c, input) => {
  const all = gameRows(c);
  if (!commandsOf.has(all)) commandsOf.set(all, M.byCommand(all, (r) => r[0]));
  return commandsOf.get(all).key(input) ?? M.command(input);
};
const corrections = (c, input) => ((current().frames || {})[c] || {})[keyOf(c, input)] || {};
// The entry for a move holds frame corrections and marks, and also your own notes on it.
const EDITS = ['level', 'damage', 'startup', 'block', 'hit', 'counter', 'beatenBy', 'reach'];
const corrected = (c, input) => Object.keys(corrections(c, input)).some((k) => EDITS.includes(k));
const comboOf = (c, input) => corrections(c, input).combo || '';
const starred = (c, input) => !!input && !!corrections(c, input).key;
// What to hand suggest() for one of their moves.
const mineAgainst = (m) => ({ pick: corrections(view.them, m.input)['punish_' + view.me], list: (rows.punishers || {})[view.me] });
const framesOf = (c) => {
  const mine = (current().frames || {})[c];
  return mine ? gameRows(c).map((r) => {
    const own = mine[M.command(r[0])];
    if (!own) return r;
    const row = r.map((v, i) => (LABELS[i - 2] && own[LABELS[i - 2][0]]) ?? (i === 1 && own.title !== undefined ? own.title : v));
    if (own.reach !== undefined) row[14] = { ...(r[14] || {}), reach: own.reach };
    if (own.fields !== undefined) row[14] = { ...(row[14] || {}), fields: own.fields };
    // Your marks are written the way the data writes them, so advice, search and filters all see them.
    if (own.beatenBy !== undefined) row[14] = { ...(row[14] || {}), beatenBy: own.beatenBy };
    // What you tried, so that a duck that failed is no longer offered on Wavu’s word.
    if (own.tried !== undefined) row[14] = { ...(row[14] || {}), tried: own.tried };
    row[8] = [r[8], ...Split.marked(own.beatenBy, 'sidestep').map((m) => SIDES[m.side] && `* Yours: Whiffs vs ${SIDES[m.side][1]} from ${nth(m.hit - 1)} block`),
      ...Split.marked(own.beatenBy, 'interrupt').map((m) => `* Yours: Interrupt with i${m.frames} from ${nth(m.hit - 1)} block`)].filter(Boolean).join('\n');
    return row;
  }) : gameRows(c);
};
const nth = (n) => n + (['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] || 'th');
const keeping = (choices, value, text = String) => !value || choices.some(([v]) => v === value) ? choices : [...choices, [value, text(value)]];
// Your move for a punish or a follow-up. theirs is the move it answers, checked for a punish.
function yourPick(label, value, theirs) {
  const doubt = h('div', {});
  const check = (v) => doubt.replaceChildren(...warn(theirs && v ? doubts(theirs, v) : []));
  const box = movePick(label, framesOf(view.me), { value, first: 'App’s pick', pick: check });
  check(value);
  return { box, el: h('div', {}, box, doubt) };
}
const lines = (t) => t.split('\n').map((l) => l.trim()).filter(Boolean);
const toResponses = (t) => lines(t).map((l) => { const [text, ...alt] = l.split(' | '); return { text, alt: alt.join(' | ') }; });
const toFrames = (t) => Object.fromEntries(lines(t).map((l, i) => {
  const at = l.indexOf(':');
  return at > 0 ? [l.slice(0, at).trim(), l.slice(at + 1).trim()] : ['Note ' + (i + 1), l];
}));
// What you have written about a move, as it reads.
function written(c, input) {
  const own = corrections(c, input);
  const line = (label, text) => text ? h('div', { class: 'said lines' }, `${label}: ${text}`) : null;
  return [line('Your note', own.mynote), line('Your combo', own.combo), line('Your advice', own.advice), line('Your punish pick', own['punish_' + view.me])];
}
// Your entries across a character's moves: [move as written, entry].
function entries(c) {
  const names = M.byCommand(framesOf(c), (r) => r[0]);
  return Object.entries((current().frames || {})[c] || {}).map(([key, entry]) => [(names.get(key) || [key])[0], entry, (names.get(key) || [])[1] || '']);
}
const tipRow = (command, ...text) => h('div', { class: 'tip' }, h('b', {}, command), text.map((t) => h('span', { class: 'lines' }, t)));
// Tips against an opponent, their starred moves, and your advice move by move.
function beating(them) {
  const tips = current().notes.filter((n) => n.kind === 'tips' && n.them === them);
  const found = entries(them);
  const keys = found.filter(([, e]) => e.key), advised = found.filter(([, e]) => e.advice);
  return [h('h2', {}, `Beating ${them}`),
    tips.length ? h('h3', {}, 'Tips') : null,
    tips.map((n) => h('div', { class: 'tip' }, h('span', { class: 'lines' }, n.text))),
    keys.length ? [h('h3', {}, 'Their key moves'), keys.map(([input, , name]) => tipRow(input, name))] : null,
    advised.length ? [h('h3', {}, 'Move by move'), advised.map(([input, e]) => tipRow(input, e.advice))] : null];
}
// Your combos, shown once there are some.
function combos(who) {
  const found = entries(who).filter(([, e]) => e.combo);
  return found.length ? foldAs('top.combos', 'combos', 'Combos', found.map(([input, e, name]) => tipRow(`${input} ${name}`.trim(), e.combo))) : null;
}
// Your punish picks, and Wavu's list for this character.
function punishes(who) {
  const picks = Object.keys(current().frames || {}).flatMap((c) => entries(c).filter(([, e]) => e['punish_' + who]).map(([input, e]) => tipRow(`${c} ${input}`, e['punish_' + who])));
  const names = M.byCommand(framesOf(who), (r) => r[0]);
  const listed = (rows.punishers || {})[who] || [];
  const groups = [['standing', 'Standing'], ['crouching', 'Crouching'], ['backTurnedOpponent', 'Their back is turned'], ['groundedOpponent', 'They are on the ground']]
    .map(([when, title]) => [title, listed.filter((r) => r[0] === when)]).filter(([, found]) => found.length);
  if (!picks.length && !groups.length) return null;
  return foldAs('top.combos', 'punishers', 'Punishes',
    picks.length ? [h('h2', {}, 'Your picks'), picks] : null,
    groups.map(([title, found]) => [h('h2', {}, `${(rows.source || {}).name || 'Listed'}: ${title.toLowerCase()}`), found.map(([, frames, input]) => tipRow(`-${frames}`, `${input} ${names.get(M.command(input)) || ''}`.trim()))]));
}
const react = () => current().react || S.REACT;
// How to practice: the reaction line, the guide note and your tip. Settings changes all three.
function howTo() {
  const d = current();
  return [h('p', {}, `React from ${react()} frames. Lows from ${react() - 3} are borderline. Faster is a guess.`),
    d.guide ? h('p', { class: 'said lines' }, d.guide) : null, d.tip || TIP ? h('p', {}, d.tip || TIP) : null];
}
// Your advice rules, then those that came with the game.
const adviceRules = () => {
  const own = current().rules || [];
  return [...own, ...(game.moves.advice || []).filter((r) => !own.some((x) => x.id === r.id))];
};
const yourOwnRule = (id) => (current().rules || []).some((r) => r.id === id);
// Everything the app has to say about one of their moves: the game's advice with the rules you switched
// off taken out, and what your own rules suggest.
function advise(m) {
  const g = dataOf.get(m), yours = framesOf(view.me), book = game.rules.rulebook;
  const mine = R.apply(adviceRules(), { their: { ...g, input: m.input }, them: view.them, me: view.me, yours, react: react(), off: current().off });
  const same = (t) => t;
  const extras = R.extras(book, { their: { ...g, input: m.input }, them: view.them, me: view.me, yours, react: react(), off: current().off });
  if (!g) return { res: null, ways: [], used: new Set(), string: null, words: same, mine, extras };
  const off = R.offFor(book, game.rules.mechanics, current().off, view.me, view.them, m.input);
  const res = S.suggest(g, yours, { ...mineAgainst(m), off }, react());
  const ways = S.evade(g, yours, corrections(view.them, m.input)['after_' + view.me], (input) => comboOf(view.me, input));
  const string = S.followups(framesOf(view.them), m.input);
  if (book === 'tekken8') {
    const cut = R.tekken(off, g, res, ways, string);
    extras.forEach((r) => cut.used.add(r.id));
    return { ...cut, mine, extras };
  }
  return { res, ways, used: new Set([...(res.used || []), ...extras.map((r) => r.id)]), string, words: same, mine, extras };
}
// ---- the icons on a hit
// Ducking a hit is Tekken 8's advice only.
const ducks = () => game.rules.rulebook === 'tekken8';
const duckOf = (g, ways) => ducks() ? S.ducking(g, ways) : undefined;
// What a hit is marked with: a letter icon, its name, and whether it rests on Wavu's note alone.
const speeds = (f) => `Interruptible with i${f} or faster`;
function hitMarks(g, n) {
  const out = [], mine = (action) => Split.marked((g || {}).beatenBy, action).find((m) => m.hit === n);
  if (g && ducks()) {
    if (S.marked(g.beatenBy).includes(n)) out.push({ action: 'duck', icon: 'D', name: 'Duckable' });
    else if (S.duckable(g).includes(n) && window.Checks.read(g.tried).get(`duck ${n}`) !== 'no') out.push({ action: 'duck', icon: 'D', name: 'Duckable, from Wavu, not confirmed', wavu: true });
  }
  const side = g && steps() && mine('sidestep'), cut = g && mine('interrupt');
  // What only the data says shows too, unless you tried it and it failed.
  const said = g && ducks() && /Whiffs vs|interrupt with|stp:/i.test(`${g.notes} ${g.tags}`) ? window.Checks.says(g.notes, g.tags, levelsOf(g.level).length, jabStartup()) : { sides: {}, jabs: {} };
  // In Practice g names you, and it is your own ✗ that counts. Moves, which is whoever you play, names nobody.
  const failed = (kind) => !!g.me && window.Checks.read(g.tried).get(`${kind} ${g.me} ${n}`) === 'no';
  const fromData = !side && steps() && said.sides[n] && !failed('sidestep') ? { left: 'SSL', right: 'SSR', both: 'SS' }[said.sides[n]] : '';
  const step = side && SIDES[side.side] ? SIDES[side.side] : fromData && SIDES[{ SSL: 'left', SSR: 'right', SS: 'either' }[fromData]];
  if (step) out.push({ action: 'sidestep', icon: step[1], name: `Sidesteppable: ${step[0].toLowerCase()}`, wavu: !!fromData });
  if (cut) out.push({ action: 'interrupt', icon: 'I', name: speeds(cut.frames), speed: String(cut.frames) });
  else if (said.jabs[n] && !failed('jab')) out.push({ action: 'interrupt', icon: 'I', name: speeds(said.jabs[n]), speed: String(said.jabs[n]), wavu: true });
  return out;
}
const icon = (m) => h('span', { class: `mk ${m.action}${m.wavu ? ' wavu' : ''}`, role: 'img', 'aria-label': m.name }, m.icon);
const levelsOf = (level) => (level || '').split(',').map((l) => l.trim()).filter(Boolean);
const levelChip = (l, text = l) => h('span', { class: 'level' + (/^l|[^t]l$/.test(l) ? ' low' : '') }, text);
// Outside Edit, sidesteps are a single letter.
const LETTERS = { SSL: 'L', SSR: 'R', SS: 'B' };
const lettered = (marks) => marks.map((m) => m.action === 'sidestep' ? { ...m, icon: LETTERS[m.icon] || m.icon } : m);
// The hit levels of a move as the game's letters, each with its icons under it.
const chips = (level, g, yours) => levelsOf(level).map((l, i) => {
  const marks = yours ? lettered(hitMarks(g, i + 1)) : hitMarks(g, i + 1);
  const chip = levelChip(l);
  return marks.length ? h('span', { class: 'hitmarks' }, chip, marks.map((m) => [icon(m), m.speed ? h('small', {}, m.speed) : null])) : chip;
});
// The same for a move named by its command, from its character's rows: all its hits, or the last one alone.
const moveOf = (c, input) => framesOf(c).find((r) => r[0] === input);
const asGiven = (r) => ({ level: r[2], notes: r[8], ...(r[14] || {}) });
const chipsOf = (c, input, level) => { const r = moveOf(c, input); return chips(level, r && asGiven(r)); };
const lastIcons = (c, input) => { const r = moveOf(c, input); return r ? hitMarks(asGiven(r), levelsOf(r[2]).length).map(icon) : []; };
// What the letters and icons on screen mean, said once. Nothing to explain where there are none.
const LETTERED = [['h', 'high'], ['m', 'mid'], ['l', 'low'], ['t', 'throw'], ['sm', 'special mid'], ['sp', 'special'], ['oh', 'overhead']];
function drawLegend() {
  const legend = $('legend');
  const shown = [...$('main').querySelectorAll('.mk')].filter((e) => e.checkVisibility());
  const written = new Set([...$('main').querySelectorAll('.level')].filter((e) => e.checkVisibility()).map((e) => e.textContent.toLowerCase().replace(/[^a-z]/g, '')));
  const letters = LETTERED.filter(([code]) => written.has(code)).map(([code, word]) => `${code} ${word}`).join(' · ');
  legend.hidden = !shown.length && !letters;
  legend.replaceChildren();
  const line = (marks, text) => h('span', {}, marks.map(icon), ' ', text);
  const has = (action, text) => shown.some((e) => e.classList.contains(action) && (!text || e.textContent === text));
  const sides = Object.values(SIDES || {}).flatMap(([text, short]) => [short, LETTERS[short]].filter((s) => s && has('sidestep', s)).map((s) => [text, s]));
  const untested = shown.some((e) => e.classList.contains('wavu'));
  legend.append(...[
    has('duck') ? line([{ action: 'duck', icon: 'D', name: 'Duckable' }], 'Duckable') : null,
    sides.map(([text, short]) => line([{ action: 'sidestep', icon: short, name: `Sidesteppable: ${text.toLowerCase()}` }], `Sidesteppable: ${text.toLowerCase()}`)),
    has('interrupt') ? line([{ action: 'interrupt', icon: 'I', name: 'Interruptible' }], 'Interruptible (10 = i10 or faster)') : null,
    untested ? h('span', {}, h('span', { class: 'dot' }), ' not tested yet') : null,
    letters ? h('span', {}, letters) : null].flat().filter(Boolean));
  window.Terms.link(legend);
  holdHeight(legend);
}
// While you practise, the legend keeps the tallest it has been, so that a tap never moves the card.
// Another matchup, other moves or another screen width start again.
function holdHeight(legend) {
  const practice = document.body.classList.contains('running') ? `${view.me} ${view.them} ${window.innerWidth}` : '';
  legend.style.minHeight = '';
  if (practice !== holdHeight.practice) Object.assign(holdHeight, { practice, tall: 0 });
  if (!practice) return;
  holdHeight.tall = Math.max(holdHeight.tall, legend.offsetHeight);
  legend.style.minHeight = `${holdHeight.tall}px`;
}
// Your moves by command, so a move named anywhere on your side opens where it is.
const mineByCommand = () => M.byCommand(framesOf(view.me), (r) => r[0]);
function peek(known, input, ...label) {
  const r = known.get(input);
  if (!r) return [h('span', {}, label)];
  const name = r[1], notes = r[8];
  const box = h('div', { class: 'peek', hidden: true });
  // Filled when first opened: most are never looked at.
  const fill = () => { box.append(moveBlock(name, input, { ...rowData(r), notes, ...(r[14] || {}) })); window.Terms.link(box); };
  const link = button(label, () => {
    if (!box.firstChild) fill();
    box.hidden = !box.hidden;
    link.setAttribute('aria-expanded', String(!box.hidden));
  }, { class: 'link', 'aria-expanded': 'false' });
  return [link, box];
}
// Text with the commands in it turned into links.
function linked(known, text) {
  const boxes = [];
  const words = text.split(/(\s+)/).map((w) => {
    const bare = w.replace(/^\(+|[,.;:?)]+$/g, '');
    if (!bare || !known.has(bare)) return w;
    const [link, box] = peek(known, bare, bare);
    boxes.push(box);
    return [w.slice(0, w.indexOf(bare)), link, w.slice(w.indexOf(bare) + bare.length)];
  });
  return [h('div', {}, words), boxes];
}
// A rule, and which it is.
const ruleTitle = (r) => `${yourOwnRule(r.id) ? 'Your rule' : 'Rule'}: ${r.name}`;
// Which rules spoke about this move, each with a way to switch it off here, and those already off.
function ruleList(m, used, mine) {
  const book = R.listed(game.rules.rulebook, game.rules.mechanics), off = current().off || [];
  const here = [...mine.map((r) => [r.id, r.name]), ...book.filter((r) => used.has(r.id)).map((r) => [r.id, r.name])];
  const set = (key, on) => () => { draft.off = (draft.off || []).filter((k) => k !== key).concat(on ? [] : [key]); render(); };
  const gone = [...book, ...adviceRules()].filter((r) => m.input && off.includes(R.offKey.move(r.id, view.them, m.input)));
  const rowOf = (name, label, act) => h('div', { class: 'row ruleline' }, h('span', { class: 'small' }, name), button(label, act, { class: 'ruletoggle end', 'aria-label': `${label}: ${name}` }));
  const lines = [...here.filter(([id]) => !off.includes(id)).map(([id, name]) => m.input ? rowOf(name, 'Off for this move', set(R.offKey.move(id, view.them, m.input), false)) : null),
    ...gone.map((r) => rowOf(`${r.name} (off here)`, 'Turn on', set(R.offKey.move(r.id, view.them, m.input), true)))].filter(Boolean);
  return lines.length ? h('div', { class: 'tier rules' }, h('div', { class: 'why-pick' }, h('b', {}, 'Rules used here')), lines) : null;
}
