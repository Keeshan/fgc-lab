#!/usr/bin/env python3
"""Builds the web page from src/: writes the version, and puts it in the address of every script and style.

  python3 scripts/site.py --version v2.0.0 --out dist

It fails where a game file in src/ holds anyone's marks, results or answers, so that nothing of yours is published.
"""
import argparse
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
# What only someone's own practice puts in a game file.
YOURS = re.compile(r'"(beatenBy|tried|checked|answer|answers|punish|punish_[^"]*|after_[^"]*|tips|settings)"\s*:')
# The same in a character file, where only you add these. A move's "notes" are the wiki's text; a list of them is yours.
IN_CHARACTER = re.compile(r'"(myNote|combo|key|advice|title|fields|number)"\s*:|"(notes)"\s*:\s*\[')


def main():
    args = argparse.ArgumentParser()
    args.add_argument('--version', required=True)
    args.add_argument('--out', required=True)
    args.add_argument('--root', default=str(ROOT))
    a = args.parse_args()
    src, out = pathlib.Path(a.root) / 'src', pathlib.Path(a.out)
    files = {p.relative_to(src).as_posix(): p.read_bytes() for p in sorted(src.rglob('*'))
             if p.is_file() and not any(part.startswith('.') for part in p.relative_to(src).parts)}
    for name, data in files.items():
        if name.startswith('js/packs/') and name != 'js/packs/files.js':
            text = data.decode('utf-8')
            found = YOURS.search(text) or ('/characters/' in name and IN_CHARACTER.search(text))
            if '/matchups/' in name or name.endswith('/unplaced.js') or found:
                sys.exit(f'{name} holds someone’s own practice{f" ({found[1] or found[2]})" if found else ""}: not published.')
    files['js/version.js'] = f'window.APP_VERSION = {json.dumps(a.version)};\n'.encode()
    # Each game file says its release, so an open page never mixes in a file of a newer one.
    for name in [n for n in files if n.startswith('js/packs/') and n != 'js/packs/files.js']:
        files[name] += f'PackFiles.stamp({json.dumps(name[len("js/packs/"):])}, {json.dumps(a.version)});\n'.encode()
    # A newer page asks for its files by another address, so the browser can't answer with an older stored one.
    page = files['index.html'].decode('utf-8')
    page, found = re.subn(r'((?:src|href)="(?:js|css)/[^"?]+)"', rf'\1?v={a.version}"', page)
    if not found:
        sys.exit('index.html names no script or style')
    files['index.html'] = page.encode()
    # Pages would otherwise run the files through Jekyll, which leaves some out.
    files['.nojekyll'] = b''
    for name, data in files.items():
        path = out / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
    print(f'{len(files)} files in {out}')


if __name__ == '__main__':
    main()
