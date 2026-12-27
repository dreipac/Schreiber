import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowLeft,
  FileDown,
  FilePlus,
  FileText,
  FileType,
  FolderOpen,
  Info,
  Printer,
  Save,
  SaveAll,
  Settings,
  type LucideIcon,
} from "lucide-react";
import { Button } from "../ui/Button";
import { SecondaryButton } from "../ui/SecondaryButton";
import { openLink } from "../../document/files";
import { RELEASES_URL, useUpdater, type UpdateState } from "../../lib/updater";
import { useAppTheme } from "../../lib/appTheme";
import { isWindows } from "../../lib/platform";
import { PAPERS, isLandscape, paperOf, type PageSetup } from "../../editor/page";
import { documentNameOf } from "../../document/format";
import type { RecentFile } from "../../document/recent";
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

interface BackstageProps {
  doc: BackstageDocument;
  setup: PageSetup;
  pages: number;
  onClose: () => void;
  /** Die Seite, mit der die Ansicht beginnt (Standard: Informationen) */
  start?: PageId;
}

type PageId = "new" | "open" | "saveas" | "export" | "print" | "info" | "options";

interface NavEntry {
  id: PageId | "save";
  label: string;
  icon: LucideIcon;
}

const NAV: NavEntry[] = [
  { id: "new", label: "Neu", icon: FilePlus },
  { id: "open", label: "Öffnen", icon: FolderOpen },
  { id: "save", label: "Speichern", icon: Save },
  { id: "saveas", label: "Speichern unter", icon: SaveAll },
  { id: "export", label: "Exportieren", icon: FileDown },
  { id: "print", label: "Drucken", icon: Printer },
];

/** Unten in der Seitenleiste, durch eine feine Linie abgesetzt: erst Optionen, darunter Informationen */
const OPTIONS: NavEntry = { id: "options", label: "Optionen", icon: Settings };
const INFO: NavEntry = { id: "info", label: "Informationen", icon: Info };

/**
 * Die Datei-Ansicht wie in Word: Sie legt sich über Menüband und Seite. Links die Seitenleiste mit den Befehlen
 * (Optionen unten), rechts die Einstellungen zum gewählten Befehl. */
export function Backstage({ doc, setup, pages, onClose, start }: BackstageProps) {
  const [page, setPage] = useState<PageId>(start ?? "info");
  const rootRef = useRef<HTMLDivElement>(null);

  // Escape geht zurück zum Dokument; die Tastatur startet in der Seitenleiste
  useEffect(() => {
    rootRef.current?.querySelector<HTMLButtonElement>(".bs-item.active")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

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
      <button
        key={entry.id}
        type="button"
        className={`bs-item${active ? " active" : ""}`}
        aria-current={active ? "page" : undefined}
        onClick={() => choose(entry)}
      >
        <Icon size={17} strokeWidth={1.8} />
        <span>{entry.label}</span>
      </button>
    );
  };

  return (
    <div className="backstage" ref={rootRef} role="dialog" aria-label="Datei">
      <nav className="bs-nav" aria-label="Datei">
        <SecondaryButton className="bs-back" onClick={onClose} title="Zurück zum Dokument (Esc)">
          <ArrowLeft size={17} strokeWidth={1.9} />
          <span>Zurück</span>
        </SecondaryButton>
        <div className="bs-list">{NAV.map(renderItem)}</div>
        <div className="bs-nav-end">
          {renderItem(OPTIONS)}
          {renderItem(INFO)}
        </div>
      </nav>

      <main className="bs-content">
        <div className="bs-page" key={page}>
          {page === "new" && (
            <Section title="Neu">
              <Option icon={FilePlus} title="Leeres Dokument" text="Beginnt mit einer leeren A4-Seite." shortcut="Strg+N" onClick={run(doc.newDocument)} />
            </Section>
          )}

          {page === "open" && (
            <Section title="Öffnen">
              <Option icon={FolderOpen} title="Dokument öffnen" text="Öffnet ein Word-Dokument (.docx) oder eine Schreiber-Datei (.schreiber)." shortcut="Strg+O" onClick={run(() => doc.openDocument())} />
              <Heading>Zuletzt verwendet</Heading>
              {doc.recent.length === 0 && <Empty>Noch nichts. Hier stehen die Dokumente, die du geöffnet oder gespeichert hast.</Empty>}
              {doc.recent.map((file) => (
                <Option
                  key={file.path}
                  icon={isWordPath(file.path) ? FileType : FileText}
                  title={documentNameOf(file.path)}
                  text={`${file.path} · ${new Date(file.usedAt).toLocaleDateString("de-CH", { dateStyle: "medium" })}`}
                  onClick={run(() => doc.openRecent(file.path))}
                />
              ))}
            </Section>
          )}

          {page === "saveas" && (
            <Section title="Speichern unter">
              <Option icon={SaveAll} title="Word-Dokument (.docx)" text="Zum Weitergeben und Weiterarbeiten in Word." shortcut="Strg+Umschalt+S" onClick={run(() => doc.saveAs("word"))} />
              <Option icon={FileText} title="Schreiber-Dokument (.schreiber)" text="Das eigene Format von Schreiber; Word kann es nicht öffnen." onClick={run(() => doc.saveAs("document"))} />
            </Section>
          )}

          {page === "export" && (
            <Section title="Exportieren">
              <Option icon={FileDown} title="Kopie als Word-Dokument (.docx)" text="Legt eine Kopie ab; du arbeitest an der bisherigen Datei weiter." onClick={run(doc.exportWord)} />
              <Option icon={FileText} title="Als PDF" text="Fertige Seiten zum Weitergeben und Drucken." onClick={run(doc.exportPdf)} />
            </Section>
          )}

          {page === "print" && (
            <Section title="Drucken">
              <Option icon={Printer} title="Drucken" text="Öffnet den Druckdialog. Gedruckt werden die Seiten so, wie sie im Editor stehen." shortcut="Strg+P" onClick={run(doc.print)} />
            </Section>
          )}

          {page === "info" && <InfoPage doc={doc} setup={setup} pages={pages} />}
          {page === "options" && <OptionsPage />}
        </div>
      </main>
    </div>
  );
}

