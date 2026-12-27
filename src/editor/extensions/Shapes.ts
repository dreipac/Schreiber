import { Extension } from "@tiptap/core";
import { cleanShapes } from "../shapes";

/** Die an einem Absatz verankerten Formen (siehe shapes.ts). Gezeichnet werden sie von ShapeLayer.tsx. */
export const Shapes = Extension.create({
  name: "shapes",

  addGlobalAttributes() {
    return [
      {
        types: ["paragraph", "heading"],
        attributes: {
          shapes: {
            default: null,
            // Beim Teilen eines Absatzes (Enter) bleiben die Formen beim ersten Teil, sonst stünden sie doppelt da
            keepOnSplit: false,
            parseHTML: (el) => {
              try {
                return cleanShapes(JSON.parse(el.getAttribute("data-shapes") ?? "null"));
              } catch {
                return null;
              }
            },
            renderHTML: (attrs) => {
              const shapes = cleanShapes(attrs.shapes);
              return shapes ? { "data-shapes": JSON.stringify(shapes) } : {};
            },
          },
        },
      },
    ];
  },
});
