// Working on the files in the app's folder, and the editor's context.
// ---- working on the files in the app's folder: every change is written there at once
const canWrite = !hosted && typeof window.showDirectoryPicker === 'function';
const keep = async (record) => { try { await fileStore.put(record); } catch (e) { /* until the app is closed */ } };
const forget = async (key) => { try { await fileStore.delete(key); } catch (e) { /* nothing was kept */ } };
const keepRemoved = (ids) => { removed = ids; return keep({ key: 'removed', ids }); };
// Why nothing may be changed just now, or ''. With a folder, a change must reach its file: one kept only in
// the browser could be lost. Without one, the app works as it always has.
function held() {
  if (!folder) return '';
  if (folder.state !== 'on') return `Not changed: the app’s files aren’t read yet.${hosted ? '' : ' Reconnect at the top first.'}`;
  const d = disk.get(game.id);
  return d && !ready_(d) ? `Not changed: ${d.path} isn’t ready. See the message at the top.` : '';
}
// Called by the store after every change that was kept.
function changed(id) {
  // Without the folder the browser holds something the files don't.
  if (!folder) return note(IN_FILES + id, null);
  const d = disk.get(id);
  if (!d || folder.state !== 'on' || d.state === 'unreadable') return;
  // What was carried in stays noted, so it isn't carried again, whatever was loaded over your data.
  if (d.data.imported && !store.data.imported) store.data.imported = d.data.imported;
  d.data = store.data;
  flush(d);
}
const folded = (d) => { const { pack, data } = Split.join(Split.split(d.pack, d.data, d.screen)); return { pack, data }; };
// carrying: the browser's copy is being carried in, so until it is written it stays a source.
function flush(d, force, carrying) {
  d.state = 'saving';
  d.queued = (d.queued || 0) + 1;
  // '0' means a change is on its way to the files.
  note(IN_FILES + d.id, carrying ? null : '0');
  // A corrected value is written into its move. Until the file holds it, it stays in your data as well, so it
  // is in the browser's copy and in what you can download.
  const next = Split.unfolded(d.pack, d.data) ? folded(d) : { pack: d.pack, data: d.data };
  const data = d.id === Games.FIRST ? Split.withoutExample(next.data, example) : next.data;
  const done = sync.save(d.id, next.pack, data, d.screen, force).then((result) => {
    // A later write still waiting keeps it "saving".
    if (--d.queued && result.state === 'saved') return;
    Object.assign(d, { state: result.state, path: result.path });
    if (result.state === 'saved') {
      note(IN_FILES + d.id, '1');
      if (next.pack !== d.pack) {
        Object.assign(d, next);
        if (d.id === game.id) {
          store.use(d.data);
          readMoves(d.pack);
        }
      }
      if (d.id === game.id) store.markExported('the app’s files');
    }
    drawDisk();
  });
  drawDisk();
  return done;
}
// Reads one game from the folder, and carries in what an earlier version kept elsewhere: the browser's copy,
// notes/ files and one-file games. Each is carried once, and the originals are left where they are.
async function connectGame(id) {
  const got = await sync.load(id);
  if (got && got.error) return void disk.set(id, { id, state: 'unreadable', path: got.error });
  const mine = Games.preloaded(id) ? undefined : shelf.get(id), old = await sync.oldGame(id);
  // With the browser's copy already in the files, the files are the truth.
  const inFiles = stored(IN_FILES + id) !== null;
  // A copy the browser has no room to keep. Nothing is written over it until you say so.
  let lost = '';
  // A change that never reached its file is not written over what is there now: it is kept, and offered.
  if (stored(IN_FILES + id) === '0') {
    const left = Store.create(storage, M.empty(), undefined, { id, moves: () => (got && got.pack) || packOf(id) });
    if (left.raw && !Split.same(Split.withoutExample(left.data, example), Split.withoutExample(got ? got.data : M.empty(), example))
      && !keepCopy(ASIDE + id, left.exportText())) lost = left.exportText();
  }
  const pack = got ? got.pack : (old && old.pack) || mine;
  if (!pack) return void disk.delete(id);
  const data = got ? got.data : M.empty();
  const done = data.imported || [], keys = [], sources = [];
  for (const notes of await sync.oldNotes(id, done)) {
    if (!notes.key) { warnings.add(`${notes.path} can’t be read. It has been left as it is.`); continue; }
    const theirs = { ...M.empty(), ...Split.read(notes.data, pack) };
    sources.push({ data: id === Games.FIRST ? M.renamed(theirs, window.Pack.rows(pack)) : theirs });
    keys.push(notes.key);
  }
  if (old && !done.includes(old.key)) {
    if (got || mine) sources.push({ pack: old.pack });
    keys.push(old.key);
  }
  const browser = Store.create(storage, M.empty(), upgrade(id), { id, moves: () => pack });
  if (!inFiles && !browser.locked && browser.raw && browser.rev > 0) sources.push({ data: browser.data });
  if (!inFiles && mine && !Split.same(mine, pack)) sources.push({ pack: mine });
  const d = { id, pack, data, screen: got ? got.screen : undefined, state: 'saved' };
  if (sources.length || keys.length) {
    Object.assign(d, Sync.carry(pack, data, sources));
    if (keys.length) d.data.imported = [...done, ...keys];
  }
  if (Store.check(JSON.stringify(d.data)) || window.Pack.check(d.pack)) return void disk.set(id, { id, state: 'unreadable', path: `js/packs/${id}` });
  M.recase(d.data, window.Pack.rows(d.pack));
  if (id === Games.FIRST) d.data = Split.withExample(d.data, example);
  disk.set(id, d);
  // Files laid out as before are written again the new way.
  const writing = sources.length || keys.length || !got || got.old;
  // The browser's copy as it was, kept before anything replaces it.
  if (writing && !inFiles && browser.raw && !keepCopy(BEFORE + id, browser.raw)) lost = lost || browser.raw;
  if (lost) return void Object.assign(d, { state: 'nocopy', copy: lost });
  if (!Games.preloaded(id)) try { await shelf.put(d.pack); } catch (e) { /* the files have it */ }
  if (writing) {
    await flush(d, false, !inFiles);
  } else {
    note(IN_FILES + id, '1');
  }
}
let connecting = false;
async function connectFolder() {
  connecting = true;
  drawDisk();
  try {
    sync = Sync.create(folder.files, { listed: Object.keys(Games.built) });
    const yours = [...await sync.games(), ...loaded().map((p) => p.id), ...await sync.oldPacks()]
      .filter((id) => !Games.preloaded(id) && !removed.includes(id));
    disk.clear();
    for (const id of new Set([...Object.keys(Games.built), ...yours])) await connectGame(id);
    // The folder must hold the games that come with the app.
    folder.state = Object.keys(Games.built).every((id) => disk.has(id)) ? 'on' : 'wrong';
  } catch (e) {
    folder.state = 'wrong';
  }
  connecting = false;
  // The game on screen may have come from the folder only now.
  const want = Store.chosen(storage);
  enter(exists(want) ? want : game.id);
  render();
}
async function chooseFolder() {
  let handle;
  try {
    handle = await window.showDirectoryPicker({ mode: 'readwrite' });
    if (!await Files.allowed(handle, true)) return say('The browser didn’t allow writing in that folder.');
  } catch (e) { return e.name === 'AbortError' ? undefined : say('That folder can’t be used.'); }
  if (!await Files.isApp(handle)) return say(`${handle.name} isn’t the app’s folder, so nothing was written. Pick the repo, or the app folder in it.`);
  disk.clear();
  warnings.clear();
  folder = { handle, name: handle.name, state: 'off', files: await Files.folder(handle) };
  await keep({ key: 'folder', handle });
  await connectFolder();
}
async function reconnectFolder() {
  let ok = !!hosted;
  try {
    if (!hosted) ok = await Files.allowed(folder.handle, true);
    if (ok && !hosted) folder.files = await Files.folder(folder.handle);
  } catch (e) { ok = false; }
  if (ok) await connectFolder();
}
async function stopFolder() {
  // A change held only here would be dropped with the folder.
  const waiting = [...disk.values()].find((d) => !['unreadable', 'nocopy'].includes(d.state) && !ready_(d));
  if (waiting) return say(`Not stopped: a change isn’t in ${waiting.path} yet. See the message at the top.`);
  folder = null;
  disk.clear();
  await forget('folder');
  reenter();
}
async function readAgain(d) {
  // What you had is kept in the browser as the files take its place.
  if (d.data) {
    const text = JSON.stringify({ game: d.id, ...Split.write(d.data, d.pack) });
    if (!keepCopy(ASIDE + d.id, text)) {
      try { await saveFile(`set-aside-${d.id}.json`, text); } catch (e) { return say('Not read: your copy couldn’t be kept. Download it first.'); }
      say('The browser is full, so your copy was downloaded instead.');
    }
    note(IN_FILES + d.id, '1');
  }
  d.state = 'reading';
  drawDisk();
  await connectGame(d.id);
  reenter();
}
// Reading a file again redraws the game, so what you are typing is saved or cancelled first.
const unlessTyping = (fn) => () => draft ? say('Press Done or Cancel first.') : fn();
// How the folder and its files stand, said at the top of every screen.
function drawDisk() {
  const line = (state, said, act = [], about = '') => h('div', { class: 'diskline ' + state }, h('span', {}, said),
    ...act.map(([label, fn]) => button(label, unlessTyping(fn), { 'aria-label': `${label}: ${about}` })));
  const lines = () => {
    if (!folder) {
      return canWrite && offering && !screen ? [line('offer', 'Keep your changes in files on this computer.', [['Choose the app folder', chooseFolder],
        ['Not now', () => { offering = false; keep({ key: 'offer', no: true }); drawDisk(); }]], 'app folder')] : [];
    }
    if (folder.state === 'off') {
      return [hosted || connecting ? line('off', 'Reading the files…')
        : line('off', `The folder ${folder.name} is not connected. You can practise, but nothing can be changed until it is.`, [['Reconnect', reconnectFolder]], folder.name)];
    }
    if (folder.state === 'wrong') {
      return [line('unreadable', `The files in ${folder.name} can’t be used. Nothing more is written to them.`,
        [['Try again', reconnectFolder], ...(hosted ? [] : [['Choose another folder', chooseFolder]])], folder.name)];
    }
    const out = [...disk.values()].filter((d) => d.id === game.id || !ready_(d)).map((d) => {
      if (d.state === 'ask') {
        return line('ask', `${d.path} was changed outside the app. Not saved: nothing has been written over it.`,
          [['Use the files', () => readAgain(d)], ['Overwrite the file', () => flush(d, true)],
            ['Download mine', async () => { try { await saveFile(`unsaved-${d.id}.json`, JSON.stringify({ game: d.id, ...Split.write(d.data, d.pack) }, null, 1)); } catch (e) { say('Not saved.'); } }]], d.path);
      }
      if (d.state === 'unreadable') return line('unreadable', `${d.path} can’t be read. It has been left as it is, and nothing is being saved for this game.`, [['Try again', () => readAgain(d)]], d.path);
      if (d.state === 'failed') return line('failed', `${d.path}: not saved.`, [['Try again', () => flush(d)]], d.path);
      if (d.state === 'reading') return line('saving', 'Reading the files…');
      if (d.state === 'nocopy') {
        return line('ask', 'The browser is too full to set your copy aside, so nothing was written over it. Download it, then write the files.',
          [['Download the copy', async () => { try { await saveFile(`set-aside-${d.id}.json`, d.copy); } catch (e) { say('Not saved.'); } }],
            ['Write the files', async () => { await flush(d, false, true); reenter(); }]], d.id);
      }
      return line(d.state, d.state === 'saving' ? 'Saving…' : 'Saved in the files.');
    });
    const held_ = copies(ASIDE + game.id);
    if (held_.length) {
      const aside = held_.length === 1 ? held_[0] : `[${held_.join(',\n')}]`;
      out.push(line('ask', 'A copy of what you had was set aside when the files took its place.', [
        ['Download it', async () => { try { await saveFile(`set-aside-${game.id}.json`, aside); } catch (e) { say('Not saved.'); } }],
        ['Forget it', () => { note(ASIDE + game.id, null); drawDisk(); }]], 'set aside copy'));
    }
    return [...out, ...[...warnings].map((w) => line('ask', w))];
  };
  const shown = lines();
  $('disk').replaceChildren(...shown);
  $('disk').hidden = !shown.length;
}

