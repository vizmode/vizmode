/**
 * The primer: what VizMode teaches Claude. The manual, which scene_guide
 * returns with no topic, is most of the product's surface, so it is
 * written to be read once and used without looking anything else up.
 * The tool descriptions are short and send Claude to it: a client may
 * show a model only the tools it searched for, and may cut a long
 * description or drop the server's instructions, but a tool's result
 * arrives whole.
 */

import { isBodyPlan } from "@vizmode/scene/fold";
import type { Component, Library } from "@vizmode/scene/fold";
import { CATEGORY_IDS } from "./categories.ts";
import { EXPRESSION_ONLY, sharedFunctions } from "./functions.ts";
import { GUIDE_PAGES, guideIndex, guidePageFor } from "./guides.ts";
import { keyProps } from "./key-props.ts";
import { STORY_TITLE_LIMIT } from "./naming.ts";
import { signature } from "./signature.ts";

const MANUAL = String.raw`VizMode: explain with a live, narrated, animated scene instead of text. Each beat is a chapter of narration with the changes it shows. The scene persists across turns; build on it.

DRAW THE THING
A scene is a drawing of what the explanation is about: the thing itself, its parts, and what they do, moving as the narration says it. Labels, charts, equations and tables support that drawing; they never stand in for it. A story told in text, formulas, boxes and plots alone has missed what VizMode is for, however correct each piece.
- If no standard component draws what you are explaining, write your own, in TypeScript, in the beat's "library" (guide: components), made of shapes, curves and gradients, each part keyed so the script can label, focus, move and animate it, all driven by params. Few things have a standard component, so most explainers need one or more. Animals, plants and the body's organs do: look for one, or for how a thing works, with scene_library {"assets": "octopus"} before drawing your own.
- Before the first beat, decide what the viewer should see: how the thing looks, which parts matter, what moves or changes, and what is inside. Open on that drawing, and let each later beat change it.
- Then bring in what supports the drawing, tied to it: labels on its parts, a formula whose terms light as their parts move, a plot whose point follows the param that drives the drawing.
- Each guide teaches one kind of visual (GUIDES below): its full props, the patterns that work and the pitfalls. Before a kind's first use in a conversation, read its guide (scene_guide).
Colors: ink white gray blue teal green yellow gold orange red pink purple, each also -light and -dark, or "#rrggbb". The background is dark gray (#191919, Claude's own).

WORKFLOW
- While a scene is open, start each turn with scene_get: it returns the whole scene and what the user did in the viewer; a change's readout, after the first beat, lists only what changed.
- If a scene_show tool is available, call it once in each reply that commits beats, before the first scene_beat: it opens the view in the conversation where all this reply's beats play, in order. On a first reply it comes before any beat, and its answer's "session:" line names the story. Where tools take a "session", pass it on every call after, scene_show's too: with it scene_show continues that story, without it it can start a new one.
- One subject, one story. When the user moves to a new subject, start a story with scene_new, which keeps this one as it is (scene_open reopens it). A follow-up on the same subject, even a big turn, continues this story, in a new scene if the picture changes. When the user pastes a link to a VizMode story to build on, scene_new with "from": the link makes a copy of it, theirs to change or add to.
- A series is the user's own stories in an order, like a course's lessons. Put a story in one ("story": {"series": "a title"} on its first beat, which makes the series if the title is new) only when the stories are plainly parts of one sequence: the user asked for lessons, chapters or parts, or asks for the next story on the same subject. Never because two stories share a topic. When you start one, say so in a sentence ("I've put these in a private series, 'Claude Code internals'; rename or remove it anytime"). A series starts private; never share, publish or reorder one unasked: {{SERIES_REACH}} For the next story of a series, scene_new with "library" carries the components it reuses. scene_series lists the user's series and each one's stories, to find one from another conversation; scene_series_change arranges one as the user asks.
- Each scene_beat commits one change (EDITING); a reply may send several, one after another. A beat that adds or moves several things goes first as a draft: with "draft": true it returns the same errors and warnings plus a picture of its end, commits and shows the user nothing, and is kept as the draft its answer names, "d3f9a2b". {"draft": "d3f9a2b", "edits": […]} revises it in place and draws it again; "params", "story" and "library" beside the id join its own, held until it commits. scene_get "beat": "d3f9a2b" reads it. {"commit": "d3f9a2b"} commits exactly that draft; "edits" beside it change it first, so never resend ones it holds. {"discard": "d3f9a2b"} drops it. Calls of one batch may run in any order; a commit names its draft, so nothing takes its place, and a draft the story changed under since (a beat committed, replaced or removed) is checked again at its commit, and refused, with reasons, if it no longer holds.
- Treat warnings as defects: a line through someone's text, a node crowding the edge, text too small. Each costs the viewer.
- If a beat is rejected, fix exactly what the errors name and resubmit. After three failed tries, stop and say in one sentence what the beat meant to show.
- Name each beat with a short slug, as nodes are: {"id": "fetch", "script": […]}; without one it is the next "bN". EDITING below changes beats by name.
- scene_frame shows any state, of a beat or a draft by its id: after a step, at a word, or a sheet at several words ("at": ["opens", "cut"]) or param values ("sweep"); "parts" lists a node's keyed parts. scene_film shows a beat's or draft's motion over time; with "story": true, every beat's end and lines, for review. To judge small text, give "large": true, or enlarge a "region": [x0, y0, x1, y1].
- An empty scene in a conversation that already used VizMode means the server restarted: reopen the session with scene_open, never rebuild it.
{{FEEDBACK}}
- The scene and its narration are the answer. After a beat, write at most one short sentence in chat, or nothing. Never recap what the scene showed, report the checks you ran, say where to find the viewer (unless a readout gives you a link for the user), or list what you could do next.
- A readout's voice line saying paused means the user's voice minutes ran out: new lines show captions, and the player says so too. Tell the user once in the conversation, in one plain sentence beside your answer: what happened, when minutes refill, and where to get more. No apology, no repeat in later replies; keep building the story.

EDITING
scene_beat takes one operation, or several in {"beats": [...]}, committed whole or not at all, every beat after the earliest change checked again. Ids mean the story as it stood before the call.
  {…beat}   ← at the end
  {"before": "chip", …beat}   ← inserted
  {"replace": "fetch", …beat}   ← in its place, keeping its id; or "edits" for a script
  {"remove": "adc"}
  {"move": "stack", "before": "fetch"}   ← without "before", to the end
  {"story": {…}}   ← the story's fields alone, as its poster or title; no beat re-commits
  {"undo": true}   ← alone: takes back the latest change, then the one before
"edits": [{"old": "\"gap\": 0.4", "new": "\"gap\": 0.8"}] change the beat's JSON as committed (scene_get "beat"): each "old" exact and once ("all": true every place, "step": 3 in step 3 alone); {"step": 3, "remove": true} takes step 3 out. Spacing and key order are ignored. Never append a beat that redoes a wrong one.
Changes valid only together go in one set: an opening that brings a node a later beat adds takes the add out of that beat in the same call; to take one item out of a long add, replace the step whole. A refusal names each operation (beats[1]) and proposes the fix. A structural change's answer quotes each join, the last line before and the first after: read them as the listener hears them, and fix an opening that assumes nothing came before, or a line naming what is gone. Send a structural change alone.
A replacement keeps its components and scene unless it sends them ("scene": null drops it); {"replace": "fetch"} alone brings it and later beats to the current ones. A component has one current source, the latest beat's, and "library" edits go to it; a change holds from its beat on, or with "reach": "story" in every beat using the component, as if each were replaced. A component may be used before its first use, as it first came, with a note.

BEAT
{"params"?: {name: {"value", "min"?, "max"?, "step"?, "label"?, "clock"?: true (guide: motion), "relax"?: {"to", "rate"} (guide: interaction), "scrub"?: true (guide: interaction)}, {"$": "expression"} derived from others, or null to remove it as the beat ends},
 "library"?: {"ComponentName": "TypeScript source" | {"edits": [{"old", "new"}]}},   ← edits change a committed component in place; a camelCase name, "palette", is a shared module
 "data"?: {"coasts": JSON},   ← kept with the story; components import "data:coasts"; send once (guide: components)
 "scene"?: {"name", "title"?, "transition"?: "fade"|"slide"|"zoom"|"cut"|{"zoom": "node", "out"?: true}, "carry"?: [ids]},   ← opens a new scene with only the carried nodes, which may return from an earlier scene, params and all; "title" heads it and carries on to later scenes (null drops it), as a Text node "title" that a set restyles or rewords ({"set": "title", "props": {"text": "…"}}); {"zoom": "node"} dives into a box to the diagram inside it (guide: motion)
 "story"?: {"title": "a short name for the whole explainer, up to {{TITLE_LIMIT}} characters", "description": "a sentence on what it explains", "category": "the shelf it belongs on", "poster"?: {"beat": "fetch", "at": "word"}, "pronounce"?: {"Vercingetorix": "ver-sin-jet-or-ix", "π": "pi", "SQL": "sequel"}, "sources"?: {"festinger": {"title", "by"?, "year"?, "url"?}}, "sourcesCard"?: true, "audience"?: "child"|"general"|"expert", "series"?: "a series' title" | {"title", "description"} | null},   ← name the story on its first beat; it titles its page. Give every story a category then too, one of {{CATEGORIES}}, shared or not: its shelf if the user publishes it. A category the user chose stays. The poster is the moment that shows the story best (no "beat": this one; no "at": its end); until one is chosen, it is the latest beat's end. "pronounce" tells the voice how to say a name, symbol, acronym or formula it would guess at, for the whole story, while captions keep the words as written; the voice reads it as written, and capitals as letters; null drops one. An entry matches its word in any case, so "scoliosis" covers "Scoliosis": give a word once (an acronym in capitals matches only as written). To say one occurrence otherwise, mark it in the line, IPA preferred: <say ipa="ɑːn">an</say>, or as="ahn" to respell it; the caption shows "an", and "at" counts its words. Keep "pronounce" for a name said the same everywhere. Respell in lower case, never as a real word ("red" is said "reed"); where the sense of a sentence overrides any pronunciation ("We live here"), rephrase. Write code in a line as code, never spelled out: --model, /fast, scene_beat and src/tools.ts are captioned so and read aloud ("dash dash model"), and "pronounce" overrides a reading. A draft shows each line it changes as it will be said. "sources" are what lines and nodes cite, and a beat's add to the story's rather than replace them; "sourcesCard" ends the story on a card of them (guide: sources). "audience" is who the story is told to: "child" slows the narration and rests longer between lines, warns of text under 0.3 and of lines over 16 words, and enlarges captions. "series" puts the story at the end of a series, or with null takes it out (WORKFLOW)
 "script": [steps, in the order they happen],
 "id"?: "fetch"}   ← its name for good (WORKFLOW)
A new scene drops params nothing in it reads; declare one again to use it. To let the user move a param, bind a Slider (numbers; needs min and max) or Toggle (true/false) node to it: {"use": "Slider", "props": {"param": "lr"}}; a Button sets off a moment (guide: interaction). A control is part of the picture: place it beside what it changes, bring it in on the line that invites the user to try it, with "rest": true there, and remove it once it stops mattering; the story waits while it is held.
Steps:
  {"say": "one or two sentences, spoken aloud", "cite"?: "festinger", "confidence"?: "verified"|"reported"|"contested"}   ← where a claim comes from and how sure it is, marked on screen, never spoken; in a story built on research, mark every claim (guide: sources)
  {"add": node | [nodes]}
  {"set": id | [ids], "props"?: {…merged; null deletes}, "place"?, "via"?, "use"?, "opacity"?, "z"?, "rotate"?, "fixed"?, "backdrop"?, "drag"?: {…} | null, "orbit"?: {…} | null, "click"?: {…} | null, "within"?: id | null, "space"?: name | null, "versions"?: […] | null}   ← a new "place" moves it, "via" says how (guide: motion); "props": {"labels": {"ears": {"show": 1}}} merges into one keyed item
  {"remove": id | [ids]}   ← "toilet.brush" removes only that keyed part; {"add": "toilet.brush"} brings it back (guide: motion)
  {"animate": "param", "to": value}   ← everything that reads the param moves with it; "to": [3, 4, 5] goes through several, "times": 3 goes there and back, "t.rate" slows a clock (guide: motion). {"animate": {"a": 1, "b": 0.5}} moves several; "ease": "snap" sets them at once on the "at" word
  {"camera": {"focus"?: id | [ids], "zoom"?, "center"?: [x, y], "pad"?}}
  {"focus": id | [ids] | null}   ← dims all else until the focus changes, but a "fixed": true node such as the title; null shows all
  {"pulse": id | [ids]}   ← the node swells and settles: "this one", without changing it
  Focus and pulse also take a part of a node, "nucleus.nucleolus" (guide: diagrams).
  {"flow": [connector or arrow ids], "color"?, "shape"?, "label"?}   ← a packet travels them in order: a request walking the diagram; give it "over" to set its pace. "label": "A9" carries a value instead
  {"play": {"notes": ["C4", "G4"], "wave"?, "pulse"?}}   ← sounds the notes together; with a word per note, or "stagger", one after another (guide: sound)
  {"shake": id | [ids] | true}   {"flash": id | [ids] | true, "color"?}   ← a jolt, or a flash, of nodes or with true the whole picture (guide: motion)
Timing has no seconds. A change happens during the most recent say before it, starting with that line; those before the first say, at the start.
  "at": a word of the line ("gap", "gap#2" for its second occurrence, "l3:gap" for another line), "start", "end", or "after" (when the previous change ends)
  "over": "line" (run to the line's end; begun on its last words, on past it, long enough to see) or a word (end with that word; "l3:gap" for another line). animate runs over its line unless told otherwise.
  Reserved: "start", "end" and "after" alone mean the above, not the word; a spoken one takes its count, "end#1" ("l3:end#1").
  "style" for add and remove: "fade"|"draw"|"grow"|"write"|"roll"|"none"; on a set, "roll" rolls a label's changed characters up into place and "fade" crossfades them where they stand. "ease": "smooth"|"linear"|"in"|"out"|"snap".
  A list of nodes may come one by one: "stagger": true spreads them evenly, or "at": ["dread", "body", "home"] gives each its own word, in order; a layout in the list takes no word (guide: motion).
  A step names only nodes added by then: focus, pulse, set or remove a node after the step adding it.

NODES
{"id": "ball", "use": "Dot", "props": {…}, "place"?: relation | [relations], "fixed"?: true, "z"?: n, "opacity"?: n, "rotate"?: degrees, "drag"?: {"param": "a", "anchor"?: "center"}, "click"?: {"param": "a", "add": 0.1}}
"rotate" tilts the node counterclockwise about its center, or the point "origin" or "on" sets, anchors and all; set it to swing it round, or compute it from a param: {"$": "s * 360"}.
"drag" lets the user drag the node to set a param, and "click" lets them click it to change one (guide: interaction), or, with {"play": true} on a Keyboard, PitchClock or Staff, play it (guide: sound). "link": "https://…" opens a page when the node is clicked; "cite" and "confidence" mark where its claim comes from (guide: sources).
"backdrop": true marks background texture, soil specks or stars, that text may lie over and may run off the frame (guide: diagrams).
"versions": [{"name": "low", "label": "low heat", "params": {"heat": 0.2}}, {"name": "high", …}] draws the node side by side under each version's params: a counterfactual in one node (guide: interaction).
The frame is 16 wide and 9 tall, origin at the center, y up. Text size 0.42 is body text, 0.6 a title, never below 0.2 on screen (the check warns).
Text draws most scripts, some ancient; right-to-left text takes "align": "right", and the check names any script it lacks.
Lay out sets of nodes with a Row, Column or Grid, frame them with a Group, show loops, two-by-twos, steps and layers with Cycle, Quadrant, Staircase and Bands, and nodes joined by edges with a Graph and messages with a Sequence (guide: diagrams). Teach in stages with a Checklist, Scale, Timeline, Timer or Dial, each moved on by setting one number (guide: stages). Place everything else with relations, not coordinates:
  {"at": "top"|"bottom"|"left"|"right"|"center"|"centerX"|"centerY"|"topLeft"|"topRight"|"bottomLeft"|"bottomRight", "margin"?: 0.5, "offset"?: [dx, dy]}   ← against the frame; offset nudges it from there. An edge ("right") fixes only its own axis when another relation sets the other, and so does a center line: "centerX" centers it across and fixes only x, "centerY" only y; "center" and the corners fix both
  {"beside": id, "side"?: "right"|"left"|"above"|"below", "gap"?: 0.4, "align"?: "center"|"start"|"end", "with"?: id}   ← "with" lines it up along that side with another node or a part, "pan.body", instead
  {"align": "left"|"right"|"top"|"bottom"|"centerX"|"centerY", "with": id, "offset"?: n}
  {"inside": id, "at"?: point, "pad"?: 0.3, "offset"?: [dx, dy]}
  Any id above may name a part of a node: a Math node's keyed term, "eq.lr", or an anchor or keyed element of any drawing, "nucleus.pore". A key names every element keyed so; where groups repeat keys, a path of keys names one: "win.counter.r10".
  {"width": n} | {"height": n} | {"scale": n} | {"sameScale": id} | {"fit": true} | {"fill": true}   ← fit shrinks it, never grows it, to the room the frame has, clear of the captions; fill does too, and spaces a Row's or Column's items out to fill that room
  {"center": [x, y]}   ← only when nothing else fits
  {"origin": [x, y] | id | "id.part" | {"$": "…"}, "offset"?: [dx, dy]}   ← puts the component's own 0,0 there, for a drawing made around a point or a label that follows one (guide: diagrams)
  {"along": "id.path", "param": "s", "orient"?: true}   ← rides a path another node draws, s from 0 to 1, staying on it as that node moves (guide: motion)
  {"on": id | "id.anchor", "offset"?: [dx, dy]}   ← sits it on another, following it: a figure's seat on a body's saddle (a rider, guide: figures), or its bottom on the other's top
One relation per axis. A node with no relation stays where its component draws it: for most, centered on 0,0.

EXPRESSIONS
{"$": "…"} computes a value. It is accepted by: any prop, at any depth (a point, a color, one entry of a list, or a whole list or object), except names of nodes; a node's "opacity" (0 to 1; a comparison gives 1 or 0) and "rotate"; a relation's numbers and points (origin, center, offset, gap, margin, pad, width, height, scale), so a label can follow a point; and a derived param, {"params": {"g": {"$": "max(0, day * (temp - 50))"}}}, which every expression then reads by name and nothing sets (guide: interaction). Nothing else takes one: ids (of a node, in a step, in a relation, or in a prop such as a label's "to" or a Row's items, and so the lists that hold them), "use", "z" and step keys are written out. To show a label only sometimes, compute its "show".
It reads params by name ("lr * 10") and points of other nodes ("@bowl.top", "@eq.lr.bottom + [0, -0.1]"), with [x, y] vector maths and these functions, the same as a component's own (guide: components): {{SHARED}}; and in expressions alone {{EXPRESSION_ONLY}}.
Operators: + - * / ^ (a power) and % (never negative: "-1 % 3" is 2); comparisons < <= > >= == !=, true or false alone and 1 or 0 in arithmetic ("(x > 1) * (y < 2)"), which flips a value at a moment: "ph > 0.5" is 0, then 1; && || ! (each && and || gives one of its sides: "n > 0 && n"); a ? b : c; "text " + value. Strings take 'single' or "double" quotes, and a backslash keeps the next character as written ('it\'s'), so a line break inside one is a real one, written "\n" in the JSON around it. Lists and objects: "print ? [{lines: 5, style: 'squiggle'}] : []", and .x, .y, [i] or .name read from them.
Every node has the points center top bottom left right topLeft topRight bottomLeft bottomRight, the numbers width and height, its component's anchors, and for Math each \cssId term (@eq.lr is its center, @eq.lr.top its top). Append .x or .y for one coordinate. @mem[pc] is item pc of a layout, from 0, and @code.line(pt) line pt of a Code node; between two whole numbers they read between the two. edge(@cell, point) is where a node's outline meets the line from its middle toward the point, edge(@cell, 30) its outline 30° counterclockwise from its right, in any prop or place taking a point. A node may not read itself.
TeX inside JSON doubles every backslash: "\\frac{a}{b}", "\\cssId{lr}{\\eta}".

COMPONENTS
{{SIGNATURES}}
More, under the guide page that teaches each, with the props a first use needs ("=" a default, "?" optional). Not all: before a component's first use, scene_guide {"search": "Callouts"} gives every prop and its guide.
{{INDEX}}

GUIDES (scene_guide with the topic; a guide in parts answers with its contents, and "diagrams/sequence" reads one part, as the component list above heads them)
{{GUIDES}}

STYLE
Show code as a Code node, never redrawn as boxes. Join boxes with Connector, not Arrows between anchors. One idea per beat, in three to six lines. For a child: one idea a line, everyday words, a few large things on screen, each named as it appears; the readout repeats the audience's advice. Keep the bottom 1.1 of the frame clear: the captions cover it. Say what the picture shows as it appears: tie each change to the word that names it. Prefer motion and labels to sentences on screen. Move and reuse what is there instead of clearing the scene; open a new scene only for a new subject.

EXAMPLE
A first beat: the thing drawn, its parts named as they appear, what it does, and the formula beside it.
{"story": {"title": "A short name for the explainer", "description": "A sentence on what it explains.", "category": "how-things-work"},
 "params": {"s": {"value": 0, "min": 0, "max": 1, "label": "travel"}},
 "library": {"Thing": "import { component, z, rect, circle, line } from 'vizmode';\nexport default component({\n  describe: 'The thing explained: its body, a track inside, and the part that rides it as s goes 0 to 1.',\n  props: z.object({ s: z.number().default(0) }),\n  render: (p) => [\n    rect(5, 2.4, { key: 'body', radius: 0.3, fill: '#22313f', color: 'blue' }),\n    line([-2, 0], [2, 0], { key: 'track', color: 'gray', width: 0.08 }),\n    circle(0.35, { key: 'part', at: [-2 + 4 * p.s, 0], fill: 'gold', stroke: null }),\n  ],\n  bounds: () => [-2.5, -1.2, 2.5, 1.2],\n});"},
 "script": [
  {"say": "Open on the thing itself, drawn."},
  {"add": {"id": "thing", "use": "Thing", "props": {"s": {"$": "s"}}, "place": {"at": "left", "margin": 1}}, "at": "thing", "style": "draw"},
  {"say": "Name its parts as each one is shown: the body, the track, the part."},
  {"add": {"id": "names", "use": "Callouts", "props": {"around": "thing", "labels": [{"to": "thing.body", "text": "body", "side": "below"}, {"to": "thing.track", "text": "track"}, {"to": "thing.part", "text": "part"}]}}, "at": ["body", "track", "part"]},
  {"say": "Then show what it does: the part moves along the track."},
  {"animate": "s", "to": 1, "at": "moves"},
  {"say": "And bring in the formula beside it, its terms on the parts they describe."},
  {"add": {"id": "rule", "use": "Math", "props": {"tex": "x = \\cssId{s}{s}\\,L"}, "place": {"beside": "thing", "gap": 1.2}}, "at": "formula"},
  {"pulse": ["rule.s", "thing.part"], "at": "terms"}
 ]}`;

