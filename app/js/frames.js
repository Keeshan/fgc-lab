// Tekken 8's move rows, read from its pack, for the tests.
const Pack = require('./pack.js');
module.exports = Pack.rows(require('./games.js').built.tekken8.moves);
