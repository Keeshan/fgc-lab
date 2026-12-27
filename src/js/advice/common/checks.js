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

  // The checks a move gets, only where the data allows each could work.
  // about: { level, notes, tags, beatenBy (the marks in force), entry (yours: tried, checked, beatenBy), me,
  //   duck and sidestep (the game has them), duckable (hits), jab (your jab's startup), punishable, punishes (commands) }
  function checks({ level, notes, tags, beatenBy, entry = {}, me, duck, sidestep, duckable = [], jab, punishable, punishes = [] }) {
    const hit = levels(level), n = hit.length, tried = read(entry.tried);
    // Checked before results were kept one by one: all of it counts.
    const old = !entry.tried && !!(entry.checked || entry.beatenBy);
    const out = [];
    const add = (kind, at, key) => out.push({ kind, hit: at, key,
      done: old || tried.has(key) || Split.marked(beatenBy, ACTION[kind]).some((m) => m.hit === at) });
    if (duck) for (let at = 2; at <= n; at++) if (isHigh(hit[at - 1]) || duckable.includes(at)) add('duck', at, `duck ${at}`);
    if (sidestep && n && !/(?:^| )hom/.test(tags || '')) add('sidestep', n, `sidestep ${n}`);
    const gap = /interrupt with i(\d+)/i.exec(notes || '');
    if (duck && n > 1 && jab && !(gap && +gap[1] < jab)) add('jab', 2, 'jab');
    if (punishable && punishes.length) {
      const key = (c) => `punish ${me} ${c}`;
      const landed = punishes.find((c) => tried.get(key(c)) === 'yes'), next = punishes.find((c) => !tried.has(key(c)));
      const command = landed || next;
      out.push({ kind: 'punish', command, key: command ? key(command) : `punish ${me}`, done: old || !!landed || !next });
    }
    return out;
  }

  // Test again: your punishes against this move and its other results are forgotten; other characters' punishes stay.
  const forget = (tried, me) => write(new Map([...read(tried)].filter(([k]) => k.startsWith('punish ') && !k.startsWith(`punish ${me} `))));
  // Whether there is anything of yours for Test again to forget.
  const started = (tried, me) => read(tried).size > read(forget(tried, me)).size;
  const record = (tried, key, result) => write(read(tried).set(key, result));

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
    const failed = (text) => found.get(`punish ${me} ${text}`) === 'no'
      || [...found].some(([k, v]) => v === 'no' && ((k.startsWith('duck ') && text.startsWith(`Duck hit ${k.slice(5)}`))
        || (k.startsWith('sidestep ') && text.startsWith('Sidestep'))));
    const text = cards.find((c) => !failed(c));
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

  const api = { doubt, checks, answer, how, record, forget, read, started };
  if (typeof module !== 'undefined') module.exports = api; else root.Checks = api;
})(this);
