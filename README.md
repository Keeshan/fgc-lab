# FGC Lab

> [!IMPORTANT]
> **Proof of concept.** This app is being built to try out **arki**, a Claude Code plugin I am working on.
> It is a personal project: not accepting contributions until the proof of concept is done.

Matchup practice for fighting games. It comes with Tekken 8 and Street Fighter 6: frame data, movelists and matchups.

Unofficial fan tool, not affiliated with Bandai Namco or Capcom.

## Get it

**Windows:** download the zip from the [latest release](https://github.com/Keeshan/fgc-lab/releases/latest), unzip it anywhere and run `fgc-lab.exe`. It isn't signed, so Windows may warn the first time: **More info**, **Run anyway**. Later versions: **•••**, **Update**. No account is needed.

**Anywhere else:** download the source, open `app/index.html` in a browser. It runs offline, with no server.

## Use it

- **Practice:** pick you and your opponent, tick the moves you want to work on, then tap **Practice** to see only those.
- **Moves:** one character's full move list with frame data.

Every matchup lists the opponent's moves on the left, with hit levels and on block (red when you can punish), and your answer on the right: your own note, or your punish pick, or the best punish the frame data gives, with **More** under it: why that move was picked, then your other options, including throws as a gamble. Practice and Moves only show; you change things under **Edit**. Tap your move to see its frames, tap theirs for more, or show **Punishable** ones only. **Show shorter** lists the places they can cut a string short. The screen starts minimal: tap for more, or choose what always shows under ••• then **Settings**, **Look**. Your choices are saved with your data. Ticked moves can be saved as a named set.

## The menu

| Under **•••** | Does |
|---|---|
| **New** | a game pack of your own, empty or copied from another |
| **Open** | a game pack or a saved file, or the folder your games are kept in |
| **Save** | **With my notes** (everything: moves, your play, practice, settings; Open brings it back) or **Without my notes** (moves and rules only, safe to share) |
| **Edit** | the one editor, with **Done** and **Cancel** |
| **Settings** | **Advice** (rules, react frames, reaction guide, practice tip), **Look** (colours, themes, what shows), **Reset to original** |
| **Update** | Windows app only: gets the latest from GitHub (below) |
| **Send to GitHub** | Windows app only: gathers your changes for you to upload (below) |
| **Delete** | removes a game pack you made or opened, with Undo and its backup |

## Edit

- **Moves:** one character. Number, name, command, hit level, damage, startup, on block, on hit, counter, combo, key move, and under **Marks and notes** the sidestep and interrupt marks and your notes. Add and delete moves, or paste a frame table.
- **Matchup:** you against one opponent. Your answer, follow-ups, group, punish pick, how to beat it, tips, groups, pasted notes and lines it couldn't place. The move's own facts are read only here.
- **Characters** and **Rules:** add, rename and remove characters; set the game's name, button and stance names, hit levels and mechanics.

One move is open at a time. Nothing is kept until **Done**, which can be undone. Saved changes go to the browser, or to the app folder where one is in use.

Tekken 8 and Street Fighter 6 come with the app. Without the app folder their numbers, names and values can be corrected, but their commands and characters can't: make a copy (**Characters**, **Make a copy**, or **New**).

Their rules can be changed (**Rules**); only what differs is kept, in `game.js` with the folder, and **Back to the original rules** removes it. A level's name is how moves are marked, so renaming or removing one leaves their advice reading the old mark, and the tab says so. How a level is blocked sets the "Block" line. Unticking a mechanic stops the ready-made advice that needs it, after asking.

## Games and packs

Pick the game at the top; Tekken 8 is picked on first use. Each game keeps its own notes, ticks, edits, settings and backup.

- Opening a saved file of another game switches to it. Where the file's moves differ from yours it asks which to use. A pack with the id of a game you loaded asks before updating it, and before replacing your notes. Opening can be undone.
- Tekken 8 and Street Fighter 6 can't be replaced or deleted, so a pack of one is saved as a copy.
- Games you open or make are kept in the browser's larger database (IndexedDB), your notes in its local storage. Where the database can't be used, the app says so and uses local storage for both.

## Advice

Your own answer always comes first. Under **Settings**, **Advice**, write rules ("when their move is like this, suggest that") and switch any rule off for the game or the matchup. In **Edit**, **Matchup**, you can switch one off for one move.

## Your games are files

Everything besides the Windows exe is in `app/`. Each game is a folder, `app/js/packs/<game>/`:

| File | Holds |
|---|---|
| `game.js` | version, name, rules, advice and your settings |
| `characters/<name>.js` | each move once: ID, command, name, number, frame data, your marks, combo, key and advice |
| `matchups/<you>/vs-<them>.js` | you, opponent, tips, your move notes (answer, punish, follow-ups, group) and practice (ticks, results, sets) |
| `unplaced.js` | imported lines and commands that match no move yet |

Your notes point to a move by its ID and never copy it, so you can change a command or a name and nothing breaks. A frame data refresh keeps the IDs. The files are JSON inside a one-line `.js` wrapper because a page opened from disk can load a script but can't read a `.json` file.

Files, backups, packs and browser data from before move IDs are converted when they are opened.

A file exists only when it has something in it. Notes committed to this repo are public. Commit and push with git:

```bash
git add app
git commit -m "My changes"
git push
```

`js/packs/files.js` lists the files a browser loads; the app keeps it up to date. Notes an earlier version kept in the browser or in `notes/` are carried into these files once, and the originals are left.

## Windows app

`fgc-lab.exe` goes beside `app/`. It asks nothing, reads and writes `app/` only, and keeps its own data in `app/.app-data/`. It needs WebView2, which Windows 10 and 11 have. In a clone, `git pull` updates the app and data, and a new exe is needed only when `src-tauri/` changes.

### Update

**•••**, **Update** gets the app's files as they are on `main`: a change committed there needs no release. Nothing goes online until you tap it. It downloads only the files that changed, checks each against git's hash, and says **Restart to finish**. The menu shows the latest release and the commit, such as `v1.4.0 · 92182bb`.

The exe comes only from releases. When `src-tauri/` on `main` is not what your exe was built from, Update takes the new exe from the latest release. If no release has it yet, `main`'s files wait for one, so the app never gets files written for an exe it doesn't have. GitHub allows 60 checks of this kind an hour without a sign-in; one Update uses a few.

A file you edited or added (notes, moves, matchups, settings) is never written over or deleted: yours stays, and the app names the ones that had changed on GitHub. `app/.app-data` is never touched. If the new version doesn't open within a minute, the one you had comes back.

A clone can't update itself this way: use `git pull`.

### Send to GitHub

**•••**, **Send to GitHub** copies the files you changed or added since your last update into `app/.send/`, then opens that folder and the [upload page](https://github.com/Keeshan/fgc-lab/upload/main). Drag the `app` folder onto the page and commit. The app holds no sign-in: your browser does that.

Tap **Update** first. An upload replaces whole files, so the app warns you when GitHub has newer work. Files you deleted are not deleted there.

## Work on files (Chrome or Edge)

1. Clone this repo and open `app/index.html` from the folder.
2. Click **Choose the app folder** (also under **•••**, **Open**), pick the repo or its `app` folder, and allow editing.
3. Edit and practise. Each change is written at once, and the top of the screen lists the files changed.

After restarting the browser you may see **Reconnect**: click it and allow. Until then you can practise, but nothing can be changed. If a file was changed outside the app, it asks before writing over it. **Reset to original** is off here: go back with git.

Writing files has been tried in Chromium on Linux only. Firefox and Safari can't do it: use **Save**.

## Street Fighter 6

The advice is **unconfirmed**: no one who plays it has checked it. It offers a punish when their move is minus, and under **More** options for Drive Impact, jumps, Drive Rush, strings and knockdowns, each only where the move's data supports it. Distance isn't judged, so a punish may not reach.

Moves come from [SuperCombo Wiki](https://wiki.supercombo.gg), shared under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). We removed markup and reshaped values; the files in `app/js/packs/sf6/` are shared under the same licence. Game content belongs to Capcom. No images or videos are copied. To refresh, run `python3 tools/sf6.py`. A character you changed is left as it is and named; `--overwrite` replaces it.

## Your own content

No guide comes with the app. You add what you know, where it shows:

- **Edit**: star a key move and save the combo that follows it (**Moves**), write how to beat a move and pick your punish against it (**Matchup**). **Key first** puts starred moves at the top.
- A saved combo shows under **Moves**, and after a duck or sidestep that uses that move.
- **Beating your opponent** (under the move list): your tips, their starred moves and your advice move by move.

All of it is saved with your data and is in your backups.

## Tekken 8 frame data

Moves, frame values and punisher lists come from [Wavu Wiki](https://wavu.wiki), whose content other than game material is CC0. Game content belongs to Bandai Namco. No images or videos are copied. Every text field Wavu has for a move shows when you open it; Moves can search, filter and sort by them.

Wavu gives no game version for its moves, so the app shows the date they were read and the newest patch the wiki listed then. To refresh, run `python3 tools/frames.py` (needs internet). It prints any command the new data no longer has. A character you changed is left as it is and named; `--overwrite` replaces it.

Changes are kept in the browser. **Save** names the file by matchup and date. In Safari, set **Settings, General, File download location** to **Ask for each download** to choose the folder.

## Maintaining it

```bash
git clone https://github.com/Keeshan/fgc-lab.git
```

**Make a release:** run **windows app** by hand from `main` under **Actions** with a version like `v1.3.0` in **release**, or push a `v*` tag. Merging builds nothing. It publishes the zip and its checksum. If `src-tauri/` hasn't changed since the last release, its exe is reused and only Linux runs; otherwise Windows builds it.

The zip holds everything committed under `app/`, notes and settings included, so everyone who downloads it gets them. Releases are checksummed, not signed: whoever can publish one here can run code on a user's PC.

To run `local/` (a Docker-based local AWS stack), see [local/README.md](local/README.md).

## Test

Needed only for tests: Node 22 and `npm install`.

```bash
npm test
```

## The Moves list

Every move shows startup, on block, on hit, counter hit and damage in the same columns. Moves are grouped by stance. Tap a column to sort, **Filter** to narrow the list or sort by reach, tracking or total frames, and a move to see everything the wiki records.

After a duck the app names a follow-up. Set your own follow-up per move in **Edit**, **Matchup**. Whether it reaches is for you to test.
