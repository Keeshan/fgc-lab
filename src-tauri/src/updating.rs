//! The Update button's side of the app: what the page may ask for, and putting a download in place at start.

use crate::{github, update, App};
use serde_json::{json, Value};
use std::fs;
use std::path::Path;
use std::process::Command;
use std::time::{Duration, Instant};
use tauri::{AppHandle, State};

/// Set on the newly installed app, which has to say it opened.
const VERIFY: &str = "FGC_LAB_VERIFY";
const PATIENCE: Duration = Duration::from_secs(60);

#[derive(PartialEq)]
pub enum Start {
    /// Open the window.
    Run,
    /// Another copy has taken over.
    Leave,
}

fn report(app: &Path, value: Value) {
    let _ = fs::write(app.join(update::WORK).join("report.json"), value.to_string());
}

/// The files an update left as yours: sending one would undo what that release changed in it.
fn kept_before(app: &Path) -> Vec<String> {
    fs::read(app.join(update::WORK).join("kept.json")).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default()
}

fn remember(app: &Path, kept: &[String]) {
    let mut all = kept_before(app);
    all.extend(kept.iter().cloned());
    all.sort();
    all.dedup();
    let _ = fs::write(app.join(update::WORK).join("kept.json"), json!(all).to_string());
}

/// Held while an update is being put in, so that a second start leaves it alone.
fn lock(app: &Path) -> Option<fs::File> {
    let mut how = fs::OpenOptions::new();
    how.create(true).write(true);
    #[cfg(windows)]
    std::os::windows::fs::OpenOptionsExt::share_mode(&mut how, 0);
    how.open(app.join(update::WORK).join("lock")).ok()
}

fn open_again(exe: &Path) {
    let _ = Command::new(exe).env_remove(VERIFY).spawn();
}

pub fn on_start(app: &Path, exe: &Path) -> Start {
    if std::env::var_os(VERIFY).is_some() {
        return Start::Run;
    }
    update::tidy(exe);
    let work = app.join(update::WORK);
    if !work.is_dir() {
        return Start::Run;
    }
    let Some(held) = lock(app) else { return Start::Leave };
    // An update that was cut off: kept if the new app had opened, else undone.
    if update::pending(app) {
        if work.join("ready").is_file() {
            let _ = update::finish(app);
        } else {
            let undone = update::rollback(app, exe);
            let so = if undone.is_ok() { "The version you had is back." } else { "The old one couldn’t be put back yet: close the app and open it again." };
            report(app, json!({ "failed": format!("The last update didn’t finish. {so}") }));
            // The exe on disk may not be the one running.
            if undone.is_ok() {
                // Let go first: the app opened now would find the lock held and close.
                drop(held);
                open_again(exe);
                return Start::Leave;
            }
        }
    }
    if !work.join("go").is_file() {
        return Start::Run;
    }
    let installed = github::manifest(&app.join("manifest.json"));
    let staged = github::manifest(&work.join("new/app/manifest.json"));
    let (Some(old), Some(new)) = (installed, staged) else {
        let _ = update::finish(app);
        return Start::Run;
    };
    // Taken away first: a download is tried once, so a failure can never go round and round.
    if fs::remove_file(work.join("go")).is_err() {
        return Start::Run;
    }
    let kept = match update::apply(app, exe, &old, &new, github::sha256) {
        Ok(kept) => {
            report(app, json!({ "version": new.version, "kept": kept }));
            kept
        }
        Err(e) => {
            let _ = update::rollback(app, exe);
            report(app, json!({ "failed": format!("The update couldn’t be installed, so nothing changed: {e}") }));
            drop(held);
            open_again(exe);
            return Start::Leave;
        }
    };
    // The new app is opened and watched. Unless it says it is up, everything goes back.
    let _ = fs::remove_file(work.join("ready"));
    let started = Command::new(exe).env(VERIFY, "1").spawn();
    if let Ok(mut child) = started {
        let until = Instant::now() + PATIENCE;
        while Instant::now() < until {
            if work.join("ready").is_file() {
                remember(app, &kept);
                let _ = update::finish(app);
                return Start::Leave;
            }
            if !matches!(child.try_wait(), Ok(None)) {
                break;
            }
            std::thread::sleep(Duration::from_millis(250));
        }
        let _ = child.kill();
        let _ = child.wait();
    }
    // Windows holds on to a program’s file for a moment after it has gone.
    let mut back = false;
    for _ in 0..20 {
        back = update::rollback(app, exe).is_ok();
        if back {
            break;
        }
        std::thread::sleep(Duration::from_millis(500));
    }
    let so = if back { "so the version you had is back" } else { "and the old one couldn’t be put back yet: close the app and open it again" };
    report(app, json!({ "failed": format!("{} didn’t open properly, {so}.", new.version) }));
    drop(held);
    open_again(exe);
    Start::Leave
}

