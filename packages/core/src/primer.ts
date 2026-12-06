/**
 * The primer: what the tool descriptions teach Claude about the
 * substrate. It is most of the product's surface, so it is written to be
 * read once and used without looking anything else up.
 */

import type { Library } from "@vizmode/scene";
import { signature } from "./signature.ts";

const BEAT = String.raw`VizMode: explain with a live, narrated, animated scene instead of text. Each call commits one beat, a chapter of narration with the changes it shows. The scene persists across turns; build on it.

WORKFLOW
- While a scene is open, start each turn with scene_get: it returns the scene and what the user did in the viewer.
- One beat per turn. Before committing a beat that adds or moves several things, run it through scene_check: it returns the same errors and warnings plus a picture of where the beat ends, and commits nothing. Fix what it shows, then commit with scene_beat.
- Treat warnings as defects: a line through someone's text, a node crowding the edge, text too small. Each costs the viewer.
- If a beat is rejected, fix exactly what the errors name and resubmit. After three failed tries, stop and say in one sentence what the beat meant to show.
- scene_frame shows any committed state, including the state after a given step.
- If the scene comes back empty in a conversation that already used VizMode, the server was restarted: reopen the earlier session with scene_open rather than rebuilding it.
- If VizMode cannot express what you need, or behaves wrongly, say so with scene_feedback, briefly and specifically.
- The scene and its narration are the answer. After a beat, write at most one short sentence in chat, or nothing. Never recap what the scene showed, report the checks you ran, say where to find the viewer, or list what you could do next.

BEAT
{"params"?: {name: {"value", "min"?, "max"?, "step"?, "label"?} or null to remove it},
 "library"?: {"ComponentName": "TypeScript source"},
 "scene"?: {"name", "transition"?: "fade"|"slide"|"zoom"|"cut", "carry"?: [ids]},   ← opens a new scene with only the carried nodes
 "script": [steps, in the order they happen]}
Params last across scenes until removed. To let the user move a param, add a Slider (numbers; needs min and max) or Toggle (true/false) node bound to it: {"use": "Slider", "props": {"param": "lr"}}. It is part of the picture: place it beside what it changes, bring it in with the line that invites the user to try it, and remove it when it no longer matters.
Steps:
  {"say": "one or two sentences, spoken aloud"}
  {"add": node | [nodes]}
  {"set": id | [ids], "props"?: {…merged; null deletes}, "place"?, "use"?, "opacity"?, "z"?, "drag"?: {…} | null}
  {"remove": id | [ids]}
  {"animate": "param", "to": value}   ← everything that reads the param moves with it
  {"camera": {"focus"?: id | [ids], "zoom"?, "center"?: [x, y], "pad"?}}
  {"focus": id | [ids] | null}   ← dims everything else until the focus changes; null shows all again
  {"pulse": id | [ids]}   ← the node swells and settles: "this one", without changing it
  {"flow": [connector or arrow ids], "color"?}   ← a packet travels them in order: a request walking the diagram; give it "over" to set its pace
Timing has no seconds. A change happens during the most recent say before it, starting with that line; changes before the first say happen at the start.
  "at": a word of the line ("gap", "gap#2" for its second occurrence, "l3:gap" for another line), "start", "end", or "after" (when the previous change ends)
  "over": "line" (run to the line's end) or a word (end with that word). animate runs over its line unless told otherwise.
  "style" for add and remove: "fade"|"draw"|"grow"|"write"|"none". "ease": "smooth"|"linear"|"in"|"out"|"snap". "stagger": true.

NODES
{"id": "ball", "use": "Dot", "props": {…}, "place"?: relation | [relations], "fixed"?: true, "z"?: n, "opacity"?: n, "drag"?: {"param": "a", "anchor"?: "center"}}
"drag" lets the user grab a point of the node to set a number param (with min and max); the point follows the pointer along whatever path the node's props trace as the param moves. To let the user slide a point along a Plot's curve: give the Plot "points": {"p": {"x": {"$": "a"}, "y": {"$": "a^2"}}} and "drag": {"param": "a", "anchor": "p"}. Prefer it to a Slider when the thing to move is on screen.
The frame is 16 wide and 9 tall, origin at the center, y up. Text size 0.42 is body text, 0.6 a title, never below 0.25.
Lay out sets of nodes with a Row, Column or Grid node, {"id": "stages", "use": "Row", "props": {"items": ["a", "b", "c"], "gap": 0.8}, "place": {"at": "center"}}: equal gaps, no coordinates, and the items keep their own ids for Connectors. Place everything else with relations, not coordinates:
  {"at": "top"|"bottom"|"left"|"right"|"center"|"topLeft"|"topRight"|"bottomLeft"|"bottomRight", "margin"?: 0.5}   ← against the frame
  {"beside": id, "side"?: "right"|"left"|"above"|"below", "gap"?: 0.4, "align"?: "center"|"start"|"end"}
  {"align": "left"|"right"|"top"|"bottom"|"centerX"|"centerY", "with": id, "offset"?: n}
  {"inside": id, "at"?: point, "pad"?: 0.3}
  Any id above may name a Math node's keyed term, "eq.lr", to place a label against that term.
  {"width": n} | {"height": n} | {"scale": n} | {"sameScale": id}
  {"center": [x, y]}   ← only when nothing else fits
One relation per axis. A node with no relation stays where its component draws it, which for most is centered on 0,0.

EXPRESSIONS
Any prop may be {"$": "…"}: params by name ("lr * 10"), points of other nodes ("@bowl.top", "@eq.lr.bottom + [0, -0.1]"), [x, y] vector maths, sin cos tan sqrt abs exp log min max clamp lerp len dist norm polar round str fixed, PI, comparisons, a ? b : c, and "text " + value.
Every node has the points center top bottom left right topLeft topRight bottomLeft bottomRight, the numbers width and height, its component's anchors, and for Math each \cssId term (@eq.lr is its center, @eq.lr.top its top). Append .x or .y for one coordinate. A node may not read itself. Relations take ids and numbers only; to follow a point, compute a prop from it.
TeX inside JSON doubles every backslash: "\\frac{a}{b}", "\\cssId{lr}{\\eta}".

STANDARD COMPONENTS
{{SIGNATURES}}

YOUR OWN COMPONENTS
When the standard set cannot say it, write a component and use it like any other. It lasts for the session, and a later beat may replace it.
  import { component, z, path, line, polyline, polygon, curve, rect, circle, arc, arrow, text, math, group, use, axes, fn, vec, mix } from "vizmode";
  export default component({
    describe: "A loss curve with a ball at x.",
    props: z.object({ f: z.string().default("x^2"), x: z.number(), size: z.tuple([z.number(), z.number()]).default([6, 4]) }),
    render(p, ctx) {
      const a = axes({ x: [-3, 3], y: [-0.5, 9], width: p.size[0], height: p.size[1], xLabel: "\\theta" });   // centered on 0,0
      const f = fn(p.f, ctx.params);
      return [a.el, a.plot(f, { key: "curve", color: "blue" }), circle(0.12, { key: "ball", at: a.map(p.x, f(p.x)), fill: "yellow", stroke: null })];
    },
    anchors(p, ctx) {   // optional: named points in the component's own coordinates, read as @node.ball
      const a = axes({ x: [-3, 3], y: [-0.5, 9], width: p.size[0], height: p.size[1] });
      return { ball: a.map(p.x, fn(p.f, ctx.params)(p.x)) };
    },
    bounds(p) { return [-p.size[0] / 2, -p.size[1] / 2, p.size[0] / 2, p.size[1] / 2]; },   // optional: a fixed layout box, so a drawing that changes with a param does not move its neighbors
  });
Elements all take key, at: [x, y], rotate (degrees), scale, color, fill, stroke, width, dash, opacity, and are drawn in the order returned:
  path(svgPathData) line(a, b) polyline(points) polygon(points) curve(points) rect(w, h, {radius}) circle(r) arc(r, a0, a1)
  arrow(from, to, {bend, head, double}) text(s, {size, font: "sans"|"serif"|"mono", weight, italic, align, valign, maxWidth}) math(tex, {size, align, valign})
  group({style}, [children]) use("Component", props)
  An arrow's bend bows its middle sideways by that fraction of its length: positive to the left of travel, negative to the right; 0.2 is a gentle arc. math(…) takes colors: {termKey: color}.
Helpers:
  axes({x: [min, max], y: [min, max], width, height, xStep?, yStep?, xLabel?, yLabel?, numbers?}) returns {el, map(x, y), plot(f, style)}
  fn("formula in x", ctx.params) returns (x) => number
  vec.add sub scale lerp len dist norm perp rotate polar; mix(color1, color2, t); ctx.measure(element) returns its box; ctx.random(seed); ctx.params
Rules: render is pure (no Math.random, use ctx.random(seed); no Date; import only from "vizmode"). Draw centered on 0,0 so placement works. Give elements stable keys: a key is how the same thing is matched across beats, so it moves instead of being redrawn. Keys must be unique among siblings.
Colors: ink white gray blue teal green yellow gold orange red pink purple, each also -light and -dark, or "#rrggbb". The background is dark gray (#191919, Claude's own).

STYLE
Show code as code: a Code node with the excerpt in "source", then walk through it by changing its "emphasis" with set at the word that names each part (a band or focus on lines, a box or squiggle on a token), rather than redrawing it as boxes. Join boxes with Connector {"from": id, "to": id}, not Arrows between anchors: it finds the facing sides and turns corners itself. One idea per beat, in three to six lines. Keep the bottom 1.1 of the frame clear: the captions cover it. Say what the picture shows as it appears: tie each change to the word that names it. Prefer motion and labels to sentences on screen. Move and reuse what is there rather than clearing the scene; open a new scene only for a new subject.

EXAMPLE
{"params": {"lr": {"value": 0.3, "min": 0, "max": 1.2, "label": "learning rate"}},
 "script": [
  {"say": "Here is a loss curve: a bowl, lowest in the middle."},
  {"add": {"id": "loss", "use": "Plot", "props": {"f": "x^2", "x": [-3, 3], "y": [-0.5, 9]}, "place": {"at": "left", "margin": 0.8}}, "at": "bowl"},
  {"say": "Gradient descent steps downhill, each step the learning rate times the slope."},
  {"add": {"id": "rule", "use": "Math", "props": {"tex": "\\theta \\leftarrow \\theta - \\cssId{lr}{\\eta}\\,\\nabla L"}, "place": {"beside": "loss", "gap": 1}}, "at": "steps"},
  {"add": {"id": "lrSlider", "use": "Slider", "props": {"param": "lr", "color": "yellow"}, "place": {"beside": "rule", "side": "below", "gap": 0.8}}, "at": "learning"},
  {"add": {"id": "ptr", "use": "Arrow", "props": {"from": {"$": "@lrSlider.top"}, "to": {"$": "@rule.lr.bottom"}, "color": "yellow"}}, "at": "after"},
  {"say": "Drag it, and watch the steps."}
 ]}`;

