import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowLeft,
  FileDown,
  FilePlus,
  FileText,
  FileType,
  FolderOpen,
  Info,
  LayoutTemplate,
  Printer,
  Save,
  SaveAll,
  Settings,
  type LucideIcon,
} from "lucide-react";
import { invoke } from "@tauri-apps/api/core";
import { inTauri } from "../../document/files";
import { useAppTheme } from "../../lib/appTheme";
import { A4, type PageSetup } from "../../editor/page";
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
  { id: "info", label: "Informationen", icon: Info },
];

const OPTIONS: NavEntry = { id: "options", label: "Optionen", icon: Settings };

/**
 * Die Datei-Ansicht wie in Word: Sie legt sich über Menüband und Seite. Links die Seitenleiste mit den Befehlen
 * (Optionen unten), rechts die Einstellungen zum gewählten Befehl. Noch nicht programmierte Funktionen stehen als
 * ausgegraute Platzhalter mit dem Hinweis "Bald" da.
 */
export function Backstage({ doc, setup, pages, onClose }: BackstageProps) {
  const [page, setPage] = useState<PageId>("info");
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
        <button type="button" className="bs-back" onClick={onClose}>
          <ArrowLeft size={17} strokeWidth={1.9} />
          <span>Zurück zum Dokument</span>
        </button>
        <div className="bs-list">{NAV.map(renderItem)}</div>
        <div className="bs-nav-end">{renderItem(OPTIONS)}</div>
      </nav>

      <main className="bs-content">
        <div className="bs-page" key={page}>
          {page === "new" && (
            <Section title="Neu">
              <Option icon={FilePlus} title="Leeres Dokument" text="Beginnt mit einer leeren A4-Seite." shortcut="Strg+N" onClick={run(doc.newDocument)} />
              <Option icon={LayoutTemplate} title="Aus Vorlage" text="Briefe, Lebenslauf und andere fertige Vorlagen." soon />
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
              <Option icon={LayoutTemplate} title="Als Vorlage speichern" text="Macht aus dem Dokument eine wiederverwendbare Vorlage." soon />
            </Section>
          )}

          {page === "export" && (
            <Section title="Exportieren">
              <Option icon={FileDown} title="Kopie als Word-Dokument (.docx)" text="Legt eine Kopie ab; du arbeitest an der bisherigen Datei weiter." onClick={run(doc.exportWord)} />
              <Option icon={FileText} title="Als PDF" text="Fertige Seiten zum Weitergeben und Drucken." onClick={run(doc.exportPdf)} />
              <Option icon={FileType} title="Als reiner Text (.txt)" text="Nur der Text, ohne Formatierung." soon />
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
  const isA4 = setup.width === A4.width && setup.height === A4.height;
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
        <Fact label="Papierformat" value={isA4 ? "A4 (21 × 29,7 cm)" : "Benutzerdefiniert"} />
        <Fact label="Titel, Autor, Stichwörter" value="Folgt" soon />
        <Fact label="Dokument schützen" value="Folgt" soon />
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
      <Setting title="Standardschrift" sub="Schrift und Größe für neue Dokumente" value="Calibri 11" />
      <div className="bs-setting">
        <div className="bs-setting-text">
          <div className="bs-setting-title">Automatisch sichern</div>
          <div className="bs-setting-sub">Ungespeicherte Arbeit wird nebenher gesichert und nach einem Absturz angeboten. Die Datei selbst ändert erst „Speichern“.</div>
        </div>
        <span className="bs-setting-value">{`Alle ${AUTOSAVE_SECONDS} Sekunden`}</span>
      </div>
      <SpellingSetting />
      <Setting title="Maßeinheit" sub="Für Ränder und Abstände" value="Zentimeter" />
    </Section>
  );
}

/** Die Rechtschreibprüfung läuft, sobald ein Wörterbuch installiert ist; hier steht, ob eines da ist */
function SpellingSetting() {
  const [installed, setInstalled] = useState<string[] | null>(null);
  useEffect(() => {
    if (inTauri) void invoke<string[]>("dictionaries").then(setInstalled, () => setInstalled(null));
  }, []);
  const german = installed?.some((d) => d === "de_CH");
  return (
    <div className="bs-setting">
      <div className="bs-setting-text">
        <div className="bs-setting-title">Rechtschreibung</div>
        <div className="bs-setting-sub">
          {installed && !german ? (
            <>
              Es fehlt das deutsche Wörterbuch. Im Terminal installieren und Schreiber neu starten: <code>sudo pacman -S hunspell-de</code>
            </>
          ) : (
            "Falsch geschriebene Wörter werden unterstrichen; Vorschläge gibt es mit Rechtsklick."
          )}
        </div>
      </div>
      <span className="bs-setting-value">{installed && !german ? "Aus" : "Deutsch (Schweiz)"}</span>
    </div>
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
  /** Noch nicht programmiert: ausgegraut, mit "Bald" */
  soon?: boolean;
  onClick?: () => void;
}

/** Eine Zeile mit Symbol, Titel und Erklärung; anklickbar, oder ein Platzhalter */
function Option({ icon: Icon, title, text, shortcut, soon, onClick }: OptionProps) {
  return (
    <button type="button" className="bs-option" disabled={soon} onClick={onClick} title={soon ? "Folgt in einer späteren Phase" : undefined}>
      <span className="bs-option-icon">
        <Icon size={20} strokeWidth={1.6} />
      </span>
      <span className="bs-option-text">
        <span className="bs-option-title">{title}</span>
        <span className="bs-option-sub">{text}</span>
      </span>
      {soon ? <span className="bs-badge">Bald</span> : shortcut && <kbd className="bs-kbd">{shortcut}</kbd>}
    </button>
  );
}

function Fact({ label, value, soon }: { label: string; value: string; soon?: boolean }) {
  return (
    <div className={`bs-fact${soon ? " soon" : ""}`}>
      <dt>{label}</dt>
      <dd>{soon ? <span className="bs-badge">Bald</span> : value}</dd>
    </div>
  );
}

/** Eine Einstellung, die noch nicht wirkt: der Wert steht da, ist aber ausgegraut */
function Setting({ title, sub, value }: { title: string; sub: string; value: string }) {
  return (
    <div className="bs-setting soon" aria-disabled="true">
      <div className="bs-setting-text">
        <div className="bs-setting-title">{title}</div>
        <div className="bs-setting-sub">{sub}</div>
      </div>
      <span className="bs-setting-value">{value}</span>
      <span className="bs-badge">Bald</span>
    </div>
  );
}
