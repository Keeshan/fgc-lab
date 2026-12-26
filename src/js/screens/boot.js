// Start. Loaded last.
// One name from each screen file: where one didn't load, the start stops here, and a broken update is rolled back.
void [showMatchup, movePick, yourSide, moveCard, movesTab, practiceTab, sessionsEditor, charItems, matchupEditor, settingsScreen, render, keepPack, drawDisk, openText, update];
// The games that come with the app show at once. One of yours waits for its pack.
if (Games.preloaded(Store.chosen(storage))) { enter(Store.chosen(storage)); render(); }
const ready = (async () => {
  let indexed;
  try { indexed = window.indexedDB; } catch (e) { /* no database */ }
  const db = await Store.openDb(indexed);
  shelf = await Store.shelf(storage, db);
  fileStore = db && db.files;
  try {
    for (const { key, handle, ids, no } of await fileStore.all()) {
      if (key === 'folder' && canWrite) folder = { handle, name: handle.name, state: 'off' };
      else if (key === 'removed') removed = ids;
      else if (key === 'offer') offering = !no;
    }
  } catch (e) { /* no database: the folder is picked each time */ }
  // The Windows app has its folder from the start, and nothing to ask.
  if (hosted) folder = { name: 'app', state: 'off', files: Files.wrapper(hosted.invoke) };
  if (!store || folder || game.id !== Store.chosen(storage)) enter(Store.chosen(storage));
  render();
  // Where the browser still allows it, without a click.
  try {
    if (hosted) await connectFolder();
    else if (folder && await Files.allowed(folder.handle)) { folder.files = await Files.folder(folder.handle); await connectFolder(); }
  } catch (e) { /* stays unconnected */ }
  // Only a version whose files can be read says so: otherwise the one before comes back.
  if (hosted && folder && folder.state === 'on') await updated().catch(() => {});
  document.body.dataset.ready = '1';
})();
