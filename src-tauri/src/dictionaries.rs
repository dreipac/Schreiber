//! Die mitgelieferten Wörterbücher (siehe `dictionaries/README.md`): Sie stecken im Programm und werden beim Start dorthin
//! gelegt, wo die Rechtschreibprüfung der WebView (enchant) sie findet. So muss niemand eines installieren.

use std::fs;
use std::io;
use std::path::{Path, PathBuf};

macro_rules! bundled {
    ($($name:literal),+) => { &[$(($name, include_bytes!(concat!("../dictionaries/", $name)) as &[u8])),+] };
}

/// Mit den Lizenztexten: Sie gehören zu den Wörterbüchern und reisen mit dem Programm
const FILES: &[(&str, &[u8])] = bundled!("de_CH.aff", "de_CH.dic", "en_US.aff", "en_US.dic", "LICENSE-de_CH.txt", "LICENSE-en_US.txt", "GPL-3.0.txt");

/// Legt die Dateien nach `config/hunspell`; was schon gleich dasteht, bleibt
fn install(config: &Path) -> io::Result<()> {
    let dir = config.join("hunspell");
    fs::create_dir_all(&dir)?;
    for (name, data) in FILES {
        let target = dir.join(name);
        if fs::read(&target).is_ok_and(|old| old == *data) {
            continue;
        }
        crate::write_atomic(&target, data).map_err(io::Error::other)?;
    }
    Ok(())
}

/// Stellt die Wörterbücher bereit und zeigt enchant den Ordner. Muss laufen, bevor weitere Stränge starten, weil es die
/// Umgebung ändert. Eigene gelernte Wörter landen im selben Ordner.
pub fn make_available(identifier: &str) {
    // Wer den Ordner selbst vorgibt, weiß, was er tut
    if std::env::var_os("ENCHANT_CONFIG_DIR").is_some() {
        return;
    }
    let data = std::env::var_os("XDG_DATA_HOME")
        .map(PathBuf::from)
        .filter(|p| p.is_absolute())
        .or_else(|| std::env::var_os("HOME").map(|home| PathBuf::from(home).join(".local/share")));
    let Some(config) = data.map(|d| d.join(identifier).join("enchant")) else { return };
    match install(&config) {
        Ok(()) => std::env::set_var("ENCHANT_CONFIG_DIR", config),
        // Ohne Prüfung läuft Schreiber weiter
        Err(e) => eprintln!("Die Wörterbücher konnten nicht bereitgestellt werden: {e}"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn swiss_dictionary_knows_no_sharp_s() {
        assert!(!String::from_utf8_lossy(FILES[1].1).contains('ß'));
    }

    #[test]
    fn installs_dictionaries_and_licenses_and_repairs_them() {
        let dir = std::env::temp_dir().join(format!("schreiber-dict-{}", std::process::id()));
        install(&dir).unwrap();
        for (name, data) in FILES {
            assert_eq!(fs::read(dir.join("hunspell").join(name)).unwrap(), *data);
        }
        fs::write(dir.join("hunspell/de_CH.dic"), "kaputt").unwrap();
        install(&dir).unwrap();
        assert_eq!(fs::read(dir.join("hunspell/de_CH.dic")).unwrap(), FILES[1].1);
        fs::remove_dir_all(&dir).unwrap();
    }
}
