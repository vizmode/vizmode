/**
 * Species: assets of the rig family (catalog.ts) that a body plan's
 * component draws by name, as Anatomy draws a figure: `{"use":
 * "Quadruped", "props": {"asset": "red_fox"}}` (PLAN.md, "The
 * encyclopedia of visuals", step 5; notebooks/assets.md).
 *
 * A species is data, never code: the plan that draws it and its build,
 * the props that component takes, which make that animal. The node's
 * own props go over the build's, objects merged key by key, so a node
 * can sit a fox, darken its coat or lengthen its tail and stay a fox.
 * Only what the animal is belongs in a build (BUILD_PROPS): its parts,
 * proportions, colors and carriage, never what it is doing.
 *
 * A node pins the species' version as it pins a figure (ctx.asset): it
 * draws the version its story took, loaded only when drawn, and the
 * picture waits (PendingError) while it comes. The evaluator applies
 * the build before it reads the node's props (`withSpecies`), so the
 * layout box, anchors, blends and checks all see the animal drawn.
 */

import type { Asset, AssetTable } from "./catalog.ts";
import { pinOf } from "./catalog.ts";
import { assetOf } from "./catalog-load.ts";
import type { ComponentSpec } from "./component.ts";
import { describeIssues } from "./component.ts";
import { RenderError } from "./render-error.ts";
import { suggest } from "./suggest.ts";

/** The family and kind every species is filed under. */
export const SPECIES_FAMILY = "rig";
export const SPECIES_KIND = "species";

/** The prop a body plan's node names a species by. */
export const SPECIES_PROP = "asset";

/**
 * A reference a species' proportions or colors were taken from: one of
 * its asset's sources, the page, and what was read there.
 */
export interface SpeciesCite {
  /** The source's id, one of the asset's `sources`. */
  readonly source: string;
  readonly url: string;
  /** What was taken from it, in a few words with the numbers. */
  readonly facts: string;
}

/** A species' body: the plan that draws it, and its build. */
export interface SpeciesBody {
  /** The component that draws it: "Quadruped", "Avian", "Fish", "Serpent", "Reptile", "Insect", "Arachnid", "Cetacean", "Chelonian", "Anuran", "Primate", "Cephalopod", "Crustacean", "Cnidarian", "Annelid", "Gastropod", "Bivalve", "Echinoderm", "Bat", "Salamander", "Sponge", "Coral" or "Plant". */
  readonly plan: string;
  /** That component's props that make the animal. */
  readonly build: Readonly<Record<string, unknown>>;
  /**
   * Where the sexes differ beyond what the plan draws of either: the
   * props one takes over the build when the animal is that sex, as a
   * female blue crab's fingers are red. For a plan with a "sex".
   */
  readonly sexes?: Readonly<
    Partial<Record<"male" | "female", Readonly<Record<string, unknown>>>>
  >;
  /** Where each of its numbers and colors came from. */
  readonly cites?: readonly SpeciesCite[];
}

export type Species = Asset<SpeciesBody>;

/**
 * The props a build may hold, by plan: what the animal is, and how it
 * carries itself at rest, never what it does (pose, mood, a wag), where
 * it is or which way it faces, which the node says.
 */
export const BUILD_PROPS: Readonly<Record<string, readonly string[]>> = {
  Quadruped: [
    "legs",
    "head",
    "ears",
    "tail",
    "feet",
    "whiskers",
    "mane",
    "horns",
    "markings",
    "trunk",
    "tusks",
    "tears",
    "udder",
    "proportions",
    "color",
    "belly",
    "accent",
    "skin",
    "muzzleColor",
    "socks",
    "tailTip",
    // How it carries its ears, tail and head at rest: a fox's tail low.
    "joints",
  ],
  Avian: [
    "face",
    "beak",
    "tail",
    "tufts",
    "iris",
    "brow",
    "talons",
    "markings",
    "posture",
    "proportions",
    "color",
    "plumage",
    "comb",
    "tailUp",
    // A wader's legs and a penguin's flippers and webbed feet.
    "legs",
    "feet",
    "flippers",
    "retract",
    // How far its wings reach open: wingspan over length.
    "span",
  ],
  Fish: [
    "body",
    "tail",
    "dorsal",
    "anal",
    "pelvic",
    "mouthAt",
    "gills",
    "adipose",
    "finlets",
    "barbels",
    "rays",
    "lateralLine",
    "teeth",
    "markings",
    "marks",
    "proportions",
    "color",
    "back",
    "belly",
    "fins",
    "accent",
    "fringe",
    "iris",
  ],
  Serpent: [
    "head",
    "pupil",
    "pits",
    "fangs",
    "rattle",
    "markings",
    "marks",
    "proportions",
    "color",
    "belly",
    "accent",
    "fringe",
    "iris",
    "tongue",
    "eyeStripe",
    "tailBands",
  ],
  Reptile: [
    "head",
    "pupil",
    "feet",
    "crest",
    "scutes",
    "dewlap",
    "frill",
    "teeth",
    "shield",
    "markings",
    "marks",
    "proportions",
    "color",
    "belly",
    "accent",
    "crestColor",
    "dewlapColor",
    "iris",
    "tongue",
    "claws",
  ],
  Insect: [
    "antennae",
    "mouth",
    "wings",
    "rest",
    "waist",
    "abdomen",
    "forelegs",
    "markings",
    "marks",
    "sting",
    "hairs",
    "ocelli",
    "proportions",
    "color",
    "head",
    "thorax",
    "abdomenColor",
    "legs",
    "eye",
    "accent",
    "wing",
    "underside",
    "veins",
    "border",
    "dots",
    "elytra",
    "collar",
    "hair",
    "rings",
  ],
  Arachnid: [
    "eyes",
    "palps",
    "abdomen",
    "tail",
    "spinnerets",
    "hairs",
    "markings",
    "proportions",
    "color",
    "carapace",
    "abdomenColor",
    "legs",
    "knees",
    "rings",
    "accent",
    "chelicerae",
    "pedipalps",
    "eye",
    "hair",
    "border",
  ],
  Cetacean: [
    "head",
    "mouth",
    "teeth",
    "dorsal",
    "flippers",
    "flukes",
    "spout",
    "grooves",
    "knobs",
    "wrinkles",
    "eyePatch",
    "saddle",
    "flank",
    "markings",
    "marks",
    "proportions",
    "color",
    "belly",
    "flanks",
    "cape",
    "chin",
    "accent",
    "saddleColor",
    "flipper",
    "iris",
    "baleen",
  ],
  Chelonian: [
    "shell",
    "feet",
    "neck",
    "hinge",
    "scutes",
    "headMarks",
    "proportions",
    "color",
    "seams",
    "accent",
    "plastron",
    "skin",
    "beak",
    "ear",
    "iris",
    "headAccent",
  ],
  Anuran: [
    "skin",
    "parotoids",
    "fold",
    "lateralLine",
    "pupil",
    "vocalSac",
    "webbing",
    "toes",
    "claws",
    "aquatic",
    "markings",
    "spawn",
    "eggs",
    "proportions",
    "color",
    "belly",
    "flank",
    "accent",
    "legs",
    "feet",
    "iris",
    "sac",
    "tympanumColor",
    "tadpole",
    "egg",
  ],
  Primate: [
    "walk",
    "tail",
    "ears",
    "hair",
    "carry",
    "thumb",
    "crest",
    "cheeks",
    "mane",
    "tailBands",
    "proportions",
    "color",
    "face",
    "muzzleColor",
    "hands",
    "feet",
    "belly",
    "accent",
    "saddle",
    "mask",
    "ring",
    "iris",
  ],
  Cephalopod: [
    "form",
    "pupil",
    "markings",
    "marks",
    "eyespots",
    "rows",
    "cirri",
    "proportions",
    "color",
    "belly",
    "dark",
    "accent",
    "pale",
    "camo",
    "sucker",
    "iris",
    "inkColor",
    "eyespot",
    "shell",
    "stripes",
    "hood",
  ],
  Crustacean: [
    "form",
    "shell",
    "claws",
    "major",
    "sex",
    "paddles",
    "markings",
    "proportions",
    "color",
    "underside",
    "clawColor",
    "fingers",
    "tips",
    "legs",
    "tail",
    "antennae",
    "accent",
    "eye",
  ],
  Cnidarian: [
    "form",
    "proportions",
    "clarity",
    "lobes",
    "lappets",
    "senses",
    "tentacles",
    "clusters",
    "rows",
    "arms",
    "coil",
    "gonads",
    "canals",
    "rays",
    "tubercles",
    "beads",
    "buds",
    "color",
    "marginColor",
    "markColor",
    "tentacleColor",
    "armColor",
    "gonadColor",
    "organColor",
    "discColor",
    "beadColor",
  ],
  Annelid: [
    "form",
    "proportions",
    "segments",
    "clitellum",
    "tubercles",
    "prostomium",
    "annuli",
    "eyes",
    "stripes",
    "bands",
    "spots",
    "chaetigers",
    "gills",
    "thorax",
    "radioles",
    "tube",
    "color",
    "bellyColor",
    "headColor",
    "tailColor",
    "clitellumColor",
    "markColor",
    "vesselColor",
    "gillColor",
    "chaetaeColor",
    "crownColor",
    "bandColor",
    "tubeColor",
  ],
  Gastropod: [
    "form",
    "shell",
    "proportions",
    "bands",
    "flecked",
    "spots",
    "stripes",
    "tubercles",
    "gills",
    "color",
    "soleColor",
    "shellColor",
    "bandColor",
    "lipColor",
    "insideColor",
    "mantleColor",
    "markColor",
    "gillColor",
    "tipColor",
    "operculumColor",
  ],
  Bivalve: [
    "form",
    "shell",
    "proportions",
    "eyes",
    "byssus",
    "rays",
    "color",
    "insideColor",
    "stainColor",
    "bodyColor",
    "mantleColor",
    "siphonColor",
    "footColor",
    "eyeColor",
    "byssusColor",
    "ligamentColor",
  ],
  Echinoderm: [
    "form",
    "arms",
    "pattern",
    "rows",
    "proportions",
    "color",
    "oralColor",
    "spineColor",
    "footColor",
    "madreporiteColor",
    "eyeColor",
    "stomachColor",
    "bandColor",
  ],
  Bat: [
    "ears",
    "tail",
    "indexClaw",
    "clicks",
    "proportions",
    "color",
    "belly",
    "membrane",
    "skin",
    "collar",
  ],
  Salamander: [
    "fin",
    "wavy",
    "gills",
    "parotoids",
    "grooves",
    "markings",
    "marks",
    "proportions",
    "color",
    "belly",
    "accent",
    "gillColor",
    "finColor",
    "iris",
  ],
  Sponge: [
    "form",
    "size",
    "proportions",
    "canals",
    "spicules",
    "spongin",
    "surface",
    "ridges",
    "tubes",
    "oscula",
    "forks",
    "seed",
    "color",
    "insideColor",
    "mesohylColor",
    "chamberColor",
    "sponginColor",
    "spiculeColor",
    "rockColor",
  ],
  Coral: [
    "form",
    "size",
    "proportions",
    "polyps",
    "forks",
    "lobes",
    "seed",
    "color",
    "tipColor",
    "valleyColor",
    "tentacleColor",
    "oralColor",
    "skeletonColor",
    "algaeColor",
  ],
  Plant: [
    "form",
    "size",
    "stem",
    "leaf",
    "flower",
    "fruit",
    "seed",
    "root",
    "trunk",
    "crown",
    "deciduous",
    "frond",
    "spores",
  ],
};