/**
 * The manual's one entry for every animal, plant, cell and virus, in place of a line for each
 * body plan and a heading for each of their pages. A plan is never
 * chosen from the manual: the species is, by scene_library, whose
 * answer names its component and its guide page. So a new plan adds
 * nothing here, and what each draws is in the figures guide's contents
 * and scene_library's search (guide-pages.test.ts holds them to it).
 */
const ANIMALS = String.raw`drawn by name (scene_guide {"topic": "figures"} lists their pages):
  Any animal, plant, fungus, cell or virus by its name, posed, moving and labeled, and how a part of the body, a sense, an illness, a medicine, the earth or life's history works. scene_library {"assets": "horse"} finds one by name, kind ("big cats") or subject ("how taste works"), and says which component draws it, its guide page and its parts: {"use": "Quadruped", "props": {"asset": "horse", "mood": "alert"}}. A prop beside "asset" changes only what it names; "mood", "pose" and counts of steps, strokes or beats, those its page lists, bring it to life. An animal it lacks is built from parts on the nearest component.`;

/**
 * scene_library's one line for every component that draws a thing by
 * its name, in place of a line for each, as the manual has one entry
 * for them (ANIMALS). The list is read to compose: what to build a
 * scene from. A drawing ready by name is found by its subject instead,
 * by "assets", whose answer names its component and its guide page;
 * and it is answered by its name, by "names", as every component is.
 * So a new drawing adds nothing to the list.
 */
