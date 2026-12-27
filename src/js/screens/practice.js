// The Practice screen.
// ---- Practice: pick a matchup, tick moves, look at just those
function practiceTab() {
  const { me, them } = view, data = current(), moves = opponent(), chosen = picks();
  const count = `${chosen.length} ${chosen.length === 1 ? 'move' : 'moves'}`;
  const side = (key, label, caption) => h('div', { class: 'side ' + key }, h('small', {}, caption), chooser(key, label, view[key], (c) => {
    view[key] = c;
    change((d) => { d.me = view.me; d.them = view.them; });
  }));
  const matchupRow = h('div', { class: 'duo names' }, h('span', { class: 'tick' }), side('them', 'Opponent', 'Opponent'), side('me', 'Your character', 'You'));
  const mySets = ofKind(sessionsOf(data)), offence = kindNow() === 'offence';
  // view.run: a session's name, true for your ticked moves, or { suggested: true }.
  const session = view.run && view.run.suggested ? suggested() : mySets.find((s) => s.name === view.run);
  const back = () => button('Back', () => { view.run = false; redraw(); });
  const start = (run) => { view.run = run; redraw(); window.scrollTo(0, 0); };
  const line = (s, run, about) => h('div', { class: 'card session' }, h('b', {}, s.name), h('span', { class: 'dim small' }, about),
    button('Start', () => start(run), { class: 'primary end', 'aria-label': 'Start ' + s.name }),
    button('Change', () => changeSession(run.suggested ? null : s), { 'aria-label': 'Change ' + s.name }));
  const counted = (n) => `${n} ${n === 1 ? 'move' : 'moves'}`;
  const sessions = moves.length || offence ? h('div', { class: 'sessions' },
    line({ name: 'Suggested' }, { suggested: true }, offence ? `Four moves for ${me}` : `${them}’s moves to learn first`),
    mySets.map((s) => line(s, s.name, offence ? '' : counted(s.ids.length))),
    h('div', { class: 'row' }, button('+ New session', startSession))) : null;
  if (session) {
    return {
      controls: [matchupRow, h('h1', {}, session.name)],
      body: [bar(back()), sessionRun(session, moves), h('h2', {}, 'How to practice'), howTo()],
    };
  }
  if (view.run === true && chosen.length) {
    return {
      controls: [matchupRow, h('h1', {}, `Practicing against ${them}`)],
      body: [bar(h('b', {}, count), button('Change', () => { view.run = false; redraw(); })),
        checkedCount(chosen),
        chosen.map((m) => card('drill', h('div', {}, h('span', { class: 'number' }, m.number), ' ', m.name, tags(m)), h('div', { class: 'input' }, m.input),
          dataOf.get(m) ? chips(dataOf.get(m).level, dataOf.get(m)) : null,
          h('div', { class: 'answer' }, answers(m)), h('div', { class: 'frames' }, quick(m)), checkBox(m))),
        h('h2', {}, 'How to practice'), howTo()],
    };
  }
  view.run = false;
  const made = data.groups.filter((g) => g.me === me && g.them === them).map((g) => g.name);
  const used = [...new Set([...GROUPS, ...moves.map((m) => m.group)])].filter((g) => g && moves.some((m) => m.group === g));
  const groups = [...new Set([...used, ...made])];
  const keys = moves.some((m) => starred(them, m.input));
  if (view.group !== '*' && !(view.group === '!' && keys) && !groups.includes(view.group)) view.group = '';
  const filter = select({ 'aria-label': 'Show' }, [['', 'All'], ...(keys ? [['!', 'Key moves']] : []), ['*', 'My notes'], ...groups.map((g) => [g])], view.group, (g) => { view.group = g; redraw(); });
  const punishes = (m) => !!dataOf.get(m) && S.punishable(dataOf.get(m));
  const narrowed = (found) => sortedBy(found, (m) => m.number).filter((m) => !view.group || (view.group === '*' ? noted(m) : view.group === '!' ? starred(them, m.input) : m.group === view.group))
    .filter((m) => !view.punish || punishes(m));
  // Your key moves first; the rest as before.
  const ordered = (found) => {
    if (!view.keyFirst) return together(narrowed(found));
    return together(narrowed(found).sort((a, b) => starred(them, b.input) - starred(them, a.input)));
  };
  const known = mineByCommand();
  const { find, box, list } = searchList('practice', 'Search moves or responses', moves,
    ordered,
    (m) => ({ answer: true, tick: !m.unconfirmed, known }), `No ${them} moves for ${me} yet. Add them under ••• then Edit.`);
  const notes = (kind, title) => {
    const mine = data.notes.filter((n) => n.kind === kind && n.me === me && n.them === them);
    return [mine.length ? h('h2', {}, title) : null, mine.map((n) => card('', n.text, tags(n)))];
  };
  const unread = data.unplaced.map((u) => card('', h('div', {}, u.text), h('div', { class: 'dim' }, u.why)));
  const filtered = shows('top.filter');
  const chip = (label, key) => button(label, () => { view[key] = !view[key]; redraw(); }, { class: 'chip', 'aria-pressed': String(!!view[key]) });
  const tools = h('div', { class: 'row tools' }, chip('Punishable', 'punish'), keys ? chip('Key first', 'keyFirst') : null, filtered ? filter : null, find);
  // The box over the tickboxes: ticks every move on the list, or clears them if any are ticked.
  const listed = () => ordered(M.search(moves, search.practice, searched)).filter((m) => !m.unconfirmed);
  const ticked = listed().filter(picked).length;
  const all = h('input', { type: 'checkbox', class: 'all', 'aria-label': 'Select all', onchange: () => {
    const ids = listed().map((m) => m.id), any = listed().some(picked);
    undoable(any ? 'Ticks cleared.' : 'All ticked.', () => change((d) => { d.focus = d.focus.filter((id) => !ids.includes(id)).concat(any ? [] : [...new Set(ids)]); }));
  } });
  all.checked = !!ticked && ticked === listed().length;
  all.indeterminate = !!ticked && !all.checked;
  const writing = () => [fold('notes', 'Notes', notes('glossary', 'Glossary'), notes('rules', 'Matchup rules'), notes('lessons', 'Lessons learned')),
    unread.length ? fold('adding', `Unread lines (${unread.length})`, unread) : null];
  // Just above their moves, in line with the ticks under it.
  const allRow = moves.length ? h('label', { class: 'duo selectall' }, all, h('span', { class: 'dim small' }, 'Select all')) : null;
  const types = kindSwitch(redraw);
  // Offence is about your own moves: their list has no place in it.
  if (offence) return { controls: [matchupRow, types], body: [sessions] };
  return {
    controls: [tools, box, matchupRow, types, allRow],
    body: [sessions,
      chosen.length > 3 ? h('p', { class: 'dim' }, 'Three at a time works best.') : null,
      list,
      chosen.length ? h('div', { class: 'go' }, button('Practice ' + count, () => { view.run = true; redraw(); window.scrollTo(0, 0); }, { class: 'primary' })) : null,
      foldAs('top.howto', 'howto', 'How to practice', howTo()),
      beating(them),
      writing(),
      fold('more', 'More', filtered ? null : h('div', { class: 'row' }, filter), window.Terms.panel()),],
  };
}
