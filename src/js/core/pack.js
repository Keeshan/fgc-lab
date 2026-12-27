// A game pack is one game as plain data: never code. This checks it and gives the move rows the app works with.
(function (root) {
  const Rules = typeof module !== 'undefined' ? require('../advice/common/rules.js') : root.Rules;
  const TEXT = ['name', 'level', 'damage', 'startup', 'block', 'hit', 'counter', 'notes', 'tags', 'recovery', 'state', 'into'];
  const isMap = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
  const isText = (v) => v === undefined || typeof v === 'string';

  const isTexts = (o) => o === undefined || (isMap(o) && Object.values(o).every((v) => typeof v === 'string'));
  const isList = (a) => a === undefined || (Array.isArray(a) && a.every((v) => typeof v === 'string'));
  // Names that would reach into the app's own objects rather than name a character: toString, __proto__ and the like.
  const reserved = (name) => name === 'prototype' || name in Object.prototype;

  const isPairs = (a) => a === undefined || (Array.isArray(a) && a.every((p) => Array.isArray(p) && p.length === 2 && p.every((v) => typeof v === 'string')));
  const isRules = (r) => r === undefined || (isMap(r) && isText(r.rulebook) && isList(r.mechanics) && isList(r.buttons) && isList(r.stances) && isPairs(r.levels));

  // Why a pack can't be used, or ''.
  function check(pack) {
    if (!isMap(pack) || ![1, 2].includes(pack.pack) || typeof pack.id !== 'string' || !/^[a-z0-9-]{1,40}$/.test(pack.id) || !Array.isArray(pack.characters)) return 'This is not a game pack.';
    if (![pack.name, pack.owner].every(isText) || !isTexts(pack.source) || !isTexts(pack.defaults) || !isRules(pack.rules) || !isList(pack.fields)) return 'The pack’s details are damaged.';
    if (pack.advice !== undefined && !Rules.checkAll(pack.advice)) return 'The pack’s advice rules are damaged.';
    if (pack.punishers !== undefined && !(isMap(pack.punishers) && Object.values(pack.punishers).every((list) => Array.isArray(list)
      && list.every((p) => Array.isArray(p) && typeof p[0] === 'string' && typeof p[1] === 'number' && typeof p[2] === 'string')))) return 'The pack’s punisher lists are damaged.';
    for (const c of pack.characters) {
      if (!isMap(c) || typeof c.name !== 'string' || !c.name || reserved(c.name) || !Array.isArray(c.moves) || !isTexts(c.retired)) return 'A character in the pack is damaged.';
      for (const m of c.moves) {
        if (!isMap(m) || typeof m.input !== 'string' || !isText(m.follows) || !isText(m.id) || !TEXT.every((k) => isText(m[k])) || !isList(m.other) || !isTexts(m.extra)) return `A move of ${c.name} is damaged.`;
      }
    }
    return '';
  }
  // For each character, [command, name, level, damage, startup, block, hit, counter, notes, tags,
  // recovery, state, into, other commands, everything else]. A follow-up's command is put together here.
  function rows(pack) {
    const frames = {};
    for (const c of pack.characters) {
      // A follow-up names the full command of the move it follows, and keeps only what it adds.
      frames[c.name] = c.moves.map((m) => [(m.follows || '') + m.input, ...TEXT.map((k) => m[k] || ''), m.other || [], m.extra || {}]);
    }
    Object.defineProperty(frames, 'source', { value: pack.source || {} });
    Object.defineProperty(frames, 'punishers', { value: pack.punishers || {} });
    return frames;
  }

  const words = (s) => String(s || '').split(/\s+/).filter(Boolean);
  // A move saved from the editor. Only what differs from what the form first showed is written, so nothing
  // you didn't touch is lost. was: the move as it is, {} for a new one. step: its sidestep tags.
  function edit(was, form, shown, fields = []) {
    const move = { ...was };
    if (form.input.trim() !== shown.input.trim()) {
      delete move.follows;
      move.input = form.input.trim();
    }
    for (const key of ['name', 'level', 'damage', 'startup', 'block', 'hit', 'notes']) if (form[key] !== shown[key]) move[key] = form[key].trim();
    if (form.step !== shown.step) move.tags = words(move.tags).filter((t) => !t.startsWith('stp:')).concat(words(form.step)).join(' ');
    const changed = fields.filter((name) => (form.extra[name] || '') !== (shown.extra[name] || ''));
    if (changed.length) {
      move.extra = { ...(move.extra || {}) };
      for (const name of changed) if ((form.extra[name] || '').trim()) move.extra[name] = form.extra[name].trim(); else delete move.extra[name];
    }
    return move;
  }

  const api = { check, rows, edit };
  if (typeof module !== 'undefined') module.exports = api; else root.Pack = api;
})(this);
