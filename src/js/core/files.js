// The only file access. Paths are relative to the app's folder (app/ installed, src/ in the repo), with "/". Inside the Windows app the same four calls are
// wrapper commands (src-tauri/src/files.rs), which reach nothing outside app/.
(function (root) {
  const missing = (e) => e && (e.name === 'NotFoundError' || e.name === 'TypeMismatchError');

  // A folder picked in Chrome or Edge: the app's folder itself, or what holds it. Picking the repo also lets the
  // app read notes left in the old notes/ folder, as ../notes/.
  async function folder(handle) {
    let app = handle, above = null;
    try { await handle.getFileHandle('index.html'); } catch (e) {
      // The repo holds it as src/. Its app/ is only a signpost, so src/ is looked for first.
      app = await handle.getDirectoryHandle('src').catch(() => handle.getDirectoryHandle('app'));
      above = handle;
    }
    const dirOf = async (parts, create) => {
      let dir = app;
      if (parts[0] === '..') {
        if (!above) return null;
        dir = above;
        parts = parts.slice(1);
      }
      for (const part of parts) dir = await dir.getDirectoryHandle(part, { create });
      return dir;
    };
    const split = (path) => { const parts = path.split('/'); return [parts.slice(0, -1), parts[parts.length - 1]]; };
    async function read(path) {
      const [dirs, name] = split(path);
      try {
        const dir = await dirOf(dirs, false);
        return dir ? await (await (await dir.getFileHandle(name)).getFile()).text() : null;
      } catch (e) { if (missing(e)) return null; throw e; }
    }
    async function write(path, text) {
      const [dirs, name] = split(path);
      const out = await (await (await dirOf(dirs, true)).getFileHandle(name, { create: true })).createWritable();
      await out.write(text);
      await out.close();
    }
    async function remove(path) {
      const [dirs, name] = split(path);
      try { await (await dirOf(dirs, false)).removeEntry(name); } catch (e) { if (!missing(e)) throw e; }
    }
    // Every file under a folder, as paths from app/.
    async function list(path) {
      const found = [];
      const walk = async (dir, at) => {
        for await (const entry of dir.values()) {
          if (entry.kind === 'file') found.push(`${at}/${entry.name}`); else await walk(entry, `${at}/${entry.name}`);
        }
      };
      try { const dir = await dirOf(path.split('/'), false); if (dir) await walk(dir, path); } catch (e) { if (!missing(e)) throw e; }
      return found.sort();
    }
    return { list, read, write, remove };
  }

  // The Windows app: no picking and no asking.
  const wrapper = (invoke) => ({
    list: (path) => invoke('list', { path }),
    read: (path) => invoke('read', { path }),
    write: (path, text) => invoke('write', { path, text }),
    remove: (path) => invoke('remove', { path }),
  });
  // Whether this is the app's folder, or the repo that holds it: nothing is written to any other.
  async function isApp(handle) {
    try {
      const found = await folder(handle);
      return await found.read('index.html') !== null && await found.read('js/packs/tekken8/game.js') !== null;
    } catch (e) { return false; }
  }
  async function allowed(handle, ask) {
    const how = { mode: 'readwrite' };
    if (!handle.queryPermission || await handle.queryPermission(how) === 'granted') return true;
    return !!ask && await handle.requestPermission(how) === 'granted';
  }

  const api = { folder, wrapper, isApp, allowed };
  if (typeof module !== 'undefined') module.exports = api; else root.Files = api;
})(this);