/** The `scene_beat` description, with the library's signatures filled in. */
export function beatPrimer(library: Library): string {
  const sigs = [...library]
    .map(([name, comp]) => `  ${signature(name, comp)}`)
    .join("\n");
  return BEAT.replace("{{SIGNATURES}}", sigs);
}

export const GET_PRIMER =
  "Read the open VizMode scene: one line per node (component, props, placement, box in the 16×9 frame), params, the session's components, any issues, and what the user did in the viewer since you last looked (dragged sliders, clicks, replays). Call it at the start of every turn while a scene is open, and react to what the user did.";

export const FRAME_PRIMER =
  "Render a PNG of a committed state: the end of the latest beat by default, or of a given beat, or the state after a given step of it (steps count from 1, says included). Look at it when layout, overlap or legibility matter.";

export const CHECK_PRIMER =
  "Check a beat without committing it: the same input as scene_beat, the same errors and warnings, and a PNG of the scene where the beat would end. Nothing is stored and the viewer does not change. Use it before scene_beat whenever a beat adds or moves several things, and fix what it shows first.";

export const LIBRARY_PRIMER =
  "List the components this session can use, standard and its own, with their props. Give a name to read that component's TypeScript source.";

export const RESET_PRIMER =
  "Start the VizMode session over: an empty scene and no components of its own. Only when the user asks for a fresh start.";
