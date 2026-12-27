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
import { useAppTheme } from "../../lib/appTheme";
import { A4, type PageSetup } from "../../editor/page";
import "./Backstage.css";

/** Was die Datei-Ansicht von der Dokumentverwaltung braucht */
export interface BackstageDocument {
  name: string;
  path: string | null;
  dirty: boolean;
  newDocument: () => void;
  openDocument: (only?: "document" | "word") => void;
  save: () => void;
  saveAs: () => void;
  exportWord: () => void;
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
              <Option icon={FolderOpen} title="Dokument öffnen" text="Öffnet eine Schreiber-Datei (.schreiber) oder ein Word-Dokument (.docx)." shortcut="Strg+O" onClick={run(() => doc.openDocument())} />
              <Option icon={FileType} title="Word-Dokument öffnen" text="Liest eine .docx-Datei ein, um darin weiterzuschreiben." onClick={run(() => doc.openDocument("word"))} />
              <Heading>Zuletzt verwendet</Heading>
              <Empty>Hier erscheinen die zuletzt geöffneten Dokumente, sobald die Liste programmiert ist.</Empty>
            </Section>
          )}

          {page === "saveas" && (
            <Section title="Speichern unter">
              <Option icon={SaveAll} title="Schreiber-Dokument" text="Speichert als .schreiber an einem Ort deiner Wahl." shortcut="Strg+Umschalt+S" onClick={run(doc.saveAs)} />
              <Option icon={LayoutTemplate} title="Als Vorlage speichern" text="Macht aus dem Dokument eine wiederverwendbare Vorlage." soon />
            </Section>
          )}

          {page === "export" && (
            <Section title="Exportieren">
              <Option icon={FileDown} title="Als Word-Dokument (.docx)" text="Die Datei sieht in Word genauso aus wie hier." onClick={run(doc.exportWord)} />
              <Option icon={FileText} title="Als PDF" text="Fertige Seiten zum Weitergeben und Drucken." soon />
              <Option icon={FileType} title="Als reiner Text (.txt)" text="Nur der Text, ohne Formatierung." soon />
            </Section>
          )}

          {page === "print" && (
            <Section title="Drucken">
              <Option icon={Printer} title="Drucken" text="Schickt das Dokument an einen Drucker." shortcut="Strg+P" soon />
              <Option icon={FileText} title="Seitenansicht" text="Zeigt, wie die Seiten gedruckt aussehen." soon />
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
        <Fact label="Format" value="Schreiber-Dokument (.schreiber)" />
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
      <Setting title="Automatisch speichern" sub="Sichert das Dokument regelmäßig im Hintergrund" value="Aus" />
      <Setting title="Rechtschreibung" sub="Sprache und Prüfung beim Schreiben" value="Deutsch" />
      <Setting title="Maßeinheit" sub="Für Ränder und Abstände" value="Zentimeter" />
    </Section>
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
