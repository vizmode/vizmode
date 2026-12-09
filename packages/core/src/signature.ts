/**
 * One-line signatures of components, read from their prop schemas, for
 * the primer and `scene_library`: `Dot(at=[0,0], r=0.08, color="ink",
 * label?: string, labelSide="right"|"left"|"above"|"below")`.
 */

import { z } from "zod";
import type { Component } from "@vizmode/scene/fold";

/**
 * A component's signature written down beforehand, as a component made
 * from a manifest carries it (manifest.ts): it has no prop schema to
 * read one from.
 */
export const SIGNATURE = Symbol.for("vizmode.signature");

interface JsonSchema {
  readonly type?: string | readonly string[];
  readonly enum?: readonly unknown[];
  readonly default?: unknown;
  readonly properties?: Readonly<Record<string, JsonSchema>>;
  readonly required?: readonly string[];
  readonly items?: JsonSchema | readonly JsonSchema[];
  readonly prefixItems?: readonly JsonSchema[];
  readonly anyOf?: readonly JsonSchema[];
  readonly minimum?: number;
  readonly exclusiveMinimum?: number;
}

/**
 * A component's signature, with what it is after its props unless
 * `described` is false: its props alone, for a list of several.
 */
export function signature(
  name: string,
  comp: Component,
  described = true,
): string {
  const written = (comp as { readonly [SIGNATURE]?: unknown })[SIGNATURE];
  if (typeof written === "string") {
    const doc = comp.describe === undefined ? "" : ` — ${comp.describe}`;
    return !described && doc !== "" && written.endsWith(doc)
      ? written.slice(0, -doc.length)
      : written;
  }
  let schema: JsonSchema;
  try {
    schema = z.toJSONSchema(comp.props, {
      unrepresentable: "any",
      io: "input",
    }) as JsonSchema;
  } catch {
    return `${name}(…)`;
  }
  const required = new Set(schema.required ?? []);
  const props = Object.entries(schema.properties ?? {}).map(([key, s]) => {
    if (s.default !== undefined) {
      const options =
        s.enum === undefined ? "" : ` (${s.enum.map(String).join("|")})`;
      return `${key}=${JSON.stringify(s.default)}${options}`;
    }
    return `${key}${required.has(key) ? "" : "?"}: ${typeName(s)}`;
  });
  const doc =
    !described || comp.describe === undefined ? "" : ` — ${comp.describe}`;
  return `${name}(${props.join(", ")})${doc}`;
}

function typeName(s: JsonSchema): string {
  if (s.enum !== undefined) {
    return s.enum.map((v) => JSON.stringify(v)).join("|");
  }
  if (s.anyOf !== undefined) {
    return s.anyOf.map(typeName).join("|");
  }
  if (s.prefixItems !== undefined) {
    return `[${s.prefixItems.map(typeName).join(", ")}]`;
  }
  const t = Array.isArray(s.type) ? s.type.join("|") : s.type;
  if (t === "array") {
    const items = s.items;
    return items === undefined || Array.isArray(items)
      ? "list"
      : `${typeName(items as JsonSchema)}[]`;
  }
  if (t === "object" && s.properties !== undefined) {
    return `{${Object.entries(s.properties)
      .map(([k, v]) => `${k}: ${typeName(v)}`)
      .join(", ")}}`;
  }
  return typeof t === "string" ? t : "any";
}
