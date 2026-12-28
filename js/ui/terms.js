// The words the app uses, what they mean, and how to spot them on screen.
(function (root) {
  const terms = [
    ['Directions', 'f forward, b back, u up, d down. df is down and forward together. A capital means hold it.'],
    ['Buttons', '1 left punch, 2 right punch, 3 left kick, 4 right kick. 1+2 is both at once, 1,2 is one after the other.', 'commands?'],
    ['Startup', 'How many frames a move takes to hit, written like i10. 60 frames make a second.', 'startup|i\\d{2}'],
    ['On block', 'Who moves first after you block it. -12 means they are stuck 12 frames longer than you. + means they move first.', 'on block'],
    ['Level', 'h high (duck it), m mid (block standing), l low (block crouching), t throw.', 'level|highs?|mids?|lows?'],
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
  ];
  // The words of the game on screen: Tekken 8's above unless another game gives its own.
  let shown = terms, found = [], pattern = null;
  function use(list = terms) {
    shown = list;
    // Two-word terms are tried first, so "low crush" is not read as "low".
    const two = / (crush|break|counter|impact|rush|parry)/;
    found = list.map((t, i) => i).filter((i) => list[i][2]).sort((a, b) => two.test(list[b][2]) - two.test(list[a][2]));
    pattern = found.length ? new RegExp('\\b(?:' + found.map((i) => `(${list[i][2]})`).join('|') + ')(?![a-z0-9])', 'gi') : null;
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
  // On screen: every glossary word becomes a link, and the panel they open. No pop-ups.
  let from = 0;
  function show(i) {
    from = window.scrollY;
    const box = document.getElementById('terms');
    // It sits inside More.
    for (let n = box; n; n = n.parentElement) if (n.tagName === 'DETAILS') n.open = true;
    const all = box.querySelectorAll('.term');
    all.forEach((t, n) => t.classList.toggle('here', n === i));
    all[i].scrollIntoView();
  }
  function link(node) {
    const skip = 'button, a, summary, select, textarea, label, h1, .terms, .tag';
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT,
      { acceptNode: (n) => n.parentElement.closest(skip) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
    const texts = [];
    while (walker.nextNode()) texts.push(walker.currentNode);
    for (const text of texts) {
      const parts = split(text.textContent);
      if (!parts.some(Array.isArray)) continue;
      text.replaceWith(...parts.map((p) => Array.isArray(p)
        ? root.UI.h('a', { href: '#terms', class: 'word', onclick: (e) => { e.preventDefault(); show(p[1]); } }, p[0]) : p));
    }
  }
  function panel() {
    const { h, button } = root.UI;
    return h('details', { id: 'terms', class: 'terms' }, h('summary', {}, 'Glossary: what the words mean'),
      shown.map(([name, meaning]) => h('div', { class: 'term tip' }, h('b', {}, name), h('span', {}, meaning),
        button('Back to where you were', () => window.scrollTo(0, from), { class: 'small' }))));
  }

  const api = { terms, split, link, panel, use };
  if (typeof module !== 'undefined') module.exports = api; else root.Terms = api;
})(this);
