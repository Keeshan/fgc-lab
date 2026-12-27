// The answers you can choose from against one of their moves, each with what it wins and what it risks.
// Everything comes from the move data, the rulebooks' advice and common fighting-game principles.
// Where the data doesn't say, the card says it is unverified. No DOM, no storage.
(function (root) {
  const levels = (s) => String(s || '').toLowerCase().split(',').map((x) => x.trim()).filter(Boolean);
  const onBlock = (s) => { const found = String(s || '').split(',').pop().match(/[+-]\d+|^\s*0(?!\d)/); return found ? +found[0] : null; };
  const startup = (s) => { const m = /i?(\d+)/.exec(s || ''); return m ? +m[1] : null; };

  // about: { move, data (their frame data or undefined), advice (from advise()), rows (your moves, by command),
  // stop (how to stop a hit level), damage (reads a damage value), combo (your combo from a move), rulebook, off }
  function options({ move, data, advice, rows, stop, damage, combo, rulebook, crushes = [], off = new Set() }) {
    const out = [], seen = new Set();
    const add = (card) => { if (card.text && !seen.has(card.text)) { seen.add(card.text); out.push(card); } };
    const mine = (input) => { const r = input && rows.get(input); return r ? { name: r[1], startup: startup(r[4]), damage: damage(r[3]), block: r[5] } : null; };
    const worth = (input) => { const m = mine(input); return m && m.damage ? `${m.damage} damage` : 'Damage not listed'; };
    const with_ = (why, input) => [why, combo(input) && `Your combo: ${combo(input)}`].filter(Boolean).join('. ');

    for (const r of move.responses) add({ text: r.text, reward: 'Your own call', risk: 'Not judged by the app', when: r.alt || 'As you wrote it', level: '', why: 'You wrote this' });
    if (!data) return out;

    const { res, ways, mine: yours, extras, words } = advice;
    const hit = levels(data.level), grab = hit.length > 0 && hit.every((l) => l.startsWith('t'));
    const block = onBlock(data.block), minus = res && res.minus;
    const punishCard = (p, why) => {
      const m = mine(p.input), spare = m && m.startup !== null && minus ? minus - m.startup : null;
      add({ text: p.input, name: p.name || (m && m.name),
        reward: worth(p.input) + (p.launch ? p.down ? ', knocks down' : ', launches' : ''),
        risk: 'Reach is not judged: after pushback it may miss' + (spare === 0 ? '. No frame to spare' : ''),
        when: minus ? `Right after you block it (${data.block} on block)` : 'After you block it',
        level: spare === null ? '' : /,/.test(p.input) || spare === 0 ? 'medium' : 'easy',
        why: with_(why, p.input), unverified: spare === null });
    };

    if (res && res.pick) add({ text: res.pick.input, name: res.pick.name, reward: worth(res.pick.input), risk: 'Your pick: check it fits the window',
      when: 'After you block it', level: '', why: with_('Your punish pick', res.pick.input) });
    for (const r of yours) {
      add({ text: r.text || r.items.map((x) => x.input).join(' or '), reward: 'As your rule says', risk: 'Not judged by the app', when: r.name, level: '', why: r.because });
    }
    if (res && !res.groups) {
      for (const p of res.punishes) punishCard(p, p.why);
      for (const p of res.listed) punishCard(p, `Wavu Wiki lists it for -${minus} on block`);
    }
    if (res && res.groups) for (const x of res.groups.safe) punishCard(x, x.why);

    const guard = words((res && res.first) ?? stop(data.level));
    if (grab) {
      const how = res && res.hints.find((h) => /^Break the throw/.test(h));
      add({ text: how || guard, reward: 'No damage taken', risk: 'The wrong button or late and the throw lands', when: 'As the grab connects',
        level: 'medium', why: how ? 'The move data says how it breaks' : 'It is a throw: blocking does not stop it', unverified: !how });
    } else if (guard) {
      const low = /low/i.test(guard), duck = /duck/i.test(guard);
      add({ text: guard,
        reward: block === null ? 'No damage from this hit' : res && minus >= 10 ? `No damage, and they are at ${block}: a punish is open`
          : block < 0 ? `No damage, and your turn (${-block} ahead)` : 'No damage from this hit',
        risk: block > 0 ? `They stay ahead (+${block}): a slow button loses` : low ? 'Crouching loses to mids' : duck ? 'Ducking loses to mids' : 'Throws and lows beat a standing guard',
        when: 'When unsure, or while you learn their habits', level: 'easy',
        why: block === null ? 'On-block frames are not listed' : `${data.block} on block`, unverified: block === null });
    }
    // Nothing to punish: what you can try once you've blocked it, and what beats each try.
    // Wavu Wiki, frame situations: from +6 it is hard to hit back or sidestep, and from +9 you can only block.
    const tekken = rulebook === 'tekken8', close = tekken && block >= 6, stuck = tekken && block >= 9;
    if (tekken && !grab && block !== null && block > -10 && !stuck) {
      const turn = block > 0 ? `they are +${block}, so they act first` : block < 0 ? `you are ${-block} ahead` : 'neither is ahead';
      const next = (what, card) => add({ text: `Block, then ${what}`, when: `After you block it: ${turn}`, ...card });
      const attack = (input, name, level, card) => next(input, { name, reward: worth(input), level, ...card });
      for (const [input, beats, loses] of close ? [] : [['1', 'A fast check that stops their slower moves', 'Ducking also beats it'], ['df+1', 'A safe mid that catches ducking', 'A sidestep also beats it']]) {
        const m = mine(input);
        if (!m || m.startup === null) continue;
        attack(input, m.name, 'easy', { why: beats,
          risk: block > 0 ? `It lands like an i${m.startup + block}: their faster moves beat it. ${loses}` : `${loses}, and so does a power crush` });
      }
      if (!close) next('sidestep', { reward: 'Straight attacks miss and you can punish', risk: 'Homing and tracking moves hit you', level: 'medium',
        why: 'The data does not say which side to step', unverified: true });
      next('back dash (b,b)', { reward: 'Their short moves miss, then you punish', risk: 'Long pokes still reach', level: 'medium',
        why: 'Reach is not in the data', unverified: true });
      next('duck', { reward: 'Their high or throw misses and you hit from crouch', risk: 'A mid hits you', level: 'medium', why: 'For when they like a jab or a throw next' });
      for (const c of crushes.slice(0, 2)) attack(c.input, c.name, 'hard', { risk: 'Lows, throws and blocking beat it',
        why: 'Power crush: it takes their mid or high and hits back' });
    }
    // Most Tekken throws are high, so ducking beats them. Where the data gives no height, it says so.
    if (tekken && grab && hit.every((l) => /^t( ?\(h\))?$|^th(\(h\))?$/.test(l))) {
      add({ text: 'Duck it', reward: 'The throw misses and you can hit them from crouch', risk: 'A mid hits you', level: 'medium',
        when: 'When you expect the throw', why: 'Most throws are high', unverified: hit.some((l) => !l.startsWith('th')) });
    }
    const last = hit[hit.length - 1] || '';
    if (rulebook === 'tekken8' && !grab && last.endsWith('l') && !off.has('parry') && !/unparryable|cannot be (low )?parried/i.test(data.notes || '')) {
      add({ text: 'Low parry', reward: 'They are left open for a follow-up', risk: 'If it is not the low you read, you are open', when: 'When you see or expect the low',
        level: 'hard', why: 'A common answer to lows. The data does not say whether this one can be parried', unverified: true });
    }
    const homing = /(?:^| )hom/.test(data.tags || '');
    for (const w of ways) {
      const [what, why, then, launches] = w, step = what.startsWith('Sidestep'), duck = what.startsWith('Duck'), gap = what.startsWith('Interrupt');
      if (!(step || duck || gap) || (step && homing) || (gap && !then)) continue;
      add({ text: then ? `${what}, then ${then}` : what,
        reward: then ? worth(then) + (launches ? ', launches' : '') : 'It misses and you get the turn',
        risk: gap ? 'Late and you are counter hit' : step ? 'Too early, late or the wrong way and you are hit' : 'If the hit is not high you are caught crouching',
        when: / hit \d|after hit/i.test(what) ? `Once you block the hit before it` : 'When you expect this move',
        level: gap ? 'hard' : 'medium', why: with_(why || 'The move data points to it', then) });
    }
    for (const x of (res && res.groups ? [...res.groups.reward.map((i) => [i, false]), ...res.groups.gamble.map((i) => [i, true])] : [])) {
      const [i, gamble] = x;
      add({ text: i.input, name: i.name, reward: worth(i.input), risk: gamble ? 'They can get out of it or catch you' : 'Needs timing or gauge. Reach is not judged',
        when: 'When you expect this move', level: gamble ? 'hard' : 'medium', why: with_(i.why, i.input) });
    }
    // Reported for Tekken 8: a throw into a blocked Rage Art's recovery can't be broken.
    const rageArt = rulebook === 'tekken8' && /(^| )ra( |$)/.test(data.tags || '');
    // A mix-up throw comes after blocking: not on offer when all you can do is block.
    for (const found of (!stuck && res && res.throws) || []) {
      const t = rageArt && minus && found.slowest <= minus ? { ...found, note: 'Can’t be broken' } : found;
      add({ text: t.input, name: t.name, reward: `${t.damage} damage`, risk: t.risk || t.note, when: 'As a mix-up, close up', level: 'medium', why: `Throw starting in ${t.frames}. ${t.note}` });
    }
    for (const c of (res && res.crushes) || []) for (const i of c.moves) {
      add({ text: i.input, name: i.name, reward: worth(i.input), risk: 'Mistimed, you are hit', when: 'When you read it coming', level: 'hard', why: with_(i.why, i.input) });
    }
    for (const r of extras) add({ text: r.text, reward: 'A free hit if you catch it', risk: 'Waiting gives them room to do something else', when: r.name, level: 'medium', why: r.because });
    return out;
  }

  const api = { options };
  if (typeof module !== 'undefined') module.exports = api; else root.Answers = api;
})(this);
