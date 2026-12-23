import assert from "node:assert/strict";
import fs from "node:fs";
import { suite, test } from "node:test";
import {
  ICON_NAMES,
  STANDARD_COMPONENTS,
  isBodyPlan,
  offered,
} from "@vizmode/scene";
import { TOPICS, guideFor, guideText } from "../src/guides.ts";
import { DESCRIPTION_BUDGET } from "../src/tools.ts";
import { STORY_TITLE_LIMIT } from "../src/naming.ts";
import { CORE, manual } from "../src/primer.ts";

/**
 * Words that name a species, and the forms that a plan draws are not
 * among them: what teaches bodies may say "fish" and "snakes", never a
 * cat or a honey bee.
 */
const SPECIES_WORDS = [
  "dog",
  "cat",
  "horse",
  "cow",
  "lion",
  "mouse",
  "hamster",
  "crow",
  "owl",
  "hawk",
  "duck",
  "heron",
  "robin",
  "raptor",
  "songbird",
  "robot",
  "dragon",
  // Not "spider" or "insect": since Insect and Arachnid they name
  // forms the plans draw, as "fish" and "snakes" do, not a species.
  "bee",
  "ant",
  "tarantula",
  // Nor "frog" or "toad", the forms Anuran draws.
  "bullfrog",
  // Nor "ape", "monkey" or "lemur", the forms Primate draws.
  "chimpanzee",
  "gorilla",
  "baboon",
  "gibbon",
  // Nor "octopus", "squid", "cuttlefish" or "nautilus", the forms
  // Cephalopod draws.
  "vulgaris",
  "two-spot",
  "longfin",
  "pompilius",
  "humboldt",
  // Nor "crab", "lobster", "crayfish" or "shrimp", the forms
  // Crustacean draws, or "fiddler", its claws.
  "dungeness",
  "sapidus",
  "clarkii",
  "monodon",
  "pugilator",
  "prawn",
  // Nor "jellyfish", "anemone" or "hydra", the forms Cnidarian draws.
  "moon",
  "lion",
  "nettle",
  "wasp",
  "beadlet",
  "aurelia",
  "chironex",
  // Nor "earthworm", "leech", "ragworm", "lugworm" or "fan worm",
  // the forms Annelid draws.
  "terrestris",
  "fetida",
  "medicinalis",
  "diversicolor",
  "pavonina",
  "nightcrawler",
  "wiggler",
  "peacock",
  "lob",
  // Nor "snail", "slug", "nudibranch", "clam", "mussel" or "scallop",
  // the forms Gastropod and Bivalve draw.
  "garden snail",
  "aspersum",
  "common whelk",
  "buccinum",
  "leopard slug",
  "limax",
  "sea lemon",
  "doris",
  "hard clam",
  "quahog",
  "mercenaria",
  "blue mussel",
  "mytilus",
  "bay scallop",
  "argopecten",
  // Nor "sea star", "brittle star" or "sea urchin", the forms
  // Echinoderm draws.
  "common starfish",
  "asterias",
  "rubens",
  "ochre",
  "pisaster",
  "strongylocentrotus",
  "purpuratus",
  "ophiothrix",
  // Nor "bat", the plan Bat draws.
  "little brown",
  "myotis",
  "lucifugus",
  "egyptian",
  "rousette",
  "rousettus",
  "aegyptiacus",
  // Nor a marsupial species: "kangaroo" and "koala" are Marsupial's forms.
  "red kangaroo",
  "osphranter",
  "macropus",
  "phascolarctos",
  "cinereus",
  // Nor a pinniped species: "seal", "sea lion" and "walrus" are the
  // kinds Pinniped's choices draw.
  "harbor seal",
  "phoca",
  "vitulina",
  "california sea lion",
  "zalophus",
  "odobenus",
  // Nor a hoofed or heavy mammal, nor an ostrich.
  "sus domesticus",
  "ovis aries",
  "dromedary",
  "ceratotherium",
  "struthio",
  // Nor a seahorse species, Syngnathid's.
  "lined seahorse",
  "hippocampus erectus",
  "leafy seadragon",
  "phycodurus",
  // Nor a dinosaur species: "theropod", "sauropod", "ceratopsian" and
  // "stegosaur" are Dinosaur's forms.
  "tyrannosaurus",
  "velociraptor",
  "triceratops",
  "stegosaurus",
  "brachiosaurus",
  // Nor a fungus species: "mushroom", "bracket", "puffball", "mold" and
  // "lichen" are Fungus's forms.
  "field mushroom",
  "fly agaric",
  "penny bun",
  "turkey tail",
  "gem-studded",
  "bread mold",
  "xanthoria",
  // Nor a monotreme species: "platypus" and "echidna" are Monotreme's forms.
  "duck-billed",
  "ornithorhynchus",
  "short-beaked",
  "tachyglossus",
  // Nor "centipede" or "millipede", the forms Myriapod draws.
  "brown centipede",
  "lithobius",
  "forficatus",
  "snake millipede",
  "tachypodoiulus",
  // Nor a cell that is a species: "bacterium", "yeast" and
  // "amoeba" name kinds, Cell's forms.
  "e. coli",
  "escherichia",
  "saccharomyces",
  "paramecium caudatum",
  "amoeba proteus",
  // Nor "sea cucumber", a form Echinoderm draws.
  "japanese sea cucumber",
  "apostichopus",
  "japonicus",
  "manamako",
  "orange-footed",
  "cucumaria",
  "frondosa",
  // Nor "salamander" or "newt", the plan Salamander draws.
  "fire salamander",
  "salamandra salamandra",
  "smooth newt",
  "lissotriton",
  "vulgaris",
  "axolotl",
  "ambystoma",
  "mexicanum",
  "fragilis",
  // Nor a vase, barrel, tubes, crust or branches, the forms Sponge
  // draws, nor branching, massive, brain or plate, Coral's.
  "sycon",
  "ciliatum",
  "leucosolenia",
  "botryoides",
  "giant barrel",
  "xestospongia",
  "muta",
  "yellow tube",
  "aplysina",
  "fistularis",
  "breadcrumb",
  "halichondria",
  "panicea",
  "mermaid's glove",
  "haliclona",
  "oculata",
  "staghorn",
  "acropora",
  "cervicornis",
  "grooved brain",
  "diploria",
  "labyrinthiformis",
  "mountainous star",
  "orbicella",
  "faveolata",
  "table coral",
  "hyacinthus",
  // Nor a herb or a tree, the forms Plant draws, by its species.
  "tulip",
  "gesneriana",
  "sunflower",
  "helianthus",
  "annuus",
  "garden pea",
  "pisum",
  "sativum",
  "lathyrus",
  "oleraceus",
  "oak",
  "quercus",
  "robur",
  "maize",
  "zea",
  "mays",
  "male fern",
  "dryopteris",
  "filix-mas",
  "haircap",
  "polytrichum",
  "commune",
  "saguaro",
  "carnegiea",
  "gigantea",
  "scots pine",
  "pinus",
  "sylvestris",
  "flytrap",
  "dionaea",
  "muscipula",
  "water lily",
  "nymphaea",
  // Nor a shrub or a cereal by its species.
  "dog rose",
  "rosa",
  "canina",
  "blueberry",
  "blueberries",
  "vaccinium",
  "corymbosum",
  "wheat",
  "triticum",
  "aestivum",
  "rice",
  "oryza",
  "sativa",
  // Nor a floating plant by its species.
  "duckweed",
  "lemna",
  "minor",
  // Nor a rosette by its species.
  "aloe",
  "vera",
  "barbadensis",
  // Nor a pseudostem herb by its species.
  "banana",
  "musa",
  "acuminata",
  "cavendish",
  // Nor a kelp, the brown alga Plant draws, by its species.
  "giant kelp",
  "macrocystis",
  "pyrifera",
  "bladder kelp",
  "huiro",
  "bull kelp",
  "bullwhip kelp",
  "ribbon kelp",
  "nereocystis",
  "luetkeana",
  // Nor an epiphyte, by its species.
  "moth orchid",
  "moon orchid",
  "phalaenopsis",
  "amabilis",
  // Nor a vine, by its species.
  "pitcher plant",
  "raffles",
  "rafflesiana",
  "nepenthes",
];

