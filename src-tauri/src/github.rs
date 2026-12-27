//! Fetching this app's files from main, and its exe from the latest release, of its public repository, with no
//! sign-in. The only part that goes online, and only when asked.

pub use crate::update::Manifest;
use crate::update;
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::collections::BTreeMap;
use std::fs;
use std::io::{self, Read};
use std::path::Path;
use std::time::Duration;

const REPO: &str = "Keeshan/fgc-lab";
const MAX_ZIP: u64 = 200_000_000;
const MAX_FILE: u64 = 20_000_000;
/// Where the repository keeps what is app/ on your PC. A main laid out some other way is never read in part:
/// the whole latest release is taken instead.
const SOURCE: &str = "src/";
const MAX_UNPACKED: u64 = 500_000_000;

pub fn sha256(bytes: &[u8]) -> String {
    Sha256::digest(bytes).iter().map(|b| format!("{b:02x}")).collect()
}

fn agent() -> ureq::Agent {
    ureq::AgentBuilder::new().https_only(true).timeout_connect(Duration::from_secs(20)).timeout(Duration::from_secs(600)).build()
}

fn said(e: ureq::Error) -> String {
    match e {
        ureq::Error::Status(404, _) => "GitHub doesn’t have what the app asked for. There may be no release yet.".into(),
        ureq::Error::Status(403 | 429, _) => "GitHub is busy with your connection. Try again in an hour.".into(),
        ureq::Error::Status(code, _) => format!("GitHub said no ({code})."),
        ureq::Error::Transport(_) => "GitHub couldn’t be reached. Check you are online.".into(),
    }
}

fn text(v: &Value, key: &str) -> String {
    v[key].as_str().unwrap_or_default().to_string()
}

#[derive(Clone)]
pub struct Release {
    pub tag: String,
    zip: String,
    sum: String,
    exe: String,
}

fn api(path: &str) -> Result<Value, String> {
    get(&format!("https://api.github.com/repos/{REPO}/{path}"), "application/vnd.github+json")?
        .into_json().map_err(|_| "GitHub’s answer can’t be read.".to_string())
}

/// 40 hex characters, as GitHub names a commit, a tree and a file.
fn hex(v: &Value) -> Result<String, String> {
    v.as_str().filter(|s| s.len() == 40 && s.bytes().all(|b| b.is_ascii_hexdigit()))
        .map(String::from).ok_or_else(|| "GitHub’s answer can’t be read.".to_string())
}

/// main as it was at one moment: everything after is read at this commit.
#[derive(Clone)]
pub struct Head {
    pub commit: String,
    /// The source the exe is built from: the git hash of src-tauri/.
    pub exe: String,
    /// Each file of src/, the repository's copy of app/, and its git hash.
    pub files: BTreeMap<String, String>,
}

/// Two calls of the API, which GitHub limits to 60 an hour without a sign-in.
pub fn head() -> Result<Head, String> {
    let commit = api("commits/main")?;
    let (sha, tree) = (hex(&commit["sha"])?, hex(&commit["commit"]["tree"]["sha"])?);
    let listing = api(&format!("git/trees/{tree}?recursive=1"))?;
    if listing["truncated"].as_bool() != Some(false) {
        return Err("main holds more files than GitHub will list.".into());
    }
    let (mut exe, mut files) = (None, BTreeMap::new());
    for entry in listing["tree"].as_array().ok_or("GitHub’s answer can’t be read.")? {
        let (path, kind) = (text(entry, "path"), text(entry, "type"));
        if path == "src-tauri" && kind == "tree" {
            exe = Some(hex(&entry["sha"])?);
        }
        let Some(name) = path.strip_prefix(SOURCE) else { continue };
        if kind == "tree" {
            continue;
        }
        // Only ordinary files: no links, no other repositories.
        if !text(entry, "mode").starts_with("100") || entry["size"].as_u64().unwrap_or(u64::MAX) > MAX_FILE {
            return Err("main holds a file this app can't take. Nothing was installed.".into());
        }
        files.insert(name.to_string(), hex(&entry["sha"])?);
    }
    update::check_tree(&files)?;
    Ok(Head { commit: sha, exe: exe.ok_or("main holds no source for the program.")?, files })
}