/** Whether a component is a body plan, which draws species by name. */
export function isBodyPlan(component: string): boolean {
  return Object.hasOwn(BUILD_PROPS, component);
}

/**
 * How a species is drawn: the component its plan names and the prop
 * that names it there; undefined for an asset that is no species.
 */
export function formOf(
  asset: Asset,
): { readonly use: string; readonly prop: string } | undefined {
  const plan = (asset.body as Partial<SpeciesBody> | undefined)?.plan;
  return asset.family === SPECIES_FAMILY &&
    asset.kind === SPECIES_KIND &&
    typeof plan === "string"
    ? { use: plan, prop: SPECIES_PROP }
    : undefined;
}

/** Whether a value is a plain object, whose keys a merge goes into. */
function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/**
 * The node's props over a build's: each key the node gives wins, and
 * where both give an object the two are merged the same way, so
 * `"proportions": {"tail": 1.4}` lengthens the tail and keeps the rest
 * of the build's proportions. A null the node gives wins too, taking
 * the build's value away.
 */
export function overBuild(
  build: Readonly<Record<string, unknown>>,
  given: Readonly<Record<string, unknown>>,
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...build };
  for (const [k, v] of Object.entries(given)) {
    const under = out[k];
    out[k] = isObject(under) && isObject(v) ? overBuild(under, v) : v;
  }
  return out;
}

/**
 * A species' build for the animal a node draws: with what its sex
 * changes, the node's own "sex" before the build's.
 */
function buildFor(
  body: SpeciesBody,
  given: Readonly<Record<string, unknown>>,
): Readonly<Record<string, unknown>> {
  const sex = given["sex"] ?? body.build["sex"];
  const own =
    sex === "male" || sex === "female" ? body.sexes?.[sex] : undefined;
  return own === undefined ? body.build : overBuild(body.build, own);
}

/** A species' name as a search would take it: "red fox". */
function spoken(name: string): string {
  return name.replace(/_/g, " ");
}

/**
 * The species a node names, in the version its story draws; throws
 * PendingError while it comes, and a RenderError naming the prop for a
 * name the story has none by, an asset that is no species, or one
 * another component draws.
 */
export function speciesOf(
  name: string,
  use: string,
  assets: AssetTable | undefined,
  known: readonly string[],
): Species {
  const pin = pinOf(assets, name);
  if (pin === undefined) {
    throw new RenderError(
      `${use} has no species "${name}"${suggest(name, known)}; scene_library {"assets": "${spoken(name)}"} finds species by name or by what they are a kind of, and says which component draws each`,
      SPECIES_PROP,
    );
  }
  const asset = assetOf(
    name,
    pin.version,
    `the species "${name}"`,
    SPECIES_PROP,
  ) as Species;
  if (asset.family !== SPECIES_FAMILY || asset.kind !== SPECIES_KIND) {
    throw new RenderError(
      `"${name}" is ${asset.family === "anatomy" ? 'an anatomy figure, which Anatomy draws by its "figure"' : `a ${asset.family} ${asset.kind}, not a species`}; "${SPECIES_PROP}" names a species`,
      SPECIES_PROP,
    );
  }
  if (asset.body.plan !== use) {
    throw new RenderError(
      `"${name}" is drawn by ${asset.body.plan}, not ${use}: {"use": "${asset.body.plan}", "props": {"${SPECIES_PROP}": "${name}"}}`,
      SPECIES_PROP,
    );
  }
  return asset;
}

