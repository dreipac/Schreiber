//! Die Aufrufe an WebView2, die WebView unter Windows. Bewusst ohne Tauri: So lässt sich dieser Teil auch unter Linux
//! für Windows übersetzen und damit prüfen.

use webview2_com::Microsoft::Web::WebView2::Win32::{
    ICoreWebView2, ICoreWebView2ContextMenuItem, ICoreWebView2Environment6, ICoreWebView2_11, ICoreWebView2_16, ICoreWebView2_2, ICoreWebView2_7,
    ICoreWebView2Settings3, COREWEBVIEW2_PRINT_DIALOG_KIND_SYSTEM, COREWEBVIEW2_PRINT_ORIENTATION_LANDSCAPE, COREWEBVIEW2_PRINT_ORIENTATION_PORTRAIT,
};
use webview2_com::{take_pwstr, ContextMenuRequestedEventHandler, PrintToPdfCompletedHandler};
use windows::core::{Interface, Result, HSTRING, PWSTR};

/// Einträge im Rechtsklick-Menü, die nur in einen Browser gehören (Namen wie in WebView2). "print" druckte die ganze
/// Oberfläche, "reload" lüde die App neu.
const BROWSER_ONLY: [&str; 9] = ["back", "forward", "reload", "saveAs", "print", "createQrCode", "share", "webCapture", "inspectElement"];

/// Richtet die WebView ein: keine Tasten des Browsers (F5, Strg+R, Strg+P, …) und im Rechtsklick-Menü nur, was in ein
/// Textprogramm gehört. Die Rechtschreibprüfung bringt Windows mit, sie ist von sich aus an.
pub fn set_up(webview: &ICoreWebView2) -> Result<()> {
    unsafe {
        webview.Settings()?.cast::<ICoreWebView2Settings3>()?.SetAreBrowserAcceleratorKeysEnabled(false)?;
        let handler = ContextMenuRequestedEventHandler::create(Box::new(|_, args| {
            let Some(args) = args else { return Ok(()) };
            let items = args.MenuItems()?;
            let mut count = 0;
            items.Count(&mut count)?;
            for index in (0..count).rev() {
                let item: ICoreWebView2ContextMenuItem = items.GetValueAtIndex(index)?;
                let mut name = PWSTR::null();
                item.Name(&mut name)?;
                if BROWSER_ONLY.contains(&take_pwstr(name).as_str()) {
                    items.RemoveValueAtIndex(index)?;
                }
            }
            Ok(())
        }));
        let mut token = 0;
        webview.cast::<ICoreWebView2_11>()?.add_ContextMenuRequested(&handler, &mut token)?;
    }
    Ok(())
}

/// Öffnet den Druckdialog von Windows für das, was die Seite unter `@media print` zeigt. Kehrt sofort zurück.
pub fn show_print_dialog(webview: &ICoreWebView2) -> Result<()> {
    unsafe { webview.cast::<ICoreWebView2_16>()?.ShowPrintUI(COREWEBVIEW2_PRINT_DIALOG_KIND_SYSTEM) }
}

/// Schreibt das, was die Seite unter `@media print` zeigt, ohne Ränder als PDF nach `path`. Papiergröße in Punkt.
/// `done` erfährt, ob die Datei geschrieben wurde.
pub fn print_to_pdf(webview: &ICoreWebView2, width: f64, height: f64, path: &str, done: impl FnOnce(bool) + 'static) -> Result<()> {
    unsafe {
        let settings = webview.cast::<ICoreWebView2_2>()?.Environment()?.cast::<ICoreWebView2Environment6>()?.CreatePrintSettings()?;
        // Wie im Browser: Maße im Hochformat, das Querformat dreht sie
        let landscape = width > height;
        settings.SetOrientation(if landscape { COREWEBVIEW2_PRINT_ORIENTATION_LANDSCAPE } else { COREWEBVIEW2_PRINT_ORIENTATION_PORTRAIT })?;
        settings.SetPageWidth(width.min(height) / 72.0)?;
        settings.SetPageHeight(width.max(height) / 72.0)?;
        settings.SetMarginTop(0.0)?;
        settings.SetMarginBottom(0.0)?;
        settings.SetMarginLeft(0.0)?;
        settings.SetMarginRight(0.0)?;
        settings.SetShouldPrintBackgrounds(true)?;
        settings.SetShouldPrintHeaderAndFooter(false)?;
        let handler = PrintToPdfCompletedHandler::create(Box::new(move |result, written| {
            done(result.is_ok() && written);
            Ok(())
        }));
        webview.cast::<ICoreWebView2_7>()?.PrintToPdf(&HSTRING::from(path), &settings, &handler)
    }
}
