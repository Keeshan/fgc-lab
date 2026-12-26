//! Swapping in a downloaded release: what is replaced, what is yours and kept, and the way back.
//! Std only, so it can be tested on its own: rustc --test src-tauri/src/update.rs

use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::io::{self, Write};
use std::path::{Path, PathBuf};

/// The folder for an update, inside the app folder so that nothing is kept outside it (R143).
pub const WORK: &str = ".update";
/// Where the files to send to GitHub are gathered, inside the app folder too (R143).
pub const SEND: &str = ".send";
const LIST: &str = "js/packs/files.js";
const END: &str = "\n});\n";
const SETTINGS: &str = ",\n\"settings\":";

/// A SHA-256 in hex, handed in so that this file needs nothing outside std.
pub type Hash = fn(&[u8]) -> String;

/// What a release holds: app/manifest.json.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Manifest {
    pub version: String,
    /// Which source the exe was built from. A new exe only when this differs.
    pub exe: String,
    /// The hash of each file of app/, with Unix line ends.
    pub files: BTreeMap<String, String>,
    /// For each game.js shipped with settings in it: the hash of the file without them.
    pub bare: BTreeMap<String, String>,
}

/// "v1.2.3" as numbers, or None.
pub fn version(tag: &str) -> Option<(u32, u32, u32)> {
    let mut parts = tag.strip_prefix('v')?.split('.').map(|p| {
        p.chars().all(|c| c.is_ascii_digit()).then(|| p.parse::<u32>().ok()).flatten()
    });
    let found = (parts.next()??, parts.next()??, parts.next()??);
    parts.next().is_none().then_some(found)
}

/// A path an update may touch: inside app/, and never the web view's storage or the update's own folder.
pub fn safe(path: &str) -> bool {
    !path.is_empty()
        && path.split('/').all(|part| {
            !part.is_empty()
                && !part.ends_with('.')
                && !part.ends_with(' ')
                && !part.contains(['\\', ':', '\0', '<', '>', '"', '|', '?', '*'])
        })
        && ![".app-data", WORK, SEND].iter().any(|own| path.split('/').next().is_some_and(|p| p.eq_ignore_ascii_case(own)))
}

fn unix(bytes: &[u8]) -> Vec<u8> {
    let mut out = Vec::with_capacity(bytes.len());
    for (i, b) in bytes.iter().enumerate() {
        if !(*b == b'\r' && bytes.get(i + 1) == Some(&b'\n')) {
            out.push(*b);
        }
    }
    out
}

pub fn hash_of(bytes: &[u8], hash: Hash) -> String {
    hash(&unix(bytes))
}

/// A game.js as (the file without your settings, the settings). None when it holds none.
fn settings(text: &str) -> Option<(String, &str)> {
    let body = text.strip_suffix(END)?;
    let at = body.rfind(SETTINGS)?;
    Some((format!("{}{END}", &body[..at]), &body[at..]))
}

fn game(path: &str) -> Option<&str> {
    path.strip_suffix("/game.js").filter(|p| p.starts_with("js/packs/"))
}

/// What to do with one file the new release has.
#[derive(Debug, PartialEq)]
enum Act {
    Nothing,
    Write(Vec<u8>),
    /// Yours, and the release changed it too.
    Keep,
}

fn decide(path: &str, local: Option<&[u8]>, old: &Manifest, now: &str, new: &[u8], hash: Hash) -> Act {
    let was = old.files.get(path);
    let Some(local) = local else {
        // A game's file that was shipped and has gone was taken away by you, or by the app for you.
        return match was {
            Some(was) if path.starts_with("js/packs/") && path != LIST => if was == now { Act::Nothing } else { Act::Keep },
            _ => Act::Write(new.to_vec()),
        };
    };
    let held = hash_of(local, hash);
    if held == now {
        return Act::Nothing;
    }
    if Some(&held) == was {
        return Act::Write(new.to_vec());
    }
    // Only the settings differ from what was shipped: the release's game.js with your settings in it.
    if game(path).is_some() {
        if let (Ok(mine), Ok(theirs)) = (String::from_utf8(unix(local)), String::from_utf8(unix(new))) {
            if let Some((bare, kept)) = settings(&mine) {
                if Some(&hash(bare.as_bytes())) == old.bare.get(path).or(was) {
                    let without = settings(&theirs).map_or_else(|| theirs.clone(), |(bare, _)| bare);
                    if let Some(head) = without.strip_suffix(END) {
                        let out = format!("{head}{kept}{END}").into_bytes();
                        return if out == unix(local) { Act::Nothing } else { Act::Write(out) };
                    }
                }
            }
        }
    }
    if was.map(String::as_str) == Some(now) {
        Act::Nothing
    } else {
        Act::Keep
    }
}

