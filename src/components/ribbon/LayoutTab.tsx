import { CM_TO_TWIPS, MARGIN_PRESETS, PAPERS, fitMargins, isLandscape, marginPresetOf, pageSetupFromPreset, paperOf, withPaper, type MarginPresetId, type PageSetup, type PaperId } from "../../editor/page";
import { Select } from "../ui/Select";
import { NumberField } from "./NumberField";
import { RibbonGroup, RibbonRow } from "./RibbonParts";

interface LayoutTabProps {
  setup: PageSetup;
  onSetup: (setup: PageSetup) => void;
}

const MARGINS = MARGIN_PRESETS.map((p) => ({ value: p.id as MarginPresetId | "custom", label: p.label, hint: p.hint }));
const PAPER_OPTIONS = PAPERS.map((p) => ({ value: p.id as PaperId | "custom", label: p.label, hint: p.size }));
const ORIENTATIONS = [
  { value: "portrait" as const, label: "Hochformat" },
  { value: "landscape" as const, label: "Querformat" },
];

const SIDES = [
  [
    { key: "marginTop", label: "Oben" },
    { key: "marginBottom", label: "Unten" },
  ],
  [
    { key: "marginLeft", label: "Links" },
    { key: "marginRight", label: "Rechts" },
  ],
] as const;

const cm = (twips: number) => (twips / CM_TO_TWIPS).toFixed(2).replace(".", ",");

/** Reiter "Layout": Papier, Ausrichtung und Seitenränder (Voreinstellungen wie in Word oder eigene Werte) */
export function LayoutTab({ setup, onSetup }: LayoutTabProps) {
  const margins = marginPresetOf(setup) ?? "custom";
  const paper = paperOf(setup) ?? "custom";

  const setMargin = (key: (typeof SIDES)[number][number]["key"], text: string) => {
    const value = parseFloat(text.replace(",", "."));
    if (!Number.isFinite(value) || value < 0) return;
    onSetup(fitMargins({ ...setup, [key]: Math.round(value * CM_TO_TWIPS) }));
  };

  return (
    <>
      <RibbonGroup label="Papier">
        <RibbonRow>
          <span className="rb-field-label">Format</span>
          <Select
            size="sm"
            className="rb-page"
            ariaLabel="Papierformat"
            value={paper}
            options={paper === "custom" ? [{ value: "custom" as const, label: "Eigenes", hint: "" }, ...PAPER_OPTIONS] : PAPER_OPTIONS}
            menuWidth={220}
            returnFocus={false}
            onChange={(id) => id !== "custom" && onSetup(withPaper(setup, id, isLandscape(setup)))}
          />
        </RibbonRow>
        <RibbonRow>
          <span className="rb-field-label">Ausrichtung</span>
          <Select size="sm" className="rb-page" ariaLabel="Ausrichtung" value={isLandscape(setup) ? "landscape" : "portrait"} options={ORIENTATIONS} returnFocus={false} onChange={(id) => onSetup(withPaper(setup, paperOf(setup), id === "landscape"))} />
        </RibbonRow>
      </RibbonGroup>

      <RibbonGroup label="Seitenränder in cm">
        <div className="rb-row">
          <span className="rb-field-label rb-narrow">Ränder</span>
          <Select
            size="sm"
            className="rb-page"
            ariaLabel="Seitenränder"
            value={margins}
            options={margins === "custom" ? [{ value: "custom" as const, label: "Eigene", hint: "" }, ...MARGINS] : MARGINS}
            menuWidth={220}
            returnFocus={false}
            onChange={(id) => {
              const preset = MARGIN_PRESETS.find((p) => p.id === id);
              // Nur Papier und Ränder; alles andere an der Seite bleibt
              if (preset) onSetup({ ...setup, ...pageSetupFromPreset(preset, setup) });
            }}
          />
          <div className="rb-sides">
            {SIDES.map((row) => (
              <RibbonRow key={row[0].key}>
                {row.map((side) => (
                  <label key={side.key} className="rb-margin">
                    <span>{side.label}</span>
                    <NumberField label={`Rand ${side.label.toLowerCase()} in Zentimetern`} value={cm(setup[side.key])} onCommit={(text) => setMargin(side.key, text)} />
                  </label>
                ))}
              </RibbonRow>
            ))}
          </div>
        </div>
      </RibbonGroup>
    </>
  );
}
