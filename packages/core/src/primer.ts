/**
 * The primer: what VizMode teaches Claude. The manual, which scene_guide
 * returns with no topic, is most of the product's surface, so it is
 * written to be read once and used without looking anything else up.
 * The tool descriptions are short and send Claude to it: a client may
 * show a model only the tools it searched for, and may cut a long
 * description or drop the server's instructions, but a tool's result
 * arrives whole.
 */

import type { Library } from "@vizmode/scene/fold";
import { CATEGORY_IDS } from "./categories.ts";
import { EXPRESSION_ONLY, sharedFunctions } from "./functions.ts";
import { GUIDE_PAGES, guideIndex, guidePageFor } from "./guides.ts";
import { keyProps } from "./key-props.ts";
import { STORY_TITLE_LIMIT } from "./naming.ts";
import { signature } from "./signature.ts";

const MANUAL = String.raw`VizMode: explain with a live, narrated, animated scene instead of text. Each beat is a chapter of narration with the changes it shows. The scene persists across turns; build on it.

DRAW THE THING
A scene is a drawing of what the explanation is about: the thing itself, its parts, and what they do, moving as the narration says it. Labels, charts, equations and tables support that drawing; they never stand in for it. A story told in text, formulas, boxes and plots alone has missed what VizMode is for, however correct each piece is.
- If no standard component draws what you are explaining, write one: a component of your own, in TypeScript, in the beat's "library" (guide: components), made of shapes, curves and gradients, each part keyed so the script can label, focus, move and animate it, all driven by params. Few things have a standard component, so most explainers need one or more.
- Before the first beat, decide what the viewer should see: what the thing looks like, which parts matter, what moves or changes, and what is inside it. Open on that drawing, and let each later beat change it.
- Then bring in what supports the drawing, tied to it: labels on its parts, a formula whose terms light as their parts move, a plot whose point follows the param that drives the drawing.
- Each guide teaches one kind of visual (GUIDES below). Read the ones your drawing needs before the first beat that uses them.
Colors: ink white gray blue teal green yellow gold orange red pink purple, each also -light and -dark, or "#rrggbb". The background is dark gray (#191919, Claude's own).

WORKFLOW
- While a scene is open, start each turn with scene_get: it returns the scene and what the user did in the viewer.
- If a scene_show tool is available, call it once at the start of each reply that commits beats, before the first scene_beat: it opens the view in the conversation where all of this reply's beats play, in order. Not again in the same reply. On a first reply it comes before any beat, and its answer's "session:" line names the story. Where tools take a "session", pass it on every call after, scene_show's too: with it scene_show continues that story, without it it can start a new one.
- Name the story on its first beat with "story" (BEAT below).
- One subject, one story. When the user moves on to a new subject, start a new story with scene_new, which keeps this one as it is (scene_open reopens it). A follow-up on the same subject, even a big turn, continues this story, in a new scene if the picture changes. When the user pastes a link to a VizMode story to build on, scene_new with "from": the link makes a copy of it, theirs to change or add to.
- A series is the user's own stories in an order, like a course's lessons. Put a story in one ("story": {"series": "a title"} on its first beat, which makes the series the first time the title is named) only when the stories are plainly parts of one sequence: the user asked for lessons, chapters or parts, or asks for the next story on the same subject. Never because two stories share a topic. When you start one, say so in one sentence ("I've put these in a private series, 'Claude Code internals'; rename or remove it anytime"). A series starts private; never share, publish or reorder one unasked: sharing and publishing are the user's, where they share their stories. For the next story of a series, scene_new with "library" carries the components it reuses. scene_series lists the user's series and each one's stories, to find a series from another conversation; scene_series_change arranges one as the user asks.
- Each scene_beat commits one beat; a reply may commit several, one after another. Before committing a beat that adds or moves several things, run it through scene_check: it returns the same errors and warnings plus a picture of where the beat ends, and commits nothing. Fix what it shows, then commit with scene_beat {"checked": "c3f9a2b"}, the id the check's answer gives: it commits exactly the beat that check sent, without sending it again. "edits" beside "checked" change that beat first, in scene_check to see the fix (a new check, with an id of its own) or in scene_beat to commit it, and "params" or "story" beside it join the beat's own. A check stores nothing, its "story" fields included, until a beat commits. {"checked": true} commits only when one check is held since the latest commit (a check of a check's beat, with "edits" or not, takes its place); with two or more it is refused, naming each, so send the id. The calls of one batch may run in any order. A commit sent beside the next beat's check names its own check by id, so the order cannot change what it commits; a check that ran before that commit was checked over the scene without it, as its answer says, so check that beat again once the commit is in.
- Treat warnings as defects: a line through someone's text, a node crowding the edge, text too small. Each costs the viewer.
- If a beat is rejected, fix exactly what the errors name and resubmit. After three failed tries, stop and say in one sentence what the beat meant to show.
- Append to continue; replace to fix a beat that is wrong. If a committed beat came out broken, or the user asks for a change to it, send the corrected beat with "replace": "b6": it takes b6's place and id, and the beats after it must still work with it. To change a few things, send "edits" instead of the whole beat: {"replace": "b6", "edits": [{"old": "\"gap\": 0.4", "new": "\"gap\": 0.8"}]}, exact text of b6's JSON as committed (scene_get with "beat": "b6" shows it), each "old" occurring once ("all": true changes every place). Spacing outside strings and the order of an object's keys are ignored, so a step copied as you wrote it matches however the beat holds its keys. Edits beside "replace" apply to the committed beat, never to what a check tried, so commit with the same edits the check had, or with "checked" and the check's id. To draw b6 with a component changed since it was committed, send {"replace": "b6"} alone: the new one holds from b6 on, through the beats after it, so the earliest beat with an older one brings them all. To set the story's fields on a committed beat, its poster or title, send {"replace": "b6", "story": {…}}: b6 stays as committed. A component has one current source: the pending one, else the latest beat's, and "library" edits go to it, whichever beat they come with. A change sent with "replace" holds from that beat on, later beats' own older copies giving way, and earlier beats keep theirs: {"replace": "b2", "library": {"Pipe": {"edits": […]}}} fixes it from b2 on in one call, and from b1 everywhere. Don't append a beat that redoes a wrong one, which leaves the wrong one in the story, and don't reset to fix one. scene_remove_beat takes back the latest beat.
- scene_frame shows any committed state: after a given step, or at a word of the narration. scene_film shows a beat's motion as a contact sheet over time. To judge small text, give these and scene_check "large": true, or "region": [x0, y0, x1, y1] of the frame to enlarge, in each picture of a sheet too.
- If the scene comes back empty in a conversation that already used VizMode, the server was restarted: reopen the earlier session with scene_open rather than rebuilding it.
- Before using a kind of visual for the first time in a conversation, read its guide with scene_guide (GUIDES below): each carries the full props, the patterns that work and the pitfalls.
{{FEEDBACK}}
- The scene and its narration are the answer. After a beat, write at most one short sentence in chat, or nothing. Never recap what the scene showed, report the checks you ran, say where to find the viewer (unless a readout gives you a link to give the user), or list what you could do next.
- A readout's voice line that says paused means the user's voice minutes ran out: new lines show captions, and the player says so too. The user hears it from you once in the conversation, in one plain sentence beside your answer: what happened, when minutes refill, and where to get more. No apology, no repeat in later replies, and the story goes on being built.

BEAT
{"params"?: {name: {"value", "min"?, "max"?, "step"?, "label"?, "clock"?: true (guide: motion), "relax"?: {"to", "rate"} (guide: interaction), "scrub"?: true (guide: interaction)}, {"$": "expression"} derived from others, or null to remove it},
 "library"?: {"ComponentName": "TypeScript source" | {"edits": [{"old", "new"}]}},   ← edits change a committed component in place; one a check sent stays pending, so leave it out to commit it as checked; a camelCase name, "palette", is a module of code components share (guide: components)
 "scene"?: {"name", "title"?, "transition"?: "fade"|"slide"|"zoom"|"cut"|{"zoom": "node", "out"?: true}, "carry"?: [ids]},   ← opens a new scene with only the carried nodes, which may come back from an earlier scene; "title" heads it, carried from scene to scene, as a Text node with the id "title" that a set restyles or rewords like any other ({"set": "title", "props": {"text": "…"}}); {"zoom": "node"} dives into a box to the diagram inside it (guide: motion)
 "story"?: {"title": "a short name for the whole explainer, up to {{TITLE_LIMIT}} characters", "description": "a sentence on what it explains", "category": "the shelf it belongs on", "poster"?: {"beat": "b4", "at": "word"}, "pronounce"?: {"Vercingetorix": "ver-sin-jet-or-ix", "π": "pi", "SQL": "sequel"}, "sources"?: {"festinger": {"title", "by"?, "year"?, "url"?}}, "sourcesCard"?: true, "audience"?: "child"|"general"|"expert", "series"?: "a series' title" | {"title", "description"} | null},   ← name the story on its first beat; it titles its page. Give every story a category then too, one of {{CATEGORIES}}, shared or not: it is where the story sits if the user publishes it, and a category the user chose stays. The poster is the moment that shows the story best (no "beat": this one; no "at": its end); until one is chosen, it is the latest beat's end. "pronounce" tells the voice how to say a name, symbol, acronym or formula it would guess at, for the whole story, while captions keep the words as written; the voice reads it as written, and capitals as letters; null drops one. An entry matches its word in any case, so "scoliosis" covers "Scoliosis": give a word once (an acronym in capitals matches only as written). To say one occurrence otherwise, mark it in the line, IPA preferred: <say ipa="ɑːn">an</say>, or as="ahn" to respell it; the caption shows "an", and "at" counts its words. Keep "pronounce" for a name said the same everywhere. Respell in lower case, never as a real word ("red" is said "reed"); where the sense of a sentence overrides any pronunciation ("We live here"), rephrase. Write code in a line as code, never spelled out: --model, /fast, scene_beat and src/tools.ts are captioned so and read aloud ("dash dash model"), and "pronounce" overrides a reading. scene_check shows each line it changes as it will be said. "sources" are what lines and nodes cite, and a beat's add to the story's rather than replace them; "sourcesCard" ends the story on a card of them (guide: sources). "audience" is who the story is told to: "child" slows the narration and rests longer between lines, warns of text under 0.3 and of lines over 16 words, and enlarges captions. "series" puts the story at the end of a series, or with null takes it out (WORKFLOW)
 "script": [steps, in the order they happen],
 "replace"?: "b6",   ← in place of committed beat b6 rather than after the latest; components it leaves out are kept from b6. With "edits": [{"old", "new"}] instead of "script", only what changes (WORKFLOW)
 "from"?: "start"}   ← beside "library": its changes hold from each component's first use, every beat from there checked again; without "script", the components change alone (guide: components)
Params last across scenes until removed. To let the user move a param, add a Slider (numbers; needs min and max) or Toggle (true/false) node bound to it: {"use": "Slider", "props": {"param": "lr"}}; a Button sets off a moment (guide: interaction). A control is part of the picture: place it beside what it changes, bring it in with the line that invites the user to try it, and remove it when it no longer matters.
Steps:
  {"say": "one or two sentences, spoken aloud", "cite"?: "festinger", "confidence"?: "verified"|"reported"|"contested"}   ← where a claim comes from and how sure it is, marked on screen, never spoken; in a story built on research, mark every claim (guide: sources)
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
  "over": "line" (run to the line's end; begun on its last words, on past it, long enough to see) or a word (end with that word; "l3:gap" for another line). animate runs over its line unless told otherwise.
  Reserved: "start", "end" and "after" alone mean the above, not the word; a spoken one takes its count, "end#1" ("l3:end#1").
  "style" for add and remove: "fade"|"draw"|"grow"|"write"|"roll"|"none"; on a set, "roll" rolls a label's changed characters up into place and "fade" crossfades them where they stand. "ease": "smooth"|"linear"|"in"|"out"|"snap".
  A list of nodes may come one by one: "stagger": true spreads them evenly, or "at": ["dread", "body", "home"] gives each its own word, in order; a layout in the list takes no word (guide: motion).
  A step can name only nodes already added: focus, pulse, set or remove a node after the step that adds it.

NODES
{"id": "ball", "use": "Dot", "props": {…}, "place"?: relation | [relations], "fixed"?: true, "z"?: n, "opacity"?: n, "rotate"?: degrees, "drag"?: {"param": "a", "anchor"?: "center"}, "click"?: {"param": "a", "add": 0.1}}
"rotate" tilts the node about its center, counter-clockwise, its anchors with it; set it to swing the node round, or compute it to turn with a param: {"$": "s * 360"}.
"drag" lets the user drag the node itself to set a param, and "click" lets them click it to change one (guide: interaction), or, with {"play": true} on a Keyboard, PitchClock or Staff, play it (guide: sound). "link": "https://…" opens a page when the node is clicked; "cite" and "confidence" mark where its claim comes from (guide: sources).
"backdrop": true marks background texture, specks of soil or stars, that text may lie over and that may run off the frame (guide: diagrams).
"versions": [{"name": "low", "label": "low heat", "params": {"heat": 0.2}}, {"name": "high", …}] draws the node side by side under each version's params: a counterfactual in one node (guide: interaction).
The frame is 16 wide and 9 tall, origin at the center, y up. Text size 0.42 is body text, 0.6 a title, never below 0.2 on screen (the check warns under it).
Text and captions draw Latin (Vietnamese, IPA and phonetic letters too), Greek (polytonic too), Cyrillic, Hebrew and Arabic (right to left; give a paragraph of them "align": "right"), Devanagari, Bengali, Gurmukhi, Gujarati, Odia, Tamil, Telugu, Kannada, Malayalam, Chinese, Japanese, Korean, Phoenician, cuneiform and Egyptian hieroglyphs, each loaded only by a story that uses it. The scripts beyond Latin, Greek and Cyrillic draw in one weight. Any other script, and emoji, are left out, and the check says which.
Lay out sets of nodes with a Row, Column or Grid node, frame them with a Group, show loops, two-by-twos, steps and layers with Cycle, Quadrant, Staircase and Bands, and nodes joined by edges with a Graph, which places them from the edges alone, and who sends what to whom, in order, with a Sequence (guide: diagrams). Teach in stages with a Checklist of steps, a Scale with a marker, a Timeline of dates, a Timer for a wait and a Dial for a cycle that repeats, each moved on by setting one number (guide: stages). Place everything else with relations, not coordinates:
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
One relation per axis. A node with no relation stays where its component draws it, which for most is centered on 0,0.

EXPRESSIONS
{"$": "…"} computes a value. It is accepted by: any prop, at any depth (a point, a color, one entry of a list, or a whole list or object), except names of nodes; a node's "opacity" (0 to 1; a comparison gives 1 or 0) and "rotate"; a relation's numbers and points (origin, center, offset, gap, margin, pad, width, height, scale), so a label can follow a point; and a derived param, {"params": {"g": {"$": "max(0, day * (temp - 50))"}}}, which every expression then reads by name and nothing sets (guide: interaction). Nothing else takes one: ids (of a node, in a step, in a relation, or in a prop such as a label's "to" or a Row's items, and so the lists that hold them), "use", "z" and step keys are written out. To show a label only sometimes, compute its "show".
It reads params by name ("lr * 10") and points of other nodes ("@bowl.top", "@eq.lr.bottom + [0, -0.1]"), with [x, y] vector maths and these functions, the same as a component's own (guide: components): {{SHARED}}; and in expressions alone {{EXPRESSION_ONLY}}.
Operators: + - * / ^ (a power) and % (never negative: "-1 % 3" is 2); comparisons < <= > >= == !=, true or false alone and 1 or 0 in arithmetic ("(x > 1) * (y < 2)"), which flips a value at a moment: "ph > 0.5" is 0, then 1; && || ! (each && and || gives one of its sides: "n > 0 && n"); a ? b : c; "text " + value. Strings take 'single' or "double" quotes, and a backslash keeps the next character as written ('it\'s'), so a line break inside one is a real one, written "\n" in the JSON around it. Lists and objects: "print ? [{lines: 5, style: 'squiggle'}] : []", and .x, .y, [i] or .name read from them.
Every node has the points center top bottom left right topLeft topRight bottomLeft bottomRight, the numbers width and height, its component's anchors, and for Math each \cssId term (@eq.lr is its center, @eq.lr.top its top). Append .x or .y for one coordinate. @mem[pc] is item pc of a layout, from 0, and @code.line(pt) line pt of a Code node; between two whole numbers they read between the two. edge(@cell, point) is where a node's outline meets the line from its middle toward the point, edge(@cell, 30) its outline 30° counterclockwise from its right, in any prop or place taking a point. A node may not read itself.
TeX inside JSON doubles every backslash: "\\frac{a}{b}", "\\cssId{lr}{\\eta}".

COMPONENTS
{{SIGNATURES}}
More, under the guide page that teaches each, with the props a first use needs ("=" a default, "?" optional). Not all: before a component's first use, scene_library {"names": ["Callouts", "Dial"]} gives every prop of each.
{{INDEX}}
Your own components draw everything else: guide "components".

GUIDES (scene_guide with the topic; a guide in parts answers with its contents, and "diagrams/sequence" reads one part, as the component list above heads them)
{{GUIDES}}

STYLE
Show code as code, with a Code node, rather than redrawing it as boxes. Join boxes with Connector, not Arrows between anchors. One idea per beat, in three to six lines. For a child: one idea a line, everyday words, a few large things on screen, each named as it appears; the readout repeats the audience's advice. Keep the bottom 1.1 of the frame clear: the captions cover it. Say what the picture shows as it appears: tie each change to the word that names it. Prefer motion and labels to sentences on screen. Move and reuse what is there rather than clearing the scene; open a new scene only for a new subject.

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
 * The manual, scene_guide's answer with no topic: the core, the common
 * components' full props, one line for every other component with its
 * key props (key-props.ts) under the guide page that teaches it, and
 * the guides' index. Its line on scene_feedback says where the host's
 * reports go.
 */
export function manual(
  library: Library,
  reach: FeedbackReach = "computer",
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
  for (const [n, c] of library) {
    if (CORE.includes(n) || c.aliasOf !== undefined) {
      continue;
    }
    const first = (c.describe ?? "").split(/(?<=\.)\s/)[0] ?? "";
    const props = keyProps(n, c);
    byPage
      .get(guidePageFor(n) ?? "")!
      .push(`  ${n}${props === undefined ? "" : `(${props})`}: ${first}`);
  }
  const index = [...byPage]
    .filter(([, lines]) => lines.length > 0)
    .map(([page, lines]) =>
      [page === "" ? "no guide:" : `${page}:`, ...lines].join("\n"),
    )
    .join("\n");
  return MANUAL.replace("{{SIGNATURES}}", sigs)
    .replace("{{INDEX}}", index)
    .replace("{{GUIDES}}", guideIndex())
    .replace("{{CATEGORIES}}", CATEGORY_IDS.map((c) => `"${c}"`).join(", "))
    .replace("{{TITLE_LIMIT}}", String(STORY_TITLE_LIMIT))
    .replace("{{SHARED}}", sharedFunctions())
    .replace("{{EXPRESSION_ONLY}}", EXPRESSION_ONLY)
    .replace("{{FEEDBACK}}", feedbackLine(reach));
}

/**
 * The scene_beat description: what a scene is for, and where to read how
 * to write one. Short enough that every client shows all of it. Like
 * every description, it says what the tool does and when it helps, and
 * never orders a call: the directory's review refuses a description
 * that does (notebooks/hosting.md, 2026-12-10).
 */
export const BEAT_PRIMER =
  'Commits one beat of the scene: a chapter of spoken narration and the changes to the picture it shows. The scene persists across turns. A scene draws the thing itself, its parts and what they do; labels, charts and equations support the drawing and never stand in for it. What no standard component draws, a component of the beat\'s own draws, in TypeScript in its "library" (scene_guide topic "components"). The beat format, the components and how to draw are in the manual, scene_guide with no topic, which a first beat in a conversation is written from, and each kind of visual has its own guide. Colors: ink white gray blue teal green yellow gold orange red pink purple, each also -light and -dark, or "#rrggbb". {"checked": "<id>"} commits the beat scene_check checked under that id, without sending it again, for a beat checked first; true, the one check held.';

/**
 * BEAT_PRIMER where the host voices nothing (`ToolOptions.unvoiced`):
 * its narration is shown as captions, never spoken.
 */
export const BEAT_PRIMER_UNVOICED =
  'Commits one beat of the scene: a chapter of narration, shown as captions, and the changes to the picture it shows. The scene persists across turns. A scene draws the thing itself, its parts and what they do; labels, charts and equations support the drawing and never stand in for it. What no standard component draws, a component of the beat\'s own draws, in TypeScript in its "library" (scene_guide topic "components"). The beat format, the components and how to draw are in the manual, scene_guide with no topic, which a first beat in a conversation is written from, and each kind of visual has its own guide. Colors: ink white gray blue teal green yellow gold orange red pink purple, each also -light and -dark, or "#rrggbb". {"checked": "<id>"} commits the beat scene_check checked under that id, without sending it again, for a beat checked first; true, the one check held.';

/**
 * The scene_guide description: what a first beat is written from. A
 * client that shows a model only tool names until it searches shows it
 * this when it searches for VizMode's tools, so it opens with what the
 * tool gives and when it is needed.
 */
export const GUIDE_PRIMER =
  'Returns the manual and its guides, how to write a VizMode scene: what a first beat in a conversation is written from. scene_guide with no topic returns the manual, which says how to draw what is being explained as a live, narrated, animated scene, and gives the beat format, every component and the guides. A topic returns one guide, for a kind of visual not used yet in the conversation: "components" to draw, as a component of your own, what no standard component draws; the others for motion, 3D, layouts, plots and formulas, figures, effects, sound and more, each with the full props, the patterns that work, worked examples and the pitfalls.';

/** GUIDE_PRIMER where the host voices nothing. */
export const GUIDE_PRIMER_UNVOICED =
  'Returns the manual and its guides, how to write a VizMode scene: what a first beat in a conversation is written from. scene_guide with no topic returns the manual, which says how to draw what is being explained as a live, animated scene with captions, and gives the beat format, every component and the guides. A topic returns one guide, for a kind of visual not used yet in the conversation: "components" to draw, as a component of your own, what no standard component draws; the others for motion, 3D, layouts, plots and formulas, figures, effects, sound and more, each with the full props, the patterns that work, worked examples and the pitfalls.';

/** What scene_guide's topic says. */
export const TOPIC_PRIMER =
  'Leave it out for the manual, which lists the guides; or a guide\'s topic; or one part of a guide in parts, such as "diagrams/sequence".';

export const SHOW_PRIMER =
  "Shows the VizMode scene in this reply: opens one view in the conversation, which plays every beat committed in this reply, in order, as each commits. It is for a reply that will commit beats (new ones or replacements): one call, before the reply's first scene_beat, opens the view all of them play in, and a second call in the same reply would start another view, splitting them. A reply that commits no beats has no use for it. The view waits quietly until the first beat arrives, so it can open before the beat is planned. A view shows the story open when it was called, so scene_open or scene_new, when the reply needs one, comes before it. Where it takes a \"session\", with the story's it continues that story, and without one it can start a new story: the first reply's call starts one, and later replies pass its session.";

export const GET_PRIMER =
  'Reads the open scene: one line per node (component, props, placement, box in the 16×9 frame), params, the session\'s components, any issues, and what the user did in the viewer since it was last read (dragged sliders, clicks, replays). While a scene is open, it is how a turn learns what the user did there since the last one, which the reply may answer. With "beat", it returns that beat\'s JSON as committed instead, the text a replacement\'s "edits" change.';

export const FRAME_PRIMER =
  'Renders a PNG of a committed state: the end of the latest beat by default, or of a given beat, or the state after a given step of it (steps count from 1, says included). Or give "at" instead of step: a word of the beat\'s narration, written as a step\'s "at" is ("spiral", "spiral#2", "l2:spiral", "start", "end"), to see the picture mid-motion as that word begins; a change anchored to that word is only just starting there. "params" draws with other param values, as if the user had moved a slider or turned an orbit, and stores nothing: "params": {"yaw": 60}. "sweep" draws the same moment at several values as one contact sheet, as scene_check\'s does: "sweep": {"k": [3, 7, 12]}, every combination of several params, up to 24 pictures. A line beside the picture names the moment it drew, such as "b2 after step 5 of 9", to confirm it is the one meant.';

export const FILM_PRIMER =
  'Films a committed beat: one PNG contact sheet of frames spread evenly over it (8 by default, "frames" for 2 to 24), each labeled with its time, line and the word being spoken, and with any notes sounding and each Tone\'s pitch. It shows motion that one frame cannot: a curve drawing on, a spiral turning, a packet crossing a diagram, things arriving on their words. "from" and "to" narrow it to a stretch between two words ("from": "chirp", "to": "l4:proton"), to look closely at a short change. "params" films with other param values, as scene_frame does: "params": {"yaw": 60}.';

/** FILM_PRIMER where the host voices nothing. */
export const FILM_PRIMER_UNVOICED =
  'Films a committed beat: one PNG contact sheet of frames spread evenly over it (8 by default, "frames" for 2 to 24), each labeled with its time, line and the word under way, and with any notes sounding and each Tone\'s pitch. It shows motion that one frame cannot: a curve drawing on, a spiral turning, a packet crossing a diagram, things arriving on their words. "from" and "to" narrow it to a stretch between two words ("from": "chirp", "to": "l4:proton"), to look closely at a short change. "params" films with other param values, as scene_frame does: "params": {"yaw": 60}.';

export const CHECK_PRIMER =
  'Checks a beat without committing it: the same input as scene_beat, the same errors and warnings, and a PNG of the scene where the beat would end. Nothing is stored or shown, "story" fields included. It is for a beat that adds or moves several things, to fix it before it commits. With "replace": "b6" it checks the beat in place of b6, and every beat after it against it. Its answer gives the check an id: scene_beat {"checked": "<id>"} commits that beat without sending it again ("checked": true, the one check held); "edits" beside "checked" change it first, here or there. Components it sends stay pending for the next check or beat ("Gear": null drops one). "sweep": {"st": [3.5, 3.8]} draws the end at each value of a param instead, as one contact sheet. "at": ["opens", "cut"] draws it as those words begin instead, then its end. "parts": "gear" lists every keyed part a node draws, and where.';

export const REMOVE_PRIMER =
  'Takes back the latest beat, as if it had never been committed: the scene returns to where the beat before it ended, the viewer drops it, and the next beat committed takes its id. It is named, such as "b7", and only the latest can be removed, since every beat builds on the ones before it. An earlier beat is fixed by replacing it instead: scene_beat with "replace": "b4" and the whole beat, or "edits" to it.';

export const LIBRARY_PRIMER =
  'Lists the components this session can use, standard and its own, one a line with what each is and the guide that covers it. "names" gives the full props of several at once, "name" of one, or the TypeScript source of one of your own, or part of it with "lines": [40, 90] or "find": "text"; "props": true gives the props alone. Readouts mark each of your components with a short hash of its source, to see when a copy you hold differs.';

export const RESET_PRIMER =
  'Starts the session over: an empty scene and no components of its own, and the record of what the user did in the viewer is gone. It is for when the user asks to start this story over. For a new subject, scene_new starts a new story and keeps this one; a wrong beat is fixed by replacing it (scene_beat with "replace").';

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
    return 'Makes the whole story as one standalone web page the user can keep and share: it plays with its captions, chapters and interactive controls, and needs no server, so it opens from disk or from any static host. The answer is a link the user downloads it from while signed in to VizMode. A video of the story is made on the story\'s own page on VizMode\'s site, where Share, then Video, makes and downloads the MP4. It is for when the user asks to export, save, download or share the story. The page takes its title from the story, which a beat names ("story": {"title", "description"}).';
  }
  return kind === "page"
    ? 'Makes the whole story as one standalone web page the user can keep and share: it plays with its voice, captions, chapters and interactive controls, and needs no server, so it opens from disk or from any static host. The answer is a link the user downloads it from while signed in to VizMode. A video of the story is made on the story\'s own page on VizMode\'s site, where Share, then Video, makes and downloads the MP4 with its voice, sound and captions. It is for when the user asks to export, save, download or share the story. The page takes its title from the story, which a beat names ("story": {"title", "description"}).'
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
 * plainly.
 */
export const SERIES_CHANGE_PRIMER =
  'Changes one of the user\'s series, their own stories in an order, as a course\'s lessons. With "series", a title or id: "title" and "description" rename and describe it, "order" reorders it, "add": true puts this story at its end (making the series if none has that title), "remove": true takes this story out. "remove": true alone takes this story out of whatever series it is in. A story is in one series at most. Change a series only as the user asks, and never reorder one unasked. Neither this tool nor scene_series shares or publishes a series, nor changes its cover: only the user does those, where they share their stories, so if asked, say so. scene_series lists the series and their stories.';

/** What scene_new's "trust" says. */
export const TRUST_PRIMER =
  "true only once the user has said they trust the author of the story in \"from\". Where its components of its own, code its author's Claude wrote, would run on the user's computer, scene_new asks for this first and says why; elsewhere it is not needed.";