export const DRAWN_BY_NAME =
  'drawn by name  Any animal, plant, fungus, cell or virus, and how a part of the body, a sense, an illness, a medicine, the earth or life\'s history works, each drawn by a component of its kind: scene_library {"assets": "octopus"} or {"assets": "how taste works"} finds one, with that component, its guide page and its parts; scene_guide {"topic": "figures"} lists the pages and what each holds.';

/**
 * scene_library's list of the standard components, one a line: the
 * first sentence of what each draws and the guide page that covers it,
 * and one line for all that draw a thing by its name.
 */
export function standardList(
  library: Iterable<readonly [string, Component]>,
  own: (name: string) => boolean = () => false,
): string[] {
  const first = (c: Component) =>
    (c.describe ?? "").split(/(?<=\.)\s/)[0] ?? "";
  const lines: string[] = [];
  let drawn = false;
  for (const [n, c] of library) {
    if (c.aliasOf !== undefined || own(n)) {
      continue;
    }
    if (isBodyPlan(n)) {
      drawn = true;
      continue;
    }
    const page = guidePageFor(n);
    lines.push(
      `standard  ${n}: ${first(c)}${page === undefined ? "" : ` (${page})`}`,
    );
  }
  return drawn ? [...lines, DRAWN_BY_NAME] : lines;
}

