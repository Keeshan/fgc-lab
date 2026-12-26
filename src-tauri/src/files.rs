//! File access, limited to the app folder beside the exe (R141). The page's side is app/js/core/files.js.
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};

const TEMP: &str = ".writing";

/// The full path of `rel` under `root`, or None when it would reach anything else.
pub fn resolve(root: &Path, rel: &str) -> Option<PathBuf> {
    let mut out = root.to_path_buf();
    for part in rel.split('/') {
        // No "..", no drive letters or streams, no backslashes, nothing Windows would rename.
        if part.is_empty() || part.ends_with('.') || part.ends_with(' ') || part.contains(['\\', ':', '\0']) {
            return None;
        }
        out.push(part);
    }
    // A link inside the folder that leads out of it is refused too.
    let real_root = root.canonicalize().ok()?;
    let mut there = out.as_path();
    while there.symlink_metadata().is_err() {
        there = there.parent()?;
    }
    there.canonicalize().ok()?.starts_with(real_root).then_some(out)
}

pub fn read(root: &Path, rel: &str) -> Result<Option<String>, String> {
    match resolve(root, rel) {
        Some(path) if path.is_file() => fs::read_to_string(path).map(Some).map_err(|e| e.to_string()),
        _ => Ok(None),
    }
}

/// Every file under a folder, as paths from the app folder.
pub fn list(root: &Path, rel: &str) -> Result<Vec<String>, String> {
    let mut found = Vec::new();
    if let Some(dir) = resolve(root, rel).filter(|d| d.is_dir()) {
        walk(&dir, rel, &mut found).map_err(|e| e.to_string())?;
    }
    found.sort();
    Ok(found)
}

fn walk(dir: &Path, at: &str, found: &mut Vec<String>) -> std::io::Result<()> {
    for entry in fs::read_dir(dir)? {
        let entry = entry?;
        let name = entry.file_name().to_string_lossy().into_owned();
        let kind = entry.file_type()?;
        if kind.is_dir() {
            walk(&entry.path(), &format!("{at}/{name}"), found)?;
        } else if kind.is_file() && !name.ends_with(TEMP) {
            found.push(format!("{at}/{name}"));
        }
    }
    Ok(())
}

/// Written beside the file and then moved over it, so a crash never leaves half a file.
pub fn write(root: &Path, rel: &str, text: &str) -> Result<(), String> {
    let path = resolve(root, rel).ok_or("outside the app folder")?;
    let parent = path.parent().ok_or("outside the app folder")?;
    fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    let mut temp = path.clone().into_os_string();
    temp.push(TEMP);
    // Whatever is left there is taken away, never written through: it could be a link to a file outside.
    match fs::remove_file(&temp) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => return Err(e.to_string()),
        _ => {}
    }
    fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&temp)
        .and_then(|mut file| file.write_all(text.as_bytes()))
        .and_then(|_| fs::rename(&temp, &path))
        .map_err(|e| e.to_string())
}

pub fn remove(root: &Path, rel: &str) -> Result<(), String> {
    let path = resolve(root, rel).ok_or("outside the app folder")?;
    match fs::remove_file(path) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.to_string()),
        _ => Ok(()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn folder(name: &str) -> PathBuf {
        let base = std::env::temp_dir().join(format!("fgc-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        fs::create_dir_all(base.join("app")).unwrap();
        base
    }

    #[test]
    fn r141_nothing_outside_the_app_folder_is_reached() {
        let base = folder("outside");
        let app = base.join("app");
        fs::write(base.join("secret.txt"), "s").unwrap();
        for bad in ["../secret.txt", "js/../../secret.txt", "/etc/passwd", "C:/x", "a\\..\\x", "x:stream", "", "a//b", "... /x", ".. "] {
            assert!(resolve(&app, bad).is_none(), "{bad:?}");
            assert_eq!(read(&app, bad).unwrap(), None, "{bad:?}");
            assert!(list(&app, bad).unwrap().is_empty(), "{bad:?}");
            assert!(write(&app, bad, "x").is_err(), "{bad:?}");
            assert!(remove(&app, bad).is_err(), "{bad:?}");
        }
        assert_eq!(fs::read_to_string(base.join("secret.txt")).unwrap(), "s");
        fs::remove_dir_all(base).unwrap();
    }

    #[test]
    fn r141_a_link_planted_as_the_temporary_file_is_not_written_through() {
        let base = folder("planted");
        let app = base.join("app");
        fs::write(base.join("secret.txt"), "s").unwrap();
        fs::hard_link(base.join("secret.txt"), app.join("a.js.writing")).unwrap();
        write(&app, "a.js", "new").unwrap();
        assert_eq!(fs::read_to_string(base.join("secret.txt")).unwrap(), "s");
        assert_eq!(fs::read_to_string(app.join("a.js")).unwrap(), "new");
        fs::remove_dir_all(base).unwrap();
    }

    #[test]
    fn files_are_written_listed_read_and_removed() {
        let base = folder("inside");
        let app = base.join("app");
        write(&app, "js/packs/a/game.js", "one").unwrap();
        write(&app, "js/packs/a/game.js", "two").unwrap();
        assert_eq!(list(&app, "js/packs").unwrap(), ["js/packs/a/game.js"]);
        assert_eq!(read(&app, "js/packs/a/game.js").unwrap().as_deref(), Some("two"));
        remove(&app, "js/packs/a/game.js").unwrap();
        remove(&app, "js/packs/a/game.js").unwrap();
        assert_eq!(read(&app, "js/packs/a/game.js").unwrap(), None);
        fs::remove_dir_all(base).unwrap();
    }
}
