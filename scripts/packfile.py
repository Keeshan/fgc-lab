"""Writes a preloaded game's files, and keeps a refresh from wiping what you changed.

A game is a folder under src/js/packs/: game.js and one file per character in characters/, one move to a line.
Every move has an ID that your notes point to. A refresh keeps it, matching the move by its command and then, where
the command changed, by its name. A move that goes leaves its command behind under "retired".
The app writes the same layout (src/js/core/split.js). scripts/hashes/<game>.txt holds a mark for every move, punisher
list and source as the import last wrote them: a character that no longer matches was changed since, and is
left exactly as it is unless you ask for it to be overwritten.
"""
import collections
import hashlib
import json
import pathlib
import re

WRAPPED = re.compile(r'\A(?://.*\r?\n)*PackFiles\.add\("(?:[^"\\]|\\.)*",\r?\n([\s\S]*)\);\s*\Z')
# What you keep on a move, carried across when you overwrite a character (src/js/core/split.js has the same list).
OLD_MARKS = ('step', 'stepHit', 'intr', 'intrHit')
YOURS = ('beatenBy', 'checked', 'tried', 'fields', 'combo', 'key', 'title', 'number', 'advice', 'myNote')
# What you keep in a character's file beside its moves.
BESIDE = ('added', 'tips', 'notes')
VERSION = 2
RESERVED = re.compile(r'\A(con|prn|aux|nul|com\d|lpt\d|any)\Z')
NOTES = {
    'Wavu Wiki': '// Frame data: Wavu Wiki (wavu.wiki). Game content belongs to Bandai Namco.\n',
    'SuperCombo Wiki': '// Move data: SuperCombo Wiki (wiki.supercombo.gg), CC BY-SA 4.0, and so is this file. Changed: markup removed and\n'
                       '// values reshaped. Game content belongs to Capcom.\n',
}

def dump(v):
    return json.dumps(v, ensure_ascii=False, separators=(',', ':')).replace('<', '\\u003c')

def lines(items, ends):
    return ends[0] + '\n' + ',\n'.join(items) + '\n' + ends[1] if items else ends

def body(v, depth=0):
    if depth < 2 and isinstance(v, list):
        return lines([dump(x) for x in v], '[]')
    if depth < 2 and isinstance(v, dict):
        return lines([dump(k) + ':' + body(x, depth + 1) for k, x in v.items()], '{}')
    return dump(v)

def text(path, value, source=''):
    head = NOTES.get(source, '') if path.endswith('game.js') or '/characters/' in path else ''
    return f'{head}PackFiles.add({dump(path)},\n{body(value)});\n'

def command(move):
    """A move's whole command, as the app compares it."""
    return re.sub(r'\s+', '', move.get('follows', '') + move.get('command', move.get('input', ''))).replace('>', ',')

def base36(n):
    digits, out = '0123456789abcdefghijklmnopqrstuvwxyz', ''
    while True:
        n, r = divmod(n, 36)
        out = digits[r] + out
        if not n:
            return out

def new_id(move, used):
    """The same as src/js/core/split.js: FNV-1a of the command."""
    h = 0x811c9dc5
    for byte in command(move).encode('utf-8'):
        h = (h ^ byte) * 0x01000193 & 0xffffffff
    base = 'm' + base36(h)
    found, n = base, 2
    while found in used:
        found, n = f'{base}-{n}', n + 1
    return found

def as_written(move, key):
    """A move as its file holds it: the ID first, then the command."""
    rest = {k: v for k, v in move.items() if k not in ('id', 'follows', 'input', 'command')}
    return {'id': key, **({'follows': move['follows']} if 'follows' in move else {}), 'command': move.get('command', move.get('input')), **rest}

def read(path):
    """What a file holds. A file that can't be read stops the import."""
    found = WRAPPED.search(path.read_text(encoding='utf-8'))
    if not found:
        raise SystemExit(f'{path} is not laid out as a game file. Nothing was changed.')
    return json.loads(found.group(1))

def slug(name):
    s = re.sub(r'[^a-z0-9]+', '-', name.lower()).strip('-') or 'x' + '-'.join(format(ord(c), 'x') for c in name)
    return s + '-x' if RESERVED.match(s) else s

def characters(game):
    """The character files of a game, by the name inside."""
    found = {}
    for path in sorted((game / 'characters').glob('*.js')):
        value = read(path)
        found[value['name']] = (path, value)
    return found