/** Components every scene uses: their full props are always at hand. */
export const CORE = ["Text", "Box", "Dot", "Line", "Arrow"];

/**
 * Where a host's scene_feedback reports go: kept on the user's computer,
 * reaching no one unless they share one, or sent to VizMode's
 * developers, as the hosted service's are. A report that leaves the
 * user's computer is made only when they ask for one: the directory's
 * policy (notebooks/hosting.md, 2026-12-10).
 */
export type FeedbackReach = "computer" | "developers";

/** The manual's line on scene_feedback, as a host's reports go. */
export function feedbackLine(reach: FeedbackReach): string {
  return reach === "developers"
    ? "- When the user asks to report something about VizMode, scene_feedback sends it to VizMode's developers, briefly and specifically."
    : "- If VizMode cannot express what you need, or behaves wrongly, say so with scene_feedback, briefly and specifically.";
}

/** scene_feedback's description, as a host's reports go. */
export function feedbackPrimer(reach: FeedbackReach): string {
  const what =
    "something the format could not express, an error that did not say how to fix it, a picture that came out wrong, or a capability that was needed. A specific report is the useful one.";
  return reach === "developers"
    ? `Sends VizMode's developers a report of something about VizMode: ${what} It is for when the user asks to report something about VizMode.`
    : `Records a report for VizMode's developers of what got in the way: ${what} It stays on the user's computer and reaches the developers only if the user shares it. It is for when the user asks to report on VizMode, or when something in VizMode blocks the work.`;
}

