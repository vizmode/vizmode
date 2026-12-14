/**
 * Checking a beat's JSON shape before anything else looks at it.
 *
 * Each message says where the problem is and what to write instead,
 * because the reader is the model that wrote the beat and will rewrite
 * it from this message alone.
 */

import type { Beat } from "@vizmode/scene/fold";
import {
  isDataKey,
  isDataName,
  isExpression,
  isModuleName,
} from "@vizmode/scene/fold";
import { audienceError } from "./audience.ts";
import { categoryError } from "./categories.ts";
import { STORY_DESCRIPTION_LIMIT, STORY_TITLE_LIMIT } from "./naming.ts";
import { lexiconErrors, sayProblems } from "./pronounce.ts";
import { seriesShapeError } from "./series.ts";
import {
  citeShapeErrors,
  isWebAddress,
  sourcesErrors,
  storyConfidenceError,
} from "./sources.ts";

const STEP_KINDS = [
  "say",
  "add",
  "set",
  "remove",
  "animate",
  "camera",
  "focus",
  "pulse",
  "flow",
  "play",
  "shake",
  "flash",
] as const;

const TIMING_KEYS = ["at", "over", "ease", "style", "stagger"];

const STEP_KEYS: Record<(typeof STEP_KINDS)[number], readonly string[]> = {
  say: ["say", "id", "cite", "confidence", "rest"],
  add: ["add", "into", "edges", "overlap", ...TIMING_KEYS],
  set: [
    "set",
    "props",
    "place",
    "use",
    "z",
    "opacity",
    "rotate",
    "fixed",
    "drag",
    "orbit",
    "click",
    "within",
    "backdrop",
    "space",
    "versions",
    "cite",
    "confidence",
    "link",
    "via",
    "overlap",
    ...TIMING_KEYS,
  ],
  remove: ["remove", ...TIMING_KEYS],
  animate: ["animate", "to", "back", "times", ...TIMING_KEYS],
  camera: ["camera", ...TIMING_KEYS],
  focus: ["focus", ...TIMING_KEYS],
  pulse: ["pulse", ...TIMING_KEYS],
  flow: ["flow", "color", "shape", "label", "lost", ...TIMING_KEYS],
  play: ["play", ...TIMING_KEYS],
  shake: ["shake", "amount", ...TIMING_KEYS],
  flash: ["flash", "color", ...TIMING_KEYS],
};

const NODE_KEYS = [
  "id",
  "use",
  "props",
  "place",
  "fixed",
  "z",
  "opacity",
  "rotate",
  "drag",
  "orbit",
  "click",
  "within",
  "backdrop",
  "space",
  "versions",
  "cite",
  "confidence",
  "link",
];

/** The keys of a placement, which go inside a node's "place". */
const PLACE_KEYS = [
  "origin",
  "on",
  "center",
  "beside",
  "side",
  "gap",
  "align",
  "with",
  "inside",
  "pad",
  "margin",
  "offset",
  "along",
  "orient",
];

/** The sizing relations, each a relation of its own in a "place" list. */
const SIZE_KEYS = ["scale", "width", "height", "fit", "fill", "sameScale"];

/**
 * When placement keys were written beside a node's own keys, as
 * `"origin": [1, 0]` next to "id" and "use", says that they belong
 * under "place", with the JSON to write. Keys the object has a use for
 * of its own, such as a step's "at", are left alone.
 */
function placeKeys(
  o: Record<string, Json>,
  own: readonly string[],
): string | undefined {
  const keys = Object.keys(o).filter(
    (k) => isPlaceKey(k, o) && !own.includes(k),
  );
  if (keys.length === 0) {
    return undefined;
  }
  // Joined with any place there is, so the JSON given is whole: a
  // position joins the place's relation, and a size is a relation of
  // its own, {"scale": 0.8}, beside it.
  const position = keys.filter((k) => !SIZE_KEYS.includes(k));
  const sizes = keys
    .filter((k) => SIZE_KEYS.includes(k))
    .map((k) => ({ [k]: o[k] }));
  const given: Json[] = Array.isArray(o.place)
    ? [...(o.place as readonly Json[])]
    : o.place === undefined
      ? []
      : [o.place];
  const last = given.findLastIndex(
    (r) => isObject(r) && !Object.keys(r).some((k) => SIZE_KEYS.includes(k)),
  );
  const joined =
    position.length === 0
      ? given
      : last < 0
        ? [...given, Object.fromEntries(position.map((k) => [k, o[k]]))]
        : given.map((r, i) =>
            i === last && isObject(r)
              ? { ...r, ...Object.fromEntries(position.map((k) => [k, o[k]])) }
              : r,
          );
  const relations = [...joined, ...sizes];
  const place = relations.length === 1 ? relations[0] : relations;
  const names = keys.map((k) => `"${k}"`).join(", ");
  return `${names} ${keys.length === 1 ? "is a placement and belongs" : "are placements and belong"} under "place": write "place": ${JSON.stringify(place)}`;
}

/**
 * Whether a key of an object is a placement's. A path's "param" is one
 * only beside "along"; a drag has a "param" of its own, inside it.
 */
function isPlaceKey(key: string, o: Record<string, Json>): boolean {
  return (
    PLACE_KEYS.includes(key) ||
    SIZE_KEYS.includes(key) ||
    (key === "param" && "along" in o)
  );
}

