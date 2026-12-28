# Builds one self-contained page, for trying the app on a phone.
# usage: python3 scripts/bundle.py <output file>
import json, pathlib, re, sys
root = pathlib.Path(__file__).resolve().parent.parent / 'src'
page = (root / 'index.html').read_text()
page = re.sub(r'<meta http-equiv="Content-Security-Policy"[^>]*>\n', '', page)
page = page.replace('<link rel="stylesheet" href="css/app.css">', '<style>\n' + (root / 'css/app.css').read_text() + '</style>')
# The one page holds every game file, after the list of them, so nothing is ever fetched.
names = json.loads(re.search(r'PackFiles\.load\((\[[\s\S]*?\])\);', (root / 'js/packs/files.js').read_text()).group(1))
page = page.replace('<script src="js/packs/files.js"></script>', '<script src="js/packs/files.js"></script>' + ''.join(f'<script src="js/packs/{n}"></script>' for n in names))
page = re.sub(r'<script src="(js/[^"]+)"></script>', lambda m: '<script>\n' + (root / m.group(1)).read_text() + '</script>', page)
# A hosted Claude page can't download by itself: Save goes through its downloads feature.
save = """<script>
const downloads = window.claude && window.claude.use ? window.claude.use('downloads') : null;
if (downloads) window.saveFile = async (filename, data) => {
  const d = await downloads;
  if (!d) throw new Error('unavailable');
  await d.save({ filename, data });
};
</script>
"""
page = page.replace('<script>', save + '<script>', 1)
name = re.search(r"const APP = \{ name: '([^']+)'", (root / 'js/core/model.js').read_text()).group(1)
page = re.sub(r'<title>[^<]*</title>', f'<title>{name}</title>', page)
page = page.replace('</title>\n', f'</title>\n<meta name="claude:search" content="{name}: matchup practice for fighting games, with Tekken 8 and Street Fighter 6 data. Unofficial fan tool, not affiliated with Bandai Namco or Capcom. Practice a matchup, search every character’s frame data and keep your own responses. Dark layout.">\n')
pathlib.Path(sys.argv[1]).write_text(page)
