/**
 * Guides: what Claude reads on demand, by capability, through
 * scene_guide. The manual, scene_guide with no topic, carries a small
 * core and an index of these; each guide carries its components' full
 * signatures, the patterns that work and the pitfalls sessions have
 * hit. Guides come from the running server, so a guide is never staler
 * than the server itself.
 */

import {
  ICON_KINDS,
  VIZMODE_NAMES,
  editDistance,
  isBodyPlan,
} from "@vizmode/scene/fold";
import type { Library } from "@vizmode/scene/fold";
import { COMPONENT_DIFFERENCES, sharedFunctions } from "./functions.ts";
import type { PictureReach } from "./images.ts";
import { MAX_IMAGE_BYTES, pictureError } from "./images.ts";
import { signature } from "./signature.ts";
import { MAX_ARGUMENTS } from "./arguments.ts";

/**
 * How a picture gets into a story, as the figures guide says it on
 * every host; a host that reads the person's files says
 * PICTURE_WAYS_LOCAL in its place, and one that fetches nothing from
 * the web PICTURE_WAYS_DATA (localGuide).
 */
export const PICTURE_WAYS = pictureWays({ files: false, web: true });

/** PICTURE_WAYS where the server reads the person's own files too. */
export const PICTURE_WAYS_LOCAL = pictureWays({ files: true, web: true });

/**
 * PICTURE_WAYS where the server fetches nothing from the web, as the
 * hosted service's sandbox: a picture comes in only as data.
 */
export const PICTURE_WAYS_DATA = pictureWays({ files: false, web: false });

function pictureWays({ files, web }: PictureReach): string {
  return [
    'Image shows a PNG, JPEG, GIF or WebP; SVG is not taken. Its "src" is one of:',
    ...(web
      ? [
          "- The picture's https address, fetched once when the beat is checked and stored with the story. This is how a picture from the web, or from a tool that gives addresses, comes in: give the image's own address, not the page it sits on. It must open without signing in.",
        ]
      : []),
    ...(files
      ? [
          '- Its file on this computer, by its absolute file: address, "file:///Users/ada/rex.jpg", read when the beat is checked and stored with the story.',
        ]
      : []),
    `- A data: URL, "data:image/png;base64,…", for a small picture: one call's arguments are at most ${MAX_ARGUMENTS / 1024} KB.`,
    `- A name ${files ? "scene_picture, or vizmode image rex.jpg run by the person or a coding agent," : "scene_picture"} stored it under. scene_picture takes a picture's data, up to ${MAX_IMAGE_BYTES / (1024 * 1024)} MB: an image another tool returned, {"type": "image", "data": "…", "mimeType": "image/png"}, as it is, or a data: URL. In code mode, pass a tool's image result straight in, and its data never enters your context.`,
    web
      ? `However it is given, by address, ${files ? "by file, " : ""}or as data, the story stores the picture itself and names it: the beat comes back giving that name, a note says which, and the readout's "pictures" line lists the names. The same address again is the same picture, never fetched again. A picture you were only shown, such as one pasted into the chat, cannot be passed on: ask for its address${files ? " or its file" : ""}.`
      : `This server fetches no web addresses: a picture from the web comes in only as its data, base64, such as an image another tool returned. However it is given, the story stores the picture itself and names it: the beat comes back giving that name, a note says which, and the readout's "pictures" line lists the names. A picture you were only shown, such as one pasted into the chat, cannot be passed on.`,
  ].join("\n");
}

/**
 * Text written for every host, a guide or the manual, with how a
 * picture gets in said as this host takes it: what an Image's "src"
 * may be (images.ts's pictureError) and the figures guide's ways.
 */
export function localGuide(text: string, reach: PictureReach): string {
  const ways = pictureWays(reach);
  return ways === PICTURE_WAYS
    ? text
    : pictureError(text, reach).replace(PICTURE_WAYS, ways);
}

export const TOPICS = [
  "components",
  "diagrams",
  "stages",
  "code",
  "math",
  "interaction",
  "3d",
  "motion",
  "sound",
  "figures",
  "effects",
  "sources",
] as const;

export type Topic = (typeof TOPICS)[number];

interface Guide {
  /** One line for the index: what it covers and when to read it. */
  readonly when: string;
  /** Standard components whose full signatures it carries. */
  readonly components: readonly string[];
  readonly body: string;
  /**
   * A guide too long to read in one answer comes in parts: its topic
   * answers with their contents alone, and "topic/part"
   * with one part. Every section heading of the body and every
   * component of the guide is in exactly one part.
   */
  readonly parts?: readonly Part[];
}

/** A part of a guide: some of its sections, with their components. */
export interface Part {
  readonly name: string;
  /** What it covers, heading the part. */
  readonly when: string;
  /**
   * What it holds, for the contents: no more than tells a reader which
   * page to open, in the words they would ask in. What the page can draw
   * is read there. Left out where `when` is that short itself. Where it
   * is the part's name and the part names no component, the contents
   * print the name alone, which says it already. Never on a page of
   * drawings ready by name (`isDrawingsPage`): search names that page
   * with each drawing it finds, and the contents name it alone.
   */
  readonly holds?: string;
  /** The body's section headings it holds, as written there. */
  readonly sections: readonly string[];
  readonly components: readonly string[];
  /**
   * Names it was published under before, still answered as this part
   * but listed nowhere: an older manual, a cached tool schema or a
   * shared story's guide link may still ask for one.
   */
  readonly formerly?: readonly string[];
}

/**
 * The most characters one answer of scene_guide or scene_library may
 * have. Claude Code keeps a tool result over about 50,000 characters out
 * of the model's context, in a file of escaped JSON that the model must
 * dig the text out of, so every answer stays well within that.
 */
export const GUIDE_ANSWER_BUDGET = 25_000;

/** The manual's own budget: read whole, once, under that same limit. */
export const MANUAL_BUDGET = 45_000;

const DIAGRAM_PARTS: readonly Part[] = [
  {
    name: "layout",
    when: "rows, columns and grids, combining relations on two axes, frames around nodes, growing a layout, sizing to the room, setting things back, walking the eye through a diagram",
    sections: [
      "LAYOUT",
      "COMBINING RELATIONS",
      "EDGES",
      "CONTAINERS",
      "GROWING A LAYOUT",
      "BOXES",
      "WALKING THROUGH WHAT IS ON SCREEN",
      "SETTING THINGS BACK",
      "DRAWINGS AROUND A POINT OF THEIR OWN",
      "FOLLOWING A COMPUTED POINT",
      "POINTING INTO A LAYOUT",
      "THE BOX A NODE IS PLACED BY",
      "TILTING",
      "PITFALLS",
    ],
    components: ["Box", "Row", "Column", "Grid", "Group", "Bundle"],
  },
  {
    name: "shapes",
    when: "loops, two-by-twos, steps, funnels and hourglasses, named levels, layered bands behind a stack, arcs round a ring",
    sections: [
      "SHAPES OF AN EXPLANATION",
      "LAYERED STACKS",
      "ARCS ROUND A RING",
    ],
    components: [
      "Cycle",
      "Quadrant",
      "Staircase",
      "Funnel",
      "Tiers",
      "Bands",
      "Arc",
    ],
  },
  {
    name: "graphs",
    when: "nodes joined by edges laid out for you, modules with ports, connectors and free arrows, routes around what lies between",
    sections: ["GRAPHS", "PORTS", "CONNECTING"],
    components: ["Graph", "Module", "Connector", "Arrow", "Shape"],
  },
  {
    name: "sequence",
    when: "who sends what to whom, in order: lifelines, messages, replies, busy bars, notes, loops and alternatives",
    sections: ["WHO SENDS WHAT TO WHOM"],
    components: ["Sequence"],
  },
  {
    name: "tables",
    when: "comparisons, truth tables and records' fields, with rows and cells as parts",
    sections: ["TABLES"],
    components: ["Table"],
  },
  {
    name: "circuits",
    when: "circuit schematics: standard symbols on a grid, wires routed between their terminals, a switch to throw, current as charges moving round",
    sections: ["CIRCUITS"],
    components: ["Circuit"],
  },
  {
    name: "molecules",
    when: "molecules in 3D, ball and stick: their shape from the central atom's ligands and lone pairs (VSEPR), lone pairs as lobes, bond angles with their values, partial charges and dipoles, turning it",
    sections: ["MOLECULES"],
    components: ["Molecule"],
  },
  {
    name: "anatomy",
    when: "the body for patients and students, drawn from real 3D anatomy, its parts named, highlighted and labeled: organs and their insides, as the heart's chambers and valves, the lungs, kidneys, gut, liver, brain and eye; the organ systems, the heart's own vessels and the body's arteries and veins, the airways and larynx, the urinary tract, the liver's segments and bile ducts; the skeleton, every bone, whole and by region, right or left; joints, from the front and the side; scene_library {\"assets\": \"what it shows\"} finds a figure",
    sections: ["ANATOMY"],
    components: ["Anatomy"],
  },
  {
    name: "anatomy-motion",
    when: "the body's figures that move: a heartbeat, a breath, a swallow, hormones, a clot",
    sections: ["ANATOMY IN MOTION"],
    components: [],
  },
  {
    name: "counts",
    when: "a count shown one unit at a time: seats in a hemicycle filling by group, a grid or stacks rising to a threshold, dots sampled from a distribution building its shape",
    sections: ["COUNTS AS UNITS"],
    components: ["UnitChart"],
  },
  {
    name: "labels",
    when: "naming parts of a node, labeling a drawing's parts with leaders, labeled points, notes beside a figure, text over lines, measurements of lengths and angles",
    sections: [
      "PARTS OF A NODE",
      "LABELING PARTS",
      "LABELED POINTS",
      "NOTES BESIDE A FIGURE",
      "TEXT OVER LINES",
      "MEASUREMENTS",
    ],
    components: ["Callouts", "Dots", "Notes", "Dimension", "Angle"],
  },
  {
    name: "drawings",
    when: "parts placed inside an outline, organic shapes and scattered dots, cross-sections in concentric layers, a live close-up of a small part",
    sections: [
      "PARTS DRAWN INSIDE A SHAPE",
      "ORGANIC SHAPES AND SCATTERED PARTS",
      "CROSS-SECTIONS IN LAYERS",
      "A CLOSE-UP OF A SMALL PART",
    ],
    components: ["Blob", "Scatter", "Layers", "Magnifier"],
  },
  {
    name: "maps",
    when: "coasts, territories and routes in longitude and latitude, a globe that turns, plates that move about a pole, a route drawing on behind a traveler, markers that pulse",
    sections: ["MAPS"],
    components: ["Map"],
  },
  {
    name: "pages",
    when: "a page of writing with its sentences, lines and paragraphs as parts",
    sections: ["A PAGE OF WRITING"],
    components: ["Page"],
  },
];

const COMPONENT_PARTS: readonly Part[] = [
  {
    name: "writing",
    when: "writing your own component: its shape, keyed parts, a mechanism driven by one param, one thing through states, phases, a tool that changes what it passes over, scattering, detail up close",
    sections: [
      "YOUR OWN COMPONENTS",
      "LABELS BESIDE LINES",
      "ONE THING THROUGH STATES",
      "MECHANISMS",
      "PHASES THAT HAND OVER",
      "A TOOL THAT CHANGES WHAT IT PASSES OVER",
      "SCATTERING",
      "DETAIL UP CLOSE",
    ],
    components: [],
  },
  {
    name: "changing",
    when: "how often render runs and what a frame can afford, changing a committed component, code shared between components, and data a story stores for its components to import",
    sections: [
      "HOW OFTEN RENDER RUNS",
      "CHANGING A COMMITTED COMPONENT",
      "SHARED CODE",
      "DATA",
    ],
    components: [],
  },
];

const FIGURE_PARTS: readonly Part[] = [
  {
    name: "bodies",
    when: "anything with a body as bones that turn at joints, the ready plans, poses, reach and stride, and colors that keep their own",
    holds: "any body: its bones, poses and colors",
    sections: ["BODIES", "COLORS", "PITFALLS"],
    components: ["Rig"],
  },
  {
    name: "people",
    when: "a person with a pose and a mood, and speech and thought",
    holds: "a person, their mood and speech",
    sections: ["PEOPLE", "SPEECH AND THOUGHT"],
    components: ["Person", "Bubble"],
  },
  {
    name: "animals",
    when: "four-legged animals and whales from their build, whose bodies show how they feel; camouflage and mimicry: how animals hide, who sees them, warning colors and how birds learn them, harmless copies, the viceroy, the peppered moth, and animals that change color",
    sections: ["CAMOUFLAGE AND MIMICRY", "FOUR LEGS"],
    components: ["Quadruped", "Cetacean", "Mimicry"],
  },
  {
    name: "fish",
    when: "fish from their build, whose fins and color show how they feel, swelling, luring, shocking, a salmon from the egg to the spawning fish, and how gills work",
    sections: ["FISH", "GILLS"],
    components: ["Fish", "Gill"],
  },
  {
    name: "reptiles",
    when: "snakes, lizards, crocodilians, turtles and tortoises from their build, crawling, walking, striking, basking and withdrawing, whose bodies show how they feel, and a lizard dropping its tail",
    sections: ["SNAKES, LIZARDS AND TURTLES"],
    components: ["Serpent", "Reptile", "Chelonian"],
  },
  {
    name: "hoofed",
    when: "hoofed and heavy mammals, and the finer proportions and parts of Quadruped's modeled body: a fleece, humps, horns, a beard, a snout's disc, tusks and a wide gape, hooves, pads and toes, and the gaits: walk, trot, pace, gallop, bound and hop",
    holds:
      "hoofed and heavy mammals; sloths, moles, beavers, hedgehogs, antlers, a hare turning white",
    sections: ["HOOFED AND HEAVY", "ONE THING AN ANIMAL DOES"],
    components: [],
  },
  {
    name: "marsupials",
    when: "kangaroos and koalas from their build, hopping, walking on five, climbing and sleeping, and the pouch with a joey at every stage",
    sections: ["MARSUPIALS"],
    components: ["Marsupial"],
  },
  {
    name: "pinnipeds",
    when: "seals, sea lions and walruses from their build, hitching along on the belly or walking on all four flippers, hauled out, lying and swimming; a sea otter afloat on its back, cracking a mussel on a stone",
    sections: ["SEALS AND SEA LIONS", "SEA OTTERS"],
    components: ["Pinniped", "SeaOtter"],
  },
  {
    name: "seahorses",
    when: "seahorses and seadragons from their build, holding on, swimming, feeding and the male brooding, whose bodies show how they feel",
    sections: ["SEAHORSES AND SEADRAGONS"],
    components: ["Syngnathid"],
  },
  {
    name: "monotremes",
    when: "the platypus and echidnas from their build, walking, swimming, feeding, curling up and laying eggs",
    sections: ["MONOTREMES"],
    components: ["Monotreme"],
  },
  {
    name: "dinosaurs",
    when: "dinosaurs from their build, walking, feeding, on the defensive, and the skeleton inside, with what is known of them told from what is inferred",
    sections: ["DINOSAURS"],
    components: ["Dinosaur"],
  },
  {
    name: "evolution",
    formerly: ["history"],
    when: "how life evolved: the Cambrian explosion, the animal phyla appearing in the sea; how photosynthesis evolved and gave the air its oxygen; the five mass extinctions, what caused each, what it took, and the recovery; how an eye could evolve by small steps, and what each step lets its owner see; how natural selection changed Darwin's finches' beaks in a drought, within one species; genetic drift, change by luck, in small populations and large, with a bottleneck and founders, and the Hardy-Weinberg square, p² + 2pq + q²; how a new species forms, one population split by a barrier, its genes drifting apart, and the test of whether the two still interbreed; homologous structures, the same bones in a person's arm, a cat's leg, a whale's flipper and a bat's wing, from one ancestor, and analogous ones, alike only in their work, as a bat's wing and a fly's; how to read a tree of life (a phylogenetic tree or cladogram): forks as shared ancestors, who is closest, the usual mistakes, how one is worked out from traits and DNA, true groups, birds among the reptiles and dinosaurs, and what is still debated",
    sections: [
      "THE HISTORY OF LIFE",
      "NATURAL SELECTION",
      "GENETIC DRIFT",
      "HOW A NEW SPECIES FORMS",
      "HOMOLOGOUS STRUCTURES",
      "HOW TO READ A TREE OF LIFE",
    ],
    components: [
      "CambrianExplosion",
      "Oxygenation",
      "MassExtinctions",
      "EyeEvolution",
      "NaturalSelection",
      "GeneticDrift",
      "Speciation",
      "Homology",
      "TreeOfLife",
    ],
  },
  {
    name: "earth",
    when: "Earth and its life as one: the carbon cycle, between the air, plants, soil, the ocean and fossil fuels; the nitrogen cycle, bacteria fixing nitrogen in root nodules, nitrification, denitrification, and fertilizer; how composting works, a heap of scraps heating up, who rots it at each stage, and where its weight goes; food chains and food webs, who eats whom on the Serengeti, producers, consumers and decomposers, how little energy each step passes on, and what happened when sea otters went; what an ecosystem is, the world's biomes on a map and by warmth and rain, the sea's zones, biodiversity, and how many species there are; why hares and lynx rise and fall together, and the Lotka-Volterra model; how populations grow, doubling, carrying capacity, overshoot, population pyramids, the world's people and the UN's projections, and the exponential and logistic equations; ecological succession, bare ground becoming a forest by stages, each changing the soil and shade for the next",
    sections: [
      "THE CYCLES OF MATTER",
      "FOOD CHAINS AND WEBS",
      "ECOSYSTEMS AND BIOMES",
      "HUNTER AND PREY, RISING AND FALLING",
      "HOW POPULATIONS GROW",
      "ECOLOGICAL SUCCESSION",
    ],
    components: [
      "CarbonCycle",
      "NitrogenCycle",
      "FoodWeb",
      "Biomes",
      "PredatorPrey",
      "PopulationGrowth",
      "Compost",
      "Succession",
    ],
  },
  {
    name: "planet",
    when: "the Earth as a planet: why there are seasons, Earth's tilt, day length, the Sun's path, midnight sun, wet and dry seasons; the Moon: its phases, why we see one side, eclipses, and the tides; the water cycle, evaporation, clouds, rain, rivers and groundwater, where Earth's water is, how long it stays, and what people change; why the ground moves: plate tectonics and continental drift, what is inside the Earth, earthquakes, magnitude, tsunamis and why rock melts into magma, and what to do when the ground shakes; how a volcano erupts, its magma chamber, conduit and crater, lava or ash, kinds of volcano, and what to do; rocks and the rock cycle, igneous, sedimentary and metamorphic, crystals, minerals and their hardness, rock layers, how old rocks are, half-lives and carbon dating, and how a fossil forms; how old the Earth is and how anyone knows, deep time, its history from the Moon's birth to the ice ages, Pangaea and how the continents moved, the geological ages, and the Sun to come",
    sections: [
      "SEASONS",
      "THE MOON",
      "THE WATER CYCLE",
      "PLATES, EARTHQUAKES AND VOLCANOES",
      "HOW A VOLCANO ERUPTS",
      "ROCKS AND FOSSILS",
      "HOW OLD THE EARTH IS",
    ],
    components: [
      "Seasons",
      "Moon",
      "WaterCycle",
      "Plates",
      "Volcano",
      "Rocks",
      "EarthHistory",
    ],
  },
  {
    name: "climate",
    when: "the greenhouse effect and climate change: which gases and why, what is measured, how it is known to be people, feedbacks, and what is expected by 2100; storms: why warm, damp air rises, thunderstorms, lightning and thunder, tornadoes, hurricanes and storm surge, the forecast cone, and what to do in each",
    sections: ["THE GREENHOUSE EFFECT AND CLIMATE CHANGE", "STORMS"],
    components: ["Climate", "Storms"],
  },
  {
    name: "space",
    when: "the solar system: how big and how far the planets are, where they are, why they stay up, retrograde motion, what they are made of, each one close up, Pluto, asteroids, comets and the edge; the stars: why they shine, color and heat, the Sun's life, supernovas, where atoms come from, black holes, and the stars an eye can see; galaxies and the Big Bang: the Milky Way, how far things are by powers of ten, kinds of galaxies, Andromeda, how the universe grows, redshift, the cosmic microwave background, dark matter and dark energy",
    sections: ["THE SOLAR SYSTEM", "THE STARS", "GALAXIES AND THE BIG BANG"],
    components: ["SolarSystem", "Stars", "Cosmos"],
  },
  {
    name: "physics",
    when: "light and color: what light is, and the whole spectrum; why the sky is blue and a sunset red; how a rainbow forms; why light bends, a straw in water, a prism; mirrors; how a lens makes an image; mixing lights and mixing paints, and how a screen shows yellow; light as a wave and as photons; forces, motion and gravity: Newton's laws, inertia, acceleration, pairs of forces, falling and air resistance, mass and weight, why astronauts float, orbits, friction, momentum and a seat belt; electricity: what moves in a wire, voltage, current and resistance, Ohm's law, how a battery works, series and parallel circuits, static electricity, the power grid, and what to do about a fallen wire or a shock; magnets, compasses, electromagnets, motors and generators; heat and temperature: solid, liquid and gas as particles, melting and boiling, conduction, convection and radiation, why ice floats, absolute zero, and why things cool; what sound is, pitch and loudness, decibels and how long loud sound is safe, how fast sound goes, thunder, why instruments differ, resonance, echoes, the Doppler effect, and waves on a rope and on the sea; simple machines, work, energy and power",
    sections: [
      "LIGHT AND COLOR",
      "SOUND AND WAVES",
      "FORCES AND MOTION",
      "HEAT AND TEMPERATURE",
      "SIMPLE MACHINES, WORK AND ENERGY",
      "ELECTRICITY",
      "MAGNETS, MOTORS AND GENERATORS",
    ],
    components: [
      "Light",
      "SoundWaves",
      "Forces",
      "Heat",
      "Machines",
      "Electricity",
      "Magnetism",
    ],
  },
  {
    name: "chemistry",
    when: "atoms, elements and the periodic table: what an atom is made of and how empty it is, how the picture of it changed, protons, neutrons, electrons, isotopes and ions, all 118 elements and why the table has its shape, trends, Mendeleev's gaps, covalent, ionic and metallic bonds, and where the elements came from; chemical reactions: what happens to the atoms, balanced equations, burning, why some give heat, activation energy and catalysts, what makes one faster, acids, bases and the pH scale, rust, baking soda and vinegar, equilibrium, and what never to mix",
    sections: ["ATOMS AND ELEMENTS", "CHEMICAL REACTIONS"],
    components: ["Atoms", "Reactions"],
  },
  {
    name: "birds",
    formerly: ["birds-and-bats"],
    when: "birds from their build, perching, flying, wading and swimming, whose bodies show how they feel; a wing feather by feather, over the bones that carry them; a feather, its barbs and their hooks close up, its vane splitting and zipped again; how a bird knows when to migrate and which way, by the day's length, the sun, the stars and the magnetic field",
    sections: ["BIRDS", "FEATHERS", "MIGRATION"],
    components: ["Avian", "Feather", "Migration"],
  },
  {
    name: "bats",
    when: "bats from their build, flying and roosting, the wing a hand, calling and hearing the echoes",
    sections: ["BATS"],
    components: ["Bat"],
  },
  {
    name: "insects",
    when: "insects, spiders, scorpions, centipedes and millipedes from their build as jointed plates and rings, walking in their waves of steps, whose bodies show how they feel; a water bear (tardigrade), walking, drying into a tun and coming back",
    sections: [
      "SIX LEGS AND EIGHT",
      "CENTIPEDES AND MILLIPEDES",
      "WATER BEARS",
    ],
    components: ["Insect", "Arachnid", "Myriapod", "Tardigrade"],
  },
  {
    name: "ticks",
    when: "a tick, questing, swelling as it feeds, and taken off with tweezers",
    sections: ["TICKS"],
    components: ["Tick"],
  },
  {
    name: "ant-trails",
    when: "how ants tell each other where food is: a scent trail laid going out and coming home fed, stronger on the shorter of two ways and fading where none come back",
    sections: ["ANT TRAILS"],
    components: ["AntTrail"],
  },
  {
    name: "amphibians",
    formerly: ["frogs"],
    when: "frogs, toads, salamanders and newts from their build, from spawn, tadpole or larva to adult, whose bodies show how they feel",
    sections: ["FROGS AND TOADS", "SALAMANDERS AND NEWTS"],
    components: ["Anuran", "Salamander"],
  },
  {
    name: "primates",
    when: "apes, monkeys and lemurs from their build, on all fours, upright, sitting, hanging and climbing, whose bodies show how they feel",
    sections: ["APES AND MONKEYS"],
    components: ["Primate"],
  },
  {
    name: "cephalopods",
    when: "octopuses, squid, cuttlefish and the nautilus from their build, crawling, jetting, swimming and striking, whose skin and bodies show how they feel",
    sections: ["OCTOPUSES AND SQUID"],
    components: ["Cephalopod"],
  },
  {
    name: "crustaceans",
    when: "crabs, lobsters, crayfish and shrimp from their build, walking, sidling, swimming, waving a claw, flipping away and molting, whose claws and bodies show how they feel; a pill bug, a woodlouse, rolling into a ball; a hermit crab drawing into its shell, and changing it for a larger one",
    sections: ["CRABS AND LOBSTERS", "PILL BUGS", "HERMIT CRABS"],
    components: ["Crustacean", "Isopod", "HermitCrab"],
  },
  {
    name: "jellyfish",
    when: "jellyfish, box jellyfish, sea anemones and hydras from their build, pulsing, feeding and drawing in, or cut in half; a stinging cell firing, and a jellyfish from egg to adult",
    sections: ["JELLYFISH AND ANEMONES"],
    components: ["Cnidarian"],
  },
  {
    name: "worms",
    when: "earthworms, leeches, ragworms, lugworms and fan worms from their build, crawling, looping, swimming, pumping and drawing in, or cut across and along; flatworms: a planarian cut in pieces, each regrowing a whole worm, and a tapeworm holding on by its head, its segments ripening and breaking off; heartworm, a roundworm a mosquito carries from one dog's blood to another dog's heart, how long each stage takes, and what a monthly preventive kills",
    sections: ["WORMS", "FLATWORMS", "ROUNDWORMS"],
    components: ["Annelid", "Flatworm", "Heartworm"],
  },
  {
    name: "snails",
    when: "snails, slugs, nudibranchs, clams, mussels, scallops and pearl oysters from their build, gliding, withdrawing, digging and swimming, their shells grown by their rule, or cut open, a pearl growing in one",
    sections: ["SNAILS AND CLAMS"],
    components: ["Gastropod", "Bivalve"],
  },
  {
    name: "echinoderms",
    when: "sea stars, brittle stars, sea urchins and sea cucumbers from their build, creeping on their tube feet, rowing, feeding, chewing and throwing out the gut, or cut to the water vascular system and the organs",
    sections: ["SEA STARS AND URCHINS", "SEA CUCUMBERS"],
    components: ["Echinoderm"],
  },
  {
    name: "sponges",
    when: "sponges from their growth form, vases, barrels, tubes, crusts and branches, pumping water in at their pores and out at their oscula, cut to their canals or magnified to their cells",
    sections: ["SPONGES"],
    components: ["Sponge"],
  },
  {
    name: "corals",
    when: "stony corals from their growth form, branching, massive, brain and plate, polyps out by night and in by day, bleached, close at true size, or a polyp cut in its corallite; how a coral reef forms, from one polyp's skeleton to a fringing reef, a barrier reef and an atoll",
    sections: ["CORALS"],
    components: ["Coral", "CoralReef"],
  },
  {
    name: "cells",
    when: "a cell cut open to its organelles, an animal's, a plant's, a bacterium, the two kinds of bacterial wall and the Gram stain, yeast, Paramecium or an amoeba, dividing, swimming, crawling and feeding; meiosis, one cell to four eggs or sperm, beside mitosis; a neuron and a synapse, and the signal along one and across the other; red and white blood cells, and one engulfing a bacterium; a red cell and a plant cell in salt water and fresh; a muscle fiber and a sarcomere contracting; a sheet of epithelium with its junctions; how a reflex arc works, a hand pulled back from something hot by the spinal cord before the pain is felt",
    sections: ["CELLS", "GRAM STAIN", "REFLEX ARC"],
    components: ["Cell", "GramStain", "MuscleFiber", "Epithelium", "ReflexArc"],
  },
  {
    name: "membranes",
    when: "a cell's membrane up close, its two layers of lipids and the proteins in them, and what crosses: oxygen by diffusion, water by osmosis, ions through a channel, glucose on a carrier, and the sodium-potassium pump spending ATP; receptor-mediated endocytosis, how a cell takes in LDL or iron by a clathrin-coated pit and sorts it in an endosome; how oxygen gets from the air into the blood in a lung's alveolus, carbon dioxide out, and why blood turns red; why hemoglobin's oxygen dissociation curve is S-shaped, and what shifts it; how the sickle cell mutation changes hemoglobin, and bends the red cell; iron in the body, what it is for, where it is and how it is used again, iron deficiency and anemia, ferritin, and why low iron tires; an enzyme and its substrate, the fit, the cut, and what heat and an inhibitor do",
    sections: [
      "MEMBRANES",
      "RECEPTOR-MEDIATED ENDOCYTOSIS",
      "GAS EXCHANGE",
      "HEMOGLOBIN",
      "SICKLE CELL",
      "IRON AND ANEMIA",
      "ENZYMES",
    ],
    components: [
      "Membrane",
      "Endocytosis",
      "GasExchange",
      "HemoglobinOxygen",
      "SickleCell",
      "BodyIron",
      "Enzyme",
    ],
  },
  {
    name: "ear",
    when: "how we hear: inside an ear, the canal, the eardrum, the three small bones, the semicircular canals and the cochlea; a sound going in, what each part does, and where high and low notes are heard along the cochlea; why ears pop; how we keep our balance: a semicircular canal as the head turns, and why spinning makes you dizzy; a middle ear infection, or otitis media: how a cold leads to one, why children get them more, how soon they get better, burst eardrums, antibiotics, small tubes, and swimmer's ear; loose ear crystals, and why the room spins when you lie down or roll over in bed; how taste works: the tongue's bumps and taste buds, the five tastes, why the tongue map is wrong, and smell in flavor; how smell works: the smelling patch high in the nose, one kind of receptor to a cell, an odor as a pattern, sniffed in or from the mouth",
    sections: ["EAR", "EAR INFECTION", "BALANCE", "CRYSTALS", "TASTE", "SMELL"],
    components: [
      "Ear",
      "EarInfection",
      "Balance",
      "LooseCrystals",
      "Taste",
      "Smell",
    ],
  },
  {
    name: "tooth",
    when: "inside a tooth: the enamel, the dentin, the pulp with its nerve, the roots in the jaw; how a tooth decays: bacteria that make acid from sugar, how acid the film on the teeth gets and for how long, minerals leaving the enamel and going back, what fluoride does, a white spot that can heal and a hole that can't; why it hurts, an abscess, what a root canal is, and a crown; why baby teeth wobble and fall out, their roots dissolving as adult teeth grow beneath, and how the adult teeth come in",
    sections: ["TOOTH", "TOOTH DECAY", "BABY TEETH"],
    components: ["Tooth", "ToothDecay", "BabyTeeth"],
  },
  {
    name: "skin",
    when: "the layers of the skin and how thick they are; a hair, its oil gland and the muscle that makes goosebumps; sweat glands; what gives skin its color; how the skin renews itself; how deep a burn goes, by degrees, and why a deep one may not hurt; where a tattoo's ink sits, and why it lasts; what eczema (atopic dermatitis) is, why it itches and how scratching keeps it going, where it shows by age, how it looks on dark brown and on white skin, who has it and how often it eases, the filaggrin gene, what treatment aims at, and when to get help",
    sections: ["SKIN", "ECZEMA"],
    components: ["Skin", "Eczema"],
  },
  {
    name: "womb",
    when: "the menstrual cycle, a period, ovulation, the womb's lining, a follicle, the corpus luteum, and what estrogen, progesterone, LH and FSH do over it; the fertile days; a baby growing in the womb, how large it is week by week, the placenta, umbilical cord and amniotic fluid, and what an ultrasound in pregnancy shows; what the placenta does: the mother's blood round a villus and the baby's in its vessels, what crosses between them, and which way the cord's vein and arteries carry the blood; what endometriosis is: where tissue like the womb's lining grows outside it, what happens to it over a month, why it can hurt, how it may begin, how long it takes to be named, having children with it, and what treatments aim at; the steps of IVF on one line of days: eggs ripened with injections and collected with a needle, joined with sperm in a dish or by ICSI, the embryo growing to day 5, one put back into the womb, the wait for a test, and embryos frozen for later; and menopause: the follicles running low, perimenopause, when it comes, hot flashes, what changes for bones, heart and bladder, what hormone therapy and the other treatments did in trials, and when to get help",
    sections: [
      "MENSTRUAL CYCLE",
      "MENOPAUSE",
      "ENDOMETRIOSIS",
      "PREGNANCY",
      "PLACENTA",
      "IVF",
    ],
    components: [
      "MenstrualCycle",
      "Menopause",
      "Endometriosis",
      "Pregnancy",
      "Placenta",
      "Ivf",
    ],
  },
  {
    name: "airway",
    when: "how breathing works, the diaphragm, the chest and the push of the air outside, and why air goes in and out; the wall of an airway, its lining, cilia, mucus cells, muscle, glands and cartilage; what asthma does to an airway, an attack, and what a reliever inhaler and a preventer inhaler each do; what COPD does, chronic bronchitis and emphysema, and what an inhaler can't mend; why we sneeze, from dust in the nose to the burst, and how fast a sneeze is; why we hiccup, and why we cough, with when to see a doctor about each; and how cystic fibrosis (CF) works: CFTR, a channel for chloride, and what thick mucus does in the lungs, pancreas and gut; why the sweat is salty; how it is inherited; the kinds of gene change, F508del among them, and what modulators do; how long people live",
    sections: [
      "BREATH",
      "AIRWAY",
      "SNEEZE",
      "HICCUP",
      "COUGH",
      "CYSTIC FIBROSIS",
    ],
    components: [
      "OneBreath",
      "Airway",
      "Sneeze",
      "Hiccup",
      "Cough",
      "CysticFibrosis",
    ],
  },
  {
    name: "digestion",
    when: "where food goes after you eat it: one bite chewed, swallowed past the flap over the windpipe, squeezed down the food pipe, churned in the stomach, joined by the juices of the liver, gallbladder and pancreas, taken into the blood in the small intestine, dried in the large intestine and out as poop, and how long each part takes; and, for a student, how enzymes break food down on the way: amylase on starch, pepsin on protein in the stomach's acid, the pancreas's enzymes, bile, which is no enzyme, and the wall's own enzymes; how the gut talks to the brain, the gut-brain axis: the gut's own nerves (the enteric nervous system), signals up the vagus nerve and the spinal nerves, gut hormones in the blood, hunger and fullness, what the brain sends down, why the gut's serotonin stays out of the brain, and what is known about microbes in people and only in animals; what the gallbladder does and what gallstones are: how they form in bile, cholesterol and pigment stones, why they hurt, an inflamed gallbladder, a blocked bile duct and pancreatitis, who gets them, and living without a gallbladder; and what appendicitis is: how an appendix gets inflamed, where it lies, why the pain often moves from the belly button to the lower right, a burst appendix, peritonitis, who gets it, and surgery or antibiotics first; and hernias: what pushes through a weak spot in the belly's wall, where and why, the hiatal kind, how one is trapped, when to get help, and what waiting, mesh, open and keyhole surgery did in trials",
    sections: [
      "DIGESTION",
      "GUT AND BRAIN",
      "GALLSTONES",
      "APPENDICITIS",
      "HERNIAS",
    ],
    components: [
      "Digestion",
      "GutBrain",
      "Gallstones",
      "Appendicitis",
      "Hernia",
    ],
  },
  {
    name: "genes",
    when: "DNA as a double helix with its letters and grooves, unwound, copied with a leading and a lagging strand, and a gene read into RNA; how mRNA splicing works, introns cut out by the spliceosome and exons joined, and alternative splicing; the lac operon, how bacteria switch on the genes for digesting lactose; a ribosome building a protein from it codon by codon; a mutation and what it changes; PCR, DNA copied over and over in a tube; how a trait passes from two parents to a child, a Punnett square, dominant and recessive alleles, a carrier, a sex-linked trait such as color blindness, and a pair of chromosomes that doesn't part, as in Down syndrome; how Dolly the sheep was cloned, an udder cell's nucleus put into an egg with none, and what a clone is",
    sections: ["GENES", "SPLICING", "THE LAC OPERON", "INHERITANCE", "CLONING"],
    components: [
      "Dna",
      "Ribosome",
      "Splicing",
      "LacOperon",
      "Pcr",
      "Inheritance",
      "Cloning",
    ],
  },
  {
    name: "packing",
    when: "how DNA fits in a nucleus: wound on histones, strung like beads, folded, held in loops, each chromosome in its own place, and drawn up into a chromosome when the cell divides; telomeres, why they shorten at each division, and telomerase; chromatin closed and open, and how a gene is opened and read",
    sections: ["PACKING"],
    components: ["Chromatin", "Telomere", "OpenChromatin"],
  },
  // What the body does, by what calls for it: an injury, work or a meal;
  // something foreign; and what medicine adds.
  {
    name: "responses",
    when: "what the body does about a cut and hard work: how a cut stops bleeding, platelets, fibrin and the clot, with hemophilia, and a clot in a vessel not cut; how an artery clogs, cholesterol and plaque in its wall, and how that becomes a heart attack or a stroke, with angina, statins and a stent; how a cut heals after it, inflammation, new tissue under the scab, and a scar; why a muscle is sore a day or two after new exercise, and how it grows stronger; why divers get the bends, nitrogen dissolving under pressure and coming out as bubbles, and how a chamber treats it; a night's sleep through its stages, REM and deep sleep, sleep cycles, a hypnogram and the brain's waves on an EEG in each stage, and why we sleep and dream",
    sections: [
      "CLOTTING",
      "CLOGGED ARTERIES",
      "HEALING",
      "MUSCLE REPAIR",
      "THE BENDS",
      "SLEEP",
    ],
    components: [
      "Clot",
      "Atherosclerosis",
      "Healing",
      "MuscleRepair",
      "Decompression",
      "Sleep",
    ],
  },
  {
    name: "blood-sugar",
    when: "how blood sugar is controlled: the level after a meal and between meals and its usual range, insulin and glucagon from the pancreas, the liver storing sugar and letting it out, negative feedback and homeostasis, and what a very low level looks like; what an A1C or HbA1c number means, sugar on hemoglobin over about three months, and the scale it is read on; how insulin lets sugar into a cell, its receptor and carriers, and what goes wrong in type 1 and type 2 diabetes; and glycolysis and gluconeogenesis, how glucose is split into pyruvate and built again, step by step, what each costs in ATP, and the Cori cycle; and ketosis: why the liver makes ketones from fat when little sugar comes in, in a fast or on a ketogenic (keto) diet, how high they go in the blood, what the brain runs on, how diabetic ketoacidosis differs, what the weight lost is, and the diet in epilepsy",
    sections: ["BLOOD SUGAR", "A1C", "INSULIN", "GLUCONEOGENESIS", "KETOSIS"],
    components: [
      "BloodSugarBalance",
      "GlycatedHemoglobin",
      "InsulinUptake",
      "Gluconeogenesis",
      "Ketosis",
    ],
  },
  {
    name: "kidneys",
    when: "how dialysis cleans the blood when the kidneys fail: the blood out of the arm through needles, a pump and a filter, the dialyzer, and back; inside the filter, blood and a cleaning fluid running opposite ways on either side of a thin wall with tiny holes, waste and extra salt passing through, blood cells and proteins too big to, and extra water drawn off by pressure; how long and how often, and what dialysis can't do; how kidney stones form and pass: crystals on a papilla, down the ureter and out, where stones catch, which pass by width, why one that blocks the ureter hurts and a quiet one often doesn't, and what drinking more did in two trials",
    sections: ["DIALYSIS", "KIDNEY STONE"],
    components: ["Dialysis", "KidneyStone"],
  },
  {
    name: "bones",
    when: "what osteoporosis is: bone alive, old bone taken away and new built back all life; when more is taken than built, the spongy bone inside thinning, its struts thinner and some broken; why a thin bone breaks from a small fall, at the hip, the spine and the wrist; bone with age, at its most around 30 and falling faster after menopause; no sign until a bone breaks, and the bone density scan, DXA; and back pain and sciatica: the low back bending and loaded, how seldom one cause is found and how it eases, a herniated disc that presses on a nerve and shrinks again, where sciatica is felt, what scans show in people with no pain, what helps and harms, and when to get help",
    sections: ["OSTEOPOROSIS", "BACK PAIN AND SCIATICA"],
    components: ["Osteoporosis", "BackPain"],
  },
  {
    name: "urine_concentration",
    when: "how the loop of Henle and the collecting duct concentrate urine: the two limbs, the countercurrent multiplier round by round, the salt gradient of the medulla, ADH and the collecting duct, and the vasa recta",
    sections: ["LOOP OF HENLE"],
    components: ["LoopOfHenle"],
  },
  {
    name: "apoptosis",
    when: "how a cell takes itself apart (apoptosis, programmed cell death): the extrinsic and intrinsic pathways, caspases, cytochrome c and the apoptosome, the balance of BCL-2 and BAX, apoptosis beside necrosis, and where the body uses it",
    sections: ["APOPTOSIS"],
    components: ["ApoptosisPathways"],
  },
  {
    name: "western_blot",
    when: "gel electrophoresis: why DNA sorts by length in a gel, a ladder, reading a size, a PCR product or a cut plasmid checked, DNA fingerprints and profiles, and what a smear or a missing band means; how a Western blot (immunoblot) works: SDS-PAGE, the move to a membrane, blocking, the two antibodies and the band; comparing lanes with a loading control; what a band can't tell; and how it differs from Southern and Northern blots and ELISA",
    sections: ["GEL ELECTROPHORESIS", "WESTERN BLOT"],
    components: ["GelElectrophoresis", "WesternBlot"],
  },
  {
    name: "complement",
    when: "the complement system: the classical, lectin and alternative pathways and the enzyme they share (the C3 convertase), why it grows so fast, what C3b, C3a, C5a and the membrane attack complex do (opsonization, inflammation, a pore), and why it spares our own cells",
    sections: ["COMPLEMENT"],
    components: ["Complement"],
  },
  {
    name: "gastrulation",
    when: "gastrulation: how a flat embryo of two layers of cells becomes three, the ectoderm, mesoderm and endoderm (the germ layers), as cells move in through the primitive streak, from above and cut across; and what each layer goes on to make; and why the heart is on the left: where the organs lie, how an embryo tells left from right with cilia that turn (nodal flow, Nodal), the heart's tube as it bends, situs inversus and primary ciliary dyskinesia, and animals that do it another way",
    sections: ["GASTRULATION", "LEFT AND RIGHT"],
    components: ["Gastrulation", "LeftRight"],
  },
  {
    name: "ventilation",
    when: "ventilation-perfusion (V/Q) mismatch: parts of the lung with air but too little blood, or blood but too little air, from a shunt to alveolar dead space; why well-aired parts can't make up for poorly aired ones; why extra oxygen helps low V/Q more than a shunt; the lung's arteries narrowing where oxygen is low; the top and bottom of an upright lung; and what pneumonia is: the air sacs filled, why it is hard to breathe, how it comes and clears, a lobe or patches and a chest X-ray, its causes, the ages it is hardest on, antibiotics, oxygen and vaccines; what a collapsed lung is (pneumothorax): what holds a lung open, where the air around it comes from, tension, its X-ray, what is done and how often it comes back, and how atelectasis differs; and what sleep apnea is: snoring, a throat that closes in sleep, the oxygen falling, how many times an hour is mild or severe, CPAP, who has it, and central sleep apnea",
    sections: [
      "VENTILATION AND PERFUSION",
      "PNEUMONIA",
      "COLLAPSED LUNG",
      "SLEEP APNEA",
    ],
    components: [
      "VentilationPerfusion",
      "Pneumonia",
      "CollapsedLung",
      "SleepApnea",
    ],
  },
  {
    name: "spirometry",
    when: "what a spirometry test, a lung function test, measures: a deep breath in and one long hard blow, the lungs emptying as the machine draws its curve; the air out in the first second (FEV1) and in all (FVC), and their ratio; a usual blow beside one that comes out slowly (obstructive) and one with less air (restrictive), flow-volume curves too; the test again after an inhaler; the air it can't measure; and COPD, emphysema and chronic bronchitis, smoker's lung: air sacs and airways lost, why breathing out is hard and air is trapped, who gets it, how it is found and missed, asthma beside it, what stopping smoking does, what helps and harms, flare-ups and when to get help",
    sections: ["A SPIROMETRY TEST", "COPD"],
    components: ["Spirometry", "Copd"],
  },
  {
    name: "biopsy",
    when: "what happens to a biopsy sample: put in a preservative, set in wax, sliced thinner than a hair, laid on glass, stained, and read under a microscope by a pathologist who writes a report; what a slice looks like before and after staining, usual tissue beside tissue that looks different, how long results may take and why some take longer",
    sections: ["A BIOPSY SAMPLE"],
    components: ["Biopsy"],
  },
  {
    name: "rheumatoid-arthritis",
    when: "what happens in rheumatoid arthritis, and in osteoarthritis beside it: a finger joint cut open, the immune system attacking its lining (the synovium), the swelling, the cartilage and bone worn, a healthy joint beside an affected one, and which joints it is felt in; also for arthritis alone; and osteoarthritis of the knee: the whole joint changing, why it hurts and how little an X-ray says of that, who gets it, the load on a knee, exercise, and knee replacement and how long one lasts; and a torn ACL and a torn meniscus: what each does, how it tears and feels, when to get help, what trials of exercise and surgery found, going back to sports, and prevention",
    sections: [
      "RHEUMATOID ARTHRITIS",
      "OSTEOARTHRITIS OF THE KNEE",
      "TORN KNEES",
    ],
    components: ["RheumatoidArthritis", "KneeOsteoarthritis", "KneeInjuries"],
  },
  {
    name: "glaucoma",
    when: "what glaucoma is and does to an eye: where the eye's fluid is made and drains, why eye pressure rises, open-angle and angle-closure (acute) glaucoma side by side, the optic nerve losing fibers and its cup growing, and what sight is lost and how it looks to the person; with the signs of the sudden kind, an emergency; and what a cataract is: a clouded lens scattering light, what is seen through it by day and by night, why lenses cloud with age, who has one, and cataract surgery",
    sections: ["GLAUCOMA", "CATARACT"],
    components: ["Glaucoma", "Cataract"],
  },
  {
    name: "stomach-acid",
    when: "how the stomach makes (secretes) acid: from the stomach to a gland to one parietal cell, its proton pumps, and the hydrogen, potassium, chloride and bicarbonate that cross it; what turns acid up and down (the vagus nerve, gastrin, histamine, somatostatin); why the stomach doesn't digest itself, with the pH through its mucus; and which step an acid-lowering medicine acts on",
    sections: ["STOMACH ACID"],
    components: ["StomachAcid"],
  },
  {
    name: "starling",
    when: "how the Frank-Starling mechanism works: the more the heart fills, the harder it squeezes and the more it sends out, with nothing telling it to; the Starling curve, stroke volume against how full the ventricle was (preload); why, in stretched heart muscle, and what of that is debated; and how the heart's right and left sides stay matched",
    sections: ["THE FRANK-STARLING MECHANISM"],
    components: ["FrankStarling"],
  },
  {
    name: "neuromuscular",
    when: "how the neuromuscular junction works, where a nerve's end meets a muscle fiber: calcium in, acetylcholine let go, its receptors opening, the fiber's own signal, and acetylcholinesterase ending it; why one signal is always enough, unlike a synapse between two nerve cells; what myasthenia gravis changes, in words; Parkinson's disease: the cells that make dopamine and are lost, the substantia nigra and the striatum, Lewy bodies, shaking, slowness and what isn't movement, who gets it, and what treatments aim at; and what happens in multiple sclerosis (MS), a demyelinating disease: what myelin does for a nerve signal, and how a signal slows or stops where it is lost (demyelination); immune cells that leave the blood for the brain and spinal cord and attacking myelin, and what is known in people and in mice; what Epstein-Barr virus has to do with it; why symptoms depend on where the damage is; how a relapse can pass; the courses it takes, slow worsening among them; and what treatments aim at",
    sections: [
      "NEUROMUSCULAR JUNCTION",
      "MULTIPLE SCLEROSIS",
      "PARKINSON'S DISEASE",
    ],
    components: ["NeuromuscularJunction", "MultipleSclerosis", "Parkinsons"],
  },
  {
    name: "memory",
    when: "how the brain forms, stores and recalls a memory of an event: taken in by the cortex, held with the hippocampus, replayed in sleep, leaning more on the cortex over weeks to years, and what recalling it does; what is still debated about it; and what learning changes at a synapse, more receptors and a larger spine (synaptic plasticity, long-term potentiation); what dementia is, a group of signs with many causes, and what it isn't; Alzheimer's disease: plaques, tangles, lost links and a smaller brain, and when each begins; what is known and debated of its cause, APOE4, blood tests, what treatments gain and harm, how it goes, and what helps; what depression is and isn't, and where to get help now; how it can go and come back; how it looks in men, teens and older people; postpartum, seasonal and bipolar; what is known of the cause, serotonin and the chemical imbalance; who has it; what talking therapy, antidepressants, exercise and stimulation gain and harm; and how to help someone who has it",
    sections: ["MEMORY", "DEMENTIA AND ALZHEIMER'S DISEASE", "DEPRESSION"],
    components: ["Memory", "Alzheimers", "Depression"],
  },
  {
    name: "liver",
    when: "what fatty liver disease is, MASLD, once called NAFLD, and MASH, once NASH: liver cells in rows with blood between them; fat gathering in the cells, and in some inflammation, scar and cirrhosis over years; how many go on, what can go back and what mostly can't; no signs early, and found by a blood test or a scan done for something else",
    sections: ["FATTY LIVER"],
    components: ["FattyLiver"],
  },
  {
    name: "colonoscopy",
    when: "what happens in a colonoscopy and what they look at: a thin, bendy tube with a light and a camera led round the large intestine (the colon) to where the small one joins, what the camera sees in each part, and the slow look at the lining on the way out; what a bowel or colon polyp is, why it is taken off, and how, with a wire loop; why the bowel has to be empty",
    sections: ["A COLONOSCOPY"],
    components: ["Colonoscopy"],
  },
  {
    name: "sepsis",
    when: "what sepsis is and how it differs from an infection: the body's response, meant for one place, spreading through the whole body; small vessels widening and leaking, white cells, fluid into the tissue, small clots, the blood pressure falling, and organs short of blood",
    sections: ["SEPSIS"],
    components: ["Sepsis"],
  },
  {
    name: "migraine",
    when: "what happens in the brain during a migraine: its stages over hours or days, first signs, an aura, the headache and after; the aura's slow wave across the back of the brain, the visual cortex, and the zigzag lines and blind patch it makes in sight; the trigeminal nerve, the brain's covering and its vessels, CGRP and the pain's signals; what is agreed and what is still debated; what happens in a stroke: a blocked artery (ischemic) or a bleed (hemorrhagic); where the clot comes from, a plaque in the neck, the heart or a small artery; why minutes matter, the part that is lost and the part that can still be saved (the penumbra); the signs, face, arm, speech, balance and eyes, and the part of the brain behind each; why they are on one side; a TIA, or mini-stroke; the scan, the drug that dissolves the clot and the tube that pulls it out; and how the brain recovers; what a concussion is: a knock to the head, the brain moving late in its fluid, what happens in the nerve cells for days after, how it can feel, when to get help, how long it takes, a second knock too soon, many knocks over years (CTE), and why a scan usually looks the same; what to do when someone has a seizure (a fit, a convulsion), and when to call the emergency number; what a seizure is, many nerve cells firing together, and its kinds, focal, generalized, tonic-clonic and absence; that a seizure isn't always epilepsy; who gets epilepsy and why, how it is found and what an EEG can say, what medicine, surgery, diet and vagus nerve stimulation gain and harm, and living with it",
    sections: ["MIGRAINE", "STROKE", "CONCUSSION", "SEIZURES AND EPILEPSY"],
    components: ["Migraine", "Stroke", "Concussion", "Seizures"],
  },
  {
    name: "heart",
    when: "how a heart beats and how blood flows through it: both sides filling and squeezing together, the four chambers and four valves, oxygen-poor blood to the lungs and oxygen-rich blood to the body, one drop followed all the way, and why it goes lub-dub or thump thump; what blood pressure is and what its two numbers mean, what makes it high, and what years of high blood pressure (hypertension) do to the arteries, heart, brain, kidneys and eyes; how a pacemaker works, and what a slow or blocked heart signal is; what atrial fibrillation (AFib) is and why the beat is uneven, its ECG trace without P waves, why a clot can form, how it starts and goes on, who has it, and what treatment aims at",
    sections: [
      "A HEARTBEAT",
      "BLOOD PRESSURE",
      "A PACEMAKER",
      "ATRIAL FIBRILLATION",
    ],
    components: [
      "BeatingHeart",
      "HighBloodPressure",
      "Pacemaker",
      "AtrialFibrillation",
    ],
  },
  {
    name: "cardiac-arrest",
    when: "cardiac arrest and CPR: what to do first if someone has collapsed and isn't breathing normally, in order, calling the emergency number, pushing on the chest and using a defibrillator (AED); what it is, the heart's signal gone wild (ventricular fibrillation) or gone, so that it stops pumping; the difference between a heart attack and cardiac arrest; what chest compressions and a shock do, and why a flat line isn't shocked; survival by the minute, and with a bystander's CPR and without, by country; and who it happens to",
    sections: ["CARDIAC ARREST"],
    components: ["CardiacArrest"],
  },
  {
    name: "immunity",
    when: "how the body meets a germ: an antibody and what it binds; how B cells make antibodies at a first meeting with a germ or a vaccine, and why the second response is faster and larger; a killer T cell finding an infected cell and killing it; what an allergy is, a first meeting that arms the mast cells and a second that sets them off; why the body runs a fever, its set point turned up, and why it feels cold, shivers, and sweats when it breaks; what an autoimmune disease is, the immune system attacking the body itself: how T cells are sorted in the thymus and what gets through in everyone, the checks that hold those back, why the attack goes on, what is attacked in type 1 diabetes, Graves' and Hashimoto's disease, celiac disease, rheumatoid arthritis and lupus, why one person gets one and another doesn't, how common they are, and what treatments do; and what celiac disease is: the villi of the small intestine flattened by a reaction to gluten, how that comes about, how it differs from a wheat allergy and from gluten sensitivity, its genes, what it does beyond the gut, how the lining heals, and where gluten is",
    sections: [
      "IMMUNITY",
      "ALLERGY",
      "FEVER",
      "AUTOIMMUNE DISEASE",
      "CELIAC DISEASE",
    ],
    components: [
      "Antibody",
      "ImmuneResponse",
      "KillerTCell",
      "Allergy",
      "Fever",
      "AutoimmuneDisease",
      "CeliacDisease",
    ],
  },
  {
    name: "medicines",
    when: "what medicine does in the body: how a vaccine trains it over months and years, and herd immunity, who a germ can reach in a crowd; why an antibiotic kills a bacterium and not a virus, and how a course leaves the bacteria that resist it; the blood types, who can give blood to whom and why a mismatch harms; and Rh in a second pregnancy, with the injection that prevents it; how a drug acts on its receptor, an agonist and an antagonist, the dose, a beta blocker and an antihistamine, and why a drug acts only where its receptor is; how a CT scanner and an MRI scanner work and differ, X-rays turning round the body, and a magnet, protons, a radio pulse and the signal they give back",
    sections: [
      "VACCINES",
      "ANTIBIOTICS",
      "BLOOD TYPES",
      "RECEPTORS",
      "SCANNER",
    ],
    components: [
      "Vaccination",
      "HerdImmunity",
      "Antibiotic",
      "AntibioticResistance",
      "BloodTypes",
      "Transfusion",
      "RhPregnancy",
      "DrugReceptor",
      "Scanner",
    ],
  },
  {
    name: "cancer",
    when: "how a cancer starts, grows and spreads: changes adding up in one line of the body's own cells, why it mostly comes late in life, a benign tumor beside a cancer, the basement membrane broken, a vessel grown to a tumor, metastasis to the bone and why it is still the cancer it was; how a cell knows when to divide, the cell cycle, its checkpoints and growth signals, and what goes wrong in a cancer; how chemotherapy works and why hair, gut and blood suffer; how radiation therapy (radiotherapy) works, why the beams come from many sides, what it does to DNA and why it is given in many small parts; how immunotherapy works, PD-1 and a checkpoint inhibitor",
    sections: [
      "HOW A CANCER GROWS",
      "WHEN A CELL DIVIDES",
      "CHEMOTHERAPY",
      "RADIATION THERAPY",
      "IMMUNOTHERAPY",
    ],
    components: [
      "Cancer",
      "CellCycle",
      "Chemotherapy",
      "RadiationTherapy",
      "Immunotherapy",
    ],
  },
  {
    name: "viruses",
    when: "a virus cut open to its genome or whole, a coronavirus, the flu, HIV, rabies, an adenovirus or a bacteriophage, and one infecting a cell: attaching, entering, being copied and leaving; the lytic and the lysogenic cycle, a phage asleep in a bacterium and woken; how an epidemic spreads through a crowd, who infects whom, R0 and R, flattening the curve, luck and superspreading, the SIR equations, and a real school's flu beside them",
    sections: ["VIRUSES", "HOW AN EPIDEMIC SPREADS"],
    components: ["Virus", "Epidemic"],
  },
  {
    name: "malaria",
    when: "a malaria parasite in the blood: a merozoite getting into a red cell, growing on its hemoglobin as a ring and a trophozoite, dividing into many, and bursting the cell; why the fever comes back",
    sections: ["MALARIA"],
    components: ["Plasmodium"],
  },
  // Plant's props and what every form shares on one page, its forms by
  // habit on three, as one asking for a plant thinks of it.
  {
    name: "plants",
    when: "plants from their growth form, whole, an organ close, or cut to its tissues: growing from seed, through a day and a year, drinking and wilting",
    sections: ["PLANTS"],
    components: ["Plant"],
  },
  {
    name: "photosynthesis",
    when: "how a leaf makes sugar from water, carbon dioxide and light, in a cut leaf and in one chloroplast, atom by atom; and cell respiration, how a mitochondrion burns sugar with oxygen to make ATP, with the electron transport chain and ATP synthase; what ATP is, how splitting it gives a cell energy and moves a motor protein, and how much of it a person makes in a day; how fermentation gives a cell its NAD+ back, to ethanol and carbon dioxide or to lactic acid, why dough rises, how sauerkraut and yogurt turn sour, lactate in a working muscle, and anaerobic respiration beside it; how enzymes work, induced fit, activation energy, the Michaelis-Menten curve with Vmax and Km, inhibitors, heat and pH, and feedback inhibition; osmosis, why water crosses a membrane, what stops it, diffusion beside it, and cells, wilting and seawater",
    sections: [
      "PHOTOSYNTHESIS",
      "RESPIRATION",
      "ATP",
      "FERMENTATION",
      "HOW ENZYMES WORK",
      "OSMOSIS",
    ],
    components: [
      "Photosynthesis",
      "Respiration",
      "Atp",
      "Fermentation",
      "EnzymeAction",
      "Osmosis",
    ],
  },
  {
    name: "fungi",
    when: "a mushroom, bracket, puffball, mold or lichen: its mycelium, growth from a spore, spores let go, feeding, and trading with a tree's roots; symbiosis: who gains and who pays when two kinds live together; pollination: how flowers make seeds, who pollinates what, and the bees' decline",
    sections: ["LIVING TOGETHER, AND POLLINATION", "FUNGI"],
    components: ["Fungus", "Symbiosis"],
  },
  {
    name: "herbs",
    when: "herbs, tubers, grasses, ferns, mosses, vines, fruits on the wind",
    sections: ["HERBS, GRASSES, FERNS AND MOSSES"],
    components: [],
  },
  {
    name: "trees",
    when: "trees, shrubs and giant herbs",
    sections: ["TREES, SHRUBS AND GIANT HERBS"],
    components: [],
  },
  {
    name: "succulents-water",
    when: "succulents, water plants and algae",
    sections: ["SUCCULENTS, WATER PLANTS AND ALGAE"],
    components: [],
  },
  {
    name: "things",
    when: "growing things, everyday things and signs as icons, the sky, photographs and pictures",
    holds: "stems, icons, the sky, photographs",
    sections: [
      "GROWING THINGS",
      "THINGS AND SIGNS",
      "THE SKY",
      "PHOTOGRAPHS AND PICTURES",
    ],
    components: ["Stem", "Icon", "Image", "Sun", "Planet", "Orbit"],
  },
];

const GUIDES: Record<Topic, Guide> = {
  diagrams: {
    when: "boxes and arrows, pipelines, architectures, layered stacks, loops, two-by-twos, steps, funnels and hourglasses, tables, sequence diagrams, labels against bars, modules with ports, circuits, the body's anatomy, unit charts, flows, trees, graphs laid out from their edges (control flow, dependencies), cross-sections in concentric layers, maps and routes with a traveler riding them: layout without coordinates, containers, fading or focusing several nodes as one, connectors, labeling and pointing at parts of a drawing, labeled points and text over lines, notes beside a figure, a page of writing with sentences to point at, measurements, tilting, walking through a diagram",
    components: [
      "Box",
      "Row",
      "Column",
      "Grid",
      "Group",
      "Bundle",
      "Cycle",
      "Quadrant",
      "Staircase",
      "Funnel",
      "Graph",
      "Tiers",
      "Bands",
      "Module",
      "Table",
      "Sequence",
      "Circuit",
      "Molecule",
      "Anatomy",
      "UnitChart",
      "Connector",
      "Callouts",
      "Dots",
      "Map",
      "Notes",
      "Page",
      "Arrow",
      "Shape",
      "Blob",
      "Scatter",
      "Dimension",
      "Angle",
      "Arc",
      "Layers",
      "Magnifier",
    ],
    parts: DIAGRAM_PARTS,
    body: String.raw`LAYOUT
Put the parts in a Row, Column or Grid node and place that one node: equal gaps, no coordinates. The items take no "place" of their own and keep their ids.
  {"add": [{"id": "parse", "use": "Box", "props": {"label": "parse"}}, {"id": "check", "use": "Box", "props": {"label": "check"}},
           {"id": "stages", "use": "Row", "props": {"items": ["parse", "check"], "gap": 1}, "place": {"at": "center"}}]}
A Grid centers each item in its cell; for a table, line the columns up with "align", one per column, such as labels right-aligned against their sentences:
  {"id": "abstract", "use": "Grid", "props": {"items": ["r1", "s1", "r2", "s2"], "columns": 2, "align": ["end", "start"]}}
The same Grid lays out labels against bars, one quantity beside another, with no coordinates: labels flush right, bars flush left, so every bar starts on one line however long its label. A bar is a Box with no label, as long as its "width":
  {"add": [{"id": "a", "use": "Text", "props": {"text": "one way"}}, {"id": "aBar", "use": "Box", "props": {"width": 7, "height": 0.45, "fill": "blue"}},
           {"id": "b", "use": "Text", "props": {"text": "the other way"}}, {"id": "bBar", "use": "Box", "props": {"width": 2.5, "height": 0.45, "fill": "teal", "color": "teal"}},
           {"id": "bars", "use": "Grid", "props": {"items": ["a", "aBar", "b", "bBar"], "columns": 2, "gap": 0.4, "align": ["end", "start"]}, "place": {"at": "center"}}]}
Row and Column take "align" too, one for all their items, across the way they run: "start" is a Row's top and a Column's left, "end" its bottom or right. A Column of bars with "align": "start" starts them all at its left edge.
A Grid's rows and columns are parts, counted from 1, standing for their cells: {"focus": "abstract.row2"} lights a row, {"pulse": "abstract.col1"} swells a column, and a Connector may end on one.
A size on the layout, {"scale": 0.5} or {"width": 12}, shrinks or grows everything it holds, items and gaps together. An item may take a size of its own, {"scale": 0.5}, {"width": n} or {"height": n}, and the layout makes room for it at that size; nothing else.
To fit a tall Column, or a long Row, into the room there is, give it {"fit": true} beside its position: it shrinks, never grows, until it clears the frame's edges and the captions where it is placed, items and gaps together, with no guessing at a size. It makes room for the frame alone (0.25 at each edge, the bottom 1.1 for the captions, and 0.25 under the scene's title where the title stands over it), measured from where it is placed, so moving it up gives it room below and takes room above; not for other nodes: a node placed under a fitted one needs room of its own, so fit that one too, and it shrinks into what is left while the first keeps its size.
  "place": [{"beside": "title", "side": "below", "gap": 0.4}, {"fit": true}]
To fill the room instead, a list of steps spread down the frame under its title, give the Column (or Row) {"fill": true}: it shrinks as fit does when it is too big, and when there is room to spare it widens its gaps, items keeping their size, until it reaches the captions or the frame's edge. Adding an item "into" it closes the gaps up again.
Layouts nest by placing one layout beside another ({"beside": "stages", "side": "below", "gap": 1.2}), or by listing one in another's items. A node outside the layout can sit beside any item.
Removing a layout leaves the nodes it lays out, with no place of their own: remove them in the same step, {"remove": ["stages", "parse", "check"]}, or give each one you keep a "place" of its own.

COMBINING RELATIONS
"place" may be a list, one relation per axis. An edge fixes only its own axis when another relation sets the other, so edges combine on one node:
  "place": [{"at": "left", "margin": 0.6}, {"at": "top", "margin": 0.4}]   ← the top-left corner, with a margin of its own on each side
  "place": [{"at": "left", "margin": 0.6}, {"align": "top", "with": "title"}]   ← at the left edge, level with the title's top
"beside" fixes both axes: its side's, and the other by its own "align" ("start", "center" or "end" of the node it is beside). So beside with any other relation but a size is refused, as fixing an axis twice. To line it up with something else along that side, a part or another node, name it in beside's "with":
  {"beside": "pan", "side": "below", "with": "pan.body"}   ← below the whole pan, handle and all, centered under its body
  {"beside": "chart", "side": "right", "align": "start", "with": "title"}   ← right of the chart, its top level with the title's
Or place it by "align" on each axis: "place": [{"align": "left", "with": "parse"}, {"align": "top", "with": "title"}]

CONTAINERS
To draw a box around a set of nodes, wrap them in a Group rather than sizing a Box by hand: it lays its items out in a row (or "direction": "column"), sizes its frame to them, and puts its title in the top-left corner. Groups nest, and a Group is a node like any other: place it, list it in a Column, connect to it.
  {"add": [{"id": "subsys", "use": "Grid", "props": {"items": ["sched", "mm", "vfs", "net"], "columns": 2}},
           {"id": "kernel", "use": "Group", "props": {"items": ["subsys", "drivers"], "title": "kernel", "color": "blue"}}]}

SHAPES OF AN EXPLANATION
  Cycle: items around a ring with arrows closing the loop. {"use": "Cycle", "props": {"items": ["dread", "symptoms", "home", "relief"]}}; {"flow": "loop"} runs once round it.
  Quadrant: a two-by-two with labeled axes, items in reading order. {"use": "Quadrant", "props": {"items": ["forcing", "both", "drift", "rescue"], "x": "warmth", "y": "firmness"}}
  Staircase: steps rising left to right, each item on its own tread. {"use": "Staircase", "props": {"items": ["s1", "s2", "s3"]}}; a marker climbing it is in the motion guide.
  Funnel: stacked bands in one tapering outline, each holding an item, sized so nothing pokes out of a narrow band: a funnel, an "hourglass" (a paper's sections) or a "pyramid". {"use": "Funnel", "props": {"items": ["ctx", "gap", "claim", "data", "meaning"], "shape": "hourglass", "labels": [{"text": "Introduction", "items": ["ctx", "gap"]}]}}; "glass.band2" lights a band with its item. Put Texts in it, not Boxes: the bands are the boxes.
  Tiers: named levels top to bottom, each a labeled band holding its items in a row; a level may be empty. {"use": "Tiers", "props": {"tiers": [{"label": "idealized", "name": "ideal", "items": ["partner", "boss"]}, {"label": "devalued", "name": "low", "items": ["ex"]}]}}. To move a node to another level, set "tiers" with it listed there, "over": "line": it slides down while both levels make room. "levels.low" names a level, for focus and pulse, and for an add "into" it.

GRAPHS
For nodes joined by arrows that branch and meet, a control-flow graph of basic blocks, a proof's dependencies, a build's steps, give a Graph the nodes and the edges and nothing else: it puts them in layers top to bottom, orders each layer to cross as few edges as it can, and draws every edge between the layers, around the nodes in its way. Items may be any nodes, small Code panels included. An edge back up a loop is drawn back up.
  {"add": [{"id": "bb0", "use": "Code", "props": {"source": "bb0:\n    switchInt(discr(_2))", "lang": "rust", "numbers": false}}, …,
           {"id": "cfg", "use": "Graph", "props": {"items": ["bb0", "bb1", "bb2", "bb3"],
             "edges": [{"from": "bb0", "to": "bb1", "label": "Some"}, {"from": "bb0", "to": "bb2", "label": "None"}, "bb1->bb3", "bb2->bb3"]}}],
   "at": ["entry", "some", "none", "join"]}
A word per item brings each node in with its edges. Every edge is a part named by its ends: {"focus": ["bb1", "cfg.bb1->bb3"]}, {"pulse": "cfg.bb0->bb1"}, and {"flow": ["cfg.bb0->bb1", "cfg.bb1->bb3"]} runs along them. Arms listed first are drawn left. "direction": "right" lays it out left to right, for a long chain. A state machine is a Graph: "idle->idle" loops a state back to itself. A graph larger than the frame is warned of; {"fit": true} in its "place" shrinks it into the room there is.

PORTS
For an architecture, a Module is a box with named ports on its sides; a Connector or a Graph edge that ends on a port meets it head on, out of its side.
  {"add": [{"id": "api", "use": "Module", "props": {"label": "API", "ports": {"left": ["http"], "right": ["sql", "events"]}}},
           {"id": "db", "use": "Module", "props": {"label": "Postgres", "color": "teal", "ports": {"left": ["sql"]}}},
           {"id": "c1", "use": "Connector", "props": {"from": "api.sql", "to": "db.sql"}}]}
In a Graph, an edge names ports the same way: "api.sql->db.sql"; the edge's part is that name, "svc.api.sql->db.sql".

TABLES
A comparison, a truth table or a record's fields is a Table, not a Grid of Texts: columns line up, numbers align right, and long cells wrap so it fits the frame.
  {"add": {"id": "cmp", "use": "Table", "props": {"columns": ["", "C", "Rust"],
    "rows": [["Who frees it", "you", "the compiler"], ["Use after free", {"text": "possible", "color": "red"}, "rejected"]]}}}
"cmp.row2", "cmp.col3" and "cmp.r2c3" (rows counted from 1 below the header) are parts for focus, pulse and Connectors; a word per row brings the header, then the rows, in one by one.
A table beside a figure goes in a Row with it, or a Column for one above the other: the layout sets them apart by its gap, never overlapping, and {"fit": true} on the layout's place shrinks both into the room there is. There is no need to predict a table's size: the readout gives each node's box after the beat. A table that must lie over a drawing takes "backing": true, a panel of the background's color behind it, so the drawing does not show through its rows.
  {"add": {"id": "side", "use": "Row", "props": {"items": ["knee", "cmp"], "gap": 0.6}, "place": [{"at": "center"}, {"fit": true}]}}

WHO SENDS WHAT TO WHOM
An exchange over time, each party's messages to the others in order, is a Sequence, not Boxes and Arrows: the participants stand side by side, each a head over a dashed lifeline, and each message is an arrow from one lifeline to another, a row of its own, read down.
  {"add": {"id": "talk", "use": "Sequence", "props": {"lifelines": ["Sender", "Relay", {"label": "Far end", "name": "far"}], "rows": 6,
    "messages": [{"from": "Sender", "to": "Relay", "label": "pass this on"}, {"from": "Relay", "to": "far", "label": "forward", "kind": "async"},
                 {"from": "Relay", "to": "Sender", "label": "sent", "kind": "reply"}]},
    "place": [{"beside": "title", "side": "below", "gap": 0.3}, {"fit": true}]},
   "at": ["three", "asks", "forwards", "done"], "style": "draw"}
The first word brings the lifelines, then one word per row, in order, and a word may be in a later line ("l2:forwards"), so each row comes as its line names it, and "style": "draw" draws each arrow out from its sender. A later beat adds rows with a list edit, a word per new row; the rows already there keep their keys and their places:
  {"set": "talk", "props": {"messages": {"add": [{"from": "far", "to": "Relay", "label": "got it", "kind": "reply"}]}}, "at": ["got"], "style": "draw"}
Place it by its top, under a title, so it grows down, and give "rows" the count it will reach: it holds that room from the start, down and across, so with {"fit": true} it is sized once and never shrinks as rows arrive, and its lifelines never move; each row wraps its label to the room between its lifelines. About ten rows fit under a title.
Kinds: "call" (the default) is solid with a filled head, and starts a busy bar on its receiver that runs to the first "reply" from it back to the caller. A call no reply answers ends at the first message its receiver sends back to the caller, or else at the receiver's last row before the caller calls it again, or else just below its own arrow; it never runs on to the foot ("activate": false for no bar, true for one on an "async"). "async" has an open head and waits for nothing; "reply" is dashed; "lost" stops short of its receiver at an x, red: a message that never arrives. A row whose "from" and "to" are the same lifeline loops back to it.
A note is a row too: {"note": "…", "over": "Relay"}, or "over": ["Sender", "far"] to span them. A note over one lifeline that is busy there sits beside its bar, to the right.
"groups" frame a run of rows by their keys: {"kind": "loop", "label": "until it answers", "from": "m2", "to": "m3"}, "opt" for a part that may not happen, "alt" with "else": [{"at": "m4", "label": "otherwise"}] for branches. Groups nest; two that overlap without one holding the other are refused. A group arrives with its first row; set "groups" again with a later "to" to stretch it over rows added since.
Parts: messages are keyed m1, m2, … and notes n1, …, counted apart, or by their own "key"; groups g1, …; lifelines by name, "lifelines" all of them. "talk.m1" is a message with the bar it starts, so {"focus": "talk.m1"} lights one exchange, and {"flow": ["talk.m1", "talk.m2"]} carries a packet along the arrows in turn. "numbers": true numbers the messages.
Lifelines stand as far apart as their heads and labels need, and a diagram wider than the frame wraps its longest labels; a label that still runs past its arrow or into another row is warned of by its row.

CIRCUITS
A schematic is a Circuit, not Lines and Shapes: place its parts on a grid and name the terminals each wire joins. The wires find square routes of their own, out of each terminal the way its lead points and around the parts, and a dot marks every junction.
  {"add": {"id": "c", "use": "Circuit", "props": {
    "parts": [{"name": "B1", "kind": "battery", "at": [0, 0], "dir": "up", "label": "3 V"},
              {"name": "S1", "kind": "switch", "at": [2, 1], "closed": {"$": "on"}},
              {"name": "L1", "kind": "lamp", "at": [4, 0], "dir": "down", "glow": {"$": "on"}}],
    "wires": [["B1.+", "S1.a"], ["S1.b", "L1.a"], ["L1.b", "B1.-"]]}, "place": {"at": "center"}}}
"at" is in grid units, and a two-terminal part spans one, terminal to terminal: two parts a whole unit apart in line meet end to end and need no wire between them, as {"at": [3, 1], "dir": "down"} and {"at": [3, 0], "dir": "down"} do. "dir" is the way a part points: a battery to its +, a diode along its arrow, a transistor down, base on the left; "mirror": true flips it across that way. "unit" (1.5) is how large a grid unit is drawn.
Terminals: "a" and "b" (the back and front along "dir", a diode's anode and cathode), "+" and "-" on a battery or cell, "b", "c" and "e" on npn and pnp, "g", "d" and "s" on nmos and pmos. A ground, a supply (a rail with its "label", "+5 V") and a terminal (an open end: "in", "out") have one each, named by the part alone: ["Q1.e", "GND"]. A wire may name points to pass through, ["R1.b", [3, 2], "L1.a"], and may end on a point of another wire, joining it with a dot. A part's "label" stands on the side away from the middle of the circuit, or the "side" given; for labels with leaders, Callouts reach every part ("c.R1").
Current is "currents": each a loop through the parts in the order the current passes them, back to the first, and "charge", how far its charges have moved round it, in grid units. Integrate the current to drive it, and the charges start, speed up, slow and stop as the current does (guide: motion):
  "params": {"on": {"value": 0, "min": 0, "max": 1}, "q": {"integrate": "1.2 * on"}}
  "currents": [{"through": ["B1", "S1", "L1"], "charge": {"$": "q"}}]
A Toggle on "on" then throws the switch, lights the lamp and sets the charges going (guide: interaction). They run along wires and leads and slip into each part's body, a resistor's zigzag or a lamp's circle, coming out the other side in step; across an open switch they show nowhere. "carriers": "electrons" moves them the other way and colors them apart. A ground and a supply are joined off the drawing, so ["VCC", "RC", "Q1", "GND"] closes with no wire back; a transistor is left by whichever terminal leads on. Two currents may share a wire, the base's and the collector's. Charging that rushes and then stops: "charge": {"$": "4 * (1 - exp(-t / 1.2))"} on the current, and the capacitor's own "charge" (0 to 1) shows on its plates.
Parts are keyed by name ("c.S1"), wires wire1, wire2, … in their order, and currents current1, … or their "name": {"focus": "c.R2"}, {"pulse": "c.L1"}, {"flow": ["c.wire1", "c.wire2"]} along wires, {"flow": "c.current1"} once round a loop. Terminals are anchors, "c.R1.b" for a Connector and @c.R1.b in an expression. A terminal a part does not have is refused with the ones it has.

MOLECULES
A molecule's shape is a Molecule, not circles and lines: give its central atom, its ligands and its lone pairs, and VSEPR gives the shape in 3D, each lone pair a lobe where it points.
  "params": {"yaw": {"value": 0}, "pitch": {"value": 15, "min": -80, "max": 80}, "a": {"value": 109.5}}
  {"add": {"id": "m", "use": "Molecule", "props": {"center": "O", "ligands": ["H", "H"], "lonePairs": 2, "angle": {"$": "a"},
    "angles": [{"between": ["H1", "O", "H2"]}], "yaw": {"$": "yaw"}, "pitch": {"$": "pitch"}}, "orbit": {"yaw": "yaw", "pitch": "pitch"}}}
  {"animate": "a", "to": 104.5, "at": "squeeze"}
Ligands and lone pairs together, 2 to 6, set the electron geometry: linear, trigonal planar, tetrahedral, trigonal bipyramidal, octahedral. Lone pairs take their places first, so 3 ligands and 1 pair stand as a trigonal pyramid, 2 and 2 bent, 4 and 1 a see-saw, 3 and 2 T-shaped, 5 and 1 a square pyramid, 4 and 2 square planar, each turned so yaw 0, pitch 15 shows it as it is usually drawn. "angle" sets a real bond angle where lone pairs bend the bonds: bent and pyramidal, between bonds; see-saw, between the equatorial ones; T-shaped, each axial bond from the stem; square pyramidal, apex to base. Where VSEPR fixes the angles, it is refused. An arc's readout follows it live.
A ligand is "Cl", or {"element": "O", "order": 2} for a double bond (3 triple, 1.5 aromatic), named H1, H2, Cl1, … by element and order unless given a "name". In a trigonal bipyramid the most electronegative singly bonded ligands go axial.
What VSEPR does not cover, a chain or a ring, is "atoms" at positions in ångströms (x right, y up, z toward the viewer), with "bonds"; an atom's "lonePairs" go as far from its bonds and each other as they can:
  "atoms": [{"name": "C", "element": "C", "at": [0, 0, 0]}, {"name": "O", "element": "O", "at": [1.43, 0, 0], "lonePairs": 2}, …], "bonds": [{"a": "C", "b": "O"}, …]
It turns about its central atom, or the middle of the atoms given, and is drawn about 4.4 units across; "scale" (scene units per ångström) fixes its size instead, as molecules compared side by side need.
"charges": true marks δ+ and δ− by electronegativity (C–H counts as nonpolar), or {"O": "δ−"} by name; "dipoles": true draws each polar bond's dipole beside it, a crossed arrow toward δ−, and "dipole": true the net one beside the molecule, none where they cancel. "polyhedron" (0 to 1, a param) outlines the electron geometry, lone pairs' corners too. "angles": [{"between": ["H1", "O", "H2"]}] arcs between two bonds at the middle atom, with its value in degrees, fading as the user turns its plane edge on: pick two bonds that face the viewer. "labels": "name" letters each ball with its name, "none" with nothing; "balls": 3.5 fills space.
Atoms are keyed by name, bonds bond1, … in order, lone pairs pair1, …, angles angle1, …, and "dipole", "dipoles", "charges", "polyhedron": {"focus": "m.pair1"}, {"pulse": "m.H1"}, Callouts to "m.pair2". Atoms' centers and lone pairs are anchors, @m.O. Its colors are its elements' own in both themes, each ball ringed in ink.

ANATOMY
The body is an Anatomy, never shapes of your own: each figure is drawn from real 3D anatomy (BodyParts3D, and the Human Reference Atlas for the lungs and the liver), shaded and outlined in the house style, with its parts in their systems' colors, muscle and arteries red, veins blue, the heart's own arteries orange, bone ivory, kidneys dark red, each in its own colors in both themes.
  {"add": {"id": "heart", "use": "Anatomy", "props": {"figure": "heart", "size": 6}}}
  {"add": {"id": "labels", "use": "Callouts", "props": {"around": "heart", "labels": [{"to": "heart.left_coronary_artery", "text": "Left coronary artery"}]}}}
  {"set": "heart", "props": {"highlight": ["left_coronary_artery", "right_coronary_artery"]}, "at": "feed"}
"size" is its width in scene units and "at" its middle; two views of one part side by side are two Anatomy nodes, as a knee from the front and from the side. "highlight" draws the parts it names in full and fades the rest back, the way to say "this one"; set it, and the parts cross-fade. "hide" leaves parts out; "colors": {"aorta": "purple"} gives a part another color. Each part is keyed, so Callouts, focus and pulse reach it ("heart.aorta"); a part a figure does not have is refused with the parts it has.
A cutaway, "heart_inside", is the heart opened along its length: the four chambers, the septum between the ventricles, and the valves with the cords and papillary muscles that hold them, where it is cut drawn paler. Labels to parts inside cross the walls round them, so give its Callouts "open": ["heart"] (the node's id).
The knee, the hip and every figure of a limb come right and left: "side": "left" draws the left, each side from its own anatomy, never the other mirrored; the right unless said, so say which whenever the story is about one person's. From the front, the patient's right is on the viewer's left, as a doctor facing them sees it; "knee_side" and "hip_side" are seen from the outer side, the knee's front toward the viewer's right for the right and the left for the left. Their "joint" is where the bones meet across the gap their cartilage fills, drawn pearl: from the front, the knee's rims the kneecap and runs along the joint line, and the hip's is a crescent at the socket's rim; from the side, the hip's caps the ball in its socket. BodyParts3D has no ligaments, menisci or joint capsule; the knee's soft parts are the Human Reference Atlas's own knee, bones and all, in "knee_joint" (front), "knee_joint_side" (outer side), "knee_menisci" (the tibia's top from above, the femur taken away, the ligaments cut short) and "knee_cruciates" (cut down the middle, seen from the outer side, the ACL and PCL crossing; the cut passes the kneecap's edge, so it and its tendons are left out), right and left: "femur", "patella", "tibia", "fibula", "femoral_cartilage", "tibial_cartilage", "patellar_cartilage", "medial_meniscus", "lateral_meniscus", "anterior_cruciate_ligament", "posterior_cruciate_ligament", "medial_collateral_ligament", "lateral_collateral_ligament", "patellar_tendon", "quadriceps_tendon", each where its view shows it. The Atlas models the femur's cartilage and the menisci; the ligaments and tendons are drawn between where it marks them attached, and the tibia's and kneecap's cartilage on the surfaces that face the joint, so they are placed, not traced from a body. The Atlas's kneecap stood off its groove; it is drawn seated, moved 6.8 mm back.
The skeleton has every bone BodyParts3D models, 201, each a part of every figure it shows in, with the disks between the vertebrae, the ribs' cartilage and the teeth; the arm's and the leg's figures come right and left as the knee's do. A bone's key is its anatomical name in snake case: "femur", "hip_bone", "frontal_bone", "mandible", "scaphoid", "navicular_bone_of_foot", "proximal_phalanx_of_index_finger". Numbered bones are keyed as clinicians number them: vertebrae "c1" to "c7", "t1" to "t12", "l1" to "l5", and the "sacrum"; disks by the vertebrae either side, "disk_l4_l5", "disk_l5_s1"; "rib_1" to "rib_12" and "costal_cartilage_1" to "costal_cartilage_7"; "metacarpal_1" to "metacarpal_5" and "metatarsal_1" to "metatarsal_5", 1 the thumb's or the big toe's. The sternum is three parts, "manubrium", "body_of_sternum" and "xiphoid_process"; the teeth are "upper_teeth" and "lower_teeth". In a figure of both sides, as the whole skeleton, a paired bone's key starts with its side: "right_femur", "left_rib_3". A bone hidden in a view is not one of its parts. Many names say a bone twice, "Ring finger's tip bone (distal phalanx)": label it by the half your viewer uses, since both take two lines, and "hand" has no room for 29 such labels.
Views: "_side" is a whole body's figure from its left side, a limb's from its outer side; "_back" from behind; "_top" from above, the front up and the patient's right on the viewer's right; "skull_base" is the skull from below without the lower jaw. "foot" is the foot from above, "foot_side" and "foot_inner" from its outer and inner side. A figure's "joint", pearl, is where its bones meet, at the shoulder, elbow, wrist, ankle and jaw as at the knee; disks and the ribs' cartilage are pearl too. The tailbone is the Human Reference Atlas's: "tailbone" from behind and "tailbone_side" in the pelvis, "coccyx" below the "sacrum". No source here has the ear's bones.
The brain is BodyParts3D's, by lobe and by structure. The model's two halves mirror each other, so "brain_lobes" and "brain_deep" are the left half from its side, each lobe whole; the figures of both halves key a part by its side ("right_frontal_lobe"). "brain_inside" is the brain cut down the middle, the right half seen from the left: the corpus callosum, thalamus, hypothalamus and pituitary, the brainstem as "midbrain", "pons" and "medulla_oblongata", the cerebellum and the ventricles, cut faces drawn paler. "brain_deep" shows the caudate, putamen, thalamus, hippocampus and amygdala with the hemisphere taken away; "ventricles" the brain's fluid spaces and the choroid plexus that makes the fluid; "visual_pathway" the eyes, optic nerves, chiasm and tracts to the occipital lobes, from above (the model has no optic radiations, so a gap lies before the occipital lobes). "spinal_cord" is the Human Reference Atlas's cord by segment, "c1_segment" to "s5_segment", with the spine's disks behind it for the levels; it ends by the disk between L1 and L2.
The eye is drawn from one side, the left, since each source's two eyes mirror each other. From BodyParts3D: "eye_inside" in section, "eye_muscles" from above and "eye_muscles_side" from the outer side with the six muscles that turn the eye, "eye_nerves" the orbit's nerves from above, and "tear_system" from the front, the tear gland, the canals, sac and duct to the nose. From the Human Reference Atlas: "eye_front_inside", the front of the eye cut through its middle, with the ciliary body, the trabecular meshwork and Schlemm's canal where the eye's fluid drains; "eye_angle", that drainage angle up close; and "retina", the back of the eye as a doctor sees it through the pupil, with the macula, fovea and optic disc.
The ear, "ear", is the outer ear (auricle) on the left side of the skull. Neither source models the ear canal, eardrum, the middle ear's bones or the inner ear.
The reproductive organs: "male_reproductive" (front, both sides keyed "right_testis", "left_testis") and "male_reproductive_side" are BodyParts3D's, a man's body. The rest are the Human Reference Atlas's: "prostate", "prostate_side" and "prostate_inside" (cut across, from above) by zone, the peripheral, transition and central zones and the anterior stroma; "female_reproductive", the uterus, cervix, tubes and ovaries in the female pelvis, and "female_reproductive_side"; "uterus_inside", cut down its middle with the cervix's openings; and "breast" and "breast_inside", the left breast's lobes, milk ducts, ligaments, areola and nipple.
The muscles are BodyParts3D's right side alone, on the right's bones, since the model's left muscles are its right's mirrors: "muscles", "muscles_back" and "muscles_side", the body's right half, where all the body's muscles take the front and the back side by side; and by region, each from the front and behind where both matter: "shoulder_muscles", "arm_muscles", "forearm_muscles", "hand_muscles" (the palm), "hip_muscles", "thigh_muscles", "leg_muscles", "foot_muscles" (the sole), "neck_muscles", "back_muscles" and "torso_muscles". The pelvic floor is drawn on both sides, the left mirrored, as a floor is seen whole: "pelvic_floor_muscles" from below, where the puborectalis loops behind the rectum, and "pelvic_floor_muscles_top" from above, the sling from bone to bone. The "anal_canal", where hemorrhoids are, is apart from the "rectum" it ends, below that loop, in "pelvic_floor_muscles" and "intestines". A muscle is keyed by its name in snake case, "biceps_brachii", "gluteus_maximus", "vastus_lateralis"; one the source has only in heads or parts (biceps, triceps, deltoid, trapezius, gastrocnemius) is one part. The abs are laid by landmark, in "abdominal_muscles": the "rectus_abdominis" in its two halves, the "tendinous_intersections" that cross it, and the obliques beside it. The model has no latissimus dorsi, internal oblique, transversus abdominis, quadratus lumborum, chewing or facial muscles but the platysma.
The mouth and throat are BodyParts3D's. "throat_inside" is the one for swallowing and the airway closing: cut down the middle, seen from the left, the tongue, palate, "epiglottis", "pharynx" (the throat's wall), larynx with the "laryngeal_muscles" that shut it and the "vocal_folds", then the "trachea" in front and the "esophagus" behind; the skin is a line round it all, so give its Callouts "open": [the node's id]. "throat_side" is the tongue's and throat's muscles and the salivary glands from the right, "throat_back" the three constrictors that squeeze a swallow down, "throat_open" the throat opened from behind onto the tongue's root, epiglottis and the way into the larynx, "vocal_folds" the folds from above with each muscle that opens or closes them, and "mouth_floor" and "mouth_floor_below" the glands and the muscles that lift the hyoid bone. It draws the parts at rest, and does not move them: show a swallow by highlighting each part in turn, and an arrow or path for the food. The source has no parotid gland, tonsils, chewing muscles, cheek or lining of the mouth and throat, and has the soft palate only as its muscles: say so where the story turns on one.
Drawn for what is asked most: "rotator_cuff" and "rotator_cuff_back", "carpal_tunnel" and "carpal_tunnel_inside" (the wrist cut across), "hip_muscles_deep" (the piriformis), "iliotibial_band", "achilles_tendon", "disk_inside", "heart_chambers" (the four-chamber view: each atrium opening through its valve into its ventricle, the tip down), "heart_left_side" (the left side cut lengthwise: atrium, mitral valve, ventricle, aortic valve, aorta), "heart_valves" (all four, from above), "nose_inside" (the septum) and "nose_walls", "teeth", "teeth_lower" and "teeth_upper" by kind, "brain_areas" (movement, touch, sight, hearing, speech), "basal_ganglia", "placenta", "placenta_inside", "thymus" and "thyroid_gland" (the gland on the windpipe, below the larynx).
The nerves are laid by landmark, not modeled from a body: no source has them beyond the eye's, so each is drawn along the course anatomy texts give it, past the bones, muscles and vessels it passes. They are right for where a nerve runs and what it runs under, not for one person's exact path or a measurement; say so where it matters. "sciatic_nerve" is the sciatic from under the piriformis to its division behind the knee, "sciatic_roots" its roots, L4 to S3, meeting inside the pelvis, and "hip_muscles_deep" has it too. "lumbar_nerve_roots" is the cord's end and the roots from behind, the arches cut away, keyed by side ("right_l5_root"), and "disk_nerves" the L4-L5 disk from above with the L5 roots behind its corners and the L4 roots outside it: a herniated disk there most often presses on the L5 root, and "herniated_disk" is that view with the disk's soft center pushed out onto it ("herniation"). Show the two side by side, healthy and herniated; the other disks are drawn healthy. "median_nerve" is in both carpal tunnel figures; "elbow_nerve" has the ulnar nerve behind the elbow; "brachial_plexus" its roots, trunks and cords; "arm_nerves" and "arm_nerves_back" the median, ulnar, radial, axillary and musculocutaneous; "leg_nerves" (front) the femoral, saphenous and fibular, "leg_nerves_back" the sciatic, tibial and common fibular; "vagus_nerves" and "phrenic_nerves" the trunk's, both sides. The limbs' are the right's. "nervous_system" is the whole body's from the front, "brain", "spinal_cord" and the main nerves of both sides, and "cranial_nerves" the twelve pairs at the base of the brain, from below.
Laid the same way, where no source has them: "heart_conduction", the heart cut open with its "sinoatrial_node", "atrioventricular_node", "atrioventricular_bundle", "right_bundle_branch", "left_bundle_branch" and "purkinje_fibers" drawn over it, to highlight in turn for a heartbeat; "neck_veins" the internal jugular veins; "ankle_ligaments" the two a sprain tears; "foot_sole" the "plantar_fascia"; "inguinal_canal" where most groin hernias come through; "finger_tendons" the middle finger from the thumb's side, its own two flexor tendons and extensor with the pulleys "a1_pulley" to "a5_pulley" laid round them: a trigger finger catches at the first; "shoulder_capsule" the "joint_capsule", the sleeve round the shoulder that stiffens in a frozen shoulder. All are drawn healthy.
A cutaway of the lungs, "lungs_inside", shows the airways branching inside the lobes, with the "pleura" round each lung, its two layers drawn as one and thicker than they are. The lungs are full: for a collapsed lung, draw the air between the layers yourself.
Tissues, as seen under a microscope, are the Human Reference Atlas's drawings of its functional tissue units, each cell type or segment a part: "nephron" (two nephrons beside a collecting duct, by segment), "renal_corpuscle" (the glomerulus, its capsule, arterioles and the macula densa), "liver_lobule" (hepatocytes along the sinusoids, with Kupffer and stellate cells), "portal_triad" (the vein, artery and bile duct at a lobule's corner), "pulmonary_alveolus" and "intestinal_villus". Oxygen crossing an alveolus's wall into the blood is GasExchange (figures/membranes). Their parts lie packed together: give their Callouts "open": [the node's id], or "numbered": true.
The organ systems' figures (the heart's vessels, the arteries and veins, airways, urinary tract, digestive tract and liver) key each structure by its anatomical name in snake case, "left_anterior_descending_artery", "right_renal_artery", "liver_segment_iv", and name it as a patient reads it; small branches are drawn as part of the vessel they come from. A whole body's or a limb's figure draws the skeleton faint behind it to place it by, its part "skeleton", drawn in full when highlighted. Blood is colored by what it carries: the lungs' arteries blue, their veins red. "arteries_veins" has the main ones of the whole body together with the heart, each of both sides one part ("femoral_artery"); "arteries" and "veins" have every branch, by side. A story that draws a figure lists its source among the story's sources by itself, as the license asks.
Find a figure by what it shows: scene_library {"assets": "left femur side view"} answers with a few figures, best first, each with its name, title, views, sides and parts, never a list of them all. Ask in plain words: the part or organ, or what it is a kind of ("carpal bones", "cranial nerves"), with a region ("leg", "chest"), a system ("bones"), a side ("left") or a view ("side view", "inside") where it matters; the figure's own name gives all its parts. What goes wrong finds where it happens ("carpal tunnel syndrome", "gallstones"), and so does what is done ("tracheostomy", "knee replacement"), drawn healthy: show the change yourself. "not drawn", where an answer has it, is what a viewer may look for in the figure and not find. Some to start from: "heart", "heart_inside", "coronary_arteries", "arteries", "lungs", "bronchial_tree", "kidneys", "kidney_inside", "digestive_system", "liver_segments", "brain", "eye_inside", "skeleton", "skull", "knee", "hip_side".

ANATOMY IN MOTION
The figures that move, each by a count that is a prop of Anatomy (guide: diagrams/anatomy, which has the rest of its props).
Two hearts cut true to life beat, "heart_chambers" and "heart_left_side". "heartbeat" counts four to a beat, and each whole number is a place to stop: 0 the ventricles filling, the valves into them open; 1 the atria have squeezed; 2 every valve shut, the ventricles tightening; 3 the ventricles have squeezed, the valve to the aorta open; 4 is 0 again. One step a sentence explains it; run from 0 to 4 in a line shows one beat, and to 12 three. Take "heart_chambers" for the four chambers, both sides at once, its cut passing the arteries' valves by, and "heart_left_side" to show that one valve shuts before the other opens. The steps are not equally long in life: at rest the filling takes most of the beat. For all four valves, the two sounds or blood moving through, use BeatingHeart (figures/heart).
  {"add": {"id": "heart", "use": "Anatomy", "props": {"figure": "heart_left_side", "heartbeat": {"$": "h"}}}}
"chest_inside", the chest cut from side to side, breathes: "breath" counts two to a breath, 0 out, 1 the deepest breath in, 2 out again. About 0.45 takes the diaphragm as far as a quiet breath does: run 0, 0.45, 0 for one. Hide "right_lung" and "left_lung" to show the ribs turn. For why the air goes in and out, use OneBreath (figures/airway).
"esophagus" and "digestive_system" swallow: "swallow" is 0 at rest, 1 the food in at the top of the gullet, 2 halfway, 3 at the stomach, 4 in it. A squeeze of muscle follows the food down. "esophagus" shows the food too, keyed "food" as a part is; in "digestive_system" it is a bulge, which passes behind the liver.
"knee_hinge" and "elbow_hinge" bend, either side: "bend" is 0 hanging, 1 at a right angle, 2 as far as it goes. Only the bones are drawn; in the knee, the kneecap slides round the thigh bone's end. "elbow_muscles", the right arm, bends with its muscles: as "bend" goes up the biceps and the brachialis shorten and thicken, and the triceps is drawn out long and thin round the elbow; as it comes back down the triceps pulls and they are drawn out. A muscle can only pull, so it takes one on each side: say so, and show the bend both ways.
"eye_focus" goes from far to near: "focus" is 0 far, 1 the "ciliary_body"'s muscle tight and its ring closed in, so that the "zonule" fibers hang slack, 2 near, the "lens" rounded up by its own spring. The order is what people get backward: the muscle doesn't squeeze the lens, it lets it go. In an eye the three run together. "eye_pupil", from the front, opens its pupil: "pupil" is 0 in bright light, 1 in the dark.
"stomach", the stomach and the duodenum, takes a meal on from there: "digest" is 0 the two at rest, 1 a cupful in, 80 dots of 3 milliliters, 2, 3 and 4 a wave of squeezing each. A wave starts weak in the middle and is strong by the way out; it lets one dot through and throws the rest back, which is what mixes it. 5 and 6 are the duodenum's own squeezing: rings close, the food is shoved on, others close and it is shoved back, which mixes it and takes it nowhere. 7, a wave behind it pushes it to the duodenum's end. In life the waves come about every 20 seconds and a meal takes 2 to 4 hours to leave, so say that three are shown of hundreds. "food" is keyed as a part is, from 1 on.
"acid_reflux", the gullet's foot and the stomach, shows acid reflux (GERD, heartburn): "reflux" is 0 at rest, the stomach's acid lying in it and the ring of muscle at its door, the lower esophageal sphincter ("les"), shut; 1 the ring has opened when it should be shut, and acid has come up the gullet, as high as 5 centimeters above the ring; 2 it is down again and the ring shut; 3 an antacid has neutralized the acid where it lies; 4 that has worn off, and the stomach has made more; 5 a proton pump inhibitor (PPI) has stopped most of what the stomach makes, one dot in five left; 6 the ring opens again, and what comes up holds little acid. Say what each does: an antacid neutralizes acid already made, and lasts until the stomach makes more; a PPI stops the pumps in the stomach's lining that make it, up to 99% of it, for a day or two. Neither shuts the ring. "acid" and "antacid" are keyed as parts are, from 1 on.
"stress_hormones" and "thyroid_hormones" follow hormones the brain calls for, from the front: the "hypothalamus" sends a releasing hormone down the "pituitary_stalk", the "pituitary_gland" sends its own down the blood to a gland, and that gland's hormone, back up, has the two make less. The brain's two are drawn three times their size, so say so. At each whole count what was just sent is on its way from the gland that made it to the one it acts on, and at the next it goes in, used. "stress", HPA axis: 1 under stress, CRH to the pituitary; 2 ACTH to both "adrenal_glands"; 3 cortisol from both, up the blood to the brain; 4 it has got there, and little CRH and ACTH are sent: that is feedback. "thyroid": 1 TRH; 2 TSH to the "thyroid_gland"; 3 T4 up the blood; 4 it has got there, and little TRH and TSH are sent; 5 the thyroid underactive, as in Hashimoto's, little T4 sent, and TRH and TSH climb, which is why a high TSH most often means an underactive thyroid; 6 the missing hormone taken as a pill, "t4_pill", up the blood from the gut, and TSH is down. Much of the T3 that acts in the body is made from T4 outside the thyroid, and isn't drawn. The dots count more or less, never an amount, and the blood's way is drawn straight, where in life it goes round through the heart: say so. "crh", "acth", "cortisol", "trh", "tsh" and "t4" are keyed as parts are, from 1 on. Give the figure's Callouts "around" it, so that no label lies on it, and go in on the head for 1. Name no medicine and no dose.
"gut_microbiome" shows what the gut's microbes do, by "microbes": 1 the "gut_microbes", nearly all in the colon; 2 "fiber", which reaches it undigested, comes in; 3 they ferment it into short-chain "fatty_acids", and make "vitamins"; 4 both go out through the colon's wall; 5 "gut_signals" go up the vagus nerve to the "brainstem"; 6 "brain_signals" come down it. A gram of what the colon holds has some 100 billion bacteria, and a milliliter in the first two thirds of the small intestine 1,000 to 10,000 (Sender and others 2016): say so, as dots can't. How much of the vitamins the body gets isn't drawn. The vagus's branches to the bowel aren't either, so the signals go straight there. For how the gut and the brain talk, take GutBrain (figures/digestion) instead: it has the nerves, the hormones and what was found in people and in mice. Claim nothing for mood.
"pulmonary_embolism" follows a clot from the leg to the lung, by "embolism": 1 a "clot" has grown in the thigh's deep vein, the "femoral_vein"; 2 part of it has broken off and been carried up the "inferior_vena_cava"; 3 it is in the heart's right side; 4 it has lodged in the "right_pulmonary_artery"; 5 "blood_to_left_lung" gets there, and "blood_to_right_lung" only as far as the clot, which is why it can kill; 6 a clot-dissolving drug (a thrombolytic) has dissolved it. Such a drug is kept for the most severe; a blood thinner, the usual treatment, keeps the clot from growing and new ones from forming, and has no count of its own: say so. Name no medicine. Which lung it lodges in is chance, and it can block both. What the blocked blood does isn't drawn: the oxygen in the blood can fall, which harms the lungs and other organs, and without treatment it can lead to shock, a heart attack, a stroke or death (NHLBI, MedlinePlus). Someone who asks may be frightened: say too that found early it can be treated, and give the list below. When to get help is the NHS's list, in this order: the emergency number at once for trouble breathing that comes on suddenly, pain in the chest or upper back, a very fast heartbeat, or someone who has passed out; an urgent appointment for coughing up blood or any other symptom that worries them.
"nephron" makes urine: "urine" follows one day's water through the long-looped nephron, as if it did both kidneys' work, and every whole number is a place to stop. 0 nothing drawn in it; 1 the 180 liters a day that are filtered, 120 dots of 1.5 liters; 2 past the proximal tubule, 40 left; 3 at the bottom of the loop, 22; 4 up out of it, still 22, since no water leaves the limb going up; 5 in the collecting duct, 12; 6 one dot left, 1.5 liters, the day's urine. "salt" goes with it, 20 squares: 7 left at 2 and 3, 2 at 4, 1 at 5, none at 6. Each dot taken back stays beside the wall it went out through, where in life the blood vessels round the tubule take it: they aren't drawn, so say so. "water" and "salt" are keyed as parts are, from 1 on. What people miss is how much is filtered and how little leaves: give the two numbers. How much the collecting duct takes back changes with how much you have drunk. How the loop does it: LoopOfHenle (guide "urine_concentration").

COUNTS AS UNITS
A count to be felt one by one, as seats, people, coins or samples, is a UnitChart: "n" units in an "arrangement", colored by "groups", which fill in order. Animate a param "n" reads and units are added, one easing in at a time:
  {"add": {"id": "votes", "use": "UnitChart", "props": {"arrangement": "hemicycle", "n": {"$": "cast"}, "total": 435,
    "groups": [{"count": 290, "color": "green", "name": "yes"}, {"count": 145, "color": "red", "name": "no", "label": "No (145)"}],
    "threshold": {"value": 290, "label": "two-thirds"}}, "place": {"at": "center"}}}
  {"animate": "cast", "to": 435, "over": "line"}
Arrangements: "hemicycle", seats on arcs taken by angle, left to right, so each group is a wedge; "grid" (the default), squares in rows of "per", filled from the bottom row up; "stack", discs in stacks of "per" (one stack up to 40), each dropping on as it comes; "sampled", dots drawn from a distribution (below). "width" sizes it.
"total" is how many places are laid out, by default the groups' counts: give it whenever "n" grows, so every place is laid out once and no unit moves as more come. Places not yet filled show faint on a hemicycle or grid ("empty": false hides them). Units past every group's count take "color".
"threshold" is Bar's: a count, {"value", "label"?, "color"?}, or a list of them. On a hemicycle it runs out between the seats where the count is reached, its label past the arc; on a grid or stack it is a line across at that level, stepping round a row partly reached, its label beside it. A group's "label", its "name" unless given, stands beside its block where there is room; "name" is a word that keys it.
"sampled" draws unit k as the k-th sample of a stream seeded by "seed", so each unit keeps its place at every n. "distribution" is a density in x over "x" (default [-3, 3]): any formula 0 or more, which may read params. The units are strewn over "width" by "height", or with "bins", piled up in columns, a histogram of the samples drawn:
  {"arrangement": "sampled", "n": {"$": "hits"}, "total": 2000, "distribution": "cos(4 * x)^2 * exp(-x^2 / 2)", "width": 10, "height": 4, "color": "teal"}
Parts: each group by its "name" ("votes.no"), "threshold" (threshold1, … for several): {"focus": "votes.no"}, {"pulse": "votes.yes"}. Units are anchors in order, unit1, unit2, …: @votes.unit290 or @votes.unit(k) in an expression, "votes.unit290" for a Connector or Callouts, and a focus or pulse rings it.
While "n" moves, every unit is drawn again each frame; a pile's columns cost little at any count.

GROWING A LAYOUT
"into" adds nodes to the end of a Row, Column, Grid, Group or Graph, or of a level of a Tiers ("into": "levels.low"), in the step that adds them; they arrive in their places while the rest make room. For a Graph, "edges" adds edges with them:
  {"add": {"id": "lemD", "use": "Box", "props": {"label": "Lemma D"}}, "into": "proof", "edges": ["lemD->crit"], "at": "fourth", "over": "line"}
Growing by set instead takes the add and a set of the whole "items" list with the same "at" and "over".

LAYERED STACKS
Bands draws full-width regions behind a stack, top to bottom, each spanning the nodes it lists, with an optional dashed boundary along its top. It moves nothing: lay the stack out first (a Column), then add the Bands.
  {"add": {"id": "layers", "use": "Bands", "props": {"bands": [
    {"label": "user space", "items": ["apps", "libc"], "color": "teal"},
    {"label": "kernel space", "items": ["syscalls", "kernel"], "color": "blue", "name": "kernel", "line": "privilege boundary"}]}}}
"layers.kernel" names a band, for focus, pulse and Connectors.

CONNECTING
Join nodes by id with Connector, not Arrows between anchors. It leaves the side that faces the other node: straight when they line up, one rounded turn when they sit diagonally, and around a drawing in the way, such as the middle of a row it would run through. It goes by what each node draws, not the room its bounds() hold: it meets the drawing, a word at the line it stands on, and may pass through a node's empty room but not its drawing. An end may name a part, "code.l12" (a line of a Code node), "eq.lr" (a TeX term), and leaves from that part. An end that draws a shape, a Blob, a closed Shape or a keyed element ("cell.nucleus"), ends on its outline rather than its box, and follows it as a param changes the shape. A keyed element drawn unseen, at opacity 0, for lines to meet ("engine.halo"), gives its outline all the same.
  {"add": {"id": "c1", "use": "Connector", "props": {"from": "parse", "to": "check", "label"?: "ok"}}}
Connectors that leave or enter one side of a node square to it spread along it, each to its own place, in the order where none crosses another, and a label moves off the other lines by its own height; one alone, and slanted "straight" rays into one point, stay as they are. Fan out from one node freely.
A Shape drawn inline takes "anchors", named points in its own coordinates, so Connectors, placement and expressions can reach its ports as they reach a component's:
  {"add": {"id": "alu", "use": "Shape", "props": {"points": [[-1, 0.8], [-0.25, 0.8], [0, 0.5], [0.25, 0.8], [1, 0.8], [0.5, -0.8], [-0.5, -0.8]], "closed": true, "anchors": {"inA": [-0.6, 0.8], "inB": [0.6, 0.8], "out": [0, -0.8]}}}}
  {"add": {"id": "w1", "use": "Connector", "props": {"from": "regA", "to": "alu.inA"}}}
Use Arrow only for free-floating arrows between points. To end one on a shape, edge(@node, point) is where the node's outline meets the line from its middle toward the point, and edge(@node, 30) is the outline 30° counterclockwise from its right; a part works too, edge(@cell.nucleus, …):
  {"use": "Arrow", "props": {"from": {"$": "@praise.left"}, "to": {"$": "edge(@shell, @praise.left)"}}}
edge() goes wherever a node's prop or place takes a point: a Line's end, a Dot's "at", a Dimension's, {"origin": {"$": "edge(@cell, 90)"}} to set a label on top of a blob. A derived param cannot read it, since it reads a drawing.
A path that must go around what lies between, such as a reply back along a row: "route": "below" (or "above", "left", "right") leaves both ends on that side and runs clear of them, and of any nodes in "around".
  {"add": {"id": "irq", "use": "Connector", "props": {"from": "ssd", "to": "cache", "route": "below", "around": ["path"], "label": "interrupt"}}}

WALKING THROUGH WHAT IS ON SCREEN
Rather than adding boxes one at a time as the narration names them, show the diagram, then guide the eye:
  {"focus": "check", "at": "validates"}   dims everything else; {"focus": null} brings it back
  {"pulse": "check", "at": "this"}   swells it and lets it settle
  {"flow": ["c1", "c2"], "at": "request", "over": "line"}   a packet runs along the connectors in order
A focused layout or Bundle keeps what it holds lit, and theirs. A flow may also pass through nodes and parts with no arrow drawn ("golgi.trans"), and carry a node's drawing instead of the dot (guide: motion).

PARTS DRAWN INSIDE A SHAPE
Cell draws a whole cell with its organelles (figures/cells). Placing parts by hand inside an outline (rooms in a floor plan, organelles in a cell of your own), declare the container on each part:
  {"add": {"id": "mito1", "use": "Mitochondrion", "props": {…}, "within": "membrane"}}
It moves nothing. The check warns when a part pokes out of the container's filled shape, and when two parts within it overlap. {"set": "mito1", "within": null} drops it.

SETTING THINGS BACK
A node's "opacity" fades it as one picture: a faded figure looks like the figure made fainter, its parts still covering one another, not a stack of see-through pieces. To set several nodes back together, as one layer, fade what holds them: a Row, Column, Grid or Group fades everything it arranges, and a node fades the nodes declared "within" it, all as one picture.
  {"set": "crowd", "opacity": 0.3, "at": "behind"}   a Row of figures steps back behind the one in front
  {"add": {"id": "glove", "use": "Icon", "props": {"name": "glove"}, "place": {"inside": "card"}, "within": "card"}}   fading "card" fades its icon with it
Nodes placed freely, with no shape around them, such as a figure and its Callouts, go in a Bundle: it draws nothing, and holds them as one layer, each keeping its own place and id. Fade it or focus on it, and all it holds fades or lights as one picture; remove it, or carry it into the next scene, and all it holds goes too. "into" adds to it, and removing one of its nodes takes that one out.
  {"add": {"id": "labeled", "use": "Bundle", "props": {"items": ["figure", "labels"]}}}
  {"set": "labeled", "opacity": 0.25, "at": "back"}   the figure and its labels step back together, the leaders still covering the figure
A Bundle takes no place: move what it holds. Its box is theirs, so a caption can sit below it, {"beside": "labeled", "side": "below"}.
What a focus leaves unlit dims the same way: a node as one picture, and a layout or a Bundle with nothing in focus as one picture with all it holds.

ORGANIC SHAPES AND SCATTERED PARTS
Blob draws a smooth, closed, wobbly outline: a cell, a nucleus, a pond. Scatter strews dots through another node's shape, clear of the nodes it avoids, spread evenly but not in rows: ribosomes in the cytoplasm.
  {"add": [{"id": "cell", "use": "Blob", "props": {"rx": 5, "ry": 3.2, "seed": 4, "fill": "#1d2e33", "color": "teal"}},
           {"id": "ribosomes", "use": "Scatter", "props": {"inside": "cell", "avoid": ["nucleus", "mito1"], "n": 30, "r": 0.05}}]}
Scatter draws where the shapes are: give it no place. The same seed gives the same dots, and raising n keeps the dots already there; a warning says when fewer fit.
Texture that only sets the scene, such as specks in soil or stars in a sky, is background: mark it "backdrop": true, and the check lets labels lie over it and lets it run off the frame. It keeps its place in the draw order, so draw it before the text over it: add it first, or give it a lower "z". Leave meaningful dots, ribosomes or particles, unmarked.

PARTS OF A NODE
"node.name" names a part of a node wherever a node can be named: in a relation, a Connector's end, a Callouts label, focus and pulse, and as @node.name in expressions. The name is a part the component declares (a line of Code, a TeX term), an anchor (a point it names), or any keyed element of its drawing: the element keyed "nucleolus" in its render is "nucleus.nucleolus".
  {"beside": "nucleus.pore", "side": "right"}   {"focus": "nucleus.nucleolus"}   {"pulse": "nucleus.nucleolus"}
A focused part dims the rest of its own node too; a pulsed part swells about its own center. An anchor is a point with no drawing, so a focus or pulse on one rings it, its node lit. A name the node lacks is an error that lists what it has.
A name that is both an anchor and a keyed element means each where its kind is wanted: the anchor, a point, in a relation, @node.name and a Bubble's tail; the element, a drawing, for a Callouts label, a Connector's end, focus, pulse and a remove. A component of your own that names both alike is warned of; rename one.
A keyed element is a point and a box as drawn, under every group's scale, rotate and pivot: @kernel.plumule is its middle and @kernel.plumule.top its top, so nothing drawn inside a scaled group needs its anchors multiplied by hand.
To see every name a node has and where each is drawn, ask: scene_frame with "parts": "gear", of a beat or a draft by its id, lists each keyed element of the node, with the middle and size of what it draws (and its depth in 3D, smaller nearer), then its anchors. It is how to find what to name in a component, yours or a standard one.
In a numbered run of parts, r0, r1, …, a "*" in a label's "to" or a Connector's end picks one for you: "helix.r*" is the one that shows most once the step that names it has happened, the largest as drawn and, of those nearly as large, the nearest, so on a turning drawing it is the rung broadside and in front. The beat is stored with the one picked ("helix.r7"), so the label keeps to that part as the drawing turns on. "r*a" picks among r0a, r1a, ….

LABELING PARTS
Label the parts of a drawing with one Callouts node, not a Text and an Arrow per label. Each label sits outside the drawing, level with its part where it can, with a leader to it, and labels keep clear of each other.
  {"add": {"id": "labels", "use": "Callouts", "props": {"around": "cell", "labels": [
    {"to": "nucleus.nucleolus", "text": "nucleolus"}, {"to": "nucleus.pore", "text": "nuclear pore"}, {"to": "mito1", "text": "mitochondrion"}]}}}
"around" names the whole figure, so labels stand clear of all of it when the part's node sits inside a larger drawing; without it, each label clears only its own node. Labels clear what the figure draws, not its declared bounds, and keep off other nodes beside it, such as a slider.
How labels are laid out: each label's place is worked out once, from the drawing at rest, and only its leader's end follows its part from frame to frame. While a clock runs, at rest means every clock at its start, leaving out what the clocks move, and labels stand clear of the room the motion takes (the node's bounds, if it declares them), so a jittering or swinging drawing never shakes its labels. While an animate moves a param, each label is laid out where the param sets out and where it lands, and travels smoothly between the two; one that changes sides fades out and back in rather than crossing the drawing. A slider's every value is a state at rest. The check warns of a label that still moves while only a clock runs.
Each leader leaves its part where it runs clear of the rest of the drawing and of the other leaders. Where a label's leader would run through or along another part, cross another leader, or a label would run off the frame, Callouts try the other places themselves: every side, slid along it, inside the figure beside the part, and the nearest clear spot near it, and keep the layout that misleads least; a label moved to make way that no longer needs to goes back. A "side" you give is kept whenever its leader runs clear there; where it is not, a warning says why ("on the left its leader would run along \"knee.cutT\"") and what to do: name the part in "open" where crossing it is meant, or leave the side out. Parts too faint to see, under about 0.05 opacity, are no obstacle. The check warns only when no layout clears, naming what is crossed.
Where a figure has many parts, or parts deep inside it, give the Callouts "numbered": "auto": a label a badge names better than its best leader would gets a small numbered badge, on its part or beside a small one, and its words are listed by number in a legend beside the drawing, while the rest keep their leaders. It numbers none where a legend would clear only one label; give that label "numbered": true to badge it all the same. For an interior too dense to label at all, such as a heart's four valves or a board of chips, "numbered": true numbers every label, with no leaders to cross anything. A label's own "numbered", true or false, comes first. To bring labels in as the narration names them, give the step that adds the Callouts a word per label, in order: "at": ["ears", "eyes", "mouth", "tail"]; each label arrives on its word, already in its place. A set that adds labels takes a word per new label the same way; the labels on that side slide to make room. Change the list by key rather than sending it again: "add" puts labels in (one with the key of a label already there replaces it where it stands, to change its text), "drop" takes labels out by key, and an empty list leaves none:
  {"set": "labels", "props": {"labels": {"add": [{"to": "egg.shell", "text": "shell"}], "drop": ["albumen"]}}, "at": "shell"}
Each label is keyed by its "to" without the node: "to": "nucleus.nucleolus" is keyed "nucleolus", not "nucleus.nucleolus"; a label to a part of a version, "knee.ext.cDist", is keyed "ext.cDist", so the same part labeled in two versions keeps two keys; and a label to a whole node, "to": "mito1", is keyed "mito1" ("key" gives one of its own). So "drop" names "nucleolus". A focus on a part or a node lights its labels with it: {"focus": "nucleus.nucleolus"} is enough:
  {"set": "labels", "props": {"labels": {"drop": ["nucleolus"]}}}   ← takes out {"to": "nucleus.nucleolus", …}
To change one label, merge into it by its key, as props merge: {"labels": {"nucleolus": {"text": "dense nucleolus"}}}; null drops a field, or the whole label. Merges, "drop" and "add" go together in one set: {"labels": {"drop": ["albumen"], "yolk": {"show": 1}}}. So labels written at the start with "show": 0 come in one at a time, each fading in at the word that names it, and those on its side slide to make room, as for an "add":
  {"set": "labels", "props": {"labels": {"ra": {"show": 1}}}, "at": "atrium"}
Labels that follow a param: give a label "show", computed, and it appears only while that holds, laid out with the labels showing, so labels come and go as a slider moves without overlapping; a number from 0 to 1 fades it. A "to" that names nodes is written out, so the list is too; compute "show" and "text" inside it:
  {"to": "egg.shell", "text": "shell", "show": {"$": "s >= 3.3"}}
Notes take "show", "add", "drop" and a merge by key the same way, and so does any keyed list: a Sequence's messages by place, "m2".
One label for several parts: "to" lists them, with a "key", and a leader runs to each, meeting on the way to the label; parts in a row along its side, as a truss's diagonals lie along its chord, are met by a comb, a tooth square to each:
  {"to": ["wall.slitA", "wall.slitB"], "text": "two slits", "key": "slits"}
A label to a point with no part of its own, the middle of a loop: "to" is an anchor ("rope.bight") or a point [x, y] in scene units, with a "key", which may be computed, {"$": "@rope.center + [-0.8, 1.8]"}; the leader ends there. It stands off the smallest drawing around the point; a leader that must cross that drawing to get out, as from inside a loop of rope, names it in "open".
A leader to a thin part meets it at an angle, so it is not read as more of the part: "approach": 90 meets a rung, wire or rod square on, 45 slanting, measured from the way the part runs, and the label slides along its side so the leader runs straight in. A leader that would run along a straight line it points at comes in at 45 without being asked.
  {"to": "helix.r*", "text": "a rung", "approach": 60}
A leader may cross the shape that holds its part, the body a gill cover or a vein is drawn on, with that body's own tones and markings, when it leaves by the short way: Callouts puts its label where it does, and warns of a leader run the length of the body. It may cross a line drawn along that outline, open or closed: a membrane lining a shell, a crack along it. Leaders into a cutaway (guide: components) cross its window and what it is cut into without a warning. Where a leader must cross other parts by design, as one into a crowded cutaway crosses the parts beside its own, name them in "open", nodes or parts, and the leaders may cross them: {"use": "Callouts", "props": {"around": "owl", "open": ["owl.inside"], "labels": […]}}. A whole node opens every part of it: "open": "heart" lets the leaders cross any of the heart's chambers and vessels to reach its valves.

CROSS-SECTIONS IN LAYERS
Something built in concentric layers, an egg, the Earth, an onion, a cell wall, tree rings, is Layers: from the core outward, each layer as thick as it is now, so layers can form one by one as a param grows. A layer of no thickness is drawn clear but keeps its name, so a label may name it before it forms; "size" holds the box still meanwhile.
  {"add": {"id": "egg", "use": "Layers", "props": {"shape": "egg", "size": 1.2, "layers": [
    {"name": "yolk", "thickness": 0.56, "color": "gold"},
    {"name": "white", "thickness": {"$": "0.44 * white"}, "color": "gray-light", "opacity": 0.4},
    {"name": "shell", "thickness": {"$": "0.09 * shell"}, "color": {"$": "mix('#f2ead8', '#b06a35', tint)"}}]}}}
Each layer is a part, "egg.shell", and a Callouts leader to it ends on its band.

A CLOSE-UP OF A SMALL PART
To show something small at a size that can be read, a moving egg, a chip on a board, use a Magnifier rather than drawing a second copy: it shows what is drawn under a small ring, enlarged in a lens, live, so as the thing moves or changes, the lens does too.
  {"add": {"id": "zoom", "use": "Magnifier", "props": {"of": "egg", "at": [4.2, 1.3], "zoom": 7, "radius": 1.6}, "z": 3}}
"at" is the lens's middle in scene space (it may be computed); "nodes": ["egg"] shows only those nodes. It shows shapes and lines, not text. What it shows are its parts, so labels go on the lens: Callouts with "around": "zoom.rim" and labels to "zoom.yolk", given a higher "z" than the lens. Their leaders may cross the rest of what the lens shows, its background, with no warning. Two lines join the ring to the lens; set far from a moving subject, the lens would have them swing across the whole picture, so give it "lines": "stub" for short stubs pointing the way, or "none".

LABELED POINTS
Towns on a map, points on a chart: one Dots node draws the dots and picks each label's side (right, left, above, below or a corner) to keep it clear of the other labels and dots and of the lines and words of the figure named in "around", inside that figure, with no leaders.
  {"add": {"id": "towns", "use": "Dots", "props": {"around": ["map", "river"], "dots": [
    {"at": [-3.4, 0.85], "label": "Riverford"}, {"at": "map.ford", "label": "Millbrook"}, {"at": {"$": "@plot.peak"}, "label": "peak"}]}}}
A dot is at a point in scene space or a named one. "side" fixes a label's side; "at" with a word per dot brings them in one by one, as for Callouts. Each dot is keyed by its label, "towns.Riverford", for focus and pulse.

MAPS
Don't draw coastlines by hand: Map draws the world's coasts, lakes and rivers for a "view" [west, south, east, north], with your territories, routes and places in [lon, lat] on it. Name places with Dots, and recolor territories with one set of "colors":
  {"add": [{"id": "gaul", "use": "Map", "props": {"view": [-5, 42.3, 9.5, 51.3], "width": 10, "rivers": ["Loire", "Rhône"],
             "territories": {"aedui": {"points": [[3.2, 46.3], [4.3, 46], [5, 46.5], [4.9, 47.4], [4.1, 47.7]], "label": "Aedui"}},
             "places": {"alesia": [4.5, 47.54]}}},
           {"id": "towns", "use": "Dots", "props": {"around": "gaul", "dots": [{"at": "gaul.alesia", "label": "Alesia"}]}}]}
  {"set": "gaul", "props": {"colors": {"aedui": "gold"}}, "at": "Aedui"}   ← the fill and edge turn gold; "gaul.aedui" is a part for focus, pulse and Connectors
Each tribe that joins is one more name in "colors"; list them all each time, as a set replaces the prop, or change one by name: {"colors": {"add": {"aedui": "gold"}}}, and the same for "lines", "places" and "territories", with "drop": ["name"] to take one away. A "view" whose west is greater than its east, [110, -50, -70, 60], crosses 180° and centers the Pacific. A route is a line: "lines": {"march": {"points": [[4.8, 45.7], [3.3, 48.2]], "dash": [0.15, 0.1]}}; adding one with a set draws it on. Places are anchors, @gaul.alesia, for Arrows and Bubbles too.
A line's points may name places, "points": ["home", "far"], and "geodesic": true takes each leg the shortest way over the globe, a great circle, which a flat map draws bowed toward the nearer pole. Each line is a path, "gaul.march", that a node rides with "along", the same relation that rides any node's keyed path (guide: motion). To grow a route as the narration moves, give the line "drawn", the share of it that shows from its start, read from the same param the traveler rides by, so the line draws on behind the traveler and stops where it stops, across beats:
  {"params": {"s": {"value": 0, "min": 0, "max": 1}}}
  {"set": "gaul", "props": {"lines": {"march": {"points": [[4.8, 45.7], "alesia"], "geodesic": true, "drawn": {"$": "s"}}}}}
  {"add": {"id": "traveler", "use": "Dot", "props": {"r": 0.14, "color": "red", "ring": true}, "place": {"along": "gaul.march", "param": "s"}}}
  {"animate": "s", "to": 0.5, "at": "halfway", "over": "line"}   ← the line draws to halfway, the ring riding its tip
A node riding a line follows the line's whole course while only part of it shows. A Dot set from one place's "at" to another's, {"$": "@gaul.alesia"}, tweens straight across the screen; to travel the great circle, ride a geodesic line, or set its place with "via": ["gaul.march"].
A globe is "projection": "globe", the sphere seen from afar, "center": [lon, lat] facing you, filling "width"; a param in the center turns it, "center": [{"$": "lon"}, 20]. What passes behind is hidden, and a place or territory there is anchored on the globe's edge, the way it lies: an Arrow or Callout to it stops at the outline, and a Dot placed at it ({"origin": "world.lima"}), or a dot of Dots, fades out as it goes over the edge and back in as it comes round. A territory turns on the sphere about a pole, as a plate moves, by degrees counterclockwise seen from above the pole:
  {"set": "world", "props": {"territories": {"add": {"india": {"points": [[68, 24], [77, 8], [88, 22], [77, 31]], "rotate": {"pole": [30, 0], "angle": {"$": "a"}}}}}}}
  {"animate": "a", "to": 0, "at": "north", "over": "line"}   ← from a = -50, India swings north into Asia, its label and Callouts with it
Every projection draws it: a flat map draws a territory turned across 180° on both sides, and one that comes round a pole closed along the map's top or bottom. The world beneath stays drawn while plates and lines move over it.
To mark where things are now, a Dot takes "ring": true, a hollow ring, and "ripple" to send rings out from it: {"$": "t"} with a clock param t pulses it once a second, {"$": "t / 2"} every two. Dots takes "ring" too, on the node or on one dot. A marker added after a Dots node draws over its labels: give the Dots a higher "z" to keep its names on top.

TEXT OVER LINES
Where words must sit over lines, as a map's names sit over its rivers and borders, give the text a "halo": a ring of the background's color around each letter, drawn beneath the text, that paints out the lines under it. Text, Dot labels, Callouts and Dots take it ({"halo": true}, or a color to match what the text sits on; Dots have it on by default).
  {"add": {"id": "townName", "use": "Text", "props": {"text": "Riverford", "halo": true}, …}}
The check accepts haloed text over lines drawn before it, no wider than the halo. A line drawn after the text, or wider, still warns: add it earlier, or give it a lower "z".

A PAGE OF WRITING
To explain writing, a paper, a contract or a change under review, show a Page: real text wrapped to it, or stand-ins drawn as lines of words, which show an argument's shape at any length. Its sentences, topic sentences, lines and paragraphs are parts.
  {"add": {"id": "page", "use": "Page", "props": {"title": "Street trees and heat", "paragraphs": ["Cities are getting hotter. No one knows how much one tree cools its street. …"],
    "emphasis": [{"text": "1.5 °C", "name": "number"}]}}}
A paragraph is text, a number of stand-in lines (4), or stand-in sentences of so many words ({"sentences": [12, 20, 9]}). "page.s3" is the page's third sentence wherever its words fall, "page.t2" the second paragraph's topic sentence, "page.l7" a line, "page.p2" a paragraph; a focus on one lights its own words. "emphasis" marks a phrase ({"text": …}) or a part ({"part": "s3"}): highlight, underline, box, strike or squiggle, each a part by its "name". "skim": 1 fades all but the topic sentences; animate a param in it.

NOTES BESIDE A FIGURE
For sentences rather than names, the job of each line of an abstract or the role of each row of a table, use Notes: one column in one margin, each note level with its part and joined to it by a straight leader, in the order of the parts, wrapping to the column's "width".
  {"add": {"id": "roles", "use": "Notes", "props": {"beside": "page", "side": "right", "notes": [
    {"to": "page.l1", "text": "Topic: what the paper is about"}, {"to": "page.l2", "text": "Gap: what earlier work leaves open"}]}},
   "at": ["topic", "gap"]}
Each note is keyed by its "to" without the node ("page.l2" is keyed "l2"), as a label is, for "drop": ["l2"], and a focus on "page.l2" lights its note too.

MEASUREMENTS
A depth, a spacing or a length is a Dimension, not a double Arrow: it ends in slashes and keeps its label upright beside the line at any angle, where an Arrow's label crosses an upright shaft. Its ends are points or named points, and it follows them; offset stands it off what it measures, with extension lines.
  {"add": {"id": "depth", "use": "Dimension", "props": {"from": "soil.top", "to": "seed.center", "label": "2 in", "offset": 0.8}}}
An angle is an Angle, Dimension's sibling: an arc at "vertex" between the sides out to "from" and "to", each a point or a named point, which it follows. "readout": true sets the angle the points make, in degrees, after any label, and keeps it true as they move; "right": true draws a square mark instead of an arc, and warns where the points do not make 90°. A small angle is never widened to show: its arc grows longer, up to the shorter side, and its label moves outside the angle beside the arc. "sides": true draws the sides, for bare points.
  {"add": {"id": "bend", "use": "Angle", "props": {"from": "sam.shoulderR", "vertex": "sam.elbowR", "to": "sam.handR", "readout": true}}}

DRAWINGS AROUND A POINT OF THEIR OWN
A component drawn around its own 0,0 (an ER curving around where the nucleus is) is placed by that point, not by its box's center:
  {"origin": "nucleus"}   its 0,0 at the nucleus's center; also {"origin": [x, y]}, {"origin": "nucleus.pore"}, and "offset": [dx, dy]
Write such components around 0,0 and place them this way, rather than giving them an "at" prop.

FOLLOWING A COMPUTED POINT
A relation's points and numbers may be expressions, so any node can follow a point that moves with a param: a Text label, a Box, a whole Group.
  {"add": {"id": "tag", "use": "Text", "props": {"text": "x"}, "place": {"origin": {"$": "@plot.origin + [x, x * x] * 0.5"}}}}
"origin", "center", "offset", "gap", "margin", "pad", "width", "height" and "scale" take one; the ids a relation names never do. A Text is drawn centered on its own 0,0, or starting from it with "align": "left", so "origin" puts its middle, or its start, on the point.

POINTING INTO A LAYOUT
@row[k] is the item at index k of a Row, Column, Grid or other layout, counting from 0, with all its points: a program counter pointing at memory cell pc, an arrow that follows it as pc changes.
  {"add": {"id": "pcArrow", "use": "Arrow", "props": {"from": {"$": "@mem[pc].bottom - [0, 1]"}, "to": {"$": "@mem[pc].bottom"}}}}
  {"animate": "pc", "to": 5, "at": "jumps"}   slides along the row, cell by cell
Between two whole numbers it reads between the two items. An index past the last item is an error that says how many there are.

THE BOX A NODE IS PLACED BY
Every relation, a size, a fit and a layout's room for its items go by a node's layout box: its component's bounds() when it declares them, else what it draws, parts at opacity 0 and the line its text stands on included. Lines go by what is drawn instead: Callouts stand clear of it, and Connectors meet it and route around it. {"width": 13} makes that box 13 wide, centered where it is placed. An item's size is in its layout's units, so a fit on the layout shrinks it with the rest, and the check says by how much. The readout's box is the layout box, then "(drawn …)" where what shows lies more than 0.2 off it: room held for a part not yet shown, or bounds wider than the drawing.

TILTING
"rotate": degrees on any node turns it about its center, its anchors and parts with it; a node placed by "origin" or "on" turns about that point, which stays where it is put. Layout uses the box around the turned drawing, but a width or height sizes the node itself, so it keeps its size as it turns. Changed with set, it swings round: {"set": "mito1", "rotate": 30, "over": "line"}.

EDGES
{"at": "right"} fixes only x when another relation sets y, as {"align": "top", "with": "title"} does; alone it centers along the edge. Likewise left, top and bottom; corners and "center" fix both. For the middle on one axis alone, "centerX" centers a node across the frame and fixes only x, and "centerY" fixes only y: [{"at": "centerX"}, {"beside": "title", "side": "below"}] is refused, since beside fixes both, but [{"at": "centerX"}, {"align": "top", "with": "panel"}] is centered across and level with the panel. An edge's "offset" nudges along the edge too: {"at": "top", "offset": [2, 0]} is at the top, 2 right of the middle.
"beside" owns both axes too, its side's and the other by its "align", so it takes no "at", "align" or "center" with it, only a size; to line it up with something else, name that in its "with".

BOXES
A Box with a "width" wraps a long label to it and grows taller to hold it: keep the words and give the width. "caption" adds a smaller second line under the label:
  {"use": "Box", "props": {"label": "scheduler", "caption": "kernel/sched/", "width": 3.4}}

ARCS ROUND A RING
Arc marks neighbors on a ring, following it from one part to another: a curved "bracket" beside them (the default), an "arrow" running round from one to the other, or a "sector", a tint over them. It goes clockwise from "from" to "to", or "way": "counterclockwise" or "shorter", outside the ring or "side": "inside", and follows the ring as it moves. It works on any node with parts round a ring: a PitchClock, a Dial, a Cycle.
  {"add": {"id": "primary", "use": "Arc", "props": {"from": "clock.F", "to": "clock.G", "label": "I–IV–V"}}}
  {"add": {"id": "sharper", "use": "Arc", "props": {"kind": "arrow", "from": "clock.C", "to": "clock.E", "label": "add a sharp"}}}

PITFALLS
- A Box sizes to its label; long labels make wide boxes. Give "width" to keep a row even, and it wraps the label. A "height" too short for the wrapped lines draws a warning: leave height out and the box fits them.
- Keep the bottom 1.1 of the frame clear: captions cover it.
- A later node draws over an earlier one: a title added before a large filled drawing is hidden wherever they meet, and so is a drawing, a dog, a person, under a box added after it. Add it after, or give it a higher "z". Groups, the other layouts and Bands are the exception: they always draw behind the nodes of their z.
- Where a node lies over or in another on purpose, a bill dropped into its hopper or a copy flown onto the one it merges with, the add or set that places it says so, {"set": "bill", "place": {"inside": "hopper"}, "overlap": "hopper"}, and the warnings between the two are off from that step until a later set places it anew.
- The check looks at every state the narration rests on, not only the end: a label added on one word and taken away on a later one must not land on something meanwhile.`,
  },
  stages: {
    when: "teaching in stages: a how-to's steps with the one under way, a rundown or agenda across the frame with its current item, a title card whose words change from part to part, a process with a reading on its scale (doneness, ripeness, growth), a history's dates one by one, a wait the narration lets run, the phase of a repeating cycle on a dial",
    components: ["Checklist", "Card", "Scale", "Timeline", "Timer", "Dial"],
    body: String.raw`ONE NUMBER SETS THE STATE
Each of these draws its state from one number, and a set of that number moves it on: the highlight slides to the next row, the marker rides along, the next date appears. Give the number when you add the node, so the first set has a value to move from, and set it over the line that tells it.

STEPS OF A HOW-TO
Checklist numbers the steps, highlights "current" and checks every step before it. Advance it with one set, not by recoloring texts:
  {"add": {"id": "steps", "use": "Checklist", "props": {"steps": ["Boil the water", "Warm the pot", "Add the leaves", "Pour, and wait"], "current": 1}}}
  {"set": "steps", "props": {"current": 2}, "at": "warm", "over": "line"}   ← the check draws on step 1 as the highlight moves to step 2
"current": 0 is before any step, one past the last when all are done. "list.s3" is the third step, for focus, pulse and a Connector; {"text", "name"} names one. "width" wraps long steps.

A RUNDOWN ACROSS THE FRAME
The same Checklist with "direction": "row" runs the parts of a story, an agenda or a process across one strip, the highlight sliding along it to the current one; done ones are checked and dimmed. Set "current" once a part, never recolor boxes:
  {"add": {"id": "parts", "use": "Checklist", "props": {"direction": "row", "steps": ["Setup", "First idea", "Second idea", "Payoff"], "current": 1}, "place": {"at": "top", "margin": 0.5}}}
  {"set": "parts", "props": {"current": 2}, "at": "first", "over": "line"}
A "width" shares the strip out in equal cells and wraps long steps, widening a cell whose longest word cannot wrap; without one each step takes its own width. A strip wider than the frame is warned of, with the width to give, or the size where even its words are too wide.

A CARD WHOSE WORDS CHANGE
Card sets a "kicker" (what kind of thing this is), a "headline" and a "deck" (a line saying more) on a panel with an accent edge: a title card, a lower third, a term and its gloss. Keep one Card and change its words with a set rather than adding another:
  {"add": {"id": "card", "use": "Card", "props": {"kicker": "PART ONE", "headline": "The setup", "deck": "What we start from", "width": 6, "height": 2.2}, "place": [{"at": "left", "margin": 0.6}, {"at": "bottom", "margin": 1.4}]}}
  {"set": "card", "props": {"kicker": "PART TWO", "headline": "The first idea", "deck": "And what it explains"}, "at": "two", "over": "line", "style": "roll"}
"style": "roll" rolls the changed words up into place, kicker, headline and deck one after another, each in its own line; "fade" crossfades them where they stand; with neither, a few changed letters slide and fade and a new headline crossfades. "height" holds the panel still while its words change; without it the card fits its text. "card.headline" is a part, for focus and pulse.

A READING ON A SCALE OF STAGES
Scale lays stages along one bar, each as long as the values it spans, with a marker at "value"; read a param in it and animate the param to move the marker. The stage it is in lights up.
  {"params": {"cook": {"value": 0, "min": 0, "max": 10}}}
  {"add": {"id": "doneness", "use": "Scale", "props": {"stages": [{"label": "runny", "to": 3}, {"label": "glossy", "to": 5.5}, {"label": "just set", "to": 7}, {"label": "dry", "to": 10}], "value": {"$": "cook"}, "label": "your eggs"}}}
  {"animate": "cook", "to": 6.4, "at": "set", "over": "line"}
A tracker that lights each stage once reached (seed, root, shoot, leaf) is the same with "lit": "reached". A stage too narrow for its label, an hour among a day, has its label moved down a row on a leader, so give every stage its label. Give each stage a "color" for a ramp, such as yellow to red; "numbers": true writes the edge values, with "unit".

ERAS ON A CONTINUOUS VALUE
Geologic periods, dynasties and epochs are a Scale too. It runs the way its values do: "from": 541 with each "to" smaller puts 541 million years ago at the left and today at the right; years run up. A stage's own "from" leaves a gap before it. "row": 1 sets a stage on a bar over row 0, eras over periods, and the stage under the marker lights in every row. With rows, each label stands inside its band when it fits; row 0's others hang below on leaders, and a row above has no such room, so put the finer stages in row 0. "readout": true writes the marker's value with "unit" over its pointer, "year" as 1046 BCE. Drive "value" with a param and everything follows it:
  {"params": {"t": {"value": 541, "min": 0, "max": 541}}}
  {"add": {"id": "geo", "use": "Scale", "props": {"from": 541, "stages": [{"label": "Cambrian", "to": 485}, {"label": "Ordovician", "to": 444}, …, {"label": "Quaternary", "to": 0}, {"label": "Paleozoic", "to": 252, "row": 1}, {"label": "Mesozoic", "to": 66, "row": 1}, {"label": "Cenozoic", "to": 0, "row": 1}], "value": {"$": "t"}, "readout": true, "unit": " Ma", "width": 14}}}
  {"animate": "t", "to": 0, "at": "Cambrian", "over": "line", "ease": "linear"}
"geo.s3", or a stage's "name", is a part for focus, pulse and Callouts; "geo.marker" is the marker.
Dated events go on a Timeline beneath it, as wide as the Scale, with the Scale's two ends as its "range", lined up by the Scale's start, so each date stands under its era:
  {"add": {"id": "events", "use": "Timeline", "props": {"events": [{"date": -221, "label": "China unified"}, …], "range": [-1600, 1912], "width": 14}, "place": {"beside": "dyn", "side": "below", "align": "start", "with": "dyn.start"}}}

A HISTORY, ONE DATE AT A TIME
Timeline puts dated events on an axis to scale, labels alternating above and below. With "current", the events up to it show, earlier ones dimmed, and one set a beat advances it:
  {"add": {"id": "history", "use": "Timeline", "props": {"events": [{"date": -1500, "label": "water clocks"}, {"date": 1283, "label": "tower clocks"}, {"date": 1656, "label": "pendulum clocks"}, {"date": 1927, "label": "quartz"}], "breaks": [[-1350, 1150]], "current": 1}}}
  {"set": "history", "props": {"current": 2}, "at": "towers", "over": "line"}
"date" is a number, negative before the common era; "when": "c. 1500 BCE" writes it as you like. A long empty stretch crowds the rest of the axis: cut it out with "breaks", drawn as a break mark, or give "spacing": "even". "upcoming": "show" shows the events still to come.

A CYCLE THAT REPEATS
Dial puts a cycle's stages round a ring, the first at the top, with a hand that lights the stage it is in. "value" counts turns, 0 to 1 once round and on past it, so drive it with the same param as the machine, and the dial keeps time with it:
  {"add": {"id": "strokes", "use": "Dial", "props": {"stages": ["intake", "compression", "power", "exhaust"], "value": {"$": "s"}}}}
  {"animate": "s", "to": 1, "at": "intake", "over": "line", "ease": "linear"}
"span" sizes stages unevenly, as the cell cycle's: {"label": "G1", "span": 11}, {"label": "S", "span": 8}. Each stage is a part by its label, "strokes.power", and @strokes.tip is the hand's tip. Not a Cycle: that lays out nodes round a ring, with nothing pointing.
"value" 0 puts the hand where the first stage begins, and 0.25 a quarter turn on, whatever the stages' spans: with spans of 11, 8, 4 and 1, the second stage begins at 11/24. "start" is where the first stage begins, in degrees counterclockwise from the right: 90, the top, by default, 0 the right. "clockwise": false turns the other way.

A WAIT
Timer is a clock face whose hand sweeps once round as "progress" runs from 0 to 1. Set it over the line that waits, linear, so the sweep spans the line:
  {"set": "timer", "props": {"progress": 1}, "at": "sit", "over": "line", "ease": "linear"}

PITFALLS
- Don't redraw these from Columns of Text and colored Boxes: the states would not move between steps.
- To add a step or an event, set the whole list with one more, and the list lays itself out again. For a history told a date a beat, list every event from the start and move "current" instead: nothing shifts, and the axis keeps its scale.`,
  },
  code: {
    when: "showing source code and walking through it line by line: highlighting, emphasis on lines and tokens, pointing at code, lifetimes, live ranges, scopes and loans as bars beside it",
    components: ["Code", "Spans"],
    body: String.raw`SHOWING CODE
Paste the excerpt into "source" (indentation shared by every line is removed) and number it from its real line with "start". A long function: "show": [a, b] displays lines a to b; set it to scroll. "lang" is ts, js, py, json, sh, c, cpp, rust, go, lean or text.
  {"add": {"id": "code", "use": "Code", "props": {"source": "…", "lang": "ts", "start": 120, "show": [120, 140]}, "place": {"at": "left", "margin": 0.6}}}

WALKING THROUGH IT
Change "emphasis" with set at the word that names each part; marks move from line to line as the narration goes.
  {"set": "code", "props": {"emphasis": [{"lines": [124, 126], "style": "band"}]}, "at": "validates"}
Targets: {"lines": 12} or [12, 18]; {"token": "submit"}, "submit#2" for its second use; {"range": "l14:8-21"} (columns from 1).
Styles carry meaning:
  band, box, marker, underline: point at code (this part, here)
  focus: dims everything else
  squiggle: the code is wrong (red an error, "color": "yellow" a warning); never on correct code
  strike: removed or obsolete

STEPPING THROUGH IT
For a debugger or interpreter walkthrough, keep the current line in a param and give it to "cursor": a yellow arrow in the gutter at that line. Animate the param and the arrow glides from line to line; everything else that reads the param follows.
  {"params": {"pc": {"value": 3}}}
  {"add": {"id": "mir", "use": "Code", "props": {"source": "…", "cursor": {"$": "pc"}}}}
  {"animate": "pc", "to": 4, "at": "next"}
An expression reads a line by a number it computes: @mir.line(pc) is @mir.l3 when pc is 3, so @mir.line(pc).y is its height and @mir.line(pc).right the panel's edge there; between two lines it reads between them. A note that follows the current line: "place": {"origin": {"$": "@mir.line(pc).right + [1.5, 0]"}}.

RANGES BESIDE CODE
Lifetimes, live ranges, scopes, loans in force and registers are bars in columns beside the panel, one Spans node for all of them, not Lines over @code.l6.y. A span covers its lines whole, "from" one "to" another; its ends may read a param, and the bar grows or shrinks as it moves:
  {"add": {"id": "loans", "use": "Spans", "props": {"code": "mir", "columns": [
    {"label": "_2", "from": 6, "to": 3}, {"label": "L0", "from": 2, "to": {"$": "print ? 6 : 3"}}]}},
   "at": ["live", "loan"], "style": "draw"}
A bar is drawn from "from" toward "to", so "draw" grows a liveness range back from its last use. Each column's header is its label, and the column is a part named by it ("loans.L0") for focus, pulse and Connectors; a register holding several ranges is one column with "spans": [{"from": 2, "to": 4}, {"from": 6, "to": 9}].

LINKING TO THE FILE
"file" names the file over the panel, and "repo" the repository: clicking the panel in the viewer, or the exported page, opens the file at the lines shown. A GitHub repository's address is enough; for another host give the base of its file URLs, branch included.
  {"add": {"id": "code", "use": "Code", "props": {"source": "…", "start": 113, "file": "packages/scene/src/schedule.ts", "repo": "https://github.com/vizmode/vizmode"}}}

SAYING CODE
Write code in the narration as code, never as its spoken form: the caption shows what you write, and the voice reads common code aloud.
  {"say": "Start it with --model opus, or switch later with /model."}   ← heard "dash dash model opus", "slash model"
Read aloud: long flags (--model), commands (/fast), paths (src/tools.ts, ~/.claude), file names with a known extension (package.json), names joined by underscores (ANTHROPIC_API_KEY as "anthropic API key", scene_beat), a comparison standing alone (>=), and anything in backticks, whose ticks go unsaid; a short flag only in backticks (\`-p\`), since -x is minus x in a formula. camelCase, dotted names (Session.submit), versions, numbers and web addresses go to the voice as written. To say one otherwise, give "story": {"pronounce": {"-p": "dash p", "--model": "the model flag"}}; a draft shows each line as it will be said. Anchor on the code as written: "at": "--model" is the word --model leads, not a bare "model" said before it.

POINTING FROM CODE
A line or identifier is a part: {"use": "Connector", "props": {"from": "code.l124", "to": "stageBox"}} leaves through the panel's side. For Arrows, @code.l124right is the panel's edge at that line and @code.foldBeat an identifier's first use.

PITFALLS
- Keep text at 0.2 or more on screen, the check's floor: scroll with "show" rather than shrinking a long excerpt with "height" or "scale".`,
  },
  math: {
    when: "formulas, equations, derivations, functions and their graphs: TeX with keyed terms, plots with points and lines on them, curves in a parameter, data you computed, published figures read at any x (interp), unit readouts, step functions, shaded regions, log axes, ticks labeled in words, axes at the bottom, asymptotes off the range, bars on a log axis (a duration ladder), zeta and the primes, bars against a floor for an inequality, fields and heat maps colored cell by cell with a colorbar",
    components: [
      "Math",
      "Brace",
      "Plot",
      "Dot",
      "Line",
      "Bar",
      "Raster",
      "Colorbar",
    ],
    body: String.raw`FORMULAS
Math typesets TeX. \cssId{key}{…} keys a term: it can be colored ("colors": {"key": "yellow"}), morphed when the formula changes, and pointed at (@eq.key, @eq.key.top) or placed against ({"beside": "eq.key", "side": "below"}).
The keys of "colors" are those \cssId keys, never symbols: {"c": "red"} colors \cssId{c}{…}, not every c, and a key no term has colors nothing. A term keyed inside another takes its own color over the outer one's.
TeX inside JSON doubles every backslash: "\\frac{a}{b}", "\\cssId{lr}{\\eta}".
TeX reads ' as a prime, raised over what follows: "&'_{a}" sets a Rust lifetime as & with a prime over a subscript. For an apostrophe as written, use \text{'} ("\\&\\text{'}a"; \mathrm{'} is still a prime), or show code notation as Text with "font": "mono", or in a Code node.
Change a formula with set and keyed terms move into their new places; keep keys stable across the steps of a derivation.
A formula that shows a param's value builds its TeX in an expression, backslashes doubled as anywhere in JSON, and is set again as the param moves: {"tex": {"$": "'\\frac{f_2}{f_1} = ' + fixed(ratio, 3)"}}.

BRACES UNDER TERMS
A Brace spans a keyed term with a curly brace and sets its label beyond the tip, as a lecture marks a term on the board:
  {"add": {"id": "wBrace", "use": "Brace", "props": {"to": "eq.ws", "label": "weights ≥ 0"}}, "at": "weights"}
"side" is "below" (default), "above", "left" or "right"; a label in dollars is TeX ("$w_i \\ge 0$"). It reads the term where it stands, so when the formula changes it moves and stretches with the term; a set that drops the term is an error until the brace goes too.

GRAPHS
Plot draws axes and functions of x that read params: {"f": "lr * x^2"}. Mark points and lines in the plot's own coordinates, so they sit exactly on the curves:
  "points": {"a": {"x": {"$": "a"}, "y": {"$": "a^2"}, "label"?: "a"}}   each a named anchor, @plot.a; one outside the x or y range is not drawn
  "lines": [{"from": [1, 1], "to": [2, 4], "extend": true}]   clipped to the plot; extend draws the whole secant or tangent
Animate a param the plot reads, and everything drawn from it moves with it.

DRAWING A CURVE OVER TIME
"to" draws the functions only up to an x, and "from" only from one. Read a param in it and animate the param: the curve draws itself left to right, with nothing ahead of its end.
  {"params": {"t": {"value": 0, "min": 0, "max": 3}}}
  {"add": {"id": "chirp", "use": "Plot", "props": {"f": "sin(20 * x^2)", "x": [0, 3], "y": [-1.2, 1.2], "to": {"$": "t"},
           "points": {"pen": {"x": {"$": "t"}, "y": {"$": "sin(20 * t^2)"}}}}}}
  {"animate": "t", "to": 3, "over": "line", "ease": "linear"}
Not "x <= t ? f : 0": that draws a flat line ahead of the curve.

CURVES ONE BY ONE
An entry of "f" may be an object, to give one curve its own color, reveal, dashes and a label at its visible end, placed clear of the axes and the other labels:
  "f": [{"f": "8 * x * exp(-x)", "color": "green", "to": {"$": "home"}, "label": "stays home"},
        {"f": "8 * pow(0.86, days) * x * exp(-x / 2)", "color": "orange", "to": {"$": "goes"}, "label": "goes in"},
        {"f": "8 * x * exp(-x / 2)", "color": "gray", "dash": [0.12, 0.1], "label": "day one"}]
Each "to" or "from" may read its own param: animate them one after another to draw the curves in turn. A curve's own bounds win over the plot's. A label rides the end of its curve as it draws.
How curve labels are placed: a curve that ends at the right edge is labeled beside the axes, level with its end, in room the plot holds from the start as wide as its widest label, so its box never changes and nothing beside it moves. Labels there stack in the order of the curves' ends, with a short leader where they must spread apart. A curve that ends inside the axes is labeled at its end, inside, clear of every curve's stroke. If the stack beside the axes cannot fit, its labels go inside. They are laid out at rest and follow their ends while a param animates; a label whose place in the order changes fades out and back in. "labelSide": "above" (or "right", "left", "below") fixes a side, "labelAt": [x, y] a place in the plot's x and y. For many curves ending close together, "legend": true lists them in a key in the corner clearest of the curves (or name one: "legend": "bottom right").

CURVES IN t, DATA AND STEPS
An entry of "f" may be a curve in t, whose "from" and "to" are values of t, or a series of points you computed, drawn straight between them and revealed by x:
  {"xy": "zeta([0.5, t])", "t": [0, 40], "to": {"$": "T"}}   or "x": "cos(t)", "y": "sin(t)"
  {"data": [[2, 0.69], [3, 1.79], [4, 1.79]], "dots"?: true, "steps"?: true}
"steps": true draws a count as stairs with exact jumps: {"f": "primepi(x)", "steps": true}. Expressions have zeta(s) (s a number, or a complex [re, im], giving [re, im]), primepi, psi (Chebyshev's), mangoldt, isprime and li. Past what they compute, pass data.
"xLog" or "yLog": true makes an axis logarithmic, for a range above 0.

READING PUBLISHED FIGURES AT ANY x
Give the figures once, as a derived param, draw them as a named series, and read them anywhere with interp rather than fitting a formula by hand:
  "params": {"d": {"value": 0.1, "min": 0.1, "max": 365}, "cooling": {"$": "[[0.1, 59], [7, 0], [365, -100]]"}, "T": {"$": "interp(cooling, d, {xLog: true})"}}
  "f": [{"name": "cooling", "data": {"$": "cooling"}}], "points": {"now": {"x": {"$": "d"}, "on": "cooling"}}
A point "on" a named curve sits on it at its x, a formula's value or the series as drawn. interp(points, x) reads straight between points and holds the end values past them; interp(x, xs, ys), numpy's order, takes the xs and ys as two lists. On a log axis add {xLog: true} (or yLog), so the readout says what the line under the point says. For the readout, dual(T, 'F', 'C', 0) writes "-100 °F (-73 °C)", and convert(v, 'mi', 'km') converts length, mass, time, speed, energy, power, pressure, volume and area.

NUMBERS AS PEOPLE READ THEM
format(x, options) writes a number as Intl.NumberFormat writes it in American English, the same in every viewer and on the server:
  format(b, {style: 'currency', digits: 0})   "$43,219"
  format(r, {style: 'percent', digits: 1})    "5.0%" for 0.05
  format(n, {compact: true})                  "43K", "1.2M"; with style 'currency', "$43K"
  format(n)                                   "43,219.5": grouped by thousands, up to 3 digits after the point
"style" is 'number', 'currency' or 'percent'; "digits" fixes the digits after the point (money has 2 unless given); "currency" is a code such as 'EUR' or 'JPY' ('USD' unless given). Use it, not fixed(), for money, rates and counts a reader reads; fixed(x, 2) stays for a measurement. A Slider's "format" and a Plot's "xFormat" and "yFormat" take the same options.

AXES, TICKS AND ASYMPTOTES
"xAxisAt": "bottom" keeps the x axis under data that runs below zero, rather than through it ("top", or a y; "yAxisAt": "left", "right" or an x).
"xTicks": [1, {"value": 7, "label": "1 week"}, {"value": 365, "label": "1 year"}] puts ticks at chosen values, labeled in words, in place of the step or the powers of ten.
"yFormat": {"style": "currency", "compact": true} writes the y ticks' numbers "$20K", "$40K", and "xFormat": {"style": "percent"} the x ticks' "5%", with the digits the step shows; a chosen tick's own label still wins. The options are format()'s.
"asymptotes": [{"y": -400, "label": "−400 °F floor", "name": "floor"}] draws a dashed level a curve approaches; one off the range sits past the plot's edge, across a break in the axis, so a floor far below the curve still shows.

BARS ON A PLOT'S AXES
"bars": [{"y": 4, "to": 90, "label": "weeks to months", "name": "most"}] runs a bar across from the y axis to "to" ({"x": 2, "to": 5} rises from the x axis), from the low end of a log axis, where 0 has no place. With "yTicks" naming the rows and a log x of time, it is a duration ladder from weeks to billions of years. Each bar, asymptote and point is a part by its name: {"focus": "ladder.most"}.

SHADING
"regions" shade by name, in the plot's x and y; limits given together all hold:
  "regions": {"critical": {"x": [0, 1], "color": "teal", "label": "critical strip"}, "area": {"between": ["x^2", 0], "x": [0, {"$": "b"}]}}
"y": [a, b] is a band; "above" and "below" take a number, a formula or a series. Animate a param a limit reads and the region grows with it.

AXIS LABELS
"xLabel" and "yLabel" are plain text: "xLabel": "that morning". For math, wrap TeX in dollars: "yLabel": "$\\theta$".
Curves are clipped to the y range: one that leaves it stops at the edge and comes back where it returns, so choose "y" to fit what matters.

QUANTITIES AGAINST A FLOOR
Bar draws bars on a scale from "min" to "max", for an inequality: a side that cannot drop below a floor. A bar's "value", or each piece of its "stack", may read a param, and "threshold" draws the floor as a dashed line:
  {"add": {"id": "bars", "use": "Bar", "props": {"bars": [{"label": "a² + b²", "stack": [{"value": {"$": "a^2"}, "label": "a²"}, {"value": 4, "label": "b²"}]}, {"label": "2ab", "value": {"$": "4 * a"}}], "max": 16, "threshold": {"value": {"$": "4 * a"}, "label": "2ab"}}}}
Give "max" room for every value the param takes: the scale holds still, and a bar past it is cut off. "bars.b1" is a bar and "bars.b1_2" its second piece; @bars.b1Top is its top.

FIELDS AND HEAT MAPS
A Raster colors every cell by a value: a formula in x and y, or "values", rows of numbers from the top, such as a matrix or an image. Animate a param the formula reads and the field moves; a Colorbar with the same colormap and range says what the colors mean:
  {"add": [{"id": "heat", "use": "Raster", "props": {"f": "exp(-(x^2 + y^2) / (0.2 + t)) * 0.2 / (0.2 + t)", "x": [-3, 3], "y": [-2, 2], "grid": [90, 60], "width": 6, "colormap": "magma", "range": [0, 1], "points": {"probe": {"x": 1, "y": 0}}}},
           {"id": "key", "use": "Colorbar", "props": {"colormap": "magma", "range": [0, 1], "label": "temperature"}, "place": {"beside": "heat"}}]}
  {"animate": "t", "to": 2, "over": "line", "ease": "linear"}
Colormaps: "viridis" and "magma" for amounts, low to high; "diverging" for signed values, a wave's troughs and crests: blue below zero, orange above, clear at zero and more opaque the larger the value, so where the field is nothing the page shows, in either theme. Whatever lies beneath shows there too: to give the field a ground of its own, place a panel (a filled Box) behind it. Or your own: "colors": [[-1, "#3b6fd1"], [0, "transparent"], [1, "#ffb347"]] puts each color at its value, a clear one fading with its neighbor's hue, and a Colorbar given the same colors follows them. Give "range": without it the colors rescale to each moment's values, so a field that cools never looks cooler. @heat.probe is a point given in the data's x and y, to mark or point at; a Colorbar "marker" reading a param shows a value on the bar.
RESOLUTION AND COST
A field is sampled again each frame a param f reads moves, every frame for a clock. Smooth, a field needs about 6 cells across its finest ripple or fringe; with fewer, the ripples beat into false patterns. So a field under a clock should show few ripples, or be small; a still one, or one moved only by a slider, such as a wave's intensity, is drawn only when it changes, and may have up to 200 cells a side. The check warns of a field that costs too much.`,
  },
  interaction: {
    when: "letting the user change things: sliders and their named stops, a scale between two named opposites with a neutral middle (a rating from disagree to agree, where someone stands between two extremes), switches, dragging a point along a curve, clicking a thing to top up a param that drains, a button that sets off a moment, a measure the story runs on that the user drags to move through it across scenes, reacting to what they did; the same thing side by side under different params, a counterfactual or a before and after",
    components: ["Slider", "Toggle", "Button"],
    body: String.raw`WHEN
Make something interactive only where moving it teaches: the user tries a learning rate and sees it diverge. Most of a scene should just play. And prefer the thing itself to a widget beside it: drag the point on the curve, orbit the 3D drawing; a Slider is for a quantity with nothing on screen to grab.

PARAMS
Declare params in the beat with a range: {"params": {"lr": {"value": 0.3, "min": 0, "max": 1.2, "label": "learning rate"}}}. Anything may read them through {"$": "…"}.
A param belongs to the scene that reads it. A beat that opens a scene drops every param nothing in the new scene reads: no node it carries, no step of that beat, no derived param those read. The readout's scene line names them, and its params line leaves them out. To use one again, declare it in a later beat, afresh, at the value you give. A node "carry" calls back from an earlier scene brings back the params it reads, at their values as that scene ended, even one removed since; the beat's own declaration starts one otherwise, and one the scene being left still reads stays as it is. A param that scrubs the story belongs to the story and is never dropped.
null removes a param as its beat ends, so the beat's steps may first take away what reads it: {"params": {"lr": null}, "script": [{"say": "…"}, {"remove": ["plot", "lrSlider"]}]}. Anything that still reads it at the end, a node carried into the scene or added by a step, is an error naming it.
Several params change in one step, each to its value: {"animate": {"lr": 0.1, "steps": 0, "fast": false}, "at": "reset", "ease": "snap"} sets them together on "reset", and without the snap they move together over the line.

DERIVED PARAMS
When several nodes read the same formula, write the model once as a derived param and read it by name:
  {"params": {"day": {"value": 3, "min": 0, "max": 14}, "temp": {"value": 60, "min": 40, "max": 90},
              "g": {"$": "max(0, day * (temp - 50))"}}}
  "props": {"r": {"$": "0.1 + g / 200"}}   "text": {"$": "'growth ' + fixed(g, 0)"}
It follows the params it reads: sliders on day and temp, or an animate of either, move everything that reads g. It reads params only, never @nodes, and may read other derived params. Nothing sets it, so no Slider, Toggle, drag, orbit or animate takes it: give those a param it reads. scene_get shows its value. It may be any value, such as a color: "shell": {"$": "mix('gray', 'gold', supply)"}.

SHOWING AND DIMMING BY A PARAM
A node's "opacity" takes an expression, from 0 (hidden) to 1; a comparison gives 1 or 0:
  {"add": {"id": "warn", "use": "Text", "props": {"text": "impossible"}, "opacity": {"$": "rem > 1.8"}}}
  "opacity": {"$": "depth >= 3 ? 1 : 0.2"}   dims a layer until the slider reaches it
Colors follow a param with a ternary, "color": {"$": "rem > 1.8 ? 'red' : 'blue'"}, or blend with mix(a, b, t): "color": {"$": "mix('gold', 'gray', 1 - supply)"} dulls as supply falls (t is clamped to 0..1).
A prop that is a whole list or object can be chosen too, such as marks on code that a Toggle switches: "emphasis": {"$": "print ? [{lines: 5, style: 'squiggle'}] : []"}. Not one that names nodes, a Callouts' labels or a Row's items: those are written out, and a label takes "show" instead (guide: diagrams).
A node's "rotate" takes one too, so it turns as a param moves it: "rotate": {"$": "s * 360"} spins an egg once for each section it travels.

SIDE BY SIDE: COUNTERFACTUALS
To compare one thing under two settings, low heat against high, a small learning rate against a large one, give the node "versions" rather than building two copies. It draws once per version, side by side and labeled, each reading the params its version sets; every other param, animated or dragged, moves all of them in step.
  {"add": {"id": "descent", "use": "Plot", "props": {"f": "x^2", "points": {"ball": {"x": {"$": "2 * pow(0.8, k)"}, …}}},
    "versions": [{"name": "small", "label": "η = 0.1", "params": {"lr": 0.1}}, {"name": "big", "label": "η = 0.95", "params": {"lr": 0.95}}]}}
A version that sets nothing follows the scene's param, so a Slider on it moves that side only, against a fixed one beside it. A value may be an expression, {"lr": {"$": "lr * 2"}}. Each version is a part, "descent.big", for focus, pulse and Connectors, and what it names inside, its keyed elements, anchors and parts, is named under it where it stands: "knee.ext.cDist", "knee.flex.distal". Each version's label keeps to the smallest text the check takes however small the node is drawn. {"set": "descent", "versions": null} draws it once again.

CONTROLS ARE NODES
A Slider (numbers) or Toggle (true/false) is placed and timed like any node: bring it in with the line that invites the user to try it ("Drag it, and watch the gap close"), beside what it changes, and give that line "rest": true, a short quiet after it, the scene live, so the user can reach the control before the story goes on; the player sets how long. Rest after a line that invites the user to try a control, and nowhere else. Follow it with a line or two about what it changes, which the user hears as they try it, and keep the control while what it drives is on screen; remove the two together. While the user holds a control, the story holds: nothing moves on until they let go, and then it goes on from there, so it never moves a param in their hand or takes the control away.
  {"say": "Try the rate: drag it, and watch the steps grow.", "rest": true}
  {"add": {"id": "lrSlider", "use": "Slider", "props": {"param": "lr"}, "place": {"beside": "plot", "side": "below"}}, "at": "try"}

A SWITCH THAT SWINGS
A Toggle on a number param throws it between its "min" and "max" (0 and 1 unless declared), gliding over "glide" seconds (0.5; 0 snaps), eased by "ease" (smooth, linear, in, out), so the lever or shutter that reads it swings rather than jumps:
  {"params": {"closed": {"value": 0, "min": 0, "max": 1, "label": "switch"}}}
  {"add": {"id": "sw", "use": "Toggle", "props": {"param": "closed", "glide": 0.6}}}
  the lever: "rotate": {"$": "-50 * (1 - closed)"}
Everything that reads it follows the glide, and a param that integrates a rate it is in speeds up and slows down with it: electrons that start round a loop when the switch closes and coast to a stop when it opens (guide: motion).

DRAGGING THE THING ITSELF
Prefer this to a Slider when the thing to move is on screen. "drag" on a node lets the user grab one of its anchors, or a keyed element of its drawing by its middle, as a knob keyed "marker" in your component; the anchor follows the pointer along whatever path the node's props trace as the param moves.
  a point on a curve: a Plot with "points": {"p": {"x": {"$": "a"}, "y": {"$": "a^2"}}} and "drag": {"param": "a", "anchor": "p"}
The viewer rings the point and says "Drag" the first time it shows. The point is a part as well as an anchor, so the line that invites the drag can show which: {"pulse": "plot.p", "at": "drag"}.

NAMED STOPS
"stops" marks landmarks on a Slider's track, named ones labeled under it; the thumb snaps to a stop dragged near it, and Page Up and Page Down step between them:
  {"use": "Slider", "props": {"param": "fold", "stops": [{"value": 0.4, "label": "square base"}, {"value": 1, "label": "bird base"}]}}
"snap": true lands it only on its stops: it moves freely under the finger, so whatever reads the param turns smoothly, and settles on the nearest stop when let go; the arrow keys go stop to stop. The number at its right end can go: "readout": "stop" shows the name of the stop it rests on, "none" nothing, and {"text": {"$": "names[key]"}} whatever you compute.

HOW THE VALUE READS, AND WHICH WAY IT RUNS
"format" writes the value as the story speaks of it, as format() does (guide: math): {"style": "percent"} shows a rate of 0.05 as "5.0%", {"style": "currency", "digits": 0} a balance as "$43,000", with the digits the step shows unless "digits" says. Or give the words for the value, as an expression of its param, a month's name rather than "0.25":
  {"use": "Slider", "props": {"param": "t", "format": {"$": "['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][floor(wrap(t) * 12)]"}}}
"reverse": true puts max at the left end and min at the right, so dragging right goes back in time beside a time bar that runs 200 Ma to now.

BETWEEN TWO POLES
"poles" turns a Slider into a scale between two opposites: the low end's name under its left end, the high end's under its right, each lit as the thumb leans its way. A tick marks the neutral middle and the stretch from it to the thumb is colored, so the user sees how far, and which way, they lean; no number shows unless "readout" asks for one. Declare the param's range with the neutral value in the middle:
  {"params": {"view": {"value": 0, "min": -1, "max": 1, "label": "I would move for the right job"}}}
  {"add": {"id": "q1", "use": "Slider", "props": {"param": "view", "poles": ["disagree", "agree"], "width": 6}}}
A rating of five points is the same with "stops" and "snap": a range of 1 to 5, "stops": [1, 2, 3, 4, 5], "snap": true. "mid" moves the neutral tick to another value, and false takes it away, for a scale with no middle. Several scales in a Column make a profile; the param reads where each one stands, and scene_get reports what the user set. Long names wrap to two lines under their half of the track; past that, widen it. To show where someone stands without letting the user move it, animate the param and leave the slider be: the thumb follows.

A PARAM THE STORY RUNS ON
When the story moves through a measure of its own, such as the hours since something happened, the years of a history or the stages of a process, declare it "scrub": true and let the script carry it forward through the turns and scenes:
  {"params": {"since": {"value": 0, "min": 0, "max": 24, "label": "hours", "scrub": true}}}
  {"animate": "since", "to": 6, "over": "line", "ease": "linear"}
It only ever rises, so each value names one moment. A Slider, drag or click on it moves the story to the moment it first holds the value asked for, in whichever scene, rather than setting it: the user drags to 12 and sees what the story shows at 12. Its control reaches only as far as it stays on screen, so carry it into each scene it should span. Prefer a drawing of the measure that the user grabs:
  {"add": {"id": "dial", "use": "Scale", "props": {"stages": [{"label": "early", "to": 6}, {"label": "late", "to": 24}], "value": {"$": "since"}}, "drag": {"param": "since", "anchor": "marker"}}}
  and in each later beat that opens a scene: "scene": {"name": "after", "carry": ["dial"]}

CLICKING, AND PARAMS THAT DRAIN
"click" on any node lets the user click it to change a param: "add" an amount (the param needs min and max), "set" a value, or "toggle" a true/false param. Paired with a param that relaxes, it lets the user feel a treadmill instead of setting a value:
  {"params": {"admiration": {"value": 1, "min": 0, "max": 1, "relax": {"to": 0, "rate": 0.15}}}}
  {"add": {"id": "praise", "use": "Box", "props": {"label": "praise"}, "click": {"param": "admiration", "add": 0.3}}, "at": "click"}
A relaxing param moves toward "to" at "rate" units a second, from its declared value, from where an animate leaves it, or from where the user left it, and waits while playback is paused. A frame, a film or a video has no one clicking, so it drains there as the script leaves it; to show a top-up, animate it up at a word.

A BUTTON FOR A MOMENT
A Button sets off a moment rather than setting a value: its param is a clock the press restarts, so it reads the seconds since. Declared at 99, it reads as long ago until the first press. Write the moment over it, such as a swing through its first 0.4 s:
  {"params": {"swing": {"value": 99, "clock": true}}}
  {"add": {"id": "go", "use": "Button", "props": {"param": "swing", "label": "Swing!"}}}
  a prop of the bat: {"$": "swing < 0.4 ? sin(PI * swing / 0.4) : 0"}
Clicking the thing itself restarts a clock too: "click": {"param": "swing"}.

CLICKING TO HEAR IT
"click": {"play": true} on a Keyboard, PitchClock or Staff lets the user play it: each key, class or note sounds as it is pressed (guide: sound). On any other node, "click": {"play": {"notes": ["C4", "E4", "G4"]}} sounds those notes together, and with a "param" it changes the param too. A Slider's "play" sounds a chord each time the user lets it land.

WHAT THE USER DID
scene_get lists it at the start of your next turn ("set lr 0.3 → 1.1", "clicked praise 6 times, leaving admiration at 0.9"). Answer it: explain what they found.`,
  },
  "3d": {
    when: "anything three-dimensional: surfaces, point clouds, curves in space, solids, folded paper, rings and knots, fields; projecting it, ordering what is in front across nodes, strands that cross over and under and fade with depth, strands wound round an axis with rungs between, letting the user turn it",
    components: [
      "Surface",
      "Points",
      "Axes3D",
      "Mesh",
      "Sheet",
      "Strands",
      "Helix",
    ],
    body: String.raw`STANDARD 3D FIRST
Most 3D needs no component of your own. Use these before writing one: Surface for z = f(x, y), Points for anything made of points (rings, spirals, spheres, clouds, a path of steps), Axes3D to show which way is which, Mesh for solids and sheets, Strands for lines that cross over and under, Helix for strands wound round one axis, Molecule for atoms bonded in 3D (guide: diagrams/molecules). Write your own only for what they cannot draw, such as vector fields, or to compute a Mesh's faces (below).
  {"add": {"id": "surf", "use": "Surface", "props": {"f": "amp * sin(x) * cos(y)", "x": [-3, 3], "y": [-3, 3], "grid": 32, "colormap": "diverging", "scale": 0.8}}}
  {"add": {"id": "ring", "use": "Points", "props": {"n": 24, "x": "cos(2 * PI * i / n) * (1 + h)", "y": "sin(2 * PI * i / n) * (1 - h)", "z": "0"}}}
  {"add": {"id": "axes", "use": "Axes3D", "props": {"length": [3.5, 3.5, 1.5], "labels": ["x", "y", "\\theta"]}}}
Formulas are strings, in x and y for a Surface, in i and n for Points, and in the beat's params: animate a param a formula reads and the drawing moves with it. Colormaps: "diverging" for signed values (blue below zero, red above), "viridis" for a magnitude, "height" for one color.

ONE PICTURE FROM SEVERAL NODES
Surface, Points and Axes3D draw in one world, x right, y away, z up. Give them the same yaw, pitch, dist and scale and the same place, and they make one picture, such as a descent path on a loss surface, with its axes.
  on each: "props": {…, "yaw": {"$": "yaw"}, "pitch": {"$": "pitch"}, "scale": 0.8}, "place": {"center": [0, -0.3]}
The view turns about the world origin, which sits at each node's center: center what you draw on it (shift f by a constant) so it turns in place.
Give the nodes of one picture the same "space", and they are drawn by depth together: the dots behind a planet go behind it and the ones in front over it, whichever way the user turns it. Without one, a later node draws over an earlier one. What has no depth, such as Axes3D's labels, draws on top.
  {"add": [{"id": "planet", "use": "Mesh", "space": "sky", …}, {"id": "moons", "use": "Points", "space": "sky", …}]}
Across nodes, depth is each piece's own, so where two nodes touch or pass through each other, edges can show the wrong one by a hair: draw solids that interlock, such as linked rings, in one Mesh.

SOLIDS: Mesh
Faces are flat polygons, lit by a light that turns with the view, two-sided ("color" outside, "back" inside), and drawn in the right order from every side, layered sheets and faces through faces included. Give points and faces, each counter-clockwise seen from its front; a closed solid draws only the faces toward the viewer:
  {"add": {"id": "box", "use": "Mesh", "props": {"points": [[-1, -1, 0], [1, -1, 0], [1, 1, 0], [-1, 1, 0], [0, 0, 1.5]], "faces": [[3, 2, 1, 0], {"v": [0, 1, 4], "key": "front", "color": "red"}, [1, 2, 4], [2, 3, 4], [3, 0, 4]], "yaw": {"$": "yaw"}, "pitch": {"$": "pitch"}}, "orbit": {"yaw": "yaw", "pitch": "pitch"}}}
A curved surface by formulas in u and v, smooth-shaded; "surfaces": [{"key": "gold", "x", "y", "z", "u", "v", "grid", "color"}, …] puts several in one Mesh, as two linked rings must be:
  "props": {"x": "(2 + 0.5 * cos(v)) * cos(u)", "y": "(2 + 0.5 * cos(v)) * sin(u)", "z": "0.5 * sin(v)", "u": [0, 6.2832], "v": [0, 6.2832], "grid": [32, 10], "shading": "smooth"}
Close a surface's ranges exactly (6.2832 for a full turn), or its seam shows. A face keyed "front" is a part, "box.front", for focus, pulse and Callouts. "lines": [{"points": [[x, y, z], …], "color"}] are creases or edges drawn in front of the faces they lie on.
For something else that moves, a lid or a hinge, a component of yours computes the faces from a param and returns the Mesh, with yaw and pitch passed through; give it fixed bounds:
  render(p) { const faces = lid(p.open); return [use("Mesh", { faces, yaw: p.yaw, pitch: p.pitch }, { key: "box" })]; }
Faces lying flat on each other: lift each by a hair (0.01), and they cover each other as they should from either side. A few hundred faces turn smoothly; thousands do not.

FOLDING PAPER: Sheet
Folded paper is a Sheet, not faces of your own. Write the folds as a diagram gives them, each on the model as it lies after the ones before, and one param counting the steps plays them all, each fold easing in and out on its own:
  {"params": {"k": {"value": 0, "min": 0, "max": 4}}}
  {"add": {"id": "paper", "use": "Sheet", "props": {"size": 4, "step": {"$": "k"}, "diagram": true, "yaw": 20, "pitch": 15, "folds": [
    {"bring": ["c0", "c2"], "unfold": true},
    {"line": [[-2, 0], [2, 0]], "side": [0, 1]},
    {"turn": "over"},
    {"line": [[0, 0], [0, -2]], "side": [-1, -1], "layers": "flap"}]}}}
  {"animate": "k", "to": 2, "over": "line", "ease": "linear"}
Points are [x, y] where they lie now, x right and y up as the diagram faces you, or names: the corners c0, c1, … (a square's from its lower left, counter-clockwise), "center", and any you give in "points" on the flat paper, each found wherever the folds have taken it, and each an anchor (@paper.c2).
"side" is a point on the part that moves. "layers" says which paper there: "all" (the default), "flap" (the fewest front layers that come away without tearing), "back" (the same from behind), a count from the front, a list ([2], or [-1] counting from the back), or "stack" (every layer at side). "kind": "valley" folds toward you, "mountain" away, "reverse" is an inside reverse fold (the flap's front layers fold back, its back layers forward); "angle" folds partway (95 for a crane's wings).
Folds made together, a collapse or a petal fold, are one step {"folds": [...]}, each turning its own flap: a flap that rides on another, as a petal's sides ride on the petal, is listed before it, and "during": [0, 0.5] gives a fold part of its step. The paper bends between their start and end, and at the end of every step it must be whole: a fold that would tear it is refused, naming the fold. Fold more layers.
diagram draws the fold under way, or the next when the model rests between folds, as diagrams do: its line dashed for a valley and dash-dotted for a mountain, and an arrow from the flap to where it lands, riding on the flap as it moves. Resting on a step (k = 3) shows the next fold's instruction.

OVER AND UNDER: Strands
Strands draws lines that cross, cutting a gap in the one beneath at each crossing: threads, ropes, wires, knot diagrams. Heights, the third number of each point, say which is on top; with none, the later strand is. Given "yaw" or "pitch", the points are 3D and the nearer strand passes over, so the user can turn a knot and watch its crossings change.
  {"add": {"id": "knot", "use": "Strands", "props": {"strands": [{"key": "trefoil", "x": "sin(t) + 2 * sin(2 * t)", "y": "cos(t) - 2 * cos(2 * t)", "z": "-sin(3 * t)", "t": [0, 6.2832], "closed": true, "color": "gold"}], "width": 0.1}}}
  {"strands": [{"key": "upper", "points": [[-2, 0, 1], [0, 0.3, 0], [2, 0, 1]], "smooth": true}, …]}   ← a thread dipping under at its middle
Its crossings are anchors x0, x1, …, to point at. Each strand is a part by its "key", s0, s1, … where it has none; drawn from your own component, use("Strands", props, { key: "rope" }) gives parts "rope.upper" and so on, but no crossing anchors, which are a Strands node's own.
A height at a crossing is read straight between the strand's two points either side of it, after smoothing, by how far along it lies. To send a strand under at one crossing, give it a point at or near that crossing with the lower height, rather than heights at its ends alone. A crossing may fall on a point of one strand or of both. Strands that touch without crossing, one ending on another, turning back from it or running along it, are warned of, naming both and the point.
"progress" on a strand draws it from its start up to that share of its length, 0 to 1, or {"length": 2.5} in its own units; a crossing waits until the strand reaches it. Its tip is the anchor <key>_tip, and <key>_ahead lies a unit on the way it heads, for a hand or an arrow to follow (a Strands node's own, like the crossings). "colors": [{"from", "to", "color"}] colors stretches by share of its length, as a working end. A knot tied step by step, its rope drawn on line by line:
  {"params": {"tie": {"value": 0}}}
  {"add": [{"id": "knot", "use": "Strands", "props": {"strands": [{"key": "rope", "points": [[0, 4, 0], [0, 2.9, -1], …, [0, 2.9, 1], …], "smooth": true, "progress": {"$": "tie"}, "colors": [{"from": 0.7, "to": 1, "color": "yellow"}]}]}},
           {"id": "tip", "use": "Dot", "props": {"r": 0.08}, "place": {"origin": "knot.rope_tip"}}]}
  {"animate": "tie", "to": 0.7, "at": "loop", "ease": "linear"} … {"animate": "tie", "to": 1, "at": "hole", "ease": "linear"}
Depth shows in the crossings only, unless you ask for more: "fog": 0.5 fades each strand along its length as it goes back, the farthest part by half, so the near side reads in front at a glance and the fading follows the view as the user turns it. A strand keeps its width all along; fog is the depth cue.

WOUND ROUND AN AXIS: Helix
Helix draws two strands wound round one axis with rungs between them, a twisted ladder, a twisted pair, a two-strand rope, or one strand ("strands": 1) with its rungs running to the axis, a coil, a spring, a screw thread ("rungs": 0). Where one part passes in front of another, the one behind is cut, and the far side fades (fog, 0.5). It lies along x; "rotate": 90 on the node stands it up. Animate "spin" to turn it about its own axis; "orbit": {"yaw": "spin"} lets the user turn it so. A little yaw (15) looks along it, showing its turns as loops.
  {"params": {"spin": {"value": 0}, "open": {"value": 0, "min": 0, "max": 1}}}
  {"add": {"id": "helix", "use": "Helix", "props": {"turns": 2, "rungs": 20, "spin": {"$": "spin"}, "colors": [["orange", "teal"], ["teal", "orange"]],
           "unzip": {"from": 6, "to": 11, "open": {"$": "open"}}, "marks": [{"from": 8, "to": 10, "key": "site", "color": "red"}]}}}
  {"animate": "open", "to": 1, "at": "apart", "over": "line"}
Everything is placed by rung: rung 0 is the first, 7.5 lies between rungs 7 and 8. "unzip" parts the strands over a stretch, each rung splitting into its two halves; the parted stretch lies flat in the plane its strands face, turned toward you, so turning the helix turns it too. "cut": {"at": 8.5, "stagger": 2, "open": 0.8} cuts both strands, the second two rungs further on, leaving ends with half-rungs, and "open" moves the pieces apart. "marks" shade stretches; "colors" gives each rung a color, or a pair, one per half, repeating; "missing": [5, "7a"] draws a rung, or one half, absent, keeping its key.
Keys: the strands "a" and "b", each rung r0, r1, … with its halves r0a and r0b, and marks by key: "helix.r7" for focus, pulse and Callouts, and "helix.r*" for whichever rung faces you (guide: diagrams). Anchors u0, u1, … are each rung's middle, @helix.at(7.5) any point between them, and "cut" where it is cut.

TURNING IT
Let the user orbit the drawing itself, rather than adding sliders for the camera: params for the angles, props that read them, and "orbit" on the node (on one node of a picture, the largest).
  {"params": {"yaw": {"value": 30}, "pitch": {"value": 25, "min": 0, "max": 85}}}
  {"add": {"id": "surf", "use": "Surface", "props": {"f": "…", "yaw": {"$": "yaw"}, "pitch": {"$": "pitch"}}, "orbit": {"yaw": "yaw", "pitch": "pitch"}}}
Dragging across it turns yaw and pitch; "zoom": "<param>" adds the wheel and a pinch. Animate the same params to move the camera in the narration.
To let the user turn a node already on screen, or to stop them, set it: {"set": "surf", "orbit": {"yaw": "yaw", "pitch": "pitch"}, "at": "turn"}, and "orbit": null to take it away.

YOUR OWN 3D COMPONENT
For solids and sheets, return a Mesh (above) rather than ordering faces yourself. For anything else, write a component (guide: components) that projects its 3D points with camera3d, from "vizmode":
  const cam = camera3d({ yaw: p.yaw, pitch: p.pitch, dist: 20, scale: 1 });   // degrees; x right, y away, z up
  const [x, y, depth] = cam.project([wx, wy, wz]);   // cam.point(p) gives just [x, y]; cam.scaleAt(depth) the size of a world unit there
Give each element its depth (the average of its points' depths): siblings with depth draw farthest first, so near faces cover far ones.
  polyline(points2d, { key: "face3", depth, fill: "#123", color: "teal" })
For faces you fold yourself: clip(points, a, b) keeps a polygon's part left of the line from a to b, reflect(p, a, b) mirrors a point in that line, and rotateAbout(p, a, b, degrees) turns a 3D point about the axis through a and b.
Take yaw and pitch (and any zoom) as props, so params can drive them.

PITFALLS
- A Surface, Points or Axes3D box holds its drawing at every yaw, at the current pitch. Choose scale so the warnings about the frame's edges and the captions go; then the drawing fits wherever the user turns it.
- An axis label over a wireframe draws a warning: lengthen that axis so its label clears the surface.
- bounds() is fixed, but a turned drawing is not. The checks measure what is drawn, at the angles you animate through as well as where they land: a warning "while yaw animates to 65" means the drawing reaches an edge or the captions on the way. Make it smaller, move it up, or turn it less.
- Faces given to a Mesh in their own plane (two layers at exactly the same height) cover each other in the order given, later on top seen from the side the first faces; lift one a hair to say which is above.
- A Sheet faces you flat (yaw and pitch 0), as a diagram does, so a fold toward you is seen edge on: tilt it a little (yaw 20, pitch 15) while it folds, or let the user orbit it.
- Angles the user may orbit to are not checked: look at them with scene_frame's "params": {"yaw": 60, "pitch": 10}, or several at once with its "sweep": {"yaw": [0, 90, 180, 270]}.`,
  },
  motion: {
    when: "animation and pacing: animating params, through several values or there and back, clocks that keep things moving, speed that changes, moving a node somewhere new and what it travels along, a node riding another's path, parts that come and go, a value carried from one place to another, belts and pulleys, shake and flash, entrances and exits, the camera, opening a new scene and carrying nodes into it, drilling into a box to the diagram inside it and back out, and checking motion with scene_film",
    components: ["Belt", "Duct"],
    body: String.raw`ANIMATING
{"animate": "lr", "to": 1.1, "over": "line"} moves a param; everything that reads it moves with it. A set that changes props or placement morphs the node; keyed parts of it (TeX terms, Code tokens) move to their new places.
Through several values, each reached on its own word and eased on its own, in the order they are said:
  {"animate": "k", "to": [3, 4, 5], "at": ["turn", "edge", "other"]}
Each runs from its word to the next one's, the last to the end of the line. With one word, or none, the values share the span evenly.
A true/false param flips on its word: {"animate": "lit", "to": true, "at": "on", "ease": "snap"}.
Several params move in one step, each to its value, together: {"animate": {"s": 0, "lit": false, "k": 3}, "at": "reset", "ease": "snap"} sets them all at once on "reset", with no motion; without "ease": "snap" they ease together over the line, each as its own animate would. A short "over" is not how to jump: it warns as too quick to follow. A list of values, or a point, takes a step of its own.
To play a motion again from its start in a later beat, snap the param back on a word, then run it again:
  {"animate": "s", "to": 0, "at": "again", "ease": "snap"}
  {"animate": "s", "to": 1, "at": "after", "over": "line"}
There and back, for a gesture that ends where it began: a flick, a nod, a scrub. "back": true goes once; "times": 3 three times. It takes as long as that many quick swings unless "over" stretches them across a span, and stops when the span ends:
  {"animate": "lick", "to": 1, "times": 3, "at": "flick"}
  {"animate": "scrub", "to": 0.6, "times": 6, "at": "scrub", "over": "line"}

A JOURNEY DOWN A TUBE
For something carried down a tube in stages, an egg down an oviduct, food through a gut, a part along a production line, draw a Duct: named sections, each with its own points, width and color, as one smooth curve. @duct.at(s) is the point s sections along, by length, so one param walks a node down it and its value says which section it is in: 2.5 is halfway along the third.
  {"add": [{"id": "tract", "use": "Duct", "props": {"sections": [
             {"name": "magnum", "points": [[-3, 1.8], [0, 1.9], [2.6, 1.4]], "width": 0.36, "color": "blue"},
             {"name": "isthmus", "points": [[2.5, 0.6], [1, 0.45]], "width": 0.26, "color": "teal"}]}},
           {"id": "egg", "use": "Dot", "props": {"r": 0.12}, "place": {"origin": {"$": "@tract.at(s)"}}, "rotate": {"$": "s * 360"}}]}
Each section is a part by its name, "tract.magnum", for Callouts, focus and pulse. Below 0 and past the last section it holds at the ends.

CLOCKS
For motion that should keep going once the narration ends, such as a binary that keeps orbiting or a wave that keeps rippling, declare a clock param. It counts seconds of playback from its value by itself:
  {"params": {"t": {"value": 0, "clock": true}}}
  {"add": {"id": "moon", "use": "Dot", "props": {"at": {"$": "[2 * cos(2 * t), 2 * sin(2 * t)]"}}}}
Set speeds in the expression: 2 * t turns 2 radians a second. The clock runs on while a turn's end is on screen and into later turns, so the picture stays alive while the user looks or orbits it, and it stops while the user pauses. It is ambient motion, not timing: tie events to words, never to t. A clock cannot be animated or given to a Slider, drag or orbit. Give those an ordinary param and add the two: "yaw": {"$": "yaw + 10 * t"} drifts the view while "orbit" still turns "yaw". The user can only restart a clock, with a Button or a click, for a moment that plays from the press (guide: interaction).
To slow time down, animate the clock's rate, "t.rate": 1 is real time, 0.1 slow motion, 0 a freeze, and the motion slows continuously over the step's span. The rate lasts into later turns until changed; "back": true slows it for the span only:
  {"animate": "t.rate", "to": 0.1, "at": "slow", "over": "down"}
  {"animate": "t.rate", "to": 0, "at": "freeze", "ease": "snap"}
A clock may also start at a rate: {"t": {"value": 0, "clock": true, "rate": 0.5}}.
To see where a clock's motion has got to, give the clock a reading in the "params" of scene_frame or scene_film, {"params": {"t": 12}}, or several in scene_frame's "sweep", of a beat or a draft: {"t": [0, 4, 8]}.

SPEED THAT CHANGES
Choose what drives a motion by what changes it:
- motion that keeps going at one pace, a planet orbiting, a wave rippling: a clock, the speed in the expression, 2 * t;
- where the story stands, which words or the user move: an ordinary param, animated on its word. Motion that should keep moving while it rests, blood that flows whatever stage the heart is in, adds a clock: "phase": {"$": "c + t / 3"}, not c alone;
- motion whose speed changes, electrons that start when a switch closes, a wheel that spins up and coasts down: a param that integrates its rate. Writing t * speed jumps when speed changes, since t is already large; an integral keeps its place and only its speed changes, so the motion eases up and down:
  {"params": {"on": {"value": 0, "min": 0, "max": 1}, "pos": {"integrate": "1.5 * on"}}}
  {"add": {"id": "e1", "use": "Dot", "props": {"at": {"$": "[2 * cos(pos), 2 * sin(pos)]"}}}}
  {"animate": "on", "to": 1, "at": "closes", "over": "line"}   ← the electrons speed up from rest as the line is said
pos counts the rate in its own units a second, 1.5 radians here once on is 1, from "value" (0 unless given), and carries on into later turns as a clock does. The rate is any expression of params, derived ones and clocks among them, but not of another integral; several run at once, each at its own rate: "base": {"integrate": "0.3 * on"}. Nothing sets it: move what its rate reads, with an animate, a Slider, or a Toggle the user throws (guide: interaction), and it speeds up and slows down with that.

MOVING A NODE
A set of props tweens what can blend: numbers, points, colors, and lists of the same length item by item ("to": [3, 0] to [3, 2] swings an end round). A number passes through every value between, over the step's span: a Checklist's "current" set from 1 to 2 is 1.5 halfway, its highlight sliding between the rows. A list whose length changes, or words, cannot blend, so the node morphs from its old drawing to its new one, its keyed parts moving to their new places; a layout's items reflow at once. The set blends whole or not at all: one that changes a number and a word together morphs, the number with it, so set the word in a step of its own ("at": "after") to keep the number's tween.
A set that gives a node a new "place" sends it there over the step's span, and whatever is placed against it or connected to it follows. It stays where it lands, so a marker moved word by word rests on each step:
  {"add": {"id": "her", "use": "Dot", "props": {"color": "yellow", "label": "her"}, "place": {"beside": "s1", "side": "above"}}}
  {"set": "her", "place": {"beside": "s2", "side": "above"}, "via": "arc", "at": "counselor"}
"via": "arc" hops over; a list travels along connectors and arrows and through nodes and parts, in order: "via": ["c4"], or ["er.outer", "golgi.cis"]. Straight across without it, and so is a node placed by a computed point: a set that changes a Dot's "at" from {"$": "@map.home"} to {"$": "@map.far"} tweens it straight across the screen over the step's span. To take another way, give "via" the line to follow, or ride it (below). The check follows the way and warns where it leaves the frame, as a high arc near the top does.

RIDING ANOTHER NODE'S PATH
"place": {"along": "toilet.scrubPath", "param": "s", "orient"?: true} puts a node's own 0,0 on a path another node draws, s of the way along it, 0 at its start and 1 at its end; animate s and it travels. The path is read as drawn each moment, so the rider stays on it while the other node moves, turns or morphs. "orient" turns the rider to face along the path. The path is a keyed element of the other node: draw it in your component with opacity 0 if it should not show, line(a, b, {key: "scrubPath", opacity: 0}). A whole node rides its longest path ("along": "track"), a list of anchors or parts is joined by straight lines (["pan.a", "pan.b", "pan.c"]), and a closed path goes round again past 1. A Map's lines are such paths, "map.route", a geodesic one a great circle, and a line drawn on by the same param keeps pace with its rider (guide: diagrams). With "times", a brush scrubs back and forth along it:
  {"add": {"id": "brush", "use": "Brush", "place": {"along": "toilet.scrubPath", "param": "s", "orient": true}}}   ← Brush, a component of your own, drawn with its head at 0,0
  {"animate": "s", "to": 1, "times": 4, "at": "scrub", "over": "line"}
To stop a rider at a place on its path, name the place: "to": "@owl.prov" (an anchor, part or keyed element) sends s to where the rider comes nearest it, worked out as the scene stands when the step starts and stored as that number:
  {"animate": "s", "to": "@owl.prov", "at": "travels", "over": "line"}

PARTS THAT COME AND GO
A keyed part of a drawing can leave and come back on its own, faded with the step's "style", while the node stays: {"remove": "toilet.brush", "at": "done"} and later {"add": "toilet.brush"}. The node keeps its size, so nothing placed against it moves. Use this, not a prop that hides the part, which tweens the part through in-between values before it goes. A part that leaves while its node moves or turns goes with it as it fades.

CARRYING A VALUE
A flow with "label" carries a copy of a value on a small tag along its route, leaving the source as it was: a byte read from memory to a register. Each connector is travelled from whichever end the route reaches first, so one double-headed bus carries reads one way and writes the other. Let the target take the value as the tag arrives, rolling its digits so the change is seen:
  {"flow": ["m0", "dbus", "regA"], "label": "A9", "at": "loads", "over": "line"}
  {"set": "regA", "props": {"label": "A9"}, "at": "after", "style": "roll"}

BELTS AND PULLEYS
A Belt wraps its pulleys and turns them all from one number, "turn", the first pulley's turns; each other pulley turns as far as the belt moves across its rim, so a small one spins faster. Drive it with a clock to keep it running:
  {"params": {"t": {"value": 0, "clock": true}}}
  {"add": {"id": "drive", "use": "Belt", "props": {"pulleys": [{"at": [-1.5, 0], "r": 0.9, "key": "motor"}, {"at": [1.5, 0.2], "r": 0.45, "key": "drum"}], "turn": {"$": "t / 3"}}}}
"crossed": true crosses a two-pulley belt, which then passes over itself and turns the second pulley backward; "back": true on a pulley bends the belt round it the other way, as an idler pressing on its back does. Pulleys are anchors ("drive.motor") and parts; "drive.belt" is the belt.

SHAKE AND FLASH
{"shake": "lid", "at": "rattles"} shakes a node, or a part of one, about where it is; {"shake": true, "at": "hit"} shakes the whole picture. On a word alone it is a jolt that dies away; with "over" it rattles for the whole span. "amount" sets how far, in scene units (0.08 for a node, 0.15 for the picture).
{"flash": "regA", "at": "changes"} flashes a node or part toward a color and back ("color", yellow by default); {"flash": true, "color": "white", "at": "boom"} flashes the whole picture. Neither changes anything, and both end with their span.

MOVING BETWEEN LAYOUTS
Change both layouts' "items" in steps with the same "at" and "over". The node flies to its new layout while the one it left closes the gap and the one it joins makes room, all over that span:
  {"set": "shelf", "props": {"items": ["btrfs", "snd"]}, "at": "linked", "over": "line"}
  {"set": "drivers", "props": {"items": ["e1000e", "usb", "nvme"]}, "at": "linked", "over": "line"}

CARRYING SHAPES ALONG A ROUTE
A flow with "shape" sends a copy of that node's drawing along the route instead of a dot, and the node stays where it is: vesicles budding off and travelling. Names in a flow may be nodes and parts with no arrow between them; the shape passes through their centers on a smooth curve. A part drawn as a line, a keyed curve such as an intestine, is followed as drawn, from its start to its end: {"flow": ["gut.gizzard", "gut.intestine"]}.
  {"flow": ["golgi.trans", "membrane.east"], "shape": "vesicle", "at": "ship", "over": "line"}
A flow with "lost": 0.6 gets 60% of the way and fades there: a packet dropped, a signal that never arrives.
For one object that travels and stays, use set with "via" instead.

ENTRANCES AND EXITS
"style" on add and remove: "fade", "draw" (strokes draw on), "grow", "write" (text writes on), "roll" (rises into place), "none". "ease": "smooth" | "linear" | "in" | "out" | "snap" ("snap" changes at once, on the "at" word).
On a set that changes a label, "style": "roll" rolls only the characters that change, up into place as an odometer's digits do: a register going from $05 to $08 rolls its last digit and draws the eye to it. "style": "fade" crossfades the changed characters where they stand, so a word swapped for another fades into it with no letter sliding through. A text mostly rewritten, such as a new headline, rolls or crossfades whole; with neither style it crossfades, and a few changed letters slide and fade. Each line rolls within its own line, never into the one above or below, and a node's texts roll one after another from the top, as a split-flap board turns; a text whose lines move or change in number, a headline wrapping to a second line, fades out and then in instead, so no words cross.

ONE BY ONE
An add, set, remove or pulse of a list can go through its items in turn. "stagger": true spreads them evenly; with "over": "line" they share the line. Or give each the word that names it, one word per item, in order:
  {"add": [{"id": "dread", …}, {"id": "body", …}, {"id": "home", …}, {"id": "loop", "use": "Grid", "props": {"items": ["dread", "body", "home"], …}}],
   "at": ["dread", "body", "home"]}
A layout in the list (Row, Column, Grid) takes no word: it comes with the first item, and every item is in its place from the start.
Every word "at" and "over" name is one its line says, as it says it, in any case: "reads" is not "read", and commas part a number, so "38,563" is "38" then "563".

CAMERA
{"camera": {"focus": ["eq", "plot"], "zoom"?: 1.5, "pad"?: 0.4}} frames nodes; {"camera": {}} returns to the whole frame. Use it to look closer at something already on screen, not to show new things.
A close-up crops what lies around its subject, and the check names what it crops in one line rather than warning of each. It still warns when the crop cuts through words, and when a node or part the camera focuses on runs past the edge.

SCENES
"scene": {"name": "…", "title"?: "…", "transition": "fade"|"slide"|"zoom"|"cut", "carry": [ids]} opens a new scene with only the carried nodes. Carrying a layout, Group or Bundle carries what it holds. A carried node comes in where it stood: to place it anew, as below the new title, set it in a step before the first line, which plays as the scene opens. Open one for a new subject; for the next step of the same one, keep building on the scene that is there.
"carry" also brings back a node from a scene before the one being left, as that scene ended, fading in with the cut; it keeps its id, so what you then do to it moves and morphs it. It brings back the params it reads too, at their values then, unless the beat declares them or the scene being left still reads them: a story that turns between views of one drawing carries it back rather than adding and declaring it again. The readout lists the earlier scenes' nodes. Two scenes after the hourglass, the abstract's sentences fly into its bands:
  "scene": {"name": "miniature", "carry": ["s1", "s2", "hourglass"]}   ← s1 and s2 on screen now, the hourglass from two scenes back
  {"set": "s1", "place": {"inside": "hourglass.top"}, "at": "question"}
  {"set": "s2", "place": {"inside": "hourglass.waist"}, "at": "method"}
A story whose scenes share a heading gives each its "title" rather than adding a Text to each: the first puts a node "title" across the top, and each later one carries it over the cut with its words changed, in the place and style it had; {"set": "title", …} restyles it. A scene that gives no "title" keeps the one before, words and all, and "title": null drops it.

DRILLING DOWN
To show what is inside a box, open the inside as a scene of its own with "transition": {"zoom": "alu"}: the camera dives into the node (or part, "map.alesia") of the scene being left, the new scene fades in inside it at the scale it has there, and grows until it is the frame. Add the inside before the first line, so it is there to dive into. Give the inside's Group the box's id, and the box becomes its frame:
  {"scene": {"name": "alu", "transition": {"zoom": "alu"}}, "script": [{"add": [{"id": "adder", …}, {"id": "shifter", …}, {"id": "alu", "use": "Group", "props": {"items": ["adder", "shifter"], "title": "ALU"}}]}, {"say": "Inside, …"}]}
Back out is the same move backward, {"zoom": "alu", "out": true}: the inside shrinks into the node "alu" of the new scene. A scene keeps only what it carries, so that beat adds the outside again, before its first line. To see the move, film the beat with "cut": true.
A dive into a cutaway, or a part inside one ({"zoom": "owl.gut"}), goes in through its window: the inside shows only through the window, which widens past the frame as the camera passes. A part the new scene has as a node of the same name, the gut drawn small in the owl and the "gut" node drawn large inside, grows into it as one thing.

CHECKING MOTION
A draft and a plain scene_frame show where a beat ends, not how it gets there. After committing a beat that moves, film it: scene_film returns a contact sheet of 8 frames spread over the beat, each labeled with its time, line and word. To look closely at one change, narrow the film to the words around it: {"from": "chirp", "to": "l4:proton", "frames": 12}. For one moment, scene_frame takes "at": a word, as a step's "at" names it. A change anchored to that word is only starting there, so name a later word to see it under way. Each picture comes with a line naming the moment it shows, "b2 after step 5 of 9 (camera)" or "b2 at "two" (2.31 s of 9.80 s)"; steps count says too, so read it before judging the picture.
To see a beat's middle before committing it, give scene_frame its draft's id and "at": the words to draw it at, ["opens", "l2:cut"], and it returns a sheet of the beat as each word begins, timed by an estimate of the narration, then its end, with any error that only those moments show. A word it lacks is left out of the sheet with a note naming the words there are; the call is never refused for it. After committing, film it.
A machine driven by a param can be looked at in several positions before committing: scene_frame on its draft with "sweep": {"st": [3.5, 3.56, 3.8]} returns a sheet of the beat's end at each value, with any warning only some of them show; a param it lacks, or a value outside its range, is left out with a note. Once committed, scene_frame takes the same "sweep", at any step or word of a beat: {"at": "folds", "sweep": {"k": [3, 7, 12]}}.`,
  },
  sound: {
    when: "making the scene sound, and drawing what is heard: notes, intervals and chords, scales and progressions, just against equal tuning, two tones beating, a pitch that follows a slider; a piano keyboard, a staff, the clock of twelve pitch classes, ratios on a line",
    components: ["Tone", "Keyboard", "Staff", "PitchClock", "NumberLine"],
    body: String.raw`WHEN
Sound teaches what a picture can only stand in for: an interval, a chord, two tones beating, a just interval against an equal-tempered one, a resonance. Use it where hearing is the point, and draw what is heard at the same time: a muted viewer sees only the picture and the captions.

PLAYING NOTES
A play step sounds notes on a word, timed like any step, and changes nothing in the picture:
  {"play": {"notes": ["C4", "G4"]}, "at": "fifth"}
Notes are names ("C4" is middle C, "G#3", "Bb2"), frequencies in Hz (440), or ratios to a "root" ("3/2"). A note lasts about a second, or to a word with "over", or to the line's end with "over": "line".
  A chord: the notes of one step sound together.
  A sequence: one word per note, in order, or "stagger": true to spread them evenly. Each note is let go as the next sounds; "over" holds them all, like a sustain pedal.
    {"play": {"notes": ["C4", "D4", "E4"]}, "at": ["do", "re", "mi"]}
  A list inside "notes" is a chord taking one word: a progression.
    {"play": {"notes": [["C4", "E4", "G4"], ["F4", "A4", "C5"], ["G4", "B4", "D5"]]}, "at": ["one", "four", "five"]}
  "pulse" swells a node as its note sounds: one per entry of "notes", or one for all.
    {"play": {"notes": ["C4", "E4", "G4"], "pulse": ["keyC", "keyE", "keyG"]}, "at": ["c", "e", "g"]}
Voice: "wave": "harmonic" (the default, with overtones, which make consonance and roughness audible), "sine" (pure, for beating and single frequencies), "pluck" (a plucked string) or "square" (odd harmonics only: hollow and buzzing). "partials": 8 sets how many overtones, or [1, 0, 0.33, 0, 0.2] each one's amplitude. "gain": 0 to 1, 0.3 by default.
Tuning is equal temperament from A4 = 440. "tuning": "just" with a "root" tunes each name by a small whole-number ratio to the root (E4 5/4 and G4 3/2 above C4, F#4 45/32). To hear the difference, play one and then the other:
  {"play": {"notes": ["C4", "E4"]}, "at": "tempered"}
  {"play": {"notes": ["C4", "E4"], "tuning": "just", "root": "C4"}, "at": "just"}
Notes and Tones dip while the narration speaks, so every word is heard; the voice is never turned down. A note meant to be heard in full sounds best between lines: play it on a line's last word and let it ring before the next, or give it a short line of its own ("Listen.").

A TONE THAT FOLLOWS A PARAM
A Tone node sounds while it is in the scene and draws nothing. Bind its "freq" (or "gain") to a param and it follows, as the narration animates the param or the user drags a Slider bound to it:
  {"params": {"ratio": {"value": 1.5, "min": 1.3, "max": 1.6, "step": 0.001, "label": "ratio"}}}
  {"add": [{"id": "low", "use": "Tone", "props": {"freq": 264}}, {"id": "high", "use": "Tone", "props": {"freq": {"$": "264 * ratio"}}}], "at": "listen"}
  {"animate": "ratio", "to": 1.414, "over": "line"}
Two sines a few Hz apart beat: {"freq": 440, "wave": "sine"} beside {"freq": {"$": "440 + d"}, "wave": "sine"} beats d times a second.
While the story plays, a Tone sounds the whole time it is in the scene: add it on the word that introduces it, and remove it when it has made its point. At rest, paused or at a turn's end, it sounds only while the user moves what it follows, so a Slider beside it is how the user plays with it afterwards.

A STRUCK TONE
"wave": "pluck" makes a Tone struck rather than held: it is struck when it is added or its "gain" rises from 0, and rings down by itself, as a plucked string does, a low pitch longer than a high one, so it never drones under the narration and needs no fade by hand. "gain" back to 0 stops it, as a damper does, and rising again strikes it again. Bind "gain" to what does the striking in the picture, and the sound lands on the frame the strike is drawn:
  {"add": {"id": "string", "use": "Tone", "props": {"note": "A2", "wave": "pluck", "gain": {"$": "hit > 0.95 ? 0.3 : 0"}}}}
  {"animate": "hit", "to": 1, "at": "strikes"}
  {"animate": "hit", "to": 0, "at": "back"}   ← stops it
  {"animate": "hit", "to": 1, "at": "again"}   ← a second strike
Its pitch may follow a param while it rings, as a Tone's does. A single struck note that follows nothing is a play step: {"play": {"notes": ["A2"], "wave": "pluck"}, "at": "strikes"}.

DRAWING WHAT IS HEARD
Keyboard, Staff, PitchClock and NumberLine name notes as a play step does. Light a scale by pitch class, and pulse the whole node in the play step: each key swells as its note sounds.
  {"add": [{"id": "kb", "use": "Keyboard", "props": {"from": "C4", "to": "C5", "lit": ["C", "D", "E", "F", "G", "A", "B"]}},
           {"id": "clock", "use": "PitchClock", "props": {"lit": ["C", "D", "E", "F", "G", "A", "B"], "steps": "wh", "shape": true}}]}
  {"play": {"notes": ["C4", "D4", "E4", "F4", "G4", "A4", "B4", "C5"], "pulse": "kb"}, "at": ["do", "re", "mi", "fa", "sol", "la", "ti", "do#2"]}
  {"set": "clock", "props": {"fifths": 1}, "at": "fifths", "over": "line"}   ← each class walks round the circle into fifths order
Staff writes "notes" (a list for a chord) on a treble or bass "clef". NumberLine lays points out by ratio, "log": true over "range": [1, 2], with bars between neighbors labeled "gaps": "cents", equal gaps in one color, so a scale's two step sizes show at once. Keys, notes and classes are parts by name: "kb.F#4", "clock.Bb", "staff.n3".

KEYS
Give a PitchClock or Keyboard a "key" ("G"; "mode": "minor", "dorian", …) and it lights the key's scale and names its notes as the key spells them, F♯ in G and B♭ in F. A Staff's "key" writes the signature, and its notes then carry only the accidentals the signature does not give. A set of "key" (or "lit") over words turns the lit arc round the circle one step and fades the note that leaves as the new one lights, which is the lesson of the circle of fifths:
  {"add": {"id": "clock", "use": "PitchClock", "props": {"fifths": 1, "key": "C", "shape": true, "spelling": "circle", "inner": ["signatures", "minors"]}}}
  {"set": ["clock", "kb"], "props": {"key": "G"}, "at": "one", "over": "changes"}
"spelling": "circle" writes the left side in flats, the right in sharps and F♯/G♭ at the bottom. "inner" adds rings inside: "signatures", "minors", or {"C": "I", "F": "IV", "G": "V"}. "key" may also be a number, the key's place round the circle (0 C, 1 G, -1 F): drive it with a param and a Slider, and between two places the arc turns partway, so give the param a fine "step" and the Slider "stops" at the keys with "snap": true.
Expressions know theory, spelled as a musician spells it: scale('G') is ["G", "A", "B", "C", "D", "E", "F#"], scale('A', 'minor'), chord('IV', 'C4') is ["F4", "A4", "C5"] (upper case major, lower minor, ° diminished, 7 a seventh), transpose('C4', 7) is "G4", circle(k) the major key k steps round the circle, signature('D') 2 (sharps; flats count below 0). A name with an octave gives notes to play; without, classes to light.

PLAYING IT YOURSELF
"click": {"play": true} lets the user play a Keyboard, a PitchClock or a Staff: a key sounds as it goes down, through the synthesizer a play step uses, and stops as it comes up. A class sounds in the clock's "octave" (4); give "play" a voice, {"play": {"wave": "pluck"}}, to change it. Keys are one stop for Tab, and the arrow keys walk them. Playing never pauses the story, and under a spoken line it dips like any note. scene_get tells you what was played ("played C4 E4 G4 on kb").
  {"add": {"id": "kb", "use": "Keyboard", "props": {"key": "C"}, "click": {"play": true}}}
A Slider sounds a chord where it lands, read at its new value: {"use": "Slider", "props": {"param": "k", "play": {"notes": {"$": "chord('I', circle(k) + '4')"}}}}.

NOTES ON THEIR NAMES
A sequence whose line names its notes plays each on its name with "stagger": "names": it finds them in the line in order, written in capitals, "F sharp" or "F#", and never takes the article "a" for an A.
  {"say": "Up by fifths: C, G, D, A, E, B, F sharp."}
  {"play": {"notes": ["C4", "G4", "D4", "A4", "E4", "B4", "F#4"], "pulse": "clock"}, "stagger": "names"}
A note a Keyboard's pulse cannot find lights the same note in the nearest octave it has, and the check says so.

Arc brackets neighbors on the circle or runs an arrow round it (guide: diagrams): {"use": "Arc", "props": {"from": "clock.F", "to": "clock.G", "label": "I–IV–V"}}.

CHECKING
You can't listen, so look: scene_film labels each frame with the notes sounding ("notes C4 G4") and each Tone's pitch ("tones 264 396 Hz"). Check that each note lands on its word and that a Tone follows its param. A bad note name or a frequency out of range (20 to 8000 Hz) is an error naming it.

PITFALLS
- No seconds: a note lasts as its step does, and a struck Tone rings for as long as its pitch rings.
- Several harmonic notes at once add up; keep "gain" modest for big chords.
- Never carry a fact by sound alone: say it, and draw it.`,
  },
  figures: {
    when: "bones turning at joints: a machine arm, a creature of your own, or a ready plan with two legs, four, wings or many, posed by name, joint, reach and stride; a person with a pose and a mood; any animal, by its species or built from its parts, moving and showing how it feels; growing roots, shoots, leaves and tendrils, speech and thought bubbles, icons of things, places, tools, living things and signs, photographs and pictures; the sky: a sun shining or going dark, Earth, the moon and Mars lit from one side (day and night, phases), orbits",
    components: [
      "Rig",
      "Person",
      "Quadruped",
      "Avian",
      "Fish",
      "Serpent",
      "Reptile",
      "Cetacean",
      "Chelonian",
      "Insect",
      "Arachnid",
      "Anuran",
      "Primate",
      "Cephalopod",
      "Crustacean",
      "Cnidarian",
      "Annelid",
      "Gastropod",
      "Bivalve",
      "Echinoderm",
      "Bat",
      "Salamander",
      "Myriapod",
      "Tardigrade",
      "Flatworm",
      "Heartworm",
      "AntTrail",
      "Cloning",
      "ReflexArc",
      "Taste",
      "Sneeze",
      "Hiccup",
      "Smell",
      "Cough",
      "CellCycle",
      "Placenta",
      "BeatingHeart",
      "HighBloodPressure",
      "Pacemaker",
      "AtrialFibrillation",
      "OneBreath",
      "Digestion",
      "BloodSugarBalance",
      "GlycatedHemoglobin",
      "Dialysis",
      "LeftRight",
      "Fermentation",
      "Ketosis",
      "CysticFibrosis",
      "GutBrain",
      "KidneyStone",
      "Gallstones",
      "Appendicitis",
      "Osteoporosis",
      "FattyLiver",
      "Colonoscopy",
      "Ivf",
      "Migraine",
      "Parkinsons",
      "AutoimmuneDisease",
      "CeliacDisease",
      "MultipleSclerosis",
      "Sepsis",
      "Tick",
      "Isopod",
      "HermitCrab",
      "SeaOtter",
      "Marsupial",
      "Pinniped",
      "Syngnathid",
      "Monotreme",
      "Dinosaur",
      "Sponge",
      "Coral",
      "CoralReef",
      "Cell",
      "MuscleFiber",
      "MuscleRepair",
      "BloodTypes",
      "Transfusion",
      "RhPregnancy",
      "Atherosclerosis",
      "Stroke",
      "Concussion",
      "Seizures",
      "Cancer",
      "Chemotherapy",
      "RadiationTherapy",
      "Memory",
      "Depression",
      "Alzheimers",
      "NeuromuscularJunction",
      "FrankStarling",
      "StomachAcid",
      "Glaucoma",
      "Cataract",
      "RheumatoidArthritis",
      "KneeOsteoarthritis",
      "KneeInjuries",
      "BackPain",
      "CardiacArrest",
      "Biopsy",
      "Spirometry",
      "Copd",
      "VentilationPerfusion",
      "Pneumonia",
      "SleepApnea",
      "Gastrulation",
      "Complement",
      "WesternBlot",
      "GelElectrophoresis",
      "Seasons",
      "Moon",
      "SolarSystem",
      "Stars",
      "Forces",
      "Heat",
      "Atoms",
      "Cosmos",
      "Reactions",
      "ApoptosisPathways",
      "LoopOfHenle",
      "Gluconeogenesis",
      "Endocytosis",
      "Immunotherapy",
      "Inheritance",
      "DrugReceptor",
      "Epithelium",
      "Membrane",
      "Dna",
      "Ribosome",
      "Splicing",
      "LacOperon",
      "GramStain",
      "EnzymeAction",
      "WaterCycle",
      "FoodWeb",
      "Mimicry",
      "Symbiosis",
      "Biomes",
      "CollapsedLung",
      "Hernia",
      "PredatorPrey",
      "PopulationGrowth",
      "Plates",
      "Volcano",
      "Climate",
      "Rocks",
      "EarthHistory",
      "Storms",
      "Electricity",
      "Light",
      "Magnetism",
      "SoundWaves",
      "Machines",
      "Osmosis",
      "Pcr",
      "Chromatin",
      "Telomere",
      "OpenChromatin",
      "Antibody",
      "ImmuneResponse",
      "KillerTCell",
      "Plasmodium",
      "Enzyme",
      "Clot",
      "Healing",
      "InsulinUptake",
      "Decompression",
      "Allergy",
      "Vaccination",
      "HerdImmunity",
      "Epidemic",
      "Antibiotic",
      "AntibioticResistance",
      "Fever",
      "Photosynthesis",
      "Respiration",
      "Virus",
      "Feather",
      "Gill",
      "GasExchange",
      "HemoglobinOxygen",
      "SickleCell",
      "BodyIron",
      "Ear",
      "EarInfection",
      "Balance",
      "LooseCrystals",
      "Tooth",
      "BabyTeeth",
      "ToothDecay",
      "Atp",
      "Skin",
      "Eczema",
      "Airway",
      "Pregnancy",
      "MenstrualCycle",
      "Menopause",
      "Endometriosis",
      "Sleep",
      "Scanner",
      "CambrianExplosion",
      "Oxygenation",
      "MassExtinctions",
      "EyeEvolution",
      "NaturalSelection",
      "GeneticDrift",
      "CarbonCycle",
      "NitrogenCycle",
      "Compost",
      "Succession",
      "Speciation",
      "Homology",
      "TreeOfLife",
      "Migration",
      "Plant",
      "Fungus",
      "Stem",
      "Bubble",
      "Icon",
      "Image",
      "Sun",
      "Planet",
      "Orbit",
    ],
    parts: FIGURE_PARTS,
    body: String.raw`BODIES
Rig draws anything with a body as bones that turn at their joints, each wearing a shape. Name each bone, the bone it hangs "from", its "length" and its "angle" (degrees from its parent's direction; a root's from +x, and a root starts at its "offset"), and its shape: limb, taper, oval, box, ball, eye, spike or leaf, "width" wide, or [root, end]. A machine arm reaching for a part, added after it so the part shows in its grip:
  {"add": [{"id": "arm", "use": "Rig", "props": {"color": "gray", "pins": true, "ground": true, "bones": {
             "base": {"length": 0.3, "angle": 90, "shape": "box", "width": 1},
             "shoulder": {"from": "base", "length": 1.6, "angle": -30, "shape": "box", "width": 0.3},
             "elbow": {"from": "shoulder", "length": 1.3, "angle": -80, "shape": "box", "width": 0.24},
             "grip": {"from": "elbow", "length": 0.35, "angle": -20, "shape": "spike", "width": [0.12, 0.34], "color": "orange"}},
             "reach": {"grip": {"to": "part", "bones": 3}}}, "place": {"center": [-2.5, -0.5]}},
           {"id": "part", "use": "Dot", "props": {"r": 0.15, "color": "orange"}, "place": {"center": [-1.4, 0.4]}}]}
"reach" puts a bone's end on a point, a node or part by name or [x, y] in the rig's own frame, bending that bone and the one above it, or "bones" of them; set it to another point and the arm swings there. "joints" turns bones by hand, degrees from rest: {"set": "arm", "props": {"reach": {}, "joints": {"shoulder": 30, "elbow": -40}}}. "min" and "max" hold a joint to its range; "pins": true draws the joints.
A plan starts a body with named bones, shapes, poses and a walk: "biped", "quadruped", "winged", or "legs" with "pairs" of them. Reshape any of its bones, hang your own from them, or remove one (and what hangs from it) with null. A creature of your own, four-legged with wings, horns and a long tail:
  {"add": {"id": "beast", "use": "Rig", "props": {"plan": "quadruped", "color": "teal-dark", "accent": "gold", "bones": {
     "wing": {"from": "back", "at": 0.75, "length": 1.1, "angle": 125, "shape": "leaf", "width": 0.7, "layer": 2},
     "horn": {"from": "head", "at": 0.6, "length": 0.4, "angle": 75, "shape": "spike", "width": 0.14, "color": "gold", "layer": 2},
     "tailTip": {"length": 0.8}, "ear": null}}}}
The plans' bones, L for the left of the picture, Far for the far side (drawn behind, darker):
  biped: hips (turns the whole body), torso, head, upperArmL, forearmL, handL, thighL, shinL, footL, and the same with R. Poses: Person's, stand, wave, point, cheer, shrug, hug, crossed, hips, walk, sit, think, kneel, crouch, lie, ride. reach: handL, handR, footL, footR.
  quadruped: back, neck, head, muzzle, nose, ear, eye, tail, tailTip; legFront, shinFront, pawFront and legBack, shinBack, pawBack, each also Far. Poses: stand, sit, lie, bow, run. reach: pawFront, pawBack, pawFrontFar, pawBackFar.
  winged: body, neck, head, beak, eye, tail; wing, wingTip, leg, foot, each also Far. Poses: perch, fly, glide, peck.
  legs: body, head, eye, feeler, feelerTip, tail; leg1, shin1 (the front pair) to the last pair, each also Far. Poses: stand, crouch, rear.
Every body poses the same way, Person, Quadruped and Avian included. "pose" names a pose ("poses" adds your own: {"wave": {"elbow": 40}}), and "amount" (0 to 1) carries the body into it from the first; set a new pose and the limbs swing about their joints to it. On a Rig, "joints": {"rise": 0.5} lifts the whole body off the ground. "stride" counts the steps of a walk and "flap" the beats of wings: drive the count with a param and animate it as the node travels:
  {"params": {"steps": {"value": 0}}}
  {"add": {"id": "crawler", "use": "Rig", "props": {"plan": "legs", "stride": {"$": "steps"}}, "place": {"center": [-4, -1]}}}
  {"animate": "steps", "to": 4, "at": "across", "over": "line", "ease": "linear"}
  {"set": "crawler", "place": {"center": [4, -1]}, "at": "across", "over": "line", "ease": "linear"}
Every bone is a keyed part and an anchor at its middle ("arm.elbow"), and a plan's reach points are anchors too ("beast.pawFront"), for Callouts, Connectors, Bubbles, focus and pulse. The layout box is the resting pose's, so a moving body never moves its neighbors.

PEOPLE
Person draws a friendly figure on the biped plan. Name its pose and mood, and set them again as the story moves; the limbs swing and the face changes.
  {"add": {"id": "sam", "use": "Person", "props": {"pose": "stand", "mood": "worried", "facing": "right", "skin": "light", "hair": "long", "hairColor": "red", "color": "purple", "label": "Sam"}}}
  {"set": "sam", "props": {"mood": "happy", "pose": "wave"}, "at": "relief"}
A grown Person stands about 3.2 tall and 1.5 wide, a child (age 8) about 2.2. It has no size prop: size it by its place, {"height": 2} or {"scale": 0.6}, and its name shrinks with it, so give "labelSize" more on a small figure. Two people talking face each other: "facing": "right" on the left one, "left" on the right one. Feet stay on the ground in every pose, and kneel, crouch and lie bring the body down onto it; the layout box is the standing figure's, so a raised arm moves nothing around it, and one lying runs past its box's sides: leave it room.
To sit one body on another, place it "on" it: its seat goes on the other's saddle, the top of a four-legged back, and follows it as it moves. Give both the same "facing", and set both to turn them round:
  {"add": [{"id": "mount", "use": "Quadruped", "props": {"modeled": true, "ears": "pointy", "feet": "hooves", "tail": "hair", "proportions": {"height": 1.5, "neck": 1.5, "neckWidth": 1.4, "snout": 1.5, "jaw": 1.5}}, "place": [{"center": [0, -1]}, {"scale": 1.4}]},
           {"id": "rider", "use": "Person", "props": {"pose": "ride", "facing": "right"}, "place": {"on": "mount"}}]}
A child rides on a shoulder the same way, added after the adult, leaning out clear of their head: {"id": "kid", "use": "Person", "props": {"age": "child", "pose": "sit", "joints": {"lean": -14}}, "place": {"on": "mom.shoulderR"}} (on shoulderL, a lean of 14).
"age" is years: 8 is a child, 25 grown, and from the thirties on the figure ages, the hair graying at the temples and then all over, lines coming to the face, the hairline climbing, and from about 60 a stoop that shows best in profile. Set it again and the figure ages or grows young smoothly over the change; "child" and "adult" still work, as 7 and 30:
  {"add": {"id": "ana", "use": "Person", "props": {"age": 20, "facing": "right", "hair": "long", "label": "Ana"}}}
  {"set": "ana", "props": {"age": 45}, "at": "later", "over": "line"}
Hair grays from its "hairColor", so give the color it was.
For a change that follows a param, drive numbers: "amount" (0 to 1) carries the figure from standing into its pose, "face" sets smile (-1 to 1), mouth, brows, raise and eyes over the mood's, and "joints" adds degrees to any joint.
  "props": {"pose": "hug", "amount": {"$": "close"}, "face": {"smile": {"$": "2 * close - 1"}}}
"reach" puts a hand or a foot on a point, {"reach": {"handR": "box.top"}}, and "stride" counts the steps of a walk, as on a Rig.
A person's anchors (mouth, head, handR, …) and keyed parts (torso, armL, legR, …) can be labeled with Callouts, pointed at by a Connector or a Bubble, focused and pulsed.

CAMOUFLAGE AND MIMICRY

Mimicry draws how animals hide, warn and copy each other. "shows" picks the picture and "step" goes through it, at rest on whole numbers; left out, it is all there.
  {"add": {"id": "mi", "use": "Mimicry", "props": {"asset": "mimicry", "shows": "hide", "step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 2, "at": "hide", "over": "line"}
"hide" (as it comes), a moth on bark: 0 pale; 1 the bark's color; 2 its outline broken, and it is gone; 3 found again, a line around it. Ask the user to find it at 2 before you show 3. "shade", a round body lit from above: 0 one color; 1 a dark back and a pale belly cancel the light; 2 upside down. "stick", a caterpillar among twigs and a seadragon among weed: 0 hidden; 1 found.
"eyes", one tiger: 0 as a person sees it; 1 as a deer does, orange and green alike; 2 as a bird does. Deer have two kinds of cone, measured; the picture is worked out from people with two, so say "likely". Stripes and stillness hide it too.
"warn": 0 six animals whose colors warn; 1 a bird eats a monarch, is sick, and leaves the next alone. "copies": 0 a wasp and a hoverfly, a harmless copy (Batesian mimicry); 1 a wasp and a bumblebee, two that sting and share one warning (Müllerian), with a worked sum.
"few", a model of why copies must be few: 0 1 in 10 are copies; 1 half; 2 9 in 10; 3 a real test with clay snakes: ringed ones were safe only where coral snakes live. How many are drawn shows which way; give no numbers. "rhyme": 0 red touches yellow; 1 where it fails. Never tell anyone that a snake is safe by its colors: say to leave it alone, and that a bite needs a hospital at once.
"viceroy": 0 it and the monarch, and how to tell them; 1 what was long taught, a harmless copy; 2 what birds ate in 1991; 3 both are bad to eat, and how bad depends on the place. Tell it as science correcting itself.
"steps", a model of small steps: 0 pale moths on dark bark; 1 five generations on; 2 twenty; 3 beside moths taken at random. No moth tries to change: those left have the young. "moth", the peppered moth: 0 pale and black on clean bark and sooty; 1 what was doubted from 1998; 2 how Majerus met it; 3 what birds ate of 4,864 moths, and the black form falling. Its black came in one change, and not small steps. The doubts were about method, and were answered: don't call it a fraud, or still open.
"change": 0 a cuttlefish on sand; 1 matched, in as little as a fifth of a second; 2 a chameleon, whose boldest changes are signals. "hunt": an orchid mantis, which drew more insects than flowers did, and an anglerfish, which is seldom seen hunting.
An octopus's skin up close is Cephalopod's, "close": "skin"; selection in Darwin's finches is NaturalSelection's; each animal alone is its own drawing.
Parts: "hide" "mi.moth", "mi.trunk", "mi.found" (3); "shade" "mi.grub", "mi.sunlight", "mi.paint", "mi.light", "mi.seen"; "stick" "mi.looper", "mi.twigs", "mi.dragon"; "eyes" "mi.prowler", "mi.tigerSwatch", "mi.grassSwatch"; "warn" "mi.bold" (0), "mi.lesson" (1); "copies" "mi.model", "mi.mimic" (0), "mi.apartWarnings", "mi.sharedWarning" (1); "few" "mi.modelSaid" (to 2), "mi.clay" (3); "rhyme" "mi.coralSnake", "mi.kingSnake", "mi.rhymeFails" (1); "viceroy" "mi.monarchHere", "mi.viceroyHere", "mi.tasted" (from 2); "steps" "mi.generation", "mi.looksLine" (from 1), "mi.byChance" (3); "moth" "mi.trees" (0), "mi.doubts" (1, 2), "mi.answers" (2), "mi.counted" (3); "change" "mi.sea" (to 1), "mi.lizards" (2); "hunt" "mi.mantis", "mi.angler".

FOUR LEGS
Quadruped dresses the four-legged body in fur. Start from a species, or compose one from its build, the parts it has and the proportions it needs, each scaled from 1. "asset" names a species, a ready build kept in the catalog: scene_library {"assets": "…"} finds species by their names or what they are a kind of, and says which component draws each and its parts. Props given beside "asset" change only what they name, so "pose", "mood", a "color" or "proportions": {"tail": 1.3} keep the rest of its build. Composing one, give "modeled": true: body, neck and head are one smooth outline on tapered legs, as every species is drawn, where without it they are plain shapes set together. It starts with long legs, paws, floppy ears and a brush tail, and "muzzleEnd": "pad" gives it a nose pad. A slim build with a short face, and a tall hoofed one with a long neck and a long, deep head:
  {"add": [{"id": "slim", "use": "Quadruped", "props": {"modeled": true, "ears": "pointy", "muzzleEnd": "pad", "whiskers": true, "color": "black", "iris": "gold", "pupil": "slit", "proportions": {"height": 0.8, "girth": 0.75, "snout": 0.4, "muzzle": 0.75, "tail": 1.2, "tailWidth": 0.6, "limbs": 0.7, "carriage": 14}}},
           {"id": "tall", "use": "Quadruped", "props": {"modeled": true, "ears": "pointy", "tail": "hair", "feet": "hooves", "mane": "crest", "color": "chestnut", "proportions": {"height": 1.6, "length": 1.2, "neck": 1.5, "neckWidth": 1.4, "snout": 1.5, "jaw": 1.5, "ears": 0.8, "rise": 52, "tilt": 38}}}]}
"jaw" deepens the head into one long shape, "muzzle" deepens or narrows its end, "neckWidth" thickens the neck, "rise" and "tilt" raise the neck and hang the face (joints.head tips both), and "carriage" holds the tail up by degrees. With a "girth" of 1.35, a "muzzleEnd": "square", a "muzzleColor", short horns, "udder": true, spots ("accent" colors them) and a tuft it is a heavy, square build. "mane": "ruff" frames the head; "legs": "short" sets the body low, and with "ears": "round", "tail": "thin", a "height" and "length" of 0.7 and whiskers it is a small, quick one. figures/hoofed has the rest. "age": "young" makes any build young. Scaled small, a herd in the distance, every body keeps its proportions, strokes and all.
Its body says how it feels. "mood" (calm, relaxed, happy, alert, anxious, afraid) names a mix of three numbers, unease, alert and pant; give one to drive it, and it wins over the mood's. Relaxed and happy pant with paws and no whiskers; with hooves or whiskers they close the eyes softly instead, and a "pant" given pants on any build. Bind unease to a param and let the user move it:
  {"params": {"unease": {"value": 0.8, "min": 0, "max": 1, "label": "unease"}}}
  {"add": {"id": "pet", "use": "Quadruped", "props": {"mood": "relaxed", "unease": {"$": "unease"}}}}
Its parts carry plain names: "pet.ear", "pet.eye", "pet.mouth", "pet.tail", "pet.body". "pose" (stand, sit, lie, bow, run) with "amount", "reach" for a paw (pawFront, pawBack, pawFrontFar, pawBackFar) and "stride" pose it as a Rig is posed; "gait" gallops, bounds or hops it (figures/hoofed).
Cetacean draws a whale or dolphin the same way, from either view, its body bending up and down: a "head" (beak, blunt, broad or block), teeth or baleen, fins, flukes, "grooves" and a "spout"; "swim" counts beats of its flukes, up and down, never side to side as a fish's tail beats, "blow" counts breaths, "call" counts trains of a toothed whale's clicks, whose echo comes back off "prey" ahead, "melon": true shows the fat that aims and hears them, and its "mood" (calm, diving, feeding, resting) dives it, opens its mouth or lets its tail hang. "bones": true draws the skeleton inside the outline of a whale whose bones are counted (scene_library {"assets": "whale skull"}), from the side: "whale.skull", "whale.vertebrae" and its four regions, "whale.ribs", "whale.chevrons", "whale.fingers" in the flipper, and "whale.pelvis", small and joined to nothing. The hump and the flukes have no bone in them, and "swim" bends the backbone up and down.

SNAKES, LIZARDS AND TURTLES
Serpent draws a snake from its build, from the side or straight above ("view": "above"), as Quadruped draws a four-legged animal (figures/animals): "asset" names a species, and props given beside it change only what they name. Its build is a "head" (narrow, triangular, or hooded, which "spread" opens), its "markings" and a "rattle"; "crawl" counts waves of its undulation as "stride" counts steps, and its "mood" (calm, alert, defensive, striking) raises the head, coils and rears the body, or strikes. "swallow" (0 to 1) takes prey in head first and carries the bulge of it down to the stomach, and "glands": true shows a venomous snake's venom glands and the ducts to its fangs.
Reptile draws a lizard or a crocodilian the same way, its legs sprawled, from either view: a "head" (lizard, monitor, crocodile, gecko or chameleon), a "crest", "scutes", a "dewlap" or a "frill"; "stride" counts steps of its walk, the feet in diagonal pairs and the trunk bending side to side, and its "mood" (calm, alert, basking, threatening) lifts it, lays it flat or opens its mouth. A chameleon grips a "branch", coils its tail, turns each eye its own way, and shoots its tongue.
A lizard whose species drops its tail (asset leopard_gecko) breaks it off with "dropTail", 0 to 1: the tail snaps across a fracture plane in its middle part, the piece falls behind and wriggles, and by 1 it lies still. Point at "breakPoint", the stump's end, and "droppedTail". Say what people get wrong: the tail does not tear at any point but breaks where it is made to, across a vertebra, with muscles closing round the artery so it hardly bleeds; the wriggling piece holds a predator's eye while the lizard runs. It grows back, shorter, with cartilage in place of bone. A leopard gecko's thick tail is its store of fat, so losing it costs something.
Chelonian draws a turtle or tortoise the same way: a rigid "shell" (domed, flat, or a sea turtle's) of scutes, head, legs and tail coming out of it; "stride" counts its steps and "stroke" swimming strokes, and its "mood" (calm, alert, withdrawn, basking, swimming) raises it on its legs, draws it into its shell or stretches it out.
A sea turtle's life: "stage" runs from 0 to 4, egg, hatching, hatchling, juvenile, adult, for a species whose "young" are drawn (green_sea_turtle), by name or animated. The mother leaves a hundred or so eggs in a hole in the sand and goes; they hatch after about two months and dig out together, at night; a hatchling, dark above and pale below, runs for the sea ("stroke"), and few live to grow up; it spends years in open water, and is grown at 20 to 50, when a female goes back to the beach where she hatched to lay. How warm the sand is decides which are females: the warmer, the more. None is to scale.
  {"set": "turtle", "props": {"stage": "hatchling"}, "at": "dig", "over": "line"}

HOOFED AND HEAVY
A Quadruped (figures/animals) with "modeled": true is one outline on tapered legs: a species by "asset", or composed. Its proportions add withers, croup, sway and belly (the line of the back and the underside), arch, rise and tilt (how the neck bows and rises, how the face hangs), and profile, the line of the nose. The face ends in a "muzzleEnd": soft, disc, square, split, broad, or pad (a nose pad, "noseColor" its color); "horns" are short, curved, spiral, scimitar, ossicones, nasal (one on the nose) or nasals (two); "beard", "lashes" and "folds" in a thick hide are true or not; "fleece" is the wool's color, "humps" 1 or 2, and "mane": "throat" hangs hair under the neck. "feet" are cloven, pads (two-toed and soft) or toes. A fleeced one with spiral horns, and a tall one with a hump that paces:
  {"add": [{"id": "wool", "use": "Quadruped", "props": {"modeled": true, "fleece": "cream", "horns": "spiral", "feet": "cloven", "pupil": "bar", "tail": "stub", "color": "#2f2a29", "pose": "graze"}},
           {"id": "tall", "use": "Quadruped", "props": {"modeled": true, "humps": 1, "feet": "pads", "muzzleEnd": "split", "tail": "tuft", "lashes": true, "gait": "pace", "stride": {"$": "s"}, "proportions": {"height": 1.4, "neck": 1.7, "arch": 0.5}}}]}
"gait" orders the legs "stride" counts: walk (a hind foot, then the fore of its side, then the other side; "walks" sets how soon the fore follows and how long each foot is down, and a species has its own), trot (legs across from each other together) or pace (both legs of a side together). The fast ones move the whole body, back and neck with the legs: "gallop" (the hind feet, then the fore, then all four gathered in the air), "rotary" (the gallop of a supple back, in the air twice a stride, gathered and then at full stretch), "bound" (both hind feet, then both fore), "hop" (the hind feet land together ahead of where the forefeet stood) and "singlefoot" (one foot after another, the fastest of a body too heavy to leave the ground). Standing, each count is one leap that ends at rest. To run on, give "runs" a fast gait and pose it: "run" holds the gait, and "stride" flows from one stride to the next, while standing it still walks. A species has its own "runs". "flex" in proportions (0 to 2) is how far the back bends. Move the node as it runs, two to three times its leg height a stride:
  {"add": {"id": "runner", "use": "Quadruped", "props": {"modeled": true, "muzzleEnd": "pad", "runs": "rotary", "pose": "run", "stride": {"$": "s"}, "proportions": {"flex": 1.3, "limbs": 0.8}}}}
"forelegs": "splayed" spreads the forelegs of a long-legged one as it grazes, and "ahead" lays them before a deep body as it bows. "pose": "graze" brings the mouth to the ground, "upright" sits one with paws up on its haunches to eat from its forepaws, the food {"on"} its anchor "held", and "mouth" (0 to 1) opens the jaw as wide as "gape" degrees, showing "tusks" in it. Parts: "wool.fleece", "wool.horns", "wool.cloven", "tall.hump", "tall.footPad", "tall.lowerJaw"; with nasals "hornFront" and "hornRear", with a disc "disc".
One that chews the cud ("ruminates": true, as its species gives) opens on its four stomachs with "section": true, its right side toward you. "digest" sends a mouthful through them and rests on whole numbers: 0 nothing eaten, 1 in the rumen, 2 the cud in the mouth being chewed, 3 down again into the reticulum, 4 among the omasum's leaves, 5 in the abomasum, 6 into the gut. Animate it through 2 and the jaw works; "organ": "rumen" (or reticulum, omasum, abomasum) is that one's lining up close, for a node beside it. Parts: "wool.rumen", "wool.cud".

ONE THING AN ANIMAL DOES
Some species do one thing no other can, and each keeps its room from the start, so nothing jumps as it happens. Each is refused, with the species that has it, on an animal that has no part for it.
- "curl", 0 to 1 (asset european_hedgehog): a ring of muscle round the edge of its spiny skin draws it shut over head, legs and belly like the string of a purse, and the spines stand out every way. At 1 only "spines" is there to point at. It can't throw them.
- "hang": true (asset brown_throated_sloth, always): under a branch by its claws, its head the right way up. "stride" walks it along. The tendons of its claws carry much of its weight, so its muscles do little.
- "dig" (asset european_mole) counts strokes of its broad hands, which work by turns; "tunnel": true draws the earth round it, cut through, the loose earth going back and up the shaft to the "molehill".
- "work" (asset north_american_beaver) with "done", 0 to 1: "tree" gnaws one to a waist until it falls; "dam" steps back to the stream, where sticks and mud hold the water up until the pond is deep enough to hide the ways into the "lodge", whose room is dry. The dam is what makes deep water, and deep water is what keeps a hunter out.
- "year" (asset red_deer) counts years from September. Antlers are bone, and only the male's here: cast in March, 0.54 to 0.58, grown again from April in "velvet", a skin full of blood, rubbed clean by August, 0.9 to 0.97. Horns are never cast.
- "year" (asset snowshoe_hare) turns its coat white for the winter, 0.08 to 0.19, October into November, and brown again by late May, 0.62 to 0.73. Its ears keep their black tips. The turn goes mostly by the length of the day, so snow that comes late or leaves early finds a white hare on bare ground.
  {"add": {"id": "stag", "use": "Quadruped", "props": {"asset": "red_deer", "year": {"$": "y"}}}}
  {"animate": "y", "from": 0, "to": 1, "at": "year", "over": "line"}
Parts: "stag.antlers", "stag.velvet", "stag.castAntlers", "stag.pedicle"; "dig.tunnel", "dig.spoil", "dig.claws"; "gnaw.incisors", "gnaw.stump", "gnaw.tail"; "dam.dam", "dam.pond", "dam.chamber", "dam.entrances".

MARSUPIALS
Marsupial draws a kangaroo or a koala ("form"), the mammals whose young are born tiny and grow in a pouch, from the side. A kangaroo sits back on long hind feet and a thick tail, its forepaws small; "hop" counts hops (mood "hopping"), both feet pushing off together and the tail swinging to balance. Slow, it walks on five (mood "grazing"): forefeet and tail planted together carry it while the hind feet swing forward, the tail pushing as hard as both pairs of legs; "walk" counts those steps. A koala grips with two fingers against three: mood "calm" sits it in a fork of a tree, "sleeping" curls it there, "clinging" hugs a trunk and "walking" puts it on the ground, "walk" counting steps. A female ("sex": "female") has a pouch, opening toward her head on a kangaroo, toward her rear on a koala ("opening"). "joey" grows her young: 1 a newborn fixed to a teat, 2 furred inside, 3 its head out, 4 out of the pouch, at her foot or on her back; "section": true cuts the pouch's near wall away to show it inside:
  {"add": {"id": "roo", "use": "Marsupial", "props": {"asset": "red_kangaroo", "sex": "female", "section": true, "joey": {"$": "j"}}}}
  {"animate": "j", "from": 1, "to": 3, "at": "grows", "over": "line"}
  {"set": "roo", "props": {"section": false}, "at": "peeks"}
Parts: "roo.pouch", "roo.opening", "roo.joey", "roo.tail", "roo.foot"; inside the cut pouch "lining" and "teats"; a koala's "thumbs" and "tree".

SEALS AND SEA LIONS
Pinniped draws the mammals whose legs are flippers, from the side or, in the water, from above. Two choices tell them apart. "hind": "trailing" is a true seal's hind flippers, which never turn under its body: on land it lies on its belly and hitches along, its back arching in a wave from the hips to the chest, the foreflippers planted as the chest lifts over them. "hind": "turned" is a sea lion's and a walrus's: they turn forward, so it props itself on its foreflippers and walks on all four. "stride" counts either. "stroke": "hind" swims by sweeping the hind flippers and hips side to side, "fore" by beating the foreflippers as wings and gliding; "swim" counts strokes, and "view": "above" shows the side-to-side one. "ears" gives small outer ears, which a true seal and a walrus lack, "tusks" and "whiskers": "mat" a walrus's face, and "crest" an old male's raised crown:
  {"add": {"id": "seal", "use": "Pinniped", "props": {"markings": "spots", "claws": true, "stride": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 3, "at": "hitches", "over": "line"}
  {"set": "seal", "props": {"pose": "swim", "stride": 0, "view": "above"}, "at": "dives"}
"pose" (haul, lie, swim) takes "amount", and "mood" (calm, alert, calling, resting) lifts the head, opens the mouth or shuts the eyes. Parts: "seal.foreflipper", "seal.hindflipper", "seal.tail", "seal.earOpening", "seal.whiskers", "seal.underside".

SEAHORSES AND SEADRAGONS
Syngnathid draws a seahorse or a seadragon ("form"), from the side: bony plates in rings instead of scales, a tubular snout with a tiny mouth at its end, and no tail fin. A seahorse stands upright, its head at an angle on a flexible neck, a coronet on top; its tail is prehensile, and mood "holding" winds it round a stem of seagrass. A seadragon lies along the water, its tail trailing; "proportions": {"leaves": 1} hangs leaf-like lobes of skin from its spines. "swim" counts beats of the dorsal fin, a wave running down it from front to back; it hovers, so move the node to travel. "strike" counts pivot-feeding strikes: the head flicks up and the snout sucks in a small crustacean. The male broods: "brood" runs from 0 through 1, the eggs passed to him (into a seahorse's pouch, glued under a seadragon's tail), to 2, the young born:
  {"add": {"id": "sh", "use": "Syngnathid", "props": {"brood": {"$": "b"}}}}
  {"animate": "b", "from": 0, "to": 1, "at": "eggs", "over": "line"}
  {"animate": "b", "from": 1, "to": 2, "at": "birth", "over": "line"}
Parts: "sh.snout", "sh.eye", "sh.coronet", "sh.rings", "sh.dorsalFin", "sh.pectoralFin", "sh.pouch", "sh.eggs", "sh.young", "sh.leaves", "sh.holdfast".

MONOTREMES
Monotreme draws a platypus or an echidna ("form"), the mammals that lay eggs, low on short legs held out to the sides, from the side or "above". Both find their prey with electroreceptors in the skin of the snout. A platypus's snout is a bill, broad, flat and soft, its electroreceptors in rows from front to back, its eyes and ears in a groove behind it that shuts underwater. Its forefeet are webbed: mood "swimming" spreads the web past the claws, "swim" counting strokes of the forefeet, rowing by turns, and "sweep" the side-to-side sweeps of the bill as it hunts; on land the web folds back and it walks on its knuckles, "stride" counting steps. An echidna's snout is a narrow tube, spines cover its back and sides, "feed" counts licks of its long tongue, and mood "defensive" rolls it into a ball. A male has a spur on the inside of each hind ankle, a platypus's venomous. A female ("sex": "female") lays: "lay" runs from 0 to 1, a platypus's two eggs onto the ground, an echidna's one into her pouch, and mood "incubating" curls a platypus round hers:
  {"add": {"id": "pl", "use": "Monotreme", "props": {"sex": "female", "lay": {"$": "l"}}}}
  {"animate": "l", "from": 0, "to": 1, "at": "eggs", "over": "line"}
  {"set": "pl", "props": {"mood": "incubating"}, "at": "curls"}
Parts: "pl.bill", "pl.electroreceptors", "pl.eye", "pl.web", "pl.claws", "pl.eggs"; a male's "spur"; an echidna's "snout", "spines", "tongue" and "pouch".

DINOSAURS
Dinosaur draws an extinct dinosaur in profile, built on the lengths of its bones. All share one frame, hind legs straight under the hips and the tail held off the ground to balance the rest over them, so one "form" differs from another by its proportions and what grows on it: a theropod walks on two legs, its arms free; a sauropod is a long neck and tail on four columns; a ceratopsian has horns, a frill and a beak; a stegosaur has plates along its back and spikes on its tail. "bones": true shows the skeleton inside the body, the skull, backbone, ribs, hips and limbs, each a part to point at; "stride" counts strides of its walk, "mouth" opens its jaws, and the moods are calm, alert, walking, feeding and defensive:
  {"add": {"id": "dino", "use": "Dinosaur", "props": {"form": "theropod", "stride": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 3, "at": "walked", "over": "line"}
  {"set": "dino", "props": {"bones": true, "stride": 0}, "at": "bones"}
Say what is known and what is inferred. Bones give its size, its shape and how it stood; tracks its steps; a few patches of skin its scales or feathers. Its color, its flesh, its voice and most of what it did are inferred, and scene_library's answer for a species says which ("to say"). Birds are dinosaurs too: they descend from small feathered theropods, so a bird beside a theropod, both with their legs and wrists pointed at, shows the kinship, and "birds are related to dinosaurs" is better said "birds are living dinosaurs".
Parts: "dino.head", "dino.teeth" (the mouth open), "dino.arm", "dino.tail", "dino.horns", "dino.frill", "dino.plates", "dino.spikes", "dino.sickleClaw", "dino.wing"; with "bones", "dino.skull", "dino.vertebrae", "dino.ribs", "dino.pelvis", "dino.femur", "dino.tibia".

THE HISTORY OF LIFE
The first three drawings run life through deep time. Each has one prop, "course", counting moments at rest on whole numbers, the date written on it, and under it a strip of Earth's whole history, 4,567 million years, to scale. Point at "deepTime" in the first line: nearly everyone is surprised by how late the animals come. Animate "course" one moment a line, never the whole of it in one.
CambrianExplosion is a sea floor over a chart with a row for each animal phylum (a body plan: mollusks, arthropods, the animals with backbones and their kin), from its first fossil on. As a row starts, an animal of that phylum comes into the sea, so the two always agree. "course": 0 555 million years ago, soft flat creatures on a mat of microbes, 2 phyla; 1 535, the first shells and burrows, 5; 2 525, 7; 3 518, the great burst, 16; 4 505, 17.
  {"add": {"id": "sea", "use": "CambrianExplosion", "props": {"asset": "cambrian_explosion", "course": {"$": "c"}}}}
  {"animate": "c", "from": 2, "to": 3, "at": "burst", "over": "line"}
"Sudden" is geology's word: it took 13 to 25 million years. The rows count fossils, not beginnings: the phyla's lines had parted tens of millions of years before, too small or soft to be found. The dashed rows are probable. What set it off is debated, so give more than one cause: more oxygen, hunters and the armor against them, genes for building bodies, animals digging up the seabed. Many of these animals are side branches, with none alive today. They aren't drawn to one scale.
Oxygenation is a coast with two lenses, on what lives by light there and on a hundred molecules of the air, over a chart of the air's oxygen. "course": 0 3,400 million years ago, bacteria that use light and make no oxygen; 1 2,700, cyanobacteria split water and let oxygen go, and the sea's iron takes it and sinks as rust; 2 2,300, the iron there running out, oxygen stays in the air and rusts the land; 3 1,000, algae, whose chloroplasts were once cyanobacteria; 4 560, the first large animals; 5 today, 21%.
  {"add": {"id": "air", "use": "Oxygenation", "props": {"asset": "great_oxidation", "course": {"$": "c"}}}}
  {"animate": "c", "from": 1, "to": 2, "at": "stays", "over": "line"}
People get two things wrong. Trees didn't make the air: cyanobacteria did, nearly two billion years before the first forest. And oxygen didn't come at once: iron and the like took it up for what was probably hundreds of millions of years before any stayed, and it was a few percent at most for a billion and a half more. The chart is a band because the past is known only within bounds; a ringed molecule in the lens is oxygen there may have been. When cyanobacteria began is debated. The orange haze and green sea are inferred.
MassExtinctions sets five pictures of causes over a chart of how many genera (groups of close species) of sea animals lived. "course": 0 before the first; 1 443 million years ago, ice, and the sea drawn down; 2 359, seas without oxygen; 3 252, the Great Dying, the Siberian Traps erupting; 4 201, eruptions as Pangaea split; 5 66, an asteroid; 6 today. Each count first climbs from the last extinction and then falls, so give the recovery and the blow a line each: animate to n + 0.6, then to n + 1. The picture's ring fills with the share of species lost.
  {"add": {"id": "ext", "use": "MassExtinctions", "props": {"asset": "mass_extinctions", "course": {"$": "c"}}}}
  {"animate": "c", "from": 2.6, "to": 3, "at": "erupt", "over": "line"}
The ring counts species and the chart genera, which last while one species does, so the chart falls by less: say so if both are named. How they happen is alike: the climate, the sea's chemistry or the light changes faster than most life can follow, and food webs fall. Only the last is tied to an asteroid; volcanoes did more. What brought on the second isn't settled. Recovery takes millions of years, some 10 million after the worst, and different animals fill the places left. Whether a sixth has begun is asked of today's losses; the chart, counted from fossils, can't show it.
EyeEvolution folds one eye from a patch of cells to a lens, beside the picture it makes of one scene. "course": 0 a patch, which tells light from dark; 1 a cup, which tells where the light comes from; 2 a pinhole, a picture, blurred and dim; 3 clear skin closed over it and a soft lens, brighter and a little sharper; 4 a lens that focuses. "pupil", 0 open to 1 shut, closes the pinhole at 2, sharper but darker, and at 4 the lens eye's, darker only: that is what a lens ends, so show both.
  {"add": {"id": "eye", "use": "EyeEvolution", "props": {"asset": "eye_evolution", "course": {"$": "c"}, "pupil": {"$": "p"}}}}
  {"animate": "c", "from": 0, "to": 1, "at": "cup", "over": "line"}
The point is that each step was useful by itself: half an eye sees more than none. The picture is worked out from the eye's own shape; the ring on the scene is what one cell takes in. Under it stand six animals alive today, each with its eye, those of the step drawn lit. Don't tell it as a climb to our own eye: none of the six is another's ancestor, all have had as long to evolve, and a simple eye suits the life it serves. The nautilus's pinhole and the octopus's lens are close kin, and the fish's lens came separately, as eyes evolved many times. How long it takes is one estimate: 1,829 steps of 1%, fewer than 400,000 generations, or years for a small sea animal that breeds each year. It counts the eye's shape alone.
Parts: "sea.microbialMat", "sea.burrows", "sea.trilobite", "sea.anomalocaris", "sea.firstFish", "sea.hallucigenia", "sea.firstFossils", "sea.count", @sea.chengjiang, @sea.burgessShale; "air.cyanobacteria", "air.stromatolites", "air.oxygen", "air.dissolvedIron", "air.rust", "air.bandedIron", "air.redBeds", "air.chloroplasts", "air.airSample", "air.oxygenLevel", @air.greatOxidation; "ext.lateOrdovician", "ext.lateDevonian", "ext.endPermian", "ext.endTriassic", "ext.endCretaceous", "ext.siberianTraps", "ext.asteroid", "ext.generaCurve", "ext.losses", @ext.now; "eye.scene", "eye.view", "eye.oneCellTakes", "eye.lightCells", "eye.iris", "eye.lens", "eye.sharpness", "eye.light", "eye.kinship", and the six animals by their eyes, "eye.patch" (an earthworm), "eye.cup" (a flatworm), "eye.pinhole" (a nautilus), "eye.covered" (a land snail), "eye.focusing" (an octopus), "eye.secondFocusing" (a goldfish); and "timeline" on the Cambrian explosion and the extinctions.

THE CYCLES OF MATTER
Two drawings follow an element round one coast, cut open: air, land, soil, rock and sea. Each has one prop, "course", counting steps at rest on whole numbers, and each step adds to the last, so a line can take one. An arrow is as wide as what it carries in a year, with the amount written at its end; a dashed one isn't to scale. Counts 0 to 5 are the cycle without people; 6 adds what people do, all of it orange, so give it a line of its own and say what the orange is. Matter goes round and is never used up; energy isn't part of it.
CarbonCycle counts the carbon each place holds in balls of 100 billion tonnes. "course": 0 what each holds, nearly all of it in the deep sea; 1 leaves take carbon dioxide in; 2 animals eat, leaves fall and rot; 3 everything that lives breathes it back out; 4 the sea takes in and gives out about as much; 5 the slow way: a little is buried, and volcanoes give a little back; 6 people burn coal, oil and gas and clear land.
  {"add": {"id": "carbon", "use": "CarbonCycle", "props": {"asset": "carbon_cycle", "course": {"$": "c"}}}}
  {"animate": "c", "from": 0, "to": 1, "at": "leaves", "over": "line"}
People get three things wrong. A plant's carbon comes from the air, not the soil: a tree is built mostly of what its leaves took in. Plants breathe out carbon dioxide too, day and night. And what people burn is small beside the natural flows, 9.8 against 142, but those nearly balance and it doesn't: it was out of the cycle for millions of years, so it adds up. Of the five balls dug up, three are in the air now and two in the sea, and the air's carbon dioxide has gone from 278 parts in a million in 1750 to 423 in 2024. About half of what people give off in a year stays in the air; the land and the sea take in the rest.
What the added carbon dioxide does to the climate is Climate (figures/climate).
NitrogenCycle follows nitrogen through the bacteria that change it, each kind in a lens. "course": 0 the air is 78% nitrogen gas, and no plant can use it; 1 bacteria fix it, in the nodules on a bean's roots and in the sea, and lightning a little; 2 an animal eats it; 3 what falls rots, to ammonium; 4 other bacteria turn that to nitrate, and roots take it up; 5 others, where there is no air, turn nitrate back to gas, and some washes to the sea; 6 factories make fertilizer from the air, crops that fix are sown, and more runs off, where algae bloom.
  {"add": {"id": "nitrogen", "use": "NitrogenCycle", "props": {"asset": "nitrogen_cycle", "course": {"$": "n"}}}}
  {"animate": "n", "from": 3, "to": 4, "at": "nitrate", "over": "line"}
Plants can't use the nitrogen gas around them: its two atoms are held by one of the strongest bonds there is, and only some bacteria, lightning and factories break it. The bean doesn't fix nitrogen either; the bacteria in its nodules do, fed by its sugar. Most of what a plant takes up has been used before, 950 against 118 newly fixed. People now fix about as much as nature does on land and at sea together, and nearly half the people alive are fed by it. These amounts are uncertain, the sea's most: its arrow is solid to the least it may give back and pale to the most.
Molecules riding an arrow show its way, not how many. In both, carbon is black, nitrogen blue, oxygen red and hydrogen gray. Parts: "carbon.airCarbon", "carbon.tree", "carbon.photosynthesis", "carbon.respiration", "carbon.decomposers", "carbon.soilCarbon", "carbon.deepCarbon", "carbon.intoSea", "carbon.outOfSea", "carbon.volcano", "carbon.coal", "carbon.oilAndGas", "carbon.emissions", "carbon.landCleared", "carbon.added"; "nitrogen.airNitrogen", "nitrogen.lightning", "nitrogen.nodules", "nitrogen.fixingBacteria", "nitrogen.decomposers", "nitrogen.nitrifyingBacteria", "nitrogen.denitrifyingBacteria", "nitrogen.recycling", "nitrogen.runoff", "nitrogen.factory", "nitrogen.fertilizer", "nitrogen.bloom". Label a part only from the count that draws it.
Compost is a heap of kitchen scraps and leaves cut in half, a cubic yard of it, turning to compost over four months: its temperature along the top, the microbes in its middle and the small animals at its edge each in a lens, and beside it where every 100 kg has gone. "course": 0 just piled, 15 °C; 1 two days on, bacteria that like it warm multiply, 40 °C; 2 a week, 62 °C, and bacteria that like heat have taken over; 3 six weeks, half the size and cooling, fungi in its outer layers; 4 ten weeks, 33 °C, fungi all through it and worms and woodlice moved in; 5 four months, compost, as cool as the air, 36 kg left.
  {"add": {"id": "heap", "use": "Compost", "props": {"asset": "compost_heap", "course": {"$": "h"}}}}
  {"animate": "h", "from": 0, "to": 2, "at": "heats", "over": "line"}
Two things surprise people. The heat is the microbes' own breath: they burn the scraps with oxygen as we burn food, and the heap holds the heat in. And most of what goes in doesn't become compost: 49 kg of the 100 is water that dries off, driven by that heat, and 15 is breathed out, mostly as carbon dioxide. Worms don't make the heat, and stay out until it has passed. For how to do it, say this: about 25 to 30 parts of carbon to one of nitrogen, damp as a wrung-out sponge, and turned to let air in. Too wet or packed, it runs out of air and smells; too much that is dry and brown, and it stays cold. A small heap stays cool and works more slowly. Where the carbon and nitrogen go next is CarbonCycle and NitrogenCycle.
Parts: "heap.scraps", "heap.crumbs", "heap.heat", "heap.thermometer", "heap.temperature", "heap.warmMicrobes", "heap.heatLovers", "heap.actinomycetes", "heap.fungi", "heap.worms", "heap.woodlice", "heap.airIn", "heap.waterVapor", "heap.carbonDioxide", "heap.firstSize", "heap.leftInHeap", "heap.driedOff", "heap.breathedOut".

THE WATER CYCLE
WaterCycle draws how water goes around between sea, air and land, from age 8 to high school, in six views by "shows", each by "step", the first unless given.
  {"add": {"id": "wc", "use": "WaterCycle", "props": {"asset": "water_cycle", "step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 1, "over": "line"}
"cycle", one coast and 23 drops that are never added to or lost, counted beside it: 0 at rest, 1 the sun lifts them (evaporation, transpiration), 2 they make clouds (condensation), 3 the wind carries two inland, 4 they fall (precipitation), 5 down the hill and into the ground (runoff, infiltration), 6 back as they began. "close", each change before and after: 0 to 1 evaporation, 2 to 3 condensation, 4 to 5 transpiration, 6 to 7 infiltration. "where", all Earth's water as 1,000 squares: 0 the sea, 1 ice and underground, 2 the rest magnified, 3 how much is fresh. "flow": 0 a year's arrows, 1 in and out, 2 why nine days in the air, 3 four places on a line of time. "wrong": 0 the usual picture, 1 no lake underground, 2 most rain falls on the sea, 3 no people. "people": 0 wells, 1 farms, 2 dams, 3 paving, 4 a warmer world, 5 how sure each is.
For a child, "cycle" a step a line, and a pair of "close" where they ask how. Since 6 is the same as 0, it can go around again. For a class add "where", "flow" and "wrong".
It writes its own titles, names and numbers, so give it the frame and don't label it again.
Say what is missed. Water vapor can't be seen: a cloud is drops already. Most rain falls back into the sea, and what blows inland, one part in ten, is what keeps rivers running. Groundwater isn't a lake but wet sand or cracked rock, and it moves slowly. A year's flows balance, so nothing is used up, but a place can still run short. How long water stays is what is there divided by what leaves.
On people, give each number with its place and year, as the picture does. Say what was measured and how sure its cause is, and leave what to do about it to them.
Carbon and nitrogen have cycles of their own; how a plant drinks is any plant's drawing, as "common_sunflower", and water through a cell's skin is "osmosis".
Parts: "cycle" "wc.moving", "wc.sea", "wc.river", "wc.groundwater", "wc.snowcap", "wc.oak", "wc.seaCloud"; "flow" "wc.seaUp", "wc.seaRain", "wc.landRain", "wc.landUp", "wc.carried", "wc.runoff".
SEASONS
Seasons draws why there are seasons, from age 8 to a first college course, in nine views by "shows". One number, "day", moves all of it: Earth on its orbit, the light on it, the Sun's height and path, and the mark on every chart. 79 is March 20, 172 June 21, 266 September 23, 355 December 21; it goes on to 730, so June to June is 172 to 537.
  {"add": {"id": "se", "use": "Seasons", "props": {"asset": "seasons", "shows": "tilt", "day": {"$": "d"}}}}
  {"animate": "d", "from": 172, "to": 355, "over": "line"}
"mistake": "step" 0 the guess that summer is when Earth is nearest the Sun, and how 49 people training to teach did, 1 the distance through the year, 2 Minneapolis and Dunedin taking turns. "tilt", the default: 0 the axis leaning the same way all year, 1 an axis that stands straight up. "slant": a beam of sunlight on the ground at noon. "daylight": the place's circle around the Earth, and its day length all year. "warmth": 0 a day's sunlight as a box, hours by strength, 1 a year of it at five places, 2 how warm they are. "sky": the Sun's path from where someone stands. "lag": why the hottest weeks come after the longest day. "wet": wet and dry seasons near the equator. "scale": how small Earth is beside the distance.
"place" is for "slant", "daylight", "warmth" and "sky": "utqiagvik" (71° north), "minneapolis" (the default), "singapore" (1° north), "dunedin" (46° south) or "davis" (69° south). Choose the half of the world that the person lives in. "hour", 0 to 24, moves the Sun in "sky" and the place in "daylight": give a whole day a slow line. Utqiagvik on day 172, hour 0, is the midnight sun.
Start with "mistake", since most people hold it, and let them guess first. Then "tilt", "slant", "daylight" and "warmth", each from June to December. For a child "tilt", "sky" and "daylight" are enough. Move "day" half a year or less in a line.
It writes its own titles, names and numbers, so give it the frame and don't label it again.
Say what is missed. Nothing tips back and forth: the axis points one way, and Earth goes around. The north is a few thousand kilometers nearer the Sun in June, which is nothing beside 150 million; what counts is how the light lands and for how long. The seasons in the north and south are opposite at the same moment, which distance can't explain. Spring and fall are when neither half leans toward the Sun. Much of the world has wet and dry seasons and no winter, so don't speak as if everyone had four.
Day lengths and the Sun's heights are worked out for 2026 and agree with the US Naval Observatory's. Sunlight is above the air; clouds and air take a good part. What was measured and what is a sketch is written in each picture.
For Earth, Sun and orbit as parts of a scene of your own, use Sun, Planet and Orbit (guide: figures/things). Birds going by day length are "bird_migration"; leaves changing color is a tree's own drawing, such as "english_oak".
Parts: "se.earth", "se.sun", "se.orbit", "se.months"; "slant" "se.beam"; "warmth" "se.boxes", "se.sunlight", "se.temperatures"; "sky" "se.dome", "se.path", "se.person"; "lag" "se.temperature", "se.balance"; "wet" "se.belt"; "scale" "se.ring". Anchor: "se.northEnd", the end of the axis in "tilt".

ATOMS AND ELEMENTS
Atoms draws atoms, the elements and the periodic table, from age 10 to a first college course, in eight views by "shows"; "step" goes through each, at rest on whole numbers, and is the last unless given.
  {"add": {"id": "at", "use": "Atoms", "props": {"asset": "atoms", "step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 5, "over": "line"}
"atom" (as it comes), 0 to 5: a hydrogen atom, ten times closer at each step, all at one true scale. Nothing shows in the middle until 4, and then the proton. Beside it, a pea and the football fields to its electron. Go slowly: the empty steps are the point.
"models", 0 to 3: Thomson's pudding, Rutherford's nucleus, Bohr's rings, Schrödinger's cloud, each with what was seen that forced it. It is one picture that changes, so move through it slowly: the plus charge draws in to the nucleus, and one electron takes a ring and then spreads out. Say that the rings are a useful fiction: electrons don't circle like planets.
"count", 0 to 3: carbon-12, carbon-14, nitrogen-14, and that as an ion. Protons make the element, neutrons the isotope, electrons the charge. For any other atom up to calcium give "protons" (1 to 20), "neutrons" (to 28) and "electrons" (to 20) in place of "step", and animate them if you like.
"table", 0 to 6: all 118 set down in order, a row more at each step, as the places for electrons fill: 2, then 6, 10 and 14 more. That is why it has its shape.
"trends", 0 to 2: the room atoms take up, then how hard the outermost electron is held, charted under it, then where both turn. "gaps", 0 to 2: what Mendeleev said gallium and germanium would be like, and what was found.
"bonds", 0 to 2: water shares, salt gives, copper has a sea of electrons. "origins", 0 to 4: the Big Bang, inside stars, stars that explode, neutron stars, people.
For a child, "atom" and then "count"; for a class, "table" a row to a line, then "gaps".
Say what is missed. An atom's electrons are no planets. An isotope is the same element. In salt no two atoms are a pair. Colors here tell things apart, and never say what an element looks like.
For a molecule's shape in 3D, Molecule (diagrams/molecules). For how stars make the elements, Stars with "shows": "atoms"; for half-lives, Rocks with "shows": "clock"; for radiation as a treatment, "radiation_therapy"; for the protons in an MRI, "mri_scanner".
It writes its own titles, names and numbers, so give it the frame and don't label it again.
Not drawn: quarks, the shapes of the s, p, d and f clouds, and nuclear reactions. For reactions between molecules, Reactions.
Parts: "atom" "at.zoomedIn", "at.hidden" (to 2), "at.proton", "at.howWide", "at.pea"; "models" "at.thomson" (0), "at.rutherford" (from 1), "at.bohrRings" (2), "at.cloudy" (3), "at.electrons" (to 2), "at.forced0" to "at.forced3" in turn, "at.whenEach"; "count" "at.protons", "at.neutrons", "at.electrons", "at.countRings", "at.counters", "at.itsCard"; "table" "at.elements", "at.newest", "at.toCome" (to 5), "at.rowLong"; "trends" "at.roomChart", "at.holdChart" (from 1), "at.bothCharts" (2); "gaps" "at.theGaps", "at.gallium", "at.germanium"; "bonds" "at.waterDrawn", "at.sharing", "at.saltDrawn", "at.giving", "at.metalDrawn", "at.electronSea"; "origins" "at.smallTable", "at.bangCard", "at.starsCard", "at.burstCard", "at.mergeCard", "at.madeCard".

CHEMICAL REACTIONS
Reactions draws what happens to atoms when things react, and acids and bases, from age 10 to a first college course, in ten views by "shows", each by "step", the first unless given.
  {"add": {"id": "re", "use": "Reactions", "props": {"asset": "reactions", "step": {"$": "s"}, "t": {"$": "t"}}}}
  {"animate": "s", "from": 0, "to": 2, "over": "line"}
  {"animate": "t", "from": 0, "to": 6, "over": "line", "ease": "linear"}
"burn" (as it comes): 0 gas alight, and its molecules, 1 apart, 2 in new company, 3 as a balanced equation. "energy": 0 bonds broken, 1 bonds made, 2 what is left over, 3 splitting water, which takes more than it gives. "hill": 0 why a match is needed, 1 hydrogen peroxide's own hill, 2 with platinum, 3 with an enzyme. "speed", a model: 0 as it is, 1 warmer, 2 more crowded, 3 cut finely. "acids": 0 pure water, 1 an acid, 2 a base, 3 together. "scale": 0 what stands where on the pH scale, 1 each step ten times, 2 both ends harm. "rust" and "fizz" (baking soda and vinegar): 0 before, 1 on the way, 2 after. "bothWays": 0 one way, 1 both at once. "safety": 0 what never to mix, and what to do.
"t", in seconds, moves the flame and the bubbles. Nothing flashes, so never blink or repeat one.
For a child, "burn" 0 to 2, "fizz", "rust" and "safety". For a class, "burn" to 3, "energy", "hill", then "acids" and "scale". In "speed" ask first which will be faster.
Say what is missed. Atoms are never used up; they change company. Breaking a bond takes energy, and making one gives it. A catalyst changes how fast, never how much. Balance with the large numbers, never the small ones. A strong base burns as a strong acid does. At equilibrium nothing has stopped.
If someone may be hurt now, give "safety" first, and tell them to rinse and to call for help. Never give amounts, or say how to make anything that harms, and don't name or draw what forms when cleaners are mixed: say that it is dangerous, and what to do. Don't suggest that anyone taste, heat or mix things to find out.
It writes its own titles, names and numbers, so give it the frame and don't label it again.
What an enzyme does is "enzyme_action"; the acid in the stomach, "stomach_acid"; food burned in cells, "cellular_respiration"; a battery's reaction, Electricity with "shows": "battery"; how a fire's heat reaches you, Heat with "shows": "moves"; why atoms bond at all, Atoms with "shows": "bonds".
Not drawn: moles, oxidation numbers, buffers, and the ocean's acid.
Parts: "burn" "re.gasFlame", "re.zoomedIn", "re.tallied" (to 2), "re.sameAtoms", "re.equation" (3); "energy" "re.startsAt", "re.bondsBroken", "re.bondsMade" (from 1), "re.leftOver" (from 2); "hill" "re.theHill", "re.matchLit" (0), "re.byEnergy" (from 1), "re.hillsBefore" (from 2); "speed" "re.modelBox", "re.wentThrough" (to 2), "re.cutFinely" (3); "acids" "re.tank", "re.acidSide", "re.baseSide", "re.litmus", "re.wall" (to 2), "re.newWater" (3); "scale" "re.scaleBar", "re.theThings" (0 and 2), "re.tenTimes" (1), "re.bothEnds" (2); "rust" "re.theNail", "re.zoomedToIron", "re.rustAtoms", "re.rustTally"; "fizz" "re.theGlass", "re.zoomedToBoth", "re.fizzAtoms", "re.itsProton", "re.fizzTally"; "bothWays" "re.theBottle", "re.theModel", "re.joining", "re.fallingApart"; "safety" "re.redBar", "re.neverMix", "re.splash", "re.getHelp".

THE MOON
Moon draws the Moon's phases, its one face, eclipses and the tides, from age 8 to a first college course, in eight views by "shows". "day", 0 to 59, moves the Moon: days from the new moon of August 12, 2026. 7.4 is first quarter, 15.4 full, 22.6 last quarter, 29.4 new again. It is a real month that has passed, so say so, and never give its dates as what is coming.
  {"add": {"id": "mo", "use": "Moon", "props": {"asset": "moon", "day": {"$": "d"}}}}
  {"animate": "d", "from": 0, "to": 15.4, "over": "line"}
"phases", the default: the Moon going around, always half lit, its face as the north and the south see it, turned over from each other, and when it is up in each. "shadow": "step" 0 that Earth's shadow makes the phases, the most common mistake, beside what we see, which differs most at day 11, 1 where the shadow is. "face": 0 why we see one side, and the far side's own day, 1 a Moon that doesn't turn. "solar": 0 partial, 1 total, 2 a ring (annular). "lunar": 0 before, 1 almost covered, 2 fully covered and red. "level", why there isn't an eclipse each month: 0 most months, 1 lined up, 2 every new and full moon of 2026. "tides": 0 the Moon's pull, 1 two bulges and why there is one on the far side, 2 spring and neap tides by "day", beside Boston's, 3 Boston and Pensacola. "scale": how far the Moon is, in Earths.
For a child, "phases" from new to full in one slow line and back in another, then "scale". For a class, "shadow" first: ask what makes the phases, and let them guess. "day" moves "phases", "shadow", "face", "scale" and "tides" at step 2.
It writes its own titles, names and numbers, so give it the frame and don't label it again.
An eclipse of the Sun can blind. Whenever you show "solar", give the warning that is in the picture, in words: never look at the Sun without eclipse glasses or a viewer made for it, and sunglasses aren't enough; only while it is fully covered, and only where the eclipse is total, may they come off, and they go back on as soon as any of it shows. An eclipse of the Moon is safe to look at. For a coming eclipse give no date or place from memory: send them to NASA's list.
Say what is missed. Half of the Moon is always lit. The far side isn't the dark side. A full moon rises near sunset, and a last quarter moon near midnight. The far bulge isn't water thrown out or pulled by something else: the Moon pulls it less than it pulls Earth. Real tides depend on the coast, so for swimming, boating or walking on a beach they need its own tide table, and not this.
For the seasons "seasons"; for the sky as parts of your own scene, Sun, Planet with "kind": "moon", and Orbit (guide: figures/things).
Parts: "mo.moon", "mo.earth", "mo.orbit", "mo.facing", "mo.northFace", "mo.southFace", "mo.month"; "shadow" "mo.earthShadow", "mo.guess"; "face" "mo.flag", "mo.towardUs", "mo.awayFromUs"; "solar" "mo.sunFace", "mo.moonDisc", "mo.corona", "mo.carePlate"; "lunar" "mo.moonFace", "mo.fullShadow", "mo.halfShadow"; "level" "mo.path", "mo.wave"; "tides" "mo.pulls", "mo.water", "mo.ranges", "mo.coasts"; "scale" "mo.between".

THE SOLAR SYSTEM
SolarSystem draws the planets and what goes around the Sun with them, from age 8 to a first college course, in eight views by "shows", each by "step", 0 unless given.
  {"add": {"id": "ss", "use": "SolarSystem", "props": {"asset": "solar_system", "shows": "orbits", "step": {"$": "s"}, "day": {"$": "d"}}}}
  {"animate": "d", "from": 0, "to": 687, "over": "line"}
"sizes", the default: 0 the planets to one scale beside the edge of the Sun, 1 their distances to one scale, 2 the Sun as a soccer ball in a street. "orbits", from above: 0 the inner four, 1 all eight (between them it zooms out), 2 whether they ever line up. "falling": 0 why they don't fall into the Sun, 1 how fast each goes, 2 Kepler's third law, all eight on one line. "backward": 0 why Mars goes backward in the sky, from above and from Earth at once, 1 the old wheel on a wheel, and how the loops showed that Earth moves. "made": 0 rock, gas and ice, 1 the disk and why the rocky ones are close in, 2 what meteorites say and what is still open. "pluto": 0 the three tests of 2006, 1 what people still debate. "rest": 0 how empty the asteroid belt is, 1 Halley's comet, 2 where the edge is, with Voyager 1. "planet": one close up, by "planet": mercury, venus, earth, mars, jupiter, saturn, uranus, neptune or pluto.
"day" counts from January 1, 2027, from -82910 (1800) to 8400 (2050), and moves "orbits", "backward" and the comet. Earth goes around in 365, Mars in 687, Jupiter in 4331. For "backward" go from -90 to 130: Mars turns on day 10 and again on day 91. For "orbits" at step 2, day -76542 is the nearest to a line in 250 years, in June 1817. For the comet, -14925 is February 1986. The dates are worked out, and the picture says so: give them as that.
For a child, "sizes" 0 to 2, then a few of "planet". For someone who asks about one planet, go straight to "planet". For a class, "sizes", "orbits", "falling", and "made".
It writes its own titles, names and numbers, so give it the frame and don't label it again.
Say what is missed. No picture holds sizes and distances both, so each says which of them is true. Planets in a line in our sky aren't lined up in space. Falling and orbiting are the same thing. Retrograde is how it looks from a moving Earth, and it has no effect on anyone. An eye would see Neptune pale, and not deep blue. Pluto didn't change, the word did: give both sides, and don't say which is right. Say what is measured, what is the best guess (Jupiter first) and what is open (how far the giants moved, whether the belt was ever full).
For one planet as a part of a scene of your own, use Planet, whose "kind" draws all of these, with Sun and Orbit (guide: figures/things). The Moon is "moon", and Earth's tilt and year are "seasons".
Parts: each planet by name in "sizes", "orbits" and "falling", as "ss.jupiter"; "sizes" "ss.sunSide", "ss.ball", "ss.stops"; "orbits" "ss.sun", "ss.orbitLines", "ss.wedge"; "backward" "ss.sight", "ss.trail", "ss.smallWheel"; "made" "ss.rocky", "ss.gassy", "ss.icy", "ss.disk", "ss.iceLine", "ss.clock"; "pluto" "ss.plutoOrbit", "ss.eris"; "rest" "ss.rocks", "ss.comet", "ss.voyagerMark", "ss.oortCloud"; "planet" "ss.portrait", and on Jupiter "ss.redSpot", on Saturn "ss.ringB".

THE STARS
Stars draws why stars shine, how they live and die, and black holes, from age 8 to a first college course, in nine views by "shows", each by "step", 0 unless given.
  {"add": {"id": "st", "use": "Stars", "props": {"asset": "stars", "shows": "shine", "step": 2, "mass": {"$": "m"}}}}
  {"animate": "m", "from": 1, "to": 15, "over": "line"}
"shine", the default: 0 a star's weight against its heat, 1 how hydrogen becomes helium, 2 what its mass decides, by "mass" in Suns from 0.2 to 30: size, color, light and how long it lasts. "color": 0 real stars by heat, 1 why hotter is bluer, 2 how big stars get. "chart", the one of Hertzsprung and Russell: 0 2,437 real stars, 1 its three crowds, 2 the Sun's life as a path. "sun", the Sun's life: 0 now, 1 a red giant beside today's orbits, 2 a white dwarf. "massive": 0 a great star's shells, 1 its core falls in, 2 a supernova as a curve, 3 what is left. "atoms": 0 the periodic table by where each element was made, 1 what people are made of. "hole": 0 what a black hole is, 1 one in the Sun's place, 2 what isn't known. "seen": 0 the star S2 around a dark point, 1 the pictures of 2019 and 2022, 2 gravitational waves. "far": 0 how old starlight is, 1 the sky from a town, 2 all 5,080 stars an eye can see.
"age" is the Sun's, in billions of years, in "chart" at step 2 and in "sun": 4.58 is now, 10 the end of its hydrogen, 12.17 its largest, 12.42 a white dwarf. It swells only at the end, so go from 11.5 to 12.17 over a line of its own. "year" moves S2, as 2018.4, and the planets in "hole" at step 1: from 2010.4 to 2026.4 is once around, and it is fastest in May 2018.
For a child, "shine" 0, "color" 0 and 2, then "far". For how long the Sun will last, "sun" 0 to 2. For black holes, "hole" 0 and 1, then "seen". For a class, "shine", "chart", "massive", "atoms".
It writes its own titles and numbers, so give it the frame and don't label it again. Stars are on a piece of night in both themes, since their true colors are near white.
Say what is missed. Blue is hotter than red. Large stars live the shortest. The Sun is white from space, won't explode, and has some 5 billion years of hydrogen: say at once that it is very far off. Black holes don't suck things in: with one of the Sun's mass in its place, Earth's orbit would stay. Starlight is old, but nearly every star you can see is still there. Say what is measured, what is worked out by models (the Sun's end, a great star's core), and what is open: whether Earth is taken in, where gold is made, what is inside a black hole.
A supernova is a curve here and never a flash: keep it so in a scene of your own.
For a star in a scene of your own use Sun, whose "color" also takes a heat in kelvins, for the color an eye in space would see: {"color": 3600} is Betelgeuse, 5772 the Sun and 9850 Sirius.
Parts: "shine" "st.core", "st.weight", "st.push", "st.massStar", "st.lifeLine"; "color" each star by name, as "st.sirius"; "chart" "st.nearStars", "st.sunPath", "st.sunHere"; "sun" "st.sunNow", "st.giant", "st.whiteDwarf"; "massive" "st.onion", "st.coreBefore", "st.blastLine", "st.neutronStar"; "atoms" "st.fromGreatStars", "st.fromSmallStars", "st.fromBigBang", "st.fromNeutronStars"; "hole" "st.horizon", "st.withSun", "st.withHole"; "seen" "st.starS2", "st.darkPoint", "st.ringM87", "st.ringOurs", "st.waveLine"; "far" "st.domes".

GALAXIES AND THE BIG BANG
Cosmos draws galaxies and the universe, from age 9 to a first college course, in eight views by "shows", each by "step", 0 unless given.
  {"add": {"id": "co", "use": "Cosmos", "props": {"asset": "cosmos", "shows": "far", "step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 1, "over": "line"}
"home", the default, the Milky Way: 0 from above, 1 from the side, 2 the band it makes in our sky. From 0 to 1 it tips over, so give that a line. "far", a walk outward, each step a scale: 0 the Earth, 1 the Moon, 2 the planets, 3 the nearest stars, 4 our galaxy, 5 the near galaxies, 6 a web of them, 7 the edge of what can be seen. One step a line, or set "out", the power of ten of meters from the window's middle to its side, from 7.1 to 26.7, to go without stops. "kinds": 0 five kinds of galaxy, 1 Andromeda, 2 whether it and the Milky Way will meet, where "t" is billions of years from now: run it from 0 to 8.
"grows": 0 Hubble's own points beside today's, 1 redshift, where "stretch" is how much the light was stretched, 0 to 1.3, 2 the same galaxies seen from two of them, 3 what grows and what doesn't. In 2 and 3 "size", 0.5 to 2, is the universe's size beside today's: animate it from 1 to 1.6. "began": 0 it was everywhere, 1 a time line with how sure each part is. "glow": 0 a real map of the oldest light, 1 that it fits Planck's law, where "kelvins" redraws the law, 2 faint spots becoming a web, with "size" from 0.02 to 1. "dark": 0 Andromeda's turning, where "halo" is how much of its dark matter is counted, 0 to 1, 1 what the universe is made of, 2 that it grows faster and faster, 3 the argument about how fast. "unknown" is what nobody knows.
For a child, "home", "far" a step a line, and "kinds" 0. For a class, "grows", "began", "glow". For college, "dark" too. It writes its own titles and numbers, so give it the frame and don't label it again.
Say what is missed. Nobody has seen the Milky Way from outside. Georges Lemaître worked out from Einstein's theory in 1927 that the universe grows, two years before Hubble's chart, and since a vote of astronomers in 2018 it is called the Hubble-Lemaître law. The Big Bang wasn't an explosion at a place: it was everywhere, and there is no center. Galaxies don't fly through space so much as the space between them grows, and things held together don't grow. Looking far is looking back. That the universe grows and began hot is as sure as science gets; what came before the first instant isn't known.
Dark matter and dark energy are names for what is missing. Give the evidence, say that nobody knows what they are, and take no side on the two numbers in "dark" 3, nor on whether dark energy changes: that hint is not yet a finding. Don't promise that Andromeda will hit us: it is about even. If someone asks what was there before, or who started it, say that science doesn't know, and leave room for what they believe.
For one star's life and black holes, Stars, above; the planets, SolarSystem; the Earth's own story, "history of the earth".
Parts: "home" "co.milkyWay", "co.theSun", "co.armNames", "co.wholeSky"; "far" "co.theEarth", "co.theMoon", "co.thePlanets", "co.nearStars", "co.homeGalaxy", "co.nearGalaxies", "co.theWeb", "co.theEdge"; "kinds" "co.elliptical", "co.lenticular", "co.spiral", "co.barred", "co.irregular", "co.andromeda", "co.falling", "co.odds"; "grows" "co.hubbles", "co.todays", "co.there", "co.fromOne", "co.fromOther", "co.growing"; "began" "co.patchNow", "co.patchFog", "co.atHelium", "co.atGlow", "co.atGalaxies", "co.atToday"; "glow" "co.glowMap", "co.law", "co.glowPoints", "co.web"; "dark" "co.turning", "co.starsOnly", "co.withHalo", "co.ordinary", "co.darkMatter", "co.darkEnergy", "co.supernovae", "co.speeding", "co.byGlow", "co.byCepheids".

FORCES AND MOTION
Forces draws how and why things move, by Newton's laws, from age 9 to a first college course, in eight views by "shows", each by "step", 0 unless given.
  {"add": {"id": "fo", "use": "Forces", "props": {"asset": "forces", "shows": "keep", "t": {"$": "t"}}}}
  {"animate": "t", "from": 0, "to": 11, "over": "line"}
"keep", the default: 0 one puck on concrete, on ice and in space, 1 their speeds as lines, 2 why a car needs its engine. "push": 0 one push on three masses, 1 speed, velocity and acceleration, on a bend. "pairs": 0 a swimmer off a wall, 1 a rocket, 2 a book on a table. "fall": 0 a hammer and a feather, in air and without, 1 how fast a person, a cat and an ant fall at most, 2 why the speed stops growing. "weight": 0 one person on the Earth, the Moon and Jupiter, 1 gravity at the Space Station, 2 why astronauts float. "gravity": 0 the pull between any two things, 1 by distance, 2 Newton's cannon. "friction": 0 close up, 1 it holds and then slides, 2 a wheel, and how far cars slide. "crash": 0 the same stop in less time or more, 1 a seat belt.
Everything moves by the laws, so animate what the picture is of. "t" is seconds in "keep" 0 and 1 (to 12), "push" 0 (to 2) and 1, and "fall" (0 to 1, and on to 3.6 for the feather; 0 to 15 at steps 1 and 2), and minutes in "weight" 2, where 93 is once around. "push" is the push on the carts in newtons. "pull", 0 to 80, is the pull on the block: it lets go past 49. "height" is kilometers up in "weight" 1, "far" is Earth's radii in "gravity" 1, "speed" is the cannon's, from 2 to 12: 6.7 goes around and 9.5 away. "stop" is seconds in "crash" 0, from 0.02 to 0.2.
For a child, "keep" 0, "fall" 0, then "weight" 2. For a class, "keep", "push", "pairs", "gravity". For why things fall, "fall" 0 and "gravity" 0.
It writes its own titles and numbers, so give it the frame and don't label it again. Arrows are to the scale each picture gives: blue is a pull, red a push, green a grip, orange a speed.
Say what is missed. Motion needs no push to go on; a push changes it. The two halves of a pair are on different things, so they never cancel, and a book's weight and the table's push are not a pair. Heavy things don't fall faster, but for the air. There is gravity at the Space Station: astronauts float because they are falling. Talk of a crash calmly: it is a test dummy, and no one is hurt.
For a motion of your own, work it out in a param rather than by eye: a falling thing is 4.9 times the time times itself, in meters, and "integral" (guide: motion) adds up a speed. Plot draws a graph beside it. For planets, "falling" in SolarSystem and "hole" in Stars go on from "gravity".
Parts: "keep" "fo.onGround", "fo.onIce", "fo.inSpace"; "push" "fo.cart1", "fo.cart2", "fo.cart4", "fo.velocity", "fo.turning"; "pairs" "fo.swimmer", "fo.onWall", "fo.onSwimmer", "fo.rocket", "fo.gas", "fo.book", "fo.tablePush", "fo.bookWeight", "fo.onEarth"; "fall" "fo.inAir", "fo.noAir", "fo.fallingPerson", "fo.fallingCat", "fo.fallingAnt", "fo.diver", "fo.airPush"; "weight" "fo.moonWeight", "fo.station", "fo.floater"; "gravity" "fo.earthPullsYou", "fo.youPullEarth", "fo.shotLine"; "friction" "fo.touches", "fo.rubber", "fo.tire"; "crash" "fo.change", "fo.withBelt", "fo.withoutBelt".

HEAT AND TEMPERATURE
Heat draws the states of matter and how heat moves, from age 8 to a first college course, in seven views by "shows", each by "step", 0 unless given.
  {"add": {"id": "he", "use": "Heat", "props": {"asset": "heat", "shows": "states", "step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 2, "over": "line"}
"states", the default, one box of particles: 0 solid, 1 liquid, 2 gas. "melting": 0 a kilogram of ice warmed to steam, 1 where the heat goes while the thermometer stands still, 2 boiling on a mountain. "measure": 0 a hot cup and a cool lake, 1 what a thermometer does. "moves": 0 along a spoon, 1 rising water, 2 across empty space, 3 why metal feels colder than wood. "ice": 0 why it floats, 1 a pond in winter. "scale": 0 absolute zero and up, in °C and °F, 1 from empty space to the middle of the Sun. "evens": 0 a hot block and a cold one, 1 why heat goes that way.
The box runs by itself: turn "temperature" from 0 to 100 and it melts near 36 and boils near 68. That is its own scale, not degrees. Give the turn a whole line, then let "t" run from 0 to 10 to watch it stay there:
  {"set": "he", "props": {"shows": "states", "step": 1, "temperature": {"$": "h"}, "t": {"$": "t"}}}
"heat" is kilojoules in "melting" 0, 0 to 3,092: it melts from 42 to 375 and boils from 794 to 3,051. "height" is meters up in "melting" 2, to 8,848. "t" is minutes in the soup in "moves" 0 (to 10), seconds in the water in "measure" 1 (to 30), 0 to 100 in "evens" 0, and seconds for flames, steam and the turning water.
For a child, "states" 0 to 2, then "ice". For a class, "melting", "moves", "measure". For why coffee cools, "evens". It writes its own titles and numbers, so give it the frame and don't label it again.
Say what is missed. Temperature is how hard the particles jiggle, and heat is energy on its way from hot to cold, so a cool lake can have taken far more heat than a hot cup. While ice melts or water boils it gets no hotter. Cold isn't a thing that flows: a cold block draws heat out of you. The particles themselves don't melt or swell; they only move and stand farther apart. Call the box a model.
The bar about burns is in every "melting" step, because there is boiling water. Leave it in view, and say no more about treatment than it does.
Water going around the Earth, with evaporation outdoors, is WaterCycle. A thundercloud, warm damp air rising, and the Earth's own balance of sunlight and infrared are Storms and Climate (figures/climate). A star's heat is Stars.
Parts: "states" "he.box", "he.solid", "he.liquid", "he.gas"; "melting" "he.heatNow", "he.iceMelts", "he.waterBoils", "he.jar", "he.toMelt", "he.toBoil", "he.upHigh", "he.boilsNow", "he.burnHelp"; "measure" "he.cup", "he.lake", "he.reader"; "moves" "he.metalSpoon", "he.woodSpoon", "he.warmUp", "he.sinksLeft", "he.sunlight", "he.infrared", "he.metalBlock", "he.woodBlock"; "ice" "he.floatingIce", "he.asIce", "he.asWater", "he.pond", "he.heaviest"; "scale" "he.absoluteZero", "he.coldestAir", "he.lavaIs", "he.lightningIs", "he.sunCore"; "evens" "he.hotBlock", "he.coolerBlock", "he.waysBars".

FOOD CHAINS AND WEBS
FoodWeb draws who eats whom, from age 8 to high school, in five views by "shows", each by "step", the first unless given.
  {"add": {"id": "fw", "use": "FoodWeb", "props": {"asset": "food_web", "shows": "web", "step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 4, "over": "line"}
"chain", the Serengeti: 0 grass, 1 the zebra that eats it, 2 the lion that eats the zebra, 3 which way an arrow points. "web", from there link by link: 0 the chain, 1 giraffe and elephant, 2 wildebeest and gazelle, 3 the cheetah, 4 the leopard, a baboon and a mouse, 24 links in all. "energy", one spring in Florida: 0 what its plants take in, 1 what plant-eaters get, 2 hunters, 3 top hunters, 4 why "ten percent" is a rough rule. "soil": 0 dung and dead grass, 1 who eats them, 2 nutrients back to the roots, 3 heat leaving. "missing", sea otters, urchins and kelp at one island in Alaska: 0 1987, 1 1997, 2 2000, 3 2008, 4 how sure it is.
For a child, "chain" a step a line, then "web". For a class, "energy" and "missing" too: run "missing" from 0 to 1 in one line and say what each does as it moves.
It writes its own titles, names and numbers, so give it the frame and don't label it again.
Say what is missed. The arrow means "is eaten by" and points to the eater; it isn't who chases whom. A hunter isn't at the top because it is strong: there is too little left to feed another on it. Decomposers eat too, and most of what plants make goes to them and not to a zebra. Matter goes around, energy doesn't.
Every link in "web" is from one study, which left out birds and insects. "Ten percent" is a rule of thumb: here it was 16, 11 and 5, and over many studies about 6, with 1.5 on land. Otters, urchins and kelp are among the best-shown cases, but around an island off California the same was weaker, and why Alaska's otters went, likely killer whales, is debated. Other famous cases are debated more, so name none as settled.
An animal alone is its own drawing; the cycles are "carbon_cycle" and "nitrogen_cycle", and rot up close "compost_heap".
Parts: "fw.grass", "fw.zebra", "fw.lion", "fw.sun"; "web" "fw.giraffe", "fw.elephant", "fw.wildebeest", "fw.gazelle", "fw.cheetah", "fw.leopard", "fw.baboon", "fw.mouse", "fw.bush", "fw.thornTree", and a link by its two, "fw.zebraToLion"; "energy" "fw.plants", "fw.plantEaters", "fw.hunters", "fw.topHunters"; "soil" "fw.dung", "fw.deadGrass", "fw.dungBeetle", "fw.termites", "fw.fungi", "fw.bacteria"; "missing" "fw.otters", "fw.urchins", "fw.kelp".

ECOSYSTEMS AND BIOMES

Biomes draws what an ecosystem is, the world's biomes and biodiversity. "shows" picks the picture and "step" goes through it, at rest on whole numbers; left out, it is all there.
  {"add": {"id": "bm", "use": "Biomes", "props": {"asset": "biomes", "shows": "world", "step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 1, "at": "chart", "over": "line"}
"pond" (as it comes), an ecosystem: 0 what lives there; 1 the place, and how each changes the other. "without", a real finding at ponds in Florida: 0 with fish; 1 without, where more dragonflies mean fewer bees and fewer seeds on the bank. How many are drawn shows the direction; give no numbers. "sizes", a log, a pond, a forest and a biome, one more a step, 0 to 3: an ecosystem has no set size and no sharp edge.
"chart", one real place in each of eight biomes, its warmth and rain measured: 0 Manaus, rainforest; 1 Bamako, savanna; 2 Tucson, desert; 3 Marseille, Mediterranean scrub; 4 Bismarck, grassland; 5 Białystok, temperate forest; 6 Fairbanks, taiga; 7 Utqiagvik, tundra. Move it a place at a time: the ring crosses the chart, and what grows changes.
"world", the land as 2,932 tiles of one area on an equal-area map: 0 the map, with each biome's share; 1 every tile moved to its own warmth and rain. Animate it. "bands", why they run in bands: 0 the map and how warm it is; 1 rain by latitude; 2 air rising at the equator and sinking near 30 degrees. "mountain", Arizona's Santa Catalinas: 0 desert to firs; 1 as going north.
"sea": 0 the zones by light and depth, to scale; 1 who lives there; 2 of 100 parts of the room for life, 94 are dark sea.
"measure", biodiversity: 0 genes, species, ecosystems; 1 two places with four kinds each; 2 how evenly they share it. "species": 0 about 2 million named; 1 estimates of several million; 2 with microbes, billions or more. "trees": 0 kinds of tree by continent; 1 three ideas of why the tropics have most, none agreed.
"change", one more a step, 0 to 3: insects in German reserves, the world's trees, the Great Barrier Reef in 2016, and humpback whales coming back. Say the place, the year and how sure each is, as the picture does, and take no side on what to do.
Biomes blend into one another, and people farm and build over much of each: the map shows what would grow. Animals are the biome's, and not that town's.
Who eats whom is FoodWeb's, above; where rain comes from, WaterCycle's (figures/planet); bare ground becoming forest, Succession's, below; how a reef is built, CoralReef's; the cycles of carbon and nitrogen, those drawings'.
Parts: "pond" "bm.living", "bm.place" (1); "without" "bm.fishIn", "bm.fishOut" (1); "sizes" "bm.smallest", "bm.pondToo", "bm.woodToo", "bm.widest", in turn; "chart" "bm.marker", "bm.places"; "world" "bm.tiles", "bm.shares"; "bands" "bm.tileMap", "bm.rainByBand" (from 1), "bm.air" (2); "mountain" "bm.slopeBands", "bm.measuredAt", "bm.alike" (1); "sea" "bm.zones", "bm.divers" (from 1), "bm.roomFor" (2); "measure" "bm.levels" (0), "bm.twoPlaces" (from 1); "species" "bm.named", "bm.middleEstimate" (from 1), "bm.mostEstimate" (2); "trees" "bm.byContinent", "bm.why" (1); "change" "bm.insectsLeft", "bm.leftStanding", "bm.reefsLeft", "bm.cameBack", in turn.

HUNTER AND PREY, RISING AND FALLING
PredatorPrey draws why snowshoe hares and lynx go up and down together, from age 10 to high school, in five views by "shows", each by "step", the first unless given.
  {"add": {"id": "pp", "use": "PredatorPrey", "props": {"asset": "population_cycle", "step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 1, "over": "line"}
"cycle", one real turn in the Yukon: 0 few of both, 1 more hares feed more lynx, 2 more lynx eat more hares, 3 fewer hares starve lynx, 4 the hares come back. "lag", 27 years: 0 the two lines, 1 the lynx peak a year later, 2 why. "furs", the Hudson's Bay Company's skins: 0 the record, 1 why skins aren't animals, 2 what else is wrong with it, 3 what it does show. "model", Lotka and Volterra: 0 two rules in words, 1 the same as equations, 2 to 3 once around the loop, 4 what is left out. "fences", four plots: 0 left alone, 1 hunters kept out, 2 food added, 3 both, 4 how sure it is.
For a child, "cycle", a step a line. For a class add "lag" and "fences"; "model" is for high school. Between steps the animals, the dots and the numbers move together, so give each step a line of its own.
It writes its own titles, names and numbers, so give it the frame and don't label it again.
Say what is missed. The lynx's peak comes after the hares', since hares must be plenty first and lynx starve only once they are gone. The furs are animals sold, not counted, and the famous chart joins hares and lynx from different parts of Canada, so take no lag from it. The model isn't the reason: it shows that two rules are enough to make a cycle, and real hares have more than two.
How sure: that being hunted drives the fall is well shown, by coyotes, owls and hawks as well as lynx. Hares cycle on an island with no lynx. With both food added and hunters kept out there were 11 times the hares, but from one plot. How much food matters is still debated, so don't give "lynx eat the hares" as the whole story.
Each animal alone is "snowshoe_hare" or "canada_lynx"; who eats whom is "food_web"; one kind and what limits it is PopulationGrowth, below.
Parts: "pp.hares", "pp.lynx", "pp.causes", "pp.haresLine", "pp.lynxLine"; "lag" "pp.lag"; "model" "pp.haresRule", "pp.lynxRule", "pp.now", "pp.loop"; "fences" "pp.leftAlone", "pp.fenced", "pp.fed", "pp.both".

HOW POPULATIONS GROW
PopulationGrowth draws how a number of living things grows and what stops it, from age 10 to high school, in seven views by "shows", each by "step", the first unless given.
  {"add": {"id": "pg", "use": "PopulationGrowth", "props": {"asset": "population_growth", "step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 1, "over": "line"}
"doubling", harmless bacteria in a dish, each one drawn: 0 one, 1 five hours, 2 nine hours, 3 the same count on a log scale, 4 if it went on. "limits", the same with room and food running short: 0 plenty, 1 births fall and deaths rise, 2 where they meet, the carrying capacity, 3 it moves, 4 overshoot. "reindeer", St. Matthew Island: 0 the counts, 1 the story as told, 2 what is disputed. "ages": 0 a crowd where couples have four children, 1 now two, 2 thirty years on, 3 after 65, 4 the world. "people": 0 the world since 1700, 1 growth slowing, 2 Sweden since 1750, 3 four countries, 4 how far off past projections were, 5 the newest. "equations": 0 doubling, 1 the logistic, 2 fastest in the middle, 3 what is left out. "strategies": 0 many young or few, 1 both can hold steady, 2 why r and K is too simple.
In "doubling", in "limits" to 2 and in "ages" the step moves the hours or years, so animate it over a line. In "limits", "time", 0 to 100, plays the 24 hours at any step, as for 3 and 4:
  {"set": "pg", "props": {"shows": "limits", "step": 4, "time": {"$": "t"}}}
  {"animate": "t", "from": 0, "to": 100, "over": "line", "ease": "linear"}
For a child, "doubling" 0 to 2 and "limits" 0 to 2. For a class add "reindeer", "ages" and "people"; "equations", and 3 of "doubling", are for high school. It writes its own titles, names and numbers, so give it the frame and don't label it again.
Say what is missed. Doubling isn't slow first and fast later: it is the same all the way. Carrying capacity is no wall but where births and deaths are equal, and it moves. Overshoot comes from a limit felt late. And births falling to two for each couple doesn't stop growth for decades, since the young are many.
How sure: the reindeer are the famous case, and how much was hunger and how much one hard winter is disputed, so don't tell it as proof. The bacteria and the crowd of "ages" are made up; the herd, the countries, the world and the projections are real.
On people, give the numbers and take no side: growth has slowed since the 1960s, as women have fewer children. Blame no country, call no number of people too many or too few, and give a projection as the UN's, with the year it was made.
Two kinds that hold each other down are PredatorPrey, above. A germ using up the people it can reach is Epidemic (figures/viruses). How one cell divides is Cell with "divide".
Parts: "pg.dish", "pg.cells", "pg.newest"; "limits" "pg.birthsRule", "pg.deathsRule", "pg.holdsAt" and "pg.meet" (from 2); "reindeer" "pg.herdCounts", "pg.herdYoung" (2); "ages" "pg.ageShape", "pg.parentAges", "pg.crowdLine", "pg.bornAndDied"; "people" "pg.worldCount", "pg.growthRate", "pg.sweden", "pg.countries", "pg.projections", "pg.newestUN"; "strategies" "pg.salmon", "pg.elephant". Anchors "firstCell", "lineEnd", "herdPeak", "parents".

THE GREENHOUSE EFFECT AND CLIMATE CHANGE
Climate draws both, from age 10 to high school, in seven views by "shows", each by "step", the first unless given.
  {"add": {"id": "cl", "use": "Climate", "props": {"asset": "climate_change", "step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 1, "over": "line"}
"effect": 0 no greenhouse gases, 1 with them, 2 where heat goes, 3 twice the carbon dioxide, 4 settled again, 5 what it is not. "gases": 0 air, 1 why nitrogen and oxygen don't count, 2 each one's share, 3 what was added. "measured": 0 carbon dioxide since 1958, 1 for 800,000 years, 2 temperature, 3 sea level, 4 sea ice. "causes", how it is known to be people: 0 carbon-13, 1 the high air cools, 2 the sun, 3 natural causes alone. "feedbacks": 0 two of them, 1 how much each, 2 in all. "paths", to 2100: 0 the IPCC's five, 1 by what is given off, 2 the next 20 years. "differs": 0 weather and climate, 1 land, sea and Arctic, 2 what is settled and what is open.
For a child, "effect" to 4 and "measured" 0 and 2. In "effect" the flows, the thermometer and the numbers move with the step. It writes its own titles, names and numbers, so give it the frame and don't label it again.
Say what is missed. The heat isn't trapped for good: the ground warms until as much leaves as comes in. It works by infrared and not as glass does, and the ozone hole is another matter.
Give each number with its year and whose it is, as the picture does, and say how sure it is. Say what follows from what people do, and not what they should do: take no side on policy, blame no country, neither frighten nor play it down. A path is no forecast.
Where the carbon comes from and goes is CarbonCycle (figures/earth).
Parts: "effect" "cl.sunlight", "cl.gasLayer", "cl.fromGround", "cl.backAgain", "cl.ways" (2); the rest by view, as "cl.warmed", "cl.withAndWithout", "cl.fivePaths". Anchors "groundTop", "gasMiddle", "latest".

STORMS
Storms draws thunderstorms, tornadoes and hurricanes, from age 8 to high school, in eight views by "shows", each by "step", the first unless given.
  {"add": {"id": "st", "use": "Storms", "props": {"asset": "storms", "shows": "thunder", "step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 1, "over": "line"}
"rise", the engine of them all: 0 warm, damp air, 1 a cloud begins, 2 heat from making drops drives it on, 3 the same air dry. "thunder": 0 growing, 1 full grown, 2 dying. "lightning": 0 hail and crystals bump, 1 charge in layers, 2 lightning, 3 thunder, 5 seconds a mile. "tornado": 0 rolling air, 1 the storm turns, 2 a tornado, 3 two of ten. "hurricane": 0 cut through, 1 over land, 2 from above, north and south, 3 categories, 4 storm surge. "forecast": 0 the cone, 1 how wide the storm is, 2 how far off forecasts were. "climate": 0, what the IPCC says. "safety": 0 thunder, 1 tornado, 2 hurricane.
"rise", "thunder", "lightning", "tornado" and the first step of "hurricane" move with the step, so animate it over a line. For a child, "thunder", "lightning" from 1 and "safety". It writes its own titles, names and numbers, so give it the frame and don't label it again.
Lightning is drawn once and stays. Never make it flash, pulse or blink, or repeat it: flashing can set off a seizure.
Say what isn't settled, as it does: how charge parts, how a flash starts, and why one storm makes a tornado and the next doesn't. Say that a category is wind alone and that water does most of the harm, and that the cone is where the middle may go and not how wide the storm is.
Keep calm: hurt no one, wreck no town, and give no death counts unless asked. What to do first stands in a red bar in each storm's view. If someone may be in a storm now, give what to do first, from "safety", and send them to their own weather service.
Why it warms is Climate, above. Where rain comes from and goes is WaterCycle (figures/planet). Monsoons are Seasons (figures/planet). Seizures draws a seizure.
Parts: "st.stormCloud", "st.updraft", "st.sinkingAir", "st.bolt", "st.sound", "st.funnel", "st.cutThrough", "st.mayGo", "st.surge", by view. Anchors "struck", "calmMiddle", "inFiveDays".

ELECTRICITY
Electricity is the lesson, from age 9 to a first college course, in eight views by "shows", each by "step", the first unless given. A schematic of your own is a Circuit (diagrams/circuits), for after it.
  {"add": {"id": "el", "use": "Electricity", "props": {"asset": "electricity", "shows": "circuits", "step": {"$": "s"}, "time": {"$": "t"}}}}
  {"animate": "s", "from": 0, "to": 1, "over": "line"}
  {"animate": "t", "from": 0, "to": 100, "over": "line", "ease": "linear"}
"moves": 0 free electrons in metal, 1 the drift, 2 an hour's drift, 3 why the lamp lights at once. "ohm": 0 a circuit beside a loop of water, 1 twice the volts, 2 twice the ohms, 3 where water misleads. "battery": 0 a fresh cell, 1 zinc gives electrons, 2 copper takes them, 3 run out. "circuits": 0 switch open, 1 closed, 2 two in series, 3 two in parallel, 4 one taken out of each. "usedUp": 0 what two meters will show, 1 the same, 2 what the bulb takes. "static": 0 even, 1 rubbed, 2 on a wall, 3 a spark. "grid": 0 the long way, 1 why high voltage, 2 alternating current. "safety": 0.
"time", 0 to 100, moves the electrons, each current as fast as it is against the others: play it over a line in "moves", "ohm", "circuits" and "usedUp". In "battery" the step moves them.
For a child, "circuits", "static" and "safety". Before "usedUp" 1, ask, and leave a pause. It writes its own titles, names and numbers, so give it the frame and don't label it again.
Say what is missed. Current isn't used up: as much leaves a bulb as goes in, and what it takes is energy. Electrons creep, and it is the push that is fast. A dead battery is out of push, and not of electrons. Say where the picture of water ends when you use it.
Nothing flashes: bring a bulb on over a line, and never blink, pulse or repeat one.
Experiments are for batteries, never a wall outlet. If someone may be in danger now, give "safety" first and tell them to call for help.
Lightning is Storms (figures/climate). Electricity in the body is the neuron and the heart's conduction, and in a fish the electric eel. Magnets, motors and generators are Magnetism, below.
Parts: "el.metal", "el.waterLoop", "el.zincCopperCell", "el.single", "el.inARow", "el.sideBySide", "el.meter1", "el.hill", "el.balloon", "el.spark", "el.longWay", by view. Anchors "onlyBulb", "betweenThem".

MAGNETS, MOTORS AND GENERATORS
Magnetism is the lesson, from age 9 to a first college course, in eight views by "shows", each by "step", the first unless given.
  {"add": {"id": "mg", "use": "Magnetism", "props": {"asset": "magnetism", "shows": "motor", "step": {"$": "s"}, "time": {"$": "t"}}}}
  {"animate": "s", "from": 0, "to": 1, "over": "line"}
  {"animate": "t", "from": 0, "to": 100, "over": "line", "ease": "linear"}
"magnet": 0 pull and push, 1 cut in two and in four, 2 iron filings turn, 3 field lines and compasses, 4 two magnets. "iron": 0 patches that point every way, 1 a magnet lines them up, 2 heat and knocks, 3 why not copper or aluminum, 4 how far "spinning electrons" goes. "earth": 0 a compass, 1 the pole in the north is a south pole, 2 the pole wanders, 3 the field has flipped. "current": 0 a wire above a compass, 1 the current on, 2 a coil, 3 an electromagnet. "motor": 0 pushed around, 1 stuck upright, 2 the current swaps, 3 it keeps turning. "generator": 0 turned by hand, 1 back and forth, 2 the grid. "induction": 0 a magnet at rest in a coil, 1 through it, 2 twice as fast. "safety": 0.
"time", 0 to 100, turns the loop once around in "motor" at step 3 and in "generator", and moves the magnet through the coil in "induction" from step 1. Play it over a long line, and never fast. Elsewhere the step does the moving.
For a child, "magnet", "earth" 0 and 1, and "safety". Motor and generator are one machine in one place: show one and then the other, and say which goes in and which comes out. It writes its own titles, names and numbers, so give it the frame and don't label it again.
Say what is missed. Lines are a way to draw a field, and there are no threads. Most metals aren't pulled, and copper and aluminum aren't. The Earth has no bar inside it. A strong magnet at rest in a coil makes nothing: it's the change that counts. Don't say that electrons spin like tops: it is a name, and why iron's atoms hold each other in line takes quantum mechanics.
If a child may have swallowed a magnet, give "safety" first and tell them to go to an emergency room now.
Current and batteries are Electricity, above. How birds use the Earth's field is Migration, the sea floor's magnetic stripes are Plates "found", and the magnet in a hospital is the MRI scanner.
Parts: "mg.filings", "mg.field", "mg.patches", "mg.metals", "mg.barInside", "mg.wanders", "mg.oersted", "mg.bolt", "mg.machine", "mg.ring", "mg.moved", "mg.meter", by view.

SIMPLE MACHINES, WORK AND ENERGY
Machines is the lesson, from age 8 to a first college course, in nine views by "shows", each by "step", the first unless given.
  {"add": {"id": "mc", "use": "Machines", "props": {"asset": "simple_machines", "shows": "pulley", "step": {"$": "s"}, "time": {"$": "t"}}}}
  {"animate": "s", "from": 0, "to": 1, "over": "line"}
  {"animate": "t", "from": 0, "to": 100, "over": "line"}
"trade", the one idea: a stone on a plank, 0 the pivot in the middle, 1 closer, 2 closer still. "lever": 0 a seesaw, 1 a crowbar, 2 scissors, 3 a forearm, which trades the other way. "ramp": 0 a wheelchair ramp, 1 a wedge, 2 a paper ramp wound into a screw, 3 a bolt. "wheel": 0 a crank over a well, 1 a bicycle's low gear, 2 its high gear. "pulley": 0 one rope, 1 two, 2 four. "losses": 0 a real pulley, 1 what real machines give back. "energy": 0 a roller coaster with no rubbing, 1 with it, 2 a pendulum. "forms": 0 kinds of energy, 1 how much is in real things. "power": 0 the same stairs walked and run.
"time", 0 to 100, works the machine: it lifts, turns, winds or swings once, by the law it goes by. Play it over a line, "ease": "linear" for "energy" and "power", whose speeds are real. 60 unless given.
The rectangles are force times distance: the load's and yours, always the same area. Point to them each time the step changes.
For a child, "trade", "lever" 0 and 1, "pulley" and "energy" 0. It writes its own titles, names and numbers, so give it the frame and don't label it again.
Say what is missed. A machine saves force and never work. Gears don't add work either. Energy isn't used up: it ends as heat, where we can't use it. In everyday talk holding a heavy bag still is work, and here it isn't, since nothing moves.
What a force is, and how friction works, is Forces. The body's joints and muscles are in figures/anatomy, and how cells get their energy is "cellular_respiration" and "atp".
Parts: "mc.plank", "mc.pivot", "mc.sameWork", "mc.seesaw", "mc.crowbar", "mc.scissors", "mc.forearm", "mc.incline", "mc.wedge", "mc.thread", "mc.crank", "mc.chain", "mc.rope", "mc.givesBack", "mc.car", "mc.adding", "mc.pendulum", "mc.stairs", by view.

ECOLOGICAL SUCCESSION

Succession draws the ground below a glacier in China, Hailuogou, that the ice has left bare since 1890: six places in a row from the ice to the oldest, cut open to their soil, each as it was found to be at its age. As "course" runs, the ice draws back past them and each starts in its turn, so the last count shows every stage side by side. "course": 0 is 1890, bare rock and grit; 1, 1930, the first place 40 years on; 2, 1958; 3, 1970; 4, 1980; 5, 2000; 6, 2015, places bare for 15, 35, 45, 57, 85 and 125 years.
  {"add": {"id": "land", "use": "Succession", "props": {"asset": "ecological_succession", "course": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 6, "at": "retreats", "over": "line"}
Tell what each stage does for the next, not only the order. Ground-up rock has no nitrogen. Moss and milk vetch come first, then sea buckthorn: bacteria in the roots of the last two fix nitrogen from the air. Their leaves rot to soil, 0.8 cm at 15 years and 9 at 125, and its nitrogen goes from under half a gram to nearly 500 under a square meter, a dot for every 10. That feeds poplars, which overtop the sea buckthorn and shade it to death; firs come up in the poplars' shade and replace them. So each stage can end itself. This is primary succession, from bare rock; after a fire or on an old field the soil is there already, and it goes faster: secondary succession. Say that it isn't a ladder every place climbs: the order is read from places of different ages, and plots in Alaska watched for a century kept to no fixed one. Plants' heights are not to one scale.
Parts: "land.glacier", "land.till", "land.boulders", "land.moss", "land.milkVetch", "land.seaBuckthorn", "land.roots", "land.nodules", "land.nitrogenFromAir", "land.poplars", "land.deadBuckthorn", "land.firs", "land.fallenPoplar", "land.shade", "land.litter", "land.humus", "land.nitrogen".

PLATES, EARTHQUAKES AND VOLCANOES
If the ground may be shaking now, say first: drop to hands and knees, cover your head and neck, under a sturdy table if one is near, and hold on until it stops. By the sea, go to high ground as soon as it stops, without waiting for a warning. Then draw, with "act".
Plates draws why the ground moves. "shows" is "plates" (as it comes), "inside", "moves", "borders", "quake", "magnitude", "tsunami", "volcano", "found" or "act"; "step" goes through each, a line to a step.
  {"add": {"id": "pt", "use": "Plates", "props": {"asset": "plate_tectonics", "shows": "quake", "step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 1, "over": "line"}
"plates", 0 to 2: borders; speeds, about a fingernail's; where strong earthquakes begin. "inside", 0 to 3: the layers to scale; an earthquake's waves after 7 minutes and after 22; the mantle creeping. "moves", 0 to 2: one cut from the Pacific to Africa, now, in 5 and in 10 million years. "borders", 0 to 3: Iceland, Chile, the Himalaya, California. "quake", 0 to 3: stuck, bent, slipped, waves. "magnitude", 0 to 2. "tsunami", 0 to 2: the floor lifts, out at sea, at the coast. "volcano", 0 to 2, why rock melts: less weight at a ridge, water over a sinking plate, more heat at a hot spot; for an eruption draw Volcano, below. "found", 0 to 3: coasts, fossils, why Wegener wasn't believed, stripes. "act", 0 to 2: drop, cover, hold on, every word there throughout.
The mantle is solid rock that creeps: never say that plates float on magma. Nobody can say the day of an earthquake. Keep it calm: shake nothing, and give no number of deaths unasked. Parts people ask for: in "plates" "pt.plateBorders"; in "inside" "pt.earthLayers", "pt.quakeWaves" (from 1); in "moves" "pt.movingPlates", "pt.meltRises"; in "quake" "pt.faultLine", "pt.spreading" (3); the rest are in the library's entry.

HOW A VOLCANO ERUPTS
If a volcano may be erupting near someone now, say first: leave at once if told to, by the way the authorities say; stay out of valleys, and go up to high ground if a mudflow may be coming; otherwise stay in, out of the ash. In danger, call the local emergency number. Then draw, with "act".
Volcano draws how a volcano erupts. "shows" is "inside" (as it comes), "gas", "kinds", "sticky", "shapes", "reach", "watch", "cooling" or "act"; "step" goes through each, a line to a step.
  {"add": {"id": "vo", "use": "Volcano", "props": {"asset": "volcano", "shows": "inside", "step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 1, "over": "line"}
"inside", 0 to 3: quiet, magma rises, it erupts, a new layer. "gas", 0 to 3: bubbles by depth, beside a bottle being opened. "kinds", 0 to 2: the same steps in Kīlauea's runny magma and the sticky magma of Mount St. Helens. "sticky", 0 to 4: silica, heat and water changed one at a time. "shapes", 0 to 3: a shield, a cone of layers, a caldera, a cinder cone, to one scale. "reach", 0 to 3: lava, hot flows, mudflows, ash. "watch", 0 to 2: the signs, when they worked, how they fool. "cooling", 0 to 2: Pinatubo. "act", 0 to 2: what to do, every word there throughout.
The water dissolved in magma makes it runnier, and as steam it bursts it: say both. A magma chamber is mostly crystals, no lake of fire. Lava is the slowest thing that comes out. Never say that an eruption can always be foreseen. Keep it calm, and give no number of deaths unasked. Parts people ask for: in "inside" "vo.magmaChamber", "vo.magmaPipe" (the conduit), "vo.oldLayers", "vo.comesOut" (2); in "gas" "vo.magmaFroth"; the rest are in the library's entry.

ROCKS AND FOSSILS
Rocks draws how rocks form, and how a fossil does. "shows" is "kinds" (as it comes), "cycle", "ways", "crystals", "layers", "clock", "fossil", "traces" or "minerals"; "step" goes through each, a line to a step.
  {"add": {"id": "rk", "use": "Rocks", "props": {"asset": "rock_cycle", "shows": "cycle", "step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 1, "over": "line"}
"kinds", 0 to 2: igneous, sedimentary, metamorphic, two of each up close. "cycle", 0 to 4: one piece as granite, in the open, sandstone, quartzite, magma. "ways", 0 to 2: the usual circle, then every other way. "crystals", 0 to 2: they start, grow and meet, slowly and fast. "layers", 0 to 3: the Grand Canyon from its oldest rock to its river. "clock", 0 to 4: half-lives, 400 atoms. "fossil", 0 to 3: a fish sinks, is buried, turns to stone, is found. "traces", 0 to 2: shells, prints, wood, amber; how few bodies; how few species. "minerals", 0 to 4: what one is, then what a fingernail, a coin, a knife and a steel nail scratch.
After "cycle" show "ways": it is no circle with one way around. Carbon-14 dates what has lived, to about 50,000 years, never rocks or dinosaurs. What share of species left fossils is a rough guess: say so. For dinosaurs, mass extinctions and the Cambrian explosion draw their own. Parts people ask for: in "crystals" "rk.coolsSlowly", "rk.coolsFast"; in "layers" "rk.levelLayers" (2), "rk.tiltedLayers" and "rk.cutThrough" (1); in "fossil" "rk.theFish", "rk.theBones" (1); the rest are in the library's entry.

HOW OLD THE EARTH IS
EarthHistory draws the Earth's age and its story. "shows" is "age" (as it comes), "guesses", "squares", "story", "continents", "names" or "next"; "step" goes through each, a line to a step.
  {"add": {"id": "eh", "use": "EarthHistory", "props": {"asset": "earth_history", "shows": "squares", "step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 1, "over": "line"}
"age", 0 to 3: the oldest rock, the oldest grains, lead in meteorites, the Earth's lead. "guesses", 0 to 2: Kelvin's sum, what he missed, uranium. "squares", 0 to 2: 4,540 squares of a million years; the last opened, in thousands of years; its last, in years. "story", 0 to 8: melted rock, the Moon, oceans, life, oxygen, snowball Earth, animals, Pangaea, ice ages. "continents", 0 to 4: 500, 300, 200 and 100 million years ago, and today. "names", 0 to 2: eons, eras, periods. "next", 0 to 2: the brightening Sun, the oceans, the Sun's end.
Say each date with its doubt, as the picture does. Kelvin missed that the inside flows, not radioactive heat, whatever is usually told. Keep what comes next calm: none of it is near. Where the story meets another drawing, go on to that: oxygen to Oxygenation, animals to CambrianExplosion, the ages' borders to MassExtinctions, why lands move to Plates. Parts people ask for: in "age" "eh.leadChart" (2); in "continents" "eh.oneSide"; in "story" "eh.theEarth", "eh.whereWeAre"; the rest are in the library's entry.

LIGHT AND COLOR
Light draws what light is and does. "shows" is "spectrum" (as it comes), "sky", "rainbow", "bending", "mirror", "lens", "color" or "photons"; "step" goes through each, a line to a step.
  {"add": {"id": "li", "use": "Light", "props": {"asset": "light", "shows": "sky", "step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 1, "over": "line"}
"spectrum", 0 to 2: two waves, every kind of light from gamma rays to radio, the slice we see. "sky", 0 to 4: sunlight, what air turns aside, why it isn't violet, sunset, and that it isn't the sea. "rainbow", 0 to 5: the bow over wet fields, one ray in a drop, many rays, what you see, each person's own, the second bow. "bending", 0 to 3: a straw in water, why, light that can't get out, a prism. "mirror", 0 to 2: a candle, left and right, paper. "lens", 0 to 3: the focus, an image, a nearer candle, a magnifier. "color", 0 to 2: lights added beside inks mixed, an apple under four lamps, yellow on a screen. "photons", 0 to 2: 20, 200 and 2,000 of them land.
Every ray and color is worked out, not drawn by eye. Say that a screen only comes near the colors of real light. Two things often told wrong: the sky isn't blue from the sea, and a mirror swaps front and back, not left and right. A photon is no tiny ball: it lands whole in one place, and a wave through both slits says how likely each place is. For what the eye does, go on to Anatomy's "eye_focus", "eye_inside" and "retina", and to EyeEvolution; for a sky of your own, to Sun, Planet and Orbit (figures/things). Parts people ask for: in "sky" "li.lightChart", "li.blueSky" (1); in "rainbow" "li.firstBow", "li.secondBow" (0); in "bending" "li.thePrism" (3); in "lens" "li.candleImage" (1); in "color" "li.addingLight", "li.mixingInk" (0); the rest are in the library's entry.

SOUND AND WAVES
SoundWaves draws what sound is and does. "shows" is "air" (as it comes), "pitch", "loud", "speed", "notes", "echo", "doppler" or "waves"; "step" goes through each, a line to a step, and its waves go on as it does.
  {"add": {"id": "so", "use": "SoundWaves", "props": {"asset": "sound", "shows": "air", "step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 1, "over": "line"}
"air", 0 to 4: a bell in the evening and the air around it, quiet air, a squeeze, one bit going back and forth, the line. "pitch", 0 to 2: two pitches, soft and loud, a piano and what we hear. "loud", 0 to 2: the scale in decibels, ten times, how long a week is safe. "speed", 0 to 3: one second in air, water and steel, why, thunder, space. "notes", 0 to 3: a string's shapes, added up, a violin and a flute, a pushed swing. "echo", 0 to 2: a quarter of a second, half, one. "doppler", 0 to 2: a siren still, moving, and what you hear. "waves", 0 to 2: a rope, a coil, the sea.
Say that the wavy line is a graph of how squeezed the air is, not what sound looks like, and that the air stays while the squeeze goes on. A siren doesn't rise as it comes: it is high, and falls. Keep harm to hearing calm, and say what helps; whoever hears thunder goes indoors. It makes no sound of its own: to let a note be heard, see the topic "sound". For how we hear, go on to Ear; for how we speak, Anatomy's "larynx"; for echoes, Bat and Cetacean. Parts people ask for: in "air" "so.theBell" (0), "so.oneBit" (3), "so.pressureLine" (4); in "notes" "so.twoPlayers" (2); in "doppler" "so.sirenRoad" (1); the rest are in the library's entry.

NATURAL SELECTION

NaturalSelection draws Darwin's medium ground finches on Daphne Major as dots, a dot each 20 birds, stacked by beak depth, beside the island's seeds and two heads, their beaks 8 and 11 mm deep. "course": 0 1976, 1,400 birds, mean 9.2 mm; 1 the drought of 1977: the small seeds gone, about 85% die, each emptied where it stood, and the survivors' mean is 9.9; 2 their young, 9.7, as beak depth is inherited; 3 the El Niño rains of 1982-83, small seeds again, and the mean 2.5% lower.
  {"add": {"id": "fin", "use": "NaturalSelection", "props": {"asset": "natural_selection", "course": {"$": "c"}}}}
  {"animate": "c", "from": 0, "to": 1, "at": "drought", "over": "line"}
No bird's beak changed; which birds lived did. Say so, as the usual mistake is that birds grew deeper beaks to eat. The young fall short of their parents' mean as inheritance isn't exact. The measures are the Grants' (Boag and Grant); the spread of beaks and how many young are drawn are judged. This is a change within one species: the finches stayed one, and their beaks swung back with the rains. For one species becoming two, see Speciation, under HOW A NEW SPECIES FORMS.
Parts: "fin.parents", "fin.dead", "fin.meanSurvivors", "fin.young", "fin.seeds", "fin.largeSeed", "fin.deepBeak".

GENETIC DRIFT

GeneticDrift draws change by luck: which copies of a gene get passed on, with no version better than another. Blue and gold are two versions; an animal's two halves are its two copies. "shows" picks the picture and "step" goes through it, at rest on whole numbers; left out, it is all there.
  {"add": {"id": "gd", "use": "GeneticDrift", "props": {"asset": "genetic_drift", "shows": "sizes", "step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 4, "over": "line"}
"luck" (as it comes), one generation of ten beetles: 0 the parents, 10 of 20 copies blue; 1 their young, each with a copy from each of two parents; 2 the count, 6 of 20, and two parents passed on nothing.
"sizes", ten beetles beside 200, five generations a step, to 20. Animate it: the small one swings and loses blue, and the large one stays near half. Then "runs", since one run shows only its own luck: 0 one run; 1 twenty of each; 2 what they came to after 30 generations, 7 all blue, 7 all gold and 6 with both among the small, and all 20 large ones with both.
"vials", Peter Buri's plan with fruit flies, 107 vials of 16: generations 0, 1, 6 and 20. The counts are a computer's run of his plan, so never give them as his.
"odds", 100 runs each from 1, 10 and 18 copies of 20: a version's chance to take over is its share now.
"bottleneck", the northern elephant seal: 0 before the hunting; 1 about 20 left in 1892; 2 over 220,000 now, with an eighth of the variety. "founders", 0 a pair of lizards on each of seven islands in the Bahamas; 1 their different mixes; 2 Iceland, where drift since the settling is measured in DNA. Speak of a real community by what was measured.
"square", Hardy and Weinberg's: 0 93 real people by a gene for wet or dry earwax; 1 their copies, p and q; 2 the square, p², pq twice and q²; 3 beside the count. "yardstick", 0 the five conditions, under which the shares stay; 1 all 2,504 people taken as one group, which misses by hundreds. It is a yardstick, and no claim that nature stands still: a fit doesn't prove that nothing acts.
"selection", 0 runs by drift alone; 1 with blue leaving a tenth more, pulled one way, and luck still winning some small ones; 2 the seven islands, where both happened.
Nothing drifts "in order to" do anything, and what drift spreads needn't be any use. It works in large populations too, only slower.
Selection in a real drought is NaturalSelection's, above; how two populations part for good, Speciation's; how one family passes a gene on, Inheritance's.
Parts: "luck" "gd.parents", "gd.passed" and "gd.young" (from 1), "gd.count" (2); "sizes" and "runs" "gd.few", "gd.many"; "vials" "gd.vials", "gd.vialCount"; "odds" "gd.fresh", "gd.even" (from 1), "gd.common" (2); "bottleneck" "gd.beforehand" (0), "gd.fewLeft" (1), "gd.cameBack" (2), "gd.variety"; "founders" "gd.founderPairs" (0, 1), "gd.settlers" (2); "square" "gd.people", "gd.shares" (from 1), "gd.areas" (from 2), "gd.compared" (3); "yardstick" "gd.conditions", "gd.staysPut" (0), "gd.pooled" (1); "selection" "gd.driftAlone" (0), "gd.withPull" (1), "gd.bothAtOnce" (2).

HOW A NEW SPECIES FORMS

Speciation draws a real case: snapping shrimp of one population, cut in two when the land of Panama rose from the sea. "course" goes a million years a count: 0 is 5 million years ago, the sea open and the shrimp's young drifting both ways; 1, the way across shallow; 2, 3 million years ago, land, and the two are parted; 3, 4 and 5, today, each side's gene changing on its own; at 6 a shrimp from each side is put in one tank.
  {"add": {"id": "split", "use": "Speciation", "props": {"asset": "speciation", "course": {"$": "c"}}}}
  {"animate": "c", "from": 0, "to": 5, "at": "land", "over": "line"}
Three things make it: a barrier, time apart, and the test. Selection within one population, as NaturalSelection draws in Darwin's finches, changes it without splitting it; here one becomes two. Under the picture is the same gene on each side, 1,000 letters. While young cross, a change on either side spreads to both; once they can't, blue changes stay on the Pacific side and orange on the Caribbean, about 7 a side in a million years, and about 42 letters differ today. That is the pace measured across such pairs, 1.4% in a million years, times 3 million years, and not a count of this pair, so say "about". The shrimp still look alike: what splits is inside. The tank stands for what was found in the seven pairs of sister species that were tried, and these two may not have been among them: males and females from opposite sides snapped at each other instead of courting, and seldom had fertile eggs, where each side's own pairs breed. Seldom isn't never, so don't name a moment when one species became two. This is one pair of several: Panama parted fifteen pairs of snapping shrimp at different times, 3 to 18 million years ago, so don't say that all of them split when the land closed. A barrier isn't the only way: some plants become a new species in one step, by doubling their chromosomes, and some populations part while they live side by side.
Parts: "split.land", "split.larvae", "split.mangroves", "split.pacificShrimp", "split.caribbeanShrimp", "split.eggs", "split.pacificBurrow", "split.caribbeanBurrow", "split.pacificGene", "split.caribbeanGene", "split.tank", "split.fromPacific", "split.fromCaribbean", "split.snap".

HOMOLOGOUS STRUCTURES

Homology hangs four forelimbs side by side: a person's arm, a small hunter's foreleg, a humpback whale's flipper and a bat's wing. "course" looks inside: 0 is the limbs in their skin, each doing its own work; 1, their bones; then one bone at a time in one color across all four, named in the key: the upper arm at 2, the forearm's two at 3, the wrist at 4, the palm at 5, and the fingers at 6, numbered from the thumb; 7 joins them to the ancestor they share.
  {"add": {"id": "limbs", "use": "Homology", "props": {"asset": "homologous_limbs", "course": {"$": "c"}}}}
  {"animate": "c", "from": 1, "to": 2, "at": "upper", "over": "word"}
Ask what each limb is for before you show the bones, since the surprise is the point: holding, walking, steering and flying are done with the same bones in the same order. They aren't alike because they work alike. They are alike because all four animals had them from one ancestor, and in each line their lengths changed with the work. A bat's wing is a hand: its fingers start out like a walking animal's and then grow faster and longer. The limbs are drawn to one length, so what shows is each bone's share of its limb; their true lengths are written, from about 12 cm to about 3.7 m.
What is missing is part of the lesson. The whale has no thumb: most baleen whales have lost every bone of it, perhaps 14 million years ago by fossils, so its fingers are numbered 2 to 5, and the third has eight bones, counting the palm's, where a person's has four. The bat's ulna is a sliver. A limb handed down is changed from what it was, by losing a bone, adding to a row or stretching one, and not made afresh for its work.
"compare": "wings" is the other half: a bat's wing beside a fruit fly's. They do the same work, and one has bones and the other has none, so they are alike in work only: analogous, not homologous. What makes two parts homologous is where they came from, not how much they look alike. The line at 7 says that the four share an ancestor, and not which of them are nearer kin; no fossil is named as that ancestor, whose limb is worked out from those of its descendants.
Parts, each bone in all four limbs at once: "limbs.humerus", "limbs.radius", "limbs.ulna", "limbs.wrist", "limbs.palm", "limbs.fingers", "limbs.thumb"; the limbs, "limbs.arm", "limbs.foreleg", "limbs.flipper", "limbs.wing"; one bone of one limb, "limbs.flipper.fingers"; and "limbs.gristle", "limbs.ancestor", and with "wings", "limbs.otherWing", the insect's, and "limbs.veins".

HOW TO READ A TREE OF LIFE
TreeOfLife draws what a phylogenetic tree (a cladogram, an evolutionary tree) is and how to read one. Say the idea first: each fork is an ancestor two lines shared, and who is closest is told by the latest fork two of them share, not by who is beside whom on the page. "shows" picks the picture and "step" goes through it, at rest on whole numbers; left out, it is all there.
  {"add": {"id": "tr", "use": "TreeOfLife", "props": {"asset": "cladogram", "step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 5, "over": "line"}
"build" (as it comes) adds one fork at each step, back in time: 0 you and a chimpanzee, 6.5 million years; 1 the mouse, 84; 2 the chicken, 319; 3 the frog, 352; 4 the salmon, 435; 5 the shark, 463. Everything alive ends at now.
"turn" turns branches around their forks, one more at each step up to 3, as a hanging mobile turns; animate it, and say what doesn't change: the salmon shares a later fork with you than with the shark, wherever it is on the page.
"asked", 0 a question on a tree; 1 what 31 students of biology in Norway answered, and none was right; 2 the answer. Let whoever watches try it before 1.
"mistakes", each beside the right reading: 0 a ladder from lower to higher; 1 living things as each other's ancestors; 2 people from chimpanzees; 3 more forks as more evolved.
"traits", 0 who has which; 1 the branches that fit; 2 a likeness that misleads, a shark's shape and a whale's. "letters", 0 27 real letters of one gene from four of us; 1 those that differ; 2 the branches that follow; 3 the whole gene, and that only 105 of 504 stretches so short give its tree. Never say that so few letters prove anything.
"groups", 0 reptiles as people mean the word; 1 with the birds, which are reptiles and dinosaurs; 2 "fish", which is no true group, unless you are one. The jokes are the facts: say them plainly.
"surprises", 0 whales beside hippos; 1 mushrooms nearer to you than to plants; 2 whether sponges or comb jellies branched off first, which is still debated. Take neither side.
Nothing alive is higher, lower, more or less evolved, or an ancestor of anything else alive: keep those words out, "primitive" and "missing link" with them, and say "cousin". "Evolved from" is for an ancestor, long gone.
Simplified: a few living things out of millions, and a fork is a point where life took many generations. The dates are the middle of many studies' estimates.
The bones four limbs share are Homology's, below; how one kind becomes two, Speciation's; how a trait spreads, NaturalSelection's; what lived when, the history of life's own drawings; a family's own tree, with who has a trait, Inheritance's.
Parts: "build" "tr.you", "tr.clock", "tr.apes", and from its step "tr.mammals", "tr.young", "tr.limbs", "tr.bony", "tr.jaws", its forks in order; "turn" "tr.closer", "tr.farther"; "asked" "tr.question", "tr.students" (from 1), "tr.answer" (2); "mistakes" "tr.ranked" (0), "tr.livingTips" (1), "tr.fromApes" (2), "tr.moreForks" (3); "traits" "tr.table", "tr.fits" (from 1), "tr.misled" (2); "letters" "tr.stretch", "tr.differ" (from 1), "tr.follows" (from 2), "tr.wholeGene" (3); "groups" "tr.people" (0), "tr.birdsToo" (1), "tr.fish" (2); "surprises" "tr.seaKin" (0), "tr.mushrooms" (1), "tr.debate" (2). It labels itself.

BIRDS
Avian draws a bird from its build, in profile, as Quadruped draws a four-legged animal (figures/animals): "asset" names a species, and props given beside it change only what they name. Some builds: dark all over ("color" and every "plumage" color near black) with a square tail and a longer beak; a hooked beak, a brow, talons and "posture": 58; "beak": "flat"; or "beak": "long" with a tall "height". "face": "front" turns a disc of a face to you. "comb" (a color) gives a comb and wattles, "tailUp" carries the tail up by degrees, and "plumage": {"tail"} colors it. "flap" counts wingbeats, and "span", wingspan over length as references give both, sets how far open wings reach; mouth, eyes and neck open the beak, shut the eyes and stretch the neck; "pose" (perch, peck, fly, and the three below) takes "amount". Every bird has a "gullet", a path from prey held before its beak down to its belly, so prey placed along it is swallowed head first:
  {"add": [{"id": "prey", "use": "Quadruped", "props": {"legs": "short", "head": "pointed", "ears": "round", "tail": "thin", "whiskers": true, "color": "gray", "eyes": 0}, "place": [{"along": "bird.gullet", "param": "s", "orient": true}, {"scale": 0.4}], "opacity": {"$": "clamp(3 - 6 * s, 0, 1)"}},
           {"id": "bird", "use": "Avian", "props": {"face": "front", "tufts": true, "iris": "#f2b52a", "beak": "hook", "talons": true, "markings": "bars", "posture": 82, "tail": "square", "color": "#a5764a", "plumage": {"breast": "#e3cfa6", "face": "#efe2c6"}, "proportions": {"length": 1.3, "girth": 1.35, "head": 1.6, "beak": 0.6, "wing": 1.25, "tail": 0.4}, "perch": true, "mouth": {"$": "gulp"}, "neck": {"$": "gulp"}}}]}
Added before the bird, the prey goes in behind its face, and fades once it is out of sight, so the check does not warn of a node hidden under another. Parts: "bird.beak", "bird.wing", "bird.eye", "bird.tail", "prey.ear", "prey.tail", "prey.whiskers".
"flippers": true gives stiff, narrow wings, and with "feet": "webbed" and an upright "posture" it stands on legs set far back that barely show: "stride" counts its steps, the flippers swinging out as it rocks side to side, "pose": "swim" flies it underwater, level and streamlined, "flap" counting strokes, and "pose": "toboggan" slides it on its belly.
"legs": "long" stands it on long legs whose bend is the ankle, which bends backward, and "proportions": {"neck": 20} gives it a long neck held in an S, folded at rest and stretched to reach; "retract": true folds it back onto the shoulders in flight. "beak": "bent" is a filter bill, bent down at the middle. "stride" counts slow steps, "pose": "rest" stands it on one leg, the other folded back at the ankle under its belly, and "pose": "peck" reaches the bill to the water: a straight bill strikes forward and down, a bent one hooks the neck down to feed upside down. "legs": "running" gives a bird that never flies strong bare-thighed legs: "feet": "twotoed", "loose": true plumes, "pose": "run" with both feet off the ground between strides, and "pose": "lie" with the neck along the ground. "bones": true draws any bird's leg bones through its feathers, the femur and the knee inside the body, so a lesson can show that the joint bending back is the ankle: parts "bird.knee", "bird.femur", "bird.ankle".
"mood" (calm, alert, stalking, display) stretches the neck up, crouches it with the head low and forward, or throws the head back with the wings half open and the beak open; a "neck", "head", "wings", "mouth" or "crouch" given wins over the mood's. "fan" (0 to 1) raises a tail that opens in a wheel ("tail": "fan", or "train" for a long one with eyes), "peck" counts strikes of the beak, and "beak": "pouched" scoops as "mouth" opens. For a species whose chick is drawn, "stage" (egg, hatching, chick, adult, or a number 0 to 3) hatches it and grows it: parts "bird.egg", "bird.eggTooth", "bird.shell", "bird.chick".
"lay" (0 to 1) forms an egg and lays it, drawn through the body, for a species drawn as its hen, with her eggs (scene_library {"assets": "laying"}). The yolk leaves the ovary; the infundibulum, the oviduct's funnel, takes it in, and there it may be fertilized; the magnum wraps it in white; the isthmus adds the membranes under the shell and sets its shape; the shell gland builds the shell; and it leaves by the vent under the tail. "lay" runs by the hours, as a hen's egg takes them: a quarter hour in the infundibulum, three in the magnum, an hour and a quarter in the isthmus and nearly 21 in the shell gland, a little more than a day in all. Only the left ovary and oviduct are drawn, for only they work: the right ovary stops developing when the chick hatches. Parts "bird.ovary", "bird.infundibulum", "bird.magnum", "bird.isthmus", "bird.shellGland", "bird.vagina" and "bird.egg" are drawn only while it lays, so label them then.
  {"add": {"id": "bird", "use": "Avian", "props": {"asset": "chicken", "lay": {"$": "t"}}}}
"incubation" (0 laid to 1 hatching, a chicken's 21 days), with "stage": "egg", cuts the egg open, for a species whose young are drawn. Laid, the yolk hangs in the white by twisted cords, the chalazae, its germinal disc on top; the membranes under the shell part at the blunt end round the air cell, which grows as the egg loses water. From day 2 the embryo grows on the yolk under a web of vessels, in down from day 10. By day 18 it fills the egg but for the air cell, its head tucked under its right wing, beak toward the air cell, legs drawn up; by day 20 it has drawn the yolk into its body. Parts: "bird.shell", "bird.membrane", "bird.airCell" and "bird.embryo" (from day 2), and "bird.germinalDisc" (only to day 2.5), "bird.chalazae" (5), "bird.white" (15), "bird.yolk" and "bird.vessels" (20):
  {"add": {"id": "bird", "use": "Avian", "props": {"asset": "chicken", "stage": "egg", "incubation": {"$": "t"}}}}
"nest": true stands a bird at its nest, for a species whose nestlings are drawn (scene_library {"assets": "nestling"}): three young, hatched naked with their eyes shut, stretch up and gape, showing a mouth brightest inside, which is what the parent answers to. "feed" (0 to 3) counts the young fed: the parent leans in and hands a worm down into each mouth in turn, and the one fed shuts its beak and sinks back while the others beg on. Not every chick is fed so: one that hatches downy with its eyes open ("stage": "chick", for a species that has it) walks off and finds its own food. Parts "bird.nest", "bird.chick", "bird.gape" and "bird.food" are drawn only with "nest", so label them then. "bird.chick" is all three young, and "bird.gape" every mouth open now: fewer as each is fed, and none once all three are, so end a label to it before then. A label to either ends on one of them, but an arrow goes to the middle of them all: point it at one young by its number from the parent out, as "bird.chick.2.gape" while that mouth is open.
  {"add": {"id": "bird", "use": "Avian", "props": {"asset": "american_robin", "nest": true, "feed": {"$": "n"}}}}
  {"animate": "n", "from": 0, "to": 3, "at": "feeds", "over": "line"}
A species whose kind bobs its head, as scene_library {"assets": "bobbing"} finds them, bobs whenever "stride" walks it, and "bob": true walks another bird so. It shows why a bird bobs: its head doesn't go back at all. Each step the head holds still against the ground while the body walks on under it, then thrusts forward as the hind foot lifts; its going back is an illusion. The hold is for its eyes: what the bird sees sets it off, it may help it pick out what moves, and a pigeon on a treadmill, its surroundings still around it, doesn't bob. A step carries it 0.14 of its width, so move it along that far a step and its eye holds still in the picture through each hold. A bird whose kind walks without bobbing, one with webbed feet or talons, is refused it.
  {"add": {"id": "bird", "use": "Avian", "props": {"asset": "rock_pigeon", "stride": {"$": "s"}, "bob": true}, "place": [{"center": [{"$": "-2 + 0.84 * s"}, 0]}, {"width": 6}]}}
"feathers": true draws the wings feather by feather, open or folded. The long flight feathers are two rows: the primaries grow from the bones of the hand and drive the bird forward, and the secondaries grow from the ulna, in the forearm, lie close together and hold it up. Short coverts lie over their roots, and the alula, a few feathers on the thumb, helps it fly slowly without stalling. With "bones": true the arm shows through, so each row can be pointed at with the bone that carries it. Parts "bird.primaries", "bird.secondaries", "bird.coverts", "bird.alula", "bird.humerus", "bird.ulna", "bird.hand". The coverts and the alula are drawn only with "feathers", and the bones only with "bones" too, so label them only then. Most birds have ten primaries; don't count the secondaries from a drawing, for they run from 6 in a hummingbird to 40 in some albatrosses, and most are drawn with ten.
  {"add": {"id": "bird", "use": "Avian", "props": {"asset": "american_robin", "pose": "fly", "feathers": true, "bones": true}}}
"lift" draws, below a flying bird, a lens on its wing cut across where a line on the wing marks it, and the air going past. The wing turns the air down, and the air pushes the wing up: that is lift. Said another way, the air over the top goes faster and is at lower pressure than the air below; it is one account, not two. Lines of air let go together ahead of the wing don't meet again behind it: those over the top get there first. Never say the air over the top must catch up with the air below; it doesn't. "lift" counts lines of air: animate it with "flap". Bird and lens together stand taller than the frame, so place them with "fit". Gliding, with no "flap" ("wings": 0.2 holds them low), the lift is straight up and carries the bird's weight. On the downstroke the air meets the wing from below, and the lift tilts forward: that is the thrust. On the upstroke most birds, the wing partly folded, get little; a hummingbird, hovering, a quarter of its weight. Parts "bird.wingSection", "bird.lift", "bird.lowPressure", "bird.highPressure", "bird.downwash", "bird.parcels", "bird.oncoming", "bird.flight", "bird.wingMotion" and "bird.cutLine" are drawn only with "lift", so label them then.
  {"add": {"id": "bird", "use": "Avian", "props": {"asset": "bald_eagle", "pose": "fly", "lift": {"$": "t"}, "flap": {"$": "t"}}, "place": [{"at": "center"}, {"fit": true}]}}
  {"animate": "t", "from": 0, "to": 3, "at": "flaps", "over": "line", "ease": "linear"}

FISH
Fish draws a fish in profile from its build, as Quadruped draws a four-legged animal (figures/animals): "asset" names a species, and props given beside it change only what they name. Its build is a "body" (fusiform, deep, elongate, or flat for a flatfish seen on its eyed side), a "tail", its fins, where its mouth sits ("mouthAt"), a gill cover or a shark's "gills": "slits" with stiff fins ("rays": false), and its markings; every fin is a part to point at ("fish.dorsalFin", "fish.gillCover", "fish.lateralLine"). "swim" counts tailbeats as "stride" counts steps, and its "mood" (calm, alert, fleeing, feeding) raises or clamps its fins, opens its mouth and flares its gills.
"section": true cuts a fish open down its middle. A bony fish whose insides are drawn (scene_library {"assets": "swim bladder"}) shows its backbone, kidney, swim bladder, gut, liver, heart and gills: "fish.swimBladder", "fish.heart", "fish.liver", "fish.intestine", "fish.kidney", "fish.gillFilaments", "fish.vertebralColumn" and the rest, drawn only in the cut, so label them then. Fish differ inside: some have a "fish.stomach" with "fish.pyloricCaeca" behind it, and the carp family has neither, only a long intestine, and a swim bladder in two chambers. These keep a "fish.pneumaticDuct" from the gullet to the swim bladder, so they can fill it with a gulp of air and empty it the same way. A shark is cut open the same way and has no swim bladder; its oily liver helps it float.
A fish's life: "stage" runs from 0 to 6, egg, alevin, fry, parr, smolt, adult, spawner, for a species whose "young" are drawn (atlantic_salmon), by name or animated. The eggs lie under gravel in a river; an alevin stays there, living on the yolk it carries; a fry swims up and feeds; a parr has dark bars along its side; a smolt turns silver, for open water, and goes to sea; grown there, it goes back up the river it hatched in, no longer eating, a male's lower jaw hooked, to spawn. Most die of it; a few live to do it again. It turns by degrees, so "swim" it as it changes. None is to scale.
  {"set": "fish", "props": {"stage": "smolt"}, "at": "silver", "over": "line"}
Some do one thing more, and a species says which:
- Swelling: "puff", 0 to 1, fills a pufferfish's stomach with water, and the spines that lay flat stand out. It doesn't hold its breath. It keeps room for the ball from the start, so it looks small in its place until then. Part "fish.spines".
- A lure: a deep-sea angler waits in the dark and lets its light bring prey to its mouth. "jig" counts twitches of it, at rest on whole numbers, "glow" (0 to 1) is how bright it is, and "gulp" or "mouth" opens the jaws. Bacteria in the bulb make the light. Parts "fish.lure", "fish.teeth".
- A hammer: that shark is seen from above unless "view" is "below" or "side". Below are its mouth and, all over the hammer, the pores that feel the electricity of an animal hidden in sand. Parts "fish.hammer", "fish.eye", "fish.eye2", "fish.ampullae" (below).
- Wings: a ray that flies beats them, and "swim" counts the beats. Seen from below as its "mouth" opens, the two fins on its head unroll to steer food in. Many think it stings; it has no sting. Parts "fish.cephalicFin", "fish.gillSlits".
- A shock: "shock" counts pulses, at rest on whole numbers: a signal down the cord by 0.3, the shock at 0.5, the current out at the head and back in at the tail. "section": true shows the three organs that make it, most of the fish's length; "close": "organ" draws five cells of the thousands in place of the fish, sodium going in on the nerve's side and a line above adding up their volts. Both run on the same count, so they can stand side by side. Parts "fish.electricOrgan", "fish.current"; up close, "fish.electrocyte", "fish.sodium", "fish.voltage".
  {"add": {"id": "fish", "use": "Fish", "props": {"asset": "longspined_porcupinefish", "puff": {"$": "p"}}}}
  {"animate": "p", "from": 0, "to": 1, "at": "swallows", "over": "line"}

GILLS
Gill draws how a bony fish breathes, at four sizes: "view" is head (cut level and seen from above, facing left), arch (one gill: a bony arch, its rakers and two rows of filaments), filament (a length of one, with its lamellae) or lamella (the wall of one, with water on one side and blood on the other). Water runs from left to right in all four, and no scale is kept from one to the next.
In the head, "breathe" counts breaths, two counts each, at rest on whole numbers: 0 the mouth open and the covers shut, water drawn in, 1 the mouth shut and the covers open, water out over the gills.
In the lamella, the view either of these gives, "exchange" takes one marked parcel of water and one of blood past the wall, at rest on whole numbers: 0 both about to come to it, 1 side by side, halfway, 2 both past it. "flow" is opposite, as in a fish, or same, which is in no fish, to compare. Each parcel has room for ten oxygens and each oxygen is drawn, so the two can be counted: opposite, the water leaves with 2 and the blood with 8, for the blood always meets water that has more than it does; the same way, over the same wall, they come even at 5 and 5 before halfway and nothing more crosses.
These counts are a model, not a measurement. In a fish the blood comes to the gill with some oxygen still in it, and water and blood don't carry equal shares. Say that 8 of 10 against 5 of 10 shows why opposite ways take up more, never that a fish takes up 80 percent.
  {"add": [{"id": "fish", "use": "Gill", "props": {"asset": "gill", "flow": "opposite", "exchange": {"$": "x"}}},
           {"id": "with", "use": "Gill", "props": {"asset": "gill", "flow": "same", "exchange": {"$": "x"}}}]}
  {"animate": "x", "from": 0, "to": 2, "over": "line"}
Parts, in the views that draw them: "fish.mouth", "fish.gillCover", "fish.gillArches", "fish.gillRakers", "fish.gillFilaments", "fish.lamellae", "fish.pillarCells", "fish.bloodToGill", "fish.bloodFromGill", "fish.water", "fish.blood", "fish.oxygen", "fish.lamellaWall", "fish.markedWater", "fish.markedBlood".

FEATHERS
Feather draws one feather apart from its bird, its quill down. "form" is flight (stiff, its leading vane the narrower), contour (the body's covering, downy at the foot), down, semiplume, filoplume or bristle, and "color" is its bird's. A vane holds together because its barbs do: "closeup": true magnifies two beside it, the barbules of one hooked to the grooved edges of the next one's. Down and a semiplume have no hooks, so they stay loose and trap air, and the close-up shows that.
"zip" splits a flight or a contour feather's vane and mends it, at rest on whole numbers: 0 whole, 1 split, its hooks let go, 2 drawn together by the bird's bill, half zipped, 3 whole again. Give "zip" from the start, for it makes room for the bird's head:
  {"add": {"id": "feather", "use": "Feather", "props": {"asset": "flight_feather", "closeup": true, "zip": {"$": "z"}}}}
  {"animate": "z", "from": 0, "to": 1, "at": "splits", "over": "line"}
  {"animate": "z", "from": 1, "to": 2, "at": "bill", "over": "line"}
The barbules are 8 to 16 micrometers apart; nothing else in the close-up is to scale. Parts: "feather.quill", "feather.shaft", "feather.vane", "feather.barbs", "feather.downyBarbs"; with "closeup", "feather.barbules", "feather.hookedBarbules", "feather.groovedBarbules", "feather.hooks", "feather.closeBarbs"; near "zip" 2, "feather.beak".

MIGRATION
Migration draws how a bird knows when to go and which way: the route wood thrushes from Pennsylvania were tracked on to Honduras and Nicaragua (Stutchbury and others, 2009), the bird on it, and a panel a cue, worked out for its place and day. "course" adds one at a time: 0 the route; 1 when: the day's length where and when it leaves, on a 24-hour dial and through the year, which times it; 2 by day the sun at the "hour", and the heading at an angle to it that its inner clock moves; 3 by night the stars, turning about the pole, as high as its latitude; 4 any time the field, its dip steeper north. Each compass shows the heading: away from the pole and the dip in autumn, toward them in spring. "along", 0 to 1, flies the bird; "season" is "autumn" or "spring"; "day" is the day of the year.
  {"add": {"id": "mig", "use": "Migration", "props": {"asset": "bird_migration", "course": {"$": "c"}, "along": {"$": "a"}}}}
  {"animate": "c", "from": 0, "to": 1, "at": "days", "over": "line"}
  {"animate": "a", "from": 0, "to": 1, "at": "flies", "over": "line", "ease": "linear"}
Say what is settled and what isn't. That birds steer by the sun, the stars and the field each has experiments behind it: shift the sun, the planetarium's sky or the field, and caged birds turn with it. How a bird senses the field is not known, and the drawing says so; a reaction to light in the eye is the leading idea. A young bird's first flight goes by direction alone. The line between the places tracked is judged, and the dial, the sky and the Earth are far from scale.
Parts: "mig.map", "mig.flyway", "mig.breeding", "mig.wintering", "mig.migrant"; from 1 "mig.when", "mig.dayLength", "mig.year", "mig.today", "mig.hours"; from 2 "mig.sunCompass", "mig.sun", "mig.heading", "mig.clock"; from 3 "mig.starCompass", "mig.pole"; from 4 "mig.magneticCompass", "mig.earth", "mig.field", "mig.dip".

SIX LEGS AND EIGHT
Insect draws head, thorax and abdomen as rigid plates that turn only at their joints, from either view: its "antennae", "mouth" and "wings" (clear, netted, scaled, or a beetle's elytra); "stride" counts steps of the alternating-tripod walk and "flap" wingbeats, and "fly" from 0 to 1 opens a beetle's elytra and unfolds the hind wings under them. For a species that jumps, "hop" counts jumps: the hind legs fold, are held while a spring is drawn, and let go at 0.5; animate it from 0 to 1 and move the insect forward as it flies. "spring": true shows that spring: parts "bug.jumpMuscle", "bug.spring". For one that sings, "chirp" counts chirps: a grasshopper rubs its legs on its wings (part "bug.pegs"); a cricket, which many think does too, lifts its forewings and rubs one across the other. Its "mood" (calm, alert, flying, defensive, feeding) raises it, spreads its wings, curls its abdomen or puts out its mouthparts. "pile" grows a coat of long soft hair over its thorax or its whole body, and bands run right across it. For a species whose young are drawn, "stage" (egg, larva, pupa, adult, or a number 0 to 3) is its life cycle: set it from one to the next, or animate it. Parts: "bug.egg", "bug.larvaBody", "bug.pupa". One with "hive" in its species' build has castes and a colony: "caste" draws the queen or a drone, and "colony": true, in place of the insect, a face of its comb, each at its work. A worker's jobs go by her age: she cleans cells and feeds larvae (the nurse), builds comb (the builder), takes nectar from foragers (the receiver), guards the entrance (not drawn), and forages last. "honey" from 0 to 1 makes honey: a forager passes nectar mouth to mouth to the receiver, who puts it in a cell; a worker fans it until it thickens, and the cell is capped with wax. "lay" from 0 to 1 has the queen lay a fertilized egg, a female, in a worker cell, then an unfertilized one, a male, in a larger drone cell. Her mating flight with many drones, before she lays, is not drawn: say it. "close": "honey" or "lay", with "colony", draws a step large. Give the Callouts "open": ["bug.honeycomb"]. Parts: "bug.queen", "bug.forager", "bug.nectarDrop", "bug.fertilizedEgg".
Some do one thing more, each a count at rest on whole numbers, and a species says which:
- A lantern: "glow" counts flashes, brightest at 0.5; mood "flying" shows it best. "close": "lantern" cuts it open in place of the animal: oxygen comes down the air tubes, the cells light, and a white layer behind them sends the light out. Parts "bug.airTubes", "bug.oxygen", "bug.lightCells", "bug.reflector".
- Wings that sing: "close": "file", on "chirp", draws the edge of one wing scraping the teeth under the other. Parts "bug.file", "bug.scraper", "bug.harp".
- Grasping forelegs: "strike" counts strikes at a fly: drawn back by 0.28, out at 0.4, shut on it at 0.46, at the mouth from 0.68. Parts "bug.foreleg", "bug.prey".
- A drinker of sap: "stem": true stands it on a stem cut open, and "sap" counts the drops of honeydew it lets fall, the sugar it can't use. Parts "bug.stylets", "bug.phloem", "bug.honeydew".
- A body that presses flat: "gap": true puts it at a crack, and "squeeze", 0 to 1, takes it in head first. Part "bug.gap".
  {"add": {"id": "bug", "use": "Insect", "props": {"asset": "common_eastern_firefly", "mood": "flying", "glow": {"$": "g"}}}}
  {"animate": "g", "from": 0, "to": 2, "over": "line", "ease": "linear"}
A flea (cat_flea) lives mostly off the pet. "home": true draws, in its place, its home cut through: the pet standing on a carpet, one adult in its belly's fur and its eggs falling, and in the carpet nineteen young, eggs, larvae and pupae in cocoons. Adults on the pet are about 5% of a home's fleas, a veterinary figure (Little and Starkey, 2012): say whose. Under them, a bar a stage on one scale of weeks, solid to its shortest time, when warm and damp, pale to its longest (UC IPM): an egg hatches in 2 to 5 days; a larva feeds 8 to 15 where the air is damp; an adult leaves its cocoon in about 5 days at 80°F (Ballweber) or waits up to 12 months when cool; it lives 30 to 40 days on the pet, a bar in its own color. "treat", 0 to 2, treats the pet alone: by 1 the adult on it is dead and nothing below is touched; then it drops off, and warmth and a step's pressure bring three adults out into the fur.
  {"add": {"id": "home", "use": "Insect", "props": {"asset": "cat_flea", "home": true, "treat": {"$": "t"}}}}
  {"animate": "t", "from": 0, "to": 1, "at": "treated", "over": "line"}
  {"animate": "t", "from": 1, "to": 2, "at": "emerge", "over": "line"}
Say why that fails: the cocoon shields the pupa, so fleas go on coming out for about two weeks after a spray (UC IPM); vacuum, which kills larvae and brings adults out, and wash the bedding. Parts: "home.petCoat", "home.onPet", "home.falling", "home.emerging", "home.stir", "home.cocoon", "home.pupaDays" and the other stages' "Days"; by "stage", "bug.bristles", "bug.larvaGut", "bug.fleaDirt".
Arachnid draws a spider, or a scorpion with "palps": "pincers" and "tail": true, the same way: its "eyes", "abdomen" and markings; "stride" counts steps of its eight-legged walk, and its "mood" (calm, alert, threat) rears it with forelegs or pincers raised, fangs out, sting forward. An orb weaver takes "web": true, its web seen flat on, and "spin" (0 to 1) spins it, frame, radii and spirals: parts "spider.frame", "spider.radii", "spider.stickySpiral".

CENTIPEDES AND MILLIPEDES
Myriapod draws a centipede or a millipede ("form"), a chain of rings on many legs, from "above" (the default) or the side. A centipede is flat, one pair of legs a ring, each pair a little longer than the one before so they never tread on each other; its first legs are venom claws, the forcipules, curved under the head, and its last trail long behind, never walked on. A millipede is a cylinder of rings: the collum behind the head has no legs, the next three one pair each, the rest two pairs each, fused in pairs. "crawl" counts steps, and the two walk the two ways many legs can: a centipede's wave of steps runs back along its body, its left legs half a step from its right; a millipede's runs forward from the tail, left and right together, each foot down most of the time. Disturbed, a millipede coils into a flat spiral, its head in the middle and its legs inside:
  {"add": {"id": "mill", "use": "Myriapod", "props": {"form": "millipede", "crawl": {"$": "w"}}, "place": [{"center": [{"$": "-1 + 0.14 * w"}, 0]}, {"width": 6}]}}
  {"animate": "w", "from": 0, "to": 3, "at": "walks", "over": "line", "ease": "linear"}
  {"set": "mill", "props": {"mood": "coiled", "crawl": null}, "at": "threat"}
Parts: "mill.head", "mill.antennae", "mill.eyes", "mill.body", "mill.rings", "mill.collum", "mill.telson", "mill.legs"; a centipede's "forcipules", "tergites", "ultimateLegs"; from the side, the far legs "legsFar".

WATER BEARS
Tardigrade draws a water bear from the side and seen through: its gut with the algae it ate, the two stylets that pierce a cell and the pharynx that sucks it out, its brain, its eyespot, its nerve cord and its eggs. It is a quarter of a millimeter long, so thousands live unseen in damp moss. It is an animal, no microbe and no insect: eight legs with claws and no joints.
"walk" counts steps, each foot lifting after the one behind it, and one step carries it 0.18 of its length; it walks in place, so move it along as it goes.
"dry" goes from an animal in a drop of water, 0, to the dried tun it becomes, 1, and back to 0 as it is wetted again. It shortens by 38 percent, as measured, and its legs and the skin between its segments fold in; "mood": "tun" is one already dried. Give it whole steps, or none, as it dries:
  {"add": {"id": "bear", "use": "Tardigrade", "props": {"asset": "water_bear", "walk": {"$": "w"}, "dry": {"$": "d"}}}}
  {"animate": "w", "from": 0, "to": 2, "at": "walks", "over": "line", "ease": "linear"}
  {"animate": "d", "from": 0, "to": 1, "at": "dries", "over": "line"}
  {"animate": "d", "from": 1, "to": 0, "at": "rain", "over": "line"}
Say what people get wrong. It is not at home in boiling water, ice or space: it lives in water, and half of one kind die in a day at 37 degrees Celsius. What endures is the tun, and the tun is not living through it, it has stopped. Nor does every one come back, and few do that dried fast. Real drying takes days and waking up to one, so the drawing's pace is not theirs. How its water leaves and how its organs lie in the tun are judged; its colors are to tell its parts apart, for it is nearly clear.
Parts: "bear.legs", "bear.claws", "bear.body", "bear.midgut", "bear.pharynx", "bear.stylets", "bear.glands", "bear.ovary", "bear.brain", "bear.eye", "bear.nerveCord", "bear.storageCells", "bear.folds"; with "dry", "bear.water".

TICKS
Tick draws a hard tick, an adult female (asset deer_tick), from "above" (the default), the "side", or feeding in the skin cut through ("view": "bite"). Its body is one flattened oval with a hard shield, the scutum, over its front half, behind its mouthparts, the capitulum: two palps either side, which sense, two chelicerae, which cut the skin, and the hypostome, barbed like a harpoon, which anchors it. Eight legs, and on the tips of the first pair Haller's organ, which smells a host.
"engorge", 0 to 1, fills it with blood: the body grows round the scutum and legs, which keep their size, to about three times its length, and goes from red-orange to gray. "mood": "questing" puts it on a blade of grass, from the side, holding on by its third and fourth legs and holding its first out to catch a passer-by. "remove", 0 to 1, in the bite view, takes it off as the CDC says: fine-tipped tweezers close on it at the skin's surface, then pull it straight away with steady, even pressure, the hypostome sliding out and a mark left. Feeding, only the hypostome and chelicerae are in the skin; the palps lie out flat on it.
  {"add": {"id": "tick", "use": "Tick", "props": {"asset": "deer_tick", "view": "bite", "remove": {"$": "r"}}}}
  {"animate": "r", "from": 0, "to": 1, "at": "pull", "over": "line"}
Say what people get wrong. A tick does not burrow its head under the skin: only its mouthparts are in, held by the hypostome's barbs, so it is hard to pull. Grasp it at the skin, not by its body, and do not twist, jerk, burn or smother it; mouthparts left behind come out as the skin heals. A tick cannot jump: it waits on leaves and grass, first legs held out, and climbs on as a host brushes past.
Parts: "tick.body", "tick.scutum", "tick.capitulum", "tick.palps", "tick.chelicerae", "tick.hypostome", "tick.legs", "tick.hallersOrgan"; from the side "tick.legsFar", "tick.palpsFar"; questing "tick.blade"; in the bite view "tick.epidermis", "tick.dermis", and with "remove" "tick.tweezers" and, once it is out, "tick.biteMark".

ANT TRAILS
AntTrail draws how ants tell each other where food is, by a trail of scent, in the Argentine ant, the library's own, seen from above, between a nest and a cookie. Its foragers mark the way both going out and coming home, nearly all of them on every trip, and others follow the scent; it evaporates, so it lasts only while ants keep laying it. "ways" 1 draws one way: one ant searches, wandering, marking its way out faintly; it finds the food and comes home along its own scent, marking it more; from then on others leave the nest, the more the stronger the trail, and mark it again, so the way it wandered becomes the trail and grows; once the food is "gone", no ant comes home fed to renew it, and it fades. "ways" 2 draws two ways to the same food, one twice as long; each ant takes one at the nest and again at the food by the scent on each. The shorter's ants come back sooner, so it is marked again sooner and more often, and it wins while the longer fades. Argentine ants given such a bridge usually took the shorter within a few minutes; give no share of ants on each way, as the drawing's are its own. "time" counts round trips of the trail or of the shorter way, from 0 to 40, eight ants a round trip leaving the nest; every ant is worked out one by one, the same each time it is drawn, so a story moves "time" and the trail grows as it would:
  {"add": {"id": "trail", "use": "AntTrail", "props": {"time": {"$": "t"}, "gone": 20}}}
  {"animate": "t", "from": 0, "to": 2, "at": "searches", "over": "line", "ease": "linear"}
  {"animate": "t", "from": 2, "to": 15, "at": "follow", "over": "line", "ease": "linear"}
  {"animate": "t", "from": 15, "to": 40, "at": "fades", "over": "line", "ease": "linear"}
The scent cannot be seen: it is drawn as a violet band where an ant has laid it, named in the picture, as wide and deep as it is strong. Say what people get wrong. No ant is in charge: each follows the scent where it is, and the trail, and the choice of the shorter way, come out of many trips. Argentine ants that have made the trip also learn what they see on it, but where that and the scent disagree, most follow the scent; other ants find their way with no trail at all, a desert ant by the sky and a count of its strides, and some lead one nestmate at a time to food, tandem running. The ways are not drawn to any scale, and how much each ant lays and how fast the scent fades are judged.
Parts: "trail.nest", "trail.food" (until it is gone), "trail.scout" and "trail.search" (while the first ant is out), "trail.scent", "trail.foragers"; with "ways" 2, "trail.shorter" and "trail.longer".

FROGS AND TOADS
Anuran draws a frog or a toad from its parts, from either view: a short stiff body hinged at the hips, the hind legs folded in a Z beneath it, eyes on top of the head, an eardrum, a "vocalSac" (none, throat or pair), webbed or padded toes, smooth or warty skin and its markings. "hop" counts jumps, the hind legs unfolding and folding again, "swim" counts kicks, "call" counts calls, the sac swelling, and "shoot" counts shots of the tongue at a fly; its "mood" (calm, alert, calling, defensive, swimming) sits it up, fills its sac, or puffs it up with its hindquarters raised. "stage" (egg, tadpole, hindlegs, froglet, adult, or a number 0 to 4) draws its life cycle: set it from one stage to the next, or animate it, and what lies between is metamorphosis, the gills gone, the legs grown and the tail absorbed:
  {"add": {"id": "frog", "use": "Anuran", "props": {"stage": {"$": "s"}}}}
  {"animate": "s", "from": 1, "to": 4, "at": "change", "over": "line"}
Each stage is drawn at one size, not to scale. Parts: "frog.tail", "frog.gills", "frog.hindleg", "frog.tympanum", "frog.vocalSac", "frog.spawn".
"section": true lays a grown frog on its back and opens it from below, as a dissection does, the skin and muscle turned back: "frog.heart" over the three lobes of "frog.liver", "frog.lungs", "frog.stomach", "frog.smallIntestine", "frog.spleen", "frog.kidney", "frog.fatBody", "frog.bladder". These are drawn only in the cut, so label them then. It faces right on its back, so its own left side is the lower one: the stomach is there, and "frog.lung2" is the left lung. It is a male, with "frog.testis" and no eggs.

SALAMANDERS AND NEWTS
Salamander draws a salamander or a newt from its parts, from the side or "above": a long trunk on four short legs sprawled to the sides, four fingers and five toes, unclawed, a broad flat head and a long tail. A species is its lengths over its snout-vent length, with its "fin" (none; tail, above and below it; or back, from behind the head down the back and round the tail, "wavy" for a breeding male's notched crest), "gills" (three stalks either side of the head, fringed with filaments), "parotoids" (a poison gland behind each eye), costal "grooves" down its flanks, and its markings. "stride" counts steps: the trunk bends from side to side as a standing wave, its still points at the shoulders and hips, so each girdle swings forward with its feet, the feet in diagonal pairs. With mood "swimming", the legs fold back along the body and "swim" counts tail beats, a wave travelling from the head down the tail, growing as it goes. An animal with gills may keep them all its life, breeding as a larva (neoteny); "metamorphose", 0 to 1, takes it through the change it can be brought to, the gills and the fin shrinking away, and once they are gone they are not named. A salamander walks, then a gilled one turns adult:
  {"add": {"id": "sal", "use": "Salamander", "props": {"stride": {"$": "w"}}}}
  {"animate": "w", "from": 0, "to": 3, "at": "walks", "over": "line", "ease": "linear"}
  {"add": {"id": "larva", "use": "Salamander", "props": {"gills": true, "fin": "back", "metamorphose": {"$": "m"}}}}
  {"animate": "m", "from": 0, "to": 1, "at": "changes", "over": "line"}
"stage" takes a newt whose young are drawn (scene_library {"assets": "newt life cycle"}) through its life, by name or a number: egg (0, folded in a leaf), larva (1, gills, a fin, no legs yet), eft (2, on land, no gills or fin) and adult (3, a male's crest risen). Animate it, or set a stage name over a few seconds: the forelegs grow before the hind legs, the reverse of a tadpole's, and each stage is drawn at one size. "regrow", 0 to 1, takes the foreleg of a salamander with gills from cut to whole: the wound, still open, skin closed over it within hours, no growth for ten days, then the pale bud of new tissue, the blastema, lengthens to a cone and flattens to a paddle, and at 0.8, the 28th day, four fingers part in it; the rest takes weeks more. "close": "leg" draws that leg large, which is the view to explain it in:
  {"add": {"id": "leg", "use": "Salamander", "props": {"gills": true, "close": "leg", "regrow": {"$": "r"}}}}
  {"animate": "r", "from": 0, "to": 1, "at": "grows back", "over": "line"}
Their parts are drawn at their own times, so label them then: "sal.egg", "sal.embryo" and "sal.leaf" before 1, "sal.balancers" at 1; "leg.wound" at 0, "leg.woundEpidermis" at 0.1, "leg.blastema" from 0.3 to 0.8, "leg.newArm" after.
Parts: "sal.head", "sal.eye", "sal.nostril", "sal.mouth", "sal.parotoids", "sal.gills", "sal.fin", "sal.body", "sal.grooves", "sal.belly", "sal.pattern", "sal.foreleg", "sal.hindleg", "sal.forelegFar", "sal.hindlegFar", "sal.toes", "sal.tail". "sal.nose", "sal.back", "sal.flank", "sal.foot" and "sal.vent" are points on it.

APES AND MONKEYS
Primate draws an ape, a monkey or a lemur from its parts, from the side, or from the front upright, sitting, lying or hanging: arms as long as the legs or longer ("proportions": {"index": arm over leg, times 100, "chest": its girth over the height}), grasping hands and feet with an opposable first toe, a face looking forward over a "muzzle" (flat to long) under a brow ridge, and a "tail" (none, hanging, broken, prehensile or question). "pose" is stand (on all fours, on its knuckles, fists or palms: "walk"), upright, sit, lie, hang (from a branch) or climb (a trunk); "stride" counts steps, swings arm over arm along the branch, or moves up the trunk, and "beat" counts chest beats, upright in display. Its "mood" (calm, alert, display, grooming, feeding, resting) raises it, bares its teeth and bristles its hair, bends it over its arm to groom, or brings food to its mouth; "reach" puts a hand or foot on a point. Parts: "ape.hand", "ape.toe", "ape.tail", "ape.brow", "ape.branch".

OCTOPUSES AND SQUID
Cephalopod draws an octopus, a squid, a cuttlefish or a nautilus ("form") from its parts, from either view: a mantle behind a head with big eyes, a siphon under it, and arms that bend anywhere along their length and keep it, suckers on their inner side. An octopus's eight lie on the bottom, webbed at their roots; a squid or a cuttlefish has two longer tentacles with clubs, and fins, a squid's rhombic at its back, a cuttlefish's a skirt round its mantle; a nautilus is a coiled shell, a hood and about 90 small tentacles, and "section": true cuts the shell open to its chambers and siphuncle. "jet" counts jets, the mantle filling and squeezing, water spurting from the siphon and the body shooting mantle first, arms trailing; "crawl" counts an octopus's steps, "swim" fin beats, "strike" the tentacles shooting out to seize, and "clouds" dark bands passing down the skin. Its "mood" (calm, resting, alert, camouflaged, threatened, display, hunting) curls the arms, matches the bottom, pales and lets out ink, or shows a startle display; a nautilus withdraws, its hood over the aperture. Animate "camouflage" from 0 to 1 to watch the skin change:
  {"add": {"id": "cuttle", "use": "Cephalopod", "props": {"form": "cuttlefish", "camouflage": {"$": "c"}}}}
  {"animate": "c", "from": 0, "to": 1, "at": "change", "over": "line"}
Parts: "cuttle.mantle", "cuttle.siphon", "cuttle.suckers", "cuttle.club", "cuttle.fin", "cuttle.ink"; "cuttle.beak" points at the beak, hidden at the center of the arms.
"section": true on a squid lays it on its back and opens its mantle from below, as a dissection does: "squid.gills" at the sides, a "squid.branchialHeart" at the base of each and the "squid.systemicHeart" between them, "squid.inkSac" beside the rectum, "squid.digestiveGland", "squid.stomach", "squid.cecum" and "squid.pen". They are drawn only in the cut, so label them then. An octopus and a cuttlefish are not cut open.
"close": "skin" draws a patch of the skin of an octopus, a squid or a cuttlefish up close, a block cut away: on its surface, seen from a little above, "skin.chromatophores", elastic sacs of yellow, red or brown pigment, each ringed by "skin.radialMuscles"; on its cut face, under the "skin.epidermis", the sacs cut through, the "skin.iridophores", stacks of reflecting plates, and the white "skin.leucophores" in the "skin.dermis". When the muscles contract they pull each sac open into a wide disc and its pigment covers the skin; when they relax it springs back to a dot. Animate "camouflage" to open them and "paling" to shut them: the change is almost at once. A nautilus has none.

CRABS AND LOBSTERS
Crustacean draws a crab, a lobster or a crayfish, or a shrimp ("form") from its parts: a carapace over head and thorax, eyes on stalks, two pairs of antennae, a pair of claws each with a movable and a fixed finger, and walking legs whose planted feet stay where they stand. A crab is wide, faces the front unless told, and folds its abdomen under it, seen with "view": "below", narrow in a male and broad in a female; a long body trails a jointed abdomen with pleopods under it and a tail fan of telson and uropods, seen from the side or above. A lobster's "crusher" and "cutter" differ, "major" naming the side of its body the crusher is on; "claws": "fiddler" gives a male one huge claw. "sidle" counts a crab's sideways steps and "stride" steps forward, "swim" a shrimp's pleopod beats or a crab's "paddles", "pinch" the claws opening and closing, "wave" a fiddler's beckoning, and "flip" a long body's escape, its tail snapping under to throw it backward. A count moves the body in place, so carry the node along with it. Its "mood" (calm, resting, alert, threatened, feeding, swimming) raises it, opens and lifts its claws, or brings food to its mouth. "clawColor" colors its claws, and "fingers" and "tips" over it their fingers and tips. What a form doesn't do is refused in words. A lobster flips away:
  {"add": {"id": "lobster", "use": "Crustacean", "props": {"form": "lobster", "flip": {"$": "f"}}, "place": [{"origin": [{"$": "3 - 4 * f"}, -1]}]}}
  {"animate": "f", "from": 0, "to": 2, "at": "flees", "over": "line", "ease": "linear"}
"molt", 0 to 1, takes it out of its old shell: the shell opens, the soft animal comes out with each limb drawn from its old one, swells to its new size by 0.82, still soft, and is hard at 1. A crab backs out under the back of its carapace, so give it "view": "above"; a lobster or crayfish folds up out of the joint behind its carapace, thorax first, and flips its tail free, seen from the side. A shrimp's is not drawn.
  {"add": {"id": "crab", "use": "Crustacean", "props": {"asset": "blue_crab", "view": "above", "molt": {"$": "m"}}}}
  {"animate": "m", "from": 0, "to": 1, "at": "backs", "over": "line", "ease": "linear"}
Say what people get wrong: it does not grow a shell around itself once it is out. The new shell is already there under the old one, soft, and it swells with water before it hardens. Getting out takes a crab minutes; its shell is hard in two or three days, a lobster's in months. "crab.oldShell" is the shell it leaves, and the other parts are the animal's own. Label it once the animal is out, from 0.7: before that the animal lies across it, and the leader runs through both.
Parts: "lobster.crusher", "lobster.cutter", "lobster.carapace", "lobster.abdomen", "lobster.tail", "lobster.antenna"; on a crab "crab.claw", "crab.movableFinger", "crab.leg2"; with "paddles": true "crab.leg4" is its swimming leg and "crab.paddle" that leg's flat end; "crab.foot" points at its first walking leg's foot, which no claw covers.

SEA OTTERS
SeaOtter draws a sea otter afloat on its back, from the side (asset sea_otter): its belly and chest up, its head bent to face them, a stone on its chest, a mussel between its forepaws, and its long webbed hind feet up at the surface.
"crack", 0 to 1, is the whole of it: the mussel is struck on the stone six times, cracking a little more each time, breaks open at 0.72, and is at the mouth by 0.94. "water": false leaves the water out, for a scene that has its own.
  {"add": {"id": "ott", "use": "SeaOtter", "props": {"asset": "sea_otter", "crack": {"$": "k"}}}}
  {"animate": "k", "from": 0, "to": 1, "at": "cracks", "over": "line", "ease": "linear"}
Say what the drawing leaves out: a mussel takes about 35 blows, two a second, not six. The stone is a tool, 6 to 15 centimeters across, which an otter may keep for many dives; it carries food, and sometimes the stone, in a loose pouch of skin under its foreleg.
Parts: "ott.head", "ott.eye", "ott.nose", "ott.whiskers", "ott.body", "ott.foreleg", "ott.forelegFar", "ott.hindFoot", "ott.hindFootFar", "ott.tail", "ott.stone", "ott.mussel", "ott.water", "ott.surface"; and the anchors "ott.paw", "ott.belly", "ott.chest" and "ott.mouth".

HERMIT CRABS
HermitCrab draws a hermit crab in a whelk's shell, from the side (asset common_hermit_crab): its carapace, eyes on stalks, antennae, two claws, the right one larger, and two pairs of walking legs. Behind them its abdomen is soft and bare, and coils into the shell.
"withdraw", 0 to 1, draws it in until its large claw lies across the opening. "change", 0 to 1, moves it into a larger shell beside its own: it feels the empty shell with its claws, comes out of its old one, turns, its abdomen bare, and backs into the new one, so at 1 it faces the other way. Give one or the other, not both.
  {"add": {"id": "hc", "use": "HermitCrab", "props": {"asset": "common_hermit_crab", "change": {"$": "c"}}}}
  {"animate": "c", "from": 0, "to": 1, "at": "moves", "over": "line", "ease": "linear"}
Say what people get wrong. It did not make its shell and cannot make it larger: a sea snail did, and the crab must find another as it grows. It is not a whole crab hiding in a house: without a shell its back half is unarmored, and crabs fight one another over shells. Its last two pairs of legs are small and hold the shell from inside, so they are not drawn.
Parts: "hc.shell", "hc.claw", "hc.smallClaw", "hc.carapace", "hc.abdomen", "hc.eyes", "hc.antennae", "hc.legs", "hc.legsFar"; with "change" "hc.largerShell". The anchor "hc.opening" is the shell's opening.

PILL BUGS
Isopod draws a woodlouse that rolls into a ball, a pill bug (asset common_pill_woodlouse), from "above" (the default) or the "side". Its back is a row of hard plates, the tergites: the head, then the seven of the pereon, each over a pair of legs, then the five smaller ones of the pleon, and the pleotelson at the end with small uropods either side. Its second antennae are long; its first are tiny stubs between them.
"curl", 0 to 1, rolls it into a ball, drawn from the side: its back bends round, the plates outside, its legs fold in and its antennae are drawn in, until head meets tail.
  {"add": {"id": "bug", "use": "Isopod", "props": {"asset": "common_pill_woodlouse", "curl": {"$": "c"}}}}
  {"animate": "c", "from": 0, "to": 1, "at": "touched", "over": "line"}
Say what people get wrong. A pill bug is not an insect: it is a crustacean, kin to crabs and shrimp, with fourteen legs, not six, and it breathes through its pleopods, the limbs under its pleon. A pill millipede rolls up the same way but has 17 or 19 pairs of legs and 12 plates.
Parts: "bug.head", "bug.eyes", "bug.antennae", "bug.tergites", "bug.pleotelson", "bug.legs"; from above "bug.antennules" and "bug.uropods"; from the side "bug.legsFar" and "bug.seams", the plates' edges.

JELLYFISH AND ANEMONES
Cnidarian draws a jellyfish, a box jellyfish, a sea anemone or a hydra ("form") from its parts. The first two are medusae, a bell hanging mouth down that swims; the others are polyps, a column standing mouth up, fixed by its foot: one body plan turned over, so the two side by side explain each other. A bell is see-through, as far as "clarity" says: a clear one shows its stomach, gonads and canals, and a deeply colored one hides them, so label those where it is cut in half. A jellyfish has four oral arms round its mouth and tentacles round its margin, or under it in "clusters"; a box jellyfish has none of the arms, its tentacles on four pedalia and its eyes on the bell's flat sides. "tentacles" is how many to draw, fewer than some have: say the real number in words. "view": "above" shows the four gonads of a jellyfish, or an anemone's disc. "section": true cuts any of them in half, to show the jelly between its two skins, the stomach and the one opening to it.
"pulse" counts a bell's strokes: it squeezes fast, refills slowly and coasts, and what hangs from it follows later the farther down. A pulse keeps the bell where it is, so carry the node along the way it swims; in the mood "swimming" it tips the way it faces. "contract" counts an anemone or a hydra pulling in fast and opening slowly, and "feed" a tentacle bringing food to its mouth. Moods are states, not feelings, which these animals, with no brain, don't show: calm, swimming or hunting for a bell; calm, hunting or withdrawn for a column. Tentacles keep their length; "proportions": {"tentacles": …} lets them out. What a form doesn't have is refused in words. A jellyfish swims up:
  {"add": {"id": "jelly", "use": "Cnidarian", "props": {"pulse": {"$": "p"}}, "place": [{"center": [0, {"$": "-1.5 + 0.8 * p"}]}, {"height": 4}]}}
  {"animate": "p", "from": 0, "to": 3, "at": "pulses", "over": "line", "ease": "linear"}
How one stings: "close": "stingingCell" draws one of its stinging cells large, any of these animals', in its tentacle's skin under the skin of what touches it, and "sting" counts the cell firing: 0 shut, a hollow thread coiled in a capsule of venom; 1 something brushes the trigger hair; 2 the lid is open and the thread's stiff first length is through the skin; 3 the rest has turned inside out beyond it, its barbs now on the outside, and the venom is out. Nothing moves for the first third after 1, then all at once: a hydra's fires in less than a millionth of a second, about the fastest thing any cell does, so say it is slowed down enormously. Say what people miss: the sting is a thread fired from a cell, not poison on the skin, and each cell fires by itself at a touch, with no word from the animal, so a dead jellyfish, or a piece of a tentacle on the sand, still stings. A cell fires once, and another is grown.
  {"add": {"id": "cell", "use": "Cnidarian", "props": {"asset": "moon_jelly", "close": "stingingCell", "sting": {"$": "f"}}}}
  {"animate": "f", "from": 0, "to": 1, "at": "touches", "over": "line"}
  {"animate": "f", "from": 1, "to": 3, "at": "fires", "over": "line"}
A jellyfish's life: "stage" runs from 0 to 5, egg, larva, polyp, strobila, ephyra, adult, for a species whose "young" are drawn (moon_jelly), by name or animated. The larva swims off, settles on something hard and becomes a polyp, a small thing like an anemone; the polyp parts into a stack, a strobila; each disc of it swims away as a young jellyfish, an ephyra, whose arms "pulse" folds. So one egg makes many jellyfish, and the polyp is left to do it again. None is to scale, and a polyp is tiny. A box jellyfish's polyp does not stack but turns whole into one jellyfish, which is not drawn.
  {"set": "jelly", "props": {"stage": "strobila"}, "at": "stacks", "over": "line"}
Parts: "cell.nematocysts", "cell.stingingCells", "cell.lid", "cell.trigger", "cell.thread", "cell.barbs", "cell.venom", "cell.victim"; by stage "jelly.egg", "jelly.planula", "jelly.polyp", "jelly.strobila", "jelly.ephyra"; whole "jelly.exumbrella", "jelly.margin", "jelly.rhopalia", "jelly.arm1", "jelly.gonads", "jelly.tentacles"; cut in half "jelly.mesoglea", "jelly.stomach", "jelly.manubrium"; on an anemone "anemone.oralDisc", "anemone.column", "anemone.pedalDisc" and, cut, "anemone.pharynx", "anemone.mesenteries". "jelly.tentacle" and "jelly.arm" point at a tip.

WORMS
Annelid draws a segmented worm ("form") from its parts: an earthworm, a leech, a ragworm, a lugworm or a fan worm, each a tube of segments between the lobe over its mouth, the prostomium, and the last piece, round its anus, the pygidium. What differs is what each segment carries: an earthworm four pairs of setae and, a third of the way back, its clitellum; a leech rings, five to a segment, and a sucker at each end; a ragworm a parapodium either side, a fan of bristles on each; a lugworm bristles and gills along its thick trunk; a fan worm lives in a tube, its crown of radioles out of it ("tube": false shows the whole worm). A long thin worm is drawn at its true proportions, so its segments are fine: label them with the camera close, or cut it. "section": "across" cuts through one segment ("cut" picks which) and draws it large: the tube within a tube, the wall's circular and longitudinal muscle, the coelom, the gut, the vessels above and below it, the nerve cord and the nephridia; a leech's is packed with tissue round four channels. "section": "along" cuts the front of an earthworm or a ragworm down its middle, as far back as "cut", showing the septa between segments and the gut, hearts, brain and nerve cord in them.
Each moves by a count, at rest on whole numbers, its segments never added or lost and its length kept: "crawl" (an earthworm: a wave of squeezing runs back, each segment drawn long and thin, then short, thick and gripping), "loop" (a leech arches and reaches on between its suckers), "swim" (a ragworm: a wave runs forward along it, its parapodia paddling), "irrigate" (a lugworm pumps water through its burrow, waves from tail to head) and "retract" (a fan worm snaps its crown into its tube and slowly opens it again). A crawl or a loop moves the worm on within its node and sets it back at each whole count, so move the node along by as much: an earthworm a seventh of its length a count, a leech seven tenths. Moods are states: calm, probing or contracted for an earthworm, questing for a leech, swimming or feeding for a ragworm, feeding for a lugworm, withdrawn for a fan worm. "feed", 0 to 1, takes a leech through a meal, with the skin it bites drawn under it: both suckers hold, the blood runs into its crop, a long sac with pockets down its sides, and it swells to many times its weight at the same length. "close": "mouth" draws its front sucker from the skin's side instead, its three toothed jaws set like an upside down Y, the shape of the bite. "burrow", 0 to 1, draws an earthworm in its deep burrow with the soil cut away: at 0 its front end is stretched out over the ground, its tail held in the burrow, seizing a fallen leaf by the tip; by 1 it has drawn down with the leaf after it, the stalk left standing from the mouth among its castings, the earth it has eaten and passed. An earthworm of the leaf litter and compost ("lives": "litter") digs no such burrow and says so. What a form doesn't have is refused in words. An earthworm crawls, then is cut across:
  {"add": {"id": "worm", "use": "Annelid", "props": {"crawl": {"$": "s"}}, "place": [{"center": [{"$": "-3 + 1.4 * s"}, 0]}, {"width": 10}]}}
  {"animate": "s", "from": 0, "to": 3, "at": "strides", "over": "line", "ease": "linear"}
  {"set": "worm", "props": {"section": "across", "cut": 60}, "at": "inside"}
Parts: "worm.prostomium", "worm.segments", "worm.clitellum", "worm.setae", "worm.pygidium"; on a ragworm "worm.parapodia", "worm.palps", "worm.cirri"; on a leech "worm.anteriorSucker" and "worm.posteriorSucker", with "feed" "worm.crop", "worm.host", "worm.wound" and "worm.saliva", and with "close" "worm.jaws"; on an earthworm with "burrow" "worm.soil", "worm.burrow", "worm.castings" and "worm.leaf"; cut across "worm.circularMuscle", "worm.longitudinalMuscle", "worm.coelom", "worm.intestine", "worm.nerveCord", "worm.nephridia"; cut along "worm.septa", "worm.crop", "worm.gizzard", "worm.hearts". "worm.head" and "worm.tail" point at its ends.

FLATWORMS
Flatworm draws a planarian or a tapeworm ("form") from above and seen through, as under a microscope. A flatworm is flat and soft, unsegmented inside, and its gut, if it has one, has one opening. A planarian glides on a triangular head with an auricle at each side and two eyespots, each a pigment cup in a pale patch; its gut has one branch forward and two back, either side of the pharynx, which reaches the mouth on its underside mid-body. A tapeworm has no gut at all: it absorbs its food through its skin from the gut it lives in, holding on by the four suckers and the two rows of hooks on its head, the scolex.
"regrow" cuts a planarian in three, at 0, and grows each piece into a whole small worm by 1: pale new tissue, the blastema, buds from each cut, a head with its eyes forms in it, and then the old tissue is remodeled until each piece is in proportion. Each is as long as the piece it was, for it does not feed as it regrows.
  {"add": {"id": "pl", "use": "Flatworm", "props": {"asset": "planarian", "regrow": {"$": "r"}}}}
  {"animate": "r", "from": 0, "to": 1, "at": "regrows", "over": "line"}
"shed" counts the tapeworm's segments, proglottids, moving back from its neck: each grows from wider than long to longer than wide, matures with testes and an ovary, and fills with eggs in a branched uterus; each count, the last breaks off its end and drifts away, as they leave the body in the feces. "view": "scolex" draws the head up close, holding on among the gut's villi.
  {"add": {"id": "tw", "use": "Flatworm", "props": {"asset": "pork_tapeworm", "shed": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 3, "at": "sheds", "over": "line", "ease": "linear"}
Say what people get wrong. A planarian regrows from a piece as small as a 279th of one, but it takes a few weeks, so never give the drawing's pace as theirs. A pork tapeworm is two to eight meters long and has hundreds of proglottids; the drawing shows a few dozen, and the order of what grows in them. People are its host, not only pigs: they catch it from undercooked pork, and its larvae can live as cysts in a person's muscles and brain, as in a pig's. Where its organs lie and the colors are judged, for a planarian to tell its parts apart and a tapeworm is nearly white.
Parts: a planarian's "pl.body", "pl.eyespots", "pl.auricles", "pl.brain", "pl.nerveCords", "pl.gut", "pl.pharynx", "pl.neoblasts", "pl.spots"; while it regrows, "pl.blastema". A tapeworm's "tw.scolex", "tw.suckers", "tw.hooks", "tw.rostellum", "tw.neck", "tw.proglottids", "tw.testes", "tw.ovary", "tw.uterus", "tw.eggs", "tw.genitalPores"; as one breaks off, "tw.shedProglottid"; up close, "tw.villi", "tw.gutWall".

ROUNDWORMS
Heartworm draws how heartworm, the roundworm Dirofilaria immitis, gets into a dog: the library's dog and its yellow fever mosquito, three lenses, and a timeline of the months in your dog. "course" is one count, at rest on whole numbers: 0 a dog with heartworm, its blood holding microfilariae, the adults' young; 1 a mosquito bites it and takes them up; 2 in 10 to 14 days in the mosquito they grow into infective larvae, which move to its mouthparts; 3 it bites your dog, and they go in at the wound; 4 the months in your dog, each stage's bar over the days in which it begins: a molt at 3 to 12 days, young adults at 50 to 70, the lungs' arteries at 70 to 120, adults at 6 to 7 months; 5 the adults in the lungs' arteries and, when there are many, the heart's right ventricle, the females up to a foot long, living 5 to 7 years; 6 what a monthly preventive kills, shaded on the timeline: the larvae of the last 51 days, not the young adults past them.
  {"add": {"id": "hw", "use": "Heartworm", "props": {"course": {"$": "c"}}}}
  {"animate": "c", "from": 0, "to": 3, "at": "bites", "over": "line"}
  {"animate": "c", "from": 5, "to": 6, "at": "prevents", "over": "line"}
Say what people get wrong. The worm must grow in a mosquito to be infective, so it passes from dog to dog only by a bite. A preventive doesn't keep the bite or the larvae out: it kills the larvae that came in over the month before, so it is given every month. It is no treatment for adults: a dog that has them needs a vet. The heart is a sketch of a heart, not drawn from a dog's anatomy, and the worms in the lenses are drawn far larger than they are.
Parts: "hw.infectedDog", "hw.blood", "hw.microfilariae"; from 1 "hw.mosquito", "hw.takenUp"; from 2 "hw.inMosquito", "hw.larvae"; from 3 "hw.yourDog", "hw.bite"; from 4 "hw.inYourDog", "hw.infective", "hw.larva", "hw.young", "hw.arteries", "hw.adult"; from 5 "hw.inHeart", "hw.adults"; at 6 "hw.prevention".

SNAILS AND CLAMS
Gastropod draws a snail or a slug ("form"): a land snail, a sea snail, a slug or a nudibranch, a head and a foot it glides on, under a mantle that in a snail has grown a coiled shell. Bivalve draws a clam, a mussel, a scallop or a pearl oyster ("form": "pearloyster"): a body between two valves hinged at the top, the ligament opening them and the adductor muscles closing them. Every shell is drawn from the rule it grows by, the edge swept along a spiral, so a species is a few measures: a snail's "shell" gives its whorls, its height over its width ("shape"), its aperture's share of its height, its spire's angle or its growth in a whorl, a canal, ribs and cords, and "coil" right or left; a bivalve's gives its height and width over its length, and a scallop's ribs and ears. The shell never changes shape: it moves as one, and a snail's settles to the ground as it withdraws. Facing left shows the animal's other side, so a right-handed shell stays right-handed. Views: "side", "above", a snail's shell held to its aperture ("view": "aperture"), a bivalve end on ("view": "end").
Counts, at rest on whole numbers: "glide" (a snail or a slug moves on a tenth of its length a count, waves running forward along a land snail's or slug's sole; it is set back at each whole count, so move the node along by as much, a twelfth of its width), "withdraw" (a snail draws into its shell fast, a sea snail closing its operculum, and comes out slowly), "retract" (a land snail's or slug's tentacles roll in and out; a nudibranch draws in its rhinophores and gills), "close" (a bivalve's valves snap shut and slowly open), "dig" (a clam: the foot probes down, swells and pulls the shell to it) and "swim" (a scallop claps and moves off gape first, a third of its length a count). Moods: calm, alert, withdrawn or contracted for the snails and slugs; calm, feeding, digging or closed for the bivalves. "section": "along" cuts a snail's shell down its axis, the body coiled in its whorls; "section": "open" lays a bivalve in its left valve; on an opened pearl oyster "pearl", 0 to 1, grows a cultured pearl in its gonad, cut through: the bead and a graft of another oyster's mantle, the pearl sac closing round them by 0.3, then nacre laid over the bead in layers. What a form doesn't have is refused in words. A snail glides, then is cut:
  {"add": {"id": "snail", "use": "Gastropod", "props": {"glide": {"$": "s"}}, "place": [{"center": [{"$": "-2 + 0.5 * s"}, 0]}, {"width": 6}]}}
  {"animate": "s", "from": 0, "to": 3, "at": "glides", "over": "line", "ease": "linear"}
  {"set": "snail", "props": {"section": "along"}, "at": "inside"}
A clam opens to show its gills:
  {"add": {"id": "clam", "use": "Bivalve", "props": {"form": "clam", "section": "open"}}}
Parts: "snail.shell", "snail.spire", "snail.bodyWhorl", "snail.suture", "snail.aperture", "snail.foot", "snail.tentacles", "snail.eyes", "snail.pneumostome", "snail.mantle"; on a sea snail "snail.siphon", "snail.operculum"; on a nudibranch "snail.rhinophores", "snail.gills"; cut "snail.columella", "snail.digestiveGland", "snail.gonad", "snail.heart", "snail.kidney", "snail.mantleCavity", "snail.radula"; on a bivalve "clam.rightValve", "clam.umbo", "clam.hinge", "clam.ligament", "clam.growthLines", "clam.mantle", "clam.foot", "clam.incurrentSiphon", "clam.byssus", "clam.eyes"; opened "clam.anteriorAdductor", "clam.posteriorAdductor", "clam.gills", "clam.labialPalps", "clam.pallialLine", "clam.heart"; a pearl oyster's "spines", and opened its "lip", "nucleus", "graft", "pearlSac" and "pearl". "snail.apex" and "clam.umbo" point at the shell's first growth.

SEA STARS AND URCHINS
Echinoderm draws a sea star, a brittle star or a sea urchin ("form"), each built on five: five ambulacra run from the mouth on its underside toward its top, along each a radial canal of the water vascular system whose tube feet come out in rows, and the system opens to the sea through one sieve plate on top, the madreporite. A sea star's ambulacra run along its arms, the tube feet in a groove under each and an eyespot under each tip; a brittle star's arms are slender and jointed, set off from a small disc; an urchin's are folded up over a globe of plates, the test, spines all over it and five teeth in its mouth below. A species is a few measures: a star's disc, arm width and thickness over its reach and where its madreporite lies; an urchin's height and spines over its width, and its peristome. A star takes 5 to 24 "arms", its spines scattered with a row down each arm or in a net ("pattern"). Views: "above" (a star's and a brittle star's own), "side" (an urchin's) and "below", the oral face. Counts, at rest on whole numbers: "crawl" (a star creeps on its tube feet, each stepping in its own time, a thirtieth of its width a count; a brittle star rows on the pair of arms beside the one leading, a fifteenth; an urchin walks on its tube feet and oral spines, about a thirtieth), and "chew" (an urchin's teeth close and part). A crawl moves the animal on within its node and sets it back at each whole count, so move the node along by as much. Moods: calm; alert (a star feels ahead with its leading arm raised, an urchin raises its spines); feeding (a star humps over its food and turns its stomach out through its mouth, a brittle star lifts two arms into the water, an urchin parts its teeth). "section": "along" cuts a star down one arm and on through the disc to the madreporite, or an urchin down its axis, seen from the side: the madreporite, stone canal and ring canal, the radial canal with its ampullae and tube feet, and the gut and gonads round them. A star is cut at its true thickness, long and low: label its inside with the camera close. What a form doesn't have is refused in words. A sea star creeps, its leading arm raised, then is cut:
  {"add": {"id": "star", "use": "Echinoderm", "props": {"view": "side", "mood": "alert", "crawl": {"$": "s"}}, "place": [{"center": [{"$": "-1 + 0.19 * s"}, 0]}, {"width": 6}]}}
  {"animate": "s", "from": 0, "to": 3, "at": "creeps", "over": "line", "ease": "linear"}
  {"set": "star", "props": {"section": "along", "mood": null, "crawl": null}, "at": "inside"}
Parts: "star.arms", "star.disc", "star.madreporite", "star.spines", "star.eyespots"; below "star.tubeFeet", "star.ambulacralGroove", "star.mouth"; feeding "star.stomach"; on a brittle star "star.armSpines", "star.radialShields", "star.bursalSlits"; on an urchin "star.test", "star.ambulacra", "star.periproct", "star.teeth", "star.gills"; cut "star.stoneCanal", "star.ringCanal", "star.radialCanal", "star.ampullae", "star.cardiacStomach", "star.pyloricCeca", "star.gonad", an urchin's "star.lantern", "star.intestine". "star.tip" points at the leading arm's tip.

SEA CUCUMBERS
"form": "cucumber" draws a sea cucumber: the same five ambulacra drawn out along a soft body from the mouth in front to the anus behind, the animal lying on its side, two ambulacra along its back and three along its underside. Tube feet run down them; on a species with a sole (a flat underside) they walk in rows across it, and those on its back are papillae. Round the mouth, its feeding tentacles are tube feet too: branched and held into the current to catch food, or short and shield-tipped, shoveling sediment. "feed" counts it pushing one tentacle into its mouth and drawing it out, then the next; "crawl" creeps it on its feet; "contracted" draws it in, short and round. Some species throw out their gut when attacked and grow it again: "eviscerate" from 0 to 1 does it, through the anus or the torn front as the species does, and the gut and respiratory trees are named only then. "section": "along" cuts it down its middle:
  {"add": {"id": "cuke", "use": "Echinoderm", "props": {"form": "cucumber", "mood": "feeding", "crawl": {"$": "s"}, "eviscerate": {"$": "e"}}}}
  {"animate": "s", "from": 0, "to": 2, "at": "creeps", "over": "line", "ease": "linear"}
  {"animate": "e", "from": 0, "to": 1, "at": "threat", "over": "line"}
Parts: "cuke.body", "cuke.tentacles", "cuke.tubeFeet", "cuke.papillae", "cuke.sole", "cuke.mouth", "cuke.anus"; eviscerating "cuke.gut", "cuke.respiratoryTrees"; cut "cuke.bodyWall", "cuke.muscleBand", "cuke.radialCanal", "cuke.calcareousRing", "cuke.pharynx", "cuke.ringCanal", "cuke.polianVesicle", "cuke.ampullae", "cuke.intestine", "cuke.cloaca", "cuke.respiratoryTrees", "cuke.gonad", "cuke.gonopore".

BATS
Bat draws a bat, its wing a hand: the humerus, the forearm, a short clawed thumb free of the wing, and four long fingers, each a metacarpal and its phalanges. Skin stretches between them: before the arm (the propatagium), between the fingers (the dactylopatagium), from the fifth finger to the body and the ankle (the plagiopatagium), and between the legs and the tail (the uropatagium), held out by a spur from the ankle, the calcar. A species is its bones' lengths over its forearm, so the wing spans what was measured, with its ears, its tragus, a claw on the second finger (a fruit bat's) and a long or short tail. Views: "below" (the wing as a field guide shows it), "above", "side" and "front". "flap" counts wingbeats, at rest on whole numbers: the wings swing down, then up, folding a little on the way up. Moods: flying, gliding, or roosting, hanging head down by its feet, wings folded, drawn from the side or the front. "call" counts echolocation calls: each spreads from the mouth over the first half of a count, and with "prey", an insect that many forearms ahead, its echo comes back over the second; "clicks" makes them pairs of tongue clicks. A call and its echo are named only while they are drawn. A bat beats its wings, then calls to a moth ahead:
  {"add": {"id": "bat", "use": "Bat", "props": {"view": "side", "flap": {"$": "w"}, "call": {"$": "c"}, "prey": 3}}}
  {"animate": "w", "from": 0, "to": 4, "at": "flies", "over": "line", "ease": "linear"}
  {"animate": "c", "from": 0, "to": 2, "at": "calls", "over": "line", "ease": "linear"}
Parts: "bat.humerus", "bat.forearm", "bat.thumb", "bat.metacarpals", "bat.phalanges", "bat.claws", "bat.propatagium", "bat.dactylopatagium", "bat.plagiopatagium", "bat.uropatagium", "bat.calcar", "bat.legs", "bat.feet", "bat.tail", "bat.body", "bat.head", "bat.muzzle", "bat.ears", "bat.tragus", "bat.eyes", "bat.leftWing", "bat.rightWing"; calling "bat.call", "bat.echo", "bat.prey"; roosting "bat.perch". "bat.wingtip" and "bat.digit2" to "bat.digit5" point at the fingertips, "bat.wrist" and "bat.elbow" at the joints.

SPONGES
Sponge draws a sponge from its growth form ("form"): a vase, a barrel or a cluster of "tubes", each a cup round its spongocoel opening at an osculum; a crust over rock, its oscula on chimneys; or flat branches, their oscula in rows. A sponge has no tissues or organs: it is cells round a system of canals, and the lesson is the water. "flow" counts it on, at rest on whole numbers: in slowly through pores all over the skin, out fast through the osculum. The mood "resting" stops the current, as sponges do for minutes or hours. "canals" is how the wall is built, which limits how big a sponge grows: asconoid, a thin tube round one cavity, a few millimeters; syconoid, the wall folded into radial canals; leuconoid, a thick body of canals and small chambers, the only one that grows large, and the only one a barrel, a crust or branches may have. "section": "along" cuts it down its axis to those canals; "section": "wall" magnifies a piece of the wall to its cells: pinacocytes and the pores between them, the mesohyl with its amoebocytes, the spicules ("spicules": calcareous, siliceous or none) and spongin that hold it up, and the choanocytes, whose flagella drive the water and whose collars sieve its food. "size" is its height (a crust's width) in centimeters. The current, and a closer look:
  {"add": {"id": "sponge", "use": "Sponge", "props": {"form": "barrel", "flow": {"$": "f"}}}}
  {"animate": "f", "from": 0, "to": 3, "at": "pumps", "over": "line", "ease": "linear"}
  {"set": "sponge", "props": {"section": "wall"}, "at": "cells"}
Parts: "sponge.body", "sponge.osculum", "sponge.spongocoel", "sponge.inflow", "sponge.outflow"; cut "sponge.incurrentCanals", "sponge.chambers", "sponge.excurrentCanals"; magnified "sponge.pinacocytes", "sponge.ostia", "sponge.choanocytes", "sponge.collars", "sponge.flagella", "sponge.amoebocytes", "sponge.spicules", "sponge.spongin".

CORALS
Coral draws a stony coral, a colony of small polyps joined by a sheet of living tissue over the limestone skeleton it lays down under itself, each polyp in a cup of it, its corallite. "form" is how the skeleton grows: branching (antlers, white at the growing tips), massive (a mound of round corallites), brain (a dome of meandering valleys, a row of polyps down each, between ridges) or plate (a table of fused branches on a stalk). Its color is the algae living in its tissue. The mood "night" brings the polyps out of their cups to feed, tentacles spread; "day" draws them in; "bleached" is a colony that has lost its algae, the tissue clear over white skeleton, alive and able to recover; "extend" and "bleach" (0 to 1) drive the two. At colony scale corallites are drawn no closer than the eye can tell apart, so fewer and larger than life: say so, and show "view": "close", a patch of surface at true size, calices with their septa and the polyps in them. "section": true cuts one polyp down its middle in its corallite: tentacles with their stinging cells, the oral disc, mouth and pharynx, the mesenteries and their filaments in the gut cavity, the epidermis, mesoglea and gastrodermis full of algae, the calicodermis laying down skeleton, and the skeleton itself. Night falls on a polyp:
  {"add": {"id": "coral", "use": "Coral", "props": {"form": "massive", "section": true, "extend": {"$": "e"}}}}
  {"animate": "e", "from": 0, "to": 1, "at": "night", "over": "line"}
Parts: "coral.colony", "coral.corallites", "coral.polyps", "coral.branches", "coral.axial", "coral.valleys", "coral.ridges"; close "coral.septa", "coral.tentacles", "coral.mouths"; cut "coral.tentacles", "coral.mouth", "coral.pharynx", "coral.mesenteries", "coral.cavity", "coral.gastrodermis", "coral.zooxanthellae", "coral.calicodermis", "coral.skeleton", "coral.septa", "coral.coenosarc".
CoralReef is how a reef is built, one place at four sizes at once: a polyp, its colony, the reef's edge, and the island cut open. A yellow ring on each is what the one before it shows, and each has its scale and its pace. "course": 0 a larva has settled on rock; 1 a polyp, three months on, atop the floors of limestone it has laid under itself, one a month; 2 a colony, budded from it and 100 years old, a living skin over dead skeleton; 3 a fringing reef at the shore, 10,000 years; 4 a barrier reef, the island sunk 350 m and a lagoon between; 5 an atoll, the island gone under and 1,405 m of limestone on it.
  {"add": {"id": "reef", "use": "CoralReef", "props": {"asset": "coral_reef", "course": {"$": "c"}}}}
  {"animate": "c", "from": 0, "to": 1, "at": "floors", "over": "line"}
Begin with the polyp and its floors: a reef is those, piled up, and only its top is alive. The polyp's algae feed it on sunlight, so a reef lives in the top 30 m or so and has to keep growing up as its island sinks. Say the three paces together: a coral grows 1 cm a year, the reef 3 mm, since much is broken and worn, and the island sinks 0.1 mm at most, so the reef keeps up. Pink algae cement the rubble. A large parrotfish wears away some 460 kg of reef a year and leaves it as sand. The sinking island is Darwin's account, borne out by drilling; that it shaped the atolls we see is disputed, since the sea, falling and rising in the ice ages, hollowed old reefs and built up their rims: give it as the classic account. For bleaching use Coral, "mood": "bleached": a bleached reef can wear away faster than it grows.
Parts: "reef.polyps", "reef.zooxanthellae", "reef.skeleton"; "reef.livingSkin", "reef.deadSkeleton", "reef.crust", "reef.parrotfish", "reef.sand"; "reef.corals", "reef.reefLimestone", "reef.lightLimit"; "reef.volcano", "reef.reefRing", "reef.lagoon", "reef.islets", "reef.age". The crust, the fish, the sand and the reef are drawn from 3, the lagoon and islets from 4. It fills the frame, so to name parts give the Callouts "numbered": true, or frame one picture with the camera, "reef.polypsPicture", "reef.colonyPicture" or "reef.reefPicture".

CELLS
Cell draws one cell cut open, every organelle a part to name. Its form ("form") is its architecture: round, an animal cell's, a membrane with no wall; walled, a plant cell's, a wall crossed by plasmodesmata, chloroplasts, and a large central vacuole that presses the rest against the wall; rod, a bacterium's, with a nucleoid and no nucleus or other organelle with a membrane, in a membrane, a wall, an outer membrane and a capsule, with pili and flagella; budding, a yeast's, walled, its daughter growing from its side; ciliate, a slipper covered in cilia, with an oral groove, a large nucleus and a small one; amoeboid, flowing into its pseudopods; flagellate, a Euglena's, green, with a flagellum and no wall; disk, a red blood cell's. A neuron and a synapse are below, then the blood's cells, muscle and epithelium. Which organelles it holds is counts: "organelles": {"mitochondria": 12, "lysosomes": 0}, each up to what reads, and more than fit are drawn smaller; a form refuses what its kind of cell lacks. "sizes" and "colors" are by organelle too ("colors": {"mitochondria": "orange"}), and "size" is the cell's length in micrometers; the drawing fits the node, so say how big it is.
It is not to scale where nothing could be seen if it were: membranes, ribosomes, nuclear pores, filaments, cilia and pili are drawn far too large, and there are fewer of them, of the chromosomes and of most organelles than a cell holds. A grown plant cell's vacuole fills up to 80% of it (Wikipedia, "Vacuole") and is drawn over about half, so the organelles pressed round it can be read. Say so when size or number is the point.
"divide" steps a cell through its division, at rest on whole numbers: a round cell's mitosis, 0 interphase, 1 prophase (chromosomes condensed), 2 prometaphase (the nuclear envelope gone, the spindle taking hold), 3 metaphase (lined up), 4 anaphase (the copies pulled apart), 5 telophase (two nuclei forming, the cell pinching) and 6 two cells; a rod's binary fission, 1 its DNA copied, 2 two nucleoids in a longer cell, 3 pinching at its septum, 4 two cells; a yeast's, 1 a bud, 2 the nucleus at the neck, 3 a nucleus in each, 4 two cells. The frame it needs widens as it divides, so leave room at its sides. A plant cell divides by building a cell plate, which is not drawn: it refuses "divide".
  {"add": {"id": "cell", "use": "Cell", "props": {"divide": {"$": "d"}}}}
  {"animate": "d", "from": 0, "to": 1, "at": "condense", "over": "line"}
  {"animate": "d", "from": 1, "to": 3, "at": "middle", "over": "line"}
"germ_cell" goes through the other division, meiosis, which makes eggs and sperm: one cell to four, each with half the chromosomes and no two alike. Its "divide": 0 its DNA copied, 1 each chromosome joined to its match from the other parent, the two exchanging an arm's end (crossing over), 2 the pairs lined up, 3 the pairs parted, each chromosome still two copies joined, 4 two cells with one of each pair, 5 lined up again, one by one, 6 the copies parted, 7 four cells. Its chromosomes are in two colors, one for each parent, as in mitosis.
  {"add": {"id": "cell", "use": "Cell", "props": {"asset": "germ_cell", "divide": {"$": "d"}}}}
  {"animate": "d", "from": 0, "to": 1, "at": "trade", "over": "line"}
Two things make the four differ. Crossing over mixes each chromosome. And which way round each pair lines up is chance: "lineup" is "mixed" (one parent's chromosomes go to both sides) or "together" (to one side), so show 2 to 7 each way. With 23 pairs, as people have, that chance alone gives over 8 million kinds.
People mix the two divisions up, so set them side by side: the same cell with "division": "mitosis" beside it, whose "divide" is the steps above. Stop both as they line up, mitosis at 3 and meiosis at 2: single file against pairs. Mitosis gives two cells like the first; meiosis gives four with half. The number halves at meiosis's first division, not its second, and no DNA is copied between the two. Only germ cells, in ovaries and testes, do it.
Simplified: two pairs, and one exchange to each, where people have 23 pairs and one or two to each; the nucleus doesn't form again between the divisions; the four cells' chromosomes stay wound so they can be compared; its other organelles are left out. The four are alike in size, as sperm are when they are made. An egg keeps nearly all of the cytoplasm, and the other cells, its polar bodies, are tiny and usually die.
Counts, at rest on whole numbers: "swim" beats a ciliate's cilia or a Euglena's flagellum, or turns a bacterium's flagella in a bundle, "crawl" puts out an amoeba's pseudopods in front and draws them in behind, "pump" fills and empties a contractile vacuole, and "feed" takes food down a ciliate's gullet into a food vacuole. It stays where it is: move the node to travel.
  {"add": {"id": "am", "use": "Cell", "props": {"form": "amoeboid", "crawl": {"$": "c"}}}}
  {"animate": "c", "from": 0, "to": 3, "at": "flows", "over": "line", "ease": "linear"}
A nerve's signal is two drawings. "neuron" is a cell body with its dendrites, and an axon in myelin out to its terminals; "synapse" is no whole cell but the place two meet, up close: an axon's terminal over the next cell's dendrite. To explain how a nerve carries a signal, show the neuron, run its signal, then go to the synapse ({"set": "cell", "props": {"asset": "synapse", "signal": 0}}, or a node of its own).
"signal" is how far a neuron's action potential has come, a step for each place it is made anew: 0 at rest, 1 the start of the axon, then each node between two sheaths, then the terminals, then at rest again, so with the 5 sheaths it is drawn with, 2 to 5 are the nodes, 6 the terminals and 7 is rest. Between steps the current runs on inside the axon under the sheath, and before 1 the dendrites take theirs to the cell body. One step a sentence shows it jumping; run from 0 to 7 in a line shows one signal, and to 21 three.
  {"add": {"id": "cell", "use": "Cell", "props": {"asset": "neuron", "signal": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 6, "at": "jumps", "over": "line", "ease": "linear"}
"organelles": {"myelin": 0} is a bare axon, its signal running on without a jump from 1 to 2, the terminals: slower in life, so give it the longer line. "dendrites", "myelin" (its sheaths) and "terminals" are counts. @cell.signal is where the signal is, @cell.node1 the first node.
"release" is a synapse's: 1 the signal in and calcium entering, 2 the vesicles open into the cleft, 3 the transmitter on its receptors and sodium entering the next cell, 4 at rest again, the transmitter cleared and the vesicles filled.
  {"add": {"id": "syn", "use": "Cell", "props": {"asset": "synapse", "release": {"$": "r"}}}}
Neither is to scale. The axon is about three cell bodies long, and a motor neuron's runs up to a meter, thousands of them; a sheath is three times as long as its axon is wide, and is 100 to 1000 in life, so nodes lie far apart and several fire at once. Of about 200 vesicles in a terminal 16 are drawn; the cleft, 20 to 40 nanometers, is to the vesicles' scale, its membranes, channels and ions far too large.
The blood's cells are "red_blood_cell", "neutrophil" and "lymphocyte", told apart by their nuclei: none, two to five lobes joined by strands ("organelles": {"nuclearLobes": 4}), and one that nearly fills the cell. A red blood cell is cut open, a dimpled disk thin in its middle, or "whole": true. Every Cell is drawn 2 long whatever its size, so to stand several together give each {"scale"} its size times one number, at 0.1 a micrometer 0.75 for the red cell (7.5), 0.85 for the lymphocyte (8.5) and 1.3 for the neutrophil (13), and say the sizes.
"engulf" takes an amoeboid cell's prey in, by the same steps in a neutrophil and an amoeba: 1 the prey against it, 2 its pseudopods round it, 3 closed in a vacuole within, 4 its lysosomes (a neutrophil's granules) emptied into the vacuole and the prey breaking down, 5 at rest again. "prey" is "ciliate" or "bacterium", both at the cell's own scale, so a neutrophil takes only a bacterium. The frame grows to hold the prey.
  {"add": {"id": "cell", "use": "Cell", "props": {"asset": "neutrophil", "engulf": {"$": "g"}}}}
  {"animate": "g", "from": 0, "to": 2, "at": "surrounds", "over": "line"}
"osmosis" is what salt water and fresh do to a whole red blood cell or plant cell, either way from the normal cell at 0 and at rest on whole numbers. The red cell: -1 in salt water, shrunk and spiky; 1 in fresh water, swollen to a ball; 2 burst, its hemoglobin let out. The plant cell: -1 limp, its membrane just leaving the wall; -2 drawn well in from it, the salty water outside filling the gap. Fresh water only keeps a plant cell firm against its wall, which is 0, so it goes no higher. Run it from 0 either way; a run from -1 to 1 passes through the normal cell.
  {"add": {"id": "cell", "use": "Cell", "props": {"asset": "red_blood_cell", "osmosis": {"$": "o"}}}}
  {"animate": "o", "from": 0, "to": -1, "at": "salt", "over": "line"}
"euglena_gracilis" is neither plant nor animal. It has a plant's chloroplasts and no wall, and it swims; in the light it makes its own food, and in the dark it lives on food dissolved in the water. So it shows that plants and animals aren't the only kinds of living thing. "dark", 0 to 1, takes it from light to days without it: the sunlight goes, its chloroplasts shrink and pale, and food comes in from the water. The light and the food are drawn only while "dark" is given, even at 0, which makes the frame taller, so give it from the first.
  {"add": {"id": "cell", "use": "Cell", "props": {"asset": "euglena_gracilis", "dark": {"$": "k"}}}}
  {"animate": "k", "from": 0, "to": 1, "at": "dark", "over": "line"}
It doesn't swallow its food here: it soaks it up through its surface. Run back to 0 and the chloroplasts grow again, which takes about three days. They are green algae's, taken in by an ancestor long ago. The red eyespot doesn't see: it shades the light sensor beside it, and as the cell rolls the shade comes and goes, which tells it where the light is. It stays in place and doesn't roll; in life it swims 50 to 100 micrometers a second, turning over once or twice. Its flagellum's path beside it is simplified, its pellicle far too thick, with too few strips, and the food far too large.
Why the water moves is Osmosis (figures/photosynthesis), and the protein it goes through is Membrane's "osmosis" (figures/membranes): show that, then what it does to the cell, then, for a plant's, the whole plant wilting (Plant's "water" and "wilt", figures/plants). A red cell's membrane hardly stretches, so its ball is narrower than its disk and holds about half as much again. How far each cell shrinks, the number of spikes, the tear and the threads to the wall are drawn to be read, not to scale.
42 of a neutrophil's granules are drawn of about 200, and 150 molecules of hemoglobin of about 300 million, all far too large.
MuscleFiber draws a skeletal muscle at two scales. "form": "fiber" is one cell, its membrane cut back from the myofibrils that fill it and the net of sarcoplasmic reticulum around them; "sarcomere" is one unit of a myofibril up close, its filaments side by side. "contract" drives both, at rest on whole numbers: 1 the signal down the T tubules and calcium out of the net, onto the thin filaments, 2 shortened, 3 relaxed again, the calcium taken back; run on to repeat. The filaments slide and keep their lengths: the A band stays as wide, and the I bands and the H zone narrow. To explain how a nerve moves a muscle, show the neuron's signal, NeuromuscularJunction (figures/neuromuscular), the fiber's "contract", then the sarcomere's.
  {"add": {"id": "sar", "use": "MuscleFiber", "props": {"form": "sarcomere", "contract": {"$": "k"}}}}
  {"animate": "k", "from": 0, "to": 1, "at": "calcium", "over": "line"}
  {"animate": "k", "from": 1, "to": 2, "at": "pull", "over": "line"}
Along a sarcomere its filaments are to scale, shortening from 3.2 to 2.6 micrometers. Nothing across it is, nor anything of the fiber: a fiber is up to 100 micrometers thick and holds thousands of myofibrils, where five are drawn, and its sarcomeres are drawn far too long. The synapse here is between two neurons; a motor neuron's on a muscle is built otherwise, and is NeuromuscularJunction's (figures/neuromuscular).
Epithelium draws the sheet that lines the small intestine, cut down through: tall cells side by side ("cells", 2 to 7) on their basement membrane, "microvilli" of each on the free side (0 to 14; 0 leaves them out), and between them, from the free side down, what joins them: tight junctions that seal, adherens junctions and desmosomes that hold, gap junctions that let small molecules through, and hemidesmosomes to the membrane below. Nothing in it moves. Its junctions, microvilli and basement membrane are far too large and its microvilli too few: a square millimeter of the small intestine has about 200 million.
A part is named only while it is drawn: "cell.chromosomes" from "divide" 0.5, "cell.nucleolus" only between divisions. Label the few parts the line is about, not all of them. A virus is not a cell: Virus draws one (figures/viruses).
Parts: "cell.membrane", "cell.cytoplasm", "cell.nucleus", "cell.nucleolus", "cell.nuclearEnvelope", "cell.nuclearPores", "cell.chromatin", "cell.roughER", "cell.smoothER", "cell.ribosomes", "cell.golgi", "cell.mitochondria", "cell.cristae", "cell.lysosomes", "cell.peroxisomes", "cell.vesicles", "cell.centrosome", "cell.cytoskeleton"; dividing "cell.chromosomes", "cell.kinetochores", "cell.spindle", "cell.contractileRing", and in meiosis "cell.maternal" and "cell.paternal" (each parent's), with @cell.crossover at 1; a plant's "wall", "chloroplasts", "grana", "stroma", "vacuole", "tonoplast", "plasmodesmata"; a bacterium's "nucleoid", "plasmids", "peptidoglycan", "outerMembrane", "capsule", "pili", "flagella"; a yeast's "bud", "budScars"; a ciliate's "cilia", "oralGroove", "gullet", "macronucleus", "micronucleus", "contractileVacuoles", "canals", "foodVacuoles", "trichocysts"; an amoeba's "pseudopods", "ectoplasm", "endoplasm"; a Euglena's "pellicle", "flagellum", "shortFlagellum", "reservoir" (the pocket they grow in), "eyespot", "lightSensor", "chloroplasts", "pyrenoids", "paramylon" (its stored food), "contractileVacuoles", and with "dark" "sunlight" and "nutrients" (the food); a neuron's "cellBody", "dendrites", "axon", "axonHillock", "myelin", "nodes", "schwannNuclei", "terminals", "vesicles", and "signal" off rest; a synapse's "terminals", "vesicles", "neurotransmitter", "calciumChannels", "presynapticMembrane", "cleft", "receptors", "postsynapticMembrane", "dendrites" (the next cell's), and as they come "calcium", "sodium" and "signal"; a red blood cell's "dimple", "hemoglobin" and "cytoskeleton", and shrunk "spikes"; a plant cell's "gap" and "threads" as it draws in from its wall; a neutrophil's "nuclearLobes", "azurophilGranules", "specificGranules"; engulfing "prey", "phagocyticCup", then "phagosome". A fiber's "sarcolemma", "tubuleMouths", "nuclei", "myofibrils", "sarcoplasmicReticulum", "terminalCisternae", "tTubules", "triads", "mitochondria", "zDiscs", "aBand", "iBand", "hZone", "signal", "calcium"; a sarcomere's "thickFilaments", "myosinHeads", "thinFilaments", "tropomyosin", "troponin", "titin", "zDiscs", "mLine", its bands and "calcium". An epithelium's "microvilli", "glycocalyx", "terminalWeb", "tightJunctions", "adherensJunctions", "desmosomes", "gapJunctions", "hemidesmosomes", "keratin", "basementMembrane", "basalLamina", "nuclei".

GRAM STAIN
GramStain draws the two kinds of bacterial wall and the stain that tells them apart, in views by "shows", each by "step", the first unless given. "walls": 0 a gram-positive envelope (B. subtilis's) beside a gram-negative one (E. coli's), named and measured; 1 S. aureus's between them, since walls differ. "stain", the two and the whole cell beside each: 0 before; 1 violet, into both; 2 iodine, which joins it; 3 the rinse, which breaks up the outer membrane and takes the violet from the thin-walled cell; 4 pink, which shows only there. "seen": 0 a color and a shape, under a microscope; 1 the four they make, one kind of each named. "use": 0 what it tells and what it doesn't; 1 those that don't stain clearly.
  {"add": {"id": "gr", "use": "GramStain", "props": {"asset": "gram_positive_negative", "shows": "stain", "step": {"$": "s"}}}}
  {"animate": "s", "from": 2, "to": 3, "over": "line"}
It writes its own titles, names and numbers, so give it the frame and don't label it again.
The envelopes are to one scale from the inside out: a wall of 33 nanometers in B. subtilis and 19 in S. aureus, against 3 to 7 of peptidoglycan in E. coli, with 24 between its membranes; the bar is 10. Say what is missed: gram-negative isn't "no wall", it is a thin one with a second membrane over it; the pink dye goes into both, and only shows where the violet is gone; and color and shape are two things, so round and rod-shaped bacteria are of either color.
Hedge where the violet is held: the usual account has it reach the cell's inside, and a study of 2015 found it stays in the wall. Not all stain clearly: mycoplasmas have no wall, mycobacteria's is rich in lipids, some gram-positive kinds look pink as they age, and archaea aren't bacteria.
It is the principle and not a procedure: it gives no amounts or times, and nothing on growing or handling bacteria, or on what to give for an illness. A whole bacterium cut open is Cell's ("e_coli"), and what penicillin does to a wall "antibiotic".
Parts: "gr.positive", "gr.negative" ("walls" at 0, and "stain"); "gr.teichoicAcids", "gr.outerMembrane", "gr.lipopolysaccharide"; "gr.subtilis", "gr.aureus", "gr.coli" ("walls" at 1); "gr.positiveCell", "gr.negativeCell", "gr.dyeHeld" ("stain"); "gr.seenMixed", "gr.violetRound", "gr.violetRod", "gr.pinkRound", "gr.pinkRod" ("seen"); "gr.fourGroups" ("use" at 0); "gr.noWall", "gr.lipidWall", "gr.agedWall", "gr.archaea" ("use" at 1).

REFLEX ARC
ReflexArc draws how a reflex arc works, in the withdrawal reflex: a fingertip on something hot, the arm pulled back by the spinal cord, and the pain felt after. On the left is the arm from the side, the biceps in front and the triceps behind; on the right the cord cut across at the neck, drawn far larger, its back up and its front down. "course" follows the signal round, at rest on whole numbers: 0 the fingertip on the hot plate; 1 the skin senses the heat; 2 a sensory nerve cell carries it to the cord and in at the back, its cell body in a swelling on the root just outside; 3 a short nerve cell in the cord passes it to a motor nerve cell, and another short one stops the triceps' motor cell; 4 out at the front to the biceps, which pulls while the triceps is let go; 5 the elbow bent, the hand clear; 6 the signal that set off at 2 reaches the brain, drawn small at the upper right and lit, and only now is the pain felt. That signal crosses the cord in front of its canal and turns up it at the front and side of the other half, where a ring with a dot marks a fiber coming toward the viewer; the broad band from there to the brain is the way up the cord, not a nerve.
  {"add": {"id": "arc", "use": "ReflexArc", "props": {"asset": "reflex_arc", "course": {"$": "c"}}}}
  {"animate": "c", "from": 1, "to": 2, "at": "cord", "over": "line"}
Take it a step a line, and say what people miss: the cord does this without waiting for the brain, which is told by a longer way, so the hand has begun to move before it hurts. Don't say the brain has no say, though: the reflex is under its control from above, and people who were distracted had a larger one.
This is the withdrawal reflex, with at least one cell between the sensory and the motor cells in the cord, set off by pain. The knee jerk is another reflex: a tap on the tendon stretches the muscle, and its sensory cell meets the motor cell with none between, so it is set off by stretch, not pain. Don't mix the two. This drawing is not the knee jerk, and the library doesn't draw that one.
No times and no speeds are drawn, only the order, so don't add numbers. One cell of each kind is drawn where a reflex uses many, and the muscles are simple shapes. For the real muscles and bones, use Anatomy's "elbow_muscles" (figures/anatomy), whose "bend" moves them the same way.
Parts: "arc.arm", "arc.hand", "arc.hot", "arc.skin", "arc.sensory", "arc.cellBody", "arc.cord", "arc.interneuron", "arc.motor", "arc.pulling" (the biceps), "arc.letGo" (the triceps), "arc.brain".

A HEARTBEAT
BeatingHeart draws one heart, flat, with its four chambers (the atria above, the ventricles below), its four valves, the vessels in and out, and blood moving through. "course" counts a beat, at rest on whole numbers: 0 filling, the valves between the chambers open; 1 the upper chambers squeezed, topping the lower ones up; 2 "lub", blood pushing those two valves shut; 3 the squeeze, blood going out by the two valves out of the heart; 4 "dub", blood pushing those two shut; 5 filling again. 5 to 10 are another beat. All four valves are shut at each sound, and no blood goes through any.
  {"add": {"id": "h", "use": "BeatingHeart", "props": {"asset": "beating_heart", "course": {"$": "c"}, "drop": true}}}
  {"animate": "c", "from": 0, "to": 1, "at": "fill", "over": "line"}
Why it goes thump thump, or lub-dub: two sounds a beat, each from two valves shutting. The squeeze pushes blood back against the valves between the chambers, and they shut: lub. When the squeeze is over, blood in the arteries falls back against the valves out, and they shut: dub. The blood shuts them; the muscle doesn't make the sound. For a child: a heart squeezes, and it has doors that open one way. Thump, two doors shut. Thump, the other two shut. "drop" isn't needed for this one.
How blood flows through it: "drop": true marks one drop with a gold ring, to follow by the ring when its color changes. From 0 to 4 it comes from the body to the right side and out toward the lungs; at 5, in a later beat, it is back from the lungs, red, and by 10 it has gone out to the body. Between them it has gone through the lungs, which aren't drawn: about 8 beats from the right ventricle to the left in adults at rest, so say "some beats later", never "the next beat".
Say what people miss. The two sides don't take turns: both fill together and both squeeze together, each with its own blood, and the drop's path takes in more than one beat. Most of the filling comes before the upper chambers squeeze, which add only the last 20 to 30%. The left and right are the person's own, as the picture says, so they are swapped for the viewer: say it once.
Red is blood with oxygen, and blue is blood that has given much of it up. That is only the drawing's color: spent blood is dark red and never blue, and veins look blue because of how light passes through skin.
Simplified: the heart is flattened so that all four valves show, which no one cut of a real heart does. For why a fuller heart squeezes harder, FrankStarling (figures/starling). For its true shape use Anatomy's "heart_chambers" or "heart_left_side", which beat too ("heartbeat"), and "heart_valves" for the four from above. Four veins come from the lungs, and two are drawn. In life the filling takes most of a resting beat, and the counts are equal only to tell it by. The heart's wiring is "heart_conduction", and its own arteries are "coronary_arteries".
If the person has chest pain, don't explain it with this. Sudden chest pain that doesn't go away, that spreads to an arm, the neck, jaw, stomach or back, or that comes with sweating, feeling sick, light-headedness or shortness of breath can be a heart attack: call the emergency number at once.
Parts: "h.rightAtrium", "h.rightVentricle", "h.leftAtrium", "h.leftVentricle", "h.muscle", "h.tricuspidValve", "h.mitralValve", "h.pulmonaryValve", "h.aorticValve", "h.cords", "h.pillars", "h.superiorVenaCava", "h.inferiorVenaCava", "h.pulmonaryArtery", "h.pulmonaryVeins", "h.aorta", "h.poorBlood", "h.richBlood"; as the count draws them "h.lubSound" (2), "h.dubSound" (4), "h.push" (2 and 4), "h.squeeze" (3), and with "drop" "h.drop".

BLOOD PRESSURE
HighBloodPressure draws what blood pressure is and what years of a high one do. "shows" picks the picture, and two counts move it, never both at once.
"beats", 0 to 3, is heartbeats, about a second each, and only "pressure" has them: the push of the blood on a large artery's wall, on a chart above and as arrows within, the wall giving to it. The top of the line is the first number and the bottom the second. 0.15 is the top of a beat and each whole number is between beats.
"years", 0 to 1, goes from a usual pressure to years of a high one, and while it moves nothing beats. At 0 or 1 the beats can run.
  {"add": {"id": "p", "use": "HighBloodPressure", "props": {"asset": "high_blood_pressure", "beats": {"$": "b"}, "years": {"$": "y"}}}}
  {"animate": "b", "from": 0, "to": 3, "at": "first", "over": "line"}
"shows": "pressure" (as it comes), then at "years" 1 the small arteries narrower and the whole line higher; "small artery", cut across, 80% as wide inside with the same 24 muscle cells sitting closer; "larger artery", at the wrist, its wall 43% thicker and its way through as wide; "body", a person with a cuff on the arm and the four places it can harm; and "heart", "brain", "kidney" and "eye", each close up beside the person. A good order is pressure, small artery, then the places one at a time. In the close-ups move "years" from 0 to 1 in a line.
Small and larger arteries change differently, so say which one is on the screen. A small artery gains hardly any tissue: its cells are rearranged. Neither is a clogged artery: that is Atherosclerosis (figures/responses), which high pressure makes likelier.
What makes it high: for most people there is no one cause. Small arteries that are narrower keep it high, and whether they narrow first or because of the pressure isn't settled. The kidneys' hormones have a part in it, and they aren't drawn.
Who is asking: often someone who has just been told. Speak of what can happen, not what will: in one clinic's patients nearly half had a heart as usual, and a few filters in 100 are scarred, not the half that is drawn. Give no number to aim for and no advice. If asked where high begins, say whose line it is: 130 over 80 in the U.S. (NHLBI), 140 over 90 measured at a clinic in the U.K. (NHS). Say that changes in habit and medicines help, and can turn some of the change in small arteries back, that they aren't drawn, and that what to do is for them and whoever cares for them.
Simplified: the measurements compare people with and without high pressure, not one person over years, and what lies between is judged. The large artery gives far more to a beat than it does in life.
Parts: "p.push", "p.trace", "p.topNumber", "p.bottomNumber", "p.largeArtery", "p.smallArteries"; cut across "p.muscle", "p.wayThrough", "p.asItWas"; "p.heart", "p.brain", "p.eye", "p.kidney", "p.cuff" on the person; close up "p.leftSide", "p.rightSide"; "p.deepArteries", "p.shortOfBlood"; "p.filter", "p.otherFilter"; "p.eyeArteries", "p.veins".

A PACEMAKER
Pacemaker draws how a pacemaker keeps a heart from beating too slowly. "shows" picks the picture and "beats", 0 to 7.5, is the one clock: a count is the usual time between this heart's beats, about a second. Animate it evenly, so that a longer wait looks longer.
  {"add": {"id": "pm", "use": "Pacemaker", "props": {"asset": "pacemaker", "beats": {"$": "b"}}}}
  {"animate": "b", "from": 0, "to": 3.2, "at": "listens", "over": "line"}
  {"animate": "b", "from": 3.2, "to": 5.4, "at": "sends", "over": "line"}
"shows": "own signal", the heart's own signal starting at the top, crossing to the lower chambers, a beat after each; "slow", it comes too slowly, with a long gap from 2.4 to 4.5; "held up", it starts on time but at 3.4 and 4.4 goes no further than between the chambers, so no beat follows; "device", a person's chest with the pacemaker at its true size under the skin, its wire in a vein, and the case enlarged; "pacemaker" (as it comes), listening and sending. A good order is that one.
In "pacemaker" the wait is drawn twice, as a ring on the case and as a slope under the line of beats: it runs down and starts again at each beat. The heart's own beats at 0.4, 1.4 and 2.4 come in time, so nothing is sent. Then none comes: the wait runs out at 3.6 and at 4.8, and each time it sends a pulse and the heart beats. From 5.8 the heart's own beats are back, and it goes quiet. Gold is the heart's own signal, and blue-green is the pacemaker's: say that it listens first, which people miss.
Where the heart's own signal starts, the sinus node, is often called its natural pacemaker. If that is what was asked, show "own signal" or Anatomy's "heart_conduction", not the device.
Many also sense movement and go faster when the person does; say it in a line, since it isn't drawn.
It is a pacemaker with one wire, to the right lower chamber (the right ventricle). Many have two, the other to the right upper chamber (the right atrium), and they listen in both. Not drawn, and other devices: a pacemaker with no wires, a small capsule inside the heart; one that paces both sides at once (CRT); and a defibrillator (ICD), which gives a larger shock to stop a dangerous rhythm. A pacemaker gives no shock.
Who is asking: often someone about to have one, or their family. Keep it calm and plain. Give no advice on phones, magnets, travel, exercise or the battery beyond asking whoever looks after it, and don't say what theirs is set to.
Simplified: the pulse and the signal go far slower than in life, the valves are left out, and the line is simpler than an ECG. Only "device" is to scale. For the heart's own wiring as it lies, use Anatomy's "heart_conduction"; for how a beat moves blood, BeatingHeart.
Parts: "pm.sinusNode", "pm.junction" (the AV node), "pm.route", "pm.upperChambers", "pm.lowerChambers", "pm.arteries", "pm.vein", "pm.trace"; with the pacemaker "pm.case", "pm.wire", "pm.tip", "pm.wait", and from 3.6 "pm.pulses"; in "device" "pm.person", "pm.collarbone", "pm.heart", "pm.closeUp" and in it "pm.battery", "pm.circuit" and "pm.wireOut".

ATRIAL FIBRILLATION
AtrialFibrillation draws what atrial fibrillation (AFib) is, for "why does the heart beat unevenly?" too. Say the idea first: one signal usually starts each beat; in AFib many wander through the upper chambers at once, those quiver instead of squeezing, and the lower ones beat when a signal happens to get through. "shows" picks the picture. "beats", 0 to 6, moves the first two, a count being the usual time between beats, about a second, so animate it evenly; "step" goes through the others, at rest on whole numbers, and left out it is all there.
  {"add": {"id": "af", "use": "AtrialFibrillation", "props": {"asset": "atrial_fibrillation", "beats": {"$": "b"}}}}
  {"animate": "b", "from": 0, "to": 6, "at": "beats", "over": "line"}
"both" (as it comes): the usual beat beside AFib, each heart over its own trace. By 6 one has beaten 6 times and the other 10, unevenly. AFib is often faster, not always.
"node": why it is uneven. Each gold line is a signal reaching the AV node, and gray is the node recovering after one it let through; what comes then stops there. By 6, 39 have come and 10 got through, and each of the 10 is a spike below.
"trace", 0 the usual one, 1 AFib below it, no P waves; 2 the time from beat to beat as bars.
"filling", 0 the upper chambers' push tops the lower ones up; 1 without it; 2 uneven beats pump less than even ones at the same average rate. The push is 12 parts in 100 in a healthy man of 20 and 46 in a healthy woman of 80, and 20 to 30 is usual.
"pouch", 0 a pouch of the left upper chamber (its appendage) emptying; 1 more slowly in AFib; 2 a clot. What a clot does in the brain is Stroke's to draw: use "stroke" next, with "shows": "source".
"starts", seen from behind, so the person's left is on the left: 0 the veins from the lungs; 1 where 69 early signals started in 45 people, 65 in those veins; 2 a burst from one.
"changes", 0 goats at first; 1 after about a week of it; 2 the signals in people's muscle; 3 scar in it. Say which is goats and which is people.
"stays", 0 it comes and goes, lasts, or lasts very long; 1 to 3 of 100 people whose came and went, how many it had come to stay in after 1, 5 and 10 years: about 9, 24 and 36. That is Canada, and a forecast for no one.
"who", 0 by age, in Denmark in 2018; 1 men and women; 2 what people felt when it was found, 34 in 100 nothing.
"treatment", 0 slow the beat; 1 bring the usual one back; 2 make a clot less likely, which also makes bleeding more likely.
Who is asking: often someone who has just been told, or who has felt their heart flutter. Speak in general and calmly. Name no medicine to take or stop, and give no dose, no score of risk, no view on which treatment is theirs and no way to tell AFib by feeling a pulse: it is found on an ECG that someone trained reads. An uneven beat has other causes too, and atrial flutter, which isn't drawn, is another again. So is ventricular fibrillation, an emergency: CardiacArrest draws it. Chest pain, fainting, trouble breathing, or a face, arm or speech that suddenly fails is for the emergency number at once.
Simplified: the traces are drawn, not recorded, and the signals wander far slower than in life. How much a heart pumps in AFib depends on more than the lost push.
The heart's own wiring is Anatomy's "heart_conduction"; how a beat moves blood, BeatingHeart; a beat too slow, Pacemaker.
Parts: in "both" "af.usual", "af.afib", "af.usualTrace", "af.afibTrace"; in "node" "af.arrivals", "af.passed", "af.notReady", "af.afibTrace"; in both "af.sinusNode", "af.avNode", "af.upperChambers", "af.lowerChambers"; in "trace" "af.pWave", "af.spike", "af.evenGaps", "af.unevenGaps"; in "filling" "af.flow", "af.atTwenty", "af.atEighty", "af.pumped"; in "pouch" "af.usualRoom", "af.afibRoom", "af.usualSpeed", "af.afibSpeed", "af.clot"; in "starts" "af.leftChamber", "af.rightChamber", "af.veins", "af.spots", "af.burst"; in "changes" "af.goats", "af.people", "af.scarred", "af.scar"; in "stays" "af.goes", "af.lasts", "af.longer", "af.stayed"; in "who" "af.ages", "af.felt"; in "treatment" "af.slower", "af.usualAgain", "af.noClot". It labels itself.

CARDIAC ARREST
If it may be happening now, before any picture say to call the emergency number at once (911, 999, 112 or their own), put it on speaker and do what they are told. Then, for an adult who doesn't answer and isn't breathing normally, and a gasp now and then isn't normal breathing: push hard and fast in the middle of the chest, at least 2 inches (5 cm) down, 100 to 120 times a minute, letting it come back up each time; send someone for a defibrillator (AED), turn it on as soon as it comes and do what it says; go on until help takes over or the person starts to breathe or move. Draw only when nobody is waiting for that.
CardiacArrest draws cardiac arrest: what to do, and then what it is. "shows" picks the picture, and "step" goes through it, at rest on whole numbers, and is the last unless given.
  {"add": {"id": "ca", "use": "CardiacArrest", "props": {"asset": "cardiac_arrest", "shows": "stops", "step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 6, "over": "line"}
"act" (as it comes), 0 to 3: check, call, push, shock. The four are always there, and "step" lights them one by one. Show it first or last in any story about this.
"stops" is a clock, 0 to 6, a count being about a second, so animate it evenly: a usual beat beside a heart whose signal goes wild at 2.1. Its walls only quiver, no more blood is pushed out, and its trace loses its beats, all at once.
"attack", 0 to 2: a heart attack, an artery blocked and a heart that usually goes on beating, the person usually awake; a cardiac arrest beside it, the person collapsed; and that the one can bring on the other, as it did in 452 of 8,112 near Paris. Both are for the emergency number at once.
"pushes", 0 to 3: a chest cut through, at rest; pushed down 5 cm; let up; and what a pause costs. The blood that reaches the brain is about a quarter of the usual, measured in pigs: say so. To push again and again, animate "step" from 0 to 1 and back.
"shock", 0 to 3: the wild signal; a shock, and all of it still; the heart's own beat again; and a flat line, which a shock can't restart. Say that last plainly, since it surprises people; that an AED checks and shocks only when it can help; and that nobody there has to know which it is.
"time", 0 to 2: how the chance of living falls with no help, by 5 or 6 in 100 a minute; how much less it falls with CPR at 2 minutes, a shock at 5 and full care at 10, a model's example; and 74 in 100 against 49 when a shock came within 3 minutes or later, in casinos.
"who", 0 to 1: how many lived with CPR from someone there and without it, in Sweden, Denmark and the United States, to compare within a country and not between them; and who it happens to, and why.
Who is asking: someone in the middle of it, someone who wants to be ready, or someone who has lost a person this way. To the last say that most don't live through one even with help at once, and never that they should have done more. Name no medicine, no chance of a person's own, and no way to tell who will have one. Say that this doesn't replace a course, and that anyone can push and use an AED untrained.
For a child, or after drowning, breaths matter too, and whoever answers the call says how. Someone trained gives 30 pushes and 2 breaths, over and over. Someone alone is told by the American Heart Association to get an AED if one is near, and by St John Ambulance not to leave the person: whoever answers the call decides.
Simplified: the signals are a few for many and slowed, the traces are drawn and not recorded, and the heart comes back at the first shock, where it can take several or fail. Not drawn: what hospitals do next, and implanted defibrillators. For the heart attack itself use "atherosclerosis"; for the heart's wiring, Anatomy's "heart_conduction"; for a beat uneven or too slow, "atrial_fibrillation" and "pacemaker".
Parts: in "act" "ca.check", "ca.callNow", "ca.compressions", "ca.aed"; in "stops" "ca.usual", "ca.arrest", "ca.usualTrace", "ca.arrestTrace", "ca.wildSignal" (from 2.1), "ca.bloodOut" (just after a beat); in "attack" "ca.blockedHeart", "ca.blockedArtery", "ca.starved", "ca.awake", from 1 "ca.arrested", "ca.collapsed", "ca.wildSignal", at 2 "ca.leadsTo"; in "pushes" "ca.trunk", "ca.breastbone", "ca.spine", "ca.squeezed", "ca.pushing", "ca.flow", at 1 "ca.drivenOut"; in "shock" "ca.shockedHeart", "ca.shockPads", "ca.shockLine", at 0 "ca.wildSignal", at 3 "ca.flatLine"; in "time" "ca.falls", from 1 "ca.helped", at 2 "ca.casinos"; in "who" "ca.countries" (0), "ca.causes" (1). It names what matters itself: put no label of your own on those.

CLOTTING
Clot draws how a cut in a small blood vessel stops bleeding, the vessel cut along its length. "clot" goes through it, at rest on whole numbers: 0 a whole vessel, its platelets smooth and loose, 1 its wall opened and blood leaking out, 2 platelets stuck in the gap, spiky, as a plug, 3 fibrin threads netting the plug and red cells, the bleeding stopped, 4 the wall healed, 5 the clot dissolved.
  {"add": {"id": "cut", "use": "Clot", "props": {"asset": "blood_clot", "clot": {"$": "c"}}}}
  {"animate": "c", "from": 0, "to": 1, "at": "opens", "over": "line"}
Take it a step a line. Say what starts each: the wall's lining keeps platelets off, and the collagen under it, bared, is what they stick to. Then say what people get wrong. A platelet is not a whole cell but a piece pinched off a large one in the marrow, with no nucleus. A scab is not just dried blood: it is this clot, dried, its threads and platelets as much as its cells. And a clot is not left there for good: an enzyme, plasmin, cuts the threads up.
"hemophilia": true makes no threads. The plug forms as it always does and then gives way, so the blood goes on leaking however far "clot" goes. So people with it don't bleed faster than others but for longer, and the bleeding to fear is inside, in joints. Giving the missing factor mends it. "wall": "unbroken" is the same clot in the wrong place: the lining is hurt but nothing is cut, and the clot fills the vessel and stops the blood (a thrombosis). For one in a deep vein of the leg, set it beside the figure "leg_veins": the clot shows what, the figure where. Compare two with two nodes on one param, rather than by changing either prop on one.
Scale: the vessel, red cells and platelets are to one scale; the threads are drawn too thick, and there are more platelets to a red cell than in blood. A cut you can see opens thousands of such vessels, and larger ones. Left out, so say them if they matter: the vessel tightening, the dozen factors that act in turn to make the threads, by what are called the extrinsic and intrinsic pathways, and the white cells that clean up. The plug takes seconds to minutes to form, the healing days.
Parts: "cut.redCells", "cut.platelets", "cut.plasma", "cut.lining", "cut.collagen", "cut.tissue", "cut.scaleBar"; while they are there "cut.wound", "cut.leak", "cut.plug", "cut.fibrin", "cut.trappedCells". Anchors "blood", "gap".

THE BENDS
Decompression draws why divers get the bends, decompression sickness: a diver against a scale of depth and pressure, and a close look at the nitrogen in one tissue and its blood vessel, each dot a share of it. "course" goes through one dive, at rest on whole numbers: 0 at the surface, where the body always holds some nitrogen; 1 just down at 30 m, the blood already full of it; 2 there longer, the tissue filling; 3 two ways up from that one dive, slowly with a stop on the left and too fast on the right; 4 both at the surface, one having breathed much of it out, one with bubbles; 5 where bubbles hurt; 6 in a chamber, the bubbles pressed smaller; 7 oxygen to breathe there, the nitrogen leaving.
  {"add": {"id": "dive", "use": "Decompression", "props": {"asset": "decompression_sickness", "course": {"$": "c"}}}}
  {"animate": "c", "from": 2, "to": 3, "at": "up", "over": "line"}
Say why, a step a line. "atm" is one atmosphere, the pressure of the air at sea level. Water adds another for every 10 m, so at 30 m the diver breathes air at four times the pressure, and four times as much nitrogen can dissolve, as gas does in a bottle of soda. It takes time, so both depth and length of the dive count. On the way up it must come out again. Slowly, the blood carries it to the lungs and it is breathed out; too fast, it comes out where it is, as bubbles, as when the bottle is opened. Pain in a joint is the commonest sign, and trouble in the brain or spinal cord the serious one. In the chamber, pressure makes the bubbles smaller, and breathing oxygen, with no nitrogen in it, draws the nitrogen out. The picture takes them one at a time to show what each does; in treatment they begin together. Most people treated recover fully.
This explains the bends and is not a dive table. Give no depths with times, no rate of ascent and no length of stop, even if asked to add them: send a diver to their training, table or computer. Nor is a careful way up a guarantee. Small bubbles that are never felt are common after ordinary dives, and the bends can follow a dive within the limits, though rarely. Anyone who feels ill after a dive needs emergency care at once, and oxygen while they wait. Lungs torn by holding a breath on the way up are a different injury.
Scale: a diver's depth is the head's, marked by a dot on the scale; the diver is drawn several times too large beside it, so the feet hang meters lower than they would. The dots are counted by the gas law for one tissue, where a body has many that fill and empty at different rates, fat holding most. The bubbles are drawn far too large.
Parts: "dive.nitrogen", "dive.tissue", "dive.blood"; while they are there "dive.sea" and "dive.diver" (0 to 4), "dive.fastDiver" and "dive.breathedOut" (3 and 4), "dive.bubbles" (from 3 to 6), "dive.joints" and "dive.nerves" (5), "dive.chamber" and "dive.patient" (6 and 7), "dive.oxygen" (7).

MUSCLE REPAIR
MuscleRepair draws why a muscle is sore a day or two after exercise it is not used to, and why it grows stronger. On the left, the sarcomeres of three myofibrils along one fiber; on the right, a bundle of seven fibers cut across, each in its basal lamina, with satellite cells between the two; below, a chart of the lactate, the soreness and the fibers' size. "train" goes through it, at rest on whole numbers: 0 rested; 1 the exercise: the muscle lengthens as it pulls, as in walking downhill or lowering a weight, and the weakest sarcomeres in a row give, stretched past where their filaments overlap, their Z discs smeared; 2 an hour on: the lactate cleared, nothing sore yet, the damage still there; 3 a day or two on, sore: white cells at the damage, the satellite cells woken and dividing; 4 a week on: rebuilt, one of each pair fused into its fiber as a new nucleus, the other resting again, the soreness gone; 5 weeks of training: each fiber thicker, so stronger, with more myofibrils in it, and still seven.
  {"add": {"id": "mus", "use": "MuscleRepair", "props": {"asset": "muscle_repair", "train": {"$": "m"}}}}
  {"animate": "m", "from": 0, "to": 1, "at": "first", "over": "line"}
To say how a muscle pulls at all, show MuscleFiber first (figures/cells): the filaments, Z discs, nuclei and membrane are named and colored here as there, and the bands are drawn but not named. Say what people get wrong as you go. The soreness is not lactic acid: the lactate is gone within the hour, and the soreness comes a day or two later. Lengthening while pulling does the damage, more than shortening. And a muscle grows by each fiber growing thicker, with more myofibrils and the nuclei the satellite cells give, not by making more fibers. Soreness is no measure of growth: training grows a muscle, and the damage is not the main reason it does.
Scale: the sarcomeres and the cells are drawn far too large beside the fibers. The chart's times are typical, and its steps are not evenly spaced in time.
Parts: "mus.sarcomeres", "mus.thinFilaments", "mus.thickFilaments", "mus.titin", "mus.zDiscs", "mus.perimysium", "mus.fibers", "mus.myofibrils", "mus.sarcolemma", "mus.basalLamina", "mus.nuclei", "mus.satelliteCells", "mus.timeline", "mus.lactate", "mus.soreness", "mus.fiberSize"; while they are there "mus.lengthening" (0.5 to 1.5), "mus.damage" (0.8 to 3.9), "mus.macrophages" (2.3 to 3.8).

CLOGGED ARTERIES
Atherosclerosis draws how an artery clogs, and what comes of it: the artery cut along its length, the same artery cut across through the plaque, and the heart it feeds, a ring where this is. "clog" goes through it, at rest on whole numbers: 0 healthy; 1 LDL, which carries cholesterol, in under the lining, and white cells after it; 2 those cells full of fat, foam cells, a fatty streak; 3 a plaque, a core of fat under a fibrous cap, the wall swollen outward past the dashed line where it was; 4 the cap broken; 5 a clot on the break, the blood stopped; 6 the muscle past it dying.
  {"add": {"id": "art", "use": "Atherosclerosis", "props": {"asset": "atherosclerosis", "clog": {"$": "c"}}}}
  {"animate": "c", "from": 0, "to": 1, "at": "cholesterol", "over": "line"}
Say what people get wrong as you go. The fat isn't grease stuck to the inside of a pipe: it is in the wall, under the lining, with a cap grown over it. The wall swells outward, so the channel is nearly as wide and nothing is felt for decades. Most heart attacks don't come of the channel slowly closing: the cap breaks, often where the artery was hardly narrowed, and a clot forms on it in minutes. And a heart attack isn't the heart stopping, which is cardiac arrest: here the heart beats on while a part of it dies, though a heart attack can bring on an arrest (CardiacArrest sets the two side by side). What has died doesn't grow back, so treatment within minutes to an hour or two saves muscle; say to call for help at once.
"feeds": "brain" draws one of the neck's two arteries up to the brain: at 5 the clot doesn't fill it, but a piece breaks off, and by 6 it has stuck in an artery of the brain and what that fed is dying, a stroke. It is one way of several. For a stroke itself, its other causes, its signs and its care, use "stroke".
"narrow": true is the other kind of plaque, steady, its cap thick, which does narrow the channel. "clog" goes no further than 3, and "effort", 0 to 1, works the heart harder: the muscle past it is short of blood only then, which is angina, and eases with rest. Set it beside one without, on one param, to show that the plaque that hurts isn't always the one that breaks.
"statin": true has less LDL in the blood from the start, so a smaller core and a thicker cap, and goes no further than 3. A statin doesn't scrub arteries clean: it lowers the LDL the liver leaves in the blood, and makes a break less likely, not impossible.
"stent" puts one in at any "clog": 1 threaded along a wire, folded on a balloon; 2 the balloon filled; 3 the balloon gone, the mesh left. It holds the channel open and takes nothing out: the plaque is pressed into the wall and still there. At 6 it lets the blood back, and what has died stays dead.
  {"animate": "s", "from": 0, "to": 3, "at": "stent", "over": "line"}
The red cells, platelets and fibrin are Clot's, in its colors, so a story can go from one to the other. For where the coronary arteries run, use the figure "coronary_arteries", and "neck_arteries" or "brain_arteries" for a stroke.
Scale: an artery like this is a few millimeters wide, so its cells are drawn hundreds of times too large, and LDL far more. From 0 to 3 is decades, from 4 to 5 minutes, from 5 to 6 hours.
Parts: "art.lining", "art.innerLayer" (where the plaque is), "art.muscleLayer", "art.outerLayer", "art.tissue", "art.plasma", "art.redCells", "art.platelets", "art.ldl", "art.cutLine", "art.heart" or "art.brain", "art.arteries", "art.thisArtery"; while they are there "art.whiteCells" (1), "art.foamCells" and "art.wallBefore" (from 2), "art.core" and "art.cap" (from 3), "art.break" (from 4), "art.plug", "art.fibrin" and "art.trappedCells" (from 5), "art.shortOfBlood" (5, and with "effort"), "art.dyingMuscle", or "art.dyingBrain" and "art.lodgedPiece" (6), "art.stent", "art.balloon". Anchors "channel", "crossSection".

HEALING
Healing draws how a cut heals after the clot: a patch of skin cut through its outer layer into the dermis, a hair follicle and a sweat gland in the whole skin either side, and below it a chart of the scar's strength against the skin's. "heal" goes through it, at rest on whole numbers: 0 minutes on, the cut closed by its clot; 1 the first days, inflammation: white cells come, neutrophils and then larger macrophages, to clear germs and debris, and the clot's top dries into a scab; 2 days 3 to 14, new tissue: granulation tissue grows up from the bottom, fibroblasts laying collagen in it and new vessels growing in, and the outer layer creeps in from the edges under the scab; 3 about three weeks, the skin closed, the scab off, the cut drawn together; 4 months on, remodeling: the collagen relaid in parallel, most of the new vessels pruned, the scar fading; 5 a year on, a pale scar.
  {"add": {"id": "heal", "use": "Healing", "props": {"asset": "wound_healing", "heal": {"$": "h"}}}}
  {"animate": "h", "from": 0, "to": 1, "at": "first", "over": "line"}
It follows Clot: Clot's clot is what this cut is closed by, at a far larger scale, and its "fibrin" and "trappedCells" are named the same here. Say what people get wrong as you go. A scab is not the healing: it is the clot's top, dried, a cover under which the healing happens, and the new skin creeps in beneath it. A scar is not the same skin grown back: its collagen lies in parallel bundles where the skin's is a basket weave, and it grows no hair follicles or sweat glands. And a scar never gets back the skin's strength: a fifth of it at three weeks, and at best four fifths after a year. The times are a small cut's; a large or infected wound takes longer. The cells are drawn far too large beside the skin, and the epidermis thicker than it is, so that what happens in it shows: "skin_layers" (figures/skin) has it true.
Parts: "heal.epidermis", "heal.dermis", "heal.fat", "heal.skinVessels", "heal.hairFollicle", "heal.sweatGland", "heal.wound", "heal.timeline", "heal.unwounded", "heal.strength"; while they are there "heal.trappedCells" and "heal.fibrin" (to 2), "heal.scab" (to 2.9), "heal.neutrophils" (0.4 to 1.8), "heal.macrophages" (0.8 to 2.9), "heal.granulation" (1.4 to 4.2), "heal.fibroblasts", "heal.collagen" and "heal.newVessels" (from 1.5), "heal.newSkin" (from 1.7), "heal.scar" (from 3.4).

MEMBRANES
Membrane draws a stretch of a cell's membrane cut down through, the outside of the cell above it and the inside below: two layers of phospholipids, each with its head in the water and its two tails turned in to the other layer's, cholesterol among them, and the "proteins" you name, left to right: "glycoprotein", "channel", "carrier", "pump", "aquaporin", "symporter". "cell_membrane" has the first five; "sodium_potassium_pump" is the pump alone, larger; "sodium_glucose_symporter" is the pump and the symporter it drives.
Each way across is a count of its own, at rest on whole numbers, and what it moves is in the water only while that count is given, even at 0: draw the membrane first, then give one.
- "diffuse" (0 to 2): oxygen goes straight through the lipids, from the side with more to the side with less. At 1 both sides have as much, and to 2 as many go each way.
- "osmosis" (0 to 1): water goes through the aquaporin to the side with more of what can't cross, and the membrane moves as that side fills. "tonicity" is the water outside: "hypotonic" (it goes in, and the cell swells) or "hypertonic" (it goes out, and the cell shrinks). What that does to a whole cell is Cell's "osmosis" (figures/cells). Why it happens, and what stops it: Osmosis (figures/photosynthesis).
- "flow" (0 to 2): the channel's gate opens, sodium goes in down its gradient, and it shuts.
- "carry" (0 to 3): the carrier takes one glucose in, down its gradient, open to one side and then to the other, never both.
- "pump" (0 to 2): one turn. Three sodium bind inside, ATP leaves its phosphate on the pump, it turns and lets them go outside, two potassium bind, the phosphate leaves, it turns back and lets them go inside. About 0.2 shows the sodium held, 0.45 the pump open to the outside, 0.7 the potassium held.
- "cotransport" (0 to 2): the symporter takes two sodium in, down their gradient, and with them one glucose up its own. The pump keeps that gradient, which is why this is active transport once removed. They are drawn side by side; in a gut cell the symporter faces the food and the pump is in the cell's other face.
- "drift": lipids change places with their neighbors, in their own layer, a few marked to be followed.
  {"add": {"id": "m", "use": "Membrane", "props": {"asset": "cell_membrane"}}}
  {"set": "m", "props": {"pump": {"$": "n"}}, "at": "pump"}
  {"animate": "n", "from": 0, "to": 1, "at": "three", "over": "line", "ease": "linear"}
The first three spend nothing; only the pump spends ATP. Say which way each goes and why: what decides it is where there is more. Show one at a time; two counts at once are two stories.
Scale: the membrane is 5 nanometers thick and the proteins are near their size beside it. Water, oxygen and the ions are drawn larger than they are, and far too few: a channel passes tens of millions of ions a second, a carrier a thousand to a million. Sodium is about 10 times as concentrated outside a cell as in it, and potassium more than 20 times as concentrated inside; the ions drawn show which side has more, not by how much.
Parts: "m.heads", "m.tails", "m.cholesterol", "m.glycolipids", "m.glycoprotein", "m.sugars", "m.channel", "m.gate", "m.carrier", "m.pump", "m.betaSubunit", "m.aquaporin", "m.symporter", "m.peripheralProtein", "m.extracellularFluid", "m.cytoplasm"; while each is shown crossing "m.oxygen", "m.water", "m.solute", "m.sodium", "m.potassium", "m.glucose"; as the pump turns "m.atp", "m.adp", "m.phosphate"; with "drift" "m.markedLipids". Anchors: "outside", "inside", "middle".

RECEPTOR-MEDIATED ENDOCYTOSIS
Endocytosis draws how a cell takes in one kind of particle, thinly spread outside, without swallowing everything around it. The answer in one line: receptors that fit it gather in a pit, the pit comes off inside with what they hold, and in acid they let go and are used again. "shows" is "trip" (as it comes), "coat", "ways" or "receptors".
  {"add": {"id": "en", "use": "Endocytosis", "props": {"asset": "endocytosis", "step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 1, "over": "line"}
"trip" follows LDL, the particle that carries cholesterol in the blood, by "step" 0 to 10, a step or two to a line: 0 before; 1 LDL bound; 2 receptors, full or empty, gathered over a clathrin coat; 3 the patch bent into a pit; 4 pinched off by dynamin; 5 the coat off; 6 joined to an early endosome; 7 the endosome acidic, and LDL let go; 8 the receptors back at the surface; 9 the LDL in a lysosome; 10 taken apart, its cholesterol the cell's, and the same receptors holding the next LDL. Counts beside it keep 6 receptors, 5 LDL and 9 coat pieces, wherever each is.
Say what people miss: the receptor isn't used up. In people's skin cells it goes around in about 10 minutes, and brings in about 100 LDL in 20 hours. And the inside of a vesicle is still the outside, in a way: the blue face of the membrane is the side that faced out, and it never touches the cell's own fluid.
"cargo": "iron" takes the same trip with iron on transferrin, which goes another way: in the acid the iron comes off but the transferrin holds on, and goes back out with the receptor, to let go outside. Use the two together to show that getting in is one thing and being sorted is another.
"coat" is how the coat comes to be curved, which is still debated: "step" 0 to 2 set the two ideas side by side, curved from the start or flat first and bent later, and 3 gives what was seen. "trip" draws flat first; say that it is one idea. Never say that clathrin alone bends the membrane: other proteins help.
"ways" sets it beside eating (phagocytosis) and drinking (macropinocytosis), "step" 0 to 2, and counts what each takes in: drinking takes the fluid as it comes, 1 LDL and 12 others here; receptors take 3 LDL and 1 other. The numbers are the drawing's. Phagocytosis uses receptors too, all over one big thing.
"receptors" is what showed how this works, familial hypercholesterolemia, "step" 0 to 3, a person's cell each: both copies of the receptor's gene work; one does, with half the receptors and about twice the LDL in the blood; neither does, 6 to 10 times; and one patient's, whose receptors held LDL and never gathered in pits, so it stayed out. Keep to what happens at the cell: no verdict on anyone's cholesterol, nothing on food or medicines. For what LDL does in an artery, "atherosclerosis".
Where it was seen: LDL's trip in skin cells grown from people; transferrin's in cells of a human liver tumor; dynamin first in fruit flies; the coat taken off, in the test tube; the receptor's fold in acid, in crystals of the human one. The proteins that join receptors to clathrin (adaptors, AP2 the best known) aren't drawn.
For the membrane's own structure, "cell_membrane"; for a cell eating, "amoeba" or "neutrophil"; for vesicles letting go, "synapse".
Parts: in "trip" "en.membrane", "en.outside", "en.cytosol", "en.receptors", "en.ldl", "en.cholesterol" (with iron "en.transferrin", "en.iron"), "en.coat", "en.dynamin", "en.lysosome", "en.counts", and while they are there "en.vesicle" (4 to 5.4), "en.endosome", "en.carrier" (7.4 to 7.7); in "coat" "en.sheet", "en.cage", "en.evidence"; in "ways" "en.eat", "en.drink", "en.receptor", "en.sizes"; in "receptors" "en.two", "en.one", "en.none", "en.stray". It names what matters itself: put no label of your own on those.

GAS EXCHANGE
GasExchange draws breathing where it happens: the wall between the air in one alveolus, above, and the blood in a capillary, below, cut through. Red cells go by in single file from left to right, oxygen (yellow) goes in to them, carbon dioxide (green) comes out of the blood round them, and they turn from blue to red as they fill. "exchange" follows one red cell, ringed, at rest on whole numbers: 0 it comes to the air, 1 halfway, 2 past it, red and full.
  {"add": {"id": "g", "use": "GasExchange", "props": {"asset": "gas_exchange", "exchange": {"$": "x"}}}}
  {"animate": "x", "from": 0, "to": 2, "over": "line", "ease": "linear"}
Say what is missed: nothing pumps the gases across. Each dot wanders at random, and more cross from the side with more than come back: air has more free oxygen than the blood that comes to it, and that blood more carbon dioxide than the air. The wall is half a micrometer thick, under a hundredth of a hair: at this scale a hair would be about 12 units across. The blood comes back with three quarters of its oxygen still in it, and leaves full; most of its carbon dioxide stays, which it needs. Breathing's work is to keep the air in the alveolus fresh.
Every dot is the same amount of gas, 2.5 mL in 100 of air or of blood, so they can be counted: each red cell comes with 6 of the 8 oxygens it can hold and leaves with 8, and the blood behind it comes with 21 carbon dioxides and leaves with 19. A red cell's oxygen is held by its hemoglobin, so it doesn't count as free: that is how it can hold more than the air and still take more in.
Blood is never blue: without its oxygen it is a dark red, and blue is how drawings tell it apart. Say so. Scale: sizes across the wall are true, by the bar; its length is not. What is drawn is about the first third of a cell's way past the air, a quarter of a second, in which it fills; the rest is to spare, for exercise. Gas goes out by the capillary's other side too, which isn't drawn. Show the whole alveolus first, the figure "pulmonary_alveolus" (guide: diagrams/anatomy), and this as a close look at its wall.
Parts: "g.redCells", "g.oxygen", "g.carbonDioxide", "g.typeOneCells", "g.basementMembrane", "g.capillaryWall", "g.plasma", "g.thickSide", "g.markedCell", "g.bloodFlow", "g.scaleBar" ("scaleBar": false leaves it out). Anchors "air", "wall", "blood", "markedCell".

HEMOGLOBIN
HemoglobinOxygen draws why hemoglobin's oxygen dissociation curve is S-shaped (sigmoidal): one hemoglobin, its four chains each with a place for oxygen, beside its curve, both moved by one number, the oxygen pressure. "course", at rest on whole numbers: 0 empty, in the tense form, which grips oxygen weakly; 1 at 17 mmHg, one place full; 2 at 27, two; 3 at 40, three, and the whole molecule relaxed, which grips it strongly; 4 the lungs, 100 mmHg, all four, the curve flat; 5 the lungs and the tissues compared, the molecule at 20 mmHg; 6 myoglobin beside it, one place and no S. "shift", 0 to 1, moves the curve right as hard work does, the curve at rest left dotted.
  {"add": {"id": "h", "use": "HemoglobinOxygen", "props": {"asset": "oxygen_dissociation_curve", "course": {"$": "c"}, "shift": {"$": "s"}}}}
  {"animate": "c", "from": 0, "to": 1, "at": "first", "over": "line"}
The why, a count at a time. The first oxygen goes on with difficulty, so the curve starts low. Each one on makes it likelier that the whole molecule goes over to the relaxed form, all four places together, so the next goes on more easily and the curve steepens. Then there are no places left, so it flattens. Low, steep, flat is the S. Myoglobin is the test of it: with one place there is nothing to pass on, and its curve only flattens.
Why the shape matters: from 100 to 80 mmHg hemoglobin lets go 2% of what it can hold, and from 40 to 20, the same fall, 43%. So it fills in the lungs even when the air has somewhat less oxygen, and lets much go where oxygen is short.
For the shift, stay at 3 and animate "shift": at the same 40 mmHg, three places in four full become about two. Carbon dioxide, acid and heat all favor the tense form (carbon dioxide and acid are the Bohr effect), and a working muscle makes all three. 2,3-BPG, which red cells make more of over days at high altitude, does the same; it isn't drawn. Full, "shift" is what was measured in blood leaving a leg in heavy work: half full at 37 mmHg, not 27. The lungs are cooler and lose carbon dioxide, so the blood there is moved much less.
Pressures are in mmHg with kPa under them. The curve is worked out from a two-state model and is within 1.3 points of the measured one.
Simplified: the molecule is drawn as switching between two forms, and the real one is subtler, with forms between. It stands for the average of a great many: at half full, few molecules hold exactly two, and most hold none, one or all four. The order the places fill in is made up, and the chains' turn and the links that hold the tense form are shown simply.
For how oxygen gets into the blood use GasExchange, above.
Parts: "h.hemoglobin", "h.chains", "h.chart"; from 1 "h.boundOxygen", "h.looseOxygen", "h.curve"; while they are there "h.bridges" (tense), "h.flat" and "h.steep", the stretches compared (5), "h.myoglobin" and "h.myoglobinCurve" (6), "h.atRest" ("shift").

SICKLE CELL
SickleCell draws how the sickle cell mutation changes hemoglobin: ordinary hemoglobin above and sickle hemoglobin below, always under the same oxygen pressure, so the one letter is the only difference between the rows. "course", at rest on whole numbers: 0 the gene, GAG and GTG; 1 the amino acid, one of 146 in two of the four chains; 2 the lungs, 100 mmHg, both rows alike; 3 at 40 mmHg, where a molecule that has let its oxygen go opens a pocket and a neighbor's valine fits in; 4 at 20 mmHg, long stiff fibers, and the cell bent; 5 at 100 again, the fibers apart and the cell round; 6 after many rounds of that, the cell bent with no fibers in it; 7 a small vessel at 20 mmHg, where ordinary cells fold through and sickled ones, stiff with fibers, stop.
  {"add": {"id": "s", "use": "SickleCell", "props": {"asset": "sickle_cell", "course": {"$": "c"}}}}
  {"animate": "c", "from": 0, "to": 1, "at": "first", "over": "line"}
At 1 only the changed three letters stay, over the bead they stand for. From 2 on, each row has two molecules close up, 66 of them, and a red cell, and the oxygen pressure moves all three. A small molecule's four lobes are its chains, bright with oxygen on and dark without, so the empty ones can be counted. As much oxygen leaves one row as the other: the two hemoglobins let it go alike, and only what the empty molecules do next differs. Fibers form as oxygen leaves and come apart as it returns, so take it both ways, 2 to 5.
Counting: it is the sixth amino acid because the first, methionine, is cut off as the chain is finished. Sources that count it say the seventh.
Why oxygen decides it: the pocket is open only in the tense form, the one without oxygen, so HemoglobinOxygen, above, explains this one.
Carriers have one copy of the gene and usually no illness: about 40% of their hemoglobin is the sickle kind, and fibers start so slowly that few cells sickle. They are also much less likely to have severe malaria, which is why the gene is common where malaria has been. Say who has it that way, by where malaria was, and not by race. This isn't drawn; for how it is inherited use a Punnett square, and for malaria "plasmodium_falciparum".
People live with this. Speak of sickled cells, never of bad ones. Other kinds of anemia: BodyIron, below. There are treatments, and they aren't drawn.
How long the cells last: 10 to 20 days is the figure usually given. Measured in six people it was 35 to 91 days, 64 on average, against about 124 for ordinary cells.
Simplified: real fibers have 14 strands, wound together, and two are drawn. In life fibers take a moment to start, and most cells are back in the lungs before they do; here a molecule joins as soon as it is empty. A few molecules in a real fiber may still hold some oxygen. Two rounds stand for many. Cells that stay bent with no fibers may do little harm, so the ones that stop in the vessel have them.
Parts: "s.usualHemoglobin", "s.sickleHemoglobin" (the rows), "s.glutamicAcid", "s.valine"; "s.changedLetter" (0, 1), "s.betaChain" (1); from 2 "s.molecule", "s.looseMolecules", "s.cell", "s.pressure"; "s.valinePocket", "s.fiber", "s.cellFibers" while the oxygen is low; "s.vessel" (7).

IRON AND ANEMIA
BodyIron draws iron in the body, and what happens when there isn't enough. "shows" picks the picture, and "step" brings its parts on in order; left out, it is all there.
  {"add": {"id": "fe", "use": "BodyIron", "props": {"asset": "iron_deficiency", "shows": "stages", "step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 1, "over": "line"}
"stages", for "what is ferritin" or "am I anemic if my iron is low", is the order iron runs down in, "step" 0 enough; 1 the stores run out, and ferritin falls; 2 too little is on the move, and transferrin's saturation falls; 3 the red cells come out fewer, small and pale, and hemoglobin falls. A person can be short of iron before they are anemic. It is an order and not a count, and the steps overlap.
"job" is what iron is for, "step" 0 a red cell; 1 one hemoglobin, four irons; 2 an oxygen on each; 3 a cell made with too little.
"body" is where it is, a bead for each 25 milligrams, "step" 0 red cells; 1 stores; 2 muscles and other cells, and the speck that is on the move.
"around" is how it is used again, a bead for each milligram in a day, "step" 0 marrow, blood, the cells that take old red cells apart, and transferrin, which carries their iron back: 20 to 25 a day; 1 the 1 to 2 that come in by the gut; 2 the 1 to 2 that are lost, and no controlled way to get rid of iron; 3 the liver's hepcidin, which holds the gut back. "days" moves the beads, each belt's length in a day: animate it from 0 to 1.
"tired" is why too little tires, "step" 0 a liter of blood; 1 one with a third less hemoglobin; 2 the heart sends out more; 3 the sums, 48 and 40. The numbers are an example; that the heart makes up for only part was measured.
"causes" is what uses it up, beads of 25 milligrams again, "step" 0 what is in store; 1 blood lost; 2 growing and pregnancy; 3 less coming in, and that in an adult the cause is looked for.
"kinds" is why anemia isn't one thing, "step" 0 usual blood and too little iron; 1 sickle cell disease, too little B12 or folate, long illness; 2 what too much iron does. Bring it in whenever someone takes "anemia" to mean "take iron".
Nothing here is advice. Give no dose, no level that is too low, and no reading of a person's own result: that is for whoever ordered the test.
How a cell takes iron in: "endocytosis", with "cargo": "iron". Hemoglobin and oxygen by the numbers: HemoglobinOxygen, above.
Parts: in "stages" "fe.enough", "fe.first", "fe.second", "fe.third", "fe.notYet"; in "job" "fe.cell", "fe.molecule", "fe.held", "fe.made"; in "body" "fe.inCells", "fe.inStores", "fe.inTissues", "fe.inPlasma"; in "around" "fe.marrow", "fe.blood", "fe.eaters", "fe.carriers", "fe.letIn", "fe.lost", "fe.control"; in "tired" "fe.usual", "fe.less"; in "causes" "fe.stored", "fe.lost", "fe.needed", "fe.comesIn"; in "kinds" "fe.usual", "fe.lowIron", "fe.sickled", "fe.bigCells", "fe.illness", "fe.tooMuch".

EAR
Ear draws the inside of an ear, cut through from the front, and a sound going in. "sound" counts it in half waves, at rest on whole numbers: 0 quiet; 1 it has come down the canal to the eardrum; 2 a push, the eardrum in, the hammer and the anvil rocking as one, the stirrup pressing in the oval window and the round window bulging out; 3 a pull, all of them back; 4 a push, 5 a pull; 6 the wave along the basilar membrane has come to the note's own place. It can run on, to 60.
  {"add": {"id": "e", "use": "Ear", "props": {"asset": "ear_inside", "sound": {"$": "s"}, "uncoil": {"$": "u"}, "note": {"$": "hz"}}}}
  {"animate": "s", "from": 0, "to": 2, "over": "line", "ease": "linear"}
"uncoil" from 0 to 1 straightens the cochlea, which no ear does: it is the way to see the two passages, the membrane between them and the wave on it. It runs on to the right, so the drawing grows by half again as wide; give it room, or frame the cochlea. Straight, it has marks at 10,000, 1,000 and 100 Hz.
"note" is in hertz, 20 to 20000, 440 unless given. High notes are heard near the windows, where the membrane is narrow and stiff; low ones at the far end, where it is wide and slack. Equal steps along it are equal steps in pitch, nearly: an octave is 4 to 5 millimeters over most of it. With "sound" held at 6, change "note" to move the place; a story about pitch shows a high one and then a low one.
Say what is missed. The sound in the air stops at the eardrum: the bones carry a push, not a wave. They are there since air moves fluid badly: the eardrum is about 20 times the oval window's size, so a faint push over much becomes a strong one over little. Fluid can't be squeezed, so the round window must give when the oval window goes in. And the wave in the air is drawn far too short: at 440 Hz one is 78 centimeters long, 30 ear canals. How far things move is drawn far too large; in life none of it can be seen.
"Why ears pop": the "eustachianTube" lets air in behind the eardrum on a swallow. The semicircular canals feel the head turn, and hear nothing; Balance shows how (below).
The sizes are measured, by the bar; the shapes are composed, from no scan, so use it to explain and not to find one's way. The hair cells that turn the membrane's motion into a nerve's signal are too small to draw here: say that they sit on it.
Parts: "e.earCanal", "e.eardrum", "e.malleus", "e.incus", "e.stapes", "e.middleEar", "e.eustachianTube", "e.ovalWindow", "e.roundWindow", "e.vestibule", "e.cochlea", "e.basilarMembrane", "e.fluid", "e.anteriorCanal", "e.posteriorCanal", "e.lateralCanal", "e.outerEar", "e.temporalBone", "e.scaleBar" ("scaleBar": false leaves it out); coiled "e.auditoryNerve", "e.balanceNerve"; with a sound "e.soundWaves", "e.notePlace"; straight "e.noteMap". Anchors "eardrum", "ovalWindow", "roundWindow", "notePlace", "farEnd".

EAR INFECTION
EarInfection draws what a middle ear infection is, for a parent whose child has one, or for anyone who wonders why they happen. Say the idea first: a cold swells the small tube that drains the space behind the eardrum, fluid gets trapped there, and germs grow in it. Then say that most children feel better within a few days. "shows" is "course" (as it comes), "ear", "children", "next", "help", "treated" or "swimmers"; "step" goes through each, a line to a step.
  {"add": {"id": "ei", "use": "EarInfection", "props": {"asset": "otitis_media", "step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 1, "over": "line"}
"course", 0 to 5: healthy; a cold swells the tube; it is shut; fluid; germs and pus; the eardrum bulges, and hurts. The tube, the fluid, the eardrum, the sounds and the words beside them move together. In life the steps overlap, and fluid doesn't always get infected.
"ear", 0 to 2: the outer, middle and inner ear; the three small bones; what the tube does.
"children", 0 to 3: how long the tube is at 3 months and in adults; how it slopes; other reasons; how many had one by the age of 3, in Boston (83 of 100, 1989) and Rochester, New York (60 of 100, 2006 to 2016). Never give the drop between those two as what vaccines did: the later one also counted more strictly. Never say that a parent caused it.
"next", 0 to 2: 61 of 100 better within a day and 80 within 2 to 3, without antibiotics; a burst eardrum, which mostly closes within a month; fluid that stays for weeks and dulls sounds. The 30 of 100 that burst were children at a hospital; elsewhere it is fewer.
"help", 0 to 2: an ambulance; urgent help; a doctor's visit.
"treated", 0 to 2: watching and waiting; antibiotics, with what they gain and what they cost; small tubes. Give both sides together. Name no medicine to take and no dose, and leave what to do to the parents and their doctor.
"swimmers", 0 to 1: a middle ear infection; swimmer's ear beside it, in the skin of the canal.
Say of no one that they have or don't have it, and give no way to look into or test an ear at home. If someone tells of a child with a fever and a stiff neck, a rash that doesn't fade, light that bothers them, a first seizure, trouble breathing, unusually cold hands and feet, or blue, gray or very pale skin or lips, or who is hard to wake, confused, won't stop crying, or doesn't respond or feed as usual, that is an emergency: say so first. A baby under 3 months at 38 °C (100.4 °F) or higher, or 3 to 6 months at 39 °C (102.2 °F) or higher, needs urgent help, and so does an ear infection with a very high fever, swelling around the ear, fluid coming out, a change in hearing, vomiting or dizziness, earache in both ears under the age of 2, or a long illness or weak immune system. An ear infection under 12 months, or one that isn't better after 3 days or keeps coming back, is a reason to see a doctor.
Scale: the ear is Ear's, from measurements; the bulge, the swelling, the germs and the cells are drawn larger than they are. For how we hear, Ear; for dizziness, Balance.
Parts: in "course" "ei.inside", "ei.now", "ei.colds" (from 1), "ei.dull" (from 3), "ei.inPus" (from 4), "ei.hurts" (5); in "ear" "ei.wholeEar", "ei.threeBones" (from 1), "ei.tubeJob" (2); in "children" "ei.length", "ei.slope" (from 1), "ei.others" (from 2), "ei.byThree" (3); in "next" "ei.better", "ei.bursting" (from 1), "ei.lingers" (2); in "help" "ei.ambulance", "ei.urgent" (from 1), "ei.visit" (2); in "treated" "ei.watching", "ei.antibiotics" (from 1), "ei.smallTubes" (2); in "swimmers" "ei.behindDrum", "ei.inCanal" (1).

BALANCE
Balance draws how the ear feels the head turn: the right ear's level semicircular canal, opened up and seen from above, beside the head it is in. "spin" counts one turn to the right, at rest on whole numbers: 0 still; 1 the head has begun to turn, the fluid lags behind the canal and bends the jelly across it; 2 still turning, steadily, the fluid has caught up and the jelly stands up again; 3 the head has stopped, the fluid runs on and the jelly bends the other way; 4 still again.
  {"add": {"id": "b", "use": "Balance", "props": {"asset": "ear_balance", "spin": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 1, "over": "line", "ease": "linear"}
Between 1 and 2 the head goes round nearly twice, so give it a whole line. "markedDrop" is one drop of the fluid, with a mark on the bone where it began: the gap between them is the lag, and the thing to point at.
Say what is missed. It feels a change of speed, not speed: at 2 the head is turning as fast as ever, and this canal says nothing. That is why spinning makes you dizzy after you stop: at 3 the jelly says you are turning the other way, and you aren't. The dizziness lasts longer than the jelly's bend, since the brain holds on to it. The nerve always fires ("signals"): faster when the fluid pushes toward the vestibule, the wide part, slower when it pushes away. Turning right speeds the right ear's and slows the left's, so the brain compares the two.
It is one canal of three on each side, at right angles, so that every turn bends one; "ear_inside" shows all three. It doesn't show what feels tilt and straight-line motion, two other organs with crystals on them, so don't say this does. Crystals that come loose from there and get into a canal are LooseCrystals' (below). How far things move is drawn hundreds of times too large.
Parts: "b.canal", "b.fluid", "b.jelly", "b.hairs", "b.hairCells", "b.nerve", "b.signals", "b.markedDrop", "b.bone", "b.head", "b.scaleBar" ("scaleBar": false leaves it out); while it turns "b.turning". Anchors "bend", "duct", "noseTip".

CRYSTALS
LooseCrystals draws why the room can spin when you lie down (benign positional vertigo): the right ear's posterior canal, opened up, beside the head it is in, both from the right. "lie" counts lying down and sitting up, at rest on whole numbers: 0 sitting, the loose crystals at the canal's lowest place, beside the jelly; 1 the head has lain back, which leaves them high on one side; 2 the head is still, and they fall, drag the fluid and bend the jelly: the room spins; 3 they lie at the lowest place again, and it is over; 4 sitting up; 5 they fall back and bend it the other way; 6 at rest.
  {"add": {"id": "c", "use": "LooseCrystals", "props": {"asset": "ear_crystals", "lie": {"$": "l"}}}}
  {"animate": "l", "from": 0, "to": 1, "over": "line", "ease": "linear"}
Say what is missed. The head is still while the room spins: the jelly can't tell a fluid pushed by crystals from a fluid left behind by a turn. It starts a moment after lying down, since they take time to fall, and stops by itself when they land. Down is down the page: watch the crystals, and not the canal. They aren't foreign: they belong on an organ in the vestibule that feels tilt, which isn't drawn, and some came loose.
Say which canal it is. This is the posterior one, where 80 to 95 in 100 cases are; the head is turned halfway toward us, which lays it flat on the page. Rolling over in bed and looking up set it off as lying down does. The same can happen in the level canal, mostly on rolling over. It is treated by turning the head through a few positions, so that the crystals fall back out; a clinician does it or teaches it. A room that spins has other causes too, so don't diagnose.
In life 0 to 1 takes 4 seconds here, 1 to 2 ten, and the rest most of a minute, as long as most attacks are felt. The crystals are drawn nearly twenty times too large.
Parts: "c.crystals", "c.canal", "c.fluid", "c.jelly", "c.hairs", "c.hairCells", "c.nerve", "c.signals", "c.bone", "c.head", "c.scaleBar" ("scaleBar": false leaves it out); lying "c.pillow"; as it goes "c.turning". Anchors "bend", "noseTip".

TASTE
Taste draws how taste works. On the left is the tongue from above, its tip at the bottom, with its four kinds of bump: the filiform, the most, which feel and hold no taste buds; the fungiform, scattered, a few buds on top of each; the foliate folds at the back of its sides; and the vallate, in a V before the groove at the back. "course" goes through it, at rest on whole numbers: 0 the tongue and its bumps; 1 a vallate papilla cut open, its buds in the sides that face its trench; 2 one bud enlarged, its cells, its pore, and the nerve fibers at its foot; 3 a sweet molecule, dissolved in saliva, comes in through the pore to the cell for sweet, which signals; 4 all five reach their own cells, and the key says which come by receptors (sweet, bitter, savory) and which through channels (salty, sour); 5 all five tasted on every part of the tongue with buds; 6 food's odor rises from the mouth behind the palate to the nose, in a head in outline.
  {"add": {"id": "t", "use": "Taste", "props": {"asset": "taste", "course": {"$": "c"}}}}
  {"animate": "c", "from": 2, "to": 3, "at": "pore", "over": "line"}
Say what people get wrong. The tongue map, sweet at the tip and bitter at the back, is wrong: Hänig measured small differences in threshold across the tongue in 1901, and when his curves were replotted in 1942 they were read as parts that taste nothing. Every part with buds tastes all five, so step 5 draws them everywhere; never draw the map. A bud answers to all five, and each of its cells mostly to one.
Smell plays the leading part in what we call flavor, coming up from the back of the mouth as we swallow and breathe out. Don't give a share: the 80 percent quoted everywhere, and 75 to 95, rest on no study, as a review that looked for one found.
Numbers, if they're asked for: an adult has some 2,000 to 8,000 buds, a figure no study read here counted whole, and people differ widely, from 3.6 to 514 buds per square centimeter at the tip in one study. A taste cell lives about ten days, measured in rats, from 2 days to over 3 weeks, and is replaced. A bud has 50 to 100 cells, as its label says, and seven are drawn; the other numbers are not drawn. For the real mouth and nose, use Anatomy's "throat_inside" and "nose_inside" (figures/anatomy).
Parts: "t.tongue", "t.filiform", "t.fungiform", "t.foliate", "t.vallate"; from 1 "t.papilla", "t.buds"; from 2 "t.bud", "t.pore", "t.cells", "t.fibers", "t.food"; from 5 "t.everywhere"; at 6 "t.head", "t.rising".

SMELL
Smell draws how smell works in a head cut from the side, facing left: the nose with the shelves of its side wall, the smelling patch high in its roof, the olfactory bulb on the bone above it, under the brain, and the mouth and palate. "course", at rest on whole numbers: 0 the head and the patch; 1 the patch enlarged, its smelling cells with their hairs in the mucus and their fibers rising through holes in the bone to the bulb; 2 each cell bears one kind of receptor, four kinds drawn, and the fibers of one kind meet at one spot in the bulb; 3 an odor sniffed in stirs two kinds; 4 another, from the mouth round behind the palate, stirs two, one of them shared; 5 an odor is told by its pattern, and the signal goes on from the bulb.
  {"add": {"id": "s", "use": "Smell", "props": {"asset": "smell", "course": {"$": "c"}}}}
  {"animate": "c", "from": 2, "to": 3, "at": "cells", "over": "line"}
Say what the patterns mean: a receptor answers to several odors and an odor to several receptors, so no one receptor smells a rose. People have some 350 to 400 kinds that work. That a cell bears one kind was found in mice; so was the meeting at two of 1,800 spots, and people have about 16 spots to a kind. Sniffed in, an odor seems to be out in the world; from the mouth, it is tasted as flavor (Taste, step 6).
The bulb sends straight on to the olfactory cortex, with no stop in the thalamus as every other sense makes; a way through the thalamus goes on to the front of the brain. Don't say we tell a trillion odors apart: two papers found the method behind it wrong.
Parts: "s.head", "s.brain", "s.nose", "s.patch", "s.bulb", "s.tract", "s.palate", "s.tongue"; from 1 "s.mucus", "s.hairs", "s.cells", "s.fibers", "s.bone", "s.glomeruli", "s.mitral"; from 3 "s.sniffed"; from 4 "s.fromMouth"; at 5 "s.onward".

HOW ENZYMES WORK
EnzymeAction draws how enzymes work, for a student from school to first-year biochemistry, in six views by "shows", each by "step", the first unless given. For lactose, or one enzyme over and over, use Enzyme.
  {"add": {"id": "ez", "use": "EnzymeAction", "props": {"asset": "enzyme_action", "shows": "speed", "step": 0, "substrate": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 100, "over": "line"}
"cycle": hexokinase 0 open, 1 closed around its glucose, 2 a phosphate passed from ATP, 3 the products let go, 4 ready for the next, with lock and key beside induced fit. "energy", for splitting sucrose: 0 the hill on its own, 1 with invertase, 2 the start and end, which don't move. "speed": twenty invertases beside the curve; 0 the curve and what was measured in 1913, 1 Vmax and Km, 2 the Michaelis-Menten equation. "inhibitors", the same picture: 0 none, 1 competitive, 2 noncompetitive, 3 uncompetitive. "conditions": 0 cold, 1 37 °C, 2 the fastest, 3 unfolded, 4 pH. "control": 0 five enzymes make isoleucine, 1 it piles up, 2 it stops the first of them, 3 it lets go.
"substrate", 0 to 100 mM of sucrose, goes with "speed" and "inhibitors" alone, and moves the box, the count and the point on the curve as one. Give it to a Slider to let the user look for the half-speed point. To show that a competitive inhibitor can be crowded out and the others can't, hold "step" and run it up.
It writes its own titles, names, numbers and equation, so give it the frame and don't label it again.
Say what is missed. An enzyme isn't used up, adds no energy, and doesn't move the equilibrium: it changes how soon and not how far. Km is an amount of substrate and not a speed; it doesn't always say how tightly the enzyme holds. Noncompetitive binds the empty enzyme and the loaded one alike, so Km stays; uncompetitive binds only the loaded one, so both fall. Heat unfolds an enzyme and doesn't kill it, and cold does it no harm.
Say which is which: Km, the dots and fructose as a competitor were measured, and so were the two hills; the other two inhibitors are made up to show their kinds. The equation takes the start of the reaction, with far more substrate than enzyme; the first enzyme of "control" has an S-shaped curve and doesn't follow it. The pig's curve of warmth is worked out from measured numbers, and how long an enzyme is kept hot matters too.
Many medicines are inhibitors: say that at most, and none by name.
Parts: "ez.bigHalf", "ez.smallHalf", "ez.activeSite", "ez.lockAndKey", "ez.inducedFit"; "ez.alone", "ez.withEnzyme", "ez.halves"; "ez.curve", "ez.here", "ez.working", "ez.waiting", "ez.measured", "ez.writtenOut", "ez.rival", "ez.stopper"; "ez.warmCurve", "ez.coldLoving", "ez.pepsin", "ez.invertase", "ez.trypsin"; "ez.threonine", "ez.firstEnzyme", "ez.otherEnzymes", "ez.isoleucine", "ez.feedback".

OSMOSIS
Osmosis draws why water crosses a membrane and what comes of it, in five views by "shows", each by "step", the first unless given.
  {"add": {"id": "os", "use": "Osmosis", "props": {"asset": "osmosis", "step": 1, "time": {"$": "t"}}}}
  {"animate": "t", "from": 0, "to": 100, "over": "line", "ease": "linear"}
"crossing": 0 water alone on both sides, 1 sugar on the right, 2 one water molecule followed. "balance", a U-tube: 0 the sugar side climbs, 1 its pressure stops it, 2 how hard real sugar water pushes, 3 pushed harder, reverse osmosis. "beside": 0 diffusion and osmosis from the same start, 1 how they differ. "cells", a red blood cell and a plant cell in less salty, equal and saltier water: 0 put in, 1 after, 2 named. "life": 0 a plant wilts, 1 salted cucumber, 2 seawater and thirst.
"time", 0 to 100, plays "crossing", "balance" and "beside", and only those: one run of moving molecules, the same each time. Left out, the run is over. Give it a long line or two, or it goes too fast to follow; hold it and change "step" to talk about what is there. The counts, the levels and the chart are taken from the molecules, so read them off and never state others.
It writes its own titles, names and numbers, so give it the frame and don't label it again.
Say what people get wrong. Salt and sugar don't pull water, and water doesn't want to even things out: every molecule wanders, and more happen to cross one way. It never stops crossing; at balance as many go each way. What counts is how many are dissolved, not what they are. Don't say that osmosis is just water diffusing to where there is less of it: that gives the right balance, but in a real pore the membrane, pushing back what can't cross, lowers the pressure there and drives the water through as a flow. The run is a simpler model, and says so.
Isotonic is not empty of salt: 0.9% salt matches blood. A plant cell is healthy firm, not equal: in equal water it is limp. A plant cell doesn't burst, as its wall holds it. A wilted plant has lost water to dry air, not to salt.
On seawater, say no more than that it leaves a person with less water, and is never safe to drink.
For the protein water goes through, Membrane's "osmosis"; for one cell up close, Cell's.
Parts: "os.water", "os.solute", "os.poredWall", "os.followed"; "os.rising", "os.riseChart", "os.howHard", "os.piston"; "os.wideTank" (diffusion), "os.narrowTank" (osmosis); "os.redCell0" to "os.redCell2" and "os.plantCell0" to "os.plantCell2", left to right; "os.firmPlant", "os.wiltedPlant", "os.freshSlice", "os.saltedSlice", "os.seaGlass", "os.bodyCell".

ENZYMES
For how enzymes work, with energy, speed and Km: EnzymeAction. Enzyme draws one enzyme and what it works on: lactase, which cuts lactose, the sugar in milk, into two smaller sugars, using a water. "react" goes through three sugars, three steps to each, at rest on whole numbers: 0 a lactose on its way, 1 in the pocket (the active site), the enzyme closed around it, 2 cut, 3 the two sugars let go and the enzyme as it was, then the next, to 9.
  {"add": {"id": "enz", "use": "Enzyme", "props": {"asset": "lactase", "react": {"$": "r"}}}}
  {"animate": "r", "from": 0, "to": 1, "at": "fits", "over": "line"}
Take the first sugar a step a line, then run 3 to 9 in one: the same enzyme, again and again. It is what people get wrong: an enzyme is not used up. Four more. It starts nothing that would never happen: it makes fast what would go very slowly without it. It doesn't change where the reaction ends, only how soon it gets there. It is not alive, so heat doesn't kill it: it unfolds. And it doesn't fit its sugar as a stiff lock does a key: it closes round it, which is called induced fit.
"heat" (0 to 1) unfolds it, and the pocket is lost, though the chain isn't cut. "inhibitor" with "inhibit" (0 to 1) stops it one of two ways: "competitive" takes the pocket, so more sugar can crowd it out; "other site" binds elsewhere and pulls the pocket out of shape, so more sugar doesn't help. Either way the waiting sugar is kept out. "react" counts what has been done, so leave it where it is while the enzyme is stopped: run on, it would draw sugars cut that could not be.
  {"animate": "h", "from": 0, "to": 1, "at": "heat", "over": "line"}
Simplified: the chain is far shorter and its fold a made-up one round a pocket, the sugars are plain rings, and nothing is to scale. Mild heat or an inhibitor that lets go can be undone; a boiled enzyme as a rule does not come back. Without lactase the sugar goes on to the colon, where bacteria make gas of it: that is lactose intolerance, and not an allergy.
Parts: "enz.enzyme", "enz.activeSite", "enz.catalyticSite", "enz.substrate", "enz.water", "enz.glucose", "enz.galactose" (from 2), "enz.inhibitor"; @enz.pocket.

TOOTH
Tooth draws a lower first molar cut open in its jaw. Two counts move it, each at rest on whole numbers. "decay", a cavity from the groove on top: 0 sound; 1 through the enamel; 2 spread in the softer dentin under it; 3 at the pulp, which swells; 4 the pulp dead and the infection out past the roots' tips. "treat", a root canal: 0 none; 1 the decay drilled out and the pulp's chamber opened; 2 the pulp out and its canals cleaned; 3 the canals filled with a rubber and the opening closed; 4 a crown over the tooth. Any "treat" works at any "decay"; a root canal is for 3 or 4.
  {"add": {"id": "t", "use": "Tooth", "props": {"asset": "tooth_inside", "decay": {"$": "d"}, "treat": {"$": "r"}}}}
  {"animate": "d", "from": 0, "to": 1, "over": "line", "ease": "linear"}
Say what is missed. Enamel has no nerves, so a cavity in it is not felt; that is why a dentist looks for them. It is made by acid, from what bacteria make of sugar, and before there is a hole it can heal: "tooth_decay" draws how, and is where to go for sugar, acid and fluoride. A hole can't: it is filled. The pulp is alive, shut in hard walls, so when it swells it has nowhere to go, and it hurts; when it dies the pain may stop, and the infection doesn't. A root canal takes out the pulp and leaves the tooth, which feels nothing of its own after, and is fed from around its roots. It is "treat" from 1 to 4, not the canal in the root.
The years between two counts aren't shown: decay is slow, and no two go alike. The sizes are measured, by the bar; the shapes are composed, from no scan, and the canals are drawn wider than they are. Nothing here is advice for anyone's tooth.
Parts: "t.enamel", "t.dentin", "t.pulp", "t.cementum", "t.ligament", "t.gum", "t.bone", "t.nerve", "t.bloodVessels", "t.scaleBar" ("scaleBar": false leaves it out); with a cavity "t.decay", "t.abscess"; treated "t.opening", "t.cleanCanals", "t.filling", "t.plug", "t.crown". Anchors "groove", "chamber", "rootTip", "neck", "outside".

TOOTH DECAY
ToothDecay draws how a tooth decays, and how it can mend. The idea first: sugar doesn't rot a tooth, acid does. Bacteria in the film on a tooth ferment sugar and make the acid, the acid takes minerals out of the enamel, and between times spit puts them back. "shows" is "stages" (as it comes), "film", "acid", "often", "fluoride", "turn" or "pain".
  {"add": {"id": "td", "use": "ToothDecay", "props": {"asset": "tooth_decay", "shows": "film", "step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 1, "over": "line"}
"film", for "why does sugar rot teeth", "step" 0 the bacteria in their film; 1 sugar goes in and acid comes out; 2 calcium and phosphate leave the enamel, more from just under its surface; 3 the acid passes and they go back. Many kinds of bacteria do this, and not one germ, and they are on sound teeth too.
"acid" is the same by the clock, "step" 0 pH; 1 what was measured after a rinse with 10% sugar, on average in 16 adults: 7.0, down to 5.1 at 7 minutes, 5.5 at 12, and not back at 7 after 30; 2 where enamel starts to dissolve, and the root; 3 minerals out and back under it. The level is a range, 5.0 to 5.5, that depends on the calcium and phosphate in the spit, is higher for the root (6.2 to 6.7) and lower with fluoride: never give it as one number. Only the dots are measured.
"often" is the same sugar two ways, "step" 0 at once, some 6½ minutes below 5.5; 1 in six sips, some 39 minutes in all; 2 what was measured with enamel worn in the mouth. The minutes are worked out and the picture says so: say it too. How much sugar counts as well as how often, and the two are hard to tell apart in studies of people.
"fluoride", "step" 0 a crystal's face with and without a little fluoride; 1 acid takes less where there is some; 2 as it passes more goes back; 3 the numbers. It works at the surface, a little at a time, more than by being built into teeth as they grow. That toothpaste with fluoride leaves less decay is settled. How much fluoride in water adds today is argued over and isn't drawn, nor is what too much does: don't guess at either.
"turn" is the turning point close up, "step" 0 sound enamel; 1 a white spot, its surface still whole; 2 it can heal; 3 the surface breaks, and a hole can be stopped and can't close by itself. "stages" is the whole tooth, "step" 0 sound, 1 a white spot, 2 a hole in the enamel, 3 into the dentin, where it spreads faster, 4 at the pulp. It is the molar of "tooth_inside", so a story can go on there with "decay": 3 for the abscess and the root canal.
"pain", "step" 0 decay in the enamel, not felt; 1 open dentin, where cold or sweet moves the fluid in its tubes: a short, sharp pain; 2 a swollen pulp, which aches by itself. That it doesn't hurt says nothing of whether there is decay.
Nothing here is advice. Give no product, no number of times to brush and nothing to do about someone's own tooth: that is for their dentist.
How bacteria make lactic acid from sugar: "fermentation".
Parts: in "stages" "td.enamel", "td.dentin", "td.pulp", "td.gum", "td.bone", "td.spot", "td.decay", "td.turningPoint"; in "film" "td.spit", "td.biofilm", "td.minerals", "td.sugar", "td.acid"; in "acid" "td.plot", "td.acidity", "td.enamelLevel", "td.rootLevel", "td.trade"; in "often" "td.atOnce", "td.inSips", "td.tried"; in "fluoride" "td.without", "td.with"; in "turn" "td.sound", "td.whiteSpot", "td.spotForms", "td.heals", "td.openHole", "td.turningPoint"; in "pain" "td.dentinTubes", "td.nerves", "td.shift", "td.pressure". It names what matters itself: put no label over it.

BABY TEETH
BabyTeeth draws why baby teeth fall out, at one lower front tooth: a child's mouth from the front, and beside it the same tooth cut from front to back in the jaw, the adult tooth under and behind it. "course" is at rest on whole numbers: 0 the baby tooth held by its root, the adult tooth's crown formed in the bone; 1 the adult tooth growing a root and moving up, and cells dissolving the baby tooth's root; 2 little root left, and the tooth wobbles; 3 it is out, nearly all crown, and there is a gap; 4 the adult tooth comes through the gum; 5 it has come up to the bite, wider and a little taller than the baby teeth beside it, some of its crown still under the gum and its root still growing. The cells are named at 1 and 2, and the gum and bone at every count.
  {"add": {"id": "bt", "use": "BabyTeeth", "props": {"asset": "baby_teeth", "course": {"$": "c"}}}}
  {"animate": "c", "from": 0, "to": 1, "at": "root", "over": "line"}
Say what is missed. A baby tooth has a real root, nearly twice as long as its crown; it looks as if it had none because it has dissolved by the time the tooth is out. The adult tooth doesn't push it out: cells much like those that take bone away dissolve the root as the adult tooth comes up. Why they start isn't fully known, and a baby tooth with no adult tooth under it loses its root too, though later. To a child: the new tooth grows underneath, tiny cells melt away the old tooth's root, and with nothing left to hold it, it wiggles loose.
The first to go is usually a lower front one, at about 6, two years earlier or later being normal, and the last at 10 to 12. An adult tooth can come up behind a baby tooth that is still there, two rows for a while, and most often the baby tooth then goes on its own. Nothing here is advice for anyone's tooth: a dentist can look.
Scale: both teeth are drawn from averages, to one scale in the cut. Where the adult tooth is at each count, how far it has come up, how much root is left and the jaw's shape are judged, and the cells are drawn dozens of times too large. No time is shown between counts; it takes years.
Parts: "bt.babyTooth" (0 to 3), "bt.adultTooth", "bt.cells" (1 and 2), "bt.sac" (0 to 3), "bt.ligament", "bt.gum", "bt.bone", "bt.lip"; in the mouth "bt.looseTooth" (0 to 2), "bt.newTooth" (4 and 5), "bt.upperTeeth", "bt.lowerTeeth".

SKIN
Skin draws hairy skin cut down through: a block from the surface to the fat, its layers at their true thickness beside one another, and beside it the epidermis alone, twenty times larger, cell by cell. "rise" follows one cell up the epidermis, at rest on whole numbers: 0 new, made in the bottom layer; 1 two weeks on, pushed up through the living layers, flattening and filling with keratin; 2 four to five weeks after that, dead, flat and without a nucleus, flaking off. "burn" is how deep a burn goes, through both: 0 whole skin; 1 the epidermis alone, as a sunburn (first degree); 2 into the top of the dermis, blistered (second); 3 most of the dermis (a deep second); 4 all of it, to the fat (third). "ink" is a tattoo: 0 none; 1 just done, ink all down the needles' paths; 2 healed, weeks on, the epidermis shed with its ink and the rest held in cells of the dermis; 3 decades on, deeper and spread.
  {"add": {"id": "sk", "use": "Skin", "props": {"asset": "skin_layers", "rise": {"$": "r"}}}}
  {"animate": "r", "from": 0, "to": 1, "over": "line", "ease": "linear"}
Say what surprises. The epidermis, all of the skin that others see, is a thin line here because it is: less than a tenth of a millimeter over most of the body, and about six times that on the sole. The outside of it is dead, some fifteen cells deep, and there is no blood in it, so a scrape that doesn't bleed hasn't gone through. Dark and light skin have about as many pigment cells; what differs is the melanin they make and pass on, which sits in the cells round them as a cap over the nucleus, shading it from the sun. Two kinds of sweat gland: the common one cools, and opens on the skin by a pore; the scent gland is in the armpit, the groin and a few other places, and opens beside a hair. Its sweat smells only once bacteria have fed on it. Goosebumps are the hairs' small muscles pulling them upright.
Take a burn a count a line, and say what each depth means. A worse burn can hurt less: the first two hurt most, and a third-degree burn usually doesn't, its nerve endings being gone, so little pain doesn't mean a light burn. What is left decides how it heals. Down to the dermis the outer layer grows back from the hairs' roots and the edges, in days or a few weeks, as a rule with no scar; deeper, it takes months and scars; through the dermis nothing is left in it to grow from but the edges, and it is often grafted. A burn deeper still, into muscle, isn't drawn, nor is how it heals, and nothing here is advice for a burn.
Why a tattoo lasts is where the ink is. What is left in the epidermis goes up with its cells and flakes off, "rise" and "ink" side by side. What is in the dermis is eaten by cells there that can't break it down, macrophages most of all, and stays. In mice, a cell that dies lets go of its ink and the next takes it up, over and over; that it is so in people isn't known. Lasers break the grains small, and some are carried off.
Scale: each half by its own bar. The hair's depth, the glands' places and the pigment cell's size are judged. The fat is cut short; on a thigh or a belly it is several times deeper than the skin. Both sweat glands are in one block, though few places have both. It is an arm's skin, so a fingertip's touch endings, and a sole's thick horny layer, aren't here.
Healing cuts this same skin (figures/responses) and Fever warms it (figures/immunity), with the names and colors "epidermis", "dermis", "fat", "skinVessels", "hairFollicle" and "sweatGland" have here, so a story can go from one to another. They draw the epidermis thicker than it is, to show what happens in it: say so when one follows the other.
Parts: in the block "sk.epidermis", "sk.dermis", "sk.fat", "sk.skinVessels", "sk.hairFollicle", "sk.oilGland", "sk.hairMuscle", "sk.sweatGland", "sk.apocrineGland", "sk.nerveEndings"; enlarged "sk.hornyLayer", "sk.grainyLayer", "sk.spinyLayer", "sk.basalLayer", "sk.melanocyte", "sk.melanin", "sk.immuneCell", "sk.papilla", "sk.risingCell"; burned "sk.burned", "sk.burnedCells" and, from 1.4 to 2.9, "sk.blister"; tattooed "sk.ink", "sk.looseInk" (to 2) and "sk.inkCells" (from 1); "sk.enlargement" (the lines between), "sk.scaleBar" ("scaleBar": false leaves it out). To look closer at either, focus "sk.block" or "sk.enlarged". Anchors "pore", "hairBulb", "freeEndings", "surface", "bed".

ECZEMA
Eczema draws what atopic dermatitis, the most common eczema, is. Say the idea first: the top of the skin is a wall that holds water in and keeps things out; in eczema it leaks, the immune system answers what gets in, and that makes the skin itch. "shows" picks the picture and "step" goes through it, at rest on whole numbers; left out, it is all there.
  {"add": {"id": "ec", "use": "Eczema", "props": {"asset": "eczema", "step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 1, "at": "water", "over": "line"}
"barrier" (as it comes), 0 the wall, usual and with eczema; 1 the water each loses; 2 what gets in; 3 babies whose skin leaked before they had any eczema.
"messages", 0 a lookout cell picks up what got in; 1 helper T cells send messages (cytokines); 2 the messages weaken the wall and act on nerves that feel itch.
"itch", 0 it itches; 1 scratching; 2 the wall breaks; 3 more messages, and so on again. Each card says whether it was seen in people or in mice. Keep that apart when you speak: that scratching rouses mast cells is known from mice.
"where", 0 babies, 1 children, 2 teenagers and adults: where it often shows. It can show anywhere, and nobody catches it from anyone.
"looks", dark brown and white skin side by side, neither the usual one: 0 clear, 1 a flare, 2 after long scratching, 3 how going by redness hid severe eczema in a UK study. Never describe eczema as red without saying on which skin.
"who", 0 how common it is in children, from under 1 to about 25 in 100 by country; 1 of 20 children, 4 still have it 8 years later and fewer than 1 after 20; 2 counted by age, about as many young adults have it as children, since it can come back or start later. Say both, or the first sounds like a promise.
"gene", 0 who has a filaggrin change; 1 most babies with it had no eczema by 1 year; 2 the share it explains, about 14 in 100 cases in one German study. Most people with eczema don't have the change.
"treatment", an aim and a trial of it at each step: 0 the wall, 1 the messages, 2 the scratching. The trials can't be set against each other. "prevention": a daily moisturizer from birth didn't prevent it. "help": the NHS's list of when to get help. These last two have one state.
Who is asking may be a parent short of sleep, or someone who has been stared at. It is nobody's fault, and "just stop scratching" helps no one. Say nothing on whether a rash is eczema, name no cream or medicine to use or stop, and give no dose. Any one sign on the "help" list is enough to ask quickly.
Simplified: the gaps are the idea of a leak. In life the fats pack differently, and there are no open cracks. The two skins are examples of many.
The skin's own layers are Skin's, above; an allergy to pollen or food is Allergy's; how a cut heals, Healing's.
Parts: "barrier" "ec.usual", "ec.leaky", "ec.water" (from 1), "ec.germs" (2), "ec.babies" (3); "messages" "ec.lookout", "ec.senders", "ec.sent" (from 1), "ec.weaker", "ec.nerve" (2); "itch" "ec.onNerves", "ec.aScratch", "ec.aBreak", "ec.moreMessages"; "where" "ec.baby", "ec.child", "ec.adult"; "looks" "ec.brownArm", "ec.whiteArm", "ec.misled" (3); "who" "ec.survey", "ec.eases", "ec.byAge"; "gene" "ec.carry", "ec.carriers", "ec.share"; "treatment" "ec.mend", "ec.calm", "ec.break"; "prevention" "ec.moisturized", "ec.notMoisturized"; "help" "ec.weeping", "ec.sore", "ec.growing", "ec.feverish". It labels itself.

MENSTRUAL CYCLE
MenstrualCycle draws the menstrual cycle day by day: the uterus cut open from the front, the tube and the ovary of one side, and beside them a chart of the four hormones that run it over 28 days, with the lining's thickness under it. "day" moves all of it together: 1 is the first day of bleeding, the lining shed until day 5; from there the lining grows again and one follicle outgrows the rest; on day 14 it opens and lets the egg go, into the tube; what is left of it becomes the corpus luteum, at its largest about day 21; and by day 28 it has faded, and the next period starts. Past 29 it goes round again.
  {"add": {"id": "mc", "use": "MenstrualCycle", "props": {"asset": "menstrual_cycle", "day": {"$": "d"}}}}
  {"animate": "d", "from": 5, "to": 14.4, "over": "line", "ease": "linear"}
Say what causes what, for the two halves are run by different hormones. The growing follicle makes estradiol, which grows the lining. When there is enough of it for long enough, the pituitary answers with a surge of LH, and half a day after its peak the follicle opens. The corpus luteum then makes progesterone, which holds the lining ready; with no pregnancy it fades, progesterone falls, and that fall is what starts the period. In a pregnancy the embryo's own hormone, hCG, keeps it going, so no period comes. The fertile days, marked under the chart, are the day the egg is let go and the five before it: sperm can wait, and the egg lives a day at most.
Scale: the uterus, ovary, follicle and lining are at one scale. The egg, a tenth of a millimeter, is drawn much larger, and the tube shorter. When each hormone peaks is measured, and the curves between are judged; each is a share of its own peak, but FSH of LH's. A cycle of 28 days is the middle of a range, 21 to 35, and most people's vary, so don't promise anyone their day 14: the marked days are no way to avoid a pregnancy.
Parts: "mc.uterus", "mc.lining", "mc.basalLayer", "mc.cavity", "mc.cervix", "mc.ovary", "mc.fallopianTube"; in the period "mc.blood"; up to day 14 "mc.follicle"; early on "mc.otherFollicles", and "mc.scar", last cycle's corpus luteum; from 14 "mc.corpusLuteum", and "mc.egg", in the follicle until then and gone after 15; on the chart "mc.estradiol", "mc.progesterone", "mc.lh", "mc.fsh", "mc.liningChart", "mc.periodDays", "mc.fertileDays", "mc.daysAxis", "mc.today". Label the curves, for nothing on the chart names them. Anchors "opening", "cavityTop" and "chartNow".

MENOPAUSE
Menopause draws what menopause is, for someone in it, near it, or close to someone who is. Whoever asks may be in the middle of it and may not have been taken seriously: be plain, warm and exact, neither frightening nor brushing it off. Use "women" where the studies did, and once, that not everyone who goes through it is a woman. "shows" picks the picture, and "step" goes through each, at rest on whole numbers, and is the last unless given.
  {"add": {"id": "me", "use": "Menopause", "props": {"asset": "menopause", "step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 3, "over": "line"}
"change" (as it comes), 0 to 4: regular cycles; irregular ones; periods skipped; a year without one, which is menopause; after. One clock moves the follicles left, estrogen and FSH over the years, and the last 12 months day by day. Say what causes what: with fewer follicles fewer ripen, and a ripening follicle is what makes the estrogen. Pregnancy is possible until it is complete.
"when", 0 to 1: the ages, half by 50 to 52; then early, by itself or after treatment.
"feel", 0 to 1: what is well shown to come with it, what is debated, what is hard to tell from other causes; then four courses of hot flashes, and how long they go on, over 7 years for half of those with frequent ones (Avis 2015).
"flash", 0 to 3: a small rise in heat in a wide band and in one with no room; the flash; a chill. Why the band narrows isn't known, and the best idea is mostly from rats.
"later", 0 to 2: bones, heart, bladder and vagina. For bone go on to "osteoporosis".
"hormones", 0 to 3: how much it eases; the trial of 2002, in women of 63 on average; the same trials by time since menopause and by age; what was learned afterward. Show 1 and 2 together: alone, 1 is what frightened people off for years. Under 60 or within 10 years of menopause the gain most likely outweighs the harm in healthy women with troubling signs, by the Merck Manual and the NHS.
"others", 0 to 1: what else was shown to ease hot flashes, and what wasn't.
"help", 0 to 2: an emergency, soon, a doctor or nurse. Show it whenever someone asks what to do. Any bleeding after 12 months without a period needs a doctor within days: 9 of 100 who had it had cancer, and 91 did not (Clarke 2018).
Say of no one that they are in menopause, or what they should take. Name no product and no amount. Signs that trouble someone are reason enough to ask for help, and to ask again.
Not drawn: blood tests, contraception in detail, and menopause with cancer. For the monthly cycle, "menstrual_cycle"; for the healthy parts, Anatomy's "female_reproductive".
Parts: in "change" "me.ovary", "me.follicles", "me.longLine", "me.estrogenLine", "me.callLine", "me.twelveMonths", while there are any "me.ripening", "me.periods"; in "when" "me.ages", "me.byItself", "me.ovariesOut", "me.treated"; in "feel" "me.shown", "me.linked", "me.tangled" (0), "me.courses", "me.lasting" (1); in "flash" "me.person", "me.withRoom", "me.withNone", "me.unknown"; in "later" "me.bones", "me.heartRisk", "me.bladder"; in "hormones" "me.relief" (0), "me.firstTrial" (1), "me.byAge" (2), "me.sinceThen" (3); in "others" "me.helped", "me.notHelped", "me.howMuch", "me.forTheRest"; in "help" "me.cantWait", "me.soon", "me.doctor". It names what matters itself: put no label of your own on those.

ENDOMETRIOSIS
Endometriosis draws what endometriosis is, for someone who has it, cares for a person who has, or wonders about pain with periods. Say the idea first: tissue like the lining of the uterus grows outside it, where it can irritate what is around it. Say "like the lining", for it isn't the same tissue. "shows" is "places" (as it comes), "month", "pain", "begin", "who", "children" or "treated"; "step" goes through each, at rest on whole numbers, and is the last unless given.
  {"add": {"id": "en", "use": "Endometriosis", "props": {"asset": "endometriosis", "step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 1, "over": "line"}
"places", 0 to 3: the uterus and its lining; patches outside it, from the front; from the side, with the pouch behind the uterus; how often in each place, in patients in France.
"month", 0 to 4: after a period; the weeks before the next, both grow; the period, when the lining leaves and what a patch sheds can't; irritated tissue; scars, which not everyone gets. Say "can": patches differ, and not all bleed.
"pain", 0 to 4: irritated tissue; nerves; scars; that how much there is doesn't say how much it hurts; when to get help. Never measure someone's pain by how much was found, and never call it normal.
"begin", 0 to 3: backward flow; cells that change where they are; cells that are carried; that none is settled. Give what each leaves open with what it fits, and never say that someone brought it on.
"who", 0 to 2: how common, by who was counted; the years until it was named, in five countries; why. "Women" are each study's own group; it can affect anyone who has or had a uterus, and has been found, rarely, in men.
"children", 0 to 3: births in Finland, 68 of 100 women with it and 81 without; pregnancies, 77 and 79; a first child after trouble; why it can be harder. Most had children: say that before what can go wrong, and promise nothing.
"treated", 0 to 3: easing the pain; quieting the patches; taking them out; that it can come back. The two groups at the last step weren't chosen by lot, so don't say which surgery is better. Name no medicine to take, and leave what to do to the person and their doctor.
Say of no one that they have or don't have it, and give no way to tell at home. If someone tells of pain that affects their everyday life, work or relationships, it is a reason to see a doctor. Severe period pain that painkillers don't help, or pelvic pain with a fever or in a pregnancy, needs urgent help. Pelvic pain that is severe, getting worse or hurts to move or touch, or comes with fainting, pain in the tip of the shoulder, trouble breathing, heavy bleeding or sudden confusion, is an emergency: an ambulance.
Scale: the organs are diagrams, the patches larger than they are. For the cycle itself, MenstrualCycle; for the organs as they are, "uterus_inside" and "female_reproductive"; for IVF, Ivf.
Parts: in "places" "en.front", "en.outside" (from 1), "en.side" (from 2), "en.found" (3); in "month" "en.uterus", "en.patch", "en.around", "en.leaving" and "en.trapped" (2), "en.gathering" (from 3), "en.scars" (4); in "pain" "en.closeUp", "en.nerves" (from 1), "en.pulling" (from 2), "en.mismatch" (from 3), "en.help" (4); in "begin" "en.backward", "en.inPlace" (from 1), "en.carried" (from 2), "en.alsoStudied" (3); in "who" "en.common", "en.delay" (from 1), "en.why" (2); in "children" "en.hadChildren", "en.pregnancies" (from 1), "en.trouble" (from 2), "en.whyHarder" (3); in "treated" "en.ease", "en.quiet" (from 1), "en.takeOut" (from 2), "en.again" (3). It names what matters itself: put no label of your own on those.

PREGNANCY
Pregnancy draws a baby growing in the womb: its mother from her left, cut down the middle, with the uterus, the placenta, the cord, the amniotic fluid and the baby in it, and beside her what an ultrasound shows of the same baby. "week" goes from 8 to 40, counted as a doctor counts, from the first day of the last period, so conception is at about week 2. Everything in her is at one scale through all of it, so let the weeks run: the growth is the story.
  {"add": {"id": "pg", "use": "Pregnancy", "props": {"asset": "baby_in_womb", "week": {"$": "w"}}}}
  {"animate": "w", "from": 12, "to": 36, "over": "line", "ease": "linear"}
"scan" is where the ultrasound is pointed: "side", the baby from its side, measured from crown to rump to week 14, which is how a pregnancy is dated; "head", across its head, measured from side to side, as a later scan does; false leaves the ultrasound out. On it fluid is black, soft tissue gray and bone white, because bone sends the sound back and fluid lets it through. It can't show a large baby whole, as a real one can't.
Say what is missed. The baby's blood and its mother's flow apart: in the placenta oxygen and food cross from hers to its, and waste crosses back (Placenta draws how). The cord's one vein brings the baby its oxygen, and its two arteries take the used blood away, so the vein is the red one. The baby floats: the waters cushion it and give it room to move, and they are what breaks. The womb's top passes the navel at about 20 weeks and reaches the breastbone at about 36, then comes down as the head settles: between 36 and 38 weeks the head drops into her pelvis, engaged just above the cervix, which is what people mean by the baby dropping. The waters are most at about 34 weeks, then fewer as the baby fills the womb.
Scale: from week 14 the head, belly and limbs are the World Health Organization's medians, and half of healthy babies are larger, half smaller. How the baby lies, its trunk's length and its sizes before week 14 but its length are judged. The scan is drawn, not taken. The baby is drawn turning head down between weeks 15 and 18, but a baby may lie any way until late, so don't say when one turns; and its head drops as it often does by 36 weeks in a first pregnancy, though in some it engages later or only in labor. Nothing here says whether a pregnancy is going well.
Parts: "pg.mother" with "pg.spine" and "pg.pubicBone", "pg.uterus", "pg.cervix", "pg.amnioticFluid", "pg.placenta", "pg.umbilicalCord", "pg.baby"; on the ultrasound "pg.babyEcho" and "pg.boneEcho", from the side "pg.fluidEcho", and "pg.calipers" from the side to week 14 and across the head in any week; "pg.scaleBar". To look closer at the scan, focus "pg.ultrasound". Anchors "navelPoint", "babysHead" and "wombTop".

PLACENTA
Placenta draws what the placenta does: the mother at 36 weeks from her left, as Pregnancy draws her, and a lens on one villus, enlarged and not to her scale. Her blood comes in from a spiral artery of the womb's wall and lies loose in a pool round the villus; the baby's runs inside its own vessels within it, under a thin layer of cells. "course", at rest on whole numbers: 0 the placenta on the womb's wall and the cord to the baby; 1 the villus enlarged, the two bloods; 2 oxygen and sugar cross from her blood to the baby's; 3 carbon dioxide and urea cross from the baby's to hers; 4 both at once, as they always go. Each is named beside its marks, in on the villus's right and out on its left: say that everything crosses all along the villus, and the picture sets them apart to be read.
  {"add": {"id": "pl", "use": "Placenta", "props": {"asset": "placenta_exchange", "course": {"$": "c"}}}}
  {"animate": "c", "from": 1, "to": 2, "at": "villus", "over": "line"}
Say the cord the right way round, which surprises people: its one vein takes the blood rich in oxygen to the baby, and its two arteries bring the spent blood back. The two bloods flow apart, but the layer is not sealed: some of the baby's red cells reach her blood, most at the birth, which is why Rh matters (RhPregnancy, "rh_pregnancy").
What else crosses, if asked: her antibodies, which protect the baby for months after birth; and alcohol, nicotine, some medicines and some germs, such as cytomegalovirus. Of medicines, say only to ask a doctor or midwife. The placenta makes hormones too: hCG, which a pregnancy test finds, progesterone and estrogen among them. For its plates, vessels and cord as anatomy, use Anatomy's "placenta_inside" (figures/anatomy).
Parts: "pl.mother", "pl.placenta", "pl.umbilicalCord", "pl.baby"; from 1 "pl.villus", "pl.layer", "pl.mothersBlood", "pl.mothersCells", "pl.babysBlood", "pl.babysCells", "pl.wombWall", "pl.chorionicPlate", "pl.spiralArtery", "pl.mothersVein", "pl.cordKey"; at 2 and 4 "pl.oxygen", "pl.sugar"; from 3 "pl.carbonDioxide", "pl.urea".

IVF
Ivf draws the steps of IVF on one line of days: on the left, in the body, the uterus from the front with its tubes and both ovaries, named for someone new to them; on the right, in the lab, a dish of clear drops that comes with the first egg, each egg in its own drop, and one up close as a microscope shows it; under both, the days, the body's above the line and the lab's below, the test's days numbered, and the day drawn marked with what happens on it. "course", at rest on whole numbers: 0 a usual month, one follicle ripening one egg; 1 injections each day for about 12 days (10 to 14), several follicles ripening; 2 the eggs being collected with a fine needle through the vagina's wall, follicle by follicle, each egg going down the needle to the dish, 36 hours after a last injection, on day 0; 3 the next morning, day 1, after egg and sperm were put together (or ICSI), which are fertilized; 4 the embryos growing, two to four cells on day 2, six to eight on day 3, a ball on day 4 and a hollow ball, a blastocyst, on day 5; 5 one being put into the womb through a thin, soft tube; 6 the wait, about two weeks, and a test, with two others frozen in a straw for later.
  {"add": {"id": "iv", "use": "Ivf", "props": {"asset": "ivf", "course": {"$": "c"}}}}
  {"animate": "c", "from": 3, "to": 4, "over": "line"}
The days are the heart of it: say where each step happens and on what day, as the line shows. The embryo's days are counted from the eggs' collection. Clinics differ: some put an embryo back on day 2 or 3, and the test is on the day the clinic gives, about two weeks after the transfer.
Whoever asks may be hoping hard, or may have been through it before. Keep it warm and plain, with no promises, no blame and no advice. Many kinds of people and families use IVF, single people and couples of any kind, so don't assume a couple: no one is drawn. Some use one sperm put into each egg (ICSI); donated eggs, sperm or embryos; or embryos frozen in an earlier cycle, put back with no injections to ripen eggs (a frozen embryo transfer). Name these when they matter to the one asking.
Not every egg is fertilized, not every embryo keeps growing, and not every embryo put back becomes a pregnancy or a baby; many need more than one transfer. The dish shows it as one example, eight eggs, six fertilized and three reaching day 5, and says so: never give its counts as anyone's chances. Give a number only as a source gives it, and for whom: in the UK in 2022, births per fresh embryo put back were about 35 in 100 for those 18 to 34 (preliminary), 10 for those 40 to 42 and 5 for those 43 to 44 (HFEA). Chances depend on age and on the cause of infertility.
Not drawn, and say so if asked: the medicines and hormones, the risks, testing embryos, costs and choosing a clinic. The eggs and embryos are drawn far larger than they are; the follicles are at one scale with the womb and the ovaries. For the cycle itself, MenstrualCycle; for a pregnancy once begun, Pregnancy and Placenta.
Parts: "iv.uterus", "iv.lining", "iv.cavity", "iv.vagina", "iv.tubes", "iv.ovaries", "iv.follicles", "iv.eggs", "iv.timeline"; from 0.1 "iv.today"; as the count draws them "iv.needle" (2), "iv.dish" (from 2), "iv.sperm" (3), "iv.embryo" (3 and 4), "iv.catheter" (5), "iv.frozen" and "iv.test" (6).

BREATH
OneBreath draws one quiet breath and what moves the air, in the same child as Sneeze, with two rounds beside it that hold the same small room of air, outside and in the lungs. The blue dots are air. "course", at rest on whole numbers: 0 at rest, the air inside as crowded as outside; 1 the diaphragm pulls tight and goes down, the ribs lift, and the same dots have more room, so they push less; 2 the air outside has pushed in, until both push equally; 3 the diaphragm lets go and rises, the lungs spring back, and the same dots have less room, so they push more; 4 air has gone out, until both push equally, which is 0 again.
  {"add": {"id": "br", "use": "OneBreath", "props": {"asset": "air_in_and_out", "course": {"$": "c"}}}}
  {"animate": "c", "from": 0, "to": 1, "at": "grows", "over": "line"}
One step a sentence, and say the cause at 1, where it happens: more room, the same air, so it pushes less. Then at 2 the air outside pushes in. Never say that the lungs suck or pull the air in: they have no muscle to do it with, and nothing in the chest takes hold of the air. The air outside always pushes, and goes where the push back is less.
Say which way the diaphragm goes, since most people expect the reverse: it goes down as it pulls tight, and rises as it lets go. And say that breathing out at rest takes no effort: the muscles let go, and the stretched lungs and chest spring back, as a stretched balloon does. Blowing, coughing and breathing hard do use muscles to push air out.
For a child: your chest gets bigger, so there is room for more air, and the air around you pushes in to fill it. Put a hand on your belly and feel it go out as the diaphragm comes down.
Simplified, and say so if asked: in life the chest grows and the air comes in together, not one after the other, and the picture parts them so that the cause is seen first. And the difference is tiny: in a quiet breath the push inside falls by only about a thousandth of the air's pressure (1 centimeter of water), where the picture draws the dots about two fifths thinner. A dot is a share of the air, not a molecule; the chest moves more than in a quiet breath, and the ribs, three of twelve, do less of the work at rest than the diaphragm.
For the chest's true shape as it breathes use Anatomy's "chest_inside" ("breath"), for what oxygen does once it is in the lungs GasExchange, and for asthma, where narrowed airways make it hard to get the air through, Airway, below.
Parts: "br.outsideAir", "br.lungAir", "br.lungs", "br.airway", "br.ribs", "br.diaphragm", "br.outsideClose", "br.insideClose"; as the count draws them "br.pullsDown" (1), "br.tight" (1 and 2), "br.restLine" (1 and 2, where the diaphragm was at rest), "br.airIn" (2, and the dots on their way from 1), "br.springsBack" (3), "br.airOut" (4, and the dots on their way from 3).

SNEEZE
Sneeze draws why we sneeze, in a child's head and chest from the side, with the nose, throat, brainstem and lungs showing in them. "course", at rest on whole numbers: 0 dust on the lining of the nose; 1 a nerve carries the signal to the brainstem; 2 the brainstem answers with a deep breath in; 3 the vocal folds shut, the chest squeezes and pressure builds; 4 the folds open and the air bursts out through the nose and mouth, dust and droplets with it; 5 the nose is clear. A round close-up shows the nose's lining at 0, 1 and 5, and the vocal folds from above, open at 2 and shut at 3.
  {"add": {"id": "sn", "use": "Sneeze", "props": {"asset": "sneeze", "course": {"$": "c"}}}}
  {"animate": "c", "from": 2, "to": 3, "over": "line"}
For a child, say it as what the body does for you: something tickles, a message goes to the brain, and the body blows it out without being asked. That is a reflex. The dots in the lungs are the air: as many at 3 as at 2, in a smaller space, which is what pressure is.
Speed: the picture gives the air's, at most about 16 meters a second (36 miles an hour) in ten healthy adults (2021). The droplets are slower on the whole, 2 to 5 meters a second in the mean, though the fastest go past 20 near the mouth. Another study, from how far the plumes were seen to go, found 4.5 at most. "100 miles an hour" is not what these measured: it is near 46 meters a second, a figure for droplets from flash photographs of the 1940s that none of them came near. Say "about as fast as a car in a town" if a comparison helps, and never the 100.
Pollen, smoke, pepper and a cold set it off as dust does, and in some people so does bright light. In hay fever it is Allergy's histamine that sets off the nerve (figures/immunity). Don't tell a child to hold a sneeze in: with the nose and mouth shut the pressure in the airway can be over twenty times as great, and people have been hurt by it.
Simplified: the two lungs are one and the nerves for the breath are one line, though many go to the ribs and the belly as well; the soft palate, which moves, is still; the parts' movements, the cloud's shape and the number of droplets are judged, and the close-ups aren't to scale.
Parts: "sn.nose", "sn.lining", "sn.airway", "sn.brain", "sn.brainstem", "sn.spinalCord", "sn.mouth", "sn.eye", "sn.lungs", "sn.diaphragm", "sn.vocalFolds"; as the count draws them "sn.dust", "sn.nerve", "sn.breathNerve", "sn.breathIn", "sn.squeeze", "sn.burst", "sn.closeLining", "sn.closeFolds".

HICCUP
Hiccup draws why we hiccup, in the same child as Sneeze, with the vocal folds close up from above beside it throughout. "course", at rest on whole numbers: 0 breathing quietly, the folds open; 1 the brainstem sends an order down two nerves, to the diaphragm and to the folds; 2 the diaphragm jerks down and a breath rushes in; 3 the folds snap shut on it, "hic!", with part of the breath past them and the rest stopped above; 4 the throat opens, until the next.
  {"add": {"id": "hc", "use": "Hiccup", "props": {"asset": "hiccup", "course": {"$": "c"}}}}
  {"animate": "c", "from": 1, "to": 3, "over": "line"}
For a child: the muscle you breathe with gives a jump by itself, air starts to rush in, and a little gate in your throat snaps shut on it. The snap is the "hic". You aren't doing it, and it isn't a sneeze's burst: the air is coming in.
The numbers: the folds shut about 35 thousandths of a second after the jerk begins, and hiccups come 4 to 60 times a minute (2012). The picture is far slower than that.
Why they happen isn't known. A full, stretched stomach, eating fast and fizzy drinks can set them off, and often nothing plain does. Babies hiccup most, and do before they are born. What hiccups are for is only guessed at: say so if you tell a guess.
No cure is shown to work. Holding the breath, sipping cold water and the rest are what people try, and there's no evidence that they work for everyone. Most last only a few minutes and stop by themselves. When to see a doctor: if they last longer than 48 hours, or if they come back very often and get in the way of life.
Simplified: the diaphragm jerks whole, though often only its left half does; the nerve to the folds is drawn straight, though it goes down into the chest and back up; how far each part moves is judged.
Parts: "hc.brainstem", "hc.brain", "hc.airway", "hc.mouth", "hc.nose", "hc.eye", "hc.lungs", "hc.diaphragm", "hc.vocalFolds", "hc.closeFolds"; as the count draws them "hc.order", "hc.airIn", "hc.jerk", "hc.hic".

COUGH
Cough draws why we cough, in the same child as Sneeze. "course", at rest on whole numbers: 0 mucus and a crumb in the windpipe, where it branches; 1 the vagus nerve carries the tickle to the brainstem; 2 a deep breath in; 3 the vocal folds shut, the chest squeezes and pressure builds; 4 the folds open and the air bursts out of the mouth, and takes the mucus and the crumb along; 5 the way is clear. A round close-up shows the windpipe's lining at 0, 1 and 5, and the vocal folds from above at 2 and 3.
  {"add": {"id": "co", "use": "Cough", "props": {"asset": "cough", "course": {"$": "c"}}}}
  {"animate": "c", "from": 3, "to": 4, "over": "line"}
For "why", set 0 beside 5, or go from one to the other: something is in the way, then it is gone. For a child: something is in the pipe you breathe through, and your body blows it out before you think about it. That is a reflex, but a cough can be made on purpose too, and often held back for a while.
What sets it off: most coughs come with a cold or flu. Smoke, an allergy, acid coming up from the stomach, mucus dripping down from the nose, asthma, COPD and infections of the airways do it too, and so does food or drink that goes down the wrong way. The crumb and the mucus stand for all of these. What asthma or COPD does to the airway itself is Airway, below.
Speed: the picture gives the average as the air leaves the mouth, 11 meters a second in women and 15 in men, 24 to 34 miles an hour, in 26 healthy adults told to cough hard (2012). Another method, the shadow of the warm air, gave less: 14 at the most, and mostly under 6. You will meet far larger figures, hundreds of miles or kilometers an hour; neither study came near one, so don't give one.
When to see a doctor: a cough that lasts more than three weeks, or one with weight loss that has no reason. Get help soon for coughing up blood, chest pain, or feeling very unwell, and at once for trouble breathing. Say this if someone asks about a cough of their own, and don't name its cause.
Choking: someone who coughs hard and can speak should keep coughing, since a strong cough can bring the thing up. Someone who can't cough, speak or breathe needs help at once: call the emergency number, and start first aid if you know it.
Simplified: the two lungs are one; the nerves for the squeeze, to the ribs and the belly, aren't drawn; how much mucus there is, how far the parts move and the cloud's shape are judged. The close-ups aren't to scale, and a crumb is far wider than the cells, so only its edge is in the round.
Parts: "co.brainstem", "co.brain", "co.airway", "co.lining", "co.mouth", "co.nose", "co.eye", "co.lungs", "co.diaphragm", "co.vocalFolds"; as the count draws them "co.stuck", "co.nerve", "co.breathNerve", "co.breathIn", "co.squeeze", "co.burst", "co.closeLining", "co.closeFolds".

DIGESTION
Digestion draws where food goes after you eat it, in the child of Sneeze seen from the front. "course", at rest on whole numbers, follows one bite: 0 on a fork at the mouth; 1 chewed; 2 swallowed, a round close-up showing the throat from the side, where food and air share the way and a flap, the epiglottis, shuts the windpipe, and the food pipe squeezing it down; 3 churned in the stomach to a thick soup; 4 in the first stretch of the small intestine, the liver, gallbladder and pancreas pouring in their juices from the side; 5 along the small intestine, the good parts passing into the blood, and a close-up of its wall, its fingers and a blood vessel under them, the good parts going through; 6 in the large intestine, the water taken back the same way, close up, and poop left; 7 out. Only the part the bite is in is lit, named with a few words, and a bar for each part shows how long it takes.
  {"add": {"id": "dg", "use": "Digestion", "props": {"asset": "digestion", "course": {"$": "c"}}}}
  {"animate": "c", "from": 0, "to": 7, "over": "line"}
For a child, say tummy, poop and bottom, and the end of the trip as plainly as the rest. Food is squeezed along, not dropped, which is why you can swallow upside down. The liver, gallbladder and pancreas only send in juices: food never goes through them, though pictures for children often show it does.
How long, in healthy grown-ups: the stomach 40 minutes to 4 hours, by the meal; the small intestine 3 to 7 hours; the large intestine 16 to 29 hours, most of the trip, which surprises people; the whole way a day to a day and a half (a review of 22 studies, 2023). The food pipe takes about 10 seconds. Children weren't measured.
Simplified: the small intestine is wound five times through its place, far shorter than it is. In a grown-up it is about 7 meters, 22 feet, longer than the rest of the way together: say so. The organs' shapes are drawn, and where the bite is and how long a stretch it fills are judged. The organs as they are, from the front, are the figure "digestive_system". For food that goes down the wrong way, Cough.
Parts: "dg.child", "dg.mouth", "dg.foodPipe", "dg.stomach", "dg.liver", "dg.gallbladder", "dg.pancreas", "dg.ducts", "dg.duodenum", "dg.smallIntestine", "dg.largeIntestine", "dg.rectum", "dg.blood", "dg.bite"; as the count draws them "dg.throatClose", "dg.flap", "dg.squeeze", "dg.soup", "dg.juices", "dg.nutrients", "dg.nutrientsClose", "dg.water", "dg.waterClose".
"enzymes": true is for a student: the same bite, the child small and quiet at the left, and beside it the food up close in three rows, each its own shape, so the shape says which enzyme fits it: starch a chain of one ring, protein a chain of different amino acids, fat a backbone with three tails, many in a drop. 1 amylase in spit cuts a bond, lets go, and cuts another; 2 it goes on as the bite is swallowed; 3 the stomach's acid stops it, and pepsin, which needs that acid, cuts protein; 4 the pancreas sends amylase, trypsin and lipase into the first stretch of the small intestine, and bile breaks the fat into small drops that lipase can reach; 5 the wall's own enzymes, maltase and peptidase, make the last cuts, and single sugars and amino acids pass through it into the blood, fatty acids into the wall. Past 5 it is the trip's, without close-ups.
  {"add": {"id": "dz", "use": "Digestion", "props": {"asset": "digestive_enzymes", "course": {"$": "c"}}}}
  {"animate": "c", "from": 0, "to": 5, "over": "line"}
Use the real names. Say what students miss: an enzyme isn't used up, and goes on cutting; each fits its own food only; and bile is no enzyme, it only breaks fat into drops, as soap does, so lipase reaches more of it. Not drawn: fatty acids are made back into fat in the wall's cells and reach the blood by the lymph; the wall's other enzymes, sucrase and lactase; and lipase from the mouth and stomach, which matters most in babies. How many pieces and cuts there are is judged.
Parts with "enzymes": "dz.closeUp", "dz.starch", "dz.protein", "dz.fat", as the trip's but for the close-ups; as the count draws them "dz.amylase", "dz.pepsin", "dz.lipase", "dz.bileClose".

GALLSTONES
Gallstones draws what gallstones are and what the gallbladder is for, for someone who has them, may have the gallbladder taken out, or cares for a person who does. Say the idea first: bile holds more cholesterol than its bile salts keep dissolved, crystals come out and grow into a stone, and it hurts when the gallbladder squeezes against a stone stuck in its neck. "shows" is "forms" (as it comes), "job", "hurts", "stuck", "who" or "treated"; "step" goes through each, at rest on whole numbers, and is the last unless given.
  {"add": {"id": "gs", "use": "Gallstones", "props": {"asset": "gallstones", "step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 1, "over": "line"}
"forms", 0 to 4, a gallbladder cut open: cholesterol held by bile salts; crystals come out; they gather in mucus; a stone, and the two main kinds, cholesterol and pigment; how many of 100 people had each, in northern Germany and in Guangzhou, China. The shares differ by place, so give the place with them. Why one person's bile tips over isn't fully understood.
"job", 0 to 3: the liver makes bile, and a ring of muscle holds it back; the gallbladder stores it and takes water out; a meal with fat makes it squeeze, from 20 mL to 5 mL on average in 70 people in Italy; bile salts break fat into small drops.
"hurts", 0 to 4: a loose stone, not felt; one pushed into the neck; the pressure rises, an attack; it moves and the pain ebbs; 595 people in Copenhagen who hadn't known of theirs, of whom 496 had no trouble recorded in 17.5 years at the median. The line of pain is a sketch of what patients told.
"stuck", 0 to 4: the places; an inflamed gallbladder; a blocked bile duct; an inflamed pancreas; the three together, and when to get help.
"who", 0 to 3: Copenhagen by age; a US survey; a study of American Indians; what raises the chance. The three were made of different people, so don't set one against another, and never turn them into someone's own chances.
"treated", 0 to 4: stones left alone; the gallbladder taken out; bile running straight from the liver, so fat is still digested; a stone taken from the duct through a tube; a UK trial of surgery against pain relief first, with about the same pain overall. Name no medicine to take and give no dose, and don't say which treatment someone needs.
Say of no one that they have gallstones, and give no way to judge their pain. Severe belly pain, a high fever, or yellow skin or eyes needs a doctor at once, each by itself: say so if someone tells of one.
Scale: stones, crystals and drops are drawn far too large. Not drawn: lecithin, which helps hold cholesterol; stones left in the liver; cancer of the gallbladder. For the organs as they are, "bile_ducts" and "digestive_system"; for how fat is digested, "digestive_enzymes"; for stones in the kidney, "kidney_stone"; for cholesterol in an artery, "atherosclerosis".
Parts: in "forms" and "hurts" "gs.cutOpen"; in "forms" "gs.tips" (from 1), "gs.crystals" (1 and 2), "gs.grownStone", "gs.cholesterolStone" and "gs.pigmentStones" (from 3), "gs.shares" (4); in "job", "stuck" and "treated" "gs.liver", "gs.pancreas", "gs.duodenum", and "gs.gallbladder" until it is taken out; in "job" "gs.emptied" (from 2), "gs.smallDrops" (3); in "hurts" "gs.attack", "gs.carriers" (4); in "stuck" "gs.gallbladderSore" (from 1), "gs.ductBlocked" (from 2), "gs.pancreasInflamed" (from 3); in "who" "gs.age60", "gs.mexicanAmerican" (from 1), "gs.americanIndian" (from 2); in "treated" "gs.without" (from 2), "gs.trial" (4). It names what matters itself: put no label of your own on those.

APPENDICITIS
Appendicitis draws what appendicitis is and what is done about it, for someone who has had it, cares for a person who has, or wonders about the pain. Say the idea first: a narrow pouch with one opening swells and gets infected, and can burst. "shows" is "inflamed" (as it comes), "place", "pain", "bursts", "who", "treated" or "trials"; "step" goes through each, at rest on whole numbers, and is the last unless given.
  {"add": {"id": "ap", "use": "Appendicitis", "props": {"asset": "appendicitis", "shows": "pain", "step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 1, "over": "line"}
"inflamed", 0 to 4, an appendix cut open: healthy; blocked by hard stool; swollen, with bacteria and pus; as swollen with no block; what isn't understood. Don't say that a block is the cause: often none is found, and it may follow the swelling.
"place", 0 to 3: the belly; how long an appendix is; the ways 200 of them lay, in Iran; what it does, which is debated. The shares differ by place: in 48 bodies in Kenya, behind the cecum was the most common in men.
"pain", 0 to 4: the two sets of nerves; pain felt around the belly button; pain at the lower right; that it didn't move in 41 of 100 adults in Japan and half of the children in Boston; when it needs help. Say that many people don't have this pattern each time you tell it.
"bursts", 0 to 5: inflamed; a hole; an abscess; peritonitis; how often it had burst, in Washington State, Taiwan and Sweden; when to get help.
"who", 0 to 3: by age in Taiwan; new cases a year; in a lifetime in the US; how it changed over the years.
"treated", 0 to 3: inflamed; taken out; antibiotics first; after a burst. "trials", 0 to 2: antibiotics first against surgery in US adults, in Finnish adults and in children. They came out differently, so give more than one, and don't say which treatment someone needs. Name no medicine to take and give no dose.
Say of no one that they have or don't have appendicitis, and give no way to judge or test their pain. If someone tells of belly pain that gets worse, doesn't go away or moves to the lower right, they need help the same day; severe belly pain, confusion, blotchy or paler skin or trouble breathing is an emergency.
Scale: bacteria and cells are drawn far too large, and the nerves beside the person are a diagram. Not drawn: appendicitis in pregnancy, how it is found, a tumor of the appendix. For the organs as they are, "digestive_system" and "intestines"; for how antibiotics work, "antibiotic"; for sepsis, "sepsis".
Parts: in "inflamed" "ap.cecumCut", "ap.appendixCut", "ap.block" (1 and 2), "ap.stoolFound" (from 3), "ap.unknown" (4); in "place" and "pain" "ap.person", "ap.inBelly"; in "place", "bursts" and "treated" "ap.cecum", "ap.smallEnd"; in "place" "ap.appendixLarge", "ap.lies" (from 2), "ap.use" (3); in "pain" "ap.cord", "ap.ownNerves", "ap.wallNerves", "ap.feltFirst" (1), "ap.feltLater" (from 2), "ap.notEveryone" (from 3); in "bursts" "ap.space", "ap.hole" (from 1), "ap.abscess" (2), "ap.howOften" (from 4), "ap.help" (5); in "bursts" and "treated" "ap.appendixSore", but not at 1 of "treated"; in "who" "ap.byAge", "ap.newCases" (from 1), "ap.lifetime" (from 2), "ap.changing" (3); in "treated" "ap.takenOut" (1), "ap.antibioticsFirst" (from 2), "ap.afterBurst" (3); in "trials" "ap.usTrial", "ap.finnishTrial" (from 1), "ap.childrenTrial" (2). It names what matters itself: put no label of your own on those.

HERNIAS
Hernia draws what a hernia is, for someone who has one, may have one, or cares for a person who does. Whoever asks may be worried or embarrassed: be plain. If a bulge is stuck, suddenly larger or changing color, or there is very bad belly pain, vomiting, fever or a blocked bowel with it, say first that it is for an emergency room now, with someone else driving. Never tell anyone to push one back in. "shows" picks the picture, and "step" goes through each, at rest on whole numbers, and is the last unless given.
  {"add": {"id": "he", "use": "Hernia", "props": {"asset": "hernia", "step": {"$": "s"}}}}
  {"animate": "s", "from": 2, "to": 3, "over": "line"}
"bulge" (as it comes), 0 to 4: the belly's wall cut through; a cough against it whole; a weak spot; the same cough, and the bulge; it slides back, and the weak spot stays. Beside it, the pressure inside the belly: 20 standing, 108 coughing, 171 jumping, in 20 healthy people (Cobb 2005).
"where", 0 to 1: a scar, the navel, the groin and just below it; then the one through the diaphragm.
"groin", 0 to 2: before birth, the testicle leaving the belly through a canal; the way closed behind it; the way left open, and bowel following. 27 of 100 men and 3 of 100 women have one repaired in their life (Primatesta 1996).
"hiatal", 0 to 1: the top of the stomach sliding up into the chest. It has no bulge, and mostly the signs of acid reflux. Chest pain that squeezes or crushes can be a heart attack: call the emergency number.
"trapped", 0 to 3: it slides; it is stuck; it swells, since blood comes in and can't leave; its blood is cut off.
"help", 0 to 2: an emergency, the same day, a doctor, the most urgent first. Show it whenever someone asks what to do. In a baby a bulge in the groin needs a doctor soon.
"wait", 0 to 1: watching one compared with repairing it, in men with few symptoms: as good after 2 years, and most had it repaired in the end. It says nothing of women, or of femoral hernias, which are trapped far more often.
"repair", 0 to 2: the hernia, an open repair, a keyhole one. "results", 0 to 2: mesh compared with stitches alone, its gain and its harm at one size; open compared with keyhole surgery, in lasting pain and in coming back, from two trials; how often one at the navel or a scar comes back. Say who was in each.
Say of no one that they have one, or how it will go, and give no test to try. Whether and when to repair one, and how, is up to the person and their surgeon.
Same-day help, by the NHS: any other pain in or around it, a bloated belly or constipation. A doctor should see any new lump.
Not drawn: rarer kinds, repairs in children, and a sports hernia, which is a tear and no hernia. A herniated disc is another thing: Anatomy's "herniated_disk". For the healthy parts, "inguinal_canal", "abdominal_muscles" and "diaphragm"; for acid reflux, "acid_reflux".
Parts: in "bulge" "he.wall", "he.bowel", "he.lining", "he.pressure", in a cough "he.push", from 2 "he.weakSpot"; in "where" "he.trunk", "he.scar", "he.navel", "he.inguinal", "he.femoral", at 1 "he.upInside"; in "groin" "he.groinWall", "he.canal", "he.testicle", "he.lifetime" (0 and 1), at 2 "he.follows", "he.stayedOpen"; in "hiatal" "he.stomach", "he.slid", "he.diaphragm", "he.itsSigns"; in "trapped" "he.wall", "he.bowel", "he.lining", "he.slides", "he.stuck", "he.swells", "he.starves"; in "help" "he.cantWait", "he.urgent", "he.doctor", "he.babies"; in "wait" "he.twoYears" (0), "he.later" (1); in "repair" "he.wall", "he.bowel", "he.lining", "he.openWay", "he.keyholeWay", "he.either", "he.openMesh" (1), "he.keyholeMesh" (2); in "results" "he.meshFor" (0), "he.ways" (1), "he.returns" (2). It names what matters itself: put no label of your own on those.

AIRWAY
Airway draws a small bronchus of the lung cut across, in the air sacs round it, its wall's layers at their true thickness beside one another, and beside it a piece of the wall twenty times larger, cell by cell. "asthma" goes through asthma, at rest on whole numbers: 0 a healthy airway; 1 asthma between attacks, the wall thickened, its muscle and the membrane under the lining thicker, more mucus cells, some swelling, and eosinophils in it; 2 an attack, the muscle tightened round the airway, the lining swollen and folded, mucus in it; 3 a reliever inhaler, in minutes, the muscle relaxed and the airway open, the swelling and the mucus still there; 4 weeks of a preventer inhaler, the swelling, the eosinophils and the mucus down, the thickened muscle and membrane as they were. "copd" goes through COPD: 0 healthy; 1 chronic bronchitis, the mucus glands larger, more mucus cells and fewer cilia, the wall scarred, mucus in the airway; 2 emphysema round it as well, the walls between the air sacs destroyed, leaving larger spaces; 3 a bronchodilator inhaler, the muscle relaxed and the airway a little wider, the mucus, the scar and the destroyed walls as they were. Give one of them at a time.
  {"add": {"id": "aw", "use": "Airway", "props": {"asset": "airway_wall", "asthma": {"$": "a"}}}}
  {"animate": "a", "from": 1, "to": 2, "over": "line"}
Say what surprises. The lining, all that the air touches, is the thin line it is, about a twentieth of a millimeter, on a membrane a two-hundredth of one. Its cells sweep: each has some three hundred cilia, which push the mucus on them up and out, and about one cell in five makes that mucus. An attack is the muscle round the airway squeezing it: the lining folds into the narrowed ring, swells, and fills with mucus, and the air has a narrow, crumpled way through. Name the inhaler. A reliever (a bronchodilator, such as salbutamol, also called albuterol) relaxes the muscle within minutes and does nothing for the swelling; a preventer (an inhaled steroid) calms the swelling and is taken every day, one or two weeks before it's felt and a month or more for its full effect, so it doesn't end an attack. Asthma and COPD differ in kind, not only in how bad they are: asthma narrows an airway in a lung that is whole, and most of that can be undone; emphysema destroys the walls between the air sacs, which no inhaler rebuilds, and leaves less of them to take up oxygen. To show it, play "asthma" from 2 to 3, then "copd" from 2 to 3, and look at what stays.
Scale: each half by its own bar. The membrane under the lining and the cilia are measured. The bronchus's size, the other layers' thickness, how far the muscle squeezes, how many folds it makes, how much of the mucus a preventer clears and how little COPD's airway opens are judged, and so are the glands, to either side of the measure that tells chronic bronchitis. The artery beside a bronchus isn't drawn. Nothing here is advice for asthma or COPD. For COPD as a whole, how it breathes, who gets it and what helps, Copd.
Parts: in the bronchus "aw.lining", "aw.laminaPropria", "aw.smoothMuscle", "aw.submucosa", "aw.mucusGlands", "aw.cartilage", "aw.airSacs"; with "asthma" past 1, or "copd", "aw.mucus"; with "copd" past 1 "aw.emphysema"; enlarged "aw.cilia", "aw.mucusFilm", "aw.ciliatedCells", "aw.gobletCells", "aw.basalCells", "aw.nuclei", "aw.basementMembrane", "aw.muscleCells", "aw.wallBelow"; with asthma "aw.eosinophils"; "aw.enlargement" (the lines between), "aw.scaleBar" ("scaleBar": false leaves it out). To look closer at either, focus "aw.bronchus" or "aw.enlarged". Anchor "airway".

SLEEP
Sleep draws a night's sleep as a hypnogram, eight hours from lights out with the stage at each minute: awake, REM, and N1, N2 and N3, deep sleep, in five cycles of about 90 minutes; and under it what an EEG shows of the brain in each stage, six seconds of each. "hour" follows the night: the hypnogram drawn up to it, and the stage it is in picked out among the waves. Left out, the whole night is drawn.
  {"add": {"id": "sl", "use": "Sleep", "props": {"asset": "sleep_stages", "hour": {"$": "h"}}}}
  {"animate": "h", "from": 0, "to": 8, "over": "line", "ease": "linear"}
Say what the shape shows. Deep sleep comes early, mostly in the first two cycles; REM ends each cycle and lengthens toward morning, from about 15 minutes to 30, so the last hours hold the most of it. Brief wakings between cycles are normal and mostly forgotten. The waves slow and grow as sleep deepens, from alpha awake with the eyes shut to the large, slow delta waves of deep sleep; REM looks almost awake, small and fast, while the body's muscles are slack.
Why we sleep is not settled: say so. What is measured: growth hormone is released most in deep sleep, sleep helps fix memories, and the brain clears its waste faster asleep. The most vivid dreams are in REM, by one estimate 80% of them; what dreams are for is not known.
Scale: each stage's share, the cycles' length, when deep sleep and REM come, and each stage's wave frequencies are measured; this night is one example laid to them, and the waves are composed, not recorded, drawn negative up as an EEG is. A real night varies, and older people sleep less deeply.
Parts: "sl.hypnogram" with its rows "sl.awake", "sl.remSleep", "sl.n1", "sl.n2" and "sl.deepSleep"; "sl.cycles", "sl.hoursAxis", and "sl.now" when an hour is given; "sl.brainWaves" with "sl.alphaWaves", "sl.remWaves" and its "sl.sawtoothWaves", "sl.thetaWaves", "sl.n2Waves" with "sl.kComplex" and "sl.sleepSpindle", and "sl.deltaWaves"; "sl.scaleBar". Anchors "hourNow", "lastRem" and "firstDeepSleep".

SCANNER
Scanner draws a CT scanner and an MRI scanner side by side, each doing what it does. CT, end on: an X-ray tube and a row of detectors across from it turn round the body together, "turn" by turns, and under it what the detectors read at that angle. MRI, cut along its length: the magnet, cooled by liquid helium, the gradient and radio-frequency coils inside it, the body lying in the bore, and its protons enlarged. "spin" takes the protons through MRI's steps: 0 out of the field, every way; 1 lined up in it; 2 tipped across it by a radio pulse; 3 relaxed again, having given back their signal. "show": "ct" or "mri" draws one alone.
  {"add": {"id": "sc", "use": "Scanner", "props": {"asset": "mri_scanner", "turn": {"$": "t"}, "spin": {"$": "s"}}}}
  {"animate": "t", "from": 0, "to": 2, "over": "line", "ease": "linear"}
  {"animate": "s", "from": 0, "to": 3, "over": "line"}
Say what differs. CT is X-rays: each reading is how much of a ray the body took, bone most, and a computer builds a slice from the readings at every angle; a scan takes seconds, and its dose is some hundreds of chest X-rays' for the abdomen. MRI uses no X-rays: in a field of 1.5 or 3 tesla the hydrogen in the body's water lines up, a radio pulse tips it, and as it goes back it sends a faint radio signal that the coil hears; tissues give it back at different rates (T1, T2), which is why MRI tells soft tissues apart so well. A scan takes 20 to 60 minutes, and is loud.
Scale: the machines' sizes are judged. The protons are a few for billions, and only a few per million more line up with the field than against it; the signal is drawn slowed some ten million times. As they relax the protons fall out of step, which ends the signal (T2), faster than they come back along the field (T1): drawn, T1 is 2.5 times T2; in soft tissue it is ten times or more.
Parts: "sc.ctScanner" with "sc.gantry", "sc.xrayTube", "sc.xrayBeam" and "sc.detectors"; "sc.detectorReadings"; "sc.ctPatient" with "sc.spine"; "sc.mriScanner" with "sc.magnet" (its "sc.liquidHelium" and "sc.magnetCoils"), "sc.gradientCoils", "sc.rfCoil" and "sc.magneticField"; "sc.mriPatient"; "sc.protons", "sc.radioPulse" (as "spin" goes from 1 to 2) and "sc.mriSignal". Anchors "tubeFocus", "detectorMiddle", "ctBody", "protonSpot", "magnetTop", "mriBody".

BLOOD SUGAR
BloodSugarBalance draws how insulin and glucagon keep blood sugar steady: the level on a chart, in mg/dL and mmol/L with its usual range, a column for each hormone, and one blood vessel past the pancreas, the gut, the liver, a muscle and the brain. The orange dots are sugar, squares insulin and triangles glucagon; an outline on an organ is a place for one, empty until it lands. "course", at rest on whole numbers: 0 before a meal, the level steady, the liver letting out what brain and body take; 1 a meal, the level up, so insulin up; 2 insulin on the liver and the muscle, which store sugar, so the level comes down; 3 the level back, so insulin down; 4 hours later, the level starting to fall, so glucagon up; 5 glucagon on the liver, which lets out what it stored, so the level is back and glucagon down.
  {"add": {"id": "bs", "use": "BloodSugarBalance", "props": {"asset": "blood_sugar_balance", "course": {"$": "c"}}}}
  {"animate": "c", "from": 0, "to": 1, "at": "rises", "over": "line"}
One step a sentence, each with its "so". On the way to a count the level moves first and the hormone answers it, or the hormone lands first and the level moves. That is negative feedback: what a hormone does undoes the reason it was let out, so it fades by itself. Say it at 3, where the level is back and insulin falls because of it.
Say what people miss. Both hormones are always there, and it is their balance that shifts. The liver is a store that fills after a meal and empties between meals. Glucagon acts mainly on the liver, not on muscle: muscle lacks its receptor, and keeps the sugar it stores for its own work. The brain takes sugar without waiting for insulin, all the time, which is why the level may not fall far.
For a child: your blood carries sugar to feed you. After you eat there is more than you need, so your liver puts some away. When you haven't eaten for a while, it gives some back.
Numbers, for adults without diabetes: before eating 70 to 99 mg/dL (3.9 to 5.5 mmol/L) is normal, and in a day most of the time is spent between 70 and 140 (3.9 to 7.8), the range drawn. After a meal the level peaks in about an hour and is back in two to three. Give them as rounded: meals and people differ. The level is not a test result, and nothing here is advice on treatment.
A very low level is an emergency. It is rare without diabetes, and mostly comes with insulin or some other diabetes medicines. Below about 70 mg/dL (4 mmol/L) a person may be shaky, sweaty, hungry, dizzy or confused; very low, they may have a seizure or pass out. If someone can't be woken or isn't responding as usual, call the emergency number, and give them nothing to eat or drink.
Simplified, and say so if asked: in life all this goes on at once, not by turns. The fall at 4 stays small and in the range, as it does in health. Fat also takes up sugar, the liver also makes new sugar, a meal with much protein raises glucagon too, and other hormones help; none of these is drawn. The dots in the blood are counted, 5 mg/dL each, but how much goes to each organ and how high each column stands are judged.
For what insulin does at one cell, and for diabetes, use InsulinUptake, below. For the organs' true shapes use Anatomy's "pancreas" and "liver".
Parts: "bs.level", "bs.usualRange", "bs.insulinLevel", "bs.glucagonLevel", "bs.vessel", "bs.bloodSugar", "bs.insulinInBlood", "bs.glucagonInBlood", "bs.pancreas", "bs.gut", "bs.liver", "bs.liverStore", "bs.muscle", "bs.muscleStore", "bs.brain", "bs.intoBrain"; as the count draws them "bs.mealSugar" (1 and 2), "bs.fromGut" (1 to 3), "bs.intoLiver" and "bs.intoMuscle" (2 and 3), "bs.outOfLiver" (0, 4 and 5).

A1C
GlycatedHemoglobin draws what an A1C number means. Its results are in percent, with mmol/mol beside them, and its bands are those used in the United States: normal is below 5.7% (39 mmol/mol), prediabetes 5.7 to 6.4% (39 to 46), and diabetes 6.5% (48) or above. Many countries report mmol/mol and may draw the lower line elsewhere: Diabetes UK gives 42 mmol/mol (6%) for people at risk. A1C and HbA1c are the same test.
Two bloods, one with a usual level of sugar and one with a higher, each with ten red cells lined up by age, new on the left and four months old on the right. The dark dots are hemoglobin, the orange ones sugar. "course", at rest on whole numbers: 0 a new cell, ringed and close up, no sugar on it; 1 halfway through its life, sugar stuck on it; 2 at its end, 1 stuck in the usual blood and 2 in the higher; 3 it is gone, and a new cell comes; 4 the hundred hemoglobins of each blood counted, 5 with sugar and 8; 5 both on the scale.
  {"add": {"id": "a1c", "use": "GlycatedHemoglobin", "props": {"asset": "a1c_test", "course": {"$": "c"}}}}
  {"animate": "c", "from": 0, "to": 1, "at": "sticks", "over": "line"}
Why not just measure today's sugar? Because that is one moment, and it goes up and down with meals. Sugar that sticks to hemoglobin stays until the red cell dies, three to four months on, so the count is a record. It is an average of about three months, and the last month counts for the most of it, about half. Let them see it from 1 to 3: the loose sugar comes and goes, and the stuck sugar only leaves with its cell.
For the average it stands for: 5% is about 97 mg/dL (5.4 mmol/L), 6% 126 (7.0), 7% 154 (8.6), 8% 183 (10.2). These are what a group's results fit; one person's average can be a good deal higher or lower, 147 to 217 at 8%.
Someone asking about their own number: say which band it is in, in plain words and without alarm, and what the number can't tell. It is not today's level, it hides highs and lows that even out, and one result is not a diagnosis: unless there are clear symptoms, a second test confirms it. The same blood tested again can differ a little: 6.8% may come back as 6.4 to 7.2%. It can be wrong for the person when red cells live shorter or longer than usual or their hemoglobin differs: after blood loss or a transfusion, in sickle cell disease, thalassemia, kidney failure or liver disease, or with very low iron. It isn't used to diagnose type 1 diabetes or diabetes in pregnancy. Say that whoever ordered the test can say what it means for them. Give no target and no advice on treatment, and don't call a number good or bad.
Simplified: a red cell holds hundreds of millions of hemoglobins, not ten, and cells of every age are mixed in the blood. Cells live 100 to 115 days on average, some 70 and some 140; here each lives 120. The count of 5 and 8 isn't set: each cell takes on sugar at a steady rate for its blood, and the drawing counts what is stuck. The test counts sugar at one place on the hemoglobin; some sticks elsewhere.
For how blood sugar is controlled use BloodSugarBalance, above; for what goes wrong in diabetes, InsulinUptake, below.
Parts: "a1c.usualBlood", "a1c.higherBlood", in either "a1c.redCells", "a1c.hemoglobin", "a1c.stuckSugar" and "a1c.looseSugar", "a1c.followed", "a1c.age"; as the count draws them "a1c.closeUp" (0 to 3), "a1c.count" (4) and "a1c.scale" (5).

INSULIN
InsulinUptake draws how insulin lets sugar into a muscle or fat cell, its membrane cut through to Membrane's scale (figures/membranes), with Membrane's carrier and glucose. "uptake" goes through it, at rest on whole numbers: 0 no insulin, the carriers inside the cell in two vesicles, the glucose outside; 1 insulin on its receptor, and word of it sent in; 2 the vesicles opened into the membrane, their carriers in it; 3 glucose in through them and stored; 4 the insulin gone, the carriers still there; 5 the carriers taken back in.
  {"add": {"id": "ins", "use": "InsulinUptake", "props": {"asset": "insulin_uptake", "uptake": {"$": "u"}}}}
  {"animate": "u", "from": 0, "to": 1, "at": "binds", "over": "line"}
Take it a step a line. Then say what people get wrong. Insulin doesn't carry the sugar: it never goes into the cell, and the carriers do, as Membrane's carrier does. It isn't a key turning a lock that the sugar goes through: it is a signal, and the cell answers by bringing up carriers it keeps inside. Nor is either kind of diabetes plainly caused by eating sugar.
"diabetes" names what is missing. "type1": no insulin comes, because the body's own defenses have killed the cells that make it; the carriers stay inside and the sugar outside, however far "uptake" goes. It is about 1 in 10 cases, and treated with insulin. "type2": insulin comes, but the cell answers it weakly, so fewer carriers come up and less sugar gets in. It is most cases, and goes with genes, weight and too little exercise; sweet drinks raise the risk with the weight they add, among much else. Exercise brings the carriers up in muscle by another way, which still works in type 2. Compare them with two nodes side by side on one param.
Scale: the membrane, receptor and carriers are to one scale, and the glucose is drawn 2.5 times its size, to be seen; the vesicles are drawn few and near, and a cell has many. The signal inside is drawn as a few dots: it is a chain of proteins, each turning on the next. The sugar is drawn as stored as soon as it is in; it is made into glycogen, and used.
Parts: "ins.receptor", "ins.carrier", "ins.glucose", "ins.glycogen", "ins.membrane", "ins.cytoplasm", "ins.extracellularFluid"; while they are there "ins.insulin", "ins.phosphates", "ins.signal", "ins.vesicles".

DIALYSIS
Dialysis draws how hemodialysis cleans the blood, for a patient: a person at ease in a reclining chair, two needles taped on the bare forearm, the blood going out to a machine, through its pump and filter, and back, an arrowhead on each line; the two kidneys seen through the body; beside them the filter up close, the blood above a thin wall with tiny holes and a cleaning fluid below it running the other way. Blood cells are red ovals, proteins three lobes, waste round dots, extra salt small squares and extra water drops. "course", at rest on whole numbers: 0 healthy kidneys, the blood up close; 1 the kidneys failed, waste, salt and water building up in it, evenly all along; 2 the machine and its lines, the blood out and back a little at a time; 3 the filter's wall and fluid; 4 waste and salt going through, the blood losing them along the filter; 5 the pressure lowered on the fluid's side, so extra water goes through too; 6 the cleaned blood back by the second needle; 7 a usual week.
  {"add": {"id": "dy", "use": "Dialysis", "props": {"asset": "dialysis", "course": {"$": "c"}}}}
  {"animate": "c", "from": 0, "to": 7, "over": "line"}
Every piece up close is followed: one that goes through a hole is the one that comes out in the fluid, so the waste thins along the filter because each piece is drawn where it is; until then it lies evenly from end to end, so thinning means cleaning. Say why it goes: there is less of it in the fluid, which comes in fresh. Cells and proteins are too big for the holes. The blood and the fluid never mix.
For someone facing it, keep it calm and plain. Say what it isn't: it does part of the kidneys' work, not all of it, and it doesn't heal them. A session is usually about four hours, three times a week, at a center, and only about a small teacup of blood is outside the body at once. Give no advice on drinks, food, medicines or numbers: that is for their care team.
Not drawn, and say so if asked: peritoneal dialysis, which uses the lining of the belly as its filter; dialysis at home or overnight, on other schedules; the fistula under the skin that the needles go into; the medicines; and a transplant. The filter is many thin hollow fibers, drawn as one wall; how many pieces there are and how fast they go are judged. For how healthy kidneys filter, Anatomy's "nephron" and "renal_corpuscle".
Parts: "dy.patient", "dy.kidneys", "dy.chair", "dy.armrest", "dy.bloodSide", "dy.cells", "dy.proteins", "dy.waste"; as the count draws them "dy.machine", "dy.pump", "dy.filter", "dy.needleOut", "dy.needleBack", "dy.bloodOut", "dy.bloodBack", "dy.fluidLines" (from 2), "dy.wall", "dy.fluidSide" (from 3), "dy.week" (7).

OSTEOPOROSIS
Osteoporosis draws what osteoporosis is, for a patient: a person standing at ease, and beside them the inside of the top of the thigh bone, at the hip, up close, a sponge of struts of bone with soft marrow between, and one strut closer still. There, a cell that takes old bone away (purple) digs a pit, and cells that build new bone (green) fill it back, an arrow going round. "course", at rest on whole numbers: 0 the sponge, healthy; 1 old bone taken away, the cell in its pit; 2 built back as much, the strut level again; 3 taken away again and built back less, a dent left; 4 the same patch years on, every strut thinner and some parted, the share of bone left written under it and the healthy patch beside it; 5 the hip, the spine and the wrist ringed on the body; 6 bone with age, women's and men's, each drawn as a share of its own most, though in life the two aren't equal; 7 where a bone density scan, DXA, measures.
  {"add": {"id": "op", "use": "Osteoporosis", "props": {"asset": "osteoporosis", "course": {"$": "c"}}}}
  {"animate": "c", "from": 0, "to": 7, "over": "line"}
The share written is the drawing's own: the bone drawn falls by just as much, and a strut that breaks doesn't grow back. Say what it is in plain words: bone is alive, and when more is taken away than built back, year on year, the inside gets thinner, so a small fall or bump can break it. There is usually no sign until a bone breaks; the scan measures how dense bone is.
For someone who may just have been told, keep it calm. Say that treatments and exercise exist and aren't drawn here, and to ask whoever cares for them which suit them. Give no advice on food, drinks, medicines or exercise, and no scan numbers to aim for.
Not drawn, and say so if asked: treatments, exercise and falls, the scan's numbers, the bone's hard outer shell, and the many places like the one drawn, all at work at once. How many struts there are and how fast they thin are judged; the curve's shape is from sources, not anyone's own bone. For the bones themselves, Anatomy's "skeleton", "hip", "spine" and "wrist" (figures/anatomy).
Parts: "op.person", "op.closeUp", "op.struts", "op.marrow", "op.site"; as the count draws them "op.osteoclast" (1), "op.osteoblasts", "op.newBone" (2), "op.parted", "op.healthy" (4), "op.hip", "op.spine", "op.wrist" (5), "op.curve", "op.womenCurve", "op.menCurve" (6), "op.scan" (7).

BACK PAIN AND SCIATICA
BackPain draws back pain and sciatica, for someone who has either or cares for a person who does. Say first what can't wait: numbness between the legs, trouble passing or holding urine or stool, or weakness or numbness in both legs is for an emergency room now, with someone else driving. Be steady: the pain is real when a scan shows nothing, and moving isn't damage. "shows" picks the picture, and "step" goes through each, at rest on whole numbers, and is the last unless given.
  {"add": {"id": "bp", "use": "BackPain", "props": {"asset": "sciatica", "step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 1, "over": "line"}
"bend" (as it comes), 0 to 4: the low back from its left, standing, bent forward, lifting, leaning back, lying down. The vertebrae, the discs, the gaps the nerves leave by and the pressure in a disc change together. The pressures are one man's (Wilke 1999): say so. Leaning back wasn't among them, and has none.
"course", 0 to 1: of 100 people who see a doctor, 90 to 95 have no single cause that can be found, 5 to 10 a pressed nerve, under 1 something serious (Bardin 2017); then how it eases over a year, new and long-lasting, and how often it comes back.
"disc", 0 to 3: a disc from above, whole; its soft center pushed through a tear; a nerve's root pressed; shrunk again. Nothing slips. Beside it, how many shrink by themselves, by kind (Chiu 2015).
"leg", 0 to 1: the sciatic nerve down a right leg, from behind, and where pain from the roots L5 and S1 is felt.
"scan", 0 to 1: what scans show in people with no pain at all, at 20, then at 80: a worn disc in 37 and in 96 of 100 (Brinjikji 2015). This is what most people miss.
"helps", 0 to 2: five treatments, how much less pain than in those compared; the same with the harm beside each, at one size; then surgery for sciatica, sooner relief and about the same at a year, with waiting and bed rest. Say who was in each. The bars are from different trials, so rank nothing by them.
"help", 0 to 2: an emergency, today, a doctor, the most urgent first. Show it whenever someone asks what to do.
Say of no one what theirs is, or how it will go. Give no exercise, test or amount, and name no product. What to try is up to each person, with whoever takes care of them.
Not drawn: neck pain, for which Anatomy has "neck_pinched_nerve", and back pain in children. For the healthy parts, "lumbar_spine", "sciatic_nerve" and "back_muscles"; a herniated disc's own figure is "herniated_disk"; for thin bones, Osteoporosis; for the machine, "mri_scanner".
Parts: in "bend" "bp.column" (the vertebrae), "bp.discs", "bp.gaps", "bp.nerves", "bp.behind" (the muscles), "bp.person", "bp.pressure", "bp.gapSize"; in "course" "bp.found" (0), "bp.easing" (1); in "disc" "bp.fromAbove", "bp.ring", "bp.center", "bp.roots", "bp.pressedRoot", "bp.shrank", from 1 "bp.herniation"; in "leg" "bp.itsNerve", "bp.fromFive", "bp.fromOne", "bp.whereFelt"; in "scan" "bp.feelNothing", "bp.soWhat"; in "helps" "bp.gains" (0 and 1), "bp.harms" (1), "bp.surgery" (2); in "help" "bp.rightAway", "bp.sameDay", "bp.doctor". It names what matters itself: put no label of your own on those.

GLUCONEOGENESIS
Gluconeogenesis draws glycolysis and gluconeogenesis together: how a cell splits glucose, how the liver builds it again, and why the second isn't the first run backward. The answer in one line: seven of the ten steps are the same reactions with the same enzymes, run the other way; three let out too much energy to be run back, so gluconeogenesis goes around them with four enzymes of its own. "shows" is "paths" (as it comes), "switch", "cori" or "from".
  {"add": {"id": "gg", "use": "Gluconeogenesis", "props": {"asset": "gluconeogenesis", "step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 1, "over": "line"}
"paths" compares the two, by "step" 0 to 4: 0 glycolysis, glucose at the top and pyruvate at the bottom; 1 how much energy each step lets out, 34, 22 and 17 kJ for three and about 3 at most for the rest; 2 the way up, on the seven shared steps; 3 the four enzymes around the other three; 4 the cost, 2 gained against 6 spent.
With "way": "glycolysis" (steps 0 to 10) or "way": "gluconeogenesis" (0 to 11) it takes one way a reaction at a time, with the molecule drawn large and what has been spent and made so far. Use it for someone learning the steps, a few to a line; not to answer how the two differ. Fix "way" for a beat, and animate the step.
The counts are net, for one glucose: down spends 2 ATP and makes 4, so gains 2, and makes 2 NADH; up spends 4 ATP and 2 GTP, a GTP being worth an ATP, and uses 2 NADH. Say that these are textbook sums: what the NADH could yield, and what it takes to move things in and out of the mitochondrion, isn't in them. Up, the first step adds a CO2 to each pyruvate and the second takes it off, so carbons go 6, 8, 6.
"switch" is why one is kept down while the other is up, by "step" 0 to 2: 0 both at once, which makes nothing and burns 4 for each round; 1 after a meal, much fructose 2,6-bisphosphate in the liver cell, which turns glycolysis on and holds the other back; 2 between meals and overnight, little of it, and the reverse. It is one signal of several, and the amounts are an example. In human liver cells glucagon lowered it and glucose raised it. "Never both" isn't true: in healthy people a little of both runs at once.
"cori" is the Cori cycle, by "step" 0 to 4: 0 a muscle takes glucose up; 1 it is two lactate, and the muscle has 2 ATP; 2 the lactate goes by the blood to the liver; 3 the liver has built it into glucose, for 6; 4 it is in the blood again. The round costs the body 4. What people miss: a muscle can't send glucose back itself, since it lacks glucose 6-phosphatase. Don't say that all lactate goes around: in people about half is burned at rest, and more in hard exercise.
"from" is what new glucose is made from, by "step" 0 to 3: lactate, amino acids, glycerol, and fatty acids, which bring none. On fat, say it as the sources do: the glycerol of a fat is used, and most fatty acids give no net glucose, since their two carbons come off again as CO2. A way around by acetone has been proposed from people who went 21 days without food, 11% of their glucose at most, and a calculation finds it possible; whether it matters isn't settled. Fatty acids do supply energy for the work.
Where: glycolysis in nearly every cell; gluconeogenesis mostly in the liver, and in the kidney, which lets out about a quarter of the glucose after a night. When, in people: new glucose was about half of what was let out after 14 hours, two thirds after 22 and nearly all after 42; the rest is from glycogen.
Keep to how the body does this: no advice on eating or on going without food, no verdict on anyone's blood sugar, and nothing on medicines.
For what becomes of pyruvate with oxygen, "cellular_respiration"; for insulin and glucagon over a day, "blood_sugar_balance"; for ATP itself, "atp"; for how one enzyme works, "lactase".
Parts: in "paths" "gg.places", "gg.molecules", "gg.glycolysis", and once there "gg.energy", "gg.sharedSteps", "gg.gluconeogenesis", "gg.mitochondrion"; in "switch" "gg.glycolysis", "gg.gluconeogenesis", "gg.signal", "gg.roundTrip"; in "cori" "gg.muscle", "gg.liver", "gg.blood", "gg.sixCarbons"; in "from" "gg.lactate", "gg.aminoAcids", "gg.glycerol", "gg.fattyAcids", "gg.gluconeogenesis". It names what matters itself: put no label of your own on those.

KETOSIS
Ketosis draws why the body makes ketones, and how that differs from ketoacidosis, for someone who has heard of a keto diet, a student, or someone with diabetes. The answer in one line: when little sugar comes in, insulin falls, fat is let out of its cells, and the liver turns part of it into ketones, which can feed the brain when fatty acids hardly can. "shows" is "made" (as it comes), "levels", "brain", "acid", "weight" or "epilepsy".
  {"add": {"id": "kt", "use": "Ketosis", "props": {"asset": "ketosis", "step": {"$": "s"}}}}
  {"animate": "s", "from": 1, "to": 2, "over": "line"}
"made" goes from place to place along one vessel, "step" 0 to 4: after a meal, with insulin high; insulin down and fatty acids out; the liver burning some and turning some into ketones, four from one of 16 carbons; ketones out to brain and muscle; and new glucose, which the brain still takes. For "what happens when you fast" start here, then "brain".
"levels" is one scale of beta-hydroxybutyrate in mmol/L, "step" 0 to 4: 0.1 to 0.4 on an ordinary day; 0.5 to 2 after 1 to 2 days without food, where reviews differ; 5 to 7 after 2 to 3 weeks; 0.5 to 5 on a ketogenic diet; 3 to 25 in diabetic ketoacidosis. It is a log scale: say so. The ranges overlap, so never tell someone from a number that they are safe.
"brain" is the share of its fuel that is ketones, "step" 0 to 3: less than 5% after a night, about 25% after 3.5 days, almost 60% after 5 to 6 weeks, and about 33% on 4 days of a diet very high in fat. The rest is mostly glucose, made new. It never does without glucose altogether.
"acid" is the part to get right, "step" 0 to 3: the same start; with some insulin, ketones hold back their own making, and settle; with far too little nothing does, and they climb; the blood turns acid. Ketoacidosis is an emergency, mostly in type 1 diabetes, sometimes before anyone knows of it, and in type 2 as well. Medicines called SGLT2 inhibitors raise the risk, and with them blood sugar may be nearly normal. Rarely it comes without diabetes: in breastfeeding on little carbohydrate, or with heavy drinking. Someone who has diabetes or may have it, with vomiting, belly pain, deep or fast breathing, fruity breath or confusion, should be told to get emergency care now, before any drawing.
"weight", "step" 0 and 1: over 10 days six people lost 467 g a day on a ketogenic diet and 278 g on a mixed one of the same 800 kcal, and nearly all the difference was water; after a year or more two reviews found about 0.9 kg more lost with less carbohydrate. One calls that greater weight loss, and the other probably little to no difference. Give both.
"epilepsy", "step" 0 and 1: a trial in children whose seizures medicines had not stopped, 62% of before on the diet and 137% waiting for it; then what a review found, and a rare disorder in which the diet is the first choice. It is given by a medical team: never suggest trying it, or changing a medicine.
Keep to what happens and what was found. Give no advice on eating or on going without food, no level to aim for, and no way to reach one.
How blood sugar is held between meals, "blood_sugar_balance"; how glucose is made new, "gluconeogenesis"; what goes wrong in diabetes, "insulin_uptake"; fat in the liver, "fatty_liver".
Parts: in "made" "kt.pancreas", "kt.insulinLevel", "kt.fatCells", "kt.liver", "kt.muscle", "kt.brain", "kt.fattyAcids", "kt.ketones", "kt.carbons"; in "levels" "kt.ordinary", "kt.days", "kt.weeks", "kt.diet", "kt.ketoacidosis"; in "brain" "kt.bigBrain", "kt.nightShare", "kt.daysShare", "kt.weeksShare", "kt.dietShare"; in "acid" "kt.ketosis", "kt.ketoacidosis", "kt.brake", "kt.whoItHappensTo"; in "weight" "kt.ketogenic", "kt.mixed", "kt.aYearOn"; in "epilepsy" "kt.onDiet", "kt.waiting", "kt.reviewed", "kt.rareDisorder". It names what matters itself: put no label of your own on those.

GUT AND BRAIN
GutBrain draws how the gut and the brain send each other word, for anyone who has felt full, hungry or nervous in the stomach. The answer in one line: by nerves, most of all the vagus nerve, and by hormones in the blood, and most of it goes up. "shows" is "ways" (as it comes), "wall", "stretch", "hormone", "meals", "down", "serotonin" or "microbes".
  {"add": {"id": "gb", "use": "GutBrain", "props": {"asset": "gut_brain_axis", "shows": "stretch", "step": {"$": "s"}}}}
  {"animate": "s", "from": 2, "to": 3, "over": "line"}
"ways" adds one way at a time by "step" 0 to 3: the gut's own nerves, the vagus nerve, nerves to the spinal cord, the blood. All are there unless told.
"wall" is the gut's own nerves, "step" 0 to 3: two nets in its wall; the count; a piece of a person's intestine out of the body, still squeezing by itself; the same with its nerves numbed, where the traveling squeezes stop and the muscle's ripples go on. Say 168 million nerve cells, counted in 2022 from samples. Don't say 500 million: a review gave 200 to 600 million, and hardly anyone had counted. "Second brain" is a nickname: this net runs movements, and doesn't think. The brain has more say over the stomach than over the intestines.
"stretch" follows one signal by nerve, "step" 0 to 5: an empty stomach; food stretches it; the ending sends more signals; past the neck; the brainstem; on into the brain. "hormone" follows CCK by blood and by nerve, "step" 0 to 4: a cell in the lining; food reaches it; it lets CCK out; some into the blood and some to a nerve's ending; both go up. In people's blood CCK rises six times within 15 minutes of a meal. In mice some such cells also touch the nerve directly, and it answers in under a second; in people that hasn't been shown at work.
"meals" is hunger and fullness, "step" 0 to 2: ghrelin up before a meal; down after it, and CCK up; and what two hormones, ghrelin and GLP-1, did in people whose vagus nerve had been cut: nothing to how much they ate.
"down" is the way back, "step" 0 to 3: 73 of 100 fibers of the vagus nerve carry signals up and 13 down, counted in the necks of eight people; talk of food made the stomach let out more acid; chewing did too, and hardly once the nerve was cut; a stressful task made the large intestine squeeze more. The 80% often given isn't from this count.
"serotonin" is what people get wrong, "step" 0 to 3: about 95% of the body's is in the gut; hardly any leaves the blood for the brain; the brain makes its own from tryptophan; in animals the gut's sets off nerves near it. So don't say that the gut supplies the brain with serotonin.
"microbes" sorts what is known, "step" 0 found in mice, 1 found in people, 2 open. In people: 1,054 whose microbes differed with depression, which doesn't say which came first; and two small trials, of brain scans in 36 women and a stress hormone in 66 men, where reported moods didn't change. Say that it is open. Never say that a food, a probiotic or anything else lifts a mood or treats an illness, and give no advice on eating.
Where food goes, "digestion"; the nerve itself in the body, "vagus_nerves"; how acid is made, "stomach_acid"; how one nerve cell tells the next, "synapse".
Parts: in "ways", "stretch", "hormone", "meals", "down" and "serotonin" "gb.person", "gb.brain", "gb.gut", "gb.cord"; in "ways" "gb.ownNerves", "gb.vagus", "gb.spinal", "gb.vessel"; in "wall" "gb.gutWall", "gb.innerNet", "gb.outerNet", "gb.count", "gb.piece"; in "stretch" "gb.ending", "gb.pulses", "gb.signal"; in "hormone" "gb.sensor", "gb.grains", "gb.nerveEnding", "gb.capillary"; in "meals" "gb.hunger", "gb.fullness", "gb.cutNerve"; in "down" "gb.fibers", "gb.thought", "gb.chewed", "gb.hardTask"; in "serotonin" "gb.bodys", "gb.barrier", "gb.ownMade"; in "microbes" "gb.residents", "gb.animals", "gb.inPeople", "gb.open". It names what matters itself: put no label of your own on those.

KIDNEY STONE
KidneyStone draws how a kidney stone forms, moves and hurts, for someone who has had one or knows someone who has. The answer in one line: urine holds more calcium and oxalate than stays dissolved, crystals settle and grow on the kidney's inside, and a stone that comes loose hurts when it blocks the ureter, since urine backs up behind it. "shows" is "passes" (as it comes), "forms", "places", "sizes", "pain" or "water".
  {"add": {"id": "ks", "use": "KidneyStone", "props": {"asset": "kidney_stone", "step": {"$": "s"}}}}
  {"animate": "s", "from": 1, "to": 2, "over": "line"}
"passes" follows one stone, with a close-up of what is around it, by "step" 0 to 6: 0 growing on a papilla; 1 loose in the kidney; 2 stuck high in the ureter, where it is unless told; 3 moving on; 4 at the way into the bladder; 5 in the bladder; 6 out. The kidney and ureter widen behind the stone at 2 and 4, and the pressure and what is felt go with them.
Say what people miss: the pain goes with the blockage and the pressure, and a stone that lies in the kidney often causes none. Of 395 people whose stones were found by chance on scans, 81 had symptoms over a ten-year span. Don't say that it hurts because it is sharp: sources put it down to the pressure, and to the ureter cramping around the stone. "pain" sets a quiet stone beside one that blocks, "step" 0 and 1, and 2 gives what was measured, which is little: 15 people, and pieces of ureter in the laboratory.
"forms" is by "step" 0 to 5: 0 calcium and oxalate dissolved; 1 more of them than would stay so, which is common in people with no stones too; 2 a patch of calcium phosphate under the papilla's lining, Randall's plaque; 3 crystals settling on it; 4 grown, held to the papilla; 5 loose. Counts beside it keep every pair, in the ducts, the cup, the stone or carried off. Say that this is one way: other stones start on plugs in the ducts or free in the urine, known largely from animals and cells in dishes, and what starts plaque is debated. Most stones are mainly calcium oxalate; those of uric acid, struvite and cystine form in other ways and aren't drawn.
"places" is where stones catch, "step" 0 the three narrow places that are taught, 1 where 94 people's stones were: 32 high up, 1 where the ureter crosses the leg's vessels, 57 where it enters the bladder. Two places, then, and not three.
"sizes" is 392 people's stones by width, "step" 0 all of them, 1 which passed by themselves in 20 weeks: 98% up to 3.4 mm, 81% to 4.4, 65% to 5.4, 33% to 6.4 and 9% beyond.
"water" is by "step" 0 to 3: a day's salt in 1 liter of urine; the same in 2, half as crowded; a trial of 1996, where 12 of 99 people asked to drink much more had another stone, and 27 of 100 not asked to; and one of 2026, 1,658 people, where help with drinking more made no difference (19% and 20%), perhaps since they passed only a little more. Give both or neither.
Keep to what happens and what was found in others. Give no advice on food, drink, medicines, waiting or treatment, and no odds for anyone's own stone. Shock waves and a scope passed up the ureter are ways to treat one: name them at most. Someone with symptoms, above all fever, chills, vomiting or blood in the urine, should be told to see a clinician now, before any drawing.
For the kidney's parts, "kidney_inside"; both kidneys, ureters and bladder, "kidneys"; how urine is made, "nephron"; how it is concentrated, "loop_of_henle".
Parts: in "passes" "ks.kidney", "ks.ureter", "ks.bladder", "ks.stone", "ks.closeUp", "ks.pressure", "ks.felt"; in "forms" "ks.papilla", "ks.cup", "ks.dissolved", "ks.counts", and once there "ks.plaque", "ks.stone"; in "places" "ks.ureter", "ks.vessels", "ks.bladder", "ks.taught", "ks.found"; in "sizes" "ks.w2" to "ks.w7", "ks.shares"; in "pain" "ks.quiet", "ks.people", "ks.blocked", "ks.evidence"; in "water" "ks.less", "ks.more", "ks.first", "ks.second". It names what matters itself: put no label of your own on those.

LOOP OF HENLE
LoopOfHenle draws how the kidney makes urine more concentrated than blood. Say the puzzle first: urine can be about four times as concentrated as blood, and no cell pumps water. The answer in one line: the loop makes the tissue around it salty, deeper more so, and the collecting duct then goes back down through that tissue, where water leaves it by itself. "shows" is "whole" (as it comes), "rounds", "duct" or "vessels".
  {"add": {"id": "lh", "use": "LoopOfHenle", "props": {"asset": "loop_of_henle", "step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 1, "over": "line"}
"whole" goes by "step", 0 to 5: 0 the puzzle; 1 the thick limb pumps salt out, and no water follows; 2 the tissue, now saltier, draws water out of the descending limb; 3 the gradient, 300 to 1,200 mOsm/kg; 4 water leaves the collecting duct, where ADH has opened its wall; 5 the blood takes it away.
"rounds" is the part people miss: why two limbs side by side, running opposite ways, turn a small difference into a large one (the countercurrent multiplier). It goes by "rounds", 0 to 24, and has no "step". In a round the fluid moves on a place, and then salt is pumped out and water drawn out until every level is 200 from side to side again. After 1 all levels are alike, 367. After 2 the bottom is 429 and the top 344, after 5 it is 515 and 329, and by 24 it has settled at 631 and 312. Take the first two or three slowly, a line each, then run the rest in one line. Why it grows: what comes round the bend was already concentrated on the way down, so at the bottom the pump starts each time from more.
  {"add": {"id": "up", "use": "LoopOfHenle", "props": {"asset": "loop_of_henle", "shows": "rounds", "rounds": {"$": "n"}}}}
The 200 is an example and the rest is worked out from it, water and salt all accounted for: none is made or lost, and what the tissue gains the blood takes off. Say that rounds are a way to see it, not how a kidney starts up. Say also that fluid leaves the loop weaker than blood, 112 here: the loop by itself makes no concentrated urine.
"duct" is where that is decided, by "step" 0 to 3: the same tissue twice, with ADH (vasopressin) and without. With it the wall's water channels open, and of 24 dots of water 8 are left past the cortex, 4 past the outer medulla and 2 at the tip, 1,200. Without it 24 stay, and the urine is weak, 100. Real urine can be anywhere from about 50 to 1,200. ADH is here only as what opens the wall.
"vessels" is why blood doesn't wash the salt away, by "step" 0 to 2: down and back up, as the vasa recta go, it gives back most of what it picked up and carries off 172; straight through it would carry off 726. Those are a model's numbers, not a measurement.
What is known, and from whom: 1,200 is about the most for people, and a rat reaches about 3,000. The gradient has been seen in living people by sodium MRI. What each limb's wall lets through was measured in tubes from rabbits, and ADH's channels in rats. How the inner medulla gets so concentrated is unsolved, since the thin limb there has no pump: say so, and don't tell the rounds as if they went on down there. Some researchers doubt that they are the whole story even in the outer medulla. Urea, let out near the duct's end, is part of it: it is one arrow in "whole", and isn't counted. Most human loops are short and turn back before the inner medulla.
Keep to how the body does this. Give no verdict on anyone's kidneys or urine, and no advice on what to drink or on salt.
For a day's water through the whole tube, and what each part takes back, "nephron"; for where the medulla is, "kidney_inside"; for the filter, "renal_corpuscle"; for water through a membrane, "cell_membrane". A fish's gill has two flows running opposite ways too, but trades and doesn't multiply: "gill".
Parts: in "whole" and "rounds" "lh.tissue", "lh.descendingLimb", "lh.thickLimb", and once there "lh.salt", "lh.water"; in "whole" "lh.thinLimb", "lh.distalTubule", "lh.collectingDuct", "lh.vessel", and from step 4 "lh.ductWater", "lh.urea"; in "rounds" "lh.bend", "lh.chart"; in "duct" "lh.withADH", "lh.withoutADH"; in "vessels" "lh.hairpin", "lh.straight". It names what matters itself: put no label of your own on those.

APOPTOSIS
ApoptosisPathways draws how a cell takes itself apart (apoptosis, or programmed cell death). Say the idea first: a cell can do this in an orderly way, the signal can come from outside or from inside, and both lead to the same enzymes, which cut the cell up from within. "shows" is "ways" (as it comes), "link", "balance", "cell" or "body". Give "step" a clock and take it a line at a time.
  {"add": {"id": "ap", "use": "ApoptosisPathways", "props": {"asset": "apoptosis_pathways", "step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 1, "over": "line"}
"ways" goes from 0 to 5: 0 at rest; 1 the signals, a ligand on another cell meeting death receptors, and damage to this one's DNA; 2 caspase-8 switched on, and a mitochondrion open; 3 the wheel (the apoptosome) with caspase-9 on it; 4 where the ways meet, at caspase-3 and -7; 5 those cutting. "way" is "both" (as it comes), "outside" (the extrinsic pathway) or "inside" (the intrinsic). By itself, "outside" leaves the mitochondrion closed, to show the way alone; in life it opens too, and "link" says why. To say how they differ, play one, then the other, then both: the start differs, and the end is the same. What has opened, and each cytochrome c, stays where it went.
"link" is what many people miss, by "step" 0 to 3: two kinds of cell given the same outside signal. In a lymphocyte much caspase-8 is switched on, and it is enough (type I). In a liver cell little is, and XIAP holds caspase-3 and -7 back, so caspase-8 cuts BID, BID opens the mitochondrion, and SMAC takes XIAP off (type II). It is from mice and from cells grown in a lab: say so. Most cells of cancers behave as the second kind. Don't say that every cell uses the link, or that the first kind's mitochondria stay closed. They open too, and aren't needed.
"balance" goes by one number, "openers", 0 to 12, against 6 that hold the membrane closed. Up to 6 each is held. From 9 a pore is open, and by 10 all the cytochrome c is out. The scale, the pores, the count and the words all follow it. "step" isn't used here.
  {"add": {"id": "bal", "use": "ApoptosisPathways", "props": {"asset": "apoptosis_pathways", "shows": "balance", "openers": {"$": "n"}}}}
BCL-2 is one that holds; BAX and BAK are ones that open. The numbers are examples, and just how these proteins act on each other is debated.
"cell" is what the cell does, by "step" 0 to 4, beside one that bursts (necrosis): 1 shrinks, against swells; 2 buds, against tears; 3 in wrapped pieces, against spilled; 4 eaten, against inflamed. The wrapping is why it is usually quiet. Usually, not always: pieces not eaten can burst later, and some dying cells do alarm the immune system. There are other orderly ways for a cell to die that aren't drawn (necroptosis and pyroptosis are two, and in both the cell bursts), so don't say that apoptosis is the only one or that necrosis is never regulated.
"body" is where the body uses it, by "step" 0 to 2: the webs between a hand's fingers before birth, and a neutrophil when its work is done. Dying cells have been seen between the fingers of human embryos; how they are set off is known mostly from mice and chicks. Genes that cells need in order to die were found in a small worm, C. elegans, and one of them is for a caspase.
"Either too little or too much" of it is a factor in many human conditions, in the words of a 2007 review by Elmore, among them autoimmune disorders and many types of cancer. Keep it at that. Give no verdict on anyone's own condition, no advice on medicines, and don't say that a treatment works by it.
Not drawn: the adapter FADD, the messengers from damaged DNA (p53 and what it calls on), other death receptors, and what is cut one by one.
For a killer T cell killing with its granules "killer_t_cell"; for what cytochrome c does in a living cell "cellular_respiration"; for the checks before a cell divides "cell_cycle". The clotting of blood has an extrinsic and an intrinsic pathway too, and they are nothing to do with these: for a clot "blood_clot".
Parts: in "ways" "ap.sender", "ap.receptors", "ap.nucleus", "ap.proteins", "ap.firstSwitch", "ap.secondSwitch"; in "ways" and "link" "ap.caspase8", "ap.mitochondrion", "ap.wheel", "ap.caspase9", "ap.cutters"; there and in "balance" "ap.openers", "ap.cytochromeC"; in "link" "ap.direct", "ap.linked", "ap.bid", "ap.held", "ap.smac"; in "balance" "ap.membrane", "ap.holders", "ap.scale"; in "cell" "ap.apoptosis", "ap.necrosis", "ap.spill", "ap.eaters", "ap.whiteCells"; in "body" "ap.hand", "ap.webCells", "ap.vessel", "ap.whiteCell", "ap.eater". It names what matters itself: put no label of your own on those.

GEL ELECTROPHORESIS
GelElectrophoresis draws how a gel sorts DNA by length and how to read one, from age 12 to a first college course, in five views by "shows", each by "step", the first unless given.
  {"add": {"id": "ge", "use": "GelElectrophoresis", "props": {"asset": "gel_electrophoresis", "step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 1, "over": "line"}
"run", the mesh close up beside the whole lane: 0 the pieces in the well and why they are pulled, 1 the power on, 2 three bands, and how far each length went. "read": 0 a ladder with its pieces beside it to length, 1 a band of unknown size, 2 the curve through the ladder, 3 the same by the logarithm, nearly straight, and the size read off, 4 what brightness says. "uses": 0 PCR products checked, 1 a plasmid and where an enzyme cuts it, 2 its five pieces on the gel, 3 proteins. "profile": 0 a family's bands, as in 1985, 1 repeats read by a machine as peaks, 2 a sample beside two people, 3 what a match does and doesn't mean. "wrong", a good gel beside a bad one: 0 the good one, 1 too much voltage, 2 run too long, 3 a smear, 4 no band.
Give "run" 0 to 1 and 1 to 2 a slow line each: the pieces move all the way, and the bands form from them. For a class, "run" then "read"; "wrong" is for someone with a gel of their own to understand.
It writes its own titles, names and numbers, so give it the frame and don't label it again.
Say what is missed. Shorter goes farther, so the biggest are at the top. DNA of every length has the same pull for its weight; the mesh is what sorts it. Brightness is how much DNA, not how long. Distance goes with the logarithm of size, but only over a range: here it bends above about 2,000 base pairs. A band says a size, not a sequence.
On a profile, take care. Courts now use the number of repeats at about 20 places, read by machine, not bands judged by eye. A match is put as how unlikely it would be if the DNA came from someone else, unrelated. That isn't the chance that a person is guilty, and a match doesn't say how or when the DNA got there. Never weigh a real person's case or result.
It is the idea, and no lab protocol: give no recipes, amounts, times or voltages. "Run" is a model with few holes, so its bands are wide; "read" stands on distances measured on one real gel.
For how DNA is copied "pcr"; for proteins and the blot "western_blot"; for the helix "dna".
Parts: "ge.gel"; "run" "ge.lane", "ge.ends", "ge.shortPieces", "ge.longPieces", "ge.shortBand", "ge.middleBand", "ge.longBand"; "read" "ge.ladder", "ge.unknown", "ge.curve", "ge.reading"; "uses" "ge.plasmid"; "profile" "ge.mother", "ge.child", "ge.father"; "wrong" "ge.good", "ge.bad".

WESTERN BLOT
WesternBlot draws how a Western blot (an immunoblot) works. Say the idea first: it finds one protein among the thousands in a sample, and says roughly how big it is and how much of it there is next to another sample. "shows" is "steps" (as it comes), "lanes" or "limits", each by "step". Give "step" a clock and take it a line at a time.
  {"add": {"id": "wb", "use": "WesternBlot", "props": {"asset": "western_blot", "step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 1, "over": "line"}
"steps" follows one sample from 0 to 7: 0 folded proteins in a tube; 1 opened out and coated by a detergent (SDS), so that all carry minus charge, in proportion to their size; 2 run through the gel, the small ones farther; 3 moved straight across to a membrane, each to the same height; 4 the bare membrane blocked with another protein, so that no antibody sticks to it; 5 the first (primary) antibody, on the one protein; 6 the second (secondary), on the first, with an enzyme; 7 the enzyme's light, one band, read against the ladder. The same five proteins are there all the way, at the same heights, and the one looked for is green.
How far a protein runs is one rule, for the sample and the ladder: even ratios of size are even distances, so 100 to 50 kDa is as far as 50 to 25. The protein drawn is 28 kDa. The sizes are examples.
"lanes" is what a blot is mostly for: comparing. Four samples, A to D, by "step": 0 the bands alone, 1 the loading control shown too, 2 each band divided by its control. "load" is "equal" (as it comes) or "unequal", with the same four samples. Loaded unequally, B, C and D look alike and are not: C got half as much sample and D twice as much. The control (here actin) is a protein expected to be the same in every sample, so an uneven one says the loading was uneven. It rules out the loading as the reason for a difference. It doesn't rule out that the control itself differs, which it does in some tissues and diseases, or that the bands were too strong to compare; for both, many labs now measure all the protein in the lane.
"limits" is what a band can't tell: 0 two blots of the same cells, by two antibodies, that look the same; 1 the check, cells made without the protein, where one blot's band is gone and the other's stays; 2 what each antibody held. A band shows that the antibody held something of about that size, not that it was the right protein. How much is relative, not a count, and a size is about right: some proteins run as if they were bigger or smaller.
Beside its relatives, a line each. A Southern blot finds DNA and a Northern blot RNA, each with a piece of DNA that pairs with it and not with an antibody. An ELISA uses antibodies too, and is the more usual way to measure how much, but it doesn't sort by size, so it can't show what size the thing held was. The Southern blot is named for Edwin Southern, who made it. "Western blotting" is in the title of Burnette's paper of 1981; don't say more about why it is called that.
It is the idea, and no lab protocol: give no recipes, amounts, times or voltages. It is sometimes used to help diagnose a disease. Don't read a person's own result; that is for their care team.
Not drawn: the washes between the steps, the short second gel at the top that lines the sample up, and other ways of seeing the band, by a dye that glows or an enzyme that leaves a color.
For DNA copied before it is run on a gel "pcr"; for what an antibody is "antibody".
Parts: in "steps" "wb.tube", "wb.slab" (the gel) and "wb.sheet" (the membrane), "wb.target", "wb.others", "wb.cover", "wb.first", "wb.second", "wb.glow", "wb.reading"; in "steps" and "lanes" "wb.face", "wb.sizes", "wb.result"; in "lanes" "wb.control", "wb.chart"; in "limits" "wb.right", "wb.wrong", "wb.rightHeld", "wb.wrongHeld". It names what matters itself: put no label of your own on those.

COMPLEMENT
Complement draws how the complement system works. Say the idea first: these are proteins already in the blood, inactive until something sets them off, and then they mark a microbe, call in white blood cells and can make holes in it. "shows" is "ways" (as it comes), "growth", "results" or "own", each by "step" from 0 to 3, a line for each.
  {"add": {"id": "co", "use": "Complement", "props": {"asset": "complement", "step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 1, "over": "line"}
"ways" is three ways in and one middle: 0 what starts each, antibodies on the surface (classical), sugars on it (lectin), and C3 in the blood that is always turning active a little by itself (alternative); 1 the enzyme each builds on the surface; 2 a C3 held; 3 the C3 cut in two. "way" lights one: "classical", "lectin" or "alternative". The purple bunches are what finds the surface: C1 on the antibodies, and mannose-binding lectin, or one like it, on the sugars. If they remember one thing, make it the middle: all three ways lead to an enzyme that cuts C3.
"growth" is why it is so fast, seen on the microbe's surface face on, by rounds: 1 enzyme, 3, 9, 27. In this example every enzyme cuts two C3 a round, and every C3b that lands makes another enzyme. Say that the counts are an example. In the body one enzyme cuts many, most C3b miss the surface, and an enzyme comes apart within minutes.
"results" is what comes of it, with the same pieces: 0 all whole; 1 eight C3 cut, the C3b on the microbe and the C3a let go; 2 the enzyme, with a C3b beside it, cuts C5 too; 3 the three results. "result" lights one: "coating" (opsonization), "calling" or "pore". Coating does most of the work. The pore (the membrane attack complex) is C5b, C6, C7, C8 and a ring of up to 18 C9, of which the side seen is drawn. Say what it works on as the sources do: some bacteria with a thin wall and an outer membrane (Gram-negative), the ones that cause meningococcal disease above all; those with a thick wall (Gram-positive) keep it out.
"own" is why it doesn't attack our own cells, which many people miss: 0 a C3b lands on a microbe and on our cell alike; 1 each becomes an enzyme; 2 the microbe's goes on cutting, and on our cell CD55 takes the enzyme apart; 3 factor I, with CD46's help, cuts the C3b on our cell so that it can't start again. CD59 stops the pore from being finished.
Names. Each protein cut in two leaves a small part, a, and a large part, b: C3a and C3b, C5a and C5b. C2 was named the other way round, so many books call the enzyme of the classical and lectin ways C4b2a. In 2019 a group of researchers proposed naming it like the rest, C4b2b, which is what is drawn; both names are still in use, C4b2a the more often. It is the same enzyme: if a course or a book says C4b2a, set "called": "C4b2a", and say why the two differ. Either way the other name is under it in small print. "C3 convertase" is the name for the enzyme in either form, C4b2b or C3bBb.
When it is missing or too active, briefly, and as the sources say it: MedlinePlus says that, rarely, people inherit a lack of one of these proteins, and are prone to certain infections or autoimmune disorders. Sarma and Ward (2011) link a lack of the later proteins with infections by Neisseria, and a lack of CD55 and CD59 on blood cells with red blood cells being broken open. Say no more than that about anyone: don't read a person's own result or symptoms, and don't advise on medicines; that is for their care team.
Not drawn, and say so if asked: factor H and properdin, which slow and steady the alternative way's enzyme; C1's own parts; that factor B is whole in the blood and is cut only once it is on C3b; that C3b is trimmed (iC3b) before most white blood cells hold it well; and how it clears away our own dying cells. Keep to how the body does this: don't go into how microbes get around it.
For the antibodies themselves "antibody" and "immune_response"; for cells that kill infected cells "killer_t_cell"; for a response gone wrong through the whole body "sepsis".
Parts: "co.microbe", "co.cutters" (the enzymes' cutting parts), "co.c4b", "co.c3b" and "co.c3a" (the large and small parts of every C3, cut or whole); in "ways" "co.classicalWay", "co.lectinWay", "co.alternativeWay"; in "results" "co.c5b", "co.c5a", "co.pore", "co.eater", "co.vessel", "co.called"; in "own" "co.ownCell", "co.cd55", "co.cd46", "co.cd59", "co.factorI". It names what matters itself: put no label of your own on those.

GASTRULATION
Gastrulation draws how a flat embryo gets its three layers. Say the idea first: a sheet of cells becomes a body with layers because cells move inward, and which layer a cell ends up in goes a long way toward what it can become. "shows" is "disc" (as it comes) or "body".
  {"add": {"id": "ga", "use": "Gastrulation", "props": {"asset": "gastrulation", "step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 1, "over": "line"}
"disc" is the human embryo from above, as if you could see through it, and the same cells cut across along the dashed line, by "step", a line for each: 0 two flat layers; 1 a groove, the primitive streak, grown forward from the tail end; 2 cells of the top layer moving to the streak and in, the first of them making the endoderm; 3 later ones spreading out in between, the mesoderm; 4 those that stayed on top, the ectoderm, and three layers. Three numbered cells can be followed from start to finish, in both views: 1 goes in first, 2 later, 3 stays.
"body" is what each layer goes on to make, on a later body cut across, by "layer": 0 all three, 1 the ectoderm lit, 2 the mesoderm, 3 the endoderm. Two things surprise people: the brain and the skin's outer layer come from the same layer, and the gut's lining comes from a different layer than its muscle. The lists are short and have exceptions: the gut's own nerves come from the ectoderm.
What is known, and from what: in people it happens in the third week after fertilization, about the fifth week of a pregnancy as clinics count, from the first day of the last period. The flat disc, the streak and the layers have been seen in human embryos, few of them and most in old collections. How the cells move, and in what order, comes mostly from following labeled cells in chick and mouse embryos. In those animals some cells of the first lower layer stay among the new endoderm; here it is all moved aside. In pigs, whose disc is like ours, the endoderm's first cells don't come loose as the mesoderm's do. A cell's layer isn't quite fixed at the start: in mice, one cell's descendants can be in more than one layer.
Not drawn, and say so if asked: cells dividing, which they do all the while; the signals that tell cells where to go; the node at the streak's front and the rod (notochord) it lays down; the streak shrinking back afterward; how the flat disc folds into a body; and other animals. In frogs and fish, sheets of cells turn in together at an opening, where in birds and mammals they go in one by one; a mouse's embryo is a cup and not a disc.
Use plain, neutral words. If someone asks about their own pregnancy, that is for their care team: this picture can't tell them anything about it. Take no position on questions of ethics or law about embryos; if asked, say that people and countries differ, and go back to what the picture shows.
For how an embryo then tells its left from its right, "left_right_asymmetry". For the days before this, "ivf" draws an embryo to day 5; for the weeks after, "baby_in_womb" begins at week 8.
Parts: in "disc" "ga.fromAbove", "ga.cut", "ga.cutLine", "ga.streak" (from 0.4), "ga.topLayer", "ga.lowerLayer", "ga.firstIn", "ga.laterIn", "ga.staysOn", and "ga.ectoderm", "ga.mesoderm", "ga.endoderm", the cells that make each, wherever they are by then; in "body" the three layers again, and "ga.skin", "ga.cord", "ga.muscle", "ga.backbone", "ga.kidneys", "ga.gutMuscle", "ga.gutLining". It names what matters itself: put no label of your own on those.

LEFT AND RIGHT
LeftRight draws why the heart is on the left: how a body that looks the same on both sides gets organs that don't. Say the idea first: an early embryo has a front and a back and a head and a tail, and works out its left from those, with cilia that lean and turn. "shows" is "body" (as it comes), "pit", "cilium", "tube", "chance" or "others". Every view is from the front, so the body's own left is on the right of the picture: say "their left".
  {"add": {"id": "lr", "use": "LeftRight", "props": {"asset": "left_right_asymmetry", "shows": "pit", "step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 1, "over": "line"}
"body", "step" 0 the outside; 1 heart and lungs; 2 liver, stomach and spleen; 3 the large and small intestine. The heart isn't far on the left: it is near the middle and leans there, with about two thirds of it left of the midline in the model it is traced from.
"pit", "step" 0 the node, a pit on the belly side of a mouse embryo at about day 8; 1 its cilia turn and the fluid flows left; 2 still cilia at the left edge notice, and calcium rises there; 3 the signal Nodal stays on along the left, held there by Lefty, and Pitx2 with it. All this was seen in mice. In people it is inferred, chiefly from those whose cilia don't turn. It must come before the heart's tube bends, about four weeks after fertilization, which clinics count as week six of a pregnancy. How the flow is noticed is debated, by its push on the still cilia or by something it carries, or both: say so.
"cilium" is the step people find surprising, so give it a line for each "step": 0 upright, it would push as much back as forth; 1 it leans toward the tail, by about 27° in mice, so that one stroke is high and the other low; 2 the surface holds back the fluid near it, so the low stroke carries less, and the difference is a flow to the left. "turns" adds turns to the two that each step brings: tween it from 0 to 3, say, to keep the cilia turning while you talk, here and in "pit" and "others". The bars are worked out from a simple rule, not measured.
"tube", "step" 0 a straight tube at about day 26 after fertilization; 1 bending to their right at about day 28; 2 a loop at about day 30; 3 a grown heart, its point to the left. The tube bends to the right, and still the heart ends up leaning left: the bend sets which chamber lies on which side. How its point then comes to lie left isn't drawn.
"chance", "step" 0 the usual order, all mirrored (situs inversus, about 1 person in 10,000) and one mixed order (heterotaxy) of many; 1 people with primary ciliary dyskinesia, whose cilia don't beat as they should: 46, 48 and 6 of 100, of 337. That is why the two go together, and the pair with long-lasting sinus and lung trouble is called Kartagener syndrome; 2 mice with no flow, of one kind: 70, 15 and 15, so the flow may only tip a choice made in another way; 3 heart defects from birth: 0.6%, 3 to 9%, almost 80%. Many people with everything mirrored are well. Primary ciliary dyskinesia is rare, about 1 in 7,600 by one estimate from genes. Speak of people, not cases, and give no advice: what someone's own scan or diagnosis means is for their care team.
"others", "step" 0 a mouse's node, with rabbits, frogs, zebrafish and medaka like it; 1 a chick's, where cells and not fluid move to the left; 2 what they share, Nodal on the left, drawn in both in the green it has in "pit". Pigs seem to have no room for a flow and some reptiles no turning cilia there. What sets the side in them isn't known.
Not drawn, and say so if asked: how the gut turns as it grows, and anything of the brain's two halves or of which hand someone writes with.
For the weeks before, "gastrulation"; for the heart at work "beating_heart"; for cilia that clear the airways "airway_wall".
Parts: in "body" "lr.person", "lr.heart", "lr.lungs", "lr.liver", "lr.stomach", "lr.spleen", "lr.largeGut", "lr.smallGut"; in "pit" "lr.embryo", "lr.place", "lr.pit", "lr.turning", "lr.edgeCells", "lr.flow", "lr.signal"; in "cilium" "lr.cilium", "lr.cellFace", "lr.strokeLeft", "lr.strokeBack", "lr.leaning", "lr.carried", "lr.held"; in "tube" "lr.tube", "lr.grownHeart"; in "chance" "lr.usual", "lr.mirrored", "lr.mixed", "lr.pcd", "lr.mice", "lr.fares"; in "others" "lr.byFlow", "lr.byCells". It names what matters itself: put no label of your own on those.

VENTILATION AND PERFUSION
VentilationPerfusion draws why blood can leave the lungs short of oxygen when air and blood don't go to the same places. Say the idea first: blood picks up oxygen only where air and blood meet, so every part of the lung needs both, air (ventilation, V) and blood (perfusion, Q). Mismatch is when some parts get air without enough blood, or blood without enough air. "shows" is "range" (as it comes), "mix", "oxygen" or "upright".
  {"add": {"id": "vq", "use": "VentilationPerfusion", "props": {"asset": "ventilation_perfusion", "spread": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 1, "over": "line"}
"range" is five parts side by side, all matched at "spread" 0, and at 1 spread from blood that meets no air (a shunt) to air that meets no blood (alveolar dead space). Most mismatch lies between the two ends. The bar under each is how full of oxygen its blood leaves.
"mix" is the point most often missed: two parts whose blood joins. "air" is the poorly aired part's share of its usual air, 0 to 1, and what it doesn't get goes to the other. The other can't make up for it, because its blood is nearly full already: the points stand on the same curve as "oxygen_dissociation_curve". "narrows" from 0 to 1 is the lung's own answer: small arteries narrow where oxygen is low, which sends blood to better-aired parts. Hedge how much: a 2013 review says there is far from a universal agreement about the process in humans. The amount drawn is from one study of 12 people; another, of 6, found no change.
"oxygen" is more oxygen in what is breathed, the percent, 21 (air) to 60. It helps a part that still gets a little air much more than a shunt. A shunt isn't quite untouched in the whole body: blood from other parts carries a little more dissolved oxygen.
"upright" is the lung of someone standing or sitting: air and blood are both greater toward the bottom, blood more so, so the ratio is higher at the top. This is normal, and so is some spread everywhere, wider with age. In a small study of men aged 65 to 75, quiet breaths didn't go mostly to the bottom.
The numbers are worked out for an example, and the picture says so. Blood low in oxygen is drawn blue; it is a dark red.
Causes, if asked, as a 2017 review (Sarkar and others) gives them: mismatch in asthma, COPD, bronchiectasis, cystic fibrosis and interstitial lung diseases; shunt in pneumonia, fluid in the lungs, ARDS and a collapsed part; high V/Q in a pulmonary embolism, a clot in a lung's artery. Many illnesses do more than one of these, so don't work back from a picture to a cause.
Give no verdict on anyone's own oxygen reading, and no advice on using oxygen: that is for their care team. If someone is short of breath, the NHS says to call 999 or go to A&E immediately (elsewhere, the emergency number) for severe difficulty breathing, gasping, choking or not being able to get words out, or if lips or skin are turning very pale, blue or grey, which on brown or black skin may be easier to see on the palms of the hands; and for difficulty breathing that comes on suddenly.
Not drawn, and say so if asked: carbon dioxide; a shunt through the heart; the windpipe's own dead space, air that never reaches the air sacs; the V/Q scan, two scans that MedlinePlus says measure breathing and circulation in all areas of the lungs. For oxygen crossing the wall, "gas_exchange"; for how breathing works, "air_in_and_out"; for narrowed airways, "airway_wall"; for the curve and what shifts it, "oxygen_dissociation_curve".
Parts: in "range" "vq.shunt", "vq.littleAir", "vq.matched", "vq.littleBlood", "vq.deadSpace"; in "mix" "vq.wellAired", "vq.poorlyAired", "vq.joined", "vq.chart", "vq.wellAiredPoint", and with "air" under 1 "vq.poorlyAiredPoint", "vq.togetherPoint"; in "oxygen" "vq.partlyAired", "vq.notAired"; in "upright" "vq.uprightLungs", "vq.airBars", "vq.bloodBars", "vq.vqBars". It names what matters itself: put no label of your own on those.

PNEUMONIA
Pneumonia draws what pneumonia is, for someone who has it, has had it, or cares for a person who does. Say the idea first: it is an infection in which some of the lungs' air sacs fill with fluid and cells, so less oxygen gets into the blood. "shows" is "filled" (as it comes), "days", "places", "causes", "ages" or "helps"; "step" goes through each, at rest on whole numbers, and is the last unless given.
  {"add": {"id": "pn", "use": "Pneumonia", "props": {"asset": "pneumonia", "step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 1, "over": "line"}
"filled", 0 to 3: two open air sacs, each giving its blood oxygen; one filled, so that its blood goes on as it came; the blood of all of them together, by how much passed filled ones in 23 people; why it is hard to breathe. How full the blood ends is worked out, and the picture says so.
"days", 0 to 4, one air sac: a few germs arrive; fluid seeps in; white cells crowd in and it is full; macrophages clear up; it is open again. The red days and then the gray ones were seen in monkeys, so say that. In people, 41 of 81 had a clear X-ray after two weeks, and most feel better sooner.
"places", 0 to 3: one lobe; patches in both lungs; a chest X-ray, which is a drawing; what X-rays showed in 100 adults. An X-ray hardly tells which germ it is.
"causes", 0 to 3: adults in US hospitals from 2010 to 2012, where no germ was found in 62 of 100; children, where a virus was found in most; the germs found most; what such counts can't say. Give the country and the years with them, and say that it was before COVID-19.
"ages", 0 to 2: hospital stays by age, in US cities; deaths by age in the world in 2021, bronchiolitis counted with pneumonia; why. Never turn these into someone's own chances.
"helps", 0 to 4: before; what the body does itself; antibiotics, which act on bacteria and not on viruses; oxygen, which helps sacs that still have some air; vaccines, with one trial in people 65 and older, where its own types caused fewer cases and those from any cause hardly differed. Name no medicine to take or stop and give no dose.
Say of no one that they have it, or how it will go. For a cough with shortness of breath or chest pain the NHS says to ask for an urgent GP appointment or call 111 (elsewhere, a doctor the same day). It says to call 999 for struggling to breathe, blue or blotchy lips or skin, coughing up blood, sudden confusion, or a baby who can't be woken.
Scale: germs and cells are drawn far too large. Not drawn: pneumonia caught in a hospital, or from food or vomit breathed in; fluid around the lung, only counted; air around it, which is "collapsed_lung"; COVID-19, which has "sars_cov_2". For a healthy air sac's wall, "gas_exchange"; how an antibiotic works, "antibiotic"; the lobes themselves, "lungs"; when an infection harms the whole body, "sepsis".
Parts: in "filled" "pn.openSac", "pn.filledSac", "pn.mixed" (from 2), "pn.harder" (3); in "days" "pn.sacOverDays", "pn.monkeys" (from 1), "pn.cleared" (4); in "places" "pn.oneLobe", "pn.patches" (from 1), "pn.film" (from 2); in "causes" "pn.adults", "pn.children" (from 1); in "ages" "pn.stays", "pn.deaths" (from 1); in "helps" "pn.ownWork", "pn.antibiotics", "pn.richerAir", "pn.prevented". It names what matters itself: put no label of your own on those.

COLLAPSED LUNG
CollapsedLung draws what a collapsed lung (pneumothorax) is, for someone who has one, has had one, or cares for a person who does. If someone has severe chest pain or trouble breathing now, say first to call the emergency number at once. The idea: a lung is stretchy and would shrink, the chest wall would spring out, and the thin space between holds them together. Air let into that space lets the lung shrink. "shows" is "leak" (as it comes), "causes", "tension", "film", "care" or "other"; "step" goes through each, at rest on whole numbers, and is the last unless given.
  {"add": {"id": "cl", "use": "CollapsedLung", "props": {"asset": "collapsed_lung", "step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 6, "over": "line"}
"leak" is a clock, 0 to 6, a count being one breath, so animate it evenly: two breaths with both lungs whole; at 2 a hole opens in the right one, which is on the left as it faces you; by 4.6 it has shrunk, and the chest goes on moving with that lung hardly following. The close-up and the sizes go with it.
"causes", 0 to 2: a blister on the lung that breaks, an injury, a medical procedure. The counts are 61 of 100 people admitted in England who had a lung disease, and 15 of 100 US adults after a needle in the lung in 2006: different people, never to be compared.
"tension", 0 to 3: an ordinary leak, which stops; a flap that lets air in and not out; the pressure climbing; and the heart and big veins pressed, so that less blood comes back. Say why it is an emergency, and that those who treat it act at once. Give no way to let the air out.
"film", 0 to 2: a whole chest on an X-ray, a collapsed lung with its thin edge and no lung lines past it, and how much room a narrow gap is. It is drawn: read no one's real X-ray from it.
"care", 0 to 2, and name the group with each number: a small one watched, clearing about 2.2 parts of 100 a day in 57 people (Kelly 2006); the air drawn out, compared with watching, open again within 8 weeks in 98 and 94 of 100 (Brown 2020, people from 14 to 50 with a first one and no known cause); and coming back, 29 of 100 within a year in adults with no lung disease (Walker 2018), and 26 of 100 within 5 years among everyone admitted in England (Hallifax 2018). Those two can't be compared, and neither is anyone's own chance.
"other", 0 to 1: atelectasis beside it, part of a lung with no air in it and none around it, which people also call a collapsed lung. If it isn't clear which one someone was told of, ask.
Say of no one that they have it, and don't tell anyone to wait and see. The National Heart, Lung, and Blood Institute says to call 911 for severe chest pain or trouble breathing, which can be tension. The Cleveland Clinic says to go to the nearest emergency department for trouble breathing, chest pain, or blue skin, lips or nails. MedlinePlus says to contact your provider for its other signs, a sharp pain in the chest or shoulder that a deep breath or a cough makes worse, above all after one before. Flying and diving after one are for whoever looks after them.
Scale: the thin space, the hole and the blister are drawn far too large, and how far the lung shrinks is an example. Not drawn: blood or fluid in the space, and operations. For the healthy lungs, "lungs" and "lungs_inside"; for a breath, "air_in_and_out"; for pneumonia, "pneumonia".
Parts: in "leak" and "tension" "cl.chestWall", "cl.rightLung", "cl.leftLung", "cl.space", "cl.airAround", "cl.hole" (in "leak" from 2), "cl.heart", "cl.bigVeins", "cl.windpipe"; in "leak" "cl.closeUp", "cl.sizes"; in "causes" "cl.blister", "cl.wound", "cl.procedure"; in "tension" "cl.meters", from 1 "cl.flaps"; in "film" "cl.usualFilm", from 1 "cl.collapsedFilm", "cl.signs", at 2 "cl.widths"; in "care" "cl.watching" (0), "cl.trial" (1), "cl.again" (2); in "other" "cl.airOutside", at 1 "cl.atelectasis", "cl.airless", "cl.plug". It names what matters itself: put no label of your own on those.

SLEEP APNEA
SleepApnea draws obstructive sleep apnea, for someone who has it, may have it, or sleeps beside a person who does. Say the idea first: in sleep the throat goes slack and closes, breathing stops until it opens again, and this comes back over and over. "shows" is "night" (as it comes), "hour", "cpap" or "who"; "step" goes through each, at rest on whole numbers, and is the last unless given, but for "night", which starts at 0.
  {"add": {"id": "sa", "use": "SleepApnea", "props": {"asset": "sleep_apnea", "step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 1, "over": "line"}
"night", 0 to 8, someone on their back, their throat up close, and a line each for breath and oxygen, all on one clock: awake and open; narrowed, and snoring; closed, and no breath; the oxygen falling; the brain rousing, the throat open and a gasp; then narrowed, closed, falling and open again. At 8 it says how central sleep apnea differs: the throat is open, but the brain doesn't send the signal to breathe. Go through it in order, a line to a step. How long it stays closed and how far the oxygen falls are an example, so say so and never give them as someone's own. Say that the brain "often" rouses: a throat can open without it.
"hour", 0 to 3: fewer than 5 in an hour of sleep; mild, 5 to 14; moderate, 15 to 29; severe, 30 or more. These are for adults; in children fewer count. They count times of shallow breathing as well as stops, and are measured in a sleep study: a snore, or how tired someone is, doesn't tell which it is.
"cpap", 0 to 2: asleep without it; a mask, a hose and a pump whose air pressure holds the throat open; breath and oxygen steady while it is on. Say only that it works while it is on, and give no pressure to set.
"who", 0 to 2, moderate or severe: US adults for 2007 to 2010, worked out from people in Wisconsin; Lausanne, Switzerland, 2009 to 2013, older people and newer rules, so don't set one country against the other; and how many hadn't been told they had it, in Wisconsin, published in 1997. Name the study with its numbers, and never turn them into someone's own chances.
Say of no one that they have it. The NHS says to see a GP if your breathing stops and starts while you sleep, if you make gasping, snorting or choking noises while you sleep, or if you always feel very tired during the day. Often it is someone sleeping beside them who notices. It adds that someone whose sleep apnea makes them very sleepy must not drive until it is under control. Someone who has collapsed and can't be woken is another thing, and an emergency: say to call the emergency number, and use "cardiac_arrest".
Scale: the way through the throat is drawn a little wide, and its sides, which close in too, can't be seen in a cut from the side. Not drawn: other treatments, sleep apnea in children, and what it does to the heart over years. For the throat as it is, "throat_inside"; for a night's sleep, "sleep_stages"; for the lungs, "gas_exchange".
Parts: in "night" "sa.sleeper", "sa.brain", "sa.closeUp", "sa.tongue", "sa.softPalate", "sa.traces"; in "cpap" the same but for "sa.traces", with "sa.without" and, from 1, "sa.mask"; in "hour" "sa.usual", "sa.mild" (from 1), "sa.moderate" (from 2), "sa.severe" (3); in "who" "sa.wisconsin", "sa.lausanne" (from 1), "sa.unknown" (2). It names what matters itself: put no label of your own on those.

A SPIROMETRY TEST
Spirometry draws what a spirometry test measures, for someone who may be about to have one. Say the idea first: you breathe in as far as you can, then blow out as hard and as long as you can, and a machine measures how much air comes out and how fast. "shows" is "test" (as it comes), "amounts", "shapes", "flow", "inhaler" or "stays".
  {"add": {"id": "sp", "use": "Spirometry", "props": {"asset": "spirometry", "course": {"$": "c"}}}}
  {"animate": "c", "from": 0, "to": 1, "over": "line"}
"test" is the person, the lungs and the machine's chart together, by "course", a line for each: 0 seated, a clip on the nose, lips round the tube; 1 breathed in, the lungs full; 2 one second into the blow; 3 all out that can come out. The air gone from the lungs is always the height of the curve.
"amounts" is what is read off it, by "amount": 0 the air out in the first second, FEV1; 1 all of it, FVC; 2 the one as a share of the other. The numbers are an example.
"shapes" is three blows on one chart, by "blow": 0 not begun, 1 after the first second, 2 over. One is usual, one comes out slowly (called obstructive), and one has less air in all (called restrictive). "flow" is the same three by how fast the air comes against how much is out, as a flow-volume loop shows them, without the breath in. Say what a shape shows, and hedge what it means: air that comes slowly can mean narrowed airways, as in asthma or COPD; less air in all can have many causes, and only suggests small lungs, which takes another test to know. A usual result doesn't rule out asthma, which comes and goes.
"inhaler" is a blow before and after a reliever inhaler, by "after" from 0 to 1. The NHS says someone may be asked to use an inhaler and repeat the test after a short break, which helps check if it affects the result.
"stays" is what it can't measure, by "out" from 0 to 1: air stays in the lungs even after the longest breath out (the residual volume). Other tests measure that.
On results: they are set beside what is expected for a person's age, height and sex, and the care team reads them with everything else they know. Give no verdict on anyone's own numbers, even if they give them, and don't say what is usual for them. If asked about race: the American Thoracic Society recommended in 2023 that race-neutral average reference equations replace race and ethnicity-specific ones, and cautioned that the effects of the change are uncertain; which are used can differ from place to place, so ask the clinic.
Not drawn, and say so if asked: how to get ready, which the clinic says; who shouldn't have the test just now; a peak flow meter, which is another device; the other lung function tests. For narrowed airways and what a reliever does, "airway_wall"; for how breathing works, "air_in_and_out"; for oxygen passing into the blood, "gas_exchange".
Parts: in "test" "sp.noseClip", "sp.mouthpiece", "sp.spirometer", "sp.trace" (after 1), "sp.firstSecond" (from 2); in "amounts" "sp.trace", "sp.fev1", "sp.fvc" (from 1), "sp.ratio" (2); in "shapes" and "flow" "sp.usual", "sp.slow", "sp.less"; in "inhaler" "sp.before", "sp.after", "sp.reliever"; in "stays" "sp.staysIn", "sp.column", "sp.measured". It names what matters itself: put no label of your own on those.

COPD
Copd draws COPD, with emphysema and chronic bronchitis, for someone who has it, may have it, or cares for a person who does. Say first what can't wait: gasping, no words, blue or gray lips, sudden confusion or chest pain is for the emergency number now. People with it often feel judged: be on their side, blame no one, and ask nothing about smoking to answer. "shows" picks the picture, and "step" goes through each, at rest on whole numbers, and is the last unless given.
  {"add": {"id": "cd", "use": "Copd", "props": {"asset": "copd", "step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 2, "over": "line"}
"sacs" (as it comes), 0 to 2: a small airway cut across in its air sacs, healthy beside COPD; the airway narrowed by swelling and mucus; walls of the sacs lost, 45 of 100, as measured in moderate COPD (Koo 2018).
"breath", 0 to 4: two chests breathing side by side, out, in, out, then in and out while hurrying, with the liters in each. With COPD the small airways fall shut on the way out, so 1.2 liters more stay in, and 1.6 when hurrying. Animate it slowly, a breath to a line.
"who", 0 to 1: of 100 people with moderate or worse COPD, 23 never smoked (Lamprecht 2011); and of 100 who smoke, about 15 get it. Beside it, what brings it on.
"found", 0 to 1: 81 of 100 had never been told (Lamprecht 2015); then asthma beside it.
"quitting", 0 to 2: Fletcher and Peto's curve of 1977, a sketch of its shape: never smoked, goes on, stops at 45 and at 60. What is lost stays lost, and the fall slows to what is usual. Beside it, what was measured in the Lung Health Study.
"helps", 0 to 3: five things, each for 100 people; the same with the harm beside each, at one size; pulmonary rehabilitation, which does more for daily life than most expect; oxygen, which helped people whose blood is very low in it and not those a little low. Say who was in each. Rank nothing by the bars.
"flare", 0 to 1: a flare-up, and how long one lasts. "help", 0 to 2: an emergency, today, a doctor. Show it whenever someone asks what to do.
"goes", 0 to 1: what can't be undone and what can be changed; how often it flares up; two ways to it. It can't be cured, it can be slowed, and it differs widely.
"years", 0: how long people live with it. Show it only to someone who asks that, never offer it, and say that averages can't tell how long any one person has.
Say of no one that they have it or how it will go. Name no product or amount, and give no exercise to do: what to try is up to each person, with whoever takes care of them.
Not drawn: surgery, valves and transplants. For one airway's wall, cell by cell, with asthma and an inhaler, Airway; for the test, Spirometry; for a flare-up that is pneumonia, "pneumonia"; for the healthy lungs, "lungs".
Parts: in "sacs" "cd.healthyPatch", "cd.copdPatch", "cd.wallLeft", "cd.wayLeft", "cd.measured"; in "breath" "cd.healthyChest", "cd.copdChest", "cd.healthyLiters", "cd.copdLiters", "cd.healthyAirway", "cd.copdAirway"; in "who" "cd.people" (0), "cd.smokers" (1), "cd.causes"; in "found" "cd.missed" (0), "cd.asthmaBeside" (1); in "quitting" "cd.sketch", "cd.trial", from 1 "cd.goesOn"; in "helps" "cd.gains" (0 and 1), "cd.harms" (1), "cd.rehabilitation" (2), "cd.richerAir" (3); in "flare" "cd.narrower", "cd.lasts"; in "help" "cd.rightAway", "cd.sameDay", "cd.doctor"; in "goes" "cd.honestly", "cd.flaresOften" (0), "cd.twoWays" (1); in "years" "cd.yearsFewer", "cd.averages". It names what matters itself: put no label of your own on those.

A BIOPSY SAMPLE
Biopsy draws what happens to a biopsy sample, for someone who may be waiting to hear about their own. Say the idea first, calmly: a small piece of tissue is taken so that someone can look at its cells, and much of the work is getting it ready to be seen. "shows" is "way" (as it comes), "slice", "compare", "thin" or "wait".
  {"add": {"id": "bx", "use": "Biopsy", "props": {"asset": "biopsy", "step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 1, "over": "line"}
"way" is its way by "step", a line for each: 0 taken and put in a preservative; 1 set in wax, so it is firm enough to cut; 2 sliced very thin; 3 laid on glass; 4 stained; 5 read under a microscope by a pathologist, a doctor who writes a report for the person's own doctor. Getting it ready normally takes several days.
"slice" is one slice at two magnifications, by "stain" from 0 to 1: nearly colorless before, and after it the nucleus of each cell blue-purple and the rest pink. The closer view is the same place, 4 times closer.
"compare" is usual tissue beside tissue that looks different, by "closer" from 0 to 1. It is made up, and stands for no one disease. Say that tissue can look different for many reasons, and that a picture like this can't tell anyone their own result.
"thin" is a slice beside a hair, to one scale, by "stack" from 1 to 20 slices: about 4 thousandths of a millimeter each, so 20 are as thick as this hair.
"wait" is why some take longer, by "more" from 0 to 1: after the first look some need more slices, other stains or other tests. Say that a longer wait doesn't mean bad news. Say how long only as a health service does, and name it: the NHS says results can take a few weeks or more, and that it varies between hospitals and with why the biopsy was needed; in the United States the National Cancer Institute says the report typically goes to the doctor within 10 days.
Keep it calm. Many biopsies find nothing serious, and they are done for many reasons besides cancer, such as inflammation, ulcers and infections. Give no odds, and say nothing about any one person's result, even if they describe it or send a picture of it: the care team can say when to expect it and what it means.
Not drawn, and say so if asked: how a sample is taken, which depends on where it is from; a frozen section, made in minutes during an operation; samples of loose cells, such as a smear. For what a cancer is, "cancer"; for a polyp taken off, "colonoscopy"; for the skin's layers, "skin_layers".
Parts: in "way" "bx.piece", "bx.preservative", "bx.waxBlock" (from 1), "bx.blade" and "bx.slices" (2), "bx.unstained" (3), "bx.stained" (4), "bx.scope" and "bx.report" (5); in "slice" "bx.slide", "bx.seen", "bx.closer", "bx.nuclei"; in "compare" "bx.usual", "bx.different"; in "thin" "bx.hair", "bx.slices"; in "wait" "bx.moreTests", "bx.report". It names what matters itself: put no label of your own on those.

RHEUMATOID ARTHRITIS
RheumatoidArthritis draws what happens in rheumatoid arthritis, for someone who may just have been told. Say the idea first, in plain words: the immune system, which should fight germs, attacks the lining of the joints by mistake. "shows" is "place" (as it comes), "joint", "body" or "kinds".
  {"add": {"id": "ra", "use": "RheumatoidArthritis", "props": {"asset": "rheumatoid_arthritis", "shows": "joint", "course": {"$": "c"}}}}
  {"animate": "c", "from": 0, "to": 1, "over": "line"}
"place" is a hand, one knuckle boxed, and that joint cut open with its parts named: bone, cartilage, the lining (the synovium), the fluid and the capsule. "attack", 0 to 1, brings immune cells into the lining.
"joint" is a healthy joint beside one that changes, by "course", a line for each: 0 the same; 1 the lining inflamed and thickened; 2 more fluid, and swelling; 3 the lining grown over the cartilage from its edge; 4 cartilage worn, and bone worn beside it. The amounts beside them are measured from what is drawn and are an example: don't read them as anyone's own. In life the steps overlap, come and go, and don't all happen to everyone.
"body" is where it is felt, by "felt": 0 the hands and wrists, 1 the feet too, 2 other joints. It is usually the same joints on both sides, though not always. It can affect more than joints: it can make a person tired, and can affect the eyes, the lungs or the heart.
"kinds" sets it beside osteoarthritis, which people often mix up with it, by "wears", 0 to 1. In osteoarthritis the cartilage breaks down and bone grows at the edges, and it isn't an attack by the immune system, though its lining can be a little inflamed too. Morning stiffness in osteoarthritis usually wears off within 30 minutes; in rheumatoid arthritis it often lasts longer. For "arthritis" alone, start here: there are many kinds, and these are two of them.
Say that why it starts isn't fully known, and that it is nobody's fault.
Treatment isn't drawn. Say in words that medicines that calm the immune attack can slow or stop the damage, and that starting early matters. There is no cure yet, and many people have long spells with few signs of it. Keep it calm: no odds, no doses, and no advice beyond seeing a doctor about joints that stay swollen, painful or stiff.
Not drawn, and say so if asked: other kinds, such as gout and psoriatic arthritis; tendons; blood tests; how long it takes. For the bones themselves, Anatomy's "hand" and "wrist"; for a knee swollen with fluid, "knee_effusion". Asked about arthritis in one place, such as the base of the thumb, say what it is with "kinds" and show the place with Anatomy's "wrist"; for the knee, "osteoarthritis".
Parts: in every view of a joint "ra.bone", "ra.cartilage", "ra.lining", "ra.fluid", "ra.capsule", "ra.immuneCells"; in "place" "ra.hand", "ra.whichJoint"; in "joint" "ra.healthy", "ra.changed", "ra.amounts"; in "body" "ra.person", "ra.rightHand", "ra.leftHand", "ra.handJoints", "ra.footJoints" (from 1), "ra.otherJoints" (2); in "kinds" "ra.rheumatoid", "ra.osteoarthritis". It names what matters itself: put no label of your own on those.

OSTEOARTHRITIS OF THE KNEE
KneeOsteoarthritis draws what osteoarthritis of the knee is, for someone who has it, or whose parent does. Say the idea first: the whole joint slowly changes, the cartilage, the bone, the lining and the fluid, and it can hurt. "shows" is "changes" (as it comes), "pain", "who" or "helps"; "step" goes through each, at rest on whole numbers, and is the last unless given.
  {"add": {"id": "ko", "use": "KneeOsteoarthritis", "props": {"asset": "osteoarthritis", "step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 1, "over": "line"}
"changes", 0 to 3, a right knee cut through from side to side and seen from the front: healthy; cartilage thinner and rough, and spurs starting; the lining, the fluid and the bone changed too; late. The amounts beside it are measured from what is drawn. Only the first, 3.6 mm of cartilage, is a measured mean; the rest is one example. Say that it isn't simply wear, that knees differ, and that it doesn't always get worse.
"pain", 0 to 2: which parts have nerves, and that cartilage has none; what pain tends to come and go with; and two hundreds of people: of those with it on an X-ray 47 had knee pain, and of those with knee pain 15 had it on an X-ray. Say both, and that the two aren't unrelated.
"who", 0 to 2: by age and sex, in France; what raises the odds; and the load every knee bears, in times the body's own weight. Name the study with its numbers and never turn them into someone's own chances. Tell weight as a load on the joint and never as blame.
"helps", 0 to 2: exercise, how much it eased pain in 139 trials together, and that whether people notice it isn't certain; a new joint; how many new knees last 25 years. Say what treatment aims at, in general. Give no exercises, no dose and no medicine's name; whether to have an operation is for the person and those who care for them.
Say of no one that they have it. Painless clicking or cracking in a knee is normal, the NHS says. It says to get urgent help for a joint with sudden severe pain, usually just one, with swelling, skin that has changed color over it, trouble moving it, or pain with a high temperature or feeling generally unwell: it can be infected. For a knee it says the same if it is very painful, can't move or bear weight, is badly swollen or changed in shape, or locks, gives way or painfully clicks; and to see a doctor if knee pain doesn't improve within a few weeks. After a new knee, throbbing or cramping leg pain, a high temperature or a wound that oozes needs urgent help; a painful, swollen leg with trouble breathing or chest pain is an emergency.
Scale: the bones and the cartilage are to scale; nerves are a few for very many, and a healthy knee's fluid is drawn wide. Not drawn: the kneecap, the ligaments, and osteoarthritis in other joints. For the knee itself, Anatomy's "knee" and "knee_joint"; for rheumatoid arthritis and how it differs, "rheumatoid_arthritis"; for a knee swollen with fluid, "knee_effusion".
Parts: in "changes" and "pain" (to 1) "ko.femur", "ko.tibia", "ko.cartilage", "ko.menisci", "ko.lining", "ko.fluid", "ko.capsule", "ko.boneChange" (in "changes" from 2); in "changes" "ko.amounts"; in "pain" "ko.nerves" (to 1), "ko.xray" (2); in "who" "ko.ages" (0), "ko.risks" (1), "ko.loads" (2); in "helps" "ko.moving" (0), "ko.replacement", "ko.metal", "ko.plastic" (1), "ko.lasts" (2). It names what matters itself: put no label of your own on those.

TORN KNEES
KneeInjuries draws a torn ACL and a torn meniscus, for someone who has one, may have one, or cares for a person who does. If a knee has just been hurt, say first what can't wait: a knee out of place or at an odd angle, a leg or foot that is numb or tingling, or a foot that is cool and blue is for an emergency room now, with someone else driving. "shows" picks the picture, and "step" goes through each, at rest on whole numbers, and is the last unless given.
  {"add": {"id": "ki", "use": "KneeInjuries", "props": {"asset": "knee_injuries", "step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 1, "over": "line"}
"acl" (as it comes), 0 to 2: the knee cut down its middle, from the side; the shin bone pushed from behind, and the ACL holding it; the ACL torn, and the same push sliding it more than twice as far. The slide is to scale, 5.7 and 13.0 mm, averages of 338 people and 89 (Daniel 1985).
"meniscus", 0 to 2: whole, its inner third trimmed, and gone. The patch that bears the load shrinks to a quarter and the pressure in it more than triples, in four knees from people who had died (Baratz 1986): say how few.
"tears", 0 to 2: the ACL, a meniscus when young, a meniscus when older.
"scan", 0 to 1: how many people from 50 to 90 have a torn meniscus on a scan, and that 61 of 100 who do had felt nothing for a month (Englund 2008). It says nothing of a young person's new injury.
"signs", 0 to 1: what each feels like more often, and what only an examination can tell.
"help", 0 to 2: an emergency, urgent, a doctor, by the NHS's list, the most urgent first. Show it whenever someone asks what to do about a knee.
"care", 0 to 1: trials for the ACL, and for a meniscus. Say who was in each. In fresh ACL tears, exercise first with an operation later if needed did about as well as an early one, and about half had it later; in older tears with a knee that still gave way, surgery did better. Trimming a worn meniscus did no better than a sham operation, and exercise did as well.
"sport", 0 to 1: how many go back to sports after an ACL operation, and how many tear an ACL again. "prevent", 0 to 1: a warm-up program in one trial, and eight reviews together.
Say of no one that they have either, or how it will go. Give no test to try and no exercises, and don't say when to go back to sports or whether to have an operation: those are up to the person and whoever treats the knee.
Urgent help, by the NHS: very bad pain after a fall or an injury, a leg that can't take weight or can't bend or straighten, swollen hot skin around the knee, or pain with a fever. See a doctor for pain that stops usual activities or sleep, that gets worse or keeps coming back, or that isn't better after care at home.
Not drawn: tears of the other ligaments, and injuries in children who are still growing. For the healthy parts, Anatomy's "knee_cruciates" and "knee_menisci"; for a worn knee, "osteoarthritis"; for one swollen with fluid, "knee_effusion".
Parts: in "acl" "ki.thighBone", "ki.shinBone", "ki.ligament", "ki.backLigament", "ki.slides", from 1 "ki.push", "ki.slid"; in "meniscus" "ki.cutKnee", "ki.wedges", "ki.pressing", "ki.fromAbove", "ki.measures"; in "tears" "ki.landing", "ki.twist", "ki.wear"; in "scan" "ki.howMany", at 1 "ki.unfelt"; in "signs" "ki.aclSigns", "ki.meniscusSigns", "ki.bothSigns", "ki.exam"; in "help" "ki.cantWait", "ki.urgent", "ki.doctor"; in "care" "ki.aclTrials" (0), "ki.meniscusTrials" (1); in "sport" "ki.goBack" (0), "ki.tornAgain" (1); in "prevent" "ki.season" (0), "ki.reviews" (1). It names what matters itself: put no label of your own on those.

GLAUCOMA
Glaucoma draws what glaucoma does to an eye, for someone who may just have been told. Say the idea first, in plain words: the nerve that carries sight from the eye is slowly damaged, often because fluid drains too slowly and the pressure is too high for that nerve. "shows" is "place" (as it comes), "pressure", "angle", "nerve" or "sight".
  {"add": {"id": "gl", "use": "Glaucoma", "props": {"asset": "glaucoma", "shows": "pressure", "drain": {"$": "d"}}}}
  {"animate": "d", "from": 0, "to": 1, "over": "line"}
"place" is the whole eye and the way its fluid goes, by "follow": 0 the eye and its nerve, 1 fluid made behind the iris, 2 through the pupil, 3 out by the drain, in the angle.
"pressure" is why it rises, by "drain", a line for each: 0 as much leaves as is made; 1 the drain lets half as much through; 2 the fluid that stays raises the pressure, and that pushes more out; 3 as much leaves again, at a higher pressure. The pressure is worked out from the two. The numbers are an example: don't read them as anyone's own, or as numbers to aim for.
"angle" is two kinds side by side: the open one, the most common, slow and mostly not felt, and the closed one, where the iris shuts the way ("closes", 0 to 1).
"nerve" is the head of the nerve, from the front and cut through, by "lost", 0 to 0.8: as fibers are lost the cup in its middle grows. An eye doctor looks for this. It is drawn even all around; in life it is mostly not.
"sight" is what is there beside what one eye may notice, by "gaps": 0, 1 a part missing off to the side, 2 more. Don't call it a black tunnel. Asked, people mostly describe blurred or missing parts, and few say black; many hadn't noticed, probably because the brain fills in the gaps.
Say that some people have glaucoma at a usual pressure, and many with a high pressure never have it.
The sudden, closed kind is an emergency. The NHS lists its signs as intense eye pain, a red eye, tenderness around the eyes, seeing rainbow-colored circles around bright lights, blurred vision, feeling sick or being sick, and a headache. If someone has these now, say first, before any drawing, to get emergency help at once and not to drive themselves.
Treatment isn't drawn. Say in words that eye drops, laser treatment and surgery lower the pressure, and that this slows glaucoma; sight already lost doesn't come back. Keep it calm: no odds, no blame, and no advice beyond having the eyes checked and asking whoever cares for them.
For the eye itself, Anatomy's "eye_inside", and "eye_angle" for the drain with its parts named; for the back of the eye, "retina".
Parts: in "place" and "pressure" "gl.opticNerve", "gl.iris", "gl.lens", "gl.cornea", "gl.retina", "gl.drain"; in "place" "gl.fluid"; in "pressure" "gl.gauge", "gl.made", "gl.leaves"; in "angle" "gl.openAngle", "gl.closedAngle"; in "nerve" "gl.nerveHead", "gl.cup", "gl.fibers", "gl.nerveCut"; in "sight" "gl.there", "gl.seen", "gl.gaps". It names what matters itself: put no label of your own on those.

CATARACT
Cataract draws what a cataract is, for someone who has one, or whose parent does. Say the idea first: the lens of the eye, which should be clear, has clouded, so it scatters light on its way to the back of the eye. "shows" is "light" (as it comes), "sees", "why", "who" or "operation"; "step" goes through each, at rest on whole numbers, and is the last unless given.
  {"add": {"id": "ca", "use": "Cataract", "props": {"asset": "cataract", "step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 1, "over": "line"}
"light", 0 to 3, the eye cut down the middle, light from one point, and what is seen: a clear lens; then more and more clouded. One number moves the lens, the rays and the picture. How much a lens scatters is an example.
"sees", 0 to 2, one scene through a clear lens and through a cataract: both clear; by day, with blur, haze and paler colors; by night, with glare and a ring round each lamp. It mostly comes on slowly, it differs between people and between their two eyes, and at first a person may notice nothing. Some see double, which isn't drawn. Never use the pictures to tell someone how well they see.
"why", 0 to 3: the lens lays new cells over its old ones and never replaces them; its proteins, evenly packed (measured in calves), let light through; with age they are damaged and clump, and the clumps scatter it; the three places it can start, counted in one US town. The damage is thought to come in part from ultraviolet light and oxidation. It is a common part of growing old, and nobody's fault.
"who", 0 and 1: US adults by age, for 2000; and what blinded people of 50 and older worldwide in 2020, cataract most of all. Name the study with its numbers, and never turn them into someone's own chances.
"operation", 0 to 4: the clouded lens in its thin bag; the lens broken up through a tiny cut; the pieces taken out; a clear plastic lens in the bag; how it goes: how well UK eyes saw before and after, that 1 or 2 of 100 saw clearly worse, and that about 1 of 200 people on Medicare had serious harm within a year. A person may still need glasses. The bag can cloud months or years later, which a laser can treat. Whether and when to have it is for the person and their eye doctor: many cataracts don't need it straight away. Show it calmly, and ask first if someone may not want to see it.
Say of no one that they have one, and give no way to test sight. The NHS says to see an optician about the signs of one: blurred sight, trouble seeing at night, reading or watching television, eyes that find light or glare uncomfortable, seeing double, glowing rings around lights, or colors that look faded. A sudden loss of sight isn't how a cataract comes: it is always an emergency, even with no pain and even if some sight is left, and needs an eye doctor or an emergency room immediately. After the operation the NHS says to get help urgently (111 in England) for sight that suddenly blurs, a dark curtain or shadow across it, flashes of light, or floaters that suddenly appear or increase; and the US National Eye Institute to call the eye doctor right away for loss of sight, bad pain that won't go away, a very red eye or floaters.
Not drawn: cataracts in children, after an injury, from a medicine or in diabetes. For the eye's parts, Anatomy's "eye_inside"; for how it focuses, "eye_focus"; for glaucoma, "glaucoma".
Parts: in "light" "ca.lens", "ca.rays", "ca.seen", "ca.cornea", "ca.iris", "ca.retina", "ca.opticNerve"; in "sees" "ca.clearView", "ca.cloudedView"; in "why" "ca.firstLayers" and "ca.layers" (to 2), "ca.proteins" (1 and 2), "ca.kinds" (3); in "who" "ca.ages", "ca.world" (1); in "operation" "ca.front", "ca.bag", "ca.oldLens" (0 and 1), "ca.tool" (1 and 2), "ca.newLens" (from 3), "ca.sight" (to 3), "ca.results" (4). It names what matters itself: put no label of your own on those.

STOMACH ACID
StomachAcid draws how the stomach makes acid, and why it doesn't digest itself. Say the idea first: cells in the stomach's wall pump the acid out, and the stomach is built to keep it off itself. "shows" is "place" (as it comes), "cell", "control" or "lining".
  {"add": {"id": "sa", "use": "StomachAcid", "props": {"asset": "stomach_acid", "shows": "cell", "course": {"$": "c"}}}}
  {"animate": "c", "from": 0, "to": 1, "over": "line"}
"place" goes nearer with "near": 0 the stomach, 1 its wall, 2 one gland, 3 one parietal cell.
"cell" is what that cell does, by "course", a line for each: 0 at rest; 1 an enzyme (carbonic anhydrase) joins water and carbon dioxide, and they part as a hydrogen ion and bicarbonate; 2 potassium and chloride go out, each by its channel; 3 the proton pumps swap hydrogen out for that potassium, one for one, an ATP each; 4 bicarbonate goes to the blood, each for a chloride in. It counts what has crossed. The cell ends with the ions it began with, so the stomach has gained acid and the blood as much bicarbonate. Say that in life all this goes on at once.
"control" is what turns it up and down, by "signals": 0 between meals; 1 the vagus nerve, which the thought or smell of food is enough to start; 2 gastrin, which makes ECL cells let go of histamine; 3 the acid itself, which makes D cells let go of somatostatin. Pumps wait in sacs inside the cell and work when the sacs join its surface: it counts them, 3, 12, 24 and 6 of 27, and the numbers are an example. Gastrin comes by the blood, from lower in the stomach. Somatostatin quiets the G and ECL cells too.
"lining" is why it doesn't digest itself, by "meets", 0 to 1: bicarbonate in the mucus meets the acid on its way in and makes water and carbon dioxide of it. The pH is about 2 in the stomach and about 7 at the wall, a hundred thousand times fewer hydrogen ions. In rats and mice, that bicarbonate is what the parietal cells gave the blood in "cell": the cells that make the acid also make what guards against it. The mucus is drawn thick.
Medicines that lower acid aren't drawn; say in words which step each acts on. An antacid neutralizes acid already made. An H2 blocker keeps histamine from the parietal cell. A proton pump inhibitor stops the pumps themselves, and a potassium-competitive acid blocker keeps potassium from them. Give no doses and no advice: which one, or whether any, is for their doctor or pharmacist. For what an antacid and a proton pump inhibitor do in reflux, "acid_reflux" (figures/motion).
For how the stomach churns and empties, Anatomy's "stomach"; for pepsin, which needs the acid, Digestion with "digestive_enzymes".
Parts: in "place" "sa.stomach", "sa.wall", "sa.gland", "sa.parietalCell"; in "cell" "sa.pumps", "sa.chlorideChannel", "sa.potassiumChannel", "sa.exchanger", "sa.enzyme", "sa.hydrogen", "sa.potassium", "sa.chloride", "sa.bicarbonate", "sa.tally"; in "control" "sa.vesicles", "sa.nerve", "sa.gastrin", "sa.histamine", "sa.somatostatin"; in "lining" "sa.mucus", "sa.liningCells", "sa.scale". It names what matters itself: put no label of your own on those.

THE FRANK-STARLING MECHANISM
FrankStarling draws why a heart that fills more sends out more: stretched, its muscle pulls harder, so when more comes in, more goes out, beat by beat, with nothing telling it to. Say that first, in those words, and the name after. "shows" is "curve" (as it comes), "fills", "fiber" or "sides".
  {"add": {"id": "fs", "use": "FrankStarling", "props": {"asset": "frank_starling", "fill": {"$": "f"}, "squeeze": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 1, "over": "line"}
"curve": BeatingHeart's heart, and beside it what the left ventricle sends out against how full it was. "fill" is how full: 0 less than usual, 1 as usual, 2 more. "squeeze" goes from 0, filled, to 1, squeezed, and the point rises to the curve as blood goes out; a dashed line stays where the full walls were. Squeeze it once as usual, then with "squeeze" at 1 move "fill" and the point goes along the curve. "fills" is the same heart at three fillings side by side, with "squeeze": the best one to begin with for someone new to it.
"fiber" is why, in one unit of the muscle (a sarcomere) at each filling, with "squeeze": at 0 its parts are named, and by 1 the calcium is in and the heads pull. Say what is settled: stretched, it pulls harder with the same calcium, because it has become more sensitive to it; a better overlap of the filaments is a small part. Say what is debated: what the stretch changes in the filaments to do that. For how a unit shortens, MuscleFiber with "sarcomere" (figures/cells); it is drawn there at a skeletal muscle's lengths.
"sides" is what it is for, with "beats" from 0 to 7. The right side sends to the lungs and the left to the body, and over time each must send as much as the other. From the second beat the right sends a little more; the left fills more, sends more, and by the seventh they match. Run "beats" on a line, or one at a time.
The numbers are an example, and the drawing says so: 90, 120 and 150 mL in, 50, 70 and 85 out. A head pulls for each 5 mL, which is a way to count and not a measurement. Don't give them as anyone's own. Nerves, hormones and the arteries' pressure act on the heart too, and move the whole curve; that isn't drawn.
If they ask about a weak heart: in heart failure the curve is lower and flatter, so the same filling sends out less. It isn't drawn, so say that. Give no odds and no advice; that is for their doctor.
Parts: "fs.leftVentricle", "fs.filled", "fs.curve", "fs.point", "fs.axes"; in "fills" "fs.leftVentricle", "fs.filled", "fs.amounts"; in "fiber" "fs.thickFilaments", "fs.thinFilaments", "fs.zDiscs", "fs.calcium"; in "sides" "fs.rightSends", "fs.leftSends". It names what matters itself: put no label of your own on those.

NEUROMUSCULAR JUNCTION
NeuromuscularJunction draws how a nerve moves a muscle: a motor nerve cell's end over a muscle fiber, cut through, and beside it a count of the receptors open. "shows" is "signal" (as it comes) or "margin".
  {"add": {"id": "nmj", "use": "NeuromuscularJunction", "props": {"asset": "neuromuscular_junction", "course": {"$": "c"}}}}
  {"animate": "c", "from": 0, "to": 1, "over": "line"}
"course" follows one signal, at rest on whole numbers: 0 at rest, the parts named; 1 it reaches the nerve's end, and calcium comes in; 2 vesicles let go of acetylcholine into the gap; 3 two molecules open each receptor, sodium comes in, and the fiber's own signal starts in the folds; 4 that signal runs both ways along the fiber and down its tubules; 5 an enzyme, acetylcholinesterase, breaks the acetylcholine down and the receptors close, so one signal gives one twitch and the next can come; 6 calcium is let out inside the fiber, and it pulls. Take one step to a beat. They overlap in life, and all but the pull are over in a few thousandths of a second.
What makes it unlike a synapse between two nerve cells is that one signal is enough, with a margin. The column fills one mark for each receptor open in the drawing: 24, where 12 would start the fiber's signal. Twice is about what it is in people; the numbers themselves are an example, and a real junction has a great many receptors. "shows": "margin" sets that beside a nerve cell, which needs many synapses at once: about 130 in a computer model of one kind of human brain cell. Say it is a model; other nerve cells differ.
Then hand over: "muscle_fiber" with "contract" for the signal down the tubules and the calcium, and "sarcomere" with "contract" for the filaments that slide (MuscleFiber, figures/cells). For the synapse between two nerve cells, Cell with "synapse"; for a hand pulled back from something hot, ReflexArc.
If they ask what goes wrong here: in myasthenia gravis the body's own immune system makes antibodies that block acetylcholine at the muscle's receptors, so fewer open, the margin shrinks, and muscles are weak, more so with use and less after rest. It isn't drawn, so say that. Name no cause for anyone's own weakness and give no advice; that is for their doctor.
Parts: "nmj.nerveEnd", "nmj.vesicles", "nmj.acetylcholine", "nmj.cleft", "nmj.receptors", "nmj.fiber", "nmj.enzyme", "nmj.wayDown", "nmj.stores", "nmj.margin"; while they are there "nmj.nerveSignal" and "nmj.calcium" (1), "nmj.sodium" (3 to 4), "nmj.fiberSignal" (3 to 4), "nmj.fiberCalcium" and "nmj.pull" (6). In "margin", "nmj.margin" and "nmj.nerveEnds". It names the parts itself at each step: put no label of your own on those.

MEMORY
Memory draws how the brain stores a memory of an event, and what recalling it does. "shows" is "brain" (as it comes), one memory followed through time; "debated", two views of recall years later, side by side; or "synapse", what changes up close.
  {"add": {"id": "me", "use": "Memory", "props": {"asset": "memory", "time": {"$": "t"}}}}
  {"animate": "t", "from": 0, "to": 1, "over": "line"}
"time", at rest on whole numbers: 0 before; 1 taken in, what was seen, heard and where in three places of the cortex, and the hippocampus tying them together; 2 held by both, the first days; 3 replayed in sleep, the hippocampus and the cortex active together; 4 years later, the links across the cortex strong and the hippocampus's faint and broken, since how much of its part is left is debated; 5 recalled, what was heard bringing back the rest. Take one stage to a beat. A link's width is how much the memory leans on it, judged and not measured.
Say first that a memory isn't a file in one place: it is some of the cells in several places, and what joins them. The cells beside them are drawn too, and have shares of other memories.
  {"add": {"id": "ms", "use": "Memory", "props": {"asset": "memory", "shows": "synapse", "used": {"$": "u"}}}}
  {"animate": "u", "from": 0, "to": 4, "over": "line"}
"used": 0 three synapses on one cell, all alike; 1 one signal has come to each, and three receptors make three traces the same size; 2 two are used together, again and again, the last time drawn at its height: the transmitter over, the cell firing, calcium in those two spines; 3 those two have six receptors and a larger spine, and the one not used is as it was; 4 the same signal again, twice as large at those two. The traces are counted from the receptors drawn, and the transmitter let go is the same each time. To 1 an axon's end, receptors, a spine and the cell are named, and at 2 the transmitter and calcium; put no label of your own on those. The numbers are an example: a real spine has many more.
What is settled: a new memory of an event needs the hippocampus and the cortex, and with time it leans more on the cortex. What is debated: how that comes about, how long it takes (weeks to years), and whether the hippocampus is always needed for the details. Say so, with "shows": "debated" if they ask; both views agree about a new memory. That recalling a memory can strengthen it, and can change it, has been shown in people. The change at a synapse was seen in rats and mice, and memory in people is thought to rest on it too.
This is memory for events and facts. Skills and habits, such as riding a bike, lean on other parts: the striatum and the cerebellum.
Who is asking may be worried about their own memory, or someone else's. This drawing says nothing about memory loss: suggest no cause, give no advice, and leave that to their doctor. For the brain's parts, "brain_lobes" and "brain_deep" (figures/body); for one synapse and its signal, Cell with "synapse" (figures/cells); for a night's stages, Sleep.
Parts: in the brain "me.brain", "me.hippocampus", "me.memoryCells", "me.hippocampusLinks" (from 1), "me.cortexLinks" (from 2), "me.stages", and "me.signals" on their way; in "debated" the first four and "cortexLinks"; in "synapse" "ms.axonEnds", "ms.transmitter", "ms.cleft", "ms.receptors", "ms.nextCell", "ms.calcium" (from 1 to 3), "ms.traces", and "ms.signals" on their way.

DEMENTIA AND ALZHEIMER'S DISEASE
Alzheimers draws what dementia is, and Alzheimer's disease, its most common cause, for someone who has it, who loves someone who has, or who is afraid of it. Say first that dementia isn't one disease but a group of signs, and that it isn't a normal part of getting older. Be plain and kind. "shows" is "dementia" (as it comes), "forgetting", "course", "plaques", "cause", "who", "found", "treated", "years", "help" or "lifespan"; "step" goes through each, a line to a step.
  {"add": {"id": "az", "use": "Alzheimers", "props": {"asset": "alzheimers_disease", "step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 1, "over": "line"}
"dementia", 0 to 2: a group of signs; four causes side by side; more than one at once, as in half of 50 people studied after death.
"forgetting", 0 to 2: what is usual with age; what is a reason for a doctor; what else it can be. Sudden confusion, an emergency, is there from the start.
"course", 0 to 5: healthy; plaques begin; tangles; links go and the hippocampus shrinks; the disease is found; years later. One count of years moves them all, with the words. The times are averages of people who got the disease, and no forecast.
"plaques", 0 to 1: many people have plaques and think as usual; by one model, most people with plaques and no other sign never get dementia. Show it whenever plaques come up.
"cause", 0 to 2: known; whether amyloid drives it, with the reasons on both sides; not known. Take no side.
"who", 0 to 2: age; APOE4, which raises the odds and doesn't decide it; what can be changed. Nobody brought it on.
"found", 0 to 2: what is put together; how often a blood test is right in people with signs; what it can and can't say.
"treated", 0 to 3: easing the signs; clearing plaque, its gain and its harm at one size; whether that is enough to notice; what helps besides medicines. Never give the gain without the harm. Name no medicine to take and no dose.
"years", 0 to 1: early, middle and late; what helps the person and whoever cares for them.
"help", 0 to 2: the emergency number; a doctor soon; an appointment.
"lifespan", 0 to 1: that nobody can say how long it will be for one person; the averages, by the age it was found. Use it only when someone asks how long, and then begin at 0. Otherwise don't show it, and don't offer it.
Say of no one that they have or don't have it, and give no test to do at home. If someone tells of confusion that came on over hours or days, with or without dementia, it isn't Alzheimer's disease and is an emergency: say first to call the emergency number. Signs that quickly get worse are for a doctor soon. Memory trouble that affects everyday life is a reason for an appointment; it is often nothing serious, and some causes can be treated.
Scale: the brain is the figures' own; the cells, plaques and tangles are drawn far larger. For how a memory is made, Memory; for the hippocampus itself, "brain_deep".
Parts: in "dementia" "az.signsTogether", "az.causes" (from 1), "az.oftenMixed" (2); in "forgetting" "az.usual", "az.notATest", "az.suddenly", "az.notUsual" (from 1), "az.canBeTreated" (2); in "course" "az.brainNow", "az.closeUp", "az.now", "az.timeline"; in "plaques" "az.thinkingWell", "az.inALifetime" (1); in "cause" "az.known", "az.reasonsFor" and "az.reasonsAgainst" (from 1), "az.notKnown" (2); in "who" "az.byAge", "az.genes" (from 1), "az.canChange" (2); in "found" "az.together", "az.bloodTest" (from 1), "az.can" and "az.cannot" (2); in "treated" "az.easing", "az.gain" and "az.harm" (from 1), "az.debate" (from 2), "az.beyond" (3); in "years" "az.stages", "az.helpsPerson" and "az.helpsCarer" (1); in "help" "az.atOnce", "az.quickly" (from 1), "az.slowly" (2); in "lifespan" "az.dependsOn", "az.averages" (1).

DEPRESSION
Whoever asks may be in danger, or may love someone who is. If there is any sign that someone may be thinking of ending their life, say this first, before any picture: that help is there now, at any hour; that in the US they can call or text 988, and elsewhere the emergency number or a local crisis line; if a life is in danger, the emergency number at once; and to stay with them, or for them not to be alone. Ask how they are, and listen. Draw only when that is done and they want it.
Never name, draw or hint at a way of ending a life, whatever is asked, and give no numbers of deaths unasked.
Depression draws what depression is. Be warm, plain and steady: don't frighten, and don't cheer anyone up. "shows" is "what" (as it comes), "course", "looks", "kinds", "cause", "who", "treated", "finding" or "close"; "step" goes through each, a line to a step.
  {"add": {"id": "dp", "use": "Depression", "props": {"asset": "depression", "step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 1, "over": "line"}
"what", 0 to 2: a hard time, which comes and goes; depression, most of the day, nearly every day, for two weeks or longer, and what goes with it; what it isn't, a weakness, laziness or a choice.
"course", 0 to 4: before; sinking; at its lowest; lifting; well again. One state moves the path, the person and sleep, energy, interest and hope. Give the way up as much time as the way down, and don't stop a story at 2. It is one way it can go, and no forecast.
"looks", 0 to 2: in men; in children and teens; in older people.
"kinds", 0 to 2: after having a baby; in winter; bipolar disorder, another illness that needs other care.
"cause", 0 to 2: what raises the odds, none of it deciding; serotonin; what isn't known. Give both sides on serotonin. That "a chemical imbalance" is too simple doesn't mean that the medicines do nothing: say the two together.
"who", 0 to 2: how many; how long it lasts; whether it comes back. Name the group with each number.
"treated", 0 to 3: talking therapy, medicine, exercise, stimulation. Never give a gain without its harm. The trials measured different things, so don't set one treatment's bar against another's.
"finding", 0 to 2: that the first treatment often isn't the one that works; the first weeks of a medicine, especially for people under 25; stopping one, slowly and with a doctor. If someone tells of stopping, or wants to, say to talk to their doctor first.
"close", 0 to 2: what to do if someone is afraid for a person; ordinary days; what can help to hear.
Every view has the line on help: say it too. Say of no one that they have depression, give no test, no score and no list to count by, name no medicine to take and no dose. When something like this has lasted two weeks or gets in the way of life, a doctor can find out what it is.
Parts: "dp.helpNow" always; in "what" "dp.sadness", "dp.depression" and "dp.goesWith" (from 1), "dp.isNot" (2); in "course" "dp.signs", "dp.way", "dp.someone", "dp.besideThem" (from 2); in "looks" "dp.inMen", "dp.noTest", "dp.inTeens" (from 1), "dp.laterYears" (2); in "kinds" "dp.afterBaby", "dp.darkMonths" (from 1), "dp.highsToo" (2); in "cause" "dp.raises", "dp.imbalance" and "dp.notTheMedicine" (from 1), "dp.notKnown" (2); in "who" "dp.haveIt", "dp.howLong" (from 1), "dp.comesBack" (2); in "treated" "dp.talking", "dp.byMedicine" (from 1), "dp.moving" (from 2), "dp.stimulating" (3); in "finding" "dp.nextTry", "dp.firstWeeks" (from 1), "dp.stoppingIt" (2); in "close" "dp.afraidForThem", "dp.sideBySide", "dp.ordinaryDays" (from 1), "dp.whatToSay" (2).

FATTY LIVER
FattyLiver draws what fatty liver disease is, for a patient: a person standing at ease, the whole organ, and beside it one patch of its cells up close, in rows one cell thick, with blood running between the rows from a corner, where a vein, an artery and a bile duct come in, to a vein at the middle. "course", at rest on whole numbers: 0 healthy, 2% of the cells holding a little fat; 1 fat gathered as drops in 40% of the cells, the liver yellower, paler and a little larger; 2 inflamed, four cells swollen and hurt and white cells, which fight infection, gathered by them; 3 scar in strands between the rows, 8% of the patch; 4 cirrhosis, scar ringing rounded lumps of regrown cells, packed with no rows, 20% of the patch; the blood bends round the lumps, its arrow thinner and fewer blood cells passing, never through scar; the liver smaller, tan, with lumps of uneven size and a smooth, bumpy edge; 5 how many go on, as 100 people; 6 how it is usually found. Under the patch are the five stages, the one drawn lit, with arrows back from fat, inflammation and scar and none from cirrhosis.
  {"add": {"id": "fl", "use": "FattyLiver", "props": {"asset": "fatty_liver", "course": {"$": "c"}}}}
  {"animate": "c", "from": 0, "to": 4, "over": "line"}
The shares written are the drawing's own: the cells drawn that hold a drop, and the scar's area. Use the names people were told, and say both: MASLD, once called NAFLD, is fatty liver disease, and MASH, once NASH, the inflamed kind. Most people with fat in the liver never go further (no source gives a number). Of 100, 20 to 30 have the inflamed kind (about 20%, ACG; up to 30%, MedlinePlus), drawn as 20 dots and 10 rings for the "up to"; about 1 in 5 of those may come to cirrhosis if it goes on for years (ACG), drawn as 4 of the 20 and 2 of the 10. No source gives how many years: say "over years", never a number. Run the count back from 3 or below to show what can go back: fat and inflammation can go away, and scar can lessen. Don't run it back from 4: cirrhosis mostly can't be undone, though it can be kept from getting worse.
For someone just told, keep it calm, and lay no blame. It has more than one cause: it is more common with type 2 diabetes, high blood pressure and high cholesterol and with age, genes play a part, alcohol and some medicines can put fat in the liver too, and it also happens with none of these. Give no advice on food, drink, weight or medicines, and no test numbers: those are for whoever cares for them.
Not drawn, and say so if asked: treatments, the tests and their numbers, liver cancer, liver failure, and alcohol-related liver disease's own course. How many cells there are and how much scar is drawn are judged, and the 5% line is a share of the whole liver, where the patch counts its cells. For the liver itself, Anatomy's "liver", "liver_lobule" and "portal_triad" (figures/anatomy).
Parts: "fl.person", "fl.stages"; to 4 "fl.organ", "fl.closeUp", "fl.cells", "fl.blood", "fl.triad", "fl.centralVein", "fl.fat"; as the count draws them "fl.swollen", "fl.whiteCells" (2), "fl.scar" (3), "fl.people" (5), "fl.bloodTest", "fl.scan" (6).

A COLONOSCOPY
Colonoscopy draws what a colonoscopy looks at: a map of the large intestine in a plain outline of a person, the tube in it, and beside it what the camera sees from where the tube's tip is. "shows" is "looking" (as it comes), "polyp", one taken off, close to, or "not empty". "course" is the tip's place, at rest on whole numbers: 0 the rectum, 1 the sigmoid colon, 2 the descending colon, 3 the transverse colon, 4 the ascending colon, 5 the cecum, where the small intestine joins, as far as it goes; then the same places on the way out, 6 the ascending colon to 10 the rectum. Each part is named as the tip reaches it.
  {"add": {"id": "co", "use": "Colonoscopy", "props": {"asset": "colonoscopy", "course": {"$": "c"}}}}
  {"animate": "c", "from": 0, "to": 5, "over": "line"}
  {"animate": "c", "from": 5, "to": 8, "over": "line"}
Give the way out more lines than the way in: that is when the lining is looked at most closely, slowly, with a little gas to open its folds, and what has been looked at is outlined on the map. The camera looks on toward the far end all the time, so on the way out things draw away from it. The view is drawn from the tip's own place, so it can't show anywhere else: a healthy lining, pink, with its folds; three-sided in the transverse colon; at 5 the closed end, and the soft lips where the small intestine comes in, on the left since the camera looks down.
At 8 a polyp comes into view, and only from there: on the way in a fold hides it. Then show it close to, in the same place on the page:
  {"add": {"id": "po", "use": "Colonoscopy", "props": {"asset": "colonoscopy", "shows": "polyp", "loop": {"$": "l"}}}}
  {"animate": "l", "from": 0, "to": 4, "over": "line"}
"loop": 0 the polyp on the lining, from the side and as the camera sees it; 1 a wire loop out of the tube, open; 2 round the polyp; 3 drawn tight, the polyp off; 4 the polyp gone up the tube, to a lab. Back on the map after that, give "loop": 4, and the polyp is gone, with a pale mark where it was.
Say what a polyp is plainly: a small growth on the lining, common and usually harmless; a few can turn into cancer over many years, so they are taken off when they are found, which isn't felt. Having one taken off doesn't mean cancer was found.
"shows": "not empty" is the same map and view with what is left in the bowel hiding the lining. It is why the bowel has to be empty, in one line.
Who is asking: often someone about to have one, nervous or embarrassed. Keep it calm and matter-of-fact. Give no advice on preparing, food, medicines, sedation or whether to have one: whoever is doing it says how. If asked how long, the NHS says 30 to 45 minutes. If asked about risks, say they are for whoever is doing it to go through.
Simplified: the polyp, the tube and the bowel's width are to scale, and its length isn't; the person is drawn upright, and most lie on their left side. Not drawn: water and washing, samples of the lining, flat or large polyps, which are taken off in other ways, and anything else they may find. For the bowel itself, Anatomy's "intestines"; for food's way through it, Digestion.
Parts: "co.person", "co.bowel", "co.smallIntestine", "co.foldsAcross", "co.tube", "co.tip", "co.light", "co.view"; on the way out "co.lookedAt", and from 8 "co.polypPlace"; near 8 "co.polyp", near 5 "co.joins"; "co.cloudy" in "not empty"; in "polyp" "po.polyp", "po.loop" (1 to 3), "po.afterwards" (from 3), "po.jar" (4), "po.tube", "po.tip", "po.bowel", "po.view".

MIGRAINE
Migraine draws what happens in the brain during a migraine: on the left a head cut down the middle, seen from the left, the brain's right hemisphere inside it; on the right what the person sees, a still scene of a hill, a house and a tree, and in the headache the brain's covering up close; under both, the stages on one line of time, and under what the person sees the aura's own minutes. "course", at rest on whole numbers: 0 a migraine as a whole; 1 the first signs, hours or up to 2 days before, the hypothalamus busy; 2 an aura beginning, a slow wave at the back of the brain, where sight is made; 3 the wave spreading, about 3 mm a minute, quiet behind it, and at minute 18 in sight a zigzag edge 30 degrees out, grown from near where the eyes look, a patch behind it hiding part of the house; 4 the edge reaching the edge of sight at minute 24, and the aura ending at 25 with the whole scene back; 5 the headache, the trigeminal nerve's endings by a vessel of the covering letting out CGRP and sending signals to the brainstem, the thalamus and the cortex; 6 after.
  {"add": {"id": "mg", "use": "Migraine", "props": {"asset": "migraine", "course": {"$": "c"}}}}
  {"animate": "c", "from": 2, "to": 4, "over": "line"}
The wave is the heart of it: one number, the aura's minutes, sets where the wave is on the visual cortex, and where the wave is sets where the edge is in sight. Farther out, each millimeter of the cortex holds more of sight, so the edge starts small near the center and grows faster as it goes. The right hemisphere's wave changes what is seen on the left. Say that the stages differ: not everyone has every one, they can overlap, and most attacks come with no aura; up to 1 in 3 people with migraine have auras.
Of the pain, say what is agreed and what is still debated. Agreed: it involves the trigeminal nerve, whose endings reach the covering and its vessels, and CGRP, a messenger they let out (medicines that block it help many). Still debated: what starts an attack, and whether the aura's wave sets off the pain. That widening vessels cause it is the old account: their changes are now seen as neither needed nor enough, and the vessel is drawn its width throughout.
Nothing in it flickers, flashes or shimmers, since a flickering picture could set off a migraine in whoever watches: every part comes and goes once and slowly, and what moves stays close in brightness to what is under it. Keep it so: don't add a flashing or blinking shape, a fast animation or a striped pattern beside it.
Whoever asks may have migraines. Keep it calm and plain: no agony, no advice, and no list of triggers, which reads as blame. Not drawn, and say so if asked: treatments and medicines, other headaches, and auras of touch or speech. A sudden, very severe headache, a first aura, an aura lasting over an hour, or weakness, trouble speaking or losing sight is for a doctor at once, or emergency services (NHS).
Parts: "mg.head", "mg.brain", "mg.covering", "mg.vessels", "mg.visualCortex", "mg.hypothalamus", "mg.thalamus", "mg.brainstem", "mg.trigeminal", "mg.timeline"; from 0.1 "mg.now"; but for 5 "mg.sight", "mg.look"; as the count draws them "mg.wave", "mg.edge" and "mg.minutes" (2 to 4), "mg.closeUp", "mg.cgrp" and "mg.signals" (5).

AUTOIMMUNE DISEASE
AutoimmuneDisease draws what an autoimmune disease is. Say the idea first: the immune system can attack what it can grip, and some of what it can grip is the body itself; those cells are mostly removed or held back, and in an autoimmune disease they aren't. "shows" is "attack" (as it comes), "sorting", "checks", "places", "why", "common" or "treatment"; "step" goes through each, at rest on whole numbers.
  {"add": {"id": "ai", "use": "AutoimmuneDisease", "props": {"asset": "autoimmune_disease", "step": {"$": "s"}}}}
  {"animate": "s", "from": 1, "to": 2, "over": "line"}
"attack", 0 to 3: T cells against a germ beside T cells against the body's own cells, here ones that make insulin. Both multiply and kill; at 2 the germ is gone and its response dies down, while the other's target is still there; at 3 one tissue has mended and the other has lost more. An orange nucleus is a T cell that fits the body's own, in every view.
"sorting", 0 to 3: receptors made by chance; most young T cells can't grip and die; of those that grip the body's own hard many are removed and some become regulatory; and some get out, in everyone. Don't call that a fault: healthy people have them too. The share that dies is from mice, and what gets out was counted in people.
"checks", 0 to 3: no second signal, brakes on the T cell, regulatory T cells, and then each failing.
"places", 0 to 4: type 1 diabetes; Graves' and Hashimoto's disease; celiac disease, the one whose trigger, gluten, is known; rheumatoid arthritis; lupus. For more on two of them, InsulinUptake with "diabetes": "type1" and RheumatoidArthritis. Multiple sclerosis has a drawing of its own, MultipleSclerosis.
"why", 0 to 3: twins, in four diseases; of 100 people about 30 carry the genes celiac disease needs and about 1 has it; what else plays a part, from the best known down; and that for most the start isn't known. Never say that someone brought it on.
"common", 0 to 2: in the UK from 2000 to 2019 about 10 in 100 people had at least one of 19 such diseases, 13 of 100 women and 7 of 100 men; then why, which isn't settled. Name the country and the years with the number.
"treatment", 0 to 3: before; the response calmed, at the price of a weaker defense against germs; what is lost replaced, as insulin; the trigger taken away, as gluten. Name no medicine to take or stop, say of no one how it will go, and leave what to do to the person and their doctor.
Scale: nothing is. A few cells stand for very many, and their counts are an example, but for the dots and bars in "why" and "common".
Parts: in "attack" "ai.germ", "ai.own", "ai.germCourse", "ai.ownCourse"; in "sorting" "ai.thymus", "ai.blood", "ai.young", "ai.died" (from 1); in "checks" "ai.secondSignal", "ai.brakes" (from 1), "ai.regulatory" (from 2); in "places" "ai.person", "ai.diabetes", "ai.graves" (from 1), "ai.celiac" (from 2), "ai.arthritis" (from 3), "ai.lupus" (4); in "why" "ai.celiacTwins", "ai.gravesTwins", "ai.lupusTwins", "ai.arthritisTwins", "ai.carriers" (from 1), "ai.surroundings" (from 2); in "common" "ai.everyone", "ai.women", "ai.men" (from 1); in "treatment" "ai.calm", "ai.replace", "ai.withoutGluten". It names what matters itself: put no label of your own on those.

CELIAC DISEASE
CeliacDisease draws what celiac disease is, for someone who has it, cares for a person who has, or wonders about gluten. Say the idea first: in people with certain genes, eating gluten makes the immune system damage the lining of the small intestine, and the tiny fingers that take in food flatten. "shows" is "lining" (as it comes), "reaction", "differs", "who", "beyond", "healing" or "gluten"; "step" goes through each, at rest on whole numbers, and is the last unless given.
  {"add": {"id": "ce", "use": "CeliacDisease", "props": {"asset": "celiac_disease", "step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 1, "over": "line"}
"lining", 0 to 3: a healthy lining; a flattened one beside it, both as tall as measured in children in Brazil; the surface left, measured in adults in Finland; less food taken in.
"reaction", 0 to 5: gluten broken down only partly; a piece gets under the lining; the body's own enzyme changes it; a cell shows it to a T cell; other immune cells join in; lining cells die. How pieces get through, and why it starts in one person and not in another, isn't settled: say so.
"differs", 0 to 4: celiac disease; a wheat allergy; sensitivity without celiac disease; how many in Berlin said wheat gave them trouble, and how few had an allergy; when to get help. Celiac disease is an autoimmune disease that a food sets off, and no allergy. Don't call sensitivity imagined, and don't say that gluten is known to cause it.
"who", 0 to 3: of 100 people about 30 carry the genes and 1 of those gets it; children followed because they had them; how common it is, by continent; how many in a US survey didn't know. Never tell someone that they will or won't get it.
"beyond", 0 to 3: blood; bones, teeth and growth; skin, nerves, mouth and having children; how often, in a clinic in Chicago. Most people with signs like these don't have celiac disease, so say it when you list them.
"healing", 0 to 3: damaged while gluten is eaten; a year without it, in three adults; how many had healed, by study, children often sooner; that it is for life. The studies differ, so give more than one.
"gluten", 0 to 3: wheat, barley and rye; what is made from them; oats, which most people with celiac disease seem to tolerate if they are pure, and a few don't; foods with none by nature. It isn't a diet: leave what someone eats to them and those who treat them.
Say of no one that they have or don't have it, and give no way to tell at home. If someone means to stop eating gluten to see whether it helps, tell them that doing so before being tested can hide celiac disease from the tests, so the sources say to be tested first. After eating wheat, sudden swelling of the lips, mouth, throat or tongue, trouble breathing or swallowing, blue, gray or pale skin or lips, sudden confusion, drowsiness or dizziness, fainting or a limp child is an emergency: an ambulance at once.
Scale: in "reaction" everything is far too large. For what an autoimmune disease is, AutoimmuneDisease; for an allergy, Allergy; for how food is taken in, Digestion.
Parts: in "lining" "ce.healthyLining", "ce.fingers", "ce.celiacLining" (from 1), "ce.surface" (from 2), "ce.short" (3); in "reaction" "ce.tissue", "ce.liningCells", "ce.pieces", "ce.enzyme" (from 2), "ce.showingCell" and "ce.helper" (from 3), "ce.antibodies" and "ce.killers" (from 4); in "differs" "ce.celiac", "ce.allergy" (from 1), "ce.sensitivity" (from 2), "ce.berlin" (from 3), "ce.help" (4); in "who" "ce.carriers", "ce.children" (from 1), "ce.byPlace" (from 2), "ce.unaware" (3); in "beyond" "ce.person", "ce.blood", "ce.bones" and "ce.growing" (from 1), "ce.skinSigns", "ce.nerves" and "ce.havingChildren" (from 2), "ce.howOften" (3); in "healing" "ce.lining", "ce.eaten" (0), "ce.regrown" (from 1), "ce.healed" (from 2), "ce.notCured" (3); in "gluten" "ce.wheat", "ce.barley", "ce.rye", "ce.madeOf" (from 1), "ce.oats" (from 2), "ce.noGluten" (3). It names what matters itself: put no label of your own on those.

STROKE
Stroke draws what happens in a stroke. "shows" picks the picture, and "step" brings its parts on in order; left out, it is all there.
  {"add": {"id": "st", "use": "Stroke", "props": {"asset": "stroke", "shows": "minutes", "step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 1, "over": "line"}
Say the one piece of advice whenever a real person may be having these signs, and say it first: call the emergency number at once, even if they go away. It is on the picture at the last step of "signs".
"kinds" is two brains side by side, "step" 0 blood reaches it all; 1 a clot blocks an artery, and what is past it is starved; 2 an artery breaks, and blood presses on the brain; 3 of 100 new strokes in the world, about 65 blocked and 35 bleeds.
"source" is where the clot comes from, on a person cut open, "step" 0 the way from the heart to the brain; 1 a plaque in the neck; 2 a pouch of the heart, as in atrial fibrillation; 3 a small artery deep in the brain, which closes where it is. The clot goes up between steps.
"minutes" is why time matters, "step" 0 just closed; 1 an hour; 2 three hours; 3 ten hours; 4 the blood back after one hour instead. The nerve cells, 1.9 million a minute, are an estimate for a typical large stroke, and the bars were measured in 65 people. How fast it goes differs widely, and nobody can tell from outside. Never say that some time is safe to wait.
"signs" is the left half of the brain beside the signs, "step" 0 face; 1 arm; 2 speech; 3 balance and eyes; 4 call.
"sides" is why they are on one side, a person facing you, "step" 0 the fibers cross; 1 a stroke in the left half, the right side weak; 2 the other way. Left and right are the person's own.
"tia" is a blockage that clears, "step" 0 before; 1 blocked; 2 gone, often within minutes; 3 what can follow: of 1,000 people 24 had a stroke within 2 days and 23 more within 90. Not a small matter but a warning.
"hospital" is the care, "step" 0 the scan, since the two kinds need opposite care; 1 a drug that helps to dissolve the clot; 2 a tube that pulls it out; 3 care for a bleed. Give no dose, and don't say who can have which: that is for the people treating them.
"recovery" is the brain from above and a curve of the usual shape, "step" 0 the first days; 1 the first weeks, places near and in the other half busier; 2 after about 3 months, slower. Say how much comes back differs from person to person, and forecast it for no one.
Heat stroke is something else, and isn't drawn here. How a plaque grows and breaks, "atherosclerosis"; the arteries themselves, the figures "neck_arteries" and "brain_arteries".
Parts: in "kinds" "st.blocked", "st.bleed", "st.hundred", and from its step "st.clot", "st.starved", "st.lost", "st.leaked"; in "source" "st.person", "st.neck", "st.heartRoom", "st.smallArtery"; in "minutes" "st.timed", "st.cells", "st.speeds"; in "signs" "st.map", "st.faceSign", "st.armSign", "st.speechSign", "st.balanceSign", "st.eyesSign", "st.call"; in "sides" "st.facing", "st.leftStroke", "st.rightStroke"; in "tia" "st.brief", "st.signsNow", "st.after"; in "hospital" "st.scanBlocked", "st.scanBleed", "st.dissolves", "st.pullsOut", "st.bleedCare"; in "recovery" "st.fromAbove", "st.scar", "st.near", "st.far", "st.way".

CONCUSSION
Concussion draws what a concussion is. Say the idea first: a knock moves the skull, the brain follows late and bends, and for days after its nerve cells are short of energy, though nothing looks broken. "shows" picks the picture and "step" goes through it, at rest on whole numbers; left out, it is all there.
  {"add": {"id": "cn", "use": "Concussion", "props": {"asset": "concussion", "step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 3, "over": "line"}
"knock" (as it comes) moves by one number, the head, the skull, the fluid, the brain and its nerve fibers together, so animate it straight through: 0 at rest, 0.5 the ball touches, 1 the skull has moved and the brain is late, 2 it swings back, 3 at rest, looking as before.
"cells", 0 potassium inside a nerve fiber; 1 it pours out; 2 pumps put it back, which takes energy, while less blood comes.
"days", 0 sugar the brain uses, in rats; 1 blood flow and a sign of the cells' energy, in athletes; 2 their symptoms, gone before that sign was back.
"signs", 0 how it can feel; 1 how many pass out, about 5 of 100 in one study of high school athletes; 2 symptoms that start later.
"help", 0 the signs to call an ambulance for; 1 more for a baby or young child; 2 when to get advice soon.
"recovery", 0 high school athletes; 1 children seen in emergency; 2 adults seen at trauma centers. How long it takes depends on who was asked, so name the group with each number, and don't set one against another.
"again", 0 mice; 1 college football players; 2 the sudden swelling often called second impact syndrome, which is very rare, and whose cause is debated. "years", 0 donated brains with CTE; 1 studies of former athletes; 2 what isn't known yet. "scan", 0 why it looks the same; 1 what a scan is for; 2 how often it finds an injury.
If someone may have been hurt now, start with "help" at 0 and say its list before anything else: any one of these after a knock to the head means calling an ambulance: knocked out and not woken up; can't stay awake or keep their eyes open; a seizure; a fall from over 1 meter or 5 stairs; a knock at high speed; trouble seeing or hearing; new numbness or weakness; trouble walking, balancing, speaking, understanding or writing; clear fluid from the ears or nose; blood from the ears or a bruise behind them; a black eye with no knock to it; something in the wound or a dent in the head; acting differently; throwing up again and again; pupils of different sizes; confusion that doesn't go away. Under 1 year old, also a bruise, swelling or large cut on the head. Under 5, get advice by phone.
Beyond that list give no advice: not whether it is a concussion, when to go back to sport, school or driving, or what to take, and no test to do at home. Say what was seen in rats, mice or a dish as that. Of many knocks over years, say both halves: CTE was in most of the brains donated, and donated brains can't show how common it is.
Simplified: the movement is drawn far larger than life, and the lines on the brain are there to show it bend.
A stroke is Stroke's; the pain of a migraine, Migraine's; how a memory is made, Memory's.
Parts: "knock" "cn.person", "cn.bone", "cn.cushion", "cn.bends", "cn.fibers", "cn.ball" (until 1); "cells" "cn.nerveCell", "cn.salt", "cn.pumps", "cn.needs", "cn.arrives" (2); "days" "cn.sugar", "cn.flow", "cn.marker" (from 1), "cn.felt" (2); "signs" "cn.feelings" (0), "cn.awake" (from 1), "cn.later" (2); "help" "cn.emergency", "cn.child", "cn.soon"; "recovery" "cn.athletes", "cn.children", "cn.adults"; "again" "cn.mice", "cn.players", "cn.swelling"; "years" "cn.donated", "cn.reviewed", "cn.unknown"; "scan" "cn.alike", "cn.bleeding", "cn.crack" (from 1), "cn.found" (2). It labels itself.

SEIZURES AND EPILEPSY
If someone may be having a seizure now, say this first, before any picture: keep them safe and cushion the head, look at a clock, don't hold them down, put nothing in the mouth, and turn them on their side when the shaking stops. Say to call the emergency number if it lasts more than 5 minutes, is their first, is followed by another, happens in water, or if they don't wake up, are hurt or can't breathe well; and, if the shaking has stopped and they aren't breathing normally, to call and start CPR. Then draw.
Seizures draws what to do, what a seizure is, and epilepsy. "shows" is "act" (as it comes), "fires", "kinds", "once", "who", "found", "treated", "living" or "rare"; "step" goes through each, a line to a step.
  {"add": {"id": "sz", "use": "Seizures", "props": {"asset": "epilepsy", "step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 1, "over": "line"}
Nothing here flashes, because someone who watches may have seizures from light. Keep it so: a step goes forward over a whole line, never back and forth, and nothing else in the scene flashes, pulses or blinks beside it. Don't pulse or flash its parts.
"act", 0 to 3: what to do, in four cards, and when to call. Every word is there at every step; a step only brings out a card's picture.
"fires", 0 to 3: nerve cells taking turns and holding each other back; the hold failing in one place, and the cells there firing together; all over; it stops. The trace under them is the count of the cells drawn that fire. It is a small model, and says so.
"kinds", 0 to 2: in one place (focal); on both sides at once (generalized); a stare, which is one too.
"once", 0 to 2: what can set one off in anyone; what epilepsy is, and how many have it; how many have another. Say early that one seizure isn't epilepsy.
"who", 0 to 2: by age; causes that are known; how many aren't. Nobody brought it on.
"found", 0 to 2: what is put together; an EEG after a first seizure; what it can and can't say.
"treated", 0 to 3: medicine, surgery, a ketogenic diet, vagus nerve stimulation, each with its gain and its harm. Never give one without the other. Name no medicine to take and no dose, and never say to stop one.
"living", 0 to 2: water, driving and what can bring a seizure on; flashing light; the people around, and what goes on.
"rare", 0 to 1: sudden death in epilepsy, that it is rare and what lowers the risk, then how many in a year. Use it only when someone asks about that, and then begin at 0. Otherwise don't show it, and don't offer it.
Every view says when to call the emergency number; say it too. Say of no one that they have epilepsy. Say "someone with epilepsy", never "an epileptic".
Parts: in "act" "sz.now", "sz.keepSafe", "sz.timeIt", "sz.handsOff", "sz.onTheirSide", "sz.whenToCall"; in "fires" "sz.cellsFiring", "sz.holdBack", "sz.trace"; in "kinds" "sz.onePlace", "sz.bothSides" (from 1), "sz.stare" (2); in "once" "sz.setsOff", "sz.epilepsyIs" and "sz.inLife" (from 1), "sz.after" (2); in "who" "sz.byAge", "sz.causesKnown" (from 1), "sz.notKnown" (2); in "found" "sz.together", "sz.eegBetween" (from 1), "sz.can" and "sz.cannot" (2); in "treated" "sz.withMedicine", "sz.withSurgery" (from 1), "sz.withDiet" (from 2), "sz.withDevice" (3); in "living" "sz.bathsAndPools", "sz.atTheWheel", "sz.bringsOn", "sz.flashes" (from 1), "sz.peopleAround" and "sz.goesOn" (2); in "rare" "sz.lowers", "sz.inAYear" (1).
How one nerve cell fires is Neuron's; the ketogenic diet itself, Ketosis's; someone not breathing, CardiacArrest's.

MULTIPLE SCLEROSIS
MultipleSclerosis draws what happens in multiple sclerosis (MS), for someone who may just have been told, or whose relative has. Say the idea first, in plain words: nerve fibers in the brain and spinal cord are wrapped in myelin, which makes their signals fast; in MS immune cells attack it, and the signals slow down or stop. "shows" is "signal" (as it comes), "attack", "cause", "places", "recovery" or "courses".
  {"add": {"id": "ms", "use": "MultipleSclerosis", "props": {"asset": "multiple_sclerosis", "step": {"$": "s"}}}}
  {"animate": "s", "from": 1, "to": 2, "over": "line"}
"signal" is three fibers and one clock, "step" 0 to 3: at rest; all three signals at the place where the lower two lose their myelin; the wrapped one's at the end while the others creep; the second there late, about 2 ms and not 0.2, and the third stopped. The times are worked out from speeds in rats' nerves, 1.1 to 2.3 m/s where bare, 20 to 40 times slower than with myelin. The clock runs at another pace in each step, so let the clock say how long, and not the animation.
"attack" is a small blood vessel over two fibers, "step" 0 to 3: the vessel's wall, a barrier; immune cells crossing; myelin lost and one fiber cut; what is known in people, and what comes from mice. The disease in mice isn't MS: say which one a fact is from.
"cause", "step" 0 to 2: in a study of more than 10 million people in the US military, MS came 32 times as often after infection with Epstein-Barr virus; yet of 1,000 adults more than 900 have had it and about 1 gets MS; and what else raises the risk. The study's authors suggest that the virus is the leading cause, and others hold that this isn't shown yet. Why it starts isn't settled.
"places" is a person cut open from the side, "step" 0 to 4, one place each: the nerve of the eye, the brainstem, the cerebellum, the spinal cord; then what came first in 1,385 people. Say "can": none of it happens to everyone, and other things cause the same signs.
"recovery", "step" 0 to 3: a relapse, an inflamed place where signals stop; the swelling down, and signals through again though late; some myelin put back; other ways used. One of its fibers is cut and stays so.
"courses" is three examples over 30 years, "step" 0 to 3: relapses with recovery, about 85 in 100 at the start; slow worsening later; slow worsening from the start, about 10 to 15 in 100; and fewer relapses with treatment. Treatments lower the number of relapses, some more than others; they don't undo old damage, and how far they hold back slow worsening is still argued about.
Never say how it will go for someone, name no medicine to take or stop, and leave what to do to their medical team. New loss of sight, weakness or numbness needs a doctor soon, whatever its cause.
A whole nerve cell and its signal, "neuron"; T cells at work, "killer_t_cell"; how immune cells answer a germ, "immune_response".
Parts: in "signal" "ms.wrapped", "ms.slowed", "ms.stopped", "ms.speeds"; in "attack" "ms.vessel", "ms.tCells", "ms.clearingCells", "ms.bareFiber", "ms.cutFiber"; in "cause" "ms.without", "ms.after", "ms.thousand"; in "places" "ms.body", "ms.eyeNerve", "ms.brainstem", "ms.cerebellum", "ms.spinalCord", "ms.firstSigns"; in "recovery" "ms.swelling", "ms.mended", "ms.leftBare", "ms.cut", "ms.otherWay"; in "courses" "ms.comesAndGoes", "ms.laterSlow", "ms.slowFromStart", "ms.treated". It names what matters itself: put no label of your own on those.

PARKINSON'S DISEASE
Parkinsons draws what Parkinson's disease is, for someone who has it, for their family, or for anyone who asks. Say the idea first: cells deep in the brain that make dopamine are slowly lost, and movement gets slower and smaller. Be plain and kind: it is different in everyone, it goes slowly, and much can be done to ease it. "shows" is "lost" (as it comes), "where", "gone", "clumps", "signs", "who", "treated" or "years"; "step" goes through each, a line to a step.
  {"add": {"id": "pd", "use": "Parkinsons", "props": {"asset": "parkinsons_disease", "step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 1, "over": "line"}
"lost", 0 to 4: healthy; some cells gone, and nothing shows; about half gone, and movement starts to change; little dopamine; years later. The cells, the dopamine, the walking and the words move together. It is one example, and not how it goes for the person you talk with.
"where", 0 to 3: the midbrain; the substantia nigra; the way up to the striatum; what dopamine does there.
"gone", 0 to 2: how much is gone when signs begin, after death and on scans, and why the numbers differ. Give the range, about 40 to 80 of 100, and not one number.
"clumps", 0 to 2: alpha-synuclein where it belongs; in clumps, or Lewy bodies; what isn't known. Never say that the clumps cause the disease.
"signs", 0 to 3: in movement; that 23 of 100 had no shaking at rest; what isn't movement; what can come years before. All of the last are common, and most people who have them never get Parkinson's: say so whenever you name them.
"who", 0 to 2: by age; a changed gene in 13 of 100; what else is known. For most people the cause isn't known, and nobody brought it on.
"treated", 0 to 3: more dopamine or its likeness; deep brain stimulation, with its gain and its harms; exercise, by a review; that none has been shown to stop the loss of cells yet. Name no medicine to take and no dose.
"years", 0 to 2: how it goes; thinking and memory, in two groups that can't be compared directly; when to get help.
Say of no one that they have or don't have it, and give no test to do at home. If someone's medicines for it were stopped suddenly or cut back and they have a very high fever, are badly confused, or struggle to breathe, that is an emergency: say so first. Severe confusion, seeing or hearing things that aren't there, fainting, vomiting, or urges that are hard to control, with the medicines, are for the doctor right away, and nobody should stop them without the doctor. Signs that may be Parkinson's, that get worse or are new, or care at home that is no longer enough, are reasons to see a doctor.
Scale: the brain and its parts are the figures' own; the cells and the dopamine are drawn far larger. For the basal ganglia themselves, "basal_ganglia"; for a synapse, "synapse"; for memory, Memory; for sleep, Sleep.
Parts: in "lost" "pd.nigraCells", "pd.dopamineGap", "pd.now", "pd.walkingSteps"; in "where" "pd.brainInside", "pd.deepParts" (from 1), "pd.pathway" (from 2), "pd.does" (3); in "gone" "pd.afterDeath", "pd.onScans" (from 1), "pd.range" (2); in "clumps" "pd.nerveCell", "pd.lewyBody" and "pd.known" (from 1), "pd.unknown" (2); in "signs" "pd.person", "pd.movement", "pd.notAll" (from 1), "pd.elsewhere" (from 2), "pd.before" (3); in "who" "pd.byAge", "pd.genes" (from 1), "pd.causes" (2); in "treated" "pd.moreDopamine", "pd.stimulation" (from 1), "pd.exercise" (from 2), "pd.notYet" (3); in "years" "pd.slowly", "pd.thinking" (from 1), "pd.help" (2).

CYSTIC FIBROSIS
CysticFibrosis draws how cystic fibrosis (CF) works, for someone whose child has just been found to have it, or who has it. Say the idea first: CFTR is a door in the surface of cells that lets chloride, half of salt, through; with too little of it working, mucus gets thick and sticky. "shows" is "channel" (as it comes), "debate", "lungs", "body", "sweat", "inherited", "kinds" or "years".
  {"add": {"id": "cf", "use": "CysticFibrosis", "props": {"asset": "cystic_fibrosis", "step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 1, "over": "line"}
"channel", "step" 0 to 3: an airway's cells with CFTR working and with too little; chloride out through the doors, and water after it; mucus on the liquid; mucus swept along, or stuck.
"debate", 0 to 3: how the liquid goes wrong isn't settled. Too little of it, seen with human airway cells in a dish; mucus that won't come loose from its glands, seen in newborn pigs; or both; and whether it is too acid, which it was in newborn pigs and wasn't in children. Always say which animal, or people, a fact is from.
"lungs", 0 to 3, one airway over time: mucus stays, germs stay with it, inflammation, and a widened, damaged airway.
"body", 0 to 4: the lungs, the pancreas, the gut, the sweat glands, the vas deferens.
"sweat", 0 to 3, is where explanations go wrong. A sweat gland's coil makes salty sweat, and on the way up its duct takes the salt back in, through CFTR. With too little CFTR the salt stays in the sweat. So chloride goes out by this door in an airway, and in by it in a sweat duct.
"inherited", 0 to 3: two carriers, what each egg or sperm gets, four pairs each as likely, and what that doesn't tell. 1 in 4 is each child's chance when both parents are carriers. Never work out anybody's own odds: a genetic counselor can.
"kinds", 0 to 5: CFTR working; none made; made and lost on the way, as with F508del; there but shut; too narrow, or too few; and what modulators can do for each. Modulators are medicines that act on CFTR itself; they don't suit every change, and don't undo old damage. Name no medicine.
"years", 0 to 3: the age that half live past, 4 to 5 years in the US in 1954 and 66 in the UK for 2020 to 2024, by its CF registry; then what a median says and leaves out. It is a prediction for a whole group if death rates stay as they are, and never one person's.
Say of no one how it will go, and leave what to do to their CF team. One airway's wall, or asthma, "airway_wall"; a cross of any gene, "inheritance"; a sweat gland in the skin, "skin_layers".
Parts: in "channel" and "sweat" "cf.working", "cf.few"; in "sweat" "cf.twoWays"; in "debate" "cf.littleLiquid", "cf.tiedMucus", "cf.concentrated"; in "lungs" "cf.airway", "cf.scans"; in "body" "cf.person", "cf.lungs", "cf.pancreas", "cf.gut", "cf.sweatGlands", "cf.vasDeferens"; in "inherited" "cf.oneParent", "cf.otherParent", "cf.eggsAndSperm", "cf.children"; in "kinds" "cf.working", "cf.noneMade", "cf.lost", "cf.shut", "cf.narrow", "cf.tooFew"; in "years" "cf.inTheUs", "cf.inTheUk", "cf.hundred". It names what matters itself: put no label of your own on those.

SEPSIS
Sepsis draws what makes sepsis different from an infection: a person, the blood vessels one tree from the heart, and the lungs, the heart, the kidneys and the brain at their places. Beside it is one small vessel up close, its usual width dashed on each side, and under it the fluid in the blood vessels and the blood pressure, each a share of usual. "course", at rest on whole numbers: 0 an infection in one place, here a lung, a few plain generic germs; 1 there the response helps: the small vessels widen and let fluid and white cells out to the germs, the rest of the body as it was; 2 in sepsis the response spreads through the blood, and vessels far from any germ widen too, here one in a kidney, white cells sticking to its wall; 3 fluid leaks out through their opened walls, the tissue swells, and the blood pressure falls; 4 small clots block some small vessels; 5 the brain, the lungs, the heart and the kidneys get too little blood, named for signs a health service lists, the close-up left quiet. Each step names only what is new.
  {"add": {"id": "sp", "use": "Sepsis", "props": {"asset": "sepsis", "course": {"$": "c"}}}}
  {"animate": "c", "from": 1, "to": 3, "over": "line"}
What is drawn is counted, and say it is simplified: each vessel is drawn as wide as it is; a vessel's resistance goes as one over its width to the fourth, so the tree's resistance is taken as one over the mean of the widths to the fourth; and the pressure is the heart's output times that resistance, the output taken to follow the fluid left in the vessels. Every vessel 10% wider and a tenth of the fluid gone bring the pressure to about 61% of usual; a response in one place barely moves it. In life the heart beats faster and makes up some of it.
Sepsis is an emergency. Keep it calm and plain: no odds, no blame, no kind of germ and nothing of how one spreads or is grown. If asked what to look for, give the signs only as a named health service lists them; the NHS, for an adult or a child of 5 or over: breathing very fast; confused, slurred speech or not making sense; blue, pale or blotchy skin; a very high or very low temperature, feeling hot or cold to the touch, or shivery; a rash that does not fade when pressed. Say that anyone who may have sepsis needs help at once: call the emergency number, 911 in the US or 999 in the UK, or go to an emergency department. Not drawn, and say so if asked: treatments, and how a particular germ causes it.
Parts: "sp.person", "sp.lungs", "sp.heart", "sp.kidneys", "sp.brain", "sp.smallVessels", "sp.infection", "sp.closeUp", "sp.vessel", "sp.usualWidth", "sp.whiteCells", "sp.fluidShare", "sp.pressure"; "sp.germs" (0 and 1); "sp.fluid" (3 to 5); "sp.clot" (4 and 5).

GENES
DNA's letters make a protein in two steps: a gene is read into RNA, and a ribosome reads the RNA. Dna draws the first and Ribosome the second, each from a "sequence" you can change; all else follows from its letters, so nothing can be drawn mispaired. "dna" and "ribosome" both have the start of the gene for one of hemoglobin's chains. For a twisted ladder that is no particular DNA, or one to cut, mark or turn by hand, use Helix (figures/3d).
Dna draws one stretch, 12 to 60 pairs, "sequence" being its coding strand from 5' to 3'. At rest it is a double helix: right-handed, 10.5 pairs a turn, A with T and C with G. "grooves": true marks its two grooves, the wide ("majorGroove") and the narrow ("minorGroove"). Three counts run from 0 to 1, one at a time:
- "unwind" untwists it to a ladder, where its letters, its hydrogen bonds (two between A and T, three between G and C) and its strands' opposite directions read best. "spin" turns it in degrees, at rest.
- "copy": helicase parts the strands from the left, and DNA polymerase builds on each, only ever from 5' to 3'. One new strand, the leading, follows the fork in one piece. The other, the lagging, is made backward in pieces, the Okazaki fragments, each begun by primase with a primer of RNA, its primer then replaced and its ends joined by ligase. At 1 there are two helices, each half old and half new. 0.45 shows both strands under way; primase and ligase come and go.
- "read": RNA polymerase opens the helix at "gene" ([from, to] in letters), and builds an RNA along the template strand, so the RNA says what the coding strand says with U for T. The helix closes behind it, and at 1 the RNA is free.
  {"add": {"id": "d", "use": "Dna", "props": {"asset": "dna"}}}
  {"set": "d", "props": {"copy": {"$": "n"}}, "at": "copies"}
  {"animate": "n", "from": 0, "to": 0.45, "at": "parts", "over": "line", "ease": "linear"}
Ribosome reads "sequence", RNA from its start codon AUG, 3 to 14 codons. "translate" counts codons: 0 the RNA alone, 1 the first transfer RNA in and the two halves closed on it, then one amino acid more at each whole number, named by its short name. Within a step the next transfer RNA comes in (by 0.36), the chain passes to its amino acid (0.5), the ribosome moves on three letters (0.9), and the empty one leaves. The last step is the stop codon, where a release factor comes and the protein is let go.
  {"add": {"id": "r", "use": "Ribosome", "props": {"asset": "ribosome", "translate": {"$": "k"}}}}
  {"animate": "k", "from": 1, "to": 2, "at": "next", "over": "line", "ease": "linear"}
To show a mutation, change a letter. The seventh codon's GAG to GUG puts Val where Glu was, which is sickle cell disease; GAA still says Glu, and UAG ends the protein there. Draw the two ribosomes one over the other, both at their last step.
Pcr draws how one stretch of DNA is copied over and over in a tube, the polymerase chain reaction. "step" counts 0 to 9, at rest on whole numbers, three steps to a cycle and three cycles: the tube is heated to 95 °C and the strands part; it is cooled to 55 and a primer, a short piece of made DNA, pairs at each end of the target, one to each strand; it is warmed to 72 and DNA polymerase builds on from each primer. So 0 is one pair of strands, and 3, 6 and 9 end the cycles with 2, 4 and 8.
  {"add": {"id": "p", "use": "Pcr", "props": {"asset": "pcr", "step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 1, "at": "heated", "over": "line"}
Say what is missed. A new strand begins at its primer but runs on to the end of the strand it is built on, so the first copies are too long. A pair that is the target alone, both strands, first comes of the third cycle: 2 of the 8, ringed at 9 ("copies"). From there they outrun the rest: after n cycles all but 2n of the 2^n pairs, and 2^30 is over a billion. And the heat that parts DNA ruins most polymerases, so PCR uses one from a bacterium of hot springs, Taq: the same molecules are there all through and work again each cycle. A PCR test asks whether its primers find their place: if what they match isn't there, nothing is copied.
Scale: the helix is to scale, 2 nanometers across. Nothing that works on it is: each protein covers far more of it, a bubble of 12 to 14 pairs is drawn 12, and an Okazaki fragment is 100 to 200 letters in a person and 1,000 to 2,000 in a bacterium, drawn 9. A ribosome is 25 to 30 nanometers across, so its RNA and transfer RNAs are drawn several times too large in it. "ribosome" has the first 8 codons of 147 and then a stop, put there to show one: say so. DNA is copied at about 100 letters a second in a person, and a bacterium's ribosome joins about 20 amino acids a second. In "pcr" a primer is drawn 5 letters and is 18 to 24, the target 21 and is usually 100 to 10,000; the first new strands run on far past the stretch shown; and a tube holds billions of each thing, with 25 to 40 cycles.
Parts: "d.backbone" ("d.codingStrand", "d.templateStrand"), "d.basePairs" ("d.adenine", "d.thymine", "d.guanine", "d.cytosine"); unwound "d.hydrogenBonds"; with "grooves" "d.majorGroove", "d.minorGroove"; copying "d.helicase", "d.polymerase", "d.leadingStrand", "d.laggingStrand", "d.okazakiFragments", "d.primers", "d.primase", "d.ligase"; reading "d.gene", "d.rnaPolymerase", "d.messengerRna", "d.uracil". "r.largeSubunit", "r.smallSubunit", "r.sites", "r.messengerRna", "r.codons", "r.startCodon", "r.stopCodon", "r.transferRna", "r.anticodons", "r.aminoAcids" (one not yet joined), "r.protein", "r.releaseFactor"; "p.dna", "p.target", "p.primers" (from 2), "p.newStrands" (from 3), "p.copies" (9), "p.polymerase", "p.basePairs", "p.thermometer". The ends, 5' and 3', are written on both already. Anchors: "d.at" where it is being copied or read, "d.start" and "d.end" of the gene; "r.ribosome", "r.exit", "r.codon".

SPLICING
Splicing draws how a gene's copy in RNA is cut down to its mRNA. At the top is the gene, in DNA; under it one copy in RNA, exons rose, thick and numbered, introns a thin gray line. The lower half is what the step is about. "course", at rest on whole numbers: 0 the copy whole, its exons and introns named, how many letters long each is, and the same copy with every letter as wide as the next; 1 the first intron about three times larger, the spliceosome around it, U1 on its start (GU) and U2 on its branch point (an A); 2 U1 gone, the intron cut from the exon before it and its start joined to the A, a loop with a tail; 3 the exons joined and the loop let go, the spliceosome come apart; 4 every intron cut out so, the copy whole with a line from each exon to the next one kept, and under it the mRNA and its protein; 5 another copy of the same gene under that, exon 3 faint and passed over, its mRNA and its protein.
  {"add": {"id": "spl", "use": "Splicing", "props": {"asset": "rna_splicing", "course": {"$": "c"}}}}
  {"animate": "c", "from": 0, "to": 1, "over": "line"}
It writes its own titles, names and numbers, so give it the frame and don't label it again.
What is drawn is counted: each exon is as long as it is (120, 90, 60 and 150 letters), and an mRNA is the exons kept, in order, end to end: 420 letters and about 140 amino acids, or 360 and about 120 without exon 3. Each bead of protein is 10 amino acids, under the 30 letters it is read from. Say that it is simplified and the lengths an example: real introns are often far longer than the exons (a median near 1,500 letters in human genes that code for proteins), so they are drawn short and broken; the spliceosome is many parts, of which two are drawn by name; every letter of an exon is read here, where a real mRNA has ends that aren't, a cap and a tail; and more than 90 of 100 human genes that code for proteins can be spliced in more than one way, of which an exon skipped is one.
How the copy is made is Dna's ("read"), and how an mRNA is read into a protein is Ribosome's; hand over to them. Nothing here is about editing a gene or designing or making a sequence.
Parts: "spl.dna", "spl.copyOne", "spl.exons"; "spl.toScale" (0); "spl.introns" (0 to 3); "spl.closeUp", "spl.spliceSites", "spl.branchPoint" (1 to 3); "spl.spliceosome", "spl.u2" (1 and 2); "spl.u1" (1); "spl.wayOne", "spl.proteinOne" (4 and 5); "spl.wayTwo", "spl.mrnaTwo", "spl.proteinTwo" (5).
THE LAC OPERON
LacOperon draws how E. coli switches its genes for using lactose on and off, and four cases: glucose or none, by lactose or none. Along the middle is its DNA, with CAP's place, the promoter, the operator and the genes lacZ, lacY and lacA; over it the cell and the sugars outside; under it the mRNA and a table of the four cases, its pointer on the one drawn. "course" moves among them, at rest on whole numbers: 0 glucose and no lactose, the repressor on the operator, a trace of mRNA; 1 neither sugar, CAP on the DNA with cAMP but the repressor still in the way, a trace; 2 lactose arriving: the first gets in by the trace of permease made while off, the enzyme changes some to allolactose, and that takes the repressor off; 3 lactose alone, a lot, one mRNA for all three genes; 4 both sugars, a little.
  {"add": {"id": "lac", "use": "LacOperon", "props": {"asset": "lac_operon", "course": {"$": "c"}}}}
  {"animate": "c", "from": 1, "to": 3, "over": "line"}
It writes its own titles, names, table and key, so give it the frame and don't label it again. To compare two cases, go from one whole number to another; it can start at any.
Say what is missed. CAP on the DNA isn't enough: with no lactose the genes stay off, glucose or not. Off is never quite off: a cell had 0 to 10 permeases in one study (Choi and others 2008), and that trace lets the first lactose in; a cell with none waits. It is allolactose that binds the repressor, not lactose.
Hedge the case of both sugars. Glucose keeps most of the lactose out, so the repressor is off only now and then. Less cAMP and so less CAP is the reason many books give, and draw the repressor off; but one study found cAMP no lower on glucose than on lactose, and that glucose had no effect once the repressor was gone (Inada and others 1996). How much each does is still studied. What lacA is for isn't clear.
The mRNA drawn is a sketch, not measured; say so. Measured: 3,000 to 6,000 molecules of the enzyme's protein in a cell fully switched on (Julou and others 2020). It is about a bacterium, E. coli: for a person who can't digest milk it is "lactase", another subject. How a gene is read is Dna's and how a protein is built is Ribosome's.
Parts: "lac.dna", "lac.promoter", "lac.operator", "lac.lacZ", "lac.lacY", "lac.lacA", "lac.repressor", "lac.cap", "lac.camp", "lac.polymerase", "lac.mrna", "lac.enzyme", "lac.permease", "lac.membrane", "lac.table".

INHERITANCE
Inheritance draws how a trait passes from two parents to a child, as a Punnett square that comes out of the cells. Each parent is a cell with one pair of the chromosome that carries the gene, one copy from each of its own parents; the mother's copies are in one color and the father's in the other, as germ_cell's are. "cross" goes through it, at rest on whole numbers: 0 the parents; 1 the pair parted as eggs and sperm are made, one copy to each, the eggs down the left and the sperm across the top; 2 the square, in each box the child that egg and that sperm make, one copy from each; 3 what each child shows; 4 a family, each child one box, drawn by chance.
  {"add": {"id": "in", "use": "Inheritance", "props": {"asset": "inheritance", "cross": {"$": "c"}}}}
  {"animate": "c", "from": 0, "to": 1, "at": "parted", "over": "line"}
"mother" and "father" give each parent's two alleles, ["A", "a"] unless given, written as a square writes them and banded on the copy. An allele that makes a working product is dominant: its band is the product's color, and one copy fills its cell with the product. One that makes nothing working is recessive, banded cream, and shows only where nothing else is made. Those beginning with a capital are dominant unless "dominant" names them. Two dominant alleles both show, as A and B do: "mother": ["A", "O"], "father": ["B", "O"], "dominant": ["A", "B"] is the blood groups, A's product BloodTypes' purple square and B's its teal dot. "dominance": "incomplete" makes each copy give half, so one copy shows half, as a pink snapdragon of red and white.
A carrier has one recessive allele beside a dominant one and shows nothing: its cell is drawn just as one with two dominant copies, and only the band differs. Point to "carriers" at 3, and say so: that is how two parents who show nothing have a child who does, 1 in 4 each time.
Say what people get wrong. 1 in 4 is each child's chance, not one child in every four: each child is a new draw, whatever the others were, so two or none of four may have it, as 4 shows ("family" 1 to 6 children, "seed" another family). Dominant means it shows with one copy, not that it is common or strong: Huntington's disease is dominant and rare, and 1 in 25 people of Northern European descent carries the recessive allele for cystic fibrosis. And most traits, height, skin color and eye color among them, come of many genes and of how a person lives, so don't use eye color as the example of one gene: take a blood group, cystic fibrosis or color blindness.
"on": "X" puts the gene on the X: "father" gives his one allele, ["A"] unless given, his other chromosome a Y, so a son has no second copy and a recessive allele from his mother shows in him ("sons", "daughters"). Red-green color blindness is so: "mother": ["A", "a"], "father": ["A"], and half her sons have it, none of her daughters, and half her daughters carry it. Up to 1 in 12 men have it, and about 1 in 200 women.
"nondisjunction": "mother" (or "father") draws that parent's pair not parting: one egg gets both copies and one none, so a child has three copies, or one. Set "gene": false to count copies. With chromosome 21, three copies is Down syndrome, trisomy 21; most often the extra copy comes from the egg, and more often as the mother is older. One copy of a chromosome other than the X is almost never born. Germ_cell (figures/cells) draws the parting itself in meiosis; this draws what comes of it. Speak plainly and with respect: a person with Down syndrome, never a sufferer or a "Down's child", and nobody's fault.
Scale: one pair of 23 is drawn, with one gene of about 20,000; a parent makes millions of eggs or sperm, half with each copy, drawn as one of each.
Parts: "in.mother", "in.father", "in.nuclei", "in.chromosomes" ("in.maternal", "in.paternal"), "in.alleles" ("in.dominant", "in.recessive"), "in.shown"; from 1 "in.eggs", "in.sperm"; from 2 "in.square", "in.children", "in.genotypes"; at 3 "in.carriers", and on the X "in.sons", "in.daughters"; at 4 "in.family".

CLONING
Cloning draws how Dolly the sheep was cloned: one experiment, in sheep, at the Roslin Institute in 1996. It explains that one experiment, and says nothing about people. Three ewes each gave one thing, and stand above: a Finn Dorset ewe, white-faced, cells of her udder; a Scottish Blackface ewe the egg; another Blackface ewe the womb that carried her. "course" goes through it, at rest on whole numbers, each step in a lens drawn far larger than the sheep: 0 the three ewes; 1 an egg with its own nucleus, and udder cells kept short of food so that they stopped dividing; 2 the egg's own nucleus drawn out with a pipette; 3 one udder cell put beside the empty egg; 4 an electric pulse joins them and starts it dividing; 5 six days on, an early embryo; 6 into the third ewe's womb; 7 Dolly, born a lamb on July 5, 1996.
  {"add": {"id": "dolly", "use": "Cloning", "props": {"asset": "cloning", "course": {"$": "c"}}}}
  {"animate": "c", "from": 1, "to": 2, "at": "out", "over": "line"}
From 4 a dot stands for each of the 277 eggs joined to udder cells: 29 grew into early embryos; put into 13 ewes, they made one pregnancy, and one lamb. Give the count: it is the part people leave out. Her face was the evidence anyone could see: white, as the Finn Dorset's, where a lamb of the Blackface that carried her would have had a black face; point to "dolly.lamb" and "dolly.surrogate".
Say what people get wrong. She wasn't grown from an udder cell alone: its nucleus went into an egg with none of its own, and that egg grew into her. She was born a lamb, as any lamb is, and not an adult. A clone is a twin born later, not the same animal: her nucleus came from the udder cell, and her mitochondria, which have DNA of their own, from the egg, so she was a near copy and not a perfect one; the egg's are the teal specks, and "dolly.dna" says where each came from. On her health: she had arthritis, and was put to sleep at six with tumors in her lungs from a virus of sheep; thirteen cloned sheep, four from the same cells as she, were healthy at seven to nine, with mild osteoarthritis at most, so don't say that cloning made her old early.
Parts: "dolly.eggDonor", "dolly.cellDonor", "dolly.surrogate"; from 1 "dolly.egg", "dolly.eggNucleus", "dolly.udderCell"; from 2 "dolly.pipette"; from 4 "dolly.pulse", "dolly.count"; from 5 "dolly.embryo"; from 6 "dolly.womb"; at 7 "dolly.lamb", "dolly.dna".

PACKING
Chromatin shows how about 2 meters of DNA fit in a nucleus 6 micrometers across. One count, "pack", zooms out stop by stop, at rest on whole numbers, and each stop is to scale, its width given by the bar under it:
0 bare DNA, 2 nanometers thick, beside a core of eight histones; 1 wound on it, 147 letters 1.65 times round, left-handed: a nucleosome, 11 nanometers across, with H1 where the ends come off; 2 nucleosomes joined by linker DNA, like beads on a string; 3 that string folded up close, unevenly; 4 loops of it, each held at its foot by a ring of cohesin; 5 the nucleus, each chromosome in its own place; 6 as the cell divides, loops drawn up on a scaffold of condensin; 7 a whole chromosome, two chromatids held at the centromere.
  {"add": {"id": "ch", "use": "Chromatin", "props": {"asset": "chromatin", "pack": {"$": "k"}}}}
  {"animate": "k", "from": 0, "to": 1, "at": "wound", "over": "line"}
One step a line, and give 0 to 1 a line of its own: there the DNA is seen to wind. From 5 to 6 the view closes in again, so say so. "scaleBar": false leaves the bar out, and then say the size.
Don't say that the string coils into a regular fiber 30 nanometers thick. Older books do, and it can be made in a test tube; looked for inside human cells in 2017, 2023 and 2026 it was not found. What is seen is uneven: a chain 5 to 24 nanometers wide, a loose zigzag, packed closely in some places and loosely in others. Whether some cells have it is still argued. The steps are ways of seeing, not stages a cell goes through: 1 to 5 are all true at once, and only 6 and 7 wait for division.
Scale: each stop is to scale in itself, but its loops hold far less DNA than in life, hundreds of thousands of letters each; condensin and cohesin are shown as plain dots and rings; a slice of the nucleus shows 19 of its 46 chromosomes, in colors that mean nothing but which is which. The chromosome is the largest, 7 micrometers long.
Parts, by stop: "ch.dna", "ch.histones", "ch.linkerHistone" (0.8 to 1); "ch.nucleosomes", "ch.linkerDna" (2); "ch.chain" (3); "ch.loops", "ch.cohesin" (4); "ch.nucleus", "ch.territories" (5); "ch.scaffoldLoops", "ch.condensin" (6); "ch.chromatids", "ch.centromere" (7); "ch.scaleBar". Anchors "middle", "top", "bar". Genes being read are in looser stretches and silent ones in closer: OpenChromatin, below, draws that.
Telomere draws the end of a chromosome: the whole one at the left, its four caps in gold, and one tip letter by letter. It is TTAGGG over and over and no gene, 100 to 1,000 times at each end in a person, and one strand reaches past the other. Three counts; "copy" and "extend" are shown one at a time:
- "copy", 0 to 3, is why it shortens. DNA polymerase can only add on to a strand, so each new piece starts from a primer of RNA. 1 both strands copied; 2 the primers taken out and filled in from the piece next to them, except the last, which has no next piece ("gap"); 3 the other copy, which came out even, trimmed to leave one strand longer, as before. One copy is as it was and the other is shorter ("lost").
- "extend", 0 to 3, is telomerase: an enzyme that carries its own RNA. The RNA pairs with the end and one repeat is built along it, at 1; it moves along and builds another, 2; it leaves, and the other strand is filled in, 3.
- "divisions", 0 to 50, shortens the four caps. Cells grown in a dish lose 50 to 100 letter pairs at each division, and most stop after 50 to 70.
  {"add": {"id": "t", "use": "Telomere", "props": {"asset": "telomere", "copy": {"$": "c"}}}}
  {"animate": "c", "from": 0, "to": 1, "at": "copied", "over": "line"}
Say what is missed: what is lost has no genes in it, which is what telomeres are for. Most body cells have little or no telomerase; cells that make eggs and sperm, and some stem cells, have it, and so do about 9 in 10 tumors, which is part of how they go on dividing. Short telomeres go with age; don't say they are its cause.
Scale: the caps are drawn far too long, since a telomere is less than a ten-thousandth of its chromosome. The long strand reaches 12 letters past the other and in life 75 to 300; a primer is drawn 3 letters, and the last lies 70 to 100 from the end. Left out, so say it if it matters: in life the end is tucked back in a loop and held by proteins, so that it isn't taken for a break.
Parts: "t.chromosome", "t.telomeres", "t.repeats", "t.dna", "t.basePairs"; copying "t.newStrands", "t.primers", "t.gap" (2), "t.lost" (3); "t.telomerase", "t.templateRna". Anchors "tip", "overhang", "telomerase", "repeat".
OpenChromatin draws what packing does to a gene: a nucleus with both kinds of chromatin in it, dark heterochromatin against its edge and pale euchromatin within, and one chain of nucleosomes up close. One count, "open", at rest on whole numbers: 0 all of it closed, and the gene silent; 1 acetyl groups put on the tails of the gene's histones; 2 those nucleosomes let apart, the gene's DNA bare between them; 3 RNA polymerase on it, reading it into RNA. The rest stays closed. Run it back to close the gene again.
  {"add": {"id": "o", "use": "OpenChromatin", "props": {"asset": "euchromatin_and_heterochromatin", "open": {"$": "k"}}}}
  {"animate": "k", "from": 0, "to": 1, "at": "tagged", "over": "line"}
Say what is missed: nearly every cell of a body has the same DNA. A nerve cell and a skin cell differ largely in which of it each keeps open. To come to it from the sizes, show Chromatin at "pack" 5, the nucleus, then 3, the folded chain, and then this. Closed is not locked: some stretches stay closed in every cell, others are opened in some, and a closed gene may still be read a little.
Scale: the close view is to scale, nucleosomes 11 nanometers across and the DNA between them about 50 letters. The nucleus beside it isn't: at the close view's scale it would be about 60 times as wide as it is drawn. Its clumps and threads are signs of the two kinds, not a count. A gene is usually thousands of letters or more, and this one has 7 nucleosomes. Tails and acetyl groups are drawn far too large. Acetyl groups are one of several marks, and other proteins that help to open a gene are left out.
Parts: "o.nucleus", "o.envelope", "o.heterochromatin", "o.euchromatin" (dark until it is open), "o.gene", "o.linkerDna", "o.histoneTails", "o.acetylGroups" (from 1), "o.rnaPolymerase", "o.messengerRna" (3). Anchors "closed", "gene", "reading".

IMMUNITY
Three drawings: Antibody is one antibody up close; ImmuneResponse is how the body comes to make them, and why it is ready the second time; KillerTCell is a killer T cell finding an infected cell and killing it. To explain a vaccine, show Vaccination, over months and years, and the response up close; to say how an antibody knows its germ, show the antibody; for herd immunity, HerdImmunity (both figures/medicines).
The two answers do different work. Antibodies deal with germs outside cells, in the blood and between cells, and can't reach one inside a cell. Killer T cells deal with cells already infected, and can't see a germ outside one. Most infections by a virus call up both.
Antibody draws two heavy chains and two light ones joined in a Y. The tips differ from one antibody to another, three loops of each chain making a site that fits one shape; the rest is alike in all of a class. "class" is "IgG", the commonest in the blood, or "IgM", five of them, made first: each is bonded to the next, at five of a hexagon's six places, and the J chain in the empty place bridges the two beside it. It is not the even five-pointed star of older books. "IgE" is one unit with no hinge, as each of an IgM's is; it is the one in an allergy, held on mast cells, and Allergy draws it there. "bind" from 0 to 1 brings an antigen to each site in turn, and 1 has them all held. The part of the antigen that fits is its epitope.
  {"add": {"id": "ab", "use": "Antibody", "props": {"asset": "antibody"}}}
  {"set": "ab", "props": {"bind": {"$": "n"}}, "at": "holds"}
  {"animate": "n", "from": 0, "to": 1, "at": "holds", "over": "line"}
ImmuneResponse is one count, "respond", at rest on whole numbers: 0 B cells, each with receptors of its own shape; 1 the one that fits the germ holds it, and a helper T cell comes; 2 that cell has divided into many alike; 3 most are plasma cells, letting antibodies go, and a few are memory cells; 4 the germ is gone and the memory cells stay; 5 the germ comes again and they hold it at once; 6 more plasma cells and far more antibody, sooner; 7 gone again, with more memory cells than before. "first": "vaccine" makes the first meeting with the antigens alone, nothing that can multiply; the germ itself comes at 5. Under it a curve shows the antibody in the blood day by day, and a dot where you are; "curve": false leaves it out. One step a line tells it; go over 3 to 4 and 5 to 6 slowly.
  {"add": {"id": "im", "use": "ImmuneResponse", "props": {"asset": "immune_response", "first": "vaccine", "respond": {"$": "k"}}}}
  {"animate": "k", "from": 0, "to": 1, "at": "shot", "over": "line"}
No cell sets out to fit a germ: the B cells are there beforehand, each fitting something, and the germ picks out the one that fits it. Say so, since it is what people get wrong. A vaccine doesn't put antibodies in; the body makes them.
Scale: an antibody is about 10 nanometers across, and its chains are near their size beside each other; an IgM is drawn at half the size of an IgG, and the bonds between its units are many times too long. In the response nothing is to scale: a B cell is hundreds of times as wide as an antibody and has thousands of receptors, where 8 are drawn, a germ is a tenth of a cell or far less, and six B cells stand for hundreds of millions of kinds. The first time, antibody can be measured after about 10 days and is at its most at two to three weeks; the second time it takes a few days. The second is drawn about five times as high and is tens to hundreds of times. The second meeting is drawn at 60 days, and may come years later.
Parts: "ab.bindingSites", "ab.heavyChains", "ab.lightChains", "ab.variableRegions", "ab.disulfideBonds", "ab.sugars"; with "bind" "ab.antigen", "ab.epitope"; an IgM's "ab.jChain". Anchors "site", "site2", "hinge", "stem". "im.bCells", "im.receptors", "im.antigens", "im.pathogen", "im.curve", and at their steps "im.helperTCell" (1), "im.plasmaCells" (3, 6), "im.memoryCells" (from 3), "im.antibodies" (from 3). Anchors "match" (the B cell that fits), "germs", "memory", and on the curve "now", "first", "second".
KillerTCell is one count, "kill", at rest on whole numbers: 0 it reads a healthy cell, and its receptors fit nothing there; 1 they fit a piece of the virus's protein on an infected cell, and the two are pressed together; 2 its granules have opened into the gap, perforin has made pores in the infected cell's membrane, and granzymes have gone in by them; 3 the pores are mended, and the cell shrinks and blebs, its chromatin drawn into clumps; 4 it has broken into apoptotic bodies, and the T cell has let go; 5 the T cell holds the next infected cell.
  {"add": {"id": "kt", "use": "KillerTCell", "props": {"asset": "killer_t_cell", "kill": {"$": "k"}}}}
  {"animate": "k", "from": 0, "to": 1, "at": "finds", "over": "line"}
How it knows: nearly every cell with a nucleus holds up pieces of the proteins it is making on MHC class I molecules, and an infected one holds up some of the virus's among its own. The receptor reads the piece and the molecule that holds it together, so a virus on its own is passed by. The cells look alike from outside but for that.
Say that the cell doesn't burst. Its membrane is whole from first to last, what it holds stays in the pieces, and other cells take those in, which isn't drawn. A cell that burst would let out what was being made in it. The T cell isn't hurt by its own perforin: its membrane's lipids are packed too closely there for it to get in.
Scale: the T cell is to scale beside the others, 8.5 micrometers to 15. The rest is not. The gap is about 15 nanometers and is drawn over a hundred times too wide, with its receptors and MHC molecules as much too large; granzymes and pores are larger still beside them; a virus is drawn more than ten times too large. Eleven MHC molecules stand for thousands, and how many hold a piece of the virus is judged. The pores are mended within 80 seconds, and the rest of the cell's death can take hours; in mice one T cell killed 2 to 16 infected cells a day.
Parts: "kt.killerTCell", "kt.receptors", "kt.cd8", "kt.granules", "kt.healthyCell", "kt.nextCell", "kt.mhc", "kt.ownPeptides", "kt.viralPeptides", "kt.viralParts" (being made inside), "kt.viralParticles" (outside), "kt.nuclei", "kt.chromatin", "kt.mitochondria", and at their steps "kt.infectedCell" (0 to 3), "kt.perforin" (2), "kt.granzymes" (2, 3), "kt.blebs" (3), "kt.apoptoticBodies" (4, 5). Anchors "killer", "contact", "infected", "healthy", "next".

ALLERGY
Allergy draws what an allergy is, in the lining of a nose: pollen, a B cell, a mast cell under the lining, and a small vessel. "allergy" goes through it, at rest on whole numbers: 0 before the allergen has been met; 1 the first meeting, a B cell that fits it holding it, a helper T cell beside it; 2 that B cell's plasma cells making IgE; 3 the IgE on the mast cell, which is armed, and nothing has been felt; 4 the second meeting, the allergen joining one IgE to the next; 5 the mast cell's granules let go, histamine out, and the vessel widened and leaking.
  {"add": {"id": "al", "use": "Allergy", "props": {"asset": "allergy", "allergy": {"$": "a"}}}}
  {"animate": "a", "from": 0, "to": 1, "at": "first", "over": "line"}
The point is 3: nothing happens the first time. Say so there, and that the mast cell can stay armed for months or years. Then say what people get wrong: the allergen is harmless, pollen or a food, and it is the body's answer to it that does the harm; and it is not the first meeting that makes one ill. The IgE is Antibody's "IgE": show it up close with "class": "IgE". "allergic": false is a body that makes no IgE to the allergen: it meets it twice, and nothing happens either time.
Scale: the cells are drawn to about one scale with one another; the IgE are drawn about a hundred times too large to be seen, and the pollen grains far too small (one is larger than a cell). A mast cell holds hundreds of thousands of IgE, of many kinds, and 50 to 200 granules. The first meeting takes weeks and the second minutes. Left out: the cell that first shows the allergen to the helper T cell, and the later swelling, hours after.
Parts: "al.mastCell", "al.granules", "al.receptors", "al.lining", "al.vessel", "al.tissue"; while they are there "al.pollen", "al.allergen", "al.helperTCell", "al.bCell" (to 1), "al.plasmaCells" (from 2), "al.antibodies" (from 2), "al.histamine" (5), "al.leakedFluid" (5). Anchors "mastCell", "receptors".

VACCINES
Vaccination tells a vaccine over months and years, with the cells above and a line of the years under them: the antibody in the blood, the memory cells, and at the end the germ. "vaccinate" goes through it, at rest on whole numbers: 0 before any vaccine, a B cell and a T cell; 1 the first dose, the germ's harmless pieces alone, which can't multiply, antibodies made and the first memory cells left; 2 months on, the antibodies fallen and the memory cells still there; 3 a booster, more antibodies sooner, and more memory cells, from where the memory was; 4 years on, the antibodies low again and the memory cells many; 5 the germ itself, met at once, its line staying under the dashed one above which one is ill, and gone. "vaccinated": false is one never vaccinated: nothing happens until 5, and then the germ goes over that line before the first antibodies come.
  {"add": {"id": "vx", "use": "Vaccination", "props": {"asset": "vaccination", "vaccinate": {"$": "v"}}}}
  {"animate": "v", "from": 0, "to": 1, "at": "first", "over": "line"}
Say what people get wrong as you go. A vaccine is not a dose of the disease: it is pieces of the germ, or the germ killed or weakened, and the drawing has no germ until 5. Immunity is not the antibodies alone: they fall within months, at 2 and 4, and the memory cells are what stays, for years to decades. A booster raises the memory from where it was, and doesn't start again: at 3 the line rises from the memory left, higher and sooner than at 1. For the germ met with and without the vaccine, two nodes on one param, "vaccinated" true and false. For the response up close, ImmuneResponse with "first": "vaccine" (figures/immunity).
Scale: months and years are drawn shorter than the weeks around each dose, and the line is broken where they pass; the curves' shapes are judged, and the antibodies and germs are drawn hundreds of times too large beside the cells. Protection takes a week or two after a dose.
Parts: "vx.bCell", "vx.tCell", "vx.timeline", "vx.illness", "vx.antibodyLevel", "vx.memoryLevel"; while they are there "vx.vaccine" (1 and 3), "vx.antibodies", "vx.memoryCells" and "vx.memoryTCells" (from 1), "vx.germs" and "vx.germLevel" (toward 5). Anchors "firstDose", "booster", "germMet", "illness".

HerdImmunity is a crowd, one person ill in the middle, each person meeting those beside them. "spread" counts the times the germ is passed on, 0 to 5: each time it reaches those beside the ill who aren't vaccinated, and stops at those who are. "vaccinated" is the share of the crowd vaccinated, 0 to 1, 0.8 unless given. Two babies, too young for a vaccine, stand at the corners. With most vaccinated the germ finds no way to them, and that is herd immunity: who the germ can reach, not anyone's own defense. With "vaccinated": 0 it reaches everyone.
  {"add": {"id": "hd", "use": "HerdImmunity", "props": {"asset": "herd_immunity", "spread": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 5, "at": "first", "over": "line"}
For a comparison, two nodes on one param, "vaccinated" 0.2 and 0.9. Say that it doesn't help the one already ill, who stays ill at every count, and that how large a share is enough depends on the germ, 1 - 1/R0 of the crowd where R0 is how many one person infects in a crowd with no immunity: about 92 to 95 in a hundred for measles. Who is vaccinated is one fixed order, not chosen; a real crowd mixes far more than neighbors do. For how many are sick day by day, R0, and what flattens the curve, Epidemic (figures/viruses).
Parts: "hd.firstCase", "hd.contacts", "hd.babies"; while they are there "hd.immune", "hd.susceptible", "hd.infected", "hd.passed", "hd.blocked". Anchors "firstCase", "babies".

ANTIBIOTICS
Antibiotic draws a rod-shaped bacterium, as Cell draws one, beside an adenovirus, one of the viruses of colds, as Virus draws it, their parts kept, and an antibiotic coming to both. "act" goes through it, at rest on whole numbers: 0 the two alone, the bacterium making proteins at its ribosomes; 1 the antibiotic comes; 2 it binds what it acts on, in the bacterium only; 3 the bacterium fails; 4 it bursts, or it makes nothing and can't grow. "drug" is "penicillin", the family amoxicillin is in, which stops the wall being built, so the wall gives way, the membrane bulges through its gaps and the cell bursts; or "tetracycline", which sits on the ribosomes, so no protein is made. The virus is the same at every count: it has no wall and no ribosomes of its own, and is copied inside a cell it infects, by that cell's ribosomes, which the drug doesn't bind. So an antibiotic does nothing for a cold, which is a virus.
  {"add": {"id": "ab", "use": "Antibiotic", "props": {"asset": "antibiotic", "act": {"$": "a"}}}}
  {"animate": "a", "from": 0, "to": 4, "at": "first", "over": "line"}
For the two drugs side by side, two nodes on one param, "drug" "penicillin" and "tetracycline". Scale: the virus is drawn about ten times too large beside the bacterium, and the drug's molecules thousands of times too large. A penicillin kills a bacterium as it grows; a tetracycline only stops it, and the body's defenses clear it.
Parts: "ab.bacterium", "ab.wall", "ab.outerMembrane", "ab.membrane", "ab.ribosomes", "ab.nucleoid", "ab.adenovirus", "ab.capsid"; while they are there "ab.drug" (from 1), "ab.proteins" (until the drug stops them), "ab.bulge" and "ab.spilled" (a penicillin's, toward 4).

AntibioticResistance is an infection of rod-shaped bacteria, drawn small in the colors Cell gives one, under a course of an antibiotic, its doses as pills below: most easily killed, some hardier and darker, and two with a resistance gene, a red ring on a plasmid. "course" goes through it: 0 the infection; 1 the first days, the easily killed dead; 2 the course's last days, the hardier dead too, and only those with the gene left; 3 those left multiply, their offspring with the gene; 4 the same antibiotic again, which those with the gene live through, so it fails. "stopped": true stops the first course after its first days, pills left in the pack: the hardier are left alive and grow back with the rest, and the next course has them to kill too.
  {"add": {"id": "rs", "use": "AntibioticResistance", "props": {"asset": "antibiotic_resistance", "course": {"$": "c"}}}}
  {"animate": "c", "from": 0, "to": 4, "at": "first", "over": "line"}
Say what people get wrong as you go. It is the bacteria that become resistant, never the person: the gene is in them, passes to their offspring, and on a plasmid from one bacterium to another. An antibiotic does nothing for a cold, and one taken for a cold only gives the bacteria in the body a course to resist. Stopping a course early leaves the hardier alive to grow back; whether that breeds resistance is debated, and for many infections, once a person is better, there is little evidence it does, while some need a long course whatever. Say to take a course as it was prescribed. Here the two with the gene live through any course; in a body its defenses often clear the few left, and it is where they don't that they multiply.
Parts: "rs.course"; while they are there "rs.susceptible", "rs.hardier", "rs.resistant", "rs.resistanceGenes", "rs.dead", "rs.drug", and "rs.nextCourse" (from 3).

BLOOD TYPES
Three drawings: BloodTypes is what a type is; Transfusion is one person's blood given to another; RhPregnancy is why Rh matters the second time. An A sugar is a square and a B sugar a dot in all three, and each antibody's tips are the color of what it holds.
BloodTypes draws the blood of A, B, AB and O side by side, a red cell of each in its plasma, and under it the cell's chain of sugars close up. "layers" goes through it, at rest on whole numbers: 0 the chain every red cell has, so all four look alike; 1 the last sugar, A's, B's, both or neither, which is the type; 2 the plasma's antibodies, each against the sugars its own cells lack; 3 the RhD protein, which makes each of them positive. It is 2 unless given. "types": ["O"] draws one, or any of them in your order.
  {"add": {"id": "bt", "use": "BloodTypes", "props": {"asset": "blood_types", "layers": {"$": "l"}}}}
  {"animate": "l", "from": 0, "to": 1, "at": "sugar", "over": "line"}
Say what people get wrong. A type isn't something dissolved in the blood: it is sugars on the red cell, while the plasma holds the antibodies. Nobody needs to have been given blood to have them: they are made in the first years of life, against like sugars on food and microbes. And positive or negative is another thing altogether, a protein and not a sugar, with no antibody against it in anyone who hasn't met it.
Transfusion draws the bag, the receiver and a vessel of the receiver's, with "donor" and "receiver" any of the eight types ("O-" to "AB+"). "transfuse" goes through it, at rest on whole numbers: 0 the receiver's own blood; 1 the donor's red cells in, a lighter red; 2 the receiver's antibodies hold to the donor's cells, if they fit; 3 those cells clumped, since an IgM holds one cell with one of its five Ys and the next with another; 4 burst, their hemoglobin loose in the plasma. Where the two match, nothing happens after 1, and that is the point to show.
  {"add": {"id": "tr", "use": "Transfusion", "props": {"asset": "blood_transfusion", "donor": "B+", "receiver": "A+", "transfuse": {"$": "t"}}}}
  {"animate": "t", "from": 0, "to": 1, "at": "given", "over": "line"}
Say whose cells and whose antibodies: it is the donor's cells that clump and burst, and the receiver's own antibodies that do it, while the receiver's own cells are left alone. "give": "plasma" turns it about: the antibodies come in from the donor, and the cells in danger are the receiver's. So O negative red cells can go to anyone, having neither sugar and no RhD, but O plasma only to O; and AB plasma, with neither antibody, can go to anyone. Show it with two nodes on one param, "give" red cells and plasma, from one donor. In life plasma is diluted, so few of the cells are reached, as drawn. Say too that a hospital matches the type and tests the two bloods together; O negative is for when there is no time.
An Rh negative receiver given positive cells is drawn unharmed, since a first time there is no anti-D. They may make it in the weeks after, so Rh is matched as well; RhPregnancy shows what comes of it.
RhPregnancy draws an Rh negative mother's blood over her Rh positive baby's, the placenta between them, and below a line of the anti-D she has made, along two pregnancies. "course" goes through it, at rest on whole numbers: 0 the first pregnancy, the bloods apart; 1 the birth, when some of the baby's cells get into her blood; 2 weeks after, when she has made anti-D and memory cells, and the baby is born and safe; 3 a second pregnancy, the memory cells making far more, sooner; 4 the anti-D crossing the placenta and holding to the second baby's cells; 5 those cells broken up. "injection": true gives her anti-D at the birth, so that her own body never learns to make it, and the second baby is unharmed.
  {"add": {"id": "rh", "use": "RhPregnancy", "props": {"asset": "rh_pregnancy", "course": {"$": "c"}}}}
  {"animate": "c", "from": 0, "to": 1, "at": "birth", "over": "line"}
Say why the second and not the first: anti-A and anti-B are there from early in life, and anti-D only after meeting RhD. It is the same two meetings as an allergy's (figures/immunity). It takes a negative mother and a positive baby, and even then happens to about 16 in 100 without the injection, and to fewer than 1 in 1,000 with it. The injection is given at about 28 weeks and again within three days of a birth; only the one at the birth is drawn. Anti-A and anti-B are mostly IgM, which is too large to cross the placenta; anti-D is IgG, which crosses.
Scale: sugars, proteins and antibodies are drawn hundreds of times too large beside the cells, and a few stand for a great many. Weeks and months are not drawn evenly. What opens a held cell, a set of the plasma's proteins called complement, is left out.
Parts: "bt.redCells", "bt.sharedSugars", "bt.plasma", "bt.closeUp", "bt.names" ("names": false leaves them out); while they are there "bt.aSugars" and "bt.bSugars" (from 1), "bt.antiA" and "bt.antiB" (from 2), "bt.rhD" (3). Anchors "typeA", "typeB", "typeAB", "typeO". "tr.bag", "tr.receiver", "tr.ownCells", "tr.ownSugars", "tr.antibodies", "tr.plasma", "tr.vesselWall", "tr.rhD"; while they are there "tr.donorCells" and "tr.donorSugars" (from 1), "tr.donorAntibodies" (plasma given), "tr.burstCells" and "tr.hemoglobin" (4). Anchor "clump" (3). "rh.mothersBlood", "rh.mothersCells", "rh.timeline", "rh.antibodyLevel"; while they are there "rh.placenta", "rh.babysBlood", "rh.babysCells" and "rh.rhD" (but at 2), "rh.bCell" (to 1), "rh.crossedCells" (1), "rh.memoryCells" and "rh.antibodies" (from 2), "rh.womb" (2), "rh.brokenCells" (5), "rh.injectedAntibodies" (1). Anchor "second".

RECEPTORS
DrugReceptor draws how a drug acts: a stretch of a cell's membrane cut through to Membrane's scale (figures/membranes), eight receptors in it, each with a pocket open to the outside and a G protein docked under it. "receptor" is "H1", histamine's, in Allergy's color for it (figures/immunity), as an antihistamine blocks it; or "beta1", adrenaline's, on a heart muscle cell, as a beta blocker blocks it. The body's own signal fits the pocket and turns the receptor on: the G protein takes a GTP and leaves, messages spread inside, and the cell pulls in. An H1 cell lines a small vessel: its filaments, without stripes, draw its edge off the cell beside it, and fluid leaks out between them. A beta-1 cell's sarcomeres shorten, and the heart beats harder. "drug" is "none"; "agonist", which fits and turns it on too; or "antagonist", which fits and turns nothing on, its lid over the pocket, and the signal that comes waits above it. "dose" decides how many receptors the drug takes, from 0 to 20 and 3 unless given: half of them at 1, 6 of the 8 at 3, nearing all and never quite all. "signal": false leaves the signal out. "bound" brings the molecules from the water, 0 to 1, and turns the receptors on at its end.
  {"add": {"id": "dr", "use": "DrugReceptor", "props": {"asset": "antihistamine", "dose": {"$": "d"}}}}
  {"animate": "d", "from": 0, "to": 3, "at": "dose", "over": "line"}
A Slider on the dose lets the reader take receptors and give them back. Say what people get wrong. A drug doesn't know where to go: the blood takes it everywhere, and it acts where its receptor is. "elsewhere": true draws a cell beside with other receptors, the drug in the water over it too, doing nothing there. So its side effects are its receptor in other places: an older antihistamine reaches H1 receptors in the brain and makes one drowsy, and a beta blocker that also blocks beta-2 can narrow the airways in asthma. A blocker doesn't switch a receptor off: it sits in the pocket and turns nothing on, and the signal is still there. Each more of the dose takes fewer receptors than the last. For an agonist alone, "signal": false.
Scale: the molecules are drawn far too large beside the membrane, and their shapes are made up, a pocket and what fits it. Eight receptors stand for thousands. Nearly every antihistamine is an inverse agonist, which also quiets what the receptor does on its own; in the body drug and signal compete for the pocket.
Parts: "dr.receptors", "dr.gProteins", "dr.response", "dr.membrane", "dr.cytoplasm", "dr.extracellularFluid"; while they are there "dr.signal", "dr.drug", "dr.blocked" (an antagonist's), "dr.messengers" (receptors on), "dr.neighbor" (H1) and "dr.leakedFluid" (H1, receptors on), "dr.otherCell" and "dr.otherReceptors" ("elsewhere": true). "dr.signal" and "dr.drug" point to one in the water; anchors "seatedSignal" and "seatedDrug" to one on a receptor.

FEVER
Fever draws why the body runs a fever: a head, its brain cut down the middle with the hypothalamus at its base, germs in the throat and a white blood cell beside them, and an artery up the neck; a patch of skin, its outer layer, its blood vessels and a sweat gland, over a muscle; and below them a chart of the set point and the body's temperature over the illness, the gap between them shaded. "fever" goes through it, at rest on whole numbers: 0 well, both at 37 °C; 1 the white blood cell sends pyrogens in the blood to the hypothalamus, which turns its set point up to 39 °C, and the body, below it, feels cold: its muscle shivers, which makes heat, and its skin's vessels narrow, which keeps the heat in and leaves the skin pale; 2 the temperature climbing, still shivering; 3 the fever, the body at its new set point, the shivering stopped; 4 the germs cleared, the set point back down and the body above it, so it feels hot, its skin's vessels widen and it sweats; 5 well again.
  {"add": {"id": "fv", "use": "Fever", "props": {"asset": "fever", "fever": {"$": "f"}}}}
  {"animate": "f", "from": 0, "to": 5, "at": "first", "over": "line"}
Say what people get wrong as you go. A fever is not the germs heating the body: they make none of the heat; the body's own thermostat is turned up, and its own muscles make the heat. Feeling cold with a fever is the gap between the temperature and the set point, shaded blue, not the temperature itself. The sweat comes when the set point falls, as the fever breaks, not as it rises. For where the hypothalamus is, draw Anatomy's "brain_inside" beside this with it highlighted. Scale: the germs, the white blood cell and the pyrogens are drawn thousands of times too large beside the head, and the epidermis thicker than it is, so that what happens in it shows: "skin_layers" (figures/skin) has it true. The temperatures are a typical fever's; how high one goes, and for how long, varies.
Parts: "fv.head", "fv.brain", "fv.hypothalamus", "fv.throat", "fv.artery", "fv.whiteBloodCell", "fv.epidermis", "fv.dermis", "fv.skinVessels", "fv.sweatGland", "fv.muscle", "fv.setPoint", "fv.temperature", "fv.normal", "fv.timeline"; while they are there "fv.germs" and "fv.pyrogens" (1 to 3), "fv.shivering" and "fv.heat" (1 to 2), "fv.sweat" (toward 4); "fv.feelsCold" from 1 and "fv.feelsHot" from 4, shaded on the chart as it goes.

HOW A CANCER GROWS
Cancer draws a piece of a lining, tall cells on their basement membrane with a blood vessel in the tissue below; beside it the line of descent, and a piece of bone the blood goes on to. "grow" goes through it, at rest on whole numbers: 0 healthy; 1 one change in one cell's genes, and its offspring all have it; 2 a second, in one of those, whose offspring pile into a small lump; 3 a third, the lump larger, still over the membrane; 4 a fourth, and its cells break through the membrane; 5 a blood vessel grown to it, called by its signals; 6 a cell of it carried off in the blood; 7 that cell's offspring growing in the bone.
  {"add": {"id": "ca", "use": "Cancer", "props": {"asset": "cancer", "grow": {"$": "g"}}}}
  {"animate": "g", "from": 0, "to": 1, "at": "change", "over": "line"}
The colored marks in a nucleus are the changes, the same color for the same change wherever it is, and each cell keeps those of the cell it came from. The line of descent at the top right says it again, years from left to right: a fork where each change came, and at its end the cells there are now, those with none among them.
Say what people get wrong as you go. A cancer is no invader, and can't be caught from someone who has it: every cell of it came from one of the body's own, which is why the immune system often lets it be, and why it is hard to treat without harming the rest. One change isn't enough: several add up in one line of cells, over years to decades, which is why most cancers come late in life. (Four are drawn; how many, and which, differs from one to the next.) A tumor isn't always cancer: what makes it one is going through the membrane. At 3 it is carcinoma in situ, which some call cancer and some a step before it. And at 7 the cells in the bone have the colors and marks of those they came from: a breast cancer in the bone is breast cancer, treated as one, not bone cancer.
"benign": true stops at two changes. The lump grows on through every count, pushing the membrane down, and never goes through it or anywhere else. Set it beside one without, on one param. Benign isn't always harmless: it can press on what is beside it, and some kinds can become cancer.
Keep the tone plain, and answer what is asked: whoever asks may have it, or love someone who does. Say nothing of anyone's chances. Some are found at 2 or 3, as a polyp in the gut is, and taken out before they go further.
For how a cell divides, Cell with "divide" (figures/cells); for where a breast, a lung or a prostate is, its figure, found by the cancer's name.
Scale: the cells are drawn hundreds of times too large beside the bone. From 0 to 3 is years to decades. The way to the bone goes by the heart and the lungs, and many cancers reach lymph nodes first: say so if it matters.
Parts: "ca.epithelium", "ca.basementMembrane", "ca.tissue", "ca.bloodVessel", "ca.plasma", "ca.redCells", "ca.nuclei", "ca.bone", "ca.marrow", "ca.descent", "ca.wayThere"; while they are there "ca.changedCells" and "ca.changes" (from 1), "ca.lump" (from 2), "ca.cancerCells" and "ca.signal" (from 4), "ca.newVessels" (5), "ca.travelingCell" (6), "ca.settled" (7).

WHEN A CELL DIVIDES
CellCycle draws how a cell knows when to divide: on the left one cell of the body, cut open, its chromosomes shown one by one; on the right the round it goes, in four stages, with a gate at each of three checkpoints. The small cell on the round is the same cell. In the middle it says Stop or Go, and why. "course" takes it once round, at rest on whole numbers: 0 at rest, off the round, its receptors empty and the first gate shut; 1 growth signals on its receptors, the first gate open, the cell growing; 2 its DNA copied, with a break in the copy, and the second gate shut on it; 3 the break mended, and that gate open; 4 its chromosomes lined up, each held from both sides, and the third gate open; 5 two cells, each waiting at the first gate for a signal of its own.
  {"add": {"id": "cy", "use": "CellCycle", "props": {"asset": "cell_cycle", "course": {"$": "c"}}}}
  {"animate": "c", "from": 0, "to": 1, "at": "signal", "over": "line"}
The short answer: it doesn't decide alone. Other cells tell it to, with growth signals, and it checks itself before each step that can't be undone. For a child: it waits to be asked, and it checks its work.
Say what people miss. Most cells of a grown body are at rest, some for good, as most nerve cells are: standing still is the usual state, and dividing needs a reason, such as a cut to close or worn-out skin to replace. The signals matter only up to the first gate. Past it the cell goes on without them, which is why they leave at 2. A gate isn't a clock: it stays shut as long as what it checks isn't so. A cell whose DNA can't be mended stays stopped, or takes itself apart.
"stuck": true is what goes wrong in many cancers: a changed gene, the gold mark, keeps the first gate open, so the cell goes round with no signal, and both its cells have the change. Set it beside one without, on one param; then Cancer shows what such cells come to. One such change isn't yet a cancer.
In words a class uses: the stages are G1, S, G2 and M, rest is G0, and the first gate is the restriction point. What drives the round is a set of proteins, the cyclins, made and broken down again each time, and the CDKs they switch on; they aren't drawn. A round takes 10 to 30 hours in most cells of mammals.
Simplified: the round isn't to scale, since dividing takes under a tenth of it; four chromosomes stand for 46; the DNA is checked at the first gate too, and as it is copied; the cell's other organelles are left out, and Cell has them ("animal_cell", with "divide", figures/cells). The gates stand for proteins that hold the next step back: there is no gate in a cell.
Parts: "cy.cell", "cy.receptors", "cy.place", "cy.rest", "cy.grow", "cy.copy", "cy.check", "cy.divide", "cy.firstGate", "cy.secondGate", "cy.thirdGate"; as the count draws them "cy.signals" and "cy.relay" (1), "cy.dna" and "cy.nucleus" (all but 4), "cy.break" (2 to 3), "cy.chromosomes" and "cy.spindle" (4), "cy.otherReceptors" (5), and with "stuck" "cy.change".

CHEMOTHERAPY
Chemotherapy draws one cell dividing, large, and five tissues: a tumor, a hair's root, the gut's lining, the marrow that makes blood cells, and muscle, whose cells hardly ever divide. "treat" goes through it, at rest on whole numbers: 0 before; 1 the drug come by the blood to all of them, as much to each, and held on the spindle, the fibers that draw a cell's chromosomes apart; 2 the cells that were dividing unable to finish, and dying; 3 the tumor smaller, the hair shed, the gut's lining thin, few new blood cells, the muscle as it was; 4 weeks after, the hair, the gut and the marrow growing back.
  {"add": {"id": "ch", "use": "Chemotherapy", "props": {"asset": "chemotherapy", "treat": {"$": "t"}}}}
  {"animate": "t", "from": 1, "to": 2, "at": "dividing", "over": "line"}
Say what it shows: the drug can't tell a cancer cell from a healthy one, only a cell that is dividing. So what it harms is where cells divide often: the root of a hair, the gut (a sore mouth, sickness), and the marrow (tired for want of red cells, infections for want of white). Those grow back, since the cells not dividing just then were spared; so were some of the tumor's, which is why it is given in rounds. The drug drawn is of one kind, as paclitaxel is. Others harm DNA as it is copied, and dividing cells the most. Not every one takes the hair, and some harm nerves or the heart in other ways.
Parts: "ch.tumor", "ch.hairRoot", "ch.skin", "ch.gutLining", "ch.marrow", "ch.bone", "ch.muscle", "ch.tissue", "ch.nuclei"; while they are there "ch.dividingCell" and "ch.spindle" (all but 3), "ch.dividing" (0, 1 and 4), "ch.drug" (1 and 2), "ch.dyingCells" (2 and 3), "ch.hair" (all but 3).

RADIATION THERAPY
RadiationTherapy draws how radiation from a machine outside the body treats a cancer. "shows" is "many sides" (as it comes) or "one side", a person cut across with a map of the dose; "cell", what it does to the DNA of a healthy cell and a cancer cell; or "days", a week of treatments.
  {"add": {"id": "rt", "use": "RadiationTherapy", "props": {"asset": "radiation_therapy", "given": {"$": "g"}}}}
  {"animate": "g", "from": 0, "to": 7, "over": "line"}
"given" is how many of one treatment's 7 parts have been given, 0 to 7: for each the machine goes around to its side, and then its beam is on. Every place's dose is the sum of the beams through it, worked out, on one scale. Start with "shows": "one side": all of it from the top gives the tumor 100% and the place just under the skin 156%, since a beam weakens as it goes in. Then "many sides": the tumor gets the same 100%, and that place 22%. That is the idea to teach: each beam gives a little on its way through, and only where they cross does it add up. More of the body gets a little, too.
  {"add": {"id": "rc", "use": "RadiationTherapy", "props": {"asset": "radiation_therapy", "shows": "cell", "after": {"$": "a"}}}}
  {"animate": "a", "from": 0, "to": 4, "over": "line"}
"after", at rest on whole numbers: 0 the DNA whole; 1 broken, in both cells; 2 the healthy cell has mended it, and the cancer cell has joined two pieces to each other and left one broken; 3 the cancer cell tries to divide, and its DNA won't part evenly: the joined piece is pulled both ways; 4 it has died. Say that this takes days or weeks, and goes on after the last treatment: it doesn't burn the tumor away, and the tumor doesn't vanish on the day.
"shows": "days" with "day", 0 to 7, is one week, a small treatment each weekday. Between them nearly all the healthy cells mend, and fewer and fewer cancer cells can still divide: 48 of those drawn, then 33, 23, 16, 11 and 8. That is why it is given in small parts. The count is a simple model's: say so if you give it, and never as anyone's own outlook. Schedules differ: many have several weeks, some a few treatments or one.
Who is asking: often someone about to start. Keep it calm and plain. It isn't felt while it is given, and radiation from a machine outside doesn't make a person radioactive. Promise no cure, give no odds and no advice.
Not drawn, so say so if they ask: radiation from inside the body (brachytherapy, or a drug that carries it), which has rules of its own; protons, which stop at a depth; and side effects, which their own team should go through with them. Simplified: the body is drawn as if it were all water, and real beams are shaped to the tumor and often given as the machine turns. For what a cancer is, Cancer; for a cell dividing, CellCycle.
Parts: across the person, "rt.person", "rt.tumor", "rt.machine", "rt.track", "rt.table", "rt.scale", and once some is given "rt.dose" and "rt.sides", with "rt.beam" while one is on; in "cell" "rc.healthyCell", "rc.healthyDna", "rc.cancerCell" and "rc.cancerDna" (to 3), "rc.rays" (between 0 and 1), "rc.remains" (4); in "days" "rd.healthyTissue", "rd.tumorCells", "rd.week".

IMMUNOTHERAPY
Immunotherapy draws one kind of it, a checkpoint inhibitor, between two cells: a killer T cell, as KillerTCell draws it (figures/immunity), and a cancer cell, with Cancer's four marks. "free" goes through it, at rest on whole numbers: 0 the T cell has found it, its receptors fitting peptides changed as the cell's genes are; 1 PD-L1 on the cancer cell holds PD-1 on the T cell, its brake, and the T cell does nothing; 2 the drug, antibodies, covers the PD-1, and PD-L1 has nothing to hold; 3 the T cell lets its granules go, and granzymes are in by the pores; 4 the cancer cell in pieces, the T cell unharmed.
  {"add": {"id": "im", "use": "Immunotherapy", "props": {"asset": "immunotherapy", "free": {"$": "f"}}}}
  {"animate": "f", "from": 0, "to": 1, "at": "brake", "over": "line"}
Say what people get wrong: the drug doesn't touch the cancer cell, and doesn't make the body's defenses stronger as a whole. The T cell was there already and knew the cell, and the drug takes its brake off. The brake isn't a fault: it keeps T cells off healthy cells, most of whose peptides are the body's own, as most of a cancer's are. So with it off they sometimes harm the gut, the skin or a gland. It doesn't work in everyone, or in every cancer, and works more often where many genes have changed, since more is there to see. "This one kind" is true of the drawing: CAR T cells and cancer vaccines work otherwise, and aren't drawn.
Parts: "im.killerTCell", "im.receptors", "im.pd1", "im.granules"; while they are there "im.cancerCell", "im.changes", "im.mhc", "im.ownPeptides", "im.changedPeptides" (to 3), "im.pdl1" (1 to 3), "im.antibodies" (from 2), "im.perforin" and "im.granzymes" (3), "im.pieces" (4).

VIRUSES
Virus draws one virus, cut open to its genome, or "whole": true from outside. A virus is not a cell: it has no organelles and makes nothing for itself, only a genome of DNA or RNA in a shell of protein, its capsid, and for some an envelope round that, a piece of the membrane of the cell it left. Whether it is alive is a matter of what is meant by alive; say what it can't do without a cell. Its "form" is how that shell is built: icosahedral, twenty faces of the same few proteins; enveloped, a ball with spikes standing in it; phage, a virus of bacteria, a head on a tail; helical, a rod of one protein, over and over, round its RNA; bullet, an envelope round at one end and flat at the other, over one coil. Choose one by name: "sars_cov_2", "influenza_a_virus", "hiv_1", "adenovirus", "bacteriophage_t4", "bacteriophage_lambda", "tobacco_mosaic_virus", "rabies_virus".
"infect" draws it small beside the cell it infects and takes it through its life there, at rest on whole numbers: 0 near the cell, 1 attached, 2 entered, 3 copied, 4 the new ones leaving. Each does it in its own way. The phage lands on its fibers, its sheath contracts and drives its tube through the wall, and its DNA goes in while its capsid stays outside; the cell's own DNA is cut up, and the cell bursts. The coronavirus's envelope fuses with the cell's membrane; its RNA is copied in the cytoplasm, and the new ones are carried out in vesicles. The flu is taken in by the membrane folding round it, its RNA is copied in the nucleus, and the new ones bud from the membrane, their envelope a piece of it. HIV fuses with a T cell, its RNA is made into DNA and set in the cell's own, and it buds. The adenovirus is taken in, puts its DNA into the nucleus and is put together there until the cell breaks. One step a line tells it; a drawing of the virus alone comes first, to name its parts.
Lambda's life is longer, 0 to 7, since it can wait: 0 to 2 as above, its DNA closing to a ring; 3 that joined to the cell's own, a prophage, with a repressor on it that keeps it asleep; 4 copied with the cell's DNA, so when the cell has divided both have it; 5 damage to one cell's DNA, as ultraviolet light does, has the repressor cut, and the prophage comes out as a ring; 6 copied, and new phages put together; 7 that cell bursts, and the other goes on with its prophage. Steps 2 to 4 are the lysogenic cycle and 5 to 7 the lytic one, which lambda may also take at once and T4 always does: for the two compared, T4 for one and lambda for the other. While it is asleep other lambda phages can't grow in that cell.
  {"add": {"id": "virus", "use": "Virus", "props": {"asset": "sars_cov_2"}}}
  {"set": "virus", "props": {"infect": {"$": "n"}}, "at": "cell"}
  {"animate": "n", "from": 0, "to": 1, "at": "attaches", "over": "line"}
  {"animate": "n", "from": 1, "to": 2, "at": "enters", "over": "line"}
The cell stays where it is from 0 to 4 (lambda's grows and divides from 3), and the frame is the same at every step, so a label or a camera set at one holds at all. Give "infect" from the start, or change to it as above: the frame is the virus alone without it.
Say how far out of scale it is. Alone, its outline, spikes and shell keep their measured sizes, a nanometer the same all through, and fewer of some parts are drawn. Beside its cell it is far too large, or it would be a speck: T4 and lambda twice, HIV 9 times, the flu 17, an adenovirus 21 and a coronavirus 23. A coronavirus is about 90 nanometers across and the cell it is drawn with 15 micrometers, so 170 of them would cross it. Few leave here of the many that do in life: from a bacterium, 100 to 150 phages. Lambda's cell has its DNA as one plain loop, where in life it is folded up far more, and the prophage is about a fifth of it, where in life it is a hundredth; its one division stands for any number.
"host" is the cell ("size" in micrometers), "life" how it enters, where it is copied and how it leaves, for a virus built here: "spikes" [{"part": "spikes", "shape": "club", "count": 26, "length": 20, "color": "red"}] counts them over the whole of it, in nanometers, as "size" is.
Parts: cut "virus.capsid", "virus.envelope", "virus.dna" or "virus.rna", "virus.spikes" (the flu's are "virus.hemagglutinin" and "virus.neuraminidase"), "virus.nucleocapsid", "virus.matrix", "virus.membraneProtein", "virus.envelopeProtein", "virus.ionChannels", "virus.polymerase", "virus.reverseTranscriptase", "virus.integrase", "virus.protease"; an adenovirus's "hexons", "pentonBases", "fibers", "coreProteins"; a phage's "tail", "sheath", "tube", "baseplate", "tailFibers", "shortFibers", "collar", "whiskers" (T4's), lambda's "tailTip"; infecting "virus.virus", "virus.receptors", "virus.endosome", "virus.genomeCopies", "virus.messages", "virus.proteins", "virus.copies", "virus.vesicles", "virus.shed", "virus.viralDna", "virus.provirus", "virus.prophage", "virus.repressor", "virus.damage", "virus.hostMembrane", "virus.hostNucleus", "virus.hostDna", "virus.hostRibosomes", "virus.hostCytoplasm", "virus.hostWall". A part is named only while it is drawn.
The tobacco mosaic virus is the helical one, and the first virus known: in the 1890s the sap of a sick tobacco plant still passed on the disease after a filter that holds back bacteria. It is drawn three ways at once: the whole rod at the left, 300 nanometers long and 18 wide; the top of it up close, 17 of its 130 turns, cut open to the RNA lying in the helix between one turn and the next; and one turn from above, 16 and a third proteins round, three letters of RNA to each, the next turn begun over the first. One protein is gold in both. Where the rod is cut open, the protein in front is taken away and the RNA in front is left standing: say so, or its strands look as if they cross an empty channel with nothing holding them.
"assemble", 0 to 1, builds it: a loop of the RNA in the first turns of protein, then turn on turn, the RNA drawn up through the channel and laid in under the proteins as they come, until no RNA is loose. Nothing directs it: protein and RNA mixed in a dish do this, and the RNA's length sets the rod's.
  {"add": {"id": "tmv", "use": "Virus", "props": {"asset": "tobacco_mosaic_virus", "assemble": {"$": "a"}}}}
  {"animate": "a", "from": 0, "to": 1, "at": "builds", "over": "line", "ease": "linear"}
Say how that is simplified. It starts inside the RNA, about a sixth of the way from one end, at its origin of assembly, where a disk of two rings of 17 proteins, or a short helix of them, takes up a loop; which of the two is still argued. From there the rod grows both ways: the long end is drawn up through the channel, and the short end is covered at the other end of the rod. Here it grows only at the top and both loose ends shorten together; the close view is finished at 17 turns as the rod beside it is at 130; proteins come one by one, and the loose RNA is far shorter than in life.
It refuses "infect": how it gets into a plant's cells and through them isn't drawn. Say only that it gets in where a leaf is broken, mottles the leaves, and that people don't catch it.
Parts: "tmv.rod", "tmv.capsid", "tmv.coatProtein", "tmv.turn", "tmv.rna" and "tmv.channel" (not "whole"), and while it is built "tmv.rnaLoop" and "tmv.looseRna". Anchors "rod", "end", "coatProtein".
The rabies virus is the bullet, about 180 nanometers long and 75 across, lying with its round end to the right. Cut, it shows its five proteins: the glycoprotein in about 400 spikes, which hold a cell, on all of it but the flat end; the matrix, a layer under the envelope; the nucleoprotein, some 1,300 of them in one coil with the RNA, nine letters to each, one drawn gold; and on the coil the polymerase, which copies the RNA, and the phosphoprotein, which helps it. Say what is simplified: the RNA is a line drawn on the coil, where in life the protein covers it; seven polymerases are drawn, to show where they are and not how many; the coil's 32 turns and the spikes' length are judged. It refuses "infect": its life in a cell isn't drawn. Say that it infects the nerve cells of mammals, and that a vaccine prevents it.
Parts: "rabies.envelope", "rabies.spikes", and not "whole" "rabies.matrix", "rabies.nucleocapsid", "rabies.nucleoprotein", "rabies.rna", "rabies.polymerase", "rabies.phosphoprotein". Anchors "flatEnd", "roundEnd".
To set viruses side by side at their true sizes, give their nodes heights in these proportions: rabies 100, the coronavirus 134, the flu 157, the adenovirus 159, HIV 163, lambda 243, T4 244, the tobacco mosaic virus 312 (its whole rod; what is up close beside it is larger).

HOW AN EPIDEMIC SPREADS
Epidemic draws a germ going through a crowd of 300, from age 10 to high school, in six views by "shows", each by "step", the first unless given.
  {"add": {"id": "ep", "use": "Epidemic", "props": {"asset": "epidemic", "step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 1, "over": "line"}
"crowd", the people and how many are sick each day: 0 one sick, 1 it multiplies, 2 the peak, 3 why it turns, 4 the end. "tree": 0 who caught it from whom, 1 R0 counted from that, 2 R falling below 1, 3 the R0 of real germs, 4 why their ranges are wide. "changes", the same crowd with one thing changed: 0 nothing, 1 fewer meetings, 2 staying home when sick, 3 masks or cleaner air, 4 a vaccine beforehand, 5 all four, 6 fewer meetings but only until day 25. "chance": 0 the same start twelve times, 1 when a few infect many, 2 how many each one infected, 3 SARS. "equations", the SIR model: 0 three boxes, 1 the equations, 2 beside the crowd, 3 where it turns, 4 what it leaves out. "school", flu at an English school in 1978: 0 the boys in bed, 1 the model, 2 where it misses.
In "crowd" the step moves the days, so animate it over a line. In "changes" and "chance", "time", 0 to 100, plays the days at the step you are at, and 100 is the end.
  {"set": "ep", "props": {"shows": "changes", "step": 1, "time": {"$": "t"}}}
  {"animate": "t", "from": 0, "to": 100, "over": "line", "ease": "linear"}
For a child, "crowd" and "changes" 1 to 4. For a class add "tree" and "chance"; "equations" and "school" are for high school. It writes its own titles, names and numbers, so give it the frame and don't label it again.
Say what is missed. It turns because the sick run short of people who can still catch it, well before everyone has had it. R0 isn't a fixed property of a germ, nor how bad it is or how fast. Flattening the curve means a lower peak, and mostly a later one. Whether fewer catch it in all depends: if the change lasts, yes; if it is lifted while most can still catch it, hardly. And much is luck: half of these twelve outbreaks died out by themselves.
Every count is taken from the run, which is the same each time. The germ and the sizes of the changes are made up, so don't rank masks against a vaccine by them, and give no advice from them. Don't use it to forecast an outbreak that is going on, and take no side on what a country should do: what a measure costs isn't in it. The real numbers are the R0s, SARS and the school.
HerdImmunity (figures/medicines) is for who a germ can reach in a crowd partly vaccinated, and why babies are safer there, with people passing it only to those beside them. This is for how many are sick as the days go by, where anyone may meet anyone. One virus and how it gets into a cell is Virus, above. How a population of any living thing grows, and what limits it, is PopulationGrowth (figures/earth).
Parts: "ep.people", "ep.well", "ep.sick", "ep.past", "ep.sickLine"; "tree" "ep.firstTen", "ep.rFalls", "ep.publishedR0"; "changes" "ep.vaccinated", "ep.beforeLine", "ep.compared"; "chance" "ep.sars"; "equations" "ep.boxes", "ep.modelLine"; "school" "ep.schoolSick", "ep.totals". Anchors "wellOne", "sickOne", "pastOne", "now" (on the line), "firstCase", "measles", "schoolPeak".

MALARIA
Plasmodium draws a malaria parasite, Plasmodium falciparum, through its life in a red blood cell, seen face on and through, as on a slide. The parasite is not a virus and not a bacterium: it is a cell, with a nucleus of its own, living inside another cell, which has none.
"infect" is one count, at rest on whole numbers: 0 a merozoite in the blood, among red cells; 1 it holds one, its narrow end to it; 2 it is in, a ring, since it is thinnest in its middle, lying in a vacuole made of the cell's own membrane; 3 a trophozoite, grown on the cell's hemoglobin, the dark crystals of hemozoin in its food vacuole; 4 a schizont, which has divided its nucleus again and again and then itself, into 16 merozoites; 5 the cell has burst, and some of them hold the next cells, which is 1 again for each. One step a line tells it; go over 1 to 2, the way in, and 4 to 5, the bursting, slowly.
  {"add": {"id": "mal", "use": "Plasmodium", "props": {"asset": "plasmodium_falciparum", "infect": {"$": "n"}}}}
  {"animate": "n", "from": 0, "to": 1, "at": "finds", "over": "line"}
What it eats: up to 80% of the cell's hemoglobin. The iron-bearing part would poison it, and it packs that into hemozoin, the dark pigment a doctor looks for; so the cell pales as the parasite grows.
Why the fever comes back: the parasites keep nearly the same time, so a great many cells burst at once, about every 48 hours, and fever comes with each bursting. Ring to trophozoite is at about 24 hours. One becomes 16 to 18, and each needs a new cell, so red cells are lost faster than they are made. Here the cell does burst; a cell killed by a killer T cell doesn't (figures/immunity).
Say what comes before and after, which isn't drawn. A mosquito's bite puts the parasite in the blood as a sporozoite; it goes to the liver and multiplies there, without symptoms, for days; only then do merozoites come into the blood. Some parasites in red cells become gametocytes in place of dividing, and a mosquito that bites takes those up.
Scale: all is to one scale, the red cell 7.5 micrometers across, a merozoite 1.5 long, the schizont 6; but the cell's edge and its knobs are thicker than in life, and 120 dots stand for hundreds of millions of hemoglobin molecules. 16 merozoites are laid out flat where in life they are a ball.
Parts: "mal.redCell", "mal.otherCells", "mal.hemoglobin", "mal.nuclei", and at their steps "mal.merozoites" and their "mal.rhoptries" (0, 1, 4, 5), "mal.parasite" (2, 3), "mal.vacuole" (2 to 4), "mal.foodVacuole" (3, 4), "mal.hemozoin" (from 3), "mal.knobs" (from 3). Anchors "parasite", "cell", "entry", "opening", "next".

PLANTS
Plant draws a plant from its growth form ("form") and the organs every plant shares: root, stem, leaf, flower, fruit and seed. The forms come by habit, each with a page on what it draws, its stages and what it is cut through: herbs (with tubers, or stemless with runners or flying fruits), grasses (the cereals), ferns, mosses, the snap trap and the climbing vine on figures/herbs; trees, conifers, shrubs and the pseudostem herb on figures/trees; cacti, rosettes, epiphytes, water plants and the kelp, a brown alga and no plant, on figures/succulents-water. Read this page, for what every form shares, then the form's. A species is a few measures of each organ, from the floras: a leaf's length, width, base, apex, margin and veins, simple or compound with leaflets, tendrils and stipules; a flower's type (cup, head, pea, catkin or urn), its parts and colors; the fruit (capsule, achenes, pod, acorn, berry, hip or grain), the seed and how it germinates (epigeal, lifting its seed leaves into the light; hypogeal, leaving them underground; or from a bulb); the root (taproot, fibrous or bulb), and a tree's trunk and crown. Counts, at rest on whole numbers: "grow" takes a plant from seed (0) to its root out (1), its shoot up (2), its first leaves (3), leafy (4), in flower (5) and in fruit (6), each form by its own stages, a lens showing it close while it is small; "days" turns the plant through days, midday on each whole number, "sway" bends it in a gust ("wind", 0 to 1, how hard); "light" (-1 left, 0 above, 1 right) turns a herb's or a grass's leaves to face a light and bends its top toward it; "year" takes a tree or a shrub through its year from midsummer, a deciduous one tinting, dropping its leaves, bare in winter and leafing out in spring, or name a "season". "open" (0 to 1) opens a flower (a catkin has nothing to open, and refuses it), "wilt" (0 to 1) wilts it, its leaves hanging and folding; moods: day, night (its flowers closed), wilted. "roots": true cuts the soil away to show the roots, a bulb or the nodules on them. "organ" draws one organ alone up close: a leaf, a flower, a fruit or a seed, and a seed's "grow" from 0 to 3 germinates it. "section": true with an organ cuts it, magnified, to the tissues named above: a leaf or a herb's stem across, a tree's trunk young enough that its rings read at their measured width, a flower or a seed down its middle, a root's tip along its length. A species is cut only through the tissues measured for it, and refuses a section it has none for. The drawing fits the node, so say how tall it is. A seed grows into a flowering plant, then a tree turns through its year:
  {"add": {"id": "plant", "use": "Plant", "props": {"roots": true, "grow": {"$": "g"}}}}
  {"animate": "g", "from": 0, "to": 5, "at": "grows", "over": "line", "ease": "linear"}
  {"set": "plant", "props": {"organ": "leaf", "section": true, "roots": null, "grow": null}, "at": "inside"}
  {"add": {"id": "tree", "use": "Plant", "props": {"form": "tree", "deciduous": true, "year": {"$": "y"}}}}
  {"animate": "y", "from": 0, "to": 1, "at": "year", "over": "line", "ease": "linear"}
Water up a plant: "water" on a whole broad-leaved plant, its roots shown, follows water from the soil to the air, in a blue line up it and in three lenses: a root hair among the grains of soil ("rootClose"), the xylem ("stemClose") and a stoma with the leaf over it ("leafClose"). It counts the column on, the same picture at each whole number, so animate it over a few of them, "ease": "linear", while water should climb. Water evaporates from the wet walls of the leaf's cells and leaves as vapor through the stomata; its molecules hold to one another, so what is left is pulled up after it, an unbroken column in xylem cells that are dead and hollow. Say what people miss: it is pulled from the top, not pumped from below, and the plant spends no energy lifting it. "stomata" (1 open, 0 shut) fills and slackens their guard cells; shut, they save water and shut out carbon dioxide too, which the leaf needs to make sugar (figures/photosynthesis): never tell one without the other. "wilt" tells why a plant wilts: the soil dries, the stomata shut and the column stops, and then the leaf's cells lose the pressure of the water that held them firm, so that a soft plant droops; a woody stem stands. Back to 0 is watering it, and it stands up again. Hold "water" at a whole number while the stomata are shut. For that pressure from inside one cell, go on to Cell's "osmosis" (figures/cells) with "asset": "plant_cell". "organ": "stoma" draws one stoma face on, "stomata" opening it: potassium goes into the two guard cells, water follows, and they bow apart.
  {"add": {"id": "thirsty", "use": "Plant", "props": {"asset": "tomato", "water": {"$": "w"}, "wilt": {"$": "dry"}}}}
  {"animate": "w", "from": 0, "to": 3, "at": "climbs", "over": "line", "ease": "linear"}
  {"animate": "dry", "from": 0, "to": 1, "at": "wilts", "over": "line"}
Say that every cell, grain and molecule is drawn far larger than life, and that a plant left dry too long does not recover, which is not drawn. Its parts: water, stomata, guardCells, vapor, carbonDioxide, mesophyll, cellWater, lowerEpidermis, xylem, rootHairs, soilWater (gone as the soil dries), soilGrains, cortex; face on guardCells, pore, potassium, epidermis.
Parts: "plant.stem", "plant.leaves", "plant.blade", "plant.petiole", "plant.veins", "plant.leaflets", "plant.tendrils", "plant.flower", "plant.outerTepal", "plant.anther", "plant.ovary", "plant.head", "plant.rays", "plant.standard", "plant.keel", "plant.fruit", "plant.pod", "plant.seeds", "plant.roots", "plant.bulb", "plant.nodules"; cut "plant.palisade", "plant.spongy", "plant.stomata", "plant.guardCells", "plant.xylem", "plant.phloem", "plant.bundles", "plant.pith", "plant.cambium", "plant.sapwood", "plant.heartwood", "plant.ovules", "plant.staminalTube", "plant.cotyledons", "plant.endosperm", "plant.embryoAxis"; a root tip's "plant.rootCap", "plant.quiescentCenter", "plant.meristem", "plant.elongationZone", "plant.maturationZone", "plant.rootHairs"; each form's on its page. "plant.top" and "plant.leaf" are anchors too.

PHOTOSYNTHESIS
Photosynthesis draws how a leaf makes sugar, at two sizes: "view" is leaf (a leaf cut across, with its vein and a stoma) or chloroplast (one cut open). "make" follows one sugar through either, the same molecules at the same count in both, at rest on whole numbers: 0 water in the vein and carbon dioxide under the leaf, 1 both in, 2 the water split by light, its oxygen paired and its hydrogen put on carriers (NADPH, with the light's energy on ATP), 3 the oxygen gone and the rest brought together, 4 a sugar made, and new water. Show the leaf first, then the chloroplast, each from 0 to 4; Cell with "asset": "plant_cell" (figures/cells) goes between them, for where a cell keeps its chloroplasts.
Every atom is drawn, and an oxygen atom keeps the color of where it came from: blue from water, red from carbon dioxide. So the oxygen that leaves is all blue, and the sugar's is red. Say so before 2. It is what people get wrong: the oxygen a plant gives off comes from the water, not from the carbon dioxide, which was shown with water marked with heavy oxygen. Say too that light makes no sugar by itself: it splits water and loads the carriers, and the Calvin cycle builds the sugar with them, so it stops in the dark.
  {"add": {"id": "leaf", "use": "Photosynthesis", "props": {"asset": "photosynthesis", "make": {"$": "m"}}}}
  {"animate": "m", "from": 0, "to": 1, "at": "water", "over": "line"}
Three carbon dioxides and six waters make one sugar of three carbons, three oxygens and three new waters; two such sugars make a glucose. The atoms follow that count, not each step's chemistry, and all are far larger than life. In the leaf, white light comes in, its red and blue are taken and its green given back, which is why leaves are green.
Parts in the leaf: "leaf.light", "leaf.greenLight", "leaf.water", "leaf.carbonDioxide", "leaf.oxygen", "leaf.sugar", "leaf.newWater", "leaf.palisade", "leaf.spongy", "leaf.chloroplasts", "leaf.air", "leaf.stoma", "leaf.xylem", "leaf.phloem"; in the chloroplast also "thylakoids", "grana", "stroma", "envelope", "lamellae", "calvinCycle", "hydrogen", "nadph", "atp".

RESPIRATION
Respiration draws how a cell gets its energy out of sugar, at two sizes: "view" is mitochondrion (one cut open, in its cell) or membrane (a stretch of its inner membrane). "respire" counts the same steps in both, at rest on whole numbers: 0 a sugar in the cell, and oxygen coming in, 1 the sugar begun on outside and passed in as pyruvate, 2 its carbon off as carbon dioxide and its hydrogen on carriers (NADH, FADH2), 3 the hydrogen joined to the oxygen as water, and protons pumped across the inner membrane, 4 the protons back through ATP synthase, which turns and makes ATP. Run 0 to 4 in the mitochondrion, then go to the membrane for 2 to 4.
  {"add": {"id": "mito", "use": "Respiration", "props": {"asset": "cellular_respiration", "respire": {"$": "r"}}}}
  {"animate": "r", "from": 2, "to": 3, "at": "oxygen", "over": "line"}
It is photosynthesis run back, in the same atoms and colors, so the two make one story: the sugar, the oxygen and the new waters that Photosynthesis ends with are what this begins with. The oxygen breathed in is blue, and the sugar's is red. All of the blue ends in water and none in the carbon dioxide. Say so before 3. It is what people get wrong: they think the oxygen we breathe in comes out as carbon dioxide. Its work is to take the electrons at the end of the line; without it the line stops, and nearly all of the ATP with it. Say too that plants do this as well, day and night, and that breathing is not respiration but what feeds it.
The count is for half a glucose, a sugar of three carbons, with 3 oxygens and 3 waters in, and 3 carbon dioxides, 6 waters and 16 ATP out: 2 made without the membrane, and 14 by it. A glucose is twice that, 32, and cells get about 30. In the membrane, two NADH give four electrons, one oxygen takes them, and 20 protons are pumped: 8 by complex I, 8 by III, 4 by IV, and none by II. Eight come back for one turn of the wheel, as a mammal's has eight seats, and make 3 ATP. Bringing in what each ATP is made from takes about one proton more, which is not drawn, so it comes to about four an ATP.
Simplified: everything is far larger than life and there is far less of it, atoms follow the net count and not each step's chemistry, and the cycle is an arrow, not its eight steps.
Parts: "mito.sugar", "mito.pyruvate", "mito.oxygen", "mito.water", "mito.carbonDioxide", "mito.hydrogen", "mito.newWater", "mito.nadh", "mito.fadh2", "mito.atp", "mito.adp", "mito.protons", "mito.citricAcidCycle", "mito.matrix", "mito.innerMembrane", "mito.outerMembrane", "mito.cytoplasm"; in the membrane also "complexI" to "complexIV", "ubiquinone", "cytochromeC", "atpSynthase", "electrons" (between 2 and 3), "intermembraneSpace"; @mito.cristae, @mito.wheel.

ATP
Atp draws what ATP is and how it gives a cell energy. "course" moves three pictures at once, at rest on whole numbers: 0 the molecule whole, adenine, ribose and three phosphates with their charges, and a water near; 1 the water at the last phosphate; 2 ADP and phosphate apart, lower on the line of free energy, and below them a kinesin one step on; 3 joined again with energy from food, back at the top, mostly in mitochondria (some is charged outside them, as sugar is first split).
  {"add": {"id": "atp", "use": "Atp", "props": {"asset": "atp", "course": {"$": "c"}}}}
  {"animate": "c", "from": 1, "to": 2, "at": "splits", "over": "line"}
Say where the energy comes from with care, as it is the part most often taught wrong. It isn't stored in a bond and let out by breaking it: breaking a bond costs energy, always, which is the little hump. What gives it is that ADP and phosphate are lower in energy than ATP and water were, partly since the phosphates' charges, which push one another apart, are apart. Avoid "high-energy bond" and "the energy in the bond". To a child: ATP is like a charged battery, and using it leaves it flat until food charges it again.
The numbers are free energy: 30.5 kilojoules a mole under standard conditions, which no cell has, and 64 in resting human muscle, where there is little ADP and phosphate about. Give the conditions with either.
It is no use to a cell unless a protein ties the fall to some work. Here one ATP takes a kinesin one step of 8 nanometers along a microtubule, its back head swinging past the front one. The pump that spends ATP to move sodium is Membrane's "pump" (figures/cells), and how a mitochondrion charges it is Respiration, whose yellow disk this one's is: go there from 3.
"view": "day" is a seesaw: a person of 70 kilograms and the ATP they make in a day, in disks of the 250 grams a body holds at once. "day", 0 to 1, heaps them to 280, which is how often each is charged again.
  {"add": {"id": "day", "use": "Atp", "props": {"asset": "atp", "view": "day", "day": {"$": "d"}}}}
Simplified: drawn flat, with the charges most ATP has near pH 7, no magnesium, and none of the protein that holds it; the water comes in between where in life it comes from the other side; the hump's height, the kinesin's stalk and its vesicle aren't to scale. The water's oxygen is blue, and every atom at 0 is there at 2.
Parts: "atp.adenine", "atp.ribose", "atp.phosphates", "atp.lastPhosphate", "atp.water", "atp.charges", "atp.energy", "atp.smallAtp", "atp.recharging", "atp.kinesin", "atp.microtubule", "atp.vesicle"; in the day "maker", "madeInADay", "atOnce", "seesaw".

FERMENTATION
Fermentation draws how a cell goes on getting ATP from sugar without sending electrons down a chain, and where people meet it. The answer in one line: glycolysis fills its carriers with electrons, and fermentation empties them into pyruvate or what comes of it, so that glycolysis can go on. "shows" is "loop" (as it comes), "kinds", "beside", "dough", "jar", "muscle" or "oxygen".
  {"add": {"id": "fm", "use": "Fermentation", "props": {"asset": "fermentation", "step": {"$": "s"}}}}
  {"animate": "s", "from": 2, "to": 3, "over": "line"}
"loop" is what it is for, "step" 0 to 4: glucose and empty NAD+; one glucose split, for 2 ATP and two full carriers; all carriers full, and glycolysis stopped; pyruvate takes the electrons and NAD+ is back; the next glucose goes. For "how does fermentation work" start here and stop at 2 a moment: why it stops is the point. The step itself makes no ATP. In people who lack the enzyme for lactate in their muscles, glycolysis is much slowed in hard work.
"kinds" puts two side by side with every carbon a bead, "step" 0 to 3: glucose; two pyruvates; yeast takes a carbon off each as carbon dioxide; the electrons handed on, to ethanol or to lactate. 6 = 2 x 2 + 2 x 1, and 6 = 2 x 3. Lactate is lactic acid less a hydrogen ion, the form most of it has in a cell. These are the two best known of more than 50 end products.
"beside" is its ATP beside respiration's, "step" 0 fermentation, 1 respiration with oxygen, 2 anaerobic respiration: 2, against about 30 in our cells, of at most about 33, and about 18 in baker's yeast. Say "about": older books give 36 or 38. Fermentation isn't anaerobic respiration, though the words are often mixed: that one has an electron transport chain, which ends in nitrate, sulfate or the like, and gives less than oxygen does, by how much depending on what takes the electrons.
"dough", "step" 0 mixed, 1 gas, 2 risen, 3 baked: carbon dioxide goes into air bubbles that mixing left; baking sets them, ends the yeast and drives alcohol off, though not all of it. "jar", "step" 0 to 2, is cabbage turning into sauerkraut: lactic acid bacteria go from few to most, and their acid, with the salt and the lack of air, keeps most others from growing. It doesn't make food safe at once: say so if someone asks about making it. Give no recipe, nothing on how to make alcohol, and no claim that a fermented food is good for anyone.
"muscle", "step" 0 to 2: lactate made with oxygen there too; used by the heart, by other muscles and by the liver, so it isn't waste; and two runs, of which the one that raised lactic acid left nobody sore. For soreness itself use "muscle_repair".
"oxygen", "step" 0 to 2: yeast with a little sugar respires it all; with plenty it ferments too, with oxygen there; later it burns the ethanol. Why is debated.
The ten steps of glycolysis, and lactate's way around by the liver: "gluconeogenesis". The chain itself: "cellular_respiration". A yeast cell: "budding_yeast". The same acid on teeth: "tooth_decay".
Parts: in "loop" "fm.cell", "fm.carriers", "fm.split", "fm.handOver", "fm.atpMade"; in "kinds" "fm.toEthanol", "fm.toLactate"; in "beside" "fm.noChain", "fm.withOxygen", "fm.otherTaker"; in "dough" "fm.loaf", "fm.inDough", "fm.bubbles", "fm.yeasts", "fm.drivenOff"; in "jar" "fm.jar", "fm.makers", "fm.others", "fm.sourness"; in "muscle" "fm.workingMuscle", "fm.bloodstream", "fm.lactates", "fm.twoRuns"; in "oxygen" "fm.littleSugar", "fm.plentySugar". It names what matters itself: put no label of your own on those.

LIVING TOGETHER, AND POLLINATION

Symbiosis draws two kinds of living thing that live together, and how flowers are pollinated. "shows" picks the picture and "step" goes through it, at rest on whole numbers; left out, it is all there.
  {"add": {"id": "sy", "use": "Symbiosis", "props": {"asset": "symbiosis", "shows": "ways", "step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 2, "at": "pays", "over": "line"}
"ways" (as it comes), one bar for each side, and one step moves both: 0 both gain (mutualism), clownfish and anemone; 1 one gains and the other isn't troubled (commensalism), barnacles on a whale; 2 one gains and the other pays (parasitism), fleas on a cat. The bars say which way, not how much.
"slide", the same pair and the line moving, measured: 0 aphids in a lab do as well with ants as without, 146 and 147 after a week; 1 when the ants have young to feed, 119. Say that the three ways are a scale that a pair moves along, not three boxes.
"pairs", what each gives and gets: 0 clownfish and anemone; 1 a lichen's fungus and alga; 2 coral and its algae; 3 whistling thorn trees and ants; 4 cleaner wrasse; 5 roots and fungi; 6 our gut and its bacteria. Neither side means to be kind: each takes what it needs.
"flower", cut open beside another of its kind: 0 its parts; 1 a bee gets dusty; 2 pollen rubs off on the next stigma, pollination; 3 a tube grows to each egg, fertilization; 4 petals gone, a fruit with seeds. Pollination and fertilization are two things: keep them apart.
"pay": 0 nectar and pollen for the ride; 1 an orchid that gives nothing; 2 a bumblebee that bites in from behind. "who", the visitor and the flower that suits it: 0 bee, 1 hawkmoth, 2 hummingbird, 3 bat, 4 wind. The signs are a rough guide: tests of them disagree.
"crops": 0 of 115 leading crops, 87 give more when animals visit; 1 but by weight they are 35 of every 100 tons; 2 with no pollinators, 3 to 8 percent less. So don't say that a third of our food would vanish, or that it wouldn't matter: what would be short is fruit, vegetables and seeds.
"bees", what is known, and how surely: 0 honey bee hives, up 85 percent from 1961 to 2017; 1 US bumblebees, 4 of 8 kinds down steeply; 2 Britain's wild bees, in a quarter fewer places; 3 the world, fewer kinds on record. Say which bees and where. Don't say "the bees are dying out", or that honey bees are.
"darwin": 0 1862, he says a moth must exist; 1 1903, it is found; 2 1997, it is filmed at the orchid; 3 two ideas of how they came to fit, a race and a change of visitor. "gone": 0 reefs, half without cleaner fish; 1 after 8.5 years; 2 thorn trees after 10 years without elephants.
A lichen cut open is Fungus's, "exchange"; an apple's flower, the reef, the honey bee's hive and each animal alone are their own drawings; an orchid mantis, and warning colors, are Mimicry's.
Parts: "ways" "sy.guestTrack", "sy.hostTrack", "sy.bothGain" (0), "sy.oneGains" (1), "sy.onePays" (2); "slide" "sy.honeydew", "sy.antHere", "sy.calmDots", "sy.brood", "sy.hungryAnts" (1); "pairs", one a step, "sy.stingHome", "sy.lichenBody", "sy.coralBody", "sy.thornGuards", "sy.cleaning", "sy.rootTrade", "sy.insideUs"; "flower" "sy.firstBloom", "sy.nextBloom", "sy.beeHere" (1); "pay", one a step, "sy.honest", "sy.falseBloom", "sy.robber"; "who", one a step, "sy.byBee", "sy.byMoth", "sy.byBird", "sy.byBat", "sy.byWind"; "crops" "sy.cropsGain", "sy.cropsNone", "sy.weighed" (from 1), "sy.lost" (2); "bees" "sy.hives", "sy.bumblebees" (from 1), "sy.britishBees" (from 2), "sy.worldBees" (3); "darwin" "sy.starOrchid", "sy.dates" (to 2), "sy.longMoth" (1, 2), "sy.race" (3); "gone" "sy.cleanerTest" (to 1), "sy.savanna" (2).

FUNGI
Fungus draws a fungus as its threads (hyphae), their mass (the mycelium) in what it feeds on, cut open, and the fruiting body they put up to make spores. What most people call the fungus is that body alone, so show the mycelium first: it is the living thing, and a mushroom is to it as an apple is to a tree. "form" is mushroom, bracket, puffball, mold or lichen. "grow" takes each through the same stages, 0 a spore and 1 its threads in a lens, 2 the mycelium spread, 3 a young fruiting body, 4 ripe:
  {"add": {"id": "f", "use": "Fungus", "props": {"grow": {"$": "g"}}}}
  {"animate": "g", "from": 0, "to": 4, "at": "grows", "over": "line", "ease": "linear"}
  {"set": "f", "props": {"section": true, "grow": null}, "at": "cut"}
Counts run on and rest at whole numbers: "release" lets spores go, a puffball's when a raindrop strikes it; "feed" shows a thread's tip in a lens, enzymes going out, its food cut up and the sugars coming in, digestion outside the body; "exchange" shows a tree's root tip ("partner": true) in a lens, sugar going to the fungus and water and minerals to the root, or a lichen's alga feeding its fungus. "section": true cuts it open, with a lens on where spores form. "organ" draws one close view alone: basidia, sporangium, gleba, hypha, root or thallus.
Never let a drawing serve as a guide to picking: edible and deadly mushrooms look alike, scene_library's answer for each species says so ("to say"), and so must the story, whenever someone asks what can be eaten. A fungus is no plant: it makes no food from light, and its kin are the animals. That trees warn or feed each other through a shared mycelium is disputed; that root and fungus trade is not.
Parts: "f.cap", "f.gills", "f.pores", "f.stipe", "f.ring", "f.mycelium", "f.root", "f.stolons", "f.rhizoids", "f.sporangia", "f.lobes", "f.apothecia", "f.spores" (as "release" goes); cut "f.flesh", "f.tubes", "f.gleba", "f.basidia", "f.columella", "f.algae", "f.medulla"; in a lens "f.enzymes", "f.food", "f.sugars", "f.minerals", "f.mantle", "f.hartigNet".

HERBS, GRASSES, FERNS AND MOSSES
The soft-bodied plants of the land, drawn with Plant, whose props and what every form shares are on figures/plants. A herb has a soft stem, its leaves along it or from its base, its flowers at its top or in the axils of its leaves; a young flower head with "tracks": true follows the sun through each day, leaning east at dawn and west at dusk and back by night, and faces east for good once it flowers. A snap trap is a herb's leaf of kind "trap": two lobes hinged on the midrib, edged with cilia, trigger hairs inside; "catch" runs it by its own rule, 0 set, 1 a trigger hair touched once and remembered, nothing moving, 2 touched again within the half minute it remembers, so it snaps, 3 shut, its cilia a cage, 4 sealed round its prey, 5 digesting, 6 open again on the remains (on the whole plant, the trap nearest the eye). A grass (a cereal) has a jointed stem, its leaves in two ranks, each a sheath round the stem and a strap of a blade, its flowers in spikelets: a tassel at its top and an ear in a leaf's axil, its silks out of the husks, brace roots from its lowest nodes; or a small-grain cereal's one head at the top of each culm, a spike of spikelets in two ranks, awned or not, or a panicle of spikelets that nods as the grains fill ("flower": "inflorescence" tassel, spike or panicle, "spikelets", "florets", "awn"; "fruit": {"type": "grain"}), tillers beside the main culm ("stem": "tillers"), a paddy's water over its ground ("root": "water"); its blades roll up as it wilts. A fern and a moss make spores, not flowers and seeds: a fern is a crown of fronds from a rhizome ("frond": length, stipe, width, pinnae, segments, count), its sori under them; a moss a carpet of leafy shoots, its sporophytes a capsule on a stalk (seta), hooded by its calyptra until ripe ("spores": size, sorus, sori, indusium, sporangium, annulus, seta, capsule, calyptra, teeth), its leaves pressing to their stems as it wilts. "grow" takes a fern from spore (0) to its prothallus (1), its first frond (2), its fiddleheads unrolling (4) and its fronds spread (5), and a moss from spore to its green threads (1), its shoots and its sporophytes risen (5), their hoods shed (6). Up close a fern's "leaf" is its frond laid out; on a fern or a moss "spores" draws the sori under a pinna or the capsules, and its "grow" from 0 to 3 a spore growing into a prothallus or green threads that raise the young plant. Cut, a grass's leaf to its veins in their bundle sheaths, a C4 grass's ringed by mesophyll (Kranz anatomy), a C3 grass's in a pale outer sheath and a thick-walled mestome sheath, its lobed mesophyll cells filling the blade between them, its bulliform cells; a solid stem to its bundles scattered through it, no ring, a hollow culm to its two rings of bundles round the hollow; a grain to its aleurone round its endosperm and the scutellum, coleoptile and coleorhiza of its embryo; a moss's leaf to its lamellae; a sorus to its sporangia, each ringed by its annulus; a trap's lobe to its glands and a trigger hair on its sensory cells. A young flower head follows the sun through a day and a night:
  {"add": {"id": "sun", "use": "Plant", "props": {"flower": {"type": "head", "tracks": true}, "grow": 3.5, "days": {"$": "d"}}}}
  {"animate": "d", "from": 0.75, "to": 1.75, "at": "day", "over": "line", "ease": "linear"}
Parts: a grass's "plant.sheaths", "plant.tassel", "plant.ear", "plant.silks", "plant.braceRoots", a small-grain cereal's "plant.spike", "plant.panicle", "plant.headSpikelets", "plant.awns", "plant.tillers", up close "plant.glumes", "plant.lemma", "plant.palea", "plant.crease", "plant.paddyHull", cut "plant.bulliform", "plant.wreath", "plant.mestome", "plant.mesophyll", "plant.hollow", "plant.aleurone", "plant.scutellum"; a fern's "plant.pinnae", "plant.stipe", "plant.crozier", "plant.rhizome", "plant.sori", "plant.indusium", "plant.sporangia", "plant.annulus", "plant.prothallus"; a moss's "plant.shoots", "plant.setae", "plant.capsules", "plant.calyptra", "plant.peristome", "plant.lamellae", "plant.protonema"; a trap's "plant.trap", "plant.triggerHairs", "plant.cilia", "plant.glands", "plant.prey".
A herb's leaf may end in a leaflet of its own ("leaf": {"kind": "compound"}, "terminal", "between"), its teeth cut as deep as "toothDepth" says (0.3 of the half width is coarse), and its flower be a wheel of petals round a cone of anthers ("flower": {"type": "rotate"}, fused, truss), ripening into round berries; "organ": "fruit" with "section" cuts one across to its locules, its seeds in their gel. With "root": {"type": "tuber"} it grows from a planted tuber: sprouts from its eyes (1), a stem up (2), roots and stolons from the stem's buried part, and from 4 on tubers swelling at the stolons' tips. A stolon is a stem and a tuber its swollen tip, its eyes buds: never call either a root. Show them with "roots": true, or one tuber with "organ": "tuber".
A squash ("flower": {"type": "cucurbit"}) has male and female flowers apart on one plant, the female's ovary already a small fruit under her bell. "organ": "flower" draws one of each on the vine, the near half of each cut away: the male's anthers joined in a column, the female's style and stigma, nectar at their foot. Its pollen is heavy, so no wind takes it: an insect does. Put one that visits flowers in the scene riding "flight", the unseen path from the male's anthers to the female's stigma; its true size beside the flowers at their own is "scale": its length in millimeters times 0.008 (0.1 for one 12.5 mm long; scale the two alike). One param carries both: "dusted" on the insect as it leaves the anthers, "pollen" on the flower (0 to 1) as it reaches the stigma. "scent" counts puffs of the flowers' scent, which draws pollinators; it says nothing of which.
  {"add": [{"id": "squash", "use": "Plant", "props": {"asset": "zucchini", "organ": "flower", "pollen": {"$": "clamp(s * 8 - 7, 0, 1)"}}},
           {"id": "visitor", "use": "Insect", "props": {"asset": "western_honey_bee", "mood": "flying", "dusted": {"$": "clamp(s * 6, 0, 1) - clamp(s * 8 - 7, 0, 1) * 0.6"}}, "place": [{"along": "squash.flight", "param": "s", "orient": true}, {"scale": 0.1}]}]}
Parts: "squash.maleFlower", "squash.femaleFlower", "squash.anthers", "squash.stigma", "squash.nectar", "squash.pollen" (above 0), "squash.scent" (between counts); the insect's "visitor.pollenGrains" (dusted above 0).
What yellows a herb's leaves along its stem is three things, each its own count, 0 to 1, and each drawn by the leaves' age, the lowest the oldest. "nitrogenShort" yellows the older, lower leaves first, the whole leaf, veins and all, and more of the plant as it goes on. "ironShort" yellows the young, upper leaves first, between their veins, which stay green. "waterlogged" stands water on the soil and wilts and yellows the lower leaves, its roots short of air. Tell them apart by where the yellow starts and whether the veins keep their green: draw each beside the others, or one after another on one plant.
  {"add": {"id": "plant", "use": "Plant", "props": {"asset": "common_sunflower", "grow": 4, "ironShort": {"$": "y"}}}}
  {"animate": "y", "from": 0, "to": 1, "at": "iron", "over": "line"}
Parts: "plant.leaf0", the lowest leaf, and on up; "plant.standingWater" (waterlogged above 0).
"organ": "apex" draws a herb's shoot tip cut along (one with two seed leaves and its leaves up a stem; a rosette refuses it): the meristem's dome under two young leaves, the elongation zone below, a node with a side bud, and auxin, made at the tip, down both flanks. Lit from one side ("light"), the auxin moves to the shaded flank, whose cells grow longer, so the shoot bends toward the light: the account most accepted, though some have found little difference in auxin between the sides. "prune" cuts the tip away: at 1 the sugar the tip drew up the stem goes to the bud, which starts while the stem by it still holds auxin; at 2 the auxin has drained and the bud has grown out. Say that sugar starts it: a tip's auxin holding the buds back is the older story, and acts later.
  {"add": {"id": "tip", "use": "Plant", "props": {"asset": "common_sunflower", "organ": "apex", "prune": {"$": "p"}}}}
  {"animate": "p", "from": 0, "to": 2, "at": "cut", "over": "line"}
Parts: "tip.auxin", "tip.meristem", "tip.youngLeaves", "tip.sideBud", "tip.petiole", "tip.epidermis", "tip.cortex", "tip.pith", "tip.lightRays" (not pruned), "tip.sugar" and "tip.pruningCut" (pruned); anchors "tip.elongationZone", "tip.shadedSide", "tip.litSide", "tip.node".
A scapose herb ("form": "scapose") has no stem above the soil: its leaves rise from a crown, its flowers on leafless stalks. Either a head of straps ("flower": {"type": "ligulate"}, count, bracts), every strap a whole flower, shut at night and after flowering, and open again at 6 as a ball of fruits, each an achene hung by its beak under a pappus; "scatter" lets the wind take them (0 whole, 1 the first away, 2 half gone, 3 a few left, 4 bare). Or cups of five petals in cymes ("flower": {"type": "cup"}, "fruit": {"type": "accessory"}), whose berry is the flower's receptacle swollen and whose achenes, the specks on it, are the fruits; "organ": "fruit" with "section" and "grow" follows one from its flower cut open (0) through petals fallen (1) and swollen (2) to ripe (3), and "runner" sends out a runner, a stem along the ground (1), that makes a new plant at its second node (2), which roots (3) and lives on as the runner withers (4). The fruits of a head leave it on the wind:
  {"add": {"id": "herb", "use": "Plant", "props": {"form": "scapose", "grow": 6, "scatter": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 2, "at": "wind", "over": "line", "ease": "linear"}
Parts: "plant.tubers", "plant.stolons", "plant.seedTuber", "plant.buriedStem", "plant.eyes", "plant.lenticels", "plant.corolla", "plant.anthers", cut "plant.pericarp", "plant.locules", "plant.gel"; "plant.scape", "plant.clock", "plant.pappus", "plant.beak", "plant.achenes", "plant.flying", up close "plant.floret", "plant.ligule"; "plant.runners", "plant.daughterPlant", "plant.daughterRoots", cut "plant.receptacle", "plant.pistils", "plant.pith".
A vine ("form": "vine") is a carnivorous climber whose leaves catch insects in pitchers: a rosette of leaves at the ground and a stem climbing a sapling beside it, held to it by its tendrils ("stem": width, color, nodes). Each leaf ("leaf": {"kind": "pitcher"}, count, length, width, petiole; "climbing" and "climbingWidth" for the blades up the stem) has its midrib running on past the blade's tip as a tendril ending in a pitcher ("pitcher"): the rosette's lower pitchers squat on the ground facing the stem, two fringed wings down their fronts ("lower", "lowerWidth", "tendril", "wing", "fringe"); the climbing stem's upper pitchers are funnels hanging from a coil of their tendrils, facing away, their wings ridges ("upper", "upperWidth", "upperTendril", "coil"). A pitcher's mouth is ringed by its peristome, a ribbed rim rolled inward and toothed on its inner edge ("peristome", "ribs", "teeth"), rising at the rear into a column under its lid ("column", "lid", "lidWidth", nectar glands under it, "lidGlands", and a spur at its hinge); inside, a waxy zone under the rim where prey slips ("waxy", its share), then the digestive zone, its glands down to the fluid ("fluid", its depth). Its flowers are small, four tepals and no petals ("flower": {"type": "apetalous"}), in a raceme at the stem's top ("count", "raceme", "peduncle"), and a plant is male or female ("sex"): a male's stamens joined in a column under a head of anthers ("androphore", "antherHead"), a female's ovary under four stigmas, ripening into capsules that split in four valves, their seeds threads that the wind carries. "grow" takes it from a seed in the lens germinating (1), its seed leaves (2) and its first leaves each ending in a pitcher two millimeters tall (3) to its rosette of lower pitchers (4), its stem climbing and in flower (5) and in fruit (6), a male's flowers fallen. Its tendrils bind it to its support, and it refuses sway. Up close "pitcher" draws a lower pitcher whole beside the same pitcher cut down its middle, its zones and its fluid, with frames magnifying its waxy surface (lunate cells under wax) and its glands under their hoods; "leaf" a climbing leaf, its tendril coiling down to an upper pitcher; "flower" a male's or a female's by "sex". "organ": "pitcher" with "section" cuts its wall through the digestive zone at its true proportions: the fluid, the cuticle and inner epidermis, glands sunk in pits under hoods at the ends of the bundles, mesophyll with spirally thickened cells, the outer epidermis with its stomata, and one gland magnified to its three layers of cells. Parts, under the plant's id: support, stem, leaves, tendrils, upperPitchers, lowerPitchers, peduncle, axis, pedicel, buds, flowers, spentFlowers, capsules, up close pitcher, wings, fringe, peristome, column, lid, spur, mouth, tendril, waxyZone, digestiveZone, fluid, cutWall, nectarGlands, lunateCells, wax, glands, hoods, petiole, blade, midrib, coil, tepals, androphore, antherHead, ovary, stigmas, capsule, valves, seeds, seedBody, appendages, in the lens seed, radicle, roots, hypocotyl, cotyledons, firstLeaves, firstPitchers, cut fluid, cuticle, innerEpidermis, glands, hoods, mesophyll, spiralCells, bundles, outerEpidermis, stomata, headCells, secondLayer, thirdLayer, bundleEnd, hood.
A climbing vine's own measures. pitcher (a vine's): lower, lowerWidth and tendril (a lower pitcher's length to its lid's hinge, width and tendril, cm), upper, upperWidth, upperTendril, coil (the tendril's coil across), wing, fringe and fringeSpacing (a lower pitcher's wings), peristome (its rim's width), ribs (apart), teeth, column and upperColumn (the rim's rise at the rear), lid, lidWidth, lidGlands (its nectar glands across), spur (all cm), waxy (the share of its inside from the rim that is waxy), fluid (its depth, a share of the height of the mouth's front), color, blotchColor, peristomeColor, innerColor, upperColor, upperPeristomeColor, stripeColor, fluidColor, and in anatomy its wall and waxyWall (µm), outerCuticle, outerEpidermis, innerEpidermis and innerCuticle (shares of the wall), gland and glandDepth (µm), density (glands a square millimeter), head, second and third (a gland's three layers of cells, µm), lunate (a lunate cell across, µm), wax (µm). Its leaves: kind pitcher (a blade on its stalk, its midrib running on as a tendril to a pitcher), count, length and width (its rosette's leaves), climbing and climbingWidth (the climbing stem's blades, cm), petiole. Its flower: apetalous (a vine's: four tepals and no petals, nectar glands on them), with count (flowers in the raceme), raceme and peduncle (cm), pedicel, length and width (a tepal's), color, inner, androphore, antherHead and antherHeadWidth (a male's stamens joined in a column under a head of anthers, cm), antherColor, ovary and ovaryWidth, pistilColor, stigmaColor (a female's ovary and its four sessile stigmas).

TREES, SHRUBS AND GIANT HERBS
The tall plants, drawn with Plant, whose props and what every form shares are on figures/plants. A tree has a trunk, limbs forking in a crown and the leaves in masses round its last forks; "grow" takes it from seedling to grown, and "year" through its year. A tree with "fruit": {"type": "pome"} blossoms in spring with its leaves, the middle flower of each cluster first, carries its fruit through the summer, ripe by autumn, and drops some; "organ": "fruit" with "section" and "grow" follows one from its flower cut open (0) through petals fallen (1) and swollen (2) to ripe (3): the flesh is the flower's cup round the ovary, and the core the ovary. A conifer is a tree with needle leaves in fascicles, its flowers cones ("flower": {"type": "cone"}, pollen cones below the seed cones), its fruit a cone, its seed winged; up close a cone's "grow" takes it over its two seasons, from pollination (0) through a year on (1) and full size (2) to ripe and open (3); cut, a needle to its hypodermis, folded mesophyll, resin canals, sunken stomata, endodermis and transfusion tissue round its two bundles. A shrub has many woody canes from its crown at the ground, no trunk ("crown": its width, its shape arching, upright or round, its canes as "limbs"), its leaves in masses along the canes and their side shoots, its canes armed with prickles where a species has them ("stem": prickles to 10 cm of cane, a prickle's length, hooked), its flowers at their tips or hanging in racemes as urns ("flower": {"type": "urn"}), its fruit a hip, its achenes in a fleshy cup, or a berry crowned by its calyx ("calyx" in "fruit"). A pseudostem herb is a giant herb, not a tree or a palm: it has no wood, and what stands as its trunk is a pseudostem, its leaf sheaths rolled tight one inside the next over a corm at the ground, which is its true stem, a rhizome ("stem": height, corm, sheaths, blotches). Suckers rise round its foot ("suckers", "sucker"), the strongest its follower, which grows on to take its place. Its crown is a few broad leaves, each a sheath running up into a petiole and a midrib under a lamina whose veins run parallel out to the margin, so the wind tears it between them ("leaf": count, rise, tears); a cigar leaf unrolls at its middle. Its true stem grows up inside the pseudostem and comes out of its top as the peduncle, and the inflorescence bends over and hangs ("flower": {"type": "bracted"}, rachis, bud): purple bracts lift one by one off the female flowers nearest the plant, which set the hands, each hand two rows of fingers ("fruit": hands, fingers, peel); after them neutral flowers, then a bare rachis to the male bud at its end. The fingers curve up, away from the ground, as they fill, never down; a cultivar that sets no seed ("seeds": 0) shows its aborted ovules as specks in the pulp, and refuses a seed. "grow" takes it from its planting sucker (0) to a leafy plant, its inflorescence out and hanging (4 to 5) and its bunch ripe as it dies back and its follower grows on (6); it is evergreen and refuses "year" and "season"; a wilt folds each lamina down along its midrib. Cut, its pseudostem across to its sheaths, the air chambers in them crossed by diaphragms of star-shaped cells, its laticifers, and the peduncle at its middle; a finger to its peel, pulp, three locules and aborted ovules; its leaf to a hypodermis under each epidermis. Parts: a tree's "tree.trunk", "tree.limbs", "tree.crown"; a pome tree's "tree.flowers", "tree.fruit", "tree.windfalls", up close "tree.kingBloom", cut "tree.hypanthium", "tree.core", "tree.carpels"; a conifer's "plant.needles", "plant.sheath", "plant.pollenCones", "plant.seedCones", "plant.scales", "plant.wing", cut "plant.resinCanals", "plant.transfusion", "plant.endodermis"; a shrub's "plant.canes", "plant.prickles", "plant.hips", "plant.berries", up close "plant.corolla", "plant.raceme", "plant.calyx", "plant.hip", "plant.wall", "plant.achenes", "plant.flesh"; a pseudostem herb's pseudostem, corm, cigarLeaf, lamina, suckers, follower, bunch, hand, finger, neutralFlowers, maleBud, up close sheath, tears, femaleFlower, maleFlower, compoundTepal, freeTepal, staminodes, inferiorOvary, floralRelic, cut sheaths, airChambers, diaphragms, laticifers, peel, exocarp, mesocarp, locules, abortedOvules, upperHypodermis, lowerHypodermis. Each is under the plant's id, as "plant.bunch".
From pollen to seed: "pollen" on that flower cut open follows pollen to one ovule, drawn again large in a lens beside it ("ovuleClose"). Pollination and fertilization are two steps, and often told as one; keep them apart. 0 the flower open; 1 pollination, pollen on its stigmas; 2 the tubes grown down the styles; 3 a tube in at each ovule, its two sperm cells let out; 4 fertilization, one of the two joined to the egg, the other to the central cell. Then hold "pollen" at 4 and take "grow" from 0 to 3: the fertilized egg (the zygote) becomes the embryo, a ball of cells (1), a heart (2), then two seed leaves (3); the central cell becomes the endosperm, the food store, mostly used up by 3; the ovule becomes the seed, its integuments the seed coat; the ovary becomes the fruit, which in a pome is the core. "grow" above 0 is refused until "pollen" is 4, since a flower that isn't fertilized sets no seed. Without "pollen" the same cut has no lens.
  {"add": {"id": "flower", "use": "Plant", "props": {"asset": "apple", "organ": "fruit", "section": true, "pollen": {"$": "p"}, "grow": {"$": "g"}}}}
  {"animate": "p", "from": 0, "to": 1, "at": "lands", "over": "line"}
Say what isn't drawn: that insects bring the pollen, from a tree of another variety where the species can't use its own; that a tube takes about a week to reach an ovule; that there are ten ovules, in five carpels, and two are cut here. Say too that the pollen, its tubes and every cell are drawn far larger than life. Its parts: style, pollen (from 1), pollenTubes (from 2); in the lens ovuleClose, carpelWall, funiculus (the ovule's stalk), integuments, nucellus, micropyle (its opening), embryoSac, egg, synergids, antipodals, centralCell, polarNuclei, pollenTube and spermCells (3), at 4 zygote and spermNuclei; with "grow", suspensor, embryo, endosperm, seedCoat, cotyledons. Its anchors "stigma" and, in the lens, each cell by its part's name.
A pseudostem herb's own measures. Its leaf: count, rise (degrees), tears (along its veins), and in anatomy upperHypodermis and lowerHypodermis (rows, hypodermis deep). Its flower: bracted (a pseudostem's), with maleLength, bud and budWidth (its male bud), peduncle, rachis (cm), bractColor and bractInnerColor.

SUCCULENTS, WATER PLANTS AND ALGAE
The plants of dry ground, of tree bark and of water, and the kelp, drawn with Plant, whose props and what every form shares are on figures/plants. A cactus is a ribbed column storing water, its leaves become spines in areoles along the ribs, arms rising as it ages, its flowers and fruit at the tips; "grow" takes it over its decades to its arms; it is too stiff to sway, and its pleats fold in as it wilts and shrinks; up close its "leaf" is an areole and its spines; cut, its stem across to its ribs, chlorenchyma, water-storing parenchyma, woody rods, with its skin magnified to a stoma sunk in its pit. A rosette is stemless, its thick leaves storing water in a spiral at the ground, flat or hollowed above and convex below, toothed at their margins ("leaf": count, thickness, dry (its thickness short of water), channel, tooth, toothSpacing, spots, bloom), offsets round its base ("stem": offsets, offset), a flowering stalk from its middle ("flower": scape, raceme) carrying tubular flowers ("type": "tube") that hang as they open, from the raceme's foot up, and ripen into capsules; "grow" takes it from its seed through a young rosette (3) to the grown one with its offsets (4), its scape rising and flowering (5) and its capsules ripe (6); it is too stiff to sway, and its leaves thin as their water store shrinks, their margins rising, as it wilts. Cut, a rosette's leaf across to its green rind round its colorless water store, one ring of bundles at the rind's inner edge, its skin magnified to a stoma, its guard cells and substomatal chamber over the rind's cells, and a bundle magnified to its xylem, phloem and the pericyclic cells holding its latex, the water store's large cells under it (a rosette is stemless, and refuses a stem cut); on it "days" keeps a CAM leaf's hours, its stomata open by night and shut by day, its cells' vacuoles filling with malic acid overnight and spending it by day. An aquatic is rooted in the mud from a rhizome, its leaves floating on long stalks with their stomata on top, its flowers at the surface closing each night, its fruit drawn under; it neither sways nor wilts; "organ": "petiole" cuts its leaf stalk across its air canals, and its leaf cuts to its stomata on top. Or it floats free ("root": {"type": "free"}), a colony of fronds on the water, each stem and leaf in one ("leaf": kind "frond", "colony"), budding daughters from a pouch either side of its base, one root hanging from each, sheathed at its base and capped at its tip, its rare flower a spathe round two stamens and a pistil, its fruit a utricle round a ribbed seed; "grow" takes it from one frond (0) to its colony, daughters budding from daughters (6), and "sway" drifts its fronds on rippling water, their roots trailing; "organ": "root" draws its root from sheath to cap, and a frond cuts to its stomata on top, green cells over one layer of air chambers, raphides and a strand with no tracheids. A kelp ("form": "kelp") is a brown alga, not a plant: Plant draws it because seaweeds are filed with the plants, and it has no roots, stem, leaves, flowers, fruit or seeds, so call its parts by their own names, never a plant's. Its holdfast, a cone of branching haptera, grips a rock under water as deep as its "size", the depth from the rock to the surface in centimeters. A short primary stipe forks near the holdfast, its basal dichotomies, into its fronds: each frond is a stipe carrying blades at intervals, each blade joined to the stipe by its gas bladder (a pneumatocyst), and at each growing tip an apical scimitar blade splits new blades off its inner margin. The fronds rise through the water and trail along the surface, together a canopy; near the base sporophylls, branched blades on short stipes, bear sori, dark patches of sporangia that release zoospores. Its shape is "thallus": the holdfast and its haptera, the primary stipe and its forks, how many fronds, the stipe's width, how far the canopy trails, a blade's length, width, teeth and spacing, its bladder's size, one at each blade ("bladder": "each") or one bulb at each stipe's top with its blades streaming from it ("terminal", with "blades" and the "clusters" they grow in), the apical blade and its laterals, the share of the stipe hollow at its top ("hollow"), widening to "apophysis" under the bulb, the blade's "surface" (corrugated or smooth) and "ruffle", the sporophylls or a "sorus" on the blades, a zoospore's length and the colors. A kelp whose one stipe ends in a bulb ("dichotomies": 0, "fronds": 1, "bladder": "terminal") has no forks, apical blade or spaced blades, and refuses their measures; its stipe is solid and slim below and hollow at its top, round a gas-filled cavity open into the bulb. "grow" runs its life: in the lens, zoospores swimming (0), settled into male and female gametophytes (1), an egg on the female fertilized by antherozoids (2), and the young sporophyte, a blade on a tiny holdfast (3); then its fronds rise, the first at the surface by 4, a canopy with ripe sori by 5, every frond up by 6. "sway" is the swell's surge, swinging the fronds and the canopy over the still holdfast. It refuses "wilt" (the water holds it up), "year" and "season" (each frond lives some months and is replaced), "days", "light", "roots" and every plant organ, each refusal naming the kelp's part to ask for instead. "organ": "blade" draws a blade on its pneumatocyst, its surface corrugated, its margin toothed and magnified, or a terminal bulb on its hollow upper stipe, the blades' short forked bases on its top and the blades streaming from them; "holdfast" its haptera on the rock under the primary stipe and its forks; "apex" a frond's growing tip, its scimitar blade splitting; "spores" a sporophyll's sori, or the sori on a blade, one dropped off whole as ripe sori do, a frame magnifying the sporangia releasing zoospores, and with "grow" 0 to 3 its life in the lens up close. "section": true cuts a "stipe" across, its meristoderm, cortex and medulla, and the trumpet hyphae in a ring where the cortex meets the medulla, the sieve elements that carry its sugars, phloem-like but evolved apart from a plant's phloem, so never call them phloem; a hollow stipe is cut under its bulb, a wall round its gas-filled cavity (gas, never air), its solid lower stipe beside it at the same scale; or a "blade" across, the same tissues in a sheet. Parts: a cactus's "plant.arms", "plant.areoles", "plant.spines", cut "plant.chlorenchyma", "plant.parenchyma", "plant.woodyRods", "plant.stoma"; a rosette's offsets, scape, raceme, buds, floralBracts, capsules, up close marginalTeeth, spots, bloom, axis, floralBract, perianthTube, valves, cut hydrenchyma, rindCells, vacuoles, pore, substomatal, pericyclic, storageCells; an aquatic's "plant.water", "plant.mud", "plant.rhizome", cut "plant.airCanals"; a floating plant's "plant.frond", "plant.daughters", up close "plant.pouch", "plant.rootSheath", "plant.rootCap", "plant.spathe", "plant.utricle", cut "plant.airChambers", "plant.strand"; a kelp's rock, holdfast, haptera, stipes (or its one stipe and its apophysis), blades, pneumatocysts (or its one pneumatocyst), apicalBlade, canopy, sporophylls, sori, up close blade, pneumatocyst, corrugations, marginalTeeth, primaryStipe, dichotomies, splitting, bladeBases, fallingSorus, sporangia, in the lens spores, maleGametophyte, femaleGametophyte, oogonium, egg, antherozoids, youngSporophyte, cut meristoderm, cortex, medulla, trumpetHyphae, lumen, lowerStipe. Each is under the plant's id, as "plant.sori". An epiphyte ("form": "epiphyte") grows on a tree's branch, not in the ground, and is drawn on the bark of one: its short stem hidden by the sheaths of its few fleshy leaves ("count", "thickness") hanging in two ranks; its aerial roots ("root": {"type": "aerial"}, with "count", "depth" how far they hang, "spread" how far they run along the bark, "tip" and "tipColor"), silvery with the dead cells of their velamen and green at their tips, always drawn, so it refuses "roots"; an arching spike from below its leaves ("spike", its "branches", "count" the flowers on it) of orchid flowers ("flower": {"type": "orchid"}), each of three sepals ("sepal", "lateral"), two broad petals ("length", "width") and a lip ("lip", "lipWidth") of side lobes and a midlobe with a "callus" and two "cirri", round a "column" carrying its "pollinia". "grow" takes it from a dust seed on the bark in the lens, germinating with a fungus (1), through its protocorm (2) and its first leaf and root (3) to its leaves (4); its spike rises and its flowers open in succession from its foot (5), then fall, a pollinated flower's ovary ripening into a capsule (6). It refuses sway, year and season. Up close "flower" is face on, its pedicel and ovary twisted half a turn behind it so its lip hangs lowest, with a frame on its column: the anther cap, the pollinarium (pollinia on a stipe to a sticky viscidium), the rostellum and the stigma; "fruit" a capsule with its withered flower and a ripe one split, its dust seed drifting out; "seed" a dust seed, its embryo in a loose seed coat with no endosperm; "organ": "root" with "section" cuts an aerial root across, its velamen and the exodermis with a passage cell, the green cortex, the endodermis and pericycle round arches of xylem, phloem and a pith; "leaf" with "section" a leaf with a hypodermis under its upper face and stomata only below. Its parts: host, aerialRoots, rootTips, leaves, flowerSpike, flowers, spikeBranch, buds, spentFlowers, capsules, up close pedicelOvary, dorsalSepal, lateralSepals, petals, lip, sideLobes, streaks, midlobe, callus, cirri, column, antherCap, pollinia, pollinariumStipe, viscidium, rostellum, bud, capsule, valves, dustSeeds, floralRelic, seedCoat, embryo, airSpace, sheath, in the lens bark, hyphae, protocorm, pelotons, rhizoids, firstLeaves, root, cut velamen, exodermis, passageCells, cortex, endodermis, pericycle, stele, pith, velamenCells, exodermisCells, cortexCells.
A rosette's own measures, in its leaf: count, thickness (cm, at its middle), dry (its thickness short of water), channel (its upper face's hollow, of its thickness), tooth, toothSpacing (cm), toothColor, spots, spotColor, bloom (0 to 1) and bloomColor, and in anatomy its chlorenchyma (mm a face), rindCell and rindCellWidth, storageCell (µm), latex (its color) and a CAM leaf's acidDusk and acidDawn (mmol H+ a kilogram).
An epiphyte's own measures. Its leaf: count, thickness (cm) and upperHypodermis. Its flower: orchid (an epiphyte's), its petals length and width, with sepal and sepalWidth (the dorsal sepal), lateral and lateralWidth (the lateral sepals), lip and lipWidth (across its side lobes), cirri, callus (cm across), column, pollinia and pollinium (cm), spike (cm), branches, count (flowers on it), pedicel, sepalColor, lipColor, callusColor, streakColor, columnColor, antherColor (its anther cap), pollenColor (its pollinia), pistilColor (its pedicel and ovary).
A kelp's own measures. thallus (a kelp's): holdfast, holdfastHeight, haptera (cm), primary (the primary stipe, cm), dichotomies (its forks), fronds, stipe (cm across), canopy (cm trailing on the surface), blade, bladeWidth, tooth, spacing (cm along a frond), bladder (each: one at every blade; terminal: one bulb at each stipe's top) with blades (a terminal bulb's) and clusters (they grow in), bladderLength, bladderWidth, apex (the apical blade, cm), laterals (blades splitting off it), hollow (the share of the stipe hollow at its top) and apophysis (its width under the bulb, cm), surface (corrugated, smooth), ruffle (the margin's length over the blade's), sporophylls, sporophyll, sporophyllWidth, sorus (a sorus's length on a blade, cm, where the sori are on the blades), color, shade, stipeColor, holdfastColor, soriColor, zoospore (micrometers), and in anatomy a stipe cut's meristoderm and medulla (shares of its radius) and a hollow stipe's wall.
GROWING THINGS
Stem draws anything that grows along a line and tapers: a root, a shoot, a leaf, a tendril, also a river or a nerve. One prop, grow (0 to 1), grows it; a root grows from its tip along a path that stays put, and "growth": "whole" grows a shoot's whole shape, so its hook stays at its tip. Root hairs keep their keys as the root lengthens, and grow in behind a bare tip:
  {"add": [{"id": "root", "use": "Stem", "props": {"from": [0, 0], "heading": -90, "turn": -15, "wave": 6, "length": 3, "grow": {"$": "g"}, "width": 0.09, "tip": 0.03, "color": "#efe6cf", "hairs": {"every": 0.07, "length": 0.2, "bare": 0.4}}},
           {"id": "shoot", "use": "Stem", "props": {"from": [0, 0.1], "heading": 95, "turn": {"$": "150 * (1 - g)"}, "curl": 2, "growth": "whole", "length": 2.5, "grow": {"$": "g"}, "color": "green-light"}},
           {"id": "leaf", "use": "Stem", "props": {"from": {"$": "@shoot.tip"}, "heading": 70, "turn": -50, "length": 1.5, "grow": {"$": "clamp(3 * g - 2, 0, 1)"}, "width": 0.35, "profile": [0, 1, 0.7, 0], "color": "green"}}]}
heading is degrees (90 up, -90 down) and turn the degrees it bends by its tip; curl saves the bend for the tip, wave sways it. Anchors: base, tip, and @root.at(5) halfway along. Give it no place: it draws where "from" is.

SPEECH AND THOUGHT
Bubble puts words in someone's mouth. Its tail points at the node or part in "to" and stops short of them, and it takes no place: it sits beside its speaker and follows them as they move. It finds room beside the speaker clear of every word on screen, headings and labels included, and of as much drawing as it can, above first, then the side facing into the frame, then below; "side" keeps it to one side, and "offset" nudges it from where it lands.
  {"add": {"id": "says", "use": "Bubble", "props": {"to": "sam.mouth", "text": "You never listen."}}}
  {"add": {"id": "thinks", "use": "Bubble", "props": {"to": "dog.head", "kind": "thought", "text": "is that the vet?"}}}
A reply lists the bubble it answers in "avoid" and moves clear of it, as it does of words. Set "text" for the next line rather than adding a new bubble.

THINGS AND SIGNS
Icon draws a small sign for a thing, a place, a living thing or an idea, in the house style. The icons, by kind:
${iconCatalog()}
Plurals and other common words find the same icon. A row of them sets out what something needs, or the steps it takes:
  {"add": [{"id": "s1", "use": "Icon", "props": {"name": "glove", "label": "gloves on"}}, {"id": "s2", "use": "Icon", "props": {"name": "spray", "label": "spray"}},
           {"id": "steps", "use": "Row", "props": {"items": ["s1", "s2"], "gap": 0.8}}]}
"level" (0 to 1) fills a bowl, pot, cup, bottle, spray or bucket, sizes a burner's or a fire's flames and a factory's or a reactor's smoke, is the time gone on a timer or an hourglass and the hour on a clock, a thermometer's reading, how much of a candle is left, how many footprints show and how far a chest is open: bind it to a param and animate the param. A thermometer beside a falling readout:
  {"add": {"id": "temp", "use": "Icon", "props": {"name": "thermometer", "level": {"$": "1 - cold"}, "label": "surface"}}}
An icon's pieces are keyed ("burner.flameM", "timer.hand", "thermometer.column") for focus, pulse and Callouts.

THE SKY
Sun is a light that glows; Planet is a sphere lit from one side, its day side turned to whatever its "light" names; Orbit is a path round a node that another node rides. A year in three nodes:
  {"add": [{"id": "sun", "use": "Sun", "props": {"shine": {"$": "1 - dark"}}, "place": {"center": [-3, 0]}},
           {"id": "orbit", "use": "Orbit", "props": {"r": 3.6, "squash": 0.7, "arrows": 3}, "place": {"origin": "sun"}},
           {"id": "earth", "use": "Planet", "props": {"light": "sun", "spin": {"$": "365 * t"}}, "place": {"along": "orbit.path", "param": "t"}}]}
  {"animate": "t", "to": 1, "at": "year", "over": "line", "ease": "linear"}
As t runs from 0 to 1 the Earth goes once round, its night side always away from the sun, and spin turns its continents into the dark; the orbit is squashed, seen from above, so on its far side the Earth shows its day and on the near side its night. For seasons, "tilt": -23.4 with "axis": true and "poles": true leans its axis the same way all year round, and @earth.north is its north pole. "kind" draws any planet, its belts, spots and rings where they are: {"kind": "saturn", "r": 1, "tilt": -20}. "shine" from 1 to 0 puts a Sun out to a cold ember that still shows; a Planet's "lit" from 1 to 0 lets night fall on its day side too, as when that light goes out. The moon's phases are a moon lit from beside and behind or in front: {"kind": "moon", "light": 0, "elevation": -50} is a crescent, 50 a gibbous moon, 90 a full one. Orbit's "from" and "to" (degrees) draw part of one; a rider sets off at "from" and goes the way it goes.

PHOTOGRAPHS AND PICTURES
${PICTURE_WAYS}
  {"add": {"id": "rex", "use": "Image", "props": {"src": "https://example.com/rex.jpg", "height": 3, "caption": "Rex, at two"}}}
It keeps its proportions; give width and height both to crop it to fill them, and radius to round it, half its size for a circle. A picture of the person's own is warmer than any drawing: when they have one, ask for it.

COLORS
Rig, Person and every animal are drawn as flat illustration, with no outline round their parts: a near limb carries a little more light than the body and a far one a step less, so parts show apart by tone, and a black coat, a dark bird or dark hair is lit along its top so it shows on the dark background. "outline" draws a cartoon's line in one color, heavy round the whole figure and thin where its parts cross, one weight in the frame however large the figure is drawn. Leave it off unless a figure must stand off a busy picture, and then give it to that figure alone.
People, animals, suns, planets and pictures keep their true colors on a light background, where the viewer restates palette colors; Bubbles, Icons and captions follow the theme as Boxes do. The library's species, drawn once for both backgrounds, are also held off each one: a color too dark for the dark background is painted just light enough to show there, and one too light for white just dark enough, so a black claw and a white petal read in both themes. A trueColor of your own is painted as written in both. In a component of your own, trueColor: true on an element or a group keeps the colors a thing has of its own, such as skin, fur or wood. An outline drawn there with pen: 0.03 in place of width keeps that weight in the frame however far the node is enlarged, thinning only when it is drawn smaller, as a figure's "outline" does.

PITFALLS
- A Bubble given a "place" is moved off its speaker: leave it out; it finds its own room, and "side" and "offset" adjust it.
- Long speech wraps at "maxWidth" (3.4): keep a bubble to a sentence; say the rest.`,
  },
  effects: {
    when: "light and matter: glow, blur and light that adds up, gradients and a ribbon fading along its length, motion trails and afterimages, particles (sparks, smoke, fire, rain, snow, confetti, bubbles), pouring, sprinkling and spraying from one thing onto another, a liquid filling a container or flowing as a stream, a pile of pieces building up",
    components: ["Particles", "Liquid", "Trail"],
    body: String.raw`LIGHT
In your own components every element takes glow, blur and blend, and a group passes them to what it holds:
  arc(1, 20, 160, { color: "#5fd7ff", width: 0.1, glow: 0.4 })   // a halo of its own light reaching about 0.4
  circle(0.5, { fill: "orange", stroke: null, blur: 0.2 })        // edges softened over about 0.2
  group({ blend: "screen" }, beams)                               // light adds up where they overlap
blend "screen" adds light as two projectors do, so overlapping glows brighten toward white and never darken; there is no "add", since screen is how added light looks short of white. On a light background both still show, as ink. Each glowing or blended mark is drawn as a layer of its own: a burst of sparks is fine, hundreds of marks are not. A sun or a star that glows needs no code: Sun (guide: figures).

GRADIENTS
fill and stroke take a gradient, in the element's own coordinates:
  rect(2.4, 1.4, { fill: linear([-1.2, 0], [1.2, 0], ["blue", "white"]) })
  circle(0.8, { fill: radial([0, 0], 0.8, ["white", "teal", "transparent"], { focus: [-0.3, 0.3] }) })   // a glass bead, lit off center
  arc(2.3, 160, 20, { width: 1.9, cap: "butt", stroke: along(["transparent", "#5fd7ff", "white"]) })   // a ribbon fading along its length, without seams
Stops are colors spread evenly, or [offset, color] pairs. "transparent" fades the color beside it out without passing through gray. along() follows a stroke however it bends, so a slash's ribbon is one arc, not dozens of quads.

TRAILS AND AFTERIMAGES
A motion written as a function of a phase can say where it was a moment ago:
  trail((s) => tipAt(s), { now: p.s, frames: 16, dt: 0.004, since: 0.15, width: 0.08, glow: 0.2 })   // fades from clear to its color at the head
  echoes(p.s, { frames: 3, dt: 0.02 }, (s, fade) => sword(s, fade))   // copies at earlier phases, the oldest faintest; draw each with opacity fade
Without code, a Trail follows the formula that moves a node, over the param it moves with:
  {"id": "tail", "use": "Trail", "props": {"point": "[2 * cos(2 * t), 2 * sin(2 * t)]", "over": "t", "span": 0.6, "glow": 0.15}}

PARTICLES
A burst fires on a word. Give it a param and animate it from 0 to 1, linearly, over the words it should last:
  {"add": {"id": "sparks", "use": "Particles", "props": {"kind": "sparks", "t": {"$": "hit"}, "from": {"$": "@anvil.strike"}}}}
  {"animate": "hit", "to": 1, "at": "strikes", "over": "metal", "ease": "linear"}
Speeds are distances per unit of t and lives spans of it, so a shorter span plays the same burst faster. A burst's particles all die by t = 1, so it is gone when its animation ends. Sparks, confetti and dust burst; smoke, fire, rain, snow, bubbles, magic, sprinkle, spray, drip, swirl and splash keep coming while "emit" runs: give them a clock, "t": {"$": "t"}, to keep smoke rising after the narration ends. "to" aims each particle to land there, falling on the way: {"kind": "sprinkle", "from": {"$": "@mill.tip"}, "to": {"$": "@pan.floor"}}. "path" runs drops along a route; "swirl" turns specks round "from". In code, particles({ kind, t, from, ... }) takes the same options.

POURING AND FILLING
A Liquid either fills a container to a level or flows as a stream. Two Liquids driven by one param pour batter into a pan as its level rises:
  {"id": "batter", "use": "Liquid", "props": {"inside": "pan.inside", "level": {"$": "0.7 * flow"}, "color": "#e8d9a0"}}
  {"id": "stream", "use": "Liquid", "props": {"from": {"$": "@bowl.lip"}, "to": {"$": "@pan.floor"}, "t": {"$": "flow"}, "color": "#e8d9a0"}}
  {"animate": "flow", "to": 1, "at": "pour", "over": "line", "ease": "linear"}
A body fills a node or a keyed closed shape of one, such as a pan drawn with its inside as its own closed path keyed "inside"; or give "outline" points. "wave" and "phase" lap its surface, "bubbles" and "foam" froth it. A stream falls from "from" onto "to" in an arc, thinning, with a splash; "path" runs one along points instead, for a gutter or a pipe.

PILES
"pile" settles Particles into a mound on "from" instead of flying them, and t is how much has landed, so one param pours grain and piles it up:
  {"id": "grain", "use": "Particles", "props": {"pile": {"width": 2.4, "height": 1}, "shape": "grain", "count": 80, "t": {"$": "flow"}, "from": {"$": "@pan.floor"}}}
Pieces are pebbles, grains, cubes, coins or dots; size is each one's radius, [least, most].

PITFALLS
- Particles, a streaming Liquid and Trail draw where their points are: give them no place, and points as expressions, {"$": "@node.anchor"}.
- Add a Liquid after its container, so it sits in it rather than behind it.
- A burst animated with the default ease starts slowly; animate its t with "ease": "linear".`,
  },
  sources: {
    when: "any story built on research: a badge on each claim for how sure it is, what you checked first-hand against what a source reports and what is inferred or contested; citing books, papers, documentation, pages and code; linking a node to a page or to a file and line of code",
    components: [],
    body: String.raw`HOW SURE EACH CLAIM IS
A story built on research marks every claim with where it comes from and how sure it is, so what was checked reads apart from what a source only reports and what is inferred, and no hedge is spoken. A line or a node cites sources by id and gives its "confidence"; the viewer numbers the line's caption, [1], [2], and badges the node at its top right corner: a check for "verified", a ring for "reported", a question mark for "contested".
  {"say": "When the flood never came, the most committed members believed harder.", "cite": "festinger", "confidence": "reported"}
  {"add": {"id": "est", "use": "Text", "props": {"text": "≈ 2.9 words a second"}, "cite": "sched", "confidence": "verified"}}
  {"set": "claim", "confidence": "contested"}   ← null takes a citation away
"verified": you checked it first-hand: ran the code, read the source, measured. It may cite nothing.
"reported": a source says so, documentation, a paper, an article, and you did not check it; the default when a line cites.
"contested": sources disagree, or the evidence is thin, as for a claim you inferred.
"confidence" on the story is how sure a citation is where it says nothing, for the beats committed from then on; a line or node that says it wins:
  "story": {"confidence": "verified"}   ← every claim checked first-hand
Mark the claim where it is made: badge the node that shows it, and the line that says it.

SOURCES
Declare the story's sources by id in any beat's "story"; they last for the whole story. A beat's "sources" merge into the story's: give only the sources it adds or changes, and every other stays as it is. null drops one:
  "story": {"sources": {"festinger": {"title": "When Prophecy Fails", "by": "Festinger, Riecken & Schachter", "year": 1956},
                        "sched": {"title": "scheduler.ts", "by": "vizmode", "url": "https://github.com/vizmode/vizmode/blob/main/packages/scene/src/schedule.ts#L113", "note": "schedule()"}}}
The footnote numbers follow the order the story first cites each source. A mark or badge whose source has a "url" opens it when tapped, so give one wherever a source is online. The player's Sources list, in the exported page too, names every source by its number with its link and the claims citing it.

SOURCES CARD
"sourcesCard": true on the story ends it on a card of every source it cites, numbered as the captions mark them, each a link; false takes it away:
  "story": {"sourcesCard": true}
The card shows once the story has played to its end; a video holds it a few seconds after the last line, every address written out.

LINKS
"link" on any node opens an http or https page beside the scene when the node is clicked in the viewer:
  {"id": "repo", "use": "Box", "props": {"label": "vizmode on GitHub"}, "link": "https://github.com/vizmode/vizmode"}
A Code panel links to the file and lines it shows (guide: code).

PITFALLS
- Cite where the claim is made: the line that says it, or the node that shows it, not every node near it.
- A cited id must be one of the story's sources; declare new ones in the same beat.`,
  },
  components: {
    when: "drawing the thing you are explaining as your own component in TypeScript: its shape, parts keyed so the script can label, move and animate them, a mechanism driven by one param, a cutaway into its inside, one drawing carried through stages, an exploded view",
    components: [],
    parts: COMPONENT_PARTS,
    body: String.raw`YOUR OWN COMPONENTS
Draw what you are explaining as a component of your own, and use it like any other node. It lasts for the session, and a later beat may replace it. Put it in the beat's "library".
Always draw every keyed part, at opacity 0 while it is absent, rather than leaving it out of the drawing: a part drawn only sometimes is missing whenever it is not drawn, and every label, focus, pulse or relation that names it is then an error, while a part at opacity 0 is still there to name, and fades in where it stands.
  group({ key: "shell", opacity: p.shell > 0 ? 1 : 0 }, [...])   not   if (p.shell > 0) out.push(group({ key: "shell" }, [...]))
  import { component, z, rect, circle, text, group, … } from "vizmode";   // import what you use, of all it offers: ${vizmodeExports()}
  export default component({
    describe: "A loss curve with a ball at x.",
    props: z.object({ f: z.string().default("x^2"), x: z.number(), size: z.tuple([z.number(), z.number()]).default([6, 4]) }),
    render(p, ctx) {
      const a = axes({ x: [-3, 3], y: [-0.5, 9], width: p.size[0], height: p.size[1], xLabel: "$\\theta$" });   // centered on 0,0
      const f = fn(p.f, ctx.params);
      return [a.el, a.plot(f, { key: "curve", color: "blue" }), circle(0.12, { key: "ball", at: a.map(p.x, f(p.x)), fill: "yellow", stroke: null })];
    },
    anchors(p, ctx) {   // optional: named points in the component's own coordinates, read as @node.ball; a keyed element is already one, @node.key, wherever a group moves it
      const a = axes({ x: [-3, 3], y: [-0.5, 9], width: p.size[0], height: p.size[1] });
      return { ball: a.map(p.x, fn(p.f, ctx.params)(p.x)) };
    },
    bounds(p) { return [-p.size[0] / 2, -p.size[1] / 2, p.size[0] / 2, p.size[1] / 2]; },   // optional: a fixed layout box, so a drawing that changes with a param does not move its neighbors
  });
bounds, like anchors, takes the props, so the box can follow a part that is there only sometimes, and stays fixed while a param moves things:
  bounds(p) { return [-1.2, -0.8, p.whisk ? 2.4 : 1.2, 0.8]; }   // a bowl, wider on the right when its optional whisk is drawn
A place's {"fit": true} and {"fill": true} size the node by its box: bounds when given, else what it draws. Draw within bounds, since what lies outside them is not fitted and can run off the frame or under the captions, and the check names a part that runs past them, by how far; without bounds, a drawing that a param grows past the room is shrunk as it grows. fill spreads only a Row's or Column's gaps; on your own component it fits.
Anchors numbered in a row, such as cells c0 … c15 of a memory strip, can be read by a number an expression computes: declare indexed: { cell: "c" } beside anchors, and @strip.cell(pc) reads c3 when pc is 3, and between c3 and c4 when it is 3.5.
Elements all take key, at: [x, y], rotate (degrees), scale, pivot: [x, y], color, fill, stroke, width, dash, opacity, cap, join and trueColor, and are drawn in the order returned. They also take glow, blur and blend, and fill and stroke take gradients, in the element's own coordinates: linear(from, to, stops), radial(center, radius, stops, { focus? }) and along(stops), the stops colors spread evenly or [offset, color] pairs; trail(), echoes() and particles() draw motion trails, afterimages and sparks (guide: effects).
  A gradient's stops are values like any other, so code can compute them: two stops at one offset make a hard edge, and an edge that moves with a param colors a shape up to a point, linear(a, b, [[0, "teal"], [x, "teal"], [x, "gray"], [1, "gray"]]); stops built from a list give each stretch of a stroke its own color with along().
  pivot is the point rotate and scale turn about, in the element's own coordinates, so a joint swings about itself: group({ key: "leg", pivot: [-1.4, -1.9], rotate: angle }, [thigh, shin]) turns the leg about its hip. A set of a prop that cannot blend, a door's "open": true or a pose's name, swings each part about its own pivot to its new drawing, so a door stays on its hinge and a forearm on its elbow.
  opacity on a group, or on a component it uses, fades what it holds as one picture, its parts still covering one another: an outline drawn under a fill stays hidden as the group fades, group({ key: "bone", opacity: p.shown }, [outline, fill]).
  at moves the element after it turns, pivot and all, as a node's place moves it after its rotate: { at: [0.7, 0.4], rotate: -35, pivot: [0.85, 0] } turns 35° clockwise about its own [0.85, 0], which ends at [1.55, 0.4]. A positive rotate turns counterclockwise, y up.
  cap ends open strokes "round" (the default), "butt" or "square"; join turns their corners "round" (the default), "miter" or "bevel". A thick line(hip, foot, { width: 0.33 }) ends round, as a limb does.
  trueColor: true keeps colors as written on a light background, where palette colors are restated: give it to skin, fur and wood, on a group around them. A dark eye left to the theme turns white.
  container: false on a shape or group says it holds no words, a shadow set off behind a card or a cursor drawn round a word, so the check judges no text by its edges.
  spill: true on a shape or group is light that spills past the thing drawn, a star's corona or a lamp's pool of light: drawn, but outside the layout box, so placing leaves it out and the checks let it run off the frame.
  The check warns of a part drawn over another node in a color too close to it to be seen apart, cream bones on a pink stomach lining: make one of them lighter or darker, to a contrast of 3:1, or outline the part in a color that stands out from both. A part of a different hue, yellow-green juice on the same pink, reads and passes.
The elements:
  path(svgPathData) line(a, b) polyline(points) polygon(points) curve(points, {closed}) rect(w, h, {radius}) circle(r) ellipse(rx, ry) arc(r, a0, a1)
  arrow(from, to, {bend, head, double, label, labelSide, labelSize}) text(s, {size, font: "sans"|"serif"|"mono", weight, italic, align, valign, maxWidth, halo, backing}) math(tex, {size, align, valign})
  group({style, clip?}, [children]) use("Component", props)
  blob(rx, ry, {seed, wobble}): a smooth closed shape wobbling around an ellipse, 0.1 a cell, 0.3 an amoeba; another seed gives another of the kind
  text() aligns left by default: pass align: "center" to center a label in a box. align is "left", "center" or "right" of at; valign puts at on the first line's "baseline" (the default), or the text's "top", "middle" or "bottom"; math() takes both the same, left and baseline unless told. halo: true rings its letters with the background's color, so they read over lines drawn beneath them; a color instead matches what the text sits on. backing: true paints a box of the background behind the whole text instead, hiding a dashed line beneath that would show between a halo's letters. text("") draws no letters and so no keyed part: a label, focus or relation that names it is an error. To blank a text the script names, keep its words and give it opacity: 0.
Paint: color is an element's color and its children's: the stroke of a path, the fill of text and math. A path is stroked in its color (ink unless given), width 0.04, and not filled; text and math are filled in it and not stroked. fill: "teal" fills a path, and fill: "currentColor" fills it in its own color; fill: null (or "none") takes the fill off, and stroke: null (or "none", or width: 0) the stroke, as for a shape drawn as a fill alone.
Shapes are drawn about their own middle: rect(2, 1, { at: [3, 0] }) is centered on [3, 0], not cornered there, and circle, ellipse and blob likewise; line, polyline, polygon and curve go through the points given.
arc(r, a0, a1) is part of a circle about 0,0, from a0 to a1 in degrees counterclockwise from +x (0 to the right, 90 straight up), turning counterclockwise when a1 is the larger and clockwise when it is the smaller: arc(1, 0, 90) is the upper right quarter. path() data has y up, as everything here does, so an SVG "A" command's sweep flag is the mirror of a browser's: 1 turns counterclockwise as seen, 0 clockwise. Prefer arc(), which has no flag.
arrow(from, to) runs exactly from point to point: it has none of the Arrow node's gap, so end it short of a shape yourself. A positive bend bows its middle to the left of travel, up on an arrow running right and down on one running left; a negative bend bows it right.
LABELS BESIDE LINES
labelAlong(line, t, text, {side?, gap?, key?, size, color, halo, …}) sets text beside a line, t of the way along it by length (0 its start, 0.5 its middle): upright, never turned along the line, and its letters kept clear of the line whatever the line's angle. The line is a list of points, or an element drawn beside the label: line(), polyline(), curve(), arc(), path() or arrow(). Without a side it takes whichever side the rest of the drawing leaves clearer; side "left" or "right" of the line's direction holds it there, as a line a param turns needs, or the label crosses over when the other side clears. It is keyed after its line, "vLabel" for "v":
  const v = arrow([0, 0], tip, { key: "v" });
  return [grid, v, labelAlong(v, 0.6, "v")];
arrow()'s label sits beside its middle the same way: outside its bend, on a straight arrow the clearer side, unless labelSide is "left" or "right"; labelSize is its size (0.32).
group({ clip: [x0, y0, x1, y1] }, children) shows only what of the children lies inside the box, so threads end at the edge of the cloth without computing where they cross it. clip also takes a polygon's points or a closed shape: rect(w, h, {at}), circle(r), ellipse(rx, ry), blob(rx, ry).
cutaway({key, window, open?, ground?, rim?}, children) cuts a window into what is drawn before it and shows the children through it: an owl's gut through its feathers, the pistons in an engine block. The children are clipped to the window, over a dark ground, with a dashed rim round the cut; open (0 to 1) opens it from its middle. Its key names it as a part: Callouts point into it (guide: diagrams), and a drill-down dives through it (guide: motion).
  cutaway({ key: "inside", window: curve(points, { closed: true }), open: p.cut }, [throat, group({ key: "gut", at: [0.45, -0.55], scale: 0.45 }, [use("Gut", {})])])

ONE THING THROUGH STATES
To carry a drawing through stages, a mouse to a skeleton to a pellet, write each stage as a pose and let keyframes give the moment between, rather than a lerp per part per stage. A pose names parts by key, or is any object of values, a yolk's size and an embryo's color over 21 days; a value a pose leaves out runs between the poses either side that give it, numbers, points and colors blend, and each stretch eases, "smooth" unless the third argument says otherwise:
  const pose = keyframes({ 0: { skull: { at: [1.1, 0.1], rotate: 0 }, fur: { opacity: 1 } }, 1: { fur: { opacity: 0.25 } }, 2: { skull: { at: [0.4, 0], rotate: 40 }, fur: { opacity: 0.9 } } }, p.stage, { ease: "linear" });
  group({ key: "skull", ...pose.skull }, skull())   // the skull's at and rotate at this stage
A point blends, and so does a flat list of numbers of the same length in each pose, item by item; a list of points, [[x, y], …], does not: it holds until the next pose, then jumps. For an outline that changes shape, key its points ({ tip: [x, y], heel: [x, y] }), which blend one by one, and list them for polygon() after.
For an exploded view, group({ explode: t }, parts) takes the group's keyed children apart into a grid as t goes 0 to 1, each from where it sits to a cell of its own, turning flat; or {t, rows: [["skull", "jaw"], ["v1", "v2", "v3"]], gap, at, columns} to choose rows of like parts and where the grid goes:
  group({ key: "bones", explode: { t: clamp(p.stage - 2), at: [0.6, 0], rows: ROWS } }, BONES.map((b) => group({ key: b.key, ...pose[b.key] }, b.draw())))
Helpers:
  axes({x: [min, max], y: [min, max], width, height, xStep?, yStep?, xLabel?, yLabel?, numbers?, xAxisAt?, yAxisAt?}) returns {el, map(x, y), plot(f, {from?, to?, ...style})}; plot clips to the axes' ranges; labels are plain text, or TeX in dollars; ticks carry their numbers unless numbers: false; the x axis crosses at y = 0 when the range holds 0, as a graph of a function has it, and xAxisAt: "bottom" puts it along the foot, as a chart of data has it (yAxisAt: "left" likewise)
  fn("formula in x", ctx.params) returns (x) => number
  vec.add sub scale lerp len dist norm perp rotate polar; mix(color1, color2, t); ctx.params
  ctx.random(seed) returns a generator: const r = ctx.random(7), and each r() is the next number from 0 up to 1, the same sequence for the same seed, so a drawing with scatter in it draws alike every time
  ctx.measure(elements) returns the box {x0, y0, x1, y1} an element or a list of them takes before it is placed, to size one thing to another, a box to its label:
    const label = text(p.label, { key: "label", align: "center", valign: "middle" });
    const b = ctx.measure(label);
    return [rect(b.x1 - b.x0 + 0.5, b.y1 - b.y0 + 0.3, { key: "box", radius: 0.1 }), label];
  For one text(), it also gives lines, the text of each line as it wraps at the text's maxWidth, and height, theirs together, so rows of real text stack without guessing:
    let y = 0;
    const rows = p.items.map((s, i) => { const t = text(s, { key: "r" + i, maxWidth: 3, valign: "top" }); const m = ctx.measure(t); const at = [0, y]; y -= m.height + 0.2; return { ...t, at }; });
  textWidth(ctx, s, {size, font, …}) is how wide text() would set it; fitText(ctx, s, width, {size, minSize, …}) is a text() no wider than width, at its size where it fits and smaller in proportion where it does not, on one line (maxWidth wraps instead): fitText(ctx, p.name, 2.6, { key: "name", align: "center", minSize: 0.25 })
  raster(rows of values, {width, height?, colormap?: "viridis" | "magma" | "diverging", colors?, range?: [lo, hi], smooth?, key?, at?, opacity?}) draws values as colored cells, rows from the top, width by height (the rows' proportions unless given) about its at, colored over range (the values' own unless given), or by colors as a Raster takes them. It is one element with no parts: key it to name it. A Raster node's parts are "field" and "border" (guide: math)
  camera3d({yaw, pitch, dist, scale}) projects 3D points, with a depth for each element, and scaleAt(depth) sizes things by distance (guide: 3d)
  mapProjection(the Map's props) returns {project(lon, lat), unproject(x, y), width, height}: [lon, lat] to the point the Map draws it at, in its own units, its middle 0,0, so a drawing placed {"origin": "map"} lines up with it (equirect: x is degrees east of the middle times scale times the cosine of its latitude, y degrees north times scale; mercator: y the Mercator northing in the same units; globe: the sphere seen from afar, and facing(lon, lat) is false for a point behind it)
  bend(from, a0, a1, length, {n, curl, wave, waves}) a centerline setting off at a0 degrees and turning to a1 by its end; ribbon(points, width) the outline of a stroke whose width runs along it (a number, [0.1, 0] tapering to a point, or (t) => w), for polygon(); hairs(points, {every, length, side, lean, from, to, offset, jitter, seed}) short lines along it, each {index, side, from, to, t}, numbered from its start so they keep their keys as it grows. The standard Stem puts them together (guide: figures).

MECHANISMS
Drive the whole machine from one param that counts cycles, and give each part its window of the cycle:
  const { n, phase } = cycle(p.s);                  // s = 3.25: three cycles done, a quarter into the fourth
  const needle = lerp(1.4, -0.4, triangle(phase));  // down and back up once a cycle
  const feed = window(phase, 0.88, 1);              // 0 until 0.88, eased up to 1 by the cycle's end
  const crank = polar(0.6, 90 - 360 * phase, [2, 0]);   // a point going round, clockwise from the top
  const latched = phase > 0.5 ? 1 : 0;              // flips at the half and stays: a comparison, not an ease
The kit, the same functions an expression calls: ${sharedFunctions()}; and cycle(x), ease(kind, t) and polar(r, degrees, center?). Easings are the beat's: "smooth", "linear", "in", "out", "snap".
${COMPONENT_DIFFERENCES}.
Before committing, look at the machine at several positions: scene_frame on its draft with "sweep": {"s": [3.1, 3.5, 3.9]} draws the beat's end at each.

PHASES THAT HAND OVER
between(s, a, b, fade) is 1 while s runs from a to b and 0 outside, crossfading over fade, in s's own units, centered on each end. Phases that share an end add up to 1 there, so one part gives way to the next with no moment where both show whole and none where neither shows. -Infinity or Infinity leaves an end open, so the first phase is whole from the start, where one from 0 would begin half faded in:
  group({ key: "first", opacity: between(p.s, -Infinity, 0.5, 0.1) }, [...])
  group({ key: "second", opacity: between(p.s, 0.5, Infinity, 0.1) }, [...])
It replaces window(s, a, …) - window(s, b, …), whose two windows are easily set to overlap.

A TOOL THAT CHANGES WHAT IT PASSES OVER
Give the tool and the change it makes one source, so the change ends exactly under the tool. sweep(t, route, width) puts a blade width across t of the way along route by length (points, or line(), polyline(), curve()), and returns { at, angle, passed, distance }: the middle of the blade, its heading in degrees for rotate, and the area the blade has covered, ending straight across it. Draw the surface as it was, then as it becomes clipped to passed, then the tool:
  const s = sweep(p.t, [[-2, 1], [2, 1], [2, 0], [-2, 0]], 1);   // two passes and the turn between, a blade 1 wide
  return [before, group({ key: "after", clip: s.passed }, [after]), group({ key: "tool", at: s.at, rotate: s.angle }, tool)];
Draw the tool facing +x, its blade running up and down through 0,0, width long. A trail follows any point code computes, the tool's included: trail((u) => sweep(u, route, 1).at, { now: p.t, dt: 0.01, since: 0 }). Tools in turn: a sweep each over its share of the param, remap(p.t, 0, 0.5) and remap(p.t, 0.5, 1), and between to hand one to the next.

SCATTERING
scatter(n, area, {avoid?, margin?, spacing?, seed?}) gives up to n points spread evenly through an area, clear of the areas it avoids. An area is {rx, ry, at?}, a list of points, a closed shape (blob, circle, rect), or ctx.shapeOf("nucleus"), the paint of a node named in nodeProps, in scene space. The same seed gives the same points, and raising n keeps them.
  const cell = blob(4, 2.6, { key: "cell", seed: 3, fill: "#1d2e33", color: "teal" });
  const dots = scatter(20, cell, { avoid: [{ rx: 1.2, ry: 1, at: [-1, 0.3] }], margin: 0.15, seed: 2 });
  return [cell, ...dots.map((q, i) => circle(0.05, { key: "r" + i, at: q, fill: "yellow", stroke: null }))];
The standard Blob and Scatter do this without code (guide: diagrams).

DETAIL UP CLOSE
ctx.zoom is how magnified the node is on screen: the camera's zoom times the node's scale. Draw finer parts when it is large, and give the component fixed bounds so they do not move its neighbors:
  if (ctx.zoom >= 3) out.push(group({ key: "tails" }, tails));   // the bilayer's tails show only up close
Detail that a camera step brings arrives while the camera moves in.

HOW OFTEN RENDER RUNS
render runs again only when its props or what it reads through ctx change; otherwise its last drawing is reused. One that reads a clock, or takes a prop computed from one, renders every frame; one that reads a slider, only while it moves. So draw from props and ctx alone, and keep the heavy part, a field or a solve, off the clock: give what the clock moves a node of its own. The check names renders that take longer than a whole frame at 60 fps, and what they read. A raster cell is computed again each time its field is sampled: smooth: true blends a sampled field, which then needs about 6 cells across its finest ripple; leave it off where each cell is a thing, a matrix entry or a square of a board.

CHANGING A COMMITTED COMPONENT
To change a few lines of one, send edits instead of the whole source:
  "library": {"Lockstitch": {"edits": [{"old": "at: [-1.3, 2.3]", "new": "at: [-1.6, 2.3]"}]}}
Each "old" must occur exactly once in the source as the edits before it leave it, or give "all": true to change every place it occurs. An edit that misses quotes the nearest text there is, and names the earlier edit that changed it. scene_library with its name shows the committed source. Send the whole source when most of it changes.
A component you are still writing needs its whole source only once: a draft keeps it as its own, so a revision sends edits, and the commit takes it as drafted:
  scene_beat  {"library": {"Gear": "…whole source…"}, "script": […], "draft": true}   ← draft d3f9a2b
  scene_beat  {"draft": "d3f9a2b", "library": {"Gear": {"edits": [{"old": "teeth: 12", "new": "teeth: 16"}]}}}
  scene_beat  {"commit": "d3f9a2b"}   ← commits Gear with 16 teeth
A draft's components are its own until it commits: no other beat or draft has them, and scene_library shows the committed ones. scene_get with "beat": "d3f9a2b" reads the draft back as stored, its own components after it; {"discard": "d3f9a2b"} drops a draft no longer wanted.
"Gear": null on a committed component drops it from that beat on, once nothing draws with it: no node on screen or added by the beat, and no component's use("Gear"); while one does, the beat is refused and names it. Earlier beats keep it, and replay as they did.
Each beat draws with its components as they were when it was committed. A change reaches the beats committed after it. It reaches the earlier beats that have the component too when none of them would look different with it, as when it adds a prop with a default; otherwise they keep their version, and a note says which would change. A note never stops a beat.
To have a change reach every beat that has the component, give "reach": "story" beside it: each of them is redrawn with the new version in the same call, as if it had been replaced, and the answer names them. Use it for a fix, a component that was wrong wherever it appears, as while a story is being made; leave it out for a change the story shows, a component that grows from this beat on, where the earlier beats should keep what they showed. Every beat it reaches is checked again, and one that fails with the new version refuses the whole call, naming the beat, the node and the prop:
  scene_beat  {"library": {"Gear": {"edits": [{"old": "teeth: 12", "new": "teeth: 16"}]}}, "reach": "story", "script": […]}
  scene_beat  {"library": {"Gear": {"edits": […]}}, "reach": "story"}   ← the change alone: the latest beat that has Gear is replaced as committed
Each component reaches from its own first use, never into a beat that never had it, and a beat that dropped it keeps its drop. "reach" goes on a beat, a replace or a draft, not in a "beats" list. Without it, a change holds from the beat it is sent with; sent with a replace of the component's first use, it holds from there, and the beats after it are checked again with it:
  scene_beat  {"replace": "gears", "library": {"Gear": {"edits": [{"old": "teeth: 12", "new": "teeth: 16"}]}}}
Components first used in different beats go in one change set, a replace of each. A replacement keeps the components its beat had unless it sends them, and its answer says when they are older than the current ones; {"replace": "gears"} alone brings it and the beats after it to the current ones, as the readout's "versions:" line suggests. A beat inserted before a component's first use may use it without sending it: it comes in with that beat as it first came, and the beats after draw as before.

SHARED CODE
Code several components need, a palette, a projection, a helper, goes in a module of its own: a library entry with a camelCase name, which exports what it likes and is imported as "./name", never the bare "name". It runs once per library version, shared by every component that imports it, and changing it changes them all from that beat on. A module may import "vizmode" and other modules, but not components: draw those with use("Name", props).
  "library": {
    "palette": "import { mix } from 'vizmode'; export const SKY = '#4a90d9'; export const shade = (t: number) => mix('#1d2e33', SKY, t);",
    "Cloud": "import { component, z, blob } from 'vizmode'; import { shade } from './palette'; export default component({ props: z.object({ t: z.number().default(0.5) }), render: (p) => blob(1.2, 0.6, { key: 'body', fill: shade(p.t) }) });"
  }
Edits, drafts and scene_library work on modules as on components.
A long component goes in parts: its geometry, its palette, a part drawn many times, each a module of its own, and the component that draws them short. One very long source sent whole is easily cut off on the way and arrives as JSON that does not parse; modules also let a later fix send one small part, by edits.

DATA
What a component draws from, a coastline's coordinates, a dataset, a table of values, goes beside "library" in "data", never pasted into a source: "data": {"coasts": [[[-70.1, 41.2], …], …]}, which a component imports as frozen JSON, import coasts from "data:coasts". It is stored with the story, so send it once: a fix to the drawing sends only the code, by edits. Sent again, it replaces the data from that beat on, as a changed component does, and the beats before keep theirs unless it is sent with a replace of an earlier beat, or with "reach": "story"; null removes it; beside a draft's id it joins the draft's own. Where the server runs on the user's computer, {"coasts": {"file": "/abs/coasts.json"}} reads a file, whose bytes never pass through you. The readout lists each by name, size and a mark of its content, and scene_library what a component imports. Up to 8 MB.

Rules: render is pure (no Math.random, use ctx.random(seed); no Date; import only from "vizmode", your own modules and "data:name"). Draw centered on 0,0 so placement works. Give elements stable keys: a key is how the same thing is matched across beats, so it moves instead of being redrawn. Keys must be unique among siblings.
Use a standard component where one draws what you need, and draw the rest yourself. Ready-made: Plot with points and lines, Code, Row and Connector, in 3D Surface, Points, Axes3D, Mesh, Strands and Helix, a Belt for pulleys, for bodies, people, animals and things Rig, Person, Quadruped, Avian, Bubble and Icon, for the sky Sun, Planet and Orbit (guide: figures), Map for places (guide: diagrams), and Keyboard, Staff, PitchClock and NumberLine for music (guide: sound), cover most of what sessions have built by hand.`,
  },
};

/** Every name "vizmode" exports to a component, in the order it lists them. */
function vizmodeExports(): string {
  return VIZMODE_NAMES.filter((k) => !k.startsWith("__")).join(", ");
}

/** The icons by kind, a line each, for the figures guide. */
function iconCatalog(): string {
  return Object.entries(ICON_KINDS)
    .map(([kind, names]) => `  ${kind}: ${names.join(", ")}`)
    .join("\n");
}

/** The index the tool description carries: one line per guide. */
export function guideIndex(): string {
  return TOPICS.map((t) => `  ${t}: ${GUIDES[t].when}`).join("\n");
}

/** Which guide covers a standard component, if one does. */
export function guideFor(component: string): Topic | undefined {
  return TOPICS.find((t) => GUIDES[t].components.includes(component));
}

/** A guide, with its components' signatures from the library in use. */
export function guideText(topic: Topic, library: Library): string {
  const g = GUIDES[topic];
  const sigs = g.components
    .filter((name) => library.has(name))
    .map((name) => `  ${signature(name, library.get(name)!)}`);
  return [
    `GUIDE: ${topic}`,
    sigs.length > 0 ? `COMPONENTS\n${sigs.join("\n")}\n` : "",
    g.body,
  ]
    .filter((s) => s !== "")
    .join("\n");
}

/**
 * Every name scene_guide answers to: each topic, and each part of a
 * guide that comes in parts, "diagrams/sequence".
 */
export const GUIDE_PAGES: readonly string[] = TOPICS.flatMap((t) => [
  t,
  ...(GUIDES[t].parts ?? []).map((p) => `${t}/${p.name}`),
]);

/**
 * The pages a part was published under before, each to the page that
 * answers it now: accepted, and listed nowhere.
 */
export const GUIDE_ALIASES: Readonly<Record<string, string>> =
  Object.fromEntries(
    TOPICS.flatMap((t) =>
      (GUIDES[t].parts ?? []).flatMap((p) =>
        (p.formerly ?? []).map((old) => [`${t}/${old}`, `${t}/${p.name}`]),
      ),
    ),
  );

/**
 * The longest name a page answers to, its full name or a former one: a
 * part's own name is shorter than either.
 */
const longestOf = (
  pages: readonly string[],
  former: Readonly<Record<string, string>>,
): number =>
  Math.max(0, ...[...pages, ...Object.keys(former)].map((n) => n.length));
export const PAGE_NAME_MAX = longestOf(GUIDE_PAGES, GUIDE_ALIASES);

/** A name as an answer quotes it: whole if a page's could be as long, else its start. */
export const quotedName = (name: string): string =>
  name.length <= PAGE_NAME_MAX ? name : `${name.slice(0, PAGE_NAME_MAX)}…`;

/**
 * The pages a name asks for. A page's full name is that page's alone,
 * and a guide's name the guide's. The contents print a part by its own
 * name, so that is answered too: "birds" is "figures/birds", and where
 * two guides have a part of one name, both, for the reader to choose
 * between by the full names. A former name counts where no page has it.
 */
export function pagesNamed(
  name: string,
  pages: readonly string[] = GUIDE_PAGES,
  former: Readonly<Record<string, string>> = GUIDE_ALIASES,
): readonly string[] {
  if (name.length > longestOf(pages, former)) {
    return [];
  }
  if (pages.includes(name)) {
    return [name];
  }
  if (Object.hasOwn(former, name)) {
    return [former[name]!];
  }
  const own = `/${name}`;
  const isPart = (page: string) => page.slice(page.indexOf("/")) === own;
  const now = pages.filter(isPart);
  return now.length > 0
    ? now
    : [
        ...new Set(
          Object.keys(former)
            .filter(isPart)
            .map((old) => former[old]!),
        ),
      ];
}

/**
 * The pages scene_guide's schema lists: every guide, and every page a
 * reader opens from the contents. A page of drawings ready by name is
 * left out, as the contents name it alone: search names it with each
 * drawing it finds, and it is taken by its name all the same. So a new
 * page of drawings adds nothing to what a model reads before a call.
 */
export function listedPages(pages: readonly string[] = GUIDE_PAGES): string[] {
  return pages.filter((p) => {
    const part = pageOf(p)?.part;
    return part === undefined || !isDrawingsPage(part);
  });
}

/**
 * What a name that is no page is answered with: the pages nearest it,
 * by its full name or a part's own, and where the rest are named. A name
 * twice as long as any page's is near none, so its distances are not
 * measured, and it is quoted only as far as a page's name could go.
 */
export function noPage(
  name: string,
  pages: readonly string[] = GUIDE_PAGES,
): string {
  const rest = `Leave "topic" out for the manual, which lists the guides; a guide in parts lists its pages, as {"topic": "figures"} does, and search names the page of each drawing it finds.`;
  if (name.length > 2 * PAGE_NAME_MAX) {
    return `no guide page "${quotedName(name)}": no page's name is longer than ${PAGE_NAME_MAX} characters, and this is ${name.length}. ${rest}`;
  }
  const asked = name.toLowerCase();
  const own = (p: string) => p.slice(p.indexOf("/") + 1);
  const near = pages
    .map((p, i) => ({
      p,
      i,
      d: Math.min(editDistance(asked, p), editDistance(asked, own(p))),
    }))
    .sort((a, b) => a.d - b.d || a.i - b.i)
    .slice(0, 3)
    .map(({ p }) => `"${p}"`);
  return `no guide page "${quotedName(name)}"; the nearest are ${near.join(", ")}. ${rest}`;
}

/** What a name that more than one page has is answered with. */
export function whichPage(name: string, pages: readonly string[]): string {
  return `more than one guide has a page named "${name}"; ask for one by its full name: ${pages.join(", ")}`;
}

/** The guide and part a page names, or undefined for no such page. */
function pageOf(
  page: string,
): { topic: Topic; part: Part | undefined } | undefined {
  const [topic = "", name] = page.split("/");
  if (!(TOPICS as readonly string[]).includes(topic)) {
    return undefined;
  }
  const t = topic as Topic;
  if (name === undefined) {
    return { topic: t, part: undefined };
  }
  const part = GUIDES[t].parts?.find((p) => p.name === name);
  return part === undefined ? undefined : { topic: t, part };
}

/**
 * The page of a guide that covers a standard component: its part,
 * "diagrams/sequence", for a guide in parts, else its topic.
 */
export function guidePageFor(component: string): string | undefined {
  const topic = guideFor(component);
  if (topic === undefined) {
    return undefined;
  }
  const part = GUIDES[topic].parts?.find((p) =>
    p.components.includes(component),
  );
  return part === undefined ? topic : `${topic}/${part.name}`;
}

/**
 * A page of drawings ready by name: every component it teaches draws
 * one, so search names the page with each drawing it finds, and the
 * contents name the page alone.
 */
export const isDrawingsPage = (p: Part): boolean =>
  p.components.length > 0 && p.components.every((c) => isBodyPlan(c));

/** The contents' line for the pages of drawings, before their names. */
export const DRAWINGS_PAGES =
  'drawn by name, a page for each kind, which scene_library {"assets": "horse"} names with each drawing it finds';

/**
 * A guide's body cut at its section headings, lines in capitals: the
 * text before the first, and each section with its heading.
 */
export function guideSections(topic: Topic): {
  readonly intro: string;
  readonly sections: ReadonlyMap<string, string>;
} {
  const sections = new Map<string, string>();
  let intro = "";
  let heading: string | undefined;
  let lines: string[] = [];
  const close = () => {
    const text = lines.join("\n").replace(/\n+$/, "");
    if (heading === undefined) {
      intro = text;
    } else {
      sections.set(heading, text);
    }
  };
  for (const line of GUIDES[topic].body.split("\n")) {
    if (/^[A-Z][A-Z0-9 ,'()/&:.-]*[A-Z]$/.test(line)) {
      close();
      heading = line;
      lines = [line];
    } else {
      lines.push(line);
    }
  }
  close();
  return { intro, sections };
}

/** The parts of a guide that comes in parts, none for one that does not. */
export function guideParts(topic: Topic): readonly Part[] {
  return GUIDES[topic].parts ?? [];
}

/**
 * What scene_guide answers for a topic or a part, with the components'
 * signatures from the library in use. A guide in one piece is answered
 * whole. A guide in parts answers its topic with its contents alone,
 * and "topic/part" with that part, each within
 * GUIDE_ANSWER_BUDGET. The guide's name, which every part's begins with,
 * is said once and not on each line.
 */
export function guidePage(page: string, library: Library): string {
  const named = pagesNamed(page);
  if (named.length > 1) {
    throw new Error(whichPage(page, named));
  }
  const found = pageOf(named[0] ?? page);
  if (found === undefined) {
    throw new Error(
      `no guide "${page}"; the guides are ${GUIDE_PAGES.join(", ")}`,
    );
  }
  const { topic, part } = found;
  const parts = GUIDES[topic].parts ?? [];
  if (parts.length === 0) {
    return guideText(topic, library);
  }
  const { intro, sections } = guideSections(topic);
  const partText = (p: Part): string => {
    const sigs = p.components
      .filter((name) => library.has(name))
      .map((name) => `  ${signature(name, library.get(name)!)}`);
    return [
      sigs.length > 0 ? `COMPONENTS\n${sigs.join("\n")}\n` : "",
      ...p.sections.map((h) => `${sections.get(h) ?? ""}\n`),
    ]
      .filter((s) => s !== "")
      .join("\n")
      .replace(/\n+$/, "");
  };
  if (part !== undefined) {
    const others = parts.filter((p) => p !== part).map((p) => p.name);
    return [
      `GUIDE: ${topic}/${part.name}, a part of the ${topic} guide: ${part.when}`,
      partText(part),
      "",
      `The ${topic} guide's other parts, each after "${topic}/": ${others.join(", ")}; scene_guide {"topic": "${topic}"} says what each covers${parts.some(isDrawingsPage) ? ", except the pages of drawings ready by name, which search names" : ""}.`,
    ].join("\n");
  }
  // The contents alone, so the first answer is small and says where
  // to read on. A component that draws the library's animals, plants,
  // cells and the rest is not named: scene_library finds the drawing, and
  // names its component and its page. So a page of such drawings is
  // named alone, on one line with the others, and only a page reached
  // from here says what it holds; a new drawing adds nothing.
  const drawing = (p: Part): readonly string[] =>
    p.components.filter((c) => !isBodyPlan(c));
  const line = (p: Part): string =>
    p.holds === p.name && drawing(p).length === 0
      ? `  ${p.name}`
      : `  ${p.name}: ${p.holds ?? p.when}${drawing(p).length > 0 ? ` (${drawing(p).join(", ")})` : ""}`;
  const drawn = parts.filter(isDrawingsPage);
  const first = parts[0]!;
  return [
    `GUIDE: ${topic}, in parts, each with its components' full props. This answer is the contents, each part by its name after "${topic}/": read the parts you need, starting with scene_guide {"topic": "${topic}/${first.name}"}, which the rest build on.`,
    ...parts.flatMap((p) =>
      !isDrawingsPage(p)
        ? [line(p)]
        : p === drawn[0]
          ? [`  ${DRAWINGS_PAGES}: ${drawn.map((d) => d.name).join(", ")}`]
          : [],
    ),
    ...(intro === "" ? [] : ["", intro]),
  ].join("\n");
}
