/**
 * The props of each standard component an author needs first, for its
 * line in the manual. The names are chosen here; their kinds and
 * defaults are read from the component's schema, so a line cannot say
 * a prop is something the code does not take, and a test fails when a
 * name here is not in the schema (test/key-props.test.ts). Every other
 * prop is in the component's guide and in scene_library
 * {"names": [...]}, which the manual sends a first beat to.
 *
 * The manual's size costs every conversation, so each line names the
 * few props a first use needs, and says what a prop means only where
 * its name and kind do not: Dial's "value" and "start".
 */

import { z } from "zod";
import type { Component } from "@vizmode/scene/fold";

/**
 * A prop the manual names: its name, or for a list of objects its name
 * and the item keys to show, "labels{to,text,side}"; with a meaning
 * where the name and kind leave it unclear.
 */
export type KeyProp = string | readonly [prop: string, means: string];

/**
 * A component's key props written down beforehand, as a component made
 * from a manifest carries them (manifest.ts), as it does its signature.
 */
export const KEY_PROPS_LINE = Symbol.for("vizmode.keyProps");

/** The props each standard component's line in the manual names. */
export const KEY_PROPS: Readonly<Record<string, readonly KeyProp[]>> = {
  Math: ["tex", ["colors", "by \\cssId key"]],
  Connector: ["from", "to", "label", "route", "around"],
  Callouts: [
    "labels{to,text,side}",
    "around",
    ["open", "leaders may cross them"],
    "size",
  ],
  Duct: ["sections{name,points,width}"],
  Layers: ["layers{name,thickness,color}", "shape"],
  Magnifier: ["of", "at", "zoom", "radius"],
  Notes: ["notes{to,text}", "beside", "side"],
  Dots: ["dots{at,label,side}", "around"],
  Brace: ["to", "label", "side"],
  Arc: ["from", "to", "around", "kind", "label"],
  Shape: ["points", "d", "smooth", "closed", "fill"],
  Blob: ["rx", "ry", "wobble", "fill"],
  Scatter: ["inside", "n", "r"],
  Plot: ["f", "x", "y", "points"],
  Code: ["source", "lang", "emphasis"],
  Row: ["items", "gap", "align"],
  Column: ["items", "gap", "align"],
  Grid: ["items", "columns", "gap"],
  Group: ["items", "title", "direction"],
  Bundle: ["items"],
  Cycle: ["items", "radius", "arrows"],
  Quadrant: ["items", "x", "y"],
  Staircase: ["items", "rise"],
  Graph: ["items", "edges", "direction"],
  Tiers: ["tiers{label,name,items}"],
  Bands: ["bands{label,items}"],
  Checklist: ["steps", "current", "direction"],
  Card: ["kicker", "headline", "deck"],
  Scale: ["stages{label,to}", "value", "lit"],
  Timeline: ["events{date,label}", "current"],
  Bar: ["bars{value,label}", "max", "min"],
  Timer: ["progress", "label"],
  Surface: ["f", "x", "y", "colormap"],
  Points: ["n", "x", "y", "z"],
  Axes3D: ["length", "labels"],
  Mesh: ["points", "faces"],
  Strands: ["strands{points,key,closed}"],
  Helix: ["turns", "strands", "rungs"],
  Belt: ["pulleys{at,r}", "turn"],
  Sheet: ["folds", "step"],
  Stem: ["from", "heading", "length", "grow"],
  Slider: ["param", "label", "width", "stops", "format"],
  Toggle: ["param", "label"],
  Tone: ["note", "freq", "wave"],
  Rig: ["plan", "pose", "reach"],
  Person: ["pose", "mood", "facing", "age", "label"],
  Quadruped: ["pose", "mood", "legs"],
  Avian: ["pose", "mood", "flap"],
  Fish: ["mood", "swim"],
  Serpent: ["mood"],
  Reptile: ["mood"],
  Insect: ["mood"],
  Arachnid: ["mood"],
  Cetacean: ["mood"],
  Chelonian: ["mood"],
  Anuran: ["mood"],
  Primate: ["pose", "mood"],
  Cephalopod: ["mood"],
  Crustacean: ["mood"],
  Bubble: ["text", "to", "kind"],
  Icon: [["name", "one figures/things lists"], "level", "label"],
  Dimension: ["from", "to", "label"],
  Angle: ["from", "vertex", "to", "readout", "right"],
  Image: ["src", "width", "caption"],
  Button: ["param", "label"],
  Trail: ["point", "span"],
  Particles: ["kind", "t", "from"],
  Liquid: ["inside", "level"],
  Spans: ["code", "columns{label,spans}"],
  Page: ["paragraphs", "title", "emphasis"],
  Funnel: ["items", "shape", "labels"],
  Table: ["columns", "rows"],
  Sequence: ["lifelines", "messages"],
  Circuit: ["parts{name,kind,at}", "wires", "currents{through,charge}"],
  Molecule: ["center", "ligands", "lonePairs"],
  Anatomy: ["figure", "highlight"],
  UnitChart: ["n", "arrangement", "groups{count,color}"],
  Module: ["label", "ports"],
  Map: ["places", "territories"],
  Keyboard: ["from", "to", "lit"],
  Staff: ["clef", "notes"],
  PitchClock: ["lit", "key"],
  NumberLine: ["range", "points"],
  Dial: [
    "stages",
    ["value", "turns from the first stage's start"],
    ["start", "where that is, in degrees counterclockwise from the right"],
  ],
  Raster: ["f", "values", "x", "y", "colormap", "range"],
  Colorbar: ["colormap", "range", "label"],
  Sun: ["r"],
  Planet: ["r", "kind", "lit"],
  Orbit: ["r", "squash", "from", "to"],
};