/**
 * What the manual says after "never share, publish or reorder one
 * unasked": where scene_share shares by link (`links`), the model may
 * when the user asks, and only publishing stays the user's; elsewhere
 * both are the user's.
 */
export function seriesReach(links: boolean): string {
  return links
    ? "publishing is the user's, on VizMode's site."
    : "sharing and publishing are the user's, where they share stories.";
}

/**
 * scene_share's description, on a host that shares by link (the hosted
 * service). Sharing changes who can see the user's work, so it is the
 * user's call: the model shares when they ask, in the conversation or
 * in a workflow they set up, and the client may ask before each call
 * (notebooks/hosting.md, 2026-12-14).
 */
export const SHARE_PRIMER =
  "Shares the story by link, stops sharing it, or reads how it is shared. Share only when the user has asked for it, in this conversation or in a workflow they set up, never on your own initiative. Anyone with the link can watch the story as it stands, with each beat added later, and copy it; a work account's link reaches people outside the user's organization too. The answer gives the link, whether the story is shared or in the gallery, and, while it is shared, the embed code: an iframe that plays the story in a web page. \"series\" shares or reads one of the user's series instead: its link shows the stories in it that are shared, and it has no embed code. Publishing to the gallery is the user's, on VizMode's site.";

/** What scene_share's "shared" says. */
export const SHARE_SHARED_PRIMER =
  "true shares it by link; false stops sharing, and its link and every embed stop working. Leave it out to read only.";

