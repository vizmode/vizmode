/**
 * The primer: what the tool descriptions teach Claude about the
 * substrate. It is most of the product's surface, so it is written to be
 * read once and used without looking anything else up.
 */

import type { Library } from "@vizmode/scene/fold";
import { guideFor, guideIndex } from "./guides.ts";
import { signature } from "./signature.ts";

const BEAT = String.raw`VizMode: explain with a live, narrated, animated scene instead of text. Each call commits one beat, a chapter of narration with the changes it shows. The scene persists across turns; build on it.

WORKFLOW
- While a scene is open, start each turn with scene_get: it returns the scene and what the user did in the viewer.
- If a scene_show tool is available, call it once at the start of each reply that commits beats, before the first scene_beat: it opens the view in the conversation where all of this reply's beats play, in order. Not again in the same reply.
- Name the story on its first beat with "story" (BEAT below), and rename it if the explainer's subject changes.
- Each scene_beat commits one beat; a reply may commit several, one after another. Before committing a beat that adds or moves several things, run it through scene_check: it returns the same errors and warnings plus a picture of where the beat ends, and commits nothing. Fix what it shows, then commit with scene_beat.
- Treat warnings as defects: a line through someone's text, a node crowding the edge, text too small. Each costs the viewer.
- If a beat is rejected, fix exactly what the errors name and resubmit. After three failed tries, stop and say in one sentence what the beat meant to show.
- Append to continue; replace to fix a beat that is wrong. If a committed beat came out broken, or the user asks for a change to it, send the whole corrected beat with "replace": "b6": it takes b6's place and id, and the beats after it must still work with it. Don't append a beat that redoes a wrong one, which leaves the wrong one in the story, and don't reset to fix one. scene_remove_beat takes back the latest beat.
- scene_frame shows any committed state: after a given step, or at a word of the narration. scene_film shows a beat's motion as a contact sheet over time.
- If the scene comes back empty in a conversation that already used VizMode, the server was restarted: reopen the earlier session with scene_open rather than rebuilding it.
- Before using a capability for the first time in a conversation, read its guide with scene_guide (GUIDES below): each is short, and carries the full props, the patterns that work and the pitfalls.
- If VizMode cannot express what you need, or behaves wrongly, say so with scene_feedback, briefly and specifically.
- The scene and its narration are the answer. After a beat, write at most one short sentence in chat, or nothing. Never recap what the scene showed, report the checks you ran, say where to find the viewer, or list what you could do next.

BEAT
{"params"?: {name: {"value", "min"?, "max"?, "step"?, "label"?, "clock"?: true (guide: motion), "relax"?: {"to", "rate"} (guide: interaction)}, {"$": "expression"} derived from others, or null to remove it},
 "library"?: {"ComponentName": "TypeScript source" | {"edits": [{"old", "new"}]}},   ← edits change a committed component in place; one a check sent stays pending, so leave it out to commit it as checked; a camelCase name, "palette", is a module of code components share (guide: components)
 "scene"?: {"name", "title"?, "transition"?: "fade"|"slide"|"zoom"|"cut"|{"zoom": "node", "out"?: true}, "carry"?: [ids]},   ← opens a new scene with only the carried nodes, which may come back from an earlier scene; "title" heads it, carried from scene to scene; {"zoom": "node"} dives into a box to the diagram inside it (guide: motion)
 "story"?: {"title": "a short name for the whole explainer", "description": "a sentence on what it explains", "poster"?: {"beat": "b4", "at": "word"}, "pronounce"?: {"Vercingetorix": "Ver-sin-JET-or-ix", "π": "pi", "SQL": "sequel"}, "sources"?: {"festinger": {"title", "by"?, "year"?, "url"?}}, "audience"?: "child"|"general"|"expert"},   ← name the story on its first beat; it titles its page. The poster is the moment that shows the story best (no "beat": this one; no "at": its end); until one is chosen, it is the latest beat's end. "pronounce" tells the voice how to say a name, symbol, acronym or formula it would guess at, for the whole story, while captions keep the words as written; null drops one. scene_check shows each line it changes as it will be said. "sources" are what lines and nodes cite (guide: sources). "audience" is who the story is told to: "child" slows the narration and rests longer between lines, warns of text under 0.3 and of lines over 16 words, and enlarges captions
 "script": [steps, in the order they happen],
 "replace"?: "b6"}   ← in place of committed beat b6 rather than after the latest; components it leaves out are kept from b6
Params last across scenes until removed. To let the user move a param, add a Slider (numbers; needs min and max) or Toggle (true/false) node bound to it: {"use": "Slider", "props": {"param": "lr"}}; a Button sets off a moment (guide: interaction). A control is part of the picture: place it beside what it changes, bring it in with the line that invites the user to try it, and remove it when it no longer matters.
Steps:
  {"say": "one or two sentences, spoken aloud", "cite"?: "festinger", "confidence"?: "verified"|"reported"|"contested"}   ← where a claim comes from, shown, never spoken (guide: sources)
  {"add": node | [nodes]}
  {"set": id | [ids], "props"?: {…merged; null deletes}, "place"?, "via"?, "use"?, "opacity"?, "z"?, "rotate"?, "fixed"?, "backdrop"?, "drag"?: {…} | null, "orbit"?: {…} | null, "click"?: {…} | null, "within"?: id | null, "space"?: name | null, "versions"?: […] | null}   ← a new place moves the node there; "via" says how (guide: motion)
  {"remove": id | [ids]}   ← "toilet.brush" removes only that keyed part; {"add": "toilet.brush"} brings it back (guide: motion)
  {"animate": "param", "to": value}   ← everything that reads the param moves with it; "to": [3, 4, 5] goes through several, "times": 3 goes there and back, "t.rate" slows a clock (guide: motion)
  {"camera": {"focus"?: id | [ids], "zoom"?, "center"?: [x, y], "pad"?}}
  {"focus": id | [ids] | null}   ← dims everything else until the focus changes, but a "fixed": true node such as the title; null shows all again
  {"pulse": id | [ids]}   ← the node swells and settles: "this one", without changing it
  Focus and pulse also take a part of a node, "nucleus.nucleolus" (guide: diagrams).
  {"flow": [connector or arrow ids], "color"?, "shape"?, "label"?}   ← a packet travels them in order: a request walking the diagram; give it "over" to set its pace. "label": "A9" carries a value instead
  {"play": {"notes": ["C4", "G4"], "wave"?, "pulse"?}}   ← sounds the notes together; with a word per note, or "stagger", one after another (guide: sound)
  {"shake": id | [ids] | true}   {"flash": id | [ids] | true, "color"?}   ← a jolt, or a flash, of nodes or with true the whole picture (guide: motion)
Timing has no seconds. A change happens during the most recent say before it, starting with that line; changes before the first say happen at the start.
  "at": a word of the line ("gap", "gap#2" for its second occurrence, "l3:gap" for another line), "start", "end", or "after" (when the previous change ends)
  "over": "line" (run to the line's end) or a word (end with that word). animate runs over its line unless told otherwise.
  "style" for add and remove: "fade"|"draw"|"grow"|"write"|"roll"|"none"; on a set, "roll" rolls a label's changed characters. "ease": "smooth"|"linear"|"in"|"out"|"snap".
  A list of nodes may come one by one: "stagger": true spreads them evenly, or "at": ["dread", "body", "home"] gives each its own word, in order; a layout in the list takes no word (guide: motion).
  A step can name only nodes already added: focus, pulse, set or remove a node after the step that adds it.

NODES
{"id": "ball", "use": "Dot", "props": {…}, "place"?: relation | [relations], "fixed"?: true, "z"?: n, "opacity"?: n, "rotate"?: degrees, "drag"?: {"param": "a", "anchor"?: "center"}, "click"?: {"param": "a", "add": 0.1}}
"rotate" tilts the node about its center, counter-clockwise, its anchors with it; set it to swing the node round, or compute it to turn with a param: {"$": "s * 360"}.
"drag" lets the user drag the node itself to set a param, and "click" lets them click it to change one (guide: interaction), or, with {"play": true} on a Keyboard, PitchClock or Staff, play it (guide: sound). "link": "https://…" opens a page when the node is clicked; "cite" and "confidence" mark where its claim comes from (guide: sources).
"backdrop": true marks background texture, specks of soil or stars, that text may lie over and that may run off the frame (guide: diagrams).
"versions": [{"name": "low", "label": "low heat", "params": {"heat": 0.2}}, {"name": "high", …}] draws the node side by side under each version's params: a counterfactual in one node (guide: interaction).
The frame is 16 wide and 9 tall, origin at the center, y up. Text size 0.42 is body text, 0.6 a title, never below 0.25.
Lay out sets of nodes with a Row, Column or Grid node, frame them with a Group, show loops, two-by-twos, steps and layers with Cycle, Quadrant, Staircase and Bands, and nodes joined by edges with a Graph, which places them from the edges alone (guide: diagrams). Teach in stages with a Checklist of steps, a Scale with a marker, a Timeline of dates, a Timer for a wait and a Dial for a cycle that repeats, each moved on by setting one number (guide: stages). Place everything else with relations, not coordinates:
  {"at": "top"|"bottom"|"left"|"right"|"center"|"topLeft"|"topRight"|"bottomLeft"|"bottomRight", "margin"?: 0.5, "offset"?: [dx, dy]}   ← against the frame; offset nudges it from there. An edge ("right") fixes only its own axis when another relation sets the other
  {"beside": id, "side"?: "right"|"left"|"above"|"below", "gap"?: 0.4, "align"?: "center"|"start"|"end", "with"?: id}   ← "with" lines it up along that side with another node or a part, "pan.body", instead
  {"align": "left"|"right"|"top"|"bottom"|"centerX"|"centerY", "with": id, "offset"?: n}
  {"inside": id, "at"?: point, "pad"?: 0.3, "offset"?: [dx, dy]}
  Any id above may name a part of a node: a Math node's keyed term, "eq.lr", or an anchor or keyed element of any drawing, "nucleus.pore".
  {"width": n} | {"height": n} | {"scale": n} | {"sameScale": id} | {"fit": true} | {"fill": true}   ← fit shrinks it, never grows it, to the room the frame has, clear of the captions; fill does too, and spaces a Row's or Column's items out to fill that room
  {"center": [x, y]}   ← only when nothing else fits
  {"origin": [x, y] | id | "id.part" | {"$": "…"}, "offset"?: [dx, dy]}   ← puts the component's own 0,0 there, for a drawing made around a point or a label that follows one (guide: diagrams)
  {"along": "id.path", "param": "s", "orient"?: true}   ← rides a path another node draws, s from 0 to 1, staying on it as that node moves (guide: motion)
One relation per axis. A node with no relation stays where its component draws it, which for most is centered on 0,0.

EXPRESSIONS
{"$": "…"} computes a value. It is accepted by: any prop, at any depth (a point, a color, one entry of a list, or a whole list or object), except names of nodes; a node's "opacity" (0 to 1; a comparison gives 1 or 0) and "rotate"; a relation's numbers and points (origin, center, offset, gap, margin, pad, width, height, scale), so a label can follow a point; and a derived param, {"params": {"g": {"$": "max(0, day * (temp - 50))"}}}, which every expression then reads by name and nothing sets (guide: interaction). Nothing else takes one: ids (of a node, in a step, in a relation, or in a prop such as a label's "to" or a Row's items, and so the lists that hold them), "use", "z" and step keys are written out. To show a label only sometimes, compute its "show".
It reads params by name ("lr * 10") and points of other nodes ("@bowl.top", "@eq.lr.bottom + [0, -0.1]"), with [x, y] vector maths, sin cos tan sqrt abs exp log min max clamp lerp len dist norm polar round str fixed, interp and dual (guide: math), mix(color, color, t), PI, comparisons, a ? b : c, "text " + value, 'single-quoted strings', and lists and objects: "print ? [{lines: 5, style: 'squiggle'}] : []".
Every node has the points center top bottom left right topLeft topRight bottomLeft bottomRight, the numbers width and height, its component's anchors, and for Math each \cssId term (@eq.lr is its center, @eq.lr.top its top). Append .x or .y for one coordinate. @mem[pc] is item pc of a layout, from 0, and @code.line(pt) line pt of a Code node; between two whole numbers they read between the two. A node may not read itself.
TeX inside JSON doubles every backslash: "\\frac{a}{b}", "\\cssId{lr}{\\eta}".

COMPONENTS
{{SIGNATURES}}
More, each with its full props in a guide:
{{INDEX}}
Your own components, when none of these can say it: guide "components".

GUIDES (scene_guide with the topic)
{{GUIDES}}

Colors: ink white gray blue teal green yellow gold orange red pink purple, each also -light and -dark, or "#rrggbb". The background is dark gray (#191919, Claude's own).

STYLE
Show code as code, with a Code node, rather than redrawing it as boxes. Join boxes with Connector, not Arrows between anchors. One idea per beat, in three to six lines. For a child: one idea a line, everyday words, a few large things on screen, each named as it appears; the readout repeats the audience's advice. Keep the bottom 1.1 of the frame clear: the captions cover it. Say what the picture shows as it appears: tie each change to the word that names it. Prefer motion and labels to sentences on screen. Move and reuse what is there rather than clearing the scene; open a new scene only for a new subject.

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

/** Components every scene uses: their full props are always at hand. */
export const CORE = ["Text", "Box", "Dot", "Line", "Arrow"];

/**
 * The scene_beat description: the core, the common components' full
 * props, one line for every other component naming its guide, and the
 * guides' index.
 */
export function beatPrimer(library: Library): string {
  const sigs = CORE.filter((n) => library.has(n))
    .map((n) => `  ${signature(n, library.get(n)!)}`)
    .join("\n");
  const index = [...library]
    .filter(([n, c]) => !CORE.includes(n) && c.aliasOf === undefined)
    .map(([n, c]) => {
      const first = (c.describe ?? "").split(/(?<=\.)\s/)[0] ?? "";
      const topic = guideFor(n);
      return `  ${n}: ${first}${topic === undefined ? "" : ` (${topic})`}`;
    })
    .join("\n");
  return BEAT.replace("{{SIGNATURES}}", sigs)
    .replace("{{INDEX}}", index)
    .replace("{{GUIDES}}", guideIndex());
}

export const GUIDE_PRIMER =
  "Read a short guide to one VizMode capability: its components' full props, the patterns that work, worked examples and the pitfalls. Read the one you need before using a capability for the first time in a conversation; the scene_beat description indexes them.";

export const SHOW_PRIMER =
  "Show the VizMode scene in this reply: opens one view in the conversation, which plays every beat you commit in this reply, in order, as each commits. Call it once at the start of each reply that will commit beats (new ones or replacements), before the first scene_beat, and not again in that reply. A reply that commits no beats doesn't call it. The view waits quietly until the first beat arrives, so call it before you plan the beat, not after. If the conversation's earlier scene needs reopening with scene_open, reopen it first.";

export const GET_PRIMER =
  "Read the open VizMode scene: one line per node (component, props, placement, box in the 16×9 frame), params, the session's components, any issues, and what the user did in the viewer since you last looked (dragged sliders, clicks, replays). Call it at the start of every turn while a scene is open, and react to what the user did.";

export const FRAME_PRIMER =
  'Render a PNG of a committed state: the end of the latest beat by default, or of a given beat, or the state after a given step of it (steps count from 1, says included). Or give "at" instead of step: a word of the beat\'s narration, written as a step\'s "at" is ("spiral", "spiral#2", "l2:spiral", "start", "end"), to see the picture mid-motion as that word begins; a change anchored to that word is only just starting there. "params" draws with other param values, as if the user had moved a slider or turned an orbit, and stores nothing: "params": {"yaw": 60}. "sweep" draws the same moment at several values as one contact sheet, as scene_check\'s does: "sweep": {"k": [3, 7, 12]}, every combination of several params, up to 24 pictures. A line beside the picture says which moment it drew, such as "b2 after step 5 of 9 (camera)": check it is the one you meant. Look at it when layout, overlap or legibility matter.';

export const FILM_PRIMER =
  'Film a committed beat: one PNG contact sheet of frames spread evenly over it (8 by default, "frames" for 2 to 24), each labeled with its time, line and the word being spoken, and with any notes sounding and each Tone\'s pitch. Use it to check motion that one frame cannot show: a curve drawing on, a spiral turning, a packet crossing a diagram, things arriving on their words. "from" and "to" narrow it to a stretch between two words ("from": "chirp", "to": "l4:proton"), to look closely at a short change. "params" films with other param values, as scene_frame does: "params": {"yaw": 60}.';

export const CHECK_PRIMER =
  'Check a beat without committing it: the same input as scene_beat, the same errors and warnings, and a PNG of the scene where the beat would end. Nothing is stored and the viewer does not change. Use it before scene_beat whenever a beat adds or moves several things, and fix what it shows first. With "replace": "b6" it checks the beat in place of b6, and every beat after it against it. Components it sends stay pending: the next check may send only edits to them, and the scene_beat that commits may leave them out to commit them as checked ("Gear": null drops one). "sweep": {"st": [3.5, 3.56, 3.8]} draws the end at each value of a param instead, as one contact sheet, to look at a mechanism in several positions; several params give every combination, up to 24 pictures.';

export const REMOVE_PRIMER =
  'Take back the latest beat, as if it had never been committed: the scene returns to where the beat before it ended, the viewer drops it, and the next beat committed takes its id. Name it, such as "b7"; only the latest can be removed, since every beat builds on the ones before it. To fix an earlier beat, replace it instead: scene_beat with "replace": "b4" and the whole beat.';

export const LIBRARY_PRIMER =
  "List the components this session can use, standard and its own, with their props. Give a name to read that component's TypeScript source.";

export const RESET_PRIMER =
  'Start the VizMode session over: an empty scene and no components of its own, and the record of what the user did in the viewer is gone. Only when the user asks for a fresh start; to fix a beat, replace it (scene_beat with "replace").';
