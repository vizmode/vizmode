# Anatomy

Anatomy for patient explainers: where it can come from, how VizMode draws it, and what each figure took. PLAN.md, "Anatomy for patient explainers", has the decisions.

## 2026-12-13: the sources, and a heart from BodyParts3D (coordinator)

**Why now:** doctors in clinical trials want to make patient explainers in Microsoft 365 Copilot and share them by private link. That needs first-class medical visualization: every body part, from open high-quality sources a story can credit, and easy for agents to use, since an explainer a patient reads is only as good as its anatomy.

**The survey** (a research agent, from the sources' own license pages and samples it opened):

- **Servier Medical Art:** CC BY 4.0, commercial use allowed, over 3,000 images in one polished style. Its downloads are PPTX and PNG. The PPTX is true vector, but its shapes are named "Freeform 12", so nothing names a structure. Its FAQ asks that the art not be "marketed as a standalone image library"; a tool's component isn't that, but it would be worth their word.
- **BodyParts3D (DBCLS):** CC BY 4.0 since 2025-02-27, formerly BY-SA 2.1 JP. A whole adult male as about 2,200 per-structure OBJ meshes, each with its FMA concept. Required credit: "BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International". Release 4.0 is from 2013 and hasn't been updated since.
- **Human Reference Atlas (HuBMAP):** CC BY 4.0. Tissue units as SVGs whose groups are named by structure, and 3D organs with named parts, but the 3D organs are reference geometry, not art (below).
- **Z-Anatomy:** ShareAlike, and some of its parts are NonCommercial. **NIH BioArt:** public domain, but pathogens and cells more than anatomy. **Wikimedia:** a patchwork. **Gray's:** engravings. **SPL atlases:** research use only.
- **Patient-education evidence** favors simple, stylized drawings tied to the text (Houts et al. 2006; ODPHP, _Health Literacy Online_), though not unanimously.

**Downloads,** with the owner's leave, into `~/.vizmode/data/anatomy/`, outside the repo:

- BodyParts3D's is-a and part-of OBJ archives (143 MB and 65 MB);
- its concept-to-element list (1.1 MB);
- the atlas's male heart, as a GLB (4 MB).

**The prototype** (scratchpad `anatomy/project-obj.ts`):

- **How it works:** each named part's triangles go into one depth-tested label image, front view, about 1,000 px wide. The image is cut to a box around the heart, so the vessels end square. Each part's visible region is traced into loops, then simplified (Douglas–Peucker, 1.2 px) and smoothed (Chaikin, twice). Shading comes from the depth image's slope, lit from the upper left and front. It is smoothed within each part (a box blur of about 6 px, twice) and banded at 0.45 and 0.88 into shadow, mid and light. Each band is traced into its own path inside its part.
- **The heart's parts:**
  - the ventricles' wall (one mesh), and the atria's walls;
  - the aorta and pulmonary trunk;
  - both venae cavae and the pulmonary veins;
  - 57 coronary-artery and 39 cardiac-vein meshes, each group as one part.
- **The result:** an accurate heart, the coronary arteries in their grooves, the great vessels where they belong, shaded like a solid. It reads as a medical illustration in both themes.

**What went wrong on the way:**

- **The atlas's heart was blobs.** It models the chambers' blood volumes, not the heart's outer form, and it has no great vessels.
- **The ventricles came out as a wedge.** BodyParts3D files can list their faces before their vertices, and a triangle tested before its vertices were read was dropped. Vertices are now read first.
- **Regions came out with holes.** The first tracer kept one edge for each corner. Where pixels touch only at a corner, two edges leave the same point, and the second overwrote the first: the ventricle's region broke into holes under the coronary vessels. The tracer now keeps every edge and takes the left turn first.
- **The shading speckled** until the light was smoothed before banding.

**Naming:** a mesh's own name is its most specific concept, the concept with the fewest meshes in the is-a list. Kept in `element-names.json`.

**Not yet:**

- other views;
- a cutaway: chambers and valves have meshes (cavity of each chamber, every cusp and leaflet), and need a plane cut;
- part keys and lay names;
- the component, and how figures load;
- a look at it as a scene, not an SVG.

## 2026-12-13: the component, in every host (coordinator)

**What the record said:** the prototype heart was accepted ("These look absolutely amazing"); the component and loading were next.

**The pipeline in the repo** (`packages/scene/scripts/anatomy.ts`): `node packages/scene/scripts/anatomy.ts <figure>` reads `anatomy/specs/<figure>.json` (its parts, each a lay name, a system and FMA concepts) and BodyParts3D from `~/.vizmode/data/anatomy/`. It writes `anatomy/figures/<figure>.json` and regenerates `src/atlas-index.ts`, every figure's name, size and parts.

- **Encoding:** loops are written as Google polylines, in half pixels, and smoothed at draw time. Douglas–Peucker on a closed loop whose ends coincide collapsed it to nothing, so simplification splits the loop at its farthest point first.
- **Size:** the heart is 11 parts, 1000×939, 12 KB (162 KB as raw point arrays).
- **License:** `anatomy/NOTICE` says the figures are CC BY 4.0, not MIT.

**The component** is `Anatomy` (`src/atlas.ts`; `anatomy.ts` already holds the figure rigs).

- **Props:** `figure`, `size`, `highlight`, `hide`, `colors`.
- **Drawing:** each part is a keyed group (fill, shadow, light, outline), in its system's palette color, toned by `tonesOf` like the house's figures. A part not highlighted is mixed 62% toward the background.
- **Errors:** an unknown figure or part key is refused with a suggestion and the full list.
- **Speed:** a render took 15 ms with decoding and smoothing redone each frame. It takes 1.2 ms with the loops cached per figure and the placed paths cached per part and size.

**Loading** is per host, as a script's fonts are: `setFigureLoader`. A figure not yet arrived throws `PendingError` ("waiting for the figure "heart" to load"). A failed figure stays failed, said in words, until the shaper's `retryFailed` (new turn, Play, back online). A new `onRetryFailed` hook in shape.ts lets parts loaded outside the shaper join that retry.

| Host          | How it gets a figure                                                                                                                            |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Local engine  | read from disk (`host-local/src/figures.ts`, set wherever a shaper is made)                                                                     |
| Players       | a chunk per figure, `atlas<n>-<digest>.bin`, named `atlas/<figure>` in the manifest (a chunk's family is letters and digits, core's CHUNK_FILE) |
| Worker engine | the same chunk, through the FONTS binding that serves the player's chunks                                                                       |
| Exported page | carried in the page's data, `figures` (core's `storyFigures` finds the names in the bundle); both exporters fill it                             |

**The credit:** the player's sources list adds BodyParts3D, by id `bodyparts3d`, to any story that uses Anatomy, cited or not, unless the story declares that id itself. That covers live, hosted, in-chat and exported players.

- **A gap:** a downloaded video with no sources card carries no credit. Its card lists cited sources only.

**The guide:** `diagrams/anatomy`, with the figure list generated from the index.

**Seen as a real scene** (CLI `beat` and `frame`, a scratch VIZMODE_HOME):

- the heart with six Callouts, in both themes;
- the exported page, opened in Playwright's Chromium: 131 paths, no errors;
- a film of `highlight` set left coronary, then right: the parts cross-fade.

The left/right coronary split is right. The right coronary runs down the right atrioventricular groove with its marginal branches. The left anterior descending runs down the interventricular groove, with the diagonals and the circumflex toward the left border. The provisional "trunk of branch of coronary artery" sits with the left, as it should.

**Not yet:** the cutaway (chambers and valves); more figures by system; motion and procedures; the video credit gap.

**The cutaway, a first try** (scratch copy of the pipeline, `scratchpad/anatomy/cut/`): a spec's `cut` names parts and a plane square to the view, `at` of the way into them. A cut part's fragments in front of the plane are dropped. Where an odd number of its surfaces lie in front of the plane, the pixel is inside the solid, and the cut face shows as `section` loops, drawn paler. The interior meshes are named and real: every cusp of the aortic and pulmonary valves, the mitral and tricuspid leaflets, the papillary muscles.

The result is not yet an illustration, for two reasons:

- **BodyParts3D's vessels are solid volumes, not walls.** A cut vena cava or aorta is a flat pale slab. Only the chamber walls have an inside to show, so only they should be cut.
- **A coronal cut is the wrong section.** The heart's long axis is oblique to the body. A plane square to the body's front meets the tricuspid valve face-on, so it fills the middle as a cream sheet. The textbook "inside the heart" is the four-chamber view: the plane through the apex and both atrioventricular valves, seen square-on, with the valves edge-on and the septum between the ventricles.

So the cutaway needs a view of its own: a rotation that sets the projection, derived from the meshes (the apex, and the centers of the mitral and tricuspid valves), not a body-axis view.

**The cutaway, in the repo:** `heart_inside`, "Inside the heart: the four chambers".

- **The pipeline gains `section`:** the plane through the centers of the mitral and tricuspid valves and the ventricle wall's farthest point from them (the apex). The view is square to that plane, front toward the body's front, up from the apex toward the valves.
- **In a section, nothing in front of the plane is drawn.** The parts in `cut` (walls, valves, papillary muscles) show their cut faces there.
- **The frame** now fits the clip parts' projected outline, which a rotated view needs. The front heart came out byte-identical.
- **The venae cavae stay in**, behind the plane. Without them the right atrium has a hole where the inferior vena cava opens; with them, the opening shows blue, blood coming in. Its tail below the heart is the price.
- **Light theme:** the palette's whites and pale tints flip dark there, so the cream valves turned black, then olive. Valves are now `TRUE_SYSTEMS` and keep their colors (`trueColor`), as skin does. They are seen against the heart's red, never against the page. Cut faces take their system's light tint (`red-light` for muscle), restated as usual.
- **Labels to inside parts** cross walls, and Callouts says so. The guide says to give the Callouts `"open": ["heart"]`.

Seen in both themes with six labels.

## 2026-12-13: the leg and the knee; no lungs in BodyParts3D (coordinator)

**What BodyParts3D covers,** counted by the English names in both archives' mesh headers (1,659 names):

- **Covered:** kidneys, ureters and bladder; stomach, the small and large intestines, liver, gallbladder, pancreas and spleen; 46 meshes of the brain; the spinal cord and 47 vertebrae; every leg bone and leg muscle; the eye and the ear.
- **Missing:**
  - **lung tissue.** There is only the airway tree, down to segmental bronchi, and the pulmonary vessels.
  - **the knee's soft parts:** no menisci, no cruciate ligaments.

**The lungs need another source.** The Human Reference Atlas has a male lung, `3d-vh-m-lung.glb` v1.4, 10.9 MB, on its CDN, under the same CC BY 4.0 as the heart we already have. It waits on the owner's leave to download.

**Drawn** (scratch, then the repo):

- `leg`: the right hip bone, femur, kneecap, tibia, fibula, talus and heel bone, from the front, hip to heel. It is the frame for alignment: the load line runs from the femoral head to the ankle.
- `knee` and `knee_side`: the right knee's four bones from the front and from the side, framed 75 mm round the kneecap. In front the fibula sits to the viewer's left (lateral); from the side the kneecap is in front, the fibula behind and lateral.

Lay names say both ("Thigh bone (femur)"), for patients and clinicians alike. Bones take the bone system's color. Landmarks, real units and laterality are #228.

**Seen as a scene** (the leg beside the knee from the front and the side, labeled):

- **Placing figures:** Anatomy had no `at`, so three figures stacked in the middle. It now takes `at`, its middle, as its peers do, and its cached paths key on it.
- **The light theme turned bone olive-brown.** Pale tissue restates darker on a white page. Bone joins valves among the `TRUE_SYSTEMS`, ivory in both themes, its dark outline holding its edge on the page.

**The lungs:** the Human Reference Atlas's `3d-vh-m-lung.glb` (v1.4, 10,942,332 bytes, CC BY 4.0) is downloaded to `~/.vizmode/data/anatomy/hra-lung/`, with the owner's leave. It is better structured than BodyParts3D for this organ: lungs, then lobes, then every named bronchopulmonary segment, and the bronchial tree with its cartilage. The pipeline reads only BodyParts3D's OBJ files, so it needs a glTF reader next, and credit per source (BodyParts3D or the Atlas).

**The lungs, from the Human Reference Atlas** (same session):

- **Reading glTF:** the pipeline now reads glTF binaries (`readGlb`): a spec names `glb`, and its parts name model `nodes`, each with every mesh beneath it.
- **The frame:** the Atlas's models are in meters, y up, the body facing +z and its left at +x. Checked against the data: the left lung's center at +x, and the Atlas heart in front of the lungs at +z. Mapped into BodyParts3D's frame and millimeters.
- **Figures:**
  - `lungs`: five lobes from the front, with the right's three, the left's two and the cardiac notch;
  - `lungs_inside`: the lobes cut along the body's plane, the airways inside;
  - `airways`: the main, lobar and segmental bronchi. The model's cartilage rings made it confetti at any size a scene gives it, so they're left out.
  - The model's tree has no trachea of its own.
- **The cut faces were missing at first.** A lobe is several closed segment meshes, and their shared faces cancelled a crossing count taken over the whole lobe. Inside is now asked of each mesh, and the heart's cutaway came out byte-identical.
- **Colors:** lung is salmon pink in both themes (`TRUE_SYSTEMS`, as bone), cut lung a paler shade of it, airways pale blue.
- **Credit per source:** every figure's index entry names its source. `anatomyCredits` owes a story one credit per source its figures came from, so BodyParts3D, the Atlas, or both, in the player's sources list. NOTICE names both.

Seen as a scene in both themes: the lungs labeled by lobe, the cutaway and the airways side by side.

**The kidneys** (`kidneys`, BodyParts3D, from the front):

- **Parts:** both kidneys, the adrenal glands, ureters, bladder and urethra; the abdominal aorta and renal arteries with their segmental branches; the inferior vena cava and renal veins.
- **No cutaway:** BodyParts3D has nothing inside a kidney (no pelvis, calyces or pyramids), so a cut would show only a solid face.
- **Colors:** kidney dark red. The urinary tract is pale and keeps its color in both themes. The adrenal glands are gold and keep it too, since the light theme turned them olive.

Seen in both themes with seven labels.

**The digestive tract, and one rule for color** (same session):

- **`digestive`:** from BodyParts3D, from the front: the esophagus, stomach, duodenum, small intestine, colon, appendix, rectum, gallbladder, pancreas and spleen.
- **Without the liver:** BodyParts3D has only the liver's caudate lobe, and no cecum or sigmoid colon. The title says so. The Atlas has a liver (`3d-vh-m-liver.glb` v1.2, 1.1 MB), waiting on the owner's leave to download. The two sources are two people's bodies, so they are never mixed in one figure: an organ from one would sit wrong in the other.
- **One rule for color:** the light theme kept turning pale tissue the wrong color. Bone went olive, a valve black, then lung, the urinary tract, glands, gut and colon in turn. That was a growing list of exceptions. Now every anatomy part keeps its own colors in every theme, as skin does, its dark outline holding its edge on a light page.
- **The heart in the light theme** is brighter than it was, and closer to a textbook plate. Checked in both themes, the heart and its cutaway, the kidneys and the gut.

**The brain** (`brain`, BodyParts3D, from the left side):

- **Lobes from gyri:** BodyParts3D splits the cortex by gyrus, which group into lobes.
  - frontal: the superior, middle and inferior frontal gyri, the precentral and orbital gyri;
  - parietal: the postcentral, supramarginal and angular gyri;
  - temporal: the superior (both parts), middle and inferior temporal gyri, and the fusiform;
  - occipital: a mesh of its own.
  - With them, the cerebellum and the midbrain's peduncles.
- **Colors:** each lobe its own, as textbooks draw them.
- **A gap:** there is no superior parietal lobule mesh, so a sliver of the hemisphere's white matter shows at the top of the parietal lobe. There is no pons or medulla either.

Seen in both themes with the lobes labeled.

**The liver** (`liver`, the Human Reference Atlas's `3d-vh-m-liver.glb` v1.2, downloaded under the owner's standing leave to download what the anatomy needs):

- **The model:** lobes down to the Couinaud segments, plus the caudate and quadrate lobes and the ligaments.
- **Two ways to divide it:** its "left lobe" is the functional one, segments II to IV, which reaches right of the falciform ligament to Cantlie's line. Patients learn the anatomical division, at the falciform ligament. So `right_lobe` is the model's right lobe with its left medial lobe, `left_lobe` its left lateral lobe, and the ligament lies between them.
- **Next:** a segments figure for surgical explainers, from the same model.
- **Color:** dark red-brown.

Seen in both themes, labeled.

**The eye** (`eye_inside`, BodyParts3D, the left eye from the side, cut through its middle):

- **Parts:** the cornea, anterior chamber, iris, lens, vitreous, retina, choroid and sclera, cut; the optic nerve leaving behind; the superior and inferior rectus muscles, cut.
- **Finding meshes by name:** the choroid and the optic nerve are part-of meshes only. The pipeline now finds a concept, when the is-a list lacks it, by the English name in each mesh's header in either archive.
- **Cuts gain `drop`.** The optic nerve's mesh is open, since the model ends the nerve short, so counting crossings painted a cut face across the front of the eye, and the cornea, iris and lens vanished. Cutting the muscles alone, then the nerve alone, found it. A part in `drop` loses its half in front of the plane with no cut face.
- **Colors:** each of the eye's tissues its own, as a section is drawn.

Seen in both themes with seven labels.

## 2026-12-14: the knee and the hip, right and left (#228)

**The issue, as triaged:** the knee and the hip, from the front and from the side, right and left from BodyParts3D's own meshes, each part labelable by key. Out for now: real units and scale, landmarks as anchors, the axial view, pathology and implants.

**What BodyParts3D has round these joints** (every mesh header in both archives, read again):

- **Bones, each side its own:** the femur, patella, tibia, fibula and hip bone have separate left and right meshes, with different vertex counts (the right femur 1,574, the left 1,623). Not one of the left bones' vertices is a right one's with x negated. They were modeled apart, not mirrored.
- **Muscles are mirrored:** 241 is-a meshes end in `M` ("Left calcaneal tendon", `FJ1405M`). Each is its right twin with x negated: 95 to 99% of their vertices match, the rest lost to simplification. That includes every thigh muscle and the iliotibial tract. A figure that has to keep the sides apart can't use them.
- **No joint tissue:** no articular cartilage, menisci, cruciate or collateral ligaments, patellar ligament, hip labrum or joint capsule, in either archive.
- **The gap is there.** The bones keep the space their cartilage fills: the right femoral head lies 1 to 6 mm from its socket, and the femur 1 to 8 mm from the tibia.

**The Human Reference Atlas, looked at for the soft parts** (its API's list of reference organs, and each model's node names from the first bytes of its file):

- **Its male knees, left and right** (`3d-vh-m-knee-r.glb` v1.2, 440 KB, and `-l`) have the four bones, the knee's articular cartilage and a meniscus, plus landmark nodes (condyles, the cruciates' and epicondyles' entheses).
- **No cruciate or collateral ligaments,** only where they attach.
- **Its pelvis** splits the hip bone into ilium, ischium and pubis, with no femur.

The two sources are two bodies and are never mixed in one figure, so a knee with cartilage and menisci would be a knee drawn wholly from the Atlas. It isn't downloaded, and is left for a story that needs it.

**Decided, the parts:**

- **Knee:** `femur`, `patella`, `tibia`, `fibula`, `joint`.
- **Hip:** `hip_bone`, `femur`, `joint`.
- **Lay names:** "Thigh bone (femur)", "Kneecap (patella)", "Shin bone (tibia)", "Fibula", "Hip bone", "Knee joint" and "Hip joint".
- **No sacrum.** It was tried in the hip: the frame cut it square at the body's middle in front, and from the side it stood behind as a spine of points. A joint figure doesn't need it.

**The joint, from the gap** (a spec's `meet`): each pixel of a bone whose surface point lies within a few millimeters of the other bone is the joint's. Its edge is an isoline of a smooth distance, so it follows the gap; triangles taken whole made a ragged band. The distance is 7 mm at the hip and 5 mm at the knee, where 7 made a fat ring round the kneecap.

That is where the bones face each other across the cartilage, which makes it the joint as a patient means it. It is not the whole cartilage: a condyle's cartilage also covers what the tibia doesn't touch with the knee straight. So the part is called the joint, never cartilage. Its FMA concepts are the joints' own, given in the spec because no mesh has them: right knee joint FMA35176, left FMA35177, right hip joint FMA35179, left FMA35180, from the EBI's FMA. It is drawn pearl, `#c9dfe6`. The palette's teal-light was tried first and read as a foreign ring.

**What shows:**

- **From the front:** the knee's joint rims the kneecap (the trochlea beside it) and runs along the joint line. The hip's is a crescent where the socket's rim meets the head.
- **From the side:** the hip shows the ball capped in its socket, the best view of the joint, and the knee's lies along the joint line and behind the kneecap. A small dark gap shows at the knee's front, between femur, tibia and kneecap, where the menisci and fat pad would be. It is true to the bones, and left as it is.

**Sides in the pipeline and the component:**

- **The spec:** `"sides": true` draws a spec twice. `{side}` in a concept's name ("{side} femur") becomes "right" or "left", and the view `lateral` becomes that side's own outer view.
- **The file:** the right is the figure's own drawing, and the left goes in its `left`, in one file. The two sides must draw the same parts. One file keeps one name per figure: chunks, exports (`storyFigures`) and the index needed no change, and a figure carries both sides for a few KB.
- **The right drawings are unchanged.** The knee's existing right sides (`knee`, `knee_side`) came out byte-identical before the joint was added, and their keys and names stay.
- **Retitled:** "The knee's bones, from the front" and "from the outer side", since one figure now holds both sides.
- **The component:** `Anatomy` takes `"side": "right" | "left"`, the right unless said, as the existing knee was. It picks the drawing and the box. A figure drawn one way refuses a side, listing the figures that take one.
- **Which side shows where,** as a doctor facing the patient sees it: from the front, the right knee's fibula is on the viewer's left. From the outer side, the right knee's front faces the viewer's right, and the left's the viewer's left. Tests check it for the knee from both views and the hip from the front.

**Size:** `knee` 5.3 KB, `knee_side` 5.7 KB, `hip` 5.9 KB, `hip_side` 5.9 KB, each with both sides; 22.7 KB in all, against the heart's 12 KB.

**Seen as scenes** (CLI `beat`, `frame`, a scratch VIZMODE_HOME, both themes):

- all eight drawings side by side;
- the right knee at size 6 from the front and the side, labeled femur, kneecap, joint, tibia and fibula;
- the left hip at size 4.6 from the front and the side, labeled hip bone, joint and femur;
- the left hip beside the left knee.

The bones keep their ivory in both themes, and the joint its pearl. The labels land on their parts. A kneecap's leader from the front crosses the femur, since the joint now rings it, and Callouts says so and suggests `open`.

**Not yet:** the leg is still the right's only; it would take `sides` in a minute. The knee's soft parts from the Atlas's knees; landmarks and units (#228's rest); a cut through the joint, where the hip's ball and socket would show best.

## 2026-12-14: the full skeleton, from BodyParts3D's own trees (#240, step 3)

**The brief:** every bone BodyParts3D names, derived from its trees, not a hand list; figures by region, front and side (and above or behind where a bone is read so), right and left from each side's own meshes; every part keyed, with a lay name and its FMA concepts; each figure vetted.

**The trees, downloaded:** only the is-a element list was on disk. BodyParts3D's download page also has the part-of element list and both inclusion lists (each concept's children), 0.95 MB in all, now in `~/.vizmode/data/anatomy/bp3d-lists/` under the owner's standing leave for anatomy data. The is-a element list there is byte-identical to the one on disk.

**What the trees hold:**

- **Is-a:** "bone organ" has 320 concepts beneath it. Its 200 leaves are single bones, each a mesh of its own, each side its own concept ("right femur"). The rest are classes ("long bone", "rib", "phalanx of finger").
- **Part-of:** the regions a figure needs, each with every mesh in it: skull (neurocranium, viscerocranium), vertebral column (cervical, thoracic and lumbar), rib cage, bony pelvis, each side's pectoral girdle, upper limb, forearm, wrist, hand, lower limb, thigh, leg and foot. Its skeletal-system subtree stops at the axial skeleton and the skull, but the regions above name the limbs' bones.
- **The sternum** has no mesh of its own and no is-a place under bone organ. Its manubrium (a "zone of bone organ"), body and xiphoid process are meshes, and the part-of tree makes them its parts.
- **One disk** is named only "intervertebral disk" (FJ3211). It lies between T12 and L1, where the lists name no disk, so it is that disk, FMA13509 in FMA.

**The census:**

- **The source names 201 bones:** the 200 is-a leaves under bone organ, and the sternum, found as the part-of whole of a bone's zones. Against a textbook's 206: no coccyx, and none of the six ear bones (malleus, incus, stapes), in either archive; and two sesamoid bones under each big toe beyond the 206, one concept a side with two meshes.
- **Beside the bones:** 23 intervertebral disks (C2–C3 to L5–S1), 14 costal cartilages (ribs 1 to 7 each side; the 8th to 10th ribs' are not modeled), and 28 permanent teeth (no wisdom teeth).
- **The hyoid's two meshes,** FJ2772 and FJ3201, are the same file twice; both are drawn, to the same pixels.
- **Generated, not listed:** `packages/scene/scripts/skeleton.ts` reads the four lists, derives the census by those rules, and writes every figure's spec from the regions it names. `--draw` draws them through `anatomy.ts`; `--check` checks names and sides (below).

**The figures, 58 in all (57 new, and the leg made sided),** by region. "Sided" figures hold each side's own drawing; the others are drawn once, both sides' paired bones keyed `right_…` and `left_…`. Parts are what shows in the view: a bone hidden behind others is left out of that view's parts.

| Region         | Figures                                                                                                                                                                       | Parts                     |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| Whole skeleton | `skeleton` (front), `skeleton_side` (from the left), `skeleton_back`                                                                                                          | 220, 140, 190             |
| Skull          | `skull`, `skull_side`, `skull_top` (from above), `skull_base` (from below, without the lower jaw)                                                                             | 24, 18, 13, 19            |
| Jaw            | `jaw`, sided, from the outer side, with the jaw joint                                                                                                                         | 16                        |
| Spine          | `spine`, `spine_side`, `spine_back`; `cervical_spine`, `thoracic_spine`, `lumbar_spine`, each with `_side`                                                                    | 48, 48, 37; 14, 29, 13    |
| A vertebra     | `cervical_vertebra` (C5), `thoracic_vertebra` (T7), `lumbar_vertebra` (L5): from above with the disk on it, and `_side` with the one above; `atlas_axis` (C1, C2) and `_side` | 2–3 each                  |
| Chest          | `thorax`, `thorax_side`, `thorax_back`: ribs, their cartilage, sternum, thoracic spine                                                                                        | 59, 47, 59                |
| Pelvis         | `pelvis`, `pelvis_side`, `pelvis_top`                                                                                                                                         | 3 each                    |
| Arm, sided     | `upper_limb`, `shoulder` (and `_side`, `_back`), `upper_arm`, `elbow`, `forearm`, `wrist`, `hand`, each with `_side`                                                          | 32, 4, 5, 4, 12, 16, 29   |
| Leg, sided     | `lower_limb`, `leg`, `hip`, `thigh`, `knee`, `lower_leg`, `ankle`, each with `_side`, but `leg`; `foot` (from above), `foot_side`, `foot_inner`                               | 31, 7, 3, 5, 5, 14, 5, 26 |

**Every bone is drawn:** `--check` finds each of the 201 bones (the sternum's three parts), the 37 cartilages and the 28 teeth among some figure's parts. A whole skeleton hides some (the hyoid behind the jaw, C2 and C3 behind the face, the palatine bones), and the region figures show them; the foot's sesamoid bones show only from its inner side.

**Keys and names:**

- **A key is the FMA term in snake case,** without its side: `femur`, `hip_bone`, `navicular_bone_of_foot`, `proximal_phalanx_of_index_finger`.
- **Numbered series take clinical keys:** vertebrae `c1`–`c7`, `t1`–`t12`, `l1`–`l5`; disks by the vertebrae on either side, `disk_c2_c3` … `disk_l5_s1`; `rib_1`–`rib_12`, `costal_cartilage_1`–`costal_cartilage_7`, `metacarpal_1`–`metacarpal_5`, `metatarsal_1`–`metatarsal_5`.
- **The sternum** is `manubrium`, `body_of_sternum`, `xiphoid_process`.
- **The teeth** are two parts, `upper_teeth` and `lower_teeth`. Keying the 28 one by one would crowd every skull figure for little: a dental figure is its own subject.
- **Each part's name** is plain English with the term where the lay word differs: "Thigh bone (femur)", "Fifth cervical vertebra (C5)", "Disk between L4 and L5", "Base bone of the index finger (proximal phalanx)". Each part keeps its FMA ids, every side's where a figure shows both.
- **A key is stable across a region's figures and views,** so a story moves from `hand` to `wrist_side` and keeps pointing at `scaphoid`.

**The views added to the pipeline:**

- `top` (front up the image, the patient's right on the viewer's right, as a surgeon standing at the head sees it);
- `bottom` (front up, the patient's right on the viewer's left);
- `medial`, a sided figure's inner side, which is the other side's view (the foot's inner arch).

**Pipeline changes, at their cause:**

- **A part's concept** is now looked up by any concept the lists name, with that concept's own FMA id. The sternum's zones tie on "most specific" in the is-a list, so they fell to the slow header scan (94 s), which matched nothing.
- **Each part is traced** inside its own label's bounding box. Tracing had scanned the whole image once per part, which dominated a 220-part skeleton.
- **Meshes are cached** across a figure's parts.
- **A figure may give its height** in place of its width, for one far taller than wide.
- **A clip may frame** by meshes (`concepts`), a joint, or both.
- **Joints' `meet` may name the pairs** that meet (humerus–radius and humerus–ulna, not radius–ulna).
- **Redrawn, the 15 earlier figures are byte-identical** to the ones checked in.

**Checked:**

- **Names:** every bone's, cartilage's and joint's FMA id was looked up in FMA 5.1 (EBI's OLS, cached in `~/.vizmode/data/anatomy/fma-labels.json`). Each term matches its label, case aside, but for the 28 teeth: FMA has since reworded them ("right upper first secondary premolar tooth" for BodyParts3D's "right upper first premolar tooth"), same ids. The joints' ids came from OLS: glenohumeral 25927/25929, elbow 35294/35295, wrist 35298/35299, ankle 35196/35197, temporomandibular 54833/54834.
- **Sides:** 105 pairs (84 bones, 7 costal cartilages, 14 teeth). Every left concept's mesh lies on the body's left (+x). None mirrors its right: at most 0.0% of a left's vertices lie on its right's mirrored vertices. In the figures, a test checks every `right_`/`left_` pair lies on the side its view puts it, and each sided limb figure's outer bone (radius, fibula, little toe's metatarsal) on its outer side, right and left.
- **Joints meet where the meshes do:** the nearest vertices of the bones either side lie 0.2–0.3 mm apart at the jaw, 0.6–1.0 mm at the shoulder, 0.5–1.1 mm humerus to ulna and 4.5 mm humerus to radius, 1.2 mm radius to scaphoid and 4.8–5.2 mm radius to lunate, 0.8 mm tibia to talus and 3.2 mm fibula to talus. Each joint's `within` was set from these.

**Weight:** the 57 new figures are 736 KB on disk, 335 KB gzipped, the largest the whole skeleton from the front at 54 KB. Their specs add 303 KB. The registry, `src/atlas-index.ts`, grows from 13.5 KB to 200 KB (2 KB to 11 KB gzipped), as it carries every part's key and name for the guide and the lint, and it ships in the viewer until the asset store holds it. In all, about 1.2 MB in the repo: far under the tens of MB at which the figures would move under the VizMode home, so they stay checked in beside the rest.

**The guide lists figures by subject, not bone by bone:** a subject's views on one line, with their part keys where they are a dozen or fewer, and a count otherwise ("skeleton", "skeleton_back", "skeleton_side": the skeleton: 220 parts, keyed as bones are). The anatomy section says how a bone is keyed, so a key can be written without a list: the FMA term in snake case, the numbered series, `right_`/`left_` in figures of both sides. Listing all 3,000-odd part keys would put the anatomy guide far past its budget. Search (step 2 of #240) is what will make every part findable by name; until then, a wrong key is answered by the lint with the figure's own keys. The anatomy guide's answer is 10.4 K characters of its 25 K budget.

**Vetted, each figure:**

- **How:** each figure was drawn through the real component, as a story draws it. Sided figures went right and left side by side, the rest alone, with five or six labels to their largest parts and a few small ones. The frames were taken in both themes and looked at, and the lint was read. Contact sheets, a region to a sheet, are outside the repo (the scratchpad's `skeleton/sheets/`).
- **The lint:** the only warnings were from the vetting's own label placement (a label asked onto one side where its leader would cross), none from the figures.
- **Changed for reading well:**
  - **The jaw** had been framed round the mandible and temporal bone, which cut the cranium square at the top and back like a box. It is now the whole skull from each side, with the joint.
  - **The ankle from the front** drew the whole foot, whose forefoot runs at the viewer and hides the joint's lower half. It now draws the mortise alone: the tibia, fibula, talus and heel bone.
  - **The shoulder:** the girdle's own box cut the upper arm bone down its length, so the figure's sides clear it (`clear`; 2026-12-17, below).
- **Left as they are:**
  - **The foot from above** is turned out about 25°, the model's own standing stance. It reads as a foot, its big toe on the inner side, and turning a view about the vertical is not worth a pipeline feature yet.
  - **The hand from the side** shows the model's fingers slightly curled, as a relaxed hand is.
- **A figure of many parts answers a wrong key with keys like it.** The lint had listed a figure's every part on a wrong key: 220 for the skeleton. It now lists them all where there are 30 or fewer, and otherwise the parts sharing a word with the key asked for, naturally sorted, up to 16 ("rib_13": those like it are left_rib_1, left_rib_2, …).

**Left out, and why:**

- **The coccyx and the six ear ossicles:** not in BodyParts3D 4.0, either tree.
- **The 8th to 10th ribs' costal cartilage:** not modeled.
- **The hip bone's ilium, ischium and pubis:** the model has one mesh per hip bone.
- **Individual teeth** are not keyed (above).
- **An orbit figure:** dropped. The skull from the front shows the orbit's bones, and a figure for each side cannot key the other side's bones the orbit shares.

**Names, reread as a patient reads them (2026-12-14, after review):** the review found the phalanges' names misleading. "Base bone of the thumb" reads as the thumb's base, which in lay and clinical speech means its joint at the wrist, on the first metacarpal. Reading every name again for anything that could point at the wrong thing, I renamed these; keys are unchanged.

- **Phalanges, by where they sit,** with the term in parentheses as other parts have it: "Thumb's bone nearest the hand (proximal phalanx)", "Ring finger's middle bone (middle phalanx)", "Ring finger's tip bone (distal phalanx)". Toes are named the same way: "Big toe's bone nearest the foot (proximal phalanx)". These were "Base / Middle / Tip bone of the …".
- **Metacarpals and metatarsals,** whose names read as the digit itself: "First metacarpal (thumb)" is now "Thumb's hand bone (first metacarpal)", and "First metatarsal (big toe)" is now "Big toe's foot bone (first metatarsal)".
- **The talus:** "Ankle bone (talus)" is now "Talus (the foot's top bone, in the ankle joint)". To a patient, the ankle bone is the bump either side of the ankle, which is the end of the tibia or fibula.
- **The hip bone:** "Hip bone" is now "Hip bone (one half of the pelvis)". Said alone, it may be taken for the top of the femur.
- **The sternum's body:** "Breastbone (body of the sternum)" is now "Main part of the breastbone (body of the sternum)", as "breastbone" alone names the whole sternum, while this is one of its three parts.

**Left as they were:**

- the carpals and tarsals' own names (scaphoid, trapezium, navicular, the cuneiforms), which are what a clinician says and point at nothing else;
- the vertebrae, disks, ribs and cartilages, numbered as clinicians number them;
- the paired skull bones, as "Left upper jaw (maxilla)", where the side names the half.

121 names changed across the specs, figures and index; the drawings are untouched.

**Vetted again after merging main** (a fix that keeps two Callouts sets' labels apart, and #224's Callouts changes): the six frames where one side's labels had overlapped the other's were redrawn with the new names, in both themes, with the vetting script no longer forcing each set to a side.

- **Clean now:** the jaw, the foot from above and the foot from its inner side. The two sets keep apart.
- **The whole arm from the side:** its sets keep apart. One warning remains, from the vetting layout: a label 0.9 from the bottom, where captions go.
- **The hand, front and side:** two hands side by side, with six labels each, did not fit a 16-unit frame. The labels ran off the edge and through the other hand, numbered or not, as a legend needs the room the other hand takes. That is the vetting layout's limit, not the figure's: a story about a hand shows one hand. Each side drawn alone reads cleanly, labels and all.

## 2026-12-14: the brain, spinal cord and eye, from the sources' own trees (#240, step 4)

The skeleton's generator is now general. `scripts/body.ts` runs a system at a time (`node packages/scene/scripts/body.ts nervous eye --census --draw --check`). Each system, in `scripts/body/`, gives a census of what its source holds, its figures, and the reason for each structure it leaves out. `--check` fails on a structure left out with no reason, compares each BodyParts3D term with FMA's label, and measures every right/left pair as a mirror.

- **The census** is every mesh under the system's root concepts, from both of BodyParts3D's trees, named by the concept whose name its file gives (else its most particular), and sided by its term or by where it lies against the model's midline (x = −0.66 mm). Atlas models add their nodes, sided by `_L`/`_R`.
- **A part's FMA id** comes from BodyParts3D's concept, or for an Atlas node from FMA's exact label in EBI's OLS, kept in the data directory's `fma-search.json` so a figure asks once.
- **Specs are written formatted** (oxfmt), as the index already was.

**The pipeline learned six things,** none of which changes an existing figure (lungs, liver, heart_inside, eye_inside and brain were redrawn byte for byte before the new figures were made; `eye_inside` was then redrawn with the zonule, a key added):

- **An Atlas node's transform is applied.** The reader threw on any; the prostate's vas deferens carries translation, rotation and scale.
- **Several Atlas models in one figure,** `glb` as a list, for one body's organs in its one frame.
- **`half`,** a part's triangles on one side of the midline, for a mesh that spans both sides (the external ear).
- **`cut.plane`,** a cut at a depth in mm rather than a fraction, to cut the brain on its midline.
- **`clip.window`,** a piece of the frame, as fractions of it, to show a detail of a ring (the eye's drainage angle).
- **A node beneath another, drawn as its own part, leaves the other's.** An Atlas node holds every mesh beneath it, so the retina held the macula, fovea and optic disc. A mesh two parts hold now goes to the part holding fewest.

**The sources' two sides mirror each other, and the skeleton's check missed it.** `--check` measures each pair as surfaces: the right's triangles mirrored about the plane that best fits the pair, then each left vertex's distance to them.

- **The brain:** 78 of its 89 pairs lie within 0.5 mm of their mirror at the 90th percentile, and the other 11 within 1.3 mm. The halves are one half mirrored and remeshed. The brain's midline structures (cerebellum, pons, medulla, midbrain, hypothalamus) are two halves under one concept, cut flat at the midline.
- **The eye:** BodyParts3D's two eyes, muscles, eyelid plates, tear ducts and orbit nerves are mirrors too (90% within 0.15 to 1 mm). The Atlas's eyes are mirrors with every part's triangle count the same.
- **The skeleton:** measured the same way, 61 of its 105 bone, cartilage and tooth pairs lie within 0.5 mm of their mirror (the fifth rib 0.03 mm, the femur 0.30, the patella 0.33, the scapula 0.32); others are distinct (the tibia 1.31, the humerus 1.91, the radius 3.0). The entry above says "None mirrors its right: at most 0.0% of a left's vertices lie on its right's mirrored vertices." That test asked for exact vertices mirrored about x = 0. It misses a mirror about the model's true midline, x ≈ −0.66, and a mirror remeshed, so its claim is wrong. The sided figures still draw each side from its own meshes, which is all the guide promises; whether the skeleton's right and left figures should say that many of their bones are mirrors is the coordinator's call, and nothing here changes them.

### The brain and spinal cord

**The census (nervous):** the source names 219 structures; 145 are drawn in 12 figures, 74 left out.

- **The brain** is BodyParts3D's, FJ1730 to FJ1843, by gyrus. The lobes come from the part-of tree, with three of the source's slips mended by rule:
  - the orbital gyrus is filed in no lobe; it is the frontal lobe's;
  - the superior temporal gyrus's two parts sit under an is-a class only; they are the temporal lobe's;
  - the parahippocampal gyrus is filed both ways; it is drawn with the limbic lobe (the cingulate gyrus's).
- **The superior parietal lobule exists** (FJ1835/FJ1836). The entry of 2026-12-13 said it did not, and the `brain` figure drew its place as white matter, labeled so. With it, the parietal lobe is whole, and the lobes' figure from the side has no `white_matter` part. Since figures became assets, a figure's next version keeps every key of the one it follows (notebooks/assets.md), so the corrected figure is an asset of its own, `brain_lobes`, and `brain` stands as it was, mislabeled where its white matter shows. Whether to retire it is the catalog's owner's call; the pipeline has no way yet to write a retired figure.
- **The spinal cord is the Atlas's.** BodyParts3D holds only the top 36 mm of the cord's central canal. The Atlas's male cord comes by segment, C1 to S5, and its intervertebral disks are in the same frame; FMA names the segments "C5 segment" and so on (FMA71183).
- **Nerves:** BodyParts3D holds only the orbit's, which are drawn with the eye.

**Figures, each from one source:**

- **BodyParts3D:**
  - **`brain_lobes`, `brain_top`, `brain_base`:** by lobe, with the cerebellum and brainstem; from below, the optic nerves, chiasm and tracts, the pituitary, mammillary bodies and pons.
  - **`brain_inside`:** cut on the midline, the right half seen from the left, with 27 parts.
  - **`brain_deep`, `brain_deep_top`:** the caudate, putamen, thalamus, hippocampus and amygdala, each its own color as textbooks draw them, with the brainstem.
  - **`ventricles`, `ventricles_top`, `ventricles_front`:** the fluid spaces and the choroid plexus.
  - **`visual_pathway`:** from above, eye to occipital lobe.
- **The Atlas:** `spinal_cord` from behind and `spinal_cord_side` from the left, 30 segments with the disks.

**Changed for reading well:**

- **`brain_deep`** first drew the internal capsule and lateral ventricles; they wrap the deep structures and hid them, and all of it was one gray-pink. Now each structure has its own color, and the capsule and ventricles are left to their own figures.
- **`spinal_cord`** from the front put the disks over the cord; it is drawn from behind.

**Left out, and why:**

- the eye's nerves (32 of the census, both sides), drawn with the eye;
- the nucleus pulposus (21), inside its disk;
- 13 structures too small to point at in a figure of the whole brain (the habenula, stria terminalis, medial geniculate body …);
- the insula, under the opercula in every whole-brain view;
- the internal capsule, which hides the deep structures;
- the tentorium;
- the left fornix (the midline cut shows the right half's);
- the lowest two lumbar disks, below the cord's end.

### The eye

**Drawn from one side, the left,** since both sources' eyes are mirrors. The census: 97 structures (BodyParts3D's eye and the Atlas's two eyes); 46 drawn in 8 figures, 51 left out, nearly all the right eyes.

- **BodyParts3D:**
  - **`eye_inside`:** as before, now with the zonule.
  - **`eye_muscles`:** from above, without the eyelid's lifting muscle, which would hide the superior rectus.
  - **`eye_muscles_side`:** from the outer side, with the lifting muscle.
  - **`eye_nerves`:** the orbit's nerves from above.
  - **`tear_system`:** from the front, the tear gland, eyelid plates, canals, sac and duct to the nose.
- **The Atlas,** for what BodyParts3D lacks:
  - **`eye_front_inside`:** the front of the eye cut through its middle, with the ciliary body, trabecular meshwork, Schlemm's canal, limbus and conjunctiva.
  - **`eye_angle`:** the drainage angle up close, at the top of that cut.
  - **`retina`:** the back of the eye from the front, with the macula, fovea and optic disc, the disc on the nose's side.
- **FMA ids for the Atlas's parts:** found by FMA's own labels ("Left scleral venous sinus" for Schlemm's canal, "Left fovea centralis", "Humor of left vitreous body"). FMA has no trabecular meshwork, and files the ciliary processes by no side, so those carry none.
- **Left out:**
  - the right eyes;
  - the check ligaments, behind the muscles;
  - the pupil, a hole the iris draws.

**Vetted:** each figure was drawn through the real component in both themes, with eight to fourteen labels, and looked at; the lint was clean on every one. A test checks the left eye from the front has its tear gland outward and its optic disc toward the nose, and a brain from the left its front on the viewer's left.

**As assets** (after merging `integrate-240`): the generator writes each figure through `writeFigure`, filed under its system's regions and systems (the brain and eye under "head"; the cord under "neck" and "back"; the brain's figures "nervous", the eye's "sensory" and "nervous", the visual pathway both). `--checked`, run after the vetting above, records the check on the figures drawn, so all 20 stand as checked; a spec keeps its check across a redraw, as the skeleton's do. Sheets: the scratchpad's `systems-b/nervous_{dark,light}.png` and `eye_{dark,light}.png`.

**Size:**

- **The brain and cord:** 98 KB of figures and 50 KB of specs.
- **The eye:** 54 KB and 19 KB.
- **The index** grew 37 KB.

### The ear

**The census:** one structure. BodyParts3D's ear is a single concept, "external ear" (FJ2811), one mesh holding both auricles (x from −84 to 83 mm). It has no ear canal, eardrum, ossicles or inner ear in either tree, and the Human Reference Atlas has no ear among its 81 reference organs.

**The figure:** `ear`, the left auricle (`half`, the mesh's triangles left of the midline) from the left, on the skull's bones round it: temporal, parietal, occipital, sphenoid, frontal, cheekbone, upper and lower jaw.

- **Framing:** a box round the ear alone cut the bones square, as the jaw's figure once did, so it frames the whole skull's side.
- **Vetted** in both themes with eight labels; the lint was clean.

The ear's two halves are one mesh, so they can't be measured as a pair, and the side drawn is the left, as the brain's and the eye's are.

### The reproductive organs

**The census:** 75 structures; 54 drawn in 10 figures, 21 left out.

- **The male organs are BodyParts3D's,** whose trees file them under no reproductive system, so the census starts from their own kinds: testis, epididymis, deferent duct, seminal vesicle, prostate, the corpora, the glans, and the penis's and testicles' vessels.
- **The female organs are the Human Reference Atlas's female body** (the Visible Human female). Its uterus, uterine tubes, ovaries, pelvis and mammary glands share one frame: drawn together, the uterus sits behind the pubis and the ovaries by the pelvis's side walls, as they should. BodyParts3D is a man's body and has none.
- **The prostate by zone is the Atlas's male body's,** with transforms on its vas deferens (the reader now applies them). Its `vas_deferens_L` lies on the body's right and `_R` on the left; the generator now sides an Atlas node by where its middle lies when its name says otherwise, as it does a BodyParts3D mesh (below), and the skeleton's test of both-sided figures caught the swap.

**The sides, measured:** the testes, epididymides and seminal vesicles are near mirrors but not quite (90% within 0.6 to 1.4 mm); the deferent ducts and testicular vessels take paths of their own; the dorsal arteries of the penis are mirrors (0.32 mm). The front figures draw both sides from their own meshes, keyed `right_`/`left_`.

**Figures, each from one source:**

- **BodyParts3D:** `male_reproductive` from the front on the hip bones and sacrum, and `male_reproductive_side` from the left with the left's own organs and the sacrum's left half.
- **The Atlas:**
  - `prostate` from the front and `prostate_side`, by zone, with the seminal vesicles and the vasa deferentia;
  - `prostate_inside`, cut across from above, the zones as an MRI shows them, though from above (the right on the viewer's right, as every top view here is);
  - `female_reproductive` from the front, in the whole female pelvis;
  - `female_reproductive_side`: the uterus, left tube and ovary from the left, without bones, since the hip bone stands in front of them and the sacrum alone floated;
  - `uterus_inside`, cut down its middle;
  - `breast`, the left breast from the front with its fat taken away, so its lobes and ducts show; and `breast_inside`, cut down its middle, the nipple and areola whole at the front.

**FMA ids:** by FMA's own labels: "Lower uterine segment", "Internal cervical os", "Fimbria of left uterine tube", "Lobular fat of left breast", "Set of lobes of mammary gland", and the female pelvis's "Left ilium", "Left ischium" and "Left pubis" for each hip bone's three. Every part of every reproductive figure has one.

**Left out:**

- the penis's and testicles' vessels, thin and behind the organs, left to a figure of vessels;
- the Atlas prostate's apex and base, drawn as its zones, and its ducts inside them;
- the pelvis's spongy bone, inside the compact;
- the tube's abdominal opening, drawn as the tube's end;
- the right breast (drawn from the left).

**Vetted:** each figure drawn through the component in both themes with eight labels, looked at, and the lint clean. Changed for reading well:

- the female pelvis was framed round the organs, which cut its bones square; it frames the whole pelvis;
- the breast from the front drew only its fat; the fat is taken away;
- the female side view had drawn two parts, the hip bone hiding the rest.

The placenta (the Atlas's full-term placenta) is not drawn: it is a pregnancy's organ, not the reproductive system's, and has no body frame to put it in.

### The muscles

**The census:** 392 structures under the is-a tree's "muscle organ", "zone of muscle organ" and "head of muscle organ" (and the trapezius's two parts, filed as organ zones only); 154 drawn in 21 figures, 238 left out.

- **The left muscles are mirrors.** Each left mesh is a right file with an M, its vertices the right's mirrored about x = 0, so the muscles are drawn from the right alone, on the right's bones and the midline bones' right halves. Every title says "right".
- **A muscle the source has only as heads or parts is one part,** keyed and named as a patient names it: the biceps and triceps, deltoid, trapezius, pectoralis major, gastrocnemius, biceps femoris, pronator teres, flexor carpi ulnaris, adductor pollicis and hallucis, flexor pollicis and hallucis brevis. Their FMA ids are the wholes' ("Right biceps brachii", FMA37671). The named muscles of a group stay their own: the quadriceps' rectus femoris and three vasti, the levator ani's three.
- **Regions come from FMA's is-a tree** ("muscle of forearm", "muscle of pelvic girdle"). The source files a head or zone under none, so those 22 take theirs from a table (`UNFILED`), as any atlas places them.
- **Two source errors, fixed at the cause in the generator:**
  - some headers name the wrong side: FJ1469M, a left mirror file, says "Right flexor pollicis brevis", and the middle pharyngeal constrictors' two are swapped. A mesh is now sided by where it lies and given the other side's concept when its header disagrees. It changed no figure of the other systems.
  - one header names nothing (FJ1450); its mesh is named by its most particular concept.

**Figures,** each on the bones of its own region only. A first draw put every bone in every figure: the foot from below showed the arm, ribs and shoulder blade above it, and the pelvic floor from above showed the skull.

- **The whole body's right half:** `muscles` (front), `muscles_back` and `muscles_side`, 126 to 160 parts.
- **By region:**
  - `shoulder_muscles` and `_back`;
  - `arm_muscles` and `_back`;
  - `forearm_muscles` and `_back`;
  - `hand_muscles` (the palm);
  - `hip_muscles` (behind) and `_side`;
  - `thigh_muscles` and `_back`;
  - `leg_muscles` and `_back`;
  - `foot_muscles` (the sole);
  - `neck_muscles` (the right side);
  - `back_muscles`;
  - `torso_muscles` (first `trunk_muscles`, retired: 2026-12-17, below);
  - `pelvic_floor_muscles`. From above, the sacrum covers the floor's back half and one side alone reads as a scrap, so it is drawn from below, framed on the pelvis's half.

**Left out:**

- the 195 left muscles;
- 16 muscles of the larynx, pharynx, tongue and palate, inside the throat and mouth (drawn since in the throat's figures, 2026-12-17);
- the eye's 7, drawn with the eye;
- 20 deep muscles hidden behind others in every figure that draws their region (the rotatores, intertransversarii, semispinalis cervicis, gemelli, obturators …). The generator now records the parts a drawing found hidden (a spec's `hidden`), and the census gives that as the reason, naming the figures.
- **Missing from BodyParts3D 4.0 altogether:** the rectus abdominis, latissimus dorsi, internal oblique, transversus abdominis, quadratus lumborum, multifidus, the chewing muscles, and the face's but the platysma. The guide says so.

**Vetted:** every figure drawn through the component in both themes with eight labels and looked at on sheets (`systems-b/muscles_{dark,light}.png`); the lint was clean on each.

### Skin

**No figure.** BodyParts3D holds the skin as one surface (FJ2810, "skin"), with the head's hair (FJ2813) and the pubic hair (FJ2815). The Atlas's skin (male and female) is likewise one surface mesh each. Neither has layers (epidermis, dermis, fat) or glands, so there is nothing to part or to point at; a body's outline is all it would draw.

## 2026-12-14: the review of the nervous, sensory, reproductive and muscle figures (#240, step 4)

The coordinator's review of the sheets found three faults.

- **The glans's label ended on the left testicle** in `male_reproductive`. The glans is not hidden in that view: it shows whole between the testicles. The label's dot had been placed off its own shape, the fault step 4a fixed in `src/callouts.ts` (`startOn`). With that merged, the dot lands on the glans in both themes. Where the layout puts the label below, its leader still crosses the left testicle's edge to reach it; that is the label layout's path, not the figure's.
- **The arm's figures showed a strip of ribs and vertebrae.** The figures were already right: each regional muscle figure draws only its own region's bones (the arm's: the shoulder blade, collarbone, upper arm bone, radius and ulna). The sheet was wrong. After the region fix I redrew only nine of the eighteen regional figures, and built the sheet from the frames I had, so the arm's, shoulder's, forearm's, hip's and others' frames on it were drawn before the fix. Every figure is now drawn again from what is committed, and a test pins the arm's bones.
- **"brain" is retired.** It labels the superior parietal lobule as white matter. A spec's `retired` (when and why) makes its asset stand "retired": search and a new story's names pass it by, and the version stories drew is kept in `kept/brain/`. `writeFigure` now keeps the version a figure follows across a redraw that changes nothing, which it used to drop, and a new standing, like a new drawing, follows the version it replaces.

**The two generators.** Step 4a's organ systems had a generator of their own, which found structures in the same trees by different code. The two became one on 2026-12-17 (below). 4a's stray check (`body.ts --strays`) covers this step's BodyParts3D specs too, and finds no strays.

## 2026-12-14: four organ systems, from BodyParts3D's trees (#240, step 4)

The heart and vessels, the lungs and airways, the kidneys and urinary tract, and the digestive tract and liver: 33 figures, 581 parts. `packages/scene/scripts/body.ts` makes 32 of them, each system a module of `scripts/body/` (`heart.ts`, `lungs.ts`, `urinary.ts`, `digestive.ts`), their parts keyed by what shows (`keyed.ts`); `kidney_inside` is the Human Reference Atlas's.

**How a system is found.** A system is the union of part-of regions and is-a classes, with neighbors:

| system                    | part-of regions                                   | is-a classes                                                                                          | neighbors     |
| ------------------------- | ------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ------------- |
| heart and vessels         | heart, cardiovascular system, vasculature of body | artery, vein, segment of artery, arterial trunk, venous trunk, vascular tree, wall of cardiac chamber |               |
| lungs and airways         | respiratory system                                | laryngeal cartilage, epiglottis, diaphragm                                                            |               |
| kidneys and urinary tract | urinary system                                    |                                                                                                       | adrenal gland |
| digestive tract and liver | gastrointestinal tract                            |                                                                                                       | spleen        |

- **Structures.** Each mesh's structure is the concept it is its own: the one its header names, else the most specific; on a tie the one beneath the other in the trees wins, else the longer term ("parenchyma of pancreas" over "pancreas").
- **Tissue and color** are read from the term, in order: a gallbladder is bile, not bladder, and a mesentery is not gut. The lungs' own circulation is judged by mesh membership, not by name, and takes the other color, so the pulmonary arteries are blue and the pulmonary veins red.
- **The ventricles' wall** is one mesh that no part-of whole of the heart holds. It comes in by the is-a class "wall of cardiac chamber".
- **A concept named once for both sides,** with meshes wholly on each side ("lumbar artery", "artery of central sulcus"), is a structure per side. One whose meshes lie on one side only, as the splenic artery, is one structure, unpaired.
- **A side that names part of one organ is not the body's side.** This covers the left coronary artery, whose branches reach the heart's right, the liver's right portal vein, and the stomach's right gastric artery. It is read as part of the name, never checked against where the meshes lie.

**Census,** as counted then (`node packages/scene/scripts/body.ts --census` counts by the one rule of 2026-12-17, below):

| system                    | concepts its part-of regions name | structures | meshes | tops (no whole of their tissue) | untyped                                       |
| ------------------------- | --------------------------------: | ---------: | -----: | ------------------------------: | --------------------------------------------- |
| heart and vessels         |                               379 |        635 |    997 |                             104 | the four chambers' cavities, spaces not drawn |
| lungs and airways         |                                92 |         86 |    291 |                              24 | subdivision of laryngopharynx                 |
| kidneys and urinary tract |                                10 |          8 |      8 |                               8 |                                               |
| digestive tract and liver |                               121 |         78 |    137 |                              24 |                                               |

**What BodyParts3D has, and lacks:**

- **The liver:** it does have one, as hepatovenous segments II to VIII and the caudate lobe, with its hepatic arteries, portal and hepatic veins and bile ducts. The entry of 2026-12-13 had it as only the caudate lobe, which was wrong.
- **The lungs:** no lung surface and no pleura. They have bronchial trees and vessels for each segment, and the Human Reference Atlas has lobes but no pleura either. So no figure draws the pleura.
- **Missing from the digestive tract:** no cecum of its own (its one mesh is the ileocecal junction's), no sigmoid colon and no common bile duct. The bile ducts end at the common hepatic duct and the cystic duct.
- **The larynx:** the thyroid, cricoid, arytenoid, corniculate and cuneiform cartilages, and the epiglottis (FJ2770). The diaphragm is one mesh.
- **The kidneys** are one mesh each: no cortex, medulla or pelvis. So the kidney cut open comes from the Human Reference Atlas.

**Wholes.** A structure's whole is its nearest part-of ancestor of the same tissue. Failing that, it is the whole its is-a class names, on its side: "tributary of popliteal vein" makes the right popliteal vein the right genicular vein's whole. A whole is never a class with is-a children ("femoral artery"), nor a tree or system every vessel is part of. Veins are mostly is-a only, so the class names carry their drainage.

**Keying.** Each figure draws every structure as its own part once, to measure what shows. A structure is keyed if it shows large enough to point at: an area of `keyed` times what the figure shows, or a reach along the figure of that share's square root, which keeps a long thin vessel. Otherwise it folds into its whole.

- A whole with no mesh of its own is keyed only as all of itself. Where any of its parts is keyed, the rest are too, so the aorta's arch stands beside its descending part and never inside a part named "Aorta".
- A top too small, with nothing keyed beneath it, is left out of that figure: the whole body has no room for a genicular artery, which the leg's figures key.
- A figure of both sides keys a pair's twin whenever one side is keyed.
- **Folds** key a concept as one part, as the liver in the whole digestive system, a lung lobe's bronchi, or a lobe's arteries and its veins apart. Where BodyParts3D parts no whole, a fold keys a pattern over terms: the brain's arteries by the territory each feeds (the internal carotid, and the anterior, middle and posterior cerebral arteries), as a patient's stroke is told. BodyParts3D has no left middle cerebral artery concept, only its branches.

**Names.** A part is named by its whole FMA term, which for a vessel or an airway is what a doctor says too. `LAY` replaces only what a patient would misread or a doctor would not say:

- "Ventricles" for the wall of ventricle;
- "Aortic arch", "Pulmonary trunk", "Celiac trunk", "Portal vein", "Bladder", "Circle of Willis";
- "Liver segment IV";
- "Right apical segmental bronchus", for the source's "bronchial tree";
- the coronary arteries as a cardiologist names them: "Left main coronary artery", "Left anterior descending artery", "Circumflex artery", "Posterior descending artery", "Diagonal arteries";
- "Main artery of the thumb" for "arteria princeps pollicis".

A key is the name in snake case, at most 64 characters (the asset contract): "lad_right_ventricular_branches" is given where the name runs longer.

**The skeleton behind.** A whole body's, a limb's, the neck's, the abdomen's and the urinary tract's figures carry the skeleton as one part, "skeleton", with system "context". It is drawn faint (opacity 0.22) beneath every other part (`behind`), and in full when highlighted.

**Fading, fixed at its cause.** A part highlight leaves out was mixed toward the dark background. With true colors on a light page it went darker and muddy. It is now drawn at opacity 0.38 in its own colors, as a layer, so the page shows through in either theme.

**Checks,** `--check`:

- **Names against FMA** (EBI's OLS, cached): every term matches but three.
  - FMA3807's "right conus artery" is "Conus branch of right coronary artery" in FMA today. The id is the same, and the lay name follows FMA.
  - FMA50532 and FMA50533, the right and left anterior spinal artery, are not in FMA as OLS has it. They are drawn inside the vertebral arteries' parts.
- **Sides against the meshes:** every part a name puts on a side lies there. Three concepts were found whose meshes lie where the concept is not. They are left out of the census (`MISPLACED`):
  - the right anterior segmental pulmonary artery, whose two meshes lie beside the right kidney, 20 cm below the lung;
  - the right and left ascending lumbar veins, each on the other's side.
- **Laterality:** each sided figure (the arm's and leg's vessels) is drawn from each side's own meshes, never mirrored. The skeleton test that every right_/left_ pair lies where its view puts it passes over all of them.
- **What no figure draws:**
  - 52 of the vessels' 635 structures: small tops such as the suprarenal and pudendal tributaries, the lumbar veins and the liver's segmental hepatic vein tributaries. They are too small for the whole body and in no region drawn;
  - the mesenteries and the colon's taeniae, left out of the digestive figures on purpose.

**The figures**, each drawn through the component with Callouts, in both themes, at story sizes, and looked at. The sheets are `systems-a/sheets/<system>_{dark,light}.png` in the session's scratch.

| system                    | figures                                                                                                                                                                                                                                                                                                                                 |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| heart and vessels         | heart_back, coronary_arteries, coronary_arteries_back, cardiac_veins, great_vessels, arteries and veins (the whole body over a faint skeleton), neck_arteries (from the right), brain_arteries (from below), arm_arteries, arm_veins, leg_arteries, leg_arteries_back, leg_veins (each right and left), abdominal_arteries, portal_vein |
| lungs and airways         | bronchial_tree (by lobe), segmental_bronchi, pulmonary_vessels (by lobe, arteries and veins apart), larynx, larynx_back, diaphragm (with what passes through it)                                                                                                                                                                        |
| kidneys and urinary tract | urinary_tract_side, kidneys_back (under the lowest ribs), kidney_vessels, kidney_inside (the Human Reference Atlas's left kidney cut open: cortex, pyramids, papillae, sinus)                                                                                                                                                           |
| digestive tract and liver | digestive_system (the liver, pancreas, jejunum and ileum each one part), intestines, liver_segments (front and back, Couinaud's II to VIII and the caudate lobe), liver_vessels, bile_ducts, pancreas (with the duodenum and spleen)                                                                                                    |

- **kidney_inside:** the capsule is dropped from the cut, since its section would cover the inside. The pyramids take the liver's darker red, so they stand out from the cortex.
- **Weight:** the 33 figures are 564 KB raw and 277 KB gzipped, with 256 KB of specs, so they are checked in.
- **Search:** every figure is filed by region and system, and checked. A search finds each by plain words: "coronary arteries", "circle of willis", "voice box", "kidneys from behind" and "liver segments" each answer with the figure first.

**Left, and why:**

- **The functional tissue units** (nephron, alveolus, liver lobule) are in the Human Reference Atlas only as 2D illustrations (SVG). They need an importer of their own, written up below (the review round, 2026-12-14).
- **FMA ids on the Human Reference Atlas's parts**: done in the review round, below.
- **The pleura:** in neither source.

## 2026-12-14: the review of step 4's figures (#240)

The coordinator's review of the organ systems' sheets found six faults. Each is fixed at its cause. The new sheets are `systems-a/sheets-2/` in the session's scratch.

**A misplaced mesh in pulmonary_vessels.** A blue piece lay below the lungs, labeled "Arteries of the right upper lobe". It was FJ2041 and FJ2044, the right anterior segmental (pulmonary) artery's two meshes, which lie beside the right kidney. The census already left that concept out (`MISPLACED`, by concept). But the right upper lobe's part was a fold of its lobe's arteries by pattern, and the fold reached the meshes through the lobe's other concepts. So the census was the wrong place for the exclusion.

- **`MISPLACED` moved into the pipeline** (`scripts/anatomy.ts`), by mesh, not by concept. Every lookup leaves those meshes out: a concept's meshes, the lists, the headers and the census. A spec can't draw one by any route.
- **Two more found by the check below:**
  - FJ2190, one of the right fibular vein's three meshes, lies in the left thigh, 30 cm from the other two;
  - FJ2186 and FJ2199, named "tributary of deep palmar venous arch" (the hand), lie in the soles of the feet. leg_veins drew them as a part named for the hand. The check can't find a mesh that lies with the rest under a wrong name; it was seen in a trace.
- **The ascending lumbar veins** (FJ3589, FJ3493), each on the other's side, stay excluded, now by mesh.

**The stray check**, `node scripts/body.ts --strays` (also run by `--check`). It covers every BodyParts3D spec, this system's and the skeleton's, 100 of the 105 specs, each side of a sided one. It links boxes that come within 75 mm of each other (`STRAY`), and reports every set apart from the largest:

- a part whose meshes fall into more than one set;
- a figure whose parts fall into more than one set.

75 mm is wider than any true gap in one structure: the carotid's and the internal iliac's pieces are 61 mm apart. Before the fixes, it found:

- in great_vessels and heart_back, the left brachiocephalic vein's FJ3530, 300 to 363 mm away. That mesh is the left superior epigastric vein, a branch reached through the left internal thoracic vein, which BodyParts3D lacks;
- in veins, the right fibular vein's FJ2190, 295 mm away;
- with the right anterior segmental artery added back as a probe, its meshes, 211 mm from the rest of the right upper lobe's arteries.

Now it finds none.

- **A part keeps only what lies with its own** (`attached` in `scripts/body/keyed.ts`): a part's structures linked the same way, keeping the set that holds the part's own concept. The superior epigastric vein drawn as a piece of the brachiocephalic, 30 cm down the chest wall, is gone that way. It is not misplaced, only unattached.

**The limb figures' labels.** Each was drawn alone, each side, in both themes, with the labels the review named. Alone, nothing collides or clips:

- "Pectoral branch of thoraco-acromial artery" and "Axillary artery" stand apart;
- "Descending genicular artery" is printed once;
- "Anterior interosseous artery" is whole.

The faults were the vetting layout's, two sides side by side at half width each, not the figures'.

**The context skeleton** was bone's cream at 0.22 opacity, which over the dark page reads olive. It is now the palette's `gray-light`, a neutral, judged in both themes on the organ figures: gray over near-black, pale gray over white.

**urinary_tract_side:**

- **It drew both sides from the right,** so the far side's adrenal gland was labeled beside the near kidney. A figure of both sides seen from one side now draws only that side's paired structures and the middle's. Its title says "A man's right kidney and urinary tract, from the right".
- **The long line from the bladder** is the urethra (FJ3148, FMA19667). BodyParts3D's body is a man's, and the urethra runs on through the penis, which no figure draws. It belongs, so it stays, named "Urethra, through the penis" so it reads as what it is.

**A label's dot on its own part** (`src/callouts.ts`, `startOn`). A leader leaves its part where the line from the part's middle toward the label meets the part's outline, then moves 15% of the way in toward the middle of the shape it met. For a branching shape, a tree of vessels, the middle of its box lies off it, and 15% in can leave the shape, landing on whatever is drawn across it. The dot now stays on its own shape: where 15% in leaves it, the dot sits in the middle of the line's first stretch inside the shape. A test draws a thin fork with a bar across it; without the fix the dot lands on the bar. In pulmonary_vessels, each dot now sits on its own lobe's vessels. (The pulmonary arteries are blue there and the veins red, by the oxygen they carry.)

**FMA ids on the Human Reference Atlas's parts.** The atlas's crosswalks map each model node to UBERON. Each was downloaded to `~/.vizmode/data/anatomy/hra-crosswalk-<organ>/`, with the UBERON terms from OLS in `uberon-xrefs/`. Each part takes its UBERON term's FMA cross-reference, checked against FMA's label in `--check`. Where UBERON gives none, or the part is more or less than its node, it takes FMA's concept for what the part's name says. The table, with the reasons, is each system's `terms` in `scripts/body/` (`lungs.ts`, `urinary.ts`, `digestive.ts`):

- the lungs' lobes: UBERON's cross-references, FMA7333, 7383, 7337, 7370, 7371; the tracheobronchial tree, FMA7393;
- airways:
  - VH_M_bronchus (UBERON "bronchus") draws the windpipe and the main bronchi, so FMA7394 Trachea and FMA7405 Main bronchus;
  - the lobar bronchi have no cross-reference, so FMA7406 Lobar bronchus;
  - the segmental bronchi, FMA7407;
- kidney_inside:
  - capsule, FMA66610 "Fibrous capsule of kidney";
  - cortex, FMA74285 and FMA17633 (renal column);
  - pyramids, FMA258874 "Renal pyramid of left kidney" (the figure is the left kidney);
  - papillae, FMA15622;
  - the hilum node, which fills the sinus, FMA15610 and FMA284412, and is now named "Renal hilum and sinus, where vessels and the ureter enter";
- liver:
  - the right lobe, FMA13362 "Right lobe of liver (classical)" and FMA14500, the medial segment it holds;
  - the left lobe, left of the falciform ligament, FMA14501 "Lateral segment of left lobe of liver";
  - quadrate, FMA13364; caudate, FMA13365; falciform ligament, FMA15823; round ligament, FMA14079 "Ligamentum teres of liver".

**Checks:**

- `--check`: names, sides, strays and the atlas's terms are clean. The exception, as before, is FMA50532 and FMA50533, the anterior spinal arteries, which are not in OLS's FMA.
- Coverage: 54 of the vessels' 635 structures are in no figure, up from 52. The two added are the plantar venous arch's tributaries, right and left. They now fall just below leg_veins' keying threshold, where the dorsal venous arch, which the misnamed "palmar" foot meshes had hidden, is keyed again.
- leg_veins gains the fibular vein, keyed now that its mesh in the other thigh is gone.

### The tissue units: what their importer needs (to start cold)

The Human Reference Atlas draws its functional tissue units as 2D illustrations, not 3D models. So they need an importer of their own, beside `scripts/anatomy.ts`'s mesh path. Everything below was looked at on this computer.

- **The data** (downloaded, CC BY 4.0), in `~/.vizmode/data/anatomy/hra-ftu/`:
  - `2d-ftu-kidney-nephron.svg` (1.9 MB, 9,016 paths, 901 groups);
  - `2d-ftu-kidney-renal-corpuscle.svg` (4.5 MB, one embedded `<image>`, which must be dropped or the corpuscle redrawn);
  - `2d-ftu-liver-liver-lobule.svg` (1.7 MB, two insets);
  - `2d-ftu-lung-pulmonary-alveolus.svg` (0.5 MB);
  - `2d-ftu-small-intestine-villus.svg` (2.0 MB);
  - `ftu-illustrations.json`, the catalog of 27 units. Each unit's `mapping` lists its nodes, each with `svg_group_id`, `svg_id`, `representation_of` (a Cell Ontology or UBERON IRI) and `label`. The other 22 units' SVGs are at the catalog's `illustration_files` URLs.
- **The structure:** each SVG has a `Crosswalk` group, then one top-level `<g id>` per structure or cell type: `Distal_Convoluted_Tubule`, `Thick_Ascending_Limb_Of_Loop_Of_Henle` or `Renal_Corpuscle` in the nephron, `Hepatocyte` or `Kupffer_Cell` in the lobule, `Type_I_Pneumocyte` in the alveolus. Numbered repeats are `Renal_Corpuscle_1` and so on. Illustrator escapes appear in ids (`_x5F_` is `_`). The alveolus also has unnamed `g101`-style groups, which are art, not parts.
- **The method:** the same as the 3D path after projection. Make a label image, trace it into loops (`contours`, `simplify`, `smooth`, `encode` in `scripts/anatomy.ts`), and write the figure with `writeFigure`.
  - Rasterize each named group alone, in a flat label color, its fills and strokes forced to that color and every other group hidden, at about 1000 px on the long side.
  - Composite the groups in document order, so a later group covers an earlier one, as the illustration does.
  - The rasterizer: neither resvg nor rsvg-convert is installed. ImageMagick (`magick`) and Inkscape are. Inkscape's `--export-id=<id> --export-id-only` renders one group, which suits this. Or install resvg (`brew install resvg`), which is faster and deterministic. Keep the downloads untrusted: write the recolored SVG to scratch, and run the rasterizer on it from another directory.
  - The illustrations' own shading is not wanted. The house style shades from the label image, as for meshes, with `light` from the region's distance to its edge, there being no depth.
- **Names and terms:** each part's key comes from its `svg_group_id` (lowercased, `_x5F_` unescaped); its name is the catalog's `label`, put in plain words (FMA's or a textbook's, as LAY does). Its terms:
  - for a structure, UBERON's FMA cross-reference, found as done for the 3D organs above (OLS's UBERON record, then the FMA label checked by `checkTerms`);
  - for a cell type, a Cell Ontology id, which has no FMA equivalent for most cells. The asset contract's `terms` would need a `cl` field, a change to `src/catalog.ts` and its test.
- **Fold to what a story points at:** the nephron's ~150 mapped nodes are too many to label. Fold them by segment (corpuscle, proximal tubule, loop of Henle's limbs, distal tubule, collecting duct), as the vessel figures fold by territory. Fold the lobule by cell type: hepatocytes, sinusoids, Kupffer and stellate cells, and the portal triad's vessels and duct.
- **Scale and view:** an illustration has no millimeters. The figure's `views` is `["illustration"]` and its `regions` are the organ's. Add a `scale` note to the asset if the contract gains one.
- **Vetting:** as for every figure, through the real component with Callouts, both themes, at story sizes, from the local CLI.

## 2026-12-14: the tissue units, from the Human Reference Atlas's illustrations (#240, step 4)

Six figures, from the five illustrations the section above names: `nephron` (9 parts), `renal_corpuscle` (13), `liver_lobule` (6) and `portal_triad` (10), from the lobule's two insets, `pulmonary_alveolus` (7) and `intestinal_villus` (7). Their source is `hra_ftu`, "Human Reference Atlas, 2D functional tissue units", CC BY 4.0, added to SOURCES and to `anatomy/NOTICE`. Each is `views: ["illustration"]`, with its organ's region and system. Each was drawn through the real Anatomy component with Callouts, in both themes, from the local CLI, and looked at.

**The importer.** `scripts/illustration.ts` reads the SVG with a small parser of its own (no dependency) and resolves each shape's fill through the CSS class rules and the inherited `fill`. `scripts/anatomy.ts`'s `drawIllustration` then draws it, given a spec with `svg`.

- **Rasterizer:** resvg, through `@resvg/resvg-js`, already a dependency, rendering in memory. No recolored SVG is written to disk, so no temporary folder is needed. Nothing runs from the download folder. Inkscape and ImageMagick were not used. The label image is one render: each shape filled with its index as a 24-bit color, `shape-rendering="crispEdges"` and resvg's `shapeRendering: 0`, so no pixel is a blend of two labels.
- **Two kinds of shape:**
  - the `Crosswalk` groups' shapes, each one cell or segment, named by the catalog;
  - the art's shapes, claimed by a part through their fill (`fills`), and by a box in the illustration's units where two parts share a color (`box`, by the shape's middle).
  - The crosswalk is drawn over the art, each in document order.
- **What no part claims:**
  - an outline, a nucleus, a label's leader, a highlight goes to the nearest part beside it, out to 4 px in 1000;
  - past that, it shows what it covers, as though it were not drawn. This closed a notch in the portal triad, where a cell the crosswalk does not name sits at the frame's edge.
  - `holes` lists fills that stay empty (the distal tubule's lumen in the corpuscle).
  - A shape laid over others as a tint (a multiply blend, or less than opaque) hides nothing unless a part claims its color. The lobule's art is mostly multiply-blended white, which at first left hepatocyte plates unclaimed.
- **Tracing and shading:** each cell is traced as its own loop, so a part of many cells keeps their borders. Art shapes are merged per part, so one structure drawn in several tones is one region. Shading is the house's, from the label image: a cushion that falls away at each cell's edge, lit from the upper left. The illustration's own shading is dropped.
- **Corners:** the simplified loop of a rectangular segment, 4 or 5 points, was rounded into a lozenge by the draw-time Chaikin smoothing, with a sliver of shadow at each end. `cornered()` adds a point 3 px from each end of a long edge, so a segment stays square-ended. This is used for illustrations only; the meshes' figures are unchanged.
- **Frame:** the box round the named parts, plus `clip.margin`, which leaves out the scale bar, the logo and the label text. `frame` gives an inset's box outright, as for the lobule's two insets.

**The contract and search.**

- A part's `terms` may now carry `cl`, Cell Ontology ids, beside `fma`. `assetProblems` checks every part's terms against TERMS, the vocabularies and the form of their ids (`FMA\d+`, `CL:\d{7}`), so a malformed or unknown vocabulary is refused (test in `scene/test/atlas.test.ts`).
- Search indexes a CL id as one word, "CL0000182". It reads "CL:0000182", "CL_0000182" or "cl 0000182" in a query as that word, so a CL id finds its own figures and never every CL term. The view "illustration" is found by "tissue", "microscopic" and "cells".
- Defect fixed outside scope: the search's plural stemmer cut "lobes" to "lob", which begins "lobule", so "liver lobes" found the lobule before the liver. It now takes "es" off only after the sounds that take it ("branches", "arteries", "boxes") and otherwise the "s".

**Terms.** Every FMA id below was checked against OLS's FMA (`fmaLabels`, cached in `fma-labels.json`), and every CL id against OLS's Cell Ontology (cached in `~/.vizmode/data/anatomy/cl-labels.json`). All resolve to the label meant.

- The nephron's segments are UBERON's FMA cross-references. Thick ascending limb is FMA17722, which FMA names "Straight portion of distal convoluted tubule".
- The connecting tubule (UBERON:0005097) has no FMA concept and carries none.

**The nephron** (1000×1658, 16 KB). The main drawing has two nephrons beside a collecting duct, by segment:

- renal corpuscle;
- proximal tubule (the S1, S2 and S3 segments, convoluted and straight);
- descending thin limb and ascending thin limb;
- thick ascending limb;
- macula densa;
- distal convoluted tubule;
- connecting tubule;
- collecting duct (cortical, outer and inner medullary).

What was rejected or caught:

- The inset cross-sections of each segment (ring cells, `_Cell_N`) are left out. They are a second scale, and a label would land on them.
- The macula densa is the main drawing's two cells only (`Macula_Densa_Cell_1`, `_2`).
- Labeled, three leaders (renal corpuscle, thick ascending limb, macula densa) must cross the proximal tubule from any side. The inner segments lie between the convolutions and the collecting duct, so the check warns, rightly. With `"open": ["n"]` all nine labels lay out clear, the corpuscle's and the macula densa's leaders on the near side, with no warning. The anatomy guide's new line says to give these figures `open` or `numbered`.

**The renal corpuscle** (1000×703, 51 KB). The illustration's embedded `<image>` is not drawn, since the importer takes only vector shapes, and no redrawing was needed. It has 13 parts:

- from the art, by fill: Bowman's space (five near-white tones), blood, red blood cells, and the afferent and efferent arterioles, told apart by box;
- the distal tubule, which has no crosswalk cells and carries no term;
- the mesangial cells, art and crosswalk;
- from the crosswalk: the macula densa, proximal tubule, parietal epithelium (Bowman's capsule), podocytes, capillary endothelium and juxtaglomerular cells.

Two problems came up:

- With 11 labels and no `open`, the beat ran past the 60 s computation limit twice on this computer under a load average near 250. That is the Callouts' search of every layout against a 50 KB figure. With `"open": ["c"]` it took 24 s, with no warnings.
- Small specks inside the glomerulus stay empty. Some are pixels no shape covers; others are the basement membrane's pale yellow line, which has no crosswalk cells and is absorbed where it is thin. Neither reads as a fault at story sizes.

**The liver lobule and the portal triad** (1000×700 each). The lobule's crosswalk covers only its two insets, so each inset is a figure. The overview's hexagon is drawn as dots with no parts.

The lobule (6 parts):

- hepatocytes;
- sinusoids, with their endothelial cells and the pink lining art;
- space of Disse;
- Kupffer cells;
- stellate cells;
- red blood cells.

The triad (10 parts):

- portal tract stroma;
- branch of the portal vein, its lumen and endothelium;
- branch of the hepatic artery, the ringed vessel by box, with `Endothelial_Cell_Of_Artery_1` to `_4`;
- sinusoids;
- hepatocytes;
- stellate cells (crosswalk cells 4 and 5);
- bile duct (stratified and columnar cuboidal cells);
- hepatic progenitor cells;
- smooth muscle cells;
- portal fibroblasts.

Source errors, judged here:

- The crosswalk names `Endothelial_Cell_Of_Artery_5` to `_13` for the pink cells lining the sinusoids in both insets, far from any artery. Labeled as the source has it, "Hepatic artery" pointed at a sinusoid's lining. They are left out, and their art is drawn as the sinusoids' lining.
- The art's colors are not a reliable guide to cell type. Light cyan is Kupffer cells in one inset and a stellate cell in the other. So the triad's cell parts follow the crosswalk only, and the triad has no Kupffer part.

**The pulmonary alveolus** (1000×782, 31 KB). It has 7 parts:

- the alveolar wall (art);
- capillaries (endothelial cells, their lumens and the salmon sheath art);
- type I and type II pneumocytes;
- fibroblasts;
- secondary crest myofibroblasts;
- pericytes.

The alveolar pores stay empty and read as pores.

**The small-intestine villus** (265×1600, 68 KB), drawn by height. It has 7 parts:

- enterocytes;
- goblet cells;
- tuft cells;
- endocrine cells;
- myofibroblasts;
- fibroblasts;
- immune cells of the lamina propria (B and plasma cells, innate lymphoid, NK, dendritic, macrophages, mast cells, eosinophils, neutrophils).

What was measured and decided:

- The immune cells are folded into one part, nine CL terms: 159 B cells and the rest are too many and too small to point at one by one.
- The enterocytes' art fill was dropped: it carried the brush border's ragged outline and 10 KB.
- The capillaries and lacteal, white in the art, stay empty and read as lumens.
- At a story's height the villus is about 1.3 units wide. It reads as an overview, its cells too small to label singly.
- Labeled at first, the goblet, tuft, enterocyte, immune and myofibroblast leaders all ended within a few pixels of each other on the right edge, so a reader could not tell which cell each named. See "Callouts to scattered parts" below.
- Source error: the catalog maps `Goblet_Cell_1` to CL:0000097, mast cell, while the other 16 goblet cells are CL:1000324, duodenal goblet cell. The part carries CL:1000324.

**Callouts to scattered parts** (`packages/scene/src/callouts.ts`, `spreadOut`). Later rules for Callouts, with a corpus that measures them across every figure, are in notebooks/callouts.md.

- **The cause:** a leader is cast from the middle of its part's box. For a part scattered in small pieces over the whole figure, as a tissue's cells are, that middle lies on none of the pieces, and parts that share it share it too. The villus's five tissue parts all have the villus's middle as theirs.
- **The fix:** Callouts lays the labels out, then looks for leaders to scattered parts that end within a line of words of each other. A part is scattered when it has two or more pieces and its largest piece is under a twentieth of its box. Where it finds such leaders, each ends instead on a piece of its own part, and the labels are laid out again level with those pieces.
  - The pieces are spread evenly along where they lie, near the figure's edge, and large where a choice allows.
  - The piece is kept in the layout by its index (`piece`), and read where the part is drawn in each frame, as an inside label's `along` is.
  - A piece's point is the middle of its widest run across and then down, so a crescent or a thin strand is pointed at on itself.
- **What was tried and rejected:**
  - Spreading wherever the middles of two many-piece parts met: such middles meet in 56 of the figures, so that rule would have moved labels that already read.
  - Spreading wherever leaders ended within a line, for any many-piece part: a test of the lumbar spine (T12, L1, L2 from the side) moved leaders that already read, each on its own vertebra, onto fragments among the ribs. A bone or vessel cut into a few large pieces by what crosses it is not scattered, and the share rule keeps it out.
  - Requiring three leaders: left the corpuscle's podocytes and capillary endothelium, two leaders ending at one spot, as they were.
- **Proof:**
  - A test (`callouts.test.ts`, "Callouts to parts scattered in many pieces") fails on the old code, with leaders 0.2 apart, and passes on the new.
  - These layouts are unchanged, compared pixel for pixel before and after: the nephron (with `open`), the liver lobule, the portal triad, the alveolus, the heart (five labels), the arteries (celiac, hepatic, splenic, superior mesenteric and both renal arteries) and the lumbar spine.
  - Only two layouts changed. The villus now has labels on both sides, each leader on a cell of its own kind, spaced along its length. The renal corpuscle's podocytes and capillary endothelium leaders, which had ended at one spot, now end apart.
- **The corpuscle's arterioles:** the arterioles' boxes had reached into the glomerulus, so its capillary loops were drawn and labeled as the afferent arteriole. The boxes now stop at the vascular pole (x 420 in the illustration's units). The loops' fills go to the capillary endothelium part.

**Not done:**

- The other 22 units in the catalog. The importer handles any unit with a crosswalk, but each needs a spec and a look.
- The villus's capillaries and lacteal, and the corpuscle's basement membrane, have no part, since the crosswalk names none.

## 2026-12-14: the knee's soft parts, from the Human Reference Atlas (#240, step 4)

**The gap:** BodyParts3D has no joint tissue (above, #228), so the knee figures have bones and a `joint` drawn from the gap between them, and the knee explainers (the TKA series) had nothing to point at for a meniscus or a cruciate.

**What the Atlas's knees hold** (`3d-vh-m-knee-r.glb` and `-l`, v1.2, 440 KB each, with their crosswalks, downloaded to `~/.vizmode/data/anatomy/hra-knee-male-{right,left}/` and `hra-crosswalk-knee-male-*`; the female knees, v1.3, are there too and hold the same nodes):

- the femur, tibia, fibula and patella, each a closed mesh but the femur;
- `articular_cartilage_of_knee`, the femur's cartilage (crosswalk FMA33189, "of distal epiphysis of right femur"): a patch of 409 triangles cut from the femur's own surface, its vertices exactly on it (0.00 mm), and the femur's mesh holds a copy of it;
- `meniscus` (crosswalk FMA64019, "Articular disk of knee joint"): one mesh of two closed pieces, the medial (348 vertices) and the lateral (400);
- landmarks beneath the femur: the condyles, the trochlea (`patellar_surface`), the notch, and where the ACL, the PCL and the two collateral ligaments attach to the femur (`anterior_cruciate_enthesis`, `posterior_cruciate_enthesis`, `medial_`/`lateral_epicondylar_enthesis`).

It holds **no ligament, tendon or bursa**, no cartilage on the tibia or the patella, and no attachment on the tibia, fibula or patella. Neither does BodyParts3D, either archive.

**The two sides:** the Atlas's left knee is its right mirrored about x = 2.6 mm and moved 3.8 mm back and 1.1 mm down, with no rotation: the same vertex counts in the same order, over half of them on the right's mirror to the micrometer. So right and left are drawn each from its own model, as the knee figures promise, but they are one knee twice, as the eyes are.

### Does the Atlas's knee register with BodyParts3D's?

Not as one knee. Measured by ICP of each knee's bones within 90 mm of the joint line (scratchpad `knee/register.ts`, both sides alike to 0.2 mm):

- **The frames differ:** the Atlas's knee lies about 780 mm below BodyParts3D's and 60–100 mm off it in x and y. Its z origin is the Visible Human's, not BodyParts3D's.
- **One rigid fit for the four bones** leaves femur 8.3 mm (median) / 19 mm (90th percentile), tibia 7.6 / 16, patella 16.8 / 24. The two men's knees are posed differently, by 10 to 15°.
- **A fit with scale** shrinks the Atlas's knee to 0.74 and still leaves 4.5–6 mm medians and 9–13 mm at the 90th percentile: no scale makes them one knee.
- **Each bone fitted alone** (rigid): femur 3.0 / 5.1 mm, tibia 2.5 / 4.7, fibula 1.7 / 4.5, patella 3.6 / 4.7. That is the two men's bones differing in shape.
- **The menisci carried onto BodyParts3D's tibia** by the tibia's own fit: 79 of their 748 vertices (11%) sink inside BodyParts3D's tibia and 25 inside its femur, and they lie 2.7 mm (median) off its plateau where they lie 1.2 mm off their own.

**Decided: companion figures, the Atlas's knee whole.** A story pointing at "the medial meniscus" next to the tibial plateau needs the meniscus sitting on that plateau; moved onto another man's tibia it sinks into the bone at the rim and lifts off it in the middle, at a scale where a meniscus is 5–10 mm thick. The femur's cartilage is that femur's own surface. A figure has one source, which is its credit. So the soft parts are new figures of the Atlas's knee, its own bones under its own cartilage and menisci. The bones keep the knee figures' keys (`femur`, `patella`, `tibia`, `fibula`), so a story moves from `knee` to `knee_joint` and keeps pointing at the same bone. `knee` and `knee_side` are unchanged; no version of theirs was needed.

### What the Atlas lacks, made from what it holds

The guide says plainly that these are placed by rule, not traced from a body. `scripts/body/knee.ts` holds the rules.

- **The tibia's cartilage:** the tibia's surface within 7 mm of the femur or the menisci (`lines`, a new part kind: a sheet over a part's surface where it faces given nodes, lifted 0.5 mm). The femur is read from the model even in the figure that leaves it out. 9 mm also covered the intercondylar eminence, so 7 was used.
- **The patella's cartilage:** the patella's surface facing back (normal within 57° of straight back). Facing the femur would not do: as the Atlas has it, this kneecap's back lies 21 mm (median) off the femur (below, the seat).
- **The femur's cartilage** is the Atlas's own patch, lifted 2 mm off the bone (`lift`). At 0.6 mm the femur's finer triangles still bulged through the patch's coarse ones, so it showed only as a pearl rim. 2 mm is about the cartilage's thickness.
- **The ligaments and tendons** are bands (`band`, a new part kind: an ellipse swept along a path, closed at its ends, so a cut finds its inside). Each runs between two attachments: on the femur, the Atlas's own attachment sites; on the other bones, points found on the Atlas's bones:
  - **ACL:** its femoral site, to the intercondylar area a third of the way back between the menisci's front and back, midway between their inner rims; 10 × 6 mm.
  - **PCL:** its femoral site, to the tibia's back 6–16 mm below its top, at the notch's middle; 12 × 7 mm.
  - **LCL:** the lateral epicondyle's site, to the fibula's head, its outermost point within 12 mm of its top; 5 × 4 mm.
  - **MCL:** the medial epicondyle's site, to the tibia's inner face 55 mm below the joint line; 12 × 3 mm, flat front to back.
  - **The patellar tendon:** the patella's lower pole, to the tibia's foremost point 20–50 mm below the joint line (the tuberosity); 26 mm wide at the patella, narrowing to 16, 5 thick.
  - **The quadriceps tendon:** the patella's upper edge, up the femur's front, 8 mm before it, past the frame; 30 × 6 mm.
  - **Clearing the bones:** a collateral or the patellar tendon is pushed off the bones it would pass through or graze, outward (sideways or forward), till it clears them by 2–3.5 mm. Each point's push is found alone, then spread to its neighbors along the path, tapering, so the band bows round a condyle instead of kinking. The first try pushed each point on its own and zigzagged. It also tested inside against the femur, whose surface is open where the cartilage was cut from it, so the parity count misfired: the femur is now kept clear of by distance alone.
- **Left out, and why:**
  - the bursae, which the Atlas lacks: a bursa is a potential space, drawn only when swollen, and its shape would be invented;
  - the joint capsule and the fat pad, for the same reason;
  - the meniscal horns' and the cruciates' tibial attachments as parts of their own. They would be landmarks, and #228 leaves landmarks for later.

### The figures

Each is sided, right and left, from the Atlas's knees (source `hra`):

| figure            | view                                                                                                                                 | parts                                                                                                                                      |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `knee_joint`      | front                                                                                                                                | 14: the four bones, the femur's and tibia's cartilage, both menisci, the four ligaments (the cruciates slivers in the notch), both tendons |
| `knee_joint_side` | the outer side                                                                                                                       | 13: the bones, the three cartilages, both menisci (the medial's back edge), the LCL, a sliver of the PCL behind, both tendons              |
| `knee_menisci`    | from above, the femur and kneecap taken away, the shafts trimmed 30 mm below the plateau (`above`), the bands cut 7 mm above its top | 10: tibia, fibula's head, the tibia's cartilage, both menisci, the stumps of the ACL, PCL, MCL, LCL and patellar tendon                    |
| `knee_cruciates`  | cut down the notch's middle, from the outer side                                                                                     | 5: the femur's inner condyle, the cut tibia, the ACL and PCL crossing, the medial meniscus (the kneecap and its tendons left out, below)   |

- **Keys:** the bones keep the knee figures' keys. The rest are named as clinicians say them: `medial_meniscus`, `anterior_cruciate_ligament`, `medial_collateral_ligament`, `patellar_tendon`, `tibial_cartilage`. Their names are the same words with the abbreviation: "Anterior cruciate ligament (ACL)", "Cartilage of the shin bone (tibia)".
- **FMA:** each part's concept, by side, is the crosswalk's (the bones, the femur's cartilage) or FMA's exact label, found in OLS:
  - "Right medial meniscus" and the lateral, for the crosswalk's one articular disk;
  - "Right anterior cruciate ligament", "Right posterior cruciate ligament";
  - "Right tibial collateral ligament", "Right fibular collateral ligament";
  - "Right patellar ligament" (FMA's term for the patellar tendon);
  - "Common tendon of right quadriceps femoris";
  - "Articular cartilage of proximal epiphysis of right tibia", "Articular cartilage of right patella".
  - `body.ts knee --check` checks every part's concepts against FMA's labels (`checkTerms`): 30 concepts, all FMA's.
- **Colors:** two new systems, set apart from bone's ivory and the joint's pearl cartilage, and judged in both themes:
  - `meniscus`, a steel blue-gray (`#8fb4c6`); fibrocartilage, darker than the articular cartilage;
  - `tendon`, silver-white (`#dde1e8`), for the ligaments and tendons. The existing `ligament` color (the liver's) is close to bone and is unchanged.
- **Census:** the two models' 40 nodes are all drawn: the landmarks are drawn as the femur they lie on.

**Weight:** the four figures are 45 KB (5.8 KB gzipped for the largest), their specs 40 KB.

### Pipeline changes

`scripts/anatomy.ts` gains these. None changes an existing figure: `knee`, `hip`, `lungs`, `eye_angle`, `retina`, `ear`, `kidney_inside`, `prostate` and `heart_inside` were redrawn byte for byte.

- **Sides for an Atlas figure:**
  - `glb`, `nodes` and `cut.plane` may each be given by side (`Sided<T>`, resolved by `sideOf`);
  - `piece` (`medial`/`lateral`): one piece of a node's meshes, by its distance from the midline;
  - `above`: a part's triangles above a height;
  - `lift`: a part's mesh moved off the surface it lies on;
  - `lines` and `band` (above).
- **Meshes cut down** keep only the vertices they use (`compact`). The first top view framed the whole tibia's unused vertices, and the plateau sat in the top half of a tall image.
- **`partsOf`:** the part-resolving half of `drawSide`, exported, so the stray check reads a figure's parts as drawn.
- **The stray check** (`body.ts --strays`) now covers the Atlas's figures too, every part's meshes as drawn and each side's, not only BodyParts3D's. It finds none in any figure.

### Vetting

Each figure was drawn by the real Anatomy component with Callouts, at size 6 beside them, through the local CLI (`beat`, `frame`), right and left, dark and light: 16 frames.

- **Fixed after the first look:**
  - The femur's cartilage z-fought the femur, so it was lifted 2 mm (above).
  - The top view's tall empty frame came from vertices its trimmed meshes no longer used, so they are compacted.
  - The cruciates' cut first went through the lateral condyle and is now at the notch's middle.
  - The femur's cut face was ragged, because its mesh is open where its cartilage was cut away. The femur is now dropped past the plane (the inner condyle stands whole), not cut.
  - The three cartilages showed as flecks past the plane: sheets have no inside to cut. The MCL showed as a fleck at the notch's top, since it lies beyond the inner condyle. All four now leave the cruciates' figure.
- **Laterality:** in every view the left is the right's mirror.
  - From the front, the right knee's fibula and LCL are on the viewer's left.
  - From above, the lateral meniscus (the near-closed O) and the fibula's head are on the lateral side, and the medial meniscus (the open C) on the medial. The ACL lies in front of the PCL, and the patellar tendon's stump in front.
  - In the cut, the ACL runs from the back of the femur's notch forward and down to the tibia's front, the PCL from its front back and down, and the two cross.
- **Callouts' warnings that remain** are leaders that cross a neighbor, where parts are layered at the joint line: the meniscus label's leader crossing a collateral, the patellar tendon's crossing the patella. Labels choose their side; nothing reads as pointing elsewhere in the frames.
- **Search** with the new figures:
  - "meniscus" and "torn meniscus from above" find `knee_menisci` first (but see the review below for "cruciate ligaments").
  - "knee" and "knee from the side" still find `knee` and `knee_side`.
  - "kneecap" now finds `knee_joint` before `knee`. Both hold the kneecap, from the front, so the catalog test now asks for that rather than a name.
  - "ACL" found `knee_joint` before `knee_cruciates` (the review below).

### The review: a seated kneecap, bands that reach their bones, and the liver

The first round's figures were reviewed in both themes, and three things were wrong.

**The kneecap floated.** In the side view and the cut, it stood forward of the femur with ground between them, and a patient reads that as dislocated. "Where that body's relaxed knee has it" is the source's truth, but not a reason to draw it that way. So the kneecap is moved, a correction to the source, by a new part field, `shift`:

- **How far:** straight back (+y), until its cartilage, as drawn, meets the femur's, as drawn (lifted 2 mm), or the femur's bone. That is the least, over the kneecap cartilage's vertices, of a ray cast back onto the femur's surfaces, and over the femur cartilage's vertices, of a ray cast forward onto the kneecap's (`seatOf`).
- **Result:** 6.8 mm, the same on both sides (the left is the right mirrored). The patellar cartilage lies 6.9 mm from the femur's cartilage at its nearest before, and 0.5 mm after; 11.3 mm at its nearest tenth before, 5.8 mm after; and 19.5 mm at the median before, 15.0 mm after.
- **What moves with it:** the kneecap's cartilage is found on the moved bone, and both tendons start from the moved kneecap.
- **Only translation is possible:** this kneecap's back does not follow its groove's curve. Moving it as well across and down, over ±8 mm across and 12 mm down to 4 mm up, never brought the median below 10.8 mm. A rigid move seats it at one facet, where the side view shows it touching.
- **Front views:** the move is along the front view's depth, so the front view's outline is unchanged; only what lies in front of what could change.
- **The cut:** the cut down the notch's middle passes the kneecap's inner edge. This kneecap spans x −171.7 to −121.1 mm, and the plane lies at −131.2. So the cut leaves only its inner 10 mm, whose outline stands 15.3 mm off the femur's inner half, though the whole kneecap's outline comes within 1.4 mm. No honest move closes that gap. So `knee_cruciates` leaves out the kneecap and both its tendons: the cut takes the patellar tendon away whole, and the quadriceps tendon's remaining inner edge was the "loose sliver" short of the kneecap.

**Every band must meet what it attaches to, by rule.** A band's `ends` name the part at its start and at its end, each followed by the parts that lie on it there (`["femur", "femoral_cartilage"]`), empty where it runs on past the figure. `drawSide` checks every drawn band at each end, against the label image, and refuses the figure with the band, the end and what it misses:

- the end lies within 2.5 mm (ATTACH) of its part as drawn. This is not asked where another part covers the end, where the band covers it seen end on, or where the cut took it away;
- the half of the band nearer that end, as much of it as shows, touches its part, or the part covering the end, within 2.5 mm. So it may pass behind a bone, but never stop short of one.
- A part a figure leaves out, or too little of which shows to be traced, is not asked of.

The rule was tuned against the defects it must catch, not to pass:

- Run on the first round's `knee_cruciates` spec with `ends` added, it refuses "quadriceps_tendon's start, at patella: the band stops short of patella".
- Its first form asked only for band and bone near the end point. That refused the front view's patellar tendon, which passes behind the kneecap, so its end is hidden and it shows only from the bone's edge. It also passed the sliver, whose end the cut had taken.
- The cruciates in the front view meet the cartilage around the notch, not bare bone, so the ends name it.
- All four figures pass, both sides.

**Search,** after merging main's class words (FMA's classes, `src/fma-classes.ts`, regenerated with the knee's 30 concepts: "cruciate ligament", "articular cartilage", "ligament" and two more class names join):

- "menisci" finds `knee_menisci` first (26.00 against `knee_joint`'s 25.50).
- "ACL" now finds `knee_cruciates` first, 25.25 against 24.52. Both met "ACL" only in a part's name (weight 4); `knee_joint` won by the 0.5 a front view gets when no view is asked. The cut figure's title now names its subject, "the cruciate ligaments (ACL and PCL)", which is a title's match (weight 5).
- **"cruciate ligaments" does not:** `knee_joint` 25.85, `knee_cruciates` 25.57, `knee_menisci` 25.10.
  - The cause is `namedParts`, which takes every part any of the query's words names. With the class word "ligament", "ligaments" alone names every ligament and tendon in `knee_joint`, and their share of its drawing outweighs the cruciates' share of theirs.
  - Taking the parts every word names when there are any (else each word's own, so "radius and ulna" still names both) fixes it. But it breaks "cervical vertebrae", which then finds `cervical_vertebra_side` before `cervical_spine`: there, "cervical" also named the disks the union counted.
  - Framing the cut figure on the cruciates raised it only to 25.64.
  - So scoring is unchanged, and the trade-off is left to search's owner.

**The liver, redrawn** (the defect found in the first round). `liver` as checked in was drawn before the rule that a node drawn as its own part leaves its parent's meshes, so its quadrate lobe, which its spec names, was not in it. The version stories may have drawn, `8239862a8ab04559`, is kept in `kept/liver/` (as `brain`'s was). It is redrawn from its spec, unchanged but for the check this round adds, as `d4494b635d0698a1`, which follows it, with six parts: the right, left, quadrate and caudate lobes and both ligaments. It was seen in both themes with every part labeled. From the front the quadrate lobe shows only as a sliver at the lower edge, beside the round ligament, as the caudate lobe does: both lie on the liver's underside, which a view from below would show.

## 2026-12-17: class words in search, measured again (#240)

STATUS.md still listed class words as next. They had shipped on 2026-12-14 (notebooks/assets.md, "what a part is a kind of"): "carpal bones" found the wrist. So this round measured what a person would type, and mended what missed.

**What was wrong,** over 88 queries, most of them classes:

- **The table was stale.** The tissue units were drawn after `scripts/fma-classes.ts` last ran, so 11 of their concepts had no class. Nothing noticed. The table now also lists the concepts that have none (`FMA_UNCLASSED`, which only a test reads, so no bundle keeps it), and core's catalog test fails when a figure names a concept in neither list.
- **FMA has the class and not the members.** "Set of facial bones", "Set of endocrine glands", "Erector spinae" and "Gonad" are empty.
- **The body-wide figures won by their names.** `muscles` is wholly what "muscles" asks for, so it took that full credit for "calf muscles" too.

**Which classes a part is filed under.** The rule of 2026-12-14 stands: every class above it with at most 300 beneath it, the sets it is a member of, the organ clusters it is a part of, what it is a branch of, less the names in FMA's own frame. Added to it:

- **The skeleton's subdivisions count as wholes,** as organ clusters do. Each facial bone is a part of the "Viscerocranium", whose synonym is "Facial skeleton". That answers "facial bones" with no list of ours.
- **Sets are followed upward.** The skeleton of the hand is in the appendicular skeleton's, so the scaphoid is too. The limit of 300 holds for sets as well, by their members, which leaves out "Entire musculature".
- **"Upper" and "lower" go, as "left" and "right" do.** The index holds single words, and the "lower appendicular skeleton" made every leg bone an answer to "lower teeth".
- **A name that lists goes** ("eye and related structures"), as taxa.ts does; and one synonym by hand, "brain box" for the neurocranium, which filed the skull's bones under "brain".
- **Groups English names and FMA cannot answer are written out** (`GROUPS`), each from a textbook's or dictionary's own list, never to mend one search: the erector spinae, the endocrine glands and the gonads (OpenStax, Anatomy and Physiology 2e, sections 11.3 and 17.1 and chapter 27's key terms), and glutes, quads and abs (Wiktionary). OpenStax lists the pancreas, ovaries and testes apart from the endocrine glands proper, as organs with endocrine cells among others, beside a dozen more from the heart to the skin; the three are included because they are what people ask the endocrine glands for.
- **The rotator cuff and the hamstrings need no such entry.** FMA has "Set of rotator cuff muscles" and "Set of hamstring muscles", with members.

**What changed in the ranking** (`core/src/catalog.ts`):

- **A figure of more than two regions gets credit for its name by the region,** when the query's other words say which of it. Two, because a joint's figure is of the two regions it joins.
- **A class that covers every part of a figure counts as the whole figure,** unless another word picks parts out. A word in every part's own name still counts for none.
- **A bone in a figure not of the skeleton has no classes.** Muscles are drawn on bones, and `pelvic_floor_muscles` led "pelvic girdle" by its hip bones.
- **A system's word is also met by a figure's own name:** `eye_muscles` is filed under the senses.
- **"Endocrine" is no longer a system's word.** Only `kidneys` is filed so. The glands' classes answer it.
- **"Muscle" is a system's word,** as "muscles", "bone" and "bones" were.
- **"Sinuses" meets "sinus",** in the ranking and in the full-text index, whose stemmer makes "sinus" "sinu".
- **A bug:** a plural not ending in "es" never met a figure of that very name ("veins", "lungs").

**First result, before and after.** Those that changed:

| query               | before                   | after                                        |
| ------------------- | ------------------------ | -------------------------------------------- |
| facial bones        | eye_muscles_side         | skull                                        |
| calf muscles        | muscles                  | leg_muscles_back                             |
| hamstring muscles   | muscles                  | thigh_muscles_back                           |
| gluteal muscles     | muscles                  | hip_muscles_side                             |
| glutes              | leg_veins                | hip_muscles_side                             |
| extraocular muscles | muscles                  | eye_muscles_side                             |
| erector spinae      | ventricles_front         | back_muscles                                 |
| abs                 | intestinal_villus        | torso_muscles (then trunk_muscles)           |
| cerebral arteries   | arteries                 | brain_arteries                               |
| veins of the leg    | veins                    | leg_veins                                    |
| endocrine glands    | kidneys, tear_system     | bile_ducts (the pancreas), pancreas, kidneys |
| axial skeleton      | skeleton, staghorn_coral | skull, atlas_axis                            |
| pelvic girdle       | hip                      | pelvis_side, pelvis, hip                     |
| sinuses             | liver_lobule             | kidney_inside, cardiac_veins                 |

Unchanged, and right before: carpal, tarsal, long, short, flat and cranial bones, metatarsals, phalanges, vertebrae, true and floating ribs, cranial nerves, rotator cuff, hamstrings, quadriceps, heart valves and chambers, lobes of the lung, liver and brain, basal ganglia, ligaments, tendons, gyri and incisors, in the singular too where it was asked. "Cruciate ligaments" finds `knee_cruciates` first (26.07 to 25.85), which it did not when the knee was drawn.

**A wider check,** because a ranking rule reaches every query: the 1,161 part names the figures have, each asked for as written. The first result has that very part for 808, against 794 before; one of the first three has it for 990, against 992. No expectation of the catalog's tests changed.

**Two rules that were tried and dropped,** each by that check:

- Counting only the parts whose own name has every word asked: 712. It lowers the figures that have the part, and no others.
- Treating a word that names nine tenths of a drawing as naming it all: 792. Every artery of the arm fell behind the whole body's.

**What it costs:**

- **The table:** 1,026 of 1,403 concepts have a class, under 635 names. 44,957 bytes minified (9,172 gzipped), from 40,110 (8,550).
- **The hosted Worker does not hold it.** Entries are classed when they are published, and a search only reads them. Its upload went from 29,662.80 to 29,663.71 KiB, which is the ranking's code. No viewer bundle holds it either.
- **The index:** the 330 entries' JSON went from 810,921 to 841,972 bytes. The local index's format is 5, so each computer builds it again once, in about 0.2 s.
- **A search** takes 9.3 to 10.0 ms of processor time, from 8.7 (medians of seven rounds of 20 queries, two runs each, in node:sqlite, with the computer busy).

**Left as it is:**

- "Gonads" finds the sea anemones first, whose parts are called gonads. A part's own name ranks above a class. Asked within anatomy, the class answers.
- "Tarsals" finds the tear system first, whose eyelid has a tarsal plate, by the same rule. "Tarsal bones" finds the foot.
- "Adductors" finds the hand's first, then the thigh's.
- "Pecs", "lats" and "traps" are short for one muscle each, not a class, and find nothing good.
- Nothing is drawn for the salivary glands, lymph nodes, ear ossicles, muscles of mastication or meninges. All but the last still answer with figures that meet one of the words.
- `scripts/body.ts` shares nothing with this: the table reads only the finished figures. So no piece was factored out.

## 2026-12-17: one generator for the body's figures (#240)

The organ systems and the other body systems had a generator each, which found structures in the same trees by different code. They are one now, `scripts/body.ts`, and `systems.ts` is gone. Making them one changed no figure, shown below; the faults it brought to light were then corrected, each figure a new version.

**The design.** A body system is a module of `scripts/body/` that says four things: the roots its structures lie beneath, its figures, why any structure is drawn in none, and how its figures are filed for search. Everything else is shared:

- **`body/common.ts` finds the structures,** by one rule for every system.
- **A figure's parts come one of two ways.** A system lists them, each by the structures it is made of (the brain's lobes, the eye, the muscles, with a muscle's heads folded into it); or `body/keyed.ts` makes a part of each structure that shows large enough to point at, and folds the rest into their wholes (the vessels, airways and organs, where the trees' own names are the list). Both give the same thing, a spec.
- **`specs.ts` makes the figure:** what the old spec knew that the generator doesn't is kept, the parts that show nowhere are left out and recorded (`hidden`), the asset and the formatted spec are written.
- **One census, one check** (`body/check.ts`) and one stray check (`body/strays.ts`).

**The two rules for a mesh's name, over all 2,234 meshes.** The organ systems took the most specific concept in the lists, and the others the one the mesh's header names, else the most specific. They agree on 2,189 and differ on 45. The header is the source's own name for the mesh, and the closer one: "pons" over "segment of metencephalon". Two of the 45 have an empty header, and there the organ systems' fallback was the better, but for how it broke a tie: the longer term took FJ1450, half the external anal sphincter, for a "superficial perineal muscle". Of two concepts as specific by count, the one beneath the other in the trees now wins, and only where neither is does the longer term. The others' ranked a concept by its size in the is-a list even where only the part-of list gave it the mesh, so FJ1656, the right anterior inferior cerebellar artery, came out the brachiocephalic. So the one rule is the header, then the organ systems' fallback.

**The side a mesh lies on.** One measured from x = 0, allowing 1 mm, the other from the model's midline (−0.66 mm), allowing half. The midline is right for the brain's halves, cut flat there, and it changes no vessel's part. A tiny vein across the middle passed as lying on the left, so more than a tenth of a mesh's width across the middle is now across it.

**A concept named once** is a structure of each side where its meshes lie wholly on both, else one unpaired, which still knows where it lies (`lies`), as the organ systems had it.

**A side that names part of an organ** (the left coronary artery) is read as the organ systems read it, for every system. Their pattern for the stomach's "gastric" also took the gastrocnemius, which is fixed.

**The skeleton stays its own generator.** Its mechanism differs. It finds concepts, whole bones, as the leaves of the is-a tree and the wholes of their zones, where a body system finds meshes and names each. Its specs name those concepts, each side's by "{side}", and the pipeline finds the meshes. What is truly the same is now shared: reading the source and FMA (`bodyparts3d.ts`) and making a figure of a spec (`specs.ts`). Its `--check` had crashed since figures became assets, as it read the old format, and runs again.

**How the two were compared,** before any fault was corrected. Old and new generators ran with `--draw` over the same data, each in a copy of the tree:

| started from        | generator          | specs the same | figures the same |
| ------------------- | ------------------ | -------------: | ---------------: |
| the committed files | the body's         |            166 |              166 |
| the committed files | and the skeleton's |            166 |              166 |
| nothing             | the body's         |             88 |               88 |
| nothing             | and the skeleton's |            145 |              145 |

Byte for byte, the old organ and skeleton specs formatted first, as the new generator does it and the repository has them.

**Faults found in the figures, and corrected.** None is an exception in the code: the generator's two lists of them (`NAMED` and the epiglottis's exclusions) are gone.

- **The epiglottis is in `larynx`, `larynx_back` and `bronchial_tree`,** with its own key and lay name. The source has it (FJ2770), and its fallback concept had been a tie that went to "subdivision of laryngopharynx", which no tissue rule knows. Its header names it. The larynx's two views are framed to hold it, so they are taller.
- **The external anal sphincter is one part, named as it is.** The source holds each half of it twice, to about 0.15 mm: FJ2548 and FJ1450 are the right, FJ2543 and FJ1450M the left. FJ1450's header is empty, so it had been the "perineal muscles", beside the true one in the trunk's figure. The four are one muscle across the middle now, of which a figure of the right side draws the right half, as it draws the diaphragm's.
- **The distal perforating arteries of the foot** (FJ2058, FJ2064) are their own concepts in `arteries`, `leg_arteries` and `leg_arteries_back`, not branches of the lateral plantar artery. In the leg's figures they join the plantar metatarsal arteries' part, where they had joined the posterior tibial artery's.
- **The pulmonary trunk** (FJ2966) is FMA8612 in `great_vessels` and `pulmonary_vessels`, as its header names it, not FMA8615, "pulmonary arterial trunk".
- **`brain_base`, `brain_deep` and `brain_deep_top` are drawn from their specs again.** The muscles' commit had rewritten the specs, siding the superior colliculus's two brachia by where they lie, and not drawn them. A sliver of the brainstem moved; no eye tells the two apart.
- **`shoulder` was not what its spec drew.** The figure had been drawn while its frame also took in the joint's bones within 45 mm of each other. That was then taken out of the generator as changing nothing, and the figure not drawn again. Without it the frame cuts the upper arm bone down its length. The rule below replaces it.
- **Every spec records what its drawing found hidden.** Twelve older ones, the organ systems' and the skeleton's did not.

**A bone is cut across, never down its length.** A frame is a box round what the figure is of, and a limb's bone that runs on past it was cut wherever the box's edge fell: `shoulder_back` sliced the upper arm bone to a splinter. A spec now names the edges that cut through nothing (`clip.clear`). Such an edge moves out past all that lies between the frame's other edges, so a bone leaves only by the edge its length meets. Every figure's parts were measured along its frame's edges, and every joint's and limb's figure looked at:

| figures                              | what was sliced                                       | clears                   |
| ------------------------------------ | ----------------------------------------------------- | ------------------------ |
| `shoulder`, `shoulder_back`          | the upper arm bone; in `shoulder`, a corner of it     | the sides                |
| `upper_arm` and `_side`              | the shoulder blade                                    | the sides                |
| `wrist` and `_side`                  | the thumb's hand bone, to a point in `wrist`          | the sides                |
| `thigh` and `_side`                  | the hip bone                                          | the sides                |
| `thigh_muscles` and `_back`          | the sacrum, at its middle                             | the sides                |
| `ankle` and `_side`                  | the heel bone, along its sole                         | the bottom               |
| `lower_leg` and `_side`              | the foot, along its sole; each now has the whole foot | the sides and the bottom |
| `arm_muscles` and `_back`            | the shoulder blade                                    | the sides                |
| `hand_muscles`                       | the thumb's last bone                                 | the sides                |
| `foot_muscles`                       | the heel bone, the lower leg's, the big toe's tip     | every edge               |
| `urinary_tract_side`, `kidneys_back` | the spine down its length; the hip bones and ribs     | the sides                |

Cut across, and right: the elbow, hip, knee and jaw, every view, the hand and forearm, and the spine's figures. `neck_muscles` still trims the backs of the skull, the spine and the shoulder blade: clearing them would take in the whole girdle and make the neck small.

**A backdrop is see-through, and anatomy is not.** The faint "Skeleton" is drawn behind everything, to place an organ system by. That misleads where a bone is part of what the figure teaches. Sixteen figures had one, and each was drawn again with its bones at their true depth, to measure how much of the rest they would cover:

| figure                                               | would cover | now                                                                                               |
| ---------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------- |
| `larynx`, `larynx_back`                              | 10%, 0%     | **The hyoid is a part.** It is the one bone there, and the larynx hangs from it                   |
| `kidneys_back`                                       | 28%         | **The bones are a part.** The figure is "under the lowest ribs", and drew the kidneys over them   |
| `portal_vein`, `abdominal_arteries`                  | 0%          | a backdrop: the spine and pelvis do lie behind                                                    |
| `arteries`, `veins`, the arm's and the leg's vessels | 4 to 29%    | a backdrop: vessels wind before and behind the bones, and cut into pieces could not be followed   |
| `digestive_system`, `diaphragm`                      | 14%, 30%    | a backdrop: the ribs are lifted away to show what they hold                                       |
| `urinary_tract_side`, `neck_arteries`                | 48%, 91%    | a backdrop: from the side the hip bone hides the bladder, and the skull every artery of the brain |

In those kept, the faint part is many bones, so "Skeleton" is its true name. Those made a part are bone's color and at their true depth (`keyed.ts`'s `bones`): from the front the hyoid's body covers the epiglottis's middle, and from behind the epiglottis covers the hyoid. The kidneys' upper halves lie under the eleventh and twelfth ribs, as a surgeon or a biopsy needle finds them.

**Search** ranks a figure partly by how much of its drawing the part asked for is, and the shoulder blade, whole, is now as much of `upper_arm` as the humerus. The elbow came first for "humerus". A word in a title counts slightly more (5.5, from 5), since the title says what a figure is of; of 75 queries tried, no other first answer changed. "Hyoid" finds the larynx.

**A key stays, or the asset is another.** A story pins the version it drew, so its picture never changes. One that takes the newest version names parts by key, and the publish refuses a version that lacks a key of the one it follows (notebooks/assets.md). So:

- `muscles` and `muscles_back` keep the key `perineal` for the sphincter, with its true name and concept. FMA has it beneath the perineal muscles, so the key is loose, not false.
- `larynx` and `larynx_back` keep the key `skeleton` for the hyoid, named "Hyoid bone", FMA52749. It is a bone of the skeleton, so this key is loose in the same way.
- `trunk_muscles` had both keys, and one had to go. It is retired, still drawn for a story that names it and no longer found by search, and `torso_muscles` is the figure in its place, with `external_anal_sphincter`.
- The 34 versions replaced are in `anatomy/kept/`. Each draws the same marks through the component as it did before, and a test draws every kept version by its pin. Another holds each new version to the keys of the one it follows.

**What is committed is what the generators make.** Drawing every figure again from its spec, by the two generators and, for those made by hand, `anatomy.ts`, gives all 167 figures and all 167 specs byte for byte. 132 figures are the versions they were; 34 have a new version, and one is new.

**A failed lookup is not an answer.** The cache of FMA's labels kept a failed fetch as "no label", which the check then read as FMA not having the term. Only FMA's own "no such term" is kept now: OLS's 404 that says so for an id, or its empty result for a label. Any other failure stops the check, saying it could not ask, and keeps the answers it had. The 21 cached as none (FMA50532, FMA50533 and 19 labels) were asked again, and all are FMA's answer.

**The census now,** by the figures of every system, so the heart's valves count as drawn by `heart_inside` and the eye's muscles by the eye's:

| system                    | structures | drawn | left out, with the reason |
| ------------------------- | ---------: | ----: | ------------------------: |
| heart and vessels         |        656 |   621 |                        35 |
| lungs and airways         |         87 |    87 |                         0 |
| kidneys and urinary tract |          8 |     8 |                         0 |
| digestive tract and liver |         78 |    72 |                         6 |
| brain, cord and nerves    |        219 |   162 |                        57 |
| eye                       |         97 |    48 |                        49 |
| ear                       |          1 |     1 |                         0 |
| reproductive organs       |         76 |    62 |                        14 |
| muscles                   |        390 |   162 |                       228 |
| knee                      |         40 |    40 |                         0 |

**The check is clean, and was not.** The organ systems' failed on every Atlas figure the other generator made, as it knew only its own concepts. Nine concepts whose term is not FMA's label are a stated list (`RENAMED`).

**Left and right, measured for the organ systems for the first time.** 141 of the heart and vessels' 210 pairs lie within 0.5 mm of their mirror at the 90th percentile, most of the arm's and leg's vessels among them; 2 of the lungs' 16, none of the kidneys' 3. So each side of an arm's or leg's vessels is drawn from its own meshes, as step 4a says, but the source's two are mostly one, mirrored.

**Size:** 8,205 lines of generator, the skeleton's included, are 8,093. The organ systems' 2,632 are 1,153 of keying and 880 of data in four modules.

## 2026-12-17: the mouth and throat (#240)

No figure drew the tongue, a salivary gland, or a muscle of the palate or pharynx, so no lesson could show a swallow, or what shuts the airway from it. BodyParts3D has the meshes. They are a system of their own in the generator, `scripts/body/throat.ts`, and seven figures.

**Which views, and why.** Each shows something no other can.

| figure              | view                                | what only it shows                                                                                                                                        |
| ------------------- | ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `throat_inside`     | cut down the midline, from the left | **The swallowing view.** The way food and air share, and where it parts: tongue, palate, epiglottis, the larynx and windpipe before, the esophagus behind |
| `throat_side`       | from the right, the near jaw away   | the tongue's muscles, the constrictors overlapping, the two salivary glands, the muscle that lifts the larynx to the hyoid bone                           |
| `throat_back`       | from behind                         | the three constrictors whole, which squeeze in turn, and their seam                                                                                       |
| `throat_open`       | from behind, the constrictors away  | the tongue's root, the epiglottis and the way into the larynx, as an endoscope's picture is laid out                                                      |
| `vocal_folds`       | from above, the epiglottis away     | the folds, the airway between them, and each muscle that opens or closes them. From every side the thyroid cartilage hides them                           |
| `mouth_floor`       | from above, the tongue away         | both pairs of salivary glands against the jaw, and the sling of the mylohyoid                                                                             |
| `mouth_floor_below` | from below                          | the digastric and the muscles that lift the hyoid bone, and the larynx with it                                                                            |

None is drawn from the front, where the jaw, the teeth and the thyroid cartilage lie before the rest; `neck_muscles` and `larynx` are that view.

**The section's choices:**

- **The skin is its cut edge alone** (`cut.edge`, new). It is a thin shell, so beyond the plane its inside filled every space the head holds, the mouth and the airway among them. Its edge draws the face's profile, which is how a reader finds the mouth.
- **The nasal septum is left out.** It lies in the plane and hid the passage the nose breathes by.
- **The windpipe is drawn beyond the cut, not cut** (`cut.drop`). Its mesh is a solid with no bore, so a cut face would say it is full.
- **The pharynx's wall is one part, in the gut's color,** since it is one tube that the esophagus goes on from. Its muscles are told apart in `throat_side` and `throat_back`.
- **The soft palate is named "Soft palate's muscles",** since they are all the source has of it. At the midline that is a small oval, where the two levators meet.
- The frame clears the face and the back of the neck, so no vertebra is cut down its length.

**What the source lacks, the figures say.** An asset can now carry `lacks`, a list of what a reader may look for in it and not find, as its source has no mesh for it or it was taken away to show the rest. `scene_library` gives it with the figure ("not drawn: the parotid gland, the largest salivary gland; ..."), so a story's author knows before drawing. It is not searched: "tonsils" finds nothing, not the figures without them. Lacking in BodyParts3D here, each checked by its name in the four lists:

- the parotid gland, and every gland's ducts;
- the tonsils, palatine and lingual, and the adenoids;
- the chewing muscles (masseter, temporalis, the pterygoids) and the cheek's buccinator;
- the styloglossus and palatoglossus, of the tongue's four outer muscles;
- any lining: of the mouth, pharynx, soft palate and larynx, the false vocal folds with it.

They are drawn at rest. A swallow is shown by highlighting the parts in turn: the source has one pose, and moving its meshes would be a drawing of ours and not the body's.

**A part's limit (`above`) was read only for the Atlas's models,** and passed over in silence for a BodyParts3D part. It holds for both now. `vocal_folds` uses it, for the windpipe's top alone: the neck leans, and from above the rest showed beside the larynx.

**Search: a system's word in a part's name.** "Hyoid bone" found the jaw's figures, which draw it barely, before the larynx's. "Bone" is a system's word, met only by a figure of that system, so that "the bones of the back" doesn't find the back's muscles; and the larynx is filed under the airways. But in "hyoid bone" the word asks for no system. It is part of a name. So where every word of the query is, as asked, in one part's own name, that figure meets them all. "Foot bones" is in no part's name, and still asks for bones.

That alone put the leg's muscles first for "shin bone", and the new figures put the mouth's floor first for "mandible" and "teeth". How much of a drawing the named parts are counts toward its rank, so that a figure of the thing asked for comes before one that only has it. But a figure of another system draws bones and teeth to set it on, and is no figure of them, however much of the picture they fill. So in a figure not filed under the skeleton they no longer count there. A figure may also state its subject, the parts it is of, and then everything else it draws is its setting in the same way; one that states none keeps this rule ("A figure states what it is of", in the thyroid gland's section).

Over 632 queries, every part's name with a bone, muscle, vessel, nerve or gland in it among them, the two rules change two first answers among the figures there before, both for the better: "hyoid bone" finds the larynx, and "papillary muscles" the heart cut open, where it had been the body's muscles. With the new figures in, "mandible" and "teeth" still find the skull, and "swallowing", "tongue", "salivary glands" and "vocal cords" find the figure made for each.

**The census:** 82 structures, 76 drawn. The six left out are left halves that show only from the side, and `throat_side` is drawn from the right. Of the 33 pairs, 25 are mirrors, the left's mesh the right's. The muscles' row goes from 162 drawn to 202, since most of these are muscles too, and its reason for leaving the throat's out is gone. The other systems' rows are as they were. Two more terms are not FMA's label, the gums of each jaw ("Maxillary gingiva", "Mandibular gingiva"), and are stated in `RENAMED`.

**What was checked.** Drawing every figure again gives all 174 figures and specs byte for byte; the 167 there before are the versions they were. Each new figure was looked at as a scene in both themes, labeled and plain, at a story's size and full. The section's labels cross the skin's line, as any cutaway's cross its wall, so its Callouts are given "open".

## 2026-12-18: measured by what people ask (#240)

The figures were chosen system by system. `core/test/anatomy-questions.ts` measures them the other way: 161 questions a patient, a school student or a nursing or medical student asks, in their own words, over every region. Each is given the figures that would answer it, from a view that shows the thing, and the parts an explanation must point at. `core/test/anatomy.test.ts` asks the library each one and reads its first answer.

| first answer                                        | before | after |
| --------------------------------------------------- | -----: | ----: |
| found: the figure, with every part                  |     53 |   101 |
| found, but another figure came first                |     63 |    29 |
| drawn, but without a part the explanation points at |     24 |    21 |
| not drawn                                           |     21 |    10 |

**How far to trust the 101.** The search was tuned on these questions, and which figures to draw was chosen from them, so they flatter it. 45 more were written afterward and not tuned on (they are in the open set since: "new questions held out", below):

| first answer         | before | after |
| -------------------- | -----: | ----: |
| found                |     21 |    27 |
| another first        |     21 |    15 |
| drawn without a part |      2 |     2 |
| not drawn            |      1 |     1 |

That is 60% against 62%, so the rate holds on new questions, but the gain there is smaller: 6 in 45, against 47 in 161. One change came from them. "The parts of the brain" was found before and no longer was, since "parts" had become a word that finds nothing, and that was put right. The other 44 were only read.

A question is judged by one person's idea of the figures that answer it, set down in the list. Some first answers it calls wrong are near: the spine from the side for scoliosis, the carpal tunnel's tendons for trigger finger. The list was not widened to count them.

### New figures

Twenty, all in `scripts/body/asked.ts`, from the two sources already here:

| figures                                                  | what they answer                                                                                                   |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `rotator_cuff`, `rotator_cuff_back`                      | the cuff with the deltoid, which hid it, taken away                                                                |
| `carpal_tunnel`, `carpal_tunnel_inside`                  | the tendons under their roof, and the wrist cut across                                                             |
| `hip_muscles_deep`, `iliotibial_band`, `achilles_tendon` | the piriformis; the IT band; the Achilles tendon                                                                   |
| `heart_chambers`, `heart_valves`                         | the four-chamber view, each atrium opening into its ventricle, the wall between a part; all four valves from above |
| `nose_inside`, `nose_walls`                              | the septum; the turbinate and the nostril's cartilages                                                             |
| `teeth`, `teeth_lower`, `teeth_upper`                    | the teeth by kind                                                                                                  |
| `brain_areas`, `basal_ganglia`                           | the areas for movement, touch, sight, hearing and speech; the substantia nigra                                     |
| `disk_inside`                                            | a disk's soft center and tough ring                                                                                |
| `placenta`, `placenta_inside`, `thymus`                  | themselves                                                                                                         |

Six figures gained a part, as new versions with every key kept: `hand_muscles` the carpal tunnel's roof, `leg_muscles` and `leg_muscles_back` the Achilles tendon, `thigh_muscles` and `thigh_muscles_back` the iliotibial band, `kidney_inside` the renal pelvis. The whole body's muscles and the forearm's did not: there the bands cover muscles that are parts now, and a key must stay. Twenty more have the same drawing and now say what they lack.

- **`heart_chambers` is cut where an ultrasound's four-chamber view is:** the plane through the centers of the mitral and tricuspid valves and the left ventricle's farthest point, found from the meshes (`section`). Each atrium opens through its valve into its ventricle, the tip down and the patient's right on the viewer's left. The aortic and pulmonary valves lie off that plane, so they are in `heart_valves` alone, which the figure's `lacks` says.
- **The Atlas names the disks' centers one vertebra off.** The node called the fourth lumbar nucleus lies inside L3's disk. `disk_inside` pairs them by where they lie.
- **The jugular and carotid were tried and dropped:** what BodyParts3D has of them in the neck are stubs.
- **`basal_ganglia`'s substantia nigra** was near black, as it is in a body, and vanished in the dark theme. It is a gray purple.

### Conditions

People ask by what is wrong: "carpal tunnel", "gallstones", "tennis elbow". Of the 99 questions a patient asks, 63 name a condition. The rule, in `scripts/conditions.ts`:

- **A condition is filed at the structure it happens in, never at a figure.** Each is a term, the names people use, and FMA labels. Any figure that draws the structure has the condition, today's or a later one, and the ranking chooses among them. So nothing is listed to mend one search.
- **Its names are its term's own,** a label or synonym in the Disease Ontology (CC0), Mondo (CC BY 4.0), the NCI Thesaurus (CC BY 4.0) or the Human Phenotype Ontology (its own license, free to use with credit). `node packages/scene/scripts/conditions.ts` checks every name against its term.
- **A name none of them has is left out** (two are in now, with the page that gives them: "two figures that were missing", below)**:** "slipped disk", "whiplash", "shin splints", "runner's knee", "hole in the heart", "ACL tear". The question then rests on its other words. That costs three of the thirty that miss (a hole in the heart, whiplash, the ACL), and keeps the table from being a list of what we remembered.
- **Its site is what the term's definition names.** For 25 of the 94 the definition names none, only a symptom, or less than is meant (a stroke, a bunion, a broken wrist, which is most often the end of the radius and not the carpal bones its term says), and the site is the textbook one, marked `t` in the table. These 25 are the part that rests on our knowledge, and a clinician should read them.
- **The site stays where nothing here draws it,** so tonsillitis, sinusitis and meningitis find nothing until a figure has the structure.

`scripts/fma-classes.ts` writes `src/conditions.ts`, from each condition's site to the concepts the figures name. A condition is met only by its whole name, so "tennis" finds no forearm, and the elbow is no tennis elbow. The bones another system is drawn on have none.

The figures draw a healthy body. Finding one by a condition says where it happens, not that the figure shows it, and the guide says so.

### Search

Each is a rule over the words of any question:

- Question words, counts and verbs any organ could have ("how", "does", "eight", "goes") find nothing. They had found figures: "what laryngitis is" gave the diaphragm.
- For a condition, how much of the drawing its site is, and how many of the site's parts it has, rank the figure: the whole spine for scoliosis over two vertebrae.
- "Through" and "works" ask what goes on inside, so a cut gains, and a whole view loses nothing.
- "Left" or "lower" that is part of a name asks for no side or view: "left anterior descending artery".
- A part's other FMA names are among its words, so "vocal cords" finds the vocal folds.

**What still came out wrong,** before the rules below ("the questions another figure answered first"). In 19 of the 30 the right figure is second or third. The other 11 have words no entry has ("whiplash"), or words that mean something else here: "tears" is the tear ducts before the ACL's, "the opposite side" is read as a view, "bend" and "filter" are nowhere. Among the held-out, the same: "snore", "IUD" and "stent" are in no entry. An author who asks in anatomy's words ("anterior cruciate ligament") finds them. Synonyms by meaning need more than words, and no list of ours should stand in for that.

### To find a source for

No source on this computer has these. Where each could come from was looked up since: "where the missing structures could come from", below. What was here and is a line or a band is laid by landmark now ("the questions no figure answered", below). Where a figure is near one, its `lacks` says so.

| missing                                           | asked for by                                       |
| ------------------------------------------------- | -------------------------------------------------- |
| the inner and middle ear, the eardrum             | how we hear, ear infections                        |
| the skin's layers                                 | the layers of the skin                             |
| the lymph nodes, the tonsils                      | where they are                                     |
| a tooth's inside, the wisdom teeth                | root canals, wisdom teeth                          |
| the thyroid and parotid glands                    | where they are                                     |
| the sinuses, the meninges, the pleura             | sinusitis, the brain's coverings, a collapsed lung |
| a neuron and its synapse (drawn since, as a cell) | how nerves carry signals                           |
| the rectus abdominis                              | the abs                                            |
| the shoulder's capsule                            | frozen shoulder                                    |
| the pancreas's islets, the anal canal             | insulin, hemorrhoids                               |

The nerves came first: four questions about pain point at one, and no figure here could. They are laid by landmark now ("the nerves, laid by landmark", below). Z-Anatomy's would be modeled, at the price of its terms.

**A version follows the one git has.** `writeFigure` had a new version follow the file it found, so a figure drawn over several times before its commit followed a draft no one ever had. It asks git now, and where there is none, as in a copy of the folder, it reads the file. Six figures on main follow such drafts and stay as they are, since they are published.

**What was checked.** Drawing every figure again gives all 194 figures byte for byte, and every spec. The first time it did not: eight joint and vertebra specs had their `lacks` written by hand, which `skeleton.ts` would have dropped at its next run, so it says them now. The names, sides, mirrors and strays checks pass, and no structure is left out without a reason. The 26 figures whose drawing is new were looked at as scenes in both themes, plain and labeled with the parts their questions name. In `placenta_inside` the cut had the cord's arteries cover its vein, so the cord's vessels stay whole there.

## 2026-12-18: the nerves, laid by landmark (#240)

Neither source has a nerve beyond the eye's, and most questions about pain need one. A nerve's course is a line through landmarks, though, and the landmarks are on the bones, muscles and vessels we have. So the nerves are laid: each is a tube along a smooth line through named points of BodyParts3D's meshes, hidden by whatever truly lies over it.

**What they are good for.** Where a nerve runs, what it runs under and beside, and which root a disk presses on. They are not a scan, and not one person's: how far a nerve lies from a landmark, how wide it is and where it branches are a textbook's. Every such part says so. The asset marks it `"laid": true` and credits the source `nerve_courses`, "Nerves laid by landmark, not modeled from a body"; `scene_library` names the laid parts; the guide tells the author to say it where it matters. The contract refuses an asset that has one without the other.

### How one is laid

- **`scripts/course.ts`** is the shape: `curveOf` passes every landmark exactly and in order (a centripetal Catmull-Rom curve, which makes no loops), `tubeOf` gives it width, taper and flatness, and `joined` makes the runs that meet share a line, a width and a place (below).
- **`scripts/body/landmarks.ts`** finds the points on the meshes: a muscle's near or deep face, the gap between two things, an edge, a foramen, the underside of a pedicle. A landmark says in words what it is, and what the nerve lies behind, before, above, below, medial or lateral to there.
- **`courses-leg.ts`, `courses-arm.ts` and `courses-trunk.ts`** hold the courses, each beside the texts it was taken from. The spec of each figure keeps the points, the words and the texts, so a course can be read and drawn again without finding anything anew.
- **`wrongIn` is the check.** Each side a landmark claims is measured on the meshes, and the line is followed every millimeter through all 197 bones. No figure is made while a nerve is on the wrong side of something or runs through a bone, and `body.ts --check` asks again of the specs as committed. It found plenty: first courses ran through the fibula, the humerus, the collarbone, the second rib and several vertebrae. It asks only of bones. A nerve may still graze a muscle's or a vessel's mesh where no landmark speaks of it.

### Where nerves meet

The first drawing joined the lines and not the widths. At full size the plexus looked like pipe fittings: each trunk began as a flat-ended sleeve over its thinner roots. A nerve widens as fibers join it, with no step, so `joined` now finds every place where runs meet and gives each run there:

- **one direction**, the way the fibers run on, however sharply a branch turns after;
- **a place beside the others.** The runs that make a trunk, or that it divides into, lie side by side across it in the order they go, and together fill its width. A branch leaves along its nerve's edge, and so does a root from the cord, though it shares no landmark with it;
- **the width there**, which it leaves for its own over three widths of its length.

An end that meets something goes on into it as a dome, buried, so no flat face shows. An end that meets nothing is a clean cut. This is worked out for each figure from the courses it draws, so a nerve drawn without its branches ends in a cut, and the spec keeps only the landmarks.

The test measures the geometry of all 94 joins in the 15 figures. The outline just before a join and just after, seen from six sides, differs by no more than an eighth of its width. The most is a tenth, where the flat sciatic nerve divides into two round ones; at most joins it is under a fiftieth. With each run at its own width, the same measure finds steps of two fifths. Between joins a run's width changes by less than a tenth a millimeter.

### Pieces too small to be anything

A nerve passes behind bones and out again, so a chip of it shows here and there: a root through the hole in a vertebra's side, a nerve's last few millimeters past the edge of a bone. Nobody could tell what such a chip is. In a figure with a laid nerve, a piece of any part is left out when it is smaller than 1/4096 of the picture (a square a 64th of its side) and than a fifth of all that shows of its part. What it lies against most is drawn over the place.

Two parts needed more than the rule, since a chip was all they had:

- The axillary nerve stopped just past the outer edge of the humerus. Its front branch in fact winds on round the neck of the bone toward the deltoid's front edge, and now it is laid so, in sight.
- The plexus's divisions ran one behind another, which hid the posterior cord, and the radial nerve fell below the picture. The front divisions now part above and below the back ones, as they go to their cords, and the picture reaches down to where the five nerves separate.

The torn corner of the shoulder blade was neither. The component rounds a part's outline by a share of each edge, and where the frame cuts a bone the edges are long, so the outline cut the corner and the shading didn't. Loops in these figures now keep their corners, at the frame and where one part crosses another.

Both rules are asked only of figures that draw a laid nerve. The others were published without them, and are drawn again byte for byte.

### The texts

Each course rests on two that are independent: Wikipedia's page on the nerve (CC BY-SA, facts only), and TeachMeAnatomy's. For three TeachMeAnatomy has no course (the saphenous below the knee, the radial's two branches), and Elsevier's anatomy pages are the second. The links are beside each course.

Where they differ: the deep fibular nerve lies lateral to the anterior tibial artery, then in front of it. At the ankle TeachMeAnatomy puts it medial, and other texts lateral. It is laid in front there.

### The figures

| figure                           | what it shows                                                                            |
| -------------------------------- | ---------------------------------------------------------------------------------------- |
| `sciatic_nerve`                  | from under the piriformis to its division behind the knee                                |
| `sciatic_roots`                  | L4 to S3 meeting on the piriformis, from the front                                       |
| `lumbar_nerve_roots`             | the cord's end and the roots L1 to S1, from behind, the arches cut away                  |
| `disk_nerves`                    | the L4-L5 disk from above: the L5 roots behind its corners, the L4 roots already outside |
| `elbow_nerve`                    | the ulnar nerve behind the medial epicondyle and into the flexor carpi ulnaris           |
| `brachial_plexus`                | roots, trunks and cords, and the arm's five nerves leaving                               |
| `arm_nerves`, `arm_nerves_back`  | the median, ulnar, radial and its two branches, axillary and musculocutaneous            |
| `leg_nerves`, `leg_nerves_back`  | the femoral, saphenous and fibular; the sciatic, tibial and common fibular               |
| `vagus_nerves`, `phrenic_nerves` | both sides, to the stomach with the recurrent branches, and to the diaphragm             |

The sciatic nerve joins `hip_muscles_deep`, and the median nerve both carpal tunnel figures, as new versions with every key kept. Four more figures have the same drawing and now name the figure that has the roots.

A vertebra's arch is cut away at its own depth (`cut.planes`), halfway through its canal, since the lumbar spine curves and one plane would take too much of one and too little of the next.

**What the model has its own way about:**

- Its subclavian artery runs in front of the scalenus anterior, where in a body it runs behind. The plexus is laid between the scalenes, as the texts have it, so it meets the artery only past them.
- Its sacral canal is closed below, so the S1 roots and those under them end in the canal's mouth, and the S1 to S3 roots are drawn again from the sacrum's front openings in `sciatic_roots`.
- Its left hand lacks some of the fingers' arteries, which the median and ulnar nerves are laid beside. Limbs are drawn from the right, so nothing shows it.
- Its common carotid stops short of its internal carotid, and the vagus bridges the gap.

### The measure again

| first answer                                        | before the nerves | after | held out, before | after |
| --------------------------------------------------- | ----------------: | ----: | ---------------: | ----: |
| found: the figure, with every part                  |               101 |   104 |               27 |    27 |
| found, but another figure came first                |                29 |    30 |               15 |    15 |
| drawn, but without a part the explanation points at |                21 |    18 |                2 |     2 |
| not drawn                                           |                10 |     9 |                1 |     1 |

Carpal tunnel, piriformis syndrome and the brachial plexus are found with their nerves. Sciatica has its nerve now and counts as another first: the leg's nerves from behind come before the sciatic nerve's own figure, and they show it too. The held-out questions do not move, as none but one is about a nerve.

"How a herniated disk pinches a nerve" still counts as without a part. It wants the disk, its soft center and the root in one figure; `disk_nerves` has the first and last, `disk_inside` the center, from another body's model. `disk_nerves` comes first. Its key for the root, `right_l5_root`, and the two new figures were added to the question; nothing else in the list changed for the nerves.

**One rule of search changed.** The first drawing put `vagus_nerves` first for "stomach ulcer" and "acid reflux", since it has the stomach the nerve ends on. What was true of bones now holds for all a nerve runs among: in a figure of the nervous system alone, the bones, disks, muscles, vessels and organs are there to place the nerves, and bring the figure no condition and no class words. The spinal cord's figures, whose disks mark the levels, no longer come before the disk's own for a herniated disk.

And FMA's "tree", a nerve or vessel with its branches, is no longer a word of a part's classes. "How monkeys swing through trees" had begun to find the lumbar roots, a "peripheral nerve tree", before the spider monkey. The bronchial tree is found by its own name, as before.

**Still to do:** conditions of the nerves beyond sciatica and carpal tunnel (cubital tunnel syndrome, foot drop, a pinched root) want their terms checked against their ontologies, and EBI's lookup service was not answering. The FMA ids of the nerves were read from FMA's own file instead, the one `fma-classes.ts` reads. The posterior branches of the neck's roots, the sacral plexus's other nerves, the sural nerve and the nerves of the sole are not laid, and each figure near one says so.

## 2026-12-18: the questions another figure answered first (#240)

30 of the 161 had a figure that shows the thing, with every part, and the search put another before it. (It was 31 until the animals' questions had "moves" find nothing, which mended "how food moves through the digestive system".) By cause:

| cause                                                         | questions | now right |
| ------------------------------------------------------------- | --------: | --------: |
| the words were read for something they don't ask              |         4 |         4 |
| several figures draw a condition's site, the wrong one first  |        14 |         5 |
| the list was narrower than a doctor would be                  |         3 |         2 |
| no entry has the question's word, or has it for another thing |         7 |         0 |
| another figure fits the words as well                         |         2 |         0 |

| first answer                                        | before | after | held out, before | after |
| --------------------------------------------------- | -----: | ----: | ---------------: | ----: |
| found: the figure, with every part                  |    104 |   115 |               27 |    29 |
| found, but another figure came first                |     30 |    19 |               15 |    13 |
| drawn, but without a part the explanation points at |     18 |    18 |                2 |     2 |
| not drawn                                           |      9 |     9 |                1 |     1 |

Ranking gives nine of the eleven, and the wider list two. Only the held-out questions' score was read, never which of them miss, but it was read at each step, so it is a little less of a test than it was. The weights were chosen on the 161 alone. The held-out gain is 2 in 45, about what the 9 in 161 would lead one to expect.

**The rules,** each over any query:

- **A figure named for how it is seen is of the same thing.** `heart_inside` was no figure of "heart", so "how blood flows through the heart" found the whole one. It is now, a little after `heart` itself (`ASIDE`), and before it when the query asks what goes on inside.
- **"The opposite side" says which of two,** as "the other side" and "each side" do, and asks for no view.
- **A system asked for by name is wanted.** "Which muscles hurt in lower back pain" found the lumbar bones. A figure of no such system now loses as much as a figure of the thing gains (`SUBJECT`). "Blood" is left out of this: it names what the vessels carry, and every organ has it. So is an animal the query names, which is filed under no system and has them all: "how whales breathe".
- **"Flow" is "go":** said of anything, it finds nothing.
- **A condition's figure is better for being about its site.** Until now only how much of the drawing the site fills counted, so the liver's vessels, with a large gallbladder, came before the bile ducts for gallstones. What share of a figure's kinds of part the site is now counts too (`ABOUT`), and none of it where the figure is named for another of its parts: the diaphragm's draws the stomach and is not about it. So does a figure's name that the query has (`NAMED`): the brain's arteries for a brain aneurysm.
- **A condition has no side.** FMA says more of one side's structure than of the other's: the right middle cerebral artery is one, the left is not. So a stroke was filed on the right alone, and cirrhosis on one liver vein of two. `fma-classes.ts` now gives each concept what its other side has.

**The list is wider in three places.** A concussion is of the whole brain, so the lobes from above show it as well as from the side. Sciatica is shown by the leg's nerves from behind, which follow the nerve to the foot, and by its roots, where it is most often pinched. The thumb's arthritis, at the joint of its hand bone with the trapezium, is seen from the thumb's side; the forearm from that side still comes first. Near misses that a doctor would not accept stay misses: scoliosis needed a view from the front or back, and trigger finger is in the finger and not in the wrist.

**The 19 that remain:**

- _The site is shown, and not as the question needs_ (9): an aortic aneurysm, sleep apnea, a detached retina, spinal stenosis, trigger finger, cirrhosis, a vasectomy, knee osteoarthritis, a bunion. Each first answer draws the site as large or larger, from a side that doesn't show what goes wrong. A condition knows its place and not its best view. Adding one per condition would mend them, and would be a list of our own judgments, 94 long.
- _No entry has the word_ (7): a hole in the heart, memories, whiplash, how fingers bend, how kidneys filter, where cerebrospinal fluid flows, why the ACL tears.
- _As good by the words_ (3): how we breathe, arteries and veins, the thumb's arthritis.

**What else moved.** Over 1,684 queries, the name of every figure and animal and of every part, three first answers change: "brain" finds the brain cut open and not its ventricles, "uterus" the uterus cut open and not the pelvis, and "fourth cervical vertebra" the figure of that vertebra and the next, and not the whole neck. The questions asked of the animals, with their held-out ones, count as they did.

### `hand_muscles`, with every part named

At a story's size its 27 labels fit the frame. Drawn 8 wide they ran out of its top and bottom. Three of the labels named the index, middle and ring fingers' bones next to the hand, which the frame cuts to slivers and no muscle here reaches. They are drawn still, keep their keys, and are no longer offered as parts (`"offered": false`; `ends` in `muscles.ts`). The other 24 fit, 6 to 8 wide, though the lowest reaches into the captions' room at 8; 7 wide and a little above the middle has no fault at all. The little finger's stays, since two muscles end on it. `hand` and the forearm's figures have as many long names and still overflowed at that size (measured again below: numbered labels, which this section first named as an answer, don't fit them either).

## 2026-12-18: the questions no figure answered (#240)

27 of the 161 had no figure, or none with a part the explanation points at. By cause:

| cause                                                          | questions | now                 |
| -------------------------------------------------------------- | --------: | ------------------- |
| no source has it, and it is a line or a band between landmarks |         8 | laid                |
| a source has it, and the figure left it out                    |         1 | drawn               |
| no source has it, and it has a shape of its own                |        17 | left for a source   |
| two sources each have half                                     |         1 | left as two figures |

**What may be laid.** The shape of a nerve, a vessel, a ligament, a passage or the heart's wiring is its course: from here, past that, to there, so wide. Texts give all of it, and the meshes give the places. A gland, a sac or a sheet has a shape that no such words give, and drawing one would be inventing it. That is the whole rule, and it decides every row below.

### Laid

| figure             | what it answers                              | what is laid                                                                                       |
| ------------------ | -------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `heart_conduction` | atrial fibrillation, the heart's electricity | both nodes, the bundle of His, its two branches, and three runs of the Purkinje fibers             |
| `nervous_system`   | the nervous system                           | the cord, and the main nerves of both sides, behind them the body's outline                        |
| `cranial_nerves`   | the twelve cranial nerves                    | ten pairs to the opening each leaves the skull by; the optic and trochlear nerves are the source's |
| `ankle_ligaments`  | a sprained ankle                             | the anterior talofibular and the calcaneofibular                                                   |
| `foot_sole`        | plantar fasciitis                            | the fascia's middle band and its five slips                                                        |
| `inguinal_canal`   | a hernia                                     | the canal along the testicular vessels, and the inguinal ligament                                  |
| `neck_veins`       | where the jugular vein is                    | both internal jugulars, from the skull to the source's own brachiocephalic veins                   |

`intestinal_villus` has its capillaries as a part now. The Atlas's drawing had four, with red cells in them, under no name our importer read.

- **Each passes the nerves' checks:** two texts from different publishers, every side a landmark claims measured on the meshes, and no bone run through. The cranial nerves first ran through the sphenoid, the temporal and the occipital bone; each now stops at its opening's inner mouth.
- **Sizes are the texts'.** The sinoatrial node 15 mm long, the bundle of His about 20, the ankle's two ligaments about 21 by 7.6 and 27.5 by 5.6 mm, the inguinal canal 3 to 5 cm (laid 48 mm).
- **A part laid bare** (`bare` in a spec) is drawn over what is in front of it. The conduction system runs inside the walls the cut takes away, and the inguinal canal behind the external oblique, and a textbook draws both on top. The heart's outline before the cut stands faint behind, since the sinoatrial node is on a wall the cut removed.
- **`nervous_system` has both sides.** The left leg's nerves are laid on the left leg. The left arm's are the right's, mirrored, since the source's left hand lacks some of the arteries the median and ulnar nerves are laid beside, and those two stop at the hand on both sides. The figure's `lacks` says both. A first drawing mirrored the legs as well, and the check found the left common fibular nerve 9 mm inside the left fibula, which stands a little otherwise than the right.
- **Its check knows sides.** A part that is a pair's has runs on both, and each is now asked about on the side it lies.
- **The credit is wider.** The source `nerve_courses` keeps its id, since published figures name it, and reads "Parts laid by landmark, not modeled from a body".

### Left for a source

Each was looked for in both sources before it was left.

- **The sinuses:** the maxilla and the frontal bone are solid meshes. Cut across, they have no hollow, and the sphenoid only a small one.
- **The wisdom teeth:** this body has 28 teeth. **A tooth's inside:** each tooth is one shell.
- **The anal canal:** the model's rectum ends at the external sphincter, which leaves the canal no length.
- **The meninges:** of them, only the fold between the cerebrum and the cerebellum has a mesh.
- **The skin's layers and the islets:** the Atlas has tissue drawings of both, which are not on this computer.
- **The rectus abdominis:** the model has the line it meets at and the external oblique.
- The pleura, the tonsils, the lymph nodes, the thyroid, the parotid, the shoulder's capsule, the ear past its outside and a neuron have nothing at all. (A neuron is drawn since, by code: notebooks/assets.md.)

### The measure again

| first answer                                        | before | after | held out, before | after |
| --------------------------------------------------- | -----: | ----: | ---------------: | ----: |
| found: the figure, with every part                  |    115 |   123 |               29 |    29 |
| found, but another figure came first                |     19 |    20 |               13 |    13 |
| drawn, but without a part the explanation points at |     18 |    10 |                2 |     2 |
| not drawn                                           |      9 |     8 |                1 |     1 |

Eight of the nine are found. Atrial fibrillation is the ninth: `heart_chambers`, which shows the atria and not the node, comes before `heart_conduction`, because a condition is filed at its site and the site is the atria. The held-out questions were read once, when everything else was done, and their score did not move. Only the score was read, so which of them miss, and why, isn't known here.

Two first drawings took answers from others, and were changed, not the ranking:

- `heart_conduction` came first for "how the heart's valves open": its title had the heart "cut open".
- `ankle_ligaments` and `foot_sole` came first for flat feet and bunions, having every bone of the foot in two or three parts. The bones the sole's muscles are drawn on are not its subject, as in every muscle figure, and the ankle's draws the forefoot faint.

Search changed in one place. "Ankle sprain" is a condition now, filed at the two ligaments (its term's definition names no structure, so it is marked `t` with the 25 others), and a condition's word is met by what is said of the structure: a sprained ankle has an ankle sprain. The list had one key that was a guess at a part nobody had drawn, `lateral_ankle_ligaments`; it names the two that are.

**"How a herniated disk pinches a nerve"** still wants the disk's soft center and the root in one figure. The center is the Atlas's, from one body, and the roots are laid on another's bones. They are not put together; `disk_inside` and `disk_nerves` serve it side by side.

### How a nerve ends

**An end inside the picture.** Every end that met no other run was cut square. That is right where the frame cuts a nerve, and wrong where the nerve goes into a muscle or its course is laid no farther: the axillary nerve's end stood on the humerus like a peg. `stopped` in `course.ts` now tells them apart from the frame. An end whose point and dome both show in the picture stops there, so it ends in a dome, and a nerve that has been narrowing narrows on to its tip over eight widths. Any other is cut. No spec says which.

**The ragged edge** where the median and ulnar nerves start had three causes:

- Two nerves that lie against each other cross at a grazing angle, so a tube's straight facets, and the millimeter between its rings, showed as teeth many times their own depth. Rings are a quarter of a millimeter apart now, with 96 sides.
- An outline was traced through pixels' corners. Along a slanting edge, simplifying it left an odd two-pixel stair as a notch. In a figure with a laid part it is traced through the middles of the pixels' edges.
- A cord ends in a dome inside the branches it divides into. The branches were thinner than it, so the dome showed through them. They start as thick as it now.

### How a ligament fastens

A ligament was drawn as a nerve is, one width from end to end, and cut square. The ankle's two read as metal pegs standing on the bone. A run that is a ligament or a fascia says so now (`band`), and `course.ts` gives it the shape:

- **Flat,** no thicker than 0.3 of its width.
- **Spread where it fastens.** It is wider there by 0.6 of its width, or by 4 mm for a broad one, half as thick, and its edge rounds off and thins to nothing, so there is no end face.
- **On the bone.** `fastened` in `landmarks.ts` walks it along the bone's own surface from its end until the way to its other end is clear of the bone. At each step it finds where the band's two edges lie on the bone, so the band bends as the bone does.

All that are laid have it: the ankle's two, the plantar fascia and its slips, and the inguinal ligament, which now runs on the front of the external oblique's lower edge, where before the muscle hid most of it. The knee's six bands, swept between the Atlas's attachment sites, had the same fault and take the same shape. They are sunk into the bone at each end, as they were, so four more figures are new versions: `knee_joint`, `knee_joint_side`, `knee_menisci` and `knee_cruciates`. A nerve's ends are as they were.

### The whole nervous system, joined

`nervous_system` had no nerve that reached the cord. Its sciatic and femoral nerves began beside the lumbar roots with a gap, the arm's plexus began outside the neck's vertebrae, and the vagus began below the skull. What was missing is laid:

- **The lumbosacral plexus.** The second to the fourth lumbar nerves join in the psoas and leave it as the femoral nerve. The fourth and fifth go on into the sciatic. The first three sacral roots go down the sacrum's canal and out of its front foramina.
- **The brachial plexus's five roots,** from the cord out between the vertebrae, each as straight as the way out is clear of bone on both sides, and from as high up the cord. Three of them bend 2 to 4 mm in the canal for it.
- **The vagus,** from the side of the medulla to the jugular foramen. Its course down the neck started 2 cm in front of that foramen, and starts at it now, so `vagus_nerves` is a new version.

Laid, the arm's roots still didn't look joined. The rule that gives a nerve's chips to what surrounds them had filled the gaps between the roots, so that they were one yellow slab, and then, with the gaps back, had taken the short stretches between the cord and the vagus, which crosses in front. Neither is a chip seen through a hole in a bone. What is drawn behind all the rest is the gap between two nerves and is kept, and what a thin nerve crosses is measured with what it is on the far side. That redrew eleven of the figures with nerves, all of which were new versions already.

A test walks the figure's 126 runs by the meetings `joined` finds, and each reaches the cord or the medulla. The sacral roots run inside bone on purpose: the source's sacrum is solid where its canal is, below the first segment. Their runs name the bone they are inside of (`inside`), and any other bone run through is still refused. A second test finds all five of the arm's roots drawn up to the cord, on each side.

### `hand` and the forearm's figures, with every part named

Measured with each part's whole name, at the sizes the figure itself fits the frame:

- **`hand` fits by half of each name.** Its 29 labels ran 2.6 past the bottom at 5.5 wide. Nineteen of the names say a bone twice, "Ring finger's tip bone (distal phalanx)", and each takes two lines. By the everyday half alone no label runs out or crosses at any size the hand fits, 5 to 5.5 wide. No bone in it is cut to a sliver, so all 29 stay offered. The guide now says to label by the half the viewer uses.
- **`forearm_muscles` and `forearm_muscles_back` fit by their muscles and three long bones,** whole names and all. With the hand's 27 bones too, 47 and 49 labels, they don't, at any text size down to 0.22 or numbered. The frame cuts none of those bones, so none is held back. They are whole bones, small: a finger's bone is about 0.1 wide at a story's size. To name the hand's bones, use `hand`.
- Some muscles there show as slivers, because others cover them: from the front the extensor digitorum shows 0.01 wide. The label check names each one it can't point at. A part covered that far is no longer offered, in any figure (next).

**What was checked.** Drawing every figure again changes no file. 25 figures are new versions with every key kept: 15 of them for how a nerve ends and the seams, six for a part or for saying which figure has what they lack, and the knee's four for how a ligament fastens. The seven new figures and all the laid ones were looked at as scenes in both themes.

## 2026-12-18: a part is offered only if it can be seen (#240)

A label that points at a sliver teaches nothing. `forearm_muscles` offered the extensor digitorum, of which its front view shows a strip 0.01 wide. What a figure offers is now what a reader can see in it.

**What it is measured in.** The area a part shows once everything in front of it is drawn, as a share of the picture: its width times its height, the figure's own frame and not the screen's. The least is 1/4096, a square 1/64 as wide and as high as the picture, which is the size the laid nerves' chips were already held to. In a figure 8 wide and 4.5 high that is a square 0.09 on a side. It says nothing of shape, so a long thin strip counts by its area. `scripts/shown.ts` fills each part of the drawing in order, as it is painted, and counts the pixels left to each. A figure of both sides offers a part that either side shows.

**What it does.** The figure's asset says `"offered": false` of such a part, so search, the lists and labels pass over it. Every key stays, so a story that names one draws as it did, and no drawing changes by a byte. The 56 versions replaced are kept beside the new ones (`anatomy/kept/`). A test holds each figure to it, both ways. A retired figure is offered to no one and is left as it is (`trunk_muscles`, which would lose 15).

**610 parts of 56 figures,** of 4,257 in 213. They are where one would look:

| figures                                   | parts | which                                                                      |
| ----------------------------------------- | ----: | -------------------------------------------------------------------------- |
| `skeleton`, from the front, back and side |   233 | the wrist's, fingers' and toes' bones, and disks and vertebrae behind ribs |
| `muscles`, from the front, back and side  |   186 | muscles seen from the other side, small ones of the hand, foot and neck    |
| the 50 others                             |   191 | mostly bones and disks behind muscles                                      |

**What people ask about by name and lose.** Of the 161 questions, two:

- "What the pelvic floor is" wants the pubococcygeus. `pelvic_floor_muscles` shows its edge between the puborectalis and the iliococcygeus, 0.86 of the least. The figure still comes first, and is the only one that had it.
- "The names of the muscles" wants the gluteus maximus, which from the front is 0.22 of the least. `muscles_back` shows it and comes third.

So the measure is 121 found, 21 with another first, 11 without a part and 8 not drawn, where it was 123, 20, 10 and 8. The 45 held out stay at 29, 13, 2 and 1. The animals' questions stay as they were. The rotator cuff's two questions lose the infraspinatus in `rotator_cuff` (0.67) and keep it in `rotator_cuff_back`, which shows it whole. No condition is left with no site. The posterior cruciate (0.91 in `knee_joint`), the medial meniscus (0.84 in `knee_joint_side`) and the urethra (in `male_reproductive` and its side view) are each shown whole by another figure.

Then a neuron came, as a cell and no figure of the body (notebooks/assets.md, "a neuron and its synapse"). It is the first answer to "how nerves carry signals", so the measure is 122 found, 21 with another first, 11 without a part and 7 not drawn.

**Twenty structures are offered by no figure now** (eighteen since the tailbone and the pubococcygeus were drawn, below), where before each was offered only as a sliver: the tailbone as a part of its own (`female_reproductive`, 0.67), the pubococcygeus, the two commissures of the brain, the ciliary ganglion, the perineal muscles, the transversus thoracis, six small muscles of the back and neck, three of the foot, and four small vessels. Each wants a figure from the side it can be seen, and that is the list to draw next from what we have.

**The forearm's labels.** `forearm_muscles` offers 38 parts now, not 47, and all 38 fit with no fault, 2 wide at a text size of 0.26, by the everyday half of each name. `forearm_muscles_back` offers 44, not 49, and they don't: at best, at 0.22, two leaders still cross. It is named by its muscles and three long bones, as before.

## 2026-12-18: where the missing structures could come from (#240)

Read from the sources' own pages on 2026-12-18; nothing was downloaded, so what a file holds is what its page says, and the first step with any of them is to open it. A source may be used if its license allows a story to be shared and sold and asks only for credit: CC BY, CC0 or the public domain. ShareAlike, NonCommercial and NoDerivatives are not (PLAN.md). Sizes are as the page gives them, "not given" where it doesn't.

| structure                                  | source                                                                                                                                                                                       | license, and whether we may use it                                                                                                                                     | file and size                                                  | what it would give                                                                                                                                                                                                                                 |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| the tonsils                                | [Human Reference Atlas, palatine tonsils](https://3d.nih.gov/entries/3DPX-021012) (3DPX-021011 and 021012, male; 020981 and 020982, female)                                                  | CC BY 4.0: yes                                                                                                                                                         | `3d-vh-m-palatine-tonsil-l.glb` and `-r.glb`, 0.45 and 0.22 MB | two meshes of the Visible Human, whose other organs we have. The pharynx and tongue round them are BodyParts3D's, so they need fitting to it                                                                                                       |
| the lymph nodes                            | [Human Reference Atlas, lymph node](https://3d.nih.gov/entries/3DPX-020975)                                                                                                                  | CC BY 4.0: yes                                                                                                                                                         | `3d-nih-m-lymph-node.glb`, not given                           | one node, out of place: what a node is, not where they are. Its inside isn't listed                                                                                                                                                                |
|                                            | [LyNoS](https://github.com/raidionics/lynos), 15 chest CTs                                                                                                                                   | MIT for the code, none seen for the data: not until its Zenodo record is read                                                                                          | one zip, not given                                             | enlarged nodes of patients, in the chest only. For where nodes are, nothing open was found: laying groups along the vessels they follow, by texts, is the likelier way                                                                             |
| the thyroid                                | [Thyroid meshes of TotalSegmentator's CTs](https://zenodo.org/records/15100852)                                                                                                              | CC BY 4.0: yes                                                                                                                                                         | `upload.zip`, 468.7 MB                                         | thyroids as meshes, with each one's size and symmetry to choose by. To fit to our trachea                                                                                                                                                          |
| the parotid                                | [SAROS](https://www.cancerimagingarchive.net/analysis-result/saros/), labels on 882 patients' CTs                                                                                            | labels CC BY 4.0: yes. The CTs under them vary, some NonCommercial, and aren't needed                                                                                  | labels 87 MB                                                   | the parotid, submandibular and thyroid as label volumes, to mesh. Only some slices are labeled, so it may be too coarse. The smallest file found for the thyroid as for the parotid                                                                |
|                                            | [PDDCA](https://www.imagenglab.com/newsite/pddca/), 48 head CTs                                                                                                                              | "public domain" by its own name, and CC BY 3.0 by a [copy's page](https://huggingface.co/datasets/YongchengYAO/PDDCA-Lite): yes, once its description file confirms it | three zips, not given; the copy 1.87 GB                        | both parotids and submandibulars, every slice, with the jaw to fit them by. The best of the two                                                                                                                                                    |
| the sinuses                                | [NasalSeg](https://zenodo.org/records/13893419), 130 CTs                                                                                                                                     | CC BY 4.0: yes                                                                                                                                                         | `NasalSeg.zip`, 224.0 MB                                       | the nasal cavities, the nasopharynx and both maxillary sinuses, to mesh and cut. Not the frontal, ethmoid or sphenoid                                                                                                                              |
|                                            | [TotalSegmentator's](https://github.com/wasserth/TotalSegmentator) `craniofacial_structures` model                                                                                           | Apache 2.0: yes, with a CT we may use                                                                                                                                  | a model to run, no file of sinuses                             | the frontal and maxillary sinuses. The ethmoid and sphenoid are in nothing open found                                                                                                                                                              |
| the ear, inner and middle, and the eardrum | [OpenEar](https://zenodo.org/records/1473724), 8 temporal bones                                                                                                                              | CC BY 4.0: yes                                                                                                                                                         | `ZETA.zip`, 3.9 GB, the smallest of eight                      | the two scalae of the cochlea, the three ossicles, the eardrum, the canal, the facial nerve and the bone, as PLY meshes of one ear. It answers both questions. The semicircular canals aren't in its list                                          |
|                                            | [The Human Bony Labyrinth](https://zenodo.org/records/3355272)                                                                                                                               | CC BY 4.0: yes                                                                                                                                                         | `F07.zip`, 20.9 MB                                             | the inner ear as surface models with landmarks: the cochlea, the vestibule and the semicircular canals, without the bones or the eardrum. The ear was drawn since from measurements ("how we hear")                                                |
|                                            | [OpenStax, the structures of the ear](https://commons.wikimedia.org/wiki/File:1404_The_Structures_of_the_Ear.jpg)                                                                            | CC BY 4.0: yes                                                                                                                                                         | JPEG, 1721 by 1063, 652 KB                                     | a picture to check ours against, not one to take apart                                                                                                                                                                                             |
| the pleura                                 | drawn since as the lining round the lungs (below); apart from the lung, as in a collapse, it needs [PleThora](https://www.cancerimagingarchive.net/analysis-result/plethora/), 402 chest CTs | CC BY 3.0: yes                                                                                                                                                         | chest cavities 25.7 MB, effusions 1.6 MB                       | each chest cavity's whole inside and the fluid in some, as label volumes: the parietal pleura, the lung's surface being the visceral. From patients with lung cancer                                                                               |
| the meninges                               | [OpenStax, the layers](https://commons.wikimedia.org/wiki/File:1316_Meningeal_LayersN.jpg)                                                                                                   | CC BY 4.0: yes                                                                                                                                                         | JPEG, 949 by 515, 265 KB                                       | a picture to check against. No open mesh of the dura, arachnoid and pia was found                                                                                                                                                                  |
|                                            | [SCI head model](https://sci.utah.edu/sci-head-model/)                                                                                                                                       | "free and open to the public", no license named: not until the institute names one                                                                                     | eight-layer NRRD, not given                                    | one head's layers; whether the dura is one isn't said                                                                                                                                                                                              |
| the sac round the cord (the dural sac)     | none looked for yet; the meninges above are the same layers                                                                                                                                  |                                                                                                                                                                        |                                                                | the spaces inside and outside it, so that an epidural could be told from a spinal tap ("what is commonly done", below)                                                                                                                             |
| the skin's layers                          | Human Reference Atlas, [tissue drawings](https://humanatlas.io/2d-ftu-illustrations) `skin-epidermal-ridge`, `skin-dermal-papilla`, `skin-hair-follicle`                                     | CC BY 4.0: yes                                                                                                                                                         | an SVG each, not given (the five we have are 0.5 to 4.5 MB)    | the epidermis's cells by kind, the dermis's top, and a hair with its gland and muscle, each keyed, through the importer the nephron came by. Not one block from the surface to the fat                                                             |
|                                            | [OpenStax, the structure of the skin](https://commons.wikimedia.org/wiki/File:501_Structure_of_the_skin.jpg)                                                                                 | CC BY 3.0: yes                                                                                                                                                         | JPEG, 1200 by 941, 652 KB                                      | that block, as a picture to check against                                                                                                                                                                                                          |
| the pancreas's islets                      | Human Reference Atlas, tissue drawing `pancreas-endocrine-pancreas`                                                                                                                          | CC BY 4.0: yes                                                                                                                                                         | `2d-ftu-pancreas-endocrine-pancreas.svg`, 2.1 MB               | one islet, its A, B, D and PP cells and capillaries keyed. The same importer: the least work of all                                                                                                                                                |
| a tooth's inside                           | [SciDraw, a human molar](https://zenodo.org/records/3926424)                                                                                                                                 | CC BY 4.0: yes                                                                                                                                                         | SVG, 26.6 kB                                                   | a molar cut open, as a drawing to key part by part, if its layers are separate shapes                                                                                                                                                              |
|                                            | ToothFairy3, a grand-challenge.org set                                                                                                                                                       | CC BY-NC-SA: no                                                                                                                                                        | behind a sign-up                                               | each tooth's pulp in a jaw                                                                                                                                                                                                                         |
| the wisdom teeth                           | Human Reference Atlas, [the mouth](https://3d.nih.gov/entries/3DPX-022826) (female; a male one too)                                                                                          | CC BY 4.0: yes                                                                                                                                                         | `3d-vh-m-mouth.glb`, 53.5 MB                                   | the teeth, gums, tongue, palates, cheeks' lining, the mouth's floor and the big salivary glands' ducts, by its page. It doesn't say whether the third molars are there, nor the glands or tonsils: the first thing to look for. The smallest found |
|                                            | [STS-Tooth](https://zenodo.org/records/10597292), jaw scans                                                                                                                                  | CC BY 4.0: yes                                                                                                                                                         | 15 parts, 31.8 GB, needed whole                                | labels of 32 permanent teeth by a copy's page; the record doesn't say the third molars are among them                                                                                                                                              |
|                                            | [Open-Full-Jaw](https://github.com/diku-dk/Open-Full-Jaw), 17 patients                                                                                                                       | CC BY-NC-SA 4.0: no                                                                                                                                                    | not given                                                      | meshes of jaws, three patients' with a wisdom tooth impacted or half out                                                                                                                                                                           |
|                                            | TotalSegmentator's `teeth` model                                                                                                                                                             | Apache 2.0: yes, with a scan we may use                                                                                                                                | a model to run                                                 | each tooth by its number                                                                                                                                                                                                                           |
| the rectus abdominis                       | laid since ("the ten questions that lacked a part", below)                                                                                                                                   |                                                                                                                                                                        |                                                                | what a source would add is one body's own: TotalSegmentator's `abdominal_muscles` model has it between the levels of the fourth thoracic and the fourth lumbar vertebra (its CTs [3.2 GB](https://zenodo.org/records/10047263) at the least)       |
| the anal canal                             | parted from the rectum's mesh since (below)                                                                                                                                                  |                                                                                                                                                                        |                                                                | what a source would add is its lining and veins, which hemorrhoids are. [Wu and others, 2015](https://pmc.ncbi.nlm.nih.gov/articles/PMC4549266/) (CC BY) has the sphincters in 47 pieces, not those                                                |
| the shoulder's capsule                     | made since from our own bones, a sleeve between two edges (below)                                                                                                                            |                                                                                                                                                                        |                                                                | papers measure it on MRI and share no model                                                                                                                                                                                                        |
| a neuron                                   | [SciDraw, a pyramidal neuron](https://zenodo.org/records/3925905), and [another](https://zenodo.org/records/3926143)                                                                         | CC BY 4.0: yes                                                                                                                                                         | SVG, 28.9 kB the first                                         | an outline of a cell, its dendrites and axon. No synapse, and no myelin                                                                                                                                                                            |
|                                            | [NIH BioArt, healthy neuron](https://bioart.niaid.nih.gov/bioart/197)                                                                                                                        | public domain: yes                                                                                                                                                     | none listed when read                                          | the same, in NIH's style                                                                                                                                                                                                                           |

**Not allowed, for several of these at once.** [Z-Anatomy](https://github.com/Z-Anatomy/Models-of-human-anatomy) has most of them in one body, and is CC BY-SA 4.0 with parts under NonCommercial terms, its inner ear among them. [HaN-Seg's](https://zenodo.org/records/7442914) head and neck organs are CC BY-NC-ND. OpenStax is the safest place to check a drawing, and isn't itself a source: its pictures are flat and in their own style.

**In what order.** The islet and the skin's drawings come by the importer we have. The tonsils, the thyroid and one ear are meshes to fit. The parotid and the maxillary sinuses are label volumes, which need a step we don't have, from a volume to a mesh. The rest need a model run on a scan, a drawing of our own, or a source that wasn't found: the meninges and the nodes in their places.

## 2026-12-18: every figure is what its generator draws (#240)

Drawn again, each from its spec on disk, 22 of the 213 figures came out different: `skeleton`, `muscles`, `hip_muscles`, `prostate_inside`, `knee_cruciates`, `thigh_muscles` and 16 more. No change to the generator had been missed. Drawn by the systems' modules all 213 come out to the byte. The two routes disagreed.

**Why.** A generator names every structure that might show, draws, and leaves out of the spec those that show nowhere, "since it hid nothing, so the drawing is the same without it". That was wrong in two ways, and in both the picture was drawn with a part the spec no longer named:

- **It held the frame open,** in three. `prostate_inside` was framed on the seminal vesicles and the ducts, which its cut takes away, so the prostate stood in an empty frame twice its width. `knee_cruciates` and `hip_muscles` had a strip too much at an edge.
- **It took specks from its neighbors,** in 19. A part that shows only as a few pixels is too small to be traced, but those pixels were still its own, so they were left blank: a gap in the inferior mesenteric artery, slits along the spine and round the nose. At most 0.1% of the picture.

**What changed.** A figure is now drawn again without the parts that showed nowhere, until every part named shows. So the spec on disk draws the figure, by either route. The new drawing is the better one in all 22: the frame fits, and the gaps are closed. Each was looked at before and after. They are new versions, with every key they had, and the ones they replace are kept. The occipital bone in `skeleton` and the T3 in `shoulder_muscles_back` pass the least visible area by it and are offered again.

**How a figure behind its generator is told.** CI can't draw one: the sources are 1.2 GB and not in the repository. It can tell that nothing a drawing comes from has changed since it was drawn. `anatomy/drawn.json` holds a digest of the generators' code, taken when every figure was last drawn with it, and one of each figure's spec and drawing. `drawn.test.ts` takes them again, and fails with the command that puts it right:

```sh
pnpm --filter @vizmode/scene redraw   # every figure, under 5 minutes; needs the sources
```

It draws all of them and names those that changed. The code's digest is of its tokens, in every module the three commands import from `scripts/`, so a comment, a type or a line's length needs no redraw, and any other edit does, if only to show that it changes nothing. It can't see a change to the sources, whose releases are fixed, or in what Node computes. The test also holds every offered figure to have each part its spec names, which would have caught this. Two specs kept by hand, `heart_inside` and `lungs`, named four parts that never showed; they no longer do, and draw the same to the byte.

## 2026-12-18: the pelvic floor, the tailbone, and the questions another figure answered first (#240)

### Two things drawn to be seen

**The pelvic floor** was the right half from below, where the pubococcygeus is an edge between its neighbors. A floor is seen whole, so it is drawn on both sides now, twice:

- `pelvic_floor_muscles_top`, from above, the bones cut across over it: the sling from the pubic bones to the tailbone, the gap in its middle and the rectum through the gap. The pubococcygeus shows at 313 times the least area, the iliococcygeus 100, the coccygeus 40, the puborectalis 10.
- `pelvic_floor_muscles`, from below, with the anal sphincter: the puborectalis at 135 and the iliococcygeus at 124. The pubococcygeus is offered there again at 1.2 times the least, both sides counted, so it is barely seen. The view from above is the one to point at it in.

The model's left muscles are its right's mirrored, which both figures say in `lacks`. The other muscle figures stay the right's alone. BodyParts3D's sacrum ends in the tailbone's shape and has no separate coccyx, so these two name it "Sacrum, ending in the tailbone".

**The tailbone** is the Human Reference Atlas's, whose female pelvis has a coccyx of its own: `tailbone`, the sacrum and coccyx from behind, and `tailbone_side`, the pelvis from the right with the near hip bone taken away, the tailbone curving forward above the sit bones. The joint between them is the surface within 4 mm of both, as the other joints are. "What the tailbone is" and "why my tailbone hurts" find the first. "Coccydynia" is a condition now (MONDO:0022792, "pain in and around the coccyx").

### "The names of the muscles"

`muscles` scores 34.5, and `muscles_side` and `muscles_back` both 33.4. The front leads because a plain request is for the front, and because a figure named for its view answers a name that says no view a little less. The side and back tie on every count, so their order says nothing. All three come in one answer. The list a student wants is the front and the back together, and the guide says so now. No one figure has every muscle, so it was the question's expectation that was wrong: it asked for the gluteus maximus in the first figure. It expects the pair now, `muscles` and `muscles_back` in the one answer with a figure of the two first, and between them the pectoralis major, seen only from the front, and the gluteus maximus, only from behind. It is the one question of the 161 marked `together`.

### The 20 others

| question                                  | first, before         | judgment                                                                                                                      | now                                                            |
| ----------------------------------------- | --------------------- | ----------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| why the ACL tears                         | `tear_system`         | ranking wrong: the eye's tears                                                                                                | first, by rule 1                                               |
| what arthritis in the thumb is            | `forearm_side`        | ranking wrong: the radius is a "forearm bone, thumb side"                                                                     | first, by rule 2                                               |
| what a hole in the heart is               | `heart`               | ranking wrong: the condition was not in the table                                                                             | first: MONDO:0002078, "holes in the heart", at the two septa   |
| what atrial fibrillation is               | `heart_chambers`      | serves in part: where, and not what misfires. Its term calls it a "heart conduction disease" and the table had only the atria | first: filed at the two nodes as well                          |
| how the brain makes memories              | `brain_inside`        | ranking wrong: no entry said "memories"                                                                                       | first: "Hippocampus (forms new memories)"                      |
| where cerebrospinal fluid flows           | `eye_front_inside`    | ranking wrong: the ventricles' titles never named the fluid                                                                   | first: they do                                                 |
| how the kidneys filter blood              | `kidneys`             | serves in part: no filter in it. The corpuscle's title said neither "kidney" nor "filters"                                    | first: it does, and the nephron's says "kidney"                |
| how we breathe                            | `bronchial_tree`      | serves in part: the airways, no diaphragm                                                                                     | as it was                                                      |
| what sleep apnea is                       | `throat_side`         | serves in part: the tongue and throat, not the airway they close                                                              | as it was, 0.8 behind                                          |
| what a detached retina is                 | `retina`              | serves in part: the retina as a doctor sees it, not its layer lifting                                                         | as it was                                                      |
| what cirrhosis of the liver is            | `liver_segments_back` | serves in part: the liver, divided as a surgeon does                                                                          | as it was: eight parts at the site count for more than the one |
| what knee osteoarthritis is               | `knee_menisci`        | serves in part: the shin's cartilage and the menisci, not the gap narrowing                                                   | as it was                                                      |
| what a bunion is                          | `foot_inner`          | serves in part: the joint, where the toe's turn doesn't show                                                                  | as it was, 0.2 behind                                          |
| what a vasectomy is                       | `prostate`            | serves in part: both vasa, not where they are cut                                                                             | as it was, 0.2 behind                                          |
| what an aortic aneurysm is                | `heart_back`          | serves in part: the aorta in the chest, where fewer form than in the belly                                                    | as it was                                                      |
| what spinal stenosis is                   | `atlas_axis`          | ranking wrong: the canal at the top of the neck, not where it narrows                                                         | as it was: no rule found                                       |
| the difference between arteries and veins | `pulmonary_vessels`   | ranking wrong, and a figure missing: it is the one place veins carry the red blood. The body's two are in two figures         | as it was                                                      |
| what trigger finger is                    | `carpal_tunnel`       | a figure is missing: the fingers' tendons and their sheaths                                                                   | as it was                                                      |
| how fingers bend                          | `carpal_tunnel`       | the same figure is missing                                                                                                    | as it was                                                      |
| what whiplash is                          | nothing found         | ranking wrong: `cervical_spine_side` serves it. No term of the four ontologies is named whiplash, so the table can't have it  | as it was                                                      |

**Two rules of search changed,** each over any query:

1. _A word in capitals among words that aren't is a name._ A figure that has it nowhere, nor in a condition at its site, is of something else, and what else it matches counts half. Typed all in small letters, "acl tear" still finds the tear system first.
2. _The side a part lies on is not the part._ "Thumb side", "little-finger side" and "the baby's side" are no longer words of the part's name for search.

**Tried and left.** That a figure named for something other than the condition's site loses what it gains by being about it: two better, six worse. That a title naming the site puts a figure first: it mends the aortic aneurysm and puts scoliosis, atrial fibrillation and a collapsed lung wrong.

### The measure again

| first answer                                        | before | after | held out, before | after |
| --------------------------------------------------- | -----: | ----: | ---------------: | ----: |
| found: the figure, with every part                  |    122 |   131 |               29 |    29 |
| found, but another figure came first                |     21 |    13 |               13 |    13 |
| drawn, but without a part the explanation points at |     11 |    10 |                2 |     2 |
| not drawn                                           |      7 |     7 |                1 |     1 |

Both columns have the neuron. Seven of the nine gained are above, one is the pelvic floor, and one is the muscles' names, where what the question expects changed and not the answer. The held-out questions don't move, so the gain is in what these questions asked, not in the search at large: five of the seven are a title, a name or a condition that was missing. On the animals' questions "how a seahorse dad has babies" comes first by rule 2, 147 of 216, and one more of their 45 held out, 30.

## 2026-12-18: two figures that were missing, and what an everyday name is filed under (#240)

### A finger from the side

`finger_tendons` is the right middle finger from the thumb's side, chosen because its bones lie nearest a plane seen square on. It answers "what trigger finger is" and "how fingers bend", which found the carpal tunnel.

**The tendons are the source's.** BodyParts3D has each flexor as one mesh from the forearm to all four fingers, and below the palm it parts into four strands that don't touch. A spec can now name one, `strand`: of what a mesh parts into below a height, the piece nearest a point. The profundus reaches the end bone, the superficialis splits round it and stops on the middle bone, and the extensor stops a third of the way along the middle bone's back.

**What is laid is six bands:** the five ring pulleys and the extensor's last slip. A pulley is a hoop between two sides of a bone round what it holds, so its shape is its course, and it may be laid. Each is measured and not placed: the section of the two tendons is taken at five places along the pulley's width, and the hoop goes round all of them, square to the tendons and not to the bone, since the tendons lean off the bone between two pulleys. Where each lies is from three texts (TeachMeAnatomy, Wheeless, Orthobullets): the first, third and fifth at the joints, holding to the plate on the palm side, the second on the first bone's near half and the fourth on the middle of the middle bone. The texts read give lengths for two: the first about 10 mm, and the second 16 to 20 (laid 16). The other three are drawn to fit their places, 4, 7 and 4 mm, and are no measurement.

Not drawn, and said so: the crossed pulleys, the sheath, the joints' plates, the small muscles of the hand with the side bands they send to the extensor.

### Arteries with veins

`arteries_veins` is the whole body from the front: the heart, 11 arteries in red, 12 veins in blue and the lungs' artery, over the body's outline, each vessel of both sides one part. It answers "the difference between arteries and veins", which found the lungs' vessels, the one place the colors trade.

- **Only the vessels a reader sees at that size.** Each is the source's own stretch of the vessel named, without the branches its concept holds: with them the subclavian artery was 145 meshes and covered the arm's arteries. The hand's, the brain's, the gut's and the skin's vessels are left to `arteries` and `veins`. Every part kept passes the least visible area, or the figure would not have been written.
- **The pulmonary artery is in it, blue,** and its name says so. Left out, the aorta stood on the heart with a jagged foot where the pulmonary trunk crosses it, and the one exception to red and blue was missing from the figure that is asked about it.
- **The carotid is mostly behind the jugular vein,** as it is in a body from the front, so it shows only above the jaw. `lacks` says it, and names `neck_arteries`.
- **Five small branches are left out by their files,** three beside the left external iliac vein and a loop round each knee, which the source names as the vein they join.

A part that is a pair has meshes far apart, one on each side, and the check for stray meshes called 10 of them strays. It now lets a set pass that is the largest set's mirror image within 10 mm. A misplaced mesh mirrors nothing, and is still found.

### An everyday name

No term of the four ontologies is named whiplash. The NCI Thesaurus has "Neck Sprain" (NCIT:C34839), "stretching or tearing of ligaments in the neck", and MedlinePlus says "Whiplash, a soft tissue injury to the neck, is also called neck sprain or strain". So the rule is widened by one step: **an everyday name is filed under the term it is another name for, with the page of a public health library that says so** (`also` in `scripts/conditions.ts`). The same rule takes "slipped disk" and "ruptured disk", which MedlinePlus lists under a herniated disk. "Shin splints" and "runner's knee" weren't looked up.

Its site is what the ligaments hold together, the neck's vertebrae and the disks between them, since no source here draws the ligaments. "What whiplash is" finds `cervical_spine` first, and its side view next.

### Spinal stenosis

Its term says the narrowing comes of "disc degeneration, or thickened ligaments" and is "located in" the spinal cord. The table had only the vertebrae and the canal. It has the disks and the cord as well now, as the definition does. `atlas_axis`, the top of the neck, gives way to `cervical_spine`, then the lower back's spine and the cord, which is where it happens.

That isn't what was asked for, and it counts as a miss still. What narrows is the canal, seen from above in `lumbar_vertebra` and `cervical_vertebra`, and it is no part of either: the condition's first site, the vertebral canal, is a space no figure names. A canal drawn as a part of those two, as the eye's chambers are parts, is what would put them first. No rule of ranking should stand in for it.

### The measure again

| first answer                                        | before | after | held out, before | after |
| --------------------------------------------------- | -----: | ----: | ---------------: | ----: |
| found: the figure, with every part                  |    131 |   135 |               29 |    29 |
| found, but another figure came first                |     13 |     9 |               13 |    13 |
| drawn, but without a part the explanation points at |     10 |    10 |                2 |     2 |
| not drawn                                           |      7 |     7 |                1 |     1 |

The four gained are the two on fingers, the arteries and veins, and whiplash. The nine left are judged in the table above: eight whose first answer serves in part, and spinal stenosis, which wants the canal as a part.

A first wording put two questions wrong, and is worth knowing. `arteries_veins` had said where each vessel runs, "of the lower leg", "along the arm's outer side", and came before the leg's own veins for "a blood clot in the leg" and the arm's for "where to draw blood from the arm". A whole body's figure says a region in so many names that it seems to be about each. Its vessels have their plain names now.

## 2026-12-18: the canal, a space with bone round it (#240)

Spinal stenosis is the spinal canal narrowing, and no figure had the canal: it is the hole in a vertebra, so no source has a mesh of it. It is a part now, `spinal_canal`, of `lumbar_vertebra`, `cervical_vertebra` and `thoracic_vertebra`, which are one definition, and of `disk_nerves`, where the roots run down in it.

**A space's shape is what bounds it.** A spec names the part that closes round it (`ringed`), and the drawing finds it: of the gaps that part leaves which are closed on every side, the widest. So its edge is the bone's own, with nothing placed by hand, and the neck's canal is told from the two small holes beside it for the arteries. It is the canal as seen straight down it, which is a little narrower than it measures square to a leaning vertebra. What else a figure draws there, a disk's back edge or a root, lies over it.

**It says it is a space.** Its name is "Spinal canal (a space, where the cord and nerves run)". Its system is `space`, drawn as a tint the page shows through in either theme, as nothing is there, and in full when highlighted. The three vertebrae say in `lacks` what runs in it and isn't drawn.

**Spinal stenosis is filed at the canal, and only there.** The term's definition says no more than that the narrowing is at the spinal cord. The vertebrae, the disks and the cord had stood in for the canal while nothing drew it, and they brought whole spines first. FMA holds the neck's, the chest's and the lower back's canals as kinds of "Vertebral canal subdivision" and does not say they are parts of "Vertebral canal", so the condition names both. The question now asks for a figure with the canal as a part, and finds `cervical_vertebra`, then the other two, then `disk_nerves`.

| first answer                                        | before | after | held out, before | after |
| --------------------------------------------------- | -----: | ----: | ---------------: | ----: |
| found: the figure, with every part                  |    135 |   136 |               29 |    29 |
| found, but another figure came first                |      9 |     8 |               13 |    13 |
| drawn, but without a part the explanation points at |     10 |    10 |                2 |     2 |
| not drawn                                           |      7 |     7 |                1 |     1 |

## 2026-12-18: the ten questions that lacked a part (#240)

Ten questions found a figure that lacked a part they need. Each was asked the same thing: is the part in a mesh we have, does its shape follow from what bounds it or where it runs, or does it need a source?

| question                       | the part                                   | how it is drawn now, or what it needs                                                                              |
| ------------------------------ | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| a herniated disk and its nerve | the disk's soft center, and the herniation | in `disk_nerves`, the center of the disk's own outline; `herniated_disk`, new, pushes it out onto the root         |
| a frozen shoulder              | the joint's capsule                        | `shoulder_capsule`, new: a sleeve between two edges of our own bones                                               |
| the abs                        | the rectus abdominis                       | `abdominal_muscles`, new: laid by landmark, with the three bands across it                                         |
| hemorrhoids                    | the anal canal                             | the end of the rectum's mesh, parted where the puborectalis goes round it: `intestines` and `pelvic_floor_muscles` |
| a collapsed lung               | the pleura                                 | in `lungs_inside`, the lining round the lobes                                                                      |
| the tonsils                    | the palatine tonsils                       | a source: two meshes, 0.45 and 0.22 MB                                                                             |
| where insulin is made          | an islet                                   | a source: one drawing, 2.1 MB                                                                                      |
| the thyroid                    | the gland                                  | a source: 87 MB of coarse labels, or 468.7 MB of meshes                                                            |
| the salivary glands            | the parotid                                | a source: the same 87 MB                                                                                           |
| the wisdom teeth               | the third molars                           | a source: the mouth, 53.5 MB, if it has them                                                                       |

The sources are in the table of "where the missing structures could come from". The thyroid's and the parotid's shapes follow from nothing round them, so a laid one would be invented.

**The rule, widened.** A part may be drawn with no mesh of its own where its shape is its course, as a nerve's is, or where it is what bounds it. `scripts/bounded.ts` has four of the second kind, besides the canal's gap: the middle of a part (`inside`), a lining round some (`round`), a sleeve between two edges (`sleeve`), and one end of a mesh that holds two structures (`parted`). All but the last are `laid` in the asset, rest on two texts or more, and are credited as not modeled from a body. A parted mesh is the source's own.

**What each rests on.**

- **The soft center** is 46% of the disk's outline, the share the Atlas's nucleus has of its disk in `disk_inside`, taken from the edge in, so the ring round it is as thick on every side.
- **The herniation** goes out behind and to the side, where the ring is thinnest and nine in ten or more go, and ends on the root that crosses there, L5's at the L4-L5 disk. How far the disk bulges is a drawing choice, not a measurement. It is the one figure here of something gone wrong, and its title says so.
- **The rectus** runs from the pubic crest to the fifth to seventh ribs' cartilages beside the linea alba, broader above, on the front of the belly wall's own mesh. Its bands are at the navel, level with the disk under L3, at the breastbone's tip, and midway. The sheet over it is taken away.
- **The capsule** goes from the shoulder blade's neck, just behind the socket's rim, to the arm bone's neck, a centimeter past it on the inner side, and hangs loose below. Between, it lies on the ball, found from the bone by least squares.
- **The pleura's** two layers touch in a healthy chest, so they are one line, and it says it is drawn thicker than it is.
- **The anal canal** begins where the puborectalis loops behind the gut, so the cut is at that muscle's upper edge behind. The veins that swell aren't drawn.

**A band fastens, and doesn't merge.** The bands across the abs first came out twisted, half of each hidden. An end that lies in a run twice as wide was taken for a branch leaving it, as a root leaves the cord, and turned to follow it. That holds for fibers of one kind. A tendon's end on a muscle has none of the muscle's to follow, so the rule now asks that both be bands or neither (`course.ts`).

**Filed.** Pneumothorax and pleurisy are at the pleura, which their definitions name; "collapsed lung" is pneumothorax's everyday name by MedlinePlus. Frozen shoulder moved from the joint to its capsule: its term is "adhesive capsulitis", and the capsule is what stiffens. Its question asked for the joint's gap as a part. A capsule covers that gap, so it asks for the capsule and the two bones it joins.

| first answer                                        | before | after | held out, before | after |
| --------------------------------------------------- | -----: | ----: | ---------------: | ----: |
| found: the figure, with every part                  |    136 |   140 |               29 |    29 |
| found, but another figure came first                |      8 |     9 |               13 |    13 |
| drawn, but without a part the explanation points at |     10 |     5 |                2 |     2 |
| not drawn                                           |      7 |     7 |                1 |     1 |

The fifth, a collapsed lung, finds `lungs` first and `lungs_inside`, which has the pleura, second: by its word "lung" the whole lungs are the better match. "Pneumothorax" and "pleurisy" find `lungs_inside` alone. The five left without a part are the five that need a source.

## 2026-12-18: figures that move, and a heart that beats (#240)

A figure can move now. Its asset holds how, beside its drawing, and a prop counts it: `heartbeat`, four counts a beat, on `heart_chambers` and on a new figure, `heart_left_side`.

**A motion is a few handles and where they go.** At rest the figure draws its own parts, the same marks as before to the byte, at no count and at every count it comes round to. Between them it draws its parts in pieces, each whole, so a wall is there when a valve moves off it. Each piece follows a warp (`src/figure-motion.ts`): two handles carry and turn it, and three or more bend it by the thin-plate spline, the smoothest map that takes each handle exactly where it goes. One warp carries all the heart's muscle, so its chambers never part. The generator finds the handles on the drawing's own outlines (`scripts/motion.ts`, `scripts/heartbeat.ts`), and nothing is drawn by hand. A frame holds still: it is the resting figure's, and a test draws each motion through and finds it within.

**Nothing is drawn again for what has not moved.** The component already kept its outlines from frame to frame. A profile had seemed to say otherwise, 40 to 130 ms a frame, but nearly all of that was the check of contrast that an author's frame has and the player's does not. Without it a still figure takes under 1 ms of CPU. A moving one keeps each piece whose handles have not moved.

### The valves, proved first

The question was whether our own outlines have leaflets that can shut.

| valve                | where                               | does it swing?                                                                                                                                                                                                  |
| -------------------- | ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| mitral and tricuspid | the Atlas's, in `heart_chambers`    | Yes. Each is cut as two leaflets with a hinge and a free edge, and a curtain behind. The two leaflets together are 9 to 11% shorter than the way across their ring, so the ring narrows by as much as they need |
| mitral               | BodyParts3D's, in `heart_left_side` | Yes, its cords with it: they run to the papillary muscles at every count                                                                                                                                        |
| aortic               | BodyParts3D's, in `heart_left_side` | Yes. The cut crosses two of its three cusps, modeled shut, as two pockets that meet. Each folds back against the wall behind it                                                                                 |
| aortic and pulmonary | the Atlas's                         | No. Its cusps are modeled short of meeting, by about 5 mm, and shutting them would take half as much leaflet again                                                                                              |
| all four             | `heart_valves`, from above          | No. They are drawn shut, all four at once, which is no moment of filling, so it has no `heartbeat`                                                                                                              |

So no figure shows all four valves move. `heart_chambers` shows both sides at once, and its cut passes the arteries' valves by; `heart_left_side` shows the two valves of one side take turns. It leaves out the aortic valve's third cusp, which lies behind the cut: drawn face on, it filled the open valve and read as a plug. It says so in `lacks`.

### The four counts

0, the ventricles filling, as the figure was always drawn; 1, the atria have squeezed; 2, every valve shut, the ventricles tightening; 3, the ventricles have squeezed, the arteries' valves open; 4, as at 0. The valves into the ventricles are shut by 1.8, and the aortic valve begins to open after 2. It is shut again by 3.4, and only then do the others open. `figure-motion.test.ts` measures this on the outlines drawn, not on what the generator asked for: each chamber's room, and the gap between each valve's leaflets.

| what                                                          | how much                                                                                                            | from                                                                                                                                                                                                                                                                           |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| the order of events                                           | above                                                                                                               | read: OpenStax, Anatomy and Physiology 2e, 19.3                                                                                                                                                                                                                                |
| the squeeze of the atria adds                                 | 20 to 30% of the filling; drawn as a cavity 7.5% wider, which 20 to 30% of a 70 mL beat on 110 mL is, at one length | read: the same. The width is worked out                                                                                                                                                                                                                                        |
| the left ventricle's cavity narrows                           | 33%: 48.3 to 32.4 mm, in 159 healthy adults                                                                         | read: Nemes and others, Quant Imaging Med Surg 2024, 10.21037/qims-24-630                                                                                                                                                                                                      |
| the rings narrow                                              | 32% for the mitral, 21% for the tricuspid; in `heart_left_side` 38%, which its leaflets need to meet                | read: the same                                                                                                                                                                                                                                                                 |
| they narrow as the valves shut, before the squeeze            |                                                                                                                     | read, for the mitral: Kwan and others, J Korean Med Sci 2009, 24(2), "generally accepted" that it narrows before systole. In their 13 healthy people its area then grows 19% by the end of it, which is not drawn. Judged for the tricuspid                                    |
| the shut leaflets meet near the ring, and hold there          | 3.4 to 4.5 mm below it                                                                                              | read: 7 ± 2 mm at most in healthy men and 6 ± 2 in women, for the tricuspid, in 254 adults (Front Cardiovasc Med 2022, 10.3389/fcvm.2022.1011931). That it holds through the squeeze was seen only in a search's excerpt (Am J Physiol Heart 2018, PMC6459314), for the mitral |
| what the narrower ring leaves spare of them lies face to face | 3.6 and 5.2 mm of them                                                                                              | the length is what our leaflets have left over. Read: 8 ± 2 mm in men and 7 ± 2 in women, the same 254 adults                                                                                                                                                                  |
| the ventricles round as their valves shut                     | by 13.5% on the left, 1.5% on the right                                                                             | worked out: what the narrower rings take, the walls give back, since no blood can leave                                                                                                                                                                                        |
| the mitral ring goes down                                     | 14 mm                                                                                                               | not opened: 14.3 mm in J Cardiovasc Magn Reson 2014, 16(S1):P22, as a search quoted it                                                                                                                                                                                         |
| the tricuspid ring goes down, at the free wall                | 22 mm                                                                                                               | not opened: 22.1 mm, the same                                                                                                                                                                                                                                                  |
| the heart's tip holds still                                   |                                                                                                                     | read: Eur Heart J Cardiovasc Imaging 2023, 10.1093/ehjci/jead187, "relatively stationary"                                                                                                                                                                                      |
| how much each wall thickens                                   | by what keeps its muscle's volume as it shortens and its ring closes                                                | worked out, not measured                                                                                                                                                                                                                                                       |
| the right ventricle narrows                                   | 30%                                                                                                                 | judged                                                                                                                                                                                                                                                                         |
| the atria narrow                                              | 20%                                                                                                                 | judged                                                                                                                                                                                                                                                                         |
| the tip's end narrows less, and keeps its round               |                                                                                                                     | judged                                                                                                                                                                                                                                                                         |

The counts are steps to tell it by, and not equally long: ventricles squeeze for about 270 ms and rest for about 430 at 75 beats a minute (OpenStax). The guide says so.

### A shut valve has to look shut

The first drawing had the leaflets' edges meet and stay met, and the valve still looked open at 3. The ring went on narrowing after they had met, and leaflets that keep their length had nowhere to go but down: they met 6.6 mm below the ring at 2 and 14 mm at 3, with blue showing between them and the curtain. The test measured only the gap between the edges. In life what is spare goes into overlap, so now it does: the leaflets meet, turn down together, and press face to face. The curtain's free edge is held behind them all along. Two more measures are tested at eleven counts from 2 to 3.3, on the outlines drawn: how far below the ring the leaflets first touch, no deeper than at 2 by more than a third of a millimeter, and what shows between them and the curtain, under half a millimeter. The first drawing fails both.

### The figure, and what it needed

`heart_left_side` is cut through the middles of the mitral valve and of one aortic cusp, and the heart's tip: an ultrasound's long-axis view. BodyParts3D's meshes overlap where the atrium and the ventricle lie on the aorta, and showed through inside it. A cut vessel can now say what it holds (`holds`), and within it nothing else is drawn.

### Found by what it does

An act's words find a figure that does it, as a species': "beat", "beats", "pump", "pumping", "systole". They are read from its motion when the index is built, and the asset has none of them. Three questions were written before it was drawn. "How the heart beats" and "the cardiac cycle" find `heart_chambers`. "How the heart pumps blood to the body" finds `arteries_veins`, the body's vessels with the heart, which is a fair answer and not the one that moves.

| first answer                                        | before | after | held out, before | after |
| --------------------------------------------------- | -----: | ----: | ---------------: | ----: |
| found: the figure, with every part                  |    140 |   142 |               29 |    29 |
| found, but another figure came first                |      9 |    10 |               13 |    13 |
| drawn, but without a part the explanation points at |      5 |     5 |                2 |     2 |
| not drawn                                           |      7 |     7 |                1 |     1 |

## 2026-12-18: a chest that breathes (#240)

`chest_inside` is the chest cut from side to side, before the windpipe: the ribs and the muscles between them cut across, the diaphragm in section with its two domes, the heart, the airways, and the lungs. `breath` counts two to a breath: 0, breathed out, as it is drawn; 1, the deepest breath in; 2, out again.

**The lungs are what bounds them.** BodyParts3D has no lung, and the Atlas's are another body's, so its ribs and this diaphragm would not fit them. A lung has no shape of its own: it lies on the ribs, the diaphragm and the heart, with two thin linings between, so each is laid in the plane of the cut from those three (`courses-chest.ts`). At rest it stops where the diaphragm comes within 14 mm of the ribs, as a lung stops short of the recess there. That width is judged. The lobes, and the bronchi in them, are in `lacks`.

**Nothing says where a lung goes but the ribs and the diaphragm.** In the body the lungs are drawn open by the chest, and the motion (`breath.ts`) is made the same way: the ribs turn, the diaphragm goes down, and each lung's edge is found on them again. It grows from 109 to 219 cm² on the right and from 140 to 255 on the left, in this cut. `figure-motion.test.ts` measures that both grow at every step, that they stay within the ribs and on the diaphragm, and that the two happen at once, on both sides.

| what                                                                                                     | how much                                            | from                                                                              |
| -------------------------------------------------------------------------------------------------------- | --------------------------------------------------- | --------------------------------------------------------------------------------- |
| the order: ribs up and out and diaphragm down together, the lungs following; breathing out is letting go | above                                               | read: OpenStax, Anatomy and Physiology 2e, 22.3                                   |
| the diaphragm goes down, deep breath                                                                     | 54 mm                                               | read: 5.54 cm right, 5.30 left, in 757 healthy adults, PMC9220962                 |
| and in a quiet one                                                                                       | 23 mm, at a count of about 0.45                     | read: the same                                                                    |
| a rib turns, about the line from side to side and the one from front to back                             | 11° and 13° at the third, 7° and 10° at the seventh | abstract only: Wilson and others, J Appl Physiol 1987, two men, from rest to full |
| the other ribs                                                                                           | by the same step; the first two as the third        | judged                                                                            |
| the heart, and the middle of the diaphragm it lies on                                                    | 0.65 of the domes' way                              | read in a later paper: Wang's 0.6 to 0.7, as PMC2494710 gives it                  |
| the windpipe stretches as far as the heart goes down                                                     |                                                     | judged                                                                            |
| where the lung's top goes                                                                                | with the first rib                                  | judged                                                                            |

At 0.45 the ribs turn by the same share as the diaphragm. In a quiet breath they move less than that, about 3 to 5 mm upward (De Groote 1997, as a summary gives it, not opened), so a quiet breath drawn so has its ribs overdone. The guide says only how far the diaphragm goes.

**Search.** "Breathe" was read as the name of a system, so every figure of it answered alike. A figure that does it now answers a little better. And "how the diaphragm moves" asks to see it move, where "moves" had been a word that says nothing: a figure of the body that moves gains on one that can't, as much as a place's word is worth. Two questions that had been answered by a still figure now ask for this one, and find it. A third, "why your chest rises when you breathe in", was written before the drawing, and finds it too. One is lost: "where a breathing tube goes" ties five figures of the airways, and the text's rank now puts this one first, which has the windpipe and not the epiglottis. No figure is missing a part or a name that would mend it: the library knows conditions by where they happen, and no procedures at all, so "intubation" and "tracheostomy" find nothing. Filing that one would be tuning for one question. Filing the common ones, each from its term in an ontology as the conditions are, would be a step of its own. The figure was called "breathing" at first, and won that outright by its name. It is named for what it shows.

| first answer                                        | before | after | held out, before | after |
| --------------------------------------------------- | -----: | ----: | ---------------: | ----: |
| found: the figure, with every part                  |    142 |   143 |               29 |    29 |
| found, but another figure came first                |     10 |    10 |               13 |    13 |
| drawn, but without a part the explanation points at |      5 |     5 |                2 |     2 |
| not drawn                                           |      7 |     7 |                1 |     1 |

## 2026-12-18: a swallow (#240)

`swallow` sends a mouthful down the gullet, on `digestive_system` and on a new figure, `esophagus`, closer, with the diaphragm it passes through and the stomach. 0 is at rest, 1 the food in at the top, 2 halfway, 3 at the stomach's door, 4 in the stomach. It does not come round: at 4 the food stays where it is.

**What moves.** The gullet keeps its course. Round the food it is wide, and a ring close behind it is tight. The first drawing had that and looked still, for two reasons. Its outline had no points along its straight sides for a warp to move, so a piece can be given them now (`bendable`). And nobody could see the food. `esophagus` has the food, a lump where it waits above the gullet, so it can be labeled and followed. Food is no part of a body, and no ontology of anatomy names it: FMA 5.1.0 has nothing for it. So it is no part of the figure either, but what the motion carries (`carries`), drawn, labeled, colored and hidden by its key as a part is. It draws the gullet laid bare over the edge of the diaphragm it passes behind.

| what                                                                             | how much                                       | from                                                                                                                                           |
| -------------------------------------------------------------------------------- | ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| the ring of muscle behind the food pinches, and the part ahead widens to take it | above                                          | read: OpenStax, Anatomy and Physiology 2e, 23.3                                                                                                |
| how long it takes                                                                | 4 to 8 s for solid food, about 1 s for a drink | read: the same. The last part of the gullet squeezes about 6 s after a swallow begins, and its door shuts at about 9, in 75 people: PMC3049837 |
| the gullet round the food                                                        | 28 mm, from 18 at rest                         | judged. A lower gullet is too wide past 20 mm inside (radiologykey.com, read), and this is 20 of food and its wall                             |
| the ring behind                                                                  | 0.42 of its width at rest, 44 mm long          | judged. In life the squeeze is longer                                                                                                          |
| the food                                                                         | 20 mm by 28                                    | judged                                                                                                                                         |

What happens before 1, in the mouth and throat, isn't here: the tongue, and the lid that folds over the windpipe. `throat_inside` has those parts and is still, and "how swallowing works" finds it first.

**At rest `digestive_system` is as it was**, to the byte. Only its gullet moves; a motion says of its other parts that they stay, and doesn't hold them twice.

**Search.** The figure was called "swallowing" first, and came before the throat for "what happens when you swallow", which it doesn't answer whole. A figure is named for what it shows, and found by what it does. "Acid reflux" finds it, with the three parts it wants, and is counted so. And a figure named for one of its parts is no figure of another, however large it is drawn: that was so for how much a figure is about a thing, and is now for how much of it a thing fills, or a stomach ulcer would have found the gullet.

| first answer                                        | before | after | held out, before | after |
| --------------------------------------------------- | -----: | ----: | ---------------: | ----: |
| found: the figure, with every part                  |    143 |   143 |               29 |    29 |
| found, but another figure came first                |     10 |    10 |               13 |    13 |
| drawn, but without a part the explanation points at |      5 |     5 |                2 |     2 |
| not drawn                                           |      7 |     7 |                1 |     1 |

## 2026-12-18: a knee and an elbow that bend (#240)

`bend` bends `knee_hinge` and `elbow_hinge`, both new, each side from its own bones: 0 hanging, 1 at a right angle, 2 as far as it goes. They are figures of their own because `knee_side` and `elbow_side` fill their frames, and a shin that swings needs room a published drawing can't be given without changing it. Those two are untouched.

**Whole bones.** Each bone is turned and carried, never bent, by two handles.

- **The elbow** turns about one point, the middle of the circle its upper arm bone's round end lies on, as that end is drawn.
- **The knee** has no such point. The shin turns about the back of the thigh bone's round end, then is moved along itself as that end rolls back on it, and up or down till the two are as far apart as at rest.
- **The kneecap** hangs from the shin's front by its tendon, and is swung in on it till it is as near the thigh bone as at rest. The first drawing had the tendon as short as the model has it, 20 mm against a kneecap of 41, and tucked the kneecap under the back of the thigh bone at a right angle. The body the model is of lies down, with the tendon slack and the kneecap low. Pulled straight, a tendon is about as long as its kneecap.

A bone cut by the frame swings its cut end's corner past where the cut was. So a figure can stop its bones short of its frame (`clip.inset`), and have room on the side it swings to (`clip.room`).

| what                                                                         | how much                                                                | from                                                                                                                                     |
| ---------------------------------------------------------------------------- | ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| how far a knee bends                                                         | 140°                                                                    | read: CDC's Joint Range of Motion Study, 138 to 142 at 20 to 44                                                                          |
| how far an elbow bends                                                       | 148°                                                                    | read: the same, 145 to 150                                                                                                               |
| the thigh bone rolls back on the shin                                        | 11.5 mm, the middle of its outer side's 21.07 and its inner side's 1.94 | a search's excerpt only, of a study of 10 knees (PubMed 15598450), whose page did not open. A view from the side shows both sides as one |
| the kneecap turns less than the knee                                         | 0.65 of it                                                              | read: PMC6451817, 0.60 to 0.70                                                                                                           |
| the tendon                                                                   | as long as the kneecap                                                  | read: PMC9577418, 1.02 ± 0.12 of it                                                                                                      |
| by when it is pulled straight                                                | 40°                                                                     | judged                                                                                                                                   |
| the elbow's axis, through the middles of the upper arm bone's two round ends | one point, from the side                                                | read: PMC8258984. It isn't square to the arm, and that isn't shown                                                                       |

The shin also turns a little on its own length as a knee bends, and the forearm swings out from the arm as an elbow straightens. Neither shows from the side, and neither is drawn.

**Search.** Three questions, written before the drawings: "how the knee bends", "what the kneecap does when you bend your knee" and "how the elbow bends". Each finds its figure first. The knee's title named its bones at first, and took "kneecap" from the figures that show it from the front.

| first answer                                        | before | after | held out, before | after |
| --------------------------------------------------- | -----: | ----: | ---------------: | ----: |
| found: the figure, with every part                  |    143 |   146 |               29 |    29 |
| found, but another figure came first                |     10 |    10 |               13 |    13 |
| drawn, but without a part the explanation points at |      5 |     5 |                2 |     2 |
| not drawn                                           |      7 |     7 |                1 |     1 |

## 2026-12-18: the muscles that move an elbow (#240)

`elbow_muscles` puts the biceps, the brachialis and the triceps on the same bend as `elbow_hinge`, the right arm from its outer side. People ask how muscles move bones more than they ask how a joint bends, and what is got wrong is that a muscle could push. So the figure shows both sides of the trade at once: as the arm bends, the two in front shorten and thicken while the one behind is drawn out, and the other way round as it straightens.

**The forearm says how long each muscle is.** Each is fixed at both ends where the model has it, and nothing about its length is set by hand. It goes down its own line to the middle of its belly, then in a curve to its place on the forearm: straight over in front, and for the triceps round the back of the elbow, on the circle the point of the elbow goes round. Its tendon keeps its length, so its belly is the rest of the way.

**What it holds stays the same.** A belly takes as much in depth, out of the picture, as in breadth, so one that is shorter by a share is broader by its square root. The ends are fixed and cannot thicken, so the middle takes their part too.

| what                                                             | drawn                                            | a source                                                                                                                                        |
| ---------------------------------------------------------------- | ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| the biceps shortens, over the whole bend                         | 74 mm                                            | its long head, 56% of 12.8 cm, which is 72: Murray and others 2000 (PubMed 10828324), ten cadavers, as a search quoted its abstract; not opened |
| the triceps lengthens                                            | 39 mm                                            | its long head, 28% of 12.7 cm, which is 36: the same                                                                                            |
| the brachialis shortens                                          | 64 mm                                            | none found that gives it                                                                                                                        |
| the belly holds its volume                                       | within 5%, on the outlines drawn                 | judged, as a muscle is mostly water                                                                                                             |
| where a belly ends and its tendon begins                         | where its lower end is under 0.4 of its broadest | judged, from the model's outline                                                                                                                |
| a belly goes down its own line as far as its middle              |                                                  | judged                                                                                                                                          |
| biceps and brachialis bend the elbow, the triceps straightens it |                                                  | read: OpenStax, Anatomy and Physiology 2e, 11.1                                                                                                 |

The first two were not aimed at. They follow from where the model fixes each muscle, and the cadavers were looked up to check them.

**Two things it first got wrong.** The belly slid along the bone and only the tendon turned, which the brachialis can't do, having almost none: its belly has to bend. And the triceps jumped before the upper arm bone as it left rest, since its outer head lies before that bone and its inner one behind. That bone does not move, so the triceps moves as it is seen at rest.

The muscles of the forearm that help (brachioradialis, pronator teres) and the anconeus are left out, and it says so in `lacks`. Only the right arm is drawn, the side the model has muscles for.

**Search.** Five questions, written before the drawing, find it first: "how do muscles move bones", "why muscles work in pairs", "how your biceps bends your arm", "which muscle straightens the elbow" and "what your triceps does when you bend your arm". The first had found a knee. "How the biceps and triceps bend the arm" had been answered by the muscles at rest and now finds these, which show it, so it counts as an answer. Its muscles were first named by what they do, "bends the elbow", and took "how the elbow bends" from the bones alone; they have their plain names now, as in the other figures.

| first answer                                        | before | after | held out, before | after |
| --------------------------------------------------- | -----: | ----: | ---------------: | ----: |
| found: the figure, with every part                  |    146 |   151 |               29 |    29 |
| found, but another figure came first                |     10 |    10 |               13 |    13 |
| drawn, but without a part the explanation points at |      5 |     5 |                2 |     2 |
| not drawn                                           |      7 |     7 |                1 |     1 |

## 2026-12-18: an eye that focuses, and a pupil (#240)

Two figures from the Human Reference Atlas's left eye. `eye_focus` is the front of the eye cut through its middle, going from far to near by `focus`: 0 far, 1 the ciliary muscle tight, 2 near. `eye_pupil` is the eye from the front, and `pupil` opens it: 0 in bright light, 1 in the dark.

**The order is what people get backward.** The muscle doesn't squeeze the lens. It is a ring, and tightening it closes the ring in, so the fibers that held the lens flat go slack, and the lens rounds up by its own spring. So the two happen in turn here, a count each, and a test holds them to it: to 1 the ring closes and the fibers sag while the lens keeps its shape to a pixel, and only after 1 does the lens thicken. In an eye they run together, and the guide says so.

**The muscle, the fibers and the lens had to be seen at once.** In `eye_front_inside` the far side of the ciliary body's ring fills the gap between muscle and lens, and the muscle seems to hold the lens itself, which is the very mistake. Here the muscle, the choroid and the retina are drawn by their cut faces alone. The gap shows, with the model's fibers across it, in a color of their own. Only the fibers seen at the cut move. Drawn with all the model has, those of the far half lay over the lens.

| what                                                          | drawn                                                                | a source                                                                                                              |
| ------------------------------------------------------------- | -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| how near it focuses                                           | 8 diopters, an eighth of a meter                                     | judged: what a young eye can do                                                                                       |
| the lens thickens                                             | 0.064 mm a diopter, 3.8 to 4.3 mm                                    | Richdale and others 2013, ages 30 to 50, as a search quoted it; not opened                                            |
| the lens holds its volume                                     | within 2%, on the outlines, so it draws in from 7.9 to 7.4 mm across | read: Davies and others, CLEAR Presbyopia: Mechanism and optics, 2024, 10.1016/j.clae.2024.102185, "appears constant" |
| the muscle's ring closes                                      | 0.085 mm a diopter across, 9.6 to 8.9 mm                             | read: the same, 0.063 to 0.105                                                                                        |
| the muscle goes forward as it goes in                         | 0.6 mm for each                                                      | the direction read: the same; the share judged                                                                        |
| the lens thickens mostly by its front coming forward          | four fifths of it                                                    | the direction read: the same; the share judged                                                                        |
| a fiber keeps its length, and sags evenly toward the jelly    |                                                                      | judged                                                                                                                |
| the iris closes the pupil in bright light and opens it in dim |                                                                      | read: OpenStax, Anatomy and Physiology 2e, 14.1                                                                       |
| a pupil in bright light                                       | the model's own, 3.2 mm                                              | 2 to 4: StatPearls NBK603732, as a search quoted it; not opened                                                       |
| a pupil in the dark                                           | 7 mm                                                                 | 4 to 8: the same                                                                                                      |

**What they don't show,** and say so in `lacks`: the pupil narrowing as an eye looks near, the iris's two muscles, and the eyelids.

**Search.** Five questions, written before the drawings, find them first: "how the eye focuses near and far", "what the ciliary muscle does", "how the lens changes shape to see up close", "why the pupil gets smaller in bright light" and "what the pupil does in the dark". Two rules came of it:

- **An act in a figure's name is met by any form of it.** "How the eye focuses" had found the figure of where the eye drains, since "focuses" is not the word "focus".
- **Of two figures that answer alike, the still one comes first** unless the question has a word of the other's motion. "What a cataract is" was a tie between the two cut eyes, which the index's order settled. It is one rule now with two others for ties (notebooks/assets.md, "Water up a plant, and why it wilts").

| first answer                                        | before | after | held out, before | after |
| --------------------------------------------------- | -----: | ----: | ---------------: | ----: |
| found: the figure, with every part                  |    151 |   156 |               29 |    29 |
| found, but another figure came first                |     10 |    10 |               13 |    13 |
| drawn, but without a part the explanation points at |      5 |     5 |                2 |     2 |
| not drawn                                           |      7 |     7 |                1 |     1 |

## 2026-12-18: what is commonly done (#240)

People ask about a procedure as they ask about a condition, by its name, and most of those names found nothing: "what a tracheostomy is" was answered by the alphabet. So the common ones are filed as conditions are, in the same table, `scripts/conditions.ts`, by the same rule: at the structures it is done to, never at a figure, by names its term has.

**The terms are the NCI Thesaurus's,** which is CC BY 4.0 by its [terms of use](https://evs.nci.nih.gov/ftp1/NCI_Thesaurus/ThesaurusTermsofUse.htm); its name is a trademark, for NCI's own version. Each was read through EBI's lookup service, as the conditions are, and nothing was downloaded.

| procedure                    | term    | where                                                     | first figure        |
| ---------------------------- | ------- | --------------------------------------------------------- | ------------------- |
| intubation, a breathing tube | C116648 | the throat, the vocal folds, the windpipe                 | `larynx`            |
| tracheostomy                 | C15341  | the windpipe                                              | `larynx`            |
| a chest tube                 | C122599 | the pleura                                                | `lungs_inside`      |
| lumbar puncture, spinal tap  | C15327  | the lower back's spinal canal                             | `lumbar_vertebra`   |
| heart bypass                 | C51998  | the coronary arteries                                     | `coronary_arteries` |
| a stent in the heart         | C100080 | the coronary arteries                                     | `coronary_arteries` |
| knee replacement             | C157897 | the knee joint, and the thigh bone, shin bone and kneecap | `knee_joint`        |
| appendectomy                 | C51687  | the appendix                                              | `intestines`        |
| C-section                    | C46088  | the uterus, which is drawn with no baby in it             | `uterus_inside`     |

Hip replacement, colonoscopy and vasectomy were there already. Two sites say more than their definition, and are marked so: the throat, for intubation, which the tube passes on its way from the mouth to the vocal folds, and the knee's three bones, whose surfaces are what is replaced ([MedlinePlus](https://medlineplus.gov/ency/article/002974.htm), read). "Intubation" and "breathing tube" are MedlinePlus's names for it ([one](https://medlineplus.gov/ency/article/003449.htm), [the other](https://medlineplus.gov/ency/article/000605.htm)), read there. So is "coronary stent" ([one of its names for it](https://medlineplus.gov/ency/article/002303.htm)). "Heart stent" is the plain form of its title, "Angioplasty and stent placement - heart" ([read](https://medlineplus.gov/ency/article/007473.htm)), and no page opened has those two words together: it is what people say, so it is filed all the same.

**Left out: the epidural.** It has a term, but its medicine goes just outside the sac round the cord, and a spinal tap's needle goes into it. No figure draws the sac, so none could tell the two apart. It is with the missing structures now ("where the missing structures could come from").

**Search.** Nine questions, written before the filing. Eight are found. "What intubation is" finds the voice box from the front, which has the windpipe and not the vocal folds, before the throat cut open, which shows the whole way. "Where a breathing tube goes", an open question since the swallow, is found by its name.

| first answer                                        | before | after | held out, before | after |
| --------------------------------------------------- | -----: | ----: | ---------------: | ----: |
| found: the figure, with every part                  |    156 |   165 |               29 |    29 |
| found, but another figure came first                |     10 |    10 |               13 |    13 |
| drawn, but without a part the explanation points at |      5 |     5 |                2 |     2 |
| not drawn                                           |      7 |     7 |                1 |     1 |

**Two held-out questions have been seen:** their wording, the pupil's and the heart stent's, while looking for side effects of the eye and before the stent was filed. Nothing was changed for either, and no name was added for the stent to meet one. All 45 have been seen since, and are replaced: "new questions held out", below.

## 2026-12-18: new questions held out (#240)

The 45 questions held out from the tuning were in the same file as the open ones, and whoever edits that file to add a figure's questions reads them sooner or later. That has happened: all 45 have been seen by the hand that draws the figures. So they are spent as a test, and their misses may be worked on like any others. They are in `QUESTIONS` now.

In their place are 48 new ones, in a file of their own, `packages/core/test/anatomy-held-out.ts`, so that editing the open ones shows none of them. They were written by someone else, from the figures' names and part keys and never from what the search answers, and before any was searched for. Four ask for what no figure draws.

| first answer                                        | open, 187 | open with the old 45, 232 | the old 45 held out | the new 48 held out |
| --------------------------------------------------- | --------: | ------------------------: | ------------------: | ------------------: |
| found: the figure, with every part                  |       165 |                       194 |                  29 |                  25 |
| found, but another figure came first                |        10 |                        23 |                  13 |                  18 |
| drawn, but without a part the explanation points at |         5 |                         7 |                   2 |                   1 |
| not drawn                                           |         7 |                         8 |                   1 |                   4 |

**What it says.** Of the questions the search was tuned on, 88% are found. Of the old held-out ones it was 64%, and of these it is 52%. So the open score says what has been mended and not how the next question will fare, which is found about half the time. Most of the rest have the right figure and don't put it first (18 of 23), so ranking is where the next gain is, and it has to come from a rule for any question, not from a name added for one.

**To keep it blind.** Only the score is read, never which of them miss. Whoever draws figures or tunes the search doesn't open the file. A question that has been seen moves to the open set, and someone else writes another.

## 2026-12-18: breathing at the alveolus (#240)

`pulmonary_alveolus` is an alveolus cut through, each capillary in its wall cut across. Blood can't be seen to go by in it, and it has no red cells. So the motion is another drawing, a component as the gill's is: `GasExchange` (`scene/src/gas-exchange.ts`), with one asset, `gas_exchange`. It draws one stretch of the wall, the air in the alveolus above and the blood in a capillary below. `exchange` takes a ringed red cell past it, 0 to 2.

**What people miss** is that nothing pumps the gases across. So no arrow drives them: each dot wanders, and those that cross leave a short trail, which says which way they went. Two more things follow from the numbers and surprise: blood comes back to the lungs with three quarters of its oxygen, and leaves with nearly all its carbon dioxide.

**One scale for the gas.** Every dot is 2.5 mL of gas in 100 mL, of air and of blood alike, so the picture can be counted and no number is drawn that isn't so.

| what                            | drawn                                   | a source                                                                                    |
| ------------------------------- | --------------------------------------- | ------------------------------------------------------------------------------------------- |
| an alveolus, across             | 200 µm, which the wall's bend is to     | 200 µm (OpenStax, _Anatomy and Physiology 2e_, 22.1, read)                                  |
| the wall, air to blood          | 0.5 µm, in three layers                 | about 0.5 µm (the same); 0.2 to 0.6 (Wikipedia, "Pulmonary alveolus")                       |
| a hair, beside it               | not drawn; the guide says 12 units      | 60 to 120 µm, by people's averages (Wikipedia, "Hair")                                      |
| a red cell                      | 6.8 µm tall, 2.5 thick at its rim, bent | 6.2 to 8.2 across, 2 to 2.5 thick (Wikipedia, "Red blood cell"); how far it bends is judged |
| the capillary's bore            | 8 µm                                    | judged: it lets a red cell through bent, one at a time                                      |
| oxygen in the blood as it comes | 6 of 8 dots, 15 mL                      | 70 to 75% of what it can hold (Deranged Physiology, read), of 20 mL in 100                  |
| and as it leaves                | 8 dots, 20 mL                           | about 20 mL in 100 (search excerpts of teaching notes only)                                 |
| carbon dioxide as it comes      | 21 dots, 52 mL                          | about 520 mL to the liter (Deranged Physiology, read)                                       |
| and as it leaves                | 19 dots, 48 mL                          | worked out: 4 mL given off for 5 of oxygen taken, the usual ratio of 0.8                    |
| the two in the air              | 5.5 and 2.1 dots to as much space       | 104 and 40 mmHg (OpenStax, 22.4, read), of 760                                              |
| how long it takes               | not drawn; the guide says               | 0.75 s past the air, full within 0.25 (Binks, _Pulmonary Physiology_, read)                 |

_Judged:_ how fast the crossing falls off along the stretch drawn, every color, and the blue. Blood low in oxygen is dark red, and the guide has a story say that the blue is how drawings tell it apart.

**Out of scale.** The length: what is drawn is the first third of a red cell's way past the air, where it fills, in 46 µm. A capillary is up to 600 (Deranged Physiology, read). The wall at the capillary's other side is drawn, and the gas that goes through it isn't.

**Tested** on what is drawn. At each tenth of a count, the oxygens inside the ringed cell are as many as are counted for it, or one more while one settles. Sizes are measured against the scale bar.

**Search.** Six questions, written before it was drawn. Two are found, and the heart's stent is the third gained here. "How carbon dioxide leaves the blood" finds the plants, whose leaves take it in; "how oxygen passes from the air into the blood" the still alveolus, which shows where and not how; and "why blood turns red in the lungs" the arteries and veins. Filed as a cell, as the other drawings at that scale are, it came before a cell's own membrane for "how does oxygen get into cells"; where several cells meet is no cell, so its kind is the alveolus. And "basement membrane", a part of it and of the gut's lining, found it for being a membrane too: a query that is the whole name of a part is now met by no drawing's last word (`speciesShare`), and one that is the whole of another name of a drawing, "plasma membrane", is met by that name in full. "The respiratory membrane", one of its own names, isn't found at all: a word for a system, "respiratory", is looked for in an asset's systems and title and never in its other names. That is a fault of the search, and is mended with the ranking, apart from this.

| first answer                                        | before | after | held out, before | after |
| --------------------------------------------------- | -----: | ----: | ---------------: | ----: |
| found: the figure, with every part                  |    194 |   197 |               25 |    25 |
| found, but another figure came first                |     26 |    26 |               18 |    18 |
| drawn, but without a part the explanation points at |      7 |     7 |                1 |     1 |
| not drawn                                           |     11 |     8 |                4 |     4 |

## 2026-12-18: the conditions no question had asked for (#240)

The search found 197 of the 238 open questions, with another figure first for 26, and 25 of the 48 held out. The 26 by cause:

| cause                                                         | questions | now right |
| ------------------------------------------------------------- | --------: | --------: |
| what goes wrong, or is done, was never filed                  |         7 |         2 |
| the question's list was older than the figure that answers it |         1 |         1 |
| a word read in a sense the question doesn't have              |         2 |         0 |
| a drawing's own name, or a region's, not looked for           |         2 |         0 |
| the plain figure of a place after a finer one                 |         2 |         0 |
| another drawing answers as well by the words                  |         4 |         0 |
| the site is shown, and not as the question needs              |         8 |         0 |

**Conditions were filed as questions asked for them,** so the ones nobody had yet asked for weren't there: hiccups, hepatitis, an IUD. They are now filed from a list that isn't ours. MedlinePlus, the U.S. National Library of Medicine's site for patients, lists its health topics under each of the body's systems. Eleven of those lists were read (bones and muscles; blood and heart; lungs; digestion; kidneys; brain and nerves; eyes; ear, nose and throat; mouth; the female and the male reproductive systems). What they name or cover that happens in one structure or a few, and has a term in one of the four ontologies, is filed at that structure: 201 more, 310 in all. Each was then looked up in MedlinePlus's own search of its topics and in its encyclopedia's index, and 25 that neither names were taken out again, a heel spur among them, which is in the open questions; so was ovulation, which is neither a condition nor a procedure. Left out from the start are what is of the whole body, what is of no one place, and an infection by its germ. Each name was checked against its term (`conditions.ts`), and each site is the one the term's definition names, or is marked as ours (`t`). A site no figure draws is filed all the same: 23 wait for a figure, five of them for the thyroid and the parathyroids.

| first answer                                        | before | after | held out, before | after |
| --------------------------------------------------- | -----: | ----: | ---------------: | ----: |
| found: the figure, with every part                  |    197 |   200 |               25 |    28 |
| found, but another figure came first                |     26 |    23 |               18 |    15 |
| drawn, but without a part the explanation points at |      7 |     7 |                1 |     1 |
| not drawn                                           |      8 |     8 |                4 |     4 |

One of the three open gains is no gain: "what the pupil does" is shown best by `eye_pupil`, drawn after the question was written, and its list of answers now has it.

**Six rules of ranking were written, and taken out.** Each was said so as to hold for any query:

- "leaves" before "the" is a verb, and no plant's;
- "to the body" says where a thing goes, and "back to" is no view from behind;
- a query that is the whole of a drawing's other name is met by it, with a system's word in it or "the" before it;
- a drawing of cells, filed under no system, is asked for by a system's word as by any other;
- "arm" names the `upper_limb`'s figure;
- the figure named for a condition's place, and all of it, comes before a finer one: the liver, for cirrhosis, before its segments.

With them the open questions went from 197 to 203 (the pupil's apart), and the held-out ones stayed at 25, 18, 1 and 4. A rule that mends six of the questions it was written from and none of the others was fitted to them, however it reads, so none is in the code. Six in 26 was also all the open misses gave: what is left there is mostly a judgment of which view shows a thing best, and a rule about words doesn't make it. Three more were tried and gave nothing on the open ones alone: a figure that draws every place of a condition before one that draws some, a figure named by the words of its site, and a figure of a thing's zones counted as named for the thing.

The two rules that came with the alveolus stay. Each was written because a new drawing had taken another's first place, and neither moves a question of either set.

The held-out score was read three times, and only its counts: with the rules, with the conditions, and once more when the list was cut to what MedlinePlus names, which took it from 29 to 28. The cut stands: the list is what makes the filing no choice of ours.

## 2026-12-18: how a kidney makes urine (#240)

`nephron` drew the tubes and nothing in them. What people miss is an amount: the kidneys filter about 180 liters a day, and one or two leave. So the motion, `urine`, is a count. One day's water goes in as 120 dots of 1.5 liters, and the salt as 20 squares, each a twentieth of it, and what is taken back stays beside the wall it went out through, where it can be counted.

| `urine` | where                                          | water left | liters | salt left |
| ------- | ---------------------------------------------- | ---------: | -----: | --------: |
| 1       | filtered, in the corpuscle and the first coils |        120 |    180 |        20 |
| 2       | past the proximal tubule                       |         40 |     60 |         7 |
| 3       | at the bottom of the loop                      |         22 |     33 |         7 |
| 4       | up out of the loop                             |         22 |     33 |         2 |
| 5       | in the collecting duct                         |         12 |     18 |         1 |
| 6       | at the duct's foot                             |          1 |    1.5 |         0 |

**Sources.** All but the last line are OpenStax, _Anatomy and Physiology 2e_, read in full.

| number                                                                                                                        | source                              |
| ----------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| about 180 liters filtered a day in men, 150 in women; 99% is taken back, and 1 to 2 liters leave                              | 25.5                                |
| water: 67% taken back in the proximal tubule, 15% in the descending limb, none in the ascending limb, 8% in the distal tubule | 25.6                                |
| about 10%, 18 liters, reaches the collecting ducts                                                                            | 25.6                                |
| salt (sodium): 65% in the proximal tubule, 25% in the ascending limb, 5% in the distal tubule, 5% in the collecting duct      | 25.6                                |
| urine: 800 to 2,000 milliliters a day                                                                                         | MedlinePlus, "Urine 24-hour volume" |

In dots that is 80, 18, 0, 10 and 11 of 120, and one left. The salt's shares come to 100 in 100, so none of the 20 squares leaves. A little salt does leave in life, less than one square of it.

**What it doesn't show.** One nephron is drawn doing the work of some two million. The Human Reference Atlas's drawing has no vessels round the tubule, so nothing shows what takes the water back, and the guide has the story say that it is the blood. How much the collecting duct takes back depends on the hormone ADH, and the last step is an ordinary day's. The dots of one day go through together, where in life it is always filtering. Where along its stretch each dot goes out is judged: evenly, though the first coils take back the most.

**Made by** `scripts/urine.ts`, from the figure's own outlines. The course is found down the middle of each part in turn, from the corpuscle to the duct's foot, and nothing is placed by hand. The figure format has a new thing for it, a flow (`FigureFlow`): many things alike on one course, each with a few numbers, 20 KB for all 140. As warps each dot would have needed its whole way written out. The parts and their outlines are unchanged, so at rest the figure is the one that was there.

Four questions were written before it was drawn, and the search puts the nephron first for three: 203 of 242 open questions found, with another figure first for 24. For "how the kidneys take water back" it finds `kidneys_back`, reading "back" as a view. A rule for that was among the six taken out, and it stays out.

## 2026-12-18: a meal in the stomach, and the start of the small intestine (#240)

A swallow ended at the stomach's door, and nothing showed what happens next. `stomach` is a new figure, the stomach and the whole of the duodenum, BodyParts3D's, with its own motion, `digest`. It takes up where `swallow` ends. No figure had the two without the liver or the colon before them.

| `digest` | what happens                                                                   |
| -------- | ------------------------------------------------------------------------------ |
| 1        | a cupful of food is in, 80 dots of 3 milliliters                               |
| 2, 3, 4  | a wave each: one dot goes through to the duodenum, and the rest is thrown back |
| 5        | rings of the duodenum close, and what came through is shoved on                |
| 6        | those open and others close between them, and it is shoved back                |
| 7        | a wave behind it pushes it to the duodenum's end                               |

**What people miss** is in the sources: the stomach empties a spoonful at a time, and most of the small intestine's squeezing takes food nowhere. It mixes it.

| number                                                                                                                         | source                                                                                                                                                                  |
| ------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| waves about 20 seconds apart, starting in the stomach's body and growing stronger toward the pylorus                           | OpenStax, _Anatomy and Physiology 2e_, 23.4                                                                                                                             |
| about 3 milliliters let through to a wave, and the rest pushed back to be mixed                                                | the same                                                                                                                                                                |
| a meal has left the stomach in 2 to 4 hours                                                                                    | the same                                                                                                                                                                |
| segmentation shoves the food back and forth and doesn't move it along: about 12 times a minute in the duodenum, 8 in the ileum | the same, 23.5                                                                                                                                                          |
| then a wave starts in the duodenum, pushes the food a short way and stops, and the next starts farther on                      | the same                                                                                                                                                                |
| by the pylorus a wave takes 58% of the stomach's width                                                                         | Kwiatek and others 2006, _Journal of Magnetic Resonance Imaging_ 24:1101, from a search's excerpt of its abstract. The pages that could be opened don't give the number |

**Judged:** how much a wave takes where it starts (18%), how long a stretch it and a ring squeeze, how far a wave pushes the food before it lets it by (24 millimeters), how far apart the rings are (42), and how much of its width a ring takes (72%). Each dot is 6 millimeters across, where a ball of 3 milliliters is 18, so that 80 can lie side by side. One wave is drawn at a time. The steps are in order, where in life the waves and the rings go on together.

**What it doesn't show.** The pylorus isn't apart from the stomach in the source, so it is seen only as where the stomach ends. The rest of the small intestine lies coiled on itself, and a squeeze running through it couldn't be followed, so the motion ends with the duodenum. The stomach doesn't swell as it fills. Where the gullet is cut off at the top, a sliver of its shade shows outside its outline: the outline's corner is rounded as every clipped figure's is, and the shade's is not.

**Made by** `scripts/digest.ts`, from the figure's outlines, with the way down the middle of a tube now shared with the nephron (`midline.ts`). A flow may now follow a warp, so the food is squeezed with the wall round it. The tests hold every dot inside the walls at every twelfth of a count.

**The measure** finds 207 of 246 open questions first, from 203 of 242. Four were written before the drawing, and three of them are found; "how food moves through the small intestine" still finds the whole digestive system, which draws all of it. `stomach` was also added as an answer to three older questions, written when no such figure existed: what a stomach ulcer is, what heartburn is, and how food gets to the stomach and is digested there. It comes first for them now, and without that change the measure would be 204.

## 2026-12-18: how we hear (#240)

`ear` draws the outer ear and nothing behind it, since BodyParts3D has no middle or inner ear. `ear_inside` is a new drawing by a new component, `Ear`: the canal, the eardrum, the three small bones, the semicircular canals and the cochlea, and a sound going in.

**It is composed, not traced.** Every other anatomy figure comes from a scan or from an illustration that was checked. This one is laid out by hand from published measurements, at one scale, and the figure says so. The sizes can be trusted and the shapes can't.

OpenEar, a library of scanned temporal bones, has all but the semicircular canals, but at 3.87 GB it is too large for what it would add. The Human Bony Labyrinth set (Zenodo 3355272, CC BY 4.0, one file of 20.9 MB) has the inner ear's true shape, which could take the place of this one's later. Neither was downloaded.

| `sound` | what happens                                                                              |
| ------- | ----------------------------------------------------------------------------------------- |
| 1       | the sound has come down the canal to the eardrum                                          |
| 2       | a push: the eardrum, the bones and the oval window go in, and the round window bulges out |
| 3       | a pull: all of them back                                                                  |
| 4, 5    | a push and a pull, and the wave runs on along the basilar membrane                        |
| 6       | it has come to the note's own place                                                       |

`note` is the note in hertz, and `uncoil` straightens the cochlea to show the membrane and the wave on it.

| what                     | drawn                                            | source                                                                                  |
| ------------------------ | ------------------------------------------------ | --------------------------------------------------------------------------------------- |
| the canal                | 25 mm long, 7 wide, its outer third in cartilage | Wikipedia, "Ear canal". The University of Nebraska's page says about 35 mm              |
| the eardrum              | 9.59 mm tall                                     | Lenarz and others 2024, the middle of 41 ears                                           |
| its angle                | 55 degrees                                       | University of Nebraska Medical Center, "Normal anatomy"                                 |
| the stapes               | 2.97 mm long, 2.19 from the malleus's handle     | Lenarz, the middle of 89 ears                                                           |
| the bones' lever         | 1.3 to 1                                         | Wikipedia, "Middle ear"                                                                 |
| the cochlea              | 35 mm, 2.75 turns                                | Wikipedia, "Greenwood function" and "Cochlea". The second says the canal is about 30 mm |
| the membrane's width     | 0.12 mm at the base, 0.5 at the tip              | Wikipedia, "Basilar membrane", inside its ranges                                        |
| where each note is heard | f = 165.4 (10^(2.1 x) - 0.88)                    | Greenwood's map, from the same page                                                     |
| the semicircular canals  | 17.5, 20 and 13.5 mm                             | Wikipedia, the middle of each range                                                     |
| the notes heard          | 20 to 20,000 Hz                                  | Wikipedia, "Hearing range"                                                              |
| the stapes's footplate   | 2.93 mm                                          | Gong and others 2024, _Folia Morphologica_ 83:401, the mean of 30                       |

**Judged:** the eardrum's depth, 2 mm, for which no page that could be opened gave a number; the bones' outlines and thickness; the shape of the middle ear, the vestibule and the tube to the throat; how wide the cochlea's passages are; and the wave's form, which grows to its place, crowds together and dies soon after. The malleus and the incus turn about one point, set so that their arms are 1.3 to 1.

**Not to scale, and said in the guide:** how far anything moves, and how close together the waves are in the air. At 440 Hz a wave is 78 centimeters long, some 30 ear canals.

**What it doesn't show.** The duct between the two passages and the hair cells in it aren't drawn apart from the membrane. The fluid in the semicircular canals doesn't move; `ear_balance`, below, shows that.

The tests check the sizes, that a push goes in at one window and out at the other, that the eardrum goes farther than the stapes by the lever, that the cochlea uncoils without stretching, and that six notes from 60 to 10,000 Hz each peak within 0.6 mm of their place.

**The measure** finds 212 of 251 open questions first, from 207 of 246. Five were written before the drawing, and four are found. "How we hear", long undrawn, is found too. Two aren't. "What the three little bones in the ear do" finds the skeleton. "What an ear infection is" finds `ear` and `ear_inside` with the same score, and the outer ear comes first. Those two older questions named parts before there were any, "ossicles" and "eustachian_tube", and now name this drawing's. Conditions were filed only on the traced figures, so "otitis media" found nothing that fits; the next section mends that.

## 2026-12-18: conditions on drawn figures (#240)

"Otitis media" was in the table of conditions, filed at the middle ear, and `ear_inside` draws the middle ear, yet the search found a finch. A condition reaches a figure by the FMA concepts of its parts, and only the traced figures' parts named any. A drawing by a component now names them too (`BODY_TERMS` in `species.ts`), and `scripts/fma-classes.ts` reads every figure, traced and drawn. Nothing in the search changed.

A drawing's part has a concept when it is a structure of the body: the cochlea has one, and a sound wave or the scale bar has none. It is the concept a traced figure gives the same part. The alveolus's type I cells go by their Cell Ontology type there, and so they do in `gas_exchange`. Giving them a tissue of FMA's as well made that close view the first answer for emphysema, which it can't show.

**What was filed.** 29 more conditions and procedures, 339 in all, each named by MedlinePlus, with its term and its site by the table's own rule:

| where            | what                                                                                                                                                                                                                                                                                                                  |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| the ear (17)     | ear infection, swimmer's ear, impacted cerumen, myringotomy (ear tubes), cholesteatoma, mastoiditis, otosclerosis, labyrinthitis, Meniere disease, benign paroxysmal positional vertigo, hearing loss, conductive and sensorineural hearing loss, presbycusis, noise-induced hearing loss, tinnitus, cochlear implant |
| the nephron (8)  | nephrotic syndrome, glomerulosclerosis, IgA nephropathy, lupus nephritis, diabetic nephropathy, acute tubular necrosis, renal tubular acidosis, nephrogenic diabetes insipidus                                                                                                                                        |
| the stomach (2)  | indigestion, pyloric stenosis                                                                                                                                                                                                                                                                                         |
| the alveolus (2) | acute respiratory distress syndrome, respiratory failure                                                                                                                                                                                                                                                              |

The definition of five names no such structure, and their sites are marked as ours: positional vertigo, noise-induced hearing loss, lupus nephritis, nephrogenic diabetes insipidus and respiratory failure. That makes 74 so marked.

**Left out:** a ruptured eardrum and ear barotrauma, which MedlinePlus names and none of the four ontologies has; vestibular neuritis and dumping syndrome, which MedlinePlus's titles don't name; and sickle cell disease and carbon monoxide poisoning, which are of the whole body's blood.

**The measure** does not move: 212 of 251 open questions first, with one open first answer changed, to a question nothing here draws ("what a root canal is", which had found a slipped disk and now finds the ear's canals). By name, the ones above find a figure of their own place.

**"What the three little bones in the ear do" still finds the skeleton.** "Bones" is the skeletal system's word, and the search gives it to figures of that system or titled with it. Naming the three bones in the title of `ear_inside` was tried: the question still found the skeleton, and "bones" alone then found the ear, so the title was put back. What would mend it is a rule for this one question, so there is none. "The bones of the ear" finds `ear`, which has none of the three, and not `ear_inside`, for the same reason.

## 2026-12-18: how we keep our balance (#240)

`ear_inside` shows the three semicircular canals and nothing in them, so it said what hears and not what feels a turn. `ear_balance` opens one, by a new component, `Balance`: the right ear's lateral canal, seen from above, beside the head it is in. It is a view of its own because the jelly that bends is a little over a millimeter across, in an ear of 55.

| `spin` | what happens                                                                                |
| ------ | ------------------------------------------------------------------------------------------- |
| 0      | the head is still                                                                           |
| 1      | it has begun to turn to the right: the fluid lags, and bends the jelly toward the vestibule |
| 2      | it is turning steadily: the fluid has caught up, and the jelly stands up again              |
| 3      | it has stopped: the fluid runs on, and the jelly bends the other way                        |
| 4      | still, and the jelly stands up again                                                        |

**The motion is worked out, not posed.** The head gains speed for 2 seconds, turns at one speed for 14, stops in 2 and is still for 14: two whole turns. The jelly bends as fast as the head gains speed, and springs back by its measured time. Everything else follows from that bend: how far the fluid has gone, by the canal's width at each place, so what passes the narrow tube passes the wide; and how close the nerve's signals are.

| what                                 | drawn                           | source                                                                 |
| ------------------------------------ | ------------------------------- | ---------------------------------------------------------------------- |
| the canal's length                   | 13.5 mm, two thirds of a circle | Wikipedia, "Semicircular canals", the middle of its range              |
| its width                            | 0.45 mm                         | Rey-Martinez and others 2020, _Frontiers in Neurology_, a scanned bone |
| the swelling                         | 1.32 mm across                  | Zhang and others 2024, _Frontiers in Bioengineering and Biotechnology_ |
| the jelly, and the mound under it    | 0.4 mm thick; 0.2 high          | the same                                                               |
| the jelly's spring                   | 4 seconds                       | Curthoys and others 2025, _Frontiers in Neurology_                     |
| which way speeds the nerve           | toward the swelling             | Ling and others 2020, _Frontiers in Neurology_                         |
| which ear a turn to the right speeds | the right                       | Wikipedia, "Vestibular system"                                         |

**Judged:** the head's speeds and times; the vestibule's shape and size; where round the loop the swelling is, and which wall the mound stands on; how many signals there are; and the nerve's way out of the bone. Wikipedia gives 20 seconds for the jelly's return, from older work. The newer figure is used, and the longer time is what the dizziness takes, which the brain keeps up after the jelly has settled.

**Not to scale, and said in the guide:** how far the fluid and the jelly go. In life the jelly moves at most some 6 thousandths of a millimeter (Zhang). The two are drawn in proportion to each other.

**What it doesn't show:** the other two canals of the ear, and the other ear; the bony canal round the tube; what feels tilt; and the loose crystals that make a room spin when someone rolls over in bed, so that question is counted as drawn without a part it needs. (Since drawn, in `ear_crystals`: "loose crystals in the ear", below.)

The tests check the sizes, the lag at each count and how it dies away, that the jelly goes the way the fluid pushes it and as far as it should, that the nerve's signals follow, and that nothing leaves the box as the head goes round.

**The measure** finds 217 of 257 open questions first, from 212 of 251. Six were written for this drawing, after its first draft and before it was in the catalog, and five are found. The sixth, why turning over in bed makes the room spin, wants the crystals. No older question's first answer changed. "Semicircular canals" had gone to this drawing while its names claimed all three; it has one, and its names now say so, so that question finds `ear_inside` again.

## 2026-12-18: conditions whose place was already drawn (#240)

22 conditions were in no figure. Four of them were filed only at a structure no figure names, where a figure draws the larger one it is part of. Each is now filed there too, as a broken wrist is at the radius:

- **an atrial septal defect** and **a patent foramen ovale**, at the two atria: the models have the wall between them as part of theirs, as `heart_chambers` says;
- **endometrial cancer**, at the uterus's body, whose lining it is in;
- **hay fever**, at the lower turbinates. Its definition says only "the nasal airways", so this site is marked as ours.

Two more that MedlinePlus names, and that need no new figure either, are filed: **toothache**, at the tooth, and **periodontitis**, at the gum and the bone that holds the teeth. That makes 341.

| asked                                      | finds first                          |
| ------------------------------------------ | ------------------------------------ |
| atrial septal defect, patent foramen ovale | `heart_chambers`                     |
| endometrial cancer                         | `uterus_inside`                      |
| hay fever                                  | `nose_walls`                         |
| toothache                                  | `teeth_lower`                        |
| periodontitis                              | `throat_inside`, which names the gum |

**Still in no figure, 18:** tonsillitis, tonsillectomy and adenoidectomy; sinusitis; meningitis; pericarditis, pericardial effusion and cardiac tamponade; temporal arteritis; thyroid cancer, goiter, hypothyroidism, hyperthyroidism and hyperparathyroidism; mumps; Dupuytren contracture; vaginitis; and the root canal.

**The measure** stays at 217 of 257 open questions, and no first answer changed.

## 2026-12-18: a tooth cut open (#240)

**A tooth.** "What a root canal is" had been among the open questions since the first of them, with no figure that has a pulp. `tooth_inside`, by a new component, `Tooth`, is a lower first molar cut open in its jaw. `decay` takes a cavity from the groove on top to the infection past its roots, and `treat` is the root canal, step by step.

| count | `decay`                                      | `treat`                                          |
| ----- | -------------------------------------------- | ------------------------------------------------ |
| 1     | through the enamel                           | the decay drilled out, the pulp's chamber opened |
| 2     | spread in the softer dentin                  | the pulp out, the canals cleaned                 |
| 3     | at the pulp, which swells                    | the canals filled, the opening closed            |
| 4     | the pulp dead, an abscess at the roots' tips | a crown over the tooth                           |

| what                  | drawn                                   | source                                                                                                                                            |
| --------------------- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| the crown             | 7.6 mm tall, 12.6 wide                  | Nainggolan and others 2025, _Dentistry Journal_: the middle values in men, on X-rays. All had gum disease, which wears the bone and not the tooth |
| the roots             | 13.3 mm long                            | the same, the men's                                                                                                                               |
| the enamel            | 2.5 mm over the cusps, none at the neck | Wikipedia, "Human tooth"                                                                                                                          |
| how a cavity spreads  | narrow in the enamel, wide under it     | Wikipedia, "Tooth decay"                                                                                                                          |
| the treatment's steps | as above                                | Wikipedia, "Root canal treatment"                                                                                                                 |

**Judged:** every outline, the pulp's shape, the gum's and the bone's height, and how far a cavity has gone at each count. **Drawn wider than they are:** the canals and the cementum. The ligament is at the top of its range, 0.15 to 0.38 mm.

**Still in no figure, 17.** The tonsils, the thyroid, the parotid and the maxillary sinuses have open sources, not downloaded. The rest have none, or would be drawn from measurements as the ear and this tooth are.

**The measure** finds 222 of 262 open questions first, from 217 of 257. "What a root canal is" is found at last, and of five written for the drawing four are. The fifth, what a tooth abscess is, finds `teeth_lower`, with `tooth_inside` fourth: the condition is filed at the tooth, and every part of that figure is one. "Cavities" and "toothache", asked as one word, find it first too. Cavities are now filed at the enamel and the dentin as well, and toothache and the abscess at the pulp. Those sites are ours, by MedlinePlus's account of each, and are marked so. Naming the figure for the conditions as well moved no answer its way and lost one, so it isn't. Its kind was "tooth" at first, and a kind's word counts as the figure's own name. The blind set's score fell by one with the drawing, and that score, read alone with the file unopened, was what led to the kind: changing one thing at a time until the score came back. The kind is now "molar", which is all the figure is, and the score is back. The change is right on its merits, but the blind set steered it, so that set is a little less blind than it was; its bone is named for what it is too, the bone round the roots, not the jaw. Two older questions, the names of the teeth and which are the wisdom teeth, had gone to this drawing while one of its names was "tooth". It draws one molar's inside, its names now say so, and both find `teeth` again.

## 2026-12-18: loose crystals in the ear (#240)

"Why turning over in bed makes the room spin" was counted as drawn without a part it needs. `ear_crystals`, by a new component, `LooseCrystals`, has it: the crystals.

**Which canal.** The first plan was a roll over in bed in `ear_balance`, since lying down, a roll turns the head in the plane that figure draws. But that is the lateral canal, and 80 to 95 percent of cases are in the posterior one, which lying down sets off. Seen from the right, with the head turned halfway toward us, the posterior canal lies flat on the page, and it is the canal `Balance` draws turned about half round. So it is drawn from the same code (`openCanal` in `balance.ts`), at its own size, and `ear_balance` is unchanged to the byte.

| `lie`   | what happens                                                             |
| ------- | ------------------------------------------------------------------------ |
| 0       | sitting: the crystals rest at the canal's lowest place, beside the jelly |
| 1       | the head has lain back, and they are left high on one side               |
| 2       | the head is still, they fall, and the jelly bends: the room spins        |
| 3       | they are at rest, and the jelly stands up                                |
| 4, 5, 6 | sitting up, and the same the other way                                   |

**The motion is worked out, not posed.** Down stays down as the head lies back. The crystals fall round the canal as steeply as it stands where they are, and push the fluid as hard; the jelly bends by that push and by the head's own turn, and springs back. The spinning comes out where it should: the turn's own bend is over as the head stops, and the fall's is greatest some 9 seconds later.

| what                                     | drawn                                 | source                                                                                                          |
| ---------------------------------------- | ------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| the canal's size                         | its middle line a circle 3.4 mm round | Wimmer and others 2019: micro-CT of one right ear, CC BY 4.0                                                    |
| where the crystals rest, sitting         | 30 degrees round from the jelly       | the same ear: with the lateral canal level, its lowest place is 31 degrees round from the middle of the ampulla |
| how fast a crystal falls                 | 0.2 mm a second                       | Squires and others 2003, arXiv, for one of average size                                                         |
| how hard it pushes                       | as a turn of 2 degrees a second       | the same                                                                                                        |
| how many                                 | 20                                    | the same: what would account for an attack as strong as those measured                                          |
| where they rest, and which way they fall | beside the jelly; away from it        | Michael and others 2016, _Frontiers in Neurology_                                                               |
| which way speeds this canal's nerve      | away from the vestibule               | Wikipedia, "Semicircular canals"                                                                                |

**Judged:** how fast the head lies back, 90 degrees in 4 seconds; the head; that the loop is two thirds of a circle, as `Balance` draws it, where in the scan it is three quarters from the ampulla to the common crus; that sitting upright, which tips the lateral canal 30 degrees, is drawn as if it were level; and the jelly and the tube's width, which were measured in the lateral canal and are drawn the same here.

**Where it and life differ.** At that speed the jelly is bent most some 9 seconds after the head stops, and stands again within a minute, as most attacks do. Larger crystals, or a clump, fall faster, and a push too weak to feel is not felt. The crystals are drawn nearly twenty times too large.

**What it doesn't show:** the organ the crystals come from, the other canals, and the treatment, a series of head positions that lets them fall back out.

Positional vertigo is now filed at the duct as well as the canal, since the duct is what these two figures draw. In passing, the ear's `uncoil` was filed in the search as `sound`, and is now under its own name.

**The scan.** The size and the standing come from one right ear's micro-CT, from an open set of 23 (Wimmer and others 2019). Its three canals were found by where their middle lines run: each lies in a plane, the three at right angles within 4 degrees, and the posterior canal is the one that shares the common crus with another and whose ampulla is not beside the lateral canal's. The download and all taken from it were deleted once measured; nothing of the data is in the repository.

**The measure** finds 225 of 264 open questions first, from 222 of 262. "Why turning over in bed makes the room spin", counted as drawn without a part it needs since the balance drawing, is found, and so are both questions written for this drawing before it was drawn. No other question's first answer changed; this drawing comes second, after `ear_balance`, for the questions about the canals and turning.

## 2026-12-19: the thyroid gland (#240)

**The gland.** "Where the thyroid gland is" had a figure, `larynx`, that says it lacks the gland, and four conditions (thyroid cancer, goiter, too little and too much thyroid hormone) were filed at a structure no figure drew: BodyParts3D has no mesh of it. `thyroid_gland` is the gland on the windpipe, from the front, with the thyroid and cricoid cartilages above it and the hyoid bone. It is drawn as the other figures are, by scripts/anatomy.ts, but the gland's shape is one person's, from CT, set into BodyParts3D's neck. A spec's part can now name a mesh from another body (`mesh`: its file, its source, which of its axes is which, its scale and where its origin goes), and the figure credits that source beside BodyParts3D's (anatomy/NOTICE).

**The source.** de Wilde and others published, with their 2025 paper on synthesizing anatomical shapes (arXiv 2504.03313), the thyroid meshes they trained on, glands segmented from the CT scans of the TotalSegmentator dataset, on Zenodo (record 15100852), CC BY 4.0. Each mesh, the paper says, is centered on the windpipe's middle and scaled by the set's largest gland, so a mesh's own size is lost; the record gives each mesh's volume, isthmus area and symmetry. Which side is the person's left the record doesn't say.

**Where it lies,** from sources that could be opened:

| what                  | where                                          | source                                                                                                                                                                          |
| --------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| the lobes' upper ends | the oblique line of the thyroid cartilage      | Fagan, _Open Access Atlas of Otolaryngology, Head & Neck Operative Surgery_, "Thyroidectomy" (LibreTexts, CC BY-NC): the line "defines the anterosuperior limit of the thyroid" |
| the lobes' lower ends | the 5th or 6th ring of the windpipe            | Wikipedia, "Computed tomography of the thyroid"                                                                                                                                 |
| the isthmus           | over the 2nd and 3rd rings, about 1.25 cm tall | Fagan, as above; Wikipedia, "Thyroid"                                                                                                                                           |
| a lobe                | about 5 cm long, 3 wide                        | Wikipedia, "Thyroid"                                                                                                                                                            |

BodyParts3D's sternothyroid (FJ1597) is attached along that oblique line, so its line is measured in the same body: 1396 to 1416 mm high, rising toward the back, where the lamina beside the lobe runs from 1394 to 1421. The rings are counted from the cricoid's lower edge, 1387 mm, at 5.7 mm a ring: BodyParts3D's windpipe, 102 mm long, over 18 rings, which is judged, from Wikipedia's 16 to 20 ("Trachea").

**The fit.** A first fit took one gland, `s0669`, at 55 mm to the set's unit, with its isthmus on the 2nd and 3rd rings. Its isthmus is near the lobes' lower ends, so its lobes rose to the top of the thyroid cartilage, by its upper horns, and their lower ends stopped at the 4th ring, with a ring or two of windpipe showing below. It was fitted again, by these:

- **The scale, from the windpipe and the gland's weight.** The meshes are centered on the windpipe and share one unit, so one scale serves them all. Where a lobe's inner face comes nearest the middle, halfway up, is the windpipe's side and a little tissue: 11.5 mm, since BodyParts3D's windpipe is 21 mm across and the millimeter more is judged, makes the scale a median 56 mm to the unit over the set, and 54.8 for the gland chosen; it is drawn at 54.6. At that scale the set's median gland is 26 mL, where Wikipedia's adult gland weighs 25 g ("Thyroid"); a scale from one landmark agrees with one from the other.
- **The gland, from where its ends and isthmus fall.** At that scale the set's glands are a median 43 mm tall, their isthmus a fifth of the way up from the lower ends: in CT, shorter than a textbook's 5 cm lobes, and the isthmus lower on them. Of the 278 whose isthmus is whole, `s0974` is of the median volume, its isthmus 40% of the way up and 11 mm tall, its lobes' ends within 5 mm of each other's. A gland 47 mm tall that fitted the table better, `s0978`, was 45 mL at this scale, an enlarged gland, and was set aside for it.
- **The height, from all three landmarks at once.** A gland 42 mm tall can't reach the middle of the oblique line and the 5th ring both. Its highest point, on its left lobe, is set at 1400 mm, where the sternothyroid's attachment begins at that place on the lamina (1400 to 1410 mm there); its lower ends then fall at the 5th ring, 1358 mm, and its isthmus from the 1st ring to the 3rd, its middle on the 2nd. Set at the middle of the oblique line instead, its lower ends would rise to the 4th ring and its isthmus to the 1st and 2nd.

Then the rest is checked, not set: the lobes 39 and 40 mm long and 26 and 22 wide, shorter than Wikipedia's 5 cm by 3, as the set's glands are. It is placed on BodyParts3D's windpipe's middle at that height, across and front to back, and the isthmus's back then lies 4 mm in front of the windpipe's front. Judged and not checked: the gland's depth, 50 mm front to back as it curves round the windpipe's sides, and its isthmus, 9 mm thick, where an ultrasound's is a few millimeters; seen from the front, neither shows but as what it hides. The frame is 16 mm deeper below, so the windpipe runs on beneath the gland.

**What it doesn't show:** the parathyroid glands, which have no open source here; the gland's vessels; and the strap muscles in front of it.

**The downloads.** The record's archive was read for the meshes' measures and the one mesh, and deleted. Nothing of the data is in the repository but the figure's traced outlines. The mesh, 118 KB, stays in the anatomy data directory once fetched, beside BodyParts3D's files, since every redraw needs it as it needs theirs (redraw.ts): put `s0974.ply` from the record's archive into `thyroid-totalsegmentator/` there (anatomy.ts's header), and delete the archive.

**Questions** written before the drawing: what a goiter is, the shape of the gland, what a thyroid nodule is, and how it wraps round the windpipe.

**The measure** finds 230 of 268 open questions first, from 225 of 264. "Where the thyroid gland is", which had no figure with the gland, finds `thyroid_gland`, and so do the four written for it. No other question's first answer changed. 13 conditions are now in no figure. The blind questions' count stays as it was.

**A figure states what it is of.** Refitted, the figure shows more of the windpipe below the gland, and "windpipe" and "trachea" found it before the airways' figure, `bronchial_tree`: the windpipe had become more of this drawing than of that one. But the windpipe is drawn here for the reason the hyoid is, to show where the gland lies, and whoever asks for the windpipe wants the airways. The rule that bones and teeth in a figure of another system are its setting (isSetting, above) is that rule for one kind of part. Wider, it would be: a figure is of its own system, and a part of another system that it draws is its setting. That needs each part's system, and no data the figures carry gives it. BodyParts3D's part-of tree has no thyroid gland or laryngeal cartilages; FMA's OWL puts the trachea and the gland in no system, and the larynx's cartilages in the skeletal system, so the larynx would be set on its own cartilages; and taking a part's system from the systems of the figures that draw it puts the hyoid in the digestive system, the knee's menisci in the cardiovascular and the spine's disks in the muscular. A part's `system` is its color, not its body system.

So a figure may state its subject: `subject`, in its spec and its asset, the keys of the parts it is of. The rest it draws are its setting, as bones and teeth are, counting nothing toward how much of the drawing a query's parts are, and filed under no classes or conditions (isBackdrop). A figure that states none keeps the rule before. `thyroid_gland` is the first, and the only one so far, to state it: it is of the gland. Then "windpipe" and "trachea" find `bronchial_tree` first again, and "cricoid cartilage" finds `larynx`. "Thyroid cartilage" finds `larynx` too, but by 27.902 to 27.900, since "thyroid" is still this figure's own word: a weak spot, which a change elsewhere in the score could turn. "Hyoid" ties with `larynx`, which draws the bone as its setting too, so the catalog test takes either figure: a tie is the truth there.

The generators changed, so every figure was drawn again (redraw.ts) with the mesh in place: none but this one changed.

## 2026-12-18: a region asked is a place, as a system asked is (#240)

**Why.** With a blood clot drawn up close (`blood_clot`, notebooks/assets.md), "what a blood clot in the leg is" found it first and the leg's veins second. Each met two of the question's three words: the clot "blood" and "clot", by its name; the veins "blood", by their system, and "leg". The clot then took the whole subject, its name being wholly asked, and the veins none, as "veins" was not. The leg counted for no more than any word, though it says where.

**The rule.** A word for one of the body's regions, as assets are filed under them ("leg", for the lower limb), says where, as a system's word says what of the body. An answer filed under no such region and with nothing of it in its words is of somewhere else, and misses it as one of no system asked misses the system: it loses what a subject is worth. An animal is drawn whole and has every region, so it misses none, as with systems.

**What moved.** Before the clot was drawn, nothing: the open anatomy questions stay at 230 found of 268 and the blind ones at 28, and the species questions at 540 of 616 and the blind ones at 35. No first answer changed. With the clot, "what a blood clot in the leg is" finds the leg's veins first, the leg's arteries second and the clot third.

**A weak spot.** The leg's veins come before the leg's arteries for that question only by the tie between them: both meet "blood" and "leg", and neither "clot". Deep vein thrombosis is filed at the leg's veins, but under its names, "deep vein thrombosis" and "DVT", and a condition is met only by a whole name. The Human Phenotype Ontology's term for it (HP:0002625) has the synonym "Blood clot in a deep vein", which would settle it if the matcher ever learns to meet a name by its head noun, "clot". That is not built. The pages that call it a blood clot in the leg say so as a definition, not as a name, and the conditions table holds names.

## 2026-12-19: the nerves between the ribs (#240)

`nervous_system` said it lacked the nerves between the ribs. BodyParts3D has no mesh of them, nor of any nerve outside the head but the orbit's: its meshes' names list intercostal muscles and arteries, and digital arteries, and no intercostal or digital nerve. So they are laid by landmark, as the arm's and the leg's are (scripts/body/courses-ribs.ts), each point found on BodyParts3D's own meshes.

**Where they run**, from Wikipedia and Teach Me Anatomy ("The Ribs", "Muscles of the Thoracic Cage"):

| What                                                                                                                                                                                                                                                         | Source                                                                        | How it is laid                                                                                                                  |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| They arise from the anterior rami of T1 to T11, eleven of them, and the twelfth is the subcostal                                                                                                                                                             | "Intercostal nerves"                                                          | one course under each of the twelve ribs, out of the foramen under the vertebra of its number                                   |
| They run "below the intercostal vessels", and the bundle is vein, artery, nerve from top to bottom (VAN)                                                                                                                                                     | "Intercostal nerves", "Intercostal space", "Intercostal arteries", "The Ribs" | below the artery under the same rib, where BodyParts3D has it, 2 mm center to center below the artery's lowest point (judged)   |
| Each artery "travels along the bottom of the rib", with its vein and nerve; the groove is on the rib's inner face by its lower border, and "accommodates and protects the intercostal neurovascular bundle"; the bundle "runs high in the intercostal space" | "Intercostal arteries", "Costal groove", "The Ribs", "Intercostal space"      | at the rib's lowest point on its inner face, and 2.5 mm below it (judged), whichever is lower                                   |
| Between the internal and the innermost intercostal muscles; at the front, between the pleura and the internal intercostals; near the breastbone, in front of the internal thoracic artery                                                                    | "Intercostal nerves", "Intercostal space", "Muscles of the Thoracic Cage"     | on the rib's inner face; the muscles are not drawn                                                                              |
| The lower five supply the walls of the chest and the belly; the seventh ends at the xiphoid, the tenth at the navel                                                                                                                                          | "Intercostal nerves"                                                          | each ends where its rib, or its cartilage where BodyParts3D names it (the first seven), ends; the rest of the way is in `lacks` |

**How each is laid.** Out of its foramen, under its vertebra's pedicle, behind the back of the disk below: the point is the middle of the gap's height there, 13 mm out from the middle and as near the disk's back as the gap allows, clear of the two vertebrae, its own rib and the next rib's head by 1.5 mm every way. Then 10 mm out of it, straight out where that is clear, or up over the next rib's head, or forward of it, as little as it must. Then round under its rib: in half-planes out from the chest's middle every 6°, the rib's lowest point at its inner face, and below that and the artery as the table says, from 5 mm past the tip of the vertebra's transverse process, where the rib's tubercle rests. A point with no rib straight above it, where the rib's end turns, is not under it and is left out. So is one that comes back more than 10 mm (judged) nearer the foramen than the farthest before it: a half-plane that meets the rib again elsewhere, as one met the short twelfth rib's head again, and turned the subcostal nerve back on itself in a loop behind the vertebrae, until this rule. The first seven cartilages, turning in to the breastbone, come back at most 5 mm. Past the rib's end, the same is done under its cartilage. The checks the other courses have hold: no course runs through a bone, and every point said to be below a rib is. Where the spinal cord is drawn, in `nervous_system`, each nerve starts on the cord: its root is laid to the foramen as the brachial plexus's are, as straight as the way is clear of the vertebrae and ribs beside it, and from as high up the cord, up to 12 mm above the foramen (judged), each 3 mm out on its own side of the cord's middle (judged), so that the two sides' roots meet the cord and not each other, and every nerve the figure draws reaches the cord. The first is the smaller of the first thoracic nerve's two branches, the larger of which "leaves the thorax in front of the neck of the first rib, and enters the brachial plexus" ("Intercostal nerves"), so it leaves the plexus's T1 root where that comes out of its foramen, and the plexus's root is not drawn twice. The chest's figure draws no cord, and its nerves start at the foramina, the first where the T1 root comes out.

**The figure.** `intercostal_nerves` is the chest's right half seen from inside, from the left, the spine and the breastbone cut down the middle so the nerves show from their foramina on: the ribs, their cartilages, the halved vertebrae and breastbone, BodyParts3D's posterior intercostal arteries (the first, the second, the subcostal and the one mesh of the third to the eleventh), and the nerves. A view from outside, tried first, hid the nerves behind the ribs, as the groove does. The arteries are BodyParts3D's own meshes, and the lowest run on past the ribs' ends, toward the front, where the drawing's lines stop because the meshes do: the subcostal artery runs "along the lower border of the 12th rib" and on into the front of the belly wall ("Subcostal arteries"), and the lower nerves go on there too ("Intercostal nerves"), but the nerves are laid only as far as their ribs and cartilages go. It lacks the muscles between the ribs and the lung inside, the veins above the arteries, the nerves' branches to the skin, the lower nerves' way on into the wall of the belly, and the left side's. `nervous_system` draws both sides' nerves, and now lacks only the smaller branches, theirs among them.

FMA's classes of the four concepts the figures newly name, the intercostal nerve and the arteries, were added to the search's index (fma-classes.ts); the intercostal nerve, a branch of a spinal nerve, is now one a pinched nerve can be of.

**Questions.** Five were added, and, out of order, after the first drawing: where the nerves run, intercostal neuralgia, why shingles on the chest follows a band round one side, why a needle into the chest goes in just above a rib, and where an intercostal nerve block is given. Three find `intercostal_nerves` first. "Shingles" finds the chest's inside first: no condition table files shingles at these nerves, and no rule was added for it. "A needle above a rib" finds the chest's figures first, and has none of the figure's words. The measure finds 232 of 273 open questions first, from 230 of 268, and the blind questions' count stays as it was. One earlier question moved: "which spinal cord segment controls the arms" finds `nervous_system` first, before `spinal_cord`. Under the rule that a region asked is a place (above), `nervous_system` is of the arms and the chest, and draws the cord with the arms' roots and now the chest's nerves off it; drawn before that rule, it came second. Nothing was changed for it.

## 2026-12-19: the nerves of the hand's back and deep palm (#240)

The median and the ulnar nerves' palmar digital branches were laid; the back of the hand and the deep palm were not. BodyParts3D has no mesh of these nerves either, but it has their arteries: the dorsal digital arteries, one set of meshes a hand, and the deep palmar arch. So they are laid by landmark (scripts/body/courses-hand-nerves.ts), the six questions written first.

**Where they run:**

| What                                                                                                                                                                                                                                                                                                                                                                                                                            | Source                                                           | How it is laid                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The radial nerve's superficial branch "quits the artery about 7 cm. above the wrist", passes under the brachioradialis's tendon, pierces the deep fascia, and "divides into two branches": a lateral to the thumb's radial side, and a medial whose four digital nerves go to the thumb's ulnar side, the index finger's radial side, the sides the index and middle fingers share, and those the middle and ring fingers share | "Superficial branch of radial nerve"                             | its forearm course as it was, divided where it ends on the back of the wrist's thumb side; the medial branch over the first space between the metacarpals, halfway up them, then over the second and the third near the knuckles, 15% of the way up from the metacarpals' heads, each dividing in two there (judged)                                                                                                                                                                                                                                                               |
| The dorsal digital nerves "run with the dorsal digital arteries"                                                                                                                                                                                                                                                                                                                                                                | "Dorsal digital nerves of radial nerve"                          | in cuts square to each phalanx, the artery's section on that side, and 1.5 mm behind it (judged), so both show                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| They supply the "index finger, middle finger and lateral side of ring finger except the nail beds, which are supplied by proper digital branches of median nerve"; "the dorsal surface of the lateral three and half digits"                                                                                                                                                                                                    | "Radial nerve", Teach Me Anatomy "The Radial Nerve"              | to the end of the middle phalanx, short of the nail bed; the thumb's, to the end of its first phalanx                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| The ulnar nerve's dorsal branch "arises about 5 cm. proximal to the wrist", "passes backward beneath the Flexor carpi ulnaris", perforates the deep fascia, runs "along the ulnar side of the back of the wrist and hand" and "divides into two dorsal digital branches": to the little finger's ulnar side, and to the sides the little and ring fingers share                                                                 | "Dorsal branch of ulnar nerve"                                   | off the nerve 50 mm above the radius's lower end, which is taken as the wrist; round the ulna's inner side, 4 mm out, 25 mm above the wrist; over the back of the triquetral; over the fifth metacarpal, where it divides; the second over the fourth space near the knuckles, 15% of the way up (judged)                                                                                                                                                                                                                                                                          |
| It supplies "the dorsal surface of the medial one and a half fingers"; cut at the wrist, the palmar and superficial branches "are usually severed, but the dorsal branch is unaffected"                                                                                                                                                                                                                                         | Teach Me Anatomy "The Ulnar Nerve"                               | its digital nerves reach as far as the radial's (judged, as no source says)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| The deep branch lies "in a fibrous tunnel formed between the hook of the hamate and the pisiform", "passes between the abductor digiti minimi and the flexor digiti minimi brevis", "perforates the opponens digiti minimi and follows the deep palmar arch beneath the flexor tendons", and "ends by innervating the adductor pollicis"                                                                                        | "Deep branch of ulnar nerve", Teach Me Anatomy "The Ulnar Nerve" | off the ulnar nerve's side in the canal, beside the pisiform, halfway up it (judged; from higher up, only a sliver of it shows before the bone hides it), above where the superficial branch divides at the canal's end: three runs leaving one point would widen the nerve past it with a step, so it leaves as a root leaves the cord; between the pisiform and the hamate; between those two muscles; through the opponens; then with the arch, 2.5 mm above it and 1.5 mm toward the palm (judged), from a quarter of the way along it to 0.65, where the adductor's heads lie |

Between the hand's bones the nerves cross in the fascia, 4 mm behind the metacarpals' backs (judged). Where the arteries lie on the four fingers, they were measured: 4 to 5 mm to the side of the bone's middle, 2 to 3 mm toward the back, one each side, the length of the finger. The thumb has one, on its ulnar side; its radial side's nerve is laid where the others' arteries lie, 4.5 mm to the side and 3 mm back (judged, their mean), and a point that falls in the bone moves out toward its back. The deep branch's points on the arch start a quarter of the way along it: from its inner end, where the arch rises to the hook of the hamate, the course went back up and through the hook.

**The figures.** `hand_nerves` is the palm, with the median and the ulnar nerves, the ulnar's deep branch, the deep palmar arch, the pisiform and the hamate, and the hand's other bones; it lacks the palm's muscles, the band over the canal, the deep branch's twigs and the skin branches. `hand_nerves_back` is the back of the hand, with the two branches, the dorsal digital arteries and the bones; it lacks the tendons and veins on the back of the hand, and the twig by which the ulnar's dorsal branch joins the radial's at the middle and ring fingers. `hand_nerves` draws the median and the ulnar from the elbow down: it draws neither the plexus they come from nor where they part, and from there they would start at one point with nothing coming into it. Both are framed by the hand's bones and the pronator quadratus, which spans the forearm's last few centimeters, where the dorsal branch leaves. `arm_nerves` draws the two new branches; `arm_nerves_back` the dorsal one, the deep branch lying behind the hand's bones from there. `nervous_system` leaves the superficial branch's fingers out, as it leaves out the median's and the ulnar's: at a whole body's size they are threads.

**Questions.** Six were written before any drawing. "Which nerve gives feeling to the back of the hand" and "why an ulnar nerve cut at the wrist spares the back of the hand" find `hand_nerves_back` first. "The nerves of the hand" is answered by the two figures together, the palm's nerves seen from the front and the back's from behind, as the muscles' names are: both come first. "Why a tight watch strap can numb the back of the thumb" and "why a cyclist's hand goes numb on the handlebars" find the skeleton's and the hand's bones first, as neither names a nerve. "What the deep branch of the ulnar nerve supplies" finds `arm_nerves` first, which draws the branch too, small. The measure finds 235 of 279 open questions first, from 232 of 273, the earlier questions' answers as they were, and the blind questions' count stays as it was. FMA's classes of the concepts the figures newly name were added to the search's index; the ulnar nerve's dorsal branch, a part of it, is now one cubital tunnel syndrome can be of.

## 2026-12-19: what is asked for by name is where it is (#240)

**Why.** Once the nerves between the ribs were drawn, "which spinal cord segment controls the arms" found `nervous_system` before `spinal_cord`. The new nerves raised `nervous_system` a little, from 15.1 to 15.8; what put the cord within its reach, at 15.5, was the rule that a region asked is a place. The cord is filed under the neck and the back, so it lost what a subject is worth, 6, for not being of the arms. But the question doesn't look for it there. The arms are what it controls.

**The rule.** A figure with a place in the body, asked for by the whole of its own name, is what is asked about, wherever it is, so a region it isn't in no longer counts against it. What has no place of its own, as a blood clot, is still where the question puts it. A word of a condition's name is the condition's: "why a heart attack hurts in the left arm" asks for no heart, and finds the coronary arteries first, as before.

**What was measured.** Of the 279 open anatomy questions and the 692 of the species, one first answer moves:

| Rule                                                               | The spinal cord's question | The clot in the leg | Open anatomy questions found |
| ------------------------------------------------------------------ | -------------------------- | ------------------- | ---------------------------- |
| As it was                                                          | `nervous_system`           | the leg's veins     | 235                          |
| None counted against whatever is asked for by its name             | `spinal_cord`              | the clot            | 235                          |
| A whole body's figure counted as of no region                      | `nervous_system`           | the leg's veins     | 235                          |
| None counted against what is asked for by its name and has a place | `spinal_cord`              | the leg's veins     | 236                          |

A whole body's figure, filed under every region, was the other suspect. Counting it as of none moved no first answer: `nervous_system` meets "arms" by its own words, the brachial plexus being "the arm's nerves". So that was not built.

**On questions in neither set.** Of 28 written to try it, most naming a thing and a region, one first answer moves: "how the spine carries the weight of the head" finds the spine, where it found a porcupinefish. The brain, for "how the brain moves the arm", and the cord, for "what in the spinal cord controls the legs", rise to second, after `nervous_system`, which draws them with the limbs' nerves. A first form of the rule, without its line on conditions, put the heart before the coronary arteries for the heart attack that hurts in the left arm, which is why that line is there.

## 2026-12-19: the thumb's two nerves (#240)

The median nerve was drawn with one digital nerve to the thumb, along its outer side, and beside it the short branch to the muscles at the thumb's base, which is another nerve. The source gives two: of the median's proper palmar digital nerves, "two of these supply the sides of the thumb", and the nerves, "as they run along the fingers, are placed superficial to the corresponding arteries" ("Proper palmar digital nerves of median nerve").

Both are now laid with their artery, as the back of the hand's are. BodyParts3D has the thumb's own, the arteria princeps pollicis, with its two branches, one along each side. Each nerve takes its place from the artery's section in cuts square to the thumb's bones: at the metacarpal's head, a quarter and three quarters of the way along the first phalanx, and halfway along the last, 1.5 mm nearer the palm's skin than the artery (judged), so it lies over it. The inner nerve starts at the first phalanx: taken by the metacarpal's head too, it ran behind the knuckle, and from behind only a sliver of it showed. From there it crosses the web of the thumb, and is seen from both sides.

`hand_nerves`, `arm_nerves`, `arm_nerves_back` and `carpal_tunnel` draw them.

## 2026-12-19: the skin's layers (#240)

**Why this one.** Of the eleven open questions whose structure no figure drew, the skin's stands for the most that people look up: MedlinePlus files 63 topics under skin, hair and nails, against one to four each for the tonsils, the sinuses and the lymph nodes. One section serves nearly all of them. So `skin_layers` is drawn by a new component, `Skin` (skin.ts), composed from measurements, as the tooth is. Eleven questions were written before it.

**Two scales.** The epidermis of an arm is 0.07 millimeters thick and its dermis 1.2. Beside one another at their true thickness, the first is a thin line, and that is the point most drawings lose; but a line can't show a cell. So there are two drawings of the same skin: a block from the surface to the fat at one scale, and beside it the epidermis alone, twenty times larger, with lines from where it is in the block. Each has its own bar.

| What                                              | Measured                                                                              | Source                                                                                                                | Drawn                                                                    |
| ------------------------------------------------- | ------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| The dead outer cells                              | 0.024 mm on the arm                                                                   | Chirikhina and others, _Applied Sciences_ 2021, by ultrasound; the table gives no unit, and the text says millimeters | so, in some 15 rows                                                      |
| The living epidermis under them                   | 0.047 mm                                                                              | the same                                                                                                              | so                                                                       |
| The dermis                                        | 1.185 mm                                                                              | the same                                                                                                              | so                                                                       |
| The same, elsewhere                               | most skin's epidermis about 0.09 mm, the sole's 0.6                                   | Wikipedia, "Epidermis"                                                                                                | in the guide                                                             |
| The fat                                           | 9 to 18 mm on an adult's thigh, 17 to 22 on the belly                                 | Derraik and others, _PLoS ONE_ 2014, by ultrasound                                                                    | cut short at 1.1 mm, and said so                                         |
| The eccrine gland's coil and tube                 | 0.5 to 0.7 mm; 0.03 to 0.04                                                           | Wikipedia, "Sweat gland"                                                                                              | 0.6; 0.035                                                               |
| The apocrine gland's                              | 0.8 mm; 0.08 to 0.1                                                                   | the same                                                                                                              | 0.8; 0.09                                                                |
| A cell's way up                                   | about two weeks to the top of the granular layer, about four more across the dead one | Wikipedia, "Epidermis"                                                                                                | `rise` 0, 1 and 2                                                        |
| Where a hair's oil gland and muscle meet its root | the oil duct above 1 mm deep, the muscle near 1.8, in the scalp                       | Wen and others, _Frontiers in Cell and Developmental Biology_ 2021                                                    | in that order, shallower (judged: no measure of an arm's hair was found) |

The hair's depth and width, its muscle's, the ridges under the epidermis, the pigment cell's size and the number of its arms are judged. Both sweat glands are in one block, though the apocrine kind is in a few places only. It is hairy skin: Meissner's corpuscles are typical of hairless skin, so they aren't in it, and neither is the sole's clear layer.

**Beside Healing and Fever.** Both already draw skin as a thin section, and `Skin` takes its names, its colors and its order from them: the epidermis, the dermis, the loops and the vessels they rise from, the hair's root, the sweat gland, the fat. A test holds them to it. Measured, theirs are not to scale:

|           | Epidermis to dermis | Under the dermis                  |
| --------- | ------------------- | --------------------------------- |
| On an arm | 0.06                | the fat, then the muscle          |
| `Healing` | 0.13                | fat a fifth as deep as the dermis |
| `Fever`   | 0.23                | the muscle, with no fat between   |

They enlarge the epidermis to show what happens in it, a new layer creeping under a scab and a drop of sweat leaving its pore, and nothing said so. Now the guide to `Skin` does, for a story that goes from one to the other, and so do theirs and their assets' notes, for one that never does: the epidermis is drawn thicker than it is, so that what happens in it shows, and `skin_layers` has it true. The two drawings are as they were, since at its true thickness nothing in it could be seen; the versions without the note are kept.

**Filed as.** Its kind is "integument". Filed as "skin", it came first for a snake shedding its skin, for a shark's, and for how a tick holds on to yours: a kind's word counts as a figure's own name, and a person's skin is not every animal's, as one molar is not the teeth. "Skin cells" among its names put it before the membrane for "what is the skin of a cell made of", and was taken out. "Fish skin" still finds it first, before the fishes.

**Conditions.** 21 are filed at its layers and glands, each under an open ontology's term, 15 at a site its definition names: acne at the oil gland, melanoma, nevi and vitiligo at the pigment cell, boils at the hair follicle, heat rash at the sweat gland, scabies in the dead layer, hives and cellulitis in the dermis. 6 are marked as not said by the definition, psoriasis and eczema among them. No state of them is drawn. How deep a burn goes and where a tattoo's ink sits are to come, as depths in this block.

**The measure** finds 245 of 290 open questions first, from 236 of 279: the old question about the skin's layers, and eight of the eleven new. The other three lose by another word they hold: "what a hair grows from" finds an oak, for "grows" is what plants do; "what causes goosebumps" an antibiotic, the skin second; and "where a subcutaneous injection goes" Rh in pregnancy, whose anti-D is an injection by name, the skin second. Both sets of blind questions stay as they were.

No species' question moved. "How does oxygen get into cells" did at first, between the membrane and the sodium pump, which every rule scores alike; of two such entries the one whose title says more of what is asked now comes first (notebooks/assets.md), so one more drawing can't turn it over.

## 2026-12-19: how deep a burn goes (#240)

A burn's degree is a depth, so it is a state of `Skin` and no new drawing: `burn`, 0 to 4, goes down through both the block and the enlarged epidermis.

| `burn` | Degree                                | How deep             | Drawn at          | Looks, hurts and heals (Wikipedia, "Burn")                          |
| ------ | ------------------------------------- | -------------------- | ----------------- | ------------------------------------------------------------------- |
| 1      | first, superficial                    | the epidermis        | its base, 0.07 mm | red, painful; 5 to 10 days                                          |
| 2      | second, superficial partial thickness | the papillary dermis | 0.3 mm, judged    | red, a clear blister, very painful; 2 to 3 weeks, as a rule no scar |
| 3      | second, deep partial thickness        | the reticular dermis | 0.9 mm, judged    | yellow or white, pressure and discomfort; 3 to 8 weeks, scars       |
| 4      | third, full thickness                 | all of the dermis    | its base          | stiff, white or brown, painless; months, scars                      |

The source's fourth degree, into muscle and bone, is past the block's floor and isn't drawn. The color is the source's too: red, then pale, then brown.

**What the depths show.** The nerve's free endings lie in what 3 takes, which is why a deeper burn may hurt less. The hair's root lies below 2 and 3, and an outer layer grows back from its stem cells (Stone and others, _Frontiers in Pharmacology_ 2018), which is why those can heal from within and a third-degree burn only from its edges. Healing itself isn't drawn. The guide says little pain doesn't mean a light burn, and that nothing in it is advice.

**The blister** is the epidermis lifted off the dermis with fluid under it. How high it stands, 0.26 mm, is judged, and small for a blister, which can be centimeters across.

**Conditions.** Four are filed at the layers they reach, each under its own term, all from the terms' definitions: first-, second- and third-degree burns, and a burn of the skin.

**The measure** finds 250 of 295 open questions first, from 245 of 290: the five new. They were written after the states were first sketched, and before any search was tried on them. Four were found at once. "Why a deep burn doesn't hurt" found the leg's arteries, one of which is called deep, until `burn` was filed under "hurt" too, as a cavity is. No other answer moved.

## 2026-12-19: where a tattoo's ink sits (#240)

A tattoo is permanent because of where its ink is, so it too is a state of `Skin`: `ink`, 0 to 3, just done, healed, and decades on.

| What                                                                                                                               | Source                                                      | Drawn                                                            |
| ---------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- | ---------------------------------------------------------------- |
| Healed, the ink lies within cells of the dermis just under the epidermis, 0.070 to 0.095 mm down, seen in people with carbon black | Dobrowolska and others, _Journal of Clinical Medicine_ 2026 | the cells that hold it, in the enlarged drawing, at those depths |
| Macrophages hold most of it, fibroblasts and mast cells some                                                                       | the same                                                    | as one kind of cell, `inkCells`                                  |
| What is left in the epidermis is shed as it heals                                                                                  | Wikipedia, "Tattoo"                                         | `looseInk`, gone by 2                                            |
| Over decades the ink goes deeper, which blurs an old tattoo                                                                        | the same                                                    | 3, deeper and spread, by how much judged                         |

A cell that dies lets go of its ink and the next takes it up. That has been shown in mice only, and the guide says so. The needle's depth, 0.3 mm, is judged: the figures found for it were a tattooist's habit, not a measure. The grains are drawn far larger than they are, and the asset's notes say so.

`ink` beside `rise` tells the whole of it: what is among the epidermis's cells goes up and out with them, and what is under them stays.

**The measure** finds 254 of 299 open questions first, from 250 of 295: the four new. They were written before any search was tried on them, though after the first sketch. Three were found at once, and "why a tattoo is permanent" once `ink` was filed under "permanent": before, it found the lower teeth. The cells with the ink were first named as holding it, which put the skin before the tick for "how a tick holds on to your skin", so they are named as having it in them. No other answer moved.

## 2026-12-19: a pinched nerve in the neck (#240)

`neck_pinched_nerve` is the neck's twin of `herniated_disk`: the disk between C5 and C6 cut across from above, on the sixth cervical vertebra, with the spinal cord in its canal, both C6 roots, and the disk's soft center pushed out at its back corner against the right one. A pinched nerve in the neck is most often C6 or C7 ("Radiculopathy", Wikipedia, whose figures put C5–C6 first, then C6–C7), and the C6 nerve leaves above the sixth vertebra, so through the gap the C5–C6 disk lies in front of.

Everything in it is laid already: the vertebra and disk are BodyParts3D's, and the roots are the brachial plexus's own, from the cord out between the vertebrae, the left one the right's mirror. Two things differ from the low back's:

- In the neck a root leaves straight out to the side at about its disk's height, where in the low back it runs down past one disk to leave under the next. So the soft center comes out at the disk's back corner nearest the root, and as far as it, as the Merck Manual describes ("Cervical Disc Herniation") and as a C5–C6 disk lies against the right C6 root in a scan across the neck (Case Western Reserve University, "Herniated C5-6 Disk"); how far out it bulges and how wide it is are judged.
- The roots are drawn whole, not cut with the rest: above the cut they run from the cord across the disk's back corners to the gaps, which is where the disk meets them. The cord is drawn only within 25 mm of the cut; below, it bends back down the spine and would show behind the vertebra from above.

It says what it leaves out: the sac round the cord and the roots, each root's two parts, the ligaments, the artery up the vertebra's side holes, a bone spur, which can pinch a root there too, and the root's swelling.

The question that asked for it, "what a pinched nerve in the neck is", had expected a part, `nerve_root`, that no figure had; it now accepts the new figure and its root. Two more were written before it was drawn.

**The measure** finds 255 of 301 open questions first, from 254 of 299: the old one, which had found the brachial plexus. The two new ones lose. "What a herniated disc in the neck presses on" finds the spine first, by a hair, the new figure third; "why a slipped disc in my neck makes my arm numb" finds the skeleton, for "slipped" and "disc" are no word of the figure's, which says "disk". Adding "slipped disc" to the herniated disk's names moved neither, so it was left out. No other answer moved.

**What read wrong, and the fix.** Seen at a sheet's size, a first draft's cord did not read: drawn 9 to 11 mm wide, as the whole cord's course has it, it sat small in a canal the model draws wide, and both roots, which left it from its middle line, lay across it. Before the cord was kept to the stretch by the cut, its label ended beside the spinous process: the cord's lower course showed there as a second piece, behind the bone, and a leader ends on the piece nearest its label. The leader was right about the drawing, and the drawing was wrong. Three more changes:

- The cord is drawn as wide as it is in the neck, 13 mm ("Spinal cord", Wikipedia), the same along the short stretch drawn. It is drawn round, though it is a flattened oval; how flat has no source that can be opened.
- A root leaves the cord at its side, never its middle (`cordRoots`), for every root of the brachial plexus, so in every figure that draws the plexus's roots: where the vertebrae leave a root no way from the side, it leaves as near the side as they allow.
- The frame closes on the disk and the canal, where the soft center meets the root; the vertebra's sides and the roots run on past it.

Of the published figures only `nervous_system` changed: its arm roots now leave the cord at its sides, where they had lain across it. The version it replaces is kept.

## 2026-12-19: water on the knee (#240)

Water on the knee is fluid in the knee joint, held by the joint's capsule, the sleeve round it. No figure drew the capsule, so "what water on the knee is" found the knee with no part to point at. Two figures now draw it from the outer side, built from the knee's own bones in the Human Reference Atlas model, as the other knee figures are: `knee_capsule`, healthy, and `knee_effusion`, full of fluid, in one frame, so that one beside the other shows what the fluid does.

The capsule is a sheet drawn tight round the bones' ends and the menisci, from where it fastens on the thigh bone to where it fastens on the shin bone, and stood off them by what is in it.

| What                                                                                                                                                                                                                                                                                                                              | Source                                                                                          | Drawn                                                                                 |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Where the capsule folds back onto the bones, filled with fluid in twenty cadaver knees: on the thigh bone 64.7, 29.2 and 20.7 mm above its end at the front, middle and back of the outer side, 52.1, 16.2 and 20.8 on the inner; on the shin bone 14.5, 9.1 and 9.6 mm below its top on the outer, 9.2, 9.4 and 9.8 on the inner | Zibis and others, "Knee Capsule Anatomy: An MR Imaging and Cadaveric Study", _Diagnostics_ 2021 | the capsule's upper and lower edges, between the six points of each side, eased round |
| The front of it, highest, is the pouch above the kneecap, the bursa there, open to the joint in about 85% of people; swelling there is generally a sign of fluid in the joint                                                                                                                                                     | Wikipedia, "Suprapatellar bursa"                                                                | the pouch, swollen most                                                               |
| Fluid pushed under the kneecap lifts it, and pressed, it taps the bone beneath: the patellar tap, a test for water on the knee                                                                                                                                                                                                    | Wikipedia, "Patellar tap"                                                                       | lifted 7 mm off its groove, by how much judged                                        |

How far the capsule stands off the bones is judged: hardly at all when healthy, 16 mm in the pouch when full, and as it was at the sides and behind, where the recesses are smaller and the side ligaments lie outside it. Both figures are framed on the side ligament, which the fluid doesn't move; framed on the kneecap, as the other side views are, the lifted kneecap moved the frame and cut off the fibula.

The capsule is FMA's "Articular capsule of knee joint", so the conditions there find both.

**The measure** finds 260 of 304 open questions first, from 255 of 301. "What water on the knee is", which had found the knee with no part, now finds `knee_effusion`; "why my knee is swollen with fluid" and "the capsule of the knee joint", written before either was drawn, find theirs, and so does "the fluid inside the knee joint", added once the fluid was drawn. Another figure comes first for 36. No other answer moved.

**What read wrong, and the fix.** Side by side, the first draft's two figures did not read as a before and after. The capsule was one opaque pale shape over the condyles that read as another bone, the fluid was not drawn, and the pouch's swelling was too small to see. Now:

- **The fluid is drawn**, as a part of its own, `joint_fluid` (FMA's "Synovial fluid of knee joint"), in the blue the brain's fluid is drawn in. It fills the capsule and is drawn behind everything else, so it shows wherever no bone, tendon or ligament lies over it: in the pouch, behind the lifted kneecap, and at the joint's edges.
- **The capsule is its thin wall round the fluid**, 1.5 mm thick (judged), drawn over the thigh bone and the shin bone where it fastens across them, so the bones show within it and its edges show where it fastens. A part drawn round another (`round`) can now be drawn over named parts too, around the whole of what it goes round as drawn behind them (`over`).
- **The pouch above the kneecap rises and swells.** Full, it reaches 50 mm above the kneecap's upper pole: the study the capsule's edges are taken from counts an effusion large when it reaches more than 5 cm above that pole, or more than 1 cm behind it, in the pouch. It stands 16 mm off the thigh bone at most (judged, past that 1 cm). Healthy, it lies 1 mm off the bones, collapsed, and stops at the capsule's measured edge.
- **Behind the kneecap the fluid reaches as far as it lifts it**, so the kneecap floats on it, where a first draft left a gap of bare page between them. At the sides and behind it stands 3 mm off the bones, and 1 mm when healthy, both judged: the side ligaments hold it in there.
- **The quadriceps tendon lies over the pouch**: where the pouch stands farther forward than the tendon runs, the tendon is pushed forward over it, its middle 6 mm in front of the pouch (judged: half its thickness, the capsule's wall and a little room).

The capsule's label now ends on the capsule, and the fluid has its own. Both figures keep their one frame.

## 2026-12-19: what a part's name says of it in brackets (#240)

A part's name with a bracket that has an article or a pronoun in it, "Diaphragm (the breathing muscle)", "Flexor digitorum superficialis (bends the fingers)", "Right transition zone (which grows with age)", says in the bracket what the part is or does. Search filed the bracket as the part's name, so the gullet's figure was, whole, the part asked for in "how does breathing work with the diaphragm", and came first. The bracket is now filed with what is said of the part, as a clause after "which" is; a bracket with no article, "(gullet)", is another name and stays one (`nameAndClause`, notebooks/assets.md, "The search, by rule"). The open anatomy questions are as they were, 254 of 299 found; the held out fall from 28 to 27 of 48, by one question that isn't read. The species' held out rise from 32 to 33 and the blind questions' from 15 to 16.

## 2026-12-19: an airway in asthma and COPD (#240)

What asthma and COPD do to an airway was among the questions asked most by someone who hadn't seen the library, and the library had only the airways' tree, whole. `Airway` draws a small bronchus cut across, in the air sacs round it, and beside it a piece of its wall twenty times larger, cell by cell. At true thickness the lining is a line, and its cells can't be seen; enlarged alone, the wall can't show that the airway narrows. So both are drawn, joined by the lines between them, each with a scale bar.

It is composed from measurements, not drawn from a scan:

| What                                                                                                                                                                              | Source                                                                                          | Drawn                                                                                                              |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| The wall is normally 10 to 20% of a bronchus's width; its lining of ciliated and goblet cells, the muscle under it, the glands, and cartilage in plates round the smaller bronchi | Wikipedia, "Bronchus"; Jennings and Premanandan, _Veterinary Histology_, for the layers         | a bronchus 2 mm in radius inside, its wall 12% of its width; its size and the share of each layer judged           |
| The membrane under the lining, 4.77 µm thick in people without asthma, 6.2 and 6.77 in two groups with it                                                                         | Bazan-Socha and others, _Int. J. Mol. Sci._ 2021                                                | 4.77, and 6.5 in asthma                                                                                            |
| Cilia 7 µm long in the upper airways to 4 in the narrower; the mucus on them 2 to 5 µm deep                                                                                       | Adivitiya and others, _Biology_ 2021                                                            | 6 µm, under 4 of mucus                                                                                             |
| In asthma the muscle contracts and in time thickens, the tissue under the lining swells, mucus is made in excess, and eosinophils gather                                          | Wikipedia, "Asthma"; Merck Manual, "Asthma"                                                     | the counts below; how much is judged                                                                               |
| The Reid index, the glands' depth over the wall's from the lining to the cartilage: under 0.4 normally, over 0.5 in chronic bronchitis                                            | Wikipedia, "Reid index"                                                                         | 0.36, and 0.52 with bronchitis                                                                                     |
| Emphysema breaks down the air sacs' walls; a sac is 200 to 500 µm across                                                                                                          | Wikipedia, "Pulmonary alveolus", "Chronic obstructive pulmonary disease"                        | sacs 230 µm across, run together in eight places, with stubs of their walls left; the places and their size judged |
| That damage is irreversible                                                                                                                                                       | Bentaher and others, _Biomedicines_ 2025; Merck Manual, "Chronic Obstructive Pulmonary Disease" | it is the same at every count after it                                                                             |
| A reliever, inhaled, relaxes the airway's muscle, typically within 15 minutes, for two to six hours                                                                               | Wikipedia, "Salbutamol"; MedlinePlus, "Asthma: quick-relief drugs"                              | the muscle's ring back to its width between attacks; nothing else changed                                          |
| A preventer, an inhaled steroid, lowers the inflammation, eosinophils among it; symptoms improve in one or two weeks, and the full effect takes at least a month                  | Barnes, _Pharmaceuticals_ 2010; Wikipedia, "Asthma"; MedlinePlus, "Asthma: control drugs"       | the swelling, the eosinophils and the mucus down by some nine tenths, judged                                       |
| In COPD the limit on airflow is not fully reversible: emphysema's share of it isn't, and the muscle's spasm is; inhaled steroids improve lung function little                     | Wikipedia, "Obstructive lung disease"; Merck Manual; Barnes                                     | the open airway about 9% larger in area with a bronchodilator, judged; no preventer step                           |

`asthma` goes from 0, healthy, through 1, the thickened wall between attacks, 2, an attack, and 3, a reliever, to 4, weeks of a preventer. `copd` goes from 0 through 1, chronic bronchitis, and 2, emphysema round it, to 3, a bronchodilator.

**The two differ in kind, not in degree.** In asthma the airway is narrowed by its muscle, its swelling and its mucus, in a lung that is whole, and an inhaler undoes most of that. In emphysema the walls between the air sacs are gone, and nothing puts them back. So the lung round the airway is the same at every count of `asthma`, and what `copd` destroys stays destroyed at its inhaler; the tests hold both. They are two diseases with two mechanisms, so giving both at once is refused, though one person can have both.

**The two inhalers are two steps, because they do two things.** The first draft had one, "the inhaler", which relaxed the muscle and cleared most of the mucus with it: no reliever does that. Now a reliever lets the muscle go and leaves the swelling, the eosinophils and the mucus as the attack left them, and a preventer calms those. No source read measures how much of the mucus or the swelling a preventer clears, so that is judged. Neither thins the muscle or the membrane: the wall's remodeling answers only in part to inhaled steroids, and over months, which is past where the count ends.

Emphysema also lets the bronchioles fall shut on breathing out, for want of the walls that held them open (Merck Manual). This is a bronchus, held open by its cartilage, so that isn't drawn.

In an attack the membrane under the lining is not stretched or shrunk: the muscle's ring shrinks by 30%, judged, and the membrane's length, kept, folds into it. That is why the airway closes to a star, and it is drawn from that rule, not as a shape. The wall thickens inward, as the cartilage round it is stiff.

It was first 9.3 units tall in a view 9 tall, so no story could place it whole; its own test, that nothing is wrong at any count, found it. It is drawn at 0.74 of that.

It leaves out the artery that runs beside a bronchus, and the nerves.

The enlarged piece was first thirty times larger, and an attack's swollen tissue pushed the muscle past its bottom edge, so that the muscle looked thinner in an attack than in health. At twenty times, every layer is whole at every count.

**The bronchus's own name is a part**, so that what is filed at the bronchus finds it. COPD was filed at the lung alone; the Disease Ontology defines it as "a chronic and progressive disorder of small airways in the lungs", so it is filed at the airways as well. Its first seven questions were written after the first sketch of this figure, and the three on the inhalers and emphysema after the redraw, not before it.

**A bronchodilator in COPD opens the airway a little, and the lining stays folded.** None of the sources opened gives how much wider a bronchus gets, only that the narrowing is incompletely reversible, so the share is judged. At first only the muscle's tone narrowed the airway in COPD. The lining doesn't stretch, so taking the tone off left it with nothing to fold over, and the airway was drawn round again, as an asthma attack's is with a reliever. Now chronic bronchitis's scar thickens the loose tissue under the lining, which no inhaler undoes, and folds it as well. Taking the tone off eases the folds, from 0.09 to 0.05 mm, and the open lumen grows about 9% in area, where asthma's reliever more than doubles it. The test holds the gain between 5 and 15% and the folds still there.

**The sheath round the bronchus is 0.2 mm deep, judged.** At 0.08 mm a label's dot couldn't sit on the wall outside the cartilage, so its leader moved inward and ended on a mucus gland, which read as naming the gland. At 0.2 mm it ends on the wall, outside the plates or between a plate and a gland.

**The lung is drawn round the bronchus, not in it.** The air sacs were first drawn inside the bronchus's part, and a label for the bronchus then pointed at them. A label points anywhere in its part, so a part holds only what its name covers.

**A figure's plain names leave out its kind's own word.** One that people call by its kind's word alone stands for the kind, and gains half a point on every question, so that "cell" finds an animal's cell. This is the only one of the kind "airway", and while "airway" was among its plain names it came before the gut's lining for "basement membrane". It is still found by "airway", which is its kind and in its name.

**The measure** finds 265 of 314 questions (it was 260 of 304): ten are new, and five of them are found. "What emphysema does to the lungs" takes this figure as well as the alveolus, as it draws it.

Five of its questions are answered by another figure first: the airways' tree for an asthma attack, COPD and chronic bronchitis, and for "why an inhaler can't cure COPD" and what goblet cells do, the segmental bronchi and the gut's villus. For the first four the reason is one, and it is general. A figure that draws where a condition happens gains by how much of its drawing that place is, and a part's share of the drawing is measured for the body's figures and not for the components', so a component gains nothing for being about the place, however much of it it is. The words of this figure can't mend that. It is left as it is, since it would be a rule of the ranking, and one to judge over every component.

## 2026-12-19: the menstrual cycle (#240)

How the menstrual cycle works was among the questions asked most by someone who hadn't seen the library, which had the organs but nothing that happens in them. Its questions were written before it was drawn. `MenstrualCycle` draws one uterus, one tube and one ovary from the front, beside a chart of the four hormones and the lining over 28 days, and `day` moves all of it at once: what the chart says and what the organs do are one state, so a story can't set them against each other.

| What                                                                                                                                                                                                                                                | Source                                                           | Drawn                                                              |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------ |
| A cycle is 21 to 35 days, 28 in the median; bleeding lasts 2 to 6; the egg is let go about day 14, 10 to 12 hours after LH's peak; estrogen peaks about day 13; the egg lives 24 hours or less                                                      | Wikipedia, "Menstrual cycle"                                     | 28 days, 5 of bleeding, day 14, 11 hours, a day                    |
| The order of it: several follicles start and one goes on, the surge, the corpus luteum, and with no pregnancy the hormones fall and the lining's top layers are shed; cycles of 24 to 38 days, 4 to 8 of bleeding, 10 to 12 hours from surge to egg | Merck Manual, "Menstrual Cycle"                                  | the same order; 5 days of bleeding and 11 hours are in both ranges |
| Progesterone is at its peak 6 to 9 days after LH's                                                                                                                                                                                                  | Castellanos-Mendoza and others, _Front. Sports Act. Living_ 2023 | day 21                                                             |
| The lining is 1 to 4 mm thick in the period, 4 to 8 as it grows, 7 to 14 after the egg is let go                                                                                                                                                    | a figure's caption in _Life_ 2025, 15(2), 256                    | 2, 8 and 11.5 mm                                                   |
| The leading follicle is 22.3 to 30.3 mm across the day before it opens, in four cycles                                                                                                                                                              | _Medicina_ 2024, 60(8), 1207                                     | 23 mm                                                              |
| The corpus luteum is under 2 to 5 cm across                                                                                                                                                                                                         | Wikipedia, "Corpus luteum"                                       | 2 cm                                                               |
| The uterus is 7.6 cm long and 4.5 broad, the ovary 3 by 1.5                                                                                                                                                                                         | Wikipedia, "Uterus", "Ovary"                                     | at one scale with the follicle and the lining                      |
| Sex can lead to a pregnancy on the day the egg is let go and the five before it                                                                                                                                                                     | Bouchard and others, _Front. Med._ 2017                          | days 9 to 14, marked                                               |

When each hormone peaks is measured; the curves between, and how high the lesser rises stand, are judged, and each is a share of its own peak, as the four are measured in three units. FSH alone is a share of LH's peak, since those two share a unit: drawn to its own, its surge looked the equal of LH's, which is the one that opens the follicle.

Two things are not at scale. The egg is a tenth of a millimeter, under a hundredth of a unit here, and is drawn larger, and the tube shorter than its 10 to 14 cm.

The period ends one cycle and begins the next, so the last day is drawn going into the first: the corpus luteum pales to a scar, the next follicles start, and the scar fades in the new cycle.

"Why my period is late" is written down as a question it doesn't answer: a late period is mostly a late egg, and no drawing of a cycle on time shows that.

**The fertile days are named as people say it.** "When in my cycle I can get pregnant" found cellular respiration first, by "cycle", the citric acid cycle's, because the chart's band was named "the days sex can lead to a pregnancy" and "pregnancy" is not "pregnant". It is "the fertile days, when sex can make you pregnant" now.

**The measure** finds 273 of 321 questions (it was 265 of 314): seven are new, and all seven are found; "how ovulation works" takes this figure as well as the reproductive organs. "Why my period is late" is not among them, as said above.

## 2026-12-19: a baby growing in the womb (#240)

How a baby grows, and what an ultrasound shows, were asked together by someone who hadn't seen the library. `Pregnancy` draws the mother from her left, cut down the middle, with everything in her at one scale from week 8 to week 40, and beside her the ultrasound's picture of the same baby. The questions were written before it was drawn. The scan is drawn from the same shapes as the baby, so what it measures is what was drawn.

| What                                                                                                                                                                                                    | Source                                                                                                                        | Drawn                                                                      |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| The head across and round, the belly round, the thighbone and the upper arm, week by week from 14                                                                                                       | Kiserud and others, the World Health Organization's fetal growth charts, _PLOS Medicine_ 2017, tables 6 to 10                 | the medians                                                                |
| Crown to rump, 7 to 14 weeks, from the days of the pregnancy                                                                                                                                            | Wikipedia, "Crown-rump length", its dating formula                                                                            | week 12, 55 mm; held to 2%                                                 |
| The womb's top is level with the pubic bone at 12 to 14 weeks, the navel at 20 to 22, the tip of the breastbone at 36, then comes down                                                                  | Wikipedia, "Fundal height"; Merck Manual, "Physical Changes During Pregnancy", for the navel at 20 and the rib cage at 36     | set by those landmarks                                                     |
| The placenta is 22 cm across and 2 to 2.5 thick at the end; the cord has two arteries and one vein                                                                                                      | Wikipedia, "Placenta"                                                                                                         | 22 by 2.3; one red, two blue                                               |
| Oxygen and food cross the placenta from mother to baby and waste back, and the two bloods don't run together; the waters give the baby room and protect it                                              | Wikipedia, "Placenta", "Amniotic fluid"; Merck Manual, "Stages of Development of the Fetus"                                   | the cord between the baby and the placenta, the baby in the fluid          |
| 95% of babies are head down at term                                                                                                                                                                     | Wikipedia, "Cephalic presentation"                                                                                            | head down from week 19                                                     |
| The head engages, its widest part into the pelvis, which is the baby dropping: by 36 weeks in a first pregnancy, or later, or in labor; two to four weeks before birth; turned to the side as it enters | MedlinePlus, "Your baby in the birth canal"; Wikipedia, "Cephalic presentation", "Fundal height", "Presentation (obstetrics)" | dropping from 36 to 38 weeks; its head 5 mm (judged) from the cervix after |
| The waters: 25 mL at 10 weeks, 400 at 20, 800 by 28; most at 34 weeks, 800, and 600 at 40                                                                                                               | Wikipedia, "Amniotic fluid"; MedlinePlus, "Amniotic fluid"                                                                    | held from 34 weeks, below                                                  |
| On a scan fluid is dark; the dating scan measures crown to rump, the later one the head                                                                                                                 | Wikipedia, "Obstetric ultrasonography"                                                                                        | to week 14 its length is read; `scan: "head"` reads its width              |

**The baby is held in the waters, and the womb between her bones.** The first draft checked only that the box round the baby was in the box round the womb, and near term its hands crossed her spine and its head the pubic bone. Now the womb's outline gives way to both bones, and the tests take every week and every point: the baby at most 2 mm outside the waters (8 while it turns crosswise, when it is as long as the womb is deep and is drawn foreshortened for lying partly across her), and the womb clear of the pubic bone and the spine.

Judged: the trunk's length, set so that crown to rump comes to the formula's; every size before week 14, scaled to that length; the placenta before the end; when the baby turns, which is really any time, and here is between weeks 15 and 18; and how deep the womb is from front to back. The cord is 55 to 60 cm long and is drawn with one loop of it.

The scan looks closer at a small baby and shows only the head and chest of a large one, as a real one does: past about week 22 the whole baby doesn't fit one picture.

**The head drops, and the waters fall.** The first version left the head floating over the brim to week 40 in a pool of water well above the cervix. At term the baby fills the womb, the waters are fewer, and in a first pregnancy the head has usually dropped into the pelvis against the cervix, engaged, which is what people call the baby dropping. It now drops between weeks 36 and 38. Seen from the side the head is 12.2 cm long at 40 weeks, longer than the drawn pelvis is deep (10.8 cm from the pubic bone to the spine), and a real head enters turned to the side; so as it drops it turns, her middle cuts it across its width, the measured 9.6 cm, and its nod is seen end on. The womb's lower part rounds to hold it, with a thinner wall there, and gives a little further over the pubic bone. The head's lowest point is 5 mm from where the waters meet the cervix, which is judged; the test holds it under a centimeter from week 38 and over 10 cm at 36, and the head's middle no more than 5 mm over the top of the pubic bone at 40. The baby, dropped, is drawn along the womb at nearly its whole length, where it was drawn foreshortened before.

The waters seen round the baby, the womb's space less the baby, now fall from 34 weeks as their measured volume does, a cut's area going as the two-thirds power of a volume: 0.96, 0.89 and 0.83 of week 34's at 36, 38 and 40 weeks, against 0.96, 0.87 and 0.83 measured, held to 0.05, and less in every week. The womb's depth from 34 weeks is set for that, and its top comes down 1 cm from 36 weeks to 40 rather than 4, since a deeper womb would push her belly out of the figure's box. Before 34 weeks the waters drawn still grow with the womb: the measured plateau from 28 weeks is not held, as week 30 was right as drawn and is unchanged.

**The baby is flat.** It was first drawn with a darker line round its trunk, head and feet and a darker rim under each limb, which the flat figures' test refuses unless an outline is asked for. Now each limb is one shape in one tone, the far ones a step darker than the body and the near ones a step lighter, so that an arm still reads over the trunk; and `outline` draws the cartoon line, as for every other figure.

**The waters are named as people say it.** "What the water that breaks is" found the water bear first, so the amniotic fluid is "amniotic fluid, the waters that break" now. Named "the waters that break before birth" it also took "how a baby gets food before birth" from the placenta's figure, by "before birth", which is no word of the waters, so it stops at "break".

**The measure** finds 280 of 330 questions (it was 273 of 321): nine are new, and seven are found. "What the placenta does" finds the placenta's own figure first, a fair answer. "Why a baby turns head down before birth" finds the eye's muscles: this figure turns its baby at weeks 15 to 18, when a baby may still lie any way, and it has no motion for turning, as a drawing of so early a turn doesn't show why babies turn before birth. Turning it later, between weeks 22 and 26, was tried: the baby, head up through week 22 and crosswise as it turns, stood out of the waters by as much as 15 millimeters. Laying it again for a late turn is left for later. "What it means when the baby drops" was added with the drop and finds this figure, by the motion for it: "drop", "engaged" and "lightening" set week 38, which the drawing shows as the head in her pelvis. Before the motion "the baby dropping" found the bull kelp first.

## 2026-12-20: sleep through a night (#240)

Why we sleep and why we dream were among the questions asked most by someone who hadn't seen the library, and nothing in it drew sleep. `Sleep` draws a night as a hypnogram, eight hours from lights out with the stage at each minute, and under it six seconds of what an EEG shows in each stage. `hour` follows the night: the hypnogram drawn up to it, the rest faint, and the stage it is in picked out among the traces.

The night is one example, judged, and laid to what is measured; `sleep.test.ts` holds every row of this table:

| What                                                                                                                                                         | Source                                                                                            | Drawn                                                                                        |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| In a young adult N1 is 2 to 5% of sleep, N2 45 to 55%, N3 13 to 23% and REM 20 to 25%                                                                        | Merck Manual, professional version; Lan and others, _Frontiers in Psychiatry_ 2026 (N3 15 to 20%) | 3.6%, 53.2%, 18.7% and 24.5% of 449 minutes asleep                                           |
| Asleep within 20 minutes                                                                                                                                     | Wikipedia, "Polysomnography"                                                                      | 16 minutes                                                                                   |
| A cycle 70 to 120 minutes, about 90; five in seven or eight hours, the middle two longer than the first and the fourth                                       | Wikipedia, "Sleep cycle", "Sleep"; Merck Manual                                                   | five, of 83, 91, 99, 87 and 89 minutes, judged within them                                   |
| The first REM about 70 minutes after falling asleep and about 15 long; REM lengthens to about 25 late in the night                                           | Wikipedia, "Rapid eye movement sleep"; Merck Manual                                               | the first at 70 minutes, 13 long; then 18, 23, 26 and 30                                     |
| Deep sleep 70 to 90 minutes a night, mostly in the first two cycles                                                                                          | Wikipedia, "Slow-wave sleep"; Merck Manual                                                        | 84 minutes, 74 of them in the first two cycles and 10 in the third                           |
| Awake with the eyes shut, alpha, 8 to 12 Hz                                                                                                                  | Wikipedia, "Alpha wave", "Electroencephalography"; Sandhu and others, arXiv 2611.18434            | 10 Hz, waxing and waning                                                                     |
| N1, theta, 4 to 7 Hz                                                                                                                                         | the same                                                                                          | 5.5 Hz, with 3.6 and 7                                                                       |
| N2, sleep spindles of 11 to 16 Hz for 0.5 to 1.5 s, and K-complexes, a negative peak over 100 µV, then a positive one at 350 to 550 ms and a negative at 900 | Wikipedia, "Sleep spindle", "K-complex"; Merck Manual                                             | a spindle of 13 Hz for 1.1 s; a K-complex of 125 µV down, 62 up at 500 ms and 18 down at 900 |
| N3, delta waves under 2 Hz and over 75 µV from peak to peak                                                                                                  | Wikipedia, "Slow-wave sleep"; Sandhu and others                                                   | 0.9 Hz with 1.6 and 0.55, some 200 µV from peak to peak                                      |
| REM, low-voltage, fast and mixed, with sawtooth waves of 2 to 6 Hz                                                                                           | Merck Manual; Sandhu and others                                                                   | small waves of 6.5 and 9.5 Hz, and a burst of sawtooth waves at 3 Hz                         |
| A scalp EEG is 10 to 100 µV                                                                                                                                  | Wikipedia, "Electroencephalography"                                                               | how large each wave is but N3's and the K-complex's, judged within it                        |

The traces are composed from those numbers, not recorded, and drawn negative up, as an EEG is: the K-complex's large negative peak rises. Each has a little fast activity under it, judged, as every real one has.

**What it can't show.** Why we sleep is not settled, and the guide has the story say so. What is measured is what it can point to: growth hormone released most in deep sleep, and sleep helping to fix memories. The most vivid dreams are in REM, by one estimate four in five of them, and the night's REM is mostly in its last hours, which is why dreams come more toward morning. What dreams are for is not known. A real night varies, and older people sleep less deeply; this is one healthy young adult's.

**A word on a motion.** "Dream" sets the hour to the last REM, where REM's waves are picked out: the drawing shows where in the night dreams come. No other word names a place in the night that the drawing shows.

**Questions.** Eight were written before any drawing. All eight find `sleep_stages` first. "Why I dream more toward morning" first found the lungs' air sac first, as the figure's plain names had "dreaming" and not "dream"; with "dream", "dreams", "why we sleep" and "why we dream" among them, it finds this. The measure finds 301 of 338, from 293 of 330. Of the blind questions, "Why do we have to sleep?" and "Why do we dream?" find it first. "Sleep" alone is not among its plain names, so that a question of what an animal does asleep goes to the animal; "Why do bats sleep upside down?" still found it before the bats, and "sleep" now sets a bat's `roosting` mood, which draws it hanging where it sleeps (notebooks/assets.md). Its name's "stages" took two species questions, "stages of meiosis" and "polyp and medusa stages": its title and plain names no longer say "stages", which gives back the first, and "stage" and "stages" now set a jellyfish's `stage`, which draws its life's stages, which gives back the second. The species' open questions stay at 728 found first.

## 2026-12-20: an MRI scanner and a CT scanner (#240)

How CT differs from MRI, and how an MRI scan works, were each wanted by two kinds of asker who hadn't seen the library. `Scanner` draws the two side by side, each doing what it does. CT end on: the X-ray tube and the detectors across from it turn round the body together (`turn`), and under it what the detectors read at that angle. MRI cut along its length: the magnet, cooled by liquid helium, its gradient and radio-frequency coils, the body lying in the bore, and the protons of a spot in it enlarged. `spin` takes them through MRI's steps: 0 out of the field, every way; 1 lined up in it; 2 tipped across it by a radio pulse; 3 relaxed again, having given back their signal. `show` draws one alone, in its own place.

What it draws, and where each is from; `scanner.test.ts` holds what can be held:

| What                                                                                                                                                                    | Source                                                                                                                     | Drawn                                                                                                                          |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| CT: an X-ray tube and a row of detectors across from it turn round the body in a ring, the gantry; a computer makes slices from how much each ray was weakened          | Merck Manual, both versions; MedlinePlus; Wikipedia, "CT scan", "Operation of computed tomography"                         | the tube and 28 detectors across from it, turning together; a reading for each, the ray's length through the body              |
| Bone weakens X-rays most: water 0 Hounsfield units, cancellous bone about +400, the skull up to +2000                                                                   | Wikipedia, "CT scan"                                                                                                       | the ray through the spine read as 2.6 times as much soft tissue, judged within those                                           |
| An abdomen CT's dose is about 385 chest X-rays'                                                                                                                         | Merck Manual, professional version                                                                                         | said in the guide, not drawn                                                                                                   |
| MRI: in a strong field the body's protons line up; a radio pulse tips them out of line; as they go back they give off a signal a coil picks up; no X-rays               | Merck Manual, both versions; MedlinePlus; Wikipedia, "Magnetic resonance imaging", "Physics of magnetic resonance imaging" | protons every way out of the field, lined up in it, tipped across it by the pulse, and a signal back to the coil as they relax |
| Their going back is two things: back along the field (T1) and out of step across it (T2); in soft tissue T1 is about a second and T2 tens of milliseconds               | Merck Manual, professional version; Wikipedia, "Physics of magnetic resonance imaging"                                     | the signal gone, out of step, well before the arrows are back along the field; T1 drawn 2.5 times T2, judged                   |
| Most magnets are superconducting, cooled by liquid helium to 4 K; most clinical fields are 1.5 T, from 0.2 to 7; hydrogen's protons turn at 42.58 MHz in a field of 1 T | Wikipedia, both                                                                                                            | the magnet and its helium; the signal drawn slowed some ten million times                                                      |

Judged, and said so in the asset's notes: the machines' sizes; the body, an abdomen and its spine cut across in CT and lying along the bore in MRI; seven protons standing for billions, of which only a few per million more line up with the field than against it.

**What it can't show.** A CT's slices are made by a computer from the readings at every angle; the drawing shows the readings at one angle, not the sum. An MRI scan picks out where each signal came from by the gradient coils, which are drawn and named but not shown at work.

**Words on motions.** "Turn" and "rotate" set CT's `turn`; "pulse" tips the protons, and "signal" and "relaxation" let them go back. Each names a step the drawing shows. The protons drawn at rest are already lined up, so no word sets that.

**Questions.** Eight were written before any drawing. Seven found `mri_scanner` first at once. "What T1 and T2 relaxation are" found the thoracic spine, by its vertebrae T1 and T2; the drawing showed both relaxations at one rate, which is not what they are, so it now draws T2 faster than T1, and "T1 relaxation" and "T2 relaxation" are among its plain names; it finds this first, and "T1 vertebra" still finds the spine. The measure finds 309 of 346, from 301 of 338. Of the blind questions, "How does CT imaging differ from MRI?" and "How does an MRI scan work?" find it first.

## 2026-12-20: acid reflux (#240)

What acid reflux is doing in the esophagus was asked by someone who hadn't seen the library, and the digestive figures had the gullet and the stomach but not the ring of muscle between them, nor anything moving through it but food. `acid_reflux` is a figure of the same BodyParts3D meshes, no second stomach: the gullet's foot, the lower esophageal sphincter (`les`), and the stomach, from the front, with the skeleton behind. Its motion, `reflux`, takes six counts: 1 the ring has opened when it should be shut, and acid has come up the gullet; 2 it is down and the ring shut; 3 an antacid has neutralized the acid where it lies; 4 that has worn off and the stomach has made more; 5 a proton pump inhibitor has stopped most of what the stomach makes; 6 the ring opens again, and little acid comes up. The acid and what an antacid has made of it are dots, keyed `acid` and `antacid`, as the stomach's meal is.

| What                                                                                                    | Source                                                                                                         | Drawn                                                                                                                                      |
| ------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| The lower esophageal sphincter is 2 to 4 centimeters long; measured on MRI, 2.78                        | Lu and others, _Sensors_ 2014 (MDPI); Halder and others, _Frontiers in Physiology_ 2023                        | the gullet's last 3 centimeters, cut from its mesh at that height (`parted`, with the two texts as its `after`; `body.test.ts` holds both) |
| It is a ring of muscle, FMA's gastroesophageal sphincter (FMA14915, UBERON:0004550)                     | EBI OLS; Wikipedia, "Lower esophageal sphincter"; TeachMeAnatomy, "The Oesophagus"                             | its own part, in muscle's red                                                                                                              |
| In reflux it opens, or is weak, when it should be shut, and the stomach's acid comes up into the gullet | Merck Manual, both versions, "Gastroesophageal Reflux Disease"; MedlinePlus, "Gastroesophageal reflux disease" | the ring widens, and the gullet just above it, by half again; acid rises in two files                                                      |
| Reflux is told by a pH probe 5 centimeters above the sphincter                                          | Wikipedia, "Esophageal pH monitoring"                                                                          | the acid reaches 5 centimeters above the ring                                                                                              |
| An antacid neutralizes acid already made, and does not stop its making                                  | Wikipedia, "Antacid"                                                                                           | the acid's dots turn to the antacid's, and the acid comes back                                                                             |
| A proton pump inhibitor blocks the stomach's H+/K+ ATPase, up to 99% of its acid, for a day or two      | Wikipedia, "Proton-pump inhibitor"                                                                             | four dots in five gone and not made again; judged, so that what is left shows                                                              |

Judged, as the stomach's meal is: how many dots, how wide the ring opens, and when each moves.

**What it can't show.** The linings, where acid does its harm, and the burning, which is felt. The diaphragm, whose gap the gullet passes through at the ring: drawn behind and faint it showed nowhere, and before it, it hid the ring, so it is left out and said to be. A hiatal hernia, which no mesh draws.

**Words on the motion.** "Reflux", "heartburn", "antacid", "neutralize" and "PPI" find it: each names what a count draws.

**The figure's frame.** It first framed the gullet 95 millimeters above the ring and the stomach; the stomach was 81% of it, and "why does milk upset some people's stomachs" found it before `lactase`, by "stomachs" alone. Framed 140 millimeters above, the gullet shows the height the acid reaches with room above it, the stomach is less of the whole, and the milk question finds `lactase` first again. The margin is small. Its title names the esophagus by that name: with "the gullet" in it, "gullet" found it before `esophagus`, whose part has the plain word in brackets.

**A rounding is not leaving the frame.** The frame cuts the gullet, and the gullet bends, so the thin-plate spline that bends it puts its cut edge a ten-billionth of a unit past the frame where it should be on it. The test that a moving figure stays in its frame took that as leaving; it now allows a millionth of a unit, which no picture shows. The eye that focuses was the same rounding inside the frame, and the same sum written another way put it outside.

**Questions.** Eight were written before any drawing, and all eight find `acid_reflux` first. The two older ones it answers, "what acid reflux is" and "what heartburn is", name it among their figures now and find it first; "where a feeding tube goes" finds it first in place of the stomach, and is marked with it, as it draws the gullet the tube goes down and the stomach it ends in. The measure finds 317 of 354, from 309 of 346. Of the blind questions, "What is acid reflux doing in my esophagus?" finds it first.

## 2026-12-23: a held-out question seen, and replaced (#240)

A search of the test folder, made while drawing hiccups, printed one line of `anatomy-held-out.ts`: the question "why we get hiccups". Nothing was tuned on it. It is spent all the same, so it is in `QUESTIONS` now, as a condition that is drawn only where it happens, and someone who neither draws the figures nor tunes the search wrote another in its place, before searching for it.

| first answer                                        | open, 354 | open, 355 | held out, before | held out, now |
| --------------------------------------------------- | --------: | --------: | ---------------: | ------------: |
| found: the figure, with every part                  |       326 |       327 |               27 |            26 |
| found, but another figure came first                |        20 |        20 |               16 |            17 |
| drawn, but without a part the explanation points at |         4 |         4 |                1 |             1 |
| not drawn                                           |         4 |         4 |                4 |             4 |

The search and the figures are the same on both sides: the held-out score is one lower because the new question is a harder one. A search of the tests leaves out the held-out files by name (`*-held-out.ts`).

The hiccup is drawn since ("Why we hiccup", in `assets.md`): `hiccup` answers that question, as a condition drawn. Of the conditions found first, 35 find a drawing of the condition and 87 only where it happens, from 34 and 88.

## 2026-12-23: whooping cough, and what a treatment is for (#240)

**Whooping cough is filed,** with pertussis, as the rest of the conditions are: MedlinePlus has a topic for it, and both names are its term's in the Disease Ontology (DOID:1116). Its definition puts it in the respiratory tract, on the cilia of its cells, and the bacteria were found in those of the windpipe and the bronchi (Paddock and others, 2008, read as its abstract), so its site is marked as taught. It found nothing, and finds the bronchi now, then the bronchial tree and the airways.

**What filing broke, and had already.** "Whooping cough vaccine" had found the vaccination, and with the place filed it found the bronchi. "Pneumonia vaccine" found the lungs already, "hepatitis B vaccine" the liver, "how do antibiotics treat pneumonia" the lungs and "chemotherapy for breast cancer" the breast. A condition's place answers a question about the condition. Where the question names a treatment and says which condition it is for, the treatment is what is asked.

**The rule** (`treatmentsAsked`, in `core/src/catalog.ts`). A drawing of the kind "medicine" that the question calls by name comes first, where the question says which condition it is for, and every other answer keeps its order and its score after it. It is read from what the entries hold, and lists no drug:

- Its names are its own terms, said whole, but none that another medicine has too. "Side effects" is the antihistamine's and the beta blocker's, so "side effects of steroids for asthma" lifts neither. A statin, a stent or a new hip has no drawing, and lifts none.
- It is for the condition where it is said right after it ("pneumonia vaccine") or anywhere before it ("antibiotics for", "how chemo shrinks"), or where the question says "treat" ("how is pneumonia treated with antibiotics").
- It is not where the question says one causes the other ("can antibiotics cause hives"), or says the condition first and the treatment some way after ("hepatitis B from a blood transfusion", "pneumonia after chemotherapy").
- "Where" asks for the place: "where does chemotherapy go for liver cancer" finds the liver.
- A condition is any name filed, or a name of a drawing of the kind "disease", so "chemotherapy for cancer" finds chemotherapy and then cancer.

| Asked                                   | First before                       | First now                        |
| --------------------------------------- | ---------------------------------- | -------------------------------- |
| pneumonia vaccine                       | lungs                              | vaccination, then the lungs      |
| hepatitis B vaccine                     | the liver's segments               | vaccination, then those          |
| shingles vaccine                        | the lower back's nerve roots       | vaccination, then those          |
| how do antibiotics treat pneumonia      | lungs (antibiotic fourth)          | antibiotic, then the lungs       |
| do antibiotics work on an ear infection | the inside of the ear              | antibiotic, then that            |
| chemotherapy for breast cancer          | breast (chemotherapy fourth)       | chemotherapy, then the breast    |
| immunotherapy for lung cancer           | lungs                              | immunotherapy, then the lungs    |
| beta blockers for heart failure         | the heart's chambers               | beta blocker, then those         |
| antihistamine for hay fever             | allergy                            | antihistamine, then allergy      |
| how does chemotherapy kill cancer       | immunotherapy (chemotherapy third) | chemotherapy, then immunotherapy |

"Insulin for diabetes", "flu vaccine", "measles vaccine", "can antibiotics cause C. diff", "lung cancer from smoking", "liver damage from alcohol", "where a chest tube goes", "what a hip replacement replaces", "what heart bypass surgery does" and "where a spinal tap goes in" find what they did.

**Tried and dropped: a condition's name met only whole.** So that "whooping cough" would find no drawing of a cough, an entry without the condition was first made unmet by any word of its name. It took out some noise, and with it true answers further down: "what a lumbar puncture is" lost the lumbar spine, "what a frozen shoulder is" every shoulder but the capsule, and "what a hole in the heart is" went from five answers to one. A condition's name mostly names its place, and its words are true of that place. Filing alone puts the bronchi first, and a cough after them is a fair answer.

**Measured.** Cold, on all six sets, question by question, against the commit before: no question's answers change, first or after, and no count does, open or held out. None of them asks for a treatment by its condition, so the test in `catalog.test.ts` holds the rule.

## 2026-12-24: a title the next redraw would undo, and the heart's natural pacemaker (#240)

**What was wrong.** Three titles had been changed in the specs and not in the generators that write them: `heart_conduction`, `heart_left_side` and `spine_side`. Nothing said so. Each figure had been drawn again from its own spec, so `drawn.json` held a digest of the changed one, and the digest of the generators' code hadn't moved. The next `redraw` would have put the old titles back, and did when it was run. Every drawing came out the same.

**What holds it now.** The generators have the three titles. `drawn.json` keeps the title a generator gave each figure it makes, 216 of the 238, written only when the generator runs, and `drawn.test.ts` fails when a spec says another, giving both. A title changed in a generator without a redraw already fails the code's digest. So CI can tell, though it has none of the sources. The other 22 specs are written by hand and have no generator to differ from; the test lists them, so that a figure can't leave the rest unseen.

**The sinus node's name.** `heart_conduction` called the node "the heart's pacemaker". It is now "Sinoatrial node, the heart's natural pacemaker", its common name (British Heart Foundation), which tells it from the device: someone who asks for the heart's natural pacemaker wants the node. The name was changed in the generator (`scripts/body/laid.ts`).

**Drawn again,** all of them: `heart_conduction` is the one figure that changed, by that name alone, and the version it replaces is kept.

## 2026-12-28: hormones the brain calls for (#240)

How the HPA axis responds to stress, and what the thyroid does and why it can be underactive, were blind questions no drawing answered. `stress_hormones` draws the hypothalamus and the pituitary in the head and the adrenal glands on the kidneys; `thyroid_hormones` the same two and the thyroid. They are one layout drawn twice. All of it is BodyParts3D's but the thyroid, the mesh `thyroid_gland` has, and the pituitary's stalk, which is laid.

Each has a motion, `stress` of four counts and `thyroid` of six, whose dots are the hormones. At every whole count what was just sent is on its way, from the gland that made it to the one it acts on, and at the next it goes in there and is used.

| Count | `stress` | `thyroid` |
| --- | --- | --- |
| 1 | CRH, down the stalk | TRH, down the stalk |
| 2 | ACTH, to both adrenal glands | TSH, to both of the thyroid's lobes |
| 3 | cortisol, from both, to the hypothalamus and the pituitary | T4, from both lobes, to the same two |
| 4 | the first of it is there, and less CRH and ACTH are sent | the first of it is there, and less TRH and TSH are sent |
| 5 | | the thyroid underactive: little T4, and TRH and TSH climb |
| 6 | | the hormone taken as a pill, up from the gut: TRH and TSH are down |

| What | Source |
| --- | --- |
| Under stress the hypothalamus sends CRH, and cortisol acts there to hold it down | Herman and others 2016 (abstract), a review of people and animals |
| CRH has the pituitary make ACTH, ACTH has the adrenal glands make cortisol; they are just above the kidneys | NIDDK, "Definition & Facts of Adrenal Insufficiency & Addison's Disease" |
| The hypothalamus reaches the front of the pituitary by hormones, through blood vessels in the stalk; both sense how much hormone the glands make | Merck Manual, "Overview of the Pituitary Gland" |
| The stalk is 5.9 mm long, 3.3 wide at the top and 2.2 at the gland | Satogami and others 2010 (abstract), scans of 29 people |
| TRH calls for TSH, TSH for T4 and T3, and those turn both down; when the thyroid fails, both climb; T4 is made into T3 outside the thyroid | Ortiga-Carvalho and others 2016 (abstract), a review |
| A high TSH most often means an underactive thyroid | NIDDK, "Thyroid Tests" |
| Hashimoto's disease is the most common cause; the hormone the thyroid can't make is replaced | NIDDK, "Hypothyroidism" |

**The brain's two are three times their size.** The pituitary is a centimeter across in a figure 65 centimeters tall, and what goes down its stalk could not be seen. A part can now be `enlarged` about a point. The two are set as far apart as the stalk is long at that size, their parts' names say so, and the guide has a story say it.

**The stalk.** BodyParts3D has none apart: the pituitary's mesh runs up into a thin spike. The spike is cut off, and the stalk is laid (`pituitary_stalk`) from inside the one to inside the other, at the length and widths measured in people.

**Both sides.** What comes down from the brain keeps to the middle and parts to both glands. What goes up keeps to the outside, so what is sent and what answers never cross, and each side has a way to the hypothalamus and one to the pituitary. A flow had one course, so a motion can now have several flows of one key, drawn as one part.

**Nothing is cut.** The first drawing's frame cut the skull across the brow and the ribs down their sides. The frame now holds everything drawn, and the spine ends at a whole bone, the third lumbar or the fourth thoracic vertebra.

**A hormone is used where it arrives.** A motion's dots could go along a course, out of it, or come in, and none could arrive and be used, so a flow's dot can now say how far along that is (`used`): past it, it stays there and shrinks away as it came in.

**What was read is credited.** A figure's asset named only its meshes' sources, so a motion's facts had their sources in this notebook alone. A spec's `cites` names them, and the asset credits them after the meshes'.

**No medicine is named,** and no dose or number of a test. Count 6 says what is taken: the hormone itself.

_Judged:_ how many dots, their size, colors and times, how far out what goes up keeps, and that the pill's hormone comes up from the frame's foot. The dots count more or less, never an amount.

**What it can't show.** The blood vessels: the ways are straight, where in life they go through the heart. The brain round the hypothalamus. The adrenal's two layers, so adrenaline, which a nerve calls for and not the pituitary, is not in it. T3. The thyroid is the same size underactive, as nothing here says how it changes.

**Tested** (`scene/test/figure-motion.test.ts`). At every whole count each hormone sent has dots out of both glands, between the one that made it and the one it acts on. Both adrenal glands take ACTH and send cortisol, as many up each side. The stalk is one piece and meets both ends. No part comes within a pixel of the frame, and no two dots touch.

**A skull drawn faint draws no eye.** BodyParts3D's skull has the eyes in its orbits, so the skull behind these figures carried the eye's conditions, and "what glaucoma is" found them first. Theirs is the skull's bones without the orbits, which draws the same.

**The windpipe is behind the thyroid.** As a part it was drawn over the gland's bridge, which crosses in front of it.

**The figures that move get a page of their own.** With these, the anatomy guide passed the 25,000 characters one answer may have. From the heartbeat on they are now `diagrams/anatomy-motion`, and `diagrams/anatomy` keeps the rest and the component's props.

**Questions.** Fourteen were written before any drawing, and thirteen find an answer first; "what my thyroid does" is read as "thyroid" alone, and finds `thyroid_gland` before `thyroid_hormones`. "How cortisol turns down its own release" had found `immunotherapy`, by "turns", "down" and "release". The figure's title now says what its last count draws, that cortisol holds back its own release, and its words name the release that every count draws, so it finds this first. The title had said "turns them down", which was as true and also answered why a baby turns head down before birth.

**A figure is no picture of a part it enlarges.** Where the pituitary gland is, and "hypothalamus" alone, found the brain cut down the middle, which draws both at their size and in their place. The new figures name and draw them too, and took both. An asset now says which of its parts are enlarged (`enlarged`), and where the whole of what is asked for is one of those, a figure that draws it true comes first. What a part does is another matter: "what does the pituitary gland do" finds `stress_hormones`, whose hormones go through it, and found the cut brain before. The title no longer names the hypothalamus either: it says "the brain, through the pituitary gland".

The kidneys, the windpipe and the skeleton are only there to show where the glands lie, and each figure says so (`subject`), so a tracheostomy still finds the larynx. Where the adrenal glands are finds `stress_hormones` first now, which draws them true, on the kidneys. What Hashimoto's does to my thyroid asks where it happens, and either figure of the gland answers it.

**Measured.** The measure finds 339 of 369, from 326 of 355. Of the condition questions found, 45 find a drawing of the condition, from 43, and 79 only where it happens, from 78. Of the blind questions 145 are found first, from 143.

## 2026-12-28: what the gut's microbes do (#240)

What the gut's microbes do was a blind question no drawing answered. `gut_microbiome` draws the bowel, the stomach, the vagus nerves as `vagus_nerves` lays them, and the brain. Its motion, `microbes`, takes six counts: 1 the microbes, nearly all in the colon; 2 fiber, which our own enzymes leave, comes into it; 3 they ferment the fiber into short-chain fatty acids, and make vitamins; 4 both go out through the colon's wall; 5 signals go up the vagus nerve to the brainstem; 6 signals come down.

**Beside `GutBrain`.** `gut_brain_axis` was drawn after this figure and is live. It shows the ways between the gut and the brain, their hormones, and what was found in mice and in people. It draws no fiber, no fermenting, no fatty acids or vitamins, and not where in the gut the microbes are, and those are this figure's first four counts. The last two are drawn by both, and there `GutBrain` says more, so the guide sends a story to it for them, and every question of the gut and the brain still finds it first.

| What | Source | Drawn |
| --- | --- | --- |
| Some 38 trillion bacteria in a man of 70 kg; about 10^11 to a gram in the colon, and 10^3 to 10^4 to a milliliter in the stomach and the first two thirds of the small intestine | Sender, Fuchs and Milo 2016, an estimate from others' measurements | a colon full of dots, and four in the small intestine |
| They ferment fiber into short-chain fatty acids, which the body takes up | den Besten and others 2013 (abstract), a review | `fiber` used, `fatty_acids` made |
| They make vitamins, of the B group and K | Hill 1997 (abstract), a review of people and animals | `vitamins` |
| Most of the vagus nerve's fibers carry signals up, and fewer down | Kronsteiner and others 2024, counted in the necks of body donors | `gut_signals` up, `brain_signals` down |

**Judged:** how many dots, their sizes and colors, and when each moves. A microbe is far too small to see at this scale. One dot in the small intestine to forty in the colon says "far fewer", not how many: by the numbers above it is ten million to a hundred million times fewer.

**What it can't show.** The vagus's branches to the bowel, which no mesh draws and no course is laid for. The blood that carries what the microbes make, and how much of their vitamins the body gets.

**Nothing is drawn over what hides the colon.** The descending colon lies behind the small intestine, and microbes laid in all of it were drawn over the small intestine's loops, which then looked full of them. A microbe, and what it makes, is put only where the colon shows, and what goes out through the wall goes out where there is room past it.

**Questions.** Eight were written before any drawing. The five on the microbes find this first. The three on the gut and the brain find `gut_brain_axis` first, which is now among their answers. "What Crohn's disease is" had found this a hair ahead of `intestines`, by the same disease on both, though this draws the small intestine whole and not its last part, where the disease often is. The figure now says what it is of, the colon, the vagus nerves and the brain (`subject`), with the small intestine and the rest its setting, and the bowel's own figure is first again.

"How bacteria multiply" found it ahead of `e_coli` by "bacteria". A cell dividing in two is what "multiply" means of cells, so the word is now on every cell's division.

**Measured.** The measure finds 347 of 377, from 339 of 369. Of the blind questions 146 are found first, from 145. The condition questions stay as they were.

## 2026-12-28: a clot from the leg to the lung (#240)

How a blood clot in the leg becomes dangerous was a blind question, and `leg_veins` and `pulmonary_vessels` each have one end of the answer. `pulmonary_embolism` is the way between them, in one frame at one scale: the deep vein of a thigh, the iliac veins, the great vein, the heart, and the arteries of both lungs, all BodyParts3D's. Its motion, `embolism`, takes six counts: 1 a clot has grown in the thigh's deep vein; 2 part of it has broken off and gone up to the great vein; 3 it is in the heart's right side; 4 it has lodged in the right lung's artery; 5 blood gets to the left lung, and to the right only as far as the clot; 6 a drug has dissolved the clot, and blood gets to both.

**Beside what is live.** `Stroke` draws a clot from the heart or the neck to the brain, `atrial_fibrillation` one in the heart, `blood_clot` how one forms in a cut, and `atherosclerosis` one in an artery. None draws a leg, a deep vein or the lung.

| What | Source | Drawn |
| --- | --- | --- |
| The clot is most often one from a deep vein of the thigh or the pelvis | MedlinePlus, "Pulmonary embolus" | it grows in the femoral vein |
| It breaks loose, travels to the lungs in the blood, and lodges in an artery there | the same; NHLBI, "Venous Thromboembolism" | `embolism` 2 to 4 |
| Blood from the body comes into the heart's right side and is sent to the lungs | NHLBI, "How the Heart Works" | the course through the atrium and the ventricle |
| It blocks the blood to the lungs, and can be life-threatening | NHLBI; NHS, "Pulmonary embolism" | 5 |
| It can lower the oxygen in the blood and harm the lungs and other organs; untreated it can lead to shock, a heart attack, a stroke or death | MedlinePlus, "Pulmonary Embolism"; NHLBI, "Pulmonary Embolism (PE)" | not drawn, said |
| Blood thinners keep a clot from growing and new ones from forming; a thrombolytic dissolves one, and is kept for the severe | NHLBI, "Venous Thromboembolism: Treatment" | the thrombolytic, at 6 |

**When to get help.** The figure says nothing of it. The guide gives the NHS's own list for a story that does, the emergency call first.

**Judged:** the clot's length and how much of it breaks off, where in the artery it stops, and that it stops in the right lung's, as it can in either or both; every size, color and time.

**What it can't show.** The lungs, which BodyParts3D has the vessels of and no surface: the ribs, faint, stand for where they are. The heart's inside, so the clot goes straight from the middle of the atrium to the right ventricle's place and out. What follows: the oxygen in the blood falls, and the lungs, the heart and other organs suffer. The figure says so in what it lacks, and the guide says it in words.

**Its title names the conditions it draws.** At 1 it draws a clot in the thigh's deep vein, which is deep vein thrombosis, and at 4 that clot lodged in the lung's artery, which is a pulmonary embolism. The two together are venous thromboembolism (NHLBI), which is the whole of it. The title opens a clause with each, so it is taken to be of all three (`isOf`) and is found first for each.

**Questions.** Eight were written before any drawing, and all find an answer first. "Venous thromboembolism from the deep veins of the thigh" had found `leg_veins`, as nothing said the figure is of that, and the title does now. "Why a clot in the lung can kill you" had found `heartworm`, which draws what worms do in a dog's lungs. The figure said that the clot lodges and never that it is dangerous, so its words now say what count 5 draws, the blood blocked, and what its sources say of that, that it is life-threatening and can kill. "What a clot-busting drug does" finds `stroke`, which draws one too, so it is among the answers. Three older questions of a condition it draws, what a blood clot in the leg is, what deep vein thrombosis is and what a pulmonary embolism is, were tagged `place`, and are now `drawn`, with this figure their only answer; all three find it first. "How does the body dissolve a blood clot" still finds `blood_clot`, and "leg veins" and "femoral vein" the leg's.

**Measured.** The measure finds 355 of 385, from 347 of 377. Of the condition questions found, 55 find a drawing of the condition, from 45, and 76 only where it happens, from 79. Of the blind questions 147 are found first, from 146.
