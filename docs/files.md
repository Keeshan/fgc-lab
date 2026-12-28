# Your games as files

Each game that comes with the app is a folder in the repo, `src/js/packs/<game>/`. The app never writes to it: what you change stays in your browser, and **Save** downloads it.

| File | Holds |
|---|---|
| `game.js` | version, name, rules, advice and your settings |
| `characters/<name>.js` | each move once: ID, command, name, number, frame data, what it is beaten by, combo, key and advice |
| `matchups/<you>/vs-<them>.js` | you, opponent, tips, your move notes (answer, punish, follow-ups, group) and practice (ticks, results, sets), and `tried`: your sidestep, jab and punish results |
| `unplaced.js` | imported lines and commands that match no move yet |

Your notes point to a move by its ID and never copy it, so you can change a command or a name and nothing breaks. A frame data refresh keeps the IDs. The files are JSON inside a one-line `.js` wrapper because a page opened from disk can load a script but can't read a `.json` file.

Backups, packs and browser data from before move IDs are converted when they are opened.

`beatenBy` on a move is what beats it for everyone, with hits counted from 1: your duck results and what you set in **Edit**. Sidestep and interrupt marks and results saved before version 1.15.0 named no character, so they are deleted when your data is opened. A frame data refresh keeps it. `"checked": "yes"` says you tried the move, even where nothing beats it.

```json
"beatenBy": { "duck": [{ "hits": [4] }], "sidestep": [{ "side": "left", "hits": [4] }], "interrupt": [{ "frames": 10, "hits": [3] }] }
```

`fields` holds what you added with **+ Add field**, as names and text:

```json
"fields": { "Weakness": "low parry" }
```

Commit and merge a character file and what is in it comes with the app. A release refuses a game file that holds marks, results or answers.
