// The preloaded games, one small file at a time. js/packs/files.js names them and each file hands itself over.
// In the browser they are written into the page as it loads, so this works from disk with no server.
(function (root) {
  const files = {};
  const add = (path, value) => { files[path] = value; };
  if (typeof module !== 'undefined') {
    const fs = require('fs'), path = require('path'), Split = require('./split.js');
    const at = path.join(__dirname, '..', 'packs');
    for (const name of Split.listed(fs.readFileSync(path.join(at, 'files.js'), 'utf8'))) add(name, Split.parse(fs.readFileSync(path.join(at, name), 'utf8')));
    module.exports = { files };
    return;
  }
  // Written while the page is still being read, so each file is there before the scripts that need it.
  const load = (names) => document.write(names.filter((n) => /^[a-z0-9-]+\/[a-z0-9\/-]+\.js$/.test(n))
    .map((n) => `<script src="js/packs/${n}${/^v\d/.test(root.APP_VERSION) ? '?v=' + root.APP_VERSION : ''}"><\/script>`).join(''));
  root.PackFiles = { files, add, load };
})(this);
