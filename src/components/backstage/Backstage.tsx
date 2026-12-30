import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, FileDown, FileText, FileType, FolderOpen, House, Plus, Printer, Save, SaveAll, Search, Settings, type LucideIcon } from "lucide-react";
import { Button } from "../ui/Button";
import { SecondaryButton } from "../ui/SecondaryButton";
import { PagePreview } from "./PagePreview";
import { openLink } from "../../document/files";
import { RELEASES_URL, useUpdater, type UpdateState } from "../../lib/updater";
import { useAppTheme } from "../../lib/appTheme";
import { isWindows } from "../../lib/platform";
import { PAPERS, isLandscape, paperOf, type PageSetup } from "../../editor/page";
import { documentNameOf } from "../../document/format";
import { folderOf, groupRecent, type RecentFile } from "../../document/recent";
import type { WordOrigin } from "../../document/recovery";
import { isWordPath } from "../../document/saving";
import { AUTOSAVE_SECONDS } from "../../document/useDocumentFile";
import "./Backstage.css";

/** Was die Datei-Ansicht von der Dokumentverwaltung braucht */
export interface BackstageDocument {
  name: string;
  path: string | null;
  dirty: boolean;
  /** Die Word-Datei, aus der das Dokument stammt */
  word: WordOrigin | null;
  recent: RecentFile[];
  newDocument: () => void;
  openDocument: (only?: "document" | "word") => void;
  openRecent: (path: string) => void;
  save: () => void;
  saveAs: (kind?: "document" | "word") => void;
  exportWord: () => void;
  exportPdf: () => void;
  print: () => void;
}

/** So lange wischt die Ansicht beim Schließen hinaus; dieselbe Dauer steht in Backstage.css */
export const BACKSTAGE_LEAVE_MS = 200;

interface BackstageProps {
  doc: BackstageDocument;
  setup: PageSetup;
  pages: number;
  onClose: () => void;
  /** Die Seite, mit der die Ansicht beginnt (Standard: Start) */
  start?: PageId;
  /** Schon geschlossen und wischt nur noch hinaus */
  leaving?: boolean;
}

type PageId = "start" | "saveas" | "export" | "print" | "options";

interface NavEntry {
  id: PageId | "save";
  label: string;
  icon: LucideIcon;
}

const NAV: NavEntry[] = [
  { id: "start", label: "Start", icon: House },
  { id: "save", label: "Speichern", icon: Save },
  { id: "saveas", label: "Speichern unter", icon: SaveAll },
  { id: "export", label: "Exportieren", icon: FileDown },
  { id: "print", label: "Drucken", icon: Printer },
];

/** Unten in der Navigation, mit Abstand zu den Befehlen */
const OPTIONS: NavEntry = { id: "options", label: "Optionen", icon: Settings };

/**
 * Die Datei-Ansicht: Sie wischt über Menüband und Seite. Links die Navigation, in der Mitte die Befehle, rechts liegt das
 * Dokument als Blatt, so dass man sieht, was man gerade speichert, exportiert oder druckt. */