/** Node-level numbers, which a set may change too. */
function numbersShape(
  node: Record<string, Json>,
  at: string,
  errors: string[],
): void {
  for (const key of ["z", "opacity", "rotate"]) {
    const v = node[key];
    // Opacity and rotate may follow params: a label shown once a
    // slider crosses a threshold, an egg spinning on its way. The draw
    // order is fixed.
    if ((key === "opacity" || key === "rotate") && isExpression(v)) {
      continue;
    }
    if (v !== undefined && !(typeof v === "number" && Number.isFinite(v))) {
      errors.push(
        key === "rotate"
          ? `${at}.rotate: degrees to tilt the node, counter-clockwise: a number, or an expression such as {"$": "s * 360"}`
          : key === "opacity"
            ? `${at}.opacity: a number from 0 (hidden) to 1, or an expression such as {"$": "depth >= 3 ? 1 : 0.2"}`
            : `${at}.${key}: a number`,
      );
    }
  }
}

/**
 * A node's "link": an http or https address, which the viewer opens
 * beside the scene when the node is clicked. Nothing else is linked
 * to, so a scene cannot run script or reach the person's own files.
 */
function linkShape(
  link: unknown,
  at: string,
  nullable: boolean,
  errors: string[],
): void {
  if (link === undefined || (nullable && link === null)) {
    return;
  }
  if (typeof link !== "string" || !isWebAddress(link)) {
    errors.push(
      `${at}.link: an http or https address the node opens when clicked, such as "https://github.com/org/repo/blob/main/src/app.ts#L40-L52"${nullable ? "; null links nowhere" : ""}`,
    );
  }
}

/** A node's "backdrop": true or false, when it is given. */
function backdropShape(value: unknown, at: string, errors: string[]): void {
  if (value !== undefined && typeof value !== "boolean") {
    errors.push(
      `${at}.backdrop: true marks the node as background texture, false as content`,
    );
  }
}

/** A node's "space": the name of a 3D world, or null on a set for none. */
function spaceShape(
  value: unknown,
  at: string,
  errors: string[],
  removable: boolean,
): void {
  if (
    value !== undefined &&
    !(typeof value === "string" && value !== "") &&
    !(removable && value === null)
  ) {
    errors.push(
      `${at}.space: the name of a 3D world the node shares with others, such as "world", so their drawings sort by depth together${removable ? ", or null for none" : ""}`,
    );
  }
}

/**
 * Versions' shape: a list of {"name", "label"?, "params"?}, each name
 * an identifier, since it keys the version's marks and names it as a
 * part.
 */
function versionsShape(versions: Json, at: string, errors: string[]): void {
  const example = `[{"name": "low", "label": "low heat", "params": {"heat": 0.2}}, {"name": "high", "label": "high heat", "params": {"heat": 0.9}}]`;
  if (!Array.isArray(versions)) {
    errors.push(
      `${at}.versions: a list of versions, each drawn side by side with params of its own, such as ${example}`,
    );
    return;
  }
  versions.forEach((v, i) => {
    const where = `${at}.versions[${i}]`;
    if (!isObject(v) || typeof v.name !== "string") {
      errors.push(
        `${where}: {"name": "low", "label"?: "low heat", "params"?: {"heat": 0.2}}`,
      );
      return;
    }
    if (!/^[A-Za-z_]\w*$/.test(v.name)) {
      errors.push(
        `${where}.name: "${v.name}" names the version as a part, "node.${v.name}"; use letters, digits and _`,
      );
    }
    const extra = Object.keys(v).filter(
      (k) => !["name", "label", "params"].includes(k),
    );
    if (extra.length > 0) {
      errors.push(
        `${where}: unknown key "${extra[0]}"; a version has name, label and params`,
      );
    }
    if (v.label !== undefined && typeof v.label !== "string") {
      errors.push(`${where}.label: the text written over the version`);
    }
    if (v.params !== undefined && !isObject(v.params)) {
      errors.push(
        `${where}.params: the params as this version reads them, such as {"heat": 0.2}; a param left out is the scene's`,
      );
    }
  });
}

/** An orbit's shape: {"yaw": param, "pitch"?: param, "zoom"?: param}. */
function orbitShape(orbit: unknown, at: string, errors: string[]): void {
  if (
    !isObject(orbit) ||
    typeof orbit.yaw !== "string" ||
    (orbit.pitch !== undefined && typeof orbit.pitch !== "string") ||
    (orbit.zoom !== undefined && typeof orbit.zoom !== "string") ||
    Object.keys(orbit).some((k) => !["yaw", "pitch", "zoom"].includes(k))
  ) {
    errors.push(
      `${at}.orbit: {"yaw": "<param>", "pitch"?: "<param>", "zoom"?: "<param>"}, each a number param in degrees (zoom a factor)`,
    );
  }
}

/** A drag's shape: {"param": "a", "anchor"?: "center"}; null on set removes it. */
function dragShape(drag: unknown, at: string, errors: string[]): void {
  if (
    !isObject(drag) ||
    typeof drag.param !== "string" ||
    (drag.anchor !== undefined && typeof drag.anchor !== "string") ||
    Object.keys(drag).some((k) => k !== "param" && k !== "anchor")
  ) {
    errors.push(
      `${at}.drag: {"param": "<number param>", "anchor"?: "<anchor, default center>"}`,
    );
  }
}

/**
 * A click's shape: {"param": "a", "add": 0.3}, or "set" or "toggle" in
 * place of "add", or the param alone for a clock, which a click
 * restarts; or {"play": true} or {"play": {…}}, with or without a
 * param; null on set removes it. Whether the verb suits the param, and
 * the notes and voice of a play, are the evaluator's to say, as only it
 * knows the param and the component.
 */
