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
    /// The commit of main the files are from. None in releases made before this was noted.
    pub commit: Option<String>,
    /// The git hash of each file as it is in that commit.
    pub blobs: BTreeMap<String, String>,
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

/// The version file is written by the release, or by an update from main: it is never taken from main.
pub const VERSION_FILE: &str = "js/version.js";

/// "v1.2.3 · 0a1b2c3": the release and the commit.
pub fn label(version: &str, commit: Option<&str>) -> String {
    match commit.and_then(|c| c.get(..7)) {
        Some(short) => format!("{version} · {short}"),
        None => version.to_string(),
    }
}

pub fn version_js(label: &str) -> Vec<u8> {
    format!("// Which version this is. scripts/release.py writes the number into the release.\nwindow.APP_VERSION = \"{label}\";\n").into_bytes()
}

/// SHA-1 in hex. Only to tell git's files apart, as git does. Std has none.
fn sha1(data: &[u8]) -> String {
    let mut h: [u32; 5] = [0x67452301, 0xEFCDAB89, 0x98BADCFE, 0x10325476, 0xC3D2E1F0];
    let mut all = data.to_vec();
    all.push(0x80);
    while all.len() % 64 != 56 {
        all.push(0);
    }
    all.extend_from_slice(&(data.len() as u64 * 8).to_be_bytes());
    for block in all.chunks(64) {
        let mut w = [0u32; 80];
        for (i, word) in block.chunks(4).enumerate() {
            w[i] = u32::from_be_bytes([word[0], word[1], word[2], word[3]]);
        }
        for i in 16..80 {
            w[i] = (w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16]).rotate_left(1);
        }
        let [mut a, mut b, mut c, mut d, mut e] = h;
        for (i, word) in w.iter().enumerate() {
            let (f, k) = match i {
                0..=19 => ((b & c) | (!b & d), 0x5A827999),
                20..=39 => (b ^ c ^ d, 0x6ED9EBA1),
                40..=59 => ((b & c) | (b & d) | (c & d), 0x8F1BBCDC),
                _ => (b ^ c ^ d, 0xCA62C1D6),
            };
            let next = a.rotate_left(5).wrapping_add(f).wrapping_add(e).wrapping_add(k).wrapping_add(*word);
            (e, d, c, b, a) = (d, c, b.rotate_left(30), a, next);
        }
        for (into, x) in h.iter_mut().zip([a, b, c, d, e]) {
            *into = into.wrapping_add(x);
        }
    }
    h.iter().map(|x| format!("{x:08x}")).collect()
}

/// The hash git gives a file holding these bytes.
pub fn blob(bytes: &[u8]) -> String {
    let mut all = format!("blob {}\0", bytes.len()).into_bytes();
    all.extend_from_slice(bytes);
    sha1(&all)
}

/// This PC's copy, as the bytes main holds, if it says the same. Line ends may differ.
fn same_as(app: &Path, path: &str, sha: &str) -> Option<Vec<u8>> {
    let local = fs::read(app.join(path)).ok()?;
    if blob(&local) == sha {
        return Some(local);
    }
    let plain = unix(&local);
    (blob(&plain) == sha).then_some(plain)
}

/// What an update is to do. The exe comes only from releases, and main's app/ is only taken with the exe it was
/// written for: the one built from main's src-tauri/.
#[derive(Debug, PartialEq)]
pub enum Plan {
    Nothing,
    /// Files from main. True: with the exe out of the latest release.
    Main(bool),
    /// The latest release as a whole: main needs an exe that isn't released.
    Release,
    /// main has changes that need an exe no release has yet.
    Wait,
}

/// `installed`, `main` and `released` say which source the exe was built from: yours, main's and the latest release's.
pub fn plan(installed: &str, main: &str, released: Option<&str>, newer_release: bool, differs: bool) -> Plan {
    if installed == main {
        if differs || newer_release { Plan::Main(false) } else { Plan::Nothing }
    } else if released == Some(main) {
        Plan::Main(true)
    } else if newer_release {
        Plan::Release
    } else if differs {
        Plan::Wait
    } else {
        Plan::Nothing
    }
}