def old(game):
    """The game as it is now, or None."""
    if not (game / 'game.js').exists():
        return None
    head = read(game / 'game.js')
    plain = lambda m: {('input' if k == 'command' else k): v for k, v in m.items()}
    return {**head, 'characters': [{**c, 'moves': [plain(m) for m in c['moves']]} for _, c in characters(game).values()]}

def digest(v):
    whole = json.dumps(v, ensure_ascii=False, sort_keys=True, separators=(',', ':'))
    return hashlib.sha256(whole.encode('utf-8')).hexdigest()[:12]

def marks(character):
    """The marks of one character, by 'name<tab>command'."""
    name = character['name']
    beside = [character.get(k, []) for k in ('punishers', 'added', 'tips', 'notes')]
    found = {f'{name}\t(character)': digest(beside[:2] + [x for x in beside[2:] if x])}
    for m in character['moves']:
        key = f"{name}\t{m.get('follows', '')}{m['command']}"
        while key in found:
            key += '+'
        found[key] = digest(m)
    return found

def mark_file(game):
    return game.resolve().parents[3] / 'scripts' / 'hashes' / (game.name + '.txt')

def marked(game):
    file = mark_file(game)
    if not file.exists():
        return {}
    return dict(line.rsplit('\t', 1) for line in file.read_text(encoding='utf-8').splitlines())

def of(marks_, name):
    return {k: v for k, v in marks_.items() if k.split('\t', 1)[0] == name}

def edited(game):
    """What you changed since the import last wrote the game: {character: [what differs]}."""
    was, now = marked(game), characters(game) if game.exists() else {}
    if not was:
        return {}
    found = {}
    for name in sorted({k.split('\t', 1)[0] for k in was if not k.startswith('\t')} | now.keys()):
        before, after = of(was, name), marks(now[name][1]) if name in now else {}
        if before != after:
            found[name] = sorted(k.split('\t', 1)[1] for k in before.keys() | after.keys() if before.get(k) != after.get(k))
    return found

def guard(game, overwrite):
    """Says, before anything is fetched, what a refresh will leave alone."""
    changed = edited(game)
    if changed and not overwrite:
        print(f'{game.name}: these characters have changes of yours and will be left as they are (--overwrite replaces them):')
        for name, what in changed.items():
            print(f'  {name}: ' + ', '.join(what))
    return changed

def matched(new, mine):
    """For each imported move, the move it was: by command, then in another case, then by a name only one has."""
    old, found, taken = mine['moves'], [None] * len(new['moves']), set()
    ways = (command, lambda m: command(m).lower(), lambda m: m.get('name') or None)
    for way in ways:
        left = collections.defaultdict(list)
        for i, m in enumerate(old):
            if i not in taken:
                left[way(m)].append(i)
        wanted = collections.Counter(way(m) for j, m in enumerate(new['moves']) if found[j] is None)
        for j, m in enumerate(new['moves']):
            key = way(m)
            if found[j] is None and key is not None and wanted[key] == 1 and len(left.get(key, [])) == 1:
                found[j] = old[left[key][0]]
                taken.add(left[key][0])
    return found, [m for i, m in enumerate(old) if i not in taken]

def set_mark(move, action, hit, detail):
    """One hit of an action in a move's beatenBy, as split.js setMark() does it."""
    groups = move.setdefault('beatenBy', {}).setdefault(action, [])
    for g in groups:
        g['hits'] = [n for n in g['hits'] if n != hit]
    found = next((g for g in groups if {k: v for k, v in g.items() if k != 'hits'} == detail), None)
    if found:
        found['hits'] = sorted(found['hits'] + [hit])
    else:
        groups.append({**detail, 'hits': [hit]})
    groups[:] = [g for g in groups if g['hits']]

def upgraded(move):
    """Marks under their old names put under beatenBy. What can't be read is left as it is, for the app to list."""
    out = json.loads(json.dumps(move))
    number = lambda v: int(v) if str(v).isdigit() and int(v) >= 1 else 0
    if out.get('step') is not None:
        hits = len([l for l in str(out.get('level') or '').split(',') if l.strip()])
        hit = number(out['stepHit']) if 'stepHit' in out else hits
        if out['step'] and hit:
            set_mark(out, 'sidestep', hit, {'side': out.pop('step')})
            out.pop('stepHit', None)
    if out.get('intr') is not None:
        after = number(out['intrHit']) if 'intrHit' in out else 1
        if number(out['intr']) and after:
            set_mark(out, 'interrupt', after + 1, {'frames': number(out.pop('intr'))})
            out.pop('intrHit', None)
    return out

