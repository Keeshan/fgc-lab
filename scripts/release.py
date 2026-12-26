#!/usr/bin/env python3
"""Makes the release zip and its checksum from src/ and the built exe.

  python3 scripts/release.py --exe fgc-lab.exe --version v1.0.0 --exe-source <id> --out dist
  python3 scripts/release.py --reuse <earlier zip> --exe-source <id> --exe fgc-lab.exe

The zip holds fgc-lab-<version>/ with the exe and, as app/, everything committed under src/, your notes and edits included.
Each version unzips into a folder of its own, so it never writes over an earlier one.

app/manifest.json lists what was shipped, with a hash of each file, and the commit it is from. The app's Update button compares it with what is
on the PC, so that it never writes over a file you changed. exe-source says which source the exe was built from
(git rev-parse HEAD:src-tauri). --reuse takes the exe out of an earlier zip built from the same source, and fails
where there is none, so that one is built.
"""
import argparse
import hashlib
import json
import pathlib
import sys
import zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
VERSION_JS = "// Which version this is. scripts/release.py writes the number into the release.\nwindow.APP_VERSION = {};\n"


def digest(data):
    """With Unix line ends, as src-tauri/src/update.rs hashes it."""
    return hashlib.sha256(data.replace(b'\r\n', b'\n')).hexdigest()


def blob(data):
    """The hash git gives a file, so that the app can tell what has changed on main."""
    return hashlib.sha1(b'blob %d\0' % len(data) + data).hexdigest()


def bare(name, data):
    """A game.js without the settings in it, so that the app can tell yours from the rest. None when it has none."""
    text = data.replace(b'\r\n', b'\n')
    at = text.rfind(b',\n"settings":')
    if name.startswith('js/packs/') and name.endswith('/game.js') and at >= 0 and text.endswith(b'\n});\n'):
        return text[:at] + b'\n});\n'
    return None


def reuse(old, source, exe):
    """Takes the exe out of an earlier release, if it was built from this source."""
    with zipfile.ZipFile(old) as z:
        for name in z.namelist():
            top, _, rest = name.partition('/')
            if rest == 'app/manifest.json' and json.loads(z.read(name)).get('exe') == source:
                pathlib.Path(exe).write_bytes(z.read(f'{top}/fgc-lab.exe'))
                return True
    return False


def main():
    args = argparse.ArgumentParser()
    args.add_argument('--exe', required=True)
    args.add_argument('--exe-source', required=True)
    args.add_argument('--version')
    args.add_argument('--commit')
    args.add_argument('--reuse')
    args.add_argument('--out', default='dist')
    args.add_argument('--root', default=str(ROOT))
    a = args.parse_args()
    if a.reuse:
        sys.exit(0 if reuse(a.reuse, a.exe_source, a.exe) else 'The earlier release has no exe built from this source.')
    app = pathlib.Path(a.root) / 'src'
    out = pathlib.Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    top = f'fgc-lab-{a.version}/'
    files = {}
    for path in sorted(app.rglob('*')):
        name = path.relative_to(app).as_posix()
        # .app-data is the exe's own browser profile and .update its downloads: never part of the app.
        if path.is_file() and not name.startswith(('.app-data/', '.update/', '.send/')) and name != 'manifest.json':
            files[name] = path.read_bytes()
    blobs = {n: blob(data) for n, data in files.items() if n != 'js/version.js'}
    label = f'{a.version} · {a.commit[:7]}' if a.commit else a.version
    files['js/version.js'] = VERSION_JS.format(json.dumps(label, ensure_ascii=False)).encode()
    manifest = {'version': a.version, 'exe': a.exe_source, 'files': {n: digest(data) for n, data in files.items()},
                'bare': {n: digest(b) for n, data in files.items() if (b := bare(n, data))}, 'blobs': blobs}
    if a.commit:
        manifest['commit'] = a.commit
    files['manifest.json'] = (json.dumps(manifest, indent=1) + '\n').encode()
    zipped = out / f'fgc-lab-{a.version}.zip'
    with zipfile.ZipFile(zipped, 'w', zipfile.ZIP_DEFLATED) as z:
        z.write(a.exe, top + 'fgc-lab.exe')
        for name, data in files.items():
            z.writestr(f'{top}app/{name}', data, zipfile.ZIP_DEFLATED)
    # The same files under a plain folder name, for people downloading by hand. Update only takes the one above:
    # installed copies look for the versioned folder.
    with zipfile.ZipFile(zipped) as z, zipfile.ZipFile(out / 'fgc-lab.zip', 'w', zipfile.ZIP_DEFLATED) as plain:
        for name in z.namelist():
            plain.writestr('fgc-lab/' + name.removeprefix(top), z.read(name), zipfile.ZIP_DEFLATED)
    # What the Update button asks a release: which source its exe was built from.
    (out / 'exe-source.txt').write_text(a.exe_source + '\n')
    (out / f'{zipped.name}.sha256').write_text(f'{hashlib.sha256(zipped.read_bytes()).hexdigest()}  {zipped.name}\n')


if __name__ == '__main__':
    main()
