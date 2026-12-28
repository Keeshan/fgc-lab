// Keeping a game's pack.
const refusedPack = () => 'Not saved: storage is full or blocked.' + Store.freeUp(storage);
// Keeps one of your games' packs in the browser.
async function keepPack(pack) {
  const before = packOf(pack.id);
  if (before && before !== pack) Split.retire(before, pack); else Split.ids(pack);
  if (!Games.preloaded(pack.id)) await shelf.put(pack);
}
// Saves a change to the game on screen, with Undo. also(data) carries your notes along.
async function savePack(change_, message, also) {
  if (waiting()) return say(READING);
  const before = shelf.get(game.id), next = M.clone(before), notes = store.snapshot();
  change_(next);
  const problem = window.Pack.check(next) || (JSON.stringify(next).length > Games.MAX_PACK ? 'That makes the game too large to keep.' : '');
  if (problem) return say(problem);
  try { await keepPack(next); } catch (e) { return say(refusedPack()); }
  if (also) store.change(also);
  reenter();
  say(message, async function back() {
    if (waiting()) return say(READING, back);
    try { await keepPack(before); } catch (e) { return say(refusedPack()); }
    store.restore(notes);
    reenter();
  });
}

// A new pack of your own, picked and open for editing.
async function addGame(pack, message) {
  try { await shelf.put(pack); } catch (e) { return say(refusedPack()); }
  await keepPack(pack);
  if (!(await switchTo(pack.id))) return;
  startEditing('characters');
  say(shelf.database ? message : `${message} ${NO_DATABASE}`);
}
function freeId(base) {
  let id = base;
  for (let n = 2; exists(id); n++) id = `${base}-${n}`;
  return id;
}
// Empty, or a copy of a game. The game on screen takes your advice rules with it.
function newGame(name, from) {
  if (!name) return say('Give the game a name.');
  if (!from) return addGame(Games.blank(freeId('my-' + M.uid()), name), `Made ${name}.`);
  return withGame(from, () => copyFrom(name, from));
}
function copyFrom(name, from) {
  let source = from === game.id ? game : Games.of(from, loaded().find((p) => p.id === from));
  if (from !== game.id && Games.preloaded(from)) source = Games.dressed(source, Store.create(storage, M.empty(), undefined, { id: from }).data.gameRules);
  const pack = Games.toPack(source, null, from === game.id ? store.data.rules : []);
  pack.id = freeId(pack.id);
  pack.name = name;
  return addGame(pack, `Made ${name}. Your notes stay with ${source.name}.`);
}
function copyGame() {
  return withGame(game.id, copyWhole);
}
function copyWhole() {
  const pack = Games.toPack(game, null, store.data.rules);
  pack.id = freeId(pack.id);
  return addGame(pack, `Made ${pack.name}. Your notes stay with ${game.name}.`);
}
// What the pieces in editor.js work on. In Edit a change goes to the drafts; in Settings it is kept at once.
const editorContext = () => {
  const editing = screen === 'edit';
  return {
    game, ui, data: current(), rules: adviceRules(), builtIn: Games.preloaded(game.id), me: view.me, them: view.them, fields: game.fields || [],
    characters: Object.keys(rows), movesOf: (c) => framesOf(c), render, say, pack: draftPack,
    savePack: editing ? editPack : savePack,
    saveData: (fn, message) => undoable(message, () => change(fn)),
    // Game rules are written into the draft pack as you change them.
    setPack: (fn) => { fn(draftPack); readMoves(draftPack); },
    // A preloaded game's rules are kept with your data; the screens follow them as you type.
    setRules: (changed) => { if (changed) draft.gameRules = changed; else delete draft.gameRules; dress(); $('editing').textContent = `Edit ${game.name}`; },
  };
};
