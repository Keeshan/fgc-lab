// Edit: your play against one opponent, characters and rules.
// ---- Matchup: your play against one opponent. The move's own facts are read only here.
function answerFields(m) {
  const data = dataOf.get(m), advice = advise(m), { res, ways } = advice;
  const keep = () => { if (!noted(m)) draft.moves.push(m); };
  const textOf = () => m.responses.map((r) => r.alt ? r.text + ' | ' + r.alt : r.text).join('\n');
  const box = textarea('Your answer', textOf(), { rows: 2, placeholder: m.responses.length ? '' : 'The app’s answer until you write one' });
  // The moves your answer names, spelt out under the box.
  const said = h('div', {});
  const spell = () => said.replaceChildren(...S.refs(box.value, framesOf(view.me)).filter((r) => r[1]).map((r) => h('div', { class: 'small' }, h('code', {}, r[0]), ' ' + r[1])),
    ...warn(box.value.split(/[,\n]/).flatMap((t) => doubts(m.input, t))));
  const write = () => {
    keep();
    m.responses = toResponses(box.value);
    // A move whose command is known is confirmed by your answer.
    if (data || !framesOf(view.them).length) Object.assign(m, { unconfirmed: false, sample: false });
    spell();
  };
  box.addEventListener('input', write);
  const add = (joiner) => (v) => { box.value = box.value.trim() ? box.value.trim() + joiner + v : v; write(); };
  spell();
  const names = M.byCommand(framesOf(view.me), (r) => r[0]);
  const group = (title, items) => items.length ? [h('h2', {}, title), h('div', { class: 'chips' }, items.map(([v, name]) => button(
    [v, name && h('small', { class: 'dim' }, ' ' + name)], () => add(', ')(v), { class: 'chip' })))] : null;
  const moves = (list) => [...new Set(list.filter(Boolean))].map((i) => [i, (names.get(i) || [])[1]]);
  return [labelled_('Your answer', box), said,
    h('div', {}, responsePick('+ Then', add(' then '))),
    holdFold('ideas', 'Suggested moves', [
      group('Punish', moves(res ? [res.pick, ...res.punishes, ...res.listed].filter(Boolean).map((p) => p.input) : [])),
      res && res.groups ? group('Other options', moves([...res.groups.reward, ...res.groups.gamble].map((p) => p.input))) : null,
      group('From your rules', moves(advice.mine.flatMap((r) => r.items.map((x) => x.input)))),
      group('After ducking', moves(ways.map((w) => w[2]))),
      group('Defence', game.defence.map((v) => [v])),
      group('Movement', game.movement.map((v) => [v])),
      h('h2', {}, 'Any other move'), responsePick('Choose a move', add(', '))]),
    m.responses.length ? button('Use app’s answer', () => { keep(); m.responses = []; render(); }, { class: 'shorter' }) : null];
}
function playFields(m) {
  const them = view.them, data = dataOf.get(m), advice = advise(m);
  const keep = () => { if (!noted(m)) draft.moves.push(m); };
  const at = data ? M.command(m.input) && m.input : '';
  const entry = at ? entryOf(them, at) : {};
  const groups = [...new Set([...GROUPS, ...draft.groups.map((g) => g.name)])];
  const pickOwn = (label, key, theirs) => {
    const pick = yourPick(label, entry[key] || '', theirs);
    pick.box.addEventListener('change', () => setEntry(them, at, key, pick.box.value));
    return pick.el;
  };
  return [data && !(ui.added || []).includes(m.id) ? null : [pickCommand(framesOf(them), m), input('Name', m.name, (v) => { keep(); m.name = v.trim(); })],
    answerFields(m),
    choice('Group', [['', 'No group'], ...groups.map((g) => [g])], m.group, (v) => { keep(); m.group = v; }),
    at ? [pickOwn('Punish pick', 'punish_' + view.me, at),
      steps() ? pickOwn('Follow-up', 'after_' + view.me) : null,
      area('How to beat this move', entry.advice, (v) => setEntry(them, at, 'advice', v.trim()), 'What to watch for')] : null,
    area('Notes', m.notes, (v) => { keep(); m.notes = v.trim(); }),
    Object.keys(m.frames).length || !data ? area('Frame data, one "Name: value" per line', Object.entries(m.frames).map(([k, v]) => k + ': ' + v).join('\n'),
      (v) => { keep(); m.frames = toFrames(v); }, 'Punish: 12f') : null,
    noted(m) ? tickbox('Unconfirmed', m.unconfirmed, (on) => { m.unconfirmed = on; }) : null,
    ruleList(m, advice.used, advice.mine),
    noted(m) ? button(data ? 'Delete my answer and notes' : 'Delete move', () => { M.removeMove(draft, m.id); ui.open = ''; render(); }, { class: 'shorter' }) : null];
}
function matchupEditor() {
  const { me, them } = view, moves = sortedBy(opponent(), (m) => m.number);
  const keys = moves.some((m) => starred(them, m.input));
  const made = draft.groups.filter((g) => g.me === me && g.them === them).map((g) => g.name);
  const groups = [...new Set([...GROUPS.filter((g) => moves.some((m) => m.group === g)), ...moves.map((m) => m.group).filter(Boolean), ...made])];
  if (ui.show && ui.show !== '*' && !(ui.show === '!' && keys) && !groups.includes(ui.show)) ui.show = '';
  const shown = moves.filter((m) => !ui.show || (ui.show === '*' ? noted(m) : ui.show === '!' ? starred(them, m.input) : m.group === ui.show));
  const side = (key, label) => labelled_(label, select({ 'aria-label': label }, known().map((c) => [c]), view[key], (c) => {
    view[key] = draft[key] = c;
    ui.open = ui.find = '';
    render();
  }));
  const row = (m) => {
    const open = ui.open === m.id, data = dataOf.get(m);
    const facts = [m.input, data && data.level, data && data.block && 'on block ' + data.block].filter(Boolean).join(' · ');
    return h('div', { class: 'card editmove' + (open ? ' editing' : ''), 'data-command': m.input },
      button([h('b', {}, num(m), m.name || m.input || 'New move'), ' ', h('span', { class: 'small dim' }, facts), tag(m.unconfirmed, 'Unconfirmed', 'unconfirmed')],
        openItem(m.id), { class: 'movehead', 'aria-expanded': String(open) }),
      open ? playFields(m) : null);
  };
  const fold_ = (key, title, ...kids) => holdFold(key, title, kids);
  const drop = (kind, id) => () => { draft[kind] = draft[kind].filter((x) => x.id !== id); render(); };
  const notes = (kind, title, fits, extra) => [h('h2', {}, title), draft.notes.filter((n) => n.kind === kind && fits(n)).map((n) => h('div', { class: 'row noterow' },
    field(title, n.text, (v) => { Object.assign(n, { text: v.trim(), unconfirmed: false, sample: false }); }, 'textarea', { rows: 2 }), remove('Delete note', drop('notes', n.id)))),
    button('+ Add to ' + title.toLowerCase(), () => { draft.notes.push({ id: M.uid(), kind, text: '', ...extra }); render(); })];
  const ours = (n) => n.me === me && n.them === them;
  const newGroup = h('input', { placeholder: 'New group name', 'aria-label': 'New group name' });
  const sets = (draft.sets || []).filter((s) => s.me === me && s.them === them);
  const find = finder(`Search ${them}’s moves`, shown, (m) => `${m.number} ${m.name} ${searched(m)} ${m.input} ${m.group}`, row);
  return [h('div', { class: 'frameboxes sides' }, side('me', 'You'), side('them', 'Opponent')),
    toPick(moves.filter((m) => m.input), framesOf(them)),
    labelled_('Show', select({ 'aria-label': 'Show' }, [['', 'All'], ...(keys ? [['!', 'Key moves']] : []), ['*', 'My notes'], ...groups.map((g) => [g])], ui.show || '', (v) => { ui.show = v; render(); })),
    find,
    h('div', { class: 'row' }, button('+ Add move', () => { const m = M.move({ by: them, vs: me }); draft.moves.push(m); ui.added = [...(ui.added || []), m.id]; ui.open = m.id; ui.find = ui.show = ''; render(); document.querySelector('.editing [aria-label="Name"]').focus(); })),
    h('div', { class: 'row' }, newGroup, button('+ Add group', () => {
      const name = newGroup.value.trim();
      if (!name || [...GROUPS, ...made].includes(name)) return;
      draft.groups.push({ id: M.uid(), name, me, them });
      render();
    })),
    fold_('tips', 'Matchup tips', notes('tips', `Tips against ${them}`, (n) => n.them === them, { me: '', them })),
    fold_('notes', 'Notes', notes('glossary', 'Glossary', ours, { me, them }), notes('rules', 'Matchup rules', ours, { me, them }), notes('lessons', 'Lessons learned', ours, { me, them })),
    sets.length ? fold_('sets', 'Practice sets', sets.map((s) => h('div', { class: 'row' }, h('span', {}, s.name),
      remove('Delete set ' + s.name, () => { draft.sets = draft.sets.filter((x) => x !== s); render(); })))) : null,
    fold_('adding', 'Add from notes',
      game.rules.rulebook === 'tekken8' ? paste('Paste notes', 'Paste your notes for this matchup', 'Read notes', (text) => {
        const r = I.parseNotes(text, me, them, gameRows(them));
        draft.moves.push(...r.moves);
        draft.unplaced.push(...r.unplaced);
        say(`${r.moves.length} moves added, ${r.unplaced.length} lines unplaced, ${r.ask} commands to pick.`);
      }) : null,
      draft.unplaced.map((u) => card('', h('div', {}, u.text), h('div', { class: 'dim' }, u.why), bar(remove('Remove line', drop('unplaced', u.id))))))];
}

