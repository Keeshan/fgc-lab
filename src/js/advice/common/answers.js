// The answers you can choose from against one of their moves, each with what it wins and what it risks.
// Everything comes from the move data, the rulebooks' advice and common fighting-game principles.
// Where the data doesn't say, the card says it is unverified. No DOM, no storage.
(function (root) {
  const GAMES = typeof module !== 'undefined' ? { tekken8: require('../tekken8/cards.js') } : root.GameCards || {};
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
      add({ text: r.text || r.items.map((x) => x.input).join(' or '), reward: 'As your rule says', risk: 'Not judged by the app', when: r.name, level: '', why: r.because, rule: r });
    }
    // The card for a way past the move: a step, a duck or an interrupt.
    const homing = /(?:^| )hom/.test(data.tags || '');
    const wayCard = ([what, why, then, launches]) => {
      const step = what.startsWith('Sidestep'), duck = what.startsWith('Duck'), gap = what.startsWith('Interrupt');
      if (!(step || duck || gap) || (step && homing) || (gap && !then)) return;
      add({ text: then ? `${what}, then ${then}` : what,
        reward: then ? worth(then) + (launches ? ', launches' : '') : 'It misses and you get the turn',
        risk: gap ? 'Late and you are counter hit' : step ? 'Too early, late or the wrong way and you are hit' : 'If the hit is not high you are caught crouching',
        when: / hit \d|after hit/i.test(what) ? `Once you block the hit before it` : 'When you expect this move',
        level: gap ? 'hard' : 'medium', why: with_(why || 'The move data points to it', then) });
    };
    // A duck under the last hit of their string comes before any punish on block. Your pick and rules come first.
    const last = hit.length > 1 && !(res && res.pick) && !yours.length && ways.find(([what]) => what === `Duck hit ${hit.length}`);
    if (last) wayCard(last);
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
    // What only this game offers, from its folder.
    const extra = GAMES[rulebook] || {};
    const stuck = !!extra.stuck && extra.stuck(block);
    if (extra.more) extra.more({ add, data, hit, grab, block, mine, worth, crushes, off });
    for (const w of ways) wayCard(w);
    for (const x of (res && res.groups ? [...res.groups.reward.map((i) => [i, false]), ...res.groups.gamble.map((i) => [i, true])] : [])) {
      const [i, gamble] = x;
      add({ text: i.input, name: i.name, reward: worth(i.input), risk: gamble ? 'They can get out of it or catch you' : 'Needs timing or gauge. Reach is not judged',
        when: 'When you expect this move', level: gamble ? 'hard' : 'medium', why: with_(i.why, i.input) });
    }
    // A mix-up throw comes after blocking: not on offer when all you can do is block.
    for (const found of (!stuck && res && res.throws) || []) {
      const t = extra.thrown ? extra.thrown(found, data, minus) : found;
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
