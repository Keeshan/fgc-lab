// Keeping a game's pack.
const refusedPack = () => 'Not saved: storage is full or blocked.' + Store.freeUp(storage);
// Keeps a game's pack: in its files where the folder is connected, and in the browser for one of yours.
async function keepPack(pack) {
  const before = packOf(pack.id);
  if (before && before !== pack) Split.retire(before, pack); else Split.ids(pack);
  if (removed.includes(pack.id)) await keepRemoved(removed.filter((x) => x !== pack.id));
  if (!Games.preloaded(pack.id)) await shelf.put(pack);
  if (!folder || folder.state !== 'on') return;
  let d = disk.get(pack.id);
  if (!d) {
    const there = await sync.load(pack.id);
    d = { id: pack.id, data: there && !there.error ? there.data : M.empty(), screen: there && there.screen, state: 'saved' };
    disk.set(pack.id, d);
  }
  d.pack = pack;
  flush(d);
}
// A pack about to replace a game's files: what they held is set aside first, and the characters it changes
// are named. Throws where the copy can be kept neither here nor as a download.
async function keepReplaced(pack) {
  if (!folder || folder.state !== 'on') return '';
  const d = disk.get(pack.id), was = d ? d.pack : ((await sync.load(pack.id)) || {}).pack;
  const changed = ((was || {}).characters || []).filter((c) => !Split.same(c, pack.characters.find((x) => x.name === c.name) || null)).map((c) => c.name);
  if (!changed.length) return '';
  const text = JSON.stringify({ game: pack.id, pack: was });
  if (!keepCopy(ASIDE + pack.id, text)) await saveFile(`set-aside-${pack.id}.json`, text);
  return ` Replaced: ${changed.join(', ')}. What the files held is set aside.`;
}
// Saves a change to the game on screen, with Undo. also(data) carries your notes along.
async function savePack(change_, message, also) {
  const id = game.id, d = disk.get(id);
  if (held()) return say(held());
  const before = d ? d.pack : shelf.get(id), next = M.clone(before), notes = store.snapshot();
  change_(next);
  const problem = window.Pack.check(next) || (JSON.stringify(next).length > Games.MAX_PACK ? 'That makes the game too large to keep.' : '');
  if (problem) return say(problem);
  try { await keepPack(next); } catch (e) { return say(refusedPack()); }
  if (also) store.change(also);
  reenter();
  say(message, async () => {
    try { await keepPack(before); } catch (e) { return say(refusedPack()); }
    store.restore(notes);
    reenter();
  });
}
