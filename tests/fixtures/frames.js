// Tekken 8's move rows, read from its pack, for the tests.
const Pack = require('../../src/js/core/pack.js');
module.exports = Pack.rows(require('../../src/js/core/games.js').built.tekken8.moves);
