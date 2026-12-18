/**
 * The classes the Gene Ontology files a cell's parts under that their
 * own names lack, for the catalog's search: "organelles" finds the cells
 * that draw any, though no part is named so (core's catalog.ts). They
 * are applied when the index is built, never written into an asset,
 * whose versions are their bytes.
 */

/**
 * The cellular components among the cells' parts (species.ts) that are
 * kinds of organelle, GO:0043226, by the ontology's own is_a relation,
 * read in QuickGO on 2026-12-17. A centrosome, a nuclear envelope, a
 * nuclear pore, a nucleoid and a pseudopodium are parts of a cell to it
 * and no organelles, so they are not here.
 */
const ORGANELLES: readonly string[] = [
  "GO:0005634", // nucleus
  "GO:0005730", // nucleolus
  "GO:0031039", // macronucleus
  "GO:0031040", // micronucleus
  "GO:0005739", // mitochondrion
  "GO:0009507", // chloroplast
  "GO:0005791", // rough endoplasmic reticulum
  "GO:0005790", // smooth endoplasmic reticulum
  "GO:0005840", // ribosome
  "GO:0005794", // Golgi apparatus
  "GO:0042807", // central vacuole
  "GO:0000324", // fungal-type vacuole
  "GO:0000331", // contractile vacuole
  "GO:0045335", // phagocytic vesicle
  "GO:0020020", // food vacuole
  "GO:0005764", // lysosome
  "GO:0005777", // peroxisome
  "GO:0031982", // vesicle
  "GO:0005811", // lipid droplet
  "GO:0005856", // cytoskeleton
  "GO:0005694", // chromosome
  "GO:0072686", // mitotic spindle
  "GO:0009288", // bacterial-type flagellum
  "GO:0005929", // cilium
  "GO:0055039", // trichocyst
];

/** Each component's classes, in plain words, by its GO id. */
export const GO_CLASSES: Readonly<Record<string, readonly string[]>> =
  Object.fromEntries(ORGANELLES.map((id) => [id, ["organelle"]]));
