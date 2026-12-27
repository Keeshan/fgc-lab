// Settings, Open and New.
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
// ---- Reset: the app as it came. Nothing of yours is kept.
const WINDOWS_RESET = 'Reset the whole app? Deleted for good: notes, answers, marks, added fields, sessions, settings, game packs and files you added, including what you haven’t sent to GitHub. No backup is kept. Needs a connection.';
const BROWSER_RESET = 'Clear your data? This clears what this browser holds: notes, answers, marks, added fields, sessions, settings and game packs. No backup is kept. Files on disk are not changed.';
// Set once the data is gone, so that leaving the page neither asks nor writes it back.
let resetting = false;
async function startOver() {
  if (hosted) {
    tell('Downloading a fresh app…', []);
    try {
      await hosted.invoke('reset_get');
      resetting = true;
      await hosted.invoke('update_restart');
    } catch (e) { resetting = false; tell(String(e)); }
    return;
  }
  resetting = true;
  await ready;
  await shelf.wipe();
  Store.wipe(storage);
  location.reload();
}
$('start-over').addEventListener('click', () => {
  menu(false);
  const confirm = h('span', { class: 'danger' }, hosted ? 'Delete everything and reset' : 'Clear and reset');
  ask(hosted ? WINDOWS_RESET : BROWSER_RESET, [['Cancel', () => {}], [confirm, startOver]]);
});