/**
 * A node's props as its component reads them: for a component that
 * takes a species (`presets`), the species' build under the props the
 * node gives; any other node's props as they are.
 */
export function withSpecies(
  comp: Pick<ComponentSpec<unknown>, "presets" | "props">,
  use: string,
  props: unknown,
  assets: AssetTable | undefined,
): unknown {
  if (comp.presets === undefined || !isObject(props)) {
    return props;
  }
  const name = props[comp.presets];
  if (name === undefined) {
    return props;
  }
  if (typeof name !== "string") {
    throw new RenderError(
      `"${comp.presets}" names a species, as a string`,
      comp.presets,
    );
  }
  const species = speciesOf(name, use, assets, Object.keys(assets ?? {}));
  const build = buildFor(species.body, props);
  // A build a newer schema no longer takes says so, naming the
  // species and the prop, never failing deep in the drawing.
  const parsed = comp.props.safeParse(build);
  if (!parsed.success) {
    throw new RenderError(
      `the species "${name}" has a build ${use} refuses: ${describeIssues(parsed.error).join("; ")}`,
      comp.presets,
    );
  }
  return overBuild(build, props);
}

/**
 * Why a species breaks its family's rules, in words, or [] when it
 * keeps them: its plan is a component that takes species, its build
 * holds only what the animal is, and that component's own schema takes
 * it. What the species' writer and tests check, beside the contract
 * (catalog.ts's assetProblems).
 */
export function speciesProblems(
  asset: Asset,
  library: ReadonlyMap<
    string,
    Pick<ComponentSpec<unknown>, "presets" | "props">
  >,
): string[] {
  if (asset.family !== SPECIES_FAMILY || asset.kind !== SPECIES_KIND) {
    return [`a species is family "${SPECIES_FAMILY}", kind "${SPECIES_KIND}"`];
  }
  const body = asset.body as Partial<SpeciesBody> | undefined;
  if (!isObject(body) || typeof body.plan !== "string") {
    return [`a species' body names its "plan", the component that draws it`];
  }
  const comp = library.get(body.plan);
  const allowed = BUILD_PROPS[body.plan];
  if (comp?.presets === undefined || allowed === undefined) {
    return [
      `"plan" is one of ${Object.keys(BUILD_PROPS).join(", ")}; "${body.plan}" draws no species`,
    ];
  }
  if (!isObject(body.build)) {
    return [`a species' body has a "build", the props of ${body.plan}`];
  }
  const out: string[] = [];
  const check = (
    where: string,
    own: Readonly<Record<string, unknown>>,
    whole: Readonly<Record<string, unknown>>,
  ): void => {
    for (const k of Object.keys(own)) {
      if (!allowed.includes(k)) {
        out.push(
          `a build holds what the animal is, and "${k}" is not one of ${body.plan}'s: ${allowed.join(", ")}`,
        );
      }
    }
    const parsed = comp.props.safeParse(whole);
    if (!parsed.success) {
      out.push(...describeIssues(parsed.error).map((l) => `${where}: ${l}`));
    }
  };
  check("build", body.build, body.build);
  for (const [sex, own] of Object.entries(body.sexes ?? {})) {
    if ((sex !== "male" && sex !== "female") || !isObject(own)) {
      out.push(
        `"sexes" holds what "male" or "female" changes of the build, each an object of props, and "${sex}" is not that`,
      );
    } else if (!allowed.includes("sex")) {
      out.push(`${body.plan} has no "sex", so its species have no "sexes"`);
    } else {
      check(`sexes.${sex}`, own, overBuild(body.build, { ...own, sex }));
    }
  }
  const sources = new Set(asset.sources.map((s) => s.id));
  for (const c of body.cites ?? []) {
    if (!sources.has(c.source)) {
      out.push(`a cite names "${c.source}", which is not among its sources`);
    }
  }
  return out;
}

/**
 * The parts a plan keys that a species lists, with their plain names,
 * in the order an answer lists them: the parts a lesson points at, never
 * the fills and highlights inside them. A third entry gives the name a
 * part takes where another is drawn with it: a crab's fourth leg walks,
 * but one ending in a paddle swims.
 */
export const PLAN_PARTS: Readonly<
  Record<
    string,
    readonly (readonly [
      key: string,
      name: string,
      beside?: Readonly<Record<string, string>>,
    ])[]
  >