/** The species words a text says, by the word. */
function speciesIn(text: string): string[] {
  // "Sea lion" is a kind Pinniped draws, and no lion.
  const said = text.replace(/\bsea lions?\b/gi, "");
  return SPECIES_WORDS.filter((kind) =>
    new RegExp(`\\b${kind}s?\\b`, "i").test(said),
  );
}

/** The kinds of the assets each plan draws, by the plan. */
const ASSETS_OF: ReadonlyMap<string, readonly string[]> = (() => {
  const dir = new URL("../../scene/rigs/species/", import.meta.url);
  const out = new Map<string, string[]>();
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith(".json"))) {
    const asset = JSON.parse(fs.readFileSync(new URL(f, dir), "utf8")) as {
      kind: string;
      body?: { plan?: string };
    };
    const plan = asset.body?.plan;
    if (plan !== undefined) {
      out.set(plan, [...(out.get(plan) ?? []), asset.kind]);
    }
  }
  return out;
})();

/**
 * The figures guide's words that teach bodies, from BODIES to GROWING
 * THINGS, but for the sections about one subject: those whose
 * components, the ones they add, each draw one asset of their own and
 * no species, as Heartworm draws only heartworm's cycle. Those say
 * their subject. A body drawn as one species, the water bear's, is
 * still a body.
 */
