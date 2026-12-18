/**
 * What a fungus is built from (fungus.ts): its form, the measures of its
 * fruiting body, its spores and what it grows in or with.
 */

import type { Element } from "./draw.ts";
import type { Vec } from "./geometry.ts";

/**
 * The forms, by what the mycelium puts up to make its spores: a cap on a
 * stalk, a shelf from wood, a closed ball, stalks tipped with
 * sporangia, or, joined with an alga, a lichen's body.
 */
export const FUNGUS_FORMS = [
  "mushroom",
  "bracket",
  "puffball",
  "mold",
  "lichen",
] as const;
export type FungusForm = (typeof FUNGUS_FORMS)[number];

/** What can be drawn alone, close up. */
export const FUNGUS_ORGANS = [
  "basidia",
  "sporangium",
  "gleba",
  "hypha",
  "root",
  "thallus",
] as const;
export type FungusOrgan = (typeof FUNGUS_ORGANS)[number];

export interface FungusColors {
  readonly cap: string;
  readonly flesh: string;
  readonly stipe: string;
  /** Its gills, or the mouths of its tubes. */
  readonly under: string;
  readonly ring: string;
  readonly wart: string;
  readonly mycelium: string;
  readonly spore: string;
  readonly sporangium: string;
  readonly cups: string;
  readonly algae: string;
  /** A bracket's bands, from where it is attached to its margin. */
  readonly zones: readonly string[];
}

export interface FungusBuild {
  readonly form: FungusForm;
  /** The cap's width and height, in centimeters; a bracket's width and how far it stands out; a puffball's; a lichen's width. */
  readonly cap: {
    readonly width: number;
    readonly height: number;
    /** From 0, a cone's sides, to 1, a flat top with a rounded edge. */
    readonly flat: number;
    readonly warts: number;
  };
  readonly stipe: {
    readonly height: number;
    readonly width: number;
    /** How much wider it is at its foot. */
    readonly bulb: number;
    readonly ring: boolean;
    readonly volva: boolean;
    readonly net: boolean;
  };
  readonly under: {
    readonly type: "gills" | "pores";
    readonly count: number;
    /** How deep the gills or tubes are, in centimeters. */
    readonly depth: number;
  };
  /** How thick a bracket is, in centimeters. */
  readonly thickness: number;
  /** How many fruiting bodies, sporangia's stalks at a node, or cups. */
  readonly count: number;
  /** In micrometers. */
  readonly spore: { readonly length: number; readonly width: number };
  /** Cross-walls in its hyphae. */
  readonly septa: boolean;
  /** Joined with a tree's roots. */
  readonly partner: boolean;
  readonly colors: FungusColors;
  readonly outline?: string;
  readonly state: FungusState;
}

export interface FungusState {
  readonly grow: number;
  readonly section: boolean;
  readonly organ?: FungusOrgan;
  readonly underground: boolean;
  /** Counts, undefined where not asked for. */
  readonly release?: number;
  readonly feed?: number;
  readonly exchange?: number;
}

/** A drawing: its elements, what it covers and its named points. */
export interface FungusDrawing {
  readonly els: Element[];
  readonly pts: Vec[];
  readonly anchors: Record<string, Vec>;
}
