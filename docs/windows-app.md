# Windows app

`fgc-lab.exe` goes beside its `app/` folder, as the release zip has them. It asks nothing, reads and writes `app/` only, and keeps its own data in `app/.app-data/`. It needs WebView2, which Windows 10 and 11 have.

## Update

**•••**, **Update** gets the app's files as they are on `main` (in `src/`): a change committed there needs no release. The app also looks as it opens and offers an update if there is one; nothing is downloaded until you say. It downloads only the files that changed, checks each against git's hash, and says **Restart to finish**. The menu shows the latest release and the commit, such as `v1.4.0 · 92182bb`.

The exe comes only from releases. When `src-tauri/` on `main` is not what your exe was built from, Update takes the new exe from the latest release. If no release has it yet, `main`'s files wait for one, so the app never gets files written for an exe it doesn't have. GitHub allows 60 checks of this kind an hour without a sign-in; one Update uses a few.

A file you edited or added (notes, moves, matchups, settings) is never written over or deleted: yours stays, and the app names the ones that had changed on GitHub. `app/.app-data` is never touched. If the new version doesn't open within a minute, the one you had comes back.

A clone can't update itself this way: use `git pull`.

## Reset

**•••**, **Reset** replaces the whole `app/` folder, `app/.app-data` and `app/.send` included, with a fresh one: the latest release with `main`'s files over it. It needs a connection. The download is finished and checked first, then swapped in at restart. If the new app doesn't open within a minute, or the swap is cut off before it has, the old one comes back. If `main` needs a program no release has yet, it says so and changes nothing.

## Send to GitHub

**•••**, **Send to GitHub** copies the files you changed or added since your last update into `app/.send/`, then opens that folder and the [upload page](https://github.com/Keeshan/fgc-lab/upload/main). Drag the `src` folder onto the page and commit. The app holds no sign-in: your browser does that.

Tap **Update** first. An upload replaces whole files, so the app warns you when GitHub has newer work. Files you deleted are not deleted there.
