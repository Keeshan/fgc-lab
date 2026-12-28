// Keeps the games in the files: reads them, carries older copies of your data in once, writes only what changed,
// and writes nothing over a file that changed outside the app. No DOM, no storage.
(function (root) {
  const node = typeof module !== 'undefined';
  const Split = node ? require('./split.js') : root.Split;
  const Model = node ? require('./model.js') : root.Model;
  const PACKS = 'js/packs', LIST = `${PACKS}/files.js`;
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const shape = (value) => JSON.stringify(Split.sorted(value));

  function create(files, { listed = [] } = {}) {
    // Per game: each file as it was last read or written, by its path under js/packs/.
    const seen = new Map();
    const changed = new Set();
    let chain = Promise.resolve();
    const queue = (work) => (chain = chain.then(work, work));

    // The games that have a folder.
    async function games() {
      return (await files.list(PACKS)).filter((p) => /^js\/packs\/[a-z0-9-]+\/game\.js$/.test(p)).map((p) => p.split('/')[2]);
    }
    // { pack, data, screen, yours } of a game, { error: path } for a file that can't be read, or null.
    async function load(id) {
      const held = new Map(), values = {};
      for (const path of await files.list(`${PACKS}/${id}`)) {
        const name = path.slice(PACKS.length + 1);
        if (!name.endsWith('.js')) continue;
        const content = await files.read(path);
        const value = content === null ? null : Split.parse(content);
        if (!value) return { error: path };
        held.set(name, { content, shape: shape(value) });
        values[name.slice(id.length + 1)] = value;
      }
      if (!values['game.js']) return null;
      // A character the game lists with no file means something is missing: nothing is written until it's back.
      const names = new Set(Object.entries(values).filter(([n]) => n.startsWith('characters/')).map(([, v]) => v.name));
      const gone = (values['game.js'].order || []).find((n) => !names.has(n));
      if (gone !== undefined) return { error: `${PACKS}/${id}/characters/${Split.slug(gone)}.js` };
      let joined;
      try { joined = Split.join(values); } catch (e) { return { error: `${PACKS}/${id}` }; }
      seen.set(id, held);
      return { ...joined, yours: Split.yours(values) };
    }

    // What the files of a game would hold. Worked out at once, so later typing doesn't get in.
    function plan(id, pack, data, screen) {
      const source = (pack.source || {}).name;
      return Object.entries(Split.split(pack, data, screen)).map(([name, value]) => {
        const path = `${id}/${name}`;
        return [path, { shape: shape(value), content: Split.text(path, value, source) }];
      });
    }
    // Writes what differs. { state: 'saved' | 'ask' | 'failed', path }.
    async function put(id, next, force) {
      const held = seen.get(id) || new Map(), writes = [];
      let path = '';
      try {
        const names = new Set(next.map(([name]) => name));
        for (const [name, file] of next) if (!held.has(name) || held.get(name).shape !== file.shape) writes.push([name, file]);
        for (const name of held.keys()) if (!names.has(name)) writes.push([name, null]);
        // Everything is looked at before anything is written.
        for (const [name, file] of writes) {
          path = `${PACKS}/${name}`;
          const now = await files.read(path), was = held.has(name) ? held.get(name).content : null;
          const theirs = now === null ? null : Split.parse(now);
          if (!force && now !== was && !(file && theirs && shape(theirs) === file.shape)) return { state: 'ask', path };
        }
        seen.set(id, held);
        for (const [name, file] of writes) {
          path = `${PACKS}/${name}`;
          if (!file) {
            await files.remove(path);
            held.delete(name);
          } else {
            // A file checked out with Windows line ends keeps them.
            const windows = held.has(name) && held.get(name).content.includes('\r\n');
            const content = windows ? file.content.replace(/\n/g, '\r\n') : file.content;
            await files.write(path, content);
            held.set(name, { content, shape: file.shape });
          }
          changed.add(path);
        }
        if (writes.length && listed.includes(id)) { path = LIST; await relist(); }
        return { state: 'saved', path: '' };
      } catch (e) {
        return { state: 'failed', path };
      }
    }
    // The list the browser loads from, for the preloaded games.
    async function relist() {
      const paths = [];
      for (const id of listed) for (const p of await files.list(`${PACKS}/${id}`)) if (p.endsWith('.js')) paths.push(p.slice(PACKS.length + 1));
      const was = await files.read(LIST), next = Split.list(paths);
      if (was !== null && JSON.stringify(Split.listed(was)) === JSON.stringify(Split.listed(next))) return;
      await files.write(LIST, next);
      changed.add(LIST);
    }
    const save = (id, pack, data, screen, force) => {
      const next = plan(id, pack, data, screen);
      return queue(() => put(id, next, force));
    };

    // ---- carrying in older copies of your data, once each.
    // The notes files of before, not yet carried in.
    async function oldNotes(id, done) {
      const found = [];
      for (const path of [`../notes/${id}.notes.json`, `notes/${id}.notes.json`]) {
        const content = await files.read(path);
        if (content === null || !content.trim()) continue;
        const key = `notes/${id}.notes.json@${Split.mark(content)}`;
        if (done.includes(key) || found.some((f) => f.key === key)) continue;
        try {
          const { game, pack, ...data } = JSON.parse(content);
          if ((game || 'tekken8') === id) found.push({ key, path, data });
        } catch (e) { found.push({ key: null, path }); }
      }
      return found;
    }
    // A game file of before: js/packs/<id>-moves.js or <id>.json.
    async function oldGame(id) {
      for (const path of [`../js/packs/${id}-moves.js`, `js/packs/${id}-moves.js`, `../js/packs/${id}.json`, `js/packs/${id}.json`]) {
        const content = await files.read(path);
        if (content === null) continue;
        const found = /\bconst moves = (\{[\s\S]*\});\r?\n\s*if \(typeof module/.exec(content);
        try {
          const pack = JSON.parse(found ? found[1] : content);
          if (pack && [1, 2].includes(pack.pack) && pack.id === id && Array.isArray(pack.characters)) return { path, pack, key: `${path.replace('../', '')}@${Split.mark(content)}` };
        } catch (e) { /* not a game file: left where it is */ }
      }
      return null;
    }
    // The old one-file games you made.
    async function oldPacks() {
      const found = new Set();
      for (const path of [...await files.list('js/packs'), ...await files.list('../js/packs')]) {
        const name = /^(?:\.\.\/)?js\/packs\/([a-z0-9-]+)\.json$/.exec(path);
        if (name) found.add(name[1]);
      }
      return [...found];
    }

    return { games, load, save, plan, oldNotes, oldGame, oldPacks, changed: () => [...changed].sort() };
  }

  // Lays older copies over what the files hold. sources: [{ pack?, data? }], the last one winning.
  function carry(pack, data, sources) {
    let next = clone(data), game = pack;
    for (const source of sources) {
      if (source.data) next = Split.merge(next, { ...Model.empty(), ...Split.read(source.data, game, source.pack), version: next.version });
      if (source.pack) game = Split.mergeMoves(game, source.pack, next);
    }
    return { pack: game, data: next };
  }

  const api = { create, carry };
  if (node) module.exports = api; else root.Sync = api;
})(this);