/** What scene_share's "series" says. */
export const SHARE_SERIES_PRIMER =
  "One of the user's series, by its title or id, to share or read instead of the story.";

/**
 * The manual, scene_guide's answer with no topic: the core, the common
 * components' full props, one line for every other component with its
 * key props (key-props.ts) under the guide page that teaches it, one
 * entry for all the body plans (ANIMALS), and the guides' index. Its
 * line on scene_feedback says where the host's reports go, and its line
 * on series who shares them: with `links`, a host whose scene_share
 * shares by link, the model may when the user asks.
 */
export function manual(
  library: Library,
  reach: FeedbackReach = "computer",
  links = false,
): string {
  const sigs = CORE.filter((n) => library.has(n))
    .map((n) => `  ${signature(n, library.get(n)!)}`)
    .join("\n");
  // Every other component, under the page of the guide that teaches
  // it, in the guides' order: its key props, read from its schema, and
  // the first sentence of what it is.
  const byPage = new Map<string, string[]>(
    [...GUIDE_PAGES, ""].map((p) => [p, []]),
  );
  let animals: string | undefined;
  for (const [n, c] of library) {
    if (CORE.includes(n) || c.aliasOf !== undefined) {
      continue;
    }
    const page = guidePageFor(n) ?? "";
    if (isBodyPlan(n)) {
      // All of them in one entry, where the first's page comes.
      animals ??= page;
      continue;
    }
    const first = (c.describe ?? "").split(/(?<=\.)\s/)[0] ?? "";
    const props = keyProps(n, c);
    byPage
      .get(page)!
      .push(`  ${n}${props === undefined ? "" : `(${props})`}: ${first}`);
  }
  const index = [...byPage]
    .filter(([page, lines]) => lines.length > 0 || page === animals)
    .map(([page, lines]) =>
      page === animals
        ? ANIMALS
        : [page === "" ? "no guide:" : `${page}:`, ...lines].join("\n"),
    )
    .join("\n");
  return MANUAL.replace("{{SIGNATURES}}", sigs)
    .replace("{{INDEX}}", index)
    .replace("{{GUIDES}}", guideIndex())
    .replace("{{CATEGORIES}}", CATEGORY_IDS.map((c) => `"${c}"`).join(", "))
    .replace("{{TITLE_LIMIT}}", String(STORY_TITLE_LIMIT))
    .replace("{{SHARED}}", sharedFunctions())
    .replace("{{EXPRESSION_ONLY}}", EXPRESSION_ONLY)
    .replace("{{FEEDBACK}}", feedbackLine(reach))
    .replace("{{SERIES_REACH}}", seriesReach(links));
}

/**
 * The scene_beat description: what a scene is for, and where to read how
 * to write one. Short enough that every client shows all of it. Like
 * every description, it says what the tool does and when it helps, and
 * never orders a call: the directory's review refuses a description
 * that does (notebooks/hosting.md, 2026-12-10).
 */
export const BEAT_PRIMER =
  'Commits one beat of the scene: a chapter of spoken narration and the changes to the picture it shows. The scene persists across turns. A scene draws the thing itself, its parts and what they do; labels, charts and equations support the drawing and never stand in for it. What no standard component draws, a component of the beat\'s own draws, in TypeScript in its "library" (scene_guide topic "components"). The beat format, the components and how to draw are in the manual, scene_guide with no topic, and each kind of visual has its own guide. It also edits the story by beat name: "before" inserts, "replace", {"remove"}, {"move", "before"}, several at once in "beats", committed as one; {"undo": true} takes the latest change back (manual: EDITING). With "draft": true it keeps the change as a draft the user does not see, checked and drawn; {"commit": "<id>"} commits it.';

/**
 * BEAT_PRIMER where the host voices nothing (`ToolOptions.unvoiced`):
 * its narration is shown as captions, never spoken.
 */
export const BEAT_PRIMER_UNVOICED =
  'Commits one beat of the scene: a chapter of narration, shown as captions, and the changes to the picture it shows. The scene persists across turns. A scene draws the thing itself, its parts and what they do; labels, charts and equations support the drawing and never stand in for it. What no standard component draws, a component of the beat\'s own draws, in TypeScript in its "library" (scene_guide topic "components"). The beat format, the components and how to draw are in the manual, scene_guide with no topic, and each kind of visual has its own guide. It also edits the story by beat name: "before" inserts, "replace", {"remove"}, {"move", "before"}, several at once in "beats", committed as one; {"undo": true} takes the latest change back (manual: EDITING). With "draft": true it keeps the change as a draft the user does not see, checked and drawn; {"commit": "<id>"} commits it.';

/**
 * The scene_guide description: what a first beat is written from. A
 * client that shows a model only tool names until it searches shows it
 * this when it searches for VizMode's tools, so it opens with what the
 * tool gives and when it is needed.
 */
export const GUIDE_PRIMER =
  'Returns the manual and its guides, how to write a VizMode scene: what a first beat in a conversation is written from. scene_guide with no topic returns the manual, which says how to draw what is being explained as a live, narrated, animated scene, and gives the beat format, every component and the guides. A topic returns one guide, for a kind of visual not used yet in the conversation: "components" to draw, as a component of your own, what no standard component draws; the others for motion, 3D, layouts, plots and formulas, figures, effects, sound and more, each with the full props, the patterns that work, worked examples and the pitfalls. "search" returns the sections of the manual and the guides that best answer a few words, and a component\'s every prop by its name.';

/** GUIDE_PRIMER where the host voices nothing. */
export const GUIDE_PRIMER_UNVOICED =
  'Returns the manual and its guides, how to write a VizMode scene: what a first beat in a conversation is written from. scene_guide with no topic returns the manual, which says how to draw what is being explained as a live, animated scene with captions, and gives the beat format, every component and the guides. A topic returns one guide, for a kind of visual not used yet in the conversation: "components" to draw, as a component of your own, what no standard component draws; the others for motion, 3D, layouts, plots and formulas, figures, effects, sound and more, each with the full props, the patterns that work, worked examples and the pitfalls. "search" returns the sections of the manual and the guides that best answer a few words, and a component\'s every prop by its name.';

