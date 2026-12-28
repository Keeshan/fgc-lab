// Settings and New.
// ---- Settings of the game on screen: advice and look. Each change is kept at once, with Undo.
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
    fold_('look', 'Look', h('div', { class: 'look' }, L.panel(current(), (key, on) => change((x) => L.toggle(x, key, on)), (fn) => change(fn))))] };
}
// ---- New: a game pack of your own, empty or copied from another
function newScreen() {
  const games = [...Object.keys(Games.built).map((id) => ({ id, name: gameName(id) })), ...loaded()];
  const name = h('input', { 'aria-label': 'Name', placeholder: 'My game' });
  const from = select({ 'aria-label': 'Start from' }, [['', 'Empty'], ...games.map((g) => [g.id, `A copy of ${g.name || g.id}`])], '', () => {});
  return { controls: [h('h1', {}, 'New game pack')], body: [h('div', { class: 'form' }, labelled_('Name', name), labelled_('Start from', from),
    h('div', { class: 'row' }, button('Create', () => newGame(name.value.trim(), from.value), { class: 'primary' })))] };
}
// ---- Reset: the app as it came. Nothing of yours is kept.
const BROWSER_RESET = 'Clear your data? This clears what this browser holds: notes, answers, marks, added fields, settings and game packs. No backup is kept. Files you saved are not changed.';
// Set once the data is gone, so that leaving the page neither asks nor writes it back.
let resetting = false;
async function startOver() {
  resetting = true;
  await ready;
  await shelf.wipe();
  Store.wipe(storage);
  location.reload();
}
$('start-over').addEventListener('click', () => {
  menu(false);
  const confirm = h('span', { class: 'danger' }, 'Clear and reset');
  ask(BROWSER_RESET, [['Cancel', () => {}], [confirm, startOver]]);
});
