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
    let Some(_held) = lock(app) else { return Start::Leave };
    // An update that was cut off: kept if the new app had opened, else undone.
    if update::pending(app) {
        if work.join("ready").is_file() {
            let _ = update::finish(app);
        } else {
            let undone = update::rollback(app, exe);
            report(app, json!({ "failed": "The last update didn't finish. The version you had is back." }));
            // The exe on disk may not be the one running.
            if undone.is_ok() {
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
    match update::apply(app, exe, &old, &new, github::sha256) {
        Ok(kept) => report(app, json!({ "version": new.version, "kept": kept })),
        Err(e) => {
            let _ = update::rollback(app, exe);
            report(app, json!({ "failed": format!("The update couldn't be installed, so nothing changed: {e}") }));
            open_again(exe);
            return Start::Leave;
        }
    }
    // The new app is opened and watched. Unless it says it is up, everything goes back.
    let _ = fs::remove_file(work.join("ready"));
    let started = Command::new(exe).env(VERIFY, "1").spawn();
    if let Ok(mut child) = started {
        let until = Instant::now() + PATIENCE;
        while Instant::now() < until {
            if work.join("ready").is_file() {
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
    // Windows holds on to a program's file for a moment after it has gone.
    for _ in 0..20 {
        if update::rollback(app, exe).is_ok() {
            break;
        }
        std::thread::sleep(Duration::from_millis(500));
    }
    report(app, json!({ "failed": format!("{} didn't open properly, so the version you had is back.", new.version) }));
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
    let current = installed(&app.0).ok_or("This copy wasn't installed from a release, so it can't update itself.")?;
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
