//! Fetching the latest release of this app from its public repository, with no sign-in. The only part that goes
//! online, and only when asked.

use crate::update::{self, Manifest};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::fs;
use std::io::{self, Read};
use std::path::Path;
use std::time::Duration;

const REPO: &str = "Keeshan/fgc-lab";
const MAX_ZIP: u64 = 200_000_000;
const MAX_UNPACKED: u64 = 500_000_000;

pub fn sha256(bytes: &[u8]) -> String {
    Sha256::digest(bytes).iter().map(|b| format!("{b:02x}")).collect()
}

fn agent() -> ureq::Agent {
    ureq::AgentBuilder::new().https_only(true).timeout_connect(Duration::from_secs(20)).timeout(Duration::from_secs(600)).build()
}

fn said(e: ureq::Error) -> String {
    match e {
        ureq::Error::Status(404, _) => "There is no release to download yet.".into(),
        ureq::Error::Status(403 | 429, _) => "GitHub is busy with your connection. Try again in an hour.".into(),
        ureq::Error::Status(code, _) => format!("GitHub said no ({code})."),
        ureq::Error::Transport(_) => "GitHub couldn't be reached. Check you are online.".into(),
    }
}

fn text(v: &Value, key: &str) -> String {
    v[key].as_str().unwrap_or_default().to_string()
}

pub struct Release {
    pub tag: String,
    zip: String,
    sum: String,
}

fn get(url: &str, accept: &str) -> Result<ureq::Response, String> {
    agent().get(url).set("Accept", accept).set("User-Agent", "fgc-lab").set("X-GitHub-Api-Version", "2022-11-28").call().map_err(said)
}

pub fn latest() -> Result<Release, String> {
    let v: Value = get(&format!("https://api.github.com/repos/{REPO}/releases/latest"), "application/vnd.github+json")?
        .into_json().map_err(|_| "GitHub's answer can't be read.".to_string())?;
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
    let zip = asset(format!("fgc-lab-{tag}.zip"))?;
    let sum = asset(format!("fgc-lab-{tag}.zip.sha256"))?;
    Ok(Release { tag, zip, sum })
}

/// Where you add files by hand, signed in to GitHub in your own browser.
pub fn upload_page() -> String {
    format!("https://github.com/{REPO}/upload/main")
}

/// The files changed on main since the release `tag`. None when main hasn't moved.
pub fn moved_since(tag: &str) -> Result<Option<Vec<String>>, String> {
    let v: Value = get(&format!("https://api.github.com/repos/{REPO}/compare/{tag}...main"), "application/vnd.github+json")?
        .into_json().map_err(|_| "GitHub's answer can't be read.".to_string())?;
    if v["ahead_by"].as_u64().ok_or("GitHub's answer can't be read.")? == 0 {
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
    Some(Manifest { version, exe, files: hashes("files")?, bare: hashes("bare").unwrap_or_default() })
}

/// Unpacks the release into `into`, taking nothing but the exe and files under app/.
fn unpack(zip: Vec<u8>, tag: &str, into: &Path) -> Result<(), String> {
    let damaged = || "The download is damaged.".to_string();
    let mut archive = zip::ZipArchive::new(io::Cursor::new(zip)).map_err(|_| damaged())?;
    let top = format!("fgc-lab-{tag}/");
    let mut total = 0;
    for i in 0..archive.len() {
        let mut entry = archive.by_index(i).map_err(|_| damaged())?;
        if entry.is_dir() {
            continue;
        }
        let name = entry.name().strip_prefix(&top).ok_or_else(damaged)?.to_string();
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

/// Downloads and checks a release and leaves it ready for the next start. Nothing of the app changes yet.
pub fn stage(app: &Path, release: &Release) -> Result<(), String> {
    let sums = String::from_utf8(download(&release.sum, 1000)?).map_err(|_| "The checksum can't be read.".to_string())?;
    let zip = download(&release.zip, MAX_ZIP)?;
    if sums.split_whitespace().next() != Some(sha256(&zip).as_str()) {
        return Err("The download doesn't match its checksum. Nothing was installed.".into());
    }
    let work = app.join(update::WORK);
    let _ = fs::remove_file(work.join("go"));
    let new = work.join("new");
    if new.exists() {
        fs::remove_dir_all(&new).map_err(|e| e.to_string())?;
    }
    unpack(zip, &release.tag, &new)?;
    let found = manifest(&new.join("app/manifest.json")).ok_or("The release has no list of its files.")?;
    if found.version != release.tag {
        return Err("The release is labelled one version and holds another. Nothing was installed.".into());
    }
    // Written last: only a whole download is ever installed.
    fs::write(work.join("go"), &release.tag).map_err(|e| e.to_string())
}
