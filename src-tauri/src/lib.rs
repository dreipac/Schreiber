// Drucken, PDF und die Einrichtung der WebView sprechen sie direkt an und sind deshalb je System eigener Code
#[cfg_attr(target_os = "windows", path = "desktop_windows.rs")]
mod desktop;
#[cfg(target_os = "windows")]
mod webview2;
// Nur WebKitGTK braucht Wörterbücher von Schreiber; Windows bringt die Rechtschreibprüfung mit
#[cfg(target_os = "linux")]
mod dictionaries;

use std::fs::{self, File, TryLockError};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use tauri::ipc::{InvokeBody, Request};
use tauri::{AppHandle, Manager};

/// Papiermaße in Punkt, die sich drucken lassen
fn check_paper(width: f64, height: f64) -> Result<(), String> {
    if (72.0..=14400.0).contains(&width) && (72.0..=14400.0).contains(&height) {
        Ok(())
    } else {
        Err("Dieses Papierformat lässt sich nicht drucken.".into())
    }
}

/// Liest eine Datei als rohe Bytes (kein JSON, auch große Dateien sind schnell). Fehler kommen als lesbarer deutscher
/// Text zurück. Schreiber-Dokumente (UTF-8-Text) und Word-Dateien (ZIP) werden beide so gelesen.
#[tauri::command]
fn read_file(path: String) -> Result<tauri::ipc::Response, String> {
    fs::read(&path)
        .map(tauri::ipc::Response::new)
        .map_err(|e| format!("Die Datei konnte nicht gelesen werden: {e}"))
}

/// Schreibt Bytes in eine Datei. Die Bytes kommen als roher Anfragekörper (kein JSON, auch große Dateien sind schnell),
/// der Pfad steht im Kopf `path` (URL-kodiert). Es wird erst in eine Nachbardatei geschrieben und dann umbenannt, damit
/// eine bestehende Datei bei einem Fehler (Platte voll, Absturz) nicht halb überschrieben zurückbleibt.
#[tauri::command]
fn write_file(request: Request<'_>) -> Result<(), String> {
    let InvokeBody::Raw(data) = request.body() else {
        return Err("Es wurden keine Daten übergeben.".into());
    };
    let path = request
        .headers()
        .get("path")
        .and_then(|v| v.to_str().ok())
        .map(decode_path)
        .ok_or("Es wurde kein Dateipfad übergeben.")?;

    write_atomic(&PathBuf::from(&path), data)
}

/// Erst in eine Nachbardatei schreiben, dann umbenennen
fn write_atomic(target: &Path, data: &[u8]) -> Result<(), String> {
    let tmp = temp_sibling(target);
    fs::write(&tmp, data).map_err(|e| format!("Die Datei konnte nicht geschrieben werden: {e}"))?;
    fs::rename(&tmp, target).map_err(|e| {
        let _ = fs::remove_file(&tmp);
        format!("Die Datei konnte nicht gespeichert werden: {e}")
    })
}

/// Ein Ordner unter den Daten der Anwendung (~/.local/share/com.armin.schreiber/…)
fn data_dir(app: &AppHandle, name: &str) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| format!("Kein Ordner für die Daten der Anwendung: {e}"))?.join(name);
    fs::create_dir_all(&dir).map_err(|e| format!("Der Ordner {} konnte nicht angelegt werden: {e}", dir.display()))?;
    Ok(dir)
}

/// Die Datei, mit der Schreiber gestartet wurde (Doppelklick im Dateimanager, "Öffnen mit")
#[tauri::command]
fn startup_file() -> Option<String> {
    let arg = std::env::args_os().nth(1)?;
    let path = std::path::absolute(path_from_arg(&arg)).ok()?;
    path.is_file().then(|| path.to_string_lossy().into_owned())
}

/// Der Pfad aus dem Argument beim Start. Dateimanager übergeben ihn je nach Eintrag im Startmenü (`%f` oder `%u`) als Pfad
/// oder als Adresse "file:///home/…/Brief%20neu.docx", mit %-Folgen für Leerzeichen und Umlaute.
fn path_from_arg(arg: &std::ffi::OsStr) -> PathBuf {
    let text = arg.to_string_lossy();
    let Some(rest) = text.strip_prefix("file://") else {
        return PathBuf::from(arg);
    };
    // "file://localhost/pfad" und "file:///pfad": hinter dem Rechnernamen beginnt der Pfad
    let rest = rest.strip_prefix("localhost").unwrap_or(rest);
    let decoded = decode_path(rest);
    // Windows: "/C:/Users/…" ist "C:/Users/…"
    let bytes = decoded.as_bytes();
    if bytes.len() > 2 && bytes[0] == b'/' && bytes[1].is_ascii_alphabetic() && bytes[2] == b':' {
        return PathBuf::from(&decoded[1..]);
    }
    PathBuf::from(decoded)
}

