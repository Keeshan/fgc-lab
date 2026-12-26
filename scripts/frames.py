# Builds js/packs/tekken8-moves.js from the move data of Wavu Wiki (wavu.wiki). Text only: no images or videos.
# usage: python3 scripts/frames.py                 fetches the moves and the newest patch the wiki lists
#        python3 scripts/frames.py --save <file>   the same, and keeps what was fetched
#        python3 scripts/frames.py <file>          builds again from a kept copy, keeping its date
import collections, datetime, html, json, pathlib, re, sys, time, urllib.parse, urllib.request

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import packfile  # noqa: E402

# Every text field of the wiki's Tekken 8 Move table. Its images and videos are left alone.
FIELDS = ['id', 'num', 'name', 'input', 'alias', 'alt', 'parent', 'target', 'damage', 'reach', 'tracksLeft', 'tracksRight',
          'startup', 'recv', 'tot', 'crush', 'block', 'hit', 'ch', 'notes']

def ask(**query):
    address = 'https://wavu.wiki/w/api.php?' + urllib.parse.urlencode({'format': 'json', **query})
    request = urllib.request.Request(address, headers={'User-Agent': 'frame-data-script'})
    with urllib.request.urlopen(request, timeout=60) as reply:
        return json.load(reply)

def fetch():
    rows = []
    while True:
        page = [r['title'] for r in ask(action='cargoquery', tables='Move', order_by='id', limit=500, offset=len(rows),
            fields=','.join('id=id' if f == 'id' else f for f in FIELDS))['cargoquery']]
        rows += page
        time.sleep(1)
        if len(page) < 500:
            break
    # The wiki gives no game version for its moves. It does list the game's patches, newest first.
    listed = ask(action='parse', page='Template:Infobox_latest_patches_T8', prop='wikitext')['parse']['wikitext']['*']
    newest = re.search(r'\[\[Version (\d+(?:\.\d+)+)\]\]\s*\n\|\s*(\d{4}-\d\d-\d\d)', listed)
    # Each character's punisher page lists moves by their id, with the frames they punish.
    names = sorted({character(r['id']) for r in rows} - {None})
    pages = {}
    for at in range(0, len(names), 40):
        time.sleep(1)
        reply = ask(action='query', prop='revisions', rvprop='content', rvslots='main', formatversion=2,
            titles='|'.join(n + ' punishers' for n in names[at:at + 40]))
        for page in reply['query']['pages']:
            if 'revisions' in page:
                pages[page['title'].removesuffix(' punishers')] = page['revisions'][0]['slots']['main']['content']
    return {'fetched': datetime.date.today().isoformat(), 'patch': newest.group(1) if newest else '',
            'patched': newest.group(2) if newest else '', 'rows': rows, 'punishers': pages}

# The wiki is untrusted text: markup, links and addresses are removed, and what is left is only ever shown as text.
def clean(value):
    text = html.unescape(html.unescape(value or '')).replace('\r', '').replace('\xa0', ' ').replace('\u200b', '')
    text = re.sub(r'\x7f.*?\x7f', '', text)
    text = re.sub(r'<!--.*?-->|\{\{[^{}]*\}\}', '', text, flags=re.S)
    text = re.sub(r'\[\[(?:[^\[\]|]*\|)?([^\[\]|]*)\]\]', r'\1', text)
    text = re.sub(r'\[https?://\S+ ([^\]]*)\]', r'\1', text)
    text = re.sub(r'\(?\[?https?://[^\s\]<)]+\]?\)?', '', text)
    text = re.sub(r"'{2,}", '', text)
    # A property badge is a line of its own.
    text = re.sub(r'<div[^<>]*movedata-icon[^<>]*>\s*(.*?)\s*</div>', '\x01\\1\n', text, flags=re.S)
    text = re.sub(r'(?m)^(\*+)\s*\x01', r'\1 ', text).replace('\x01', '\n* ')
    text = re.sub(r'<br\s*/?>', '\n', text)
    text = re.sub(r'</?[a-zA-Z][^<>]*>', '', text)
    lines = [re.sub(r'[ \t]+', ' ', line).strip() for line in text.split('\n')]
    return '\n'.join(line for line in lines if line.strip('* '))