function clickShape(click: unknown, at: string, errors: string[]): void {
  const usage = `${at}.click: {"param": "<param>", "add": <amount>} to add to a number param, "set": <value> in place of "add" to set it, "toggle": true to flip a true/false one, or the param alone for a clock, which a click restarts; "play": true to sound the key or note pressed (Keyboard, PitchClock, Staff), or {"notes": [...], "wave"?: ...} to sound those; "label"?: what a click does, for screen readers`;
  const play = isObject(click) ? click.play : undefined;
  if (
    !isObject(click) ||
    (typeof click.param !== "string" &&
      !(click.param === undefined && play !== undefined)) ||
    (play !== undefined && play !== true && !isObject(play)) ||
    Object.keys(click).some(
      (k) => !["param", "add", "set", "toggle", "label", "play"].includes(k),
    ) ||
    (click.add !== undefined &&
      !(typeof click.add === "number" && Number.isFinite(click.add))) ||
    (click.set !== undefined &&
      typeof click.set !== "number" &&
      typeof click.set !== "boolean") ||
    (click.toggle !== undefined && click.toggle !== true) ||
    (click.label !== undefined && typeof click.label !== "string")
  ) {
    errors.push(usage);
    return;
  }
  const verbs = ["add", "set", "toggle"].filter((k) => click[k] !== undefined);
  if (click.param === undefined && verbs.length > 0) {
    errors.push(
      `${at}.click: "${verbs[0]}" changes a param, so name it: {"param": "<param>", "${verbs[0]}": …}`,
    );
  }
  if (verbs.length > 1) {
    errors.push(
      `${at}.click: one of ${verbs.map((v) => `"${v}"`).join(" and ")}, as a click does one thing`,
    );
  }
}

/** A relaxing param's "relax": {"to": n, "rate": n > 0}, with a number value. */
function relaxShape(
  name: string,
  def: Record<string, Json>,
  errors: string[],
): void {
  const relax = def.relax;
  if (
    !isObject(relax) ||
    typeof relax.to !== "number" ||
    !Number.isFinite(relax.to) ||
    typeof relax.rate !== "number" ||
    !(relax.rate > 0) ||
    !Number.isFinite(relax.rate) ||
    Object.keys(relax).some((k) => k !== "to" && k !== "rate")
  ) {
    errors.push(
      `params.${name}.relax: {"to": <the value it drains toward>, "rate": <units a second, above 0>}, such as {"to": 0, "rate": 0.2}`,
    );
    return;
  }
  if (typeof def.value !== "number") {
    errors.push(
      `params.${name}: only a number param relaxes; "${name}" is true/false`,
    );
  } else if (def.clock === true) {
    errors.push(
      `params.${name}: a clock counts time by itself, so it cannot relax as well; give the drain a param of its own`,
    );
  } else if (
    (typeof def.min === "number" && relax.to < def.min) ||
    (typeof def.max === "number" && relax.to > def.max)
  ) {
    errors.push(
      `params.${name}.relax.to: ${relax.to} is outside its range, ${typeof def.min === "number" ? def.min : "-∞"} to ${typeof def.max === "number" ? def.max : "∞"}`,
    );
  }
}

/**
 * A param that integrates a rate: {"integrate": "expression"}, with
 * the number it counts from and a label if wanted, and nothing that
 * sets it or counts it otherwise.
 */
function integrateShape(
  name: string,
  def: Record<string, Json>,
  errors: string[],
): void {
  const rate = def.integrate;
  if (typeof rate !== "string" || rate.trim() === "") {
    const given = isObject(rate) && typeof rate.$ === "string" ? rate.$ : null;
    errors.push(
      given === null
        ? `params.${name}.integrate: the rate the param counts, in units a second, as an expression of params in a string, such as {"integrate": "speed"} or {"integrate": "2 * on"}`
        : `params.${name}.integrate: the rate is an expression already, so write it as a string: {"integrate": ${JSON.stringify(given)}}`,
    );
    return;
  }
  if (def.value !== undefined && typeof def.value !== "number") {
    errors.push(
      `params.${name}.value: a param that integrates a rate counts from a number, 0 unless given, such as {"value": 0, "integrate": "speed"}`,
    );
  }
  const extra = Object.keys(def).filter(
    (k) => k !== "integrate" && k !== "value" && k !== "label",
  );
  if (extra.length > 0) {
    errors.push(
      `params.${name}: a param that integrates a rate is {"integrate": "rate", "value"?: where it starts, "label"?}; it counts by itself, as a clock does, so it takes no ${extra.map((k) => `"${k}"`).join(" or ")}. Its speed is the rate: to change it, change what the rate reads`,
    );
  }
}

/**
 * A param that scrubs the story: "scrub": true on a number with a
 * range, which only the script moves, so neither a clock nor a drain.
 */
function scrubShape(
  name: string,
  def: Record<string, Json>,
  errors: string[],
): void {
  if (def.scrub !== true) {
    errors.push(
      `params.${name}.scrub: true makes the param the story's own measure, which its control moves the story by; leave "scrub" out for an ordinary param`,
    );
  } else if (typeof def.value !== "number") {
    errors.push(
      `params.${name}: only a number scrubs the story; "${name}" is true/false`,
    );
  } else if (typeof def.min !== "number" || typeof def.max !== "number") {
    errors.push(
      `params.${name}: a param that scrubs the story needs "min" and "max", the range its control spans, such as {"value": 0, "min": 0, "max": 24, "scrub": true}`,
    );
  } else if (def.clock === true || def.relax !== undefined) {
    errors.push(
      `params.${name}: a param that scrubs the story moves only as the script animates it, so it cannot be a ${def.clock === true ? "clock" : "param that relaxes"} as well; give that a param of its own`,
    );
  }
}

const EASES = ["smooth", "linear", "in", "out", "snap"];
const STYLES = ["fade", "draw", "grow", "write", "roll", "none"];
const TRANSITIONS = ["fade", "slide", "zoom", "cut"];

