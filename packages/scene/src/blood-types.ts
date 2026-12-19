/**
 * BloodTypes: what a blood type is (notebooks/assets.md, "blood types,
 * and giving blood"). The blood of four people side by side, a red cell
 * of each in its plasma, and under it the chain of sugars up close, which
 * is the same in all four but for its last sugar.
 */

import type { Blood, Disk, Placing } from "./blood-group.ts";
import {
  HUES,
  igms,
  bloodOf,
  disks,
  lastSugars,
  plasmaOf,
  rhD,
  sharedSugars,
} from "./blood-group.ts";
import { lined, part } from "./cell-draw.ts";
import { TAU, darker, dots, facets, lighter, spoke } from "./cell-geom.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, named, path, text } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import * as P from "./path.ts";
import { eased } from "./photosynthesis.ts";
import { drawnKeys } from "./unseen.ts";

export const GROUPS = ["A", "B", "AB", "O"] as const;
type Group = (typeof GROUPS)[number];

/** The places `layers` rests at. */
export const LAYERS = [
  "the chain of sugars every red cell has",
  "the last sugar, A or B, which makes the type; O has neither",
  "the plasma's antibodies, against the sugars the cells lack",
  "the RhD protein, which makes each of them positive",
] as const;
const LAST = LAYERS.length - 1;

export interface BloodTypesBuild {
  readonly layers: number;
  readonly types: readonly Group[];
  readonly names: boolean;
  readonly outline?: string | undefined;
}

// ----- Where things are ------------------------------------------------------------------

const WIDE = 2.1;
const GAP = 0.16;
const TOP = 1.42;
const FOOT = -1.42;
const R = 0.5;
const SUGAR = 0.2;
/** The chain up close: its membrane's height, and where its sugars are. */
const SKIN = -3.25;
const CHAIN = { first: 0.42, second: 0.84, last: 1.28, r: 0.165 } as const;
/** Where its antibodies are, each with the gap between two Ys to the cell. */
const CORNERS: readonly Placing[] = [
  { at: [-0.62, 0.99], turn: 0.874 },
  { at: [0.62, -0.99], turn: 0.246 },
];

const centerOf = (b: BloodTypesBuild, i: number): number =>
  (i - (b.types.length - 1) / 2) * (WIDE + GAP);

const boxed = (
  x: number,
  y0: number,
  y1: number,
  w: number,
  r: number,
): Vec[] => {
  const out: Vec[] = [];
  for (const [cx, cy, from] of [
    [x + w / 2 - r, y1 - r, 0],
    [x - w / 2 + r, y1 - r, 1],
    [x - w / 2 + r, y0 + r, 2],
    [x + w / 2 - r, y0 + r, 3],
  ] as const) {
    for (let k = 0; k <= 6; k++) {
      out.push(spoke([cx, cy], r, ((from + k / 6) * TAU) / 4));
    }
  }
  return out;
};
const hexagon = (at: Vec, r: number): Vec[] =>
  Array.from({ length: 6 }, (_, k) => spoke(at, r, (k / 6) * TAU));

// ----- Drawn --------------------------------------------------------------------------------

interface Drawing {
  readonly els: Element[];
  readonly anchors: Readonly<Record<string, Vec>>;
}

/** The antibodies in one type's plasma, at two corners. */
export const antibodiesIn = (
  group: string,
): (Placing & { readonly against: "A" | "B" })[] => {
  const kinds = plasmaOf(bloodOf(group));
  return kinds.length === 0
    ? []
    : CORNERS.map((corner, k) => ({
        ...corner,
        against: kinds[k % kinds.length]!,
      }));
};

