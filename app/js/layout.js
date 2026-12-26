// What shows on screen. The minimum by default; anything else can be added. Saved with your data.
(function (root) {
  const DEFAULT = ['row.frames'];
  const GROUPS = [
    ['Practice rows', [['row.frames', 'On block'], ['row.startup', 'Startup'], ['row.hit', 'On hit']]],
    ['Already open', [['top.filter', 'Filter at the top'], ['top.howto', 'How to practice'], ['top.beating', 'Beating your opponent'], ['top.combos', 'Combos and punishes']]],
    ['Opened move, not behind Why', [['move.timing', 'Timing and string endings'], ['move.players', 'Your advice, your pick and listed punishes'],
      ['move.ideas', 'More ideas from the frames'], ['move.used', 'Frames of the moves in your response']]],
    ['Everywhere', [['all.links', 'Underline glossary words'], ['all.sample', 'Sample tags']]],
  ];
  // Text colours you can change: [saved name, the CSS colour it sets, label, default].
  const COLORS = [['text', '--text', 'Main text', '#ffffff'], ['dim', '--dim', 'Quieter text', '#aab2c5'],
    ['them', '--them', 'Opponent colour', '#ffcb47'], ['response', '--green', 'Your side', '#9fd2ff'], ['link', '--blue', 'Links and buttons', '#9fd2ff']];
  function paint(data, style) {
    for (const [key, name] of COLORS) {
      const c = (data.colors || {})[key];
      if (c) style.setProperty(name, c); else style.removeProperty(name);
    }
  }
  const shows = (data, key) => (data.layout || DEFAULT).includes(key);
  function toggle(data, key, on) {
    data.layout = (data.layout || DEFAULT).filter((k) => k !== key).concat(on ? [key] : []);
  }
  // The checkboxes, one group after another.
  // Which theme the colours on screen are: '' is the default, null is not saved.
  function themeName(data) {
    const same = (a = {}, b = {}) => COLORS.every(([k, , , preset]) => (a[k] || preset) === (b[k] || preset));
    if (same(data.colors)) return '';
    const found = Object.entries(data.themes || {}).find(([, colors]) => same(colors, data.colors));
    return found ? found[0] : null;
  }
  function useTheme(data, name) { data.colors = { ...(data.themes || {})[name] }; }
  function saveTheme(data, name) { data.themes = { ...data.themes, [name]: { ...data.colors } }; }
  function removeTheme(data, name) { delete (data.themes || {})[name]; }
  // act(fn) applies fn to your data and saves it.
  function panel(data, pick, act) {
    const { h, select, button } = root.UI;
    const current = themeName(data), saved = Object.keys(data.themes || {});
    const options = [['', 'Default'], ...saved.map((n) => [n, n])];
    if (current === null) options.push(['*', 'Not saved yet']);
    const name = h('input', { type: 'text', 'aria-label': 'Theme name', placeholder: 'Name this theme', maxlength: 30 });
    const color = (key, value) => act((d) => { d.colors = { ...d.colors, [key]: value }; });
    return [h('h2', {}, 'Theme'),
      select({ 'aria-label': 'Theme' }, options, current === null ? '*' : current, (v) => v !== '*' && act((d) => useTheme(d, v))),
      current ? button('Delete theme', () => act((d) => removeTheme(d, current))) : null,
      h('h2', {}, 'Text colours'), COLORS.map(([key, , label, preset]) => h('label', { class: 'choice' },
      h('input', { type: 'color', 'aria-label': label, value: (data.colors || {})[key] || preset, onchange: (e) => color(key, e.target.value) }), label)),
      h('div', { class: 'row' }, name, button('Save theme', () => { const n = name.value.trim(); if (n && n !== '*') act((d) => saveTheme(d, n)); })),
      GROUPS.map(([title, items]) => [h('h2', {}, title), items.map(([key, label]) => {
      const box = h('input', { type: 'checkbox', onchange: () => pick(key, box.checked) });
      box.checked = shows(data, key);
      return h('label', { class: 'choice' }, box, label);
    })])];
  }
  const api = { DEFAULT, COLORS, paint, themeName, useTheme, saveTheme, removeTheme, GROUPS, shows, toggle, panel };
  if (typeof module !== 'undefined') module.exports = api; else root.Layout = api;
})(this);