export function Backstage({ doc, setup, pages, onClose, start, leaving = false }: BackstageProps) {
  const [page, setPage] = useState<PageId>(start ?? "start");
  const rootRef = useRef<HTMLDivElement>(null);

  // Die Tastatur startet in der Navigation. Ohne Rollen: Die Ansicht kommt gerade erst hereingewischt.
  useEffect(() => {
    if (!leaving) rootRef.current?.querySelector<HTMLButtonElement>(".bs-item.active")?.focus({ preventScroll: true });
  }, [leaving]);

  // Escape geht zurück zum Dokument
  useEffect(() => {
    if (leaving) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, leaving]);

  /** Befehl ausführen und zurück zum Dokument; Dialoge (Speichern, Öffnen) erscheinen dann über der Seite */
  const run = (action: () => void) => () => {
    onClose();
    action();
  };

  const choose = (entry: NavEntry) => {
    if (entry.id === "save") run(doc.save)();
    else setPage(entry.id);
  };

  const renderItem = (entry: NavEntry) => {
    const Icon = entry.icon;
    const active = entry.id === page;
    return (
      <button key={entry.id} type="button" className={`bs-item${active ? " active" : ""}`} aria-current={active ? "page" : undefined} onClick={() => choose(entry)}>
        <Icon size={17} strokeWidth={1.8} />
        <span>{entry.label}</span>
      </button>
    );
  };

  return (
    <div className={`backstage${leaving ? " leaving" : ""}`} ref={rootRef} role="dialog" aria-label="Datei" inert={leaving}>
      <nav className="bs-nav" aria-label="Datei">
        <button type="button" className="bs-back" onClick={onClose} title="Zurück zum Dokument (Esc)">
          <span className="bs-back-circle">
            <ArrowLeft size={17} strokeWidth={1.9} />
          </span>
          Zurück
        </button>
        {NAV.map(renderItem)}
        <div className="bs-nav-end">{renderItem(OPTIONS)}</div>
      </nav>

      <main className={`bs-work${page === "options" ? " wide" : ""}`}>
        <div className="bs-page" key={page}>
          {page === "start" && <StartPage doc={doc} run={run} />}

          {page === "saveas" && (
            <Section title="Speichern unter" lead="Danach arbeitest du an der neuen Datei weiter.">
              <div className="bs-choices">
                <Choice format="docx" title="Word-Dokument" text="Zum Weitergeben und Weiterarbeiten in Word." shortcut="Strg+Umschalt+S" onClick={run(() => doc.saveAs("word"))} />
                <Choice format=".schr" title="Schreiber-Dokument" text="Das eigene Format. Word kann es nicht öffnen." onClick={run(() => doc.saveAs("document"))} />
              </div>
            </Section>
          )}

          {page === "export" && (
            <Section title="Exportieren" lead="Legt eine Kopie ab. Du arbeitest an deiner Datei weiter.">
              <div className="bs-choices">
                <Choice format="PDF" title="PDF" text="Fertige Seiten zum Verschicken. Sehen überall gleich aus." onClick={run(doc.exportPdf)} />
                <Choice format="docx" title="Kopie als Word-Dokument" text="Zum Mitschicken, ohne die Datei zu wechseln." onClick={run(doc.exportWord)} />
              </div>
            </Section>
          )}

          {page === "print" && <PrintPage setup={setup} pages={pages} onPrint={run(doc.print)} />}
          {page === "options" && <OptionsPage />}
        </div>
      </main>

      {page !== "options" && (
        <aside className="bs-desk" aria-label="Das aktuelle Dokument">
          <PagePreview setup={setup} pages={pages} revision={doc.path ?? doc.name} />
          {page !== "print" && <About doc={doc} setup={setup} pages={pages} onSave={run(doc.save)} />}
        </aside>
      )}
    </div>
  );
}

// ---------- Seiten ----------

const timeOf = (usedAt: number, today: boolean) =>
  today ? new Date(usedAt).toLocaleTimeString("de-CH", { hour: "2-digit", minute: "2-digit" }) : new Date(usedAt).toLocaleDateString("de-CH", { day: "2-digit", month: "2-digit", year: "numeric" });

