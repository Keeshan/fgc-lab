# Using FGC Lab

The small **i** at the top says what the app is and why it exists.

- **Practice:** pick you and your opponent, tick the moves that hit you, then tap **Start practice**.
- **Moves:** one character's full move list with frame data.

## Practice

**Defence** shows their moves, with a search box. Your ticks are kept for each matchup until you untick them, and **Clear all** removes them, with Undo. **Change moves** takes you back to the list.

**Start practice** shows what they do beside what you answer, with how to do it in plain words. Every move reads the same on every screen: name, command, then hit levels, startup, on block, on hit and damage hit by hit. Messages show over the top of the screen. Tap their move to see all its data. **More**, under the cards, has how to practice, tips, notes and word meanings.

**Change answer** lists the app's answers with why, or lets you write your own. **Use the app's answer** takes you back. Your own answer comes first, then what you found by checking, then the app's answer. The app's answers come from the move data and common fighting-game principles, not from any player or coach. Reach isn't judged, and **Unverified** marks what the data doesn't say.

**Offence** (Tekken 8) lists four of your moves suggested from frame data, and how to attack.

## Alternatives

**Alternatives** on a card opens a list of what could work, inside the card: duck a later high hit, sidestep a move that isn't homing, jab between hits, or punish a move -10 or worse. Set the game's practice mode to repeat their move, try each one and tap what happened: **✓** works, **✗** doesn't, **?** not known. A sidestep has **Left** and **Right**. Where a duck or a sidestep could be on more than one hit, one is picked for you and **On hit** changes it. Each tap is saved at once, and **?** takes it back. A duck counts whoever you play. A sidestep, a jab and a punish are saved for the character you are playing.

A line with nothing from you starts at what the data says, and says so until you test it. Under **Punish**, pick one of the best three, or **Show all** to list every punish that fits, launchers first and then by damage. A punish you mark **✗**, or **Whiffs** because it can't reach, leaves that move's list and the next one is picked. Find it under **Ruled out**, where **Restore** puts it back as not tested. Ones that worked are listed first. Once every line has your own result the button reads **Tested ✓ · Change results**.

## The menu

| Under **•••** | Does |
|---|---|
| **New** | a game pack of your own, empty or copied from another |
| **Open** | a game pack or a file you saved |
| **Save** | **With my notes** (everything: moves, your play, practice, settings; Open brings it back) or **Without my notes** (moves and rules only, safe to share) |
| **Edit** | the one editor, with **Save** and **Cancel** |
| **Settings** | **Advice** (rules, react frames, reaction guide, practice tip), **Look** (colours, themes, what shows) |
| **Reset** | puts the app back as it came and keeps nothing of yours, after asking (see [Reset](#reset)) |
| **Delete** | removes a game pack you made or opened, with Undo and its backup |

## Edit

- **Moves:** one character. Number, name, command, hit level, damage, startup, on block, on hit, counter, combo, key move, any field of your own (**+ Add field**; empty a value to remove it), and under **Hits** what beats each hit: tap a hit, then tap icons on or off, or **Nothing**. Mark a last hit as duckable and ducking it becomes the suggested answer. Add and delete moves, or paste a frame table.
- **Matchup:** you against one opponent. Your answer, follow-ups, group, punish pick, how to beat it, tips, groups, pasted notes and lines it couldn't place. The move's own facts are read only here.
- **Characters** and **Rules:** add, rename and remove characters; set the game's name, button and stance names, hit levels and mechanics.

One move is open at a time. Nothing is kept until **Save**, which can be undone. Saved changes go to the browser.

Tekken 8 and Street Fighter 6 come with the app. Their numbers, names and values can be corrected, but their commands and characters can't: make a copy (**Characters**, **Make a copy**, or **New**).

Their rules can be changed (**Rules**); only what differs is kept, and **Back to the original rules** removes it. A level's name is how moves are marked, so renaming or removing one leaves their advice reading the old mark, and the tab says so. How a level is blocked sets the "Block" line. Unticking a mechanic stops the ready-made advice that needs it, after asking.

## Hit icons

| Icon | Means |
|---|---|
| **D** | duckable |
| **SSL**, **SSR**, **SS** | sidesteppable left, right or either way |
| **I** | interruptible. The number is the slowest move that works: 10 is i10 or faster |

Outside **Edit** the sidestep icons are **L**, **R** and **B** (either way). An icon with a dot rests on Wavu's word: you haven't tested it yet. Hit levels show as the game's letters (h, m, l, t, sm, sp). Tap or hover an icon to see what it means.

## Reset

**•••**, **Reset** deletes your notes, answers, marks, added fields, settings and game packs from this browser, with no backup. Files you saved are not changed.

## Games and packs

Pick the game at the top; Tekken 8 is picked on first use. Each game keeps its own notes, edits, settings and backup.

- Opening a saved file of another game switches to it. Where the file's moves differ from yours it asks which to use. A pack with the id of a game you loaded asks before updating it, and before replacing your notes. Opening can be undone.
- Tekken 8 and Street Fighter 6 can't be replaced or deleted, so a pack of one is saved as a copy.
- Games you open or make are kept in the browser's larger database (IndexedDB), your notes in its local storage. Where the database can't be used, the app says so and uses local storage for both.

## Advice

Your own answer always comes first. Under **Settings**, **Advice**, write rules ("when their move is like this, suggest that") and switch any rule off for the game or the matchup. In **Edit**, **Matchup**, you can switch one off for one move.

## Your own content

No guide comes with the app. You add what you know, where it shows:

- **Edit**: star a key move and save the combo that follows it (**Moves**), write how to beat a move and pick your punish against it (**Matchup**).
- A saved combo shows under **Moves**, and after a duck or sidestep that uses that move.
- **Beating your opponent** (under **More** in Practice): your tips, their starred moves and your advice move by move.

All of it is saved with your data and is in your backups.

## The Moves list

Every move shows its hit levels, startup, on block, on hit and damage in small text under its name. Moves are grouped by stance. **Filter** narrows the list or sorts it, and tapping a move shows everything the wiki records, counter hit included.

After a duck the app names a follow-up. Set your own follow-up per move in **Edit**, **Matchup**. Whether it reaches is for you to test.

## Loading

The app fetches only the characters on screen and those your notes name. Picking another one shows **Loading** for a moment and keeps the screen until it arrives. **Try again** appears if the connection drops. If a new version came out while the app was open, it asks you to reload.

**Save** with your notes works offline. Save without your notes, **Open**, **Edit** and copying a game first fetch the rest of that game.

## Saving a copy

Changes are kept in the browser, which can delete them. **Save** names the file by matchup and date. In Safari, set **Settings, General, File download location** to **Ask for each download** to choose the folder.

**Your turn.** Where the answer is only to block and their move leaves you ahead, the card suggests what to try: a quick safe mid, or further ahead your hardest safe mid and a low, plus your throw. It is worked out from frame data and is not guaranteed.

**Glossary.** Words with a dotted underline open their meaning beside them. The whole list is under ••• then Glossary.
