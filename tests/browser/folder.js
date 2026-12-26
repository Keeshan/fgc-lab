// Stand-ins for the folder picker, which can't be driven in tests: they read and write a real directory.
const fs = require('fs'), path = require('path');

const disk = (root) => {
  const at = (n) => path.join(root, n);
  return {
    read: (n) => fs.existsSync(at(n)) && fs.statSync(at(n)).isFile() ? fs.readFileSync(at(n), 'utf8') : null,
    write: (n, text) => { fs.mkdirSync(path.dirname(at(n)), { recursive: true }); fs.writeFileSync(at(n), text); },
    list: (n) => fs.existsSync(at(n)) && fs.statSync(at(n)).isDirectory() ? fs.readdirSync(at(n)) : null,
    mkdir: (n) => { fs.mkdirSync(at(n), { recursive: true }); },
    remove: (n) => { fs.rmSync(at(n), { force: true }); },
  };
};

// In the page. window.picking is the folder chosen next, '' for the root; window.allow false is a reopened
// browser that hasn't been allowed to write yet.
const page = () => {
  const missing = () => { throw new DOMException('not there', 'NotFoundError'); };
  const join = (a, b) => a ? `${a}/${b}` : b;
  const leave = () => ({ queryPermission: async () => window.allow ? 'granted' : 'prompt', requestPermission: async () => { window.allow = true; return 'granted'; } });
  const file = (where) => ({ kind: 'file', name: where.split('/').pop(),
    getFile: async () => { const text = await window.diskRead(where); if (text === null) missing(); return { text: async () => text }; },
    createWritable: async () => { let held = ''; return { write: async (s) => { held += s; }, close: () => window.diskWrite(where, held) }; } });
  const folder = (where) => ({ where, kind: 'directory', name: where.split('/').pop() || 'app', ...leave(),
    getDirectoryHandle: async (name, how = {}) => {
      const next = join(where, name);
      if ((await window.diskList(next)) === null) { if (!how.create) missing(); await window.diskMkdir(next); }
      return folder(next);
    },
    getFileHandle: async (name, how = {}) => {
      const next = join(where, name);
      if ((await window.diskRead(next)) === null) { if (!how.create) missing(); await window.diskWrite(next, ''); }
      return file(next);
    },
    removeEntry: async (name) => { const next = join(where, name); if ((await window.diskRead(next)) === null) missing(); await window.diskRemove(next); },
    async *values() {
      for (const name of await window.diskList(where) || []) {
        const next = join(where, name);
        yield (await window.diskList(next)) === null ? file(next) : folder(next);
      }
    } });
  window.allow = true;
  window.showDirectoryPicker = async () => folder(window.picking || '');
  // A stand-in can't be kept in the database as it is, so it goes in by name and comes out whole.
  const put = IDBObjectStore.prototype.put, result = Object.getOwnPropertyDescriptor(IDBRequest.prototype, 'result');
  IDBObjectStore.prototype.put = function (v) { return put.call(this, v && v.handle && v.handle.where !== undefined ? { ...v, handle: { kept: v.handle.where } } : v); };
  const revive = (v) => v && v.handle && v.handle.kept !== undefined ? { ...v, handle: folder(v.handle.kept) } : v;
  Object.defineProperty(IDBRequest.prototype, 'result', { get() { const r = result.get.call(this); return Array.isArray(r) ? r.map(revive) : revive(r); } });
};

async function expose(p, on) {
  await p.exposeFunction('diskRead', on.read);
  await p.exposeFunction('diskWrite', on.write);
  await p.exposeFunction('diskList', on.list);
  await p.exposeFunction('diskMkdir', on.mkdir);
  await p.exposeFunction('diskRemove', on.remove);
  await p.addInitScript(page);
}

module.exports = { disk, expose };
