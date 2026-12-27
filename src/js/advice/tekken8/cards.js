// Tekken 8's own answer cards, added to the ones every game gets. Checked against Wavu Wiki.
(function (root) {
  // Frame situations: from +6 it is hard to hit back or sidestep, and from +9 you can only block.
  const HARD = 6, STUCK = 9;
  const stuck = (block) => block >= STUCK;
  // A throw into a blocked Rage Art's recovery can't be broken.
  const thrown = (found, data, minus) => /(^| )ra( |$)/.test(data.tags || '') && minus && found.slowest <= minus ? { ...found, note: 'Can’t be broken' } : found;

  function more({ add, data, hit, grab, block, mine, worth, crushes, off }) {
    // Nothing to punish: what you can try once you've blocked it, and what beats each try.
    if (!grab && block !== null && block > -10 && !stuck(block)) {
      const close = block >= HARD;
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
    if (grab && hit.every((l) => /^t( ?\(h\))?$|^th(\(h\))?$/.test(l))) {
      add({ text: 'Duck it', reward: 'The throw misses and you can hit them from crouch', risk: 'A mid hits you', level: 'medium',
        when: 'When you expect the throw', why: 'Most throws are high', unverified: hit.some((l) => !l.startsWith('th')) });
    }
    const last = hit[hit.length - 1] || '';
    if (!grab && last.endsWith('l') && !off.has('parry') && !/unparryable|cannot be (low )?parried/i.test(data.notes || '')) {
      add({ text: 'Low parry', reward: 'They are left open for a follow-up', risk: 'If it is not the low you read, you are open', when: 'When you see or expect the low',
        level: 'hard', why: 'A common answer to lows. The data does not say whether this one can be parried', unverified: true });
    }
  }
  const api = { stuck, thrown, more };
  if (typeof module !== 'undefined') module.exports = api; else (root.GameCards = root.GameCards || {}).tekken8 = api;
})(this);