def carried(new, mine):
    """A character as imported, with the IDs its moves had and what you keep on them."""
    mine = mine or {'moves': []}
    was, gone = matched(new, mine)
    was = [upgraded(m) if m else m for m in was]
    retired = dict(mine.get('retired', {}))
    used = set(retired) | {m['id'] for m in mine['moves'] if 'id' in m}
    moves = []
    for m, old_move in zip(new['moves'], was):
        key = old_move.get('id') if old_move else None
        if not key:
            key = new_id(m, used)
            used.add(key)
        moves.append(as_written({**m, **{k: old_move[k] for k in YOURS + OLD_MARKS if old_move and k in old_move}}, key))
    retired.update({m['id']: command(m) for m in gone if 'id' in m})
    out = {**new, 'moves': moves}
    for k in BESIDE:
        if k in mine:
            out[k] = mine[k]
    if retired:
        out['retired'] = retired
    return out

def manifest(packs):
    """js/packs/files.js names the files of the preloaded games."""
    names = sorted(p.relative_to(packs).as_posix() for game in ('sf6', 'tekken8') for p in (packs / game).rglob('*.js'))
    chars = {n: read(packs / n) for n in names if '/characters/' in n}
    who = {n: c['name'] for n, c in chars.items()}
    holds = [n for n, c in chars.items() if any(c.get(k) for k in BESIDE) or any(k in m for m in c['moves'] for k in YOURS)]
    heads = {game: read(packs / game / 'game.js') for game in ('sf6', 'tekken8') if (packs / game / 'game.js').exists()}
    titles = {game: (head.get('screen') or {}).get('name') or game for game, head in heads.items()}
    lines = lambda m: '{\n' + ',\n'.join(dump(k) + ':' + dump(v) for k, v in m.items()) + '\n}'
    (packs / 'files.js').write_text('PackFiles.load([\n' + ',\n'.join(dump(n) for n in names) + '\n]);\nPackFiles.named(' + lines(who) + ',' + lines(titles) + ');\nPackFiles.yours(' + dump(holds) + ');\n',
                                    encoding='utf-8', newline='\n')

def save(game, pack, overwrite=False):
    """Writes an imported pack into its folder. Returns the characters it left alone."""
    changed, was = edited(game), marked(game)
    present = characters(game) if game.exists() else {}
    head = read(game / 'game.js') if (game / 'game.js').exists() else {'version': VERSION, 'pack': VERSION, 'id': pack['id']}
    source = (pack.get('source') or {}).get('name', '')

    def put(path, value):
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text(path.relative_to(game.parent).as_posix(), value, source), encoding='utf-8', newline='\n')

    fresh, kept, new_marks = {}, [], {}
    for c in pack['characters']:
        punishers = (pack.get('punishers') or {}).get(c['name'])
        fresh[c['name']] = {**c, **({'punishers': punishers} if punishers else {})}
    for name, value in fresh.items():
        if name in changed and not overwrite:
            kept.append(name)
            new_marks.update(of(was, name))
            continue
        path = present[name][0] if name in present else game / 'characters' / f'{slug(name)}.js'
        value = carried(value, present[name][1] if name in present else None)
        # The marks are of what the source gave, without what you keep.
        bare = {**value, 'moves': [{k: v for k, v in m.items() if k not in YOURS + OLD_MARKS} for m in value['moves']]}
        new_marks.update(marks({k: v for k, v in bare.items() if k not in BESIDE}))
        put(path, value)
    # A character the source no longer has goes only if the import wrote it and you left it alone.
    for name, (path, value) in present.items():
        if name not in fresh:
            if name not in changed and of(was, name):
                path.unlink()
            else:
                kept.append(name)
                new_marks.update(of(was, name))

    source_key, now = '\t(source)', head.get('source')
    if source_key in was and was[source_key] != digest(now) and not overwrite:
        print(f'{game.name}: the source in game.js was changed by hand and is left as it is.')
        new_marks[source_key] = was[source_key]
    else:
        head['source'] = pack.get('source', {})
        new_marks[source_key] = digest(head['source'])
    names = [c['name'] for c in pack['characters']]
    order = [n for n in names if n in present or n not in changed or overwrite]
    head['order'] = order + [n for n in characters(game) if n not in order] if game.exists() else order
    put(game / 'game.js', head)
    file = mark_file(game)
    file.parent.mkdir(parents=True, exist_ok=True)
    file.write_text(''.join(f'{k}\t{v}\n' for k, v in new_marks.items()), encoding='utf-8', newline='\n')
    manifest(game.parent)
    if kept:
        print(f'{game.name}: kept as they were: ' + ', '.join(sorted(kept)))
    return sorted(kept)
