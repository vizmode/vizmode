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
