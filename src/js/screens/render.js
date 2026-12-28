// Drawing the screen that is up, and the menu.
const TABS = { practice: practiceTab, moves: movesTab };
function render() {
  window.Terms.close();
  dress();
  const backup = store.dirty();
  $('status').textContent = backup ? 'Your changes are only in this browser. Save a copy.' : store.file ? 'Backed up to ' + store.file : 'Changes are kept on this device';
  $('status').classList.toggle('unsaved', backup);
  $('more').classList.toggle('dot', backup);
  for (const tab in TABS) $('tab-' + tab).setAttribute('aria-selected', String(view.tab === tab));
  const editing = screen === 'edit';
  $('more').hidden = document.querySelector('header nav').hidden = editing;
  $('editing').hidden = !editing;
  $('editing').textContent = editing ? `Edit ${game.name}` : '';
  const games = [...Object.keys(Games.built).map((id) => [id, gameName(id)]), ...loaded().map((p) => [p.id, p.name || p.id])];
  $('game').replaceChildren(...games.map(([id, name]) => h('option', { value: id }, name)));
  $('game').value = game.id;
  $('game').disabled = editing;
  // Only a game you loaded, a copy included, can be removed.
  $('remove-game').hidden = Games.preloaded(game.id);
  $('problem').hidden = !store.problem;
  $('problem').textContent = store.problem;
  for (const tab in TABS) if (screen) $('tab-' + tab).setAttribute('aria-selected', 'false');
  // Where the notes about larger storage matter: once there is a game of your own.
  $('shelf').textContent = !shelf.database && loaded().length ? NO_DATABASE : '';
  let { controls, body } = screen ? SCREENS[screen]() : (TABS[view.tab] || practiceTab)();
  if (screen && !editing) controls = [h('div', { class: 'row screenhead' }, ...controls, button('Done', () => {
    const back = screen === 'glossary' && glossaryScreen.from;
    screen = back ? back.screen : '';
    ui = back ? back.ui : {};
    render();
    if (back) window.scrollTo(0, back.scroll);
  }, { class: 'end' }))];
  else if (!screen && !known().length) body = [h('p', {}, 'This game has no characters yet.'), h('div', { class: 'row' }, button('Add characters and moves', () => startEditing('characters'), { class: 'primary' }))];
  document.body.classList.toggle('running', !screen && view.tab === 'practice' && !!view.run);
  document.body.classList.toggle('sheeting', !!sheet);
  $('controls').replaceChildren(...controls.filter(Boolean));
  // The wiki gives no game version for its moves, so what is said is when they were read.
  const { name: from, site, licence, fetched, patch, patched } = rows.source || {};
  const credit = h('p', { class: 'dim small credit' }, [from && `Frame data: ${from}${site ? ` (${site})` : ''}${licence ? `, ${licence}` : ''}${fetched ? `, fetched ${fetched}` : ''}.`,
    from && (patch ? `Newest game patch the wiki listed then: ${patch} (${patched}). It gives no version for the moves themselves.` : 'It gives no game version.'),
    licence && 'Changed from the wiki: markup removed and values reshaped.', game.caution,
    `Unofficial fan tool${game.owner ? `, not affiliated with ${game.owner}` : ''}.`].filter(Boolean).join(' '));
  $('main').replaceChildren(...body.flat(Infinity).filter(Boolean), ...(screen ? [] : [credit]));
  drawLegend();
  saveBar();
  L.paint(current(), document.documentElement.style);
  linkWords($('main'));
  linkWords($('controls'));
}
// Save and Cancel, in Edit.
function saveBar() {
  const editing = screen === 'edit';
  $('savebar').hidden = !editing;
  document.body.classList.toggle('saving', editing);
}
for (const type of ['input', 'change']) $('main').addEventListener(type, saveBar);
// Searching and opening a move put icons on screen or take them off without a redraw.
for (const type of ['input', 'change', 'click']) document.addEventListener(type, drawLegend);
$('main').addEventListener('toggle', drawLegend, true);
window.addEventListener('resize', drawLegend);
const SCREENS = { edit: editScreen, settings: settingsScreen, new: newScreen, glossary: glossaryScreen };
// The glossary page. It leaves practice as it is, and Done puts you back where you were.
function glossaryScreen() {
  return { controls: [h('b', {}, 'Glossary')], body: [h('div', { class: 'terms' }, window.Terms.entries(ui.term))] };
}
function openGlossary(term) {
  menu(false);
  if (screen !== 'glossary') glossaryScreen.from = { screen, ui, scroll: window.scrollY };
  screen = 'glossary';
  ui = { term };
  render();
  window.scrollTo(0, 0);
  const here = $('main').querySelector('.term.here');
  if (here) here.scrollIntoView({ block: 'center' });
}
window.Terms.page = openGlossary;
window.Terms.canOpen = () => screen !== 'edit';
$('glossary').addEventListener('click', () => openGlossary());
const menu = (open) => {
  $('menu').hidden = !open;
  $('more').setAttribute('aria-expanded', String(open));
  // The two ways to save are tucked away again each time.
  if (!open) { $('saving').hidden = true; $('save').setAttribute('aria-expanded', 'false'); }
};
$('more').addEventListener('click', () => menu($('menu').hidden));
for (const tab in TABS) $('tab-' + tab).addEventListener('click', () => { view.tab = tab; view.open = ''; leavePractice(); screen = ''; ui = {}; menu(false); redraw(); });

// ---- changing games and advice rules
const NO_DATABASE = 'This browser won’t let the app use its larger storage, so your games are kept in the smaller one, about 5 MB with your notes.';
function openScreen(name) {
  menu(false);
  screen = name;
  ui = {};
  leavePractice();
  render();
  window.scrollTo(0, 0);
}
$('new').addEventListener('click', () => openScreen('new'));
$('edit').addEventListener('click', () => startEditing());
$('settings').addEventListener('click', () => openScreen('settings'));
$('cancel').addEventListener('click', stopEditing);
$('done').addEventListener('click', () => finishEditing());
$('open').addEventListener('click', () => $('chosen').click());
// Reads the game again after its pack changed, staying where you are.
function reenter() {
  const id = game.id, run = view.run;
  remember();
  enter(id);
  view.run = run;
  render();
}