> = {
  Quadruped: [
    ["head", "head"],
    ["ear", "ear"],
    ["eye", "eye"],
    ["nose", "nose"],
    ["mouth", "mouth"],
    ["snout", "muzzle"],
    ["trunk", "trunk"],
    ["tusks", "tusk"],
    ["tears", "tear marks"],
    ["whiskers", "whiskers"],
    ["horns", "horns"],
    ["mane", "mane"],
    ["neck", "neck"],
    ["body", "body"],
    ["underside", "belly"],
    ["haunch", "haunch"],
    ["udder", "udder"],
    ["tail", "tail"],
    ["legFront", "foreleg"],
    ["legBack", "hind leg"],
    ["legFrontFar", "far foreleg"],
    ["legBackFar", "far hind leg"],
    ["legsFar", "far legs"],
  ],
  Avian: [
    ["head", "head"],
    ["cheek", "cheek"],
    ["malar", "malar stripe"],
    ["throat", "throat"],
    ["collar", "collar"],
    ["earPatch", "ear patch"],
    ["stripe", "face stripe"],
    ["crown", "crown stripe"],
    ["comb", "comb"],
    ["wattles", "wattles"],
    ["eye", "eye"],
    ["eyeRing", "eye ring"],
    ["disc", "facial disc"],
    ["beak", "beak"],
    ["neck", "neck"],
    ["body", "body"],
    ["breast", "breast"],
    ["band", "breast band"],
    ["wing", "wing"],
    ["primaries", "flight feathers"],
    ["wingFar", "far wing"],
    ["tail", "tail"],
    ["leg", "leg"],
    ["ankle", "ankle"],
    ["web", "webbed foot"],
    ["legFar", "far leg"],
  ],
  Fish: [
    ["head", "head"],
    ["eye", "eye"],
    ["mouth", "mouth"],
    ["teeth", "teeth"],
    ["barbels", "barbels"],
    ["gillCover", "gill cover"],
    ["gillSlits", "gill slits"],
    ["body", "body"],
    ["lateralLine", "lateral line"],
    ["dorsalFin", "dorsal fin"],
    ["dorsalFin2", "second dorsal fin"],
    ["adiposeFin", "adipose fin"],
    ["finlets", "finlets"],
    ["pectoralFin", "pectoral fin"],
    ["pelvicFin", "pelvic fin"],
    ["analFin", "anal fin"],
    ["tailFin", "tail fin"],
  ],
  Serpent: [
    ["head", "head"],
    ["eye", "eye"],
    ["eyeStripe", "eye stripe"],
    ["nostrils", "nostrils"],
    ["jaw", "jaw"],
    ["mouth", "mouth"],
    ["tongue", "tongue"],
    ["fangs", "fangs"],
    ["hood", "hood"],
    ["body", "body"],
    ["belly", "belly scales"],
    ["pattern", "pattern"],
    ["tail", "tail"],
    ["rattle", "rattle"],
  ],
  Reptile: [
    ["head", "head"],
    ["eye", "eye"],
    ["ear", "ear"],
    ["nostrils", "nostrils"],
    ["jaw", "jaw"],
    ["teeth", "teeth"],
    ["tongue", "tongue"],
    ["dewlap", "dewlap"],
    ["frill", "frill"],
    ["crest", "crest"],
    ["scutes", "scutes"],
    ["body", "body"],
    ["belly", "belly scales"],
    ["pattern", "pattern"],
    ["foreleg", "near foreleg"],
    ["hindleg", "near hind leg"],
    ["forelegFar", "far foreleg"],
    ["hindlegFar", "far hind leg"],
    ["foot", "feet"],
    ["tail", "tail"],
  ],
  Insect: [
    ["head", "head"],
    ["eye", "compound eye"],
    ["ocelli", "simple eyes"],
    ["antenna", "antenna"],
    ["mandible", "mandible"],
    ["proboscis", "proboscis"],
    ["thorax", "thorax"],
    ["waist", "waist"],
    ["abdomen", "abdomen"],
    ["pattern", "markings"],
    ["sting", "sting"],
    ["elytra", "elytra"],
    ["forewing", "forewing"],
    ["hindwing", "hind wing"],
    ["haltere", "haltere"],
    ["foreleg", "near foreleg"],
    ["midleg", "near middle leg"],
    ["hindleg", "near hind leg"],
  ],
  Arachnid: [
    ["cephalothorax", "cephalothorax"],
    ["eyes", "eyes"],
    ["chelicera", "chelicera"],
    ["fang", "fang"],
    ["pedipalp", "pedipalp"],
    ["pincer", "pincer"],
    ["abdomen", "abdomen"],
    ["pattern", "markings"],
    ["spinnerets", "spinnerets"],
    ["tail", "tail"],
    ["sting", "sting"],
    ["leg1", "near first leg"],
    ["leg2", "near second leg"],
    ["leg3", "near third leg"],
    ["leg4", "near fourth leg"],
  ],
  Cetacean: [
    ["head", "head"],
    ["eye", "eye"],
    ["eyePatch", "eye patch"],
    ["mouth", "mouth"],
    ["jaw", "lower jaw"],
    ["teeth", "teeth"],
    ["baleen", "baleen"],
    ["knobs", "tubercles"],
    ["blowhole", "blowhole"],
    ["spout", "spout"],
    ["grooves", "throat grooves"],
    ["body", "body"],
    ["belly", "belly"],
    ["pattern", "markings"],
    ["saddle", "saddle patch"],
    ["flank", "flank patch"],
    ["wrinkles", "wrinkled skin"],
    ["dorsalFin", "dorsal fin"],
    ["flipper", "near flipper"],
    ["flipperFar", "far flipper"],
    ["tail", "tail stock"],
    ["fluke", "flukes"],
  ],
  Chelonian: [
    ["head", "head"],
    ["eye", "eye"],
    ["beak", "beak"],
    ["mouth", "mouth"],
    ["ear", "ear patch"],
    ["neck", "neck"],
    ["carapace", "carapace"],
    ["scutes", "scutes"],
    ["vertebral", "vertebral scutes"],
    ["costal", "costal scutes"],
    ["marginal", "marginal scutes"],
    ["pattern", "markings"],
    ["plastron", "plastron"],
    ["hinge", "plastron hinge"],
    ["foreleg", "near foreleg"],
    ["hindleg", "near hind leg"],
    ["forelegFar", "far foreleg"],
    ["hindlegFar", "far hind leg"],
    ["flipper", "near front flipper"],
    ["flipperFar", "far front flipper"],
    ["tail", "tail"],
  ],
  Anuran: [
    ["head", "head"],
    ["eye", "eye"],
    ["nostril", "nostril"],
    ["mouth", "mouth"],
    ["tympanum", "eardrum (tympanum)"],
    ["vocalSac", "vocal sac"],
    ["parotoid", "parotoid gland"],
    ["fold", "skin fold"],
    ["body", "body"],
    ["belly", "belly"],
    ["flank", "flank"],
    ["pattern", "markings"],
    ["warts", "warts"],
    ["lateralLine", "lateral line"],
    ["foreleg", "near foreleg"],
    ["forelegFar", "far foreleg"],
    ["hindleg", "near hind leg"],
    ["hindlegFar", "far hind leg"],
    ["web", "webbing"],
    ["pads", "toe pads"],
    ["claws", "claws"],
    ["tail", "tadpole's tail"],
    ["tailFin", "tail fin"],
    ["gills", "tadpole's external gills"],
    ["spiracle", "spiracle"],
    ["spawn", "spawn"],
    ["jelly", "egg jelly"],
    ["embryo", "embryo"],
    ["leaf", "leaf"],
  ],
  Primate: [
    ["head", "head"],
    ["face", "face"],
    ["eye", "eye"],
    ["brow", "brow ridge"],
    ["muzzle", "muzzle"],
    ["nose", "nose"],
    ["mouth", "mouth"],
    ["canine", "canine teeth"],
    ["ear", "ear"],
    ["crest", "sagittal crest"],
    ["cheeks", "cheek pads (flanges)"],
    ["ring", "face ring"],
    ["mask", "eye patches"],
    ["mane", "mane"],
    ["body", "body"],
    ["belly", "belly"],
    ["saddle", "saddle"],
    ["arm", "near arm"],
    ["armFar", "far arm"],
    ["hand", "near hand"],
    ["thumb", "thumb"],
    ["leg", "near leg"],
    ["legFar", "far leg"],
    ["foot", "near foot"],
    ["toe", "opposable first toe"],
    ["tail", "tail"],
    ["food", "food"],
    ["branch", "branch"],
  ],
  Cephalopod: [
    ["mantle", "mantle"],
    ["head", "head"],
    ["eye", "eye"],
    ["siphon", "siphon (funnel)"],
    ["web", "web"],
    ["arm1", "near first arm"],
    ["arm2", "near second arm"],
    ["arm3", "near third arm"],
    ["arm4", "near fourth arm"],
    ["suckers", "suckers"],
    ["tentacle", "near tentacle"],
    ["club", "tentacle club"],
    ["fin", "near fin"],
    ["belly", "underside"],
    ["pattern", "chromatophore patches"],
    ["papillae", "papillae"],
    ["eyespot", "false eyespot (ocellus)"],
    ["display", "eyespots of the startle display"],
    ["ink", "ink cloud"],
    ["jet", "jet of water"],
    ["shell", "shell"],
    ["stripes", "flame stripes"],
    ["umbilicus", "umbilicus"],
    ["whorls", "whorls"],
    ["septa", "septa"],
    ["siphuncle", "siphuncle"],
    ["bodyChamber", "body chamber"],
    ["hood", "hood"],
    ["tentacles", "tentacles"],
  ],
  Crustacean: [
    ["carapace", "carapace"],
    ["rostrum", "rostrum"],
    ["eye", "stalked eye"],
    ["antenna", "antenna"],
    ["antennule", "antennule"],
    ["antennalScale", "antennal scale"],
    ["maxilliped", "mouthparts (maxillipeds)"],
    ["claw", "claw (cheliped)"],
    ["crusher", "crusher claw"],
    ["cutter", "cutter claw"],
    ["majorClaw", "great claw"],
    ["minorClaw", "small claw"],
    ["movableFinger", "movable finger"],
    ["fixedFinger", "fixed finger"],
    ["leg1", "first walking leg"],
    ["leg2", "second walking leg"],
    ["leg3", "third walking leg"],
    ["leg4", "fourth walking leg", { paddle: "swimming leg" }],
    ["leg5", "fifth walking leg"],
    ["paddle", "swimming paddle"],
    ["sternum", "breastplate (sternum)"],
    ["abdomen", "abdomen"],
    ["pleopods", "pleopods (swimmerets)"],
    ["tail", "tail fan"],
    ["telson", "telson"],
    ["uropod", "uropod"],
    ["pattern", "markings"],
    ["stripe", "dark stripe"],
  ],
  Cnidarian: [
    ["exumbrella", "bell (exumbrella)"],
    ["subumbrella", "underside of the bell (subumbrella)"],
    ["mesoglea", "jelly (mesoglea)"],
    ["margin", "margin of the bell"],
    ["lappets", "lappets"],
    ["velarium", "velarium"],
    ["rhopalia", "sense organs (rhopalia)", { velarium: "eyes (rhopalia)" }],
    ["rays", "stripes"],
    ["arm1", "oral arm"],
    ["manubrium", "manubrium"],
    ["lips", "lips"],
    ["pedalia", "pedalia"],
    ["stomach", "stomach"],
    ["pouches", "gastric pouches"],
    ["canals", "radial canals"],
    ["ringCanal", "ring canal"],
    ["gonads", "gonads"],
    ["column", "column"],
    ["tubercles", "sticky tubercles"],
    ["beads", "stinging beads (acrorhagi)"],
    ["stalk", "stalk"],
    ["pedalDisc", "pedal disc"],
    ["basalDisc", "basal disc"],
    ["oralDisc", "oral disc"],
    ["hypostome", "hypostome"],
    ["mouth", "mouth"],
    ["pharynx", "pharynx"],
    ["mesenteries", "mesenteries"],
    ["ectoderm", "outer skin (ectoderm)"],
    ["endoderm", "inner skin (endoderm)"],
    ["cavity", "gastrovascular cavity"],
    ["tentacles", "tentacles"],
    ["bud1", "bud"],
    ["food", "food"],
  ],
  Annelid: [
    ["body", "body"],
    ["prostomium", "prostomium"],
    ["peristomium", "peristomium"],
    ["mouth", "mouth"],
    ["segments", "segments"],
    ["annuli", "annuli"],
    ["clitellum", "clitellum (saddle)"],
    ["tubercles", "tubercula pubertatis"],
    ["setae", "setae (chaetae)"],
    ["parapodia", "parapodia"],
    ["chaetae", "chaetae (bristles)"],
    ["palps", "palps"],
    ["antennae", "antennae"],
    ["cirri", "tentacular cirri"],
    ["eyes", "eyes"],
    ["dorsalVessel", "dorsal blood vessel"],
    ["pharynx", "pharynx"],
    ["jaws", "jaws"],
    ["proboscis", "proboscis"],
    ["head", "head"],
    ["gills", "gills"],
    ["tail", "tail"],
    ["stripes", "stripes"],
    ["spots", "spots"],
    ["bands", "bands"],
    ["anteriorSucker", "front sucker"],
    ["posteriorSucker", "hind sucker"],
    ["radioles", "radioles (crown)"],
    ["collar", "collar"],
    ["thorax", "thorax"],
    ["abdomen", "abdomen"],
    ["tube", "tube"],
    ["pygidium", "pygidium"],
    ["anus", "anus"],
    ["analCirri", "anal cirri"],
    ["cuticle", "cuticle"],
    ["epidermis", "epidermis"],
    ["circularMuscle", "circular muscle"],
    ["longitudinalMuscle", "longitudinal muscle"],
    ["obliqueMuscle", "oblique muscle"],
    ["dorsoventralMuscle", "dorsoventral muscle"],
    ["coelom", "coelom"],
    ["botryoidal", "botryoidal tissue"],
    ["channels", "coelomic channels"],
    ["septa", "septa"],
    ["buccalCavity", "buccal cavity"],
    ["esophagus", "esophagus"],
    ["calciferousGlands", "calciferous glands"],
    ["crop", "crop"],
    ["gizzard", "gizzard"],
    ["intestine", "intestine"],
    ["typhlosole", "typhlosole"],
    ["chloragogen", "chloragogen tissue"],
    ["ventralVessel", "ventral blood vessel"],
    ["subneuralVessel", "subneural vessel"],
    ["hearts", "hearts (aortic arches)"],
    ["brain", "brain"],
    ["nerveCord", "ventral nerve cord"],
    ["nephridia", "nephridia"],
    ["aciculae", "aciculae"],
  ],
  Gastropod: [
    ["shell", "shell"],
    ["spire", "spire"],
    ["bodyWhorl", "body whorl"],
    ["suture", "suture"],
    ["aperture", "aperture"],
    ["lip", "outer lip"],
    ["callus", "parietal callus"],
    ["siphonalCanal", "siphonal canal"],
    ["bands", "color bands"],
    ["operculum", "operculum"],
    ["body", "body"],
    ["foot", "foot"],
    ["sole", "sole"],
    ["pedalWaves", "pedal waves"],
    ["head", "head"],
    ["mouth", "mouth"],
    ["tentacles", "tentacles"],
    ["lowerTentacles", "lower tentacles"],
    ["eyes", "eyes"],
    ["siphon", "siphon"],
    ["mantle", "mantle"],
    ["pneumostome", "pneumostome (breathing pore)"],
    ["keel", "keel"],
    ["spots", "spots"],
    ["stripes", "stripes"],
    ["tubercles", "tubercles"],
    ["rhinophores", "rhinophores"],
    ["gills", "gills"],
    ["shellWall", "shell wall"],
    ["columella", "columella"],
    ["gonad", "gonad"],
    ["digestiveGland", "digestive gland"],
    ["stomach", "stomach"],
    ["mantleCavity", "mantle cavity"],
    ["kidney", "kidney"],
    ["heart", "heart"],
    ["gill", "gill (ctenidium)"],
    ["columellarMuscle", "columellar muscle"],
    ["radula", "radula"],
  ],
  Bivalve: [
    ["rightValve", "right valve"],
    ["leftValve", "left valve"],
    ["umbo", "umbo (beak)"],
    ["hinge", "hinge"],
    ["ligament", "hinge ligament"],
    ["growthLines", "growth lines"],
    ["ribs", "ribs"],
    ["ears", "ears"],
    ["margin", "margin"],
    ["inside", "inside of the valve"],
    ["mantle", "mantle edge"],
    ["tentacles", "tentacles"],
    ["eyes", "eyes"],
    ["foot", "foot"],
    ["incurrentSiphon", "incurrent siphon"],
    ["excurrentSiphon", "excurrent siphon"],
    ["byssus", "byssus"],
    ["stain", "violet stain"],
    ["pallialLine", "pallial line"],
    ["anteriorAdductor", "anterior adductor muscle"],
    ["posteriorAdductor", "posterior adductor muscle"],
    ["adductor", "adductor muscle"],
    ["catchMuscle", "catch muscle"],
    ["gills", "gills"],
    ["labialPalps", "labial palps"],
    ["visceralMass", "visceral mass"],
    ["gonad", "gonad"],
    ["digestiveGland", "digestive gland"],
    ["heart", "heart"],
    ["teeth", "hinge teeth"],
  ],
  Bat: [
    ["leftWing", "left wing"],
    ["rightWing", "right wing"],
    ["humerus", "upper arm (humerus)"],
    ["forearm", "forearm (radius)"],
    ["thumb", "thumb"],
    ["metacarpals", "hand bones (metacarpals)"],
    ["phalanges", "finger bones (phalanges)"],
    ["claws", "claws"],
    ["propatagium", "membrane before the arm (propatagium)"],
    ["dactylopatagium", "membrane between the fingers (dactylopatagium)"],
    ["plagiopatagium", "wing membrane to the body (plagiopatagium)"],
    ["uropatagium", "tail membrane (uropatagium)"],
    ["calcar", "calcar"],
    ["legs", "legs"],
    ["feet", "feet"],
    ["toeClaws", "toe claws"],
    ["tail", "tail"],
    ["body", "body"],
    ["head", "head"],
    ["muzzle", "muzzle"],
    ["ears", "ears"],
    ["tragus", "tragus"],
    ["eyes", "eyes"],
    ["collar", "collar"],
    ["call", "echolocation call"],
    ["echo", "echo"],
  ],
  Salamander: [
    ["head", "head"],
    ["eye", "eye"],
    ["nostril", "nostril"],
    ["mouth", "mouth"],
    ["parotoids", "parotoid glands"],
    ["gills", "external gills"],
    ["fin", "fin"],
    ["body", "trunk"],
    ["grooves", "costal grooves"],
    ["belly", "belly"],
    ["pattern", "markings"],
    ["foreleg", "near foreleg"],
    ["hindleg", "near hind leg"],
    ["forelegFar", "far foreleg"],
    ["hindlegFar", "far hind leg"],
    ["toes", "toes"],
    ["tail", "tail"],
  ],
  Echinoderm: [
    ["arms", "arms"],
    ["disc", "central disc"],
    ["test", "test"],
    ["ambulacra", "ambulacra"],
    ["madreporite", "madreporite"],
    ["spines", "spines"],
    ["armSpines", "arm spines"],
    ["eyespots", "eyespots"],
    ["tubeFeet", "tube feet"],
    ["ambulacralGroove", "ambulacral groove"],
    ["grooveSpines", "groove spines"],
    ["oralSurface", "oral surface"],
    ["mouth", "mouth"],
    ["peristome", "peristome"],
    ["oralSpines", "oral spines"],
    ["stomach", "stomach"],
    ["apicalDisc", "apical disc"],
    ["periproct", "periproct"],
    ["teeth", "teeth"],
    ["gills", "gills"],
    ["buccalFeet", "buccal tube feet"],
    ["armPlates", "arm plates"],
    ["ventralPlates", "ventral arm plates"],
    ["bands", "bands"],
    ["radialShields", "radial shields"],
    ["spinelets", "spinelets"],
    ["jaws", "jaws"],
    ["oralShields", "oral shields"],
    ["bursalSlits", "bursal slits"],
    ["bodyWall", "body wall"],
    ["ossicles", "ossicles"],
    ["coelom", "coelom"],
    ["stoneCanal", "stone canal"],
    ["axialGland", "axial gland"],
    ["ringCanal", "ring canal"],
    ["tiedemannBodies", "Tiedemann's bodies"],
    ["radialCanal", "radial canal"],
    ["radialNerve", "radial nerve"],
    ["ampullae", "ampullae"],
    ["cardiacStomach", "cardiac stomach"],
    ["pyloricStomach", "pyloric stomach"],
    ["pyloricCeca", "pyloric ceca"],
    ["intestine", "intestine"],
    ["rectalCeca", "rectal ceca"],
    ["rectum", "rectum"],
    ["anus", "anus"],
    ["gonad", "gonad"],
    ["gonopore", "gonopore"],
    ["lantern", "Aristotle's lantern"],
    ["lanternMuscles", "lantern muscles"],
    ["esophagus", "esophagus"],
  ],
  Sponge: [
    ["body", "body"],
    ["osculum", "osculum"],
    ["rim", "lip of the osculum"],
    ["spongocoel", "spongocoel (atrium)"],
    ["fringe", "fringe of spicules"],
    ["conules", "conules"],
    ["spicules", "spicules"],
    ["crust", "crust"],
    ["oscula", "oscula"],
    ["branches", "branches"],
    ["rock", "rock"],
    ["inflow", "water drawn in"],
    ["outflow", "water jetted out"],
    ["pinacoderm", "pinacoderm (skin)"],
    ["mesohyl", "mesohyl"],
    ["pores", "pores (ostia)"],
    ["ostia", "ostia"],
    ["incurrentCanals", "incurrent canals"],
    ["radialCanals", "radial canals"],
    ["chambers", "choanocyte chambers"],
    ["choanoderm", "choanoderm (collar cell lining)"],
    ["apopyles", "apopyles"],
    ["excurrentCanals", "excurrent canals"],
    ["pinacocytes", "pinacocytes"],
    ["porocytes", "porocytes"],
    ["choanocytes", "choanocytes (collar cells)"],
    ["collars", "collars"],
    ["flagella", "flagella"],
    ["amoebocytes", "amoebocytes"],
    ["spongin", "spongin fibers"],
    ["water", "water"],
  ],
  Coral: [
    ["colony", "colony"],
    ["branches", "branches"],
    ["axial", "growing tips (axial corallites)"],
    ["plate", "plate"],
    ["stalk", "stalk"],
    ["margin", "growing margin"],
    ["branchlets", "branchlets"],
    ["valleys", "valleys"],
    ["ridges", "ridges"],
    ["grooves", "grooves along the ridges"],
    ["corallites", "corallites"],
    ["calices", "calices"],
    ["polyps", "polyps, out to feed"],
    ["coenosteum", "coenosteum"],
    ["septa", "septa"],
    ["columella", "columella"],
    ["tentacles", "tentacles"],
    ["nematocysts", "stinging cells (nematocysts)"],
    ["oralDiscs", "oral discs"],
    ["mouths", "mouths"],
    ["polyp", "polyp"],
    ["oralDisc", "oral disc"],
    ["mouth", "mouth"],
    ["pharynx", "pharynx"],
    ["mesenteries", "mesenteries"],
    ["filaments", "mesenterial filaments"],
    ["cavity", "gastrovascular cavity"],
    ["epidermis", "epidermis"],
    ["mesoglea", "mesoglea"],
    ["gastrodermis", "gastrodermis"],
    ["zooxanthellae", "zooxanthellae (symbiotic algae)"],
    ["coenosarc", "coenosarc"],
    ["calicodermis", "calicodermis"],
    ["skeleton", "skeleton"],
    ["theca", "theca (corallite wall)"],
    ["dissepiments", "dissepiments"],
    ["pores", "pores of the skeleton"],
  ],
  Plant: [
    ["stem", "stem"],
    ["trunk", "trunk"],
    ["limbs", "limbs"],
    ["crown", "crown"],
    ["leaves", "leaves"],
    ["petiole", "leaf stalk (petiole)"],
    ["blade", "leaf blade"],
    ["veins", "veins"],
    ["rachis", "rachis"],
    ["leaflets", "leaflets"],
    ["tendrils", "tendrils"],
    ["stipules", "stipules"],
    ["cane", "cane"],
    ["canes", "canes"],
    ["prickles", "prickles"],
    ["flower", "flower"],
    ["flowers", "flowers"],
    ["outerTepal", "outer tepal"],
    ["innerTepal", "inner tepal"],
    ["blotch", "blotch"],
    ["filament", "filament"],
    ["anther", "anther"],
    ["pistil", "pistil"],
    ["ovary", "ovary"],
    ["stigma", "stigma"],
    ["head", "flower head (capitulum)"],
    ["rays", "ray florets", { heartwood: "rays" }],
    ["discFlorets", "disc florets"],
    ["openFlorets", "disc florets in flower"],
    ["bracts", "bracts (involucre)"],
    ["standard", "standard (banner)"],
    ["wings", "wings"],
    ["keel", "keel"],
    ["calyx", "calyx"],
    ["pedicel", "flower stalk (pedicel)"],
    ["fruit", "fruit"],
    ["pod", "pod"],
    ["capsule", "capsule"],
    ["seeds", "seeds"],
    ["cotyledons", "seed leaves (cotyledons)"],
    ["seed", "seed"],
    ["radicle", "radicle"],
    ["roots", "roots"],
    ["nodules", "root nodules"],
    ["bulb", "bulb"],
    ["tunic", "tunic"],
    ["basalPlate", "basal plate"],
    ["soil", "soil"],
    ["midrib", "midrib"],
    ["catkins", "male catkins"],
    ["femaleFlower", "female flower"],
    ["acorns", "acorns"],
    ["nut", "nut"],
    ["cup", "cup (cupule)"],
    ["achene", "achene"],
    ["hips", "hips"],
    ["hip", "hip"],
    ["scar", "scar of the fallen sepals"],
    ["wall", "fleshy cup (hypanthium)"],
    ["achenes", "achenes (the fruits)"],
    ["berries", "berries"],
    ["bloom", "waxy bloom"],
    ["flesh", "flesh"],
    ["corolla", "corolla"],
    ["raceme", "raceme"],
    ["openPod", "pod, split open"],
    ["hypocotyl", "hypocotyl"],
    ["epicotyl", "epicotyl"],
    ["firstLeaves", "first true leaves", { fascicles: "first needles" }],
    ["hilum", "hilum"],
    ["cuticle", "cuticle"],
    ["upperEpidermis", "upper epidermis"],
    ["palisade", "palisade mesophyll"],
    ["spongy", "spongy mesophyll"],
    ["airSpaces", "air spaces"],
    ["chloroplasts", "chloroplasts"],
    ["lowerEpidermis", "lower epidermis"],
    ["stomata", "stomata"],
    ["guardCells", "guard cells"],
    ["vein", "vein (vascular bundle)"],
    ["bundleSheath", "bundle sheath"],
    ["xylem", "xylem"],
    ["phloem", "phloem"],
    ["hairs", "hairs (trichomes)"],
    ["epidermis", "epidermis"],
    ["collenchyma", "collenchyma"],
    ["cortex", "cortex"],
    ["bundles", "vascular bundles"],
    ["cambium", "cambium"],
    ["fibers", "fibers"],
    ["pith", "pith"],
    ["hollow", "hollow"],
    ["bark", "bark"],
    ["sapwood", "sapwood"],
    ["heartwood", "heartwood"],
    ["rings", "growth rings"],
    ["pores", "vessels (pores)"],
    // A flower with sepals has petals; one without, tepals.
    ["innerFace", "tepals' inner face", { sepal: "petals' inner face" }],
    ["tepal", "tepal", { sepal: "petal" }],
    ["receptacle", "receptacle"],
    ["locule", "locule"],
    ["ovules", "ovules"],
    ["ovaries", "ovaries"],
    ["anthers", "anthers"],
    ["chaff", "chaff (paleae)"],
    ["ray", "ray floret"],
    ["stamens", "stamens"],
    ["staminalTube", "staminal tube (9 stamens fused)"],
    ["freeStamen", "free stamen"],
    ["style", "style"],
    // A maize kernel's pericarp is its hull in the milling trade; a
    // wheat or rice grain's hull is its lemma and palea, round the
    // pericarp, which is part of the bran.
    [
      "pericarp",
      "pericarp (hull)",
      { crease: "pericarp", paddyHull: "pericarp" },
    ],
    ["seedCoat", "seed coat (testa)"],
    ["cotyledon", "cotyledon"],
    ["endosperm", "endosperm"],
    ["embryo", "embryo"],
    ["embryoAxis", "embryo axis"],
    ["plumule", "plumule"],
    ["frond", "frond"],
    ["pinnae", "pinnae"],
    ["stipe", "stipe (frond stalk)"],
    ["crozier", "fiddlehead (crozier)"],
    ["rhizome", "rhizome"],
    ["scales", "scales"],
    ["segments", "pinnules"],
    ["costa", "pinna midrib (costa)"],
    ["sori", "sori"],
    ["indusium", "indusium"],
    ["sporangia", "sporangia"],
    ["annulus", "annulus"],
    ["stalks", "sporangium stalks"],
    ["spores", "spores"],
    ["spore", "spore"],
    ["prothallus", "prothallus (gametophyte)"],
    ["rhizoids", "rhizoids"],
    ["youngFern", "young fern (sporophyte)"],
    ["root", "first root"],
    ["shoots", "leafy shoots (gametophytes)"],
    ["splashCups", "splash cups (male shoots)"],
    ["sporophytes", "sporophytes"],
    ["setae", "setae (stalks)"],
    ["seta", "seta (stalk)"],
    ["capsules", "capsules"],
    ["operculum", "lid (operculum)"],
    ["calyptra", "hood (calyptra)"],
    ["peristome", "peristome teeth"],
    ["epiphragm", "epiphragm"],
    ["sheath", "leaf sheath", { fascicles: "fascicle sheath" }],
    ["lamellae", "lamellae"],
    ["terminalCells", "notched top cells"],
    ["capsuleWall", "capsule wall"],
    ["airSpace", "air space"],
    ["sporeSac", "spore sac"],
    ["columella", "columella"],
    ["protonema", "protonema"],
    ["youngShoots", "young shoots"],
    ["arms", "arms"],
    ["pulp", "pulp"],
    // A hollow culm's outer band is a ring of fibers, its sclerenchyma.
    ["rind", "rind", { hollow: "sclerenchyma" }],
    ["rib", "rib"],
    ["crest", "rib crest"],
    ["areoles", "areoles"],
    ["spines", "spines"],
    ["centralSpines", "central spines"],
    ["floralTube", "floral tube"],
    ["chlorenchyma", "chlorenchyma"],
    ["chlorenchymaCells", "palisade chlorenchyma"],
    ["parenchyma", "water-storing parenchyma"],
    ["woodyRods", "woody rods"],
    ["hypodermis", "hypodermis"],
    ["stoma", "stoma, sunk in its pit"],
    ["airChannel", "air channel"],
    ["sheaths", "leaf sheaths"],
    ["braceRoots", "brace roots"],
    ["tassel", "tassel (male flowers)"],
    ["ear", "ear"],
    ["silks", "silks"],
    ["ligule", "ligule"],
    ["auricles", "auricles"],
    ["branch", "tassel branch"],
    ["glumes", "glumes"],
    ["spike", "spike (ear)"],
    ["panicle", "panicle"],
    ["headSpikelets", "spikelets"],
    ["branches", "panicle branches"],
    ["awns", "awns"],
    ["awn", "awn"],
    ["tillers", "tillers"],
    ["lemmas", "lemmas"],
    ["lemma", "lemma"],
    ["palea", "palea"],
    ["sterileLemmas", "sterile lemmas"],
    ["crease", "crease"],
    ["brush", "brush"],
    ["paddyHull", "hull (lemma and palea)"],
    ["mestome", "mestome sheath"],
    ["filaments", "filaments"],
    ["husk", "husk"],
    ["husks", "husks"],
    ["kernels", "kernels"],
    ["grain", "grain"],
    ["tipCap", "tip cap"],
    ["coleoptile", "coleoptile"],
    ["coleorhiza", "coleorhiza"],
    ["scutellum", "scutellum"],
    ["aleurone", "aleurone layer"],
    ["flouryEndosperm", "floury endosperm"],
    ["mesophyll", "mesophyll"],
    ["wreath", "mesophyll wreath (Kranz)"],
    ["bulliform", "bulliform cells"],
    ["groundTissue", "ground tissue"],
    ["lacuna", "protoxylem lacuna"],
    ["mucilage", "mucilage"],
    ["rootCap", "root cap"],
    ["statoliths", "statoliths"],
    ["borderCells", "border cells"],
    ["quiescentCenter", "quiescent center"],
    ["meristem", "meristem"],
    ["nuclei", "nuclei"],
    ["endodermis", "endodermis"],
    ["stele", "stele"],
    ["rootHairs", "root hairs"],
    ["elongationZone", "elongation zone"],
    ["maturationZone", "maturation zone"],
    ["berry", "berry"],
    ["sepal", "sepal"],
    ["petal", "petal"],
    ["trap", "trap (leaf blade)"],
    ["lobe", "lobe"],
    ["trapFace", "trap's inner face"],
    ["triggerHairs", "trigger hairs"],
    ["cilia", "marginal spikes (cilia)"],
    ["glands", "digestive glands"],
    ["prey", "prey"],
    ["remains", "prey's remains"],
    ["lobes", "lobes"],
    ["outerEpidermis", "outer epidermis"],
    ["innerEpidermis", "inner epidermis"],
    ["glandCells", "gland cells"],
    ["triggerHair", "trigger hair"],
    ["sensoryCells", "sensory cells"],
    ["mud", "mud"],
    ["water", "water"],
    ["waterSurface", "water surface"],
    ["scars", "leaf scars"],
    ["underside", "underside"],
    ["peduncle", "flower stalk (peduncle)"],
    ["coil", "coiled stalk"],
    ["sclereids", "star-shaped sclereids"],
    ["airCanals", "air canals"],
    ["smallCanals", "small air canals"],
    ["upperBark", "upper bark"],
    ["fascicles", "fascicles (needle bundles)"],
    ["needles", "needles"],
    ["pollenCones", "pollen cones (male)"],
    ["seedCones", "seed cones (female)"],
    ["seedCone", "seed cone (female)"],
    ["umbo", "boss (umbo)"],
    ["wing", "wing"],
    ["folds", "infolded cell walls"],
    ["resinCanals", "resin canals"],
    ["epithelium", "resin canal lining (epithelium)"],
    ["stomatalPits", "stomatal pits"],
    ["transfusion", "transfusion tissue"],
  ],
};