function drawing(b: BloodTypesBuild): Drawing {
  const size = eased(b.layers, 0.1, 0.9);
  const come = eased(b.layers, 1.1, 1.9);
  const protein = eased(b.layers, 2.1, 2.9);
  const all = b.types.map((name, i) => {
    const x = centerOf(b, i);
    const blood: Blood = bloodOf(name);
    const cell: Disk = { at: [x, 0], r: R };
    // The chains stand apart on the close view where there are two.
    const chains =
      blood.sugars.length === 2
        ? [
            { x: x - 0.5, last: "A" as const },
            { x: x + 0.5, last: "B" as const },
          ]
        : [{ x, last: blood.sugars[0] }];
    return { name, x, blood, cell, chains };
  });
  const cells = all.map((p) => p.cell);
  const chains = all.flatMap((p) => p.chains);
  const tip = (x: number): Vec => [x, SKIN + CHAIN.last];
  const held = (against: "A" | "B") =>
    all.flatMap((p) =>
      antibodiesIn(p.name)
        .filter((a) => a.against === against)
        .map((a) => ({
          at: [p.x + a.at[0], a.at[1]] as Vec,
          turn: a.turn - 0.4 * (1 - come),
        })),
    );
  const IGM = { reach: 0.38 * come, stem: HUES.antibody };
  const pen = { fill: null, cap: "round", join: "round" } as const;
  const last = (kind: "A" | "B"): Element[] => {
    const at = chains.filter((c) => c.last === kind).map((c) => tip(c.x));
    if (size < 0.02 || at.length === 0) {
      return [];
    }
    const r = 0.18 * size;
    return [
      ...all.flatMap((p, i) =>
        lastSugars([p.cell], p.blood, kind, size, SUGAR).map((e): Element => ({
          ...e,
          key: `on${i}`,
        })),
      ),
      path(
        at.flatMap(([x, y]) =>
          P.polyline([
            [x, y - (CHAIN.last - CHAIN.second) * 0.6],
            [x, y],
          ]),
        ),
        { ...pen, stroke: HUES.shared, width: 0.05, key: "bond" },
      ),
      kind === "A"
        ? facets(
            at.map(([x, y]) => [
              [x - r, y - r],
              [x + r, y - r],
              [x + r, y + r],
              [x - r, y + r],
            ]),
            HUES.A,
            { key: "close" },
          )
        : dots(
            at.map((p) => [...p, 1.1 * r] as const),
            HUES.B,
            { key: "close" },
          ),
    ];
  };
  const first = (f: (p: (typeof all)[number]) => boolean) => all.find(f);
  const anchorOf = (key: string, p: Vec | undefined): Record<string, Vec> =>
    p === undefined ? {} : { [key]: p };
  const antiA = held("A");
  const antiB = held("B");
  return {
    els: [
      ...part("plasma", [
        facets(
          all.map((p) => boxed(p.x, FOOT, TOP, WIDE, 0.3)),
          HUES.plasma,
          { key: "body" },
        ),
        path(
          all.flatMap((p) =>
            P.polyline(boxed(p.x, FOOT, TOP, WIDE, 0.3), true),
          ),
          { ...pen, stroke: darker(HUES.plasma, 0.13), width: 0.025 },
        ),
      ]),
      ...part("closeUp", [
        facets(
          all.map((p) => boxed(p.x, SKIN - 0.42, SKIN, WIDE, 0.14)),
          HUES.cell,
          { key: "body" },
        ),
        path(
          all.flatMap((p) =>
            P.polyline([
              [p.x - WIDE / 2 + 0.12, SKIN - 0.05],
              [p.x + WIDE / 2 - 0.12, SKIN - 0.05],
            ]),
          ),
          { ...pen, stroke: lighter(HUES.cell, 0.12), width: 0.035 },
        ),
      ]),
      ...part("sharedSugars", [
        ...sharedSugars(cells, SUGAR),
        path(
          chains.flatMap(({ x }) => [
            ...P.polyline([
              [x, SKIN],
              [x, SKIN + CHAIN.second],
            ]),
            ...P.polyline([
              [x, SKIN + CHAIN.second],
              [x + 0.3, SKIN + CHAIN.second + 0.14],
            ]),
          ]),
          { ...pen, stroke: HUES.shared, width: 0.05, key: "bonds" },
        ),
        facets(
          chains.flatMap(({ x }) => [
            hexagon([x, SKIN + CHAIN.first], CHAIN.r),
            hexagon([x, SKIN + CHAIN.second], CHAIN.r),
            hexagon([x + 0.33, SKIN + CHAIN.second + 0.15], 0.125),
          ]),
          lighter(HUES.shared, 0.08),
          { key: "rings" },
        ),
      ]),
      ...part("redCells", disks(cells)),
      ...part("aSugars", last("A")),
      ...part("bSugars", last("B")),
      ...part("antiA", come < 0.02 ? [] : igms(antiA, "A", IGM)),
      ...part("antiB", come < 0.02 ? [] : igms(antiB, "B", IGM)),
      ...part("rhD", rhD(cells, protein)),
      ...(b.names
        ? part(
            "names",
            all.map((p) =>
              text(protein > 0.5 ? `${p.name}+` : p.name, {
                at: [p.x, TOP + 0.36],
                size: 0.5,
                fill: "#8a8f98",
                align: "center",
                key: p.name,
              }),
            ),
          )
        : []),
    ],
    anchors: {
      redCells: cells[0]!.at,
      plasma: [all[0]!.x, FOOT + 0.14],
      ...(b.names ? { names: [all[0]!.x, TOP + 0.7] as Vec } : {}),
      sharedSugars: [chains[0]!.x, SKIN + CHAIN.first],
      closeUp: [all[0]!.x + 0.7, SKIN - 0.22],
      ...(size < 0.02
        ? {}
        : {
            ...anchorOf(
              "aSugars",
              chains.filter((c) => c.last === "A").map((c) => tip(c.x))[0],
            ),
            ...anchorOf(
              "bSugars",
              chains.filter((c) => c.last === "B").map((c) => tip(c.x))[0],
            ),
          }),
      ...(come < 0.02
        ? {}
        : {
            ...anchorOf("antiA", antiA[0]?.at),
            ...anchorOf("antiB", antiB[0]?.at),
          }),
      ...(protein < 0.02 ? {} : { rhD: spoke(cells[0]!.at, R, TAU / 2) }),
      ...Object.fromEntries(
        GROUPS.flatMap((g) => {
          const p = first((q) => q.name === g);
          return p === undefined ? [] : [[`type${g}`, [p.x, TOP] as Vec]];
        }),
      ),
    },
  };
}