/** What scene_guide's topic says. */
export const TOPIC_PRIMER =
  'Leave it out for the manual, which lists the guides; or a guide\'s topic; or one part of a guide in parts, such as "diagrams/sequence". A drawing\'s page, as search names it ("figures/ear"), is taken too. Not with "search".';

/** What scene_guide's search says. */
export const SEARCH_PRIMER =
  'A few words for what you need, such as "labels on the parts of a drawing", or a component\'s name, "Dial": the sections of the manual and the guides that answer it best, whole, each headed with the page it is on; a name gives that component\'s every prop and the section that teaches it. Not with "topic".';

export const SHOW_PRIMER =
  "Shows the VizMode scene in this reply: opens one view in the conversation, which plays every beat committed in this reply, in order, as each commits. It is for a reply that will commit beats (new ones or replacements): one call, before the reply's first scene_beat, opens the view all of them play in, and a second call in the same reply would start another view, splitting them. A reply that commits no beats has no use for it. The view waits quietly until the first beat arrives, so it can open before the beat is planned. A view shows the story open when it was called, so scene_open or scene_new, when the reply needs one, comes before it. Where it takes a \"session\", with the story's it continues that story, and without one it can start a new story: the first reply's call starts one, and later replies pass its session.";

export const GET_PRIMER =
  "Reads the whole open scene: one line per node (component, props, placement, layout box in the 16×9 frame, and where it is drawn if apart), params, the session's components, any issues, and what the user did in the viewer since it was last read (dragged sliders, clicks, replays). A change's readout after the first beat lists only what it changed; this gives the rest. While a scene is open, it is how a turn learns what the user did there since the last one, which the reply may answer. With \"beat\", it returns that beat's JSON as committed instead, the text a replacement's \"edits\" change.";

export const FRAME_PRIMER =
  'Renders a PNG of a state: the end of the latest beat by default, or of a given beat, or of a draft by its id as it would commit now, or the state after a given step of it (steps count from 1, says included). Or give "at" instead of step: a word of the beat\'s narration, written as a step\'s "at" is ("spiral", "spiral#2", "l2:spiral", "start", "end"), to see the picture mid-motion as that word begins, where a change anchored to it is only starting; a list of words draws a sheet of the beat as each begins, then its end. "params" draws with other param values, as if the user had moved a slider or turned an orbit, and stores nothing: "params": {"yaw": 60}. "sweep" draws the same moment at several values as one contact sheet: "sweep": {"k": [3, 7, 12]}, every combination of several params, up to 24 pictures. A line beside it names the moment drawn, such as "b2 after step 5 of 9".';

export const FILM_PRIMER =
  'Films a committed beat: one PNG contact sheet of frames spread evenly over it (8 by default, "frames" for 2 to 24), each labeled with its time, line and the word being spoken, and with any notes sounding and each Tone\'s pitch. It shows motion that one frame cannot: a curve drawing on, a spiral turning, a packet crossing a diagram, things arriving on their words. "from" and "to" narrow it to a stretch between two words ("from": "chirp", "to": "l4:proton"), to look closely at a short change. "params" films with other param values, as scene_frame does: "params": {"yaw": 60}. "story": true draws the whole story instead, to review it: each beat\'s end in order, 12 to a sheet, with each beat\'s lines and version beside it; "from" and "to" then name beats, and "beat" a draft\'s id, to see the story as it would commit.';

/** FILM_PRIMER where the host voices nothing. */
export const FILM_PRIMER_UNVOICED =
  'Films a committed beat: one PNG contact sheet of frames spread evenly over it (8 by default, "frames" for 2 to 24), each labeled with its time, line and the word under way, and with any notes sounding and each Tone\'s pitch. It shows motion that one frame cannot: a curve drawing on, a spiral turning, a packet crossing a diagram, things arriving on their words. "from" and "to" narrow it to a stretch between two words ("from": "chirp", "to": "l4:proton"), to look closely at a short change. "params" films with other param values, as scene_frame does: "params": {"yaw": 60}. "story": true draws the whole story instead, to review it: each beat\'s end in order, 12 to a sheet, with each beat\'s lines and version beside it; "from" and "to" then name beats, and "beat" a draft\'s id, to see the story as it would commit.';

export const LIBRARY_PRIMER =
  'Lists the components this session can use, standard and its own, one a line with what each is and the guide that covers it. "assets" finds what is ready to draw, a few best first with their parts: an animal or plant by its name or kind, "octopus", and the figures an Anatomy draws by what they show, "left femur side view". "names" gives the full props of several at once, "name" of one, or the TypeScript source of one of your own, or part of it with "lines": [40, 90] or "find": "text"; "props": true gives the props alone. Readouts mark each of your components with a short hash of its source, to see when a copy you hold differs.';

/**
 * scene_new's description: a new story in the same conversation, empty
 * or copied from a shared one (#107, #102). One entry point for both,
 * since a fork is a new story that starts from somewhere.
 */
export const NEW_PRIMER =
  'Starts a new story in this conversation and keeps the current one as it is: scene_open reopens it by its session name. It is for when the user moves on to a new subject. A follow-up on the same subject, even a big turn, continues the current story instead, in a new scene if the picture changes. With "from", the new story begins as a copy of a shared or published one, from the link the user pasted: its beats, components, narration and sources, the user\'s own to change (scene_beat with "replace") or add to; the original never changes. Every readout after this names the new story\'s session.';

/** The scene_picture description. */
export const PICTURE_PRIMER =
  'Stores a picture in the story under a name, to show with an Image whose "src" is that name. It takes an image another tool returned, {"type": "image", "data": "<base64>", "mimeType": "image/png"}, as it is, or a data: URL: a PNG, JPEG, GIF or WebP, up to 8 MB. In code mode, another tool\'s image result passes straight in (its result.content[0]), so its data never enters the context. A picture with an https address needs no call: the address goes in "src". A name a committed beat shows keeps its picture, so a new picture takes another name.';

