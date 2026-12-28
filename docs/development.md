# Development

Plain JavaScript, HTML and CSS. No build step: open `src/index.html`.

## Layout

| Folder | Holds |
|---|---|
| `src/index.html`, `src/css/` | the page |
| `src/js/core/` | your data: model, files, storage, packs |
| `src/js/advice/common/` | what every game’s advice shares |
| `src/js/advice/tekken8/`, `src/js/advice/sf6/` | each game’s own rules; neither reads the other’s |
| `src/js/screens/` | what you see |
| `src/js/ui/` | small pieces the screens are made of |
| `src/js/packs/` | the games |
| `src/sw.js` | removes the offline copy earlier versions kept |
| `scripts/` | the web page build, data imports, a one-page build |
| `tests/` | `unit/`, `browser/`, `fixtures/` |

`js/packs/files.js` lists every game file, whose moves each character file holds, and which character files hold entries of yours. `scripts/packfile.py` writes it, and a test fails if it is out of date. The browser fetches a file when it is first needed.

The scripts are classic ones, so the page works from disk. Those in `screens/` share one scope and load in the order `index.html` names them, `boot.js` last. A new one needs a name added to the check at the top of `boot.js`, so that a missing file stops the start.

## Test

Needed only for tests: Node 22 and `npm install`.

```bash
npm test
```

The tests run on a copy without the matchup files committed to `src/`, which are someone's own notes.

## Load time

```bash
node scripts/loadtime.js https://keeshan.github.io/fgc-lab/ [saved-data.json]
```

Three runs with an empty cache at 150 ms latency, 1.6 Mbit/s and a processor slowed 4 times.