/**
 * Props that name nodes or parts though the component does not place
 * them first (its `nodeProps`), shown as id or ids all the same.
 */
const NAMES_NODES: Readonly<Record<string, readonly string[]>> = {
  Callouts: ["open"],
};

interface JsonSchema {
  readonly type?: string | readonly string[];
  readonly enum?: readonly unknown[];
  readonly default?: unknown;
  readonly properties?: Readonly<Record<string, JsonSchema>>;
  readonly required?: readonly string[];
  readonly items?: JsonSchema | readonly JsonSchema[];
  readonly prefixItems?: readonly JsonSchema[];
  readonly anyOf?: readonly JsonSchema[];
  readonly oneOf?: readonly JsonSchema[];
}

/** The most of an enum's values a line lists before "…". */
const ENUM_SHOWN = 5;

/** A prop's name, and the item keys asked of a list of objects. */
function parse(key: KeyProp): {
  readonly name: string;
  readonly keys: readonly string[];
  readonly means: string | undefined;
} {
  const [spec, means] = typeof key === "string" ? [key, undefined] : key;
  const m = /^(\w+)(?:\{([\w,]+)\})?$/.exec(spec);
  if (m === null) {
    throw new Error(`key prop "${spec}" is not name or name{key,key}`);
  }
  return { name: m[1]!, keys: m[2]?.split(",") ?? [], means };
}

function schemaOf(comp: Component): JsonSchema | undefined {
  try {
    return z.toJSONSchema(comp.props, {
      unrepresentable: "any",
      io: "input",
    }) as JsonSchema;
  } catch {
    return undefined;
  }
}

/** The object schemas a prop's schema may be, through unions and lists. */
function objectsIn(s: JsonSchema): JsonSchema[] {
  if (s.properties !== undefined) {
    return [s];
  }
  const branches = s.anyOf ?? s.oneOf;
  if (branches !== undefined) {
    return branches.flatMap(objectsIn);
  }
  if (s.items !== undefined && !Array.isArray(s.items)) {
    return objectsIn(s.items as JsonSchema);
  }
  return [];
}

/**
 * What a component's key props name that its schema lacks, as
 * "Callouts.labels.side": empty when every name and item key is there.
 */
export function missingKeyProps(
  name: string,
  comp: Component,
  keys: readonly KeyProp[] = KEY_PROPS[name] ?? [],
): string[] {
  const schema = schemaOf(comp);
  const props = schema?.properties ?? {};
  const out: string[] = [];
  for (const key of keys) {
    const { name: prop, keys } = parse(key);
    const s = props[prop];
    if (s === undefined) {
      out.push(`${name}.${prop}`);
      continue;
    }
    const objects = objectsIn(s);
    for (const k of keys) {
      if (!objects.some((o) => o.properties?.[k] !== undefined)) {
        out.push(`${name}.${prop}.${k}`);
      }
    }
  }
  return out;
}

