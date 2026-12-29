/**
 * An anatomy figure as an asset (src/catalog.ts's contract): what
 * scripts/anatomy.ts writes, and what scripts/migrate-figures.ts makes
 * of a figure written before assets. The drawing is unchanged; its
 * name, title, view and source move to the asset's head, its parts'
 * plain names and systems with them, and each side's parts keep only
 * their key, their own FMA concepts and their loops.
 */

import { createHash } from "node:crypto";
import type { Asset, AssetPart, Provenance, Side } from "../src/catalog.ts";
import { ASSET_FORMAT, LAID, SOURCES, encodeAsset } from "../src/catalog.ts";
import type { FigureBody, FigureDrawing } from "../src/atlas.ts";
import type { FigureMotion } from "../src/figure.ts";
import { textsOf } from "./bounded.ts";
import { tooSmall } from "./shown.ts";

/** A figure as scripts/anatomy.ts wrote it before assets. */
export interface OldFigure extends OldSide {
  readonly name: string;
  readonly title: string;
  readonly view: string;
  readonly source: "bodyparts3d" | "hra" | "hra_ftu";
  readonly left?: OldSide;
}

interface OldSide {
  readonly width: number;
  readonly height: number;
  readonly motion?: FigureMotion;
  readonly parts: readonly {
    readonly key: string;
    readonly name: string;
    readonly system: string;
    readonly fma: readonly string[];
    /** A cell type's Cell Ontology ids, for an illustration's part. */
    readonly cl?: readonly string[];
    readonly d: readonly string[];
    readonly shadow: readonly string[];
    readonly light: readonly string[];
    readonly section?: readonly string[];
  }[];
}

/** What a spec says of a figure beyond how to draw it. */
export interface SpecFacts {
  readonly view: string;
  readonly sides?: boolean;
  /** A cutaway, by a plane (`cut`) or a section's own view. */
  readonly cut?: unknown;
  readonly section?: unknown;
  /** The body's regions and systems it shows, for search. */
  readonly regions?: readonly string[];
  readonly systems?: readonly string[];
  /** The parts it is of, where it draws others as their setting. */
  readonly subject?: readonly string[];
  /** What it doesn't show that a reader may look for. */
  readonly lacks?: readonly string[];
  /** What was read for how it moves, by its ids in src/sources.ts. */
  readonly cites?: readonly string[];
  /** Its parts, of which those that rest on texts are laid (bounded.ts). */
  readonly parts?: readonly (Parameters<typeof textsOf>[0] & {
    readonly key: string;
    readonly offered?: false;
    /** A mesh from another body, credited to its source (anatomy.ts). */
    readonly mesh?: { readonly source: string };
    /** Drawn larger than it is (anatomy.ts). */
    readonly enlarged?: { readonly by: number };
  })[];
  /** Who checked the figure, when and how. */
  readonly checked?: Provenance["checked"];
  /** Why the figure is no longer offered, if it is not. */
  readonly retired?: { readonly at: string; readonly why: string };
}

/** Whether a figure file is already an asset. */
export function isAsset(value: unknown): value is Asset<FigureBody> {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { format?: unknown }).format === ASSET_FORMAT
  );
}

/** Its version: the first 16 hex digits of its bytes' SHA-256. */
export function versionOf(bytes: string | Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex").slice(0, 16);
}

function drawingOf(side: OldSide): FigureDrawing {
  return {
    width: side.width,
    height: side.height,
    parts: side.parts.map((p) => ({
      key: p.key,
      fma: p.fma,
      d: p.d,
      shadow: p.shadow,
      light: p.light,
      ...(p.section === undefined ? {} : { section: p.section }),
    })),
    ...(side.motion === undefined ? {} : { motion: side.motion }),
  };
}

/**
 * The figure as an asset: its head from the figure and its spec, made
 * by `made`, and its drawing as the figure has it.
 */
