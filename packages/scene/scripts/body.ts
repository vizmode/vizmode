/**
 * The nervous system, the eye and ear, the reproductive organs and the
 * muscles, generated from the sources' own trees, BodyParts3D's and the
 * Human Reference Atlas's (notebooks/anatomy.md, 2026-12-14). The organ
 * systems, the heart and vessels, lungs, urinary and digestive tracts,
 * are scripts/systems.ts's.
 *
 *     node packages/scene/scripts/body.ts [system…] [--data <dir>]
 *       [--census] [--draw [figure…]] [--check]
 *
 * writes anatomy/specs/<figure>.json for every figure of the systems
 * named (all unless named): nervous, eye, ear, reproductive, muscles.
 * With --draw it draws them as well (scripts/anatomy.ts), all or the
 * ones named, leaves out of each spec the parts that show nowhere in it,
 * and writes the figures as assets (writeFigure). --checked, after
 * --draw's figures have been seen as scenes in both themes and labeled,
 * records that check on those figures. A spec keeps its check across a
 * redraw, as the skeleton's do. --census prints each system's
 * census: what its source names, which figures draw each structure, and
 * what is left out and why. --check looks every BodyParts3D term up in
 * FMA (EBI's OLS, cached in --data) and measures each paired structure
 * against its other side mirrored. body/common.ts says how a
 * system's structures are found.
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { FigureSpec } from "./anatomy.ts";
import { drawFigure, unseen, writeFigure } from "./anatomy.ts";
import { checkTerms, fmaLabels, readLists } from "./skeleton.ts";
import type { Context, Figure, System } from "./body/common.ts";
import {
  MIRRORED,
  censusOf,
  elementsOf,
  mirrorStat,
  nodesOf,
} from "./body/common.ts";
import { SYSTEM as EAR } from "./body/ear.ts";
import { SYSTEM as EYE } from "./body/eye.ts";
import { SYSTEM as KNEE, kneeTerms } from "./body/knee.ts";
import { SYSTEM as MUSCLES } from "./body/muscles.ts";
import { SYSTEM as NERVOUS } from "./body/nervous.ts";
import { SYSTEM as REPRODUCTIVE } from "./body/reproductive.ts";

export const SYSTEMS: readonly System[] = [
  NERVOUS,
  EYE,
  EAR,
  REPRODUCTIVE,
  MUSCLES,
  KNEE,
];

export const ROOT = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "anatomy",
);

/** The check --checked records: a figure seen as a story draws it. */
const CHECKED = {
  by: "VizMode's maintainers",
  at: new Date().toISOString().slice(0, 10),
  how: "seen as a scene in both themes, labeled (notebooks/anatomy.md)",
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const at = args.indexOf("--data");
  const data =
    at >= 0
      ? args[at + 1]!
      : path.join(os.homedir(), ".vizmode", "data", "anatomy");
  const drawing = args.indexOf("--draw");
  const named = args.slice(
    0,
    [drawing, at, args.findIndex((a) => a.startsWith("--"))]
      .filter((i) => i >= 0)
      .reduce((a, b) => Math.min(a, b), args.length),
  );
  const only =
    drawing < 0
      ? []
      : args.slice(drawing + 1).filter((a) => !a.startsWith("--"));
  const ctx: Context = { lists: readLists(data), data };
  const all = SYSTEMS;
  const chosen =
    named.length === 0 ? all : all.filter((s) => named.includes(s.name));
  let failed = false;
  for (const system of chosen) {
    const structures = system.census(ctx);
    let figures = await system.figures(ctx, structures);
    const written: Figure[] = [];
    for (const fig of figures) {
      if (only.length > 0 && !only.includes(fig.name)) {
        written.push(fig);
        continue;
      }
      const specFile = path.join(ROOT, "specs", `${fig.name}.json`);
      const had = fs.existsSync(specFile)
        ? (JSON.parse(fs.readFileSync(specFile, "utf8")) as FigureSpec)
        : undefined;
      const checked = args.includes("--checked")
        ? [...(had?.checked ?? []), CHECKED]
        : had?.checked;
      let spec: FigureSpec = {
        ...fig.spec,
        regions: fig.spec.regions ?? system.regions,
        systems: fig.spec.systems ?? system.systems,
        ...(checked === undefined ? {} : { checked }),
      };
      if (drawing >= 0) {
        const figure = await drawFigure(fig.name, spec, data);
        const hidden = unseen(spec, figure);
        if (hidden.length > 0) {
          spec = {
            ...spec,
            parts: spec.parts.filter((p) => !hidden.includes(p.key)),
            hidden: spec.parts
              .filter((p) => hidden.includes(p.key))
              .flatMap((p) => [...elementsOf(p), ...nodesOf(p)]),
          };
        }
        const { text, version } = writeFigure(fig.name, figure, spec);
        console.log(
          `${fig.name}: ${figure.parts.length} parts, ${figure.width}×${figure.height}, ${Math.round(text.length / 1024)} KB, version ${version}${hidden.length > 0 ? `; hidden: ${hidden.join(", ")}` : ""}`,
        );
      } else if (had !== undefined) {
        // Undrawn, the spec on disk keeps the parts drawing found hidden.
        const keys = new Set(had.parts.map((p) => p.key));
        spec = {
          ...spec,
          parts: spec.parts.filter((p) => keys.has(p.key)),
          ...(had.hidden === undefined ? {} : { hidden: had.hidden }),
        };
      }
      fs.writeFileSync(specFile, `${JSON.stringify(spec, null, 2)}\n`);
      // Formatted as the repository's check wants it.
      execFileSync("pnpm", ["exec", "oxfmt", specFile], { stdio: "ignore" });
      written.push({ name: fig.name, spec });
    }
    figures = written;
    if (args.includes("--census") || args.includes("--check")) {
      const rows = censusOf(system, structures, figures, data);
      const drawn = rows.filter((r) => r.figures.length > 0);
      const left = rows.filter((r) => r.figures.length === 0);
      console.log(
        `\n${system.title}: the source names ${rows.length} structures; ${drawn.length} drawn in ${figures.length} figures, ${left.length} left out`,
      );
      if (args.includes("--census")) {
        for (const r of rows) {
          console.log(
            `  ${r.structure.term}${r.structure.fma === null ? "" : ` [${r.structure.fma}]`}: ${r.figures.length > 0 ? r.figures.join(", ") : `left out: ${r.why ?? "NO REASON"}`}`,
          );
        }
      }
      const unexplained = left.filter((r) => r.why === null);
      if (unexplained.length > 0) {
        failed = true;
        console.log(
          `  left out with no reason: ${unexplained.map((r) => r.structure.term).join(", ")}`,
        );
      }
    }
    if (args.includes("--check") && system === KNEE) {
      // The Atlas's knee: every part's concepts are ones its crosswalk
      // or FMA's own labels give, and those labels are FMA's.
      const terms = await kneeTerms(data);
      const wrong = await checkTerms(data, terms);
      for (const fig of figures) {
        for (const p of fig.spec.parts) {
          const ids =
            p.fma === undefined
              ? []
              : "right" in p.fma
                ? [...p.fma.right, ...p.fma.left]
                : p.fma;
          if (ids.length === 0 || ids.some((id) => !terms.has(id))) {
            wrong.push(
              `${fig.name}.${p.key}: concepts ${ids.join(", ") || "none"}, not the knee's`,
            );
          }
        }
      }
      if (wrong.length > 0) {
        failed = true;
      }
      console.log(
        wrong.length === 0
          ? `  names: every part's ${terms.size} FMA concepts are FMA's labels`
          : `  names:\n    ${wrong.join("\n    ")}`,
      );
    }
    if (args.includes("--check")) {
      const bp = structures.filter(
        (s) => s.source === "bodyparts3d" && s.fma !== null,
      );
      const labels = await fmaLabels(data, [...new Set(bp.map((s) => s.fma!))]);
      const differ = bp.filter((s) => {
        const l = labels.get(s.fma!);
        return (
          l === null ||
          l === undefined ||
          l.toLowerCase() !== s.term.toLowerCase()
        );
      });
      console.log(
        differ.length === 0
          ? "  names: every BodyParts3D term is its FMA label"
          : `  names that differ from FMA:\n    ${differ.map((s) => `${s.fma} "${s.term}" is "${labels.get(s.fma!)}"`).join("\n    ")}`,
      );
      for (const r of bp.filter((s) => s.side === "right")) {
        const l = bp.find((s) => s.side === "left" && s.kind === r.kind);
        if (l === undefined || r.els === undefined || l.els === undefined) {
          continue;
        }
        const m = mirrorStat(data, r.els, l.els);
        console.log(
          `  ${r.kind}: ${m.p90 < MIRRORED ? "mirrored" : "its own"} (median ${m.median.toFixed(2)} mm, 90% within ${m.p90.toFixed(2)} mm of the right mirrored at x = ${m.c.toFixed(2)})`,
        );
      }
    }
  }
  process.exit(failed ? 1 : 0);
}