/// The source the exe of a release was built from, as the release says. Its tag can't be asked: the tag's
/// src-tauri/ holds a marker that main's doesn't (see the workflow).
pub fn exe_of(release: &Release) -> Result<String, String> {
    let said = String::from_utf8(download(&release.exe, 100)?).map_err(|_| "The release’s program can’t be told.".to_string())?;
    hex(&Value::from(said.trim()))
}

/// One file of src/ at a commit, named as it is in app/. Not an API call, so it doesn't count towards the limit.
pub fn raw(commit: &str, path: &str) -> Result<Vec<u8>, String> {
    let named: String = path.bytes().map(|b| match b {
        b'a'..=b'z' | b'A'..=b'Z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' | b'/' => (b as char).to_string(),
        _ => format!("%{b:02X}"),
    }).collect();
    download(&format!("https://raw.githubusercontent.com/{REPO}/{commit}/{SOURCE}{named}"), MAX_FILE)
}

fn get(url: &str, accept: &str) -> Result<ureq::Response, String> {
    agent().get(url).set("Accept", accept).set("User-Agent", "fgc-lab").set("X-GitHub-Api-Version", "2022-11-28").call().map_err(said)
}

pub fn latest() -> Result<Release, String> {
    let v: Value = get(&format!("https://api.github.com/repos/{REPO}/releases/latest"), "application/vnd.github+json")?
        .into_json().map_err(|_| "GitHub’s answer can’t be read.".to_string())?;
    let tag = text(&v, "tag_name");
    if update::version(&tag).is_none() {
        return Err(format!("The latest release has no version number this app knows: {tag}"));
    }
    let asset = |name: String| {
        v["assets"].as_array().and_then(|all| all.iter().find(|a| a["name"].as_str() == Some(name.as_str())))
            .map(|a| text(a, "url"))
            // Only ever this repository's own files.
            .filter(|url| url.starts_with(&format!("https://api.github.com/repos/{REPO}/releases/assets/")))
            .ok_or_else(|| format!("Release {tag} has no {name}."))
    };
    let zip = asset("fgc-lab.zip".to_string())?;
    let exe = asset("exe-source.txt".to_string())?;
    let sum = asset("fgc-lab.zip.sha256".to_string())?;
    Ok(Release { tag, zip, sum, exe })
}

/// Where you add files by hand, signed in to GitHub in your own browser.
pub fn upload_page() -> String {
    format!("https://github.com/{REPO}/upload/main")
}

/// The files changed on main since `tag`, a release or a commit. None when main hasn't moved.
pub fn moved_since(tag: &str) -> Result<Option<Vec<String>>, String> {
    let v: Value = get(&format!("https://api.github.com/repos/{REPO}/compare/{tag}...main"), "application/vnd.github+json")?
        .into_json().map_err(|_| "GitHub’s answer can’t be read.".to_string())?;
    if v["ahead_by"].as_u64().ok_or("GitHub’s answer can’t be read.")? == 0 {
        return Ok(None);
    }
    Ok(Some(v["files"].as_array().map(|all| all.iter().map(|f| text(f, "filename")).collect()).unwrap_or_default()))
}

fn download(url: &str, max: u64) -> Result<Vec<u8>, String> {
    let mut bytes = Vec::new();
    get(url, "application/octet-stream")?.into_reader().take(max + 1).read_to_end(&mut bytes).map_err(|_| "The download stopped part way.".to_string())?;
    if bytes.len() as u64 > max {
        return Err("The download is far larger than a release should be.".into());
    }
    Ok(bytes)
}

pub fn manifest(path: &Path) -> Option<Manifest> {
    let v: Value = serde_json::from_slice(&fs::read(path).ok()?).ok()?;
    let hashes = |key: &str| v[key].as_object()?.iter().map(|(k, s)| Some((k.clone(), s.as_str()?.to_string()))).collect::<Option<_>>();
    let (version, exe) = (v["version"].as_str()?.to_string(), v["exe"].as_str()?.to_string());
    let commit = v["commit"].as_str().map(String::from);
    Some(Manifest { version, exe, files: hashes("files")?, bare: hashes("bare").unwrap_or_default(), commit, blobs: hashes("blobs").unwrap_or_default() })
}

