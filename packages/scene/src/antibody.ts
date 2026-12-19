/**
 * Antibody: one antibody and what it binds (notebooks/assets.md,
 * "antibodies, and a second meeting"): two heavy chains and two light in
 * a Y, its two tips alike, or the five such units of an IgM. What the
 * body does to make them is ImmuneResponse's.
 */

import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { AntibodyBuild, AntibodyColors } from "./antibody-draw.ts";
import { CLASSES, drawAntibody, roomOf } from "./antibody-draw.ts";
import { drawnKeys } from "./unseen.ts";

export const PALETTE: AntibodyColors = {
  heavyChains: "#4a6fb3",
  lightChains: "#3f9a8a",
  variableRegions: "#f0c86a",
  bindingSites: "#e0723a",
  disulfideBonds: "#f2d44e",
  sugars: "#8fb84a",
  jChain: "#8c6bb8",
  antigen: "#b04a6a",
  epitope: "#e79ab0",
};

const props = z.object({
  /** An antibody by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  class: z.enum(CLASSES).default("IgG"),
  bind: z.number().optional(),
  colors: z
    .strictObject(
      Object.fromEntries(
        Object.keys(PALETTE).map((k) => [k, z.string().optional()]),
      ) as Record<keyof AntibodyColors, z.ZodOptional<z.ZodString>>,
    )
    .prefault({}),
});
type Props = z.infer<typeof props>;

function buildOf(p: Props): AntibodyBuild {
  if (p.bind !== undefined && (p.bind < 0 || p.bind > 1)) {
    throw new RenderError(
      `"bind" is how far it holds its antigens, from 0 with none to 1 with one at every site, not ${p.bind}`,
      "bind",
    );
  }
  return {
    class: p.class,
    ...(p.bind === undefined ? {} : { bind: p.bind }),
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

/** The build an antibody's props make, for its tests. */
export const antibodyBuild = (given: Record<string, unknown>): AntibodyBuild =>
  buildOf(props.parse(given));

function absentOf(b: AntibodyBuild): Record<string, string> {
  const here = drawnKeys(drawAntibody(b).els);
  return Object.fromEntries(
    (
      [
        ["antigen", `it is drawn while it is bound: give "bind", from 0 to 1`],
        ["epitope", `it is drawn on the antigen: give "bind", from 0 to 1`],
        ["jChain", `it bridges two of an IgM's five units: "class": "IgM"`],
      ] as const
    ).filter(([k]) => !here.has(k)),
  );
}

export const Antibody = component({
  describe: "One antibody, and the antigens it binds.",
  props,
  presets: "asset",
  render: (p: Props): Element[] => [
    group(
      { key: "antibody", trueColor: true, scaleWidth: true },
      drawAntibody(buildOf(p)).els,
    ),
  ],
  anchors: (p: Props) => ({ ...drawAntibody(buildOf(p)).anchors }),
  absent: (p: Props) => absentOf(buildOf(p)),
  bounds: (p: Props) => roomOf(buildOf(p)),
});
