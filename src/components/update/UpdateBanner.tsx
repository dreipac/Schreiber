import { Download, X } from "lucide-react";
import { openLink } from "../../document/files";
import { RELEASES_URL, useUpdater } from "../../lib/updater";
import "./UpdateBanner.css";

/**
 * Hinweis unten in der Mitte, sobald eine neue Version bereitsteht. Eingespielt wird erst nach Klick. Wo der Paketmanager
 * zuständig ist (deb, rpm, pacman), führt der Knopf zur Download-Seite.
 */
export function UpdateBanner() {
  const { state, canInstall, dismissed, dismiss, install } = useUpdater();
  const failed = state.kind === "error" && state.installing;
  if (!(state.kind === "available" && !dismissed) && state.kind !== "downloading" && !failed) return null;

  return (
    <div className="update-banner" role="status">
      <Download size={15} aria-hidden="true" />
      {state.kind === "available" && (
        <>
          <span>
            Version <strong>{state.version}</strong> ist verfügbar.
          </span>
          {canInstall ? (
            <button type="button" className="btn" onClick={() => void install()}>
              Jetzt aktualisieren
            </button>
          ) : (
            <button type="button" className="btn" onClick={() => void openLink(RELEASES_URL)}>
              Download-Seite öffnen
            </button>
          )}
        </>
      )}
      {state.kind === "downloading" && (
        <span>
          Version <strong>{state.version}</strong> wird geladen{state.percent !== null ? ` (${state.percent} %)` : " …"} Schreiber startet danach neu.
        </span>
      )}
      {state.kind === "error" && (
        <>
          <span>Das Update konnte nicht installiert werden.</span>
          <button type="button" className="btn" onClick={() => void openLink(RELEASES_URL)}>
            Download-Seite öffnen
          </button>
        </>
      )}
      {state.kind !== "downloading" && (
        <button type="button" className="icon-btn" aria-label="Später" title="Später" onClick={dismiss}>
          <X size={14} />
        </button>
      )}
    </div>
  );
}
