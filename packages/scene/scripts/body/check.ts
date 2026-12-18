/**
 * What --check asks of the body's figures (scripts/body.ts): each
 * concept's name is FMA's, each part named for a side lies on it, each
 * part drawn from the Atlas has its concept, and which paired structures
 * are one side's mirror.
 */

import type { FigureSpec } from "../anatomy.ts";
import { toTriangle } from "../anatomy.ts";
import { checkTerms, fmaByLabel, meshOf, sided } from "../bodyparts3d.ts";
import { bothSides, readSpecs } from "../specs.ts";
import type { Context, Found, Structure, System } from "./common.ts";
import { MIDLINE } from "./common.ts";
import type { JoinedRun } from "../course.ts";
import { joined } from "../course.ts";
import { Body, bones, wrongIn } from "./landmarks.ts";
import { boxOf } from "./strays.ts";

/**
 * Concepts FMA has renamed since BodyParts3D took them, the id the same,
 * each with FMA's label; null for one it no longer has.
 */
const RENAMED: Readonly<Record<string, string | null>> = {
  FMA3807: "Conus branch of right coronary artery",
  FMA32547: "Right infraspinatus",
  FMA32548: "Left infraspinatus",
  FMA62394: "Cerebral peduncle",
  // The gums of the upper and the lower jaw.
  FMA59763: "Maxillary gingiva",
  FMA59764: "Mandibular gingiva",
  FMA72713: "Right hippocampus proper",
  FMA72714: "Left hippocampus proper",
  // The left ventricle's two papillary muscles are FMA's anterior and
  // posterior: the source's lateral one is its anterior.
  FMA7264: "Anterior papillary muscle of left ventricle",
  // The anterior spinal arteries, drawn inside the vertebral arteries'.
  FMA50532: null,
  FMA50533: null,
};

/** The systems' concepts whose term is not FMA's label, in words. */
export async function checkNames(
  ctx: Context,
  systems: readonly Found[],
  specs: readonly FigureSpec[],
): Promise<string[]> {
  const terms = new Map<string, string>();
  for (const fma of [
    ...systems.flatMap((s) => s.structures.map((x) => x.fma)),
    ...specs.flatMap((s) => s.parts).flatMap((p) => bothSides(p.fma)),
  ]) {
    const term = fma === null ? undefined : ctx.lists.name.get(fma);
    if (term !== undefined) {
      const label = RENAMED[fma!];
      if (label !== null) {
        terms.set(fma!, label ?? term);
      }
    }
  }
  for (const [fma, label] of systems.flatMap((s) =>
    Object.entries(s.terms ?? {}),
  )) {
    terms.set(fma, label);
  }
  return checkTerms(ctx.data, terms);
}

/**
 * Every part drawn from the Atlas, in any figure, whose concept is
 * missing or is none a system gives or FMA's labels found, in words.
 */
export async function checkAtlas(
  ctx: Context,
  systems: readonly System[],
): Promise<string[]> {
  const known = new Set([
    ...systems.flatMap((s) => Object.keys(s.terms ?? {})),
    ...(await fmaByLabel(ctx.data, [])).values(),
  ]);
  const unnamed = new Set(systems.flatMap((s) => Object.keys(s.unnamed ?? {})));
  return readSpecs()
    .filter(({ spec }) => spec.glb !== undefined)
    .flatMap(({ name, spec }) =>
      spec.parts.flatMap((part) => {
        const ids = bothSides(part.fma);
        return ids.length === 0 && !unnamed.has(part.key)
          ? [`${name}.${part.key} has no FMA concept`]
          : ids
              .filter((id) => !known.has(id))
              .map((id) => `${name}.${part.key}: ${id} is no system's concept`);
      }),
    );
}

/**
 * Every course a figure's part was laid through that its landmarks no
 * longer bear out: a point not on the side of a thing it says, a line
 * through a bone, or fewer than two texts behind it, in words.
 */
export function checkCourses(
  ctx: Context,
  figures: readonly { readonly name: string; readonly spec: FigureSpec }[],
): string[] {
  const right = new Body(ctx, "right");
  const left = new Body(ctx, "left");
  const bone = bones(ctx);
  // A part that is a pair's has runs on both sides, each with the words of
  // its own: a name's side, or the side the run lies on.
  const sideOf = (key: string, run: JoinedRun) => {
    const x =
      run.through.reduce((sum, l) => sum + l.at[0], 0) / run.through.length;
    return key.startsWith("left_") || (!key.startsWith("right_") && x > MIDLINE)
      ? left
      : right;
  };
  // A part is checked once for each way the figures join it to others.
  const seen = new Map<string, string[]>();
  return figures.flatMap(({ name, spec }) => {
    const runs = joined(
      spec.parts.map((p) => p.course ?? { after: [], runs: [] }),
    );
    return spec.parts.flatMap((part, i) => {
      const { course } = part;
      if (course === undefined) {
        return [];
      }
      const laid = JSON.stringify([course.after, runs[i]]);
      let wrong = seen.get(laid);
      if (wrong === undefined) {
        wrong = [
          ...(new Set(course.after.map((u) => new URL(u).host)).size < 2
            ? [`${part.key} rests on one text`]
            : []),
          ...runs[i]!.flatMap((run) =>
            wrongIn(sideOf(part.key, run), part.key, run, bone),
          ),
        ];
        seen.set(laid, wrong);
      }
      return wrong.map((w) => `${name}: ${w}`);
    });
  });
}

