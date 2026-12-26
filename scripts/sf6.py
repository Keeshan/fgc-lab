# Builds js/packs/sf6-moves.js from the Street Fighter 6 move data of SuperCombo Wiki (wiki.supercombo.gg),
# shared under CC BY-SA 4.0. Text only: no images or videos.
# usage: python3 scripts/sf6.py                 fetches the moves and the newest game version the wiki lists
#        python3 scripts/sf6.py --save <file>   the same, and keeps what was fetched
#        python3 scripts/sf6.py <file>          builds again from a kept copy, keeping its date
import datetime, html, json, pathlib, re, sys, time, urllib.parse, urllib.request
from frames import clean as wiki_clean

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import packfile  # noqa: E402

# The text fields of the SF6_FrameData table. Its images and hitbox pictures are left alone.
FIELDS = ('moveId moveType chara input modern name damage chip startup active recovery total guard cancel hitAdv blockAdv '
          'punishAdv perfParryAdv DRcancelHit DRcancelBlk afterDRHit afterDRBlk hitstun blockstun hitstop driveDmgBlk '
          'driveDmgHit driveGain superGainHit superGainBlk dmgScaling hitconfirm invuln armor airborne jugStart jugIncrease '
          'jugLimit projSpeed atkRange moveDist rangeNotes pushbackHit pushbackBlk notes').split()
# Fields kept beside the usual columns, under the wiki's own names.
EXTRA = ('modern chip active total cancel perfParryAdv DRcancelHit DRcancelBlk afterDRHit afterDRBlk hitstun blockstun hitstop '
         'driveDmgBlk driveDmgHit driveGain superGainHit superGainBlk dmgScaling hitconfirm invuln armor airborne jugStart '
         'jugIncrease jugLimit projSpeed moveDist rangeNotes pushbackHit pushbackBlk').split()
# The kind of move, and the order kinds are listed in.
KINDS = {'ground_normal': 'normal', 'air_normal': 'air', 'air_normal8': 'air', 'throw': 'throw', 'drive': 'drive',
         'special': 'special', 'serenity_stream': 'special', 'super': 'super', 'taunt': 'taunt'}
ORDER = ['normal', 'air', 'throw', 'drive', 'special', 'super', 'taunt', 'other']
# How a move is blocked, written as short codes: m either way, oh standing only, l crouching only, t a throw.
GUARD = {'LH': 'm', 'H': 'oh', 'L': 'l', 'T': 't'}

def ask(**query):
    address = 'https://wiki.supercombo.gg/api.php?' + urllib.parse.urlencode({'format': 'json', **query})
    request = urllib.request.Request(address, headers={'User-Agent': 'frame-data-script'})
    with urllib.request.urlopen(request, timeout=60) as reply:
        answer = json.load(reply)
    time.sleep(1)
    return answer

def fetch():
    rows = []
    while True:
        page = [r['title'] for r in ask(action='cargoquery', tables='SF6_FrameData', order_by='_ID', limit=500, offset=len(rows),
            fields=','.join(f'{f}={f}' for f in FIELDS))['cargoquery']]
        rows += page
        if len(page) < 500:
            break
    listed = ask(action='cargoquery', tables='SF6_Versions', fields='gameversion=version,date=date', order_by='date DESC', limit=1)['cargoquery']
    newest = listed[0]['title'] if listed else {}
    return {'fetched': datetime.date.today().isoformat(), 'patch': newest.get('version') or '', 'patched': newest.get('date') or '', 'rows': rows}

# Untrusted wiki text: blank markers, markup and addresses are removed.
def clean(value):
    text = html.unescape(html.unescape(value or ''))
    text = re.sub(r'\{\{\{[^{}]*\}\}\}', '', text)
    text = wiki_clean(text).strip()
    return '' if text == '-' else text

def one_line(value):
    return ' '.join(clean(value).split())

def levels(guard):
    return ', '.join(GUARD.get(part.strip().rstrip('*'), '') for part in guard.split(',') if part.strip().rstrip('*') in GUARD)