export function figureAsset(
  fig: OldFigure,
  spec: SpecFacts | undefined,
  made: Provenance["made"],
): Asset<FigureBody> {
  const view = spec?.view ?? fig.view;
  const cutaway = spec?.cut !== undefined || spec?.section !== undefined;
  // The parts in order, each side's FMA concepts together.
  const parts = new Map<string, AssetPart & { fma: string[]; cl: string[] }>();
  for (const side of [fig, ...(fig.left === undefined ? [] : [fig.left])]) {
    for (const p of side.parts) {
      const had = parts.get(p.key);
      if (had === undefined) {
        parts.set(p.key, {
          key: p.key,
          name: p.name,
          system: p.system,
          fma: [...p.fma],
          cl: [...(p.cl ?? [])],
        });
      } else {
        had.fma.push(...p.fma.filter((c) => !had.fma.includes(c)));
        had.cl.push(...(p.cl ?? []).filter((c) => !had.cl.includes(c)));
      }
    }
  }
  const sides: Side[] | undefined =
    fig.left === undefined ? undefined : ["right", "left"];
  const checked = spec?.checked ?? [];
  const laid = new Set(
    (spec?.parts ?? [])
      .filter((p) => textsOf(p) !== undefined)
      .map((p) => p.key),
  );
  const body: FigureBody = {
    ...drawingOf(fig),
    ...(fig.left === undefined ? {} : { left: drawingOf(fig.left) }),
  };
  const enlarged = new Map(
    (spec?.parts ?? []).flatMap((p) =>
      p.enlarged === undefined ? [] : [[p.key, p.enlarged.by] as const],
    ),
  );
  // A part is offered only if a reader can see it. A retired figure is
  // offered to none, and stays as it is pinned.
  const held = new Set([
    ...(spec?.parts ?? []).filter((p) => p.offered === false).map((p) => p.key),
    ...(spec?.retired === undefined
      ? tooSmall([body, ...(body.left === undefined ? [] : [body.left])])
      : []),
  ]);
  const lays = fig.parts.some((p) => laid.has(p.key));
  return {
    format: ASSET_FORMAT,
    name: fig.name,
    family: "anatomy",
    kind: "figure",
    title: fig.title,
    views: cutaway ? [view, "section"] : [view],
    ...(sides === undefined ? {} : { sides }),
    ...(spec?.regions === undefined ? {} : { regions: spec.regions }),
    ...(spec?.systems === undefined ? {} : { systems: spec.systems }),
    ...(spec?.subject === undefined ? {} : { subject: spec.subject }),
    ...(spec?.lacks === undefined ? {} : { lacks: spec.lacks }),
    parts: [...parts.values()].map(({ fma, cl, ...p }) => ({
      ...p,
      ...(held.has(p.key) ? { offered: false as const } : {}),
      ...(laid.has(p.key) ? { laid: true as const } : {}),
      ...(enlarged.has(p.key) ? { enlarged: enlarged.get(p.key)! } : {}),
      ...(fma.length === 0 && cl.length === 0
        ? {}
        : {
            terms: {
              ...(fma.length === 0 ? {} : { fma }),
              ...(cl.length === 0 ? {} : { cl }),
            },
          }),
    })),
    sources: [
      SOURCES[fig.source]!,
      ...new Set(
        (spec?.parts ?? []).flatMap((p) =>
          p.mesh === undefined ? [] : [SOURCES[p.mesh.source]!],
        ),
      ),
      ...(lays ? [SOURCES[LAID]!] : []),
      ...(spec?.cites ?? []).map((id) => {
        const source = SOURCES[id];
        if (source === undefined) {
          throw new Error(`${fig.name} cites "${id}", which is no source`);
        }
        return source;
      }),
    ],
    provenance: { made, ...(checked.length === 0 ? {} : { checked }) },
    standing:
      spec?.retired !== undefined
        ? "retired"
        : checked.length === 0
          ? "draft"
          : "checked",
    body,
  };
}

/** The asset's file, as hosts store it, and its version. */
export function assetBytes(asset: Asset): { text: string; version: string } {
  const text = encodeAsset(asset);
  return { text, version: versionOf(text) };
}