/// Refuses a listing of main's app/ that could harm the app. `tree` is path in app/ and git hash.
pub fn check_tree(tree: &BTreeMap<String, String>) -> Result<(), String> {
    let mut seen = BTreeSet::new();
    if tree.keys().any(|p| !safe(p) || !seen.insert(p.to_lowercase())) {
        return Err("main holds a file this app can't take. Nothing was installed.".into());
    }
    if !tree.contains_key("index.html") {
        return Err("main holds no app. Nothing was installed.".into());
    }
    Ok(())
}

fn taken(path: &str) -> bool {
    path != VERSION_FILE && path != "manifest.json"
}

/// Whether main's files are other than the ones installed.
pub fn differs(app: &Path, installed: &Manifest, tree: &BTreeMap<String, String>) -> bool {
    tree.iter().filter(|(p, _)| taken(p)).any(|(path, sha)| match installed.blobs.get(path) {
        Some(was) => was != sha,
        None => same_as(app, path, sha).is_none(),
    }) || installed.files.keys().any(|p| taken(p) && !tree.contains_key(p))
}

/// Lays main's files out in app/.update/new, as `apply` takes them, and returns their manifest. Only what has
/// changed since it was installed is laid out, and only what this PC hasn't already got is fetched.
pub fn stage_main(
    app: &Path,
    installed: &Manifest,
    tree: &BTreeMap<String, String>,
    version: &str,
    commit: &str,
    exe: &str,
    fetch: &mut dyn FnMut(&str) -> Result<Vec<u8>, String>,
    hash: Hash,
) -> Result<Manifest, String> {
    let failed = |e: io::Error| format!("The download couldn't be kept: {e}");
    check_tree(tree)?;
    let staged = app.join(WORK).join("new");
    gone(fs::remove_file(app.join(WORK).join("go"))).map_err(failed)?;
    gone(fs::remove_dir_all(&staged)).map_err(failed)?;
    let mut new = Manifest { version: version.into(), exe: exe.into(), commit: Some(commit.into()), ..Manifest::default() };
    for (path, sha) in tree.iter().filter(|(p, _)| taken(p)) {
        new.blobs.insert(path.clone(), sha.clone());
        let unchanged = installed.blobs.get(path) == Some(sha)
            // A file of the app itself that has gone is put back. A game's file you took away stays away.
            && (app.join(path).is_file() || (path.starts_with("js/packs/") && path != LIST));
        if unchanged {
            if let Some(sum) = installed.files.get(path) {
                new.files.insert(path.clone(), sum.clone());
                if let Some(bare) = installed.bare.get(path) {
                    new.bare.insert(path.clone(), bare.clone());
                }
                continue;
            }
        }
        let bytes = match same_as(app, path, sha) {
            Some(bytes) => bytes,
            None => {
                let bytes = fetch(path)?;
                if &blob(&bytes) != sha {
                    return Err("A downloaded file is damaged. Nothing was installed.".into());
                }
                bytes
            }
        };
        put(&staged.join("app").join(path), &bytes).map_err(failed)?;
        new.files.insert(path.clone(), hash_of(&bytes, hash));
        if game(path).is_some() {
            if let Some((bare, _)) = std::str::from_utf8(&unix(&bytes)).ok().and_then(settings) {
                new.bare.insert(path.clone(), hash(bare.as_bytes()));
            }
        }
    }
    let said = version_js(&label(version, Some(commit)));
    put(&staged.join("app").join(VERSION_FILE), &said).map_err(failed)?;
    new.files.insert(VERSION_FILE.into(), hash_of(&said, hash));
    Ok(new)
}

