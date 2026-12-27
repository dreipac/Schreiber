use std::fs;
use std::path::{Path, PathBuf};

use tauri::ipc::{InvokeBody, Request};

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

    let target = PathBuf::from(&path);
    let tmp = temp_sibling(&target);
    fs::write(&tmp, data).map_err(|e| format!("Die Datei konnte nicht geschrieben werden: {e}"))?;
    fs::rename(&tmp, &target).map_err(|e| {
        let _ = fs::remove_file(&tmp);
        format!("Die Datei konnte nicht gespeichert werden: {e}")
    })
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
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![read_file, write_file])
        .run(tauri::generate_context!())
        .expect("Schreiber konnte nicht gestartet werden");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn decodes_umlauts_and_spaces() {
        assert_eq!(decode_path("%2Fhome%2Farmin%2FDokumente%2FBrief%20f%C3%BCr%20Anna.schreiber"), "/home/armin/Dokumente/Brief für Anna.schreiber");
    }

    #[test]
    fn keeps_plain_paths_and_stray_percent() {
        assert_eq!(decode_path("/tmp/a.txt"), "/tmp/a.txt");
        assert_eq!(decode_path("/tmp/100%"), "/tmp/100%");
        assert_eq!(decode_path("/tmp/%zz"), "/tmp/%zz");
    }
}
