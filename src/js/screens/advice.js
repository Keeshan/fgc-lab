// One move: your answer to it, and what else the app has to say.
// ---- one row per move; tap it for the rest
const frames = (m) => Object.entries(m.frames).map(([k, v]) => k + ' ' + v).join('  ·  ');
const picked = (m) => current().focus.includes(m.id);
// Startup and on block, for the practice screen you drill from.
const first = (v) => (v || '').split(',')[0].trim();
const quick = (m) => { const g = dataOf.get(m); return g ? [first(g.startup), first(g.block)].filter(Boolean).join(' · ') : m.frames.Punish || m.frames.Startup || ''; };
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
  return foldAs('top.beating', 'beating', `Beating ${them}`,
    tips.length ? h('h2', {}, 'Tips') : null,
    tips.map((n) => h('div', { class: 'tip' }, h('span', { class: 'lines' }, n.text))),
    keys.length ? [h('h2', {}, 'Their key moves'), keys.map(([input, , name]) => tipRow(input, name))] : null,
    advised.length ? [h('h2', {}, 'Move by move'), advised.map(([input, e]) => tipRow(input, e.advice))] : null);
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
// In Practice: only what explains a response, and ideas to try.
function ideas(m) {
  const g = dataOf.get(m);
  if (!g) return null;
  const { res, string, words } = advise(m);
  const { hints, crushes, punishes, pick, listed, note } = res;
  const said = corrections(view.them, m.input).advice;
  const picks = (title, moves) => moves.length ? [h('div', { class: 'dim small' }, title),
    moves.map((p) => h('div', {}, h('code', { class: 'idea' }, `${p.input} ${p.name}`.trim()), h('span', { class: 'dim small' }, ' ' + p.why)))] : null;
  const block = (...kids) => kids.flat(Infinity).some(Boolean) ? h('div', { class: 'ideas' }, ...kids) : null;
  const parts = {
    timing: block(hints.map((t) => h('div', {}, t)),
      hints.some((t) => /^(React|Read) /.test(t)) ? h('div', { class: 'dim small' }, `React: ${react()}+ frames. Read: guess early.`) : null,
      string && string.ends.length > 1 ? h('div', {}, `After ${string.after} they can end with `,
        string.ends.map((e, i) => [i ? ' or ' : '', `${e.input} (${[e.level, e.block && e.block + ' on block'].filter(Boolean).join(', ')})`, lastIcons(view.them, e.input)]),
        string.duck ? h('span', {}, string.duck) : null) : null),
    players: block(said ? h('div', { class: 'said lines' }, 'Your advice: ' + said) : null, picks('Your punish pick', pick ? [pick] : []),
      picks(`${(rows.source || {}).name || 'Listed'} punishes with`, listed.map((p) => ({ ...p, why: `for -${res.minus} on block` })))),
    ideas: block(note ? h('div', { class: 'dim' }, note) : null, picks('Punish', punishes), crushes.map((c) => picks(c.label, c.moves))),
    used: shows('move.used') ? null : block(m.responses.length ? answers(m, true) : null),
  };
  const rest = Object.entries(parts).filter(([k, el]) => el && !shows('move.' + k)).map(([, el]) => el);
  const why = rest.length ? fold('why', 'Why, and more ideas', ...rest) : null;
  if (why) why.className = 'why';
  const { ways, mine } = advise(m);
  const todo = words(S.doThis(g, res, mine.length ? undefined : duckOf(g, ways)));
  return [todo ? h('p', { class: 'do' }, 'To try: ' + todo) : null,
    Object.entries(parts).filter(([k]) => shows('move.' + k)).map(([, el]) => el), why];
}
// ---- the practice row: their move on the left, your answer on the right
// Ducking a hit is Tekken 8's advice only.
const ducks = () => game.rules.rulebook === 'tekken8';
const duckOf = (g, ways) => ducks() ? S.ducking(g, ways) : undefined;
// What a hit is marked with: a letter icon, its name, and whether it rests on Wavu's note alone.
const speeds = (f) => `Interruptible with i${f} or faster`;
function hitMarks(g, n) {
  const out = [], mine = (action) => Split.marked((g || {}).beatenBy, action).find((m) => m.hit === n);
  if (g && ducks()) {
    if (S.marked(g.beatenBy).includes(n)) out.push({ action: 'duck', icon: 'D', name: 'Duckable' });
    else if (S.duckable(g).includes(n)) out.push({ action: 'duck', icon: 'D', name: 'Duckable, from Wavu, not confirmed', wavu: true });
  }
  const side = g && steps() && mine('sidestep'), cut = g && mine('interrupt');
  if (side && SIDES[side.side]) out.push({ action: 'sidestep', icon: SIDES[side.side][1], name: `Sidesteppable: ${SIDES[side.side][0].toLowerCase()}` });
  if (cut) out.push({ action: 'interrupt', icon: 'I', name: speeds(cut.frames), speed: String(cut.frames) });
  return out;
}
const icon = (m) => h('span', { class: `mk ${m.action}${m.wavu ? ' wavu' : ''}`, role: 'img', 'aria-label': m.name }, m.icon);
const levelsOf = (level) => (level || '').split(',').map((l) => l.trim()).filter(Boolean);
const levelChip = (l) => h('span', { class: 'level' + (/^l|[^t]l$/.test(l) ? ' low' : '') }, l);
// The hit levels of a move, each with its icons under it.
const chips = (level, g) => levelsOf(level).map((l, i) => {
  const marks = hitMarks(g, i + 1);
  return marks.length ? h('span', { class: 'hitmarks' }, levelChip(l), marks.map((m) => [icon(m), m.speed ? h('small', {}, m.speed) : null])) : levelChip(l);
});
// The same for a move named by its command, from its character's rows: all its hits, or the last one alone.
const moveOf = (c, input) => framesOf(c).find((r) => r[0] === input);
const asGiven = (r) => ({ level: r[2], notes: r[8], ...(r[14] || {}) });
const chipsOf = (c, input, level) => { const r = moveOf(c, input); return chips(level, r && asGiven(r)); };
const lastIcons = (c, input) => { const r = moveOf(c, input); return r ? hitMarks(asGiven(r), levelsOf(r[2]).length).map(icon) : []; };
// What the icons on screen mean, said once. Nothing to explain where there are none.
function drawLegend() {
  const main = $('main'), old = main.querySelector(':scope > .legend');
  if (old) old.remove();
  const shown = [...main.querySelectorAll('.mk')].filter((e) => e.checkVisibility());
  if (!shown.length) return;
  const line = (marks, text) => h('span', {}, marks.map(icon), ' ', text);
  const has = (action, text) => shown.some((e) => e.classList.contains(action) && !e.classList.contains('wavu') && (!text || e.textContent === text));
  const sides = Object.entries(SIDES || {}).filter(([, [, short]]) => has('sidestep', short));
  main.prepend(h('div', { class: 'legend', 'aria-label': 'What the icons mean' },
    has('duck') ? line([{ action: 'duck', icon: 'D', name: 'Duckable' }], 'Duckable') : null,
    sides.map(([, [text, short]]) => line([{ action: 'sidestep', icon: short, name: `Sidesteppable: ${text.toLowerCase()}` }], `Sidesteppable: ${text.toLowerCase()}`)),
    has('interrupt') ? line([{ action: 'interrupt', icon: 'I', name: 'Interruptible' }], 'Interruptible (10 = i10 or faster)') : null,
    shown.some((e) => e.classList.contains('wavu')) ? line([{ action: 'duck', icon: 'D', name: 'Duckable, not confirmed', wavu: true }], 'Faded: from Wavu, not confirmed') : null));
}
// Their frames: on block unless you ask for more. The number turns red when you can punish it.
function theirFrames(m) {
  const g = dataOf.get(m);
  if (!g) return h('span', { class: 'frames' }, m.frames.Punish || m.frames.Startup || '');
  const value = (label, v, cls) => v ? h('span', {}, label ? label + ' ' : '', h('b', { class: cls }, v)) : null;
  return h('span', { class: 'frames' },
    shows('row.startup') ? value('', (g.startup || '').split(/[\s,]/)[0]) : null,
    shows('row.frames') ? value('OB', (g.block || '').split(',').pop().trim(), S.punishable(g) ? 'punish' : '') : null,
    shows('row.hit') ? value('OH', first(g.hit)) : null,
    // Your corrections are never passed off as the game's data.
    corrected(view.them, m.input) ? h('span', { class: 'dim small' }, ' edited') : null);
}
// Your moves by command, so a move named anywhere on your side opens where it is.
const mineByCommand = () => M.byCommand(framesOf(view.me), (r) => r[0]);
function peek(known, input, ...label) {
  const r = known.get(input);
  if (!r) return [h('span', {}, label)];
  const [, name, level, damage, startup, block, hit, counter, notes] = r;
  const box = h('div', { class: 'peek', hidden: true });
  // Filled when first opened: most are never looked at.
  const fill = () => box.append(h('b', {}, name), h('div', {}, chips(level, { level, notes, ...(r[14] || {}) })),
    h('div', { class: 'frames' }, [(startup || '').split(/[\s,]/)[0], block && 'OB ' + block, hit && 'OH ' + hit, counter && 'CH ' + counter, damage && 'Dmg ' + S.damage(damage)].filter(Boolean).join(' · ')));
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
const myMove = (known, p) => peek(known, p.input, h('b', {}, p.name || p.input), h('code', {}, p.input));
// Homing and tracking are facts about their move, not something you can do.
const fact = ([what]) => /^(Homing|Tracks)/.test(what);
// A rule's suggestion: its moves, or its line of text, and which rule it is.
const ruleTitle = (r) => `${yourOwnRule(r.id) ? 'Your rule' : 'Rule'}: ${r.name}`;
const ruleWay = (known, r, reason) => h('div', { class: 'way' }, r.text ? h('b', {}, r.text) : r.items.map((x) => h('div', {}, x.name ? h('span', {}, x.name + ' ') : null, peek(known, x.input, h('code', {}, x.input)))),
  h('div', { class: 'small dim' }, ruleTitle(r) + (reason && r.because !== r.name ? `. ${r.because}` : '')));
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
function alternatives(known, m, advice, best, why, leading) {
  const res = advice.res || { pick: null, punishes: [], listed: [], throws: [] }, all = advice.ways;
  const rulesHere = null;
  // Your rules not already shown as the answer, in their group.
  const by = (kind) => [...advice.mine.filter((r) => r !== leading), ...advice.extras].filter((r) => r.group === kind).map((r) => ruleWay(known, r, true));
  // Only what you can do: an interrupt with no move of yours quick enough is left out.
  const ways = all.filter((w) => !fact(w) && !(w[0].startsWith('Interrupt') && !w[2]));
  const seen = new Set([best && M.command(best.input)]);
  const after = [res.pick, ...res.punishes, ...res.listed].filter(Boolean).filter((p) => !seen.has(M.command(p.input)) && seen.add(M.command(p.input))).slice(0, 3);
  const dmg = (input) => { const r = known.get(input); return r && S.damage(r[3]) ? S.damage(r[3]) + ' dmg' : ''; };
  // Grouped the way a coach would put it: what is safe, what pays more, what is a gamble.
  const way = ([what, why, then, launcher, route]) => h('div', { class: 'way' }, h('b', {}, what),
    then ? [', ', peek(known, then, h('code', {}, /^ws/i.test(then) ? then.toUpperCase() : then)), launcher && !route ? ' launches' : null] : null,
    route ? h('div', { class: 'small dim lines' }, `Your combo: ${route}`) : null,
    why ? h('div', { class: 'small dim' }, why) : null);
  const group = (kind, title, advice, items) => items.length
    ? h('div', { class: 'tier ' + kind }, h('div', { class: 'why-pick' }, h('b', {}, title), h('small', {}, advice)), items) : null;
  const punish = (p) => h('div', { class: 'way' }, peek(known, p.input, h('code', {}, p.input)), ' ', (known.get(p.input) || [])[1] || p.name,
    h('div', { class: 'small dim' }, dmg(p.input)),
    comboOf(view.me, p.input) ? h('div', { class: 'small dim lines' }, `Your combo: ${comboOf(view.me, p.input)}`) : null);
  // A rulebook's own suggestions, each with its reason: the move's name with its notation beside it.
  if (res.groups) {
    const item = (x) => h('div', { class: 'way' }, x.name ? h('span', {}, x.name + ' ') : null, peek(known, x.input, h('code', {}, x.input)),
      h('div', { class: 'small dim' }, [dmg(x.input), x.why].filter(Boolean).join(' · ')),
      comboOf(view.me, x.input) ? h('div', { class: 'small dim lines' }, `Your combo: ${comboOf(view.me, x.input)}`) : null);
    const more = { ...res.groups, safe: res.groups.safe.filter((x) => !best || M.command(x.input) !== M.command(best.input)) };
    return why || rulesHere || advice.mine.length || advice.extras.length || Object.values(more).some((x) => x.length) ? h('details', { class: 'alternatives' }, h('summary', {}, 'More'),
      group('safe', 'Safe', 'Block first, then punish', [...by('safe'), ...more.safe.map(item)]),
      group('reward', 'Bigger reward', 'Needs timing or gauge', [...by('reward'), ...more.reward.map(item)]),
      group('gamble', 'Gamble', 'They can get out of it or catch you', [...by('gamble'), ...more.gamble.map(item)]), rulesHere) : null;
  }
  const gamble = ([what]) => what.startsWith('Interrupt');
  const grab = (t) => h('div', { class: 'way' }, peek(known, t.input, h('code', {}, t.input)), ' ', t.name,
    h('div', { class: 'small dim' }, `Throw, i${t.frames}, ${t.damage} dmg`), h('div', { class: 'small dim' }, t.note),
    t.risk ? h('div', { class: 'small dim' }, t.risk) : null);
  return after.length || ways.length || res.throws.length || why || rulesHere || advice.mine.length || advice.extras.length ? h('details', { class: 'alternatives' }, h('summary', {}, 'More'),
    group('safe', 'Safe', 'Block first, then punish', [...by('safe'), ...after.map(punish)]),
    group('reward', 'Bigger reward', 'Needs timing', [...by('reward'), ...ways.filter((w) => !gamble(w)).map(way)]),
    group('gamble', 'Gamble', 'They can get out of it or catch you', [...by('gamble'), ...ways.filter(gamble).map(way), ...res.throws.map(grab)]), rulesHere) : null;
}
// Your response if you wrote one; then your punish pick, then your rules, then the best punish the data gives.
function yourSide(m, known) {
  const g = dataOf.get(m), advice = advise(m), { res, words } = advice;
  const best = res && (res.pick || res.punishes[0] || res.listed[0]);
  const [only, ...others] = m.responses;
  const ducked = g && !(res && res.pick) && !advice.mine[0] ? duckOf(g, advice.ways) : undefined;
  // An answer that only repeats the app's punish reads as the app's, unless a duck would take its place.
  const own = only && !(!ducked && best && !others.length && !only.alt && M.command(only.text) === M.command(best.input));
  const rule = !own && !(res && res.pick) ? advice.mine[0] : null;
  const duck = own ? undefined : ducked;
  const then = duck && duck[2];
  const said = own ? linked(known, m.responses.map((r) => r.text).join(', ')) : null;
  const dmg = duck ? then && known.get(then) : best && known.get(M.command(best.input));
  // Shown with the answer once More is open, so it is clear which move the reason is for.
  const reason = !own && !rule && !duck && res && S.reason(g, res);
  const why = own ? { label: 'Your answer' } : rule ? { label: ruleTitle(rule), text: rule.because }
    : duck ? { label: 'Duck', text: words(duck[1] === 'your mark' ? `Hit ${duck[0].replace(/\D/g, '')} can be ducked.`
      : `Wavu’s note calls hit ${duck[0].replace(/\D/g, '')} duckable. Not confirmed: try it in practice mode.`) }
    : reason && (words(reason.text) || !reason.text) ? { label: reason.label, text: words(reason.text) } : null;
  const reply = own ? h('div', { class: 'reply' }, said)
    : rule ? h('div', { class: 'reply app' }, rule.text ? h('b', {}, rule.text) : rule.items.map((x) => myMove(known, x)))
    : duck || best ? h('div', { class: 'reply app' }, duck ? h('b', {}, duck[0]) : null,
      duck ? then ? myMove(known, { input: then, name: (known.get(then) || [])[1] }) : null : myMove(known, best),
      dmg && S.damage(dmg[3]) ? h('div', { class: 'dim small' }, S.damage(dmg[3]) + ' dmg') : null)
    : h('div', { class: 'reply app' }, g ? words((res && res.first) ?? S.stop(g.level)) : '');
  const combo = duck ? duck[4] : !own && !rule && best && comboOf(view.me, best.input);
  return h('div', { class: 'yours' },
    why ? h('div', { class: 'chosen' }, h('b', { class: 'chosen-label' }, why.label), reply,
      why.text ? h('div', { class: 'chosen-why small dim' }, why.text) : null) : reply,
    // Said without opening More, so advice from a rule always names it.
    rule ? h('div', { class: 'small dim from-rule' }, ruleTitle(rule)) : null,
    combo ? h('div', { class: 'small dim lines' }, `Your combo: ${combo}`) : null,
    tag(m.unconfirmed, 'Unconfirmed', 'unconfirmed'),
    alternatives(known, m, duck ? { ...advice, ways: advice.ways.filter((w) => w !== duck) } : advice, own || rule || duck ? null : best, why && (why.text || why.label), rule));
}
const tickBox = (m) => h('input', { type: 'checkbox', checked: picked(m), 'aria-label': 'Practice ' + (m.name || m.input),
  onchange: () => { let refused; change((d) => { refused = M.toggleFocus(d, m); }); say(refused); } });
