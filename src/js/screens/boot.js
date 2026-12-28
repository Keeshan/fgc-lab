// Start. Loaded last.
// One name from each screen file: where one didn't load, the start stops here, and a broken update is rolled back.
void [showMatchup, movePick, advise, moveCard, movesTab, practiceTab, sheetFor, charItems, matchupEditor, settingsScreen, render, keepPack, openText, aboutSheet];
$('version').textContent = `Version ${window.APP_VERSION}`;
// Nothing can be pressed until the game is here.
const shell = document.querySelector('header');
shell.inert = true;
const ready = (async () => {
  let indexed;
  try { indexed = window.indexedDB; } catch (e) { /* no database */ }
  shelf = await Store.shelf(storage, await Store.openDb(indexed));
  const id = Store.chosen(storage), here = exists(id) ? id : Games.FIRST;
  await new Promise((done) => {
    withFiles(false, window.PackFiles.titles[here] || 'your game', () => fetchFor(here), () => {
      enter(id);
      render();
      shell.inert = false;
      document.body.dataset.ready = '1';
      done();
    });
  });
})();
// Earlier versions kept an offline copy. A browser that still has one is asked to fetch sw.js, which removes it.
if (navigator.serviceWorker && window.isSecureContext && location.protocol !== 'file:') {
  navigator.serviceWorker.getRegistration().then((old) => old && old.update()).catch(() => { /* next visit */ });
}
