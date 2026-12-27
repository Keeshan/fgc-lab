//! The Windows app: a window over the app folder beside the exe. Everything it shows is loaded from that folder
//! when it is opened, so only a change here needs a new exe. It keeps nothing outside that folder.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod files;
mod github;
mod update;
mod updating;

use std::path::PathBuf;
use tauri::http::{header, Response, StatusCode};
use tauri::{Manager, State, WebviewUrl, WebviewWindowBuilder};

pub struct App(pub PathBuf);

#[tauri::command]
fn list(app: State<App>, path: String) -> Result<Vec<String>, String> {
    files::list(&app.0, &path)
}
#[tauri::command]
fn read(app: State<App>, path: String) -> Result<Option<String>, String> {
    files::read(&app.0, &path)
}
#[tauri::command]
fn write(app: State<App>, path: String, text: String) -> Result<(), String> {
    files::write(&app.0, &path, &text)
}
#[tauri::command]
fn remove(app: State<App>, path: String) -> Result<(), String> {
    files::remove(&app.0, &path)
}

const HOME: &str = if cfg!(windows) { "http://fgc.localhost/index.html" } else { "fgc://localhost/index.html" };

fn kind(path: &str) -> &'static str {
    match path.rsplit('.').next() {
        Some("html") => "text/html; charset=utf-8",
        Some("js") => "text/javascript; charset=utf-8",
        Some("css") => "text/css; charset=utf-8",
        _ => "application/octet-stream",
    }
}

fn missing(folder: &std::path::Path) {
    let said = format!(
        "The app folder isn't beside this program.\n\nPut fgc-lab.exe in the folder that holds \"app\". Looked for:\n{}",
        folder.join("index.html").display()
    );
    tell(&said);
}

fn tell(said: &str) {
    #[cfg(windows)]
    unsafe {
        use windows_sys::Win32::UI::WindowsAndMessaging::{MessageBoxW, MB_ICONERROR, MB_OK};
        let wide = |s: &str| s.encode_utf16().chain([0]).collect::<Vec<u16>>();
        MessageBoxW(std::ptr::null_mut(), wide(said).as_ptr(), wide("FGC Lab").as_ptr(), MB_OK | MB_ICONERROR);
    }
    eprintln!("{said}");
}

fn main() {
    let exe = std::env::current_exe().expect("where this program is");
    let folder = exe.parent().expect("the program's folder").join("app");
    // A reset swaps the whole folder, so it comes before anything looks in it.
    match updating::reset_on_start(&folder, &exe) {
        updating::Start::Leave => return,
        updating::Start::Stuck => {
            tell("The reset couldn’t be finished or undone, because something is holding the app’s files.\n\nClose anything using the app folder, then open the app again.");
            std::process::exit(1);
        }
        updating::Start::Run => {}
    }
    // Checked before anything starts, so that nothing is created (R142).
    if !folder.join("index.html").is_file() {
        missing(&folder);
        std::process::exit(1);
    }
    // A downloaded release is put in place before anything is loaded from the folder.
    if updating::on_start(&folder, &exe) == updating::Start::Leave {
        return;
    }
    let served = folder.clone();
    tauri::Builder::default()
        .manage(App(folder.clone()))
        .register_uri_scheme_protocol("fgc", move |_, request| {
            // The app's own file names need no decoding.
            let path = request.uri().path().trim_start_matches('/');
            let found = files::resolve(&served, path).and_then(|p| std::fs::read(p).ok());
            let (status, body) = match found {
                Some(body) => (StatusCode::OK, body),
                None => (StatusCode::NOT_FOUND, Vec::new()),
            };
            Response::builder()
                .status(status)
                .header(header::CONTENT_TYPE, kind(path))
                // A changed file shows the next time the app is opened.
                .header(header::CACHE_CONTROL, "no-store")
                .body(body)
                .expect("a response")
        })
        .invoke_handler(tauri::generate_handler![
            list,
            read,
            write,
            remove,
            updating::update_check,
            updating::update_get,
            updating::update_restart,
            updating::reset_get,
            updating::update_ready,
            updating::send_collect,
            updating::send_open
        ])
        .setup(move |app| {
            let url = WebviewUrl::CustomProtocol(HOME.parse()?);
            let window = WebviewWindowBuilder::new(app.app_handle(), "main", url)
                .title("FGC Lab")
                .inner_size(1200.0, 850.0)
                // The web view's own storage stays in the app folder too (R143).
                .data_directory(folder.join(".app-data"))
                // Only the app's own page is ever shown.
                .on_navigation(|url| url.as_str().starts_with(HOME.trim_end_matches("index.html")));
            // For tests/e2e/windows.js only: it drives the window through this port. Unset, there is no port.
            // The first flags are the ones the window has anyway, which giving any argument would replace.
            let window = match std::env::var("FGC_LAB_TEST_PORT").ok().and_then(|p| p.parse::<u16>().ok()) {
                Some(port) => window.additional_browser_args(&format!(
                    "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --remote-debugging-port={port}"
                )),
                None => window,
            };
            window.build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("the app could not start");
}
