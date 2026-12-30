# Callouts

How Callouts lay out labels and leaders, with the measurements behind each rule. Earlier rules are recorded where they were made: `notebooks/authoring.md` (the first layouts, #189, #190, #224) and `notebooks/anatomy.md` ("Callouts to scattered parts").

The corpus script, `packages/scene/scripts/callouts-corpus.ts`, measures a change to Callouts across every figure the catalog holds. Run `measure` before and after the change, then `compare`, then `sheet` for the layouts that changed. It renders through resvg, one frame at a time. A full run took about 20 minutes on this computer under a load average near 250.

## 2026-12-15: a leader leaves the body it starts on by the short way (#240)

**The defect.** Callouts could route a leader the long way across a large body:

- On the European plaice fleeing, with every part labeled, "gill cover" stood on the far left. Its part lies by the head, on the right, so its leader ran the whole length of the body. The leader of "lateral line" crossed the body diagonally.
- Calm goldfish and salmon warned on the mouth, the gill cover and the lateral line. These leaders start on parts drawn on the body, and they cross the body's own back and belly bands (notebooks/assets.md, Fish, "Still weak").
- The Fish agent tried letting a leader cross any part that holds its start, tones included. That cleared the warnings but made the great white worse, from one warning to three. A fin's root lies inside the body's outline, so the body held every fin's leader.

**Why it happened.** A leader may cross the shape that holds where it starts, as a leader to a nucleus crosses its cell. That was the old rule, in Callouts and the check alike, and it held at any length. So for a part drawn on a body, Callouts counted no cost for crossing the body, whichever way the leader ran. It took a label on the far side, with a leader the length of the body, to be as clear as one beside the part. Only the tone bands, which hold no start, were charged. The length was what went unpriced.

**The rule.** A reader takes a leader to point at whatever it runs over. Crossing the body a part is drawn on can't be avoided, so it is forgiven, but only as much of it as leaving takes:

- **The body a leader starts on** is each shape whose area holds the leader's start and not its end. A shape around both ends, such as a card behind the figure or a body holding an inside label, is the ground the leader is drawn on, and crossing it is no crossing. The body includes the rest of that shape's own part, named as the check names parts: a fish's back and belly bands, its gill plate and its markings are all `fish.swimmer.body`, with its outline. An unkeyed node's marks share the node's name and are no one body.
- **The short way out** is the shortest distance from the start to where a straight line first leaves the shape, over 40 directions (`wayOut`, outline.ts).
- **The long way:** a leader leaves the long way when it runs within the shape (`lengthWithin`) for more than twice the shortest way out, and more than 0.4 beyond it (`longWayOut`, `LONG_WAY`, `LONG_ROOM`). Twice lets a leader slant up to 60° off the straight way out of a slab. The 0.4 lets a leader from near the edge slant out.
- **A leader that leaves the long way** counts as running "through" the body, in Callouts' cost and in the check's warning alike. The search tries every other place first, and the warning names the body: `runs through "fish.swimmer.body"`.
- **A start inside a body by a hair** is how a start inside a body is told from a leader crossing a body it doesn't start in, with no rule of its own. Such a start has a shortest way out near 0, so a leader across more than 0.4 of the body leaves the long way.
  - Over the old layouts, 453 leaders left a shape that held their start. 69 of them left the long way, and 55 of those 69 started within 0.05 of the shape's edge.
  - Those 55 were leaders crossing a neighbor: a vein along the heart's edge, a disk's leader across the vertebra it touches. They had been forgiven because the dot fell a hair inside.
- **`open`, `numbered`, inside labels, `spreadOut`:**
  - What `open` names is skipped before any of this, so it stays free.
  - An inside label stands within its body, so the body holds both ends and is ground, not crossed.
  - Numbered badges have no leaders.
  - `spreadOut` moves leader ends among a part's pieces and is measured by the same blockers.
  - In the check, a cutaway's window hides what it is cut into, so a body beneath the window is measured only where it shows outside it.

**Rejected after measuring: the way back.** One extra clause let a leader through whenever it ran no farther within the body than the body reaches behind its start, along the same line. It was meant for a part in the middle of a round body, such as an owl's beak in its facial disc.

- Over the whole corpus it left 625 warnings against 632 without it. Among those it saved are leaders that do cross a body: the barn owl's beak across its disc, a vein along the ventricles, a disk across its vertebra, the patellar tendon's leader through the fibula.
- It let a leader run along a long body whenever its far end was nearer than its back:
  - the goldfish's "mouth" took a long slant to the far end of the row below, so its leaders ran 14.3 in all against 10.6 without the clause;
  - the gill cover of the `callouts.test.ts` fixture stood beside the body with its leader along it, which is the defect.
- The rule stands without it.

**What is drawn, not what is declared: clips.** A fish's back and belly bands are polygons reaching 30% past the outline, clipped to it. A dark anatomy part's lit band is an offset copy of the part, clipped to it. Ink ignored clips, so a pectoral fin's start just off the body lay "inside" the unclipped belly band. That made the band hold the start, and the first try of the rule sent the pectoral's leader up across the whole goldfish. `InkMark` now carries its clips (`clip`), and `inside`, `encloses` and `crossings` meet only what shows. A clipped mark is crossed where its own lines lie inside its clips, and where its clips' lines lie inside it.

**Measured**, 210 layouts. The corpus:

- every anatomy figure, with up to 16 of its parts labeled;
- the six tissue figures again with `open`;
- every species, at rest and in one other mood;
- the four rigs;
- a person, standing and walking.

|                                                | before | after |
| ---------------------------------------------- | ------ | ----- |
| warnings                                       | 682    | 632   |
| leaders through a part (warned)                | 523    | 479   |
| total leader length                            | 3651   | 3562  |
| leader length within other parts (geometric)   | 549    | 494   |
| leaders crossing a body (more than 0.5 within) | 373    | 316   |
| sum of each layout's longest leader            | 833    | 812   |

- **Fish:** the five species, at rest and fleeing, went from 21 warnings to 2. The two left are the great white's "eye": its leader runs 0.36 along the body's edge where it had run through the body. Plaice fleeing went from 4 to 0, and its longest leader from 5.5 to 2.8. Goldfish calm went from 3 to 0, salmon calm from 3 to 0.
- **Anatomy** (172 layouts): 619 warnings to 582, and leaders crossing a body from 321 to 269.
- **Every species** (32 layouts): 39 warnings to 23. **The rigs and the person** (6 layouts): 24 to 27.
- **By layout:** 53 layouts have fewer warnings and 28 have more. In 101, some measure rose.
- **Time:** the corpus took 37% longer, 878 s to 1205 s, on a machine whose load average stayed between 200 and 300, so single timings vary twofold. Run one after the other, twice each:
  - knee_joint took 4.4 to 6.0 s before and 7.0 to 7.8 s after;
  - cervical_spine took 3.7 to 7.4 s before and 4.9 to 5.5 s after;
  - the plaice fleeing took 2.3 to 2.9 s before and 0.6 to 0.7 s after.
- **Where the time goes:** the 40-way search for the short way out of large anatomy outlines, cached per mark and start.

**The layouts that got worse**, each looked at against its before (sheets in the session's scratch, `w4-*.png`):

- **Much the same layout, with a new warning that is true.** The search found no clear place for these leaders before either. Now the check names a leader that leaves a body the long way, most often from a start inside a neighbor's outline:
  - ankle_side: the cuboid's leader through the fourth metatarsal;
  - bald_eagle and barn_owl flying: the near wing's leader across the far wing;
  - barn_owl: the beak's leader across the facial disc;
  - cardiac_veins: two veins along the ventricles' edge;
  - cervical_spine: disks across their vertebrae;
  - knee_joint: the femur's cartilage through the femur;
  - ear, kidney_inside, shoulder_side, ventricles_top and rig:winged;
  - the person walking: the head's leader across the hair.
- **Read better as a whole, though a measure rose.**
  - Salmon (3 warnings to 0), clownfish (1 to 0), brown_rat (0 to 0) and the heart (2 to 0): a leader now slants out of the body by the short way, which the crossing measure counts.
  - male_reproductive_side (3 to 0), pulmonary_alveolus (leaders 44.8 to 30.6), portal_triad (75.8 to 60.4) and kidney_vessels.
  - The hip: the joint's label stands beside it rather than at the top with a leader down the whole hip bone. Its new warning is the leader's crossing of the femur's head.
  - female_reproductive: the fallopian tubes' labels stand level with them, not above with long leaders.
  - The person standing: the mouth's and right brow's leaders no longer cross the face diagonally. The new warning is the mouth's leader crossing the neck.
- **Mixed, about even:** abdominal_arteries, eye_front_inside, eye_nerves, foot_inner, lower_limb_side, muscles_back, skull and renal_corpuscle. The warnings move between leaders. The old layouts of the long figures (the foot, the leg, the corpuscle) were as crowded and ran as far off the frame.
- **Worse, owed:** four layouts read worse, and the rule is not the cause; the search is.
  - **jaw:** the palatine's label goes left across the skull, and "Lower jaw" runs off the frame.
  - **skull_side:** two labels move to the bottom, with long leaders, and one runs off the frame.
  - **uterus_inside:** the fundus's label moves below, with a long diagonal leader, and "External os" runs off the frame.
  - **tear_system:** the lower eyelid's label moves below, with a long leader.
  - **Why the search:** in uterus_inside, the old sides, given to the labels under the new rule, make a layout with no warnings and shorter leaders (9.5) than the one the search finds (12.5). The search moves one label at a time and keeps a move only when the layout misleads less. Under the new rule the lower segment's first place costs 1, and clearing it with the old layout takes two labels trading sides at once, which the search never tries.
  - In the jaw, the old palatine leader crossed the maxilla. The check warned of it, but Callouts counted it free. Now both count it, and the fewest parts crossed lies across the skull.
  - In uterus_inside the search's own cost for its layout is 0, yet the check finds "External os" past the camera's view: the frame the search keeps labels in is not the camera's.

**Tests.** `callouts.test.ts`, "Callouts leave the body a part is drawn on by the short way", draws a long body with a toned back, a speck, and a gill cover on its flank. Each of the three cases fails on the old code:

- above, Callouts refused the side, saying the leader would run through the back's band;
- on the left, the leader ran 3.6 within the body, unwarned;
- auto, the label stood on the right, with a leader along the body.

On the new code, the leader leaves by the belly or the back, or slants out, and a side that would run the length says so. One golden changed on purpose: in `cutaway.test.ts`, a leader inside a band where it shows outside a window "runs through" the band, where it had run "along the edge".

**Still weak:**

- The search moves one label at a time (above). A pass that tries pairs, or restarts from each label's nearest clear place, would find the layouts four figures lost.
- Callouts' frame is not the camera's view, so a layout clean by Callouts' count can still run a label off the camera.
- In Callouts, a cutaway's window still frees everything beneath it. The check measures what shows outside the window.

## 2026-12-15: labels stay in the camera's view, and the search leaves a layout one move cannot better (#240)

The review of the short-way rule kept the rule and asked for two fixes:

- a label off the camera is a broken state, and it predates the rule;
- four layouts (jaw, skull_side, uterus_inside, tear_system) read worse because the search moves one label at a time.

**Labels off the camera.** Before the rule, 67 of the 210 layouts had a label past the camera's view or under the captions, 96 labels in all. ventricles_top's "Choroid plexus (makes the brain's fluid)" was cut off at the left edge. There were three causes:

- **The wrong room.** Callouts kept labels in `ROOM`: the 16 by 9 frame, inset by the margins. That is not the camera's view once the camera moves or zooms.
- **Half a check.** `fits` checked only the axis across a label's side, so a stack along a side could run out past an end unpriced. So could a label pushed by `giveWay`.
- **A small price.** A label out of the room cost 2, the same as a leader through one part. The search traded the two, and a long name had no place in the room beside a figure 6 wide.

**The fixes:**

- **What the camera shows** is a new `RenderContext.view()` (component.ts), the box of the scene in view and its zoom.
  - A camera set by its center and zoom is known as the node is drawn.
  - A camera that frames nodes is measured from the frame as first laid out, which is then drawn again, as `zoom` is (evaluate.ts, `viewed`).
  - Callouts' room is that view, inset by the check's margins on screen: `EDGE_ROOM` and `CAPTION_ROOM`, divided by the zoom (`roomIn`).
- **The whole box is checked.** A label counts as out unless its whole box lies in the room (`inRoom`). `Arranged.off` counts the labels out, and `better()` weighs it first, before what misleads: a cut-off label is a broken picture, worse than any leader.
- **A long name wraps beside the figure.** Where a label's words are wider than the room the camera leaves on a side, it wraps to that width on that side (`sizesOn`, `Item.on`), as a hand breaks a long name over two lines.
  - Above and below, it wraps to the room's width.
  - The search sizes each place by its side.
  - The check already warns on a label outside the view (`lintBounds`). Callouts and the check now measure one room.
- **Refusals name the camera's view:** "on the left it would run out of the camera's view; give the figure room on the left, frame the shot wider, …".

**The search.** Moving one label at a time, the search keeps a move only when the layout misleads less. It stops where two labels would have to move at once. `search` (callouts.ts) adds two passes over the same cost and `better()`:

- **A restart.** The search runs again from each label's nearest place that runs clear alone, as a hand would set each label first. It keeps the better of the two layouts. The cache of each label's places, with what each costs alone, is shared by both runs.
  - In the corpus the restart won 67 layouts, 20 of them among the 62 that label 16 parts.
  - It is bounded at 16 labels (`RESTART_UP_TO`), the most the corpus labels and so the most it is timed at. A figure with more labels is searched once.
- **Pairs.** Every two labels on different sides try trading sides, for up to 12 labels (`PAIRS_UP_TO`). This is as many layouts as pairs. It won 9 layouts.

**A defect the restart exposed: an anchor that names a drawn element.**

- **What happened.** The plaice at rest got worse with the restart: "mouth" stood on the far left, its leader across the whole fish.
- **Why.** A fish's "mouth" is both an anchor and an element keyed "mouth". Callouts took the anchor, an end with no ink, and `owns` then read every mark of the fish as the label's own, so nothing blocked its leader anywhere. The check reads "fish.mouth" as the element, and warned. Before the restart, the search happened not to send the mouth across the body.
- **The fix.** Such an end now carries the element (`End.drawn`): its own part, as the check reads it, with the leader still ending on the anchor. `owns` and `chainOf` read it.
- **Effect.** The plaice at rest has no warnings again (2 on main). Over this change, the great white, at rest and fleeing, went from 1 warning each to 0, and the winged rig from 3 to 1.

**Measured**, the same 210 layouts. Before is main as it stands, with the winged rig's new beak (aff0c75a, re-measured on main). After is this change on top of the short-way rule.

|                                                | before (main)    | short way only | after |
| ---------------------------------------------- | ---------------- | -------------- | ----- |
| warnings                                       | 682              | 632            | 478   |
| leaders through a part (warned)                | 523              | 479            | 423   |
| labels off the camera or under the captions    | 96 in 67 layouts | 94 in 68       | 0     |
| total leader length                            | 3649             | 3562           | 2664  |
| leader length within other parts               | 548              | 494            | 461   |
| leaders crossing a body (more than 0.5 within) | 373              | 316            | 302   |
| sum of each layout's longest leader            | 833              | 812            | 471   |

- **One camera warning remains,** in bald_eagle:rest, and it is no label. The figure's tail reaches into the captions band, where the corpus sized it, and the Callouts' dot sits on the tail. It warned the same before.
- **By layout:** 100 layouts have fewer warnings than on main, and 15 have more. Against the short-way rule alone, 78 have fewer and 4 have more. Each of those 4 (brain_arteries, forearm, muscles_side, neck_muscles) had a label off the camera there.
- **The four layouts the review named.** Each is measured against its old sides, given to its labels as `side` and drawn by this code and its check:

|               | main             | old sides, this check | after | after, measured without the rule                        |
| ------------- | ---------------- | --------------------- | ----- | ------------------------------------------------------- |
| jaw           | 5                | 7                     | 6     | inside 7.5 → 5.2, crossing 6 → 5, length 20.3 → 27.1    |
| skull_side    | 3 (1 off camera) | 6                     | 4     | inside 8.1 → 4.6, length 25.4 → 19.6, longest 5.7 → 3.2 |
| uterus_inside | 0                | 1                     | 0     | inside 3.6 → 1.2, crossing 4 → 2, length 9.2 → 7.9      |
| tear_system   | 0                | 2                     | 2     | inside 2.0 → 1.5, crossing 2 → 1, length 9.9 → 9.1      |

- **What the old sides show.** Each old layout, checked by the rule, warns as much as the search's or more.
  - The jaw's old temporal leader ran up through the parietal and the frontal, the defect of #240. Above, it is now refused.
  - tear_system's old cornea leader, 1.79 long with 0.89 of it within the white, is drawn the same from the old sides and now warns: it runs the length of the white between the lids. Callouts finds no place for it that runs clear.
  - The jaw is longer: "Temporal bone" stands below, so the bottom row is wider.
- **Newly worse than main, each trading labels off the camera for crossings it can see:**
  - brain_arteries: 13 warnings → 14. Two labels were off camera; its leaders ran 77.9 in all, the longest 21.6. Now they run 24.2, the longest 4.4.
  - forearm: 1 → 2. Its one warning was a label off camera.
  - neck_muscles: 8 → 10. Two labels were off camera; its leaders ran 30.7 and now run 24.7.

**Time.** The full corpus run took 878 s on main and 760 s after. The machine's load average stayed between 60 and 120, so one layout's time varies up to fivefold from run to run: brain_arteries took 9 s in one full run and 56 s in the next, with the same layout. Summed over the two full runs:

|       | median | 90th percentile | 99th | slowest                                     |
| ----- | ------ | --------------- | ---- | ------------------------------------------- |
| main  | 0.98 s | 9.4 s           | 44 s | 88 s, renal_corpuscle (over the 60 s limit) |
| after | 1.22 s | 8.7 s           | 37 s | 56 s, brain_arteries                        |

The slowest, run in turn on main and after, twice each:

|                 | main         | after        |
| --------------- | ------------ | ------------ |
| arteries        | 3.4, 10.2 s  | 8.7, 17.5 s  |
| back_muscles    | 1.1, 4.6 s   | 5.9, 8.1 s   |
| brain_arteries  | 3.4, 9.3 s   | 9.2, 15.4 s  |
| knee_joint      | 0.7, 2.0 s   | 2.6, 2.8 s   |
| renal_corpuscle | 22.9, 25.3 s | 12.4, 13.2 s |
| thorax_side     | 3.8, 3.9 s   | 10.3, 19.6 s |

- **Where the time goes.** The restart is most of what this change adds. Without it, back_muscles took 3.9 and 4.8 s against 7.2 and 24.6 s with it, and thorax_side 5.6 and 15.3 s against 7.5 and 10.0 s. Before this change, the short-way rule had already added its 40-way search.
- **A camera that frames nodes** draws Callouts twice. knee_joint took 2.5 s with the camera still and 8.6 s with it framing the figure and labels; back_muscles 5.1 s against 13.4 s.
- **Against the limit.** The slowest after, run in turn, is 20 s against the beat's 60 s. The restart is bounded at the 16 labels timed.

**Tests** in `callouts.test.ts`, each failing on the code before:

- "Callouts keep their labels where the camera shows them", three cases:
  - a camera set closer: before, the label was cut 3.68 by the view's right edge;
  - a camera that frames the figure: before, cut 2.34;
  - a long name on the side given: before, the label was refused on the right, as it would run out of the frame. Now it wraps there.
- "Callouts search past a layout one label's move cannot better": uterus_inside, laid out alone, has no warning and leads no farther than its old sides. Before, "External os" stood past the camera's view. Without the restart, a leader warned.
- "Callouts read an anchor that names a drawn element as that part": a label to a body's "mouth" given the far side is refused there. Before, it stood at x = -2.77, its leader across the body.

One golden changed on purpose: the refusal test now reads "out of the camera's view; give the figure room on the left, frame the shot wider, …".

**Still weak:**

- **Two parts of the check the search doesn't price:** a leader through another label's wrapped words ("runs through its own text"), and a label over the part it names ("cannot be seen"). In brain_arteries and muscles_side, the search can trade toward them.
- **A camera that frames the labels themselves** is measured from the labels as first laid out. Laid out again in that view, they can frame tighter, leaving the bottom row in the captions band: knee_joint, framed with its labels, warns that the captions cover them, 0.77 from the bottom. On main it warns the same, at 0.63. The camera's pad, not Callouts, sets that margin.
- **The jaw's longer bottom row** (above).

## 2026-12-15, at merge: the causes test's scenario

`host-local/test/causes.test.ts`'s "a counter added beside a set of labels takes the room one stood in" relied on Callouts pushing a label past the camera's left edge to clear a newly added counter, and checked that the warning traced the counter as its cause. Labels now stay in view, so the label stands beside its part and the warning is on its `side`: "above it would lie over "count"; move "count" away". That warning names the cause itself, which is what a traced cause is for. A prop warning takes no traced clause, since most are about the prop as given, and attaching one would blame a neighbor for, say, an unknown prop. The test now asserts the side warning and that no label leaves the view. Left open: no test now reaches the label set's "makes room for" clause, since the one warning that carried it no longer occurs. The clause stays for any non-prop warning on a label set that moved off a neighbor.

## 2026-12-15: a leader's dot priced as the check sees it, and a framed camera laid out once where the labels fit (#240)

The review of the camera's view asked for three things:

- price the two warnings the search did not yet: a leader through another label's words, and a label over a part;
- under a camera that frames nodes, keep the first layout when it already fits the framed view;
- see whether either reaches a shorter leader for the jaw's "Temporal bone".

**The two warnings, as the corpus shows them.**

- **A leader through another label's words is already priced.** `runsInto`, in `arrange`, counts a leader across any label's text, the same test the check's "runs through its own text" makes. In brain_arteries both such leaders are counted, at 1 each, in a layout that costs 21 in all. The search keeps them because every other place it tried costs more: they are trades, not a gap between the search and the check.
- **"Pisiform" in the forearm covers nothing.** It is a label inside the figure, beside the carpals, and a crop at four times shows it clear of them. The forearm's two warnings are leaders through the radius.
- **What does hide parts is the leader's own dot.** Of 43 "cannot be seen" warnings in the corpus, 34 were parts hidden only by Callouts' dots. The dot stands 85% of the way into its part (`INSET`). On a part that shows only an arc of its edge, say a bone under a muscle, the dot can cover all that shows. The search did not know: it measured a part's box, not what of it shows.

**The fix: the search measures what the check measures.**

- The check's "cannot be seen" asks whether each of 48 points on a part's outline (`SAMPLES`, lint.ts) lies under a later mark whose fill is at least 0.4 opaque (`COVER_ALPHA`). Marks now carry both: `InkMark.cover` and `InkMark.samples`, sampled by the check's own `outlinePoints` and `glyphSamples`.
- **The search's version** is `Drawing.seenOf(end)`, the points of a part no later mark of its node covers, and `Drawing.hides(dots, end)`, true when every one of them lies under a dot.
- **It is priced where the search already weighs a leader:**
  - in `clearLeader`'s cost, for the label's own dot;
  - in `blockedAt`, which feeds `arrange` and each label's cost alone;
  - in `arrange`, for every label's dot over every other part.
- **A dot that hides its part wherever it stands goes unpriced** (`#hidden`). The first pricing added a flat cost to toe and finger bones smaller than a dot. Unavoidable, it changed nothing a layout could do, but it turned the search down another path: muscles_side went from 9 warnings to 11, green_iguana at rest from 4 to 5, the komodo threatening from 1 to 2. A part is now tested once from its center and 12 directions round it. If its own dot hides it from all 13, no place is charged for it.

**A camera that frames nodes.** Before, Callouts under such a camera were laid out once, measured, and laid out again in the framed view, always. A component now tells the evaluator whether its drawing holds in another view: `RenderContext.fitsView(fits)`.

- Callouts report whether every label's box lies in the room the view leaves (`roomOf`, the same room the layout uses).
- The evaluator draws a second pass only if a node read the view and gave no `fitsView`, or gave one that fails in the framed view (evaluate.ts, `reviewed`).
- A layout that meets the framed room is the answer, so it is kept.

knee_joint, measured in turn on main and after, twice each, with Callouts' renders counted:

| camera                                     | main                  | after                 |
| ------------------------------------------ | --------------------- | --------------------- |
| still (`{}`)                               | 1 render; 2.1, 2.2 s  | 1 render; 2.0, 2.4 s  |
| framing figure and labels, pad 1.2         | 2 renders; 3.9, 4.7 s | 1 render; 1.9, 2.2 s  |
| framing figure and labels, default pad 0.6 | 2 renders; 6.6, 6.4 s | 2 renders; 4.5, 5.0 s |
| framing the figure alone                   | 2 renders; 3.8, 6.0 s | 2 renders; 3.2, 3.4 s |

Each camera's layout and warnings are the same on main and after.

- **The default pad keeps the second pass.** A camera framing the labels themselves with the default pad of 0.6 leaves the bottom row in the captions band: the captions take 1.1 at the bottom (`CAPTION_ROOM`). The first layout does not meet that room, so Callouts lay out again, rightly.
- The time saved under it, 6.5 s to 4.8 s, is the machine's load (60 to 120), not the change: both draw twice.
- The knee still warns there that the captions cover the labels, 0.77 from the bottom, as on main. The camera's pad sets that margin, not Callouts.

**The jaw's "Temporal bone".** Neither change moves it: after, the jaw has 6 warnings and leaders 27.1 long, the temporal leader 5.84, as before. Pinned to each side in turn:

| side                 | jaw's warnings | total length | temporal leader |                                 |
| -------------------- | -------------- | ------------ | --------------- | ------------------------------- |
| left                 | 6              | 19.3         | 1.76            | runs through the occipital bone |
| above                | 6              | 20.3         | 2.66            | runs through the parietal bone  |
| below (the search's) | 6              | 27.1         | 5.84            | clear                           |
| right                | 7              | 27.1         | —               | refused there; stands below     |

- **Every shorter way crosses another bone.** The search ranks what misleads before length, so a long leader that runs clear beats a short one through the occipital. Length breaks ties only.
- On the left the jaw would have the same 6 warnings and 8 less leader. One of those warnings would be the temporal leader pointing at the occipital too.
- Weighing length against a crossing would be a new judgment, and none is made here.

**The corpus now holds 244 layouts.** The snakes and lizards (`Serpent`, striking; `Reptile`, threatening) and the insects and arachnids (`Insect`, alert; `Arachnid`, threat) are laid out at rest and in their other mood.

- A species draws some parts only in some moods: a cobra's fangs as its mouth opens, a komodo's teeth. Callouts refuse a label to a part that is not drawn. Where they do, the corpus drops the parts not drawn (`drawnParts`) and lays out again.
- That check runs under a scene of its own name. Run under the measured scene's name, the stills cache handed the measured layout the check's, and it timed at about 15 ms.

**Measured**, the 244 layouts. Before is main (322e4661 and the species merged since: 5764af55, 20416fab); after is this change on it.

|                                  | before (main) | after  |
| -------------------------------- | ------------- | ------ |
| warnings                         | 552           | 536    |
| leaders through a part (warned)  | 470           | 468    |
| a part that cannot be seen       | 68            | 54     |
| a leader through a label's words | 9             | 10     |
| leaders crossing                 | 8             | 8      |
| labels off the camera            | 1             | 1      |
| total leader length              | 3118.8        | 3116.1 |
| leader length within other parts | 494.8         | 496.4  |

- **18 layouts changed:** 13 have fewer warnings, none more.
  - Eleven lose a "cannot be seen" each: back_muscles (two), brain_deep_top, eye_nerves, lower_leg_side, lower_limb, lower_limb_side, male_reproductive, muscles, muscles_back, prostate, shoulder_muscles_back, skeleton_side, the bold jumping spider at rest.
  - back_muscles and lower_limb_side each trade one for a leader through a part.
  - nile_crocodile at rest goes from 8 warnings to 4. "pattern" and "tail" move to the left, "scutes" below, and four leaders no longer cross the body.
  - skeleton: 6 warnings each way. One leader through a part becomes one through a label's words, and the leaders are 2.5 shorter.
  - cow afraid, the emperor scorpion at rest and the tarantula at rest move with no change in warnings.
- **Contact sheets.** Every changed layout, dark and light, is drawn beside main's. The crocodile and the jumping spider read better. back_muscles is denser at the top, where "Lower jaw" now stands. The rest are about even, the change most often a dot moved along its part.
- **The one camera warning** is still bald_eagle at rest, the dot on the tail in the captions band.
- **The arthropods,** at rest and in their other mood, warn 24 times on main and 23 after. Most of their warnings are leaders across thin legs and antennae, and "cannot be seen" for fangs and chelicerae the figure draws under its own head.

**Time.** One full run each, with the machine's load average between 60 and 120:

|       | total | median | 90th percentile | 99th | slowest                  |
| ----- | ----- | ------ | --------------- | ---- | ------------------------ |
| main  | 962 s | 1.69 s | 9.7 s           | 37 s | 56 s, brain_arteries     |
| after | 829 s | 1.21 s | 9.9 s           | 25 s | 31 s, pulmonary_alveolus |

The pricing reads each part's outline points once per layout, lazily, and caches what shows of each part and whether a dot always hides it.

**Tests** in `callouts.test.ts`, each failing on main:

- "Callouts keep a leader's dot off all that shows of its part": a small bone under a muscle, with only an arc of its edge in sight. Before, the dot stood on the arc and the check warned that the bone cannot be seen.
- "Callouts lay out once under a camera that frames them, where the labels fit", with Callouts' renders counted:
  - a camera framing the figure and its labels draws them once (before, twice);
  - one framing the figure alone, with a long label the framed view leaves out, draws them twice, the second time in the framed view.

host-local's causes test passes. This change brings no new non-prop warning to a label set, so the "makes room for" clause is still reached by no test (see "at merge", above).

**Still weak:**

- **A dot larger than its part.** Toe and finger bones, a fly's eye: the dot covers the part wherever it stands. That is the dot's size, not its place.
- **The framing camera's default pad** leaves labels it frames in the captions band (above).
- **The jaw** (above).

## 2026-12-15: a framing camera keeps the captions band clear, and a dot no wider than its part (#240)

The review settled the three points left open above.

**The jaw: what misleads weighs before length, by principle.** A leader through another bone points at both bones; a long leader that runs clear points at one. So the search ranks what misleads first, and length only breaks ties between layouts that mislead alike. The jaw's "Temporal bone" keeps its long leader from below, and that is the answer, not a gap.

**A framing camera keeps the captions band clear.**

- **Before**, a camera that framed nodes zoomed until the subject and its "pad" filled the whole frame. With the default pad of 0.6 and less than 1.1 of it below, the bottom of the subject stood in the captions band. knee_joint, framed with its labels, warned that the captions covered them, and it drew Callouts twice, because the first layout did not meet the framed room.
- **Now** the subject and its pad keep to the room `fit` leaves a Column, whatever the pad (evaluate.ts, `framing`):
  - `CAPTION_ROOM` at the bottom and `EDGE_ROOM` at the other edges, measured on screen;
  - `FIT_INSET` short of those, as strokes reach past a layout box.
    The pad is room for the subject to breathe; the captions band is never the subject's.
  - The room's middle stands above the frame's, so a framed subject sits above the frame's middle, by half of what the captions take past the top margin.
  - A center the camera gives is kept, and its zoom is the closest at which the subject stays in the room on every side.
- **The check measured the edge margin in scene units.** It took `EDGE_ROOM` whatever the zoom, while it took the captions band and Callouts took both margins on screen. Under a camera at zoom 3.6, a subject 0.25 from the top of the screen warned that it sat "0.07 from the top edge; leave at least 0.25". The check now measures the margin on screen as well: `EDGE_ROOM` divided by the zoom, the same as Callouts' room. At zoom 1, nothing changes.

knee_joint, measured in turn on main and after, twice each. The machine's load average was over 100, so the times vary up to threefold:

| camera                                     | main                                                            | after                             |
| ------------------------------------------ | --------------------------------------------------------------- | --------------------------------- |
| still (`{}`)                               | 1 render, 7 warnings; 3.1, 5.9 s                                | 1 render, 7 warnings; 4.8, 5.1 s  |
| framing the figure and labels, default pad | 2 renders, 8 warnings (captions cover the labels); 10.8, 14.5 s | 1 render, 7 warnings; 6.4, 3.7 s  |
| framing the figure alone                   | 2 renders, 8 warnings; 7.8, 3.6 s                               | 2 renders, 7 warnings; 9.7, 6.1 s |

- Framed with its labels, the knee is now laid out once, the same layout as under the still camera, and no warning names the captions.
- Framed alone, the labels must be laid out again in the view, which leaves them out the first time. That second layout warns once less than on main.

**Goldens that moved, each because the frame was wrong:**

- zoom.test.ts, twice: a circle of radius 1 framed with a pad of 0.2 took zoom 9 / 2.4, filling the 9-tall frame. Its bottom stood 0.75 from the bottom of the screen, in the captions band. It now fills the room above them: (9 − 1.1 − 0.25 − 0.16) / 2.4.
- evaluate.test.ts, "the camera frames a part of a node": a point framed at zoom 3 was centered in the frame, which is below the room's middle. It now stands at the room's middle, 0.85 / 2 / 3 above the frame's center.
- lint.test.ts, "a close-up still warns of its subject cut off": at zoom 4, a dot 0.1 from the view's right edge warned to "leave at least 0.25". On screen it stands 0.4 from the edge, clear of the margin. The case now stands 0.05 from the edge, 0.2 on screen, and warns to leave 0.06; the old place is asserted clear.

**A dot no wider than its part.** A dot that hides all of its part points at nothing.

- **The rule.** A leader's dot keeps the radius the labels set, but no more than a third of its part's narrowest width (`DOT_SHARE`, callouts.ts, `dotOn`). It is never less than the leader's width, so the dot is at least twice the line's width and still reads as a dot.
  - The narrowest width is measured as calipers would: across the points the check samples the part by, every 15 degrees, plus the width of its strokes.
  - It is one size per part, wherever the dot stands on it. Draw, the search's pricing of a dot that hides its part (`Drawing.dotsOf`) and the check all see the same dot.
- **A defect it found:** spine_side's T12 and great_vessels sample outline points with no position (NaN), from a degenerate path segment. The width skips them. The check's own sampling (`unseen`) still takes such points, which no fill covers, so it reads them as seen. That is left as found.

**Measured**, the 244 layouts. Before is main (97ff3b04), the run recorded in the entry above; after is this change. The corpus's camera is still, so the camera change moves none of them.

|                                  | before (main) | after  |
| -------------------------------- | ------------- | ------ |
| warnings                         | 536           | 526    |
| a part that cannot be seen       | 54            | 40     |
| of them, hidden by Callouts      | 28            | 17     |
| leaders through a part (warned)  | 468           | 471    |
| a leader through a label's words | 10            | 11     |
| total leader length              | 3116.1        | 3116.4 |

- **The toe, finger and other small bones** that Callouts hid went from 10 to 5. Freed: two in muscles_side (a ring finger's middle phalanx, a fourth toe's distal phalanx), a ring finger's distal phalanx in muscles, the scaphoid in muscles_back, and a little toe's distal phalanx in skeleton_side.
- **Still hidden:** the pisiform in muscles, three in lower_limb (the sesamoid, a little toe's proximal phalanx, a fourth toe's middle phalanx) and the navicular in skeleton_back. Each is 0.012 to 0.037 wide at its narrowest, narrower than a dot at its floor (0.05 across), and narrower than two leaders side by side. At that size the part needs a closer camera or a magnifier, which the check's warning says.
- **Others freed:** a disk and a vertebra (muscles, trunk_muscles), splenius cervicis, vastus medialis, the inferior nasal concha, and the gecko's and the iguana's nostrils (0.001 wide at their narrowest, two slits).
- **22 layouts changed:** 12 have fewer warnings and 2 more.
- **Worse: nile_crocodile at rest, 4 warnings to 8.** It is back to the layout it had before the dot pricing.
  - Pinned to the sides the search found last time, it has 4 warnings under this code too. So the better layout is still the cheaper one; the search does not reach it from either of its starts. The 4 found last time was the path the pricing happened to open.
  - The search's starts are the weak point: a layout that differs in many labels' sides at once is reached by neither single moves nor pairs.
- **Also worse:** lower_limb, 9 to 10. The sesamoid's label moves to the far side, its leader through two metatarsals and the fibula, and its part is still hidden.
- **The contact sheets.** Every changed layout is drawn beside main's, in dark and light.
  - Cleaner: back_muscles, skeleton_side and muscles_back.
  - Worse to the eye: the crocodile; the emperor scorpion at rest, with one warning fewer but "abdomen" and "near second leg" on long leaders across the body; and the iguana at rest, where "eye" tangles with "head" and "ear".
  - The rest move a dot or a leader slightly.
- **Time**, one full run each: total 829 s → 631 s; median 1.21 s → 1.24 s; 90th percentile 9.9 s → 5.9 s; slowest 31 s → 31 s (renal_corpuscle). The load varied, as above.

**Tests**, each failing on main:

- callouts.test.ts, "a part narrower than a dot takes a dot it shows round": a toe bone 0.06 across beside a long bone. Before, the toe's dot, 0.08 across, hid it and the check warned. Now its radius is the leader's width, and the long bone's dot is whole.
- evaluate.test.ts, "a camera that frames nodes keeps them clear of the captions band, whatever its pad": a disk framed by default, with no pad, and about a given center. Before, with no pad, it stood 0.00 from the bottom of the screen.
- The goldens above.

**Still weak:**

- **The search's starts.** The crocodile shows a better layout that neither start reaches, and small changes in cost tip it between the two.
- **Parts narrower than a dot at its floor,** above.
- **Outline samples with no position,** above.

## 2026-12-15: the search reaches the cheaper layouts its own cost prefers; outline samples with no position (#240)

The entry above found the search's starts the weak point. Pinned by hand, the crocodile at rest has a layout costing 3 (4 warnings) under that very code, but the search returned one costing 6 (8 warnings). The scorpion and the iguana at rest showed the same thing. This round finds what was missing in each named case and adds it to the search.

**What each case lacked:**

- **The crocodile at rest.** The first search did reach cost 3. But its leaders to "pattern" and "scutes", parts scattered in pieces over the body, ended together at the tail's tip. `piecesApart` then gave each a piece apart and laid the labels out again from scratch, and that layout cost 6 and was always kept. The cost never weighed ends lying together, so the search could not trade them against anything.
- **The iguana at rest** (eye, head, ear tangled) and **the scorpion at rest**: a layout that differs in three or more labels' sides at once. Single moves (`resolve`), the restart from each label's nearest clear place, and pairs trading sides all stop short of it. Pinned to main's sides from before the dot pricing and resolved, each costs less than what the search returned.
- **lower_limb's sesamoid**: two labels trading sides, at 16 labels, where pairs were tried only up to 12.

**Starts tried that did not help:** a start from each label's anchor side (left half left, right half right, top row above) duplicated the first choice almost everywhere, since `firstChoice` already takes the anchor's side where its leader runs clear. Seeding the second, pieces-apart layout with the first's sides gave the crocodile 6 again. A move that slides a run of adjacent labels together was not tried: the kicks reached every named case without it.

**What changed** (callouts.ts):

- **Kicks** (`kick`). After the restart, each label, those that mislead most first, moves to each other place that runs clear alone (its sides' own places, or inside). The rest settle round it for one round of `resolve`, and the first layout that reads better is kept; up to `KICK_PASSES` (3) passes. This reaches a layout several labels away, which neither one move nor a pair does.
  - Bounded in layouts arranged, not wall time, so it is the same on every machine: the kicks spend at most `KICK_SHARE` (half) of the layouts the search arranged before them, and the inner round stops at the same count (`resolve`'s `until`).
  - For up to `RESTART_UP_TO` (16) labels, like the restart.
- **Pairs up to 16 labels** (`PAIRS_UP_TO`, was 12): at most 120 more layouts, a few hundredths of the search's work on such a figure.
- **Ends together weighed where they are kept apart** (`spreadOut`). Where the first layout's leaders to scattered parts end together, two layouts now compete:
  - as before, each label given a piece apart and laid out again (`piecesApart`);
  - the first layout settled with ends lying together priced (+1 to each label, as a crossing is), its labels moving one at a time until their nearest pieces lie apart (`Item.apart`, `layOut`'s `from`).
  - The settled one stands only where it misleads less; on a tie the pieces apart stand, which spread the leaders along the figure (the tissue test).
  - **Tried first and dropped:** pricing ends together in every layout. On the tissue fixture it set the three cell labels just over a line apart, bunched together, with leaders 0.8 apart, so `piecesApart` never fired. Spreading them along the strip reads better. A fresh third search in place of settling cost renal_corpuscle 8 times its time on main.

**Outline samples with no position.** Last round found parts of spine_side and great_vessels sampled at points with no position (NaN). The first one traced in spine_side is the shadow mark `f/scaphoid/shadow`.

- **The source** (region.ts, `outlinePoints`): a closed ring whose last point repeats its first has a segment of length 0. Where the walk's carry left exactly a step to go at that segment, it sampled at `t = 0 / 0`. A 0.02 × 0.03 rectangle closed on its first corner is enough to show it.
- **The fix:** a segment of no length is skipped; there is no way along it to sample.
- **Its effect:** the check samples every part by `outlinePoints`, and a NaN point lies under no cover, so a part wholly hidden was read as partly seen. The test "a part wholly under another is found unseen, its outline closed on its first corner" fails on main for this reason. Callouts' own filter for such points in the dot's width (last round) is removed, since nothing produces them now.

**Measured**, the 244 layouts, one run at a time on a machine whose load average stayed between 50 and 120. Before is main (de265165): this run reproduces the entry above's layouts exactly.

|                                  | before (main) | after  |
| -------------------------------- | ------------- | ------ |
| warnings                         | 526           | 498    |
| leaders through a part (warned)  | 460           | 440    |
| crossing leaders (warned)        | 8             | 2      |
| a leader through a label's words | 11            | 10     |
| a part that cannot be seen       | 40            | 40     |
| total leader length              | 3116.4        | 2920.4 |

- **118 layouts changed:** 21 have fewer warnings, 6 have one more, and 91 have as many. Of those 91, 87 are shorter, and 3 longer (arm_arteries, leg_muscles, portal_triad).
- **The named cases:**
  - nile_crocodile at rest: 8 → 4, the 4 of before the dot pricing.
  - green_iguana at rest: 4 → 3, eye, head and ear in order up the head.
  - emperor_scorpion at rest: 4 → 3. Leg labels in order below, "abdomen" from above on a short leader.
  - lower_limb: 10 → 9, the sesamoid's label on its near side on a short leader.
- **Also fewer:** liver_vessels 4 → 0, brain_arteries 14 → 10 (each side's arteries on its side), segmental_bronchi and monarch_butterfly alert 2 → 0, foot_side and green_iguana threatening 2 fewer, and coronary_arteries (front and back), eye_muscles_side, jaw, knee_joint, leg_arteries (front and back), neck_muscles, skeleton_side, wrist and ball_python striking one fewer.
- **One more warning, and why.** Each is a layout the search's cost prefers that the check counts as worse. To the eye:
  - **Worse:** common_green_darner at rest. "thorax" comes from above, its leader through the far forewing, in place of one crossing.
  - **Worse:** renal_corpuscle. Its labels spread round the corpuscle, with longer leaders.
  - **Mixed:** eye_angle. Schlemm's canal's long leader across five parts is gone, but its label above now stands where "Sclera"'s leader runs through its words.
  - **Mixed:** skeleton_back. "Right navicular" stands in by the shin.
  - **Even:** brain_inside (midbrain and pons from below untangle the left fan, but the aqueduct's leader nears another label's words) and muscles (a foot label changes sides).
- **The contact sheets**, every changed layout beside main's in dark and light, were drawn and looked at.

**Time.** The corpus now records each layout's processor time as well as its wall time (`cpu`, callouts-corpus.ts). On this machine, other sessions' work made the wall time say more about them than about the layout.

| processor time  | main                     | after                                  |
| --------------- | ------------------------ | -------------------------------------- |
| total           | 366 s                    | 522 s                                  |
| median          | 0.94 s                   | 1.00 s                                 |
| 90th percentile | 3.7 s                    | 5.4 s                                  |
| 99th percentile | 9.3 s                    | 16.1 s                                 |
| slowest         | 13.0 s (renal_corpuscle) | 25.4 s (brain_arteries, 8.4 s on main) |

- Per layout, after over main: median 1.29×, 90th percentile 1.68×, at most 3.0× (brain_arteries). Eight layouts take over 10 s of processor time, against one on main.
- The bound, in layouts arranged:
  - The kicks add at most half of the base search's work, plus one round.
  - Pairs add at most 120 layouts.
  - Where leaders end together, the settled layout adds one `resolve`, and the pieces-apart layout is not kicked.
- **An earlier version** kicked every layout and searched the settled layout afresh. renal_corpuscle then took 113 s of processor time: its kicked first layout brought ends together, where main's did not, and set off both later layouts. Weighing ends together in the kicks, and kicking only the first layout, brought it to 21.6 s.

**Tests**, each failing on main:

- callouts.test.ts, "the labels of the liver's vessels, laid out alone, mislead nowhere": liver_vessels at story size. On main, four leaders ran through other vessels; now none do.
- callouts.test.ts, "a part wholly under another is found unseen, its outline closed on its first corner", above.
- The tissue test, "their leaders end on pieces of their own parts, spread along the figure", held throughout, and caught the first design above.

**Still weak:**

- **The cost and the check count differently.** The cost adds 1 for each part a leader runs through, and 1 to each of two crossing leaders. The check warns once per leader and once per crossing. Now that the search reaches lower costs, six layouts end with a warning more, two of them worse to the eye (the darner and renal_corpuscle). Pricing each as the check counts it is the next step.
- **Time** on the largest figures: brain_arteries takes 25 s of processor time, three times main's.

## 2026-12-15: a layout priced as the check counts, made once a change in every viewer, and its work bounded (#240)

The entry above left two things weak: the cost and the check counted differently, and the largest figures took longer. The search's layouts had also never been timed where readers wait for them. This round prices a layout by the check's own count, finds where each host lays out, and bounds the work.

**Priced as the check counts.** `Arranged.cost` is now the number of warnings the check would give: one for each leader through other parts, however many; one for each that runs along the edge of parts it does not run through; one for each crossing of two leaders; one for each label's words struck; one for each part dots hide; one for each label out of the view, in a neighbor's way, or off the side it was given. Labels off the camera still weigh before all of it. Layouts with the same count are told apart, in turn, by:

1. **Words struck.** The check weighs a leader through words the same as one through a part, so the cost does too. But words struck cannot be read, so of two layouts with as many warnings, the one striking fewer stands.
2. **What misleads unwarned:** a leader passing another's dot; ends of scattered parts lying together; a leader running over more than half the figure's length inside it, out of its far side (`farAcross`); and a spot off the columns whose leader is warned of all the same.
3. **How many parts the leaders cross.** A leader through six parts draws one warning, as one through a single part does.
4. **Length,** as before.

**The count alone was not enough.** A label warned of wherever it stands costs 1 in every place, so the search had no place cheaper to try and left it. eye_angle's "Limbus" ran through six parts that way, where main's runs through one. Each part crossed now adds a thousandth to what a label costs, too little to outweigh any warning. The honey bee alert, a warning worse under the plain count, came back no worse than main.

**Two misreadings the count cannot see,** found by eye once layouts with the same count were free to differ:

- **A leader across the whole figure.** The darner's "compound eye" was named from beyond its tail: one warning, as a leader that clips the part beside it. It now loses to any layout with as many warnings and none such. It adds half a warning to what its label costs, so the search tries to move it (`FAR`). Counted as a whole warning, it lost four warnings elsewhere. Priced also among the places a label starts from, it reordered the search and undid the double slit's level leader (#191), so it is priced only in layouts. The owl's, the butterfly's and the tarantula's long leaders came in with it.
- **A spot that gains nothing.** A spot near a part, off the columns, is for a leader that would mislead from them. skeleton_back's "Right navicular" stood by the shin with its leader warned of all the same, only because that was shorter. Such a spot now loses to the column.

**Tried and dropped:** trading parts crossed against length, and charging every spot off the columns a fixed length. Both left the named cases as they were, and the honey bee alert went from 3 warnings to 5.

**Measured,** the 244 layouts, before being main (de265165):

|                                  | main | this round |
| -------------------------------- | ---- | ---------- |
| warnings                         | 526  | 467        |
| a leader through a part          | 460  | 420        |
| two leaders crossing             | 8    | 8          |
| a leader through a label's words | 11   | 1          |
| a part that cannot be seen       | 40   | 35         |
| a leader along an edge           | 6    | 2          |
| leader length in all             | 3116 | 2969       |

143 layouts changed: 39 have fewer warnings, 3 have one more. Warnings in the named cases, main then now: the crocodile at rest 8, 4; the iguana at rest 4, 3; the scorpion at rest 4, 2; lower_limb 10, 6; liver_vessels 4, 0; brain_arteries 14, 9; the darner alert 2, 1. The darner at rest 1, renal_corpuscle 4, eye_angle 5, skeleton_back 7 and skeleton_side 1 have as many as main.

**Where layouts are computed, and how often.** Every host draws with the same evaluator, and Callouts lay out inside it.

| host                                          | where it lays out                                                                                                                              | limit                                                         |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| the viewer window beside Claude Code          | on the reader's computer, on the page's main thread                                                                                            | none: the page holds still meanwhile                          |
| the MCP app view in Claude                    | the same bundle, in the app's frame. The standard components run natively; only a session's own go through the interpreter (viewer library.ts) | none                                                          |
| the hosted player, an embed, an exported page | the same bundle, on the reader's device                                                                                                        | none                                                          |
| the check, a frame, a film                    | the engine: a child process locally, a Dynamic Worker when hosted                                                                              | 60 s a job locally; 30 s of processor time a call when hosted |

So a layout is computed at play time, on the reader's device, in every viewer. It is kept in memory only (evaluate.ts, `stills`: 32 scenes a library, by scene, params, pictures and assets). A replay in the same page finds it; a new page, or a new reader, lays out again.

**The larger defect: the viewer laid out in every frame.** The Player hands the evaluator tables of the nodes blending and moving in every frame, empty once the changes are done. The evaluator took any table, even an empty one, for a picture caught mid-change, and kept nothing. So a story with Callouts searched for its layout again in each frame it played, at rest or not, and a film did so in each of its frames.

- **Now made at rest on both sides of a change,** and kept (evaluate.ts, `steadyFor`). The Player also passes the scene as it stood before the changes (`EvaluateOptions.before`). Mid-change, labels travel from the one layout to the other, as they already did for an animate. Labels follow the change of the node they name (`changeOf`), so they keep with a figure that moves while something else moves at its own pace.
- **What it costs now,** measured with the Player:

  | liver_vessels, 16 labels, processor ms a frame | main         | now: first frame of a change | now: the rest |
  | ---------------------------------------------- | ------------ | ---------------------------- | ------------- |
  | labels added                                   | 1,300–1,500  | 1,447                        | 19–100        |
  | the figure moves                               | as above     | 928                          | 27–54         |
  | the figure grows                               | as above     | 839                          | 29–95         |
  | fewer labels                                   | not measured | 172                          | 13–88         |

- **Still laid out for each value:** a param the reader drags, and a relaxing param as it drains. Each picture there has a value not drawn before, at rest. Neither was changed.

**The same layouts, found with less work.** None of these changes a layout, checked over the whole corpus:

- A part's axis, its points for an inside label, and where a leader leaves it toward a given point are measured once.
- Whether a place inside runs clear of the drawing is found once per place.
- The shapes around a leader's start are found once per start.
- Outlines are boxed in runs of 16 edges, so a short leader skips the far runs of a long vessel (outline.ts, `forEachNear`). The check uses these too.

**The budget.** One layout may do 15,000 units of work in all, over its first search, kicks, pairs, and second layouts (callouts.ts, `BUDGET`). A unit is one new leader route measured against the drawing, and a layout arranged counts three. Then it keeps the best found. The count is the same on every machine, so the check sees the layout the reader does.

- **Why not layouts arranged alone:** that count says little about time. One arrangement took from 1 to 30 ms, by how much is drawn near the leaders. Routes and arrangements together follow it more closely, though a route through dense vessels still takes several times one through bones.
- **Why 15,000:** the most any layout asked for was 23,788 (foot_side). At 9,000 and at 12,000, foot_side ended with more warnings than main. At 15,000 no layout had more warnings than without a budget, measured before the far leaders and spots were priced.

- **It stops 10 of the 244 layouts** (brain_arteries, brain_inside, foot_inner, foot_side, komodo_dragon:rest, skull, skull_side, western_diamondback_rattlesnake:rest, western_honey_bee:rest, western_honey_bee:alert).

**The time of a layout,** processor time on this computer, main and this round measured in turn under the same heavy load:

|            | median | 90th percentile | 99th  | slowest                  | all 244 |
| ---------- | ------ | --------------- | ----- | ------------------------ | ------- |
| main       | 0.92 s | 4.2 s           | 9.8 s | 14.0 s (renal_corpuscle) | 410 s   |
| this round | 0.30 s | 1.4 s           | 3.4 s | 3.7 s (arteries)         | 133 s   |

**Each host's worst case** in the corpus:

- **A viewer, wherever it is:** 3.7 s of this computer's processor, once for each change of the scene, with the page still meanwhile. Main's was 14.0 s in every frame. Not measured on a phone, which is slower.
- **The check, a frame or a picture:** 4.1 s for the layout and the check together, against 14.9 s on main; the hosted limit is 30 s of processor time, and the local one 60 s.

**Did the fairer cost make the search cheaper?** Not by itself: the total was the same before the work was saved (522 s, then 526 s), though brain_arteries fell from 25 s to 17 s. The saved work is what made it cheaper.

**To the eye,** every changed layout beside main's:

- **The three with a warning more:** prostate_inside reads better, its labels in two level columns with leaders a quarter shorter in all. The tarantula at rest is even: "near first leg" and "fang" stand in one column. upper_limb is mixed: shorter leaders, but "Ring finger's tip bone" crosses the middle finger.
- **The defects named in review are gone:** in eye_angle no leader runs through Schlemm's canal's words; skeleton_back's "Right navicular" is in its column; the darner's "thorax" comes from the right, past the forewing.
- **Longer, with fewer warnings or as many:** the scorpion's "near fourth leg", brain_inside's "Mammillary body" and the plaice's "gill cover" run further than on main.
- **brain_arteries still has one label struck,** "Left posterior cerebral artery".

**Words that read on what lies beneath them.** A label set inside a figure was drawn in the theme's ink. Figures in their true colors (`trueColor`: anatomy and animals) stay as they are in both themes, while the ink goes from pale to dark. So in the dark theme "breast" on the barn owl, "Cornea" and "Lens" in the eye, and labels on a nautilus's cream shell were pale on pale; on a black spider the light theme's would be dark on dark.

- **What was chosen:** contrast, not price. In the corpus 17 labels in 12 layouts lay on a fill their ink would not read on; 15 took dark ink, 2 pale, and none needed a halo. An inside place is where a label goes when every way out misleads, so pricing it away would trade words that only needed another ink for leaders that mislead.
- **How:** once laid out, each label reads the fills beneath its words at 27 points, composited as drawn, in both themes (`Drawing.groundsOf`, from `InkMark.paint`). Its own ink stays where it has 3:1 in both. Otherwise it takes pale or dark ink, whichever reads better, the same in both themes; where neither has 3:1, over a ground of both, its own ink with a halo (`toneOf`). A color the author gave is kept, with a halo where it would not read. A `halo` the author set is left alone.
- **It moves no label:** it is decided after the layout, and kept with it.

**Tests,** in callouts.test.ts, each failing without its change:

- "the viewer makes a choice once for a scene held still, and once for each end of a change of props, not in every frame".
- "a label whose leader is warned of wherever it stands takes the way through the fewest parts".
- "a label warned of wherever it stands does not go to the far side of a long figure".
- "on a pale body, as a nautilus's shell, in the dark theme" and "on a dark body, as a black spider's, in the light theme", with a striped wall and an author's color beside them.
- "labels keep with a figure carried to a new place, laid out before it sets out and where it lands" guards the new travel; labels kept with a moving figure before, at a layout a frame.

**Still weak:**

- **Every viewer searches for each layout on the page's main thread,** which holds still meanwhile. The entry below takes this up.
- **Which layout the search finds among equals is still partly luck:** it stops at the first that misleads nowhere, and a change in the order places are tried moves it. A settling pass by length alone would not do, since an inside label's leader is always the shortest.

## 2026-12-15: a reader's page is not held for a layout; the search is made in steps (#240)

The entry above left each layout to be found on the reader's main thread, with the page still meanwhile, and proposed sending the engine's layout with the beat. This round measured first, and chose otherwise.

**Where a page lays out,** measured by playing stories through the Player and Playback under Node. Times are processor time on this computer under heavy load (load average 110–570), so they vary by a third between runs.

| what                                                                                    | layouts                                           | time held before             |
| --------------------------------------------------------------------------------------- | ------------------------------------------------- | ---------------------------- |
| the seed story with Callouts (protein-dialog, 3 labels), the only one in the repository | 1                                                 | 6 ms                         |
| a story of three changes on heart, 6 labels                                             | 3, each in the frame its change begins            | 188, 196, 191 ms             |
| the same on eye_angle, 8 labels                                                         | 3                                                 | 479, 303, 171 ms             |
| the same on liver_vessels, 11 labels                                                    | 3                                                 | 761, 629, 457 ms             |
| dragging a param the figure or a label's part reads                                     | 1 a value                                         | 280–350 ms (heart, 8 labels) |
| grabbing a node that drags a param (the viewer traces its path at 49 values)            | 49 at once                                        | 14.5 s (heart, 8 labels)     |
| a relaxing param, as it drains                                                          | 1 a frame                                         | as a drag                    |
| a running clock                                                                         | 2 a layout, one of them for a later picture       | twice one                    |
| seeking, replaying                                                                      | none, when the page has drawn that picture before |                              |

So a story of small figures is not held at all, and a figure with many labels holds the page at each change. The worst case was not the one named: taking hold of a node beside a labeled figure held the page for 14 s.

**Does the check find what the viewer needs?** In all of those stories, yes: the same keys and the same choices, 3 of 3 each, from the same build. Serialized, a layout is 0.3–1.1 KB and a story of two beats 1.2–3.2 KB. The two differ where the reader moves a param, where a param relaxes, and where the build differs.

**What was chosen: the same search, in steps.** Callouts' search is a generator that stops at each label, choice and leader way it tries (steps.ts).

- **An engine runs it through,** so a check, a frame and a film do what they did.
- **A viewer runs it 8 ms at a time,** as tasks of its own, with the page drawing and hearing its reader between. Until it is done the picture is pending, as one whose font is still loading: what is on screen stays, and the picture is drawn whole. The voice, the caption and the playhead go on.
- **While a turn plays, the searches of its later changes are made ahead** (`Player.ahead`), then those of the next turn. A page no one plays searches only for what it shows.

Both run the same code on the same drawing, so they find the same layout, and the slice decides only when. The search's count of work is now each layout's own, as several may be under way.

Why not the others:

- **Sending the engine's choices with the beat.** They would be right only for the build that made them. The scene package's drawing code changed in 203 commits in 8 days, and main deploys itself, so a stored choice would be stale within hours. It would not serve a param the reader moves, a relaxing one, or a story stored before. So a viewer would need a search that does not hold the page in any case. What it would then add is a shorter wait, at the price of a stored format, its checks and a larger payload.
- **A worker.** The hosted story frame's policy allows none (`STORY_CSP`: `default-src 'none'`), and a worker would need its own copy of the bundle, the fonts and the session's components.
- **A search cut short at a deadline.** Each machine would show another layout.

**Staleness does not arise:** nothing is stored or sent. A story of any age is laid out by the build that draws it, as before. No payload, tool answer or manual page changed.

**Rules it needs:**

- **A search reads the drawing as it stood** when it was asked for. The evaluator stops there, so nothing drawn after it is seen.
- **No search begins while a font or figure is loading:** it would search a drawing that will change, under a key that does not say so.
- **The picture that waited is drawn first,** before a newer one. A dragged or draining param gives each tick a picture with a search of its own, and waiting for the newest would show none.
- **A picture no one sees searches for nothing** (`Player.without`): the path of a dragged node, and the tones of a film.
- **A picture's searches are kept together,** the latest 16 pictures'. It is drawn again after each search, so one let go before the last is made would be made again. A cap of 64 searches, counted one by one, never drew a picture that needed more: a hundred searching nodes were still waiting after 500 searches, and now each is made once.

Two slips in the keys cost a second search of the same layout, and are mended: where an animate lands now keys as the scene at rest there, and a change with no table of pictures and assets now passes them. A cut between scenes also dropped what either side waited for; it carries it now.

**What it does to the page.** Two-beat stories played from the start, every stretch of work timed, with the clock run at this computer's speed and at a quarter of it, as a slow phone might:

|                                  | longest hold before | after       | picture waited          |
| -------------------------------- | ------------------- | ----------- | ----------------------- |
| heart, 8 labels                  | 0.51 s              | 0.07 s      | never                   |
| liver_vessels, 16                | 0.97 s              | 0.12 s      | never                   |
| arteries, 16                     | 3.1 s               | 0.17 s      | twice, 2.4 s at longest |
| heart, at a quarter of the speed | 1.3 s               | 0.35 s      | never                   |
| liver_vessels, at a quarter      | 3.9 s               | 0.46 s      | twice, 3.9 s at longest |
| arteries, at a quarter           | 11.8 s              | 0.12 s      | once, 9.1 s             |
| taking hold of a node by heart   | 14.5 s              | 0.43 s      | never                   |
| each value of that drag          | 0.28–0.35 s         | 0.02–0.03 s | the search's length     |

What is left of the holds is the drawing itself, its outlines measured and its leaders drawn for the first time, and not the search.

**Over the corpus,** now 346 layouts with the newer species, before and after with `--steps`, which searches in slices:

- **Drawn identically: 346 of 346,** by a digest of every mark to the last digit. Searched at once by the new code, as an engine does: 346 of 346 as well, with the same 548 warnings. The six crustaceans and the redrawn white stork, merged since: 14 of 14.
- **Held before,** the whole drawing with the check's warnings: median 253 ms, 90th percentile 1.3 s, slowest 4.2 s. **Held now,** the longest stretch of each: median 16 ms, 90th percentile 58 ms, worst 243 ms (neck_arteries).

**Tests,** each failing without its change: steps.test.ts in scene, searching.test.ts and turns.test.ts in viewer, drawn.test.ts in core. None runs in a browser, and the page itself was not timed in one.

**Still weak:**

- **The wait remains where a search has no head start:** the first picture of a scene that opens with its labels, a place seeked to for the first time, and a heavy figure on a slow device. The page answers, but the picture is late, up to the search's whole length. Choices sent with the beat could shorten that, on top of this, if readers are seen to wait.
- **A running clock makes two searches a layout,** one for a later picture.
- **Nothing is made ahead once the reader has set a param,** or while one relaxes: each picture then waits for its own search.
- **A node with versions under way, and a label whose part is not drawn at rest, are still laid out at once.**
- **The drawing of a large figure still holds the page** for up to a quarter of a second the first time.

## 2026-12-15: a leader ends where its part shows, not on a part drawn over it (#242)

**The defect.** On the Crustacean plan in profile, facing right, a label to `leg1` on the blue crab, the Dungeness crab and the fiddler crab ended on the claw's palm, which lies over the leg there. The check said nothing. The leader named the claw.

**Why it happened.** The issue said a leader aims at its part's middle. It does not, and the cause lies elsewhere:

- **Where the end is chosen** (`startOn`, `findStart`): on the line from the middle of the part's box toward the label, where that line leaves the part's outline, 15% back toward the middle of the shape it leaves (`INSET`). Nothing asked what is drawn over the part at that point. A crab's first leg runs under its claw's palm, so the line out from the leg's middle toward a label on the right leaves the leg under the palm.
- **Why nothing priced or warned of it.** A shape whose area holds a leader's start is read as the ground the part is drawn on, as a cell holds its nucleus. Since #240 a leader may cross that shape if it leaves by the short way (`longWayOut`). The palm held the dot and the leader left it by the short way, so the search counted the layout clear and the check forgave it. Nothing asked whether the holding shape lay beneath the part or over it.

It was not only crabs. Over the corpus, 349 leaders in 199 of 383 layouts ended on another part of their node:

- a bird's "body" on its breast patch;
- the clownfish's "body" on its eye;
- an anatomy label on a neighbor's light or shadow band.

**The rule.**

- **A leader ends where its part shows.** When the point `findStart` gives lies under another part of the same node (a later fill that hides what lies beneath it, `cover`), the end moves.
  - It moves to the point where the part shows well that is nearest the point it would have had. "Shows well" means at least half as deep within what shows of the part as its deepest point, so the dot is well inside the part and not at its edge.
  - Depth is a chamfer distance on a grid over the part's box (`Drawing.#depths`), fine enough to lay four cells across the part's narrowest fill, at most 64 cells along. Ties go to the first cell row by row, so every machine finds the same point.
  - A part whose middle shows keeps its old end wherever that end showed. Labels that were right stay where they were.
- **Nearest, not deepest.** A first version moved the end to the deepest point (or the middle, where the middle showed well), whatever the label's side. Over the corpus it did a little worse than the nearest point:
  - leaders through other parts and similar warnings plus leaders ending on another part, 765 against 755;
  - layouts worse than before, 10 against 7.

  The deepest point sends a label above and a label below to the same spot. The nearest keeps the leader short, on the side it was leaving by.

- **Found with the layout, at rest, and kept** (`Placement.seen`, `End.seen`). The point is kept as a share of the part's box, as a point set by `"at"` is, and read where the part is drawn in each frame. So the end does not jump as what lies over the part moves.
- **Inside labels:** of the points along a part an inside label may stand beside, those under another part are tried last.
- **The search and the check count the same thing.**
  - A leader whose first point still lies under another part (a pinned end, a piece, an inside anchor) costs one in the search (`blockedAt`, a blocker `how: "on"`).
  - The check warns of it with the label's prop: `labels[2].to`, or `labels[2].at` when `"at"` set the end.
  - In both, the covering part is no longer forgiven as the ground the part is drawn on.
- **What is kept as named:**
  - An anchor is the point its node names for itself, such as the middle of an eye, which lies under its pupil. It is kept and not warned of.
  - An end set by `"at"` or `"edge"` is kept, and warned of when it lies under another part.
  - A part nothing of which shows keeps its unseen warning, and gets no "ends on" warning.
- **Work:** the grid counts in the layout's work, one leader route for each 200 cells (`CELLS_PER_ROUTE`). Over five figures a cell took about 1 µs and a route about 215 µs.
- **Searched from the layout found before** (`spreadOut`). A search started afresh with the new prices could end worse than a layout it could reach. On the red swamp crayfish it ended at a layout it priced at 10, though main's layout, priced the same way, cost 5. So the labels are laid out twice:
  - First as before #242, the drawing read without what lies over each part (`Drawing.seeing` off).
  - Then that layout's choices are priced seeing what lies over each part. If every label's place comes out exactly as it was, no end of it lies under another part, and it stands as it is.
  - Otherwise the search starts from those choices and keeps the best it reaches (`layOut`'s `from`, which resolves from a start).

  Both passes share one work count and one budget, and both run in steps. The second pass gets what work the first leaves, so a figure that spends the whole budget keeps the first layout with its ends moved.

**Over the corpus,** 383 layouts: the 346 of #240's last entry, the crabs in profile and every crustacean labeling `leg1` alone, facing right, the cnidarians merged since, and each anemone seen from above, withdrawn, with its mouth labeled. Main (3a55056b) against this change, both with `--steps`:

|                                                                           | main               | this change |
| ------------------------------------------------------------------------- | ------------------ | ----------- |
| leaders ending on another part (the corpus's own measure, `endsOnOthers`) | 349 in 199 layouts | 147 in 106  |
| the check's warnings                                                      | 672                | 718         |
| warnings plus leaders ending on another part                              | 1021               | 855         |
| layouts better by that count / worse                                      |                    | 129 / 1     |

- **The crabs:** blue, Dungeness and fiddler `leg1` now end on the leg's tip, below the claw. The Dungeness crab's fourth leg no longer ends on its third, and the giant tiger prawn's third leg no longer ends on the antenna.
- **The anemones from above, withdrawn,** are drawn the same on main and with this change. The mouth's leader ends on the mouth's slit, the topmost mark there, in both. "mouth" is the Cnidarian's anchor, kept as named. Here I could not reproduce a leader to the mouth ending on the column; from the side, withdrawn, the anchor lies under the tentacles' buds.
- **The 147 left,** by the corpus's measure:
  - 31 are parts that cannot be seen, warned of as before;
  - 7 are warned as ending on another part;
  - most of the rest are anchors kept as named: "ear" 20, "eye" 14, "mouth" 8, "head" 6.
  - "legFar" (12, the primates) and a few others are read by the corpus script through clip paths, where Callouts and the check see nothing over the part.
- **Warnings rose by 46.** This is honesty, not new faults. A leader that ended on the part over its own was clear to the search and the check. Moved to where its part shows, it often has to cross that part to reach its label, and now says so. "Runs through" warnings went from 562 to 591.
  - Of the 45 layouts whose warnings rose, 42 had a leader ending on another part before.
  - In the great blue heron flying and the yellow fever mosquito at rest, the layout is drawn as on main, and the check newly warns of a leader that ends under another part where Callouts could not move it.
  - The third is the pancreas.
- **The one worse layout, the pancreas (0 to 1).** On main the left gastroepiploic vein's leader ended under the spleen's light and shadow bands, where the corpus's measure, reading clip paths, saw none. Priced seeing them, that end moves onto the vein, and its leader now crosses the spleen, warned of.
- **The search's start.** Searched afresh, as first written, this change left the crayfish at 11 (6 on main) and six other layouts one worse. Started from main's layout, none but the pancreas is worse:
  - the crayfish is at 6, as on main;
  - the brain's arteries, the foot from the side, the honey bee and the mosquito are at main's count;
  - the ear is at 0.

  The cost is some of the gain. Over the 367 layouts both versions measured, the fresh search reached 755 and the started one 779 (main 941).

- **Drawn differently:**
  - 163 of the 199 layouts that had a leader ending on another part;
  - 9 of the 184 that had none, down from 37 with the fresh search: the common octopus (twice), coronary_arteries, the hand, the hip muscles (front and side), leg_muscles_back, the pancreas and spine_side. In each, Callouts saw an end of main's first layout under another part that the corpus's measure missed, so the search went on from it. Their warnings are unchanged but for the pancreas.
- **Time.** Main and this change were timed in turn, alternating, three rounds over 29 layouts, each layout's median of three. The 29 are the 16 slowest, the 4 with the longest holds in the whole run, and 9 others: crabs, the lobster, the crayfish, the prawn, an anemone, the moon jelly, the cat, the clownfish and the hip muscles.
  - processor time: median 2.10 s on main and 1.99 s with this change, slowest 4.77 s (arteries) and 5.74 s (renal_corpuscle), 5% more in all;
  - the most above main: abdominal_arteries 2.35 s to 3.57 s, the giant tiger prawn 0.71 s to 1.22 s, the crayfish 0.86 s to 1.40 s;
  - the longest hold: median 41 ms and 38 ms, worst 140 ms (portal_triad) and 118 ms (abdominal_arteries). A single round's hold varies up to fourfold on this computer.

  Over the whole runs, made side by side and so slower: processor median 254 ms and 294 ms, worst 4.8 s and 6.1 s (renal_corpuscle).

- **Searched in steps or at once,** the marks are the same (steps.test.ts).

**Tests,** in callouts.test.ts. Four fail on main:

- a leader whose way out lies under another part ends where its part shows;
- an end set by `"at"` under another part is kept and warned of, naming the part over it and `labels[0].at`;
- the end is found at rest and holds while an animate slides the covering part away;
- the blue crab's first walking leg in profile is named where it shows.

One more fails with the search started afresh: the red swamp crayfish with every part labeled has at most 6 warnings and none of a leader ending on another part. It had 10 searched afresh and 5 on main, one leader hidden on another part.

Three pass on main and guard what must not change:

- a label whose way out shows keeps its end;
- an anchor under another part is kept and not warned of;
- a part wholly under another keeps its unseen warning.

steps.test.ts checks that limbs under arms are drawn the same searched in steps as at once.

Sheets, drawn with resvg in dark and light (`*.light.png`), are in the session scratchpad, not the repository: the crustaceans, the layouts worse with the fresh search and the pancreas, and the nine that changed with no leader ending on another part.

**Still weak:**

- **Two layouts where one was.** A figure with an end under another part is laid out twice, the second time from the first. A layout whose ends lie under another part takes up to half again as long, as abdominal_arteries does, though its search stays within the one budget, but for the two arrangements that price and start the second pass. The second gets only the work the first leaves. Started from main's layout, the search keeps less of what a fresh search found: 779 against 755 over the same layouts.
- **Only parts of the same node** are covered. A part of another node drawn over the labeled part is not seen as covering it.
- **Numbered badges** are not moved off a covering part.
- **Pieces and inside anchors.** A part drawn in scattered pieces, and an inside label's anchor that lies under another part, are priced and ordered, but not moved.
- **A cover moved by a clock** is not seen at rest, since moving marks are left out of the layout, so the check may warn "ends on" mid-clock.
- **The guide's advice.** The Crustacean guide's advice to aim at `foot` to keep clear of the claw is no longer needed for `leg1`, but it is not wrong.

## 2026-12-17: a label to an anchor owns the part drawn at it, not its whole node (#242)

**The defect.** On the American alligator at rest, every part labeled, "mouth" stood at the far left, beyond the tail. Its leader ran 5.75 the length of the body, 5.4 of it inside the body, and the check said nothing. "mouth" is an anchor of the Reptile plan that keys no element. For such an anchor, `owns` in callouts.ts counted every mark of the node as the label's own part, and the check (`lintLeaders`) skipped the whole node. A leader to it could cross anything of its figure for free.

**The rule.** The label's own part is what is drawn at the anchor, or nearest it where nothing is (`anchorPart`, outline.ts). Callouts (`End.under`) and the check read it the same way.

- **What is drawn at the anchor** (`drawnAt`): the topmost mark whose fill hides what lies beneath it (`cover`) and holds the point, or whose stroke runs over it. Failing both, the mark whose outline is nearest. Text, openings, faint marks and rings are not candidates.
- **Tints are seen through.** The giant kelp's water is a fill at alpha 0.12 drawn over the whole frond. A first version, which took any fill, gave "blade" the water. Only a fill that hides what lies beneath it is drawn at a point.
- **The part is the group the mark is drawn in.** The alligator's anchor falls on its lips, a stroke in `reptile.skull.head`. The part is the head, not `head.lips`. A first version took the mark's own key, such as `head.lips` or a sponge's `body.skin`. Then the head's tone bands and its shape counted as other parts: the saltwater crocodile's mouth "ran through head.shape". Where the mark's group is the whole node, as for a figure of loose marks, the mark's own key is the part.
- **An anchor that keys an element** (`drawn`) is read as before. So is a node with nothing drawn at or near its anchor: it owns its node whole.

**How the search reaches it** (`spreadOut`). The first pass lays the labels out as main did: each anchor's label owns its whole node (`wholeAtAnchor`). The second pass prices that layout with what lies over each part, and with each anchor's own part. It stands only if every place is the same and it misleads no more. Otherwise the search starts from it. Here that was not enough. The alligator's mouth clears its body only on the right, among the head's labels, and no move from main's layout reaches that. So where a leader of the layout found still runs across the figure (`near` > 0) and some label ends at an anchor read this way, the labels are also searched afresh, with the work that is left. That layout is taken only where it has fewer leaders across the figure and is no worse in labels off the camera, the check's count and words struck. It is taken for nothing else.

- **Searched afresh in the first pass,** the change moved unrelated labels. On the threatening alligator, "scutes" went the length of its back.
- **The fresh layout taken by the full price** (`misleadsBy`) moved the whelk's tidy rows into leaders twice as long to lose one warning the check did not see. Callouts priced the whelk's started layout 1 and the fresh one 0; the check warned both once. Taken only for a leader across the figure, the whelk is drawn as on main.

**Measured like with like.** Each layout is judged by running the same short list on main (5b052a14) and on this change. The list is the 36 layouts whose drawings changed in an earlier full run of this change, less eight snakes. I first took those snakes to change with the order the corpus runs in. They did not: main's full run had kept their entries from older code (the next entry). Over the 36:

|                                       | main                     | this change       |
| ------------------------------------- | ------------------------ | ----------------- |
| warnings                              | 71                       | 82                |
| leaders ending on another part (`on`) | 19                       | 14                |
| total leader length                   | 480.9                    | 473.1             |
| length inside other parts             | 99.1                     | 95.8              |
| longest leader                        | 5.75 (alligator's mouth) | 4.23 (water lily) |

**Drawn differently, 19 of the 36:**

- **Better:**
  - **The American alligator at rest.** "mouth" is on the right, among the head's labels. Its longest leader went from 5.75 to 2.82, and the total from 23.0 to 18.7. The eye is now warned of crossing the far eye, which main could not see.
  - **The garden pea.** Warnings went from 4 to 2. Two "ends on" warnings are gone, and "stem" no longer crosses the cane.
  - **The saltwater crocodile, threatening.** "eye" and "ear" no longer cross. In their place is one honest warning: the eye's leader crosses the far eye.
  - **The breadcrumb sponge, the mermaid's glove, the zebra and the African clawed frog.** Shorter leaders, with the same warnings or fewer.
- **Better, by the stricter rule for when a layout stands:** back muscles, the California two-spot octopus, the great blue heron flying and the yellow fever mosquito at rest. Each lost an "ends on" warning, because a layout that misleads more no longer stands just because its places are the same.
- **Mixed:**
  - **The banana.** "finger" and "fruit" move to the right column; 4 to 6 warnings, each naming fewer parts.
  - **The Japanese sea cucumber.** "mouth" moves beside the tentacles and "papillae" leaves at its level; 2 to 3 warnings.
  - **The yellow fever mosquito, alert.** "markings" moves above, and its leader crosses the forewing's; 4 to 4.
  - **The two stingrays and the yellow tube sponge.** Labels change sides, with leaders a little longer.
  - **The grooved brain coral.** "polyp" (an anchor on the valleys) comes in from the left across the ridges, 1.44 to 2.92, now warned of. On main it crossed them too, unwarned.
- **Worse in one label: rice.** "leaf sheath" ends at the base of the stem, on `plant.sheaths`. On main its leader from the right crossed the tillers for free. Now the tillers are other parts, and the search sends it from below, through the water and the ground, warned of four parts. "water surface" traded places with it and is better: its leader went from three parts to one. Warnings went from 1 to 3.

**Drawn the same, newly warned, 8:** common wheat's sheath, the whelk's aperture, the giant kelp's blade and pneumatocyst, the staghorn and table corals' polyp, the Venus flytrap's flower, the male fern's frond and the white water lily's flower. Each is an anchor whose leader on main crossed other parts of its node unwarned. These warnings are honest. The whelk's aperture is drawn as on main and is now warned of crossing the foot.

**The whole corpus,** 507 layouts, main's full run against this change's, both with `--steps`. Main's was measured again from an empty file, so none of it is older code's:

|                                       | main   | this change |
| ------------------------------------- | ------ | ----------- |
| warnings                              | 975    | 999         |
| leaders ending on another part (`on`) | 217    | 209         |
| total leader length                   | 6559.1 | 6546.2      |
| leaders crossing a body               | 580    | 587         |

45 layouts differ. They are the 27 above, 18 of which the corpus lays out twice, once at rest and once with no state named. No snake is among them.

**Test,** in callouts.test.ts, fails on main: a label to an anchor that keys no element, the mouth at the end of a long body, does not run the length of the body. Its "left" side is refused with a warning naming the body.

Sheets of the 27 layouts that differ between the two short runs, main left and this change right, drawn with resvg in dark and light (`sheet-N.dark.png`, `sheet-N.light.png`), are in the session scratchpad, not the repository.

**Still weak:**

- **Rice's leaf sheath.** The search prefers the way through the water and ground to the way through the tillers. The check counts more parts on it.
- **A fresh search is one more layout,** run for a figure with an anchor's leader across it. It takes the work the two passes leave.
- **An anchor on a part drawn as loose marks** (a coral's polyp among its ridges) owns only the mark under it. Its leader warns of every ridge it crosses on the way in.

## 2026-12-17, later: a layout does not depend on the layouts before it; the corpus starts each run afresh

**What looked like order dependence.** The entry above first said the corpus's results depend on the order it runs in. Eight snake layouts (the ball python, the common garter snake, the king cobra and the western diamondback, at rest and striking) differed between main's full run and a short run of the same code. On main, the ball python at rest measured 7.939 in the full run and 6.628 in a short one. If a layout read state that an earlier layout left in a module, two viewers could lay out the same story differently.

**The cause was the measuring script, not the layout.** `callouts-corpus.ts measure` went on from whatever its output file already held, skipping every case it found there. Main's full run (`before.json`) began with entries kept from a short run that morning on older code, before "Animals: a part is named only while it is drawn, in six more plans" (#240), which stopped labeling a snake's tongue at rest. Laid out alone on the commit before that one, the ball python measures 7.939, and its drawing's hash is the one in `before.json`. Laid out on main in every order I tried, it measures 6.628:

- alone;
- after the African clawed frog, as the stale file had it;
- after the 47 cases before it in the corpus.

**The fix.**

- `measure` starts afresh. `--resume` goes on with a run cut short, as before, and only when asked.
- `--order reverse` and `--order shuffle:<seed>` run the cases in another order. The shuffle comes from a seeded generator, so it is the same on every machine.

**The proof.** The whole corpus, 507 layouts, with `--steps`, run three times with this change's code: forward, reversed and shuffled (`shuffle:7`). Every field but the timings was compared: the drawing's hash, each warning, each leader's length and the parts it ends on.

| against the forward run | layouts that differ |
| ----------------------- | ------------------- |
| reversed                | 0 of 507            |
| shuffled                | 0 of 507            |

The fields left out are the time taken, the longest the page was held and the number of stretches the work was cut into. That number did differ, in 435 layouts reversed and 395 shuffled, since the work is cut by processor time. So the drawing does not depend on where the work is cut either.

**Where state could leak, read.** Callouts keep a layout for a scene drawn again (`stills` in evaluate.ts), keyed by `restKey`. That key is the whole scene, its params, its images and its asset pins, which is all a layout reads. The plans' module caches (`BOUNDS`, `DRAWN`, `KEPT` and the like) are keyed by their build's text or held weakly by the drawing they belong to. I found none keyed by less than it reads. The three full runs are the stronger evidence.

**Test,** layout-order.test.ts. It lays out rice, common wheat, the ball python and the king cobra, every part labeled, one after another in one process (layout-order.ts), then reversed in a fresh one, and asserts each draws the same marks with the same issues. The two grasses share the plant drawing's caches, and the two snakes the Serpent plan's. It passes. A planted leak, a module counter that moved an anchor after the third, made it fail on rice. Its run takes about 11 s.

## 2026-12-17, later: a leader's dot stands on its own part (#240 step 7)

**What was wrong.** Labeled whole, the leaf cell's "cytoskeleton" and "microfilaments" ended on a mitochondrion, and _Paramecium_'s "contractile vacuoles" on empty endoplasm beside the star. Cell was not at fault: its outlines are the ones it draws. Callouts chose badly, and neither the search nor the check could tell, in four ways:

- **Only a part's fills counted as its own.** A part drawn in strokes, as filaments are, was never asked what lay over it.
- **Only the end was asked about, not the dot.** A dot at a ray's tip, or against a neighbor, had its middle on its part and most of itself on another.
- **A part of scattered pieces could be named by a piece under something else.**
- **A label set inside the figure took a point of its part as it came,** without moving it to where the part shows.

**The rule.** The search asks how a dot stands at a point (`Drawing.#stands`), and ranks it: its part shows there, or not; then no more than a graze of it under another part, and nothing of another's under its middle; then enough of it on its own part to hold it, at a ray's tip; then no fine line of another part near its middle. Where its part shows already, a dot that could stand better is only nudged, up to six of its radii. Where no more of its part shows under it than a speck, the rest of the dot on another, it may go twice as far, since the part is near. Where its part doesn't show, it goes as far as it must. The check (`endsOn`) reads the same ink, strokes as well as fills, so it warns of what the search would have moved.

**Tried, and changed.**

- Moving a dot any distance to its best place sent the grooved brain coral's "ridges" from the near rim across the whole colony, and 427 of 531 drawings moved. Hence the nudge.
- Every line of a neighbor's outline counted as a cover moved most anatomy figures for nothing. Only a stroke as wide as the dot covers it; a finer one matters under its middle.
- A fine line under the middle had been let pass, so "cytoplasm" stood on a microtubule.
- A speck had counted as the part showing, so the elephant's "far foreleg" stood on the near foot's toenails, by a corner of its own. With no limit on how far it could then go, the coral's "ridges" crossed the colony again. Hence twice a nudge.
- A dot over the one sliver that shows of its part, ranked above a dot on another part, hid the sliver (a bone bare at an arc). It ranks as no place, as before.

**Cell's own part in it.** The yeast's chromatin threads and spindle were keyed beside the nucleus and are now inside it, and the bud's anchor is on the bud's own wall.

**A line through words loses to nearly anything.** A dot that moves takes its leader with it, and a leader moved onto another label's words makes both hard to read. Four things in the search let such a line stand:

- It counted as one warning among others, so any two faults it avoided paid for it.
- A label was moved only to places that ran clear alone. Where its clear places all lay across others' words, it had nowhere to go.
- The first search, which doesn't know what lies over each part, could spend all the work there was, and nothing was left for the second, which does.
- Where every side is full, as on the leaf cell with all 30 labels, moving one label pushes another out of view. Only two moves together clear the line.

So layouts already searched are compared by leaders through words first, and then by crossings. Settling one weighs the two together. Some work (`SETTLE_BUDGET`) is always left for the second search. And a layout that still has a line through words gets one more step (`offWords`): the labels struck and those striking them try every place there is, then the labels on the same sides, then the rest, and a second label moves with the first where one alone would be pushed out of view. That step has work of its own, which a layout with clear words never spends, and which takes none from the search after it: drawing on the same budget, it left the red swamp crayfish's second search none, at a warning more.

Tried, and dropped:

- Words first from the labels' first places: the search took every early move that cleared them, whatever it crossed. The leaf cell ended at 15 warnings, one still through words, where it has 7 and none.
- Words first while settling: one label moves at a time there, so it stayed at the first layout off the words, at 6 crossings in the gray squirrel.
- Shaking a settled layout and settling it again: up to 40% more time for almost nothing.

**What moved.** The corpus (`callouts-corpus.ts`), the new check reading both: 539 distinct layouts of drawings that were there before, 6,503 labels.

|                                              | before | after |
| -------------------------------------------- | ------ | ----- |
| labels ending over another part              | 620    | 249   |
| of these, warned of                          | 62     | 8     |
| leaders running through other parts (warned) | 844    | 937   |
| two leaders crossing                         | 43     | 17    |
| leaders through another label's words        | 25     | 2     |
| all warnings                                 | 1,084  | 1,081 |
| length of every leader                       | 7,433  | 7,417 |

Leaders through words are counted by geometry (`words` in the corpus's output), as the check warns of them once for each pair of nodes at most.

392 layouts changed and 147 did not. Fewer labels end over another part in 187 of the 539, as many in 346, more in 6. Six of the 8 still warned of name a part none of which shows (the far arms and legs of four primates, the kangaroo's grooming claw), and two a part with only a sliver showing (the tulip's blotch, the turtle's far flipper), so the warning is true. The 249 are counted strictly, at the end point alone. 91 of them end on an anchor; 8 are warned of, and the check lets the other 150 stand: the part shows within a hair of the end, or what lies over it is a fine line, or the part is warned of as unseen instead.

The two leaders left through words are the little brown bat's "metacarpals", through "phalanges", and the ring-tailed lemur's "toe", through "hand". They were there before. The bat had six and the lemur two.

Laying out takes about 43% more processor time, over 22 drawings, every 25th of the corpus, measured twice each. The densest take seconds: the leaf cell with all 30 labels 7.1, from 3.4, the animal cell with 24 6.1, from 3.6, and the renal corpuscle 8.7, from 5.2.

Where a label ends is better. The layout round it is not always, as a dot that must stand somewhere else takes its leader with it. Looked at:

- **Better:** the garden snail (outer lip, foot and body whorl on their own parts; 7 warnings to 3), the emperor penguin ("body" had ended on its far wing), the bald eagle ("far leg" had ended on the tail), the inside of the throat ("vocal folds" had run into "thyroid cartilage" and "esophagus" through it; 13 warnings to 12), the inside of the nose, the upper arm's muscles ("biceps" had ended on the edge of the brachialis), the coronary arteries from behind, the platypus, the sea nettle.
- **Mixed:** the elephant ("hind leg" and "foreleg" had ended on the far legs, and don't; "skin folds" now crosses the hind leg), the tarantula ("markings" is on one, by a longer way), the red wiggler ("body" had ended on the anus, and is on the body by a longer way; 1 warning to 2).
- **Worse:** the lower leg and lower limb with every bone of the foot labeled (3 warnings to 5 and 6 to 8; from the side 5 to 8 and 3 to 6), and the sciatic nerve (1 to 5, where seven dots had ended off their parts). Each dot is now on its own part, and the leader to it crosses those before it.

**Tests.** In cell.test.ts, every part of every cell, at rest and at each whole number of `divide`, is labeled, and the topmost ink where its leader ends, a fine line's too, is the part's or of something inside it. In callouts.test.ts, a line whose end lies under another part is named where it shows, and a dot moves off a tip that would hang it over another part, while one over open ground, or on an edge with a neighbor's fine outline along it, stays. The elephant's "far foreleg", at story size, has its own foot under its dot. No leader runs through another label's words in the inside of the throat or the leaf cell with every part labeled, where the search spends its work first.

**Still weak.**

- A part smaller than the dot (a ribosome) is hidden by it, or held at its edge.
- An anchor is kept whatever is drawn over it, as the point its drawing chose, and the check does not warn. Most are right (a head's crown, under its horns). A frightened dog's "tail" is not: tucked behind its thigh, it is named on the thigh.
- With 24 to 30 labels on one cell, some leaders still cross others, and laying them out takes seconds. A story names six to eleven.

## 2026-12-20: a place is weighed by what the check will say of it, and the search starts twice (#240)

**What was wrong.** The search scored places by something other than what the check reports of the finished layout, in two ways.

- `soloCost` measured a place where the label was asked to stand, not where `arrange` sets it down. A place slid past the edge of the view is drawn back into it, and one in a neighbor's way gives way. So a place could count as clear where the label never stands.
- `blockedAt` grouped what a leader meets by its coarse part, "f.plant", where the check names the parts apart, "f.plant.water" and "f.plant.blades". A leader through the water and along the blades was one warning to the search and two to the check. `#blockersOf` also kept a part as run along when a later piece of it was run through.

**The count fixed.**

- `soloCost` sets the label down as `arrange` would, spread to the room and then giving way, and scores it there. A place keeps two costs. `cost` is where it stands, and only that makes it clear. `least` is the lower of that and the cost where it was asked. A place whose `least` beats a label's current cost is worth arranging, since other labels on its side may hold it nearer what was asked. With `cost` alone the bull kelp lost places it could use.
- `blockedAt` counts by the check's names. `#blockersOf` turns a part from run along to run through when a later piece crosses it.

With the count alone fixed, three figures got worse. The frightened beaver went from 1 warning to 3, its "muzzle" labeled from beyond its tail. The frightened hedgehog went from 0 to 1, its legs' leaders crossed under its belly. Their old layouts score 1 and 0 by the new count, and neither search spent its work. The search moves one label at a time and keeps a move only if the layout misleads less, so where it ends depends on where it starts. Counting truly changed which moves count as gains, and it settled elsewhere.

**The search starts twice.** A layout that ends misleading is laid out again, the whole of it, both searches included. The second time each label given "auto" starts on the side of its figure nearest its part (`nearestSide`), in the order of the parts along that side. That start has work of its own, `BUDGET` like the first. The layout with fewer labels out of view, then fewer warnings, then shorter leaders stands, so the layout returned misleads no more than either start, searched. Both starts are built by fixed rules, so the layout is still the same on every machine.

Choosing between the starts in the first search alone, before it sees what is drawn over each part, was tried first. There the start that won could still lose in the second search, which settles only from the winner: the black-handed spider monkey went from 2 warnings to 3.

**What moved.** The corpus is slow at this load, so a fixed sample was run: every sixth case by name, 150 of 898, plus 6 known to change, for 156 layouts and 1,803 labels. The code before was measured wherever a place or a count could differ. Nearly every figure has a group of named parts, so the nested ones could not be put first; every third of the 222 most nested of the rest was run apart, below.

|                                                     | before | after     |
| --------------------------------------------------- | ------ | --------- |
| layouts changed                                     |        | 61 of 156 |
| labels moved (leader length changed)                |        | 510       |
| all warnings                                        | 325    | 295       |
| distinct warnings gained / lost                     |        | 62 / 92   |
| leaders through another label's words               | 2      | 0         |
| search's cost equal to the check's count            | 139    | 144       |
| leaders crossing a body (geometry)                  | 276    | 272       |
| leaders ending on another part, unwarned (geometry) | 72     | 75        |
| length of every leader                              | 2,104  | 2,048     |

- **Better:** 16 figures have fewer warnings. The skin's layers went from 19 to 13, with no leader through words, the gray squirrel afraid from 4 to 0, the white water lily from 14 to 10, the intestinal epithelium from 13 to 10, and the cheetah afraid and the olive baboon from 4 to 2. The beaver went to 0 and the hedgehog stayed at 0.
- **Worse:** only the shoulder muscles have more warnings, 4 to 5. The second start's layout ties the first at 4 by the search's count and is shorter, so it stands. There the check also warns that "disk_t1_t2" runs through "f.t2", which the search's measure of what a leader crosses does not count. More starts means more chances to pick a layout whose faults the search cannot see. In the common octopus and the bay scallop the warnings stay level, but a leader more ends over another part, which no check warns of.
- **The rest:** of the 44 changed at the same count, leaders are shorter in 31 and longer in 9.

**The most nested.** Every third of the 222 most nested figures outside the sample, 74 layouts and 1,052 labels, was measured with both versions in full. 46 changed and 471 labels moved. Warnings went from 199 to 178 (74 distinct gained, 95 lost), leaders through words from 1 to 0, and leaders crossing a body from 146 to 138. The search's cost equals the check's count in all 74, and no layout returned costs more than a start.

- **Better:** 15 have fewer warnings: the little brown bat 9 to 6, with no leader through words; the Egyptian fruit bat 9 to 7; the inside of the ear 12 to 10; the red swamp crayfish 6 to 4; the frightened rabbit 3 to 1.
- **Worse:** two have more. The Atlantic sand fiddler crab went from 3 to 4, and the house mouse at rest from 0 to 1, its "muzzle" through the nose. There the search agrees with the check, and the old layouts score 3 and 0 by the new count, but neither start reaches them, as neither reached the beaver's before the second start was added. Two starts widen the search's reach; they don't make it whole.
- **Work:** a figure searched 1,248 layouts with one start and 2,523 with both, 2.02 times as many. The second start ran in 64 of the 74 and was kept in 31.

**What it costs.** Callouts lay out whenever a story's labels change, so work is counted in layouts searched (`Work.arrangements`), not time. Over the sample, a figure searched 817 layouts on average with one start (median 728) and 1,494 with both (median 1,161), 1.83 times as many. The second start ran in 93 of the 156 and was kept in 43.

**Where search and check still disagree**, in 11 of the 156, all differences in what counts as crossed rather than in counting:

- the blood clot, where a leader runs through the scale bar's "10 µm", a warning from the lines-through-text check;
- the common wheat, the bay scallop, the germ cell, the shoulder muscles, the striped skunk and the pearl oyster, where the check counts a part crossed that the search does not; the germ cell's is the bare node "f", which is crossed whether or not it is named;
- the medicinal leech and the lugworm, where the search counts one the check does not;
- the skin layers and the plant cell, where the check counts one crossing of two leaders more.

**Tests.** In callouts.test.ts:

- The cost the search held a layout to equals the warnings the check gives it, for the bull kelp at rest (2) and the rabies virus (3). Under the old count the virus fails, 4 warnings against 3.
- The layout returned costs no more than each start's, for the frightened beaver (at most 1 warning) and hedgehog (none).

`hearCosts` lets a test hear the cost of each layout returned and of each start. In the corpus sample no layout returned cost more than a start.

**Still weak.** `alone()`, where a hidden label stands, still places the label unstacked, as `soloCost` did; it draws nothing the check reads. The corpus has no nodes beside its figures, so giving way is untested there.

## 2026-12-20, later: the search and the check name a part alike (#240)

Of the 11 sampled layouts whose cost the search held differs from the warnings the check gives, four differ in the name of a part. The check named a mark by its node alone where the node draws under a single top key: every piece of a Cell is under "cell", of a Bivalve under "bivalve". So in the germ cell the centrosome that holds the centrioles was "f", and a leader leaving it by the short way crossed its second piece, also "f". The check holds no unkeyed name to be a body a leader leaves, so it warned that "centrioles" runs through "f". The search named the same piece "f.cell.centrosome", the body the leader leaves, and counted nothing. The bay scallop's "ears", the pearl oyster's "umbo" and the plant cell's "middleLamella" were warned of so too.

The common wheat's differed in the keys down to the labeled part, which the name is measured against. Its "sheaths" are drawn at an anchor, and the search took the part's path, "plant.sheaths", for its chain of keys, where the check reads them off the first piece drawn of it, "plant", "tillers", "sheaths". So the search named a tiller's stem "f.plant.tillers", a body its leader leaves, and the check "f.plant.tillers.stem", crossed. Both now read the chain off that first piece (`chainTo`).

The search was right. A warning is written for the model, and "f" names nothing it can aim at, while "f.cell.centrosome" does. Both now call one function, `pieceName` in parts.ts: by a piece's element keys, as far as they share the labeled part's and one more; inside a cutaway, by the cutaway's key and its own; elsewhere by its first key; and by the node only where nothing keys it. The keys come from one function too (`keysBelow`). Every leader warning in a Cell or a Bivalve now names its parts by path, "f.cell.vacuole" where it said "f".

## 2026-12-20, later: making room, and a search across the two starts, measured and left out (#240)

The two starts left two figures worse where the search and the check agree: the house mouse at rest at 1 warning where the old search found 0, and the Atlantic sand fiddler crab at 4 where it found 3. Two ways to reach them were measured against the committed search, over the 156-case sample and the 74 most-nested figures, and neither is kept.

**Why each misses.** The mouse's labels on its right are nine, and the row pushes its "muzzle" onto the nose. Room is made only by moving a label that misleads not at all, its foreleg's, below the figure, and the search moves only labels that mislead. The crab runs out of work: its first stage reaches 3 from both starts, but once it sees what is drawn over each part both layouts cost 4, and the settling search spends all of `SETTLE_BUDGET` without a move that helps. Its layout at 3 differs in several labels at once, which kicks reach, but only with work the limits leave none of.

**A search across the starts.** From the better start's settled layout, each step moves the one label whose place in the other start's reads best, until the two meet, and the search starts again from the best layout met between. It reached neither figure: the mouse's starts cost 1 and 2, and nothing between costs less than 1; the crab's both cost 4. Over the sample it ran in 67 figures and lowered the cost in 5; most of its other wins were the same cost with shorter leaders.

**Making room.** Where a misleading label has no move of its own that reads better, each other label on its side tries its places that run clear alone.

| Variant                                        | Sample warnings (295) | Most nested (178) | Mouse | Crab | Layouts searched    |
| ---------------------------------------------- | --------------------- | ----------------- | ----- | ---- | ------------------- |
| Room every round, and the search across starts | 299                   | 180               | 0     | 4    | ×2.17, ×2.13        |
| Room only once a round changes nothing         | 291                   | 185               | 1     | 4    | ×1.19, ×1.19        |
| Room only while settling                       | not measured          | 181               | 1     | 4    | ×1.05 (most nested) |

The second gains the pearl oyster (6 to 4), the Pacific sea nettle (11 to 9) and the sperm whale (1 to 0), but the Egyptian fruit bat goes from 7 to 9 and the little brown bat from 6 to 9. Those are figures whose search already spends its whole budget, so a new move takes work from the moves that mattered. Each variant only changes which figures win, so none is progress.

**Next, once the search's costs match the check's everywhere:** spend a figure's work on the labels that mislead rather than evenly. Not tried.

## 2026-12-20, later: whether a shape holds a leader's start is one question (#240)

The shoulder muscles' "disk_t1_t2" starts its leader on the edge of the second thoracic vertebra. The search found the vertebra holding the start, so the leader was leaving it, a body crossed by the short way and not counted. The check found it outside, so the leader crossed it, and warned. Both flatten the outline with the same `markLines`, but each from marks of its own, and at a point on the edge their last digits decide.

Both now ask `holdsStart` (outline.ts): the shape's area goes round the start farther than `START_EDGE`, 0.001 in drawing units, from its outline. A start on the edge of the part beside its own is drawn across that part, so that part is crossed, not left. The same predicate decides what holds the start for the bodies a leader leaves and the outlines it may cross, on both sides. The shoulder's cost and count are now 4 and 4, as are the striped skunk's 2 and 2.

## 2026-12-20, later: a part hidden by the labels' dots, as the check finds it (#240)

The medicinal leech and the lugworm differed over parts the labels' dots hide, each the other way round.

- In the lugworm, the search found the "anus" hidden under the dots of its own label and the tail's, and counted a warning the check did not give. The search held a dot to be a true circle, and one of the anus's points lay 0.0241 from the tail's dot's middle, inside its radius of 0.025. The check finds what a dot hides by its region, the circle flattened: at that size each quarter of it is two segments, an octagon reaching 0.924 of the radius at its flats, and the point showed. The search now asks the same region, flattened by the same code (`pathRings` in region.ts), of each dot it would draw.
- In the leech, the "anus" is smaller than its dot, so the dot hides it wherever the leader leaves. The search counted nothing for it, as no layout escapes it, and the check warned. Such parts, and parts nothing of which shows, are now counted in the cost (`Arranged.unseen`), so the cost is the check's count; a layout misleads only by the rest, so the search spends no work trying to escape them.

An anchor is seen wherever its node is, as the check has it, even one whose name keys an element the node draws, the frightened beaver's neck, which its body hides. The search counts only parts, not anchors, as never seen. With these, the cost equals the check's count, every warning included, in 9 of the 11 that disagreed. The blood clot and the skin's layers remain, each a leader through a scale bar's words.

## 2026-12-20, later: a leader through a figure's own words costs as the check warns of it (#240)

The blood clot's "lining" ran its leader through the scale bar's "10 µm", and the skin's layers through "0.02 mm". The check warns of any line through words, its lines-through-text check, once for each node whose words the labels' lines cross. The search counted a leader through another label's words, but not through words a figure draws.

The check's test is now three functions both call (lint.ts): `wordBox`, the box a row of words is held to, shrunk a little so grazing its edge is no crossing; `inWords`, whether points along a line fall in it; and `throughLetters`, whether they enter the ink of two of its letters, as a line run along a title's foot does. The search reads the words of the nodes around from their letters (`Drawing.words`), row by row as the check does, samples each leader as the check samples a stroke (`STROKE_STEP`), and counts each node's words once. The blood clot's leader now goes round the scale bar, at 1 warning where it had 2; the skin's layers find no way round, and both count 13.

**The search's cost equals the check's count** in all 11 sampled layouts that differed, every warning included. A test holds it so (callouts.test.ts).

## 2026-12-21: spending a figure's work on the labels that mislead, measured and left out (#240)

Now that the search's cost is the check's count, the next question was the budget. Could a figure's work go to the labels its warnings are on, rather than spread over every label? None of the three ways tried does better at no more work, so none is kept.

**The budget seldom binds.** Over the 156-case sample, the 74 most-nested figures and 120 cases held out (one of each of 120 figures in neither, chosen at random before any variant was run), 33 of the 350 layouts ever spend a start's budget. They hold 177 of the 754 warnings. The other searches stop because no single move lowers the cost, not because the work ran out. Work saved in those searches has nowhere useful to go.

**The variants.** All three change `resolve`, whose rounds try every label that may move, the most misleading first:

- **Misleading first:** a round tries only the labels whose leaders are warned of, and the rest only when those change nothing.
- **Misleading first, with the saved work spent:** a round in which only the misleading labels moved does not count against `ROUNDS`, up to as many rounds again.
- **Misleading first, nearest start only:** as the first, but only in the start from the side nearest each part.

| Variant                   | Sample (319) | Most nested (191) | Held out (244) | Better / worse       | Work                 |
| ------------------------- | ------------ | ----------------- | -------------- | -------------------- | -------------------- |
| Misleading first          | 317          | 186               | 248            | 17 / 14              | ×0.91                |
| With the saved work spent | 316          | 189               | not measured   | 9 / 5 (both samples) | ×1.02 (both samples) |
| Nearest start only        | 323          | 189               | not measured   | 6 / 4 (both samples) | ×0.97 (both samples) |

Misleading first looked like a gain on the two samples, 510 warnings to 503 at nine tenths of the work. It took the plant cell from 8 to 5, the common octopus from 3 to 2, the little brown bat from 10 to 9 and the southern black widow from 2 to 1. It left the olive baboon at 4 and the germ cell at 1, and sent the skin's layers from 13 to 16. On the held-out cases it went the other way, 244 to 248, with 2 figures better and 5 worse; DNA went from 1 to 3. Over all 350 it is 754 to 751, and in the 33 figures that spend their budget, 177 to 177. It moves which figures win more than it lowers the count. Its saving in work is real but is not what was sought. Why each figure lost was not traced.

Spending the saved work on more rounds for the misleading labels gained less than not spending it, at more work. Using the new order only from the nearest sides changed little either way.

The held-out run also confirms the earlier work: the search's cost equals the check's count in all 120 held-out layouts.

**Next:** the warnings that remain are where no single move helps, not where work runs out. What could reach them is a move of two labels at once chosen by what blocks a misleading leader, not more of the moves the search already makes. Not tried.

## 2026-12-21, later: two labels moved at once, and how many warnings no move can reach (#240)

The search moves one label at a time. Where a misleading label's clear places are all taken by others, no single move helps. So after the search settles, `unblock` has each misleading label try each place that runs clear alone. Where that place leaves other labels misleading more (it crosses their leaders, runs across their labels or takes their room), up to `BLOCKERS` (3) of them each try their own clear places with it. The first pair that reads better is kept, and it goes on from there until no pair helps or `UNBLOCK_SHARE` (0.25) of the search's work is spent.

The bar was fixed before any code was written: warnings must fall on both samples and on 120 fresh held-out cases, no figure may be worse by more than one warning, and work may be at most 1.25 times today's. The held-out cases are one case of each of 120 figures in neither sample and not in the last held-out set, chosen at random before any variant ran. The held-out set ran first, since it was the likeliest to fail.

| Set              | Warnings   | Better / worse | Work  |
| ---------------- | ---------- | -------------- | ----- |
| Held out (120)   | 267 to 265 | 3 / 1          | ×1.01 |
| Sample (156)     | 319 to 316 | 4 / 1          | ×1.04 |
| Most nested (74) | 191 to 185 | 7 / 1          | ×1.05 |

It passes on all three, by little: 777 warnings to 766 over the 350, about 1.4%. The fiddler crab, which neither making room nor a search across the two starts reached (above), goes from 4 to 3. So do the emperor scorpion, red deer and veiled chameleon (5 to 4, 4 to 3, 5 to 4), and the pearl oyster goes 7 to 6. Three figures are each worse by one: the little brown bat (10 to 11), the frightened eastern gray squirrel (0 to 1) and the aloe vera (1 to 2). The search's cost still equals the check's count in every layout that records one.

**How many warnings no move can reach.** Over the same 350 layouts, 796 labels are warned of, and 398 of them, half, have no place that runs clear even alone: every side, slide and spot inside them crosses a part, wherever the other labels are. In the held-out set it is 163 of 277 (59%). In the anatomy figures it is more than half. Moving other labels cannot clear these, so they bound what any search over places can win. This counts labels, not warnings: a crossing is charged to both labels it joins.

**Next:** those labels need something other than a place. The check could number them, as a figure too crowded for leaders is numbered, or the figure could be framed so their parts have room. Not tried.

## 2026-12-28: a label is numbered only where its badge names better than its best leader, and a badge sits where the check passes it (#240)

A first version, on a branch and never landed, numbered each label no place clears alone, and every label of a figure where that was more than half. It lowered the count, but nothing checked the badges: one could sit off its part, on another, or over all of what it named, and the count did not say so. Main's `"numbered": true` had the same fault. It set a badge at the middle of its part's box, so the olfactory nerve's sat in the gap between the two nerves.

**The check** (`lintBadges`, lint.ts; the measure, which Callouts share, is badge.ts). It warns of a badge:

- whose middle is off its part as it shows, and names what it sits on;
- that covers more than half (`BADGE_HIDES`) of what shows of its part, or of the one piece it sits on where the part is drawn scattered. A badge over one of two green sugars hid what it named, though the other showed;
- that covers more than half of a part another label names;
- that stands beside its part, with a tick to it, on another part. The tick itself is read as a leader cut short (`lintLeaders`);
- that could as well mean another part (`badgeGround`): where it covers near as much of other parts' outlines as of its own part's, six tenths (`AMID_SHARE`). Two vessels alike that cross square on come to that when they are four tenths of the badge wide, and nearer to as much when they are thinner. The disc is read cell by cell for what shows in each. An edge its own part shares with another counts as its own alone, so a disk of the spine is not taken for the vertebra it touches, nor a nerve for the body it lies on. In the arteries of the abdomen, the gastro-epiploic artery's badge sat on the aorta it crosses. Held first against one other part at a time, it passed there still, as three vessels each covered a little less than its own.

An anchor draws nothing, so its badge must lie over the point. And a leader that runs under another label's badge is warned of. In the cockroach the mandible's leader came out from under the eye's badge, and "mandible" read as the name of 1. So is one under a number of the legend, as the thorax's eighth rib's was.

**A leader that takes the long way** (`longRun`). A leader through one part and a leader through five each drew one warning, so one sent across the whole figure cost no more than one that clipped a rib. Another is now given where a leader runs over other parts more than twice as far as its own part lies from the figure's edge, at the nearest it shows, the measure of a leader that leaves its own body the long way (`LONG_WAY`), and by a sixth of the figure's longer side (`LONG_RUN`). The thorax's rib ran over others for 28% of the figure's height, and shows within 8% of its edge. What holds the leader's start is not counted, as the check of what a leader runs through does not. Counted over the figure's box at first, it warned of the leaders to a bald eagle's feet, which pass beneath its belly over nothing; and counted over all that is drawn, of a leader that only leaves the organ its part lies in, from the side its author gave. It is counted when leaders and numbers are compared, on both sides. The search for leaders does not weigh it, as that would move labels in stories already made.

**Where a badge sits** (`placeBadge`, `seatsOf`). On its part where the check gives the fewest warnings, looked for along all of it that shows. Among the places that pass, the one that covers the least of other parts' outlines comes first, in steps of half a badge's radius, as less tells a reader nothing. Then comes the nearest to the part's middle, weighed against how much of the badge hangs off the part (`BADGE_NEAR`). Nearness came first once, and the nerves between the ribs were numbered on the midline, on the spinal cord they all meet: the check passed it, but a reader asks which nerve is meant. They are named out along a rib now. The nerves of the arm have no clear place at all, as they leave the neck among all the rest. Where every place on the part would be warned of, or the clearest still covers as much of others' outlines as one part crossing the whole badge would show (`CROWDED`), the badge stands beside the part with a short tick, only on open ground: over no part at all, its own body included. The tick ends where the part runs alone, if it does anywhere, and the ground with the least of other parts' outlines round it is taken before the nearest. So a small part deep in a body has nowhere for a badge, and keeps its leader. Badges are as wide as the highest number asked for needs. Sized for all the labels, 18 in the inner ear, none could stand on the hammer or the stirrup.

**The choice** (`chooseNumbered`). Both forms are counted in the warnings the check gives: for the leader, the fewest from any place the label may take, alone; for the badge, those where it sits best. The badge must draw fewer. A tie is the leader's, since its name is read without looking up a number. The figure is held to the same count (`layOutAll`): it is laid out with leaders first, numbers are tried only where those draw a warning, and they stand only where the whole figure draws fewer, and no label left its leader draws more than it did. The rule that numbered a figure whole past half is gone.

**No label pays for another's number.** The first count was the figure's alone. In the thorax the legend took the right side, so the left third rib's short, clean leader started from the left and crossed the breastbone, and the total still fell. Now the labels left their leaders stay where they stood, and settle from there, and the legend takes the side that worsens the fewest of them, near the figure or at the view's edge. Where every layout still costs some label a warning, that label is numbered too, if its badge draws no more than its own leader did, and the rest laid out again, up to eight times (`YIELDS`). Where it is numbered already or no badge would do, the number nearest it goes back to its leader. Failing that, the leaders stand. Holding each leader to no more parts crossed as well was too strict: the arteries of the abdomen went back to 12 warnings from 4 over two leaders that crossed three parts for two. It only breaks ties. Searching the rest afresh as well, for each side of the legend, took minutes of processor time on the Egyptian fruit bat, whose 22 labels take 11 seconds with leaders alone.

Tried, and wrong: skipping the leaders' layout where the numbered one cost less than the leaders' costs alone added up to. A leader can find a clear place among other labels that it has not alone, and four figures were numbered that needed no number. And laying the leaders out from the drawing the choice had measured: routes measured already are not counted again in a search's work, so it searched further than it does on main and settled the emperor scorpion a warning worse. The leaders are now laid out before the numbering measures anything, and what they measured serves it.

**The work it may do** (`NUMBER_SHARE`). Laying out holds a viewer's page still, on a phone too, and the hosted engine stops a call at 30 seconds of processor time. At first numbering had no limit of its own, and most of its work was spent where it was tried and given up. Now it may do two fifths of the work the leaders took. This is counted in work, never in time, so every computer reaches the same layout. The unit is `Work.done`, with the arrangements of the settling and the outline read to measure badges (`outlineRead`) now counted in it, as they were most of numbering's time and little of its count. Counted in rows of cells at first, the giant kelp's numbering came to 7% of its leaders' work and took as long again as they did, as a row against one of its fronds, of 5,000 points, takes fifty times what one against a rib does. Counted in runs of outline read, about 2,000 to a leader route, it stops. A plain drawing, whose leaders take almost no work, gets 800 units all the same, about 50 ms (`NUMBER_LEAST`). When the work runs out the leaders stand, as the first layout that passes ends the search and there is no lesser one to keep. It changes 6 of the 244 figures whose leaders draw a warning, and all six keep their leaders: the velociraptor (2, none without the limit), the inside of the placenta (2, none), the Japanese sea cucumber (2, none), the staghorn coral (1, none), the gill (3, 2) and the giant green anemone (3, 2).

Most of the gain came from work no longer done twice, or not at all:

- The labels weighed are only those whose leader draws a warning as laid out, and each stops at its first clear place.
- The legend is tried in the view alone as each label is added, so names too long for it are found out before anything is laid out.
- A place for a badge is ruled out by the cheap tests first, and the ground beneath is read only where they pass, a row of cells at a time.
- Each side the legend may take is weighed once with the labels where they stood, and they are settled round only the likeliest. Settled round two, 65 of the figures with four warnings or more came to 218 in all, against 213 for one, as the work ran out sooner. Only labels the check warns of move.
- No more points along a part are looked for than are tried (`BADGE_TRIES`, 48). They are spread over it by the golden ratio. Every twelfth point of a grid 24 wide lies in two columns, which left a straight nerve two places for its badge.
- A round that finds no new badge a place reuses the layout before.

Counted so, numbering does 7% of the leaders' work over the 244 figures, and 5% for the median one. Nine go past two fifths: the six it stops, each a step late, as what shows of one part is measured whole, and three small ones the minimum lets through. In processor time, both sides in turn, at a load average of 74 to 327, the ten slowest figures take 1.07 times as long with `"auto"` as with leaders alone, at most 1.18, and the slowest, the garden strawberry, goes from 17.1 to 20.2 seconds. The renal corpuscle, which numbering took from 18 seconds to 40 before the limit, at another load, goes from 9.4 to 10.4. The cell membrane takes 1.39 times as long, from 3.0 to 4.2 seconds. Under a second on leaders alone, where nobody waits, a small figure can take more than half as long again: the giant tiger prawn and the hip take 30 to 40 ms more.

**Stories already made.** A component's default has no version (notebooks/assets.md), so numbering unless told not to would redraw every story whose labels are warned of. The Callouts' `"numbered"` takes `"auto"` instead, which the guide teaches and the leader warnings offer. Unset, labels keep leaders, drawn as before: 38 layouts, every ninth case of the three sets, are the same as main's to the last digit. A label's own `"numbered"`, true or false, comes first. With `"numbered": true` the numbers, the legend and every badge the check passes are where they were; a badge it warns of moves, if there is a better place. With every part labeled that is 233 badges of 406 over the same 38 figures, and 74 warnings of badges are left. None of the 43 sessions on the computer this was made on sets it. Making `"auto"` the default needs the mark of the library's era on each beat that the same note asks for.

**The bar:** fewer warnings on every set, and no figure worse by more than one, the new check read on both sides. The sample and the most nested are those of the entries before; the held-out set is the first version's, one case of each of 107 figures in no earlier set. Their lists had been lost, and were rebuilt by the same steps and seeds, every count on the way the same. They are kept now in `scripts/callouts-sets.json`, and `callouts-corpus.ts measure --set heldOut --numbered` measures one.

| Set               | Warnings   | Better / worse | Labels numbered      | Leaders kept that draw more |
| ----------------- | ---------- | -------------- | -------------------- | --------------------------- |
| Held out (107)    | 242 to 103 | 57 / 0         | 140 of 1,229 (11.4%) | 0                           |
| Sample (156)      | 336 to 187 | 72 / 0         | 144 of 1,803 (8.0%)  | 0                           |
| Most nested (74)  | 196 to 104 | 49 / 0         | 107 of 1,052 (10.2%) | 0                           |

The leaders' counts are higher than those of the entries before by the 34 that take the long way, 17 of them left after. No figure is worse on any set, and 159 of the 337 keep their count. The most improved are the little brown bat (13 to 3), the Egyptian fruit bat (10 to 2), the pearl oyster and the bay scallop (7 to 0) and the thorax (8 to 2). Of the 394 warnings left, one is of a badge. The search's cost equals the check's count in every layout that records one but the bald eagle at rest, as before.

Held to the figure's count alone, the numbers fell further, to 79, 171 and 100 before the new warnings were counted, and 44 labels in 35 figures that kept their leaders drew more than they had, the thorax's third rib among them.

**Left weak:**

- **A legend the view has no room for** leaves the whole figure on its leaders. The cranial nerves, with their long names, stay at 15 warnings. The skin's layers stay at 17. Numbering as many as fit was tried next (2026-12-29).
- **Leaders with a clear place alone, but none among the others,** are numbered only where another's number would worsen them.
- **A label whose leader drew no warning may be numbered,** where the legend must take its place: 42 in 25 of the 337 figures. Its badge draws none either, but its name must now be looked up.
- **`"numbered": true` keeps its old legend,** whose long names can run off the view. `"auto"` wraps them.
- **Numbers follow the order the labels are written in,** not where the badges sit, as `true` has always had it.

**Tests** (callouts.test.ts). The check is tested with a stand-in that draws a badge where each case says: on its part, under another, on open ground, over all of it, over another label's part, beside it with a tick, with a leader under it, and where two vessels cross. The placing is tested on a crescent, a bead, a thin mast and an anchor, and on a wide nerve over a thin cord, where the check passes the middle and the badge must still stand clear of the cord, near it. In the nervous system, neither the arm's nerves nor those between the ribs may be numbered on the spinal cord. The choice is tested on a board of cells, on a dot walled in, too small for a badge and then large enough, on six figures, the thorax among them, whose cost must equal the check's count and be lower than on leaders, with no label left its leader drawing more and no more work done for numbers than half the leaders', and on one its leaders name clean, which must keep them. A label keeps one form while a clock or an animate carries its part, and fades between forms where the ends of an animate differ. Two earlier tests changed. The pinned words of the warning of a leader no place runs clear of now offer `"auto"` before `true`. And the pearl oyster, drawn as it was, now has a seventh warning, of a leader that takes the long way: its limit of 6 counts what it did, and the new one is counted beside it.

## 2026-12-29: a legend costs one warning, and as many numbers as fit was tried (#240)

**A legend of one.** With `"auto"`, the gut's figure numbered a single label, and the legend's lone "1 Brainstem" stood down by the intestine. A leader that clips a part is easier to read than a number and a word somewhere else. Of the 178 figures of the three sets that numbers bettered, 75 held one number, and 72 of those cleared one warning.

**The rule** (`LEGEND_COST`). A legend counts as one warning in the count that decides, so numbers stand only where they clear two or more. Where a label is written `"numbered": true` the legend is there already, and costs nothing. A figure whose leaders draw one warning is no longer tried at all. The rules compared, on the counts of the entry before:

| Rule                         | Held out   | Sample     | Most nested | Legends | Numbers | Cleared per number |
| ---------------------------- | ---------- | ---------- | ----------- | ------- | ------- | ------------------ |
| Leaders alone                | 242        | 336        | 196         | 0       | 0       |                    |
| No cost, as before           | 103        | 187        | 104         | 178     | 391     | 0.97               |
| At least two numbers         | 120        | 224        | 129         | 103     | 316     | 0.95               |
| **A legend costs one**       | 121        | 222        | 131         | 98      | 299     | 1.00               |
| It costs one, a number half  | 121        | 222        | 140         | 94      | 281     | 1.04               |
| A legend costs two           | 157        | 262        | 159         | 46      | 190     | 1.03               |

At least two numbers comes to about the same count, but keeps eight legends of two or three numbers that clear one warning, and gives up three lone numbers that clear two or three. A cost for each number as well gives up nine warnings for four legends. The rule can touch only the 80 figures that numbers bettered by one, and each of them, laid out again, draws as it does on leaders alone. So no figure is worse than on leaders, as before. Numbering does 6% of the leaders' work, from 7%, as 75 figures are not tried. The advice in a leader's warning now names the label's own `"numbered": true` too, for the one label an author wants numbered all the same.

**As many as fit, left out.** Where the view has no room for the whole legend, the labels were ranked by the warnings each gains, and as many numbered as fit. Of the 39 figures with two warnings or more and no numbers, only two run out of room: the cranial nerves and the skin's layers. The bar was a third of the warnings off the figures it touches, 11 of 32.

- The cranial nerves went from 15 warnings to 5, nine labels numbered of twelve, within the budget.
- The skin's layers stayed at 17. Its labels fill both sides, and each line of the legend takes the room its number freed, so other labels are pushed out of view or draw more. Halving the list whenever that happened came nearest, at 10 warnings with one label worse. Nine rounds with the budget lifted found nothing that passes, nor did settling round every side of the figure.

That is 10 of 32, one short, for a ranking and a second way for the search to go that serve one figure of 337. Other figures with long names in a full view would gain as the cranial nerves did, so it is worth another look when there are more of them.

**Tests** (callouts.test.ts). A lone label no leader reaches keeps its leader and is told how to be numbered all the same, and is numbered where another is written so. Six earlier tests of numbering labeled one part no leader reaches, and now label two: what they check is as it was. Of the real figures, the brown bear, whose one number cleared one warning, must now keep its leaders, and the jaguar, whose one number clears two, takes its place among those the layout numbers.