function StartPage({ doc, run }: { doc: BackstageDocument; run: (action: () => void) => () => void }) {
  const [query, setQuery] = useState("");
  const needle = query.trim().toLocaleLowerCase("de-CH");
  const found = doc.recent.filter((f) => documentNameOf(f.path).toLocaleLowerCase("de-CH").includes(needle));
  const groups = groupRecent(found, Date.now());
  return (
    <Section title="Start">
      <div className="bs-actions">
        <Button className="bs-action" onClick={run(doc.newDocument)}>
          <Plus size={17} strokeWidth={2} />
          Neues Dokument
          <kbd className="bs-kbd">Strg+N</kbd>
        </Button>
        <SecondaryButton className="bs-action" onClick={run(() => doc.openDocument())} title="Word-Dokument (.docx) oder Schreiber-Datei (.schreiber)">
          <FolderOpen size={17} strokeWidth={1.8} />
          Datei öffnen …
          <kbd className="bs-kbd">Strg+O</kbd>
        </SecondaryButton>
      </div>

      <div className="bs-list-head">
        <h2>Zuletzt verwendet</h2>
        {doc.recent.length > 0 && (
          <label className="bs-filter">
            <Search size={15} strokeWidth={1.8} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                // Escape leert erst die Suche und schließt nicht gleich die Ansicht
                if (e.key === "Escape" && query) {
                  e.preventDefault();
                  setQuery("");
                }
              }}
              placeholder="Nach Name suchen"
              aria-label="Nach Name suchen"
            />
          </label>
        )}
      </div>

      {doc.recent.length === 0 ? (
        <p className="bs-none">Noch nichts. Hier stehen die Dokumente, die du geöffnet oder gespeichert hast.</p>
      ) : (
        <div className="bs-files">
          <div className="bs-row bs-cols" aria-hidden="true">
            <span />
            <span>Name</span>
            <span>Ordner</span>
            <span>Zuletzt</span>
          </div>
          {groups.map((group) => (
            <div key={group.label} role="group" aria-label={group.label}>
              <div className="bs-group">{group.label}</div>
              {group.files.map((file) => (
                <RecentRow key={file.path} file={file} today={group.label !== "Früher"} onClick={run(() => doc.openRecent(file.path))} />
              ))}
            </div>
          ))}
          {found.length === 0 && <p className="bs-none">Keine Datei mit diesem Namen. Mit „Datei öffnen“ findest du auch ältere.</p>}
        </div>
      )}
    </Section>
  );
}

function RecentRow({ file, today, onClick }: { file: RecentFile; today: boolean; onClick: () => void }) {
  const Icon = isWordPath(file.path) ? FileType : FileText;
  return (
    <button type="button" className="bs-row bs-file" onClick={onClick} title={file.path}>
      <Icon size={18} strokeWidth={1.6} />
      <span className="bs-file-name">{documentNameOf(file.path)}</span>
      <span className="bs-dim">{folderOf(file.path)}</span>
      <span className="bs-dim">{timeOf(file.usedAt, today)}</span>
    </button>
  );
}

const paperName = (setup: PageSetup) => {
  const paper = PAPERS.find((p) => p.id === paperOf(setup));
  return paper ? `${paper.label} (${paper.size})` : "Eigenes";
};

const cm = (twips: number) => (twips / 567).toLocaleString("de-CH", { maximumFractionDigits: 1 }).replace(".", ",");

function marginsOf(setup: PageSetup) {
  const all = [setup.marginTop, setup.marginRight, setup.marginBottom, setup.marginLeft].map(cm);
  return all.every((m) => m === all[0]) ? `${all[0]} cm` : `${all.join(" / ")} cm (oben, rechts, unten, links)`;
}

function PrintPage({ setup, pages, onPrint }: { setup: PageSetup; pages: number; onPrint: () => void }) {
  return (
    <Section title="Drucken" lead="Die Vorschau zeigt die Seiten so, wie sie auf dem Papier landen.">
      <dl className="bs-facts">
        <Fact label="Seiten" value={String(pages)} />
        <Fact label="Papier" value={paperName(setup)} />
        <Fact label="Ausrichtung" value={isLandscape(setup) ? "Quer" : "Hoch"} />
        <Fact label="Ränder" value={marginsOf(setup)} />
      </dl>
      <Button className="bs-action bs-print" onClick={onPrint}>
        <Printer size={17} strokeWidth={1.8} />
        Drucken …<kbd className="bs-kbd">Strg+P</kbd>
      </Button>
      <p className="bs-hint">Drucker und Anzahl wählst du im Druckdialog deines Systems.</p>
    </Section>
  );
}

