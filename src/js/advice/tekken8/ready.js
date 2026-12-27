// Tekken 8's ready-made rules, and which pieces of its advice each one switches.
(function (root) {
  const Rules = typeof module !== 'undefined' ? require('../common/rules.js') : root.Rules;
  const { levels } = Rules;
  const { ready, say, has, plusNow, punishRule, EXTRAS } = Rules.parts;
  Rules.register('tekken8', [
      ready('punish', 'Punish when minus', 'Their move is minus on block', 'The best move that starts in time', punishRule),
      ready('ws', 'While standing punish', 'You blocked a low', 'Punish with a while standing move', { ...punishRule, when: [...punishRule.when, ...has('level', 'l')] }),
      ready('parry', 'Low parry', 'A low you can see coming', 'Block or parry it', say([...has('level', 'l'), { field: 'reactable', op: 'is', value: true }], 'Low parry', 'reward')),
      ready('duck', 'Duck highs', 'A move or string has a high hit', 'Duck it, then launch', say(has('level', 'h'), 'Duck the high hit', 'reward')),
      ready('interrupt', 'Interrupt a gap', 'A string has a gap', 'Interrupt with a move that fits', say(has('notes', 'interrupt'), 'Interrupt the gap', 'gamble')),
      ready('step', 'Sidestep', 'The move can be stepped', 'Step away from the side it tracks, never against homing', say(has('tags', 'stp'), 'Sidestep it', 'reward')),
      ready('crush', 'Beat it with a crush', 'Your high or low crush fits their move', 'Use it on the way in', say(has('level', 'h'), 'Use a high crush', 'gamble')),
      ready('power', 'Power crush', 'They use a power crush', 'Go low or throw', say(has('tags', 'pc'), 'Go low or throw')),
      ready('break', 'Break the throw', 'You are grabbed', 'Break with 1, 2 or 1+2', say(has('level', 't'), 'Break the throw')),
      ready('throw', 'Throw them', 'They are plus, or minus enough for a throw', 'Throw, as a gamble', say(plusNow, 'Throw them', 'gamble')),
      ready('plus', 'Don’t punish when plus', 'They are plus on block', 'Block or step, no slow buttons', say(plusNow, 'Block, no slow buttons')),
      ...EXTRAS,
  ], { step: 'sidestep', duck: 'duck', break: 'throws', throw: 'throws' });

  // Tekken 8's advice comes whole from suggest.js. This takes out the pieces whose rule is off,
  // and says which rules had something to say.
  function tekken(off, their, res, ways = [], string = null) {
    const used = new Set(), hit = levels(their.level).filter((l) => !l.startsWith('t'));
    const low = hit.length > 0 && hit[hit.length - 1].endsWith('l');
    // True when the piece stays.
    const on = (id, present) => { if (present) used.add(id); return !off.has(id); };
    const hints = res.hints.filter((h) => {
      const id = /^Break the throw/.test(h) ? 'break' : /parry the low/.test(h) ? 'parry' : /ducks highs|jumps lows/.test(h) ? 'crush' : /power crushes/.test(h) ? 'power'
        : /duck/i.test(h) ? 'duck' : /side ?step|\bSS[LR]\b/i.test(h) ? 'step' : '';
      return !id || on(id, true);
    });
    // The "React" cue on a hint is the slow-move rule's too.
    const cue = /^React \(i\d+\): /;
    if (res.hints.some((h) => cue.test(h))) used.add('react');
    const punishes = on(low ? 'ws' : 'punish', res.punishes.length + res.listed.length > 0);
    const plus = /^\+.*don’t punish/.test(res.note);
    const out = { ...res, hints: off.has('react') ? hints.map((h) => h.replace(cue, '')) : hints, punishes: punishes ? res.punishes : [], listed: punishes ? res.listed : [], ...(!punishes && res.all && { all: [] }),
      crushes: on('crush', res.crushes.length > 0) ? res.crushes : [], throws: on('throw', res.throws.length > 0) ? res.throws : [],
      note: (plus && !on('plus', true)) || (!punishes && res.minus !== null) ? '' : res.note };
    const kind = (w) => w[0].startsWith('Sidestep') ? 'step' : w[0].startsWith('Duck') ? 'duck' : w[0].startsWith('Interrupt') ? 'interrupt' : '';
    return { res: out, used,
      ways: ways.filter((w) => !kind(w) || on(kind(w), true)),
      string: string && off.has('duck') ? { ...string, duck: '' } : string,
      words: (t) => off.has('duck') ? String(t || '').replace(/Duck it, or block/g, 'Block it').replace(/^It is a high, so ducking.*$/, '') : t };
  }
  Rules.tekken = tekken;
})(this);
