// Street Fighter 6 advice, from the ready-made rules. Each piece shows only where the move's data supports it.
// Unconfirmed: no one who plays it has checked these yet. Distance is not judged.
(function (root) {
  const shared = typeof module !== 'undefined' ? require('./shared.js') : root.Rulebooks.shared;
  const { levels, startup, damage, onBlock, read, is, named, stop } = shared;
  // A plain normal or special: nothing that needs a charge, a jump, a stance or an earlier move first.
  const PLAIN = /^([1-9]?(LP|MP|HP|LK|MK|HK)|\d{3,}(LP|MP|HP|LK|MK|HK))$/;
  // A follow-up (~) or a move made during another can't be picked on its own.
  const alone = (m) => !/~|during /i.test(m.input);
  // What their notes say about a grab you can't tech: some catch only an opponent in the air, some can't be jumped late.
  const AIR_GRAB = /only (hit|grabs?) airborne|airborne opponents only|\bair throw\b/i;
  const NO_LATE_JUMP = /cannot jump after the freeze/i;
  const base = shared.rulebook({
    // The quickest moves start in 4 frames.
    fastest: 4,
    usable: (m) => (is(m, 'normal') || is(m, 'special')) && PLAIN.test(m.input),
    // Cancelling into a super needs the gauge for it, so that alone doesn't count.
    starter: (m) => is(m, 'normal') && /\b(Sp|TC|Chn)/.test(m.extra.cancel || ''),
  });
  const COMMON = ['Block standing', 'Block crouching', 'Drive Parry', 'Drive Impact', 'Throw tech', 'Jump', 'Backdash', 'Walk back'];
  const hits = (their) => Math.max(levels(their.level).length, +((/x(\d+)/.exec(their.damage || '') || [])[1] || 1));

  // What a move costs to use, as far as its data says: Drive and Super gauge spent, and stocks.
  function cost(m) {
    const bars = (v) => { const n = /^-(\d+)/.exec(v || ''); return n ? +n[1] / 10000 : 0; };
    const many = (n) => `${n} bar${n === 1 ? '' : 's'}`;
    const extra = m.extra || {}, drive = bars(extra.driveGain), gauge = bars(extra.superGainHit);
    const stock = /\b(?:consumes|requires) (\d+|one|two) ([A-Za-z ]*?(?:stock|crest|can)s?)\b/i.exec(m.notes || '');
    return [drive && `Needs Drive gauge (${many(drive)})`, gauge ? `Needs Super gauge (${many(gauge)})` : is(m, 'super') && 'Needs Super gauge',
      stock && `Needs ${stock[1]} ${stock[2]}`].filter(Boolean).join('. ');
  }
  const priced = (why, m) => [why, cost(m)].filter(Boolean).join('. ');

  // their: the move's game data. yours: your character's rows.
  function suggest(their, yours, own = {}, react = base.REACT) {
    const has = (tag) => ` ${their.tags || ''} `.includes(` ${tag} `);
    const air = has('air'), level = levels(their.level), grab = level.length > 0 && level.every((l) => l === 't');
    const first = startup(their.startup);
    const off = own.off || new Set();
    const res = base.suggest(air ? { ...their, block: '' } : their, yours, own);
    // True when the rule is on; either way it is noted as having had something to say.
    const on = (id) => { res.used.add(id); return !off.has(id); };
    res.groups = { safe: [], reward: [], gamble: [] };
    const mine = read(yours), add = (group, move, why) => res.groups[group].push({ input: move.input, name: move.name, why: priced(why, move) });
    const seen = () => first === null ? '' : `${first >= react ? 'React' : 'Read'} (i${first}): `;
    res.groups.safe = res.punishes.map((p) => ({ input: p.input, name: p.name, why: priced(p.why, mine.find((m) => m.input === p.input) || {}) }));

    if (grab) {
      if (has('throw') && !on('tech')) { res.first = ''; return res; }
      const notes = their.notes || '';
      res.first = has('throw') ? 'Tech the throw: LP and LK'
        : AIR_GRAB.test(notes) ? 'It only grabs you in the air: stay on the ground'
        : NO_LATE_JUMP.test(notes) ? 'A grab that can’t be teched: jump before the super freeze, or stay out of range'
        : 'A grab that can’t be teched: jump it, or stay out of range';
      return res;
    }
    if (level.includes('oh') && !air && on('highlow')) res.hints.push(`${seen()}Stand to block the overhead`);
    if (level.includes('l') && on('highlow')) res.hints.push(`${seen()}Crouch to block the low`);

    // Supers that start in time, for when you have the gauge.
    if (res.punishes.length) {
      mine.filter((m) => is(m, 'super') && alone(m) && m.frames !== null && m.frames <= res.minus && m.damage > 0 && !/\bCA\b/.test(m.name))
        .sort((a, b) => b.damage - a.damage).slice(0, 2)
        .forEach((m) => add('reward', m, `Starts in ${m.frames}, ${m.damage} damage. Distance isn’t judged`));
    }
    if (has('driveimpact') && on('impact')) {
      res.first = 'Answer with your own Drive Impact, or throw';
      res.hints.push(`${seen()}Drive Impact`);
      mine.filter((m) => is(m, 'driveimpact')).slice(0, 1).forEach((m) => add('reward', m, 'Your own Drive Impact beats theirs. Needs a reaction and Drive gauge'));
      mine.filter((m) => m.input === 'LPLK').forEach((m) => add('gamble', m, 'A throw goes through its armour, if you are close enough'));
    }
    if (air && on('antiair')) {
      const anti = mine.filter((m) => alone(m) && /\bAir\b/.test(m.extra.invuln || '') && m.frames !== null && m.damage > 0)
        .sort((a, b) => a.frames - b.frames).slice(0, 2);
      anti.forEach((m) => add('reward', m, `Anti-air: invincibility ${m.extra.invuln}, starts in ${m.frames}`));
      res.first = anti.length ? `Anti-air it with ${named(anti[0].name, anti[0].input)}${cost(anti[0]) ? ` (${cost(anti[0])})` : ''}, or block` : res.first;
      res.hints.push('A jump attack: stop it on the way in');
    }
    if (has('driverush') && on('rush')) {
      const quick = mine.filter((m) => is(m, 'normal') && PLAIN.test(m.input) && m.frames !== null && m.frames <= 5 && m.damage > 0)
        .sort((a, b) => a.frames - b.frames || b.damage - a.damage).slice(0, 2);
      quick.forEach((m) => add('reward', m, `Check the Drive Rush early: starts in ${m.frames}`));
      if (quick.length) res.first = `Check it with ${named(quick[0].name, quick[0].input)}`;
    }
    if (hits(their) > 1 && on('string')) {
      mine.filter((m) => is(m, 'parry')).slice(0, 1).forEach((m) => add('gamble', m, `It hits ${hits(their)} times: hold parry. They can throw you out of it`));
    }
    const block = onBlock(their.block);
    if (!air && block && block.worst > 0 && on('plus')) {
      res.first = `${stop(their.level) || 'Block it'}, and keep blocking`;
      res.hints.push(`They are ${block.text} on block: keep blocking`);
    }
    // It knocks you down: what to get up with.
    if (base.knocksDown(their.hit) && on('wake')) {
      mine.filter((m) => alone(m) && /^1-\d+ Full/.test(m.extra.invuln || '') && !is(m, 'drive') && m.frames !== null && m.damage > 0 && !/\bCA\b/.test(m.name))
        .sort((a, b) => is(a, 'super') - is(b, 'super') || a.frames - b.frames || b.damage - a.damage).slice(0, 2)
        .forEach((m) => {
          const after = onBlock(m.block);
          add('gamble', m, `If it knocks you down, get up with this: invincibility ${m.extra.invuln}${after && !after.safe ? `. ${after.text} if they block it` : ''}`);
        });
    }
    return res;
  }

  const api = { ...base, suggest, COMMON };
  if (typeof module !== 'undefined') module.exports = api; else (root.Rulebooks = root.Rulebooks || {}).sf6 = api;
})(this);