def one_line(value):
    return ' '.join(re.sub(r'(?m)^\*+ *', '', clean(value)).split())

# Values of a string are written one after another: "5,5,20".
def listed(value):
    return re.sub(r'\s*,[\s,]*', ', ', value).strip(', ')

BADGES = [('Heat Engager', 'he'), ('Heat Smash', 'hs'), ('Heat Burst', 'hb'), ('Rage Art', 'ra'), ('Reversal Break', 'rbr'),
          ('Balcony Break', 'bbr'), ('Floor Break', 'fbr'), ('Wall Crush', 'wc'), ('Guard Break', 'gs'), ('Tornado', 'trn'),
          ('Homing', 'hom'), ('Spike', 'spk'), ('Weapon', 'wpn'), ('Elbow', 'elb'), ('Knee', 'kne'), ('Shoulder', 'shd'),
          ('Head', 'hed'), ('Hip', 'hip')]

# Short codes the app searches and filters by, read from the notes and the crush field.
def tags(notes, crush):
    lines = [line.lstrip('* ') for line in notes.split('\n')]
    found = [code for label, code in BADGES if any(re.match(label + r'(?![a-z])', line) for line in lines)]
    chip = re.search(r'(\d+) chip damage on block', notes)
    if chip:
        found.append('chp:' + chip.group(1))
    wait = re.search(r'Interrupt with i(\d+)', notes)
    if wait:
        found.append('intr:' + wait.group(1))
    for line in lines:
        side = re.match(r'(?i:whiffs vs|can(?= ss)) ((?:S[SW][LR]?|and|or|[ ,/])+)', line)
        if side:
            ways = re.findall(r'S[SW][LR]?', side.group(1))
            # "SW" alone is a sidewalk with no side given: nothing to tag.
            step = [w for w in ways if w.startswith('SS')] or [w for w in ways if w != 'SW']
            if step:
                sides = {w[2:] for w in step}
                found.append('stp:' + (step[0] if len(sides) == 1 else step[0][:2]))
            break
    if any(re.match(r'Duckable', line) for line in lines):
        found.append('dck')
    return ' '.join(found + crush.split())

# The stances a move can leave you in.
def goes_into(state, notes):
    found = [word for word in state.split() if re.fullmatch(r'\d?[A-Z]{2,5}', word)]
    for line in notes.split('\n'):
        found += re.findall(r'(?:[Tt]ransitions? (?:to |into )|^\*+ Enter )(?:attack throw )?(?:[rt]\d+\??\s+)?([A-Z]{2,5})\b', line)
    return ','.join(dict.fromkeys(found))

def character(ident):
    found = re.match(r'(Jack-8|[^-]+)-', ident)
    return found.group(1) if found and found.group(1) != 'Generic' else None

# The order of a move list: Heat, standing by direction, motions, rising, stances, then the rest.
def order(command):
    if command == '2+3':
        return (0, 0, [])
    heat = re.match(r'([HR])\.', command)
    if heat:
        return (0, 1 if heat.group(1) == 'H' else 2, parts(command))
    if command.startswith('('):
        return (6, 0, parts(command))
    rising = re.match(r'(ws|ss|FC\.|hFC\.)', command)
    if rising:
        return (3, ['ws', 'ss', 'FC.', 'hFC.'].index(rising.group(1)), parts(command))
    stance = re.match(r'([A-Za-z]{2,})\.', command)
    if stance:
        return (5 if stance.group(1) == 'BT' else 4, stance.group(1), parts(command))
    first = re.split(r'[,~:*]', command)[0]
    if re.match(r'[1-4]', first):
        return (1, 0, parts(command))
    way = re.match(r'(df|db|uf|ub|f|b|d|u)\+', command, re.I)
    if way:
        return (1, ['f', 'df', 'd', 'db', 'b', 'ub', 'u', 'uf'].index(way.group(1).lower()) + 1, parts(command))
    return (2, 0, parts(command))

