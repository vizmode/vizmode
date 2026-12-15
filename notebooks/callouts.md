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

| | before | after |
|---|---|---|
| warnings | 682 | 632 |
| leaders through a part (warned) | 523 | 479 |
| total leader length | 3651 | 3562 |
| leader length within other parts (geometric) | 549 | 494 |
| leaders crossing a body (more than 0.5 within) | 373 | 316 |
| sum of each layout's longest leader | 833 | 812 |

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
