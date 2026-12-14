# Anatomy

Anatomy for patient explainers: where it can come from, how VizMode draws it, and what each figure took. PLAN.md, "Anatomy for patient explainers", has the decisions.

## 2026-12-13: the sources, and a heart from BodyParts3D (coordinator)

**Why now:** doctors, through the owner's sister in clinical trials, want to make patient explainers in Microsoft 365 Copilot and share them by private link. The owner asked for first-class medical visualization: every body part, from open high-quality sources, easy for agents.

**The survey** (a research agent, from the sources' own license pages and samples it opened):
- **Servier Medical Art:** CC BY 4.0, commercial use allowed, over 3,000 images in one polished style. Its downloads are PPTX and PNG. The PPTX is true vector, but its shapes are named "Freeform 12", so nothing names a structure. Its FAQ asks that the art not be "marketed as a standalone image library"; a tool's component isn't that, but it would be worth their word.
- **BodyParts3D (DBCLS):** CC BY 4.0 since 2025-02-27, formerly BY-SA 2.1 JP. A whole adult male as about 2,200 per-structure OBJ meshes, each with its FMA concept. Required credit: "BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International". Release 4.0 is from 2013 and hasn't been updated since.
- **Human Reference Atlas (HuBMAP):** CC BY 4.0. Tissue units as SVGs whose groups are named by structure, and 3D organs with named parts, but the 3D organs are reference geometry, not art (below).
- **Z-Anatomy:** ShareAlike, and some of its parts are NonCommercial. **NIH BioArt:** public domain, but pathogens and cells more than anatomy. **Wikimedia:** a patchwork. **Gray's:** engravings. **SPL atlases:** research use only.
- **Patient-education evidence** favors simple, stylized drawings tied to the text (Houts et al. 2006; ODPHP, *Health Literacy Online*), though not unanimously.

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

| Host | How it gets a figure |
|---|---|
| Local engine | read from disk (`host-local/src/figures.ts`, set wherever a shaper is made) |
| Players | a chunk per figure, `atlas<n>-<digest>.bin`, named `atlas/<figure>` in the manifest (a chunk's family is letters and digits, core's CHUNK_FILE) |
| Worker engine | the same chunk, through the FONTS binding that serves the player's chunks |
| Exported page | carried in the page's data, `figures` (core's `storyFigures` finds the names in the bundle); both exporters fill it |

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