/** How long a story's title and description may be (naming.ts). */
const STORY_TITLE = STORY_TITLE_LIMIT;
const STORY_DESCRIPTION = STORY_DESCRIPTION_LIMIT;

/** Component names: an upper-case letter, then letters and digits. */
export const COMPONENT_NAME = /^[A-Z][A-Za-z0-9]*$/;

type Json = unknown;

function isObject(v: Json): v is Record<string, Json> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** Returns the beat, typed, or the list of problems with its shape. */
export function checkBeatShape(
  input: Json,
  /** The beat's id, as messages about its lines name it: "b3". */
  id?: string,
): { beat: Beat } | { errors: string[] } {
  const errors: string[] = [];
  if (!isObject(input)) {
    return {
      errors: [
        'a beat is an object: {"script": [...], "library"?: {...}, "params"?: {...}, "scene"?: {...}}',
      ],
    };
  }
  for (const key of Object.keys(input)) {
    if (!["library", "scene", "params", "script", "story"].includes(key)) {
      errors.push(
        `beat: unknown key "${key}"; a beat has script, and optionally library, params, scene and story` +
          (key === "patch" || key === "timeline"
            ? ` (changes and narration both go in "script", in the order they happen)`
            : key === "sweep"
              ? ` ("sweep" goes to scene_frame, with the beat's id or a draft's, to look at its end at several param values)`
              : key === "at"
                ? ` ("at" goes to scene_frame, with the beat's id or a draft's, to look at it at chosen words; a step's "at" goes on the step)`
                : key === "parts"
                  ? ` ("parts" goes to scene_frame, to list every keyed part a node draws and where)`
                  : ""),
      );
    }
  }
  if (input.library !== undefined) {
    if (!isObject(input.library)) {
      errors.push(
        `library: an object from component name to TypeScript source`,
      );
    } else {
      for (const [name, src] of Object.entries(input.library)) {
        // The story's data, which a beat's "data" puts in its library
        // under the key it is stored by (data.ts), never sent as such.
        if (isDataName(name)) {
          if (src !== null && (typeof src !== "string" || !isDataKey(src))) {
            errors.push(
              `library: "${name}" is the story's data, which goes in "data": {"${name.slice(5)}": …} beside "library"`,
            );
          }
          continue;
        }
        if (!COMPONENT_NAME.test(name) && !isModuleName(name)) {
          errors.push(
            `library: "${name}" is not a component name; use PascalCase for a component, like "LossBowl", or camelCase for a module of code your components share, like "palette"`,
          );
        }
        if (typeof src !== "string" && src !== null) {
          errors.push(
            `library.${name}: the TypeScript source, as a string, or {"edits": [{"old", "new"}]} to change a committed one, or null to drop one nothing uses`,
          );
        }
      }
    }
  }
  if (input.scene !== undefined) {
    const s = input.scene;
    if (s === null) {
      errors.push(
        `scene: "scene": null drops the scene of the beat a "replace" names, so it goes on in the scene before; a beat that opens no scene leaves "scene" out`,
      );
    } else if (!isObject(s) || typeof s.name !== "string") {
      errors.push(
        `scene: {"name": "…", "title"?: "…", "transition"?: "fade" | "slide" | "zoom" | "cut" | {"zoom": "node", "out"?: true}, "carry"?: ["id", …]}`,
      );
    } else {
      if (isObject(s.transition)) {
        const t = s.transition;
        const extra = Object.keys(t).filter((k) => k !== "zoom" && k !== "out");
        if (typeof t.zoom !== "string" || t.zoom === "") {
          errors.push(
            `scene.transition: {"zoom": "alu"} dives into the node or part "alu" of the scene being left; {"zoom": "alu", "out": true} pulls back out to "alu" in the new scene`,
          );
        } else if (t.out !== undefined && typeof t.out !== "boolean") {
          errors.push(
            `scene.transition.out: true to pull back out to "${t.zoom}" in the new scene, or leave it out to dive into it`,
          );
        } else if (extra.length > 0) {
          errors.push(
            `scene.transition: ${extra.map((k) => `"${k}"`).join(", ")} is not part of a zoom; it takes "zoom" and "out"`,
          );
        }
      } else if (
        s.transition !== undefined &&
        !isOneOf(s.transition, TRANSITIONS)
      ) {
        errors.push(
          `scene.transition: one of ${TRANSITIONS.join(", ")}, or {"zoom": "node"} to dive into a node of the scene being left`,
        );
      }
      if (
        s.carry !== undefined &&
        !(Array.isArray(s.carry) && s.carry.every((c) => typeof c === "string"))
      ) {
        errors.push(`scene.carry: a list of node ids`);
      }
      if (
        s.title !== undefined &&
        s.title !== null &&
        typeof s.title !== "string"
      ) {
        errors.push(
          `scene.title: the text across the top of the new scene, such as "2. The bound"; left out, the title carries over as it is, and null drops it`,
        );
      }
    }
  }
  if (input.params !== undefined) {
    if (!isObject(input.params)) {
      errors.push(
        `params: an object from name to {"value": …, "min"?, "max"?, "step"?, "label"?, "clock"?, "relax"?, "scrub"?}, to {"$": "expression"} for a param derived from others, or to {"integrate": "rate"} for one that counts a rate`,
      );
    } else {
      for (const [name, def] of Object.entries(input.params)) {
        if (def === null) {
          continue;
        }
        // A derived param is its expression alone: its value, range and
        // label all follow from the params it reads.
        if (isObject(def) && "$" in def) {
          const extra = Object.keys(def).filter((k) => k !== "$");
          if (typeof def.$ !== "string") {
            errors.push(
              `params.${name}.$: the expression the param is derived by, as a string, such as {"$": "max(0, day * (temp - 50))"}`,
            );
          } else if (extra.length > 0) {
            errors.push(
              `params.${name}: a derived param is only {"$": "expression"}, computed from other params; it takes no ${extra.map((k) => `"${k}"`).join(" or ")}, since its value follows the params it reads`,
            );
          }
          continue;
        }
        if (isObject(def) && "integrate" in def) {
          integrateShape(name, def, errors);
          continue;
        }
        if (
          !isObject(def) ||
          (typeof def.value !== "number" && typeof def.value !== "boolean")
        ) {
          // A bare value is most often meant to draw the beat at it, as a
          // frame's "params" do, which a beat's own never do.
          const bare = typeof def === "number" || typeof def === "boolean";
          errors.push(
            `params.${name}: {"value": a number or a boolean, …}, or {"$": "expression"} for a param derived from others${bare ? `. A beat's "params" declare them; to draw it at other values without changing it, a draft takes "sweep": {"${name}": [${JSON.stringify(def)}]}` : ""}`,
          );
          continue;
        }
        if (def.control !== undefined) {
          errors.push(
            `params.${name}.control: controls are nodes of the scene now. Remove "control" and add {"add": {"id": "${name}Control", "use": "${typeof def.value === "boolean" ? "Toggle" : "Slider"}", "props": {"param": "${name}"}, "place": …}} where it should appear`,
          );
        }
        if (def.clock !== undefined && def.clock !== true) {
          errors.push(
            `params.${name}.clock: true makes the param a clock, counting playback seconds from its value; leave "clock" out for an ordinary param`,
          );
        } else if (def.clock === true && typeof def.value !== "number") {
          errors.push(
            `params.${name}: a clock counts seconds, so its "value" is the number it starts from, such as {"value": 0, "clock": true}`,
          );
        }
        if (def.rate !== undefined) {
          if (def.clock !== true) {
            errors.push(
              `params.${name}.rate: only a clock has a rate; add "clock": true, or leave "rate" out`,
            );
          } else if (
            typeof def.rate !== "number" ||
            !Number.isFinite(def.rate)
          ) {
            errors.push(
              `params.${name}.rate: how fast the clock counts, as a number: 1 is real time, 0.1 slow motion, 0 a freeze`,
            );
          }
        }
        if (def.relax !== undefined) {
          relaxShape(name, def, errors);
        }
        if (def.scrub !== undefined) {
          scrubShape(name, def, errors);
        }
      }
    }
  }
  if (!Array.isArray(input.script)) {
    errors.push(
      `script: a list of steps, such as {"say": "…"} and {"add": {"id": "…", "use": "…", "props": {…}}}`,
    );
  } else {
    let lines = 0;
    input.script.forEach((step, i) => {
      checkStep(step, i, errors);
      if (isObject(step) && typeof step.say === "string") {
        lines++;
        const line = typeof step.id === "string" ? step.id : `l${lines}`;
        errors.push(...markupErrors(step.say, i, line, id));
      }
    });
  }
  if (input.story !== undefined) {
    const s = input.story;
    const poster = isObject(s) ? s.poster : undefined;
    if (
      !isObject(s) ||
      Object.keys(s).some(
        (k) =>
          k !== "title" &&
          k !== "description" &&
          k !== "poster" &&
          k !== "pronounce" &&
          k !== "sources" &&
          k !== "confidence" &&
          k !== "sourcesCard" &&
          k !== "audience" &&
          k !== "category" &&
          k !== "series" &&
          k !== "assets",
      ) ||
      (s.title !== undefined &&
        (typeof s.title !== "string" || s.title.trim() === "")) ||
      (s.description !== undefined && typeof s.description !== "string")
    ) {
      errors.push(
        `story: {"title"?: "a short name for the whole explainer", "description"?: "a sentence or two on what it explains", "category"?: "the shelf it belongs on, as the readout lists them", "poster"?: {"beat"?: "b3", "at"?: "a word of its narration"}, "pronounce"?: {"word as written": "how it is said"}, "sources"?: {"id": {"title", "by"?, "year"?, "url"?}}, "confidence"?: "verified" | "reported" | "contested", "sourcesCard"?: true, "audience"?: "child" | "general" | "expert", "series"?: "a series' title or id" | null, "assets"?: "newest"}`,
      );
    } else if (
      s.series !== undefined &&
      seriesShapeError(s.series) !== undefined
    ) {
      errors.push(seriesShapeError(s.series)!);
    } else if (
      poster !== undefined &&
      (!isObject(poster) ||
        Object.keys(poster).some((k) => k !== "beat" && k !== "at") ||
        (poster.beat !== undefined && typeof poster.beat !== "string") ||
        (poster.at !== undefined && typeof poster.at !== "string"))
    ) {
      errors.push(
        `story.poster: the moment that stands for the story, {"beat"?: "b3", "at"?: "a word of its narration"}; without "beat" it is this beat, without "at" the beat's end`,
      );
    } else if (
      s.pronounce !== undefined &&
      lexiconErrors(s.pronounce).length > 0
    ) {
      errors.push(...lexiconErrors(s.pronounce));
    } else if (s.sources !== undefined && sourcesErrors(s.sources).length > 0) {
      errors.push(...sourcesErrors(s.sources));
    } else if (
      s.confidence !== undefined &&
      storyConfidenceError(s.confidence) !== undefined
    ) {
      errors.push(storyConfidenceError(s.confidence)!);
    } else if (
      s.sourcesCard !== undefined &&
      typeof s.sourcesCard !== "boolean"
    ) {
      errors.push(
        `story.sourcesCard: true ends the story on a card of every source it cites, each a link; false takes the card away`,
      );
    } else if (s.assets !== undefined && s.assets !== "newest") {
      errors.push(
        `story.assets: "newest" draws the whole story with the newest version of every figure it draws, whose parts keep their names; leave it out to keep the versions the story was made with`,
      );
    } else if (
      s.audience !== undefined &&
      audienceError(s.audience) !== undefined
    ) {
      errors.push(audienceError(s.audience)!);
    } else if (
      s.category !== undefined &&
      categoryError(s.category) !== undefined
    ) {
      errors.push(categoryError(s.category)!);
    } else if (typeof s.title === "string" && s.title.length > STORY_TITLE) {
      errors.push(
        `story.title: at most ${STORY_TITLE} characters, so it fits a page's title; this one has ${s.title.length}`,
      );
    } else if (
      typeof s.description === "string" &&
      s.description.length > STORY_DESCRIPTION
    ) {
      errors.push(
        `story.description: at most ${STORY_DESCRIPTION} characters; this one has ${s.description.length}`,
      );
    }
  }
  // The story names the session, not the beat: it is kept apart from it.
  const { story: _, ...beat } = input;
  return errors.length > 0 ? { errors } : { beat: beat as unknown as Beat };
}