/// Ob Schreiber sich selbst aktualisieren kann: als Setup unter Windows und als AppImage unter Linux. Ein Paket aus apt, dnf
/// oder pacman liegt im System; das aktualisiert der Paketmanager, Schreiber weist dann nur auf die neue Version hin.
#[tauri::command]
fn can_self_update() -> bool {
    can_update_in_place(std::env::var_os("APPIMAGE").is_some())
}

fn can_update_in_place(running_as_appimage: bool) -> bool {
    cfg!(target_os = "windows") || running_as_appimage
}

/// Nur Web und E-Mail: Alles andere (Dateien, Programme) darf ein Link in einem Dokument nicht starten
fn is_safe_url(url: &str) -> bool {
    let lower = url.to_ascii_lowercase();
    ["http://", "https://", "mailto:", "tel:"].iter().any(|scheme| lower.starts_with(scheme)) && !url.chars().any(|c| c.is_control() || c.is_whitespace())
}

/// Öffnet eine Adresse aus dem Dokument im Programm, das das System dafür eingerichtet hat
#[tauri::command]
fn open_url(url: String) -> Result<(), String> {
    if !is_safe_url(&url) {
        return Err("Schreiber öffnet nur Web- und E-Mail-Adressen.".into());
    }
    let (program, args): (&str, &[&str]) = if cfg!(target_os = "windows") {
        ("rundll32", &["url.dll,FileProtocolHandler"])
    } else if cfg!(target_os = "macos") {
        ("open", &[])
    } else {
        ("xdg-open", &[])
    };
    let mut child = std::process::Command::new(program).args(args).arg(&url).spawn().map_err(|e| format!("Die Adresse ließ sich nicht öffnen: {e}"))?;
    // Damit kein beendeter Prozess liegen bleibt
    std::thread::spawn(move || child.wait());
    Ok(())
}

fn now_millis() -> u128 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0)
}

/// Kopiert eine Datei in den Sicherungsordner, bevor Schreiber sie zum ersten Mal überschreibt. Gibt den Pfad der Kopie zurück.
#[tauri::command]
fn backup_file(app: AppHandle, path: String) -> Result<String, String> {
    let source = PathBuf::from(&path);
    let name = source.file_name().map(|n| n.to_string_lossy().into_owned()).ok_or("Das ist kein Dateiname.")?;
    let target = data_dir(&app, "backups")?.join(format!("{}-{name}", now_millis()));
    fs::copy(&source, &target).map_err(|e| format!("Das Original konnte nicht gesichert werden: {e}"))?;
    Ok(target.to_string_lossy().into_owned())
}

// ---- Automatisches Sichern ---------------------------------------------------------------------------
// Jedes laufende Schreiber sichert seinen ungespeicherten Stand in "<Prozessnummer>.json". Bleibt so eine Datei liegen,
// obwohl der Prozess nicht mehr läuft, ist er abgestürzt oder wurde beendet: beim nächsten Start wird sie angeboten.

#[derive(serde::Serialize)]
struct Orphan {
    file: String,
    content: String,
}

#[tauri::command]
fn recovery_write(app: AppHandle, request: Request<'_>) -> Result<(), String> {
    let InvokeBody::Raw(data) = request.body() else {
        return Err("Es wurden keine Daten übergeben.".into());
    };
    write_atomic(&data_dir(&app, "recovery")?.join(format!("{}.json", std::process::id())), data)
}

#[tauri::command]
fn recovery_clear(app: AppHandle) -> Result<(), String> {
    let file = data_dir(&app, "recovery")?.join(format!("{}.json", std::process::id()));
    match fs::remove_file(file) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(format!("Die Sicherung konnte nicht entfernt werden: {e}")),
        _ => Ok(()),
    }
}