fn listed(text: &str) -> BTreeSet<String> {
    let inside = text.split_once('[').and_then(|(_, rest)| rest.rsplit_once(']')).map_or("", |(inside, _)| inside);
    inside.split(',').filter_map(|s| s.trim().strip_prefix('"')?.strip_suffix('"')).map(String::from).collect()
}

struct Journal<'a> {
    app: &'a Path,
    file: fs::File,
}

impl Journal<'_> {
    fn note(&mut self, kind: char, path: &str) -> io::Result<()> {
        writeln!(self.file, "{kind}\t{path}")?;
        self.file.sync_data()
    }
    /// Keeps what is there, then says what is about to change. In that order: a note without its copy
    /// could not be undone.
    fn before(&mut self, path: &str) -> io::Result<PathBuf> {
        let target = self.app.join(path);
        if target.is_file() {
            put(&self.app.join(WORK).join("backup").join(path), &fs::read(&target)?)?;
            self.note('R', path)?;
        } else if target.exists() {
            return Err(io::Error::new(io::ErrorKind::AlreadyExists, format!("{path} is not a file")));
        } else {
            self.note('A', path)?;
        }
        Ok(target)
    }
}

/// Written beside the file and then moved over it.
fn put(path: &Path, bytes: &[u8]) -> io::Result<()> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let mut temp = path.as_os_str().to_owned();
    temp.push(".writing");
    let _ = fs::remove_file(&temp);
    fs::OpenOptions::new().write(true).create_new(true).open(&temp)?.write_all(bytes)?;
    fs::rename(&temp, path)
}

fn gone(result: io::Result<()>) -> io::Result<()> {
    match result {
        Err(e) if e.kind() != io::ErrorKind::NotFound => Err(e),
        _ => Ok(()),
    }
}

/// The name the running exe is moved to while its place is taken.
fn set_aside(exe: &Path) -> PathBuf {
    let stem = exe.file_stem().unwrap_or_default().to_string_lossy();
    exe.with_file_name(format!("{stem}.old-{}.exe", std::process::id()))
}

/// Removes exes set aside by earlier updates. One still running stays for next time.
pub fn tidy(exe: &Path) {
    let stem = format!("{}.old-", exe.file_stem().unwrap_or_default().to_string_lossy());
    let Some(found) = exe.parent().and_then(|p| fs::read_dir(p).ok()) else { return };
    for entry in found.flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        if name.starts_with(&stem) && name.ends_with(".exe") {
            let _ = fs::remove_file(entry.path());
        }
    }
}

