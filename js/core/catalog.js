// How a character's move list is grouped, filtered and sorted. Pure functions over the game data.
(function (root) {
  const S = typeof module !== 'undefined' ? require('../advice/tekken8/suggest.js') : root.Suggest;
  const has = (tags, code) => new RegExp('(^| )' + code).test(tags || '');
  // Tekken 8's stance names, where its rules have been fetched.
  const stances = () => (typeof module !== 'undefined' ? require('./games.js').built.tekken8.game : root.Packs.tekken8 || {}).stances || {};
  const HEAT = 'Heat and Rage', STANDING = 'Standing', RISING = 'While standing up (ws)', THROWS = 'Throws', OWN = 'Your own moves';

  // The part of the list a move belongs to, worked out from its command and tags.
  function section(input, g) {
    if (!g) return OWN;
    if (/^[HR]\./.test(input) || ['hb', 'hs', 'ra'].some((c) => has(g.tags, c + '( |$)'))) return HEAT;
    if (/^t/.test(g.level) || /throw|^(1\+3|2\+4)$/i.test(input)) return THROWS;
    const stance = input.match(/^([A-Za-z]{2,})\./);
    if (stance) return stances()[stance[1]] || `${stance[1]} moves`;
    return /^ws/i.test(input) ? RISING : STANDING;
  }
  // Game order: Heat first, then standing, rising, each stance, throws, and your own.
  const order = (name) => ({ [HEAT]: 0, [STANDING]: 1, [RISING]: 2, [THROWS]: 4, [OWN]: 5 })[name] ?? 3;

  // The one number each value sorts and filters by, or undefined.
  const number = (text) => { const n = String(text || '').match(/[-+]?\d+/); return n ? +n[0] : undefined; };
  const values = (g = {}) => ({
    startup: number(String(g.startup || '').split(/[\s,]/)[0].replace(/^[^\d]+/, '')),
    block: number(String(g.block || '').split(',').pop()),
    hit: number(String(g.hit || '').split(',').pop()),
    counter: number(String(g.counter || '').split(',').pop()),
    damage: S.damage(g.damage) || undefined,
    recovery: number(g.recovery),
    total: number(g.total),
    reach: parseFloat(g.reach) || undefined,
    // Tracking scores: the wiki marks some with "?".
    tracksLeft: number(g.left),
    tracksRight: number(g.right),
  });

  const PROPERTIES = [['he', 'Heat engager'], ['hs', 'Heat smash'], ['hb', 'Heat burst'], ['ra', 'Rage art'], ['hom', 'Homing'], ['pc', 'Power crush'],
    ['cs', 'High crush'], ['js', 'Low crush'], ['trn', 'Tornado'], ['bbr', 'Balcony break'], ['fbr', 'Floor break'], ['wc', 'Wall crush'], ['chp', 'Chip damage']];
  const properties = (tags) => PROPERTIES.filter(([code]) => has(tags, code + (code === 'pc' || code === 'cs' || code === 'js' ? '' : '(:| |$)')));
  const levels = (level) => String(level || '').split(',').map((l) => l.trim().toLowerCase()[0]);

  // The side a move can be stepped to, where the data tags it: stp:SS, stp:SSL, stp:SWR and so on.
  const steps = (tags) => (String(tags || '').match(/stp:\w+/g) || []).map((t) => ({ SSL: 'left', SWL: 'left', SSR: 'right', SWR: 'right' })[t.slice(4)] || 'either side');
  const steppable = (g) => S.evade(g).some(([what]) => what.startsWith('Sidestep'));
  // Everything a search should find in a move, including what only shows once you open it.
  // "Sidestep" finds only moves you can step, so note lines that merely mention it are left out.
  const words = (input, g) => [...Object.values({ ...g, notes: String(g.notes || '').split('\n').filter((l) => !/side ?(step|walk)|\bS[SW][LR]?\b/i.test(l)).join(' ') }),
    ...properties(g.tags).map(([, label]) => label), section(input, g).replace(/^Side step.*/, ''),
    ...S.evade(g).map((way) => way.join(' ')), steppable(g) ? 'side steppable side step sidestep' : ''].join(' ');

  // Each filter: [name, label, choices, does this move pass]. An unset filter passes everything.
  const FILTERS = [
    ['level', 'Hit level', [['h', 'High'], ['m', 'Mid'], ['l', 'Low'], ['t', 'Throw']], (g, v, want) => levels(g.level).includes(want)],
    ['startup', 'Startup', [['10', 'up to 10'], ['12', 'up to 12'], ['15', 'up to 15'], ['20', 'up to 20']], (g, v, want) => v.startup <= +want],
    ['block', 'On block', [['punish', 'Punishable'], ['safe', 'Safe'], ['plus', 'Plus']], (g, v, want) => want === 'punish' ? S.punishable(g) : want === 'plus' ? v.block > 0 : v.block !== undefined && !S.punishable(g)],
    ['hit', 'On hit', [['1', 'Plus']], (g, v) => v.hit > 0],
    ['damage', 'Damage', [['20', '20 or more'], ['30', '30 or more'], ['50', '50 or more']], (g, v, want) => v.damage >= +want],
    ['property', 'Property', PROPERTIES, (g, v, want) => properties(g.tags).some(([code]) => code === want)],
    ['step', 'Sidestep', [['any', 'Can be sidestepped']], steppable],
    ['reach', 'Range', [['2', '2 or more'], ['2.5', '2.5 or more'], ['3', '3 or more']], (g, v, want) => v.reach >= +want],
    ['tracking', 'Tracking score', [['any', 'Recorded'], ['left', 'Left 10 or more'], ['right', 'Right 10 or more']],
      (g, v, want) => want === 'any' ? v.tracksLeft !== undefined || v.tracksRight !== undefined : (want === 'left' ? v.tracksLeft : v.tracksRight) >= 10],
    ['total', 'Total frames', [['40', 'up to 40'], ['50', 'up to 50'], ['60', 'up to 60']], (g, v, want) => v.total <= +want],
    ['into', 'Goes into', null, (g, v, want) => g.into === want],
  ];
  const passes = (g, chosen) => FILTERS.every(([name, , , test]) => !chosen[name] || (!!g && test(g, values(g), chosen[name])));

  // Another game's list: split by the kind of move, filtered by what its own data has.
  function make(game, rules) {
    const split = game.sections, props = game.properties;
    const stanced = (input) => (game.stanceSections || []).find((s) => input.toLowerCase().startsWith(s.toLowerCase() + '.'));
    const sectionOf = (input, g) => !g ? OWN : stanced(input) ? `${stanced(input)} stance` : (split.find(([tag]) => has(g.tags, tag + '( |$)')) || [])[1] || 'Moves';
    const at = (name) => name === OWN ? split.length + 1 : Math.max(split.findIndex(([, title]) => title === name), 0);
    const block = (g) => rules.onBlock(g.block);
    const numbers = (g = {}) => ({ ...values(g), startup: rules.startup(g.startup) ?? undefined, block: g.block && block(g) ? block(g).worst : undefined,
      damage: rules.damage(g.damage) || undefined });
    const has_ = (tags) => props.filter(([code]) => has(tags, code + '( |$)'));
    const filters = [
      ['level', 'Hit level', game.levels, (g, v, want) => rules.levels(g.level).includes(want)],
      ['startup', 'Startup', [['4', 'up to 4'], ['6', 'up to 6'], ['10', 'up to 10'], ['20', 'up to 20']], (g, v, want) => v.startup <= +want],
      ['block', 'On block', [['punish', 'Punishable'], ['safe', 'Safe'], ['plus', 'Plus']], (g, v, want) => want === 'punish' ? rules.punishable(g)
        : want === 'plus' ? v.block > 0 : v.block !== undefined && !rules.punishable(g)],
      ['hit', 'On hit', [['1', 'Plus']], (g, v) => v.hit > 0],
      ['damage', 'Damage', game.damageSteps.map((n) => [n, n + ' or more']), (g, v, want) => v.damage >= +want],
      ['property', 'Property', props, (g, v, want) => has_(g.tags).some(([code]) => code === want)],
      ['total', 'Total frames', [['40', 'up to 40'], ['50', 'up to 50'], ['60', 'up to 60']], (g, v, want) => v.total <= +want],
    ].filter((f) => f[2].length);
    return {
      section: sectionOf, order: at, values: numbers, properties: has_, FILTERS: filters, STANDING: (split[0] || [])[1] || 'Moves', OWN,
      passes: (g, chosen) => filters.every(([name, , , test]) => !chosen[name] || (!!g && test(g, numbers(g), chosen[name]))),
      words: (input, g) => [...Object.values(g), ...has_(g.tags).map(([, label]) => label), sectionOf(input, g)].join(' '),
    };
  }

  const api = { words, steps, section, order, values, properties, passes, FILTERS, STANDING, OWN };
  // Tekken 8's is the one above.
  api.for = (game, rules) => game.rules.rulebook === 'tekken8' ? api : make(game, rules);
  if (typeof module !== 'undefined') module.exports = api; else root.Catalog = api;
})(this);
