// The one place your data is written and read: the game's files, the browser's copy and backups. No DOM, no
// storage, no file access.
// A move's facts are kept once, with its character. Your notes point to it by an ID that never changes, so a new
// command or name breaks nothing. The screens work with commands: write() turns them into IDs and read() turns
// them back. split() and join() do the same for a folder of files. scripts/packfile.py writes the same layout.
(function (root) {
  const Model = typeof module !== 'undefined' ? require('./model.js') : root.Model;
  const command = Model.command;
  // A correction of one of these replaces the value in the move itself.
  const VALUES = ['level', 'damage', 'startup', 'block', 'hit', 'counter'];
  // The version of a game pack. 1 had no move IDs.
  const FORMAT = 2;
  // What you keep on a move in its character file, and the app calls yours: [in the app, on the move].
  const KEPT = [['beatenBy', 'beatenBy'], ['checked', 'checked'], ['tried', 'tried'], ['fields', 'fields'], ['combo', 'combo'], ['key', 'key'],
    ['title', 'title'], ['num', 'number'], ['advice', 'advice'], ['mynote', 'myNote']];
  const MARKS = KEPT.map(([, k]) => k);
  const onMove = (k) => (KEPT.find(([a]) => a === k) || [k, k])[1];
  const inApp = (k) => (KEPT.find(([, b]) => b === k) || [k, k])[0];
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const same = (a, b) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
  const sorted = (v) => Array.isArray(v) ? v.map(sorted)
    : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v;
  const full = (m) => command((m.follows || '') + m.input);
  const bare = (o) => Object.keys(o).length === 0;

  // ---- what a move is beaten by: { duck: [{ hits }], sidestep: [{ side, hits }], interrupt: [{ frames, hits }] }.
  // Hits count from 1 and name the hit you beat. Anything empty is left out.
  // What is marked, one entry to a hit: [{ hit, side? frames? }].
  const marked = (beatenBy, action) => (((beatenBy || {})[action]) || []).flatMap(({ hits, ...detail }) => (hits || []).map((hit) => ({ ...detail, hit })))
    .sort((a, b) => a.hit - b.hit);
  // beatenBy with one hit of an action set to detail, or cleared where detail is null. undefined once nothing is left.
  function setMark(beatenBy, action, hit, detail) {
    const out = clone(beatenBy || {});
    const groups = (out[action] || []).map((g) => ({ ...g, hits: g.hits.filter((n) => n !== hit) }));
    if (detail) {
      const found = groups.find(({ hits, ...d }) => same(d, detail));
      if (found) found.hits = [...found.hits, hit].sort((a, b) => a - b);
      else groups.push({ ...detail, hits: [hit] });
    }
    const left = groups.filter((g) => g.hits.length);
    if (left.length) out[action] = left; else delete out[action];
    return bare(out) ? undefined : out;
  }
  // ---- results that depend on your character. Their keys name you: "sidestep Jin 3", "jab Jin 2", "punish Jin b+1,2".
  const items = (tried) => String(tried || '').split(';').filter((t) => t.includes('='));
  // Sidestep and interrupt results as saved before they named a character.
  const UNNAMED = /^(sidestep \d+|jab( \d+)?)=/;
  // Whose result it is, or '' for one that is true whoever you play. names: the game's characters, longest first.
  const whose = (result, names) => {
    const kind = /^(sidestep|jab|punish) /.exec(result);
    return (kind && names.find((n) => result.startsWith(`${kind[0]}${n} `))) || '';
  };
  // Drops, from data saved before results named your character, what doesn't: it can't be told whose it was.
  // Your marks go once; the flag write() leaves says that was done, so a mark you set since stays.
  function unnamed(data, done) {
    for (const entries of Object.values(data.frames || {})) {
      for (const [cmd, entry] of Object.entries(entries)) {
        if (entry.tried !== undefined) entry.tried = items(entry.tried).filter((t) => !UNNAMED.test(t)).join(';') || undefined;
        if (!done && entry.beatenBy) {
          const { sidestep, interrupt, ...rest } = entry.beatenBy;
          entry.beatenBy = bare(rest) ? undefined : rest;
        }
        for (const k of ['tried', 'beatenBy']) if (entry[k] === undefined) delete entry[k];
        if (bare(entry)) delete entries[cmd];
      }
    }
    return data;
  }
  const isMarks = (v) => !!v && typeof v === 'object' && !Array.isArray(v) && Object.values(v).every((groups) => Array.isArray(groups)
    && groups.every((g) => !!g && Array.isArray(g.hits) && g.hits.every((n) => Number.isInteger(n) && n >= 1)));
  // Two sets of marks together. Where both mark a hit for an action differently, over wins and lost() gets the other.
  function joinMarks(base, over, lost) {
    let out = base && clone(base);
    for (const action of Object.keys(over || {})) {
      for (const { hit, ...detail } of marked(over, action)) {
        const was = marked(out, action).find((m) => m.hit === hit);
        if (was) {
          const { hit: at, ...held } = was;
          if (!same(held, detail)) lost({ action, ...was });
        }
        out = setMark(out, action, hit, detail);
      }
    }
    return out;
  }
  // What you added to a move yourself: names and text.
  const isFields = (v) => !!v && typeof v === 'object' && !Array.isArray(v) && Object.values(v).every((t) => typeof t === 'string');
  // Two sets of them together, by name. over wins, and lost() gets what it replaced.
  function joinFields(base, over, lost) {
    const out = { ...(base || {}) };
    for (const [k, v] of Object.entries(over || {})) {
      if (Object.hasOwn(out, k) && out[k] !== v) lost({ [k]: out[k] });
      Object.defineProperty(out, k, { value: v, enumerable: true, writable: true, configurable: true });
    }
    return out;
  }
  const OLD = ['step', 'stepHit', 'intr', 'intrHit'];
  // Marks saved as step, stepHit, intr and intrHit ("interrupt after this hit"), put under beatenBy, in place.
  // level says how many hits the move has. What can't be read goes to lost() as it was.
  function upgradeMarks(o, level, lost) {
    if (!OLD.some((k) => o[k] !== undefined)) return o;
    const { step, stepHit, intr, intrHit } = o;
    for (const k of OLD) delete o[k];
    const number = (v) => /^\d+$/.test(v) && +v >= 1 ? +v : 0;
    const add = (action, hit, detail) => { o.beatenBy = setMark(o.beatenBy, action, hit, detail); };
    if (step !== undefined || stepHit !== undefined) {
      const hit = stepHit === undefined ? String(level || '').split(',').filter((l) => l.trim()).length : number(stepHit);
      if (step && hit) add('sidestep', hit, { side: step }); else lost({ step, stepHit });
    }
    if (intr !== undefined || intrHit !== undefined) {
      const after = intrHit === undefined ? 1 : number(intrHit);
      if (number(intr) && after) add('interrupt', after + 1, { frames: number(intr) }); else lost({ intr, intrHit });
    }
    return o;
  }
  const unread = (list, what) => (was) => {
    const text = `${what}: ${JSON.stringify(was)}`;
    if (!list.some((u) => u.text === text)) list.push({ id: Model.uid(), text, why: 'A mark that could not be read' });
  };
  // Every entry of your data that still has a mark under an old name.
  function upgradeData(data, pack) {
    for (const [c, entries] of Object.entries(data.frames || {})) {
      const moves = (((pack || {}).characters || []).find((x) => x.name === c) || {}).moves || [];
      for (const [cmd, entry] of Object.entries(entries)) {
        const move = moves.find((m) => full(m) === command(cmd));
        upgradeMarks(entry, entry.level || (move && move.level), unread(data.unplaced || (data.unplaced = []), `${c} ${cmd}`));
      }
    }
    return data;
  }

  // A name as a file name. The real name is kept inside the file.
  function slug(name) {
    const s = String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
      || 'x' + Array.from(String(name), (c) => c.codePointAt(0).toString(16)).join('-');
    // Names Windows keeps for itself, and the folder for matchups with no character of yours.
    return /^(con|prn|aux|nul|com\d|lpt\d|any)$/.test(s) ? s + '-x' : s;
  }

  // ---- move IDs. A move gets one from its command when it is first seen, and keeps it for good.
  function hash(text) {
    let h = 0x811c9dc5;
    for (const byte of new TextEncoder().encode(text)) h = Math.imul(h ^ byte, 0x01000193) >>> 0;
    return h.toString(36);
  }
  // Gives every move of the pack that lacks one its ID, in place.
  function ids(pack) {
    for (const c of (pack && pack.characters) || []) {
      const used = new Set(Object.keys(c.retired || {}));
      const missing = [];
      for (const m of c.moves) if (m.id && !used.has(m.id)) used.add(m.id); else missing.push(m);
      for (const m of missing) {
        const base = 'm' + hash(full(m));
        let id = base;
        for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
        used.add(id);
        m.id = id;
      }
    }
    return pack;
  }
  // A move taken out of the pack leaves its command behind, so notes that point to it still say what they meant.
  function retire(before, after) {
    ids(before);
    ids(after);
    for (const c of after.characters) {
      const was = before.characters.find((x) => x.name === c.name);
      if (!was) continue;
      const now = new Set(c.moves.map((m) => m.id));
      for (const m of was.moves) if (!now.has(m.id) && full(m)) (c.retired || (c.retired = {}))[m.id] = full(m);
    }
    return after;
  }
  // What is known of each character's moves, by ID and by command.
  function lookup(...packs) {
    const chars = new Map();
    for (const pack of packs) {
      for (const c of (ids(pack) || {}).characters || []) {
        const at = chars.get(c.name) || chars.set(c.name, { byId: new Map(), byCommand: new Map() }).get(c.name);
        for (const m of c.moves) {
          const cmd = full(m);
          if (!at.byId.has(m.id)) at.byId.set(m.id, { command: cmd, written: (m.follows || '') + m.input, name: m.name || '', number: m.number || '' });
          const same = at.byCommand.get(cmd) || at.byCommand.set(cmd, new Set()).get(cmd);
          same.add(m.id);
        }
        for (const [id, cmd] of Object.entries(c.retired || {})) if (!at.byId.has(id)) at.byId.set(id, { command: command(cmd), written: cmd, name: '', number: '' });
      }
    }
    const of = (c) => chars.get(c);
    // The one move a command means, or ''. A command two moves share points to neither.
    const idOf = (c, cmd) => {
      if (typeof cmd !== 'string' || !cmd) return '';
      if (cmd[0] === '#') return cmd.slice(1).replace(/!$/, '');
      const same = of(c) && of(c).byCommand.get(command(cmd));
      return same && same.size === 1 ? [...same][0] : '';
    };
    const fact = (c, id) => (of(c) && of(c).byId.get(id)) || null;
    return {
      of, idOf, fact,
      // A move named somewhere else: "#id" reads back as the move list writes the command, "#id!" without its
      // spaces. Written any other way, the text is kept as it is.
      ref: (c, cmd) => {
        const id = idOf(c, cmd), f = id && fact(c, id);
        if (!f) return cmd;
        return cmd === f.written ? '#' + id : cmd === f.command ? `#${id}!` : cmd;
      },
      command: (c, ref) => {
        if (typeof ref !== 'string' || ref[0] !== '#') return ref;
        const f = fact(c, idOf(c, ref));
        return !f ? ref : ref.endsWith('!') ? f.command : f.written;
      },
    };
  }

  // ---- your data as it is stored: by character and by matchup, with moves pointed to by ID.
  // data is what the screens work with. pack is the game, for its IDs.
  const TICK = /^f:([^:]*):([^:]*):(.+)$/;
  const inRules = (rules, turn) => rules.map((r) => {
    const out = clone(r);
    for (const part of [out.when, out.suggest]) for (const [c, list] of Object.entries((part && part.moves) || {})) part.moves[c] = list.map((x) => turn(c, x));
    return out;
  });
  const inOff = (keys, turn) => keys.map((k) => { const p = k.split('|'); return p.length === 4 ? [p[0], p[1], p[2], turn(p[2], p[3])].join('|') : k; });
  const rekey = (o, turn) => Object.fromEntries(Object.entries(o).map(([k, v]) => [turn(k), v]));
  const inId = (id, turn) => { const f = TICK.exec(id); return f ? `f:${f[1]}:${f[2]}:${turn(f[1], f[3])}` : id; };

  function write(data, pack) {
    const at = lookup(pack);
    const doc = { version: Model.VERSION, characters: {}, matchups: [], unplaced: clone(data.unplaced || []), waiting: [], settings: {} };
    const get = (o, k, make = () => ({})) => o[k] || (o[k] = make());
    const list = (o, k) => get(o, k, () => []);
    const who = (name) => get(doc.characters, name);
    const found = new Map();
    const matchup = (you, opponent) => {
      const key = JSON.stringify([you, opponent]);
      if (!found.has(key)) {
        const m = { you, opponent };
        Object.assign(m, clone(((data.kept || {}).matchups || {})[key] || {}));
        found.set(key, m);
        doc.matchups.push(m);
      }
      return found.get(key);
    };
    const names = (((pack || {}).characters) || []).map((x) => x.name).sort((a, b) => b.length - a.length);
    let marks = false;
    for (const [c, entries] of Object.entries(data.frames || {})) {
      for (const [cmd, entry] of Object.entries(entries)) {
        const id = at.idOf(c, cmd), facts = {}, picks = {};
        for (const [k, v] of Object.entries(entry)) {
          const mine = /^(punish|after)_(.+)$/.exec(k);
          if (mine) get(picks, mine[2])[mine[1] === 'punish' ? 'punish' : 'followups'] = at.ref(mine[2], v);
          else if (k === 'tried') {
            // Yours go in the matchup file; what is true for everyone stays with their character.
            const by = {};
            for (const t of items(v)) (by[whose(t, names)] || (by[whose(t, names)] = [])).push(t);
            for (const [you, list] of Object.entries(by)) {
              if (!you) facts.tried = list.join(';');
              else get(matchup(you, c), 'tried')[id ? `#${id}` : cmd] = list.join(';');
            }
          } else facts[onMove(k)] = v;
          if (k === 'beatenBy' && (v.sidestep || v.interrupt)) marks = true;
        }
        for (const [you, pick] of Object.entries(picks)) list(matchup(you, c), 'moves').push({ ...(id ? { move: id } : { command: cmd }), ...pick });
        if (Object.keys(facts).length) get(who(c), id ? 'moves' : 'byCommand')[id || cmd] = facts;
      }
    }
    // Where each of your records belongs.
    const where = new Map();
    for (const m of data.moves) {
      where.set(m.id, [m.vs || '', m.by || '']);
      const { by, vs, input, name, number, responses, ...rest } = m;
      const id = at.idOf(by, input), fact = id && at.fact(by, id), corrected = id && ((data.frames || {})[by] || {})[fact ? fact.command : input];
      const out = { ...rest, answer: clone(responses) };
      if (id) {
        out.move = id;
        if (input[0] !== '#' && (!fact || input !== fact.written)) out.written = input;
      } else if (input) out.command = input;
      // The move's own name and number are not written again.
      const known = { name: (corrected && corrected.title) || (fact && fact.name) || '', number: (corrected && corrected.num) || (fact && fact.number) || '' };
      if (!fact || name !== known.name) out.name = name;
      if (!fact || number !== known.number) out.number = number;
      // Not matched to a move yet, and still to be picked.
      if (!id && m.unconfirmed) doc.waiting.push({ ...out, by, vs });
      else if (!by) doc.waiting.push({ ...out, by, vs });
      else if (!vs) list(who(by), 'added').push(out);
      else {
        const all = list(matchup(vs, by), 'moves');
        const pick = id && all.findIndex((x) => x.id === undefined && x.move === id);
        // What you picked for this move goes on its first answer.
        if (id && pick >= 0) all[pick] = { ...out, ...all[pick] }; else all.push(out);
      }
    }
    for (const n of data.notes) {
      const { me, them, ...rest } = n, kind = n.kind === 'tips' ? 'tips' : 'notes';
      if (me && them) list(matchup(me, them), kind).push(rest);
      else if (them && me === '') list(who(them), kind).push(rest);
      else list(doc.settings, 'notes').push(clone(n));
    }
    const refId = (id) => inId(id, at.ref);
    for (const s of data.sets || []) {
      const { me, them, ids: picked, ...rest } = s;
      if (rest.answers) rest.answers = rekey(rest.answers, refId);
      if (me && them) list(get(matchup(me, them), 'practice'), 'sets').push({ ...rest, ids: picked.map(refId) });
      else list(doc.settings, 'sets').push({ ...s, ids: picked.map(refId) });
    }
    const place = (id) => {
      const f = TICK.exec(id), p = where.get(id) || (f && [f[2], f[1]]);
      return p && p[0] && p[1] ? get(matchup(...p), 'practice') : doc.settings;
    };
    for (const id of data.focus) list(place(id), 'ticks').push(refId(id));
    for (const [id, result] of Object.entries(data.progress || {})) get(place(id), 'results')[refId(id)] = result;
    const { version, moves, notes, unplaced, focus, progress, frames, sets, rules, off, groups, gameRules, kept, ...rest } = data;
    Object.assign(doc.settings, clone(rest));
    if (groups.length) doc.settings.groups = clone(groups);
    if (rules && rules.length) doc.settings.advice = inRules(rules, at.ref);
    if (off && off.length) doc.settings.off = inOff(off, at.ref);
    if (gameRules) doc.settings.rules = clone(gameRules);
    if (kept && kept.unplaced) doc.kept = clone(kept.unplaced);
    if (marks) doc.settings.cleared = 1;
    return doc;
  }

  const LOOSE = ['notes', 'sets', 'ticks', 'results'];
  const isDoc = (d) => !!d && Array.isArray(d.matchups);
  // What write() gave, as the screens work with it. Data saved before IDs is taken as it is.
  // other: a second pack to look an ID up in, such as the one a backup holds.
  function read(doc, pack, other) {
    if (!isDoc(doc)) {
      const old = clone(doc);
      if (old.version === 1) old.version = Model.VERSION;
      return unnamed(upgradeData(old, pack), old.cleared);
    }
    const at = lookup(pack, other);
    const data = Model.empty();
    data.version = doc.version;
    const { groups, advice, off, rules, notes, sets, ticks, results, ...rest } = clone(doc.settings || {});
    Object.assign(data, rest);
    if (groups) data.groups = groups;
    if (advice) data.rules = inRules(advice, at.command);
    if (off) data.off = inOff(off, at.command);
    if (rules) data.gameRules = rules;
    const entry = (c, cmd) => { const all = data.frames || (data.frames = {}), e = all[c] || (all[c] = {}); return e[cmd] || (e[cmd] = {}); };
    const keyFor = (c, x) => (x.move !== undefined ? at.command(c, `#${x.move}!`) : x.command);
    const refId = (id) => inId(id, at.command);
    const record = (x, by, vs) => {
      const { move: id, written, command: typed, answer, punish, followups, ...more } = x;
      const fact = id !== undefined ? at.fact(by, id) : null;
      const input = id === undefined ? typed || '' : !fact ? '#' + id : written !== undefined && command(written) === fact.command ? written : fact.written;
      const facts = fact ? (((data.frames || {})[by] || {})[fact.command] || {}) : {};
      data.moves.push({ ...more, by, vs, input, responses: answer || [],
        name: more.name !== undefined ? more.name : facts.title || (fact && fact.name) || '',
        number: more.number !== undefined ? more.number : facts.num || (fact && fact.number) || '' });
    };
    const note = (n, kind, me, them) => data.notes.push({ ...n, ...(n.kind || !kind ? {} : { kind }), me, them });
    const names = Object.keys(doc.characters || {});
    for (const c of names) {
      const it = doc.characters[c];
      for (const [kind, key] of [['moves', (id) => at.command(c, `#${id}!`)], ['byCommand', (cmd) => cmd]]) {
        for (const [k, facts] of Object.entries(it[kind] || {})) for (const [f, v] of Object.entries(facts)) entry(c, key(k))[inApp(f)] = v;
      }
    }
    // Facts first, so a record takes the name and number you gave its move.
    for (const c of names) {
      const it = doc.characters[c];
      for (const x of it.added || []) record(x, c, '');
      for (const n of it.tips || []) note(n, 'tips', '', c);
      for (const n of it.notes || []) note(n, '', '', c);
    }
    for (const m of doc.matchups) {
      const { you, opponent, tips, notes: written, moves: held, practice = {}, tried = {}, ...unknown } = m;
      if (Object.keys(unknown).length) ((data.kept || (data.kept = {})).matchups || (data.kept.matchups = {}))[JSON.stringify([you, opponent])] = clone(unknown);
      for (const x of held || []) {
        const key = keyFor(opponent, x);
        if (x.punish !== undefined) entry(opponent, key)['punish_' + you] = at.command(you, x.punish);
        if (x.followups !== undefined) entry(opponent, key)['after_' + you] = at.command(you, x.followups);
        if (x.id !== undefined) record(x, opponent, you);
      }
      for (const [at_, list] of Object.entries(tried)) {
        const e = entry(opponent, at_.startsWith('#') ? at.command(opponent, `${at_}!`) : at_);
        e.tried = [...new Set([...items(e.tried), ...items(list)])].join(';');
      }
      for (const n of tips || []) note(n, 'tips', you, opponent);
      for (const n of written || []) note(n, '', you, opponent);
      for (const s of practice.sets || []) (data.sets || (data.sets = [])).push({ ...s, me: you, them: opponent, ids: s.ids.map(refId), ...(s.answers ? { answers: rekey(s.answers, refId) } : {}) });
      data.focus.push(...(practice.ticks || []).map(refId));
      for (const [id, v] of Object.entries(practice.results || {})) data.progress[refId(id)] = v;
    }
    for (const x of doc.waiting || []) { const { by, vs, ...more } = x; record(more, by, vs); }
    for (const n of notes || []) data.notes.push(n);
    for (const s of sets || []) (data.sets || (data.sets = [])).push({ ...s, ids: s.ids.map(refId), ...(s.answers ? { answers: rekey(s.answers, refId) } : {}) });
    data.focus.push(...(ticks || []).map(refId));
    for (const [id, v] of Object.entries(results || {})) data.progress[refId(id)] = v;
    data.unplaced = clone(doc.unplaced || []);
    if (doc.kept) (data.kept || (data.kept = {})).unplaced = clone(doc.kept);
    return unnamed(upgradeData(data, pack), data.cleared);
  }

  // ---- a game as files.
  function split(pack, data = Model.empty(), screen) {
    pack = ids(clone(pack));
    const doc = write(data, pack);
    const files = {}, taken = new Map();
    // One slug for one name, numbered where two names would share it.
    const named = (name) => {
      const key = 'n:' + name;
      if (!taken.has(key)) {
        let s = slug(name), n = 2;
        const used = new Set(taken.values());
        while (used.has(s)) s = `${slug(name)}-${n++}`;
        taken.set(key, s);
      }
      return taken.get(key);
    };
    const names = pack.characters.map((c) => c.name);
    [...names].sort().forEach(named);
    const orphans = {};
    for (const c of pack.characters) {
      const { moves: facts, byCommand: loose, added, tips, notes } = doc.characters[c.name] || {};
      const left = { ...(facts || {}) };
      const file = { ...c, moves: c.moves.map(({ id, follows, input, ...m }) => {
        const mine = left[id] || {};
        delete left[id];
        const move = { id, ...(follows === undefined ? {} : { follows }), command: input, ...m };
        for (const [k, v] of Object.entries(mine)) if (VALUES.includes(k) && v === '') delete move[k]; else if (k === 'beatenBy') move[k] = joinMarks(move[k], v, (was) => doc.unplaced.push({ id: Model.uid(), text: `${c.name} ${(follows || '') + input} beatenBy: ${JSON.stringify(was)}`, why: 'Differed when your data was carried into the files' })); else if (k === 'fields') { move[k] = joinFields(move[k], v, (was) => doc.unplaced.push({ id: Model.uid(), text: `${c.name} ${(follows || '') + input} fields: ${JSON.stringify(was)}`, why: 'Differed when your data was carried into the files' })); for (const n of Object.keys(move[k])) if (move[k][n] === '') delete move[k][n]; if (!Object.keys(move[k]).length) delete move[k]; } else if (VALUES.includes(k) || MARKS.includes(k)) move[k] = v; else ((orphans[c.name] || (orphans[c.name] = { moves: {} })).moves[id] || (orphans[c.name].moves[id] = {}))[k] = v;
        return move;
      }) };
      if (pack.punishers && pack.punishers[c.name]) file.punishers = pack.punishers[c.name];
      if (added) file.added = added;
      if (tips) file.tips = tips;
      if (notes) file.notes = notes;
      files[`characters/${named(c.name)}.js`] = file;
      // A correction of a move that has gone, or of a command that means none or two.
      if (Object.keys(left).length || loose) {
        const o = orphans[c.name] || (orphans[c.name] = {});
        if (Object.keys(left).length) o.moves = { ...left, ...(o.moves || {}) };
        if (loose) o.byCommand = loose;
      }
    }
    for (const [name, it] of Object.entries(doc.characters)) if (!names.includes(name)) orphans[name] = it;
    for (const m of doc.matchups) files[`matchups/${named(m.you)}/vs-${named(m.opponent)}.js`] = m;

    const unplaced = { ...(doc.kept || {}) };
    if (doc.unplaced.length) unplaced.unplaced = doc.unplaced;
    if (doc.waiting.length) unplaced.waiting = doc.waiting;
    if (!bare(orphans)) unplaced.characters = orphans;
    // Notes, sets, ticks and results with no matchup are not settings.
    const settings = { ...doc.settings };
    for (const k of LOOSE) if (settings[k]) { unplaced[k] = settings[k]; delete settings[k]; }
    if (!bare(unplaced)) files['unplaced.js'] = unplaced;

    const { characters, punishers, pack: format, ...header } = pack;
    // Punisher lists for a name that has no character file stay with the game.
    const stray = Object.fromEntries(Object.entries(punishers || {}).filter(([c]) => !names.includes(c)));
    if (!bare(stray)) header.punishers = stray;
    files['game.js'] = { version: Model.VERSION, pack: FORMAT, ...header, ...(screen ? { screen } : {}), order: names,
      ...(bare(settings) ? {} : { settings }) };
    return files;
  }

  // Whether any file holds something of yours.
  const yours = (files) => Object.entries(files).some(([path, f]) => path.startsWith('matchups/') || path === 'unplaced.js' || path === 'settings.js'
    || (path === 'game.js' && !!(f.settings || (typeof f.pack === 'object' && (f.rules || f.off || f.gameRules))))
    || (path.startsWith('characters/') && (f.added || f.tips || f.notes || f.moves.some((m) => MARKS.some((k) => m[k] !== undefined)))));

  // Reads the files of a game, in this layout or the one before IDs.
  function join(files) {
    const game = clone(files['game.js'] || {});
    const paths = Object.keys(files).sort();
    const before = typeof game.pack === 'object';
    let header, screen, settings;
    if (before) {
      header = game.pack;
      screen = game.screen;
    } else {
      const { version, pack: format, screen: s, order, settings: held, ...more } = game;
      header = { pack: format || FORMAT, ...more };
      screen = s;
      settings = held;
    }
    const punishers = { ...(header.punishers || {}) };
    const found = new Map();
    const doc = { version: before ? Model.VERSION : game.version || Model.VERSION, characters: {}, matchups: [], unplaced: [], waiting: [], settings: settings || {} };
    // What the layout before held, in the shape the screens use.
    const old = Model.empty();
    const put = (c, cmd, k, v) => {
      const all = old.frames || (old.frames = {});
      const entries = all[c] || (all[c] = {});
      (entries[cmd] || (entries[cmd] = {}))[k] = v;
    };
    const held_ = [], lost = [];
    for (const path of paths.filter((p) => p.startsWith('characters/'))) {
      const { added, tips, notes, punishers: theirs, ...c } = clone(files[path]);
      if (theirs) punishers[c.name] = theirs;
      const mine = {};
      // A record written before IDs says whose it is; one written since is in its character's file.
      old.moves.push(...(added || []).filter((x) => x.by !== undefined));
      const now = (added || []).filter((x) => x.by === undefined);
      if (now.length) mine.added = now;
      if (tips) mine.tips = tips;
      if (notes) mine.notes = notes;
      c.moves = c.moves.map(({ command: cmd, ...m }) => {
        const move = cmd === undefined ? m : { ...m, input: cmd };
        const bad = unread(lost, `${c.name} ${full(move)}`);
        if (move.beatenBy !== undefined && !isMarks(move.beatenBy)) { bad({ beatenBy: move.beatenBy }); delete move.beatenBy; }
        upgradeMarks(move, move.level, bad);
        const held = {};
        for (const k of MARKS) if (move[k] !== undefined) { held[k] = move[k]; delete move[k]; }
        if (!bare(held)) held_.push([c.name, move, held]);
        return move;
      });
      found.set(c.name, c);
      doc.characters[c.name] = mine;
    }
    const order = game.order || [];
    const characters = [...order.filter((n) => found.has(n)), ...[...found.keys()].filter((n) => !order.includes(n))].map((n) => found.get(n));
    const pack = ids({ ...header, pack: FORMAT, characters });
    for (const [c, move, held] of held_) (doc.characters[c].moves || (doc.characters[c].moves = {}))[move.id] = held;

    const take = (f) => {
      old.moves.push(...(f.answers || []), ...(f.moves || []));
      old.notes.push(...(f.notes || []));
      old.unplaced.push(...(f.unplaced || []));
      old.focus.push(...(f.ticks || []));
      if (f.sets) old.sets = (old.sets || []).concat(f.sets);
      Object.assign(old.progress, f.results || {});
    };
    for (const path of paths.filter((p) => p.startsWith('matchups/'))) {
      const f = clone(files[path]);
      if (f.them === undefined) {
        if (typeof f.you !== 'string' || typeof f.opponent !== 'string') throw new Error(path);
        doc.matchups.push(f);
        continue;
      }
      take(f);
      for (const [cmd, entry] of Object.entries(f.frames || {})) for (const [k, v] of Object.entries(entry)) put(f.them, cmd, k, v);
      for (const [cmd, v] of Object.entries(f.advice || {})) put(f.them, cmd, 'advice', v);
      for (const kind of ['punish', 'after']) for (const [cmd, v] of Object.entries(f[kind] || {})) put(f.them, cmd, `${kind}_${f.me}`, v);
    }
    if (files['unplaced.js']) {
      const { unplaced, waiting, characters: orphans, moves, notes, ticks, sets, results, ...unknown } = clone(files['unplaced.js']);
      doc.unplaced = unplaced || [];
      doc.waiting = waiting || [];
      for (const [name, it] of Object.entries(orphans || {})) {
        const mine = doc.characters[name] || (doc.characters[name] = {});
        for (const [k, v] of Object.entries(it)) {
          if (Array.isArray(v)) mine[k] = [...(mine[k] || []), ...v];
          else for (const [at, facts] of Object.entries(v)) (mine[k] || (mine[k] = {}))[at] = { ...((mine[k] || {})[at]), ...facts };
        }
      }
      take({ moves });
      for (const [k, v] of Object.entries({ notes, ticks, sets, results })) if (v) doc.settings = { ...doc.settings, [k]: v };
      if (!bare(unknown)) doc.kept = unknown;
    }
    if (files['settings.js']) {
      const { version, notes, sets, ticks, results, groups, ...rest } = clone(files['settings.js']);
      take({ notes, sets, ticks, results });
      Object.assign(old, rest);
      if (groups) old.groups = groups;
    }
    if (before) {
      if (game.rules) old.rules = game.rules;
      if (game.off) old.off = game.off;
      if (game.gameRules) old.gameRules = game.gameRules;
    }
    const data = read(doc, pack);
    gather(data, old);
    upgradeData(data, pack);
    // What came from the layout before the matchup files is old too.
    unnamed(data, data.cleared);
    data.unplaced.push(...lost);
    if (!bare(punishers)) pack.punishers = punishers;
    return { pack, data, screen, ...(before && game.pack ? { old: true } : {}) };
  }
  // Adds what was read from the layout before. Something in both, after a half finished change over, is taken once.
  function gather(data, old) {
    const add = (name, key) => {
      if (!old[name] || !old[name].length) return;
      const all = data[name] || (data[name] = []);
      const seen = new Set(all.map(key));
      for (const x of old[name]) if (!seen.has(key(x))) all.push(x);
    };
    add('moves', (x) => x.id);
    add('notes', (x) => x.id || JSON.stringify(x));
    add('unplaced', (x) => x.id || x.text);
    add('focus', (x) => x);
    add('off', (x) => x);
    add('sets', (x) => JSON.stringify([x.name, x.me, x.them]));
    add('groups', (x) => JSON.stringify([x.id || x.name, x.me, x.them]));
    add('rules', (x) => x.id || JSON.stringify(x));
    for (const [c, entries] of Object.entries(old.frames || {})) {
      const all = data.frames || (data.frames = {}), mine = all[c] || (all[c] = {});
      for (const [cmd, e] of Object.entries(entries)) mine[cmd] = { ...e, ...(mine[cmd] || {}) };
    }
    Object.assign(data.progress, { ...old.progress, ...data.progress });
    const lists = ['version', 'moves', 'notes', 'unplaced', 'focus', 'off', 'sets', 'groups', 'rules', 'frames', 'progress'];
    for (const [k, v] of Object.entries(old)) if (!lists.includes(k) && data[k] === undefined) data[k] = v;
  }

  // ---- the text of a file: one item to a line, so a change is a one line change in git.
  const dump = (v) => JSON.stringify(v).replace(/</g, '\\u003c');
  const lines = (items, open, close) => items.length ? `${open}\n${items.join(',\n')}\n${close}` : open + close;
  function lay(v, depth) {
    if (depth < 2 && Array.isArray(v)) return lines(v.map(dump), '[', ']');
    if (depth < 2 && v && typeof v === 'object') return lines(Object.keys(v).filter((k) => v[k] !== undefined).map((k) => `${dump(k)}:${lay(v[k], depth + 1)}`), '{', '}');
    return dump(v);
  }
  const NOTES = {
    'Wavu Wiki': '// Frame data: Wavu Wiki (wavu.wiki). Game content belongs to Bandai Namco.\n',
    'SuperCombo Wiki': '// Move data: SuperCombo Wiki (wiki.supercombo.gg), CC BY-SA 4.0, and so is this file. Changed: markup removed and\n// values reshaped. Game content belongs to Capcom.\n',
  };
  // path is under js/packs/. source is the name of where the game's data came from, for its licence line.
  const text = (path, value, source) => `${/\/(characters\/|game\.js)/.test(path) && Object.prototype.hasOwnProperty.call(NOTES, source) ? NOTES[source] : ''}PackFiles.add(${dump(path)},\n${lay(value, 0)});\n`;
  const WRAPPER = /^(?:\/\/.*\r?\n)*PackFiles\.add\("(?:[^"\\]|\\.)*",\r?\n([\s\S]*)\);\s*$/;
  // The contents of a file, or null when it can't be read. Never run as code.
  function parse(content) {
    const found = WRAPPER.exec(content);
    if (!found) return null;
    try {
      const value = JSON.parse(found[1]);
      return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
    } catch (e) { return null; }
  }

  // ---- carrying over: what the files hold, with another copy of your data laid over it. Nothing is dropped:
  // where the two differ the other copy wins, and what the files held is listed as unplaced.
  function merge(held, other) {
    const out = clone(held);
    const replaced = (what, was) => {
      const text = `${what}: ${JSON.stringify(was)}`;
      if (!out.unplaced.some((u) => u.text === text)) out.unplaced.push({ id: Model.uid(), text, why: 'Differed when your data was carried into the files' });
    };
    const byKey = (name, key) => {
      if (!other[name]) return;
      const all = out[name] || (out[name] = []);
      for (const item of other[name]) {
        const at = all.findIndex((x) => key(x) === key(item));
        if (at < 0) all.push(clone(item));
        else if (!same(all[at], item)) { replaced(name, all[at]); all[at] = clone(item); }
      }
    };
    byKey('moves', (x) => x.id);
    byKey('notes', (x) => x.id || JSON.stringify(x));
    byKey('sets', (x) => JSON.stringify([x.name, x.me, x.them]));
    byKey('groups', (x) => JSON.stringify([x.id || x.name, x.me, x.them]));
    byKey('rules', (x) => x.id || JSON.stringify(x));
    byKey('unplaced', (x) => x.text);
    for (const name of ['focus', 'off']) if (other[name]) out[name] = [...new Set([...(out[name] || []), ...other[name]])];
    const fill = (into, from, label) => {
      for (const [k, v] of Object.entries(from)) {
        if (into[k] === undefined) into[k] = clone(v);
        else if (k === 'fields') into[k] = joinFields(into[k], v, (was) => replaced(`${label}${k}`, was));
        else if (k === 'beatenBy') into[k] = joinMarks(into[k], v, (was) => replaced(`${label}${k}`, was));
        else if (!same(into[k], v)) { replaced(`${label}${k}`, into[k]); into[k] = clone(v); }
      }
    };
    fill(out.progress, other.progress || {}, 'result of ');
    for (const [c, entries] of Object.entries(other.frames || {})) {
      const all = out.frames || (out.frames = {}), mine = all[c] || (all[c] = {});
      for (const [cmd, entry] of Object.entries(entries)) fill(mine[cmd] || (mine[cmd] = {}), entry, `${c} ${cmd} `);
    }
    const lists = ['moves', 'notes', 'sets', 'groups', 'rules', 'unplaced', 'focus', 'off', 'progress', 'frames', 'version'];
    fill(out, Object.fromEntries(Object.entries(other).filter(([k]) => !lists.includes(k))), '');
    return out;
  }

  // An older copy of the game, a one-file one or the browser's, laid over the game as it is now.
  function mergeMoves(pack, old, data) {
    const out = clone(pack);
    const differed = (what, was) => data.unplaced.push({ id: Model.uid(), text: `${what}: ${JSON.stringify(was)}`, why: 'Differed when your data was carried into the files' });
    // Every field the older copy has is taken, and what it replaces is listed.
    const take = (into, from, skip, label) => {
      for (const [k, v] of Object.entries(from)) {
        if (skip.includes(k) || v === undefined || same(into[k] ?? null, v)) continue;
        if (into[k] !== undefined) differed(label(k), into[k]);
        into[k] = clone(v);
      }
    };
    // Where the game's data came from stays as it is now: the older date would be wrong.
    take(out, old, ['characters', 'punishers', 'pack', 'id', ...(out.source ? ['source'] : [])], (k) => `${k} of the game`);
    if (old.punishers) take(out.punishers || (out.punishers = {}), old.punishers, [], (who) => `${who} punisher list`);
    for (const c of old.characters) {
      const now = out.characters.find((x) => x.name === c.name);
      if (!now) { out.characters.push(clone(c)); continue; }
      take(now, c, ['name', 'moves'], (k) => `${c.name} ${k}`);
      for (const each of c.moves) {
        const m = upgradeMarks(clone(each), each.level, unread(data.unplaced, `${c.name} ${full(each)}`));
        const at = now.moves.findIndex((x) => full(x) === full(m));
        // The move keeps the ID it has here.
        const { id, ...theirs } = m;
        if (at < 0) { now.moves.push(clone(m)); continue; }
        const { id: kept, ...here } = now.moves[at];
        if (here.beatenBy || theirs.beatenBy) {
          const both = joinMarks(here.beatenBy, theirs.beatenBy, (was) => differed(`${c.name} ${full(m)} beatenBy`, was));
          theirs.beatenBy = both;
        }
        if (here.fields && theirs.fields) theirs.fields = joinFields(here.fields, theirs.fields, (was) => differed(`${c.name} ${full(m)} fields`, was));
        if (!same(here, theirs)) {
          differed(`${c.name} move`, now.moves[at]);
          now.moves[at] = { ...(kept ? { id: kept } : {}), ...clone(theirs) };
        }
      }
    }
    return out;
  }

  // Whether a correction is waiting to be written into its move.
  const unfolded = (pack, data) => Object.entries(data.frames || {}).some(([c, entries]) => {
    const found = pack.characters.find((x) => x.name === c);
    return !!found && Object.entries(entries).some(([cmd, e]) => VALUES.some((k) => e[k] !== undefined) && found.moves.filter((m) => full(m) === cmd).length === 1);
  });
  // A short mark of a file's text, to tell whether it changed since it was shipped. 
  function mark(content) {
    let h = 0x811c9dc5;
    for (const byte of new TextEncoder().encode(content.replace(/\r\n/g, '\n'))) h = Math.imul(h ^ byte, 0x01000193) >>> 0;
    return h.toString(16).padStart(8, '0');
  }
  // js/packs/files.js: a page opened from disk can't list a folder, so this names the files to load.
  const list = (paths) => `PackFiles.load([\n${[...paths].sort().map(dump).join(',\n')}\n]);\n`;
  // The same file says whose moves each character file holds, and what each game is called.
  const named = (content) => {
    const found = /PackFiles\.named\((\{[\s\S]*?\}),\s*(\{[\s\S]*?\})\);/.exec(content || ''), held = /PackFiles\.yours\((\[[\s\S]*?\])\);/.exec(content || '');
    return { names: found ? JSON.parse(found[1]) : {}, titles: found ? JSON.parse(found[2]) : {}, holds: held ? JSON.parse(held[1]) : [] };
  };
  const listed = (content) => { const found = /PackFiles\.load\((\[[\s\S]*?\])\);/.exec(content || ''); return found ? JSON.parse(found[1]) : []; };

  // ---- the example matchup that comes with the app. It is shown while you have nothing of your own there, and
  // is written to a file only once you change or tick something in it.
  // In the order of their IDs: storing them moves a few about.
  const byId = (a, b) => String(a.id).localeCompare(String(b.id));
  const about = (data, { by, vs }) => ({
    moves: data.moves.filter((m) => m.by === by && m.vs === vs).sort(byId),
    notes: data.notes.filter((n) => n.them === by && n.me === vs).sort(byId),
  });
  const exampleAt = (example) => ({ by: example.them, vs: example.me });
  function withExample(data, example) {
    const held = about(data, exampleAt(example));
    if (held.moves.length || held.notes.length) return data;
    return { ...data, moves: [...data.moves, ...clone(example.moves)], notes: [...data.notes, ...clone(example.notes)] };
  }
  function withoutExample(data, example) {
    const at = exampleAt(example), held = about(data, at), ids = new Set(example.moves.map((m) => m.id));
    const used = (id) => ids.has(id) || id.startsWith(`f:${at.by}:${at.vs}:`);
    const touched = !same(held.moves, [...example.moves].sort(byId)) || !same(held.notes, [...example.notes].sort(byId)) || data.focus.some(used)
      || (data.sets || []).some((s) => s.them === at.by && s.me === at.vs) || Object.keys(data.progress).some(used);
    return touched ? data : { ...data, moves: data.moves.filter((m) => !held.moves.includes(m)), notes: data.notes.filter((n) => !held.notes.includes(n)) };
  }

  // Earlier versions came with starter notes, which a browser kept as your data. Those you never changed, ticked
  // or practised are taken out. Each is known by a mark of what it said, not by its words.
  const STARTER = new Map('s17:15gvxh4 s26:1mnbvv9 s29:1mnbvv9 s14:j2c65 s16:1fsiiwm s8:1xdx433 s24:1xdx433 s48:12687yr s49:1xdx433 s83:1xdx433 s28:e1yp3u s31:e1yp3u s38:k63n9a s85:1ys41ts s75:ym5f4m s6:1ceuuc4 s12:1grumic s-glossary0:4pg0c6 s-glossary1:43t7u8 s-rules0:e2kxkf s-rules1:1ke8gv6 s-rules2:qiz1k2 s-rules3:52e54t s-rules4:xx3dl0 s-lessons0:3etspu s-lessons1:2j31xm s-lessons2:zffwn1 s-lessons3:1xso18z s-lessons4:1ib5v86'.split(' ').map((s) => s.split(':')));
  const fnv = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.codePointAt(0), 16777619) >>> 0; return h.toString(36); };
  function withoutStarter(data, marks = STARTER) {
    const used = new Set([...data.focus, ...Object.keys(data.progress), ...(data.sets || []).flatMap((s) => s.ids || [])]);
    const untouched = (id, said) => marks.get(id) === fnv(said) && !used.has(id);
    const moves = data.moves.filter((m) => !(m.sample && m.by === 'Law' && m.vs === 'Jin'
      && untouched(m.id, JSON.stringify([m.group, m.responses.map((r) => [r.text, r.alt || '']), m.notes || '', m.frames, m.unconfirmed]))));
    const notes = data.notes.filter((n) => !(n.sample && n.them === 'Law' && n.me === 'Jin' && untouched(n.id, n.text)));
    return moves.length === data.moves.length && notes.length === data.notes.length ? data : { ...data, moves, notes };
  }

  const api = { withoutStarter, FORMAT, ids, retire, write, read, isDoc, withExample, withoutExample, split, join, yours, slug, text, parse, merge, mergeMoves, same, sorted, unfolded, mark, list, listed, named, VALUES, MARKS, marked, setMark, isMarks, isFields };
  if (typeof module !== 'undefined') module.exports = api; else root.Split = api;
})(this);