def tags(kind, row):
    found = [kind]
    armor = one_line(row.get('armor'))
    # "Break" alone means it breaks armour, not that it has it.
    if re.search(r'\d', armor):
        found.append('armor')
    if armor.startswith('Break'):
        found.append('armorbreak')
    if kind == 'drive':
        written, name = one_line(row.get('input')), one_line(row.get('name'))
        if written == 'HPHK':
            found.append('driveimpact')
        elif written == 'MPMK':
            found.append('parry')
        elif 'Drive Rush' in name:
            found.append('driverush')
    for field in ('invuln', 'airborne'):
        if one_line(row.get(field)):
            found.append(field)
    return ' '.join(found)

def move(row):
    kind = KINDS.get((row.get('moveType') or '').strip().lower(), 'other')
    get = lambda field: one_line(row.get(field))
    made = {'input': get('input'), 'name': get('name'), 'level': levels(get('guard')), 'damage': get('damage'),
            'startup': get('startup'), 'counter': get('punishAdv'), 'notes': clean(row.get('notes')), 'tags': tags(kind, row),
            'recovery': get('recovery')}
    extra = {field: get(field) for field in EXTRA}
    # What follows a "/" is another case, such as a wall splat: the column keeps the usual one, the rest is kept whole.
    for column, field, whole in (('block', 'blockAdv', 'blockFull'), ('hit', 'hitAdv', 'hitFull')):
        full = get(field)
        made[column] = full.split(' / ')[0]
        if made[column] != full:
            extra[whole] = full
    reach = get('atkRange')
    extra['reach'] = '' if reach == '?' else reach
    made = {key: value for key, value in made.items() if value}
    made['extra'] = {key: value for key, value in extra.items() if value}
    return kind, made

def build(rows):
    chars = {}
    for row in rows:
        name = one_line(row.get('chara')).replace('_', ' ')
        kind, made = move(row)
        if name and made.get('input'):
            chars.setdefault(name, []).append((ORDER.index(kind), made))
    characters = []
    for name in sorted(chars):
        moves, used = [], set()
        for _, made in sorted(chars[name], key=lambda pair: pair[0]):
            # Notes and ticks hang on the command, so each is one of a kind: a second form is numbered.
            key = lambda text: re.sub(r'\s+', '', text.lower()).replace('>', ',')
            written, count = made['input'], 1
            if key(written) in used:
                written, count = f"{made['input']} (2)", 2
            while key(written) in used:
                count += 1
                written = f"{made['input']} ({count})"
            used.add(key(written))
            moves.append({**made, 'input': written})
        characters.append({'name': name, 'moves': moves})
    return characters

def target():
    return pathlib.Path(__file__).resolve().parent.parent / 'src/js/packs/sf6'

def write(characters, info, overwrite=False):
    game = {'pack': 1, 'id': 'sf6', 'characters': characters,
            'source': {'name': 'SuperCombo Wiki', 'site': 'wiki.supercombo.gg', 'licence': 'CC BY-SA 4.0', **info}}
    packfile.save(target(), game, overwrite)

def main():
    args = [a for a in sys.argv[1:] if a != '--overwrite']
    # Before anything is fetched: says which characters a refresh will leave alone.
    packfile.guard(target(), '--overwrite' in sys.argv)
    if args and args[0] != '--save':
        source = json.loads(pathlib.Path(args[0]).read_text(encoding='utf-8'))
    else:
        source = fetch()
        if args:
            pathlib.Path(args[1]).write_text(json.dumps(source), encoding='utf-8')
    characters = build(source['rows'])
    # Say which commands a refresh loses, since notes and ticks hang on them.
    if (target() / 'game.js').exists():
        old = packfile.old(target())
        now = {(c['name'], m['input']) for c in characters for m in c['moves']}
        gone = [(c['name'], m['input']) for c in old['characters'] for m in c['moves'] if (c['name'], m['input']) not in now]
        if gone:
            print('lost', gone)
    write(characters, {key: source[key] for key in ('fetched', 'patch', 'patched')}, '--overwrite' in sys.argv)
    print(len(characters), 'characters', sum(len(c['moves']) for c in characters), 'moves')

if __name__ == '__main__':
    main()