/**
 * Props that show parts a body plan hides at rest, as an open mouth
 * shows a snake's tongue and fangs: its parts are what it draws at rest
 * or in any of these.
 */
export const PLAN_SHOWS: Readonly<
  Record<string, readonly Readonly<Record<string, unknown>>[]>
> = {
  Serpent: [{ mood: "alert" }, { mood: "striking" }],
  Reptile: [{ mood: "alert" }, { mood: "threatening" }],
  Insect: [{ mood: "feeding" }, { mood: "defensive" }, { mood: "flying" }],
  Arachnid: [{ mood: "threat" }],
  Cetacean: [{ mood: "feeding" }, { blow: 0.4 }],
  Chelonian: [{ mood: "alert" }, { mood: "withdrawn" }],
  Anuran: [
    { mood: "calling" },
    { mood: "defensive" },
    { stage: "egg" },
    { stage: "tadpole" },
    { stage: "hindlegs" },
    { stage: "hindlegs", view: "above" },
    { view: "above" },
  ],
  Primate: [
    { mood: "display", pose: "upright" },
    { mood: "feeding", pose: "sit" },
    { pose: "hang" },
    { pose: "sit" },
  ],
  Cephalopod: [
    { mood: "threatened" },
    { mood: "display" },
    { mood: "hunting" },
    { mood: "camouflaged" },
    { jet: 0.45 },
    { section: true },
  ],
  Crustacean: [{ view: "above" }, { view: "below" }],
  Cnidarian: [{ section: true }, { feed: 0.3 }],
  Annelid: [
    { mood: "feeding" },
    { section: "across" },
    { section: "along" },
    { tube: false },
  ],
  Gastropod: [{ view: "aperture" }, { section: "along" }],
  Bivalve: [{ section: "open" }],
  Bat: [
    { view: "side", mood: "roosting" },
    { call: 0.7, prey: 3 },
  ],
  Echinoderm: [
    { view: "above" },
    { view: "side" },
    { view: "below" },
    { view: "below", mood: "feeding" },
    { mood: "feeding" },
    { section: "along" },
  ],
  Sponge: [{ view: "above" }, { section: "along" }, { section: "wall" }],
  Coral: [
    { mood: "night" },
    { view: "close" },
    { view: "close", mood: "night" },
    { section: true, mood: "night" },
  ],
  Plant: [
    { roots: true },
    { grow: 6 },
    { organ: "leaf" },
    { organ: "flower" },
    { organ: "fruit" },
    { organ: "seed" },
    { organ: "seed", grow: 3 },
    { organ: "leaf", section: true },
    { organ: "flower", section: true },
    { organ: "stem", section: true },
    { organ: "seed", section: true },
    { grow: 4 },
    { organ: "spores" },
    { organ: "spores", grow: 0 },
    { organ: "spores", grow: 3 },
    { organ: "spores", section: true },
    { organ: "root", section: true },
    { catch: 3 },
    { catch: 5 },
    { organ: "fruit", grow: 0 },
    { organ: "petiole", section: true },
  ],
};