/// Unpacks the release into `into`, taking nothing but the exe and files under app/.
fn unpack(zip: Vec<u8>, into: &Path) -> Result<(), String> {
    let damaged = || "The download is damaged.".to_string();
    let mut archive = zip::ZipArchive::new(io::Cursor::new(zip)).map_err(|_| damaged())?;
    let mut total = 0;
    for i in 0..archive.len() {
        let mut entry = archive.by_index(i).map_err(|_| damaged())?;
        if entry.is_dir() {
            continue;
        }
        let name = entry.name().to_string();
        let ok = name == "fgc-lab.exe" || name.strip_prefix("app/").is_some_and(update::safe);
        if !ok || entry.is_symlink() {
            return Err("The download holds a file it shouldn't. Nothing was installed.".into());
        }
        total += entry.size();
        if total > MAX_UNPACKED {
            return Err(damaged());
        }
        let path = into.join(&name);
        fs::create_dir_all(path.parent().ok_or_else(damaged)?).map_err(|e| e.to_string())?;
        let mut file = fs::File::create(path).map_err(|e| e.to_string())?;
        io::copy(&mut (&mut entry).take(MAX_UNPACKED), &mut file).map_err(|_| damaged())?;
    }
    Ok(())
}

/// Downloads a release, checks it and unpacks it into `into`.
fn fetch(release: &Release, into: &Path) -> Result<Manifest, String> {
    let sums = String::from_utf8(download(&release.sum, 1000)?).map_err(|_| "The checksum can’t be read.".to_string())?;
    let zip = download(&release.zip, MAX_ZIP)?;
    if sums.split_whitespace().next() != Some(sha256(&zip).as_str()) {
        return Err("The download doesn’t match its checksum. Nothing was installed.".into());
    }
    if into.exists() {
        fs::remove_dir_all(into).map_err(|e| e.to_string())?;
    }
    unpack(zip, into)?;
    let found = manifest(&into.join("app/manifest.json")).ok_or("The release has no list of its files.")?;
    if found.version != release.tag {
        return Err("The release is labelled one version and holds another. Nothing was installed.".into());
    }
    Ok(found)
}

// Written last: only a whole download is ever installed.
fn ready(app: &Path, tag: &str) -> Result<(), String> {
    fs::write(app.join(update::WORK).join("go"), tag).map_err(|e| e.to_string())
}

/// Leaves a whole release ready for the next start. Nothing of the app changes yet.
pub fn stage(app: &Path, release: &Release) -> Result<(), String> {
    let work = app.join(update::WORK);
    let _ = fs::remove_file(work.join("go"));
    fetch(release, &work.join("new"))?;
    ready(app, &release.tag)
}

/// Leaves a whole fresh app, main's files and the program they need, ready to take yours' place at the next start.
pub fn stage_reset(app: &Path) -> Result<(), String> {
    let work = app.join(update::WORK);
    let _ = fs::remove_file(work.join("reset.go"));
    let release = latest()?;
    let head = head()?;
    fs::create_dir_all(&work).map_err(|e| e.to_string())?;
    let into = work.join("reset");
    let found = fetch(&release, &into)?;
    if found.exe != head.exe {
        return Err("main has changes that need a new program. Reset after the next release. Nothing was changed.".into());
    }
    update::overlay(&into.join("app"), &found, &head.files, &head.commit, &mut |path| raw(&head.commit, path), sha256)?;
    fs::write(work.join("reset.go"), &release.tag).map_err(|e| e.to_string())
}

/// Leaves main's files ready for the next start, with the latest release's exe when main needs that one.
pub fn stage_main(app: &Path, installed: &Manifest, head: &Head, release: &Release, with_exe: bool) -> Result<(), String> {
    let work = app.join(update::WORK);
    let exe = if with_exe { &head.exe } else { &installed.exe };
    let new = update::stage_main(app, installed, &head.files, &release.tag, &head.commit, exe, &mut |path| raw(&head.commit, path), sha256)?;
    if with_exe {
        let from = work.join("release");
        if &fetch(release, &from)?.exe != exe {
            return Err("The release's program isn't the one main needs. Nothing was installed.".into());
        }
        fs::rename(from.join("fgc-lab.exe"), work.join("new/fgc-lab.exe")).map_err(|e| e.to_string())?;
        fs::remove_dir_all(from).map_err(|e| e.to_string())?;
    }
    let said = serde_json::json!({ "version": new.version, "exe": new.exe, "commit": new.commit, "files": new.files, "bare": new.bare, "blobs": new.blobs });
    fs::write(work.join("new/app/manifest.json"), format!("{said:#}\n")).map_err(|e| e.to_string())?;
    ready(app, &release.tag)
}
