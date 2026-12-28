// The preloaded games, one small file at a time. js/packs/files.js names them and each file hands itself over.
// In the browser a file is fetched when it is first needed, by adding its script, so this works from disk with no server.
(function (root) {
  const files = {};
  const add = (path, value) => { files[path] = value; };
  if (typeof module !== 'undefined') {
    const fs = require('fs'), path = require('path'), Split = require('./split.js');
    const at = path.join(__dirname, '..', 'packs');
    for (const name of Split.listed(fs.readFileSync(path.join(at, 'files.js'), 'utf8'))) add(name, Split.parse(fs.readFileSync(path.join(at, name), 'utf8')));
    const { names, titles, holds } = Split.named(fs.readFileSync(path.join(at, 'files.js'), 'utf8'));
    module.exports = { files, names, titles, holds, paths: Object.keys(files) };
    return;
  }
  // The index: every file there is, whose moves a character file holds, and what each game is called.
  const api = { files, add, paths: [], names: {}, titles: {}, holds: [] };
  api.load = (list) => { api.paths = list.filter((n) => /^[a-z0-9-]+\/[a-z0-9\/-]+\.js$/.test(n)); };
  api.named = (names, titles) => { api.names = names; api.titles = titles; };
  // The character files that hold entries of yours.
  api.yours = (list) => { api.holds = list; };
  // A released file says which release it is from, so one from a newer release is never mixed in.
  const stamps = {}, pending = {};
  api.stamp = (path, version) => { stamps[path] = version; };
  const released = () => /^v\d/.test(root.APP_VERSION);
  const one = (path) => files[path] ? Promise.resolve() : pending[path] || (pending[path] = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const fail = (error) => { delete pending[path]; delete files[path]; delete stamps[path]; script.remove(); reject(error); };
    script.onload = () => {
      if (!files[path]) return fail(new Error(path));
      if (released() && stamps[path] !== root.APP_VERSION) return fail(Object.assign(new Error(path), { reload: true }));
      delete pending[path];
      resolve();
    };
    script.onerror = () => fail(new Error(path));
    script.src = `js/packs/${path}${released() ? '?v=' + root.APP_VERSION : ''}`;
    document.head.append(script);
  }));
  api.need = (list) => Promise.all(list.map(one));
  root.PackFiles = api;
})(this);