/** Every key an element tree holds, at any depth. */
function keysIn(tree: unknown, out: Set<string>): Set<string> {
  for (const e of Array.isArray(tree) ? tree : [tree]) {
    if (e === null || typeof e !== "object") {
      continue;
    }
    const { key, children } = e as { key?: unknown; children?: unknown };
    if (typeof key === "string") {
      out.add(key);
    }
    if (children !== undefined) {
      keysIn(children, out);
    }
  }
  return out;
}

/**
 * The parts a build's drawing keys, as its asset lists them: the plan's
 * parts (PLAN_PARTS) its component draws for it, standing, at rest.
 * `ctx` is what the component's render reads of a context; a body plan
 * reads nothing of it at rest.
 */
export function speciesParts(
  plan: string,
  comp: Pick<ComponentSpec<unknown>, "props" | "render">,
  build: Readonly<Record<string, unknown>>,
  ctx: Parameters<ComponentSpec<unknown>["render"]>[1],
): { readonly key: string; readonly name: string }[] {
  const drawn = new Set<string>();
  for (const shown of [{}, ...(PLAN_SHOWS[plan] ?? [])]) {
    try {
      keysIn(comp.render(comp.props.parse({ ...build, ...shown }), ctx), drawn);
    } catch (e) {
      // A pose this animal cannot take, as flight without wings, shows nothing.
      if (Object.keys(shown).length === 0 || !(e instanceof RenderError)) {
        throw e;
      }
    }
  }
  return (PLAN_PARTS[plan] ?? [])
    .filter(([key]) => drawn.has(key))
    .map(([key, name, beside = {}]) => ({
      key,
      name:
        Object.entries(beside).find(([other]) => drawn.has(other))?.[1] ?? name,
    }));
}
