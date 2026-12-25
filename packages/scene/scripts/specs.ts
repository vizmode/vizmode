/**
 * The figures' specs on disk (anatomy/specs/), and how the generators
 * (skeleton.ts, body.ts) make a figure of one: what its parts are is the
 * generator's, and what else its spec says of it is kept.
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { FigureSpec, PartSpec } from "./anatomy.ts";
import { MISPLACED, drawFigure, unseen, writeFigure } from "./anatomy.ts";
import type { Lists, Side } from "./bodyparts3d.ts";
import { meshesOf } from "./bodyparts3d.ts";
import { recordTitle } from "./drawn.ts";

const SPECS = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "anatomy",
  "specs",
);

const fileOf = (name: string) => path.join(SPECS, `${name}.json`);

/** A figure's spec as it is on disk, if it is. */
function readSpec(name: string): FigureSpec | undefined {
  return fs.existsSync(fileOf(name))
    ? (JSON.parse(fs.readFileSync(fileOf(name), "utf8")) as FigureSpec)
    : undefined;
}

/** Every figure's spec on disk, by name: the generators' and those written by hand. */
export function readSpecs(): { name: string; spec: FigureSpec }[] {
  return fs
    .readdirSync(SPECS)
    .sort()
    .map((f) => f.replace(/\.json$/, ""))
    .map((name) => ({ name, spec: readSpec(name)! }));
}

/** Both sides' items of a list a part gives once or by side. */
export function bothSides<T>(
  v:
    | readonly T[]
    | { readonly right: readonly T[]; readonly left: readonly T[] }
    | undefined,
): readonly T[] {
  return v === undefined ? [] : "right" in v ? [...v.right, ...v.left] : v;
}

/**
 * BodyParts3D's meshes a spec's part draws on a side, or on both for
 * null: those it names, or its concepts', as anatomy.ts finds them.
 */
export function meshesOfPart(
  lists: Lists,
  p: PartSpec,
  side: Side | null,
): string[] {
  const { elements } = p;
  if (elements !== undefined) {
    return [
      ...(side !== null && "right" in elements
        ? elements[side]
        : bothSides(elements)),
    ];
  }
  const els = (p.concepts ?? [])
    .flatMap((c) =>
      (side === null ? (["right", "left"] as const) : [side]).map((s) =>
        c.replaceAll("{side}", s),
      ),
    )
    .flatMap((c) => (lists.id.has(c) ? [...meshesOf(lists, c)] : []));
  return [...new Set(els)].filter((el) => !(el in MISPLACED));
}

/** How a generator is run: --data, --draw [figure…], and its other flags. */
export interface Run {
  readonly data: string;
  /** The words before any flag. */
  readonly words: readonly string[];
  readonly flags: ReadonlySet<string>;
  /** The figures --draw names; empty for all. */
  readonly figures: readonly string[];
}

export function runOf(args: readonly string[]): Run {
  let data = path.join(os.homedir(), ".vizmode", "data", "anatomy");
  const words: string[] = [];
  const flags = new Set<string>();
  const figures: string[] = [];
  let flag: string | undefined;
  for (const a of args) {
    if (a.startsWith("--")) {
      flag = a;
      flags.add(a);
    } else if (flag === "--data") {
      data = a;
      flag = undefined;
    } else if (flag === "--draw") {
      figures.push(a);
    } else if (flag === undefined && flags.size === 0) {
      words.push(a);
    } else {
      throw new Error(`"${a}" follows no flag that takes it`);
    }
  }
  return { data, words, flags, figures };
}

/** The check --checked records: a figure seen as a story draws it. */
const checkedToday = () => ({
  by: "VizMode's maintainers",
  at: new Date().toISOString().slice(0, 10),
  how: "seen as a scene in both themes, labeled (notebooks/anatomy.md)",
});

/**
 * Writes a figure's spec and, with --draw, draws it (anatomy.ts) and
 * writes its asset. A spec made again keeps what the generator does not
 * say of the figure: the regions and systems it is filed under for
 * search, and who checked it, when and how.
 *
 * A part that shows nowhere, hidden behind others or outside the frame,
 * is left out, and the figure drawn again without it: it may have held
 * the frame open, or bitten specks out of its neighbors too small to be
 * traced as its own. So the spec on disk draws the figure. The spec
 * records the meshes of what was `hidden`, for the census. Undrawn, the
 * parts are those the last drawing found to show.
 */
export async function makeFigure(
  run: Run,
  lists: Lists,
  name: string,
  made: FigureSpec,
): Promise<void> {
  const had = readSpec(name);
  const regions = made.regions ?? had?.regions;
  const systems = made.systems ?? had?.systems;
  const checked = run.flags.has("--checked")
    ? [
        ...(had?.checked ?? []).filter((c) => c.at !== checkedToday().at),
        checkedToday(),
      ]
    : had?.checked;
  let spec: FigureSpec = {
    ...made,
    ...(regions === undefined ? {} : { regions }),
    ...(systems === undefined ? {} : { systems }),
    ...(checked === undefined ? {} : { checked }),
  };
  if (run.flags.has("--draw")) {
    let figure = await drawFigure(name, spec, run.data);
    const left: string[] = [];
    for (;;) {
      const hidden = new Set(unseen(spec, figure));
      if (hidden.size === 0) {
        break;
      }
      left.push(...hidden);
      spec = {
        ...spec,
        parts: spec.parts.filter((p) => !hidden.has(p.key)),
        hidden: [
          ...(spec.hidden ?? []),
          ...spec.parts
            .filter((p) => hidden.has(p.key))
            .flatMap((p) => [
              ...meshesOfPart(lists, p, null),
              ...bothSides(p.nodes),
            ]),
        ],
      };
      figure = await drawFigure(name, spec, run.data);
    }
    const { text, version } = writeFigure(name, figure, spec);
    console.log(
      `${name}: ${figure.parts.length} parts, ${figure.width}×${figure.height}, ${Math.round(text.length / 1024)} KB, version ${version}${left.length > 0 ? `; hidden: ${left.join(", ")}` : ""}`,
    );
  } else if (had !== undefined) {
    const shown = new Set(had.parts.map((p) => p.key));
    spec = {
      ...spec,
      parts: spec.parts.filter((p) => shown.has(p.key)),
      ...(had.hidden === undefined ? {} : { hidden: had.hidden }),
    };
  }
  fs.writeFileSync(fileOf(name), `${JSON.stringify(spec, null, 2)}\n`);
  recordTitle(name, made.title);
}

/** The specs on disk, formatted as the repository's check wants them. */
export function formatSpecs(): void {
  execFileSync("pnpm", ["exec", "oxfmt", SPECS], {
    cwd: SPECS,
    stdio: "ignore",
  });
}
