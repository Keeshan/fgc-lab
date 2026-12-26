// Pages. Reads and changes data only through the store.
(function () {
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
    TIP = game.tip || 'See it twice, react on the 3rd.';
    GROUPS = game.groups || M.GROUPS;
    window.Terms.use(game.terms);
    const first = game.id === Games.FIRST, own = game.id;
    // Before you write anything of your own, what the repo holds is shown. With the folder, only the files are.
    const repo = Games.preloaded(own) && Games.built[own];
    const kept = repo && repo.yours ? repo.data : M.empty();
    const sample = folder ? M.empty() : !first ? kept : repo.yours ? Split.withExample(kept, window.Sample) : window.Sample;
    store = Store.create(storage, sample, upgrade(own), { id: own, pack: Games.preloaded(own) ? undefined : game.file, moves: () => packOf(own),
      hold: () => held(), saved: () => changed(own) });
    // What the files hold is your data, a change still waiting to be written included.
    const now = disk.get(own);
    if (folder && now && now.data && now.state !== 'nocopy') store.use(now.data);
    // Saved copies from before the Heat Smash note had its command: link it to its frame data.
    if (first) for (const m of store.data.moves) if (m.by === 'Law' && m.name === 'Heat Smash' && !m.input) m.input = 'H.2+3';
    // Always start on the full list, not on the practice screen you left.
    const tab = view && view.tab;
    view = Object.assign({ tab: 'practice', group: '', who: '', sort: 'number', open: '' }, store.view(), { run: false }, tab ? { tab } : {});
    view.filters = view.filters || {};
    view.sections = view.sections || {};
    search.moves = search.practice = '';
    draft = draftPack = null;
    if (screen === 'edit') screen = '';
    // An Undo or a question left on screen belongs to the game being left.
    $('note').replaceChildren();
    $('note').hidden = true;
    showMatchup();
  }
  const switchTo = (id) => { Store.choose(storage, id); screen = ''; ui = {}; enter(id); };
  const { h, button, bar, card, tag, select, textarea, field, remove } = window.UI;
  const shows = (key) => L.shows(current(), key);
  const sampleTag = (x) => tag(x.sample && shows('all.sample'), 'Sample', 'sample');
  const tags = (x) => [tag(x.unconfirmed, 'Unconfirmed', 'unconfirmed'), tag(x.mine, 'Mine', 'mine'), sampleTag(x)];
  // Said once, so samples are labelled even with the tags off.
  const sampleLine = (items) => !shows('all.sample') && items.some((x) => x.sample)
    ? h('p', { class: 'dim small' }, 'Some starter notes are samples, not tested advice.') : null;
  // Glossary words are underlined under Why, or everywhere if you ask.
  const linkWords = (node) => (shows('all.links') ? [node] : node.querySelectorAll('.why')).forEach(window.Terms.link);
  // No pop-ups: messages and editing are part of the page.
  const say = (msg, undo) => {
    if (!msg) return;
    $('note').replaceChildren(h('span', {}, msg), ...(undo ? [button('Undo', undo)] : []));
    $('note').hidden = false;
    clearTimeout(say.timer);
    say.timer = setTimeout(() => { $('note').hidden = true; }, undo ? 10000 : 5000);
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
      $('note').hidden = true;
      render();
    });
  };
  const change = (fn) => { say(store.change(fn)); render(); };
  const remember = () => store.setView(view);

  // Each response, with the frames of the moves it names, and what hits them if they are knocked down.
  const answers = (m, full = shows('move.used')) => m.responses.map((r) => {
    const yours = framesOf(view.me), used = full ? S.refs(r.text + ' ' + r.alt, yours) : [];
    const down = used.some((u) => u.down) ? S.grounded(yours) : [];
    return h('div', {}, r.text, r.alt ? h('small', { class: 'dim' }, ' or ' + r.alt) : null,
      used.map((u) => h('div', { class: 'dim small' }, [`${u.input} ${u.name}`.trim(), u.level, u.startup, u.block && u.block + ' on block'].filter(Boolean).join(' · '))),
      down.length ? h('details', {}, h('summary', {}, 'They’re down: moves noted about grounded opponents'),
        down.map((g) => h('div', { class: 'small' }, `${g.input} ${g.name}: ${g.note}`))) : null);
  });
  // A move is picked from a move list, so it is written the way the game writes it. Each choice shows what tells
  // two apart: command (capitals count), name, level and on block. Rows are [command, name, level, , , on block].
  const describe = (r) => [r[0], r[1], r[2], r[5] && 'on block ' + r[5]].filter(Boolean).join(' · ');
  // pick(command, row) takes the choice. `first` is the choice for none. `other` allows a move the list
  // hasn't got, as a choice of its own. `find` is what to search for on opening.
  function movePick(label, rows, { value = '', first, other, find = '', pick = () => {}, keeps = true } = {}) {
    const known = () => M.byCommand(rows, (r) => r[0]).get(value);
    const shown = h('span', { class: 'chosen' }), list = h('div', { class: 'picklist' });
    const tell = () => { shown.textContent = !value ? first || '' : known() ? describe(known()) : `${value} (not in the list)`; };
    const choose = (v, r) => {
      if (keeps) { value = v; tell(); }
      el.open = false;
      pick(v, r);
      el.dispatchEvent(new Event('change', { bubbles: true }));
    };
    const fill = () => {
      const q = search.value.trim().toLowerCase();
      const found = rows.filter((r) => `${r[0]} ${r[1] || ''}`.toLowerCase().includes(q));
      const option = (text, v, r) => h('button', { type: 'button', class: 'pickrow', onclick: () => choose(v, r) }, text);
      list.replaceChildren(...[first && !q ? option(first, '') : null, ...found.slice(0, 100).map((r) => option(describe(r), r[0], r)),
        found.length > 100 ? h('p', { class: 'small dim' }, `${found.length - 100} more: search to narrow them down.`) : null,
        found.length ? null : h('p', { class: 'small dim' }, 'No move found.')].filter(Boolean));
    };
    const search = h('input', { type: 'search', 'aria-label': `Find: ${label}`, placeholder: 'Command or name', value: find,
      oninput: (e) => { e.stopPropagation(); fill(); }, onchange: (e) => e.stopPropagation() });
    const typed = h('input', { type: 'text', hidden: true, 'aria-label': `${label}, not in the list`, placeholder: 'Type the command',
      onchange: (e) => { e.stopPropagation(); const v = e.target.value.trim(); if (v) choose(v); } });
    const el = h('details', { class: 'movepick', 'aria-label': label, ontoggle: () => { if (el.open) fill(); } },
      h('summary', {}, h('b', {}, label), ' ', shown), search, list,
      other ? h('div', {}, button('Not in the list', () => { const v = search.value.trim(); if (v) return choose(v); typed.hidden = false; typed.focus(); }, { class: 'shorter' }), typed) : null);
    Object.defineProperty(el, 'value', { get: () => value, set: (v) => { value = v; tell(); } });
    tell();
    return el;
  }
  // Add a move to a response: yours, the common movement and defence, and what is noted about grounded opponents.
  function responsePick(label, add) {
    const yours = framesOf(view.me);
    const own = current().moves.filter((x) => x.by === view.me && x.input && !yours.some((r) => r[0] === x.input)).map((x) => [x.input, x.name]);
    const down = S.grounded(yours).map((g) => [g.input, `${g.name} (on a grounded opponent)`]);
    return movePick(label, [...S.COMMON.map((c) => [c]), ...yours, ...own, ...down], { pick: add, keeps: false });
  }
  // Advice at entry, never a refusal: your moves offered as a punish where the data says they can't be.
  function doubts(input, text) {
    const theirs = input && M.byCommand(framesOf(view.them), (r) => r[0]).get(input);
    const block = theirs ? C.values({ block: theirs[5] }).block : undefined;
    // What follows a duck, a sidestep or a whiff is not a punish on block.
    if (block === undefined || /duck|side ?step|\bSS[LR]?\b|whiff|\bif\b/i.test(text)) return [];
    const safe = !S.punishable({ level: theirs[2], block: theirs[5] });
    return S.refs(text, framesOf(view.me)).map((u) => {
      const startup = C.values({ startup: u.startup }).startup;
      return safe ? `${theirs[0]} is ${theirs[5]} on block: not punishable, so ${u.input} is not a guaranteed punish.`
        : startup > -block ? `${u.input} is i${startup}: too slow to punish ${block} on block.` : '';
    }).filter(Boolean);
  }
  const warn = (texts) => texts.map((t) => h('div', { class: 'small doubt', role: 'status' }, t));

  // ---- one row per move; tap it for the rest
  const frames = (m) => Object.entries(m.frames).map(([k, v]) => k + ' ' + v).join('  ·  ');
  const picked = (m) => current().focus.includes(m.id);
  // Startup and on block, for the practice screen you drill from.
  const first = (v) => (v || '').split(',')[0].trim();
  const quick = (m) => { const g = dataOf.get(m); return g ? [first(g.startup), first(g.block)].filter(Boolean).join(' · ') : m.frames.Punish || m.frames.Startup || ''; };
  const LABELS = [['level', 'Level'], ['damage', 'Damage'], ['startup', 'Startup'], ['block', 'Block'], ['hit', 'Hit'], ['counter', 'Counter']];
  const labelled = (key, label) => (game.labels || {})[key] || label;
  const steps = () => game.rules.mechanics.includes('sidestep');
  const list = (pairs) => {
    const all = pairs.filter(([, v]) => v);
    return all.length ? h('dl', {}, all.map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v)))) : null;
  };
  // The game's frame data with your corrections over it. Only what differs is kept.
  const gameRows = (c) => rows[c] || [];
  // The key your entry for a move is kept under: its command as the game writes it, capitals and all.
  const commandsOf = new WeakMap();
  const keyOf = (c, input) => {
    const all = gameRows(c);
    if (!commandsOf.has(all)) commandsOf.set(all, M.byCommand(all, (r) => r[0]));
    return commandsOf.get(all).key(input) ?? M.command(input);
  };
  const corrections = (c, input) => ((current().frames || {})[c] || {})[keyOf(c, input)] || {};
  // The entry for a move holds frame corrections and marks, and also your own notes on it.
  const EDITS = ['level', 'damage', 'startup', 'block', 'hit', 'counter', 'step', 'stepHit', 'intr', 'intrHit'];
  const corrected = (c, input) => Object.keys(corrections(c, input)).some((k) => EDITS.includes(k));
  const comboOf = (c, input) => corrections(c, input).combo || '';
  const starred = (c, input) => !!input && !!corrections(c, input).key;
  // What to hand suggest() for one of their moves.
  const mineAgainst = (m) => ({ pick: corrections(view.them, m.input)['punish_' + view.me], list: (rows.punishers || {})[view.me] });
  const framesOf = (c) => {
    const mine = (current().frames || {})[c];
    return mine ? gameRows(c).map((r) => {
      const own = mine[M.command(r[0])];
      if (!own) return r;
      const row = r.map((v, i) => (LABELS[i - 2] && own[LABELS[i - 2][0]]) ?? (i === 1 && own.title !== undefined ? own.title : v));
      // Your marks are written the way the data writes them, so advice, search and filters all see them.
      row[8] = [r[8], own.step && `* Yours: Whiffs vs ${SIDES[own.step][1]} from ${nth(own.stepHit - 1)} block`,
        own.intr && `* Yours: Interrupt with i${own.intr} from ${nth(own.intrHit)} block`].filter(Boolean).join('\n');
      return row;
    }) : gameRows(c);
  };
  const nth = (n) => n + (['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] || 'th');
  const keeping = (choices, value, text = String) => !value || choices.some(([v]) => v === value) ? choices : [...choices, [value, text(value)]];
  // Your move for a punish or a follow-up. theirs is the move it answers, checked for a punish.
  function yourPick(label, value, theirs) {
    const doubt = h('div', {});
    const check = (v) => doubt.replaceChildren(...warn(theirs && v ? doubts(theirs, v) : []));
    const box = movePick(label, framesOf(view.me), { value, first: 'App’s pick', pick: check });
    check(value);
    return { box, el: h('div', {}, box, doubt) };
  }
  const lines = (t) => t.split('\n').map((l) => l.trim()).filter(Boolean);
  const toResponses = (t) => lines(t).map((l) => { const [text, ...alt] = l.split(' | '); return { text, alt: alt.join(' | ') }; });
  const toFrames = (t) => Object.fromEntries(lines(t).map((l, i) => {
    const at = l.indexOf(':');
    return at > 0 ? [l.slice(0, at).trim(), l.slice(at + 1).trim()] : ['Note ' + (i + 1), l];
  }));
  // What you have written about a move, as it reads.
  function written(c, input) {
    const own = corrections(c, input);
    const line = (label, text) => text ? h('div', { class: 'said lines' }, `${label}: ${text}`) : null;
    return [line('Your note', own.mynote), line('Your combo', own.combo), line('Your advice', own.advice), line('Your punish pick', own['punish_' + view.me])];
  }
  // Your entries across a character's moves: [move as written, entry].
  function entries(c) {
    const names = M.byCommand(framesOf(c), (r) => r[0]);
    return Object.entries((current().frames || {})[c] || {}).map(([key, entry]) => [(names.get(key) || [key])[0], entry, (names.get(key) || [])[1] || '']);
  }
  const tipRow = (command, ...text) => h('div', { class: 'tip' }, h('b', {}, command), text.map((t) => h('span', { class: 'lines' }, t)));
  // Tips against an opponent, their starred moves, and your advice move by move.
  function beating(them) {
    const tips = current().notes.filter((n) => n.kind === 'tips' && n.them === them);
    const found = entries(them);
    const keys = found.filter(([, e]) => e.key), advised = found.filter(([, e]) => e.advice);
    return foldAs('top.beating', 'beating', `Beating ${them}`,
      tips.length ? h('h2', {}, 'Tips') : null,
      tips.map((n) => h('div', { class: 'tip' }, h('span', { class: 'lines' }, n.text))),
      keys.length ? [h('h2', {}, 'Their key moves'), keys.map(([input, , name]) => tipRow(input, name))] : null,
      advised.length ? [h('h2', {}, 'Move by move'), advised.map(([input, e]) => tipRow(input, e.advice))] : null);
  }
  // Your combos, shown once there are some.
  function combos(who) {
    const found = entries(who).filter(([, e]) => e.combo);
    return found.length ? foldAs('top.combos', 'combos', 'Combos', found.map(([input, e, name]) => tipRow(`${input} ${name}`.trim(), e.combo))) : null;
  }
  // Your punish picks, and Wavu's list for this character.
  function punishes(who) {
    const picks = Object.keys(current().frames || {}).flatMap((c) => entries(c).filter(([, e]) => e['punish_' + who]).map(([input, e]) => tipRow(`${c} ${input}`, e['punish_' + who])));
    const names = M.byCommand(framesOf(who), (r) => r[0]);
    const listed = (rows.punishers || {})[who] || [];
    const groups = [['standing', 'Standing'], ['crouching', 'Crouching'], ['backTurnedOpponent', 'Their back is turned'], ['groundedOpponent', 'They are on the ground']]
      .map(([when, title]) => [title, listed.filter((r) => r[0] === when)]).filter(([, found]) => found.length);
    if (!picks.length && !groups.length) return null;
    return foldAs('top.combos', 'punishers', 'Punishes',
      picks.length ? [h('h2', {}, 'Your picks'), picks] : null,
      groups.map(([title, found]) => [h('h2', {}, `${(rows.source || {}).name || 'Listed'}: ${title.toLowerCase()}`), found.map(([, frames, input]) => tipRow(`-${frames}`, `${input} ${names.get(M.command(input)) || ''}`.trim()))]));
  }
  const react = () => current().react || S.REACT;
  // How to practice: the reaction line, the guide note and your tip. Settings changes all three.
  function howTo() {
    const d = current();
    return [h('p', {}, `React from ${react()} frames. Lows from ${react() - 3} are borderline. Faster is a guess.`),
      d.guide ? h('p', { class: 'said lines' }, d.guide) : null, h('p', {}, d.tip || TIP)];
  }
  // Your advice rules, then those that came with the game.
  const adviceRules = () => {
    const own = current().rules || [];
    return [...own, ...(game.moves.advice || []).filter((r) => !own.some((x) => x.id === r.id))];
  };
  const yourOwnRule = (id) => (current().rules || []).some((r) => r.id === id);
  // Everything the app has to say about one of their moves: the game's advice with the rules you switched
  // off taken out, and what your own rules suggest.
  function advise(m) {
    const g = dataOf.get(m), yours = framesOf(view.me), book = game.rules.rulebook;
    const mine = R.apply(adviceRules(), { their: { ...g, input: m.input }, them: view.them, me: view.me, yours, react: react(), off: current().off });
    const same = (t) => t;
    const extras = R.extras(book, { their: { ...g, input: m.input }, them: view.them, me: view.me, yours, react: react(), off: current().off });
    if (!g) return { res: null, ways: [], used: new Set(), string: null, words: same, mine, extras };
    const off = R.offFor(book, game.rules.mechanics, current().off, view.me, view.them, m.input);
    const res = S.suggest(g, yours, { ...mineAgainst(m), off }, react());
    const ways = S.evade(g, yours, corrections(view.them, m.input)['after_' + view.me], (input) => comboOf(view.me, input));
    const string = S.followups(framesOf(view.them), m.input);
    if (book === 'tekken8') {
      const cut = R.tekken(off, g, res, ways, string);
      extras.forEach((r) => cut.used.add(r.id));
      return { ...cut, mine, extras };
    }
    return { res, ways, used: new Set([...(res.used || []), ...extras.map((r) => r.id)]), string, words: same, mine, extras };
  }
  // In Practice: only what explains a response, and ideas to try.
  function ideas(m) {
    const g = dataOf.get(m);
    if (!g) return null;
    const { res, string, words } = advise(m);
    const { hints, crushes, punishes, pick, listed, note } = res;
    const said = corrections(view.them, m.input).advice;
    const picks = (title, moves) => moves.length ? [h('div', { class: 'dim small' }, title),
      moves.map((p) => h('div', {}, h('code', { class: 'idea' }, `${p.input} ${p.name}`.trim()), h('span', { class: 'dim small' }, ' ' + p.why)))] : null;
    const block = (...kids) => kids.flat(Infinity).some(Boolean) ? h('div', { class: 'ideas' }, ...kids) : null;
    const parts = {
      timing: block(hints.map((t) => h('div', {}, t)),
        hints.some((t) => /^(React|Read) /.test(t)) ? h('div', { class: 'dim small' }, `React: ${react()}+ frames. Read: guess early.`) : null,
        string && string.ends.length > 1 ? h('div', {}, `After ${string.after} they can end with `,
          string.ends.map((e) => `${e.input} (${[e.level, e.block && e.block + ' on block'].filter(Boolean).join(', ')})`).join(' or '),
          string.duck ? h('span', {}, string.duck) : null) : null),
      players: block(said ? h('div', { class: 'said lines' }, 'Your advice: ' + said) : null, picks('Your punish pick', pick ? [pick] : []),
        picks(`${(rows.source || {}).name || 'Listed'} punishes with`, listed.map((p) => ({ ...p, why: `for -${res.minus} on block` })))),
      ideas: block(note ? h('div', { class: 'dim' }, note) : null, picks('Punish', punishes), crushes.map((c) => picks(c.label, c.moves))),
      used: shows('move.used') ? null : block(m.responses.length ? answers(m, true) : null),
    };
    const rest = Object.entries(parts).filter(([k, el]) => el && !shows('move.' + k)).map(([, el]) => el);
    const why = rest.length ? fold('why', 'Why, and more ideas', ...rest) : null;
    if (why) why.className = 'why';
    const todo = words(S.doThis(g, res));
    return [todo ? h('p', { class: 'do' }, 'To try: ' + todo) : null,
      Object.entries(parts).filter(([k]) => shows('move.' + k)).map(([, el]) => el), why];
  }
  // ---- the practice row: their move on the left, your answer on the right
  const chips = (level) => (level || '').split(',').map((l) => l.trim()).filter(Boolean)
    .map((l) => h('span', { class: 'level' + (/^l|[^t]l$/.test(l) ? ' low' : '') }, l));
  // Their frames: on block unless you ask for more. The number turns red when you can punish it.
  function theirFrames(m) {
    const g = dataOf.get(m);
    if (!g) return h('span', { class: 'frames' }, m.frames.Punish || m.frames.Startup || '');
    const value = (label, v, cls) => v ? h('span', {}, label ? label + ' ' : '', h('b', { class: cls }, v)) : null;
    return h('span', { class: 'frames' },
      shows('row.startup') ? value('', (g.startup || '').split(/[\s,]/)[0]) : null,
      shows('row.frames') ? value('OB', (g.block || '').split(',').pop().trim(), S.punishable(g) ? 'punish' : '') : null,
      shows('row.hit') ? value('OH', first(g.hit)) : null,
      // Your corrections are never passed off as the game's data.
      corrected(view.them, m.input) ? h('span', { class: 'dim small' }, ' edited') : null);
  }
  // Your moves by command, so a move named anywhere on your side opens where it is.
  const mineByCommand = () => M.byCommand(framesOf(view.me), (r) => r[0]);
  function peek(known, input, ...label) {
    const r = known.get(input);
    if (!r) return [h('span', {}, label)];
    const [, name, level, damage, startup, block, hit, counter] = r;
    const box = h('div', { class: 'peek', hidden: true });
    // Filled when first opened: most are never looked at.
    const fill = () => box.append(h('b', {}, name), h('div', {}, chips(level)),
      h('div', { class: 'frames' }, [(startup || '').split(/[\s,]/)[0], block && 'OB ' + block, hit && 'OH ' + hit, counter && 'CH ' + counter, damage && 'Dmg ' + S.damage(damage)].filter(Boolean).join(' · ')));
    const link = button(label, () => {
      if (!box.firstChild) fill();
      box.hidden = !box.hidden;
      link.setAttribute('aria-expanded', String(!box.hidden));
    }, { class: 'link', 'aria-expanded': 'false' });
    return [link, box];
  }
  // Text with the commands in it turned into links.
  function linked(known, text) {
    const boxes = [];
    const words = text.split(/(\s+)/).map((w) => {
      const bare = w.replace(/^\(+|[,.;:?)]+$/g, '');
      if (!bare || !known.has(bare)) return w;
      const [link, box] = peek(known, bare, bare);
      boxes.push(box);
      return [w.slice(0, w.indexOf(bare)), link, w.slice(w.indexOf(bare) + bare.length)];
    });
    return [h('div', {}, words), boxes];
  }
  const myMove = (known, p) => peek(known, p.input, h('b', {}, p.name || p.input), h('code', {}, p.input));
  // Homing and tracking are facts about their move, not something you can do.
  const fact = ([what]) => /^(Homing|Tracks)/.test(what);
  // A rule's suggestion: its moves, or its line of text, and which rule it is.
  const ruleTitle = (r) => `${yourOwnRule(r.id) ? 'Your rule' : 'Rule'}: ${r.name}`;
  const ruleWay = (known, r, reason) => h('div', { class: 'way' }, r.text ? h('b', {}, r.text) : r.items.map((x) => h('div', {}, x.name ? h('span', {}, x.name + ' ') : null, peek(known, x.input, h('code', {}, x.input)))),
    h('div', { class: 'small dim' }, ruleTitle(r) + (reason && r.because !== r.name ? `. ${r.because}` : '')));
  // Which rules spoke about this move, each with a way to switch it off here, and those already off.
  function ruleList(m, used, mine) {
    const book = R.listed(game.rules.rulebook, game.rules.mechanics), off = current().off || [];
    const here = [...mine.map((r) => [r.id, r.name]), ...book.filter((r) => used.has(r.id)).map((r) => [r.id, r.name])];
    const set = (key, on) => () => { draft.off = (draft.off || []).filter((k) => k !== key).concat(on ? [] : [key]); render(); };
    const gone = [...book, ...adviceRules()].filter((r) => m.input && off.includes(R.offKey.move(r.id, view.them, m.input)));
    const rowOf = (name, label, act) => h('div', { class: 'row ruleline' }, h('span', { class: 'small' }, name), button(label, act, { class: 'ruletoggle end', 'aria-label': `${label}: ${name}` }));
    const lines = [...here.filter(([id]) => !off.includes(id)).map(([id, name]) => m.input ? rowOf(name, 'Off for this move', set(R.offKey.move(id, view.them, m.input), false)) : null),
      ...gone.map((r) => rowOf(`${r.name} (off here)`, 'Turn on', set(R.offKey.move(r.id, view.them, m.input), true)))].filter(Boolean);
    return lines.length ? h('div', { class: 'tier rules' }, h('div', { class: 'why-pick' }, h('b', {}, 'Rules used here')), lines) : null;
  }
  function alternatives(known, m, advice, best, why, leading) {
    const res = advice.res || { pick: null, punishes: [], listed: [], throws: [] }, all = advice.ways;
    const rulesHere = null;
    // Your rules not already shown as the answer, in their group.
    const by = (kind) => [...advice.mine.filter((r) => r !== leading), ...advice.extras].filter((r) => r.group === kind).map((r) => ruleWay(known, r, true));
    // Only what you can do: an interrupt with no move of yours quick enough is left out.
    const ways = all.filter((w) => !fact(w) && !(w[0].startsWith('Interrupt') && !w[2]));
    const seen = new Set([best && M.command(best.input)]);
    const after = [res.pick, ...res.punishes, ...res.listed].filter(Boolean).filter((p) => !seen.has(M.command(p.input)) && seen.add(M.command(p.input))).slice(0, 3);
    const dmg = (input) => { const r = known.get(input); return r && S.damage(r[3]) ? S.damage(r[3]) + ' dmg' : ''; };
    // Grouped the way a coach would put it: what is safe, what pays more, what is a gamble.
    const way = ([what, why, then, launcher, route]) => h('div', { class: 'way' }, h('b', {}, what),
      then ? [', ', peek(known, then, h('code', {}, /^ws/i.test(then) ? then.toUpperCase() : then)), launcher && !route ? ' launches' : null] : null,
      route ? h('div', { class: 'small dim lines' }, `Your combo: ${route}`) : null,
      why ? h('div', { class: 'small dim' }, why) : null);
    const group = (kind, title, advice, items) => items.length
      ? h('div', { class: 'tier ' + kind }, h('div', { class: 'why-pick' }, h('b', {}, title), h('small', {}, advice)), items) : null;
    const punish = (p) => h('div', { class: 'way' }, peek(known, p.input, h('code', {}, p.input)), ' ', (known.get(p.input) || [])[1] || p.name,
      h('div', { class: 'small dim' }, dmg(p.input)),
      comboOf(view.me, p.input) ? h('div', { class: 'small dim lines' }, `Your combo: ${comboOf(view.me, p.input)}`) : null);
    // A rulebook's own suggestions, each with its reason: the move's name with its notation beside it.
    if (res.groups) {
      const item = (x) => h('div', { class: 'way' }, x.name ? h('span', {}, x.name + ' ') : null, peek(known, x.input, h('code', {}, x.input)),
        h('div', { class: 'small dim' }, [dmg(x.input), x.why].filter(Boolean).join(' · ')),
        comboOf(view.me, x.input) ? h('div', { class: 'small dim lines' }, `Your combo: ${comboOf(view.me, x.input)}`) : null);
      const more = { ...res.groups, safe: res.groups.safe.filter((x) => !best || M.command(x.input) !== M.command(best.input)) };
      return why || rulesHere || advice.mine.length || advice.extras.length || Object.values(more).some((x) => x.length) ? h('details', { class: 'alternatives' }, h('summary', {}, 'More'),
        group('safe', 'Safe', 'Block first, then punish', [...by('safe'), ...more.safe.map(item)]),
        group('reward', 'Bigger reward', 'Needs timing or gauge', [...by('reward'), ...more.reward.map(item)]),
        group('gamble', 'Gamble', 'They can get out of it or catch you', [...by('gamble'), ...more.gamble.map(item)]), rulesHere) : null;
    }
    const gamble = ([what]) => what.startsWith('Interrupt');
    const grab = (t) => h('div', { class: 'way' }, peek(known, t.input, h('code', {}, t.input)), ' ', t.name,
      h('div', { class: 'small dim' }, `Throw, i${t.frames}, ${t.damage} dmg`), h('div', { class: 'small dim' }, t.note),
      t.risk ? h('div', { class: 'small dim' }, t.risk) : null);
    return after.length || ways.length || res.throws.length || why || rulesHere || advice.mine.length || advice.extras.length ? h('details', { class: 'alternatives' }, h('summary', {}, 'More'),
      group('safe', 'Safe', 'Block first, then punish', [...by('safe'), ...after.map(punish)]),
      group('reward', 'Bigger reward', 'Needs timing', [...by('reward'), ...ways.filter((w) => !gamble(w)).map(way)]),
      group('gamble', 'Gamble', 'They can get out of it or catch you', [...by('gamble'), ...ways.filter(gamble).map(way), ...res.throws.map(grab)]), rulesHere) : null;
  }
  // Your response if you wrote one; then your punish pick, then your rules, then the best punish the data gives.
  function yourSide(m, known) {
    const g = dataOf.get(m), advice = advise(m), { res, words } = advice;
    const best = res && (res.pick || res.punishes[0] || res.listed[0]);
    const [only, ...others] = m.responses;
    const own = only && !(best && !others.length && !only.alt && M.command(only.text) === M.command(best.input));
    const rule = !own && !(res && res.pick) ? advice.mine[0] : null;
    const said = own ? linked(known, m.responses.map((r) => r.text).join(', ')) : null;
    const dmg = best && known.get(M.command(best.input));
    // Shown with the answer once More is open, so it is clear which move the reason is for.
    const reason = !own && !rule && res && S.reason(g, res);
    const why = own ? { label: 'Your answer' } : rule ? { label: ruleTitle(rule), text: rule.because }
      : reason && (words(reason.text) || !reason.text) ? { label: reason.label, text: words(reason.text) } : null;
    const reply = own ? h('div', { class: 'reply' }, said)
      : rule ? h('div', { class: 'reply app' }, rule.text ? h('b', {}, rule.text) : rule.items.map((x) => myMove(known, x)))
      : best ? h('div', { class: 'reply app' }, myMove(known, best),
        dmg && S.damage(dmg[3]) ? h('div', { class: 'dim small' }, S.damage(dmg[3]) + ' dmg') : null)
      : h('div', { class: 'reply app' }, g ? words((res && res.first) ?? S.stop(g.level)) : '');
    const combo = !own && !rule && best && comboOf(view.me, best.input);
    return h('div', { class: 'yours' },
      why ? h('div', { class: 'chosen' }, h('b', { class: 'chosen-label' }, why.label), reply,
        why.text ? h('div', { class: 'chosen-why small dim' }, why.text) : null) : reply,
      // Said without opening More, so advice from a rule always names it.
      rule ? h('div', { class: 'small dim from-rule' }, ruleTitle(rule)) : null,
      combo ? h('div', { class: 'small dim lines' }, `Your combo: ${combo}`) : null,
      tag(m.unconfirmed, 'Unconfirmed', 'unconfirmed'),
      alternatives(known, m, advice, own || rule ? null : best, why && (why.text || why.label), rule));
  }
  const tickBox = (m) => h('input', { type: 'checkbox', checked: picked(m), 'aria-label': 'Practice ' + (m.name || m.input),
    onchange: () => { let refused; change((d) => { refused = M.toggleFocus(d, m); }); say(refused); } });
  const toggleOpen = (m) => () => { view.open = view.open === m.id ? '' : m.id; render(); };
  // What to call a string cut short, which the game data leaves unnamed.
  const cutName = new WeakMap(), cutsOf = new WeakMap();
  const hitsIn = (input) => input.split(/(?=[,>])/).filter((p) => /\d/.test(p)).length;
  // They can stop a string early, so each shorter one is listed under it, as a move of its own.
  function together(found) {
    // One hit alone, such as df+1, is a move in its own right and stays where it is.
    const spare = new Map(found.filter((m) => !m.name && hitsIn(m.input) > 1).map((m) => [M.command(m.input), m]));
    const under = new Map();
    for (const m of found.filter((x) => x.name)) {
      const cuts = S.stops(m.input).reverse().map((short) => spare.get(M.command(short))).filter(Boolean);
      for (const c of cuts) cutName.set(c, `First ${hitsIn(c.input)} hits`);
      under.set(m, cuts);
    }
    const moved = new Set([...under.values()].flat()), ticked = new Set();
    // Folded under their string until asked for, or until you tick one or search. Two strings can share one.
    return found.filter((m) => !moved.has(m)).flatMap((m) => {
      const cuts = under.get(m) || [], open = !!(view.cuts || {})[m.id];
      cutsOf.set(m, { count: cuts.length, open });
      return [m, ...cuts.filter((c) => open || search.practice || (picked(c) && !ticked.has(c) && ticked.add(c)))];
    });
  }
  const num = (m) => m.number ? h('span', { class: 'number' }, m.number + '. ') : null;
  function duel(m, tick, known) {
    const open = view.open === m.id, g = dataOf.get(m) || {};
    const cuts = cutsOf.get(m);
    const more = cuts && cuts.count ? button(`${cuts.open ? '▾ Hide' : '▸ Show'} ${cuts.count} shorter`, () => {
      view.cuts = { ...view.cuts, [m.id]: !cuts.open };
      redraw();
    }, { class: 'shorter', 'aria-expanded': String(cuts.open) }) : null;
    return h('div', { class: 'move duel' + (cutName.has(m) ? ' cut' : '') },
      h('div', { class: 'duo' },
        tick ? tickBox(m) : h('span', { class: 'tick' }),
        h('button', { type: 'button', class: 'what theirs', 'aria-expanded': String(open), onclick: toggleOpen(m) },
          h('span', { class: 'name' }, num(m), cutName.has(m) ? '↳ ' + cutName.get(m) : m.name || '—', h('span', { class: 'chevron' }, open ? ' ▾' : ' ›'), starred(view.them, m.input) ? h('span', { class: 'key', title: 'Key move' }, ' ★') : null, sampleTag(m)),
          h('span', { class: 'command' }, h('span', { class: 'input' }, m.input || '—'), chips(g.level)),
          theirFrames(m),
          dataOf.get(m) ? S.evade(dataOf.get(m), framesOf(view.me)).filter(fact).map(([what]) => h('span', { class: 'fact' }, what)) : null),
        yourSide(m, known)),
      more,
      open ? h('div', { class: 'more' },
        h('div', {}, m.mine && tag(true, 'Mine', 'mine')),
        list([...LABELS.map(([k, label]) => [label, g[k]]), ...Object.entries(m.frames)]),
        h('div', { class: 'answer' }, answers(m)), ideas(m), written(view.them, m.input),
        extras(g).length || g.notes ? h('details', { class: 'alldata' }, h('summary', {}, 'All move data'),
          list([['Recovery', [g.recovery, g.state].filter(Boolean).join(' ')], ['Goes into', g.into], ...extras(g)]),
          g.notes ? h('div', { class: 'dim small lines' }, g.notes.replace(/^\* /gm, '• ')) : null) : null,
        m.notes ? h('div', { class: 'dim' }, m.notes) : null) : null);
  }
  function row(m, { answer, tick, known } = {}) {
    return answer ? duel(m, tick, known) : moveCard(m);
  }
  // Whatever else the wiki records about a move, where it says something.
  const TEKKEN_EXTRAS = [['total', 'Total frames'], ['reach', 'Reach'], ['left', 'Tracking left'], ['right', 'Tracking right'],
    ['crush', 'Crush'], ['alias', 'Also called'], ['alt', 'Also written'], ['num', 'Move list number']];
  const extras = (g) => {
    const known = game.extras || TEKKEN_EXTRAS;
    return [...known, ...(game.fields || []).filter((f) => !known.some(([k]) => k === f)).map((f) => [f, f])].map(([key, label]) => [label, g[key]]).filter(([, v]) => v);
  };
  // ---- Moves: one move, with its five numbers in the same columns as every other
  const COLUMNS = [['startup', 'Startup'], ['block', 'On block'], ['hit', 'On hit'], ['counter', 'Counter'], ['damage', 'Damage']];
  const shown = (g) => ({ startup: String(g.startup || '').split(/[\s,]/)[0], block: String(g.block || '').split(',').pop().trim().split(/[ (]/)[0],
    hit: String(g.hit || '').split(',').pop().trim().split(/[ (]/)[0], counter: String(g.counter || '').split(',').pop().trim().split(/[ (]/)[0], damage: S.damage(g.damage) || '' });
  function moveCard(m) {
    const g = dataOf.get(m), open = view.open === m.id, by = m.by || view.them;
    const band = !g ? '' : S.punishable(g) ? ' bad' : C.values(g).block > 0 ? ' good' : '';
    const five = g && shown(g);
    return h('div', { class: 'move full' + band },
      h('button', { type: 'button', class: 'what', 'aria-expanded': String(open), onclick: toggleOpen(m) },
        h('span', { class: 'title' }, num(m), h('b', { class: 'name' }, m.name || m.input || '—'), starred(by, m.input) ? h('span', { class: 'key', title: 'Key move' }, '★') : null, tag(m.unconfirmed, 'Unconfirmed', 'unconfirmed'), sampleTag(m),
          g ? C.properties(g.tags).filter(([c]) => ['he', 'hs', 'hb', 'ra', 'hom', 'pc', 'armor', 'invuln'].includes(c)).map(([, label]) => h('em', {}, label)) : null),
        h('span', { class: 'command' }, h('code', { class: 'input' }, m.input || '—'), g ? chips(g.level) : null,
          g && corrected(by, m.input) ? h('span', { class: 'dim small' }, 'edited') : null),
        g ? h('span', { class: 'cols' }, COLUMNS.map(([k]) => h('span', { class: k }, five[k] || '–')))
          : h('span', { class: 'own dim small' }, frames(m))),
      open ? detail(m, g, by) : null);
  }
  // Everything known about a move.
  function detail(m, g, by) {
    const theirs = M.byCommand(opponent().filter((x) => !x.unconfirmed), (x) => x.input).get(m.input);
    const n = g ? C.values(g).block : undefined;
    const sentence = !g ? '' : [n === undefined ? '' : S.punishable(g) ? `You can punish it (${n}).` : n > 0 ? `It keeps the turn on block (+${n}).` : `Safe on block (${n}).`,
      g.into ? `Continues into ${g.into}.` : ''].filter(Boolean).join(' ');
    const tiles = g ? [['Startup', g.startup], ['On block', g.block], ['On hit', g.hit], [labelled('counter', 'Counter hit'), g.counter], ['Damage', g.damage],
      ['Recovery', [g.recovery, g.state].filter(Boolean).join(' ')], ['Hit level', g.level], ...(steps() ? [['Goes into', g.into]] : []), ...extras(g)] : [];
    return h('div', { class: 'more' },
      m.mine ? h('div', {}, tag(true, 'Mine', 'mine')) : null,
      sentence ? h('p', {}, sentence) : null,
      g ? h('div', { class: 'tiles' }, tiles.map(([k, v]) => h('div', {}, h('small', {}, k), h('b', {}, v || '–')))) : null,
      list(Object.entries(m.frames)),
      g && C.properties(g.tags).length ? h('p', { class: 'props' }, C.properties(g.tags).map(([, label]) => h('span', {}, label))) : null,
      g && g.notes ? h('div', { class: 'dim small lines' }, g.notes.replace(/^\* /gm, '• ')) : null,
      m.notes ? h('div', { class: 'dim' }, m.notes) : null,
      written(by, m.input),
      theirs ? h('div', { class: 'acts' },
        button(picked(theirs) ? '✓ In practice' : '+ Practise this', () => change((d) => { M.toggleFocus(d, theirs); }), { 'aria-pressed': String(picked(theirs)) })) : null);
  }

  // What a search looks in: the move, its frame data and everything behind the taps.
  const searched = (m) => [dataOf.get(m) ? C.words(m.input, dataOf.get(m)) : '', m.notes, ...Object.values(m.frames), ...m.responses.flatMap((r) => [r.text, r.alt])].join(' ');

  // The game's data for each move shown, and your notes over it.
  const dataOf = new WeakMap();
  const moveList = (by, mine, vs) => M.movelist(framesOf(by), mine, by, vs).map(([m, data]) => {
    if (data) dataOf.set(m, data);
    // A number you gave a game move shows, without making it one of your moves.
    if (data && !m.number) m.number = corrections(by, m.input).num || '';
    return m;
  });
  const opponent = () => moveList(view.them, M.matchup(current(), view.me, view.them), view.me);
  const picks = () => M.sortBy(opponent().filter((m) => !m.unconfirmed && picked(m)), (m) => m.number, 1);
  const movesOf = (c) => moveList(c, current().moves.filter((m) => m.by === c), '');
  const noted = (m) => current().moves.includes(m);
  const known = () => [...new Set([...Object.keys(rows), view.me, view.them, ...current().moves.flatMap((m) => [m.by, m.vs])])].filter(Boolean).sort();
  const chooser = (id, label, value, pick) => select({ id, 'aria-label': label }, known().map((c) => [c]), value,
    (c) => { view.open = ''; pick(c); });
  const redraw = () => { remember(); render(); };
  const fold = (key, title, ...kids) => foldAs('', key, title, ...kids);
  const foldAs = (open, key, title, ...kids) => h('details', { open: view[key] ?? shows(open), ontoggle: (e) => { view[key] = e.target.open; remember(); } }, h('summary', {}, title), ...kids);
  // The rows, and a search box that shows when asked for. Typing redraws only the rows, so the keyboard stays up.
  function searchList(key, label, moves, pick, opts, none) {
    const list = h('div', { class: 'list' });
    const fill = () => {
      const found = pick(M.search(moves, search[key], searched));
      list.replaceChildren(...(found.length ? found.map((m) => row(m, opts(m))) : [h('p', { class: 'dim' }, moves.length ? 'No move matches.' : none)]));
      linkWords(list);
    };
    fill();
    const box = h('input', { type: 'search', placeholder: label, 'aria-label': label, value: search[key], oninput: (e) => { search[key] = e.target.value; fill(); } });
    const shown = view.finding || !!search[key];
    const find = button('🔍', () => {
      view.finding = !shown;
      if (shown) search[key] = '';
      redraw();
      if (view.finding) document.querySelector('input[type="search"]').focus();
    }, { class: 'find', 'aria-label': 'Search', 'aria-pressed': String(shown) });
    if (key === 'practice') find.textContent = 'Search';
    return { find, box: shown ? h('div', { class: 'row' }, box) : null, list };
  }
  // A box to paste into, and the button that reads it.
  function paste(label, placeholder, action, read) {
    const box = textarea(label, '', { placeholder });
    return [box, bar(button(action, () => {
      if (!box.value.trim()) return;
      read(box.value);
      render();
    }))];
  }
  // Moves with no value go last.
  const sortedBy = (moves, value) => { const has = (m) => value(m) !== undefined && value(m) !== ''; return [...M.sortBy(moves.filter(has), value, 1), ...moves.filter((m) => !has(m))]; };

  // ---- Moves: one character's own moves, grouped by stance until you sort
  const SORTS = [['number', 'List order'], ['learn', 'Learn first'], ['name', 'Name'], ...COLUMNS, ['recovery', 'Recovery'],
    ['total', 'Total frames'], ['reach', 'Reach'], ['tracksLeft', 'Tracking left'], ['tracksRight', 'Tracking right']];
  // Most first for what you want more of; fewest first for the rest.
  const DOWN = ['hit', 'counter', 'damage', 'reach', 'tracksLeft', 'tracksRight'];
  function movesTab() {
    const who = view.who || view.them, moves = movesOf(who);
    const by = SORTS.some(([k]) => k === current().sort) ? current().sort : 'number';
    const setSort = (v) => { view.back = v === by ? !view.back : false; remember(); change((d) => { d.sort = v; }); };
    const value = (m) => {
      // List order is the order of the game’s list, as it comes.
      if (by === 'number') return undefined;
      if (by === 'name') return m.name || undefined;
      if (by === 'learn') return dataOf.get(m) ? S.learnRank(dataOf.get(m), m.input) : undefined;
      const v = C.values(dataOf.get(m))[by];
      return v === undefined ? undefined : DOWN.includes(by) ? -v : v;
    };
    const chosen = view.filters, active = C.FILTERS.filter(([k]) => chosen[k]).length;
    const list = h('div', { class: 'list' }), count = h('span', { class: 'dim small' });
    const fill = () => {
      const found = M.search(moves, search.moves, searched).filter((m) => C.passes(dataOf.get(m), chosen));
      // Reversing turns the moves with a value around; those without one stay last.
      let sorted = sortedBy(found, value);
      if (view.back) {
        const valued = sorted.filter((m) => value(m) !== undefined && value(m) !== '');
        sorted = [...valued.reverse(), ...sorted.slice(valued.length)];
      }
      count.textContent = `${found.length} of ${moves.length} moves`;
      const empty = [h('p', { class: 'dim' }, moves.length ? 'No move matches.' : `No ${who} moves yet. Add them under ••• then Edit.`)];
      // A sort is one long list; otherwise the list is in sections, as in the game.
      let out = sorted.map((m) => row(m, {}));
      if (by === 'number') {
        const groups = new Map();
        for (const m of sorted) {
          const name = C.section(m.input, dataOf.get(m));
          if (!groups.has(name)) groups.set(name, []);
          groups.get(name).push(m);
        }
        out = [...groups].sort((a, b) => C.order(a[0]) - C.order(b[0])).map(([name, inside]) => {
          const open = !!search.moves || !!active || (view.sections[name] ?? (name === C.STANDING || name === C.OWN || groups.size === 1));
          return h('section', {}, button(`${open ? '▾' : '▸'} ${name}`, () => { view.sections[name] = !open; remember(); fill(); }, { class: 'section', 'aria-expanded': String(open), 'data-count': String(inside.length) }),
            open ? inside.map((m) => row(m, {})) : null);
        });
      }
      list.replaceChildren(...(out.length ? out : empty));
      linkWords(list);
    };
    fill();
    const box = h('input', { type: 'search', placeholder: 'Search', 'aria-label': `Search ${who}’s moves`, value: search.moves, oninput: (e) => { search.moves = e.target.value; fill(); } });
    const toggle = button(active ? `Filter (${active})` : 'Filter', () => { view.filtering = !view.filtering; redraw(); }, { class: 'chip', 'aria-expanded': String(!!view.filtering) });
    const into = [...new Set(moves.map((m) => (dataOf.get(m) || {}).into).filter(Boolean))].sort().map((v) => [v, v]);
    const pickFilter = ([k, label, choices]) => h('label', {}, h('span', {}, label), select({ 'aria-label': label }, [['', 'Any'], ...(choices || into)], chosen[k] || '', (v) => { view.filters = { ...chosen, [k]: v }; redraw(); }));
    const panel = view.filtering ? h('div', { class: 'filters' },
      h('label', {}, h('span', {}, 'Sort by'), select({ 'aria-label': 'Sort by' }, SORTS.filter(([k]) => steps() || !k.startsWith('tracks')).map(([k, label]) => [k, labelled(k, label)]), by, setSort)),
      C.FILTERS.map(pickFilter),
      h('div', { class: 'row' }, count, button('Clear', () => { view.filters = {}; view.back = false; view.filtering = false; if (by !== 'number') setSort('number'); else redraw(); }, { class: 'end' }),
        button('Done', () => { view.filtering = false; redraw(); }, { class: 'primary' }))) : null;
    const headings = !view.filtering && moves.length ? h('div', { class: 'headings cols' }, COLUMNS.map(([k, label]) => button(
      labelled(k, label) + (by === k ? (!view.back === !DOWN.includes(k) ? ' ▲' : ' ▼') : ''), () => setSort(k), { class: k, 'aria-pressed': String(by === k) }))) : null;
    return {
      controls: [h('div', { class: 'row finding' }, chooser('who', 'Character', who, (c) => { view.who = c; view.filters = {}; redraw(); }), box, toggle), panel, headings],
      body: [
        by === 'learn' && h('p', { class: 'dim' }, 'Quick safe pokes first, then other safe moves, then punishers and launchers, then the rest.'),
        list,
        punishes(who),
        combos(who),
        fold('movemore', 'More', window.Terms.panel()),
        sampleLine(moves)],
    };
  }

  // ---- Practice: pick a matchup, tick moves, look at just those
  function practiceTab() {
    const { me, them } = view, data = current(), moves = opponent(), chosen = picks();
    const count = `${chosen.length} ${chosen.length === 1 ? 'move' : 'moves'}`;
    const side = (key, label, caption) => h('div', { class: 'side ' + key }, h('small', {}, caption), chooser(key, label, view[key], (c) => {
      view[key] = c;
      change((d) => { d.me = view.me; d.them = view.them; });
    }));
    const matchupRow = h('div', { class: 'duo names' }, h('span', { class: 'tick' }), side('them', 'Opponent', 'Opponent'), side('me', 'Your character', 'You'));
    const mySets = (data.sets || []).filter((s) => s.me === me && s.them === them);
    const setName = h('input', { placeholder: 'Name this practice set', 'aria-label': 'Set name' });
    const sets = mySets.length ? bar(h('b', {}, 'Sets'), mySets.map((s) =>
      button(s.name, () => { view.run = true; change((d) => M.useSet(d, s, moves.map((m) => m.id))); window.scrollTo(0, 0); }))) : null;
    if (view.run && chosen.length) {
      return {
        controls: [matchupRow, h('h1', {}, `Practicing against ${them}`)],
        body: [bar(h('b', {}, count), button('Change', () => { view.run = false; redraw(); })),
          chosen.map((m) => card('drill', h('div', {}, h('span', { class: 'number' }, m.number), ' ', m.name, tags(m)), h('div', { class: 'input' }, m.input),
            h('div', { class: 'answer' }, answers(m)), h('div', { class: 'frames' }, quick(m)))),
          bar(setName, button('Save set', () => {
            const name = setName.value.trim();
            if (!name) return say('Give the set a name.');
            undoable('Set saved.', () => change((d) => M.saveSet(d, name, me, them, chosen.map((m) => m.id))));
          })),
          h('h2', {}, 'How to practice'), howTo()],
      };
    }
    view.run = false;
    const made = data.groups.filter((g) => g.me === me && g.them === them).map((g) => g.name);
    const used = [...new Set([...GROUPS, ...moves.map((m) => m.group)])].filter((g) => g && moves.some((m) => m.group === g));
    const groups = [...new Set([...used, ...made])];
    const keys = moves.some((m) => starred(them, m.input));
    if (view.group !== '*' && !(view.group === '!' && keys) && !groups.includes(view.group)) view.group = '';
    const filter = select({ 'aria-label': 'Show' }, [['', 'All'], ...(keys ? [['!', 'Key moves']] : []), ['*', 'My notes'], ...groups.map((g) => [g])], view.group, (g) => { view.group = g; redraw(); });
    const punishes = (m) => !!dataOf.get(m) && S.punishable(dataOf.get(m));
    const narrowed = (found) => sortedBy(found, (m) => m.number).filter((m) => !view.group || (view.group === '*' ? noted(m) : view.group === '!' ? starred(them, m.input) : m.group === view.group))
      .filter((m) => !view.punish || punishes(m));
    // Your key moves first; the rest as before.
    const ordered = (found) => {
      if (!view.keyFirst) return together(narrowed(found));
      return together(narrowed(found).sort((a, b) => starred(them, b.input) - starred(them, a.input)));
    };
    const known = mineByCommand();
    const { find, box, list } = searchList('practice', 'Search moves or responses', moves,
      ordered,
      (m) => ({ answer: true, tick: !m.unconfirmed, known }), `No ${them} moves for ${me} yet. Add them under ••• then Edit.`);
    const notes = (kind, title) => {
      const mine = data.notes.filter((n) => n.kind === kind && n.me === me && n.them === them);
      return [mine.length ? h('h2', {}, title) : null, mine.map((n) => card('', n.text, tags(n)))];
    };
    const unread = data.unplaced.map((u) => card('', h('div', {}, u.text), h('div', { class: 'dim' }, u.why)));
    const filtered = shows('top.filter');
    const chip = (label, key) => button(label, () => { view[key] = !view[key]; redraw(); }, { class: 'chip', 'aria-pressed': String(!!view[key]) });
    const tools = h('div', { class: 'row tools' }, chip('Punishable', 'punish'), keys ? chip('Key first', 'keyFirst') : null, filtered ? filter : null, find);
    // The box over the tickboxes: ticks every move on the list, or clears them if any are ticked.
    const listed = () => ordered(M.search(moves, search.practice, searched)).filter((m) => !m.unconfirmed);
    const ticked = listed().filter(picked).length;
    const all = h('input', { type: 'checkbox', class: 'all', 'aria-label': 'Select all', onchange: () => {
      const ids = listed().map((m) => m.id), any = listed().some(picked);
      undoable(any ? 'Ticks cleared.' : 'All ticked.', () => change((d) => { d.focus = d.focus.filter((id) => !ids.includes(id)).concat(any ? [] : [...new Set(ids)]); }));
    } });
    all.checked = !!ticked && ticked === listed().length;
    all.indeterminate = !!ticked && !all.checked;
    const writing = () => [fold('notes', 'Notes', notes('glossary', 'Glossary'), notes('rules', 'Matchup rules'), notes('lessons', 'Lessons learned')),
      unread.length ? fold('adding', `Unread lines (${unread.length})`, unread) : null];
    // Just above their moves, in line with the ticks under it.
    const allRow = moves.length ? h('label', { class: 'duo selectall' }, all, h('span', { class: 'dim small' }, 'Select all')) : null;
    return {
      controls: [tools, box, matchupRow, allRow],
      body: [sets,
        chosen.length > 3 ? h('p', { class: 'dim' }, 'Three at a time works best.') : null,
        list,
        chosen.length ? h('div', { class: 'go' }, button('Practice ' + count, () => { view.run = true; redraw(); window.scrollTo(0, 0); }, { class: 'primary' })) : null,
        foldAs('top.howto', 'howto', 'How to practice', howTo()),
        beating(them),
        writing(),
        fold('more', 'More', filtered ? null : h('div', { class: 'row' }, filter), window.Terms.panel()),
        sampleLine([...moves, ...data.notes])],
    };
  }

  // ---- Edit: one editor for everything, kept until Done
  const EDIT_TABS = [['moves', 'Moves'], ['matchup', 'Matchup'], ['characters', 'Characters'], ['rules', 'Rules']];
  // The game's pack as it is kept now, or null where the game can't be changed here.
  const packNow = () => (disk.get(game.id) || {}).pack || (Games.preloaded(game.id) ? null : shelf.get(game.id) || null);
  const edited = () => !!draft && JSON.stringify([draftPack, draft]) !== opened;
  function startEditing(tab) {
    menu(false);
    if (draft) return;
    if (store.locked || held()) return say(store.problem || held());
    const pack = packNow();
    draft = M.clone(store.data);
    draftPack = pack && M.clone(pack);
    opened = JSON.stringify([draftPack, draft]);
    const inMoves = view.tab === 'moves';
    screen = 'edit';
    ui = { tab: tab || (inMoves ? 'moves' : 'matchup'), char: (inMoves && view.who) || view.them, open: '', find: '' };
    view.run = false;
    render();
    window.scrollTo(0, 0);
  }
  function stopEditing() {
    draft = draftPack = null;
    screen = '';
    ui = {};
    reenter();
  }
  // Puts a pack where the game is kept. store.change() then writes it to the files with your data.
  async function setPack(pack) {
    if (!Games.preloaded(pack.id)) await shelf.put(pack);
    const d = disk.get(pack.id);
    if (d) d.pack = pack;
  }
  // The ready-made advice your rule changes would stop.
  const stopped = (data) => {
    if (!Games.preloaded(game.id)) return [];
    const book = game.rules.rulebook, now = R.listed(book, { ...Games.original(game.id), ...Games.changes(game.id, data.gameRules) }.mechanics);
    return R.listed(book, Games.original(game.id).mechanics).filter((r) => !now.some((x) => x.id === r.id)).map((r) => r.name);
  };
  async function finishEditing(sure) {
    if (!edited()) return stopEditing();
    // What you typed stays on screen until it can be kept.
    if (held()) return say(held());
    const lost = stopped(draft).filter((name) => !stopped(store.data).includes(name));
    if (lost.length && !sure) return ask(`This stops advice: ${lost.join(', ')}. Save anyway?`, [['Save anyway', () => finishEditing(true)], ['Keep editing', () => {}]]);
    const [packWas] = JSON.parse(opened);
    if (draftPack) {
      // Lines left empty are dropped.
      for (const c of draftPack.characters) c.moves = c.moves.filter((m) => m.input || m.name);
      for (const c of draftPack.characters) for (const m of c.moves) if (!m.input) return say(`Give ${c.name}’s move “${m.name}” a command.`);
      if (draftPack.rules && draftPack.rules.levels) draftPack.rules.levels = draftPack.rules.levels.filter(([name]) => name.trim());
    }
    const packChanged = !!draftPack && JSON.stringify(draftPack) !== JSON.stringify(packWas);
    if (packChanged) {
      if (JSON.stringify(packNow()) !== JSON.stringify(packWas)) return say('The game changed since you opened Edit, so nothing was saved. Press Cancel and open Edit again.');
      const problem = window.Pack.check(draftPack) || (JSON.stringify(draftPack).length > Games.MAX_PACK ? 'That makes the game too large to keep.' : '');
      if (problem) return say(problem);
    }
    // Lines left empty are dropped, and a doubtful move is never practiced.
    draft.moves.filter((m) => !m.input && !m.name).forEach((m) => M.removeMove(draft, m.id));
    draft.notes = draft.notes.filter((n) => n.text);
    draft.focus = draft.focus.filter((id) => !draft.moves.some((m) => m.id === id && m.unconfirmed));
    const next = draft, nextPack = draftPack, before = store.snapshot(), beforePack = packNow();
    if (packChanged) try { await setPack(nextPack); } catch (e) { return say(refusedPack()); }
    draft = draftPack = null;
    screen = '';
    ui = {};
    const refused = store.change((d) => {
      for (const key of Object.keys(d)) if (!(key in next)) delete d[key];
      Object.assign(d, next);
    });
    reenter();
    if (refused) return say(refused);
    say('Saved.', async () => {
      // A corrected value went into the game itself, so the game goes back as well.
      if (beforePack) try { await setPack(beforePack); } catch (e) { return say(refusedPack()); }
      store.restore(before);
      $('note').hidden = true;
      reenter();
    });
  }
  // A change to the pack being edited. also(data) carries your notes along.
  function editPack(fn, message, also) {
    const next = M.clone(draftPack);
    fn(next);
    const problem = window.Pack.check(next);
    if (problem) return say(problem);
    draftPack = next;
    if (also) also(draft);
    readMoves(draftPack);
    render();
    say(message);
  }

  // ---- the pieces of the editor
  // A fold that stays as you left it when the screen is drawn again. The click is kept at once: the toggle
  // event comes later, and a change made in between would draw the fold shut.
  const holdFold = (key, title, kids, initially = false, cls) => {
    const el = h('details', { class: cls, open: ui[key] ?? initially },
      h('summary', { onclick: () => { ui[key] = !el.open; } }, title), ...kids);
    return el;
  };
  const labelled_ = (label, el, cls) => h('label', { class: cls }, h('span', {}, label), el);
  const input = (label, value, set, props) => {
    const el = h('input', { type: 'text', 'aria-label': label, autocapitalize: 'off', spellcheck: 'false', ...props });
    el.value = value ?? '';
    el.addEventListener('input', () => set(el.value));
    return labelled_(label, el);
  };
  const area = (label, value, set, placeholder = '') => {
    const el = textarea(label, value || '', { rows: 2, placeholder });
    el.addEventListener('input', () => set(el.value));
    return labelled_(label, el);
  };
  const tickbox = (label, on, set) => h('label', { class: 'choice' }, h('input', { type: 'checkbox', checked: !!on, onchange: (e) => set(e.target.checked) }), label);
  const choice = (label, choices, value, set) => labelled_(label, select({ 'aria-label': label }, keeping(choices, value), value, set));
  // Your entry for a move of character c, under its command.
  const entryOf = (c, cmd) => (((draft.frames || {})[c]) || {})[keyOf(c, cmd)] || {};
  function setEntry(c, cmd, key, value) {
    const all = draft.frames || (draft.frames = {}), moves = all[c] || (all[c] = {}), at = keyOf(c, cmd);
    const entry = moves[at] || (moves[at] = {});
    if (value === '' || value === undefined) delete entry[key]; else entry[key] = value;
    if (!Object.keys(entry).length) delete moves[at];
    if (!Object.keys(moves).length) delete all[c];
  }
  const resolves = (rows, cmd) => !cmd || !rows.length || M.meant(rows, cmd).length === 1;
  const askedWhy = (rows, cmd) => `‘${cmd}’ matches ${M.meant(rows, cmd).length ? 'more than one move' : 'no move'} in the list: pick it.`;

  // ---- Moves: one character's moves, everything about the move itself
  // Each item: a move of the game with your entries for it, or a move only you wrote down.
  function charItems(c) {
    const rows = framesOf(c), inPack = draftPack && draftPack.characters.find((x) => x.name === c);
    const find = M.byCommand(rows, (r) => r[0]);
    const own = draft.moves.filter((m) => m.by === c);
    const used = new Set();
    const items = rows.map((r, i) => {
      const mine = own.filter((m) => m.input && find.get(m.input) === r).sort((a, b) => !!a.vs - !!b.vs);
      mine.forEach((m) => used.add(m));
      return { key: inPack ? 'p' + i : 'r' + r[0], row: r, at: inPack ? i : null, mine };
    });
    return [...items, ...own.filter((m) => !used.has(m)).map((m) => ({ key: m.id, row: null, at: null, mine: [m] }))];
  }
  const firstOf = (item, key) => (item.mine.find((m) => m[key]) || {})[key] || '';
  const numberOf = (c, item) => firstOf(item, 'number') || (item.row ? entryOf(c, item.row[0]).num || '' : '');
  const nameOf = (item) => firstOf(item, 'name') || (item.row && item.row[1]) || '';
  const commandOf = (item) => item.row ? item.row[0] : item.mine[0].input;
  const packMove = (c, item) => draftPack.characters.find((x) => x.name === c).moves[item.at];
  function headBoxes(c, item) {
    return [input('No.', numberOf(c, item), (v) => {
      item.mine.forEach((m) => { m.number = v.trim(); });
      if (!item.mine.length) setEntry(c, item.row[0], 'num', v.trim());
    }),
    input('Name', nameOf(item), (v) => {
      const name = v.trim();
      item.mine.forEach((m) => { m.name = name; });
      if (item.at !== null) { packMove(c, item).name = name; item.row[1] = name; readMoves(draftPack); }
      else if (item.row && !item.mine.length) setEntry(c, item.row[0], 'title', name);
    })];
  }
  // The command defines a move of a game you can change; a move of your own is picked from the list.
  function commandBox(c, item) {
    const rows = framesOf(c);
    if (item.at !== null) {
      const move = packMove(c, item), was = item.row[0];
      const rename = (value) => {
        const next = value.trim(), all = draftPack.characters.find((x) => x.name === c).moves;
        if (next === (move.follows || '') + move.input) return;
        if (next && all.some((m, i) => i !== item.at && M.command((m.follows || '') + m.input) === M.command(next))) {
          render();
          return say('Another move has that command.');
        }
        delete move.follows;
        move.input = next;
        item.mine.forEach((m) => { m.input = next; });
        if (was && next) {
          M.renameMove(draft, c, was, next);
          // The punisher list names commands too.
          for (const p of (draftPack.punishers || {})[c] || []) if (M.command(p[0]) === M.command(was)) p[0] = next;
        }
        readMoves(draftPack);
        render();
      };
      const box = h('input', { type: 'text', 'aria-label': 'Command', autocapitalize: 'off', spellcheck: 'false', onchange: (e) => rename(e.target.value) });
      box.value = was;
      const chips = ['f', 'b', 'd', 'u', '+', ',', ...(game.rules.buttons || []), ...(game.rules.stances || []).map((s) => s + '.')];
      return h('div', {}, labelled_('Command', box), h('div', { class: 'chips', 'aria-label': 'Directions and buttons' },
        chips.map((v) => button(v, () => rename(box.value + v), { class: 'chip' }))));
    }
    if (item.row) {
      return h('div', {}, labelled_('Command', h('input', { type: 'text', 'aria-label': 'Command', value: item.row[0], disabled: true })),
        h('p', { class: 'small dim' }, `${game.name} comes with the app: make a copy under Characters to change its commands.`));
    }
    return pickCommand(rows, item.mine[0]);
  }
  // The command of a move you wrote down, picked from the list. What the list lacks is marked unconfirmed.
  function pickCommand(rows, m) {
    const asked = h('div', { class: 'small doubt' }, resolves(rows, m.input) ? '' : askedWhy(rows, m.input));
    const box = movePick('Command', rows, { value: m.input, other: true, find: resolves(rows, m.input) ? '' : m.input, pick: (value, r) => {
      if (!noted(m)) draft.moves.push(m);
      m.input = value;
      if (!r) m.unconfirmed = true;
      else if (!m.name && r[1]) m.name = r[1];
      render();
    } });
    return h('div', {}, box, asked);
  }
  const VALUE_BOXES = [['level', 'Hit level'], ['damage', 'Damage'], ['startup', 'Startup'], ['block', 'On block'], ['hit', 'On hit'], ['counter', 'Counter']];
  function valueBoxes(c, item) {
    const at = item.row[0], was = (gameRows(c).find((r) => r[0] === at) || []);
    return h('div', { class: 'frameboxes' }, VALUE_BOXES.map(([k, label]) => {
      const i = LABELS.findIndex(([key]) => key === k) + 2;
      return input(labelled(k, label), item.row[i], (v) => {
        const value = v.trim();
        // A game that comes with the app keeps a corrected value with your data too, until its file holds it.
        if (item.at === null || Games.preloaded(game.id)) return setEntry(c, at, k, value === (was[i] || '') ? undefined : value);
        const move = packMove(c, item);
        if (value) move[k] = value; else delete move[k];
        setEntry(c, at, k, undefined);
        readMoves(draftPack);
      });
    }));
  }
  const STEP_TAGS = [['', 'No, or not known'], ['stp:SSL', 'To the left'], ['stp:SSR', 'To the right'], ['stp:SS', 'Either way']];
  // What you have learned can be done to it: which side to step which hit, and where to interrupt.
  function markBoxes(c, item) {
    const at = item.row[0], own = entryOf(c, at);
    const hits = String(item.row[2]).split(',').filter((l) => l.trim()).length || 1;
    const upTo = (n) => Array.from({ length: n }, (_, i) => [String(i + 1), 'hit ' + (i + 1)]);
    const both = (side, hit, value) => {
      setEntry(c, at, side, value);
      setEntry(c, at, hit, value ? entryOf(c, at)[hit] || (hit === 'stepHit' ? String(hits) : '1') : undefined);
      render();
    };
    return h('div', { class: 'markboxes' },
      choice('Sidestep', [['', 'Not marked'], ...Object.entries(SIDES).map(([k, [text]]) => [k, text])], own.step || '', (v) => both('step', 'stepHit', v)),
      choice('Which hit', upTo(hits), own.stepHit || String(hits), (v) => { if (own.step) setEntry(c, at, 'stepHit', v); }),
      choice('Interrupt with', [['', 'Not marked'], ...[10, 11, 12, 13, 14, 15].map((n) => [String(n), `i${n} or faster`])], own.intr || '', (v) => both('intr', 'intrHit', v)),
      choice('After', upTo(Math.max(1, hits - 1)), own.intrHit || '1', (v) => { if (own.intr) setEntry(c, at, 'intrHit', v); }));
  }
  function moveFields(c, item) {
    const at = item.row && item.row[0], pack = item.at !== null ? packMove(c, item) : null;
    const entry = item.row ? entryOf(c, at) : {}, m = item.mine[0];
    const open = (key, title, ...kids) => holdFold(key, title, kids);
    const fields = game.fields || [];
    const added = h('input', { 'aria-label': 'New field name', placeholder: 'New field, such as Range' });
    const addField = () => {
      const name = added.value.trim();
      const reserved = [...R.THEIR.map(([k]) => k), 'name', 'input', 'notes', 'recovery', 'state', 'into'];
      if (!name || fields.includes(name) || reserved.includes(name.toLowerCase()) || name in Object.prototype) return say('Pick another name for the field.');
      editPack((p) => { p.fields = [...(p.fields || []), name]; }, `Added the field ${name}.`);
    };
    // Something about a move you wrote down, not tied to a move of the game.
    const own = !item.row;
    return [commandBox(c, item),
      item.row ? [valueBoxes(c, item),
        area('Combo from this move', entry.combo, (v) => setEntry(c, at, 'combo', v.trim()), 'What follows when it lands'),
        tickbox('Key move ★', entry.key, (on) => setEntry(c, at, 'key', on ? '1' : undefined))] : null,
      open('marks', 'Marks and notes',
        item.row && steps() ? markBoxes(c, item) : null,
        pack && steps() ? choice('Can it be stepped?', STEP_TAGS, String(pack.tags || '').split(/\s+/).filter((t) => t.startsWith('stp:')).join(' '), (v) => {
          pack.tags = [...String(pack.tags || '').split(/\s+/).filter((t) => t && !t.startsWith('stp:')), v].filter(Boolean).join(' ');
          readMoves(draftPack);
        }) : null,
        pack ? area('Move notes', pack.notes, (v) => { if (v) pack.notes = v; else delete pack.notes; readMoves(draftPack); }) : null,
        item.row ? area('Your note', entry.mynote, (v) => setEntry(c, at, 'mynote', v.trim())) : null,
        own ? [area('Notes', m.notes, (v) => { m.notes = v.trim(); }),
          area('Frame data, one "Name: value" per line', Object.entries(m.frames).map(([k, v]) => k + ': ' + v).join('\n'), (v) => { m.frames = toFrames(v); }, 'Punish: 12f')] : null,
        pack ? [fields.map((name) => input(name, (pack.extra || {})[name], (v) => {
          pack.extra = { ...(pack.extra || {}) };
          if (v.trim()) pack.extra[name] = v.trim(); else delete pack.extra[name];
          readMoves(draftPack);
        })), h('div', { class: 'row' }, added, button('Add field', addField))] : null,
        item.row && item.at === null && corrected(c, at) ? button('Game values', () => {
          for (const k of EDITS) setEntry(c, at, k, undefined);
          render();
        }, { class: 'shorter' }) : null),
      item.mine.length && item.mine.some((x) => x.unconfirmed) ? tickbox('Unconfirmed', true, (on) => item.mine.forEach((x) => { x.unconfirmed = on; })) : null,
      own ? tickbox('Unconfirmed', m.unconfirmed, (on) => { m.unconfirmed = on; }) : null,
      pack ? button('Delete move', () => editPack((p) => { p.characters.find((x) => x.name === c).moves.splice(item.at, 1); ui.open = ''; }, 'Move removed. Done keeps that.'), { class: 'shorter' })
        : item.mine.length ? button(own ? 'Delete move' : 'Delete my answer and notes', () => {
          item.mine.forEach((x) => M.removeMove(draft, x.id));
          ui.open = '';
          render();
        }, { class: 'shorter' }) : null];
  }
  const openItem = (key) => () => { ui.open = ui.open === key ? '' : key; render(); };
  // Rows filled into a list that a search box narrows without redrawing the box.
  function finder(label, items, words, row) {
    const list = h('div', { class: 'list' });
    const fill = () => {
      const q = (ui.find || '').toLowerCase().split(/\s+/).filter(Boolean);
      const found = items.filter((x) => { const text = words(x).toLowerCase(); return q.every((w) => text.includes(w)); });
      list.replaceChildren(...(found.length ? found.map(row) : [h('p', { class: 'dim' }, items.length ? 'No move matches.' : 'No moves yet.')]));
    };
    fill();
    return [h('input', { type: 'search', class: 'wide', placeholder: label, 'aria-label': label, value: ui.find || '', oninput: (e) => { ui.find = e.target.value; fill(); } }), list];
  }
  function addMove(c) {
    ui.find = '';
    if (draftPack && draftPack.characters.some((x) => x.name === c)) {
      const list = draftPack.characters.find((x) => x.name === c).moves;
      list.push({ input: '' });
      ui.open = 'p' + (list.length - 1);
      readMoves(draftPack);
    } else {
      const m = M.move({ by: c, mine: c === view.me });
      draft.moves.push(m);
      ui.open = m.id;
    }
    render();
    document.querySelector('.editing [aria-label="Name"]').focus();
  }
  // Commands you wrote that match no move, or more than one: listed for you to pick, never guessed.
  function toPick(moves, rows) {
    const odd = moves.filter((m) => !resolves(rows, m.input));
    return odd.length ? h('div', { class: 'card' }, h('b', {}, 'Commands to pick'),
      h('p', { class: 'small' }, 'These match no move, or more than one. Open each and pick its command.'),
      h('ul', {}, odd.map((m) => h('li', {}, h('code', {}, m.input), ' ' + (m.name || ''))))) : null;
  }
  function movesEditor() {
    const names = known();
    if (!names.includes(ui.char)) ui.char = names[0] || '';
    const c = ui.char;
    if (!c) return [h('p', {}, 'This game has no characters yet. Add one under Characters.')];
    const items = charItems(c);
    const row = (item) => {
      const open = ui.open === item.key;
      return h('div', { class: 'card editmove' + (open ? ' editing' : ''), 'data-command': commandOf(item) },
        h('div', { class: 'frameboxes head' }, headBoxes(c, item)),
        open ? [moveFields(c, item), button('▾ Close', openItem(item.key), { class: 'shorter', 'aria-expanded': 'true' })]
          : button([h('span', {}, '▸ Open '), h('code', {}, commandOf(item) || 'new move'), firstOf(item, 'unconfirmed') ? tag(true, 'Unconfirmed', 'unconfirmed') : null],
            openItem(item.key), { class: 'shorter', 'aria-expanded': 'false' }));
    };
    return [labelled_('Character', select({ 'aria-label': 'Character' }, names.map((n) => [n]), c, (v) => { ui.char = v; ui.open = ''; ui.find = ''; render(); })),
      toPick(draft.moves.filter((m) => m.by === c && m.input), framesOf(c)),
      finder(`Search ${c}’s moves`, items, (x) => `${commandOf(x)} ${nameOf(x)} ${numberOf(c, x)}`, row),
      h('div', { class: 'row' }, button('+ Add move', () => addMove(c))),
      holdFold('table', `Add frame data for ${c}`, [
        paste('Paste a table', 'First line names the columns, for example: Move, Input, Startup, Block. Separate with tabs or |', 'Add table', (text) => {
          const { rows: found, unplaced } = I.parseTable(text);
          const r = I.addTable(draft, found, c, c === view.me, gameRows(c));
          draft.unplaced.push(...unplaced);
          say(`${r.added} moves added, ${r.filled} empty fields filled, ${unplaced.length} lines unplaced, ${r.ask} commands to pick.`);
        })])];
  }

  // ---- Matchup: your play against one opponent. The move's own facts are read only here.
  function answerFields(m) {
    const data = dataOf.get(m), advice = advise(m), { res, ways } = advice;
    const keep = () => { if (!noted(m)) draft.moves.push(m); };
    const textOf = () => m.responses.map((r) => r.alt ? r.text + ' | ' + r.alt : r.text).join('\n');
    const box = textarea('Your answer', textOf(), { rows: 2, placeholder: m.responses.length ? '' : 'The app’s answer until you write one' });
    // The moves your answer names, spelt out under the box.
    const said = h('div', {});
    const spell = () => said.replaceChildren(...S.refs(box.value, framesOf(view.me)).filter((r) => r[1]).map((r) => h('div', { class: 'small' }, h('code', {}, r[0]), ' ' + r[1])),
      ...warn(box.value.split(/[,\n]/).flatMap((t) => doubts(m.input, t))));
    const write = () => {
      keep();
      m.responses = toResponses(box.value);
      // A move whose command is known is confirmed by your answer.
      if (data || !framesOf(view.them).length) Object.assign(m, { unconfirmed: false, sample: false });
      spell();
    };
    box.addEventListener('input', write);
    const add = (joiner) => (v) => { box.value = box.value.trim() ? box.value.trim() + joiner + v : v; write(); };
    spell();
    const names = M.byCommand(framesOf(view.me), (r) => r[0]);
    const group = (title, items) => items.length ? [h('h2', {}, title), h('div', { class: 'chips' }, items.map(([v, name]) => button(
      [v, name && h('small', { class: 'dim' }, ' ' + name)], () => add(', ')(v), { class: 'chip' })))] : null;
    const moves = (list) => [...new Set(list.filter(Boolean))].map((i) => [i, (names.get(i) || [])[1]]);
    return [labelled_('Your answer', box), said,
      h('div', {}, responsePick('+ Then', add(' then '))),
      holdFold('ideas', 'Suggested moves', [
        group('Punish', moves(res ? [res.pick, ...res.punishes, ...res.listed].filter(Boolean).map((p) => p.input) : [])),
        res && res.groups ? group('Other options', moves([...res.groups.reward, ...res.groups.gamble].map((p) => p.input))) : null,
        group('From your rules', moves(advice.mine.flatMap((r) => r.items.map((x) => x.input)))),
        group('After ducking', moves(ways.map((w) => w[2]))),
        group('Defence', game.defence.map((v) => [v])),
        group('Movement', game.movement.map((v) => [v])),
        h('h2', {}, 'Any other move'), responsePick('Choose a move', add(', '))]),
      m.responses.length ? button('Use app’s answer', () => { keep(); m.responses = []; render(); }, { class: 'shorter' }) : null];
  }
  function playFields(m) {
    const them = view.them, data = dataOf.get(m), advice = advise(m);
    const keep = () => { if (!noted(m)) draft.moves.push(m); };
    const at = data ? M.command(m.input) && m.input : '';
    const entry = at ? entryOf(them, at) : {};
    const groups = [...new Set([...GROUPS, ...draft.groups.map((g) => g.name)])];
    const pickOwn = (label, key, theirs) => {
      const pick = yourPick(label, entry[key] || '', theirs);
      pick.box.addEventListener('change', () => setEntry(them, at, key, pick.box.value));
      return pick.el;
    };
    return [data && !(ui.added || []).includes(m.id) ? null : [pickCommand(framesOf(them), m), input('Name', m.name, (v) => { keep(); m.name = v.trim(); })],
      answerFields(m),
      choice('Group', [['', 'No group'], ...groups.map((g) => [g])], m.group, (v) => { keep(); m.group = v; }),
      at ? [pickOwn('Punish pick', 'punish_' + view.me, at),
        steps() ? pickOwn('Follow-up', 'after_' + view.me) : null,
        area('How to beat this move', entry.advice, (v) => setEntry(them, at, 'advice', v.trim()), 'What to watch for')] : null,
      area('Notes', m.notes, (v) => { keep(); m.notes = v.trim(); }),
      Object.keys(m.frames).length || !data ? area('Frame data, one "Name: value" per line', Object.entries(m.frames).map(([k, v]) => k + ': ' + v).join('\n'),
        (v) => { keep(); m.frames = toFrames(v); }, 'Punish: 12f') : null,
      noted(m) ? tickbox('Unconfirmed', m.unconfirmed, (on) => { m.unconfirmed = on; }) : null,
      ruleList(m, advice.used, advice.mine),
      noted(m) ? button(data ? 'Delete my answer and notes' : 'Delete move', () => { M.removeMove(draft, m.id); ui.open = ''; render(); }, { class: 'shorter' }) : null];
  }
  function matchupEditor() {
    const { me, them } = view, moves = sortedBy(opponent(), (m) => m.number);
    const keys = moves.some((m) => starred(them, m.input));
    const made = draft.groups.filter((g) => g.me === me && g.them === them).map((g) => g.name);
    const groups = [...new Set([...GROUPS.filter((g) => moves.some((m) => m.group === g)), ...moves.map((m) => m.group).filter(Boolean), ...made])];
    if (ui.show && ui.show !== '*' && !(ui.show === '!' && keys) && !groups.includes(ui.show)) ui.show = '';
    const shown = moves.filter((m) => !ui.show || (ui.show === '*' ? noted(m) : ui.show === '!' ? starred(them, m.input) : m.group === ui.show));
    const side = (key, label) => labelled_(label, select({ 'aria-label': label }, known().map((c) => [c]), view[key], (c) => {
      view[key] = draft[key] = c;
      ui.open = ui.find = '';
      render();
    }));
    const row = (m) => {
      const open = ui.open === m.id, data = dataOf.get(m);
      const facts = [m.input, data && data.level, data && data.block && 'on block ' + data.block].filter(Boolean).join(' · ');
      return h('div', { class: 'card editmove' + (open ? ' editing' : ''), 'data-command': m.input },
        button([h('b', {}, num(m), m.name || m.input || 'New move'), ' ', h('span', { class: 'small dim' }, facts), tag(m.unconfirmed, 'Unconfirmed', 'unconfirmed')],
          openItem(m.id), { class: 'movehead', 'aria-expanded': String(open) }),
        open ? playFields(m) : null);
    };
    const fold_ = (key, title, ...kids) => holdFold(key, title, kids);
    const drop = (kind, id) => () => { draft[kind] = draft[kind].filter((x) => x.id !== id); render(); };
    const notes = (kind, title, fits, extra) => [h('h2', {}, title), draft.notes.filter((n) => n.kind === kind && fits(n)).map((n) => h('div', { class: 'row noterow' },
      field(title, n.text, (v) => { Object.assign(n, { text: v.trim(), unconfirmed: false, sample: false }); }, 'textarea', { rows: 2 }), remove('Delete note', drop('notes', n.id)))),
      button('+ Add to ' + title.toLowerCase(), () => { draft.notes.push({ id: M.uid(), kind, text: '', ...extra }); render(); })];
    const ours = (n) => n.me === me && n.them === them;
    const newGroup = h('input', { placeholder: 'New group name', 'aria-label': 'New group name' });
    const sets = (draft.sets || []).filter((s) => s.me === me && s.them === them);
    const find = finder(`Search ${them}’s moves`, shown, (m) => `${m.number} ${m.name} ${searched(m)} ${m.input} ${m.group}`, row);
    return [h('div', { class: 'frameboxes sides' }, side('me', 'You'), side('them', 'Opponent')),
      toPick(moves.filter((m) => m.input), framesOf(them)),
      labelled_('Show', select({ 'aria-label': 'Show' }, [['', 'All'], ...(keys ? [['!', 'Key moves']] : []), ['*', 'My notes'], ...groups.map((g) => [g])], ui.show || '', (v) => { ui.show = v; render(); })),
      find,
      h('div', { class: 'row' }, button('+ Add move', () => { const m = M.move({ by: them, vs: me }); draft.moves.push(m); ui.added = [...(ui.added || []), m.id]; ui.open = m.id; ui.find = ui.show = ''; render(); document.querySelector('.editing [aria-label="Name"]').focus(); })),
      h('div', { class: 'row' }, newGroup, button('+ Add group', () => {
        const name = newGroup.value.trim();
        if (!name || [...GROUPS, ...made].includes(name)) return;
        draft.groups.push({ id: M.uid(), name, me, them });
        render();
      })),
      fold_('tips', 'Matchup tips', notes('tips', `Tips against ${them}`, (n) => n.them === them, { me: '', them })),
      fold_('notes', 'Notes', notes('glossary', 'Glossary', ours, { me, them }), notes('rules', 'Matchup rules', ours, { me, them }), notes('lessons', 'Lessons learned', ours, { me, them })),
      sets.length ? fold_('sets', 'Practice sets', sets.map((s) => h('div', { class: 'row' }, h('span', {}, s.name),
        remove('Delete set ' + s.name, () => { draft.sets = draft.sets.filter((x) => x !== s); render(); })))) : null,
      fold_('adding', 'Add from notes',
        game.rules.rulebook === 'tekken8' ? paste('Paste notes', 'Paste your notes for this matchup', 'Read notes', (text) => {
          const r = I.parseNotes(text, me, them, gameRows(them));
          draft.moves.push(...r.moves);
          draft.unplaced.push(...r.unplaced);
          say(`${r.moves.length} moves added, ${r.unplaced.length} lines unplaced, ${r.ask} commands to pick.`);
        }) : null,
        draft.unplaced.map((u) => card('', h('div', {}, u.text), h('div', { class: 'dim' }, u.why), bar(remove('Remove line', drop('unplaced', u.id))))))];
  }

  // Characters and game rules. A game that comes with the app is read only until you copy it.
  function charactersEditor() {
    if (draftPack) return [Editor.characters(editorContext())];
    return [h('p', {}, `${game.name} comes with the app, so its characters can’t be changed here. Make a copy to change them. You can still add your own moves under Moves.`),
      copyButton(), h('ul', {}, Object.keys(rows).map((c) => h('li', {}, c)))];
  }
  function rulesEditor() {
    return [Games.preloaded(game.id) ? Editor.builtInRules(editorContext()) : Editor.rulesOfGame(editorContext())];
  }
  const copyButton = () => h('div', { class: 'row' }, button('Make a copy', () => {
    if (edited()) return say('Press Done or Cancel first.');
    draft = draftPack = null;
    copyGame();
  }, { class: 'primary' }));
  function editScreen() {
    const tabs = h('nav', { role: 'tablist', class: 'edittabs' }, EDIT_TABS.map(([k, label]) => button(label, () => {
      ui.tab = k;
      ui.open = ui.find = '';
      render();
    }, { role: 'tab', 'aria-selected': String(ui.tab === k) })));
    const body = ui.tab === 'moves' ? movesEditor : ui.tab === 'matchup' ? matchupEditor : ui.tab === 'characters' ? charactersEditor : rulesEditor;
    return { controls: [tabs], body: body() };
  }

  // ---- Settings of the game on screen: advice, look and reset. Each change is kept at once, with Undo.
  function settingsScreen() {
    const ctx = editorContext(), advice = Editor.rules(ctx);
    if (ui.rule) return { controls: advice.controls, body: advice.body };
    const fold_ = (key, title, ...kids) => holdFold(key, title, kids, key === 'advice', 'editsection');
    // Typed settings are kept without drawing the screen again, so the next box keeps what you type.
    const set = (key, value) => undoable('Saved.', () => { const refused = store.change((d) => { d[key] = value; }); if (refused) { say(refused); return false; } });
    const d = store.data;
    const box = (label, value, key, read, tagName = 'input', props) => {
      const el = h(tagName, { 'aria-label': label, ...props });
      el.value = value;
      el.addEventListener('change', () => set(key, read(el.value)));
      return labelled_(label, el);
    };
    return { controls: [h('h1', {}, `Settings · ${game.name}`)], body: [
      fold_('advice', 'Advice',
        h('div', { class: 'form' },
          box('React from frames', String(react()), 'react', (v) => +v || S.REACT, 'input', { type: 'number', min: 1 }),
          box('Reaction guide', d.guide || '', 'guide', (v) => v.trim(), 'textarea', { rows: 2 }),
          box('Practice tip', d.tip || TIP, 'tip', (v) => v.trim(), 'textarea', { rows: 2 })),
        advice.body),
      fold_('look', 'Look', h('div', { class: 'look' }, L.panel(current(), (key, on) => change((x) => L.toggle(x, key, on)), (fn) => change(fn)))),
      fold_('reset', 'Reset to original',
        h('p', { class: 'small' }, folder ? 'With the app folder in use, your data is in its files. Go back with git.' : `Puts your ${game.name} data back as it came with the app. Undo is offered.`),
        h('div', { class: 'row' }, h('button', { type: 'button', id: 'reset', disabled: !!folder, onclick: reset }, 'Reset to original')))] };
  }
  function reset() {
    undoable('Back to the default data.', () => {
      const refused = store.reset();
      if (refused) { say(refused); return false; }
      showMatchup();
      search.moves = search.practice = view.group = view.who = view.open = '';
      view.run = false;
      render();
    });
  }
  // ---- Open: a file, or the folder your games are kept in
  function openScreen_() {
    const where = Editor.files(editorContext());
    return { controls: [h('h1', {}, 'Open')], body: [
      h('p', {}, 'A game pack, or a file you saved.'),
      h('div', { class: 'row' }, button('Open a file', () => $('chosen').click(), { class: 'primary' })),
      h('h2', {}, 'Your folder'), where.body] };
  }
  // ---- New: a game pack of your own, empty or copied from another
  function newScreen() {
    const games = [...Object.keys(Games.built).map((id) => ({ id, name: gameName(id) })), ...loaded()];
    const name = h('input', { 'aria-label': 'Name', placeholder: 'My game' });
    const from = select({ 'aria-label': 'Start from' }, [['', 'Empty'], ...games.map((g) => [g.id, `A copy of ${g.name || g.id}`])], '', () => {});
    return { controls: [h('h1', {}, 'New game pack')], body: [h('div', { class: 'form' }, labelled_('Name', name), labelled_('Start from', from),
      h('div', { class: 'row' }, button('Create', () => newGame(name.value.trim(), from.value), { class: 'primary' })))] };
  }
  const TABS = { practice: practiceTab, moves: movesTab };
  function render() {
    dress();
    const backup = store.dirty();
    $('status').textContent = folder ? 'Kept in the app’s files' : backup ? 'Not backed up since your last change' : store.file ? 'Backed up to ' + store.file : 'Changes are kept on this device';
    $('status').classList.toggle('unsaved', backup && !folder);
    $('more').classList.toggle('dot', backup && !folder);
    for (const tab in TABS) $('tab-' + tab).setAttribute('aria-selected', String(view.tab === tab));
    const editing = screen === 'edit';
    $('more').hidden = document.querySelector('header nav').hidden = editing;
    $('editing').hidden = !editing;
    $('editing').textContent = editing ? `Edit ${game.name}` : '';
    const games = [...Object.keys(Games.built).map((id) => [id, gameName(id)]), ...loaded().map((p) => [p.id, p.name || p.id])];
    $('game').replaceChildren(...games.map(([id, name]) => h('option', { value: id }, name)));
    $('game').value = game.id;
    $('game').disabled = !!draft;
    // Only a game you loaded, a copy included, can be removed.
    $('remove-game').hidden = Games.preloaded(game.id);
    $('cancel').hidden = $('done').hidden = !editing;
    $('problem').hidden = !store.problem;
    $('problem').textContent = store.problem;
    for (const tab in TABS) if (screen) $('tab-' + tab).setAttribute('aria-selected', 'false');
    // Where the notes about larger storage matter: once there is a game of your own.
    drawDisk();
    $('shelf').textContent = !shelf.database && loaded().length ? NO_DATABASE : '';
    let { find, controls, body } = screen ? SCREENS[screen]() : (TABS[view.tab] || practiceTab)();
    if (screen && !editing) controls = [h('div', { class: 'row screenhead' }, ...controls, button('Done', () => { screen = ''; ui = {}; render(); }, { class: 'end' }))];
    else if (!screen && !known().length) body = [h('p', {}, 'This game has no characters yet.'), h('div', { class: 'row' }, button('Add characters and moves', () => startEditing('characters'), { class: 'primary' }))];
    $('finder').replaceChildren(...(find ? [find] : []));
    $('controls').replaceChildren(...controls.filter(Boolean));
    // The wiki gives no game version for its moves, so what is said is when they were read.
    const { name: from, site, licence, fetched, patch, patched } = rows.source || {};
    const credit = h('p', { class: 'dim small credit' }, [from && `Frame data: ${from}${site ? ` (${site})` : ''}${licence ? `, ${licence}` : ''}${fetched ? `, fetched ${fetched}` : ''}.`,
      from && (patch ? `Newest game patch the wiki listed then: ${patch} (${patched}). It gives no version for the moves themselves.` : 'It gives no game version.'),
      licence && 'Changed from the wiki: markup removed and values reshaped.', game.caution,
      `Unofficial fan tool${game.owner ? `, not affiliated with ${game.owner}` : ''}.`].filter(Boolean).join(' '));
    $('main').replaceChildren(...body.flat(Infinity).filter(Boolean), ...(screen ? [] : [credit]));
    L.paint(current(), document.documentElement.style);
    if (!screen) { linkWords($('main')); linkWords($('controls')); }
  }
  const SCREENS = { edit: editScreen, settings: settingsScreen, open: openScreen_, new: newScreen };
  const menu = (open) => {
    $('menu').hidden = !open;
    $('more').setAttribute('aria-expanded', String(open));
    // The two ways to save are tucked away again each time.
    if (!open) { $('saving').hidden = true; $('save').setAttribute('aria-expanded', 'false'); }
  };
  $('more').addEventListener('click', () => menu($('menu').hidden));
  for (const tab in TABS) $('tab-' + tab).addEventListener('click', () => { view.tab = tab; view.open = ''; screen = ''; ui = {}; menu(false); redraw(); });

  // ---- changing games and advice rules
  const NO_DATABASE = 'This browser won’t let the app use its larger storage, so your games are kept in the smaller one, about 5 MB with your notes.';
  function openScreen(name) {
    menu(false);
    screen = name;
    ui = {};
    render();
    window.scrollTo(0, 0);
  }
  $('new').addEventListener('click', () => openScreen('new'));
  $('edit').addEventListener('click', () => startEditing());
  $('settings').addEventListener('click', () => openScreen('settings'));
  $('cancel').addEventListener('click', stopEditing);
  $('done').addEventListener('click', () => finishEditing());
  // The Windows app has its folder already, so Open goes straight to the file.
  $('open').addEventListener('click', () => { if (hosted) $('chosen').click(); else openScreen('open'); });
  // Reads the game again after its pack changed, staying where you are.
  function reenter() {
    const id = game.id;
    remember();
    enter(id);
    render();
  }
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
    const data = d.id === Games.FIRST ? Split.withoutExample(next.data, window.Sample) : next.data;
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
      if (left.raw && !Split.same(Split.withoutExample(left.data, window.Sample), Split.withoutExample(got ? got.data : M.empty(), window.Sample))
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
    if (id === Games.FIRST) d.data = Split.withExample(d.data, window.Sample);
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
      const files = sync ? sync.changed() : [];
      if (files.length) {
        out.push(h('div', { class: 'diskline changed' }, h('details', { open: files.length <= 4 },
          h('summary', {}, `${files.length} file${files.length > 1 ? 's' : ''} changed. Commit with git.`),
          h('ul', {}, files.map((f) => h('li', {}, f))))));
      }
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
    if (draft) return say('Changed in another tab. Save here will overwrite it.');
    if (packs) await shelf.refresh();
    // Another tab wrote the files, so they are read again.
    if (folder && folder.state === 'on') await connectGame(game.id);
    enter(game.id);
    render();
  });
  window.addEventListener('beforeunload', (e) => {
    const unwritten = [...disk.values()].some((d) => d.state === 'saving' || d.state === 'failed' || d.state === 'ask');
    if ((store.dirty() && !folder) || unwritten || edited()) { e.preventDefault(); e.returnValue = ''; }
  });
  // ---- updating the Windows app. Nothing goes online until you tap Update.
  $('version').textContent = `Version ${window.APP_VERSION}`;
  // A message that stays until you answer it.
  const tell = (message, answers = [['OK', () => {}]]) => ask(message, answers);
  let updating = false;
  async function update() {
    const call = hosted.invoke;
    tell('Looking for an update…', []);
    const found = await call('update_check');
    if (!found.newer) return tell(`You have the newest version, ${found.current}.`);
    tell(`Downloading ${found.latest}…`, []);
    const tag = await call('update_get');
    const restart = () => {
      // A change still on its way to its file would be lost.
      if (unsaved()) {
        return tell('Something isn’t saved yet. Save it, then restart.', [['Restart', restart], ['Later', () => {}]]);
      }
      call('update_restart').catch((e) => tell(String(e)));
    };
    tell(`${tag} is ready. Restart to finish.`, [['Restart', restart], ['Later', () => {}]]);
  }
  // A change still on its way to its file.
  const unsaved = () => !!draft || [...disk.values()].some((d) => ['saving', 'failed', 'ask'].includes(d.state));
  async function send() {
    if (unsaved()) return tell('Something isn’t saved yet. Save it, then send.');
    tell('Gathering your changes…', []);
    const found = await hosted.invoke('send_collect');
    const count = found.files.length;
    if (!count) return tell('Nothing to send: you haven’t changed or added any file.');
    const open = async () => {
      try {
        await hosted.invoke('send_open');
        tell(`${count} ${count === 1 ? 'file is' : 'files are'} in the folder that opened. Drag its app folder onto the GitHub page, then press Commit changes. `
          + `Each file replaces the whole file on GitHub. Files you deleted stay there.${count > 100 ? ' GitHub takes 100 files at a time: drag in parts.' : ''}`);
      } catch (e) { tell(String(e)); }
    };
    const warnings = [
      found.newer && `${found.newer} is out: tap Update first.`,
      found.moved && 'GitHub has changes newer than your copy.',
      found.both && found.both.length && `Uploading would write over newer work in: ${found.both.join(', ')}.`,
      found.kept && found.kept.length && `An update kept your version of ${found.kept.join(', ')}: uploading undoes what it changed.`,
      found.unchecked && `GitHub couldn’t be checked for newer work (${found.unchecked}). Tap Update first.`,
    ].filter(Boolean);
    if (!warnings.length) return open();
    tell(`Warning. ${warnings.join(' ')}`, [['Cancel', () => {}], ['Open anyway', open]]);
  }
  if (hosted) {
    $('send').hidden = false;
    $('send').addEventListener('click', async () => {
      menu(false);
      if (updating) return;
      updating = true;
      try { await send(); } catch (e) { tell(String(e)); }
      updating = false;
    });
    $('update').hidden = false;
    $('update').addEventListener('click', async () => {
      menu(false);
      if (updating) return;
      updating = true;
      try { await update(); } catch (e) { tell(String(e)); }
      updating = false;
    });
  }
  // The app is up: an update that was just installed is kept. Then what it did is said.
  async function updated() {
    const done = await hosted.invoke('update_ready');
    if (!done) return;
    if (done.failed) return tell(done.failed);
    tell(`Updated to ${done.version}.${done.kept.length ? ` Your own version was kept of: ${done.kept.join(', ')}.` : ''}`);
  }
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
})();
