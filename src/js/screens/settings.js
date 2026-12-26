// Settings, Open and New.
// ---- Settings of the game on screen: advice, look and reset. Each change is kept at once, with Undo.
function settingsScreen() {
  const ctx = editorContext(), advice = Editor.rules(ctx);
  if (ui.rule) return { controls: advice.controls, body: advice.body };
  const fold_ = (key, title, ...kids) => holdFold(key, title, kids, key === 'advice', 'editsection');
  // Typed settings are kept without drawing the screen again, so the next box keeps what you type.
  const set = (key, value) => undoable('Saved.', () => { const refused = store.change((d) => { d[key] = value; }); if (refused) { say(refused); return false; } });
  const d = store.data;
  const box = (label, value, key, read, tagName = 'input', props) => {
    const el = h(tagName, { 'aria-label': label, ...props });
    el.value = value;
    el.addEventListener('change', () => set(key, read(el.value)));
    return labelled_(label, el);
  };
  return { controls: [h('h1', {}, `Settings · ${game.name}`)], body: [
    fold_('advice', 'Advice',
      h('div', { class: 'form' },
        box('React from frames', String(react()), 'react', (v) => +v || S.REACT, 'input', { type: 'number', min: 1 }),
        box('Reaction guide', d.guide || '', 'guide', (v) => v.trim(), 'textarea', { rows: 2 }),
        box('Practice tip', d.tip || TIP, 'tip', (v) => v.trim(), 'textarea', { rows: 2 })),
      advice.body),
    fold_('look', 'Look', h('div', { class: 'look' }, L.panel(current(), (key, on) => change((x) => L.toggle(x, key, on)), (fn) => change(fn)))),
    fold_('reset', 'Reset to original',
      h('p', { class: 'small' }, folder ? 'With the app folder in use, your data is in its files. Go back with git.' : `Puts your ${game.name} data back as it came with the app. Undo is offered.`),
      h('div', { class: 'row' }, h('button', { type: 'button', id: 'reset', disabled: !!folder, onclick: reset }, 'Reset to original')))] };
}
function reset() {
  undoable('Back to the default data.', () => {
    const refused = store.reset();
    if (refused) { say(refused); return false; }
    showMatchup();
    search.moves = search.practice = view.group = view.who = view.open = '';
    view.run = false;
    render();
  });
}
// ---- Open: a file, or the folder your games are kept in
function openScreen_() {
  const where = Editor.files(editorContext());
  return { controls: [h('h1', {}, 'Open')], body: [
    h('p', {}, 'A game pack, or a file you saved.'),
    h('div', { class: 'row' }, button('Open a file', () => $('chosen').click(), { class: 'primary' })),
    h('h2', {}, 'Your folder'), where.body] };
}
// ---- New: a game pack of your own, empty or copied from another
function newScreen() {
  const games = [...Object.keys(Games.built).map((id) => ({ id, name: gameName(id) })), ...loaded()];
  const name = h('input', { 'aria-label': 'Name', placeholder: 'My game' });
  const from = select({ 'aria-label': 'Start from' }, [['', 'Empty'], ...games.map((g) => [g.id, `A copy of ${g.name || g.id}`])], '', () => {});
  return { controls: [h('h1', {}, 'New game pack')], body: [h('div', { class: 'form' }, labelled_('Name', name), labelled_('Start from', from),
    h('div', { class: 'row' }, button('Create', () => newGame(name.value.trim(), from.value), { class: 'primary' })))] };
}