/** Unter dem Blatt: was das für ein Dokument ist und wo es liegt */
function About({ doc, setup, pages, onSave }: { doc: BackstageDocument; setup: PageSetup; pages: number; onSave: () => void }) {
  const unsaved = doc.dirty;
  return (
    <div className="bs-about">
      <div className="bs-about-head">
        <div className="bs-about-title">
          <div className="bs-about-name">{doc.name}</div>
          <div className={`bs-state${unsaved ? " unsaved" : ""}`}>{unsaved ? "Ungespeicherte Änderungen" : "Alles gespeichert"}</div>
        </div>
        {(unsaved || !doc.path) && <SecondaryButton className="sm" onClick={onSave}>Speichern</SecondaryButton>}
      </div>
      <dl>
        <Fact label="Speicherort" value={doc.path ?? "Noch nicht gespeichert"} />
        <Fact label="Format" value={!doc.path ? "Noch keines" : isWordPath(doc.path) ? "Word-Dokument (.docx)" : "Schreiber-Dokument (.schreiber)"} />
        {doc.word && doc.word.path !== doc.path && <Fact label="Geöffnet aus" value={doc.word.path} />}
        {doc.word?.backup && <Fact label="Original gesichert unter" value={doc.word.backup} />}
        {!!doc.word?.losses.length && <Fact label="Nicht übernommen" value={doc.word.losses.join(", ")} />}
        <Fact label="Umfang" value={`${pages === 1 ? "1 Seite" : `${pages} Seiten`}, ${paperName(setup)}, ${isLandscape(setup) ? "quer" : "hoch"}`} />
      </dl>
    </div>
  );
}

function OptionsPage() {
  const { theme, setTheme } = useAppTheme();
  return (
    <Section title="Optionen">
      <Group title="Darstellung">
      <div className="bs-setting">
        <div className="bs-setting-text">
          <div className="bs-setting-title">Farbschema</div>
          <div className="bs-setting-sub">Gilt für die ganze App. Das Papier bleibt weiß.</div>
        </div>
        <div className="bs-segment" role="radiogroup" aria-label="Farbschema">
          {(["dark", "light"] as const).map((value) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={theme === value}
              className={theme === value ? "active" : ""}
              onClick={() => setTheme(value)}
            >
              {value === "dark" ? "Dunkel" : "Hell"}
            </button>
          ))}
        </div>
      </div>
      </Group>

      <Group title="Schreiben">
      <div className="bs-setting">
        <div className="bs-setting-text">
          <div className="bs-setting-title">Automatisch sichern</div>
          <div className="bs-setting-sub">Ungespeicherte Arbeit wird nebenher gesichert und nach einem Absturz angeboten. Die Datei selbst ändert erst „Speichern“.</div>
        </div>
        <span className="bs-setting-value">{`Alle ${AUTOSAVE_SECONDS} Sekunden`}</span>
      </div>
      <div className="bs-setting">
        <div className="bs-setting-text">
          <div className="bs-setting-title">Rechtschreibung</div>
          <div className="bs-setting-sub">Falsch geschriebene Wörter werden unterstrichen; Vorschläge gibt es mit Rechtsklick.</div>
        </div>
        <span className="bs-setting-value">{isWindows ? "Sprachen aus Windows" : "Deutsch (Schweiz), Englisch"}</span>
      </div>
      </Group>

      <UpdateSettings />
    </Section>
  );
}

/** Text unter dem Knopf „Nach Updates suchen“ */
function updateMessage(state: UpdateState): string | null {
  switch (state.kind) {
    case "checking":
      return "Suche läuft …";
    case "current":
      return "Du hast die neueste Version.";
    case "available":
      // Der Text des Releases ist der Changelog: lang, deshalb nur der Anfang
      return `Version ${state.version} ist verfügbar.${state.notes ? ` ${state.notes.length > 280 ? `${state.notes.slice(0, 280).trimEnd()} …` : state.notes}` : ""}`;
    case "downloading":
      return `Version ${state.version} wird geladen${state.percent === null ? " …" : ` (${state.percent} %)`}`;
    case "error":
      return state.message;
    default:
      return null;
  }
}