// ---------- Seiten ----------

function InfoPage({ doc, setup, pages }: { doc: BackstageDocument; setup: PageSetup; pages: number }) {
  const paper = PAPERS.find((p) => p.id === paperOf(setup));
  return (
    <Section title="Informationen">
      <div className="bs-info-head">
        <FileText size={30} strokeWidth={1.4} />
        <div>
          <div className="bs-info-name">{doc.name}</div>
          <div className="bs-info-state">{doc.dirty ? "Ungespeicherte Änderungen" : "Alles gespeichert"}</div>
        </div>
      </div>
      <dl className="bs-facts">
        <Fact label="Speicherort" value={doc.path ?? "Noch nicht gespeichert"} />
        <Fact label="Format" value={!doc.path ? "Noch keines" : isWordPath(doc.path) ? "Word-Dokument (.docx)" : "Schreiber-Dokument (.schreiber)"} />
        {doc.word && doc.word.path !== doc.path && <Fact label="Geöffnet aus" value={doc.word.path} />}
        {doc.word?.backup && <Fact label="Original gesichert unter" value={doc.word.backup} />}
        {!!doc.word?.losses.length && <Fact label="Nicht übernommen" value={doc.word.losses.join(", ")} />}
        <Fact label="Seiten" value={String(pages)} />
        <Fact label="Papierformat" value={`${paper ? `${paper.label} (${paper.size})` : "Eigenes"}, ${isLandscape(setup) ? "quer" : "hoch"}`} />
      </dl>
    </Section>
  );
}

function OptionsPage() {
  const { theme, setTheme } = useAppTheme();
  return (
    <Section title="Optionen">
      <Heading>Darstellung</Heading>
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

      <Heading>Schreiben</Heading>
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
    <>
      <Heading>Updates</Heading>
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
      {state.kind === "available" && !canInstall && <Empty>Schreiber ist hier als Paket der Distribution installiert. Das neue Paket steht auf der Download-Seite; installiere es wie beim ersten Mal (apt, dnf oder pacman).</Empty>}
    </>
  );
}

// ---------- Bausteine ----------

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="bs-section">
      <h1 className="bs-title">{title}</h1>
      <div className="bs-stack">{children}</div>
    </section>
  );
}

function Heading({ children }: { children: ReactNode }) {
  return <h2 className="bs-heading">{children}</h2>;
}

function Empty({ children }: { children: ReactNode }) {
  return <div className="bs-empty">{children}</div>;
}

interface OptionProps {
  icon: LucideIcon;
  title: string;
  text: string;
  shortcut?: string;
  onClick: () => void;
}

/** Eine anklickbare Zeile mit Symbol, Titel und Erklärung */
function Option({ icon: Icon, title, text, shortcut, onClick }: OptionProps) {
  return (
    <button type="button" className="bs-option" onClick={onClick}>
      <span className="bs-option-icon">
        <Icon size={20} strokeWidth={1.6} />
      </span>
      <span className="bs-option-text">
        <span className="bs-option-title">{title}</span>
        <span className="bs-option-sub">{text}</span>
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