async fn away<T: Send + 'static>(work: impl FnOnce() -> Result<T, String> + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(work).await.map_err(|e| e.to_string())?
}

fn installed(app: &Path) -> Option<String> {
    github::manifest(&app.join("manifest.json")).map(|m| m.version)
}

#[tauri::command]
pub async fn update_check(app: State<'_, App>) -> Result<Value, String> {
    let current = installed(&app.0).ok_or("This copy wasn’t installed from a release, so it can’t update itself.")?;
    away(move || {
        let latest = github::latest()?.tag;
        let newer = update::version(&latest) > update::version(&current);
        Ok(json!({ "current": current, "latest": latest, "newer": newer }))
    })
    .await
}

#[tauri::command]
pub async fn update_get(app: State<'_, App>) -> Result<String, String> {
    let folder = app.0.clone();
    away(move || {
        let release = github::latest()?;
        if update::version(&release.tag) <= installed(&folder).and_then(|v| update::version(&v)) {
            return Err("There is nothing newer.".into());
        }
        github::stage(&folder, &release)?;
        Ok(release.tag)
    })
    .await
}

/// Closes the app and opens it again, which puts a waiting download in place.
#[tauri::command]
pub fn update_restart(handle: AppHandle) -> Result<(), String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    Command::new(exe).env_remove(VERIFY).spawn().map_err(|e| e.to_string())?;
    handle.exit(0);
    Ok(())
}

/// The page is up. Says how the last update went, once.
#[tauri::command]
pub fn update_ready(app: State<App>) -> Option<Value> {
    let work = app.0.join(update::WORK);
    if !work.is_dir() {
        return None;
    }
    if update::pending(&app.0) {
        let _ = fs::write(work.join("ready"), "");
    }
    let path = work.join("report.json");
    let found = fs::read(&path).ok().and_then(|b| serde_json::from_slice(&b).ok());
    let _ = fs::remove_file(path);
    found
}

/// Gathers what you changed or added, and says what on GitHub an upload of it could write over.
#[tauri::command]
pub async fn send_collect(app: State<'_, App>) -> Result<Value, String> {
    let folder = app.0.clone();
    let current = installed(&folder).ok_or("This copy wasn’t installed from a release, so what you changed can’t be told.")?;
    away(move || {
        let manifest = github::manifest(&folder.join("manifest.json")).ok_or("The list of this release’s files can’t be read.")?;
        let files = update::gather(&folder, &manifest, github::sha256).map_err(|e| format!("The files couldn’t be gathered: {e}"))?;
        if files.is_empty() {
            return Ok(json!({ "files": files }));
        }
        let kept: Vec<String> = kept_before(&folder).into_iter().filter(|f| files.contains(f)).collect();
        let found = github::latest().and_then(|r| Ok((r.tag, github::moved_since(&current)?)));
        Ok(match found {
            Ok((latest, moved)) => {
                let newer = (update::version(&latest) > update::version(&current)).then_some(latest);
                let both: Vec<&String> = files.iter().filter(|f| moved.as_ref().is_some_and(|m| m.contains(&format!("app/{f}")))).collect();
                json!({ "files": files, "newer": newer, "moved": moved.is_some(), "both": both, "kept": kept })
            }
            // Without an answer from GitHub nothing is known to be safe, and it is said.
            Err(why) => json!({ "files": files, "unchecked": why, "kept": kept }),
        })
    })
    .await
}

/// Opens the gathered folder and GitHub's upload page. Nothing is sent by the app itself.
#[tauri::command]
pub fn send_open(app: State<App>) -> Result<(), String> {
    let folder = app.0.join(update::SEND);
    // Explorer opens a web address in your default browser.
    for what in [folder.into_os_string(), github::upload_page().into()] {
        Command::new("explorer").arg(what).spawn().map_err(|e| e.to_string())?;
    }
    Ok(())
}