/** Version, Suche nach Updates und deren Einspielen. Pakete der Distribution (apt, dnf, pacman) aktualisiert der Paketmanager. */
function UpdateSettings() {
  const { version, state, canInstall, auto, setAuto, check, install } = useUpdater();
  const message = updateMessage(state);
  const busy = state.kind === "checking" || state.kind === "downloading";
  return (
      <Group title="Updates">
      <div className="bs-setting">
        <div className="bs-setting-text">
          <div className="bs-setting-title">Version</div>
          <div className="bs-setting-sub">Die Version von Schreiber, die gerade läuft.</div>
        </div>
        <span className="bs-setting-value">{version ?? "–"}</span>
      </div>
      <div className="bs-setting">
        <div className="bs-setting-text">
          <div className="bs-setting-title">Suche nach Updates</div>
          <div className="bs-setting-sub">
            {auto ? "Schreiber sucht nach dem Start und danach alle paar Stunden nach einer neuen Version." : "Schreiber baut von sich aus keine Verbindung ins Internet auf. Neue Versionen holst du selbst."}
          </div>
        </div>
        <div className="bs-segment" role="radiogroup" aria-label="Suche nach Updates">
          {([true, false] as const).map((value) => (
            <button key={String(value)} type="button" role="radio" aria-checked={auto === value} className={auto === value ? "active" : ""} onClick={() => setAuto(value)}>
              {value ? "Automatisch" : "Aus"}
            </button>
          ))}
        </div>
      </div>
      <div className="bs-setting">
        <div className="bs-setting-text">
          <div className="bs-setting-title">Nach Updates suchen</div>
          <div className="bs-setting-sub" aria-live="polite">
            {message ?? "Fragt jetzt einmal nach, auch wenn die automatische Suche aus ist."}
          </div>
        </div>
        <div className="bs-setting-actions">
          {state.kind === "available" && canInstall && <Button onClick={() => void install()}>Installieren</Button>}
          {state.kind === "available" && !canInstall && <SecondaryButton onClick={() => void openLink(RELEASES_URL)}>Download-Seite öffnen</SecondaryButton>}
          <SecondaryButton disabled={busy || !version} onClick={() => void check(true)}>
            Nach Updates suchen
          </SecondaryButton>
        </div>
      </div>
      {state.kind === "available" && !canInstall && <p className="bs-hint">Schreiber ist hier als Paket der Distribution installiert. Das neue Paket steht auf der Download-Seite; installiere es wie beim ersten Mal (apt, dnf oder pacman).</p>}
      </Group>
  );
}

// ---------- Bausteine ----------

function Section({ title, lead, children }: { title: string; lead?: string; children: ReactNode }) {
  return (
    <section>
      <h1 className="bs-title">{title}</h1>
      {lead && <p className="bs-lead">{lead}</p>}
      {children}
    </section>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="bs-options-group">
      <h2>{title}</h2>
      <div>{children}</div>
    </div>
  );
}

/** Ein Format zum Speichern oder Exportieren: Blatt mit Endung, Titel und Erklärung */
function Choice({ format, title, text, shortcut, onClick }: { format: string; title: string; text: string; shortcut?: string; onClick: () => void }) {
  return (
    <button type="button" className="bs-choice" onClick={onClick}>
      <span className="bs-sheet" aria-hidden="true">
        {format}
      </span>
      <span>
        <span className="bs-choice-title">{title}</span>
        <span className="bs-choice-text">{text}</span>
      </span>
      {shortcut && <kbd className="bs-kbd">{shortcut}</kbd>}
    </button>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="bs-fact">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