// ----- The component ----------------------------------------------------------------------------

const props = z.object({
  /** Blood types by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** 0 the sugars all share, 1 the last sugar, 2 the antibodies, 3 the RhD protein. */
  layers: z.number().default(2),
  /** Which of the four, from left to right. */
  types: z.array(z.enum(GROUPS)).default([...GROUPS]),
  /** False leaves the letters out. */
  names: z.boolean().default(true),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

function buildOf(p: Props): BloodTypesBuild {
  if (p.layers < 0 || p.layers > LAST) {
    throw new RenderError(
      `"layers" counts what is shown of a type, from 0, the sugars all share, to ${LAST}, the RhD protein, not ${p.layers}`,
      "layers",
    );
  }
  if (p.types.length === 0 || new Set(p.types).size < p.types.length) {
    throw new RenderError(
      `"types" names one to four of ${GROUPS.join(", ")}, each once`,
      "types",
    );
  }
  return {
    layers: p.layers,
    types: p.types,
    names: p.names,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
/** The build its props make, for its tests. */
export const bloodTypesBuild = (
  given: Record<string, unknown>,
): BloodTypesBuild => buildOf(props.parse(given));
export const drawBloodTypes = (b: BloodTypesBuild): Element[] => drawing(b).els;
export const bloodTypesAnchors = (
  b: BloodTypesBuild,
): Readonly<Record<string, Vec>> => drawing(b).anchors;

function absentOf(b: BloodTypesBuild): Record<string, string> {
  const here = drawnKeys(drawing(b).els);
  const sugar = (g: "A" | "B"): string =>
    b.types.some((t) => t.includes(g))
      ? `it is drawn from "layers" 1`
      : `no type in "types" has it: "${g}" and "AB" do`;
  const anti = (g: "A" | "B"): string =>
    b.types.some((t) => !t.includes(g))
      ? `the antibodies are drawn from "layers" 2`
      : `no type in "types" has it: the ones without the ${g} sugar do`;
  const why: Readonly<Record<string, string>> = {
    aSugars: sugar("A"),
    bSugars: sugar("B"),
    antiA: anti("A"),
    antiB: anti("B"),
    rhD: `it is drawn at "layers" 3`,
    names: `"names": false leaves them out`,
  };
  return Object.fromEntries(Object.entries(why).filter(([k]) => !here.has(k)));
}

export const BloodTypes = component({
  describe:
    "The four blood types side by side: the sugars on each one's red cells, and the antibodies in its plasma.",
  props,
  presets: "asset",
  render: (p: Props): Element[] => {
    const b = buildOf(p);
    return [
      group(
        { key: "bloodTypes", trueColor: true, scaleWidth: true },
        lined(drawBloodTypes(b), b.outline, ["plasma", "closeUp"], ["body"]),
      ),
    ];
  },
  anchors: (p: Props) => bloodTypesAnchors(buildOf(p)),
  absent: (p: Props) => absentOf(buildOf(p)),
  bounds: (p: Props) => {
    const b = buildOf(p);
    const half = (b.types.length * (WIDE + GAP) - GAP) / 2 + 0.08;
    return [-half, SKIN - 0.5, half, TOP + (b.names ? 0.75 : 0.08)] as const;
  },
});
