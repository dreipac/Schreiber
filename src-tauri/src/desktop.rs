//! Was nur die WebView unter Linux (WebKitGTK) kann: Drucken, PDF und die Rechtschreibprüfung.

use std::cell::RefCell;
use std::path::PathBuf;
use std::rc::Rc;

use gtk::prelude::{Cast, WidgetExt};
use webkit2gtk::{
    ContextMenuAction, ContextMenuExt, ContextMenuItemExt, PrintOperation, PrintOperationExt, PrintOperationResponse, WebContextExt, WebViewExt,
};

/// Sprachen der Rechtschreibprüfung; geprüft wird mit denen, für die ein Wörterbuch installiert ist
const LANGUAGES: [&str; 2] = ["de_CH", "en_US"];

/// Richtet die WebView ein: Rechtschreibprüfung an, und im Rechtsklick-Menü nichts, was nur in einen Browser gehört
pub fn set_up(window: &tauri::WebviewWindow) -> tauri::Result<()> {
    window.with_webview(|webview| {
        let view = webview.inner();
        if let Some(context) = view.context() {
            context.set_spell_checking_languages(&LANGUAGES);
            context.set_spell_checking_enabled(true);
        }
        view.connect_context_menu(|_, menu, _, _| {
            use ContextMenuAction::{GoBack, GoForward, Reload, Stop};
            for item in menu.items() {
                if matches!(item.stock_action(), GoBack | GoForward | Reload | Stop) {
                    menu.remove(&item);
                }
            }
            // Ein leeres Menü gar nicht erst zeigen
            menu.n_items() == 0
        });
    })
}

/// Die installierten Hunspell-Wörterbücher, z. B. "de_CH"
#[tauri::command]
pub fn dictionaries() -> Vec<String> {
    let mut found: Vec<String> = ["/usr/share/hunspell", "/usr/share/myspell/dicts"]
        .iter()
        .filter_map(|dir| std::fs::read_dir(dir).ok())
        .flatten()
        .filter_map(|entry| entry.ok()?.file_name().into_string().ok())
        .filter_map(|name| name.strip_suffix(".dic").map(str::to_owned))
        .collect();
    found.sort();
    found.dedup();
    found
}

/// Druckt, was die Seite unter `@media print` zeigt, ohne Ränder auf Papier der Größe `width` × `height` (in Punkt).
/// Mit `target` direkt als PDF dorthin, sonst über den Druckdialog. Gibt `false` zurück, wenn der Dialog abgebrochen wird.
#[tauri::command]
pub async fn print_document(window: tauri::WebviewWindow, width: f64, height: f64, name: String, target: Option<String>) -> Result<bool, String> {
    if !(72.0..=14400.0).contains(&width) || !(72.0..=14400.0).contains(&height) {
        return Err("Dieses Papierformat lässt sich nicht drucken.".into());
    }
    let (done, mut result) = tauri::async_runtime::channel::<Result<bool, String>>(1);
    let file = target.map(PathBuf::from);
    window
        .with_webview(move |webview| {
            let operation = PrintOperation::new(&webview.inner());
            let paper = gtk::PaperSize::new_custom("schreiber", "Seite", width, height, gtk::Unit::Points);
            let setup = gtk::PageSetup::new();
            setup.set_paper_size(&paper);
            setup.set_top_margin(0.0, gtk::Unit::Points);
            setup.set_bottom_margin(0.0, gtk::Unit::Points);
            setup.set_left_margin(0.0, gtk::Unit::Points);
            setup.set_right_margin(0.0, gtk::Unit::Points);
            operation.set_page_setup(&setup);

            let settings = gtk::PrintSettings::new();
            settings.set_paper_size(&paper);
            settings.set("output-basename", Some(&name));
            if let Some(path) = &file {
                let Ok(uri) = gtk::glib::filename_to_uri(path, None) else {
                    let _ = done.try_send(Err("Das ist kein gültiger Dateiname.".into()));
                    return;
                };
                // Der Name des "Druckers", der in Dateien schreibt, ist übersetzt
                settings.set_printer(&gtk::glib::dgettext(Some("gtk30"), "Print to File"));
                settings.set("output-uri", Some(&uri));
                settings.set("output-file-format", Some("pdf"));
            }
            operation.set_print_settings(&settings);

            // Die Operation bleibt bestehen, bis sie fertig ist
            let alive = Rc::new(RefCell::new(Some(operation.clone())));
            let failure = Rc::new(RefCell::new(None::<String>));
            let seen = failure.clone();
            operation.connect_failed(move |_, error| *seen.borrow_mut() = Some(error.to_string()));
            let finished = done.clone();
            operation.connect_finished(move |_| {
                let _ = finished.try_send(match failure.borrow_mut().take() {
                    Some(error) => Err(format!("Drucken nicht möglich: {error}")),
                    None => Ok(true),
                });
                alive.borrow_mut().take();
            });

            if file.is_some() {
                operation.print();
            } else {
                let parent = webview.inner().toplevel().and_then(|w| w.downcast::<gtk::Window>().ok());
                if operation.run_dialog(parent.as_ref()) == PrintOperationResponse::Cancel {
                    let _ = done.try_send(Ok(false));
                }
            }
        })
        .map_err(|e| e.to_string())?;
    result.recv().await.unwrap_or_else(|| Err("Drucken wurde unterbrochen.".into()))
}
