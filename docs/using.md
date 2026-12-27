# Using FGC Lab

- **Practice:** pick you and your opponent, tick the moves you want to work on, then tap **Practice** to see only those.
- **Moves:** one character's full move list with frame data.

Every matchup lists the opponent's moves on the left, with hit levels and on block (red when you can punish), and your answer on the right: your own note, or your punish pick, or the best punish the frame data gives, with **More** under it: why that move was picked, then your other options, including throws as a gamble. Practice and Moves only show; you change things under **Edit**. Tap your move to see its frames, tap theirs for more, or show **Punishable** ones only. **Show shorter** lists the places they can cut a string short. The screen starts minimal: tap for more, or choose what always shows under ••• then **Settings**, **Look**. Your choices are saved with your data. Ticked moves can be saved as a named set.

## Practice sessions

A session is a set of their moves and your answers to them.

1. On **Practice**, tap **+ New session**. It opens in **Edit**, on the **Sessions** tab, with a name filled in.
2. Tick their moves. The answers for each appear beneath it, the recommended one already chosen. Choose others, or type your own.
3. Tap **Save**.

**Start** shows every move of the session with your answers on one screen. Changing and deleting sessions is in **•••**, **Edit**, **Sessions**.

The answers come from the move data and common fighting-game principles, not from any player or coach. Reach isn't judged, **level** is a rough guide, and **Unverified** marks what the data doesn't say.

## The menu

| Under **•••** | Does |
|---|---|
| **New** | a game pack of your own, empty or copied from another |
| **Open** | a game pack or a saved file, or the folder your games are kept in |
| **Save** | **With my notes** (everything: moves, your play, practice, settings; Open brings it back) or **Without my notes** (moves and rules only, safe to share) |
| **Edit** | the one editor, with **Save** and **Cancel** |
| **Settings** | **Advice** (rules, react frames, reaction guide, practice tip), **Look** (colours, themes, what shows) |
| **Reset** | puts the app back as it came and keeps nothing of yours, after asking (see [Reset](#reset)) |
| **Update** | Windows app only: gets the latest from GitHub (see [Windows app](windows-app.md)) |
| **Send to GitHub** | Windows app only: gathers your changes for you to upload (see [Windows app](windows-app.md)) |
| **Delete** | removes a game pack you made or opened, with Undo and its backup |

## Edit

- **Moves:** one character. Number, name, command, hit level, damage, startup, on block, on hit, counter, combo, key move, any field of your own (**+ Add field**; empty a value to remove it), and under **Hits** what beats each hit: tap a hit, then tap icons on or off, or **Nothing**. Mark a last hit as duckable and ducking it becomes the suggested answer. Add and delete moves, or paste a frame table.
- **Matchup:** you against one opponent. Your answer, follow-ups, group, punish pick, how to beat it, tips, groups, pasted notes and lines it couldn't place. The move's own facts are read only here.
- **Characters** and **Rules:** add, rename and remove characters; set the game's name, button and stance names, hit levels and mechanics.

One move is open at a time. Nothing is kept until **Save**, which can be undone. Saved changes go to the browser, or to the app folder where one is in use.

Tekken 8 and Street Fighter 6 come with the app. Without the app folder their numbers, names and values can be corrected, but their commands and characters can't: make a copy (**Characters**, **Make a copy**, or **New**).

Their rules can be changed (**Rules**); only what differs is kept, in `game.js` with the folder, and **Back to the original rules** removes it. A level's name is how moves are marked, so renaming or removing one leaves their advice reading the old mark, and the tab says so. How a level is blocked sets the "Block" line. Unticking a mechanic stops the ready-made advice that needs it, after asking.

## Checking moves while you practise
In a session or a drill, a move you haven't checked asks **Try it: what beats this move?** Try it in the game's practice mode, tap the ask, tap a hit and pick what beats it, or **Nothing**. It opens the same move editor as **Edit**. **Save** keeps everything you changed, **Cancel** drops it, and nothing else can be used until you pick one. A checked move keeps a **Try something else** link.

## Hit icons

| Icon | Means |
|---|---|
| **D** | duckable. Faded: only Wavu’s note says so |
| **SSL**, **SSR**, **SS** | sidesteppable left, right or either way |
| **I** | interruptible. The number is the slowest move that works: 10 is i10 or faster |

## Reset

**•••**, **Reset** deletes your notes, answers, marks, added fields, sessions, settings and game packs, with no backup. In the Windows app it downloads a fresh copy first (latest release, files from `main`), and files you added go too, sent to GitHub or not. Nothing is deleted unless the download is complete and the new app opens. In a browser it clears only what the browser holds: files on disk are not changed.

## Games and packs

Pick the game at the top; Tekken 8 is picked on first use. Each game keeps its own notes, ticks, edits, settings and backup.

- Opening a saved file of another game switches to it. Where the file's moves differ from yours it asks which to use. A pack with the id of a game you loaded asks before updating it, and before replacing your notes. Opening can be undone.
- Tekken 8 and Street Fighter 6 can't be replaced or deleted, so a pack of one is saved as a copy.
- Games you open or make are kept in the browser's larger database (IndexedDB), your notes in its local storage. Where the database can't be used, the app says so and uses local storage for both.

## Advice

Your own answer always comes first. Under **Settings**, **Advice**, write rules ("when their move is like this, suggest that") and switch any rule off for the game or the matchup. In **Edit**, **Matchup**, you can switch one off for one move.

## Your own content

No guide comes with the app. You add what you know, where it shows:

- **Edit**: star a key move and save the combo that follows it (**Moves**), write how to beat a move and pick your punish against it (**Matchup**). **Key first** puts starred moves at the top.
- A saved combo shows under **Moves**, and after a duck or sidestep that uses that move.
- **Beating your opponent** (under the move list): your tips, their starred moves and your advice move by move.

All of it is saved with your data and is in your backups.

## The Moves list

Every move shows startup, on block, on hit, counter hit and damage in the same columns. Moves are grouped by stance. Tap a column to sort, **Filter** to narrow the list or sort by reach, tracking or total frames, and a move to see everything the wiki records.

After a duck the app names a follow-up. Set your own follow-up per move in **Edit**, **Matchup**. Whether it reaches is for you to test.

## Saving a copy

Changes are kept in the browser. **Save** names the file by matchup and date. In Safari, set **Settings, General, File download location** to **Ask for each download** to choose the folder.
