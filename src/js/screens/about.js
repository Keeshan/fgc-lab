// The small i at the top: what the app is, how to use it and why it exists.
function aboutSheet() {
  const close = () => $('about').replaceChildren();
  const p = (...kids) => h('p', {}, ...kids), b = (text) => h('b', {}, text);
  $('about').replaceChildren(h('div', { class: 'backdrop', onclick: close }),
    h('div', { class: 'sheet about', role: 'dialog', 'aria-label': 'About' },
      button('✕', close, { class: 'close', 'aria-label': 'Close' }),
      h('h3', {}, appName),
      p('Find what beats your opponent’s moves.'),
      h('ol', {}, ...['Pick fighters', 'Tick the moves that hit you', 'Start practice, tap ✓ or ✗'].map((t) => h('li', {}, t))),
      p('Changes stay in this browser. Keep a copy: ', b('•••'), ', ', b('Save'), '.'),
      p(b('Why this exists')),
      p(b('The problem:'), ' AI writes code fast, but it can drift from what you asked for and from the architecture, and the documents go stale.'),
      p(b('arki'), ', my Claude Code plugin, is architecture governance for that. You approve a short design before any code changes. It is checked against standards and AWS Well-Architected, then built, reviewed and tested, and the architecture is updated with it.'),
      p('This app is the trial, built in Claude Code cloud sessions.'),
      h('p', { class: 'small dim' }, h('a', { href: 'https://github.com/Keeshan/fgc-lab', target: '_blank', rel: 'noopener' }, 'View the code'),
        ` · Unofficial fan tool, not affiliated with ${game.owner || 'the game’s maker'} · Version ${window.APP_VERSION}`)));
}
$('info').addEventListener('click', () => { menu(false); aboutSheet(); });
