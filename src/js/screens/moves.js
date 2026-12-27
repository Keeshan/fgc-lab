// The Moves screen.
// ---- Moves: one character's own moves, grouped by stance until you sort
const SORTS = [['number', 'List order'], ['learn', 'Learn first'], ['name', 'Name'], ...COLUMNS, ['recovery', 'Recovery'],
  ['total', 'Total frames'], ['reach', 'Range'], ['tracksLeft', 'Tracking left'], ['tracksRight', 'Tracking right']];
// Most first for what you want more of; fewest first for the rest.
const DOWN = ['hit', 'counter', 'damage', 'reach', 'tracksLeft', 'tracksRight'];
function movesTab() {
  const who = view.who || view.them, moves = movesOf(who);
  const by = SORTS.some(([k]) => k === current().sort) ? current().sort : 'number';
  const setSort = (v) => { view.back = v === by ? !view.back : false; remember(); change((d) => { d.sort = v; }); };
  const value = (m) => {
    // List order is the order of the game’s list, as it comes.
    if (by === 'number') return undefined;
    if (by === 'name') return m.name || undefined;
    if (by === 'learn') return dataOf.get(m) ? S.learnRank(dataOf.get(m), m.input) : undefined;
    const v = C.values(dataOf.get(m))[by];
    return v === undefined ? undefined : DOWN.includes(by) ? -v : v;
  };
  const chosen = view.filters, active = C.FILTERS.filter(([k]) => chosen[k]).length;
  const list = h('div', { class: 'list' }), count = h('span', { class: 'dim small' });
  const fill = () => {
    const found = M.search(moves, search.moves, searched).filter((m) => C.passes(dataOf.get(m), chosen));
    // Reversing turns the moves with a value around; those without one stay last.
    let sorted = sortedBy(found, value);
    if (view.back) {
      const valued = sorted.filter((m) => value(m) !== undefined && value(m) !== '');
      sorted = [...valued.reverse(), ...sorted.slice(valued.length)];
    }
    count.textContent = `${found.length} of ${moves.length} moves`;
    const empty = [h('p', { class: 'dim' }, moves.length ? 'No move matches.' : `No ${who} moves yet. Add them under ••• then Edit.`)];
    // A sort is one long list; otherwise the list is in sections, as in the game.
    let out = sorted.map((m) => moveCard(m));
    if (by === 'number') {
      const groups = new Map();
      for (const m of sorted) {
        const name = C.section(m.input, dataOf.get(m));
        if (!groups.has(name)) groups.set(name, []);
        groups.get(name).push(m);
      }
      out = [...groups].sort((a, b) => C.order(a[0]) - C.order(b[0])).map(([name, inside]) => {
        const open = !!search.moves || !!active || (view.sections[name] ?? (name === C.STANDING || name === C.OWN || groups.size === 1));
        return h('section', {}, button(`${open ? '▾' : '▸'} ${name}`, () => { view.sections[name] = !open; remember(); fill(); }, { class: 'section', 'aria-expanded': String(open), 'data-count': String(inside.length) }),
          open ? inside.map((m) => moveCard(m)) : null);
      });
    }
    list.replaceChildren(...(out.length ? out : empty));
    linkWords(list);
  };
  fill();
  const box = h('input', { type: 'search', placeholder: 'Search', 'aria-label': `Search ${who}’s moves`, value: search.moves, oninput: (e) => { search.moves = e.target.value; fill(); } });
  const toggle = button(active ? `Filter (${active})` : 'Filter', () => { view.filtering = !view.filtering; redraw(); }, { class: 'chip', 'aria-expanded': String(!!view.filtering) });
  const into = [...new Set(moves.map((m) => (dataOf.get(m) || {}).into).filter(Boolean))].sort().map((v) => [v, v]);
  const pickFilter = ([k, label, choices]) => h('label', {}, h('span', {}, label), select({ 'aria-label': label }, [['', 'Any'], ...(choices || into)], chosen[k] || '', (v) => { view.filters = { ...chosen, [k]: v }; redraw(); }));
  const panel = view.filtering ? h('div', { class: 'filters' },
    h('label', {}, h('span', {}, 'Sort by'), select({ 'aria-label': 'Sort by' }, SORTS.filter(([k]) => steps() || !k.startsWith('tracks')).map(([k, label]) => [k, labelled(k, label)]), by, setSort)),
    C.FILTERS.map(pickFilter),
    h('div', { class: 'row' }, count, button('Clear', () => { view.filters = {}; view.back = false; view.filtering = false; if (by !== 'number') setSort('number'); else redraw(); }, { class: 'end' }),
      button('Done', () => { view.filtering = false; redraw(); }, { class: 'primary' }))) : null;
  const headings = !view.filtering && moves.length ? h('div', { class: 'headings cols' }, COLUMNS.map(([k, label]) => button(
    labelled(k, label) + (by === k ? (!view.back === !DOWN.includes(k) ? ' ▲' : ' ▼') : ''), () => setSort(k), { class: k, 'aria-pressed': String(by === k) }))) : null;
  return {
    controls: [h('div', { class: 'row finding' }, chooser('who', 'Character', who, (c) => { view.who = c; view.filters = {}; redraw(); }), box, toggle), panel, headings],
    body: [
      by === 'learn' && h('p', { class: 'dim' }, 'Quick safe pokes first, then other safe moves, then punishers and launchers, then the rest.'),
      list,
      punishes(who),
      combos(who),
      fold('movemore', 'More', window.Terms.panel()),],
  };
}