/// Puts the downloaded release in place. `old` is what was installed, `new` what is staged in
/// app/.update/new. Returns the files of yours that were kept although the release changed them.
/// On an error the caller calls `rollback`.
pub fn apply(app: &Path, exe: &Path, old: &Manifest, new: &Manifest, hash: Hash) -> io::Result<Vec<String>> {
    let bad = |said: &str| io::Error::new(io::ErrorKind::InvalidData, said.to_string());
    let staged = app.join(WORK).join("new");
    // Everything is checked before anything is touched.
    let mut fresh = BTreeMap::new();
    for (path, sum) in &new.files {
        if !safe(path) {
            return Err(bad("a path outside the app"));
        }
        let bytes = fs::read(staged.join("app").join(path))?;
        if &hash_of(&bytes, hash) != sum {
            return Err(bad("a downloaded file is damaged"));
        }
        fresh.insert(path.as_str(), bytes);
    }
    let manifest = fs::read(staged.join("app").join("manifest.json"))?;
    let new_exe = staged.join("fgc-lab.exe");
    if old.exe != new.exe && !new_exe.is_file() {
        return Err(bad("the new program is missing"));
    }

    fs::create_dir_all(app.join(WORK))?;
    let file = fs::OpenOptions::new().create(true).append(true).open(app.join(WORK).join("journal"))?;
    let mut journal = Journal { app, file };
    let mut kept = Vec::new();
    for (path, bytes) in &fresh {
        if *path == LIST {
            continue;
        }
        let local = fs::read(app.join(path)).ok();
        match decide(path, local.as_deref(), old, &new.files[*path], bytes, hash) {
            Act::Nothing => {}
            Act::Write(out) => put(&journal.before(path)?, &out)?,
            Act::Keep => kept.push(path.to_string()),
        }
    }
    for (path, sum) in &old.files {
        if new.files.contains_key(path) || !safe(path) || path == LIST {
            continue;
        }
        let Ok(local) = fs::read(app.join(path)) else { continue };
        // A game's files are never taken away: a release may stop shipping what is yours, and unchanged is
        // not the same as unwanted.
        if &hash_of(&local, hash) == sum && !path.starts_with("js/packs/") {
            gone(fs::remove_file(journal.before(path)?))?;
        } else {
            kept.push(path.to_string());
        }
    }
    // The list of game files: the release's, and every file of yours that is still there.
    if let Some(bytes) = fresh.get(LIST) {
        let mut names = listed(&String::from_utf8_lossy(bytes));
        let mine = fs::read(app.join(LIST)).map(|b| listed(&String::from_utf8_lossy(&b))).unwrap_or_default();
        names.extend(mine);
        names.retain(|n| safe(n) && app.join("js/packs").join(n).is_file());
        let lines: Vec<String> = names.iter().map(|n| format!("\"{n}\"")).collect();
        let out = format!("PackFiles.load([\n{}\n]);\n", lines.join(",\n")).into_bytes();
        if fs::read(app.join(LIST)).map(|b| unix(&b)).ok().as_ref() != Some(&out) {
            put(&journal.before(LIST)?, &out)?;
        }
    }
    put(&journal.before("manifest.json")?, &manifest)?;
    if old.exe != new.exe {
        let name = exe.file_name().ok_or_else(|| bad("no program name"))?.to_string_lossy();
        let aside = set_aside(exe);
        journal.note('X', &format!("{name}\t{}", aside.file_name().unwrap_or_default().to_string_lossy()))?;
        fs::rename(exe, &aside)?;
        fs::copy(&new_exe, exe)?;
    }
    kept.sort();
    Ok(kept)
}

/// Copies every file of the app that you changed or added since `installed` into app/.send/app/, as laid out in the
/// repository, and returns their paths in app/. Files you deleted are not carried.
pub fn gather(app: &Path, installed: &Manifest, hash: Hash) -> io::Result<Vec<String>> {
    fn walk(dir: &Path, at: &str, found: &mut Vec<String>) -> io::Result<()> {
        for entry in fs::read_dir(dir)? {
            let entry = entry?;
            let Ok(name) = entry.file_name().into_string() else { continue };
            // Hidden files, and what Windows or an unfinished write leaves about, are never yours to send.
            if name.starts_with('.') || name.ends_with(".writing") || ["thumbs.db", "desktop.ini"].contains(&name.to_lowercase().as_str()) {
                continue;
            }
            let path = format!("{at}{name}");
            // A link is not followed: it could lead out of the app.
            let kind = entry.file_type()?;
            if kind.is_dir() {
                walk(&entry.path(), &format!("{path}/"), found)?;
            } else if kind.is_file() && path != "manifest.json" && safe(&path) {
                found.push(path);
            }
        }
        Ok(())
    }
    let out = app.join(SEND);
    gone(fs::remove_dir_all(&out))?;
    let mut found = Vec::new();
    walk(app, "", &mut found)?;
    found.sort();
    let mut changed = Vec::new();
    for path in found {
        let bytes = fs::read(app.join(&path))?;
        if installed.files.get(&path) != Some(&hash_of(&bytes, hash)) {
            put(&out.join("app").join(&path), &bytes)?;
            changed.push(path);
        }
    }
    Ok(changed)
}

