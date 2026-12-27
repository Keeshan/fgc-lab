# Your games as files

Each game is a folder: `js/packs/<game>/` inside the app's folder, which is `app/` beside the Windows exe and `src/` in the repo.

| File | Holds |
|---|---|
| `game.js` | version, name, rules, advice and your settings |
| `characters/<name>.js` | each move once: ID, command, name, number, frame data, what it is beaten by, combo, key and advice |
| `matchups/<you>/vs-<them>.js` | you, opponent, tips, your move notes (answer, punish, follow-ups, group) and practice (ticks, results, sets), and `tried`: your sidestep, jab and punish results |
| `unplaced.js` | imported lines and commands that match no move yet |

Your notes point to a move by its ID and never copy it, so you can change a command or a name and nothing breaks. A frame data refresh keeps the IDs. The files are JSON inside a one-line `.js` wrapper because a page opened from disk can load a script but can't read a `.json` file.

Files, backups, packs and browser data from before move IDs are converted when they are opened.

`beatenBy` on a move is what beats it for everyone, with hits counted from 1: your duck results and what you set in **Edit**. Sidestep and interrupt marks and results saved before version 1.15.0 named no character, so they are deleted when your data is opened. A frame data refresh keeps it. `"checked": "yes"` says you tried the move, even where nothing beats it.

```json
"beatenBy": { "duck": [{ "hits": [4] }], "sidestep": [{ "side": "left", "hits": [4] }], "interrupt": [{ "frames": 10, "hits": [3] }] }
```

`fields` holds what you added with **+ Add field**, as names and text:

```json
"fields": { "Weakness": "low parry" }
```

Commit and merge a character file and your marks and fields come with the app.

A file exists only when it has something in it. Notes committed to this repo are public. Commit and push with git:

```bash
git add src
git commit -m "My changes"
git push
```

`js/packs/files.js` lists the files a browser loads; the app keeps it up to date. Notes an earlier version kept in the browser or in `notes/` are carried into these files once, and the originals are left.

## Work on files (Chrome or Edge)

1. Clone this repo and open `src/index.html`.
2. Click **Choose the app folder** (also under **•••**, **Open**), pick the repo or its `src` folder, and allow editing.
3. Edit and practise. Each change is written at once, and the top of the screen says whether it was.

After restarting the browser you may see **Reconnect**: click it and allow. Until then you can practise, but nothing can be changed. If a file was changed outside the app, it asks before writing over it. **•••**, **Reset** forgets the folder and leaves its files alone: to undo file changes, use git.

Writing files has been tried in Chromium on Linux only. Firefox and Safari can't do it: use **Save**.
