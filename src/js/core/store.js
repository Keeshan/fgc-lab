// The only code that touches storage. A backend could replace it later.
(function (root) {
  const Model = typeof module !== 'undefined' ? require('./model.js') : root.Model;
  const Rules = typeof module !== 'undefined' ? require('../advice/common/rules.js') : root.Rules;
  const Split = typeof module !== 'undefined' ? require('./split.js') : root.Split;
  // Not named after the app, so a rename never touches saved data.
  const KEY = 'matchup-data', PREF = 'matchup-data-view';
  // Tekken 8 keeps the entry it always had. Every other game has its own, and so does a pack you loaded.
  const FIRST = 'tekken8', CHOSEN = 'matchup-game', PACK = 'matchup-pack:';
  const keyOf = (id) => id === FIRST ? KEY : `${KEY}:${id}`;
  const prefOf = (id) => id === FIRST ? PREF : `${PREF}:${id}`;

  const isMap = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
  const valid = (d) => d && typeof d === 'object' && typeof d.version === 'number'
    && ['moves', 'groups', 'notes', 'unplaced', 'focus'].every((k) => Array.isArray(d[k]))
    && d.moves.every((m) => m && typeof m.id === 'string' && Array.isArray(m.responses) && m.frames)
    && ['notes', 'unplaced'].every((k) => d[k].every((x) => x && typeof x.text === 'string'))
    && d.groups.every((g) => g && typeof g.name === 'string')
    && d.focus.every((id) => typeof id === 'string')
    && d.progress && typeof d.progress === 'object'
    && ['me', 'them', 'tip', 'guide'].every((k) => d[k] === undefined || typeof d[k] === 'string')
    && (d.react === undefined || typeof d.react === 'number')
    && (d.layout === undefined || (Array.isArray(d.layout) && d.layout.every((k) => typeof k === 'string')))
    && (d.sort === undefined || typeof d.sort === 'string')
    // Frame corrections, and your combo, star, advice, punish pick and follow-up for a move: all text, but for what it is beaten by and the fields you added.
    && (d.frames === undefined || (isMap(d.frames) && Object.values(d.frames).every((c) => isMap(c) && Object.values(c).every((m) => isMap(m) && Object.entries(m).every(([k, v]) => k === 'beatenBy' ? Split.isMarks(v) : k === 'fields' ? Split.isFields(v) : typeof v === 'string')))))
    && d.notes.every((n) => n.kind !== 'tips' || typeof n.them === 'string')
    && (d.colors === undefined || isColors(d.colors))
    && (d.themes === undefined || Object.values(d.themes).every(isColors))
    // Your advice rules, and the rules you switched off.
    && (d.rules === undefined || Rules.checkAll(d.rules))
    && (d.off === undefined || (Array.isArray(d.off) && d.off.every((k) => typeof k === 'string')))
    && (d.sets === undefined || (Array.isArray(d.sets) && d.sets.every((s) => s && typeof s.name === 'string' && Array.isArray(s.ids)
      // An offence session holds the moves you swapped in, by slot.
      && (s.kind === undefined || s.kind === 'offence') && (s.picks === undefined || (isMap(s.picks) && Object.values(s.picks).every((t) => typeof t === 'string')))
      && (s.answers === undefined || (isMap(s.answers) && Object.values(s.answers).every((a) => Array.isArray(a) && a.every((t) => typeof t === 'string')))))));

  // Data saved under an earlier app name is found by its shape, not its key, and moved across.
  // The old entry is removed only once the new one is written.
  function adopt(storage) {
    if (storage.getItem(KEY)) return;
    for (let i = 0; i < storage.length; i++) {
      const old = storage.key(i);
      // Another game's entry or a pack is never taken for Tekken's.
      if (old.startsWith('matchup-')) continue;
      try {
        const text = storage.getItem(old);
        if (!valid(JSON.parse(text).data)) continue;
        const view = storage.getItem(old + '-view');
        storage.setItem(KEY, text);
        if (view) storage.setItem(PREF, view);
        storage.removeItem(old);
        storage.removeItem(old + '-view');
        return;
      } catch (e) { /* not ours, or storage is full: leave it where it is */ }
    }
  }

  // Why a backup can't be opened, or ''.
  function check(textIn) {
    let d;
    try { d = JSON.parse(textIn); if (Split.isDoc(d)) d = Split.read(d); } catch (e) { d = null; }
    if (!valid(d)) return `That file is not an ${Model.APP.name} backup.`;
    return d.version > Model.VERSION ? 'That file is from a newer version of the app.' : '';
  }

  // Which game is on screen.
  const chosen = (storage) => { try { return storage.getItem(CHOSEN) || FIRST; } catch (e) { return FIRST; } };
  const choose = (storage, id) => { try { storage.setItem(CHOSEN, id); } catch (e) { /* it opens on Tekken 8 next time */ } };

  // ---- the packs you loaded or made. They are big, so they are kept in the browser's database (IndexedDB),
  // not beside your notes. Where there is no database they stay in local storage, as before.
  const PACKS_CHANGED = 'matchup-packs';
  // The database, as four calls. Resolves to null where it can't be used.
  function openDb(indexed, wait = 4000) {
    return new Promise((resolve) => {
      // Some private windows never answer.
      const timer = setTimeout(() => resolve(null), wait);
      const finish = (db) => { clearTimeout(timer); resolve(db); };
      try {
        const open = indexed.open('matchup', 1);
        open.onupgradeneeded = () => {
          open.result.createObjectStore('packs', { keyPath: 'id' });
          open.result.createObjectStore('files', { keyPath: 'key' });
        };
        open.onerror = () => finish(null);
        open.onsuccess = () => {
          const db = open.result;
          const run = (mode, act, name = 'packs') => new Promise((ok, fail) => {
            const tx = db.transaction(name, mode), request = act(tx.objectStore(name));
            tx.oncomplete = () => ok(request.result);
            tx.onabort = tx.onerror = () => fail(tx.error || new Error('storage'));
          });
          finish({ all: () => run('readonly', (s) => s.getAll()), get: (id) => run('readonly', (s) => s.get(id)),
            put: (pack) => run('readwrite', (s) => s.put(pack)), delete: (id) => run('readwrite', (s) => s.delete(id)),
            // The files on your disk you picked to work on.
            files: { all: () => run('readonly', (s) => s.getAll(), 'files'), put: (x) => run('readwrite', (s) => s.put(x), 'files'),
              delete: (key) => run('readwrite', (s) => s.delete(key), 'files') } });
        };
      } catch (e) { finish(null); }
    });
  }
  function localPacks(storage) {
    const found = [];
    try {
      for (let i = 0; i < storage.length; i++) {
        const key = storage.key(i);
        if (!key.startsWith(PACK)) continue;
        try { found.push(JSON.parse(storage.getItem(key))); } catch (e) { /* a damaged one is left alone */ }
      }
    } catch (e) { /* no storage */ }
    return found.filter((p) => p && typeof p.id === 'string');
  }
  // Your packs, held in memory for the screens. A write reaches the disk before it shows.
  async function shelf(storage, db) {
    const held = new Map();
    const told = () => { try { storage.setItem(PACKS_CHANGED, `${Date.now()} ${Math.random()}`); } catch (e) { /* other tabs catch up when reloaded */ } };
    async function refresh() {
      const found = new Map();
      if (db) {
        try { for (const p of await db.all()) found.set(p.id, p); } catch (e) { db = null; }
      }
      for (const pack of localPacks(storage)) {
        // One still in local storage is newer than any in the database: it was saved there last. Move it
        // across: write it, read it back, and only then remove it.
        found.set(pack.id, pack);
        if (!db) continue;
        try {
          await db.put(pack);
          if (JSON.stringify(await db.get(pack.id)) === JSON.stringify(pack)) storage.removeItem(PACK + pack.id);
        } catch (e) { /* it stays where it is, and is tried again next time */ }
      }
      held.clear();
      for (const [id, pack] of found) held.set(id, pack);
    }
    await refresh();
    return {
      // False when packs have to share the small storage your notes are in.
      get database() { return !!db; },
      refresh,
      list: () => [...held.values()],
      get: (id) => held.get(id),
      // Both reject when storage refuses, having changed nothing.
      async put(pack) {
        if (db) { await db.put(pack); storage.removeItem(PACK + pack.id); } else storage.setItem(PACK + pack.id, JSON.stringify(pack));
        held.set(pack.id, pack);
        told();
      },
      async drop(id) {
        if (db) await db.delete(id);
        storage.removeItem(PACK + id);
        held.delete(id);
        told();
      },
      // For a reset: every pack and the folders you connected.
      async wipe() {
        if (!db) return;
        for (const one of await db.all()) await db.delete(one.id);
        for (const one of await db.files.all()) await db.files.delete(one.key);
        held.clear();
      },
    };
  }

  // Every entry the app keeps in local storage, gone.
  function wipe(storage) {
    const keys = [];
    for (let i = 0; i < storage.length; i++) keys.push(storage.key(i));
    for (const key of keys) if (key.startsWith('matchup')) storage.removeItem(key);
  }

  const hasData = (storage, id) => { try { return !!storage.getItem(keyOf(id)); } catch (e) { return false; } };
  // Said when storage is full and there is a game you loaded whose space can be given back.
  function freeUp(storage) {
    try {
      for (let i = 0; i < storage.length; i++) {
        const key = storage.key(i);
        if (key.startsWith(PACK) || (key.startsWith(KEY + ':') && key !== keyOf('sf6'))) return ' To free space, pick a game you loaded and choose Delete under •••.';
      }
    } catch (e) { /* no storage */ }
    return '';
  }
  // What a game holds now, and the way back to it.
  const capture = (shelved, storage, id) => ({ id, pack: shelved.get(id), entries: [keyOf(id), prefOf(id)].map((key) => [key, storage.getItem(key)]) });
  // Frees a loaded game's pack and notes. The games that come with the app have no pack, and stay.
  async function remove(shelved, storage, id) {
    if (!shelved.get(id)) return null;
    const held = capture(shelved, storage, id);
    await shelved.drop(id);
    for (const [key] of held.entries) storage.removeItem(key);
    return held;
  }
  async function putBack(shelved, storage, { id, pack, entries }) {
    // Removed first, so there is room for what goes back.
    for (const [key] of entries) storage.removeItem(key);
    if (pack) await shelved.put(pack); else await shelved.drop(id);
    for (const [key, value] of entries) if (value !== null) storage.setItem(key, value);
  }

  // upgrade(data) brings data saved against older game data up to date.
  // pack is the game's pack when you made or loaded it: your backup then holds it too.
  // saved() is told after every change that was kept.
  // moves() gives the game's pack as it is now: what is stored points to its moves by ID.
  function create(storage, sample, upgrade = () => {}, { id = FIRST, pack, moves = () => pack, saved = () => {}, hold = () => '' } = {}) {
    const stored = (data) => Split.write(data, moves());
    const key = keyOf(id), pref = prefOf(id);
    const store = { key, data: null, rev: 0, exportedRev: 0, file: '', problem: '', locked: false, raw: '' };
    try { if (id === FIRST) adopt(storage); store.raw = storage.getItem(key) || ''; } catch (e) { store.problem = 'This browser won’t give the app storage. Changes are not saved.'; }
    if (store.raw) {
      try {
        const saved = JSON.parse(store.raw);
        saved.data = Split.read(saved.data, moves());
        if (!valid(saved.data)) throw new Error('shape');
        // Data from a newer version is shown as it is.
        if (!(saved.data.version > Model.VERSION)) upgrade(saved.data);
        Object.assign(store, { data: saved.data, rev: saved.rev || 0, exportedRev: saved.exportedRev || 0, file: saved.file || '' });
        if (saved.data.version > Model.VERSION) {
          store.locked = true;
          store.problem = 'This data was saved by a newer version of the app. It is shown but not changed.';
        }
      } catch (e) {
        store.locked = true;
        store.problem = 'Your saved data can’t be read. It has been left as it is. Use Save in the ••• menu to keep a copy.';
      }
    }
    if (!store.data) store.data = Model.clone(sample);

    function persist(quiet) {
      if (store.locked || hold()) return false;
      try {
        storage.setItem(key, JSON.stringify({ data: stored(store.data), rev: store.rev, exportedRev: store.exportedRev, file: store.file }));
        store.problem = '';
        if (!quiet) saved();
        return true;
      } catch (e) {
        store.problem = 'Saving failed: storage is full or blocked. Save a copy now.' + freeUp(storage);
        return false;
      }
    }
    // hold() says why nothing may be changed just now.
    const refusal = () => store.locked ? store.problem : hold();
    store.change = (fn) => {
      if (refusal()) return refusal();
      const result = fn(store.data);
      store.rev++;
      // Storage full: the notes file still gets the change.
      if (!persist()) saved();
      return result;
    };
    store.dirty = () => store.rev !== store.exportedRev;
    // Takes what the files hold as your data. The browser's copy follows, and no file is written.
    store.use = (data) => {
      if (store.locked) return;
      store.data = data;
      persist(true);
    };
    // Data that can't be read is handed back as it is, never swapped for the sample.
    store.exportText = () => store.locked && store.raw ? store.raw : JSON.stringify({ game: id, ...(pack ? { pack } : {}), ...stored(store.data) }, null, 1);
    store.markExported = (name, rev = store.rev) => { if (name) store.file = name; store.exportedRev = rev; persist(true); };
    // What your notes file holds: your data and nothing of the game, so the file can stay private.
    store.notesText = () => JSON.stringify({ game: id, ...stored(store.data) }, null, 1) + '\n';
    // Opening a file replaces what's here. Returns a message if refused.
    store.openFile = (textIn, name) => {
      if (refusal()) return refusal();
      const problem = check(textIn);
      if (problem) return problem;
      const { game, pack: held, ...file } = JSON.parse(textIn);
      if (game !== undefined && game !== id) return 'That backup is for another game.';
      let d;
      try { d = Split.read(file, moves(), held && typeof held === 'object' && Array.isArray(held.characters) ? held : undefined); }
      catch (e) { return `That file is not an ${Model.APP.name} backup.`; }
      upgrade(d);
      const before = { data: store.data, file: store.file, rev: store.rev, exportedRev: store.exportedRev, problem: store.problem };
      store.data = d;
      store.file = name;
      store.exportedRev = ++store.rev;
      // Storage said no: what was here stays, on screen as well.
      if (!persist()) {
        Object.assign(store, before);
        return 'Not loaded: storage is full or blocked.' + freeUp(storage);
      }
      return '';
    };
    // Back to the sample, as on a first visit. It counts as a change, so a linked notes file follows:
    // the app keeps what was there first.
    // What Undo goes back to.
    store.snapshot = () => ({ data: Model.clone(store.data), file: store.file, rev: store.rev, exportedRev: store.exportedRev });
    store.restore = (s) => {
      if (refusal()) return refusal();
      Object.assign(store, s, { data: Model.clone(s.data) });
      if (!persist()) saved();
    };
    store.view = () => { try { return JSON.parse(storage.getItem(pref)) || {}; } catch (e) { return {}; } };
    store.setView = (v) => { try { storage.setItem(pref, JSON.stringify(v)); } catch (e) { /* view only */ } };
    return store;
  }

  const api = { create, adopt, keyOf, prefOf, KEY, PACKS_CHANGED, check, chosen, choose, openDb, shelf, hasData, capture, putBack, remove, freeUp, wipe };
  if (typeof module !== 'undefined') module.exports = api; else root.Store = api;
})(this);
  const isColors = (o) => !!o && typeof o === 'object' && Object.values(o).every((c) => /^#[0-9a-f]{6}$/i.test(c));
