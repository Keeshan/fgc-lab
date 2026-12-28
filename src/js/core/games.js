// The games the app can show, and what a file you load is. No DOM, no storage.
(function (root) {
  const node = typeof module !== 'undefined';
  const Pack = node ? require('./pack.js') : root.Pack;
  const Model = node ? require('./model.js') : root.Model;
  const Split = node ? require('./split.js') : root.Split;
  const PackFiles = node ? require('./packfiles.js') : root.PackFiles;
  // A preloaded game, joined from its files. moves is the pack; data is what the files hold of yours.
  function preload(id) {
    if (!PackFiles.files[id + '/game.js']) return null;
    const files = Object.fromEntries(Object.entries(PackFiles.files).filter(([p]) => p.startsWith(id + '/')).map(([p, v]) => [p.slice(id.length + 1), v]));
    const { pack, data, screen } = Split.join(files);
    return { game: screen, moves: pack, data, yours: Split.yours(files) };
  }
  // In the browser each is built from the files that have arrived, and again when more do.
  const built = { tekken8: node ? preload('tekken8') : null, sf6: node ? preload('sf6') : null };
  // The screens ask for these by name.
  if (!node) root.Packs = {};
  // ---- fetching a game that comes with the app, a part at a time.
  const paths = (id) => PackFiles.paths.filter((p) => p.startsWith(id + '/'));
  const isCharacter = (path) => path.includes('/characters/');
  const names = (id) => paths(id).filter(isCharacter).map((p) => PackFiles.names[p]);
  // The files of these characters, and everything of the game that isn't a character's.
  // Character files that hold entries of yours are read whoever is on screen.
  const wanted = (id, who) => paths(id).filter((p) => !isCharacter(p) || PackFiles.holds.includes(p) || who.includes(PackFiles.names[p]));
  // Fetched, and joined into the game: a file can arrive after the game was last put together.
  const joined = (id, who) => { const there = new Set(built[id].moves.characters.map((c) => c.name)); return who.every((n) => there.has(n)); };
  const has = (id, who) => !!built[id] && wanted(id, who).every((p) => PackFiles.files[p]) && joined(id, who);
  const whole = (id) => !!built[id] && paths(id).every((p) => PackFiles.files[p]) && joined(id, names(id));
  // Every character some text names. Too many is harmless; one left out could be misread.
  const mentioned = (id, text) => names(id).filter((n) => new RegExp(`(?<![A-Za-z])${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z])`).test(text));
  function refresh(id) {
    built[id] = preload(id);
    if (built[id]) root.Packs[id] = built[id].game;
  }
  async function get(id, list) {
    await PackFiles.need(list);
    refresh(id);
  }
  // The characters named in the text or in your own files in the folder, and those on screen.
  async function need(id, text, onScreen) {
    await PackFiles.need(wanted(id, []));
    const game = PackFiles.files[id + '/game.js'];
    const own = wanted(id, []).filter((p) => !p.endsWith('/game.js')).map((p) => PackFiles.files[p]);
    const who = [...mentioned(id, text + JSON.stringify([own, game.settings || ''])), ...onScreen((game.screen || {}).defaults || {})];
    await get(id, wanted(id, who));
  }
  const all = (id) => get(id, paths(id));
  const FIRST = 'tekken8';
  // A pack may be a few times the size of a preloaded game. A file may be far bigger: the app's own backup of a
  // loaded game holds the pack, indented, and your notes.
  const MAX_PACK = 12e6, MAX_FILE = 4e7;
  const preloaded = (id) => Object.prototype.hasOwnProperty.call(built, id);
  // A pack you loaded takes its screens and rules from the preloaded game it follows. One that follows none
  // is a game somebody made: its screens come from the rules it sets.
  const PLAIN = { stances: {}, sides: {}, sections: [], levels: [], damageSteps: ['10', '50', '100'], properties: [], extras: [], terms: [],
    groups: ['Observe'] };
  const MECHANICS = [['sidestep', 'Sidesteps'], ['throws', 'Throws'], ['stances', 'Stances']];
  function made(rules) {
    const mechanics = rules.mechanics || [], on = (m) => mechanics.includes(m);
    const stances = on('stances') ? rules.stances || [] : [];
    return { ...PLAIN,
      rules: { ...rules, rulebook: 'shared', mechanics, stances },
      sides: on('sidestep') ? built.tekken8.game.sides : {},
      levels: (rules.levels || []).map(([name]) => [name.toLowerCase(), name]),
      stanceSections: stances,
      defence: ['Block standing', 'Block crouching', ...(on('throws') ? ['Break the throw'] : [])],
      movement: [...(on('sidestep') ? ['Sidestep left', 'Sidestep right'] : []), 'Jump', 'Backdash'] };
  }
  // ---- the rules of a game that comes with the app, as you may change them. Only what differs is kept, with your
  // data. The advice goes on reading the codes its moves use, whatever you do to the list here.
  const BUILT_RULES = {
    tekken8: { buttons: ['1', '2', '3', '4'], levels: [['h', 'stand'], ['m', 'stand'], ['l', 'crouch'], ['sm', 'either'], ['sp', 'either'], ['t', 'none']],
      // The levels the advice reads by name.
      needs: ['h', 'm', 'l', 't'] },
    sf6: { buttons: ['LP', 'MP', 'HP', 'LK', 'MK', 'HK'], levels: [['m', 'either'], ['oh', 'stand'], ['l', 'crouch'], ['t', 'none']], needs: ['m', 'oh', 'l', 't'] },
  };
  const MECHANIC_NAMES = { sidestep: 'Sidesteps', duck: 'Ducking', throws: 'Throws', stances: 'Stances', parry: 'Drive Parry', driveImpact: 'Drive Impact',
    driveRush: 'Drive Rush', reversal: 'Reversals' };
  const original = (id) => {
    const g = built[id].game;
    return { name: g.name, mechanics: g.rules.mechanics, buttons: BUILT_RULES[id].buttons, stances: Object.keys(g.stances || {}), levels: BUILT_RULES[id].levels };
  };
  const BLOCKED = ['stand', 'crouch', 'either', 'none'];
  const isWords = (a) => Array.isArray(a) && a.length <= 100 && a.every((x) => typeof x === 'string' && x.length <= 40);
  // Only the parts that are well formed and differ from the original. null where nothing does.
  function changes(id, wanted) {
    const was = original(id), out = {};
    const w = wanted && typeof wanted === 'object' ? wanted : {};
    const set = (key, ok) => { if (ok(w[key]) && JSON.stringify(w[key]) !== JSON.stringify(was[key])) out[key] = w[key]; };
    set('name', (v) => typeof v === 'string' && v.trim() !== '' && v.length <= 100);
    for (const key of ['mechanics', 'buttons', 'stances']) set(key, isWords);
    set('levels', (v) => Array.isArray(v) && v.length <= 50 && v.every((l) => Array.isArray(l) && typeof l[0] === 'string' && l[0].length <= 40 && BLOCKED.includes(l[1])));
    return Object.keys(out).length ? out : null;
  }
  // What your changes take away: levels the moves still use, and mechanics some ready-made advice needs.
  function missing(id, wanted) {
    const now = { ...original(id), ...changes(id, wanted) };
    const names = now.levels.map(([n]) => n.toLowerCase());
    return { levels: BUILT_RULES[id].needs.filter((n) => !names.includes(n)), mechanics: original(id).mechanics.filter((m) => !now.mechanics.includes(m)) };
  }
  // Choices for the hit level filter, with the levels you added.
  const levelChoices = (choices, levels) => choices.length ? [...choices, ...(levels || []).filter(([n]) => !choices.some(([c]) => c === n.toLowerCase())
    && !BUILT_RULES.tekken8.levels.some(([c]) => c === n)).map(([n]) => [n.toLowerCase(), n])] : choices;
  // A game that comes with the app, as you have changed its rules.
  function dressed(game, wanted) {
    const id = game.id, own = changes(id, wanted), now = { ...original(id), ...own };
    return { ...game, name: now.name, changed: own, levels: levelChoices(game.levels || [], own && own.levels),
      rules: { ...game.rules, mechanics: now.mechanics, buttons: now.buttons, stances: now.stances, levels: now.levels } };
  }
  function of(id, file) {
    // Every move has its ID before anything points to it.
    if (file) Split.ids(file);
    // Fields of your own come with the pack, whether or not you are working on its files.
    if (preloaded(id) && !file) return { ...built[id].game, moves: built[id].moves, fields: built[id].moves.fields || [] };
    // A preloaded game read from the files you are working on.
    if (preloaded(id)) return { ...built[id].game, moves: file, file, fields: file.fields || [] };
    const rules = file.rules || {};
    const followed = preloaded(rules.rulebook) ? built[rules.rulebook].game : null;
    const base = followed ? { ...followed, rules: { ...followed.rules, ...rules, mechanics: rules.mechanics || followed.rules.mechanics } } : made(rules);
    if (followed && rules.levels) base.levels = levelChoices(base.levels || [], rules.levels);
    const names = file.characters.map((c) => c.name);
    const defaults = file.defaults || {};
    // Fields of your own are listed after the game's.
    return { ...base, id, name: file.name || id, owner: file.owner || '', caution: base.caution, fields: file.fields || [],
      defaults: { me: names.includes(defaults.me) ? defaults.me : names[0] || '', them: names.includes(defaults.them) ? defaults.them : names[1] || names[0] || '' },
      moves: file, file };
  }
  // A game as a file to hand to someone. A preloaded game goes as a copy, so it can be loaded beside the original.
  // Your advice rules travel with it, with or without your notes.
  function toPack(game, data, yours = []) {
    const copy = !game.file || preloaded(game.id);
    const rules = { rulebook: game.rules.rulebook };
    for (const key of ['mechanics', 'buttons', 'levels', 'stances']) if (!copy && game.moves.rules && game.moves.rules[key]) rules[key] = game.moves.rules[key];
    // Rules you changed on a game that came with the app go into the copy.
    if (copy && game.changed) for (const key of ['mechanics', 'buttons', 'levels', 'stances']) if (game.changed[key]) rules[key] = game.changed[key];
    const pack = { ...Split.ids(game.moves), pack: Split.FORMAT, id: copy ? game.id + '-copy' : game.id, name: copy ? game.name + ' (copy)' : game.name, owner: game.owner,
      defaults: game.defaults, rules };
    const advice = [...yours, ...(game.moves.advice || []).filter((r) => !yours.some((own) => own.id === r.id))];
    if (advice.length) pack.advice = advice;
    if (data) pack.data = data; else delete pack.data;
    return pack;
  }
  // A new, empty game for you to fill in.
  const blank = (id, name) => ({ pack: Split.FORMAT, id, name, characters: [], rules: { rulebook: 'shared', mechanics: ['throws'], buttons: ['P', 'K'],
    levels: [['High', 'stand'], ['Mid', 'either'], ['Low', 'crouch'], ['Throw', 'none']], stances: [] } });

  // A backup or a pack, or why it is neither.
  function read(text) {
    let found;
    try { found = JSON.parse(text); } catch (e) { found = null; }
    if (!found || typeof found !== 'object' || Array.isArray(found)) return { error: `That file is not an ${Model.APP.name} backup or game pack.` };
    if (found.pack !== undefined && found.version === undefined) {
      const { data, ...pack } = found;
      const problem = JSON.stringify(pack).length > MAX_PACK ? 'That pack is too large to load.' : Pack.check(pack);
      return problem ? { error: problem } : { kind: 'pack', pack: Split.ids(pack), data };
    }
    if (typeof found.version !== 'number') return { error: `That file is not an ${Model.APP.name} backup or game pack.` };
    const { game, pack, ...data } = found;
    // A backup made before there were games is Tekken 8's.
    if (pack && !Pack.check(pack)) Split.ids(pack);
    return { kind: 'backup', game: typeof game === 'string' ? game : FIRST, pack, data };
  }

  const api = { built, names, mentioned, has, whole, need, all, get, wanted, FIRST, MAX_PACK, MAX_FILE, MECHANICS, MECHANIC_NAMES, BUILT_RULES, original, changes, missing, dressed, preloaded, of, toPack, read, blank };
  if (node) module.exports = api; else root.Games = api;
})(this);
