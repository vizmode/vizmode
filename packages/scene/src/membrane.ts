/**
 * Membrane: a stretch of a cell's membrane cut down through
 * (notebooks/assets.md, "a cell's membrane, and what crosses it"): its
 * two layers of lipids, the proteins set in them, and what goes through,
 * the outside of the cell above and the inside below.
 *
 * It is no form of Cell's, where a membrane is a line round the cell:
 * here the line is what is drawn. Each process that takes something
 * across is a count of its own (membrane-cross.ts), and what it moves is
 * in the water only where that count is given, so a membrane by itself
 * is drawn by itself.
 */

import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { lined } from "./cell-draw.ts";
import { drawSheet, waterline } from "./membrane-draw.ts";
import type {
  MembraneBuild,
  MembraneColors,
  Process,
  Protein,
} from "./membrane-types.ts";
import {
  NM,
  PAINTED,
  PROCESSES,
  PROCESS_NAMES,
  PROTEINS,
  SHOWN,
  TALL,
  THROUGH,
  TONICITIES,
  spanOf,
} from "./membrane-types.ts";
import { drawnKeys } from "./unseen.ts";

export const PALETTE: MembraneColors = {
  heads: "#c8784f",
  tails: "#d9a441",
  cholesterol: "#8a6a2c",
  glycolipids: "#4f9a86",
  markedLipids: "#c22f6e",
  glycoprotein: "#7c62b0",
  sugars: "#4f9a86",
  peripheralProtein: "#8f8a3c",
  channel: "#3f74b0",
  carrier: "#3d8f5f",
  pump: "#b04a6a",
  aquaporin: "#2f8fa8",
  symporter: "#6f7fc4",
  atp: "#e07b1f",
  phosphate: "#f0b429",
  sodium: "#9a5fd0",
  potassium: "#1f8a70",
  glucose: "#d9480f",
  oxygen: "#d63c3c",
  solute: "#a2692f",
  water: "#2b7fd0",
  extracellularFluid: "#4f9fce",
  cytoplasm: "#f2d6c0",
};

/** What each process is, for what is said of it. */
const SAID: Readonly<Record<Process, string>> = {
  diffuse: "oxygen going straight through the lipids",
  osmosis: "water going to where there is more that can't cross",
  flow: "the channel opening to let sodium in",
  carry: "the carrier taking glucose in",
  pump: "the pump sending sodium out and taking potassium in",
  cotransport: "the symporter taking glucose in with sodium",
};