// A new pack of your own, picked and open for editing.
async function addGame(pack, message) {
  if (folder && folder.state !== 'on') return say(held());
  try { await shelf.put(pack); } catch (e) { return say(refusedPack()); }
  await keepPack(pack);
  await switchTo(pack.id);
  render();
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
  let source = from === game.id ? game : Games.of(from, (disk.get(from) || {}).pack || loaded().find((p) => p.id === from));
  if (from !== game.id && Games.preloaded(from)) source = Games.dressed(source, (disk.get(from) && disk.get(from).data || Store.create(storage, M.empty(), undefined, { id: from }).data).gameRules);
  const pack = Games.toPack(source, null, from === game.id ? store.data.rules : []);
  pack.id = freeId(pack.id);
  pack.name = name;
  return addGame(pack, `Made ${name}. Your notes stay with ${source.name}.`);
}
function copyGame() {
  const pack = Games.toPack(game, null, store.data.rules);
  pack.id = freeId(pack.id);
  return addGame(pack, `Made ${pack.name}. Your notes stay with ${game.name}.`);
}
// What the pieces in editor.js work on. In Edit a change goes to the drafts; in Settings it is kept at once.
const editorContext = () => {
  const editing = screen === 'edit';
  return {
    game, ui, data: current(), rules: adviceRules(), builtIn: Games.preloaded(game.id), canWrite, hosted: !!hosted, links: { game: disk.get(game.id) || null },
    folder, chooseFolder, reconnectFolder, stopFolder, me: view.me, them: view.them, fields: game.fields || [],
    characters: Object.keys(rows), movesOf: (c) => framesOf(c), render, say, pack: draftPack,
    savePack: editing ? editPack : savePack,
    saveData: (fn, message) => undoable(message, () => change(fn)),
    // Game rules are written into the draft pack as you change them.
    setPack: (fn) => { fn(draftPack); readMoves(draftPack); },
    // A preloaded game's rules are kept with your data; the screens follow them as you type.
    setRules: (changed) => { if (changed) draft.gameRules = changed; else delete draft.gameRules; dress(); $('editing').textContent = `Edit ${game.name}`; },
  };
};
