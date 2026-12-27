// Advice every game gets: punish when minus, and how to block. No sidestep, stance or string advice.
// It has the same names as tekken8/suggest.js, which is Tekken 8's rulebook, so the screens can use either.
(function (root) {
  const { command, byCommand } = typeof module !== 'undefined' ? require('../../core/model.js') : root.Model;
  const levels = (s) => (s || '').toLowerCase().split(',').map((x) => x.trim()).filter(Boolean);
  // Frames as one plain number. Anything else, such as "3+8" or "210 (total)", is unknown and never guessed.
  const startup = (s) => { const m = /^\s*(\d+)~?\s*$/.exec(s || ''); return m ? +m[1] : null; };
  // Hits added up: "400x2" is 800. What is in brackets is another case and is left out.
  const damage = (s) => (String(s || '').replace(/\([^)]*\)|\[[^\]]*\]/g, '').match(/\d+(x\d+)?/g) || [])
    .reduce((sum, part) => sum + part.split('x').reduce((a, b) => a * b, 1), 0);
  // Every value on block that carries a sign, or is 0. "-9(-4)" gives both: the worst case for you counts.
  function onBlock(s) {
    const found = String(s || '').match(/(?<![A-Za-z\d])([+-]\d+|0(?!\d))/g);
    if (!found) return null;
    const values = found.map(Number);
    return { safe: values.some((v) => v >= 0), minus: -Math.max(...values), worst: Math.min(...values), text: String(s).trim() };
  }
  const WORDS = { m: 'Block it', oh: 'Block standing', l: 'Block low', t: 'Break the throw' };
  function plainStop(level) {
    const hit = levels(level);
    if (!hit.length) return '';
    if (hit.every((l) => l === 't')) return WORDS.t;
    if (hit.includes('oh') && hit.includes('l')) return 'Block low, and stand for the overhead';
    return WORDS[hit.includes('l') ? 'l' : hit.includes('oh') ? 'oh' : 'm'];
  }
  const named = (name, input) => name ? `${name} (${input})` : input;
  // Your moves, as the fields advice needs.
  const read = (rows) => rows.map((r) => ({ input: r[0], name: r[1], level: levels(r[2]), damage: damage(r[3]), frames: startup(r[4]),
    block: r[5], notes: r[8] || '', tags: ` ${r[9] || ''} `, extra: r[14] || {} }));
  const is = (move, tag) => move.tags.includes(` ${tag} `);
  const pickOf = (yours, pick) => {
    if (!pick) return null;
    const row = byCommand(yours, (r) => r[0]).get(pick);
    return { input: pick, name: (row || [])[1] || '', why: 'your pick' };
  };

  // The least a move must leave them behind before anything can punish it.
  // guard: how each of a made game's levels is blocked. mechanics, stances: what that game has.
  function rulebook({ fastest = 1, starter = () => false, usable = () => true, guard, mechanics = [], stances = [] } = {}) {
    // A made game names its own levels, and says how each is blocked.
    const how = guard && Object.fromEntries(guard.map(([name, block]) => [String(name).toLowerCase(), block]));
    const throwing = (hit) => hit.length > 0 && hit.every((l) => how ? how[l] === 'none' : l === 't');
    const stop = !how ? plainStop : (level) => {
      const kinds = levels(level).map((l) => how[l]);
      if (!kinds.length || kinds.some((k) => !k)) return '';
      if (kinds.every((k) => k === 'none')) return mechanics.includes('throws') ? 'Break the throw' : 'It can’t be blocked';
      if (kinds.includes('crouch') && kinds.includes('stand')) return 'Block low, and stand for the high';
      return kinds.includes('crouch') ? 'Block crouching' : kinds.includes('stand') ? 'Block standing' : 'Block it';
    };
    const stanced = (input) => stances.some((s) => input.toLowerCase().startsWith(s.toLowerCase() + '.'));
    const punishable = ({ level, block }) => {
      const b = onBlock(block);
      return !!b && !b.safe && b.minus >= fastest && !throwing(levels(level));
    };
    // Your moves that start in time: those that lead into a combo first, then the most damage.
    const punishers = (yours, minus) => read(yours)
      .filter((m) => m.frames !== null && m.frames <= minus && m.damage > 0 && !(how ? throwing(m.level) : m.level.includes('t')) && !stanced(m.input) && usable(m))
      .sort((a, b) => starter(b) - starter(a) || b.damage - a.damage || a.frames - b.frames)
      .map((m) => ({ input: m.input, name: m.name, frames: m.frames, starter: starter(m) }));
    function suggest(their, yours, own = {}) {
      const off = own.off || new Set(), used = new Set();
      // True when the rule is on; either way it is noted as having had something to say.
      const on = (id) => { used.add(id); return !off.has(id); };
      const block = onBlock(their.block), pick = pickOf(yours, own.pick), hit = levels(their.level);
      const res = { hints: [], crushes: [], punishes: [], pick, listed: [], throws: [], note: '', minus: null, first: stop(their.level), used };
      // In a made game the blocking and stepping advice are rules of their own.
      if (how) {
        if (res.first === 'Break the throw') { if (!on('break')) res.first = ''; } else if (res.first && !on('guard')) res.first = '';
        // stp:SSL, stp:SWL and the like name a side; stp:SS is either.
        const side = mechanics.includes('sidestep') && /(?:^| )stp:s[sw]([lr])?(?= |$)/i.exec(their.tags || '');
        if (side && on('step')) res.hints.push(`Sidestep ${!side[1] ? 'either way' : side[1].toLowerCase() === 'l' ? 'left' : 'right'}`);
      }
      if (!block || throwing(hit)) return res;
      if (!block.safe) res.minus = block.minus;
      if (punishable(their)) {
        const fit = punishers(yours, block.minus);
        if (fit.length && !on('punish')) return res;
        res.all = fit.map((m) => m.input);
        res.punishes = fit.slice(0, 3).map((m) => ({ ...m, why: `${block.text} on block, yours starts in ${m.frames}${m.starter ? ' and can be cancelled' : ''}` }));
        if (!res.punishes.length && !pick) res.note = `${block.text} on block: none of yours is fast enough`;
      } else if (block.worst > 0) res.note = `${block.text} on block: they move first`;
      else if (!pick) res.note = `${block.text} on block: safe, don’t punish`;
      return res;
    }
    function reason(their, { punishes, pick, note, minus }) {
      if (pick) return { label: 'Your punish pick', text: '' };
      const best = punishes[0];
      if (best) {
        return { label: 'Best punish', text: `You have ${minus} frames after blocking. ${named(best.name, best.input)} starts in ${best.frames}${best.starter ? ' and can be cancelled into a combo' : ''}. Distance isn’t judged: it may not reach.` };
      }
      return note ? { label: 'Why', text: `${note}.` } : null;
    }
    function doThis(their, { punishes, pick, first }) {
      const best = pick || punishes[0];
      return best ? `${first || stop(their.level) || 'Block it'}, then punish with ${named(best.name, best.input)}` : first;
    }
    const knocksDown = (onHit) => /\bH?KD\b/.test(onHit || '');
    function refs(text, rows) {
      const known = byCommand(rows, (r) => r[0]);
      const words = (text || '').split(/\s+/).map((w) => w.replace(/^\(+|[,.;:)]+$/g, ''));
      return [...new Set(words.map(known.key).filter((k) => k !== null))].map(known.get)
        .map(([input, name, level, , frames, block, hit]) => ({ input, name, level, startup: frames, block, down: knocksDown(hit) }));
    }
    function learnRank({ damage: dmg, startup: frames, block }) {
      const b = onBlock(block), quick = startup(frames);
      const safe = damage(dmg) > 0 && !!b && b.worst >= -3;
      const group = safe && quick !== null && quick <= 7 ? 1 : safe ? 2 : damage(dmg) >= 800 ? 3 : 4;
      return group * 1000 + (quick === null ? 999 : quick);
    }
    // Tekken's ducking, stepping, string and grounded advice has no place here.
    const none = () => [];
    return { suggest, reason, doThis, stop, punishable, refs, learnRank, damage, startup, onBlock, levels, read, is, named, knocksDown,
      evade: none, stops: none, grounded: none, followups: () => null, REACT: 24,
      COMMON: ['Block standing', 'Block crouching', 'Jump', 'Backdash', 'Walk back'] };
  }

  // The advice for a game you made or loaded that follows no preloaded one.
  const of = ({ levels: guard, mechanics, stances } = {}) => rulebook({ guard: guard && guard.length ? guard : undefined, mechanics, stances });
  // A preloaded game's rulebook, where you changed how one of its levels is blocked or added a level: moves of
  // those levels are blocked the way you said. Everything else stays the rulebook's own.
  function relevel(book, original, yours, mechanics) {
    const was = Object.fromEntries(original);
    const changed = (yours || []).filter(([name, block]) => was[name.toLowerCase()] !== block).map(([name]) => name.toLowerCase());
    if (!changed.length) return book;
    const mine = of({ levels: Object.entries({ ...was, ...Object.fromEntries(yours.map(([n, b]) => [n.toLowerCase(), b])) }), mechanics });
    const touched = (level) => levels(level).some((l) => changed.includes(l)) ? mine.stop(level) : '';
    return { ...book,
      stop: (level) => touched(level) || book.stop(level),
      suggest: (their, ...more) => {
        const res = book.suggest(their, ...more), said = touched(their.level);
        if (said && (res.first === undefined || res.first === book.stop(their.level))) res.first = said;
        return res;
      } };
  }
  const api = { ...rulebook(), rulebook, of, relevel };
  if (typeof module !== 'undefined') module.exports = api; else (root.Rulebooks = root.Rulebooks || {}).shared = api;
})(this);
