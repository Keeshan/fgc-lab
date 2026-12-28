// The pieces every screen is built from. Text always goes in as text, never as HTML.
(function (root) {
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (v !== false && v != null) el.setAttribute(k, v === true ? '' : v);
    }
    el.append(...kids.flat(Infinity).filter((c) => c != null && c !== false));
    return el;
  }
  const button = (label, onclick, props) => h('button', { type: 'button', onclick, ...props }, label);
  const bar = (...kids) => h('div', { class: 'bar' }, ...kids);
  const card = (cls, ...kids) => h('div', { class: 'card ' + cls }, ...kids);
  const tag = (on, label, cls) => on && h('span', { class: 'tag ' + cls }, label);
  const select = (props, options, value, pick) => {
    const s = h('select', { ...props, onchange: (e) => pick && pick(e.target.value) }, options.map(([v, label = v]) => h('option', { value: v }, label)));
    s.value = value;
    return s;
  };
  const textarea = (label, value = '', props) => {
    const box = h('textarea', { 'aria-label': label, ...props });
    box.value = value;
    return box;
  };
  // A box that writes what you type straight into the copy being edited.
  const field = (label, value, set, tagName = 'input', props) => {
    const box = tagName === 'textarea' ? textarea(label, value, props) : h('input', { 'aria-label': label, placeholder: label, ...props });
    box.value = value || '';
    box.addEventListener('input', () => set(box.value));
    return box;
  };
  const remove = (label, onclick) => button('✕', onclick, { class: 'x', 'aria-label': label });
  root.UI = { h, button, bar, card, tag, select, textarea, field, remove };
})(this);
