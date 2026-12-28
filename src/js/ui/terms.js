// The words the app uses, what they mean, and how to spot them on screen.
(function (root) {
  const terms = [
    ['Directions', 'f forward, b back, u up, d down. df is down and forward together. A capital means hold it.'],
    ['Buttons', '1 left punch, 2 right punch, 3 left kick, 4 right kick. 1+2 is both at once, 1,2 is one after the other.', 'commands?'],
    ['Startup', 'How many frames a move takes to hit, written like i10. 60 frames make a second.', 'startup|i\\d{2}'],
    ['On block', 'Who moves first after you block it. -12 means they are stuck 12 frames longer than you. + means they move first.', 'on block|block(?=\\s[+-]?\\d)'],
    ['On hit', 'Who moves first after it lands. + means the one who hit moves first.', 'on hit|hit(?=\\s[+-]?\\d)'],
    ['Damage', 'How much health the move takes.', 'damage'],
    ['Recovery', 'The frames a move still takes after it could hit, before you can act again.', 'recovery'],
    ['Total frames', 'How long the whole move lasts.', 'total frames'],
    ['Level', 'h high (duck it), m mid (block standing), l low (block crouching), t throw. sm special mid, sl special low, sp special.', 'level|highs?|mids?|lows?'],
    ['Punish', 'Hitting them while they are stuck after their move. Yours must start in no more frames than they are minus.', 'punish(?:es|ed|able|ing)?|punishers?'],
    ['React', 'The move is slow enough to see coming and answer.', 'react(?:able)?'],
    ['Read', 'Too fast to see: you decide before it starts.', 'read'],
    ['Borderline', 'A low just under the React line. Practiced players can sometimes block it on sight.', 'borderline'],
    ['String', 'Several hits from one start, like 1,1,1. Some can be changed or stopped part way.', 'strings?'],
    ['Jail', 'If you block the first hit, you are forced to block the next: nothing fits in between.', 'jails?|jailing'],
    ['Homing', 'A move that follows you, so sidestepping does not work.', 'homing'],
    ['Sidestep', 'Tap up or down to move off their line. Sidewalk is holding it.', 'side ?step(?:ping|pable|ped)?|sidewalk(?:ing|ed)?'],
    ['Crush', 'A move that goes under highs (high crush), over lows (low crush) or keeps going through a hit (power crush).', '(?:high|low|power) crush(?:es|ing)?'],
    ['Launcher', 'A move that knocks them into the air so you can follow with a combo.', 'launch(?:ers?|es|ed|ing)?'],
    ['Combo', 'Hits that are certain once the first one lands.', 'combos?'],
    ['Counter hit', 'Hitting them as they start a move of their own. Written CH.', 'counter[- ]hit|CH'],
    ['While standing (ws)', 'Press the button as you stand up from a crouch.', 'ws\\d?|while standing'],
    ['Full crouch (FC)', 'Press while you are fully crouched.', 'FC|full crouch'],
    ['Stance', 'A posture a move can leave a character in, with its own set of moves.', 'stances?'],
    ['Whiff', 'A move that misses. Punish it before they recover.', 'whiff(?:s|ed|ing)?'],
    ['Parry', 'Catching an attack so it does nothing and you move first.', 'parry|parries|parried'],
    ['Throw break', 'Pressing 1, 2 or 1+2 as a throw connects, to escape it.', 'throw breaks?|break the throw'],
    ['Grounded', 'Lying on the floor. OTG means hitting someone there.', 'grounded|OTG'],
    ['Frame trap', 'A gap too small for your move but big enough for theirs: pressing gets you hit.', 'frame traps?'],
    ['Poke', 'A quick, safe move that does little damage but keeps them honest. Playing with pokes is called small Tekken.', 'pokes?|small tekken'],
    ['Heat', 'A powered-up state used once a round, with extra moves.', 'heat'],
    ['Heat engager', 'A move that puts you into Heat when it lands.', 'heat engager'],
    ['Heat smash', 'A big attack you can use once while in Heat.', 'heat smash'],
    ['Heat burst', 'A move that starts Heat by itself.', 'heat burst'],
    ['Rage art', 'A big attack you can use when your health is low.', 'rage art'],
    ['Tornado', 'Spins them in the air so your combo can go on.', 'tornado'],
    ['Balcony break', 'Knocks them off the edge of a stage that has one.', 'balcony break'],
    ['Floor break', 'Smashes them through a floor that can break.', 'floor break'],
    ['Wall crush', 'Slams them into the wall.', 'wall crush'],
    ['Chip damage', 'A little health lost even when you block.', 'chip damage'],
    ['Duckable', 'You can crouch under it.', 'duckable'],
    ['Sidesteppable', 'You can step out of the way of it.', 'sidesteppable'],
    ['Interruptible', 'You can hit them before it comes out.', 'interrupt(?:ible|ed|s)?'],
    ['Range and tracking', 'Range is how far a move reaches. Tracking is how well it follows a sidestep.', 'range|tracking(?: score)?'],
    ['Airborne (a)', 'An a after a number: they are knocked into the air and land on the ground.', 'a', true],
    ['Back turned (b)', 'A b after a number: they are left facing away. BT means the same.', 'b', true],
    ['Crouching (c)', 'A c after a number: they are left crouching.', 'c', true],
    ['Downed (d)', 'A d after a number means they end up on the ground. For example, +2d: they are down and you recover 2 frames first.', 'd', true],
    ['Can guard (g)', 'A g after a number: they can block while they recover.', 'g', true],
    ['Stagger (s)', 'An s after a number: they are knocked back and land standing.', 's', true],
    ['Wall (w)', 'A w after a number: the figure is after a wall crush, with them crouching.', 'w', true],
    ['Positions', 'FUFT and FUFA: on their back, feet towards or away from you. FDFT and FDFA: face down. BT: back turned.', 'FUFT|FUFA|FDFT|FDFA|BT'],
  ];
  // The words of the game on screen: Tekken 8's above unless another game gives its own.
  // A term marked as a suffix is a letter after a frame figure, such as the d of +2d.
  let shown = terms, found = [], pattern = null;
  function use(list = terms) {
    shown = list;
    // Two-word terms are tried first, so "low crush" is not read as "low".
    const two = / (crush|break|counter|impact|rush|parry|engager|smash|burst|art|damage)/;
    const all = list.map((t, i) => i).filter((i) => list[i][2]);
    const words = all.filter((i) => !list[i][3]).sort((a, b) => two.test(list[b][2]) - two.test(list[a][2]));
    const suffixes = all.filter((i) => list[i][3]);
    found = [...words, ...suffixes];
    const either = [words.length ? '\\b(?:' + words.map((i) => `(${list[i][2]})`).join('|') + ')(?![a-z0-9])' : '',
      suffixes.length ? '(?<=[+-]\\d{1,3}[a-z]?)(?:' + suffixes.map((i) => `(${list[i][2]})`).join('|') + ')' : ''].filter(Boolean);
    pattern = either.length ? new RegExp(either.join('|'), 'gi') : null;
  }
  use();
  // Cuts text into plain pieces and [word, term number] pieces.
  function split(text) {
    if (!pattern) return [text].filter(Boolean);
    const out = [];
    let at = 0;
    for (const m of text.matchAll(pattern)) {
      out.push(text.slice(at, m.index), [m[0], found[m.slice(1).findIndex((g) => g !== undefined)]]);
      at = m.index + m[0].length;
    }
    out.push(text.slice(at));
    return out.filter((p) => p !== '');
  }
  // On screen: every glossary word opens its meaning beside it. The whole list is a page of its own.
  let open = null;
  function close() { if (open) open.remove(); open = null; }
  const tip = (word, i) => pop(word, shown[i][0], shown[i][1], i);
  function pop(word, title, meaning, i) {
    const { h, button } = root.UI;
    close();
    open = h('div', { class: 'wordtip', role: 'tooltip' }, h('b', {}, title), h('span', {}, meaning),
      // Not where leaving would lose what you are changing.
      api.canOpen() ? button('Open the glossary', () => { close(); api.page(i); }, { class: 'link' }) : null);
    open.from = word;
    document.body.append(open);
    const at = word.getBoundingClientRect(), wide = document.documentElement.clientWidth;
    open.style.top = `${at.bottom + window.scrollY + 6}px`;
    open.style.left = `${Math.max(8, Math.min(at.left, wide - open.offsetWidth - 8))}px`;
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('click', (e) => { if (open && !e.target.closest('.wordtip, a.word, .mk.tipper')) close(); });
    // An icon opens its meaning on a tap, Enter or a mouse over it; one opened by the mouse closes when it leaves.
    const show = (mk) => {
      const i = shown.findIndex((t) => t[0] === mk.dataset.title.split(':')[0]);
      pop(mk, mk.dataset.title, mk.dataset.text, i < 0 ? undefined : i);
    };
    let leaving = 0;
    document.addEventListener('click', (e) => { const mk = e.target.closest('.mk.tipper'); if (mk) show(mk); });
    document.addEventListener('keydown', (e) => {
      const mk = (e.key === 'Enter' || e.key === ' ') && e.target.closest('.mk.tipper');
      if (mk) { e.preventDefault(); show(mk); }
    });
    document.addEventListener('pointerover', (e) => {
      if (e.pointerType !== 'mouse') return;
      const mk = e.target.closest('.mk[data-title]');
      if (mk || e.target.closest('.wordtip')) clearTimeout(leaving);
      if (mk && !(open && open.from === mk)) { show(mk); open.hovered = true; }
    });
    document.addEventListener('pointerout', (e) => {
      if (e.pointerType !== 'mouse' || !e.target.closest('.mk[data-title], .wordtip')) return;
      clearTimeout(leaving);
      leaving = setTimeout(() => { if (open && open.hovered) close(); }, 300);
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  }
  // Names of moves, commands and controls are left as they are.
  const SKIP = 'button, a, summary, select, textarea, label, h1, .terms, .tag, .input, .mv > b, .wordtip';
  // Where an icon is a button or sits inside one, a tap stays the button's.
  const PRESSES = 'button, a, summary, label';
  function link(node) {
    for (const mk of node.querySelectorAll('.mk[data-title]')) {
      if (mk.closest(PRESSES)) continue;
      mk.classList.add('tipper');
      mk.setAttribute('role', 'button');
      mk.tabIndex = 0;
    }
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT,
      { acceptNode: (n) => n.parentElement.closest(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
    const texts = [];
    while (walker.nextNode()) texts.push(walker.currentNode);
    const word = (label, i) => root.UI.h('a', { href: '#terms', class: 'word', onclick: (e) => { e.preventDefault(); tip(e.currentTarget, i); } }, label);
    for (const text of texts) {
      // A level letter on its own, such as the h of a hit chip.
      const level = text.parentElement.classList.contains('level') && /^[a-z]{1,2}$/i.test(text.textContent.trim());
      const parts = level ? [[text.textContent, shown.findIndex((t) => t[0] === 'Level')]] : split(text.textContent);
      if (!parts.some((p) => Array.isArray(p) && p[1] >= 0)) continue;
      const made = parts.map((p) => Array.isArray(p) ? word(p[0], p[1]) : p);
      // In a row or a grid the pieces would be laid out apart, so they are kept together.
      const together = /flex|grid/.test(getComputedStyle(text.parentElement).display);
      text.replaceWith(...(together ? [root.UI.h('span', {}, made)] : made));
    }
  }
  function panel() {
    const { h } = root.UI;
    return h('details', { id: 'terms', class: 'terms' }, h('summary', {}, 'Glossary: what the words mean'), entries());
  }
  function entries(here) {
    const { h } = root.UI;
    return shown.map(([name, meaning], i) => h('div', { class: 'term tip' + (i === here ? ' here' : '') }, h('b', {}, name), h('span', {}, meaning)));
  }

  const api = { terms, split, link, panel, entries, close, use, page: () => {}, canOpen: () => true };
  if (typeof module !== 'undefined') module.exports = api; else root.Terms = api;
})(this);