/// Jedes laufende Schreiber hält "<Prozessnummer>.lock" gesperrt. Die Sperre endet mit dem Prozess, auch bei einem Absturz.
fn hold_lock(dir: &Path, pid: u32) -> std::io::Result<File> {
    let file = File::options().create(true).write(true).truncate(false).open(dir.join(format!("{pid}.lock")))?;
    file.try_lock()?;
    Ok(file)
}

/// Läuft unter dieser Nummer noch ein Schreiber?
fn is_running(dir: &Path, pid: u32) -> bool {
    let Ok(file) = File::open(dir.join(format!("{pid}.lock"))) else {
        return false;
    };
    matches!(file.try_lock(), Err(TryLockError::WouldBlock))
}

/// Sperrdateien beendeter Prozesse wegräumen
fn remove_stale_locks(dir: &Path, own: u32) {
    for entry in fs::read_dir(dir).into_iter().flatten().flatten() {
        let name = entry.file_name();
        let pid = name.to_str().and_then(|n| n.strip_suffix(".lock")).and_then(|n| n.parse::<u32>().ok());
        if pid.is_some_and(|pid| pid != own && !is_running(dir, pid)) {
            let _ = fs::remove_file(entry.path());
        }
    }
}

/// Die liegen gebliebenen Sicherungen. Sie werden dabei in "orphan-…" umbenannt, damit sie niemand mehr überschreibt
/// (auch die eigene Nummer zählt dazu: beim Start ist eine Datei mit ihr der Stand von vor einem Neuladen des Fensters).
fn claim_orphans(dir: &Path, own: u32, running: impl Fn(u32) -> bool) -> Vec<Orphan> {
    let mut names: Vec<String> = fs::read_dir(dir)
        .map(|entries| entries.filter_map(|e| e.ok()).filter_map(|e| e.file_name().into_string().ok()).collect())
        .unwrap_or_default();
    names.sort();
    let mut out = Vec::new();
    for name in names {
        let Some(stem) = name.strip_suffix(".json") else { continue };
        let file = if stem.starts_with("orphan-") {
            name.clone()
        } else {
            match stem.parse::<u32>() {
                Ok(pid) if pid == own || !running(pid) => {
                    let claimed = format!("orphan-{}-{pid}.json", now_millis());
                    if fs::rename(dir.join(&name), dir.join(&claimed)).is_err() {
                        continue;
                    }
                    claimed
                }
                _ => continue,
            }
        };
        if let Ok(content) = fs::read_to_string(dir.join(&file)) {
            out.push(Orphan { file, content });
        }
    }
    out
}

#[tauri::command]
fn recovery_orphans(app: AppHandle) -> Result<Vec<Orphan>, String> {
    let dir = data_dir(&app, "recovery")?;
    let orphans = claim_orphans(&dir, std::process::id(), |pid| is_running(&dir, pid));
    remove_stale_locks(&dir, std::process::id());
    Ok(orphans)
}

#[tauri::command]
fn recovery_remove(app: AppHandle, file: String) -> Result<(), String> {
    // nur Namen aus recovery_orphans, keine Pfade
    if !file.starts_with("orphan-") || file.contains(['/', '\\']) {
        return Err("Das ist keine Sicherung.".into());
    }
    fs::remove_file(data_dir(&app, "recovery")?.join(file)).map_err(|e| format!("Die Sicherung konnte nicht entfernt werden: {e}"))
}

fn temp_sibling(target: &Path) -> PathBuf {
    let name = target
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_else(|| "datei".into());
    target.with_file_name(format!(".{name}.schreiber-tmp"))
}