const props = z.object({
  /** A membrane by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  proteins: z
    .array(z.enum(PROTEINS))
    .default(["glycoprotein", "channel", "carrier", "pump", "aquaporin"]),
  cholesterol: z.boolean().default(true),
  tonicity: z.enum(TONICITIES).default("hypotonic"),
  ...(Object.fromEntries(
    PROCESS_NAMES.map((k) => [k, z.number().optional()]),
  ) as Record<Process, z.ZodOptional<z.ZodNumber>>),
  drift: z.number().optional(),
  colors: z
    .strictObject(
      Object.fromEntries(
        PAINTED.map((k) => [k, z.string().optional()]),
      ) as Record<keyof MembraneColors, z.ZodOptional<z.ZodString>>,
    )
    .prefault({}),
  seed: z.number().int().default(1),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

const refuse = (message: string, prop: string): never => {
  throw new RenderError(message, prop);
};

/** The most the lipids may have changed places: each is walked to. */
const DRIFTS = 400;

function buildOf(p: Props): MembraneBuild {
  const twice = p.proteins.find((k, i) => p.proteins.indexOf(k) !== i);
  if (twice !== undefined) {
    refuse(
      `"proteins" names each protein once, and "${twice}" is there twice`,
      "proteins",
    );
  }
  if (p.proteins.includes("carrier") && p.proteins.includes("symporter")) {
    refuse(
      `a cell that takes glucose up with sodium has its "carrier" in another face of it, where the glucose leaves: draw "carrier" or "symporter" in one membrane, not both`,
      "proteins",
    );
  }
  for (const k of PROCESS_NAMES) {
    const t = p[k];
    if (t === undefined) {
      continue;
    }
    const last = PROCESSES[k];
    if (t < 0 || t > last) {
      refuse(`"${k}" counts ${SAID[k]}, from 0 to ${last}, not ${t}`, k);
    }
    const by = THROUGH[k];
    if (by !== undefined && !p.proteins.includes(by)) {
      refuse(
        `"${k}" is ${SAID[k]}, and this membrane has no ${by}: add "${by}" to "proteins"${by === "symporter" ? `, in place of "carrier"` : ""}`,
        k,
      );
    }
  }
  if (p.drift !== undefined && (p.drift < 0 || p.drift > DRIFTS)) {
    refuse(
      `"drift" counts how often the lipids have changed places with their neighbors, from 0 to ${DRIFTS}, not ${p.drift}`,
      "drift",
    );
  }
  return {
    proteins: p.proteins,
    cholesterol: p.cholesterol,
    tonicity: p.tonicity,
    at: Object.fromEntries(
      PROCESS_NAMES.flatMap((k) => (p[k] === undefined ? [] : [[k, p[k]]])),
    ),
    ...(p.drift === undefined ? {} : { drift: p.drift }),
    seed: p.seed,
    ...(p.outline === undefined ? {} : { outline: named(p.outline, {}) }),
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

/** The build a membrane's props make, for its tests. */
export const membraneBuild = (given: Record<string, unknown>): MembraneBuild =>
  buildOf(props.parse(given));

export function drawMembrane(b: MembraneBuild): Element[] {
  return [
    group({ key: "sheet", trueColor: true, scaleWidth: true }, [
      ...lined(
        drawSheet(b).els,
        b.outline,
        ["cytoplasm"],
        ["outside"],
        (color) => [waterline(b, color)],
      ),
    ]),
  ];
}

/** The same box whatever crosses, and however far the membrane has moved. */
export function membraneBounds(
  b: MembraneBuild,
): readonly [number, number, number, number] {
  const w = (spanOf(b.proteins) / 2) * NM + 0.02;
  const h = TALL * NM + 0.02;
  return [-w, -h, w, h];
}

/** What isn't drawn now, and the count or the protein that draws it. */
function absentOf(b: MembraneBuild): Record<string, string> {
  const here = drawnKeys(drawSheet(b).els);
  const out: Record<string, string> = {};
  const say = (k: string, why: string): void => {
    if (!here.has(k) && out[k] === undefined) {
      out[k] = why;
    }
  };
  for (const k of PROCESS_NAMES) {
    const by = THROUGH[k];
    const has = by === undefined || b.proteins.includes(by);
    for (const what of SHOWN[k]) {
      say(
        what,
        `${what} is drawn where it is shown crossing: give "${k}", from 0 to ${PROCESSES[k]}, ${SAID[k]}${has ? "" : `, and "${by}" among the "proteins"`}`,
      );
    }
  }
  for (const [k, when] of [
    ["atp", "from one whole number to a quarter of the way to the next"],
    ["adp", "from about 0.3 to 0.6 of the way through a turn"],
    ["phosphate", "from about 0.3 to 0.9 of the way through a turn"],
  ] as const) {
    say(
      k,
      `the pump's ${k === "phosphate" ? k : k.toUpperCase()} is drawn as it turns, by "pump", ${when}`,
    );
  }
  for (const k of PROTEINS) {
    say(k, `this membrane has no ${k}: add "${k}" to its "proteins"`);
  }
  for (const [k, of] of [
    ["gate", "channel"],
    ["betaSubunit", "pump"],
    ["sugars", "glycoprotein"],
  ] as const satisfies readonly (readonly [string, Protein])[]) {
    say(k, `it is the ${of}'s: add "${of}" to the membrane's "proteins"`);
  }
  say("cholesterol", `this membrane is drawn without it: "cholesterol": true`);
  say(
    "markedLipids",
    `a few lipids are marked to be followed as they drift: give "drift", from 0`,
  );
  say(
    "peripheralProtein",
    `it is drawn on the inner face of a membrane with two proteins or more through it`,
  );
  say(
    "glycolipids",
    `they stand between the proteins of a membrane that has some: add one to "proteins"`,
  );
  return out;
}

export const Membrane = component({
  describe: "A cell's membrane, and what crosses it.",
  props,
  presets: "asset",
  fixes: { outline: "outline" },
  render: (p: Props) => drawMembrane(buildOf(p)),
  anchors: (p: Props): Record<string, Vec> => ({
    ...drawSheet(buildOf(p)).anchors,
  }),
  absent: (p: Props) => absentOf(buildOf(p)),
  bounds: (p: Props) => membraneBounds(buildOf(p)),
});
