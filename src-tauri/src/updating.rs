//! The Update button's side of the app: what the page may ask for, and putting a download in place at start.

use crate::{github, update, App};
use serde_json::{json, Value};
use std::fs;
use std::path::Path;
use std::process::Command;
use std::sync::Mutex;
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
    /// A reset left the app half swapped and it can't be put back yet: say so and stop.
    Stuck,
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
    if let Some(installed) = github::manifest(&app.join("manifest.json")) {
        all = update::still_yours(app, all, &installed, github::sha256);
    }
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

/// The same for a reset, whose app/ folder moves: the lock is beside it.
fn reset_lock(app: &Path) -> Option<fs::File> {
    let mut how = fs::OpenOptions::new();
    how.create(true).write(true);
    #[cfg(windows)]
    std::os::windows::fs::OpenOptionsExt::share_mode(&mut how, 0);
    how.open(app.with_file_name(update::RESET_LOCK)).ok()
}

fn open_again(exe: &Path) {
    let _ = Command::new(exe).env_remove(VERIFY).spawn();
}

/// Opens the app and waits for it to say it is up. False, with it closed again, where it doesn't.
fn opens(exe: &Path, ready: &Path) -> bool {
    let _ = fs::remove_file(ready);
    let Ok(mut child) = Command::new(exe).env(VERIFY, "1").spawn() else { return false };
    let until = Instant::now() + PATIENCE;
    while Instant::now() < until {
        if ready.is_file() {
            return true;
        }
        if !matches!(child.try_wait(), Ok(None)) {
            break;
        }
        std::thread::sleep(Duration::from_millis(250));
    }
    let _ = child.kill();
    let _ = child.wait();
    false
}

/// Finishes or undoes a reset that was cut off, and starts one that was asked for. Run before anything looks
/// inside app/, which a cut-off reset may have left missing.
pub fn reset_on_start(app: &Path, exe: &Path) -> Start {
    let next = reset_step(app, exe);
    // Nothing of the app is kept outside app/ (R143). One another start holds can't be deleted, and isn't.
    let _ = fs::remove_file(app.with_file_name(update::RESET_LOCK));
    next
}