// Characters and game rules. A game that comes with the app is read only until you copy it.
function charactersEditor() {
  if (draftPack) return [Editor.characters(editorContext())];
  return [h('p', {}, `${game.name} comes with the app, so its characters can’t be changed here. Make a copy to change them. You can still add your own moves under Moves.`),
    copyButton(), h('ul', {}, Object.keys(rows).map((c) => h('li', {}, c)))];
}
function rulesEditor() {
  return [Games.preloaded(game.id) ? Editor.builtInRules(editorContext()) : Editor.rulesOfGame(editorContext())];
}
const copyButton = () => h('div', { class: 'row' }, button('Make a copy', () => {
  if (edited()) return say('Press Done or Cancel first.');
  draft = draftPack = null;
  copyGame();
}, { class: 'primary' }));
function editScreen() {
  const tabs = h('nav', { role: 'tablist', class: 'edittabs' }, EDIT_TABS.map(([k, label]) => button(label, () => {
    ui.tab = k;
    ui.open = ui.find = '';
    render();
  }, { role: 'tab', 'aria-selected': String(ui.tab === k) })));
  const body = ui.tab === 'moves' ? movesEditor : ui.tab === 'matchup' ? matchupEditor : ui.tab === 'characters' ? charactersEditor : rulesEditor;
  return { controls: [tabs], body: body() };
}