/**
 * A component's key props as its manual line shows them, from its
 * schema: "name: kind" where it must be given, "name?: kind" where it
 * may, and "name=default" where it has one; an id or ids where it names
 * nodes; the items of a list of objects by their keys,
 * "[{to, text, side?}]"; and a meaning in parentheses after one that
 * has it. Undefined for a component KEY_PROPS has no entry for. A
 * component made from a manifest has no schema to read, and carries
 * the line written beforehand (KEY_PROPS_LINE).
 */
export function keyProps(name: string, comp: Component): string | undefined {
  const written = (comp as { readonly [KEY_PROPS_LINE]?: unknown })[
    KEY_PROPS_LINE
  ];
  if (typeof written === "string") {
    return written;
  }
  const keys = KEY_PROPS[name];
  const schema = schemaOf(comp);
  if (keys === undefined || schema === undefined) {
    return undefined;
  }
  const required = new Set(schema.required ?? []);
  // Props that name nodes, whole: "reach.*" names them inside a prop,
  // which is shown by its own kind.
  const ids = new Set(
    [
      ...(comp.nodeProps ?? []),
      ...(comp.arranges === undefined ? [] : [comp.arranges]),
      ...(comp.holds === undefined ? [] : [comp.holds]),
      ...(NAMES_NODES[name] ?? []),
    ].filter((p) => !p.includes(".")),
  );
  return keys
    .map((key) => {
      const { name: prop, keys: itemKeys, means } = parse(key);
      const s = schema.properties?.[prop];
      if (s === undefined) {
        return prop;
      }
      const meaning = means === undefined ? "" : ` (${means})`;
      const optional = required.has(prop) ? "" : "?";
      if (itemKeys.length > 0) {
        return `${prop}${optional}: [{${itemList(s, itemKeys)}}]${meaning}`;
      }
      if (ids.has(prop)) {
        const what = kind(s)
          .replaceAll("string[]", "ids")
          .replaceAll("string", "id");
        return `${prop}${optional}: ${what}${meaning}`;
      }
      if (shown(s.default)) {
        const options =
          s.enum === undefined || s.enum.length < 2 ? "" : ` (${values(s)})`;
        return `${prop}=${JSON.stringify(s.default)}${options}${meaning}`;
      }
      return `${prop}${optional}: ${kind(s)}${meaning}`;
    })
    .join(", ");
}

/**
 * Whether a default says the kind as well as a kind would: a number, a
 * flag, a short word, or a short list of them; not a long formula or
 * an empty list.
 */
function shown(v: unknown): boolean {
  if (typeof v === "number" || typeof v === "boolean") {
    return true;
  }
  if (typeof v === "string") {
    return v.length <= 12;
  }
  return (
    Array.isArray(v) &&
    v.length > 0 &&
    v.length <= 3 &&
    v.every((x) => typeof x === "number")
  );
}

/** The item keys of a list of objects, "?" on each it may leave out. */
function itemList(s: JsonSchema, keys: readonly string[]): string {
  const objects = objectsIn(s);
  return keys
    .map((k) => {
      const o = objects.find((x) => x.properties?.[k] !== undefined);
      const must = o?.required?.includes(k) === true;
      return `${k}${must ? "" : "?"}`;
    })
    .join(", ");
}

/** An enum's values, "a|b|c", the first few of a long one. */
function values(s: JsonSchema): string {
  const all = (s.enum ?? []).map(String);
  return all.length > ENUM_SHOWN
    ? `${all.slice(0, ENUM_SHOWN).join("|")}|…`
    : all.join("|");
}

/** A schema's kind, short: number, string, [n, n], number[], {…}. */
function kind(s: JsonSchema): string {
  if (s.enum !== undefined) {
    return values(s);
  }
  const branches = s.anyOf ?? s.oneOf;
  if (branches !== undefined) {
    return [...new Set(branches.map(kind))].join("|");
  }
  if (s.prefixItems !== undefined) {
    // A point or a range, [n, n]: numbers are the common case.
    return `[${s.prefixItems
      .map((x) => (kind(x) === "number" ? "n" : kind(x)))
      .join(", ")}]`;
  }
  const t: string | undefined =
    typeof s.type === "string" ? s.type : s.type?.[0];
  if (t === "array") {
    const items = s.items;
    if (items === undefined || Array.isArray(items)) {
      return "list";
    }
    const inner = kind(items as JsonSchema);
    return /^[\w[\], ]+$/.test(inner) ? `${inner}[]` : `[${inner}]`;
  }
  if (t === "object") {
    return "{…}";
  }
  if (t === "integer") {
    return "number";
  }
  return t ?? "any";
}
