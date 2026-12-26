// Jin vs Law, from your notes. Nothing here comes from anywhere else.
(function (root) {
  const Model = typeof module !== 'undefined' ? require('./model.js') : root.Model;
  const data = Model.empty();
  const law = (number, name, input, group, response, extra) => data.moves.push(Model.move(Object.assign({
    id: 's' + number, by: 'Law', vs: 'Jin', number: String(number), name, input, group,
    responses: response ? [{ text: response, alt: '' }] : [], sample: true, drill: true,
  }, extra)));
  const at = (f) => ({ frames: { Punish: f } });
  law(17, 'Left Right Dragon Fist Combo', '1,2,2,2', 'Duck', 'Duck after the 3rd mid, WS2 combo');
  law(26, 'Shaolin Spin Kicks', '4,3>4', 'Duck', 'Duck after the 2nd kick, WS2 combo');
  law(29, "Wild Dragon's Flight", '3+4>4', 'Duck', 'Duck after the 2nd kick, WS2 combo');
  law(14, 'Furious Rush', '1,1,1', 'Punish by frames', 'Block, throw uf+2', at('12f'));
  law(16, 'Left Right Combo', '1,2', 'Observe', 'Do not try to punish: it is only -3 on block');
  law(8, 'Dragon Storm', 'b+1,2,2', 'Punish by frames', 'f+1+2', at('14f'));
  law(24, 'Feint > Middle Kick', '3,3', 'Punish by frames', 'f+1+2', at('14f'));
  law(48, '', 'df+1+2>1', 'Punish by frames', 'Block all hits, mash f+1+2 while his arm is up or get the timing right', { ...at('14f'), unconfirmed: true, notes: 'The move data has no df+1+2,1 for Law: check the command' });
  law(49, 'Dragon Storm', 'b+1,2>2', 'Punish by frames', 'f+1+2', at('14f'));
  law(83, 'Front kick somersault variation', 'ws 4,3', 'Punish by frames', 'f+1+2', at('14f'));
  law(28, 'Tornado Claw (nunchucks)', '1+2', 'Block and throw', 'Block and throw uf+2');
  law(31, 'Plunging Knock', 'f+3>1', 'Block and throw', 'Block and throw uf+2');
  law(38, 'Banana Peel', 'df+3+4', 'Unreactable lows and airbornes', 'db, WS2 launch combo');
  law(85, 'Double Impact', 'hFC.3,4', 'Unreactable lows and airbornes', 'Take the low, block the mid, then throw uf+2');
  law(75, 'Running Side Kick', 'f,f,F+3', 'Unreactable lows and airbornes', '+ on block, do not press. Hold block, then after the somersault throw uf+2',
    { responses: [{ text: '+ on block, do not press. Hold block, then after the somersault throw uf+2', alt: 'Beat it first with SSL/SWL' }] });
  law(6, 'Heat Burst', '2+3', 'Observe', 'Observe');
  law(12, 'Heat Smash', 'H.2+3', 'Observe', 'Wait for the last delayed hit to finish');
  const note = (kind, text, i) => data.notes.push({ id: 's-' + kind + i, kind, me: 'Jin', them: 'Law', text, sample: true,
    unconfirmed: /frame trap|byson/.test(text) });
  ['observe = if you are -OB, block all and see what the opponent does and plan for next time. e.g. d+1 if he attacks high afterwards',
    'usually OTG = ff, OTG d+1+2'].forEach((t, i) => note('glossary', t, i));
  ['If the opponent is close, a 12f punish then throw for more damage',
    'Block the first 2, respond to the 3rd when drilling 1 item',
    'See if you punish all the same with f+1+2. After the punish, run, OTG d+1+2',
    'Reactable moves are +25f. Don’t attempt <25f!',
    'Hopefully you blocked before startup'].forEach((t, i) => note('rules', t, i));
  ['Counters after being plus (frame trap options): f+4, ~f ZEN, df 2, 1,2,1 f+4, ~f ZEN, df 2, 2',
    'Bait a whiff punish with ZEN b+3+4. On whiff, df,1 launch combo',
    'Not all lows are reactable',
    'ZEN is b+1+2. Use its options (f+4 long range kick). Learn the ZEN moves during heat!',
    'byson cyber crusher like moves'].forEach((t, i) => note('lessons', t, i));
  // The matchup and practice tip are data too, so Save writes them.
  data.me = 'Jin';
  data.them = 'Law';
  data.tip = 'See it twice, react on the 3rd. 30 minutes drills, 30 minutes ghost or CPU.';
  if (typeof module !== 'undefined') module.exports = data; else root.Sample = data;
})(this);
