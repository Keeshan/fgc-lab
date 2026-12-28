// Plain functions over the data. No DOM, no storage.
(function (root) {
  // The app's name. To rename the app, change it here.
  const APP = { name: 'FGC Lab', tagline: 'Matchup practice for fighting games' };
  const VERSION = 2;
  const GROUPS = ['Duck', 'Punish by frames', 'Block and throw', 'Unreactable lows and airbornes', 'Observe'];
  const empty = () => ({ version: VERSION, moves: [], groups: [], notes: [], unplaced: [], focus: [], progress: {} });
  const uid = () => 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const move = (m) => Object.assign({ id: uid(), by: '', vs: '', number: '', name: '', input: '', responses: [],
    group: '', notes: '', frames: {}, unconfirmed: false, mine: false, sample: false, drill: false }, m);

  // Your notes on their moves for this matchup, then those not tied to an opponent.
  const matchup = (data, me, them) => data.moves.filter((m) => m.by === them && (m.vs === me || !m.vs)).sort((a, b) => !a.vs - !b.vs);
  const text = (m) => [m.number, m.name, m.input, m.group, m.notes, m.by,
    ...m.responses.map((r) => r.text + ' ' + (r.alt || ''))].join(' ').toLowerCase();
  function search(moves, query, extra = () => '') {
    const words = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
    // Spaces inside inputs don't matter: "4,3>4" finds "4,3 > 4".
    const tight = (m) => m.input.toLowerCase().replace(/\s+/g, '');
    return moves.filter((m) => { const t = text(m) + ' ' + tight(m) + ' ' + extra(m).toLowerCase(); return words.every((w) => t.includes(w)); });
  }
  const sortBy = (rows, value, dir) => [...rows].sort((a, b) => {
    const x = value(a), y = value(b);
    return dir * (typeof x === 'number' && typeof y === 'number' ? x - y
      : String(x ?? '').localeCompare(String(y ?? ''), undefined, { numeric: true }));
  });

  // Unconfirmed moves are never drilled as fact.
  function toggleFocus(data, m) {
    const id = m && m.id;
    if (data.focus.includes(id)) { data.focus = data.focus.filter((f) => f !== id); return ''; }
    if (!m || m.unconfirmed) return 'Confirm this move before drilling it.';
    data.focus.push(id);
    return '';
  }
  // Practice sets: the ticked moves of one matchup, kept by name.
  const rekey = (set, turn) => { if (set.answers) set.answers = Object.fromEntries(Object.entries(set.answers).map(([id, v]) => [turn(id), v])); };

  // Commands written slightly differently still match: "4,3>4" and "4,3,4". Capitals mean a direction or button
  // is held, so "uf+4" and "UF+4" are two moves.
  const command = (s) => s.replace(/\s+/g, '').replace(/>/g, ',');
  // Items found by their command. Typed in the wrong case, a command still finds its move when only one can be
  // meant. key() is that move's command, matches() everything the typed text could mean.
  function byCommand(items, of) {
    const exact = new Map(), loose = new Map();
    for (const x of items) {
      const c = command(of(x)), low = c.toLowerCase();
      exact.set(c, x);
      loose.set(low, (loose.get(low) || new Set()).add(c));
    }
    const near = (c) => [...(loose.get(c.toLowerCase()) || [])];
    const key = (typed) => { const c = command(typed || ''); return exact.has(c) ? c : near(c).length === 1 ? near(c)[0] : null; };
    return { key, has: (t) => key(t) !== null, get: (t) => exact.get(key(t)),
      matches: (t) => { const c = command(t || ''); return exact.has(c) ? [exact.get(c)] : near(c).map((k) => exact.get(k)); } };
  }
  // The rows of a character's move list that typed text could mean, other ways of writing a command included.
  function meant(rows, typed) {
    const found = byCommand(rows, (r) => r[0]).matches(typed);
    return found.length ? found : rows.filter((r) => (r[13] || []).some((a) => command(a) === command(typed || '')));
  }
  // Data saved when capitals didn't count: an entry goes to the one move it can mean. Where a move is written
  // exactly that way it already has it. Nothing is deleted or written over.
  function recase(data, frames) {
    const known = new Map();
    const of = (c) => known.get(c) || known.set(c, byCommand(frames[c] || [], (r) => r[0])).get(c);
    for (const [c, entries] of Object.entries(data.frames || {})) {
      for (const [key, entry] of Object.entries(entries)) {
        for (const k of Object.keys(entry)) {
          const other = /^(after|punish)_(.+)$/.exec(k), to = other && of(other[2]).get(entry[k]);
          if (to) entry[k] = to[0];
        }
        const to = of(c).key(key);
        if (to && to !== key && !entries[to]) { entries[to] = entry; delete entries[key]; }
      }
    }
    // A command you typed in the wrong case takes the game's writing, where only one move can be meant.
    for (const m of data.moves || []) {
      const to = m.input && of(m.by).key(m.input);
      if (to && to !== command(m.input)) m.input = of(m.by).get(m.input)[0];
    }
    if (data.off) data.off = data.off.map((k) => {
      const p = k.split('|'), to = p.length === 4 && of(p[2]).key(p[3]);
      return to ? [p[0], p[1], p[2], to].join('|') : k;
    });
    return data;
  }

  // Where the move rows in `theirs` differ from `ours` in a value: the corrections that show the same, and how
  // many differences a correction can't hold (moves added or gone, names and notes).
  function corrections(ours, theirs) {
    const VALUES = [['level', 2], ['damage', 3], ['startup', 4], ['block', 5], ['hit', 6], ['counter', 7]];
    const frames = {};
    let left = 0;
    for (const [c, rows] of Object.entries(theirs)) {
      const was = new Map((ours[c] || []).map((r) => [command(r[0]), r]));
      for (const r of rows) {
        const old = was.get(command(r[0]));
        if (!old) { left++; continue; }
        was.delete(command(r[0]));
        for (const [k, i] of VALUES) {
          if ((r[i] || '') !== (old[i] || '')) ((frames[c] || (frames[c] = {}))[r[0]] || (frames[c][r[0]] = {}))[k] = r[i] || '';
        }
        if (r[1] !== old[1] || r[8] !== old[8]) left++;
      }
      left += was.size;
    }
    return { frames, left };
  }

  // A character's whole move list, with your own notes laid over the matching rows.
  // Returns [move, game data] pairs. Moves only the data knows are made here, not stored.
  function movelist(rows, mine, by, vs) {
    const left = [...mine], known = byCommand(rows, (r) => r[0]);
    const pairs = rows.map(([input, name, level, damage, startup, block, hit, counter, notes, tags, recovery, state, into, , extra]) => {
      // Yours written exactly first, then one typed in the wrong case that can only be this move.
      let i = left.findIndex((m) => command(m.input) === command(input));
      if (i < 0) i = left.findIndex((m) => known.key(m.input) === command(input));
      const own = i < 0 ? move({ id: ['f', by, vs, input].join(':'), by, vs, input, name }) : left.splice(i, 1)[0];
      return [own, { level, damage, startup, block, hit, counter, notes, tags, recovery, state, into, ...extra }];
    });
    return [...pairs, ...left.map((m) => [m])];
  }
  // Commands the game data now writes another way are rewritten in your data, only where one move fits.
  // Anything else is left as it is.
  function renamed(data, frames) {
    const known = new Map();
    const of = (c) => {
      if (!known.has(c)) {
        const rows = frames[c] || [], other = new Map();
        for (const r of rows) {
          for (const k of (r[13] || []).map(command)) other.set(k, other.has(k) && other.get(k) !== r[0] ? null : r[0]);
        }
        known.set(c, { rows: rows.length, now: byCommand(rows, (r) => r[0]), other: byCommand([...other], ([k]) => k) });
      }
      return known.get(c);
    };
    const now = (c, input) => (of(c).now.matches(input).length ? null : (of(c).other.get(input) || [])[1] || null);
    for (const m of data.moves) m.input = (m.input && now(m.by, m.input)) || m.input;
    // Commands typed inside your answers, in your own moves' new writing. Only what reads as a command.
    for (const m of data.moves) {
      const rewrite = (text) => (text || '').replace(/\S+/g, (word) => {
        const bare = word.replace(/^\(+|[,.;:)]+$/g, '');
        const to = /[1-4]/.test(bare) && /[a-z+,]/i.test(bare) && now(m.vs, bare);
        return to ? word.replace(bare, to) : word;
      });
      for (const r of m.responses) {
        if (r.text) r.text = rewrite(r.text);
        if (r.alt) r.alt = rewrite(r.alt);
      }
    }
    for (const [c, entries] of Object.entries(data.frames || {})) {
      for (const [key, entry] of Object.entries(entries)) {
        for (const k of Object.keys(entry)) {
          const other = /^(after|punish)_(.+)$/.exec(k);
          if (other) entry[k] = now(other[2], entry[k]) || entry[k];
        }
        const to = now(c, key);
        if (to && !entries[command(to)]) { entries[command(to)] = entry; delete entries[key]; }
      }
    }
    // A tick on a move you never wrote about is only its id: f, whose, against whom, command.
    const own = new Set(data.moves.map((m) => m.id));
    const tick = (id) => {
      const found = /^f:([^:]*):([^:]*):(.+)$/.exec(id);
      if (!found || own.has(id) || !of(found[1]).rows || of(found[1]).now.matches(found[3]).length) return id;
      const to = now(found[1], found[3]);
      if (to) return ['f', found[1], found[2], to].join(':');
      // No move is left to carry the tick, so it becomes one of yours.
      own.add(id);
      data.moves.push(move({ id, by: found[1], vs: found[2], input: found[3] }));
      return id;
    };
    data.focus = data.focus.map(tick);
    for (const set of data.sets || []) { rekey(set, tick); set.ids = set.ids.map(tick); }
    return data;
  }
  // A character or a command you rename in your own game takes your notes with it.
  function renameCharacter(data, old, next) {
    for (const m of data.moves) { if (m.by === old) m.by = next; if (m.vs === old) m.vs = next; }
    for (const x of [...data.notes, ...data.groups, ...(data.sets || [])]) { if (x.me === old) x.me = next; if (x.them === old) x.them = next; }
    for (const k of ['me', 'them']) if (data[k] === old) data[k] = next;
    if (data.frames && data.frames[old]) { data.frames[next] = data.frames[old]; delete data.frames[old]; }
    for (const entries of Object.values(data.frames || {})) {
      for (const entry of Object.values(entries)) {
        for (const kind of ['after_', 'punish_']) if (entry[kind + old] !== undefined) { entry[kind + next] = entry[kind + old]; delete entry[kind + old]; }
      }
    }
    for (const r of data.rules || []) {
      for (const moves of [r.when.moves, r.suggest.moves]) if (moves && moves[old]) { moves[next] = moves[old]; delete moves[old]; }
    }
    data.off = (data.off || []).map((k) => k.split('|').map((part, i) => i && part === old ? next : part).join('|'));
    reid(data);
    retick(data, (by, vs, input) => [by === old ? next : by, vs === old ? next : vs, input]);
  }
  // A move from the game data is known by whose it is, against whom and its command, so ticks follow a rename.
  function reid(data) {
    const ids = new Map();
    for (const m of data.moves) {
      if (!m.id.startsWith('f:')) continue;
      const id = ['f', m.by, m.vs, m.input].join(':');
      if (id !== m.id) { ids.set(m.id, id); m.id = id; }
    }
    const now = (id) => ids.get(id) || id;
    data.focus = data.focus.map(now);
    for (const set of data.sets || []) { rekey(set, now); set.ids = set.ids.map(now); }
    for (const [old, id] of ids) if (data.progress[old] !== undefined) { data.progress[id] = data.progress[old]; delete data.progress[old]; }
  }
  // A ticked game move is only an ID in focus, so a rename rewrites it there too.
  function retick(data, turn) {
    data.focus = [...new Set(data.focus.map((id) => {
      const f = /^f:([^:]*):([^:]*):(.+)$/.exec(id);
      return f ? ['f', ...turn(f[1], f[2], f[3])].join(':') : id;
    }))];
  }
  function renameMove(data, who, old, next) {
    const same = (s) => command(s || '') === command(old);
    for (const m of data.moves) if (m.by === who && same(m.input)) m.input = next;
    const entries = (data.frames || {})[who];
    if (entries && entries[command(old)]) { entries[command(next)] = entries[command(old)]; delete entries[command(old)]; }
    for (const r of data.rules || []) {
      for (const moves of [r.when.moves, r.suggest.moves]) if (moves && moves[who]) moves[who] = moves[who].map((c) => same(c) ? next : c);
    }
    data.off = (data.off || []).map((k) => { const p = k.split('|'); return p.length === 4 && p[2] === who && p[3] === command(old) ? [p[0], p[1], p[2], command(next)].join('|') : k; });
    reid(data);
    retick(data, (by, vs, input) => [by, vs, by === who && command(input) === command(old) ? next : input]);
  }
  function removeMove(data, id) {
    data.moves = data.moves.filter((m) => m.id !== id);
    data.focus = data.focus.filter((f) => f !== id);
    for (const set of data.sets || []) { set.ids = set.ids.filter((f) => f !== id); if (set.answers) delete set.answers[id]; }
    delete data.progress[id];
  }

  const api = { APP, VERSION, GROUPS, empty, uid, clone, move, matchup, search, sortBy, toggleFocus, command, byCommand, meant, recase, corrections, movelist, removeMove, renamed, renameCharacter, renameMove };
  if (typeof module !== 'undefined') module.exports = api; else root.Model = api;
})(this);
