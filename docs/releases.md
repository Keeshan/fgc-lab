# Releases and installed copies

**Make a release:** run **windows app** by hand from `main` under **Actions** with a version like `v1.3.0` in **release**. Merging builds nothing. It publishes one zip, `fgc-lab.zip` (`fgc-lab.exe` and `app/` at its top, so Windows unzips it into one `fgc-lab` folder), its checksum and `exe-source.txt`. Copies of v1.7.0 or older can’t update to it and need one fresh download. If `src-tauri/` hasn't changed since the last release, its exe is reused and only Linux runs; otherwise Windows builds it.

The zip holds `fgc-lab.exe` and `app/`, which is everything committed under `src/`, notes and settings included, so everyone who downloads it gets them. Releases are checksummed, not signed: whoever can publish one here can run code on a user's PC.

## What installed copies rely on

| Kept | Why |
|---|---|
| The zip and a PC hold the app as `app/`, the repo as `src/` | Installed copies keep their files where they are |
| Game files stay at `js/packs/` | Your matchups, settings and packs are there |
| `app/index.html` on `main` | v1.4.0 reads nothing from a `main` without it, not even the next release |
| The release's tag is a commit of its own, with `src-tauri/RELEASED` | v1.4.0 takes `main`'s `app/` when the tag's `src-tauri/` is the same as `main`'s. This keeps them different, so it takes the whole release |

Never push a release tag by hand: it would point at a commit of `main`.

| Installed | When `main` has `src/` |
|---|---|
| v1.3.x | Takes the latest release, as before |
| v1.4.0, before the next release | Says the changes need a new program and come with the next release. Nothing changes |
| v1.4.0, after it | Takes the whole release. Files you edited or added are kept |
| Later versions | Read `src/` on `main`. A `main` they can't read gives them the latest release |

**Send to GitHub** in v1.4.0 and before uploads into `app/`, which the app no longer reads: tap **Update** first. Move anything sent that way to the same place under `src/`.
