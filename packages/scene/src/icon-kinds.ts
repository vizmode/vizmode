/**
 * The icons' kinds, as names only: what the figures guide lists, apart
 * from the icons' drawings (icons.ts), so that a host that keeps
 * sessions but draws nothing can list them (`@vizmode/scene/fold`).
 */

/**
 * The icons by kind, as the figures guide lists them: every icon in
 * exactly one, and kinds of thing, never subjects.
 */
export const ICON_KINDS: Readonly<Record<string, readonly string[]>> = {
  people: [
    "person",
    "people",
    "family",
    "child",
    "baby",
    "cradle",
    "elder",
    "hand",
  ],
  "living things": [
    "animal",
    "bird",
    "dove",
    "fish",
    "horse",
    "cow",
    "paw",
    "bone",
    "tree",
    "leaf",
    "flower",
    "grain",
  ],
  "land, sea and sky": [
    "mountain",
    "wave",
    "sun",
    "moon",
    "cloud",
    "drop",
    "snowflake",
    "bolt",
    "fire",
  ],
  "shelter and places": [
    "house",
    "hut",
    "tent",
    "cave",
    "fort",
    "temple",
    "bridge",
    "grave",
    "factory",
    "reactor",
  ],
  travel: ["footprints", "map", "compass", "boat", "cart", "wheel"],
  "tools and arms": [
    "ax",
    "hammer",
    "shovel",
    "knife",
    "key",
    "lock",
    "chain",
    "spear",
    "bow",
    "sword",
    "shield",
    "army",
  ],
  "time and measure": ["clock", "hourglass", "timer", "candle", "thermometer"],
  "kept and written": [
    "book",
    "scroll",
    "coin",
    "crown",
    "chest",
    "phone",
    "camera",
  ],
  "food and vessels": [
    "bowl",
    "cup",
    "pot",
    "pan",
    "burner",
    "bottle",
    "board",
    "spoon",
    "whisk",
    "egg",
  ],
  "washing and care": ["spray", "glove", "brush", "sponge", "cloth", "bucket"],
  signs: ["check", "cross", "warning", "star", "heart", "flag", "bell", "bulb"],
};
