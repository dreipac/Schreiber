//! Drucken, PDF und die Einrichtung der WebView unter Windows. Das Gegenstück unter Linux ist desktop.rs; die Aufrufe an
//! WebView2 selbst stehen in webview2.rs.

use crate::webview2;

/// Ohne die Einrichtung läuft Schreiber trotzdem, deshalb bricht ein Fehler den Start nicht ab
pub fn set_up(window: &tauri::WebviewWindow) -> tauri::Result<()> {
    window.with_webview(|webview| {
        if let Err(error) = unsafe { webview.controller().CoreWebView2() }.and_then(|view| webview2::set_up(&view)) {
            eprintln!("Die WebView ließ sich nicht einrichten: {error}");
        }
    })
}

/// Druckt, was die Seite unter `@media print` zeigt. Mit `target` direkt als PDF dorthin (ohne Ränder, Papier der Größe
/// `width` × `height` in Punkt), sonst über den Druckdialog von Windows. Der Dialog meldet nicht, wann er fertig ist: Der
/// Befehl kehrt zurück, sobald er offen ist, und die Blätter müssen so lange stehen bleiben (print.ts).
#[tauri::command]
pub async fn print_document(window: tauri::WebviewWindow, width: f64, height: f64, name: String, target: Option<String>) -> Result<bool, String> {
    crate::check_paper(width, height)?;
    // Den Namen schlägt nur der Druckdialog unter Linux vor
    let _ = name;
    let (done, mut result) = tauri::async_runtime::channel::<Result<bool, String>>(1);
    window
        .with_webview(move |webview| {
            let failed = done.clone();
            let started = unsafe { webview.controller().CoreWebView2() }.and_then(|view| match &target {
                Some(path) => webview2::print_to_pdf(&view, width, height, path, move |written| {
                    let _ = done.try_send(if written {
                        Ok(true)
                    } else {
                        Err("Die PDF-Datei konnte nicht geschrieben werden. Ist sie noch in einem anderen Programm offen?".into())
                    });
                }),
                None => webview2::show_print_dialog(&view).map(|()| {
                    let _ = done.try_send(Ok(true));
                }),
            });
            if let Err(error) = started {
                let _ = failed.try_send(Err(format!("Drucken nicht möglich: {error}")));
            }
        })
        .map_err(|e| e.to_string())?;
    result.recv().await.unwrap_or_else(|| Err("Drucken wurde unterbrochen.".into()))
}
