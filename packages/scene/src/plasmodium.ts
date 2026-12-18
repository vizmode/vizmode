/**
 * Plasmodium: a malaria parasite's life in the blood
 * (notebooks/assets.md, "a malaria parasite in a red cell"). One count
 * takes it from a merozoite outside a red cell to the sixteen that come
 * out of it and hold the next.
 */

import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { MalariaBuild, MalariaColors } from "./malaria-draw.ts";
import { LAST, PAINTED, ROOM, drawMalaria } from "./malaria-draw.ts";
import { drawnKeys } from "./unseen.ts";

const PALETTE: MalariaColors = {
  redCell: "#b8342b",
  face: "#dc6f5d",
  hemoglobin: "#a32a22",
  vacuole: "#f3d9c8",
  parasite: "#8ea6dc",
  nuclei: "#5a2d82",
  rhoptries: "#e0a13a",
  foodVacuole: "#d9e3f7",
  hemozoin: "#6e4726",
};

const props = z.object({
  /** A parasite by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  infect: z.number().default(0),
  colors: z
    .strictObject(
      Object.fromEntries(
        PAINTED.map((k) => [k, z.string().optional()]),
      ) as Record<keyof MalariaColors, z.ZodOptional<z.ZodString>>,
    )
    .prefault({}),
});
type Props = z.infer<typeof props>;

function buildOf(p: Props): MalariaBuild {
  if (p.infect < 0 || p.infect > LAST) {
    throw new RenderError(
      `"infect" counts the steps from a parasite outside a red cell to the many that leave it, from 0 to ${LAST}, not ${p.infect}`,
      "infect",
    );
  }
  return {
    at: p.infect,
    colors: {
      ...PALETTE,
      ...Object.fromEntries(
        Object.entries(p.colors).flatMap(([k, v]) =>
          v === undefined ? [] : [[k, named(v, {})]],
        ),
      ),
    },
  };
}

/** The build a parasite's props make, for its tests. */
export const malariaBuild = (given: Record<string, unknown>): MalariaBuild =>
  buildOf(props.parse(given));

/** What isn't drawn now, and the moment that draws it. */
function absentOf(b: MalariaBuild): Record<string, string> {
  const here = drawnKeys(drawMalaria(b).els);
  const out: Record<string, string> = {};
  for (const [k, why] of [
    [
      "vacuole",
      `the parasite lies in it only while it is in the cell: give "infect" from 1.7 to 4`,
    ],
    [
      "parasite",
      `it is this between coming in and dividing: give "infect" 2 or 3, or name "merozoites"`,
    ],
    [
      "merozoites",
      `they are drawn before one goes in and once it has divided: give "infect" 0, 1, 4 or 5, or name "parasite"`,
    ],
    [
      "rhoptries",
      `they are at a merozoite's narrow end: give "infect" 0, 1, 4 or 5`,
    ],
    ["foodVacuole", `it forms as the parasite eats: give "infect" 3 or 4`],
    [
      "hemozoin",
      `it is what is left of the hemoglobin it has eaten: give "infect" from 3`,
    ],
    [
      "knobs",
      `the parasite makes them once it has grown: give "infect" from 3`,
    ],
  ] as const) {
    if (!here.has(k)) {
      out[k] = why;
    }
  }
  return out;
}

export const Plasmodium = component({
  describe: "A malaria parasite goes through its life in a red blood cell.",
  props,
  presets: "asset",
  render: (p: Props): Element[] => [
    group(
      { key: "scene", trueColor: true, scaleWidth: true },
      drawMalaria(buildOf(p)).els,
    ),
  ],
  anchors: (p: Props) => ({ ...drawMalaria(buildOf(p)).anchors }),
  absent: (p: Props) => absentOf(buildOf(p)),
  bounds: () => ROOM,
});
