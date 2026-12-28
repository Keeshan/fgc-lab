// Start. Loaded last.
// One name from each screen file: where one didn't load, the start stops here, and a broken update is rolled back.
void [showMatchup, movePick, advise, moveCard, movesTab, practiceTab, sheetFor, charItems, matchupEditor, settingsScreen, render, keepPack, openText, aboutSheet];
$('version').textContent = `Version ${window.APP_VERSION}`;
// The games that come with the app show at once. One of yours waits for its pack.
if (Games.preloaded(Store.chosen(storage))) { enter(Store.chosen(storage)); render(); }
const ready = (async () => {
  let indexed;
  try { indexed = window.indexedDB; } catch (e) { /* no database */ }
  shelf = await Store.shelf(storage, await Store.openDb(indexed));
  if (!store || game.id !== Store.chosen(storage)) enter(Store.chosen(storage));
  render();
  document.body.dataset.ready = '1';
})();
// Served as a web page, the app keeps itself for use with no internet. From a downloaded copy there is nothing to keep.
if (navigator.serviceWorker && window.isSecureContext && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => { /* it still works while connected */ });
}