/**
 * The problems with a line's pronunciation markup (pronounce.ts), each
 * naming the beat, the line and the markup: `script[2].say (b3, line
 * l2): <say ipa="ɑːN">an</say> …`.
 */
function markupErrors(
  say: string,
  i: number,
  line: string,
  beat: string | undefined,
): string[] {
  const where = `script[${i}].say (${beat === undefined ? "" : `${beat}, `}line ${line})`;
  return sayProblems(say).map((p) => `${where}: ${p.markup} ${p.message}`);
}

function checkStep(step: Json, i: number, errors: string[]): void {
  const where = `script[${i}]`;
  if (!isObject(step)) {
    errors.push(`${where}: each step is an object, such as {"say": "…"}`);
    return;
  }
  const kinds = STEP_KINDS.filter((k) => k in step);
  if (kinds.length !== 1) {
    errors.push(
      kinds.length === 0
        ? `${where}: a step has one of ${STEP_KINDS.join(", ")}; found ${Object.keys(step).join(", ") || "nothing"}`
        : `${where}: a step does one thing; this one has ${kinds.join(" and ")}. Split it into separate steps`,
    );
    return;
  }
  const kind = kinds[0]!;
  const misplaced = kind === "set" ? placeKeys(step, STEP_KEYS.set) : undefined;
  if (misplaced !== undefined) {
    errors.push(`${where} (set): ${misplaced}`);
  }
  for (const key of Object.keys(step)) {
    if (
      !STEP_KEYS[kind].includes(key) &&
      !(misplaced !== undefined && isPlaceKey(key, step))
    ) {
      const hint =
        kind === "add" && key === "opacity"
          ? ` (a node's lasting opacity belongs inside it: {"add": {"id": …, "use": …, "opacity": 0.5}}; to fade it in as it arrives, give the step "style": "fade"; to bring a list in one after another, "stagger": true)`
          : kind === "add" && NODE_KEYS.includes(key)
            ? ` (it belongs inside the node: {"add": {"id": …, "use": …, "${key}": …}})`
            : key === "duration" || key === "seconds" || key === "delay"
              ? ` (beats have no seconds; use "at" a word of the line and "over" a span)`
              : key === "rest" ||
                  (kind === "say" && ["hold", "pause", "wait"].includes(key))
                ? ` (a short quiet after a line, for the user to try the control it invites them to, is "rest": true on that say step; the player sets how long, since beats have no seconds)`
                : "";
      errors.push(`${where} (${kind}): unknown key "${key}"${hint}`);
    }
  }
  if (step.ease !== undefined && !isOneOf(step.ease, EASES)) {
    errors.push(`${where}.ease: one of ${EASES.join(", ")}`);
  }
  if (step.style !== undefined && !isOneOf(step.style, STYLES)) {
    errors.push(`${where}.style: one of ${STYLES.join(", ")}`);
  }
  if (
    step.at !== undefined &&
    typeof step.at !== "string" &&
    !(
      Array.isArray(step.at) &&
      step.at.length > 0 &&
      step.at.every((w) => typeof w === "string")
    )
  ) {
    errors.push(
      `${where}.at: a word of the line, as a string, or for a list of nodes one word per node, such as ["dread", "body"]`,
    );
  }
  if (step.over !== undefined && typeof step.over !== "string") {
    errors.push(`${where}.over: a word of the line, as a string`);
  }
  if (
    step.stagger !== undefined &&
    typeof step.stagger !== "boolean" &&
    !(kind === "play" && step.stagger === "names")
  ) {
    errors.push(
      `${where}.stagger: true, to bring a list of nodes in one after another${kind === "play" ? `, or "names", to play each note on the word that names it` : ""}`,
    );
  }
  switch (kind) {
    case "say":
      if (typeof step.say !== "string" || step.say.trim() === "") {
        errors.push(`${where}.say: the line to speak, as non-empty text`);
      }
      errors.push(...citeShapeErrors(step.cite, step.confidence, where, false));
      if (step.rest !== undefined && typeof step.rest !== "boolean") {
        errors.push(
          `${where}.rest: true or false, not ${JSON.stringify(step.rest)}. "rest": true leaves a short quiet after the line, for the user to try the control it invites them to; the player sets how long, since beats have no seconds`,
        );
      }
      break;
    case "add": {
      const nodes = Array.isArray(step.add) ? step.add : [step.add];
      nodes.forEach((node, j) => {
        const at = Array.isArray(step.add)
          ? `${where}.add[${j}]`
          : `${where}.add`;
        // A name brings back a part a remove took away; folding says
        // whether there is one.
        if (typeof node === "string") {
          return;
        }
        if (
          !isObject(node) ||
          typeof node.id !== "string" ||
          typeof node.use !== "string"
        ) {
          errors.push(
            `${at}: a node {"id": "…", "use": "Component", "props"?: {…}, "place"?: …}`,
          );
          return;
        }
        const misplaced = placeKeys(node, NODE_KEYS);
        if (misplaced !== undefined) {
          errors.push(`${at}: ${misplaced}`);
        }
        for (const key of Object.keys(node)) {
          if (key === "overlap") {
            errors.push(
              `${at}: "overlap" goes on the step, beside "add": {"add": {"id": "${typeof node.id === "string" ? node.id : "bill"}", …}, "overlap": ${JSON.stringify(node.overlap ?? "hopper")}}`,
            );
          } else if (!NODE_KEYS.includes(key) && !isPlaceKey(key, node)) {
            errors.push(
              `${at}: unknown key "${key}"; a node has ${NODE_KEYS.join(", ")}`,
            );
          }
        }
        if (node.props !== undefined && !isObject(node.props)) {
          errors.push(`${at}.props: an object of the component's props`);
        }
        if (node.drag !== undefined) {
          dragShape(node.drag, at, errors);
        }
        if (node.orbit !== undefined) {
          orbitShape(node.orbit, at, errors);
        }
        if (node.click !== undefined) {
          clickShape(node.click, at, errors);
        }
        if (node.within !== undefined && typeof node.within !== "string") {
          errors.push(
            `${at}.within: the id of the node whose shape this one sits inside`,
          );
        }
        backdropShape(node.backdrop, at, errors);
        spaceShape(node.space, at, errors, false);
        if (node.versions !== undefined) {
          versionsShape(node.versions, at, errors);
        }
        errors.push(...citeShapeErrors(node.cite, node.confidence, at, false));
        linkShape(node.link, at, false, errors);
        numbersShape(node, at, errors);
      });
      if (step.overlap !== undefined && !isIdList(step.overlap)) {
        errors.push(
          `${where}.overlap: the nodes the added ones lie over or in on purpose, an id or a list of them`,
        );
      }
      break;
    }
    case "set":
      if (!isIdList(step.set)) {
        errors.push(
          `${where}.set: a node id, or a list of them${
            // Params are moved by an animate, however many at once.
            isObject(step.set)
              ? `; a param is set by an animate, several at once by name, {"animate": {"a": 1, "b": 0.5}, "at": "word", "ease": "snap"}`
              : ""
          }`,
        );
      }
      if (step.props !== undefined && !isObject(step.props)) {
        errors.push(`${where}.props: an object of props to change`);
      }
      if (step.drag !== undefined && step.drag !== null) {
        dragShape(step.drag, where, errors);
      }
      if (step.orbit !== undefined && step.orbit !== null) {
        orbitShape(step.orbit, where, errors);
      }
      if (step.click !== undefined && step.click !== null) {
        clickShape(step.click, where, errors);
      }
      if (
        step.within !== undefined &&
        step.within !== null &&
        typeof step.within !== "string"
      ) {
        errors.push(
          `${where}.within: the id of the node whose shape it sits inside, or null for none`,
        );
      }
      backdropShape(step.backdrop, where, errors);
      spaceShape(step.space, where, errors, true);
      if (step.versions !== undefined && step.versions !== null) {
        versionsShape(step.versions, where, errors);
      }
      errors.push(...citeShapeErrors(step.cite, step.confidence, where, true));
      linkShape(step.link, where, true, errors);
      if (
        step.via !== undefined &&
        step.via !== "arc" &&
        !(
          Array.isArray(step.via) &&
          step.via.length > 0 &&
          step.via.every((v) => typeof v === "string")
        )
      ) {
        errors.push(
          `${where}.via: how the node travels to its new place: "arc" to hop over, or a list of connectors, arrows, nodes or parts ("golgi.trans") to travel along, in order`,
        );
      }
      if (
        step.overlap !== undefined &&
        step.overlap !== null &&
        !isIdList(step.overlap)
      ) {
        errors.push(
          `${where}.overlap: the nodes it passes over or into on purpose, an id or a list of them, or null to end it`,
        );
      }
      numbersShape(step, where, errors);
      break;
    case "remove":
      if (!isIdList(step.remove)) {
        errors.push(`${where}.remove: a node id, or a list of them`);
      }
      break;
    case "animate":
      if (isObject(step.animate)) {
        // Several params at once, each to one value: the fold says what
        // is wrong with a value, by the param it is for.
        if (step.to !== undefined) {
          errors.push(
            `${where}: "animate" names its params with their values, {"animate": {"a": 1, "b": 0.5}}, so it takes no "to"`,
          );
        }
      } else if (typeof step.animate !== "string") {
        errors.push(
          `${where}.animate: the name of a param, or "t.rate" for the rate of clock t, with "to"; or several params with their values, {"a": 1, "b": 0.5}`,
        );
      }
      if (
        !isObject(step.animate) &&
        typeof step.to !== "number" &&
        typeof step.to !== "boolean" &&
        !(typeof step.to === "string" && /^@\S+$/.test(step.to)) &&
        !(
          Array.isArray(step.to) &&
          step.to.length > 0 &&
          step.to.every((v) => typeof v === "number" && Number.isFinite(v))
        )
      ) {
        errors.push(
          `${where}.to: the param's new value, a number or a boolean, a list of numbers to go through in turn, such as [3, 4, 5], or "@owl.prov", a point for a node riding a path by the param to stop nearest`,
        );
      }
      if (step.back !== undefined && typeof step.back !== "boolean") {
        errors.push(
          `${where}.back: true, to go to "to" and come back to where it was`,
        );
      }
      if (
        step.times !== undefined &&
        !(
          typeof step.times === "number" &&
          Number.isInteger(step.times) &&
          step.times >= 1
        )
      ) {
        errors.push(
          `${where}.times: how many times it goes there and back, a whole number from 1`,
        );
      } else if (step.times !== undefined && step.back === false) {
        errors.push(
          `${where}: "times" counts trips there and back, so it cannot have "back": false; leave "back" out`,
        );
      }
      break;
    case "camera":
      errors.push(...cameraErrors(step.camera, `${where}.camera`));
      break;
    case "focus":
      if (step.focus !== null && !isIdList(step.focus)) {
        errors.push(
          `${where}.focus: a node id or a part of one ("nucleus.nucleolus"), a list of them, or null to show all`,
        );
      }
      break;
    case "pulse":
      if (!isIdList(step.pulse)) {
        errors.push(
          `${where}.pulse: a node id or a part of one ("nucleus.nucleolus"), or a list of them`,
        );
      }
      break;
    case "flow":
      if (!isIdList(step.flow)) {
        errors.push(
          `${where}.flow: the connectors or arrows to travel, in order, or nodes and parts ("golgi.trans") to pass through`,
        );
      }
      if (step.color !== undefined && typeof step.color !== "string") {
        errors.push(`${where}.color: a color name or "#rrggbb"`);
      }
      if (step.shape !== undefined && typeof step.shape !== "string") {
        errors.push(
          `${where}.shape: the id of a node whose drawing travels in place of the packet`,
        );
      }
      if (
        step.label !== undefined &&
        (typeof step.label !== "string" || step.label.trim() === "")
      ) {
        errors.push(
          `${where}.label: the value that travels, as text on a tag, such as "A9"`,
        );
      }
      if (step.label !== undefined && step.shape !== undefined) {
        errors.push(
          `${where}: a flow carries a "label" or a "shape", not both; give one`,
        );
      }
      break;
    case "shake":
      if (typeof step.shake === "number") {
        errors.push(
          `${where}.shake: names what shakes, so true shakes the whole picture and "amount" says how far: {"shake": true, "amount": ${step.shake}}`,
        );
      } else if (step.shake !== true && !isIdList(step.shake)) {
        errors.push(
          `${where}.shake: a node id or a part of one ("lid.handle"), a list of them, or true to shake the whole picture`,
        );
      }
      if (
        step.amount !== undefined &&
        !(
          typeof step.amount === "number" &&
          step.amount > 0 &&
          step.amount <= MAX_SHAKE
        )
      ) {
        errors.push(
          `${where}.amount: how far it shakes, in scene units, above 0 and at most ${MAX_SHAKE}; a node shakes 0.08 and the whole picture 0.15 unless told otherwise`,
        );
      }
      break;
    case "flash":
      if (step.flash !== true && !isIdList(step.flash)) {
        errors.push(
          `${where}.flash: a node id or a part of one ("reg.value"), a list of them, or true to flash the whole picture`,
        );
      }
      if (step.color !== undefined && typeof step.color !== "string") {
        errors.push(`${where}.color: a color name or "#rrggbb"`);
      }
      break;
    case "play":
      // The notes themselves are checked as the beat folds, where a
      // problem can name the note.
      if (!isObject(step.play)) {
        errors.push(
          `${where}.play: {"notes": ["C4", "G4"], "wave"?: "sine" | "harmonic" | "pluck" | "square", "pulse"?: id or ids}; a list inside "notes" is a chord (guide: sound)`,
        );
      }
      break;
  }
}

