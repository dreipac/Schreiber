import { RotateCcw } from "lucide-react";
import { MAX_ZOOM, MIN_ZOOM } from "../../editor/page";
import { DEFAULT_SCALE, SCALE_STEPS, useAppScale } from "../../lib/appScale";
import { Checkbox } from "../ui/Checkbox";
import { Segment } from "../ui/Segment";
import { RibbonGroup, RibbonRow, RibbonTextButton } from "./RibbonParts";

/** Was der Reiter "Ansicht" steuert: Lineal, Gliederung und Zoom des Dokuments (die Größe der Oberfläche liegt im Programm selbst) */
export interface ViewActions {
  showRuler: boolean;
  onRuler: (show: boolean) => void;
  outlineOpen: boolean;
  onOutline: () => void;
  overviewOpen: boolean;
  onOverview: () => void;
  zoom: number;
  onZoom: (zoom: number) => void;
}

const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2].filter((z) => z >= MIN_ZOOM && z <= MAX_ZOOM);

/** Reiter "Ansicht": was am Fenster zu sehen ist, die Seitenübersicht und wie groß */
export function ViewTab({ view }: { view: ViewActions }) {
  const { scale, setScale } = useAppScale();
  // Der Zoom kann zwischen den Stufen stehen (Strg+Mausrad): dann ist keine Stufe gewählt
  const zoomStep = ZOOMS.find((z) => Math.abs(z - view.zoom) < 0.005) ?? null;

  return (
    <>
      <RibbonGroup label="Anzeigen">
        <RibbonRow>
          <Checkbox label="Lineal" checked={view.showRuler} onChange={view.onRuler} />
        </RibbonRow>
        <RibbonRow>
          <Checkbox label="Gliederung" checked={view.outlineOpen} onChange={() => view.onOutline()} />
        </RibbonRow>
      </RibbonGroup>

      <RibbonGroup label="Seiten">
        <RibbonRow>
          <Checkbox label="Seitenübersicht" checked={view.overviewOpen} onChange={() => view.onOverview()} />
        </RibbonRow>
      </RibbonGroup>

      <RibbonGroup label="Zoom des Dokuments">
        <span className="rb-field-label">Dokument</span>
        <div className="rb-row" onMouseDown={(e) => e.preventDefault()}>
          <Segment ariaLabel="Zoom des Dokuments" options={ZOOMS.map((z) => ({ value: z as number | null, label: `${Math.round(z * 100)} %` }))} value={zoomStep} onChange={(z) => z !== null && view.onZoom(z)} />
        </div>
      </RibbonGroup>

      <RibbonGroup label="Größe des Programms">
        <span className="rb-field-label">Oberfläche</span>
        <div className="rb-row" onMouseDown={(e) => e.preventDefault()}>
          <Segment ariaLabel="Größe des Programms" options={SCALE_STEPS.map((s) => ({ value: s.label, label: `${s.label} %` }))} value={scale} onChange={setScale} />
          <RibbonTextButton icon={RotateCcw} label="Standard" disabled={scale === DEFAULT_SCALE} onClick={() => setScale(DEFAULT_SCALE)} />
        </div>
      </RibbonGroup>
    </>
  );
}