/// Makes `dir`, a whole release, into main's files at a commit: what differs is fetched, and what main no longer
/// has goes. Nothing of yours is looked at: this is for a reset.
pub fn overlay(
    dir: &Path,
    release: &Manifest,
    tree: &BTreeMap<String, String>,
    commit: &str,
    fetch: &mut dyn FnMut(&str) -> Result<Vec<u8>, String>,
    hash: Hash,
) -> Result<(), String> {
    let failed = |e: io::Error| format!("The download couldn't be kept: {e}");
    check_tree(tree)?;
    let mut new = Manifest { version: release.version.clone(), exe: release.exe.clone(), commit: Some(commit.into()), ..Manifest::default() };
    for (path, sha) in tree.iter().filter(|(p, _)| taken(p)) {
        let bytes = match same_as(dir, path, sha) {
            Some(bytes) => bytes,
            None => {
                let bytes = fetch(path)?;
                if &blob(&bytes) != sha {
                    return Err("A downloaded file is damaged. Nothing was changed.".into());
                }
                put(&dir.join(path), &bytes).map_err(failed)?;
                bytes
            }
        };
        new.blobs.insert(path.clone(), sha.clone());
        new.files.insert(path.clone(), hash_of(&bytes, hash));
        if game(path).is_some() {
            if let Some((bare, _)) = std::str::from_utf8(&unix(&bytes)).ok().and_then(settings) {
                new.bare.insert(path.clone(), hash(bare.as_bytes()));
            }
        }
    }
    for path in release.files.keys().filter(|p| taken(p) && safe(p) && !tree.contains_key(*p)) {
        gone(fs::remove_file(dir.join(path))).map_err(failed)?;
    }
    let said = version_js(&label(&release.version, Some(commit)));
    put(&dir.join(VERSION_FILE), &said).map_err(failed)?;
    new.files.insert(VERSION_FILE.into(), hash_of(&said, hash));
    put(&dir.join("manifest.json"), manifest_text(&new).as_bytes()).map_err(failed)
}

/// manifest.json, written without a JSON library: every key and value is a path or a hash.
pub fn manifest_text(m: &Manifest) -> String {
    let quoted = |s: &str| format!("\"{}\"", s.replace('\\', "\\\\").replace('"', "\\\""));
    let map = |of: &BTreeMap<String, String>| of.iter().map(|(k, v)| format!("{}: {}", quoted(k), quoted(v))).collect::<Vec<_>>().join(",\n    ");
    let commit = m.commit.as_deref().map_or_else(String::new, |c| format!("\n  \"commit\": {},", quoted(c)));
    format!("{{\n  \"version\": {},\n  \"exe\": {},{commit}\n  \"files\": {{\n    {}\n  }},\n  \"bare\": {{\n    {}\n  }},\n  \"blobs\": {{\n    {}\n  }}\n}}\n",
        quoted(&m.version), quoted(&m.exe), map(&m.files), map(&m.bare), map(&m.blobs))
}

// ---- reset: a fresh app takes the place of yours. Everything here is beside app/, as app/ itself is moved.

/// Says a swap is under way and not yet proven. Without it, nothing is ever put back.
pub const RESET: &str = "reset.json";
/// Written once the fresh app has opened.
pub const RESET_READY: &str = "reset.ready";
pub const RESET_LOCK: &str = "reset.lock";
const OLD: &str = "app.old";
const COMING: &str = "app.new";
const FAILED: &str = "app.failed";

fn beside(app: &Path, name: &str) -> PathBuf {
    app.with_file_name(name)
}

pub fn reset_pending(app: &Path) -> bool {
    beside(app, RESET).is_file()
}

/// Whether an earlier reset still has something to clear away.
pub fn reset_leftover(app: &Path) -> bool {
    beside(app, OLD).exists()
}

/// Windows holds on to files for a moment after a program has gone.
fn moved(from: &Path, to: &Path) -> io::Result<()> {
    let mut tries = 0;
    loop {
        match fs::rename(from, to) {
            Err(_) if tries < 20 => {
                tries += 1;
                std::thread::sleep(std::time::Duration::from_millis(250));
            }
            done => return done,
        }
    }
}

/// Puts `fresh` (a folder holding app/ and fgc-lab.exe) in place of the app and program. The old ones are kept
/// until `reset_commit`. On an error the caller calls `reset_undo`.
pub fn reset_swap(app: &Path, exe: &Path, fresh: &Path) -> io::Result<()> {
    let bad = |said: &str| io::Error::new(io::ErrorKind::InvalidData, said.to_string());
    let (coming, old) = (beside(app, COMING), beside(app, OLD));
    if old.exists() || reset_pending(app) {
        return Err(bad("an earlier reset isn't cleared away yet"));
    }
    if !fresh.join("app/index.html").is_file() {
        return Err(bad("the fresh app is missing"));
    }
    let new_exe = fresh.join("fgc-lab.exe");
    let swap_exe = match fs::read(&new_exe) {
        Ok(bytes) => fs::read(exe).map_or(true, |mine| mine != bytes),
        Err(e) => return Err(e),
    };
    let aside = set_aside(exe);
    let name = if swap_exe { aside.file_name().unwrap_or_default().to_string_lossy().into_owned() } else { String::new() };
    put(&beside(app, RESET), name.as_bytes())?;
    if swap_exe {
        moved(exe, &aside)?;
        fs::copy(&new_exe, exe)?;
    }
    gone(fs::remove_dir_all(&coming))?;
    // Out of app/ first: app/ is about to move.
    moved(&fresh.join("app"), &coming)?;
    moved(app, &old)?;
    moved(&coming, app)
}