/**
 * The most a shake may move things, in scene units, a ninth of the
 * frame's height: past that, a shake stops reading as one and turns
 * into the picture jumping about.
 */
const MAX_SHAKE = 1;

function isOneOf(v: Json, options: readonly string[]): boolean {
  return typeof v === "string" && options.includes(v);
}

/**
 * A camera step's problems. The scene keeps a camera as written, and
 * every picture, lint and readout after it reads its values as they
 * are, so a center that is not a point must stop here.
 */
function cameraErrors(camera: Json, where: string): string[] {
  if (!isObject(camera)) {
    return [
      `${where}: {"focus"?: id or ids, "zoom"?, "center"?: [x, y], "pad"?, "rotate"?}`,
    ];
  }
  const finite = (v: Json) => typeof v === "number" && Number.isFinite(v);
  const errors: string[] = [];
  const known = ["focus", "zoom", "center", "pad", "rotate"];
  for (const key of Object.keys(camera).filter((k) => !known.includes(k))) {
    errors.push(
      `${where}.${key}: a camera has no "${key}"; it takes ${known.join(", ")}`,
    );
  }
  const { focus, zoom, center, pad, rotate } = camera;
  if (focus !== undefined && !isIdList(focus)) {
    errors.push(`${where}.focus: a node id or a part of one, or a list`);
  }
  if (zoom !== undefined && !(finite(zoom) && (zoom as number) > 0)) {
    errors.push(
      `${where}.zoom: a number above 0; 1 shows the whole frame, 2 half of it`,
    );
  }
  if (
    center !== undefined &&
    !(Array.isArray(center) && center.length === 2 && center.every(finite))
  ) {
    errors.push(`${where}.center: a point, [x, y]`);
  }
  if (pad !== undefined && !(finite(pad) && (pad as number) >= 0)) {
    errors.push(`${where}.pad: a number, 0 or more`);
  }
  if (rotate !== undefined && !finite(rotate)) {
    errors.push(`${where}.rotate: a number of degrees`);
  }
  return errors;
}

function isIdList(v: Json): boolean {
  return (
    typeof v === "string" ||
    (Array.isArray(v) && v.length > 0 && v.every((x) => typeof x === "string"))
  );
}
