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
  // A game that comes with the app holds its pack only where its files are yours to change.
  const pack = Games.preloaded(game.id) && packNow();
  try { await saveFile(name, raw || (pack ? JSON.stringify({ ...JSON.parse(store.exportText()), pack }, null, 1) : store.exportText())); }
  catch (e) { return say('Not saved.'); }
  if (!raw) store.markExported(name, rev);
  menu(false);
  render();
});
// Without them: moves and rules only, safe to share.
$('save-plain').addEventListener('click', async () => {
  const out = Games.toPack(game, null, store.data.rules);
  try { await saveFile(`${fileStem}-pack-${out.id}.json`, JSON.stringify(out)); }
  catch (e) { return say('Not saved.'); }
  menu(false);
});
$('game').addEventListener('change', (e) => {
  menu(false);
  switchTo(e.target.value);
  render();
});
// A question on the page itself, with its answers beside it.
function ask(question, answers) {
  clearTimeout(say.timer);
  $('note').replaceChildren(h('span', {}, question), ...answers.map(([label, act]) => button(label, () => { $('note').hidden = true; act(); })));
  $('note').hidden = false;
}
// A load that changes game or brings a pack: everything it touches is kept, so Undo can put it back.
async function across(id, message, act) {
  const from = game.id;
  let kept;
  try { kept = Store.capture(shelf, storage, id); } catch (e) { return say('This browser won’t give the app storage.'); }
  const was = disk.has(id) && disk.get(id).data && { pack: disk.get(id).pack, data: M.clone(disk.get(id).data) };
  const back = async () => {
    try { await Store.putBack(shelf, storage, kept); } catch (e) { return say('Could not undo: storage is full or blocked.'); }
    const d = disk.get(id);
    if (d && was) { Object.assign(d, was); await flush(d); }
    // A game that goes again stays out of the list, though its files stay in the folder.
    if (folder && !exists(id)) {
      disk.delete(id);
      await keepRemoved([...removed, id]);
    }
    await switchTo(exists(from) ? from : Games.FIRST);
    render();
  };
  const refused = await act();
  if (refused) { await back(); return say(refused); }
  render();
  if (typeof message === 'function') message = message();
  say(shelf.database || !loaded().length ? message : `${message} ${NO_DATABASE}`, () => { $('note').hidden = true; back(); });
}
function openText(textIn, name) {
  const found = Games.read(textIn);
  if (found.error) return say(found.error);
  if (found.kind === 'backup') return openBackup(found, textIn, name);
  return openPack(found, name);
}
function openBackup({ game: id, pack }, textIn, name) {
  const problem = Store.check(textIn);
  if (problem) return say(problem);
  if (exists(id) && pack && !window.Pack.check(pack) && pack.id === id) {
    if (id === game.id) return openWithMoves(id, pack, textIn, name);
    switchTo(id);
    render();
    return openWithMoves(id, pack, textIn, name);
  }
  if (id === game.id) return loadNotes(textIn, name);
  // A backup of a game you don't have brings it along, if it holds the pack.
  const brings = !exists(id) && pack && !window.Pack.check(pack) && pack.id === id;
  if (!exists(id) && !brings) return say('That backup is for a game you don’t have. Open its pack first.');
  if (folder && folder.state !== 'on') return say(held());
  let replaced = '';
  across(id, () => `Loaded ${name}.${replaced}`, async () => {
    try { if (brings) { replaced = await keepReplaced(pack); await keepPack(pack); } } catch (e) { return 'Not loaded: storage is full or blocked.' + Store.freeUp(storage); }
    await switchTo(id);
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
  if (held()) return say(held());
  // A game you can change takes the file's moves; one that comes with the app keeps their values as corrections.
  const whole = !Games.preloaded(id) || !!packNow();
  const use = () => {
    if (whole) {
      let replaced = '';
      return across(id, () => `Loaded ${name}.${replaced}`, async () => {
        try { replaced = await keepReplaced(pack); await keepPack(pack); } catch (e) { return 'Not loaded: storage is full or blocked.' + Store.freeUp(storage); }
        await switchTo(id);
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
    if (left) say(`Loaded ${name}. ${left} changes to the moves themselves need the app folder, and were left out.`);
  };
  ask('The file holds the game’s moves too, and they differ from yours. Use its moves?', [['Use its moves', use], ['Keep mine', () => loadNotes(textIn, name)]]);
}
function openPack({ pack, data }, name) {
  if (Games.preloaded(pack.id)) return say(`A pack can’t replace ${Games.built[pack.id].game.name}, which comes with the app.`);
  const notes = data === undefined ? '' : JSON.stringify(data);
  if (notes && Store.check(notes)) return say('The notes in that pack are damaged.');
  if (folder && folder.state !== 'on') return say(held());
  const d = disk.get(pack.id);
  if (d && !ready_(d)) return say(`Not loaded: ${d.path} isn’t ready. Pick the game and see the message at the top.`);
  let replaced = '';
  const put = (withNotes) => across(pack.id, () => `Loaded the pack ${name}.${replaced}`, async () => {
    // Into the files too, where the folder is connected.
    try { replaced = await keepReplaced(pack); await keepPack(pack); } catch (e) { return 'Not loaded: the pack doesn’t fit in storage.' + Store.freeUp(storage); }
    await switchTo(pack.id);
    return withNotes ? store.openFile(notes, name) || store.problem : '';
  });
  const then = async () => {
    if (!notes) return put(false);
    const mine = d && d.data && (d.data.moves.length || d.data.notes.length || d.data.focus.length);
    if (!Store.hasData(storage, pack.id) && !mine) return put(true);
    ask('The file holds notes too. Replace your notes for this game with them?', [['Replace my notes', () => put(true)], ['Keep mine', () => put(false)]]);
  };
  if (!exists(pack.id)) return then();
  ask(`You already have ${pack.name || pack.id}. Update it? Your notes stay.`, [['Update', then], ['Cancel', () => {}]]);
}
// Done at once. The way back and a backup of what went are both offered, and stay until something else is said.
$('remove-game').addEventListener('click', async () => {
  if (Games.preloaded(game.id)) return;
  if (folder && folder.state !== 'on') return say(held());
  const { id } = game, name = game.name, backup = store.exportText(), file = fileName();
  let held;
  try { held = await Store.remove(shelf, storage, id); } catch (e) { return say('This browser won’t give the app storage.'); }
  if (!held) return;
  // The files stay on your disk; the app just stops using them.
  disk.delete(id);
  await keepRemoved([...removed, id]);
  menu(false);
  switchTo(Games.FIRST);
  render();
  const offer = (message) => {
    clearTimeout(say.timer);
    $('note').replaceChildren(h('span', {}, message),
      button('Undo', async () => {
        try { await Store.putBack(shelf, storage, held); } catch (e) { return offer('Could not undo: storage is full or blocked.'); }
        $('note').hidden = true;
        await keepRemoved(removed.filter((x) => x !== id));
        await switchTo(id);
        render();
      }),
      button('Download its backup', async () => {
        try { await saveFile(file, backup); } catch (e) { offer('Not saved.'); }
      }));
    $('note').hidden = false;
  };
  offer(`Removed ${name}.`);
});
$('chosen').addEventListener('change', async (e) => {
  const chosen = e.target.files[0];
  if (!chosen) return;
  // Browser storage holds only a few megabytes.
  const textIn = chosen.size > Games.MAX_FILE ? null : await chosen.text();
  e.target.value = '';
  menu(false);
  if (screen === 'open') { screen = ''; render(); }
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
  if (packs) await shelf.refresh();
  // Another tab wrote the files, so they are read again.
  if (folder && folder.state === 'on') await connectGame(game.id);
  enter(game.id);
  render();
});
window.addEventListener('beforeunload', (e) => {
  const unwritten = [...disk.values()].some((d) => d.state === 'saving' || d.state === 'failed' || d.state === 'ask');
  if (!resetting && ((store.dirty() && !folder) || unwritten || edited())) { e.preventDefault(); e.returnValue = ''; }
});