fn reset_step(app: &Path, exe: &Path) -> Start {
    if std::env::var_os(VERIFY).is_some() {
        return Start::Run;
    }
    let ready = app.with_file_name(update::RESET_READY);
    let go = app.join(update::WORK).join("reset.go");
    if !update::reset_pending(app) && !update::reset_leftover(app) && !go.is_file() {
        return Start::Run;
    }
    let Some(held) = reset_lock(app) else { return Start::Leave };
    if update::reset_pending(app) {
        let finished = if ready.is_file() { update::reset_commit(app) } else { update::reset_undo(app, exe) };
        if finished.is_ok() && !ready.is_file() && app.join(update::WORK).is_dir() {
            report(app, json!({ "failed": "The reset didn’t finish. Everything is as it was." }));
        }
        // Opening again would only fail the same way, over and over.
        if finished.is_err() {
            return Start::Stuck;
        }
        let _ = fs::remove_file(&ready);
        // The program on disk may not be the one running.
        drop(held);
        open_again(exe);
        return Start::Leave;
    }
    update::reset_sweep(app);
    // Taken away first: a reset is tried once, so a failure can never go round and round.
    if fs::remove_file(&go).is_err() {
        return Start::Run;
    }
    if update::reset_swap(app, exe, &app.join(update::WORK).join("reset")).is_ok() && opens(exe, &ready) {
        let _ = update::reset_commit(app);
        return Start::Leave;
    }
    let mut back = false;
    for _ in 0..20 {
        back = update::reset_undo(app, exe).is_ok();
        if back {
            break;
        }
        std::thread::sleep(Duration::from_millis(500));
    }
    if !back {
        return Start::Stuck;
    }
    let _ = fs::create_dir_all(app.join(update::WORK));
    report(app, json!({ "failed": "The reset didn’t work, so everything is as it was." }));
    drop(held);
    open_again(exe);
    Start::Leave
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
    let name = update::label(&new.version, new.commit.as_deref());
    let kept = match update::apply(app, exe, &old, &new, github::sha256) {
        Ok(kept) => {
            report(app, json!({ "version": name, "kept": kept }));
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
    if opens(exe, &work.join("ready")) {
        remember(app, &kept);
        let _ = update::finish(app);
        return Start::Leave;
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
    report(app, json!({ "failed": format!("{name} didn’t open properly, {so}.") }));
    drop(held);
    open_again(exe);
    Start::Leave
}

async fn away<T: Send + 'static>(work: impl FnOnce() -> Result<T, String> + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(work).await.map_err(|e| e.to_string())?
}

fn installed(app: &Path) -> Option<github::Manifest> {
    github::manifest(&app.join("manifest.json"))
}

/// What the last check found, so that the download is of exactly that commit of main.
static FOUND: Mutex<Option<(update::Plan, Option<github::Head>, github::Release)>> = Mutex::new(None);

#[tauri::command]
pub async fn update_check(app: State<'_, App>) -> Result<Value, String> {
    let folder = app.0.clone();
    let current = installed(&folder).ok_or("This copy wasn’t installed from a release, so it can’t update itself.")?;
    away(move || {
        let release = github::latest()?;
        let newer = update::version(&release.tag) > update::version(&current.version);
        let (plan, head) = match github::head() {
            Ok(head) => {
                // Asked for only when main was written for another exe than yours.
                let released = if current.exe == head.exe { None } else { Some(github::exe_of(&release)?) };
                let differs = update::differs(&folder, &current, &head.files);
                (update::plan(&current.exe, &head.exe, released.as_deref(), newer, differs), Some(head))
            }
            // A main this version can't read, laid out anew say, still leaves the release to take.
            Err(_) if newer => (update::Plan::Release, None),
            Err(why) => return Err(why),
        };
        let latest = match (&plan, &head) {
            (update::Plan::Release, _) | (_, None) => release.tag.clone(),
            (_, Some(head)) => update::label(&release.tag, Some(&head.commit)),
        };
        let said = json!({
            "current": update::label(&current.version, current.commit.as_deref()),
            "latest": latest,
            "newer": matches!(plan, update::Plan::Main(_) | update::Plan::Release),
            "waiting": plan == update::Plan::Wait,
        });
        *FOUND.lock().map_err(|e| e.to_string())? = Some((plan, head, release));
        Ok(said)
    })
    .await
}

#[tauri::command]
pub async fn update_get(app: State<'_, App>) -> Result<String, String> {
    let folder = app.0.clone();
    away(move || {
        let found = FOUND.lock().map_err(|e| e.to_string())?.take();
        let (plan, head, release) = found.ok_or("Tap Update again.")?;
        let current = installed(&folder).ok_or("The list of this copy’s files can’t be read.")?;
        match plan {
            update::Plan::Main(with_exe) => {
                let head = head.ok_or("Tap Update again.")?;
                github::stage_main(&folder, &current, &head, &release, with_exe)?;
                Ok(update::label(&release.tag, Some(&head.commit)))
            }
            update::Plan::Release => {
                github::stage(&folder, &release)?;
                Ok(release.tag)
            }
            _ => Err("There is nothing newer.".into()),
        }
    })
    .await
}

/// Downloads a fresh app. The restart puts it in place of yours.
#[tauri::command]
pub async fn reset_get(app: State<'_, App>) -> Result<(), String> {
    let folder = app.0.clone();
    if update::reset_leftover(&folder) {
        return Err("The last reset isn’t cleared away yet. Close the app, open it and try again.".into());
    }
    away(move || github::stage_reset(&folder)).await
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
    if update::reset_pending(&app.0) {
        let _ = fs::write(app.0.with_file_name(update::RESET_READY), "");
    }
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
        let files = update::gather(&folder, &current, github::sha256).map_err(|e| format!("The files couldn’t be gathered: {e}"))?;
        if files.is_empty() {
            return Ok(json!({ "files": files }));
        }
        let kept: Vec<String> = kept_before(&folder).into_iter().filter(|f| files.contains(f)).collect();
        let found = github::latest().and_then(|r| Ok((r.tag, github::moved_since(current.commit.as_deref().unwrap_or(&current.version))?)));
        Ok(match found {
            Ok((latest, moved)) => {
                let newer = (update::version(&latest) > update::version(&current.version)).then_some(latest);
                let both: Vec<&String> = files.iter().filter(|f| moved.as_ref().is_some_and(|m| m.contains(&format!("src/{f}")))).collect();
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