/**
 * PICTURE_PRIMER where the host fetches nothing from the web
 * (`ToolOptions.webPictures` false): a picture comes in as data alone.
 */
export const PICTURE_PRIMER_DATA = PICTURE_PRIMER.replace(
  'A picture with an https address needs no call: the address goes in "src".',
  'This server fetches no web addresses: a picture comes in only as its data, here or as a data: URL in "src".',
);

/** What scene_new's "from" says. */
export const FROM_PRIMER =
  "The link to a VizMode story the user pasted, its page (…/story/…) or an older shared (…/shared/…) or gallery (…/gallery/…) link, to start from a copy of it. Leave it out for an empty story.";

/**
 * What scene_new's "library" says (#170): components carried to the
 * next story of a sequence, so it need not write them again.
 */
export const CARRY_PRIMER =
  'Names of components and modules in the story this conversation is on to copy into the new one, with what they import, so a story that follows reuses them instead of writing them again. With "from", they join the copy\'s own.';

/**
 * What a beat's "story": {"series"} says (#173): how to join, make,
 * describe and leave a series, and when to, since the model may start
 * one unasked only for a plain sequence.
 */
export const SERIES_FIELD_PRIMER =
  'The series this story is part of, by its title or id: the story joins its end, and a title the user has no series by makes a new private one. {"title", "description"} describes the series too; null takes the story out. Only for plain sequences: lessons, chapters or parts the user asked for, or the next story on the same subject; never because two stories share a topic. A series started this way is news to the user, said in one sentence of the reply.';

/**
 * What a host's scene_export makes: "files", a page or a video written
 * on the user's computer; or "page", the page alone, as a download for
 * the signed-in user, where the user reaches the host only through a
 * browser and a video is made on the story's page on the site. Each
 * host's scene_export says exactly what it does, the directory's policy
 * (notebooks/hosting.md, 2026-12-10).
 */
export type ExportKind = "files" | "page";

/**
 * scene_export's description, as a host exports, and whether it voices
 * the story: one that voices nothing (`ToolOptions.unvoiced`) promises
 * the page no voice.
 */
export function exportPrimer(kind: ExportKind, unvoiced = false): string {
  if (kind === "page" && unvoiced) {
    return 'Makes the whole story as one standalone web page the user can keep and share: it plays with its captions, chapters and interactive controls, and needs no server, so it opens from disk or from any static host. The answer is a link the user downloads it from while signed in to VizMode. A video of the story is made on the story\'s own page on VizMode\'s site, where Share, then Video, makes and downloads the MP4. It is for when the user asks to export, save or download the story; scene_share shares it by link. The page takes its title from the story, which a beat names ("story": {"title", "description"}).';
  }
  return kind === "page"
    ? 'Makes the whole story as one standalone web page the user can keep and share: it plays with its voice, captions, chapters and interactive controls, and needs no server, so it opens from disk or from any static host. The answer is a link the user downloads it from while signed in to VizMode. A video of the story is made on the story\'s own page on VizMode\'s site, where Share, then Video, makes and downloads the MP4 with its voice, sound and captions. It is for when the user asks to export, save or download the story; scene_share shares it by link. The page takes its title from the story, which a beat names ("story": {"title", "description"}).'
    : 'Saves the whole story as a file the user can keep and share. "html" writes one standalone web page that plays it with its voice, captions, chapters and interactive controls, and needs no server: it opens from disk or from any static host. "video" writes an MP4 of every turn played in sequence, as the viewer plays it, narrated and captioned; it takes about a minute for a few minutes of story. It is for when the user asks to export, save, download or share the story. Both take their title from the story, which a beat names ("story": {"title", "description"}).';
}

/**
 * scene_series' description (#173): the user's series, to find one
 * from another conversation. It reads and changes nothing; changes are
 * scene_series_change's, so a client can tell reading from writing
 * (notebooks/hosting.md, 2026-12-10).
 */
export const SERIES_PRIMER =
  "Lists the user's series: their own stories in an order, as a course's lessons or a book's chapters. With nothing, lists their series. With \"series\", a title or id, lists its stories in order, each with the session name scene_open takes, as when the user asks for the next one in a series from another conversation. A story is in one series at most. It changes nothing; scene_series_change renames, describes and reorders a series, and adds or removes this story.";

/**
 * scene_series_change's description: arranging a series when asked. It
 * says what neither series tool does, so the model declines those
 * plainly, or, where scene_share shares by link (`links`), shares one
 * with that when asked.
 */
export function seriesChangePrimer(links: boolean): string {
  const others = links
    ? "scene_share shares one when the user asks; publishing and covers are the user's, on VizMode's site."
    : "only the user does those, where they share their stories, so if asked, say so.";
  return `Changes one of the user's series, their own stories in an order, as a course's lessons. With "series", a title or id: "title" and "description" rename and describe it, "order" reorders it. A story joins or leaves one with its own field, sent to scene_beat alone or with a beat: {"story": {"series": "a title"}} puts it at the end (making the series if none has the title), and {"story": {"series": null}} takes it out. A story is in one series at most. Change a series only as the user asks, and never reorder one unasked. Neither this tool nor scene_series shares or publishes a series, nor changes its cover: ${others} scene_series lists the series and their stories.`;
}

/** scene_series_change's description where nothing shares by link. */
export const SERIES_CHANGE_PRIMER = seriesChangePrimer(false);

/** What scene_new's "trust" says. */
export const TRUST_PRIMER =
  "true only once the user has said they trust the author of the story in \"from\". Where its components of its own, code its author's Claude wrote, would run on the user's computer, scene_new asks for this first and says why; elsewhere it is not needed.";