# Heat versions are written "H.f,F+2", with the mark in front.
def heat_first(command):
    if not command.startswith('H.') and re.search(r'[,:]H\.', command):
        return 'H.' + re.sub(r'(?<=[,:])H\.', '', command)
    return command

# Other ways the same move is written, so notes saved under one of them still find it.
def others(row, command, written, stances):
    found = [written]
    for field in ('alias', 'alt'):
        found += [line.lstrip('* ') for line in clean(row.get(field)).split('\n')]
    # "f+3_4" is f+3 or f+4: the first of the two.
    found += [re.sub(r'_[^,~:]*', '', c) for c in [command] + found]
    # A motion with a short name, such as CD.1 for f,n,d,df+1.
    for c in [command] + found[:]:
        short = re.match(r'(H\.)?([A-Z]{2,})\.(.+)$', c)
        for motion in stances.get((row['id'].split('-')[0], short.group(2)), []) if short else []:
            rest = short.group(3).replace('#', ':')
            for joint in ('', '+', ','):
                if joint or rest.lower().startswith(motion.split(',')[-1].lower()):
                    head = motion[:-len(motion.split(',')[-1])] if not joint else motion + joint
                    found.append((short.group(1) or '') + head + rest)
    for c in [command] + found[:]:
        # Just frames are also written with ":", and a stance in front: "STB.4,2" for "4,STB.2".
        found.append(c.replace('#', ':'))
        stance = re.search(r'(?<=,)([A-Z]{2,})\.', c)
        if stance and not re.match(r'[A-Za-z]{2,}\.', c):
            found.append(stance.group(1) + '.' + c[:stance.start()] + c[stance.end():])
    found = [c.strip() for c in found]
    found += [heat_first(c) for c in found]
    return [c for c in dict.fromkeys(found) if c and c != command and not c.startswith(',')][:12]

def parts(command):
    return re.split(r'(?=[,~:])', command)

def build(source):
    by_id = {}
    for row in source:
        # A few moves are listed twice: the first is used.
        by_id.setdefault(row['id'], row)
    joined = {}

    def whole(ident):
        if ident not in joined:
            row = by_id[ident]
            own = {k: one_line(row.get(k)) for k in ('input', 'target', 'damage', 'startup')}
            own['startup'] = own['startup'].strip(', ')
            if row.get('parent') in by_id:
                up = whole(row['parent'])
                for k in ('input', 'target', 'damage'):
                    own[k] = up[k] + own[k]
                # The first hit's startup, then this one's.
                own['startup'] = ', '.join(v for v in (up['startup'].split(',')[0].strip(), own['startup']) if v)
            joined[ident] = own
        return joined[ident]

    stances = collections.defaultdict(list)
    for ident, row in by_id.items():
        for short in re.findall(r'\b[A-Z]{2,}\b', clean(row.get('alias'))):
            stances[(ident.split('-')[0], short)].append(whole(ident)['input'])
    chars = collections.defaultdict(dict)
    for ident, row in by_id.items():
        name = character(ident)
        move = whole(ident)
        if not name or not move['input']:
            continue
        notes = clean(row.get('notes'))
        recv = one_line(row.get('recv'))
        recovery = re.match(r'r?(\d+\??(?:~\d+\??)?)\s*', recv)
        # Whatever follows the number is kept: most often the stance you are left in.
        state = recv[recovery.end():] if recovery else re.sub(r'^r(?![A-Za-z])\s*', '', recv)
        crush = ' '.join(one_line(row.get('crush')).replace(',', ' ').split())
        # The rest of what the wiki records, kept only where it says something.
        extra = {'num': row.get('num'), 'total': row.get('tot'), 'reach': row.get('reach'), 'left': row.get('tracksLeft'),
                 'right': row.get('tracksRight'), 'crush': crush, 'alias': row.get('alias'), 'alt': row.get('alt')}
        extra = {k: one_line(v) if k not in ('alias', 'alt') else ', '.join(
            line.lstrip('* ') for line in clean(v).split('\n')).strip(', ') for k, v in extra.items() if v}
        command = heat_first(move['input'])
        chars[name].setdefault((command, one_line(row.get('name'))), [command, one_line(row.get('name')), listed(move['target']), listed(move['damage']),
            listed(move['startup']), one_line(row.get('block')).strip(', '), one_line(row.get('hit')).strip(', '),
            one_line(row.get('ch')).strip(', '), notes, tags(notes, crush), recovery.group(1) if recovery else '', state,
            goes_into(state, notes), others(row, command, move['input'], stances), {k: v for k, v in extra.items() if v}])
    return {name: sorted(rows.values(), key=lambda r: order(r[0])) for name, rows in sorted(chars.items())}, by_id, whole