/**
 * Every part a name or a figure's side puts on one side of the body that
 * lies on the other, by where its meshes are (BodyParts3D's +x is the
 * body's left), in words.
 */
export function checkSides(
  ctx: Context,
  figures: readonly { readonly name: string; readonly spec: FigureSpec }[],
): string[] {
  const middle = (els: readonly string[]) => {
    const [lo, hi] = boxOf(ctx.data, els);
    return (lo[0]! + hi[0]!) / 2;
  };
  const out: string[] = [];
  for (const { name, spec } of figures) {
    for (const part of spec.parts) {
      const { elements } = part;
      if (part.system === "context" || elements === undefined) {
        continue;
      }
      if ("right" in elements) {
        for (const side of ["right", "left"] as const) {
          const x = middle(elements[side]);
          if (Math.abs(x) > 20 && (side === "left") !== x > 0) {
            out.push(
              `${name}.${part.key}: its ${side} lies at x ${x.toFixed(0)} mm`,
            );
          }
        }
        continue;
      }
      // A side that names part of an organ (the right coronary artery,
      // the stomach's right gastric artery) is no side of the body.
      const term = ctx.lists.name.get(bothSides(part.fma)[0] ?? "");
      const named =
        term !== undefined && sided(term).side === null
          ? undefined
          : /^(Right|Left)\b/.exec(part.name)?.[1]?.toLowerCase();
      const x = middle(elements);
      if (named !== undefined && (named === "left") !== x > 0) {
        out.push(
          `${name}.${part.key}: "${part.name}" lies at x ${x.toFixed(0)} mm, on the body's ${x > 0 ? "left" : "right"}`,
        );
      }
    }
  }
  return out;
}

// ----- Laterality -------------------------------------------------------------------

/**
 * A pair is the other's mirror where nine-tenths of the left lies within
 * half a millimeter of the right reflected: closer than two sides of a
 * body modeled apart (BodyParts3D's tibias, 1.3 mm).
 */
const MIRRORED = 0.5;

/** Each paired structure, and whether its left is its right mirrored, in words. */
export function mirrors(
  data: string,
  structures: readonly Structure[],
): string[] {
  const paired = structures.filter((s) => s.source === "bodyparts3d");
  return paired
    .filter((s) => s.side === "right")
    .flatMap((r) => {
      const l = paired.find((s) => s.side === "left" && s.kind === r.kind);
      if (l === undefined) {
        return [];
      }
      const m = mirrorStat(data, r.els, l.els);
      return [
        `${r.kind}: ${m.p90 < MIRRORED ? "mirrored" : "its own"} (median ${m.median.toFixed(2)} mm, 90% within ${m.p90.toFixed(2)} mm of the right mirrored at x = ${m.c.toFixed(2)})`,
      ];
    });
}

/**
 * How near a left structure is to its right mirrored: each left vertex
 * reflected across the plane midway between the two (x = c, fitted from
 * their means), and its distance to the right's surface. A mirror
 * remeshed lies within a few tenths of a millimeter all over; two sides
 * modeled apart lie millimeters apart in places. Exact vertices miss a
 * mirror remeshed, or one about the model's own midline (−0.66 mm), not
 * x = 0. Returns the median and the 90th percentile, in millimeters,
 * capped at 3.
 */
function mirrorStat(
  data: string,
  right: readonly string[],
  left: readonly string[],
): { c: number; median: number; p90: number } {
  const r = right.map((el) => meshOf(data, el));
  const l = left.map((el) => meshOf(data, el));
  const rv = r.flatMap((m) => m.v);
  const lv = l.flatMap((m) => m.v);
  const mean = (vs: number[][]) =>
    vs.reduce((a, p) => a + p[0]!, 0) / vs.length;
  const c = (mean(rv) + mean(lv)) / 2;
  const W = 3;
  const cell = (x: number) => Math.floor(x / W);
  const grid = new Map<string, number[][][]>();
  for (const t of r.flatMap((m) => m.t)) {
    const lo = [0, 1, 2].map((i) => cell(Math.min(...t.map((p) => p[i]!)) - W));
    const hi = [0, 1, 2].map((i) => cell(Math.max(...t.map((p) => p[i]!)) + W));
    for (let x = lo[0]!; x <= hi[0]!; x++) {
      for (let y = lo[1]!; y <= hi[1]!; y++) {
        for (let z = lo[2]!; z <= hi[2]!; z++) {
          const k = `${x},${y},${z}`;
          const list = grid.get(k) ?? [];
          list.push(t);
          grid.set(k, list);
        }
      }
    }
  }
  const step = Math.max(1, Math.floor(lv.length / 3000));
  const ds = lv
    .filter((_, i) => i % step === 0)
    .map((p) => {
      const q = [2 * c - p[0]!, p[1]!, p[2]!];
      let best = W;
      for (const t of grid.get(
        `${cell(q[0]!)},${cell(q[1]!)},${cell(q[2]!)}`,
      ) ?? []) {
        best = Math.min(best, toTriangle(q, t[0]!, t[1]!, t[2]!));
      }
      return best;
    })
    .sort((a, b) => a - b);
  return {
    c,
    median: ds[Math.floor(ds.length / 2)]!,
    p90: ds[Math.floor(ds.length * 0.9)]!,
  };
}
