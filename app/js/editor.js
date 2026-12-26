// Pieces of Edit, Settings and Open: characters and game rules, advice rules, and the folder.
// Text always goes in as text.
(function (root) {
  const M = root.Model, R = root.Rules, Games = root.Games;
  const { h, button, select } = root.UI;

  const labelled = (label, el) => h('label', {}, h('span', {}, label), el);
  // A box that writes into an object as you type.
  const box = (label, obj, key, props = {}, tagName = 'input') => {
    const el = h(tagName, { 'aria-label': label, autocapitalize: 'off', spellcheck: 'false', ...props });
    el.value = obj[key] ?? '';
    el.addEventListener('input', () => { obj[key] = el.value; });
    return labelled(label, el);
  };
  const choose = (label, choices, value, pick) => labelled(label, select({ 'aria-label': label }, choices, value, pick));
  const check = (label, on, set) => h('label', { class: 'choice' }, h('input', { type: 'checkbox', checked: !!on, onchange: (e) => set(e.target.checked) }), label);
  const actions = (...kids) => h('div', { class: 'row actions' }, ...kids);
  const words = (s) => String(s || '').split(/[\s,]+/).filter(Boolean);
  const unused = (list) => list.length ? null : h('p', { class: 'dim' }, 'None yet.');

  const BLOCKS = [['stand', 'Block standing'], ['crouch', 'Block crouching'], ['either', 'Either way'], ['none', 'Can’t be blocked']];
  // Your own game's rules, written into the pack being edited as you change them.
  function rulesOfGame(ctx) {
    const { game: g, ui, pack } = ctx, rules = g.rules;
    const made = rules.rulebook === 'shared';
    if (!ui.rules) {
      ui.rules = { name: pack.name || '', mechanics: [...(rules.mechanics || [])], buttons: (rules.buttons || []).join(' '),
        stances: (rules.stances || []).join(' '), levels: (rules.levels || []).map(([name, block]) => ({ name, block })) };
    }
    const form = ui.rules;
    const write = () => ctx.setPack((p) => {
      p.name = form.name.trim() || p.name;
      p.rules = { ...p.rules, mechanics: form.mechanics, buttons: words(form.buttons) };
      if (made) Object.assign(p.rules, { stances: words(form.stances), levels: form.levels.map((l) => [l.name.trim().replace(/,/g, ''), l.block]) });
    });
    const followed = made ? null : Games.built[rules.rulebook].game;
    const offered = made ? Games.MECHANICS : Games.MECHANICS.filter(([k]) => followed.rules.mechanics.includes(k));
    const redraw = () => { write(); ctx.render(); };
    return h('div', { class: 'form', oninput: write, onchange: write },
      box('Game name', form, 'name'),
      offered.map(([k, label]) => check(label, form.mechanics.includes(k), (on) => { form.mechanics = form.mechanics.filter((m) => m !== k).concat(on ? [k] : []); redraw(); })),
      box('Button names, separated by spaces', form, 'buttons'),
      made ? [form.mechanics.includes('stances') ? box('Stance names, separated by spaces', form, 'stances') : null,
        h('h2', {}, 'Hit levels'),
        form.levels.map((l, i) => h('div', { class: 'row level-row' }, box('Level name', l, 'name'), choose('How it is blocked', BLOCKS, l.block, (v) => { l.block = v; }),
          button('✕', () => { form.levels.splice(i, 1); redraw(); }, { class: 'x', 'aria-label': 'Remove level ' + l.name }))),
        actions(button('+ Add level', () => { form.levels.push({ name: '', block: 'either' }); ctx.render(); }))]
        : h('p', { class: 'dim small' }, `Hit levels and advice follow ${followed.name}.`));
  }

  // The rules of Tekken 8 and Street Fighter 6, kept with your data as what differs from the original.
  function builtInRules(ctx) {
    const { game: g, ui } = ctx, was = Games.original(g.id);
    if (!ui.rules) {
      const now = { ...was, ...Games.changes(g.id, ctx.data.gameRules) };
      ui.rules = { name: now.name, mechanics: [...now.mechanics], buttons: now.buttons.join(' '), stances: now.stances.join(' '),
        levels: now.levels.map(([name, block]) => ({ name, block })) };
    }
    const form = ui.rules;
    const wanted = () => ({ name: form.name.trim() || was.name, mechanics: was.mechanics.filter((m) => form.mechanics.includes(m)), buttons: words(form.buttons),
      stances: words(form.stances), levels: form.levels.filter((l) => l.name.trim()).map((l) => [l.name.trim().replace(/,/g, ''), l.block]) });
    const warnings = h('div', { class: 'rulewarnings' });
    const warn = () => {
      const lost = Games.missing(g.id, ctx.data.gameRules), name = (m) => Games.MECHANIC_NAMES[m] || m;
      const stops = (m) => R.READY[g.rules.rulebook].filter((r) => R.NEEDS[g.rules.rulebook][r.id] === m).map((r) => r.name);
      warnings.replaceChildren(...[
        lost.levels.length ? h('p', { class: 'small doubt' }, `The moves of ${was.name} still use ${lost.levels.map((l) => `‘${l}’`).join(', ')}. Renaming or removing a level here doesn’t change them: advice keeps reading them as before.`) : null,
        ...lost.mechanics.map((m) => h('p', { class: 'small doubt' }, stops(m).length
          ? `Without ${name(m)}, this advice stops: ${stops(m).join(', ')}. Tick it again to keep it.`
          : `${name(m)} is off. No ready-made advice depends on it.`))].filter(Boolean));
    };
    const write = () => { ctx.setRules(Games.changes(g.id, wanted())); warn(); };
    const redraw = () => { write(); ctx.render(); };
    warn();
    return h('div', { class: 'form', oninput: write, onchange: write },
      box('Game name', form, 'name'),
      was.mechanics.map((m) => check(Games.MECHANIC_NAMES[m] || m, form.mechanics.includes(m), (on) => { form.mechanics = form.mechanics.filter((x) => x !== m).concat(on ? [m] : []); redraw(); })),
      box('Button names, separated by spaces', form, 'buttons'),
      box('Stance names, separated by spaces', form, 'stances'),
      h('h2', {}, 'Hit levels'),
      h('p', { class: 'dim small' }, 'A level’s name is how moves are marked. How it is blocked sets the “Block” line; other advice follows the original game.'),
      form.levels.map((l, i) => h('div', { class: 'row level-row' }, box('Level name', l, 'name'), choose('How it is blocked', BLOCKS, l.block, (v) => { l.block = v; }),
        button('✕', () => { form.levels.splice(i, 1); redraw(); }, { class: 'x', 'aria-label': 'Remove level ' + l.name }))),
      actions(button('+ Add level', () => { form.levels.push({ name: '', block: 'either' }); ctx.render(); })),
      warnings,
      actions(button('Back to the original rules', () => { ui.rules = null; ctx.setRules(null); ctx.render(); })));
  }

  function characters(ctx) {
    const { game: g, ui } = ctx, names = ctx.pack.characters.map((c) => c.name);
    const added = h('input', { 'aria-label': 'New character name', placeholder: 'New character name' });
    const taken = (name) => !name || names.includes(name) || name === 'prototype' || name in Object.prototype || name === 'any';
    const add = () => {
      const name = added.value.trim();
      if (taken(name)) return ctx.say(name ? `“${name}” can’t be used as a name here.` : 'Give the character a name.');
      ui.char = name;
      ctx.savePack((pack) => { pack.characters.push({ name, moves: [] }); }, `Added ${name}.`);
    };
    return h('section', { class: 'editsection' }, h('h2', {}, 'Characters'), unused(names),
      names.map((old) => {
        const name = h('input', { 'aria-label': 'Name of ' + old, value: old });
        if (ctx.builtIn) return h('div', {}, old);
        return h('div', { class: 'row' }, name, button('Rename', () => {
          const next = name.value.trim();
          if (next === old) return;
          if (taken(next)) return ctx.say('That name can’t be used.');
          if (ui.char === old) ui.char = next;
          ctx.savePack((pack) => { pack.characters.find((c) => c.name === old).name = next; }, `Renamed to ${next}.`, (data) => M.renameCharacter(data, old, next));
        }), button('✕', () => ctx.savePack((pack) => { pack.characters = pack.characters.filter((c) => c.name !== old); }, `Removed ${old}.`), { class: 'x', 'aria-label': 'Remove ' + old }));
      }),
      h('div', { class: 'row' }, added, button('Add character', add)));
  }

  // ---- advice rules
  const GROUP = Object.fromEntries(R.GROUPS);
  const fieldChoices = (fields, extra) => [...fields, ...extra.map((f) => [f, f])];
  const valueName = (v) => v === 'their.minus' ? 'the frames you have' : String(v);
  const condText = (c, fields) => c.field === 'reactable' ? (c.value === 'yes' || c.value === true ? 'slow enough to react to' : 'too fast to react to')
    : `${(fields.find(([k]) => k === c.field) || [c.field, c.field])[1].toLowerCase()} ${R.opsFor(c.field).find(([k]) => k === c.op)?.[1] || c.op} ${valueName(c.value)}`;
  const movesText = (moves) => Object.entries(moves).map(([who, list]) => `${who === 'any' ? 'anyone' : who}: ${list.join(', ')}`).join('; ');
  const whenText = (r) => Array.isArray(r.when) ? r.when.map((c) => condText(c, R.THEIR)).join(' and ') : movesText(r.when.moves);
  const doText = (r) => r.suggest.text !== undefined ? r.suggest.text : r.suggest.moves ? movesText(r.suggest.moves)
    : `up to ${r.suggest.show} of your ${r.suggest.best === 'fastest' ? 'fastest' : 'hardest hitting'} moves where ${r.suggest.pick.map((c) => condText(c, R.YOURS)).join(' and ')}`;

  // The rule as it is typed: every kind of when and suggest is held, so switching kinds loses nothing.
  function toForm(rule, id) {
    const whenMoves = !Array.isArray(rule.when), s = rule.suggest;
    const copy = (x) => M.clone(x);
    return { id, name: rule.name || '', because: rule.because || '', group: rule.group,
      whenKind: whenMoves ? 'moves' : 'conditions', whenMoves: whenMoves ? copy(rule.when.moves) : {}, when: whenMoves ? [{ field: 'block', op: 'atMost', value: '' }] : copy(rule.when),
      kind: s.text !== undefined ? 'text' : s.moves ? 'moves' : 'pick', text: s.text || '', moves: s.moves ? copy(s.moves) : {},
      pick: s.pick ? copy(s.pick) : [{ field: 'startup', op: 'atMost', value: 'their.minus' }], best: s.best || 'damage', show: s.show || 1 };
  }
  const EMPTY = { name: '', because: '', group: 'safe', when: [{ field: 'block', op: 'atMost', value: '' }], suggest: { text: '' } };
  function fromForm(form) {
    const tidy = (conds) => conds.map((c) => ({ field: c.field, op: c.op, value: String(c.value).trim() })).filter((c) => c.value !== '');
    const picked = (o) => Object.fromEntries(Object.entries(o).filter(([, list]) => list.length));
    const rule = { id: form.id, name: form.name.trim(), because: form.because.trim() || form.name.trim(), group: form.group,
      when: form.whenKind === 'moves' ? { moves: picked(form.whenMoves) } : tidy(form.when),
      suggest: form.kind === 'text' ? { text: form.text.trim() } : form.kind === 'moves' ? { moves: picked(form.moves) } : { pick: tidy(form.pick), best: form.best, show: +form.show } };
    if (!rule.because) return [null, 'Give the rule a name.'];
    if (!(Array.isArray(rule.when) ? rule.when.length : Object.keys(rule.when.moves).length)) return [null, form.whenKind === 'moves' ? 'Tick at least one of their moves.' : 'Give at least one condition a value.'];
    if (form.kind === 'text' ? !rule.suggest.text : form.kind === 'moves' ? !Object.keys(rule.suggest.moves).length : !rule.suggest.pick.length) return [null, 'Say what to suggest.'];
    return R.check(rule) ? [rule, ''] : [null, 'The rule is too long.'];
  }

  function conditionRows(ctx, list, fields) {
    const choices = fieldChoices(fields, ctx.fields);
    return [list.map((c, i) => h('div', { class: 'cond' },
      choose('What', choices, c.field, (v) => { c.field = v; c.op = R.opsFor(v)[0][0]; c.value = v === 'reactable' ? 'yes' : ''; ctx.render(); }),
      choose('Test', R.opsFor(c.field), c.op, (v) => { c.op = v; }),
      c.field === 'reactable' ? choose('Value', [['yes', 'yes'], ['no', 'no']], String(c.value), (v) => { c.value = v; }) : box('Value', c, 'value'),
      button('✕', () => { list.splice(i, 1); ctx.render(); }, { class: 'x', 'aria-label': 'Remove condition' }))),
      actions(button('+ Add condition', () => { list.push({ field: fields[0][0], op: R.opsFor(fields[0][0])[0][0], value: '' }); ctx.render(); }))];
  }
  // Tick moves for one character at a time; what is ticked for others is kept.
  function movePicker(ctx, label, chosen, key) {
    const { ui, characters: names } = ctx;
    const who = ui[key] && (ui[key] === 'any' || names.includes(ui[key])) ? ui[key] : (names.includes(ctx[key]) ? ctx[key] : names[0] || 'any');
    ui[key] = who;
    const list = h('div', { class: 'picklist' }), summary = h('p', { class: 'small' });
    const tell = () => { summary.textContent = Object.values(chosen).some((l) => l.length) ? 'Ticked: ' + movesText(Object.fromEntries(Object.entries(chosen).filter(([, l]) => l.length))) : 'Nothing ticked yet.'; };
    const set = (input, on) => { chosen[who] = (chosen[who] || []).filter((c) => c !== input).concat(on ? [input] : []); tell(); };
    const fill = () => {
      const q = (ui[key + 'Find'] || '').toLowerCase();
      const all = who === 'any' ? [...new Map(names.flatMap((n) => ctx.movesOf(n)).map((r) => [M.command(r[0]), r])).values()] : ctx.movesOf(who);
      list.replaceChildren(...all.filter((r) => `${r[0]} ${r[1]}`.toLowerCase().includes(q)).slice(0, 200)
        .map((r) => check(`${r[0]} ${r[1]}`.trim(), (chosen[who] || []).includes(r[0]), (on) => set(r[0], on))));
    };
    fill();
    tell();
    return h('div', { class: 'form' },
      choose(label, [...names.map((n) => [n]), ['any', 'Any character']], who, (v) => { ui[key] = v; ctx.render(); }),
      h('input', { type: 'search', 'aria-label': 'Find in ' + label.toLowerCase(), placeholder: 'Find a move', value: ui[key + 'Find'] || '', oninput: (e) => { ui[key + 'Find'] = e.target.value; fill(); } }),
      list, summary);
  }
  function ruleForm(ctx) {
    const { ui } = ctx, form = ui.rule;
    const cancel = () => { ui.rule = null; ui.replaces = null; ctx.render(); };
    return h('div', { class: 'form ruleform' },
      box('Rule name', form, 'name'),
      box('Reason, shown with the advice', form, 'because'),
      choose('Group', R.GROUPS, form.group, (v) => { form.group = v; }),
      h('h2', {}, 'When'),
      choose('Their move', [['conditions', 'Fits these conditions'], ['moves', 'Is one I pick']], form.whenKind, (v) => { form.whenKind = v; ctx.render(); }),
      form.whenKind === 'moves' ? movePicker(ctx, 'Their character', form.whenMoves, 'them') : conditionRows(ctx, form.when, R.THEIR),
      h('h2', {}, 'Suggest'),
      choose('What to suggest', [['text', 'A line of text'], ['moves', 'Moves I pick'], ['pick', 'My moves that fit conditions']], form.kind, (v) => { form.kind = v; ctx.render(); }),
      form.kind === 'text' ? box('What to do', form, 'text')
        : form.kind === 'moves' ? movePicker(ctx, 'Your character', form.moves, 'me')
        : [conditionRows(ctx, form.pick, R.YOURS), h('p', { class: 'dim small' }, 'As a value, their.minus means the frames you have after blocking.'),
          choose('Best by', [['damage', 'Damage'], ['fastest', 'Fastest']], form.best, (v) => { form.best = v; }),
          choose('How many', [['1', '1'], ['2', '2'], ['3', '3']], String(form.show), (v) => { form.show = +v; })],
      actions(button('Cancel', cancel, { class: 'end' }), button('Save rule', () => {
        const [rule, problem] = fromForm(form);
        if (!rule) return ctx.say(problem);
        const mine = (ctx.data.rules || []).find((r) => r.id === rule.id);
        if (JSON.stringify(mine || null) !== ui.ruleWas) return ctx.say('That rule changed since you opened it, so nothing was saved. Press Cancel and open it again.');
        const replaces = ui.replaces;
        ui.rule = ui.replaces = null;
        ctx.saveData((d) => {
          const own = d.rules || [], at = own.findIndex((r) => r.id === rule.id);
          d.rules = at < 0 ? [...own, rule] : own.map((r, i) => i === at ? rule : r);
          // Editing a ready-made rule puts yours in its place.
          if (replaces) d.off = [...new Set([...(d.off || []), R.offKey.game(replaces)])];
        }, 'Rule saved.');
      }, { class: 'primary' })));
  }

  function rules(ctx) {
    const { game: g, ui, me, them } = ctx, data = ctx.data;
    if (ui.rule) return { controls: [h('h1', {}, 'Advice rule')], body: [ruleForm(ctx)] };
    const off = data.off || [];
    const toggle = (key) => (on) => ctx.saveData((d) => { d.off = (d.off || []).filter((k) => k !== key).concat(on ? [] : [key]); }, on ? 'Rule on.' : 'Rule off.');
    const open = (rule, id, replaces) => { ui.ruleWas = JSON.stringify((data.rules || []).find((r) => r.id === id) || null); ui.rule = toForm(rule, id); ui.replaces = replaces || null; ui.them = ui.me = null; ctx.render(); root.scrollTo(0, 0); };
    const switches = (id) => [check('On', !off.includes(id), toggle(id)),
      me && them ? check(`On for ${me} against ${them}`, !off.includes(R.offKey.matchup(id, me, them)), toggle(R.offKey.matchup(id, me, them))) : null];
    const ready = R.listed(g.rules.rulebook, g.rules.mechanics).map((r) => h('div', { class: 'card rule' }, h('b', {}, r.name),
      h('div', { class: 'small dim' }, `When: ${r.when}. Do: ${r.then}.`), switches(r.id),
      actions(button('Edit', () => open(r.as, 'r-' + M.uid(), r.id), { 'aria-label': 'Edit ' + r.name }),
        button('Copy', () => open({ ...r.as, name: r.name + ' (copy)' }, 'r-' + M.uid()), { 'aria-label': 'Copy ' + r.name }))));
    const own = new Set((data.rules || []).map((r) => r.id));
    const yours = ctx.rules.map((r) => h('div', { class: 'card rule' }, h('b', {}, r.name || r.because),
      h('div', { class: 'small dim' }, `${GROUP[r.group]}. When: ${whenText(r)}. Do: ${doText(r)}.`), own.has(r.id) ? null : h('div', { class: 'small dim' }, 'Came with the game'), switches(r.id),
      actions(button('Edit', () => open(r, r.id), { 'aria-label': 'Edit ' + r.name }),
        button('Copy', () => open({ ...r, name: (r.name || r.because) + ' (copy)' }, 'r-' + M.uid()), { 'aria-label': 'Copy ' + r.name }),
        own.has(r.id) && ctx.links.game ? button('Put in the game file', () => ctx.savePack((pack) => { pack.advice = [...(pack.advice || []).filter((x) => x.id !== r.id), M.clone(r)]; },
          'Rule moved into the game file.', (d) => { d.rules = (d.rules || []).filter((x) => x.id !== r.id); }), { 'aria-label': 'Put in the game file: ' + r.name }) : null,
        own.has(r.id) ? button('Delete', () => ctx.saveData((d) => { d.rules = d.rules.filter((x) => x.id !== r.id); }, 'Rule deleted.'), { 'aria-label': 'Delete ' + r.name }) : null)));
    const hidden = R.listed(g.rules.rulebook).filter((r) => !R.listed(g.rules.rulebook, g.rules.mechanics).some((x) => x.id === r.id)).map((r) => r.name);
    // Rules switched off for one move, or for another matchup.
    const names = new Map([...R.listed(g.rules.rulebook), ...ctx.rules].map((r) => [r.id, r.name || r.because]));
    const elsewhere = off.filter((k) => k.includes('|')).filter((k) => !(me && them && k.endsWith(`|${me}|${them}`))).map((k) => {
      const [id, a, b, c] = k.split('|');
      return h('div', { class: 'row' }, h('span', {}, `${names.get(id) || id}: off for ${a ? `${a} against ${b}` : `${b} ${c}`}`),
        button('Turn on', () => toggle(k)(true), { class: 'end' }));
    });
    return { controls: [], body: [
      actions(button('+ New rule', () => open(EMPTY, 'r-' + M.uid()), { class: 'primary' })),
      h('h2', {}, 'Your rules'), unused(ctx.rules), yours,
      hidden.length ? h('p', { class: 'small doubt' }, `Stopped by what is unticked under Edit, Rules: ${hidden.join(', ')}.`) : null,
      h('h2', {}, 'Ready-made rules'), ready,
      elsewhere.length ? [h('h2', {}, 'Switched off elsewhere'), elsewhere] : null] };
  }

  // ---- the files on your disk
  function files(ctx) {
    const { game: g, folder } = ctx, title = h('h1', {}, 'Your folder');
    if (!ctx.canWrite && !ctx.hosted) {
      return { controls: [title], body: [h('p', {}, 'This browser can’t write to files on your disk. Chrome and Edge on a computer can.'),
        h('p', {}, 'Here, use Save under •••.')] };
    }
    const about = [h('h2', {}, `Files for ${g.name}`),
      h('p', { class: 'small' }, `Everything is in app/js/packs/${g.id}/: one file per character, one per matchup, and the game’s rules and your settings.`),
      h('p', { class: 'small' }, 'Your notes are in those files. Anyone who has them can read your notes.')];
    if (ctx.hosted) return { controls: [title], body: [h('p', {}, 'This app reads and writes the app folder beside it. Commit with git.'), ...about] };
    if (!folder) {
      return { controls: [title], body: [
        h('p', {}, 'Pick the repo, or the app folder in it, once. Every change is then written to its file straight away.'),
        actions(button('Choose the app folder', ctx.chooseFolder, { class: 'primary' })), ...about] };
    }
    return { controls: [title], body: [
      h('p', {}, `Using the folder ${folder.name}.${folder.state === 'on' ? '' : ' It is not connected.'}`),
      actions(folder.state === 'on' ? null : button('Reconnect', ctx.reconnectFolder, { class: 'primary' }),
        button('Choose another folder', ctx.chooseFolder), button('Stop using the folder', ctx.stopFolder)),
      ...about] };
  }

  root.Editor = { characters, rulesOfGame, builtInRules, rules, files };
})(this);
