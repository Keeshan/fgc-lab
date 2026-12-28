// What to try against one of their moves, what you have found, and the answer that follows. No DOM, no storage.
(function (root) {
  const Split = typeof module !== 'undefined' ? require('../../core/split.js') : root.Split;
  const levels = (s) => String(s || '').toLowerCase().split(',').map((x) => x.trim()).filter(Boolean);
  const isThrow = (l) => l.startsWith('t');
  const isHigh = (l) => l.startsWith('h');
  const isLow = (l) => !isThrow(l) && l.endsWith('l');
  const ACTION = { duck: 'duck', sidestep: 'sidestep', jab: 'interrupt' };
  const nth = (n) => n + (['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] || 'th');

  // Every check you have answered, kept as one text: "punish Jin ws2=no;duck 2=yes".
  const read = (tried) => new Map(String(tried || '').split(';').filter((t) => t.includes('='))
    .map((t) => [t.slice(0, t.lastIndexOf('=')), t.slice(t.lastIndexOf('=') + 1)]));
  const write = (map) => [...map].map(([k, v]) => `${k}=${v}`).join(';');

  // The hits Wavu's notes say jail: block the hit before and you can't duck them. n: the move's hits.
  // "Jail from 1st block" covers the hits after the 1st, "Jails" alone every later one. What is about a
  // hit landing, or about the buttons you press while blocking, says nothing about ducking.
  const JAILS = /^[* ]*Jails?(?:\s*$| if any hit is blocked| (?:from|on) (?:(\d+)\w\w(?: (?:or|to) \d+\w\w)? |first |any )?(?:block|attack)(?! inputs))/i;
  function jails(notes, n) {
    const out = new Set();
    for (const line of String(notes || '').split('\n')) {
      const said = JAILS.exec(line) || (/^[* ]*Both hits jail on block/i.test(line) ? [] : null);
      if (said) for (let at = (+said[1] || 1) + 1; at <= n; at++) out.add(at);
    }
    return [...out].sort((a, b) => a - b);
  }

  // What the data says gets past a hit, besides ducking: sides { hit: 'left' | 'right' | 'both' } and
  // jabs { hit: the speed Wavu names }. n: the move's hits. jab: your jab's startup.
  function says(notes, tags, n, jab) {
    const found = {}, sides = {}, jabs = {};
    const side = (hit, code) => {
      if (hit >= 1 && hit <= n) (found[hit] || (found[hit] = new Set())).add(/L$/.test(code) ? 'left' : /R$/.test(code) ? 'right' : 'both');
    };
    for (const line of String(notes || '').split('\n')) {
      const whiff = /^[* ]*Whiffs vs ([SWLR, /]+(?:(?:and|or) [SWLR, /]+)*)(?:hit )?(?:from|after) (\d+)\w\w (?:block|hit)/i.exec(line);
      if (whiff) for (const code of whiff[1].toUpperCase().match(/S[SW][LR]?/g) || []) side(+whiff[2] + 1, code);
      const gap = !/^[* ]*Yours:/.test(line) && /interrupt with i(\d+)(?: from (\d+)\w\w (?:block|hit))?/i.exec(line);
      const hit = gap && (+gap[2] || 1) + 1;
      if (gap && jab && +gap[1] >= jab && hit <= n) jabs[hit] = +gap[1];
    }
    if (!Object.keys(found).length) for (const [, code] of String(tags || '').matchAll(/stp:(\w+)/g)) side(n, code.toUpperCase());
    for (const [hit, set] of Object.entries(found)) sides[hit] = set.has('both') || set.size > 1 ? 'both' : [...set][0];
    return { sides, jabs };
  }

  // The lines a move gets, only where the data allows each could work. A duck, a sidestep or a jab can be on more
  // than one hit: hits lists them and hit is the one shown. yours: your own result
  // ('yes', 'no', 'left', 'right', 'both'). data: what holds until you have one, and why says so.
  // about: { level, notes, tags, beatenBy (the marks in force), entry (yours: tried), me,
  //   duck and sidestep (the game has them), duckable (hits), jab (your jab's startup), punishable,
  //   punishes (commands, best first), pick (the punish you are looking at), at (the hits you are looking at, by kind) }
  function checks({ level, notes, tags, beatenBy, entry = {}, me, duck, sidestep, duckable = [], jab, punishable, punishes = [], pick, at = {} }) {
    const hit = levels(level), n = hit.length, tried = read(entry.tried);
    const out = [];
    const SIDE = { left: 'left', right: 'right', either: 'both' };
    const line = (kind, h, data, why) => {
      const mark = Split.marked(beatenBy, ACTION[kind]).find((m) => m.hit === h);
      const marked = mark && (kind === 'sidestep' ? SIDE[mark.side] : 'yes');
      // A duck is true for everyone. A sidestep and a jab depend on your character, and yours wins over a mark.
      const key = kind === 'duck' ? `duck ${h}` : `${kind} ${me} ${h}`;
      return { kind, hit: h, key, yours: kind === 'duck' ? marked || tried.get(key) : tried.get(key) || marked, data, why };
    };
    // The hit you are looking at, else the one you found to work, else one you tried, else one the data
    // speaks for, else the first of them.
    const choose = (kind, lines) => {
      const shown = lines.find((l) => l.hit === at[kind]) || lines.find((l) => l.yours && l.yours !== 'no') || lines.find((l) => l.yours)
        || lines.find((l) => l.data === 'yes' || (kind === 'sidestep' && l.data)) || lines[0];
      if (shown) out.push({ ...shown, hits: lines.map((l) => l.hit).sort((a, b) => a - b) });
    };
    const data = says(notes, tags, n, jab);
    // A hit you marked, in Edit or before, has its line whatever the data allows.
    const mine = (l) => !!l.yours;
    if (duck) {
      const jailed = jails(notes, n), lines = [];
      for (let h = 1; h <= n; h++) {
        const said = duckable.includes(h) ? ['yes', 'Wavu says it works'] : jailed.includes(h) ? ['no', 'Wavu says it jails'] : [];
        const l = line('duck', h, ...said);
        if ((h > 1 && (isHigh(hit[h - 1]) || duckable.includes(h))) || mine(l)) lines.push(l);
      }
      choose('duck', lines);
    }
    // The last hit comes first: it is the one a step is most often for.
    if (sidestep) {
      const homing = /(?:^| )hom/.test(tags || '');
      choose('sidestep', hit.map((_, i) => n - i).map((h) => line('sidestep', h, ...(data.sides[h] ? [data.sides[h], 'Wavu says it works'] : [])))
        .filter((l) => !homing || mine(l)));
    }
    const gap = /interrupt with i(\d+)/i.exec(notes || '');
    const open = !!jab && !(gap && +gap[1] < jab);
    if (duck) choose('jab', hit.map((_, i) => i + 1).map((h) => line('jab', h, ...(data.jabs[h] ? ['yes', 'Wavu says it works'] : [])))
      .filter((l) => (l.hit > 1 && (data.jabs[l.hit] || (l.hit === 2 && open))) || mine(l)));
    if (punishable && punishes.length) {
      const key = (c) => `punish ${me} ${c}`;
      // One that didn't work, or whiffs, is ruled out for this move until you restore it.
      const out_ = (c) => ['no', 'whiffs'].includes(tried.get(key(c))), worked = (c) => tried.get(key(c)) === 'yes';
      const commands = punishes.filter((c) => !out_(c)).sort((a, b) => worked(b) - worked(a)), hidden = punishes.filter(out_);
      // The one you are looking at, else the first: what worked comes first.
      const command = commands.includes(pick) ? pick : commands[0];
      // With none left to try, the line is answered.
      out.push({ kind: 'punish', command, commands, hidden, key: command && key(command), yours: command ? tried.get(key(command)) : 'no', data: 'yes', why: 'frame data says it works' });
    }
    return out;
  }

  // A result under its key; none takes it back.
  const record = (tried, key, result) => {
    const map = read(tried);
    if (result) map.set(key, result); else map.delete(key);
    return write(map);
  };

  // The marks as they stand for your character: your sidestep and jab results over the ones everyone has.
  // frames: your jab's startup, kept with a jab that works.
  function mineOver(beatenBy, tried, me, frames) {
    let out = beatenBy;
    for (const [key, result] of read(tried)) {
      const found = /^(sidestep|jab) (.+) (\d+)$/.exec(key);
      if (!found || found[2] !== me) continue;
      const side = { left: 'left', right: 'right', both: 'either' }[result];
      const detail = found[1] === 'sidestep' ? (side ? { side } : null) : result === 'yes' ? { frames } : null;
      out = Split.setMark(out, ACTION[found[1]], +found[3], detail);
    }
    return out;
  }

  // How to do the answer in plain words. stop: how the game says to stop one level. text: the answer shown.
  function how(level, input, stop = (l) => isThrow(l) ? 'Break the throw' : isLow(l) ? 'Block low' : 'Block it', text = '', card) {
    if (/\bduck/i.test(text)) return 'Hold down to crouch under it';
    if (/side ?step/i.test(text)) return 'Tap up or down once to step';
    if (/side ?walk/i.test(text)) return 'Tap up or down twice and hold';
    if (/back ?dash/i.test(text)) return 'Tap back twice';
    if (/low parry/i.test(text)) return 'Tap down-forward as the low comes';
    if (/\bjab before/i.test(text)) return 'Press 1 to jab';
    const cut = /^interrupt after hit (\d+), then (\S+)/i.exec(text);
    if (cut) return `Press ${cut[2]} right after you block the ${nth(+cut[1])} hit`;
    // Neither a punish nor a block: a command is pressed, the app's other answers say when, and your words speak for themselves.
    if (text && !input && !/^(block|break)/i.test(text)) return /^\S*\d\S*$/.test(text) ? `Press ${text}` : (card && card.when) || '';
    const hit = levels(level), broken = (l) => /throw/i.test(stop(l));
    if (hit.length && hit.every(broken)) return 'Break the throw';
    const stance = hit.filter((l) => !broken(l)).map((l) => /low|crouch/i.test(stop(l)) ? 'crouch' : 'stand').filter((s, i, all) => s !== all[i - 1]);
    const block = !stance.length ? 'Block it' : stance.length === 1 ? (stance[0] === 'crouch' ? 'Crouch and hold back' : 'Stand and hold back')
      : stance.join(', then ').replace(/^./, (c) => c.toUpperCase());
    if (!input) return block;
    return /^ws/i.test(input) ? `${block}, then press ${input.slice(2)} as you stand up` : `${block}, then press ${input}`;
  }

  // The first that applies: what you wrote, a way past that you marked, the app's answer, how to stop it.
  // about: { level, written (texts), beatenBy, follow (your move after a duck), cards (the app's answers),
  //   punishes (commands), tried, me, stop (words) }
  function answer({ level, written = [], beatenBy, follow, cards = [], punishes = [], tried, me, stop }) {
    const n = levels(level).length, found = read(tried);
    const punishOf = (text) => punishes.includes(text) ? text : '';
    const after = (input) => input ? `${stop}, then ${input}` : '';
    if (written.length) {
      const input = written.length === 1 ? punishOf(written[0]) : '';
      return { from: 'you', input, text: after(input) || written.join(', ') };
    }
    const marks = (action) => Split.marked(beatenBy, action);
    const block = (at) => at === 1 ? '' : at === 2 ? 'Block 1st, ' : `Block the first ${at - 1}, `;
    const cap = (s) => s.replace(/^./, (c) => c.toUpperCase());
    const way = (at, what, then = '') => ({ from: 'check', text: cap(block(at) + what) + (then && `, then ${then}`), input: then });
    const duck = marks('duck').pop();
    if (duck) return way(duck.hit, n > 1 ? `duck ${nth(duck.hit)}` : 'duck it', duck.hit === n && follow ? follow : '');
    const step = marks('sidestep').pop();
    if (step) return way(step.hit, step.side === 'either' ? 'sidestep either way' : `sidestep ${step.side}`);
    const cut = marks('interrupt')[0];
    if (cut) return way(cut.hit, `jab before the ${nth(cut.hit)}`);
    const landed = punishes.find((c) => found.get(`punish ${me} ${c}`) === 'yes');
    if (landed) return { from: 'check', text: after(landed), input: landed, punish: true };
    const whiffs = (text) => found.get(`punish ${me} ${text}`) === 'whiffs';
    const failed = (text) => found.get(`punish ${me} ${text}`) === 'no' || whiffs(text)
      || [...found].some(([k, v]) => v === 'no' && ((k.startsWith('duck ') && text.startsWith(`Duck hit ${k.slice(5)}`))
        || (k.startsWith(`sidestep ${me} `) && text.startsWith('Sidestep'))));
    // Where the app's answer was a punish that whiffs, the next that may reach takes its place.
    const next = cards.length && whiffs(cards[0]) && punishes.find((c) => !failed(c));
    const text = next || cards.find((c) => !failed(c));
    if (!text) return { from: 'app', text: stop, input: '' };
    const input = punishOf(text);
    return { from: 'app', input, text: after(input) || text };
  }

  // Why an answer is not to be taken as fact, if it isn't. hits: the move's; wavu: those Wavu alone says can be ducked.
  function doubt({ text, hits, wavu = [], card }) {
    const duck = /\bduck(?: hit (\d+))?/i.exec(text);
    if (duck && wavu.includes(+(duck[1] || hits))) return 'Not confirmed: from Wavu’s note';
    return card && card.unverified ? 'Unverified' : '';
  }

  const api = { doubt, checks, jails, says, answer, how, record, read, mineOver };
  if (typeof module !== 'undefined') module.exports = api; else root.Checks = api;
})(this);
