// A made-up Jin vs Law matchup for the tests. The moves are the game's; every word about them is invented.
(function (root) {
  const Model = typeof module !== 'undefined' ? require('../../src/js/core/model.js') : root.Model;
  const data = Model.empty();
  const law = (number, name, input, group, response, extra) => data.moves.push(Model.move(Object.assign({
    id: 's' + number, by: 'Law', vs: 'Jin', number: String(number), name, input, group,
    responses: [{ text: response, alt: '' }], sample: true, drill: true,
  }, extra)));
  const at = (f) => ({ frames: { Punish: f } });
  // Where an answer is the command f+1+2, it is the app's own best punish: the tests need the two to agree.
  law(17, 'Left Right Dragon Fist Combo', '1,2,2,2', 'Duck', 'Crouch under the last punch');
  law(26, 'Shaolin Spin Kicks', '4,3>4', 'Duck', 'Crouch before the final kick');
  law(29, "Wild Dragon's Flight", '3+4>4', 'Duck', 'Crouch before the final kick');
  law(14, 'Furious Rush', '1,1,1', 'Punish by frames', 'Guard it, grab with 1+3', at('12f'));
  law(16, 'Left Right Combo', '1,2', 'Observe', 'Nothing to take here');
  law(8, 'Dragon Storm', 'b+1,2,2', 'Punish by frames', 'f+1+2', at('14f'));
  law(24, 'Feint > Middle Kick', '3,3', 'Punish by frames', 'f+1+2', at('14f'));
  law(48, '', 'df+1+2>1', 'Punish by frames', 'Guard everything, then jab', { ...at('14f'), unconfirmed: true, notes: 'Made-up: this command needs checking' });
  law(49, 'Dragon Storm', 'b+1,2>2', 'Punish by frames', 'f+1+2', at('14f'));
  law(83, 'Front kick somersault variation', 'ws 4,3', 'Punish by frames', 'f+1+2', at('14f'));
  law(28, 'Tornado Claw (nunchucks)', '1+2', 'Block and throw', 'Guard, then grab with 1+3');
  law(31, 'Plunging Knock', 'f+3>1', 'Block and throw', 'Guard, then grab with 1+3');
  law(38, 'Banana Peel', 'df+3+4', 'Unreactable lows and airbornes', 'Parry low');
  law(85, 'Double Impact', 'hFC.3,4', 'Unreactable lows and airbornes', 'Guard low first, then high');
  law(75, 'Running Side Kick', 'f,f,F+3', 'Unreactable lows and airbornes', 'Keep guarding, then grab with 1+3',
    { responses: [{ text: 'Keep guarding, then grab with 1+3', alt: 'Move aside early' }] });
  law(6, 'Heat Burst', '2+3', 'Observe', 'Watch only');
  law(12, 'Heat Smash', 'H.2+3', 'Observe', 'Guard until the hits stop');
  const note = (kind, text, i) => data.notes.push({ id: 's-' + kind + i, kind, me: 'Jin', them: 'Law', text, sample: true,
    unconfirmed: /made-up guess/.test(text) });
  ['guard = hold back and wait', 'grounded = lying down'].forEach((t, i) => note('glossary', t, i));
  ['Stand close before grabbing', 'Practise one string at a time', 'Jab after every guard', 'Slow moves can be seen coming',
    'Guard early rather than late'].forEach((t, i) => note('rules', t, i));
  ['A made-up guess about pressure', 'Make them miss, then launch', 'Some lows are too quick to see', 'The stance has a long kick',
    'Another made-up guess'].forEach((t, i) => note('lessons', t, i));
  data.me = 'Jin';
  data.them = 'Law';
  data.tip = 'A made-up practice tip.';
  if (typeof module !== 'undefined') module.exports = data; else root.Sample = data;
})(this);