/// Puts the app and program you had back, from wherever a swap stopped.
pub fn reset_undo(app: &Path, exe: &Path) -> io::Result<()> {
    let Ok(name) = fs::read_to_string(beside(app, RESET)) else { return Ok(()) };
    let (old, failed) = (beside(app, OLD), beside(app, FAILED));
    if old.is_dir() {
        if app.exists() {
            gone(fs::remove_dir_all(&failed))?;
            moved(app, &failed)?;
        }
        moved(&old, app)?;
    }
    if !name.is_empty() && safe(&name) {
        let aside = exe.with_file_name(&name);
        if aside.is_file() {
            gone(fs::remove_file(exe))?;
            moved(&aside, exe)?;
        }
    }
    gone(fs::remove_file(beside(app, RESET)))?;
    reset_sweep(app);
    Ok(())
}

/// The fresh app is up: from here nothing is put back.
pub fn reset_commit(app: &Path) -> io::Result<()> {
    gone(fs::remove_file(beside(app, RESET)))?;
    reset_sweep(app);
    Ok(())
}

/// Deletes what a finished reset left. What is locked stays, and is tried again at the next start.
pub fn reset_sweep(app: &Path) {
    if reset_pending(app) {
        return;
    }
    for name in [OLD, COMING, FAILED] {
        let _ = fs::remove_dir_all(beside(app, name));
    }
    let _ = fs::remove_file(beside(app, RESET_READY));
}

