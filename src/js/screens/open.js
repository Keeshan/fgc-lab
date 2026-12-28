// Saving, opening and removing data files and packs.
// ---- the data file
const download = (name, textOut) => {
  const a = h('a', { href: URL.createObjectURL(new Blob([textOut], { type: 'application/json' })), download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
// A hosted copy that can't download supplies its own window.saveFile.
const saveFile = window.saveFile || (async (name, textOut) => download(name, textOut));
// Named by matchup and date, so backups are easy to find.
const fileName = () => {
  const d = new Date(), two = (n) => String(n).padStart(2, '0');
  const slug = (c) => c.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const which = game.id === Games.FIRST ? '' : game.id + '-';
  return `${fileStem}-${which}${slug(view.me)}-vs-${slug(view.them)}-${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}.json`;
};
$('save').addEventListener('click', () => {
  $('saving').hidden = !$('saving').hidden;
  $('save').setAttribute('aria-expanded', String(!$('saving').hidden));
});
// With your notes: everything, as one file Open brings back.
$('save-mine').addEventListener('click', async () => {
  // Data that can't be read is handed back as it is, under another name.
  const raw = store.locked && store.raw;
  const name = raw ? `${fileStem}-raw.json` : fileName();
  const rev = store.rev;
  try { await saveFile(name, raw || store.exportText()); }
  catch (e) { return say('Not saved.'); }
  if (!raw) store.markExported(name, rev);
  menu(false);
  render();
});
// Without them: moves and rules only, safe to share.
$('save-plain').addEventListener('click', () => withGame(game.id, async () => {
  const out = Games.toPack(game, null, store.data.rules);
  try { await saveFile(`${fileStem}-pack-${out.id}.json`, JSON.stringify(out)); }
  catch (e) { return say('Not saved.'); }
  menu(false);
}));
$('game').addEventListener('change', (e) => {
  menu(false);
  switchTo(e.target.value);
});
// A question on the page itself, with its answers beside it.
function ask(question, answers) {
  const nodes = [h('span', {}, question), ...answers.map(([label, act]) => button(label, () => { answered(); act(); }))];
  // With nothing to answer it only says what is going on.
  (answers.length ? hold : show)(nodes);
}
// A load that changes game or brings a pack: everything it touches is kept, so Undo can put it back.
async function across(id, message, act) {
  const from = game.id;
  let kept;
  try { kept = Store.capture(shelf, storage, id); } catch (e) { return say('This browser won’t give the app storage.'); }
  const back = async () => {
    try { await Store.putBack(shelf, storage, kept); } catch (e) { return say('Could not undo: storage is full or blocked.'); }
    await switchTo(exists(from) ? from : Games.FIRST);
  };
  const refused = await act();
  if (refused) { await back(); return say(refused); }
  render();
  say(shelf.database || !loaded().length ? message : `${message} ${NO_DATABASE}`, () => { unsay(); back(); });
}
function openText(textIn, name) {
  const found = Games.read(textIn);
  if (found.error) return say(found.error);
  // A file may name anyone: the game on screen and the file's game are read whole.
  const then = () => found.kind === 'backup' ? openBackup(found, textIn, name) : openPack(found, name);
  return withGame(game.id, () => withGame(found.kind === 'backup' ? found.game : game.id, then));
}
async function openBackup({ game: id, pack }, textIn, name) {
  const problem = Store.check(textIn);
  if (problem) return say(problem);
  if (exists(id) && pack && !window.Pack.check(pack) && pack.id === id) {
    if (id === game.id) return openWithMoves(id, pack, textIn, name);
    if (!(await switchTo(id))) return;
    return openWithMoves(id, pack, textIn, name);
  }
  if (id === game.id) return loadNotes(textIn, name);
  // A backup of a game you don't have brings it along, if it holds the pack.
  const brings = !exists(id) && pack && !window.Pack.check(pack) && pack.id === id;
  if (!exists(id) && !brings) return say('That backup is for a game you don’t have. Open its pack first.');
  across(id, `Loaded ${name}.`, async () => {
    try { if (brings) await keepPack(pack); } catch (e) { return 'Not loaded: storage is full or blocked.' + Store.freeUp(storage); }
    if (!(await switchTo(id))) return 'Not loaded: the game couldn’t be fetched.';
    return store.openFile(textIn, name) || store.problem;
  });
}
function loadNotes(textIn, name) {
  return undoable('Loaded ' + name + '.', () => {
    const refused = store.openFile(textIn, name);
    if (refused) { say(refused); return false; }
    showMatchup();
    render();
  });
}
// The file holds the game's moves as well as your notes, and they differ from what is here.
function openWithMoves(id, pack, textIn, name) {
  const here = packNow() || Games.built[id].moves;
  if (Split.same(here.characters, pack.characters)) return loadNotes(textIn, name);
  // A game you made takes the file's moves; one that comes with the app keeps their values as corrections.
  const whole = !Games.preloaded(id);
  const use = () => {
    if (whole) {
      return across(id, `Loaded ${name}.`, async () => {
        try { await keepPack(pack); } catch (e) { return 'Not loaded: storage is full or blocked.' + Store.freeUp(storage); }
        if (!(await switchTo(id))) return 'Not loaded: the game couldn’t be fetched.';
        return store.openFile(textIn, name) || store.problem;
      });
    }
    const { frames, left } = M.corrections(window.Pack.rows(here), window.Pack.rows(pack));
    const { game: whose, pack: _, ...stored } = JSON.parse(textIn);
    const file = Split.read(stored, here, pack);
    for (const [c, moves] of Object.entries(frames)) for (const [cmd, entry] of Object.entries(moves)) {
      const all = file.frames || (file.frames = {});
      (all[c] || (all[c] = {}))[cmd] = { ...((all[c] || {})[cmd]), ...entry };
    }
    loadNotes(JSON.stringify({ game: whose, ...Split.write(file, here) }), name);
    if (left) say(`Loaded ${name}. ${left} changes to the moves themselves were left out.`);
  };
  ask('The file holds the game’s moves too, and they differ from yours. Use its moves?', [['Use its moves', use], ['Keep mine', () => loadNotes(textIn, name)]]);
}
function openPack({ pack, data }, name) {
  if (Games.preloaded(pack.id)) return say(`A pack can’t replace ${window.PackFiles.titles[pack.id]}, which comes with the app.`);
  const notes = data === undefined ? '' : JSON.stringify(data);
  if (notes && Store.check(notes)) return say('The notes in that pack are damaged.');
  const put = (withNotes) => across(pack.id, `Loaded the pack ${name}.`, async () => {
    try { await keepPack(pack); } catch (e) { return 'Not loaded: the pack doesn’t fit in storage.' + Store.freeUp(storage); }
    if (!(await switchTo(pack.id))) return 'Not loaded: the game couldn’t be fetched.';
    return withNotes ? store.openFile(notes, name) || store.problem : '';
  });
  const then = async () => {
    if (!notes) return put(false);
    if (!Store.hasData(storage, pack.id)) return put(true);
    ask('The file holds notes too. Replace your notes for this game with them?', [['Replace my notes', () => put(true)], ['Keep mine', () => put(false)]]);
  };
  if (!exists(pack.id)) return then();
  ask(`You already have ${pack.name || pack.id}. Update it? Your notes stay.`, [['Update', then], ['Cancel', () => {}]]);
}
// Done at once. The way back and a backup of what went are both offered, and stay until something else is said.
$('remove-game').addEventListener('click', () => {
  if (Games.preloaded(game.id)) return;
  const { id } = game;
  menu(false);
  // Tekken 8 takes its place, so it has to be here before anything goes.
  withFiles(false, window.PackFiles.titles[Games.FIRST], () => fetchFor(Games.FIRST), () => game.id === id && removeGame(id));
});
async function removeGame(id) {
  const name = game.name, backup = store.exportText(), file = fileName();
  let held;
  try { held = await Store.remove(shelf, storage, id); } catch (e) { return say('This browser won’t give the app storage.'); }
  if (!held) return;
  await switchTo(Games.FIRST);
  const offer = (message) => {
    hold([h('span', {}, message),
      button('Undo', async () => {
        try { await Store.putBack(shelf, storage, held); } catch (e) { return offer('Could not undo: storage is full or blocked.'); }
        answered();
        await switchTo(id);
      }),
      button('Download its backup', async () => {
        try { await saveFile(file, backup); } catch (e) { offer('Not saved.'); }
      }),
      button('✕', answered, { 'aria-label': 'Close' })]);
  };
  offer(`Removed ${name}.`);
}
$('chosen').addEventListener('change', async (e) => {
  const chosen = e.target.files[0];
  if (!chosen) return;
  // Browser storage holds only a few megabytes.
  const textIn = chosen.size > Games.MAX_FILE ? null : await chosen.text();
  e.target.value = '';
  menu(false);
  if (textIn === null) return say('That file is too large to load.');
  await ready;
  openText(textIn, chosen.name);
});

// Another tab saved this game or a pack: read it again so this one doesn't overwrite it.
window.addEventListener('storage', async (e) => {
  const packs = e.key === Store.PACKS_CHANGED;
  if (e.key !== store.key && !packs) return;
  // A move only opened in practice holds nothing: it is read again with the rest.
  if (screen === 'edit' || edited()) return say('Changed in another tab. Save here will overwrite it.');
  // What it saved may name a character not here yet. Nothing is written until it is.
  reading = true;
  if (packs) await shelf.refresh();
  reread();
});
window.addEventListener('beforeunload', (e) => {
  if (!resetting && (store.dirty() || edited())) { e.preventDefault(); e.returnValue = ''; }
});