/// Wie `decodeURIComponent` in JavaScript: %XX-Folgen sind UTF-8-Bytes
fn decode_path(encoded: &str) -> String {
    let bytes = encoded.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            let hex = std::str::from_utf8(&bytes[i + 1..i + 3]).ok();
            if let Some(v) = hex.and_then(|h| u8::from_str_radix(h, 16).ok()) {
                out.push(v);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let context = tauri::generate_context!();
    #[cfg(target_os = "linux")]
    dictionaries::make_available(&context.config().identifier);
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .setup(|app| {
            // Die Sperre gilt, solange die App läuft (siehe is_running)
            match data_dir(app.handle(), "recovery").map(|dir| hold_lock(&dir, std::process::id())) {
                Ok(Ok(lock)) => {
                    app.manage(lock);
                }
                _ => eprintln!("Die Sperrdatei für die automatische Sicherung ließ sich nicht anlegen."),
            }
            if let Some(window) = app.get_webview_window("main") {
                desktop::set_up(&window)?;
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            read_file,
            write_file,
            backup_file,
            recovery_write,
            recovery_clear,
            recovery_orphans,
            recovery_remove,
            startup_file,
            open_url,
            can_self_update,
            desktop::print_document
        ])
        .run(context)
        .expect("Schreiber konnte nicht gestartet werden");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn updates_itself_only_as_setup_or_appimage() {
        // Unter Windows immer (Setup); unter Linux nur als AppImage, nicht als Paket der Distribution
        assert_eq!(can_update_in_place(true), true);
        assert_eq!(can_update_in_place(false), cfg!(target_os = "windows"));
    }

    #[test]
    fn takes_paths_and_file_addresses_from_the_start_argument() {
        use std::ffi::OsStr;
        assert_eq!(path_from_arg(OsStr::new("/home/armin/Brief.docx")), PathBuf::from("/home/armin/Brief.docx"));
        assert_eq!(path_from_arg(OsStr::new("file:///home/armin/Brief%20f%C3%BCr%20Anna.docx")), PathBuf::from("/home/armin/Brief für Anna.docx"));
        assert_eq!(path_from_arg(OsStr::new("file://localhost/home/armin/a.schreiber")), PathBuf::from("/home/armin/a.schreiber"));
        assert_eq!(path_from_arg(OsStr::new("file:///C:/Users/armin/a.docx")), PathBuf::from("C:/Users/armin/a.docx"));
    }

    #[test]
    fn decodes_umlauts_and_spaces() {
        assert_eq!(decode_path("%2Fhome%2Farmin%2FDokumente%2FBrief%20f%C3%BCr%20Anna.schreiber"), "/home/armin/Dokumente/Brief für Anna.schreiber");
    }

    #[test]
    fn offers_only_recoveries_of_processes_that_are_gone() {
        let dir = std::env::temp_dir().join(format!("schreiber-test-{}-{}", std::process::id(), now_millis()));
        fs::create_dir_all(&dir).unwrap();
        for name in ["10.json", "20.json", "30.json", "orphan-1-5.json", "notiz.txt"] {
            fs::write(dir.join(name), name).unwrap();
        }
        // 10 läuft noch, 20 nicht mehr, 30 ist die eigene Nummer (Stand von vor einem Neuladen)
        let found = claim_orphans(&dir, 30, |pid| pid == 10 || pid == 30);
        let mut contents: Vec<&str> = found.iter().map(|o| o.content.as_str()).collect();
        contents.sort();
        assert_eq!(contents, ["20.json", "30.json", "orphan-1-5.json"]);
        assert!(found.iter().all(|o| o.file.starts_with("orphan-")));
        assert!(dir.join("10.json").exists() && !dir.join("20.json").exists() && !dir.join("30.json").exists());
        // beim nächsten Mal sind es dieselben
        assert_eq!(claim_orphans(&dir, 30, |_| false).len(), 4);
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn knows_which_schreiber_is_still_running() {
        let dir = std::env::temp_dir().join(format!("schreiber-lock-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let lock = hold_lock(&dir, 10).unwrap();
        assert!(is_running(&dir, 10));
        assert!(!is_running(&dir, 20));
        remove_stale_locks(&dir, 30);
        assert!(dir.join("10.lock").exists());
        drop(lock);
        assert!(!is_running(&dir, 10));
        remove_stale_locks(&dir, 30);
        assert!(!dir.join("10.lock").exists());
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn opens_only_web_and_mail_addresses() {
        assert!(is_safe_url("https://example.org/a?b=1&c=2"));
        assert!(is_safe_url("mailto:a@b.ch"));
        for url in ["file:///etc/passwd", "javascript:alert(1)", "/usr/bin/foo", "-h", "https://a b", "https://a\nb"] {
            assert!(!is_safe_url(url), "{url}");
        }
    }

    #[test]
    fn keeps_plain_paths_and_stray_percent() {
        assert_eq!(decode_path("/tmp/a.txt"), "/tmp/a.txt");
        assert_eq!(decode_path("/tmp/100%"), "/tmp/100%");
        assert_eq!(decode_path("/tmp/%zz"), "/tmp/%zz");
    }
}