function teachingBodies(figures: string): string {
  const stretch = figures.slice(
    figures.indexOf("BODIES"),
    figures.indexOf("GROWING THINGS"),
  );
  const ofOne = (use: string): boolean => {
    const kinds = ASSETS_OF.get(use) ?? [];
    return kinds.length === 1 && kinds[0] !== "species";
  };
  return stretch
    .split(/\n(?=[A-Z][A-Z0-9 ,'&-]*[A-Z]\n)/)
    .filter((section) => {
      const used = [...section.matchAll(/"use": "([A-Za-z]+)"/g)].map(
        (m) => m[1]!,
      );
      return used.length === 0 || !used.every(ofOne);
    })
    .join("\n");
}

void suite("guides", () => {
  void test("the manual gives the story title's limit", () => {
    assert.match(
      manual(STANDARD_COMPONENTS),
      new RegExp(`"title": "[^"]*up to ${STORY_TITLE_LIMIT} characters"`),
    );
  });

  void test("every standard component is taught: in the core, or in a guide", () => {
    for (const name of offered(STANDARD_COMPONENTS)) {
      assert.ok(
        CORE.includes(name) || guideFor(name) !== undefined,
        `${name} is in neither the core nor a guide`,
      );
    }
  });

  void test("each guide carries its components' full props", () => {
    for (const topic of TOPICS) {
      const text = guideText(topic, STANDARD_COMPONENTS);
      assert.match(text, new RegExp(`^GUIDE: ${topic}`));
    }
    assert.match(
      guideText("code", STANDARD_COMPONENTS),
      /Code\(source: string/,
    );
    assert.match(
      guideText("figures", STANDARD_COMPONENTS),
      /Stem\(from=\[0,0\], heading=90/,
    );
    const threeD = guideText("3d", STANDARD_COMPONENTS);
    for (const name of [
      "Surface(f: string",
      "Points(n=24",
      "Axes3D(length=2",
      "Mesh(",
      "Sheet(size=4",
      "Strands(strands:",
      "Helix(turns=2",
    ]) {
      assert.ok(threeD.includes(name), `the 3d guide carries ${name}`);
    }
  });

  void test("the guides teach depth, picking parts, leaders' angles, the draft's words and parts lists", () => {
    const threeD = guideText("3d", STANDARD_COMPONENTS);
    assert.match(threeD, /"fog": 0\.5 fades each strand along its length/);
    assert.match(threeD, /A strand keeps its width all along/);
    assert.match(threeD, /WOUND ROUND AN AXIS: Helix/);
    const diagrams = guideText("diagrams", STANDARD_COMPONENTS);
    assert.match(
      diagrams,
      /"parts": "gear", of a beat or a draft by its id, lists each keyed element/,
    );
    assert.match(diagrams, /"helix\.r\*" is the one that shows most/);
    assert.match(
      diagrams,
      /"approach": 90 meets a rung, wire or rod square on/,
    );
    assert.match(
      guideText("motion", STANDARD_COMPONENTS),
      /give scene_frame its draft's id and "at": the words to draw it at/,
    );
  });

  void test("sound is taught in its own guide, indexed in the primer", () => {
    const sound = guideText("sound", STANDARD_COMPONENTS);
    assert.match(sound, /Tone\(freq\?: number/);
    assert.match(sound, /"at": \["do", "re", "mi"\]/);
    assert.match(sound, /"tuning": "just", "root": "C4"/);
    assert.match(sound, /scene_film labels each frame with the notes/);
    assert.equal(guideFor("Tone"), "sound");
    const primer = manual(STANDARD_COMPONENTS);
    assert.match(primer, /\{"play": \{"notes": \["C4", "G4"\]/);
    assert.match(primer, /^ {2}sound: making the scene sound/m);
    assert.match(primer, /^sound:\n {2}Tone\([^\n]*\): A sustained tone /m);
  });

  void test("the guides teach what test sessions found missing", () => {
    const guide = (topic: Parameters<typeof guideText>[0]) =>
      guideText(topic, STANDARD_COMPONENTS);
    const components = guide("components");
    // ellipse sits beside circle wherever circle is taught.
    assert.match(components, /of all it offers: [^\n]*circle, ellipse,/);
    assert.match(components, /circle\(r\) ellipse\(rx, ry\)/);
    assert.match(components, /circle\(r\), ellipse\(rx, ry\), blob/);
    // bounds can follow props, such as a part drawn only sometimes.
    assert.match(components, /bounds\(p\) \{ return \[[^\]]*p\.whisk \?/);
    const diagrams = guide("diagrams");
    assert.match(diagrams, /\[\{"at": "left", "margin": 0\.6\}, \{"at": "top"/);
    assert.match(diagrams, /"beside" fixes both axes/);
    assert.match(diagrams, /Removing a layout leaves the nodes it lays out/);
    assert.match(guide("math"), /use \\text\{'\}/);
    assert.match(guide("math"), /"use": "Brace", "props": \{"to": "eq\.ws"/);
    assert.match(diagrams, /"use": "Dots", "props": \{"around"/);
    // A label's key is its part's own, without the node, with a drop
    // whose label's "to" has the node in it.
    assert.match(
      diagrams,
      /"to": "nucleus\.nucleolus" is keyed "nucleolus", not "nucleus\.nucleolus"/,
    );
    assert.match(
      diagrams,
      /\{"drop": \["nucleolus"\]\}\}\}   ← takes out \{"to": "nucleus\.nucleolus"/,
    );
    assert.match(diagrams, /give the text a "halo"/);
    assert.match(guide("motion"), /give the clock a reading in the "params"/);
    // Depth: solids, depth across nodes, over and under, and belts
    // (vizmode#50, #26, #19).
    const threeD = guide("3d");
    assert.match(threeD, /"space": "sky"/);
    assert.match(
      threeD,
      /draw solids that interlock, such as linked rings, in one Mesh/,
    );
    assert.match(threeD, /"strands": \[\{"key": "trefoil"/);
    assert.match(threeD, /lift each by a hair/);
    assert.match(guide("motion"), /"use": "Belt"/);
    assert.equal(guideFor("Belt"), "motion");
    assert.match(manual(STANDARD_COMPONENTS), /"space"\?: name \| null/);
    assert.match(guide("motion"), /scene_frame takes the same "sweep"/);
    // What takes an expression is said plainly, in the core, and each
    // capability is taught where it is used (vizmode#40, #54, #43, #9, #42).
    const primer = manual(STANDARD_COMPONENTS);
    assert.match(
      primer,
      /\{"\$": "…"\} computes a value. It is accepted by: any prop/,
    );
    assert.match(primer, /a node's "opacity"/);
    assert.match(primer, /a derived param, \{"params": \{"g": \{"\$": /);
    assert.match(primer, /Nothing else takes one/);
    assert.match(primer, /@mem\[pc\] is item pc of a layout, from 0/);
    const interaction = guide("interaction");
    assert.match(interaction, /DERIVED PARAMS/);
    assert.match(interaction, /"opacity": \{"\$": "rem > 1\.8"\}/);
    assert.match(interaction, /mix\('gold', 'gray', 1 - supply\)/);
    assert.match(diagrams, /"place": \{"origin": \{"\$": "@plot\.origin/);
    assert.match(diagrams, /@mem\[pc\]\.bottom/);
    assert.match(guide("code"), /"cursor": \{"\$": "pc"\}/);
    assert.match(guide("code"), /@mir\.line\(pc\)\.y/);
    assert.match(components, /indexed: \{ cell: "c" \}/);
    // set's grammar lists every key a set takes, orbit among them.
    assert.match(guide("3d"), /\{"set": "surf", "orbit": \{/);
    assert.match(
      manual(STANDARD_COMPONENTS),
      /\{"set": id \| \[ids\], [^\n]*"orbit"\?: \{…\} \| null/,
    );
  });

  void test("components are taught labels beside lines, phases that hand over and tools that sweep (vizmode#135, #138)", () => {
    const components = guideText("components", STANDARD_COMPONENTS);
    assert.match(
      components,
      /of all it offers: [^\n]*labelAlong,[^\n]*between,[^\n]*sweep,/,
    );
    assert.match(components, /labelAlong\(line, t, text, \{side\?, gap\?/);
    assert.match(
      components,
      /arrow\(from, to, \{bend, head, double, label, labelSide, labelSize\}\)/,
    );
    assert.match(components, /text\(s, \{[^}]*maxWidth, halo, backing\}\)/);
    assert.match(components, /between\(p\.s, -Infinity, 0\.5, 0\.1\)/);
    assert.match(components, /sweep\(t, route, width\) puts a blade/);
    assert.match(components, /trail\(\(u\) => sweep\(u, route, 1\)\.at/);
    assert.match(
      components,
      /\[\[0, "teal"\], \[x, "teal"\], \[x, "gray"\], \[1, "gray"\]\]/,
    );
    assert.match(components, /on your own component it fits/);
  });

  void test("the subject kits are taught where they are used (vizmode#45, #44, #62, #75)", () => {
    const guide = (topic: Parameters<typeof guideText>[0]) =>
      guideText(topic, STANDARD_COMPONENTS);
    const math = guide("math");
    assert.match(math, /\{"xy": "zeta\(\[0\.5, t\]\)", "t": \[0, 40\]/);
    assert.match(math, /\{"data": \[\[2, 0\.69\]/);
    assert.match(math, /\{"f": "primepi\(x\)", "steps": true\}/);
    assert.match(math, /"regions": \{"critical": \{"x": \[0, 1\]/);
    assert.match(math, /"xLog" or "yLog": true/);
    assert.match(math, /Plot\([^\n]*regions\?/);
    assert.equal(guideFor("Map"), "diagrams");
    const diagrams = guide("diagrams");
    assert.match(diagrams, /Map\(view\?/);
    assert.match(
      diagrams,
      /\{"set": "gaul", "props": \{"colors": \{"aedui": "gold"\}\}/,
    );
    assert.match(diagrams, /\{"at": "gaul\.alesia", "label": "Alesia"\}/);
    const sound = guide("sound");
    for (const name of ["Keyboard", "Staff", "PitchClock", "NumberLine"]) {
      assert.equal(guideFor(name), "sound");
      assert.ok(sound.includes(`${name}(`), `the sound guide carries ${name}`);
    }
    assert.match(sound, /"pulse": "kb"\}, "at": \["do", "re"/);
    assert.match(sound, /\{"set": "clock", "props": \{"fifths": 1\}/);
  });

  void test("the stages guide teaches moving each staged component on with one set", () => {
    const stages = guideText("stages", STANDARD_COMPONENTS);
    for (const name of ["Checklist(", "Scale(", "Timeline(", "Timer("]) {
      assert.ok(stages.includes(name), `the stages guide carries ${name}`);
    }
    assert.match(stages, /\{"set": "steps", "props": \{"current": 2\}/);
    assert.match(stages, /"lit": "reached"/);
    assert.match(stages, /"breaks": \[\[-1350, 1150\]\]/);
    assert.match(
      guideText("math", STANDARD_COMPONENTS),
      /Bar\(bars: \{value: number, stack/,
    );
    assert.match(manual(STANDARD_COMPONENTS), /\(guide: stages\)/);
  });

  void test("the core indexes every guide and every component", () => {
    const core = manual(STANDARD_COMPONENTS);
    for (const topic of TOPICS) {
      assert.match(core, new RegExp(`  ${topic}: `));
    }
    for (const name of offered(STANDARD_COMPONENTS)) {
      // The body plans share one entry (guide-pages.test.ts).
      if (!isBodyPlan(name)) {
        assert.match(core, new RegExp(`  ${name}[(:]`));
      }
    }
  });

  void test("retired names are taught and listed nowhere", () => {
    const retired = [...STANDARD_COMPONENTS]
      .filter(([, c]) => c.aliasOf !== undefined)
      .map(([n]) => n);
    assert.deepEqual(retired, ["Dog", "Rodent", "Bird", "Pour", "Heap"]);
    const texts = [
      manual(STANDARD_COMPONENTS),
      ...TOPICS.map((t) => guideText(t, STANDARD_COMPONENTS)),
    ];
    for (const name of retired) {
      assert.equal(guideFor(name), undefined, name);
      for (const text of texts) {
        assert.doesNotMatch(
          text,
          new RegExp(`"use": "${name}"|\\b${name}\\(`),
          name,
        );
      }
    }
    const figures = guideText("figures", STANDARD_COMPONENTS);
    assert.match(figures, /"use": "Quadruped"/);
    assert.match(figures, /"use": "Avian"/);
    const effects = guideText("effects", STANDARD_COMPONENTS);
    assert.match(effects, /"use": "Liquid", "props": \{"from"/);
    assert.match(effects, /"pile": \{"width"/);
  });
});

void suite("bodies", () => {
  void test("Rig is taught with a machine and a creature of the author's own, the plans as shortcuts (vizmode#108)", () => {
    const figures = guideText("figures", STANDARD_COMPONENTS);
    assert.equal(guideFor("Rig"), "figures");
    assert.match(
      figures,
      /^ {2}Rig\(plan\?: "biped"\|"quadruped"\|"winged"\|"legs"/m,
    );
    assert.match(
      figures,
      /"use": "Rig", "props": \{"color": "gray", "pins": true/,
    );
    assert.match(figures, /"reach": \{"grip": \{"to": "part", "bones": 3\}\}/);
    assert.match(figures, /"plan": "quadruped", "color": "teal-dark"/);
    assert.match(figures, /"stride": \{"\$": "steps"\}/);
    assert.match(
      figures,
      /Every body poses the same way, Person, Quadruped and Avian included/,
    );
    assert.match(
      manual(STANDARD_COMPONENTS),
      /^figures\/bodies:\n {2}Rig\(plan\?: [^\n]*\): Anything with a body, /m,
    );
  });

  void test("riding and carrying are taught as one body placed on another (vizmode#124)", () => {
    const figures = guideText("figures", STANDARD_COMPONENTS);
    assert.match(
      figures,
      /"use": "Person", "props": \{"pose": "ride", "facing": "right"\}, "place": \{"on": "mount"\}/,
    );
    assert.match(figures, /"place": \{"on": "mom\.shoulderR"\}/);
    assert.match(manual(STANDARD_COMPONENTS), /\{"on": id \| "id\.anchor"/);
    // Moods by build, and a young one (vizmode#126, #123).
    assert.match(figures, /with hooves or whiskers they close the eyes softly/);
    assert.match(figures, /"age": "young" makes any build young/);
  });

  void test("a person's age in years is taught with a set that ages them (vizmode#151)", () => {
    const figures = guideText("figures", STANDARD_COMPONENTS);
    assert.match(figures, /"age" is years: 8 is a child, 25 grown/);
    assert.match(
      figures,
      /\{"set": "ana", "props": \{"age": 45\}, "at": "later", "over": "line"\}/,
    );
    assert.match(figures, /Person\(.*age="adult"/);
  });

  void test("a scale between two poles is taught as a Slider's poles (vizmode#150)", () => {
    const interaction = guideText("interaction", STANDARD_COMPONENTS);
    assert.equal(guideFor("Slider"), "interaction");
    assert.match(interaction, /^BETWEEN TWO POLES$/m);
    assert.match(
      interaction,
      /"use": "Slider", "props": \{"param": "view", "poles": \["disagree", "agree"\], "width": 6\}/,
    );
    assert.match(
      interaction,
      /poles\?: \[string, string\], mid\?: boolean\|number/,
    );
  });

  void test("what teaches bodies names forms, never a species", () => {
    const figures = guideText("figures", STANDARD_COMPONENTS);
    // The guide's own words about bodies, and the bodies' descriptions.
    // A plan's own description may gloss an option by an animal that has
    // that shape ("clubbed (a butterfly's)"): that says what the value
    // looks like, and how to draw the animal stays the catalog's.
    const words = [
      teachingBodies(figures),
      ...["Rig", "Person", "Quadruped", "Avian"].map(
        (n) => STANDARD_COMPONENTS.get(n)!.describe ?? "",
      ),
    ].join("\n");
    assert.deepEqual(speciesIn(words), []);
    // As strict on a body's section as ever, one species' body too: a
    // dog in FOUR LEGS or in TICKS is found.
    for (const heading of ["FOUR LEGS", "TICKS"]) {
      const at = figures.indexOf(`\n${heading}\n`) + heading.length + 2;
      const planted = `${figures.slice(0, at)}A dog sits. ${figures.slice(at)}`;
      assert.deepEqual(speciesIn(teachingBodies(planted)), ["dog"], heading);
    }
    // A section about one subject a component draws is no teaching of
    // bodies, and says its subject by name.
    assert.match(
      figures.slice(figures.indexOf("\nROUNDWORMS\n")),
      /^\nROUNDWORMS\n[^\n]*\bdog\b/,
    );
  });

  void test("icons are found by kind, in words that fit and name no subject", () => {
    const figures = guideText("figures", STANDARD_COMPONENTS);
    const things = figures.slice(
      figures.indexOf("THINGS AND SIGNS"),
      figures.indexOf("THE SKY"),
    );
    for (const name of ICON_NAMES) {
      assert.match(things, new RegExp(`[:,] ${name}(,|\\n)`), name);
    }
    const icon = STANDARD_COMPONENTS.get("Icon")!;
    const describe = icon.describe ?? "";
    assert.ok(
      describe.length <= DESCRIPTION_BUDGET,
      `Icon's description is ${describe.length} characters`,
    );
    // A name it doesn't know is answered within the budget too.
    let refusal = "";
    try {
      icon.render(icon.props.parse({ name: "spaceship" }), {} as never);
    } catch (err) {
      refusal = (err as Error).message;
    }
    assert.match(refusal, /there is no icon "spaceship"/);
    assert.ok(refusal.length <= DESCRIPTION_BUDGET, `${refusal.length}`);
    const words = `${describe}\n${things}`;
    for (const subject of [
      "kitchen",
      "cooking",
      "recipe",
      "cleaning",
      "how-to",
      "history",
      "prehistor",
      "ancient",
      "medieval",
      "fiction",
      "fairy",
      "stor(y|ies)",
      "wars?\\b",
    ]) {
      assert.doesNotMatch(words, new RegExp(`\\b${subject}`, "i"), subject);
    }
  });
});