/// Of the files an update kept as yours, those that still differ from what is installed. One you sent to
/// GitHub and then got back from main is no longer yours alone.
pub fn still_yours(app: &Path, kept: Vec<String>, installed: &Manifest, hash: Hash) -> Vec<String> {
    kept.into_iter()
        .filter(|path| fs::read(app.join(path)).map_or(true, |b| installed.files.get(path) != Some(&hash_of(&b, hash))))
        .collect()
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
        let bytes = match fs::read(staged.join("app").join(path)) {
            Ok(bytes) => bytes,
            // An update from main lays out only what changed.
            Err(e) if e.kind() == io::ErrorKind::NotFound && new.commit.is_some() && old.files.get(path) == Some(sum) => continue,
            Err(e) => return Err(e),
        };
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

/// Copies every file of the app that you changed or added since `installed` into app/.send/src/, as laid out in the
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
            put(&out.join("src").join(&path), &bytes)?;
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
mod reset_tests {
    use super::*;

    fn folder(name: &str) -> (PathBuf, PathBuf, PathBuf) {
        let base = std::env::temp_dir().join(format!("fgc-reset-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        let (app, exe) = (base.join("app"), base.join("fgc-lab.exe"));
        let fresh = app.join(WORK).join("reset");
        for (path, text) in [(app.join("index.html"), "old"), (app.join("js/packs/t/mine.js"), "my notes"), (app.join(".app-data/profile"), "private"),
            (exe.clone(), "old exe"), (fresh.join("app/index.html"), "new"), (fresh.join("fgc-lab.exe"), "new exe")] {
            put(&path, text.as_bytes()).unwrap();
        }
        (app, exe, fresh)
    }
    fn read(path: PathBuf) -> String {
        fs::read_to_string(path).unwrap_or_else(|_| "gone".into())
    }

    #[test]
    fn reset_leaves_a_fresh_app_and_nothing_of_yours() {
        let (app, exe, fresh) = folder("done");
        reset_swap(&app, &exe, &fresh).unwrap();
        assert_eq!((read(app.join("index.html")), read(exe.clone())), ("new".into(), "new exe".into()));
        reset_commit(&app).unwrap();
        assert!(!app.join("js/packs/t/mine.js").exists() && !app.join(".app-data").exists() && !reset_leftover(&app));
        assert!(!reset_pending(&app));
    }

    #[test]
    fn a_fresh_app_that_does_not_open_gives_back_the_app_and_program() {
        let (app, exe, fresh) = folder("undo");
        reset_swap(&app, &exe, &fresh).unwrap();
        reset_undo(&app, &exe).unwrap();
        assert_eq!((read(app.join("index.html")), read(app.join("js/packs/t/mine.js")), read(exe.clone())), ("old".into(), "my notes".into(), "old exe".into()));
        assert!(!reset_leftover(&app) && !reset_pending(&app));
    }

    #[test]
    fn a_swap_cut_off_with_no_app_folder_is_put_back() {
        let (app, exe, _) = folder("cut");
        put(&beside(&app, RESET), b"").unwrap();
        fs::rename(&app, beside(&app, OLD)).unwrap();
        reset_undo(&app, &exe).unwrap();
        assert_eq!(read(app.join("js/packs/t/mine.js")), "my notes");
    }

    #[test]
    fn after_the_commit_nothing_is_put_back() {
        let (app, exe, fresh) = folder("after");
        reset_swap(&app, &exe, &fresh).unwrap();
        reset_commit(&app).unwrap();
        // As if the old folder couldn't all be deleted.
        put(&beside(&app, OLD).join("index.html"), b"old").unwrap();
        reset_undo(&app, &exe).unwrap();
        assert_eq!(read(app.join("index.html")), "new");
        assert!(reset_swap(&app, &exe, &fresh).is_err());
        reset_sweep(&app);
        assert!(!reset_leftover(&app));
    }

    #[test]
    fn an_incomplete_download_changes_nothing() {
        let (app, exe, fresh) = folder("half");
        fs::remove_file(fresh.join("app/index.html")).unwrap();
        assert!(reset_swap(&app, &exe, &fresh).is_err());
        assert_eq!((read(app.join("index.html")), read(exe)), ("old".into(), "old exe".into()));
        assert!(!reset_pending(&app));
    }

    #[test]
    fn the_copy_becomes_main_and_drops_what_main_no_longer_has() {
        fn sum(b: &[u8]) -> String {
            format!("{}-{}", b.len(), b.iter().map(|&x| u64::from(x)).sum::<u64>())
        }
        let (_, _, fresh) = folder("over");
        let dir = fresh.join("app");
        put(&dir.join("gone.js"), b"g").unwrap();
        let release = Manifest { version: "v1.0.0".into(), exe: "x".into(), files: [("index.html", "a"), ("gone.js", "b")].map(|(a, b)| (a.to_string(), b.to_string())).into(), ..Manifest::default() };
        let tree: BTreeMap<String, String> = [("index.html".to_string(), blob(b"main"))].into();
        overlay(&dir, &release, &tree, "0123456789", &mut |_| Ok(b"main".to_vec()), sum).unwrap();
        assert_eq!(read(dir.join("index.html")), "main");
        assert!(!dir.join("gone.js").exists());
        assert!(read(dir.join("manifest.json")).contains("\"commit\": \"0123456789\""));
    }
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
        Manifest { version: version.into(), exe: exe.into(), files: files.iter().map(|(p, t)| (p.to_string(), sum(t.as_bytes()))).collect(), ..Manifest::default() }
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
        assert_eq!(read(app.join(SEND).join("src/js/packs/t/characters/a.js")), "my combo");
        assert!(!app.join(SEND).join("src/.app-data").exists() && !app.join(SEND).join("src/index.html").exists());
        // Gathered afresh each time.
        write(app.join("js/packs/t/characters/a.js"), "a");
        assert!(!gather(&app, &old, sum).unwrap().contains(&"js/packs/t/characters/a.js".to_string()));
        assert!(!app.join(SEND).join("src/js/packs/t/characters/a.js").exists());
        fs::remove_dir_all(base).unwrap();
    }

    const A: &str = "0123456789abcdef0123456789abcdef01234567";

    fn tree(files: &[(&str, &str)]) -> BTreeMap<String, String> {
        files.iter().map(|(p, t)| (p.to_string(), blob(t.as_bytes()))).collect()
    }

    #[test]
    fn a_file_is_known_as_git_knows_it() {
        assert_eq!(blob(b""), "e69de29bb2d1d6434b8b29ae775ad8c2e48c5391");
        assert_eq!(blob(b"hello\n"), "ce013625030ba8dba906f756967f9e9ca394464a");
        assert_eq!(blob(&[b'a'; 1000]).len(), 40);
    }

    #[test]
    fn mains_files_are_taken_only_with_the_exe_they_were_written_for() {
        assert_eq!(plan("x1", "x1", None, false, false), Plan::Nothing);
        assert_eq!(plan("x1", "x1", None, false, true), Plan::Main(false));
        assert_eq!(plan("x1", "x1", Some("x0"), true, false), Plan::Main(false));
        assert_eq!(plan("x1", "x2", Some("x2"), false, true), Plan::Main(true));
        assert_eq!(plan("x1", "x3", Some("x2"), true, true), Plan::Release);
        assert_eq!(plan("x1", "x2", Some("x1"), false, true), Plan::Wait);
        assert_eq!(plan("x1", "x2", None, false, false), Plan::Nothing);
    }

    #[test]
    fn only_what_changed_on_main_is_fetched_and_yours_is_kept() {
        let base = folder("main");
        let (app, exe) = (base.join("app"), base.join("fgc-lab.exe"));
        let shipped = [("index.html", "one"), ("css/app.css", "css"), ("js/a.js", "a"), ("js/old.js", "o"), ("js/version.js", "v")];
        for (path, text) in shipped {
            write(app.join(path), text);
        }
        let mut old = manifest("v1.0.0", "x1", &shipped);
        old.blobs = tree(&shipped[..4]);
        write(app.join("manifest.json"), "old");
        write(app.join("css/app.css"), "mine");
        // Sent to GitHub, so main now has it too.
        write(app.join("js/a.js"), "sent");
        let main = [("index.html", "two"), ("css/app.css", "css2"), ("js/a.js", "sent"), ("js/packs/t/vs-b.js", "new")];
        let mut asked = Vec::new();
        let mut fetch = |path: &str| {
            asked.push(path.to_string());
            Ok(main.iter().find(|(p, _)| *p == path).unwrap().1.as_bytes().to_vec())
        };
        assert!(differs(&app, &old, &tree(&main)));
        let new = stage_main(&app, &old, &tree(&main), "v1.0.0", A, "x1", &mut fetch, sum).unwrap();
        assert_eq!(asked, ["css/app.css", "index.html", "js/packs/t/vs-b.js"]);
        write(app.join(WORK).join("new/app/manifest.json"), "new");
        let kept = apply(&app, &exe, &old, &new, sum).unwrap();
        assert_eq!(kept, ["css/app.css"]);
        for (path, text) in [("index.html", "two"), ("css/app.css", "mine"), ("js/a.js", "sent"), ("js/old.js", "gone"), ("js/packs/t/vs-b.js", "new")] {
            assert_eq!(read(app.join(path)), text, "{path}");
        }
        assert!(read(app.join("js/version.js")).contains("v1.0.0 · 0123456"));
        finish(&app).unwrap();
        // What was sent is no longer yours alone, and only the edit is left to send.
        assert_eq!(still_yours(&app, vec!["css/app.css".into(), "js/a.js".into()], &new, sum), ["css/app.css"]);
        write(app.join("manifest.json"), "m");
        assert_eq!(gather(&app, &new, sum).unwrap(), ["css/app.css"]);
        // Nothing more to take: nothing is fetched.
        assert!(!differs(&app, &new, &tree(&main)));
        let mut none = |path: &str| -> Result<Vec<u8>, String> { panic!("fetched {path}") };
        stage_main(&app, &new, &tree(&main), "v1.0.0", A, "x1", &mut none, sum).unwrap();
        fs::remove_dir_all(base).unwrap();
    }

    #[test]
    fn a_wrong_or_unsafe_download_from_main_is_refused() {
        let base = folder("refused");
        let app = base.join("app");
        let old = manifest("v1.0.0", "x1", &[]);
        let mut wrong = |_: &str| Ok(b"other".to_vec());
        assert!(stage_main(&app, &old, &tree(&[("index.html", "one")]), "v1.0.0", A, "x1", &mut wrong, sum).is_err());
        assert!(!app.join(WORK).join("go").exists());
        for bad in [&[("index.html", "a"), ("../x", "b")][..], &[("index.html", "a"), ("Index.html", "b")], &[("js/a.js", "a")]] {
            assert!(check_tree(&tree(bad)).is_err(), "{bad:?}");
        }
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
