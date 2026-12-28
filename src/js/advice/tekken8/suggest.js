// Ideas to try against a move, worked out from frame data. Reach and string gaps can't be judged.
(function (root) {
  const { command, byCommand } = typeof module !== 'undefined' ? require('../../core/model.js') : root.Model;
  const levels = (s) => (s || '').toLowerCase().split(',').map((x) => x.trim()).filter(Boolean);
  const isThrow = (l) => l.startsWith('t');
  const isHigh = (l) => l.startsWith('h');
  const isLow = (l) => !isThrow(l) && l.endsWith('l');
  const startup = (s) => { const m = /^\s*i?(\d+)/.exec(s || '') || /i(\d+)/.exec(s || ''); return m ? +m[1] : null; };
  const damage = (s) => ((s || '').replace(/\([^)]*\)/g, '').match(/\d+/g) || []).reduce((a, b) => a + +b, 0);
  // Launches or knocks down on hit: "+30a", "+43d".
  const launches = (s) => /\d\s*[ad](?![a-z])/i.test(s || '');

  // The hits of a move that can be ducked, counted from 1: those you marked, and those Wavu's notes call duckable.
  // "Duckable" alone is read as the last hit, "from 2nd block" or "on 2nd block" as the one after. Only a high counts.
  // Those readings are not confirmed, so what rests on a note alone says so.
  const marks = (beatenBy) => (((beatenBy || {}).duck) || []).flatMap((g) => g.hits);
  function duckable({ level, notes, beatenBy }) {
    const hit = levels(level);
    const found = new Set(marks(beatenBy));
    for (const line of (notes || '').split('\n')) {
      const said = /^[* ]*Duckable(?: (?:from|on) (\d+)\w\w block)?\s*$/i.exec(line);
      if (said) found.add(said[1] ? +said[1] + 1 : hit.length);
    }
    return [...found].filter((n) => n >= 1 && n <= hit.length && isHigh(hit[n - 1])).sort((a, b) => a - b);
  }
  // Among the ways past a move, ducking the last hit of its string: the answer when it can be done.
  function ducking({ level }, ways) {
    const n = levels(level).length;
    return n > 1 ? ways.find(([what]) => what === `Duck hit ${n}`) : undefined;
  }

  // The last value on block. A range counts as its smallest minus.
  function onBlock(s) {
    const last = (s || '').split(',').pop();
    const found = last.match(/[+-]?\d+/g);
    if (!found) return null;
    const sign = found[0].startsWith('-') ? -1 : 1;
    const values = found.map((n) => /^[+-]/.test(n) ? +n : sign * n);
    return { safe: values.some((v) => v >= 0), minus: -Math.max(...values), worst: Math.min(...values), crouch: /\d\s*c/.test(last), text: last.trim() };
  }

  // Crush tags and the frame they start: cs ducks highs, js jumps lows, pc powers through highs and mids.
  const CRUSH = [['cs', 'High crush'], ['js', 'Low crush'], ['pc', 'Power crush']];
  const crush = (tags) => CRUSH.flatMap(([code, label]) => {
    const m = new RegExp(`(?:^| )${code}(\\d*)`).exec(tags || '');
    return m ? [{ code, label, from: +m[1] || 0 }] : [];
  });
  const homing = (tags) => /(?:^| )hom/.test(tags || '');
  const standing = (input) => !/\.|^(ws|f,f|wr|back|left|right)/i.test(input) && input.split(',').length <= 2;

  // Commands written loosely still match: "uf1,3" for "uf+1,3".
  const loose = (s) => command(s).replace(/\+/g, '');
  // Wavu's punisher list for your character: the slowest that still fits, then the next.
  function listedFor(list, yours, minus, crouching) {
    return (list || []).filter(([when, frames]) => when === (crouching ? 'crouching' : 'standing') && frames <= minus)
      .sort((a, b) => b[1] - a[1]).slice(0, 2)
      .map(([, frames, input]) => ({ input, frames, name: (byCommand(yours, (r) => r[0]).get(input) || [])[1] || '' }));
  }
  // Lines of a move's notes about stepping it or slipping between its hits, word for word.
  const stepping = (notes) => (notes || '').split('\n').map((l) => l.replace(/^[* ]+/, ''))
    .filter((l) => /jail|side ?step|\bSS[LR]\b|\bduck(ed|able)?\b/i.test(l));

  // From this many frames you can see the first hit coming and answer it. You can change it in the app.
  const REACT = 24;
  const WORDS = { h: 'high', m: 'mid', l: 'low', sm: 'special mid', sp: 'special', t: 'throw' };
  // The ways their string can end after the same start. Null for a single hit.
  const presses = (parts) => parts.filter((p) => /\d/.test(p)).length;
  function followups(rows, input) {
    const own = input.split(/[,>]/), start = loose(own.slice(0, -1).join(','));
    // A direction before the last part, as in "f,F+3", is a motion and not a hit.
    if (own.length < 2 || !/\d/.test(own[own.length - 2])) return null;
    const ends = rows.map(([command, , level, , , block]) => ({ parts: command.split(/[,>]/), hits: levels(level), block: (block || '').split(',').pop().trim() }))
      .filter((r) => r.parts.length === own.length && loose(r.parts.slice(0, -1).join(',')) === start)
      .map((r) => {
        // Some rows list fewer levels than hits: then the last hit's level isn't known.
        const level = r.hits.length < presses(r.parts) ? '' : r.hits[r.hits.length - 1];
        return { input: r.parts[own.length - 1].trim(), level: level ? WORDS[level.replace(/[^a-z]/g, '')] || level : 'level not listed', known: !!level, high: isHigh(level), block: r.block };
      });
    const highs = ends.filter((e) => e.high).length;
    const duck = highs && ends.some((e) => e.known && !e.high) ? 'Ducking is a gamble: not every ending is high' : '';
    return { after: own.slice(0, -1).join(','), ends, duck };
  }

  // Answers that are not on any character's list but are moves all the same.
  const COMMON = ['Sidestep left', 'Sidestep right', 'Sidewalk left', 'Sidewalk right', 'Backdash', 'Block', 'Duck', 'Low parry',
    'Break with 1', 'Break with 2', 'Break with 1+2'];
  const knocksDown = (onHit) => /\d\s*d(?![a-z])/i.test(onHit || '');
  // The moves a response mentions by command, so their frames can sit beside it.
  function refs(text, rows) {
    const known = byCommand(rows, (r) => r[0]);
    const words = (text || '').split(/\s+/).map((w) => w.replace(/^\(+|[,.;:)]+$/g, ''));
    return [...new Set(words.map(known.key).filter((k) => k !== null))].map(known.get)
      .map(([input, name, level, , startup, block, onHit]) => ({ input, name, level, startup, block, down: knocksDown(onHit) }));
  }
  // Moves whose notes speak of a grounded opponent, with what they say. The data marks only some.
  const grounded = (rows) => rows.flatMap(([input, name, , , , , , , notes]) => {
    const note = (notes || '').split('\n').map((l) => l.replace(/^[* ]+/, '')).find((l) => /hits? grounded|grounded hit|on grounded/i.test(l));
    return note ? [{ input, name, note }] : [];
  });

  // Your throws, as a gamble. Fast enough to fit when their move is punishable; any, fastest first, when they are plus.
  function throwing(their, yours, block, crouching) {
    // A range that can go either way is not plus.
    const plus = block.worst > 0;
    if (crouching || block.crouch || (!plus && block.safe)) return [];
    const crushes = !plus && crush(their.tags).some((c) => c.code === 'pc');
    return yours.flatMap(([input, name, level, dmg, start, , , , notes]) => {
      const hits = levels(level), frames = /^i?(\d+)(?:~(\d+))?,?$/.exec((start || '').trim());
      // Commands naming a side or a situation can't be done face to face. A range counts as its slower end.
      if (!hits.length || !hits.every(isThrow) || !frames || /throw|^\(/i.test(input) || !standing(input)) return [];
      const slowest = +(frames[2] || frames[1]), hurt = damage((dmg || '').split('/')[0]);
      if (!hurt || (!plus && slowest > block.minus)) return [];
      const lines = (notes || '').split('\n').map((l) => l.replace(/^[* ]+/, '').trim());
      const button = /throw break:? *(1 or 2|1\+2|1|2)(?![+\d])/i.exec(notes || '');
      const note = lines.some((l) => /^(unbreakable|unbreakable throw|throw is unbreakable)$/i.test(l)) ? 'Can’t be broken'
        : crushes ? 'Can’t be broken after a power crush'
        : button ? `Can be broken with ${button[1]}` : 'Can be broken';
      return [{ input, name, frames: frames[2] ? `${frames[1]}~${frames[2]}` : frames[1], slowest, damage: hurt, note,
        risk: plus ? `They are ${block.text}: it works if they block or wait, and a quick attack can beat it` : '' }];
    }).sort((a, b) => (plus ? a.slowest - b.slowest : 0) || b.damage - a.damage || a.slowest - b.slowest).slice(0, 2);
  }

  // their: the move's game data. yours: your character's rows from the game data.
  // own: your punish pick against this move, and Wavu's punisher list for your character.
  function suggest(their, yours, own = {}, react = REACT) {
    const hit = levels(their.level);
    const hints = [];
    const breaks = /throw break:? *((?:1|2|none)[^\n*]*)/i.exec(their.notes || '');
    if (hit.some(isThrow)) hints.push('Break the throw' + (breaks ? `: ${breaks[1].trim()}` : ''));
    // Whether you can answer on sight, or have to decide before it comes.
    const first = startup(their.startup);
    // Lows just under the line can still be blocked on sight with practice.
    const seen = (low) => first >= react ? 'React' : low && first >= react - 3 ? 'Borderline' : 'Read';
    const when = (i, low) => i > 0 ? `Hit ${i + 1}: ` : first === null ? '' : `${seen(low)} (i${first}): `;
    // Past the first hit, a high is only called duckable where it is known to be.
    const can = duckable(their);
    const high = hit.findIndex((l, i) => isHigh(l) && (i === 0 || can.includes(i + 1))), low = hit.findIndex(isLow);
    if (high >= 0) hints.push(when(high) + 'Duck the high hit');
    if (low >= 0) hints.push(when(low, true) + 'Block or parry the low hit');
    if (homing(their.tags)) hints.push('Homing');
    for (const c of crush(their.tags)) {
      hints.push({ cs: 'It ducks highs: don’t use a high', js: 'It jumps lows: don’t use a low', pc: 'It power crushes: go low or throw' }[c.code]);
    }
    // Your moves that could beat it on the way in: the earliest crush first.
    const wanted = { cs: hit.some(isHigh), js: hit.some(isLow), pc: hit.some((l) => !isThrow(l) && !isLow(l)) };
    const crushes = CRUSH.filter(([code]) => wanted[code]).map(([code, label]) => ({ label, moves: yours
      .map(([input, name, , dmg, start, , , , , tags]) => ({ input, name, damage: damage(dmg), frames: startup(start), at: crush(tags).find((c) => c.code === code) }))
      .filter((m) => m.at && standing(m.input) && m.damage > 0)
      .sort((a, b) => a.at.from - b.at.from || a.frames - b.frames || b.damage - a.damage)
      .slice(0, 2)
      .map((m) => ({ input: m.input, name: m.name, why: `${label.toLowerCase()} from frame ${m.at.from}, starts i${m.frames}` })) }))
      .filter((c) => c.moves.length);
    hints.push(...stepping(their.notes));
    const block = onBlock(their.block);
    const row = own.pick && byCommand(yours, (r) => r[0]).get(own.pick);
    const pick = own.pick ? { input: own.pick, name: (row || [])[1] || '', why: 'your pick' } : null;
    const none = { hints, crushes, punishes: [], pick, listed: [], throws: [], note: '', minus: block && !block.safe ? block.minus : null };
    if (!block || hit.every(isThrow)) return none;
    // After a blocked low you are crouching, so only "while standing" moves.
    const crouching = hit.length > 0 && isLow(hit[hit.length - 1]);
    const throws = throwing(their, yours, block, crouching);
    if (block.safe) return { ...none, throws, note: pick ? '' : `${block.text} on block: safe, don’t punish` };
    const listed = listedFor(own.list, yours, block.minus, crouching);
    const fit = yours.map(([input, name, level, dmg, start, , onHit]) =>
      ({ input, name, level: levels(level), damage: damage(dmg), frames: startup(start), launch: launches(onHit), down: knocksDown(onHit) }))
      .filter((m) => m.frames !== null && m.frames <= block.minus && m.damage > 0
        && (crouching ? /^ws\d/i.test(m.input) && m.input.split(',').length <= 2 : standing(m.input))
        && !m.level.some(isThrow) && !(block.crouch && m.level[0] && isHigh(m.level[0])))
      .sort((a, b) => b.launch - a.launch || b.damage - a.damage || a.frames - b.frames);
    // The best three are offered; every one that fits can be asked for.
    const punishes = fit.slice(0, 3)
      .map((m) => ({ input: m.input, name: m.name, frames: m.frames, launch: m.launch, down: m.down, why: `${block.text} on block, yours is i${m.frames}` }));
    return { ...none, throws, listed, punishes, all: fit.map((m) => m.input), note: pick || punishes.length || listed.length ? '' : `${block.text} on block: none of yours is fast enough` };
  }

  // Why the app picked what it shows, from the same values that picked it. Null where the data gives no reason.
  function reason({ level }, { punishes, pick, listed, note, minus }) {
    if (pick) return { label: 'Your punish pick', text: '' };
    const best = punishes[0];
    if (best) {
      // A punish that launches or knocks down is ranked above one that only does more damage.
      const does = !best.launch ? 'does the most damage of the quick moves checked' : best.down ? 'knocks down' : 'launches';
      return { label: 'Best punish', text: `You have ${minus} frames after blocking. ${best.input} starts in ${best.frames} and ${does}.` };
    }
    if (listed[0]) return { label: 'Best punish', text: `Wavu Wiki lists it for -${minus} on block.` };
    if (note) return { label: 'Why', text: `${note}.` };
    const hit = levels(level);
    return hit.length === 1 && isHigh(hit[0]) ? { label: 'Why', text: 'It is a high, so ducking makes it miss.' } : null;
  }

  const allThrows = (hit) => hit.length > 0 && hit.every(isThrow);
  // How to stop a move, before any answer to it.
  function stop(level) {
    const hit = levels(level);
    return allThrows(hit) ? 'Break the throw' : !hit.length ? 'Block it' : isLow(hit[hit.length - 1]) ? 'Block low'
      : hit.length === 1 && isHigh(hit[0]) ? 'Duck it, or block' : hit.some(isLow) ? 'Block, watching for the low' : 'Block it';
  }
  // Blocked, it leaves them far enough behind for the fastest punish there is.
  function punishable({ level, block }) {
    const b = onBlock(block);
    return !!b && !b.safe && b.minus >= 10 && !allThrows(levels(level));
  }
  const sideOf = (code) => ({ SSL: 'left', SWL: 'left', SSR: 'right', SWR: 'right' })[code] || '';
  // Which side a move follows you to, from notes such as "Has good left sidestep tracking".
  const tracking = (notes) => [...new Set((notes || '').split('\n').flatMap((line) => {
    if (!/track|homing to|cannot be side ?stepped/i.test(line) || /no tracking|increased|assuming|impacts|score|whiff/i.test(line)) return [];
    const left = /\bleft\b|SSL|SWL/i.test(line), right = /\bright\b|SSR|SWR/i.test(line);
    const side = left && !right ? 'left' : right && !left ? 'right' : /both|side ?steps|SSL.*SSR/i.test(line) ? 'both sides' : '';
    return side ? [`Tracks ${side}${/pseudo|\?/i.test(line) ? ' (partly)' : ''}`] : [];
  }))];
  // Ways past a move other than punishing it, only as far as the data says.
  // Each way is [what to do, why, your move to follow with, whether that move launches, your combo from it].
  // `own` is the follow-up you chose; comboOf(command) is the combo you saved from it.
  function evade({ level, tags, notes, beatenBy }, yours = [], own, comboOf = () => '') {
    const all = levels(level), hit = all.filter((l) => !isThrow(l)), ways = [];
    // Ducked, you are crouching: your while standing launcher if you have one, else your hardest.
    const after = yours.filter(([input]) => /^ws\d/i.test(input) && !input.includes(','))
      .sort((a, b) => launches(b[6]) - launches(a[6]) || damage(b[3]) - damage(a[3]))[0];
    // What follows a duck belongs to the last hit: after an earlier one their string goes on.
    let last = null;
    const duck = (what, follow, why = '') => {
      const way = [what, why, follow ? after && after[0] : undefined, follow && !!after && launches(after[6])];
      if (follow) last = way;
      ways.push(way);
    };
    if (all.length === 1 && hit.length === 1 && isHigh(hit[0])) duck('Duck it', true);
    else for (const n of duckable({ level, notes, beatenBy }).reverse()) duck(`Duck hit ${n}`, n === all.length, marks(beatenBy).includes(n) ? 'your mark' : 'Wavu’s note, not confirmed');
    if (homing(tags)) ways.push(['Homing', '']);
    ways.push(...tracking(notes).map((t) => [t, '']));
    // "Whiffs vs SSR, SW from 2nd block": once you block that hit, step and the next one misses.
    const notesLeft = [], stepped = [];
    for (const line of new Set((notes || '').split('\n').map((l) => l.replace(/^[* ]+/, '')))) {
      const [, mine, sides, at] = line.match(/^(Yours: )?(?:Whiffs vs|Can(?= SS)) ([SWLR, /]+(?:(?:and|or) [SWLR, /]+)*)(?:hit )?(?:from|after) (\d+)\w\w (?:block|hit)/i) || [];
      if (at) stepped.push([sides.includes('SSL') && !sides.includes('SSR') ? 'left' : sides.includes('SSR') && !sides.includes('SSL') ? 'right' : '', +at + 1, mine ? 'your mark' : '']);
      // Other lines that say it can be stepped. Lines about how the move itself moves are not about this.
      else if (/whiffs? .*\b(SS[LR]?|SW[LR]?)\b|can be side ?stepped/i.test(line)) notesLeft.push(line);
    }
    for (const [side, to, why] of stepped) ways.push([`Sidestep${side && ' ' + side} hit ${to}`, why]);
    if (!stepped.length) for (const [, code] of String(tags || '').matchAll(/stp:(\w+)/g)) ways.push([`Sidestep ${sideOf(code) || 'it'}`, '']);
    for (const line of notesLeft) ways.push(['Sidestep', line]);
    // "Interrupt with i10 from 2nd block": your hardest move that is quick enough.
    for (const [, mine, frames, at] of String(notes || '').matchAll(/(Yours: )?Interrupt with i(\d+) from (\d+)\w\w (?:block|hit)/gi)) {
      const quick = yours.filter(([input, , level, , start]) => startup(start) !== null && startup(start) <= +frames && !/\.|^ws/i.test(input) && !levels(level).some(isThrow))
        .sort((a, b) => damage(b[3]) - damage(a[3]))[0];
      ways.push([`Interrupt after hit ${at}`, [quick ? '' : `needs i${frames}`, mine ? 'your mark' : ''].filter(Boolean).join(', '), quick && quick[0]]);
    }
    // After a step they have missed: the follow-up you chose. None is guessed.
    for (const way of ways) {
      const stepped = way[0].startsWith('Sidestep');
      if (own && (stepped || way === last)) way[2] = own;
      const route = way[2] && comboOf(way[2]);
      if (route) way[4] = route;
    }
    return ways;
  }
  // The shorter strings a string can be cut to, longest first. A direction on its own,
  // as in "f,F+3", is a motion and not a place to stop.
  function stops(input) {
    const parts = input.split(/(?=[,>])/);
    return parts.slice(0, -1).map((_, i) => parts.slice(0, parts.length - 1 - i))
      .filter((p) => /\d/.test(p[p.length - 1])).map((p) => p.join(''));
  }
  // The one thing to do about a move, from what suggest() found.
  function doThis({ level, block: onblock }, { punishes, pick, listed, note, first: given }, duck) {
    if (duck && !pick) return duck[2] ? `${duck[0]}, then punish with ${duck[2]}` : duck[0];
    if (allThrows(levels(level))) return given || stop(level);
    const best = pick || punishes[0] || listed[0];
    const first = given || stop(level);
    if (best) return `${first}, then punish with ${best.input}`;
    const b = onBlock(onblock);
    return b && b.safe ? `${first}. It is safe, so don’t punish` : note ? `${first}. None of your moves is fast enough to punish` : first;
  }

  // What to learn first: 1 quick safe pokes, 2 other safe moves, 3 punishers and launchers, 4 the rest.
  // Within a group the faster move comes first. Safe means -9 or better: no punish takes under 10 frames.
  function learnRank({ level, damage: dmg, startup: start, block, hit }, input) {
    const b = onBlock(block), frames = startup(start);
    const usable = standing(input) && damage(dmg) > 0 && !levels(level).some(isThrow);
    const safe = usable && !!b && b.worst >= -9;
    const group = safe && frames !== null && frames <= 15 ? 1 : safe ? 2 : usable && (launches(hit) || damage(dmg) >= 25) ? 3 : 4;
    return group * 1000 + (frames === null ? 999 : frames);
  }

  // After a blocked move that leaves you ahead but can't be punished: what you might try next.
  // A little ahead, a safe quick mid. Further ahead, your hardest safe mid and a low. A throw either way.
  // `rows` are your character's, `jab` the startup of theirs. Nothing here is guaranteed.
  function turn(rows, { level, block }, jab) {
    const last = levels(level).pop() || '';
    const figures = ((block || '').split(',').pop().match(/[+-]?\d+/g) || []).map(Number);
    if (!figures.length || figures.some((n) => n > -1 || n < -9)) return null;
    if (/l$/i.test(String(level || '').split(',').pop().trim()) || levels(level).some(isThrow) || !last) return null;
    const plus = -Math.max(...figures), far = plus >= 5;
    const figure = (s) => (String(s || '').split(',').pop().match(/[+-]?\d+/g) || []).map(Number);
    const mine = rows.map((r) => ({ input: r[0], name: r[1], row: r, level: String(r[2] || '').trim().toLowerCase(),
      damage: damage(r[3] || ''), frames: startup(r[4]), block: figure(r[5]).length ? Math.min(...figure(r[5])) : null, tags: r[9] || '' }))
      .filter((m) => /^([udfb]{1,2}\+)?[1-4](\+[1-4])*$/i.test(m.input) && !/(^| )(h[sbe]?|ra)(:| |$)/.test(m.tags.replace(/(^| )he(:\S*)?/g, ''))
        && m.damage > 0 && m.frames !== null && m.frames < plus + jab);
    const safe = mine.filter((m) => m.level === 'm' && m.block !== null && m.block >= -9);
    const mid = safe.sort(far ? (a, b) => b.damage - a.damage || a.frames - b.frames : (a, b) => b.block - a.block || a.frames - b.frames)[0];
    const low = far && mine.filter((m) => m.level === 'l' && m.block !== null).sort((a, b) => b.damage - a.damage || a.frames - b.frames)[0];
    // A c after their figure: they are left crouching, where a throw misses.
    const toss = !/\dc/.test((block || '').split(',').pop()) && mine.find((m) => m.input === '1+3' && m.level.startsWith('t'));
    const moves = [mid && { ...mid, why: far ? 'hardest safe mid' : 'safe poke' },
      low && { ...low, why: low.block <= -10 ? 'low, but punishable if blocked' : 'low' },
      toss && { ...toss, why: 'if they keep blocking' }].filter(Boolean);
    return moves.length ? { plus, moves } : null;
  }

  const api = { turn, marked: marks, duckable, ducking, reason, evade, stop, punishable, stops, doThis, learnRank, REACT, suggest, damage, crush, homing, loose, followups, COMMON, refs, grounded };
  if (typeof module !== 'undefined') module.exports = api; else root.Suggest = api;
})(this);