/// Whether an update was started and not yet finished.
pub fn pending(app: &Path) -> bool {
    app.join(WORK).join("journal").is_file()
}

/// Puts everything back as it was before `apply`, and drops the download.
pub fn rollback(app: &Path, exe: &Path) -> io::Result<()> {
    let work = app.join(WORK);
    let journal = fs::read_to_string(work.join("journal")).unwrap_or_default();
    for line in journal.lines().rev() {
        let mut parts = line.split('\t');
        match (parts.next(), parts.next(), parts.next()) {
            (Some("R"), Some(path), _) if safe(path) => put(&app.join(path), &fs::read(work.join("backup").join(path))?)?,
            (Some("A"), Some(path), _) if safe(path) => gone(fs::remove_file(app.join(path)))?,
            (Some("X"), Some(name), Some(aside)) if safe(name) && safe(aside) => {
                let aside = exe.with_file_name(aside);
                if aside.is_file() {
                    let target = exe.with_file_name(name);
                    gone(fs::remove_file(&target))?;
                    fs::rename(aside, target)?;
                }
            }
            _ => {}
        }
    }
    finish(app)
}

/// The update is in: what was kept for the way back goes.
pub fn finish(app: &Path) -> io::Result<()> {
    let work = app.join(WORK);
    // The journal goes first: without it nothing is ever rolled back from a part-cleared backup.
    for file in ["journal", "go", "ready"] {
        gone(fs::remove_file(work.join(file)))?;
    }
    for folder in ["backup", "new"] {
        gone(fs::remove_dir_all(work.join(folder)))?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    // Not SHA-256, but any hash shows the rules.
    fn sum(bytes: &[u8]) -> String {
        let h = bytes.iter().fold(0xcbf29ce484222325u64, |h, b| (h ^ u64::from(*b)).wrapping_mul(0x100000001b3));
        format!("{h:016x}")
    }
    fn folder(name: &str) -> PathBuf {
        let base = std::env::temp_dir().join(format!("fgc-up-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        fs::create_dir_all(base.join("app")).unwrap();
        base
    }
    fn manifest(version: &str, exe: &str, files: &[(&str, &str)]) -> Manifest {
        Manifest { version: version.into(), exe: exe.into(), files: files.iter().map(|(p, t)| (p.to_string(), sum(t.as_bytes()))).collect(), bare: BTreeMap::new() }
    }
    fn write(path: PathBuf, text: &str) {
        put(&path, text.as_bytes()).unwrap();
    }
    fn read(path: PathBuf) -> String {
        fs::read_to_string(path).unwrap_or_else(|_| "gone".into())
    }

    const GAME: &str = "PackFiles.add(\"t/game.js\",\n{\n\"order\":[]\n});\n";
    const MINE: &str = "PackFiles.add(\"t/game.js\",\n{\n\"order\":[],\n\"settings\":{\n\"me\":\"Jin\"\n}\n});\n";
    const NEWER: &str = "PackFiles.add(\"t/game.js\",\n{\n\"order\":[\"A\"]\n});\n";
    const MERGED: &str = "PackFiles.add(\"t/game.js\",\n{\n\"order\":[\"A\"],\n\"settings\":{\n\"me\":\"Jin\"\n}\n});\n";

    fn setup(name: &str) -> (PathBuf, PathBuf, PathBuf, Manifest, Manifest) {
        let base = folder(name);
        let (app, exe) = (base.join("app"), base.join("fgc-lab.exe"));
        write(exe.clone(), "old exe");
        let old = [("index.html", "one"), ("css/app.css", "css"), ("js/gone.js", "g"), ("js/packs/t/game.js", GAME),
            ("js/packs/t/characters/a.js", "a"), ("js/packs/t/characters/b.js", "b"),
            ("js/packs/files.js", "PackFiles.load([\n\"t/characters/a.js\",\n\"t/characters/b.js\",\n\"t/game.js\"\n]);\n")];
        for (path, text) in old {
            write(app.join(path), text);
        }
        // What you did: settings, an edited character, notes of your own, and a file list that names them.
        write(app.join("js/packs/t/game.js"), MINE);
        write(app.join("js/packs/t/characters/a.js"), "my combo");
        write(app.join("js/packs/t/matchups/x/vs-a.js"), "my notes");
        write(app.join(".app-data/profile"), "private");
        write(app.join(LIST), "PackFiles.load([\n\"t/characters/a.js\",\n\"t/characters/b.js\",\n\"t/game.js\",\n\"t/matchups/x/vs-a.js\"\n]);\n");
        let new = [("index.html", "two"), ("css/app.css", "css"), ("js/new.js", "n"), ("js/packs/t/game.js", NEWER),
            ("js/packs/t/characters/a.js", "a2"), ("js/packs/t/characters/b.js", "b2"), ("js/packs/t/characters/c.js", "c"),
            ("js/packs/files.js", "PackFiles.load([\n\"t/characters/a.js\",\n\"t/characters/b.js\",\n\"t/characters/c.js\",\n\"t/game.js\"\n]);\n")];
        for (path, text) in new {
            write(app.join(WORK).join("new/app").join(path), text);
        }
        write(app.join(WORK).join("new/app/manifest.json"), "new manifest");
        write(app.join(WORK).join("new/fgc-lab.exe"), "new exe");
        write(app.join("manifest.json"), "old manifest");
        (base, app, exe, manifest("v1.0.0", "x1", &old), manifest("v1.1.0", "x2", &new))
    }

    fn everything(base: &Path) -> BTreeMap<String, String> {
        fn walk(dir: &Path, at: &str, out: &mut BTreeMap<String, String>) {
            for e in fs::read_dir(dir).unwrap().flatten() {
                let name = format!("{at}{}", e.file_name().to_string_lossy());
                if e.path().is_dir() {
                    if e.file_name() != WORK {
                        walk(&e.path(), &format!("{name}/"), out);
                    }
                } else {
                    out.insert(name, read(e.path()));
                }
            }
        }
        let mut out = BTreeMap::new();
        walk(base, "", &mut out);
        out
    }

    #[test]
    fn what_you_edited_or_added_is_kept_and_the_rest_is_replaced() {
        let (base, app, exe, old, new) = setup("apply");
        let kept = apply(&app, &exe, &old, &new, sum).unwrap();
        assert_eq!(kept, ["js/packs/t/characters/a.js"]);
        for (path, text) in [("index.html", "two"), ("js/new.js", "n"), ("js/gone.js", "gone"), ("js/packs/t/game.js", MERGED),
            ("js/packs/t/characters/a.js", "my combo"), ("js/packs/t/characters/b.js", "b2"), ("js/packs/t/characters/c.js", "c"),
            ("js/packs/t/matchups/x/vs-a.js", "my notes"), (".app-data/profile", "private"), ("manifest.json", "new manifest")] {
            assert_eq!(read(app.join(path)), text, "{path}");
        }
        assert!(read(app.join(LIST)).contains("t/matchups/x/vs-a.js"));
        assert!(read(app.join(LIST)).contains("t/characters/c.js"));
        assert_eq!(read(exe.clone()), "new exe");
        finish(&app).unwrap();
        assert!(!pending(&app) && !app.join(WORK).join("backup").exists());
        tidy(&exe);
        assert_eq!(fs::read_dir(&base).unwrap().count(), 2);
        fs::remove_dir_all(base).unwrap();
    }

    #[test]
    fn settings_shipped_in_a_release_never_replace_yours() {
        let (base, app, exe, mut old, mut new) = setup("shipped");
        let theirs = |order: &str, me: &str| format!("PackFiles.add(\"t/game.js\",\n{{\n\"order\":[{order}],\n\"settings\":{{\n\"me\":\"{me}\"\n}}\n}});\n");
        let path = "js/packs/t/game.js";
        old.files.insert(path.into(), sum(theirs("", "Law").as_bytes()));
        old.bare.insert(path.into(), sum(GAME.as_bytes()));
        let next = theirs("\"A\"", "Law");
        write(app.join(WORK).join("new/app").join(path), &next);
        new.files.insert(path.into(), sum(next.as_bytes()));
        assert!(!apply(&app, &exe, &old, &new, sum).unwrap().contains(&path.to_string()));
        assert_eq!(read(app.join(path)), theirs("\"A\"", "Jin"));
        fs::remove_dir_all(base).unwrap();
    }

    #[test]
    fn a_game_file_you_took_away_stays_away() {
        let (base, app, exe, old, new) = setup("removed");
        fs::remove_file(app.join("js/packs/t/characters/b.js")).unwrap();
        let kept = apply(&app, &exe, &old, &new, sum).unwrap();
        assert!(kept.contains(&"js/packs/t/characters/b.js".to_string()));
        assert_eq!(read(app.join("js/packs/t/characters/b.js")), "gone");
        assert!(!read(app.join(LIST)).contains("characters/b.js"));
        fs::remove_dir_all(base).unwrap();
    }

    #[test]
    fn a_game_file_a_release_no_longer_has_is_not_deleted() {
        let (base, app, exe, mut old, new) = setup("unshipped");
        let notes = "js/packs/t/matchups/x/vs-a.js";
        old.files.insert(notes.into(), sum(b"my notes"));
        assert!(apply(&app, &exe, &old, &new, sum).unwrap().contains(&notes.to_string()));
        assert_eq!(read(app.join(notes)), "my notes");
        assert!(read(app.join(LIST)).contains("t/matchups/x/vs-a.js"));
        fs::remove_dir_all(base).unwrap();
    }

    #[test]
    fn a_rollback_puts_every_file_and_the_program_back() {
        let (base, app, exe, old, new) = setup("back");
        let was = everything(&base);
        apply(&app, &exe, &old, &new, sum).unwrap();
        assert!(pending(&app));
        rollback(&app, &exe).unwrap();
        assert_eq!(everything(&base), was);
        assert!(!pending(&app));
        fs::remove_dir_all(base).unwrap();
    }

    #[test]
    fn a_damaged_download_changes_nothing() {
        let (base, app, exe, old, new) = setup("damaged");
        let was = everything(&base);
        write(app.join(WORK).join("new/app/index.html"), "tampered");
        assert!(apply(&app, &exe, &old, &new, sum).is_err());
        assert_eq!(everything(&base), was);
        fs::remove_dir_all(base).unwrap();
    }

    #[test]
    fn a_failure_part_way_is_undone() {
        let (base, app, exe, old, new) = setup("part");
        // A folder where a file has to go.
        fs::create_dir_all(app.join("js/new.js")).unwrap();
        let was = everything(&base);
        assert!(apply(&app, &exe, &old, &new, sum).is_err());
        rollback(&app, &exe).unwrap();
        assert_eq!(everything(&base), was);
        fs::remove_dir_all(base).unwrap();
    }

    #[test]
    fn only_what_you_changed_or_added_is_gathered() {
        let (base, app, _, old, _) = setup("send");
        write(app.join("manifest.json"), "m");
        let changed = gather(&app, &old, sum).unwrap();
        assert_eq!(changed, ["js/packs/files.js", "js/packs/t/characters/a.js", "js/packs/t/game.js", "js/packs/t/matchups/x/vs-a.js"]);
        assert_eq!(read(app.join(SEND).join("app/js/packs/t/characters/a.js")), "my combo");
        assert!(!app.join(SEND).join("app/.app-data").exists() && !app.join(SEND).join("app/index.html").exists());
        // Gathered afresh each time.
        write(app.join("js/packs/t/characters/a.js"), "a");
        assert!(!gather(&app, &old, sum).unwrap().contains(&"js/packs/t/characters/a.js".to_string()));
        assert!(!app.join(SEND).join("app/js/packs/t/characters/a.js").exists());
        fs::remove_dir_all(base).unwrap();
    }

    #[test]
    fn only_safe_paths_and_real_versions() {
        for bad in ["", "../x", "a/../b", "/a", "C:/x", "a\\b", "a//b", ".app-data/x", ".Update/x", "x.", "x ", "a*"] {
            assert!(!safe(bad), "{bad:?}");
        }
        assert!(safe("js/packs/t/characters/a.js"));
        assert!(version("v1.10.0") > version("v1.9.9"));
        for bad in ["1.0.0", "v1.0", "v1.0.0.0", "v1.0.x", "v1.0.+1", "v1.0.0-rc"] {
            assert_eq!(version(bad), None, "{bad}");
        }
    }
}