# Wavu's own punisher lists: [when, frames on block they punish, your command].
def punishers(pages, by_id, whole):
    found = {}
    for name, text in sorted(pages.items()):
        rows = []
        for when in ('standing', 'crouching', 'backTurnedOpponent', 'groundedOpponent'):
            part = re.search(r'\|\s*' + when + r'\s*=(.*?)(?=\n\s*\|\s*(?:standing|crouching|backTurnedOpponent|groundedOpponent)\s*=|\{\{WhiffPunisherTable|$)', text, re.S)
            for ident, enemy in re.findall(r'moveId\s*=\s*([^|}\n]+?)\s*\|\s*enemy\s*=\s*(-?\d+)', part.group(1) if part else ''):
                ident = html.unescape(ident)
                if ident in by_id and character(ident) == name:
                    rows.append([when, abs(int(enemy)), heat_first(whole(ident)['input'])])
        if rows:
            found[name] = rows
    return found

# A move as it is kept in the pack. A follow-up in a string keeps only what it adds to the move it follows.
NAMES = ['input', 'name', 'level', 'damage', 'startup', 'block', 'hit', 'counter', 'notes', 'tags', 'recovery', 'state', 'into', 'other', 'extra']

def pack_moves(rows):
    commands = collections.Counter(r[0] for r in rows)
    moves = []
    for row in rows:
        move = {k: v for k, v in zip(NAMES, row) if v}
        # A held version the wiki writes like the plain one gets its held mark, so the two stay apart.
        if commands[row[0]] > 1 and str(move.get('name', '')).endswith('(Hold)'):
            move['input'] += '*'
        cuts = [m.start() for m in re.finditer(r'[,~:]', row[0])]
        parent = next((row[0][:c] for c in reversed(cuts) if commands[row[0][:c]] == 1), None)
        if parent:
            move['follows'], move['input'] = parent, row[0][len(parent):]
        moves.append(move)
    return moves

def target():
    return pathlib.Path(__file__).resolve().parent.parent / 'src/js/packs/tekken8'

def write(chars, punish, info, overwrite=False):
    game = {'pack': 1, 'id': 'tekken8', 'characters': [{'name': n, 'moves': pack_moves(r)} for n, r in chars.items()],
            'punishers': punish, 'source': {'name': 'Wavu Wiki', 'site': 'wavu.wiki', **info}}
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
    chars, by_id, whole = build(source['rows'])
    info = {k: source[k] for k in ('fetched', 'patch', 'patched')}
    # Notes and ticks hang on the command, so say which ones a refresh loses.
    if (target() / 'game.js').exists():
        old = packfile.old(target())
        command = lambda s: re.sub(r'\s+', '', s.lower()).replace('>', ',')
        for character_ in old['characters']:
            name = character_['name']
            # A follow-up names the full command it follows, so its own is that plus what it adds.
            full = {move.get('follows', '') + move['input'] for move in character_['moves']}
            now = {command(r[0]) for r in chars.get(name, [])}
            gone = {command(c) for c in full} - now
            if gone:
                print('lost from', name, sorted(gone))
    write(chars, punishers(source.get('punishers', {}), by_id, whole), info, '--overwrite' in sys.argv)
    print(len(chars), 'characters', sum(map(len, chars.values())), 'moves')

if __name__ == '__main__':
    main()
