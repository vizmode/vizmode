/**
 * ImmuneResponse: how the body makes antibodies to a germ, and is ready
 * for it the second time (notebooks/assets.md, "antibodies, and a second
 * meeting"). One count takes it from before the first meeting, with the
 * germ or with a vaccine, to after the second.
 */

import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { ResponseBuild, ResponseColors } from "./response-draw.ts";
import { FIRSTS, LAST, drawResponse, roomOf } from "./response-draw.ts";
import { drawnKeys } from "./unseen.ts";

export const PALETTE: ResponseColors = {
  bCells: "#a9c0e6",
  bNuclei: "#5b4396",
  memoryCells: "#f0c86a",
  plasmaCells: "#e6b3cf",
  plasmaNuclei: "#8a3f74",
  helperTCell: "#9fd0b4",
  tNucleus: "#2f7a57",
  receptors: "#6f86b8",
  antibodies: "#e0872f",
  pathogen: "#6f9a4a",
  antigens: "#d0453d",
  others: "#8a8f98",
  curve: "#e0872f",
  axis: "#8a8f98",
};

const props = z.object({
  /** A response by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  first: z.enum(FIRSTS).default("infection"),
  respond: z.number().default(0),
  curve: z.boolean().default(true),
  colors: z
    .strictObject(
      Object.fromEntries(
        Object.keys(PALETTE).map((k) => [k, z.string().optional()]),
      ) as Record<keyof ResponseColors, z.ZodOptional<z.ZodString>>,
    )
    .prefault({}),
});
type Props = z.infer<typeof props>;

function buildOf(p: Props): ResponseBuild {
  if (p.respond < 0 || p.respond > LAST) {
    throw new RenderError(
      `"respond" counts the steps from before the first meeting to after the second, from 0 to ${LAST}, not ${p.respond}`,
      "respond",
    );
  }
  return {
    first: p.first,
    at: p.respond,
    curve: p.curve,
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

/** The build a response's props make, for its tests. */
export const responseBuild = (given: Record<string, unknown>): ResponseBuild =>
  buildOf(props.parse(given));

/** What isn't drawn now, and the moment that draws it. */
function absentOf(b: ResponseBuild): Record<string, string> {
  const here = drawnKeys(drawResponse(b).els);
  const out: Record<string, string> = {};
  for (const [k, why] of [
    [
      "helperTCell",
      `it comes to the B cell at the first meeting: give "respond", from 0.8 to 1.5`,
    ],
    [
      "plasmaCells",
      `they are drawn while they make antibodies: give "respond" 3 or 6`,
    ],
    [
      "memoryCells",
      `they are drawn once there are any: give "respond", from 2.1`,
    ],
    [
      "antibodies",
      `they are drawn once any are made: give "respond", from 2.7`,
    ],
    [
      "pathogen",
      b.first === "vaccine" && b.at < 4.2
        ? `a vaccine has only its antigens: the germ itself comes at "respond" 5`
        : `it is gone at this step: give "respond" 1, 3 or 5`,
    ],
    [
      "antigens",
      `the germ they are on is gone at this step: give "respond" 1, 3 or 5`,
    ],
    ["curve", `it is left out: give "curve": true`],
  ] as const) {
    if (!here.has(k)) {
      out[k] = why;
    }
  }
  return out;
}

export const ImmuneResponse = component({
  describe: "A first meeting with a germ or a vaccine, and a second.",
  props,
  presets: "asset",
  render: (p: Props): Element[] => [
    group(
      { key: "response", trueColor: true, scaleWidth: true },
      drawResponse(buildOf(p)).els,
    ),
  ],
  anchors: (p: Props) => ({ ...drawResponse(buildOf(p)).anchors }),
  absent: (p: Props) => absentOf(buildOf(p)),
  bounds: (p: Props) => roomOf(buildOf(p)),
});
