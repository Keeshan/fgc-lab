// The game on screen, what belongs to it, and the helpers every screen uses.
// The screens are classic scripts that share one scope: index.html loads them in order.
const M = window.Model, I = window.Importer, L = window.Layout, Games = window.Games, Store = window.Store, Split = window.Split, R = window.Rules, Editor = window.Editor;
// The game on screen: its pack, its rules, how its list is shown, its move rows and your data for it.
let game, S, C, rows, store, view, SIDES, TIP, GROUPS;
const { name: appName, tagline } = Model.APP;
const fileStem = appName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
document.title = appName;
document.querySelector('.brand b').textContent = appName;
document.querySelector('.brand span').textContent = tagline;
let storage;
try { storage = window.localStorage; } catch (e) { storage = { getItem() { throw e; }, setItem() { throw e; } }; }
// The matchup on screen is part of your data, so it is saved and loaded with it.
const showMatchup = () => Object.assign(view, { me: store.data.me || game.defaults.me, them: store.data.them || game.defaults.them });
const search = { moves: '', practice: '' };
// While editing, changes go to a copy of your data and of the game's pack. Done keeps them, Cancel drops them.
let draft = null, draftPack = null, opened = '';
const current = () => draft || store.data;
const $ = (id) => document.getElementById(id);
// view.me and view.them are the matchup; view.who is the character in Moves.
// The packs you loaded or made. Empty until the browser's database has answered.
let shelf = { list: () => [], get: () => undefined, database: true };
const loaded = () => shelf.list().filter((p) => !window.Pack.check(p) && !Games.preloaded(p.id));
const exists = (id) => Games.preloaded(id) || loaded().some((p) => p.id === id);
// The screen for changing the game or its advice rules, when one is up, and what is being typed there.
let screen = '', ui = {};
// The app comes with no notes of anyone's. The tests hand it a matchup to work with.
const example = window.Sample || M.empty();
// The game's pack as it is now: what is stored points to its moves by ID.
const packOf = (id) => Games.preloaded(id) ? Games.built[id].moves : shelf.get(id);
// Data saved against older game data is brought up to date.
const upgrade = (id) => (d) => {
  const pack = Games.preloaded(id) ? Games.built[id].moves : loaded().find((p) => p.id === id);
  if (!pack) return;
  const rows = window.Pack.rows(pack);
  M.recase(d, rows);
  if (id === Games.FIRST) M.renamed(d, rows);
};
// The pack changed under the screens: its moves are read again.
function readMoves(pack) {
  base = game = Games.of(game.id, pack);
  rows = window.Pack.rows(game.moves);
}
// The game with your own rules laid over it, and the advice that goes with them.
let base = null;
function dress() {
  game = Games.preloaded(base.id) ? Games.dressed(base, current().gameRules) : base;
  const rulebook = game.rules.rulebook;
  S = rulebook === 'tekken8' ? window.Suggest : rulebook === 'sf6' ? window.Rulebooks.sf6 : window.Rulebooks.shared.of(game.rules);
  if (Games.BUILT_RULES[rulebook]) S = window.Rulebooks.shared.relevel(S, Games.BUILT_RULES[rulebook].levels, game.rules.levels, game.rules.mechanics);
  C = window.Catalog.for(game, S);
}
// What a game is called: you may have renamed one that comes with the app.
function gameName(id) {
  if (id === game.id) return game.name;
  const { data } = Store.create(storage, M.empty(), undefined, { id });
  const own = (data.gameRules || {}).name;
  return (typeof own === 'string' && own.trim() && own.length <= 100 && own) || window.PackFiles.titles[id];
}
// ---- fetching what isn't here yet. One message at a time, and only the latest request is acted on.
let fetching = 0;
const busy = (on) => { if (on) document.body.dataset.loading = '1'; else delete document.body.dataset.loading; };
// Runs then() once get() has what it needs. here says it is already there, and then() runs at once.
function withFiles(here, what, get, then, cancel = () => {}) {
  const mine = ++fetching;
  if (here) { busy(false); if (say.loading) { say.loading = false; answered(); } return then(); }
  busy(true);
  say.loading = true;
  hold([h('span', {}, `Loading ${what}\u2026`)]);
  return get().then(() => {
    if (mine !== fetching) return false;
    busy(false);
    say.loading = false;
    answered();
    return then();
  }, (error) => {
    if (mine !== fetching) return false;
    busy(false);
    say.loading = false;
    const again = () => { answered(); withFiles(false, what, get, then, cancel); };
    hold(error.reload
      ? [h('span', {}, 'A new version of the app is out. Reload to carry on.'), button('Reload', () => location.reload())]
      : [h('span', {}, `Couldn\u2019t load ${what}. Check your connection.`), button('Try again', again), button('\u2715', answered, { 'aria-label': 'Close' })]);
    cancel();
    return false;
  });
}
// The whole of a game that comes with the app, for what works across it.
const withGame = (id, then) => withFiles(!Games.preloaded(id) || Games.whole(id), window.PackFiles.titles[id], () => Games.all(id), () => {
  if (game && game.id === id && !game.file) readMoves();
  return then();
});
// What entering a game needs: its rules, the characters on screen and those your saved data names.
async function fetchFor(id) {
  // A game of your own follows the rules of one that comes with the app, or takes its sidesteps.
  if (!Games.preloaded(id)) return Promise.all(Object.keys(Games.built).map((other) => Games.get(other, Games.wanted(other, []))));
  if (id === Games.FIRST) { try { Store.adopt(storage); } catch (e) { /* no storage */ } }
  let raw = '', seen = '', data = {};
  try { raw = storage.getItem(Store.keyOf(id)) || ''; seen = storage.getItem(Store.prefOf(id)) || ''; } catch (e) { /* no storage */ }
  try { data = JSON.parse(raw).data || {}; } catch (e) { /* none, or it can't be read */ }
  // Data in an older layout may point at any of them.
  if (data.version !== undefined && !Split.isDoc(data)) return Games.all(id);
  let who = '';
  try { who = JSON.parse(seen).who || ''; } catch (e) { /* no view yet */ }
  const settings = data.settings || {};
  return Games.need(id, raw + seen + JSON.stringify(example), (defaults) => [settings.me || defaults.me, settings.them || defaults.them, who]);
}
// Set while what another tab saved names a character not fetched yet: nothing is written over it.
let reading = false;
// Everything that belongs to one game is set here, so nothing of one shows in another.
function enter(id) {
  // One of yours is the copy the browser holds.
  const file = Games.preloaded(id) ? null : loaded().find((p) => p.id === id);
  game = Games.of(file || Games.preloaded(id) ? id : Games.FIRST, file);
  base = game;
  const rulebook = game.rules.rulebook;
  S = rulebook === 'tekken8' ? window.Suggest : rulebook === 'sf6' ? window.Rulebooks.sf6 : window.Rulebooks.shared.of(game.rules);
  C = window.Catalog.for(game, S);
  rows = window.Pack.rows(game.moves);
  SIDES = game.sides;
  TIP = game.tip || '';
  GROUPS = game.groups || M.GROUPS;
  window.Terms.use(game.terms);
  const first = game.id === Games.FIRST, own = game.id;
  // Before you write anything of your own, what the repo holds is shown.
  const repo = Games.preloaded(own) && Games.built[own];
  const kept = repo && repo.yours ? repo.data : M.empty();
  const sample = !first ? kept : repo.yours ? Split.withExample(kept, example) : example;
  store = Store.create(storage, sample, upgrade(own), { id: own, pack: Games.preloaded(own) ? undefined : game.file, moves: () => packOf(own),
    hold: () => reading ? 'Loading a change saved in another tab.' : '' });
  if (first && !window.Sample) {
    const left = Split.withoutStarter(store.data);
    if (left !== store.data) store.use(left);
  }
  // Saved copies from before the Heat Smash note had its command: link it to its frame data.
  if (first) for (const m of store.data.moves) if (m.by === 'Law' && m.name === 'Heat Smash' && !m.input) m.input = 'H.2+3';
  // Always start on the full list, not on the practice screen you left.
  const tab = view && view.tab;
  view = Object.assign({ tab: 'practice', group: '', who: '', sort: 'number', open: '' }, store.view(), { run: false, more: false }, tab ? { tab } : {});
  view.filters = view.filters || {};
  view.sections = view.sections || {};
  search.moves = search.practice = '';
  draft = draftPack = null;
  if (screen === 'edit') screen = '';
  // An Undo or a question left on screen belongs to the game being left.
  say.waiting = null;
  unsay();
  $('note').replaceChildren();
  showMatchup();
}
// Fetches what the game needs first. Resolves to false where it can't be had, and nothing is changed.
const switchTo = async (id) => {
  const here = exists(id) ? id : Games.FIRST;
  const get = () => fetchFor(here);
  const go = () => { Store.choose(storage, id); screen = ''; ui = {}; leavePractice(); enter(id); render(); return true; };
  return withFiles(false, window.PackFiles.titles[here] || 'the game', get, go, () => { if (game) render(); });
};
const { h, button, bar, card, tag, select, textarea, field, remove } = window.UI;
const shows = (key) => L.shows(current(), key);
const tags = (x) => [tag(x.unconfirmed, 'Unconfirmed', 'unconfirmed'), tag(x.mine, 'Mine', 'mine')];
// Glossary words are underlined wherever they are written.
const linkWords = (node) => window.Terms.link(node);
// No pop-ups: messages and editing are part of the page.
// kind: 'practice' for an Undo of something done in practice, which saving a result takes away.
const show = (nodes, kind = '') => {
  clearTimeout(say.timer);
  $('note').replaceChildren(...nodes);
  $('note').dataset.kind = kind;
  $('note').hidden = false;
};
// A message that waits for you stays until you answer it, and comes back after a short one.
const hold = (nodes) => { say.waiting = nodes; show(nodes); };
const unsay = () => {
  if (say.waiting) return show(say.waiting);
  clearTimeout(say.timer);
  $('note').hidden = true;
};
const answered = () => { say.waiting = null; unsay(); };
const say = (msg, undo) => {
  if (!msg) return;
  show([h('span', {}, msg), ...(undo ? [button('Undo', undo)] : [])]);
  say.timer = setTimeout(unsay, undo ? 10000 : 5000);
};
// Do it at once, and offer the way back, instead of asking first.
const undoable = (msg, act) => {
  const before = store.snapshot();
  if (act() === false) return;
  say(msg, () => {
    store.restore(before);
    showMatchup();
    unsay();
    render();
  });
};
const change = (fn) => { say(store.change(fn)); render(); };
const remember = () => store.setView(view);
