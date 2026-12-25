import { MARGIN_PRESETS, marginPresetOf, pageSetupFromPreset, type MarginPresetId, type PageSetup } from "../../editor/page";
import { Select } from "../ui/Select";
import { RibbonGroup, RibbonRow } from "./RibbonParts";

interface LayoutTabProps {
  setup: PageSetup;
  onSetup: (setup: PageSetup) => void;
}

const OPTIONS = MARGIN_PRESETS.map((p) => ({ value: p.id as MarginPresetId | "custom", label: p.label, hint: p.hint }));

/** Reiter "Layout": Seitenränder (Voreinstellungen wie in Word) und das Papierformat */
export function LayoutTab({ setup, onSetup }: LayoutTabProps) {
  const current = marginPresetOf(setup) ?? "custom";
  const options = current === "custom" ? [{ value: "custom" as const, label: "Benutzerdefiniert", hint: "" }, ...OPTIONS] : OPTIONS;

  return (
    <>
      <RibbonGroup label="Seite einrichten">
        <RibbonRow>
          <span className="rb-field-label">Seitenränder</span>
          <Select
            size="sm"
            className="rb-margins"
            ariaLabel="Seitenränder"
            value={current}
            options={options}
            menuWidth={220}
            returnFocus={false}
            onChange={(id) => {
              const preset = MARGIN_PRESETS.find((p) => p.id === id);
              if (preset) onSetup(pageSetupFromPreset(preset));
            }}
          />
        </RibbonRow>
        <RibbonRow>
          <span className="rb-field-label">Papierformat</span>
          <span className="rb-static">A4 (21 × 29,7 cm), hochkant</span>
        </RibbonRow>
      </RibbonGroup>
    </>
  );
}
