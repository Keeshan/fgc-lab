// Tekken 8 offence: four of your moves to practise, picked from frame data, and the basics they train.
// A pick is only the best on paper: reach and how hard a move is to do are not judged.
(function (root) {
  const startup = (s) => { const m = /^\s*i?(\d+)/.exec(s || ''); return m ? +m[1] : null; };
  const damage = (s) => (String(s || '').replace(/\([^)]*\)|\[[^\]]*\]/g, '').match(/\d+/g) || []).reduce((a, b) => a + +b, 0);
  // The worst last value on block. Null where the data has none.
  const onBlock = (s) => { const found = String(s || '').split(',').pop().match(/[+-]?\d+/); return found ? +found[0] : null; };
  const floors = (s) => /\d\s*[ad](?![a-z])/i.test(s || '');
  const signed = (n) => (n > 0 ? '+' + n : String(n));

  // Basics that more than one guide agrees on: Wavu Wiki (Poke, Mixup, Pressure) and Hotspawn's beginner series.
  const BASICS = [
    'Poke with quick, safe moves.',
    'When they guard, mix mids and lows so one block can’t stop both.',
    'When you are plus, it is still your turn: attack again, or catch their button with a counter hit move.',
  ];

  // Single presses from standing: no stance, string, Heat, Rage Art or throw.
  const read = (rows) => rows.map((r) => ({ input: r[0], name: r[1], level: String(r[2] || '').toLowerCase().trim(), damage: damage(r[3]),
    frames: startup(r[4]), block: onBlock(r[5]), hit: r[6], counter: r[7], tags: r[9] || '' }))
    .filter((m) => !/\.|,|~|\*|^(ws|wr|f,f|back|left|right|h\.|r\.)/i.test(m.input) && !/(^| )(hb|he|hs|ra)\d*( |$)/.test(m.tags)
      && !/heat|rage/i.test(m.name) && !m.level.startsWith('t') && m.damage > 0 && m.frames !== null && m.block !== null);
  const high = (m) => m.level.startsWith('h'), mid = (m) => m.level === 'm', low = (m) => m.level === 'l';

  const SLOTS = [
    ['poke', 'Fast poke', 'Use it to take your turn', (m) => (high(m) || mid(m)) && m.frames <= 15 && m.block >= -5,
      (a, b) => a.frames - b.frames || mid(b) - mid(a) || b.block - a.block],
    ['mid', 'Mid', 'Your main threat when they crouch', (m) => mid(m) && m.block >= -9 && m.frames <= 23, (a, b) => b.damage - a.damage || b.block - a.block || a.frames - b.frames],
    ['low', 'Low', 'Gets through when they stand and block', (m) => low(m) && m.block >= -14 && m.frames <= 23,
      (a, b) => b.block - a.block || b.damage - a.damage || a.frames - b.frames],
    ['counter', 'Counter hit move', 'Big payoff if they press something', (m) => (high(m) || mid(m)) && floors(m.counter) && !floors(m.hit) && m.block >= -14,
      (a, b) => a.frames - b.frames || b.block - a.block],
  ];

  // [{ key, title, why, input, name, facts }], one for each slot. A move is suggested once; input is '' where none fits.
  function suggest(rows) {
    const moves = read(rows), used = new Set();
    return SLOTS.map(([key, title, why, fits, order]) => {
      const best = moves.filter((m) => !used.has(m.input) && fits(m)).sort(order)[0];
      if (best) used.add(best.input);
      return { key, title, why, input: best ? best.input : '', name: best ? best.name : '',
        facts: best ? `i${best.frames}, ${best.damage} damage, ${signed(best.block)} on block` : '' };
    });
  }
  const api = { BASICS, SLOTS, suggest };
  if (typeof module !== 'undefined') module.exports = api; else root.Offence = api;
})(this);
