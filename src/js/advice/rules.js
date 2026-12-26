// Advice rules: yours, and the ready-made ones each rulebook has. Rules are data from a fixed set of
// fields and tests, never code. No DOM, no storage.
(function (root) {
  const { command, byCommand } = typeof module !== 'undefined' ? require('../core/model.js') : root.Model;
  const levels = (s) => String(s || '').toLowerCase().split(',').map((x) => x.trim()).filter(Boolean);

  const THEIR = [['block', 'On block'], ['startup', 'Startup'], ['hit', 'On hit'], ['counter', 'On counter hit'], ['damage', 'Damage'],
    ['level', 'Hit level'], ['tags', 'Kind or property'], ['recovery', 'Recovery'], ['reactable', 'Slow enough to react to']];
  const YOURS = THEIR.filter(([k]) => k !== 'reactable');
  const NUMBER = [['atMost', 'is at most'], ['atLeast', 'is at least'], ['is', 'is']];
  const WORD = [['has', 'has'], ['is', 'is only'], ['isNot', 'has no']];
  const opsFor = (field) => field === 'reactable' ? [['is', 'is']] : ['level', 'tags'].includes(field) ? WORD
    : ['block', 'startup', 'hit', 'counter', 'damage', 'recovery'].includes(field) ? NUMBER : [...WORD.slice(0, 2), ...NUMBER.slice(0, 2)];
  const GROUPS = [['safe', 'Safe'], ['reward', 'Bigger reward'], ['gamble', 'Gamble']];

  // ---- what a rule may hold
  const isMap = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
  const text = (v, most = 500) => typeof v === 'string' && v.length <= most;
  const conds = (a) => Array.isArray(a) && a.length > 0 && a.length <= 20
    && a.every((c) => isMap(c) && text(c.field, 60) && ['is', 'isNot', 'has', 'atLeast', 'atMost'].includes(c.op) && ['string', 'number', 'boolean'].includes(typeof c.value) && String(c.value).length <= 100);
  const picked = (o) => isMap(o) && Object.keys(o).length > 0 && Object.values(o).every((l) => Array.isArray(l) && l.length <= 500 && l.every((v) => text(v, 100)));
  function check(r) {
    if (!isMap(r) || !text(r.id, 60) || !/^[a-z0-9-]+$/.test(r.id) || !text(r.because) || (r.name !== undefined && !text(r.name, 100))) return false;
    if (!GROUPS.some(([g]) => g === r.group)) return false;
    if (!(Array.isArray(r.when) ? conds(r.when) : isMap(r.when) && picked(r.when.moves))) return false;
    const s = r.suggest;
    if (!isMap(s)) return false;
    if (s.text !== undefined) return text(s.text);
    if (s.moves !== undefined) return picked(s.moves);
    return conds(s.pick) && ['damage', 'fastest'].includes(s.best) && [1, 2, 3].includes(s.show);
  }
  const checkAll = (list) => Array.isArray(list) && list.length <= 500 && list.every(check);

  // ---- reading a move's values. Anything missing or unreadable is null, so a condition on it is false.
  function startup(s) {
    const m = /^\s*i?(\d+)(?:~i?(\d+)?)?\s*(,|$)/.exec(s || '');
    return m ? Math.max(+m[1], +(m[2] || m[1])) : null;
  }
  // Frames of the last hit, every signed value in it.
  function frames(s) {
    const found = String(s || '').split(',').pop().match(/(?<![A-Za-z\d])([+-]\d+|0(?!\d))/g);
    return found ? found.map(Number) : null;
  }
  const damage = (s) => {
    const found = String(s || '').replace(/\([^)]*\)|\[[^\]]*\]/g, '').match(/\d+(x\d+)?/g);
    return found ? found.reduce((sum, part) => sum + part.split('x').reduce((a, b) => a * b, 1), 0) : null;
  };
  // move: {level, damage, startup, block, hit, counter, tags, anything else}. For block and the like,
  // the value taken is the one worst for you: the highest on their move, the lowest on yours.
  function holds({ field, op, value }, move, { react, mine, minus }) {
    let got;
    if (field === 'reactable') {
      const first = startup(move.startup);
      return first !== null && (first >= react) === (value === true || value === 'yes');
    }
    let want = value;
    if (value === 'their.minus') {
      if (minus === null) return false;
      want = minus;
    }
    if (field === 'level') got = levels(move.level);
    else if (field === 'tags') got = String(move.tags || '').toLowerCase().split(/\s+/).filter(Boolean);
    else if (field === 'startup') got = startup(move.startup);
    else if (field === 'damage') got = damage(move.damage);
    else if (field === 'recovery') { const m = /^\s*r?(\d+)/.exec(move.recovery || ''); got = m ? +m[1] : null; }
    else if (['block', 'hit', 'counter'].includes(field)) {
      const all = frames(move[field]);
      got = all ? (mine ? Math.min(...all) : Math.max(...all)) : null;
    } else got = move[field] === undefined || move[field] === '' ? null : String(move[field]);
    if (got === null) return false;
    const word = String(want).toLowerCase().trim();
    if (Array.isArray(got)) {
      // No level listed is not known. No tags listed is a move with none.
      if (field === 'level' && !got.length) return false;
      const match = (t) => field === 'tags' ? t === word || (t.startsWith(word) && /^[\d:]/.test(t.slice(word.length))) : t === word;
      return op === 'has' ? got.some(match) : op === 'isNot' ? !got.some(match) : op === 'is' ? got.length > 0 && got.every(match) : false;
    }
    const number = typeof got === 'number' ? got : /^\s*[+-]?\d+(\.\d+)?\s*$/.test(got) ? +got : null;
    if (op === 'atMost' || op === 'atLeast') {
      if (number === null || word === '' || Number.isNaN(+word)) return false;
      return op === 'atMost' ? number <= +word : number >= +word;
    }
    const own = String(got).toLowerCase();
    return op === 'is' ? own === word || (number !== null && number === +word) : op === 'has' ? own.includes(word) : op === 'isNot' ? !own.includes(word) : false;
  }
  const asMove = (row) => ({ ...(row[14] || {}), level: row[2], damage: row[3], startup: row[4], block: row[5], hit: row[6], counter: row[7], tags: row[9], notes: row[8] });

  // Rules switched off: for the game, for one matchup, or for one of their moves.
  const offKey = { game: (id) => id, matchup: (id, me, them) => `${id}|${me}|${them}`, move: (id, them, input) => `${id}||${them}|${command(input)}` };
  const isOff = (off, id, me, them, input) => (off || []).some((k) => k === offKey.game(id) || k === offKey.matchup(id, me, them) || (!!input && k === offKey.move(id, them, input)));

  const listFor = (moves, who) => [...(moves[who] || []), ...(moves.any || [])];
  // The rules that fit their move, with what each suggests. A rule with nothing to show is left out.
  // their: {input, level, ...}. yours: your character's rows.
  function apply(rules, { their, them, me, yours, react, off = [] }) {
    const all = frames(their.block);
    const minus = all && all.every((v) => v < 0) ? -Math.max(...all) : null;
    const rows = byCommand(yours, (r) => r[0]);
    return rules.flatMap((rule) => {
      if (isOff(off, rule.id, me, them, their.input)) return [];
      const fits = Array.isArray(rule.when) ? rule.when.every((c) => holds(c, their, { react, mine: false, minus }))
        : listFor(rule.when.moves, them).some((c) => command(c) === command(their.input || ''));
      if (!fits) return [];
      const out = { id: rule.id, name: rule.name || rule.because, because: rule.because, group: rule.group, items: [], text: '' };
      const s = rule.suggest;
      if (s.text !== undefined) out.text = s.text;
      else if (s.moves) out.items = listFor(s.moves, me).map((c) => ({ input: c, name: (rows.get(c) || [])[1] || '' }));
      else {
        const first = (r) => startup(r[4]) ?? 999, hurt = (r) => damage(r[3]) || 0;
        out.items = yours.filter((r) => s.pick.every((c) => holds(c, asMove(r), { react, mine: true, minus })))
          .sort((a, b) => s.best === 'fastest' ? first(a) - first(b) || hurt(b) - hurt(a) : hurt(b) - hurt(a) || first(a) - first(b))
          .slice(0, s.show).map((r) => ({ input: r[0], name: r[1] }));
      }
      return out.text || out.items.length ? [out] : [];
    });
  }

  // ---- ready-made rules: each names a piece of a rulebook's advice. `as` is the nearest rule you can edit.
  const punishRule = { when: [{ field: 'block', op: 'atMost', value: -1 }], suggest: { pick: [{ field: 'startup', op: 'atMost', value: 'their.minus' }], best: 'damage', show: 1 }, group: 'safe' };
  const say = (when, words, group = 'safe') => ({ when, suggest: { text: words }, group });
  const has = (field, value) => [{ field, op: 'has', value }];
  const plusNow = [{ field: 'block', op: 'atLeast', value: 1 }];
  const ready = (id, name, when, then, as) => ({ id, name, when, then, as: { ...as, name, because: when } });
  // Two the rulebooks have no advice of their own for: each adds its own line under More.
  const EXTRAS = [
    ready('react', 'React to slow moves', 'Their move is slow enough to react to', 'Watch for it, and answer when you see it',
      say([{ field: 'reactable', op: 'is', value: true }], 'Slow enough to react to: watch for it', 'reward')),
    ready('miss', 'Punish a miss', 'Their move takes 20 frames or more to recover', 'If it misses, hit them before they recover',
      say([{ field: 'recovery', op: 'atLeast', value: 20 }], 'If it misses, punish the recovery', 'reward')),
  ];
  const READY = {
    tekken8: [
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
    ],
    sf6: [
      ready('punish', 'Punish when minus', 'Their move is minus', 'The biggest combo starter that fits. Distance isn’t judged', punishRule),
      ready('impact', 'Answer Drive Impact', 'They use Drive Impact', 'Your own Drive Impact, or a throw', say(has('tags', 'driveimpact'), 'Drive Impact or throw', 'reward')),
      ready('antiair', 'Anti-air', 'A jump attack', 'Your invincible anti-airs', say(has('tags', 'air'), 'Anti-air it', 'reward')),
      ready('rush', 'Check Drive Rush', 'They Drive Rush', 'Check it with a quick attack', say(has('tags', 'driverush'), 'Check it with a quick attack', 'reward')),
      ready('highlow', 'Stand or crouch', 'An overhead or a low', 'Stand for overheads, crouch for lows', say(has('level', 'l'), 'Block low')),
      ready('string', 'Parry strings', 'It hits more than once', 'Parry, and watch for throws', say(has('level', 'm'), 'Drive Parry, watch for throws', 'gamble')),
      ready('tech', 'Tech throws', 'You are thrown', 'Light punch and light kick', say(has('tags', 'throw'), 'Tech it: LP and LK')),
      ready('plus', 'Keep blocking', 'They are plus on block', 'Keep blocking', say(plusNow, 'Keep blocking')),
      ready('wake', 'Wake-up reversal', 'Their move knocks you down', 'An invincible reversal, as a gamble', say(has('hit', 'KD'), 'Reversal when you get up', 'gamble')),
      ...EXTRAS,
    ],
    shared: [
      ready('punish', 'Punish when minus', 'Their move is minus on block', 'The best move that starts in time', punishRule),
      ready('guard', 'How to block', 'Their move has a hit level', 'Block it the way that level needs', say(has('level', 'l'), 'Block low')),
      ready('break', 'Break the throw', 'They throw you', 'Break it', say(has('level', 't'), 'Break the throw')),
      ready('step', 'Sidestep', 'The move is marked as one you can step', 'Step that side', say(has('tags', 'stp'), 'Sidestep it', 'reward')),
      ...EXTRAS,
    ],
  };
  // A game without a mechanic has none of the rules that need it.
  const NEEDS = { tekken8: { step: 'sidestep', duck: 'duck', break: 'throws', throw: 'throws' }, sf6: { tech: 'throws', impact: 'driveImpact', rush: 'driveRush', string: 'parry', wake: 'reversal' },
    shared: { break: 'throws', step: 'sidestep' } };
  const book = (name) => Object.prototype.hasOwnProperty.call(READY, name) ? name : 'shared';
  const listed = (name, mechanics) => READY[book(name)].filter((r) => !NEEDS[book(name)][r.id] || !mechanics || mechanics.includes(NEEDS[book(name)][r.id]));
  // The ids of ready rules not to use for this move.
  const offFor = (name, mechanics, off, me, them, input) => {
    const on = new Set(listed(name, mechanics).map((r) => r.id));
    return new Set(READY[book(name)].map((r) => r.id).filter((id) => !on.has(id) || isOff(off, id, me, them, input)));
  };

  // What the extra ready rules say about their move, those switched off left out.
  const extras = (name, about) => apply(READY[book(name)].filter((r) => EXTRAS.includes(r)).map((r) => ({ ...r.as, id: r.id })), about);

  // Tekken 8's advice comes whole from js/suggest.js. This takes out the pieces whose rule is off,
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
    const out = { ...res, hints: off.has('react') ? hints.map((h) => h.replace(cue, '')) : hints, punishes: punishes ? res.punishes : [], listed: punishes ? res.listed : [],
      crushes: on('crush', res.crushes.length > 0) ? res.crushes : [], throws: on('throw', res.throws.length > 0) ? res.throws : [],
      note: (plus && !on('plus', true)) || (!punishes && res.minus !== null) ? '' : res.note };
    const kind = (w) => w[0].startsWith('Sidestep') ? 'step' : w[0].startsWith('Duck') ? 'duck' : w[0].startsWith('Interrupt') ? 'interrupt' : '';
    return { res: out, used,
      ways: ways.filter((w) => !kind(w) || on(kind(w), true)),
      string: string && off.has('duck') ? { ...string, duck: '' } : string,
      words: (t) => off.has('duck') ? String(t || '').replace(/Duck it, or block/g, 'Block it').replace(/^It is a high, so ducking.*$/, '') : t };
  }

  const api = { THEIR, YOURS, GROUPS, READY, NEEDS, opsFor, check, checkAll, startup, holds, apply, offKey, isOff, listed, offFor, extras, tekken };
  if (typeof module !== 'undefined') module.exports = api; else root.Rules = api;
})(this);
