// Street Fighter 6's ready-made rules: only the basics everyone agrees on.
(function (root) {
  const Rules = typeof module !== 'undefined' ? require('../common/rules.js') : root.Rules;
  const { ready, say, has, punishRule, EXTRAS } = Rules.parts;
  Rules.register('sf6', [
      ready('punish', 'Punish when minus', 'Their move is minus', 'The biggest combo starter that fits. Distance isn’t judged', punishRule),
      ready('highlow', 'Stand or crouch', 'An overhead or a low', 'Stand for overheads, crouch for lows', say(has('level', 'l'), 'Block low')),
      ready('tech', 'Tech throws', 'You are thrown', 'Light punch and light kick', say(has('tags', 'throw'), 'Tech it: LP and LK')),
      ready('antiair', 'Anti-air', 'A jump attack', 'Your invincible anti-airs', say(has('tags', 'air'), 'Anti-air it', 'reward')),
      ready('impact', 'Answer Drive Impact', 'They use Drive Impact', 'Your own Drive Impact', say(has('tags', 'driveimpact'), 'Answer with Drive Impact', 'reward')),
      ...EXTRAS,
  ], { tech: 'throws', impact: 'driveImpact' });
})(this);
