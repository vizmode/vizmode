/**
 * The body's figures, system by system, generated from the sources' own
 * trees, BodyParts3D's and the Human Reference Atlas's
 * (notebooks/anatomy.md). The skeleton's are scripts/skeleton.ts's.
 *
 *     node packages/scene/scripts/body.ts [system…] [--data <dir>]
 *       [--draw [figure…]] [--checked] [--census] [--check] [--strays]
 *
 * writes anatomy/specs/<figure>.json for every figure of the systems
 * named (all unless named; SYSTEMS below). With --draw it draws them as
 * well, all or the ones named, leaves out of each spec the parts that
 * show nowhere in it, and writes the figures as assets (specs.ts).
 * --checked, after --draw's figures have been seen as scenes in both
 * themes and labeled, records that check on those figures.
 *
 * Three flags read the specs on disk, and write them only with --draw:
 * - --census prints each system's census: what its sources name, the
 *   figures that draw each structure, and what is left out and why. A
 *   structure left out for no reason given fails it.
 * - --check looks every concept up in FMA (EBI's OLS, cached in --data),
 *   checks that each part lies on the side it is named for, measures
 *   each paired structure against its other side mirrored, and looks for
 *   strays (body/check.ts).
 * - --strays only looks for meshes that lie apart from what they are
 *   drawn with, in every figure there is (body/strays.ts).
 *
 * A system is a module of body/: how its structures are found
 * (body/common.ts), and its figures, whose parts it lists, or which are
 * keyed by what shows (body/keyed.ts).
 */

import { readLists } from "./bodyparts3d.ts";
import {
  checkAtlas,
  checkCourses,
  checkNames,
  checkSides,
  mirrors,
} from "./body/check.ts";
import type { Context, Found, System } from "./body/common.ts";
import { censusOf } from "./body/common.ts";
import { SYSTEM as ASKED } from "./body/asked.ts";
import { SYSTEM as DIGESTIVE } from "./body/digestive.ts";
import { SYSTEM as EAR } from "./body/ear.ts";
import { SYSTEM as EYE } from "./body/eye.ts";
import { SYSTEM as HEART } from "./body/heart.ts";
import { SYSTEM as KNEE } from "./body/knee.ts";
import { SYSTEM as LUNGS } from "./body/lungs.ts";
import { SYSTEM as MUSCLES } from "./body/muscles.ts";
import { SYSTEM as LAID } from "./body/laid.ts";
import { SYSTEM as NERVES } from "./body/nerves.ts";
import { SYSTEM as NERVOUS } from "./body/nervous.ts";
import { SYSTEM as REPRODUCTIVE } from "./body/reproductive.ts";
import { strays } from "./body/strays.ts";
import { SYSTEM as THROAT } from "./body/throat.ts";
import { SYSTEM as URINARY } from "./body/urinary.ts";
import { formatSpecs, makeFigure, readSpecs, runOf } from "./specs.ts";

const SYSTEMS: readonly System[] = [
  HEART,
  LUNGS,
  URINARY,
  THROAT,
  DIGESTIVE,
  NERVOUS,
  EYE,
  EAR,
  REPRODUCTIVE,
  MUSCLES,
  KNEE,
  ASKED,
  NERVES,
  LAID,
];

const run = runOf(process.argv.slice(2));
const { data, flags } = run;

const found = new Map<string, Found>();
const ctx: Context = {
  lists: readLists(data),
  data,
  system(name) {
    const system = SYSTEMS.find((s) => s.name === name);
    if (system === undefined) {
      throw new Error(
        `no system is "${name}"; they are ${SYSTEMS.map((s) => s.name).join(", ")}`,
      );
    }
    const had = found.get(name) ?? {
      ...system,
      structures: system.census(ctx),
    };
    found.set(name, had);
    return had;
  },
};
const systems = (
  run.words.length === 0 ? SYSTEMS.map((s) => s.name) : run.words
).map((name) => ctx.system(name));

const problems: string[] = [];
/** Prints a check's problems, or that there are none. */
const report = (what: string, clean: string, wrong: readonly string[]) => {
  problems.push(...wrong);
  console.log(
    `${what}: ${wrong.length === 0 ? clean : `\n  ${wrong.join("\n  ")}`}`,
  );
};

const made = new Map(
  await Promise.all(
    systems.map(
      async (s) => [s.name, await s.figures(ctx, s.structures)] as const,
    ),
  ),
);
const names = new Set([...made.values()].flat().map((f) => f.name));
for (const name of run.figures) {
  if (!names.has(name)) {
    throw new Error(`no figure of these systems is "${name}"`);
  }
}

const reads = ["--census", "--check", "--strays"].some((f) => flags.has(f));
if (flags.has("--draw") || !reads) {
  for (const system of systems) {
    for (const { name, spec } of made.get(system.name)!) {
      if (run.figures.length === 0 || run.figures.includes(name)) {
        const of = typeof spec === "function" ? await spec() : spec;
        await makeFigure(run, ctx.lists, name, {
          ...of,
          regions: of.regions ?? system.regions,
          systems: of.systems ?? system.systems,
        });
      }
    }
  }
  formatSpecs();
}

const specs = readSpecs();
const ours = specs.filter((s) => names.has(s.name));
if (flags.has("--census")) {
  for (const system of systems) {
    const rows = censusOf(system, system.structures, specs, ctx);
    const left = rows.filter((r) => r.figures.length === 0);
    console.log(
      `\n${system.title}: the source names ${rows.length} structures; ${rows.length - left.length} drawn, ${left.length} left out`,
    );
    for (const { structure: s, figures, why } of rows) {
      console.log(
        `  ${s.term}${s.fma === null ? "" : ` [${s.fma}]`}, ${s.found}: ${figures.length > 0 ? figures.join(", ") : `left out: ${why ?? "NO REASON"}`}`,
      );
    }
    report(
      "left out with no reason",
      "none",
      left.filter((r) => r.why === null).map((r) => r.structure.term),
    );
  }
}
if (flags.has("--check")) {
  for (const system of systems) {
    console.log(
      [`\n${system.title}`, ...mirrors(data, system.structures)].join("\n  "),
    );
  }
  report(
    "\nnames",
    "every concept's term is its FMA label",
    await checkNames(
      ctx,
      systems,
      ours.map((s) => s.spec),
    ),
  );
  report(
    "sides",
    "every part lies on the side it is named for",
    checkSides(ctx, ours),
  );
  report(
    "what is laid by landmark",
    "each passes its landmarks, on the side it says, and through no bone",
    checkCourses(ctx, ours),
  );
  report(
    "the Atlas's parts",
    "each has its FMA concepts",
    await checkAtlas(ctx, SYSTEMS),
  );
}
if (flags.has("--check") || flags.has("--strays")) {
  report("strays", "none", strays(ctx));
}
process.exitCode = problems.length === 0 ? 0 : 1;
