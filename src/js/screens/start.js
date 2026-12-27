// The game on screen, what belongs to it, and the helpers every screen uses.
// The screens are classic scripts that share one scope: index.html loads them in order.
const M = window.Model, I = window.Importer, L = window.Layout, Games = window.Games, Store = window.Store, Files = window.Files, Sync = window.Sync, Split = window.Split, R = window.Rules, Editor = window.Editor;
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
// The folder the games are kept in, or null. state: off (not read yet), on, or wrong (not the app's).
let folder = null, sync = null;
// Each game as it stands in that folder: { id, pack, data, screen, state, path }.
const disk = new Map();
let fileStore = null;
// The games you removed, and whether to offer the folder.
let removed = [], offering = true;
// Said once per start: characters an update left alone, and old files that couldn't be read.
const warnings = new Set();
// The Windows app, which needs no folder picking.
const hosted = window.__TAURI__ && window.__TAURI__.core;
// The app comes with no notes of anyone's. The tests hand it a matchup to work with.
const example = window.Sample || M.empty();
// Set while the browser's copy of a game is also in its files, so the files win.
const IN_FILES = 'matchup-in-files:', BEFORE = 'matchup-before-files:', ASIDE = 'matchup-set-aside:';
const note = (key, value) => { try { if (value === null) storage.removeItem(key); else storage.setItem(key, value); return true; } catch (e) { return false; } };
const stored = (key) => { try { return storage.getItem(key); } catch (e) { return null; } };
// Copies set aside under a key. Another is added beside them, never over one. False when it couldn't be kept.
const copies = (key) => {
  const held = stored(key);
  if (!held) return [];
  try { const { copies: list } = JSON.parse(held); return Array.isArray(list) ? list : [held]; } catch (e) { return [held]; }
};
const keepCopy = (key, text) => { const held = copies(key); return held.includes(text) || note(key, JSON.stringify({ copies: [...held, text] })); };
const ready_ = (d) => d.state === 'saved' || d.state === 'saving';
// The game's pack as it is now: what is stored points to its moves by ID.
const packOf = (id) => (disk.get(id) || {}).pack || (Games.preloaded(id) ? Games.built[id].moves : shelf.get(id));
// Data saved against older game data is brought up to date.
const upgrade = (id) => (d) => {
  const pack = (disk.get(id) || {}).pack || (Games.preloaded(id) ? Games.built[id].moves : loaded().find((p) => p.id === id));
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
  const d = disk.get(id), data = d && d.data || Store.create(storage, M.empty(), undefined, { id }).data;
  return (Games.changes(id, data.gameRules) || {}).name || Games.built[id].game.name;
}
// Everything that belongs to one game is set here, so nothing of one shows in another.
function enter(id) {
  // A game in the folder is the game. Otherwise one of yours is the copy the browser holds.
  const d = disk.get(id);
  const file = (d && d.pack) || (Games.preloaded(id) ? null : loaded().find((p) => p.id === id));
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
  // Before you write anything of your own, what the repo holds is shown. With the folder, only the files are.
  const repo = Games.preloaded(own) && Games.built[own];
  const kept = repo && repo.yours ? repo.data : M.empty();
  const sample = folder ? M.empty() : !first ? kept : repo.yours ? Split.withExample(kept, example) : example;
  store = Store.create(storage, sample, upgrade(own), { id: own, pack: Games.preloaded(own) ? undefined : game.file, moves: () => packOf(own),
    hold: () => held(), saved: () => changed(own) });
  // What the files hold is your data, a change still waiting to be written included.
  const now = disk.get(own);
  if (folder && now && now.data && now.state !== 'nocopy') store.use(now.data);
  // In the browser only: where there are files, they are yours as they stand.
  if (first && !window.Sample && !hosted && !folder && stored(IN_FILES + own) === null) {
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
const switchTo = (id) => { Store.choose(storage, id); screen = ''; ui = {}; leavePractice(); enter(id); };
const { h, button, bar, card, tag, select, textarea, field, remove } = window.UI;
const shows = (key) => L.shows(current(), key);
const tags = (x) => [tag(x.unconfirmed, 'Unconfirmed', 'unconfirmed'), tag(x.mine, 'Mine', 'mine')];
// Glossary words are underlined under Why, or everywhere if you ask.
const linkWords = (node) => (shows('all.links') ? [node] : node.querySelectorAll('.why')).forEach(window.Terms.link);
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
  if (held()) return say(held());
  const before = store.snapshot(), id = game.id, pack = disk.has(id) && disk.get(id).pack;
  if (act() === false) return;
  say(msg, () => {
    const d = disk.get(id);
    // A corrected value went into the game itself, so the game goes back as well.
    if (d && pack && d.pack !== pack && id === game.id) { d.pack = pack; readMoves(pack); }
    store.restore(before);
    showMatchup();
    unsay();
    render();
  });
};
const change = (fn) => { say(store.change(fn)); render(); };
const remember = () => store.setView(view);
