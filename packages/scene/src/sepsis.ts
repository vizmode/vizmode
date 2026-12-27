/**
 * What sepsis is, and what makes it different from an infection
 * (notebooks/assets.md, "What sepsis is"). On the left a person, the
 * blood vessels one tree from the heart all through the body; on the
 * right one small vessel up close, its usual width dashed; under it the
 * fluid in the blood vessels and the blood pressure, each as a share of
 * usual.
 *
 * "course" takes it in order: an infection in one place, here a lung
 * (0); there, the body's response helps: the small vessels widen and
 * let fluid and white cells out to the germs (1); in sepsis the response
 * spreads through the blood, and vessels far from any germ widen too,
 * here one in a kidney (2); fluid leaks out of them everywhere, the
 * tissue swells, and the blood pressure falls (3); small clots form and
 * block some small vessels (4); and the organs get too little blood (5).
 *
 * What is drawn is counted. Each vessel of the tree is drawn as wide as
 * it is, and a vessel's resistance goes as one over its width to the
 * fourth (Poiseuille), so the tree's resistance is taken, simplified, as
 * one over the mean of its widths to the fourth; the fluid in the
 * vessels is what has not leaked; and the pressure is the heart's output
 * times the resistance, the output taken, simplified, to follow the
 * fluid left in the vessels. Any germ is a plain, generic one.
 */

import { lined } from "./cell-draw.ts";
import { dots, facets, ramp, rings, soft, strokes } from "./cell-geom.ts";
import { shown } from "./child-side.ts";
import { component, z } from "./component.ts";
import { AXIS, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, mix, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import {
  armOf,
  BRAIN_FRONT,
  flip,
  HEAD,
  KIDNEY,
  mirrored,
  PLACES,
  TORSO,
} from "./high-blood-pressure.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { oval, through } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

export const LAST = 5;

export const HUE = {
  skin: "#f1d8c6",
  skinToo: "#ead0bd",
  lung: "#ecc3c8",
  heart: "#d98b90",
  kidney: "#cf9a88",
  brain: "#efd2d8",
  fold: "#e0b9c2",
  // The small vessels at rest a quiet rose; responding, a warm amber.
  vessel: "#d7a0a6",
  responding: "#e0a24a",
  germ: "#8f9b6a",
  // Up close, in middle tones, so it neither glares in dark nor fades in
  // light, and what is in it reads by color.
  tissue: "#cbb2aa",
  tissueLine: "#a8958e",
  swelling: "#a9c4d4",
  plasma: "#e2bdb9",
  wall: "#d0898e",
  wallCore: "#a5646b",
  red: "#c25d68",
  white: "#f2f3f7",
  whiteCore: "#a89cc4",
  fluid: "#4f8fbf",
  usual: "#5e4a4f",
  platelet: "#eacb92",
  fibrin: "#c7a36b",
  // The two bars.
  track: "#b4b8c2",
  fluidBar: "#8fc0dc",
  pressureBar: "#c98a92",
  glow: "#f2c48a",
} as const;

// ----- The person -------------------------------------------------------------------------------

/** Where the person stands, and how large, in the drawing. */
const PERSON = { x: -5.5, y: -0.45, scale: 0.92 } as const;
const at = ([x, y]: Vec): Vec => [
  PERSON.x + PERSON.scale * x,
  PERSON.y + PERSON.scale * y,
];
const ats = (l: readonly Vec[]): Vec[] => l.map(at);

/** One lung, the person's left, as seen from the front; the right mirrors it. */
const LUNG: readonly Vec[] = [
  [0.16, 1.2],
  [0.3, 1.3],
  [0.48, 1.16],
  [0.66, 0.82],
  [0.78, 0.36],
  [0.8, -0.02],
  [0.68, -0.16],
  [0.44, -0.08],
  [0.28, 0.02],
  [0.24, 0.3],
  [0.12, 0.56],
  [0.1, 0.92],
];
/** Where the infection is, in the person's right lung, low. */
export const INFECTION: Vec = [-0.5, 0.22];
/** The kidney whose small vessel is drawn up close, the person's left. */
export const FAR: Vec = PLACES.kidney;
const BRAIN_AT: Vec = PLACES.brain;
const HEART_AT: Vec = [0.12, 0.34];

const TORSO_LOOP = mirrored(through(TORSO, 6));
const HEAD_LOOP = mirrored(through(HEAD, 6));
const ARMS = [armOf(0.27), armOf(0.27).map(flip)];

/** A steady number from 0 to 1 for the k-th of something, so the net is the same every time. */
const steady = (k: number): number => {
  const s = libm.sin(k * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
};

const dist = (a: Vec, b: Vec): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

/**
 * The blood vessels, one connected tree from the heart: up the neck into
 * the head, out along each arm to the hand, to the lungs, and down the
 * body to the kidneys, the gut and the hips, with smaller branches and
 * twigs off them. Each row is a vessel: its rank (0 the trunks from the
 * heart, 1 their branches, 2 and 3 twigs) and its points, in the person's
 * own measure, each vessel starting at a point of the one it leaves. It
 * was laid out once, inside the body with room to spare, and is written
 * down here, so nothing is laid out as it plays.
 */
const TREE: readonly (readonly number[])[] = [
  [0, 0.12, 0.34, 0.095, 0.43, 0.07, 0.52, 0.035, 0.59, 0, 0.66],
  [
    0, 0, 0.66, 0, 0.855, 0, 1.05, 0, 1.25, 0, 1.45, 0, 1.65, 0, 1.85, 0, 2.05,
    0, 2.25, 0, 2.6,
  ],
  [
    0, 0, 0.66, 0, 0.43, 0, 0.2, 0, -0.05, 0, -0.3, 0, -0.55, 0, -0.8, 0, -1.05,
    0, -1.3, 0, -1.55, 0, -1.8, 0, -2.025, 0, -2.25,
  ],
  [
    1, 0, 0.66, 0.2, 0.82, 0.4, 0.98, 0.625, 0.98, 0.85, 0.98, 1.015, 0.84,
    1.18, 0.7, 1.23, 0.45, 1.28, 0.2, 1.32, -0.075, 1.36, -0.35, 1.405, -0.625,
    1.45, -0.9, 1.495, -1.175, 1.54, -1.45, 1.6, -2, 1.61, -2.38,
  ],
  [1, 0, 1.85, 0.09, 1.95, 0.18, 2.05, 0.25, 2.175, 0.32, 2.3, 0.34, 2.6],
  [1, 0, 2.25, 0.07, 2.4, 0.14, 2.55, 0.14, 2.7, 0.14, 2.85],
  [1, 0.12, 0.34, 0.36, 0.6, 0.43, 0.5, 0.5, 0.4, 0.53, 0.225, 0.56, 0.05],
  [1, 0, -0.8, 0.11, -0.81, 0.22, -0.82, 0.36, -0.84],
  [1, 0, -0.3, 0.15, -0.31, 0.3, -0.32, 0.425, -0.25, 0.55, -0.18],
  [1, 0, -1.3, 0.15, -1.36, 0.3, -1.42, 0.43, -1.51, 0.56, -1.6],
  [1, 0, -2.25, 0.16, -2.305, 0.32, -2.36, 0.6, -2.5],
  [
    1, 0, 0.66, -0.2, 0.82, -0.4, 0.98, -0.625, 0.98, -0.85, 0.98, -1.015, 0.84,
    -1.18, 0.7, -1.23, 0.45, -1.28, 0.2, -1.32, -0.075, -1.36, -0.35, -1.405,
    -0.625, -1.45, -0.9, -1.495, -1.175, -1.54, -1.45, -1.6, -2, -1.61, -2.38,
  ],
  [1, 0, 1.85, -0.18, 2.05, -0.25, 2.175, -0.32, 2.3, -0.34, 2.6],
  [1, 0, 2.25, -0.07, 2.4, -0.14, 2.55, -0.14, 2.85],
  [1, 0.12, 0.34, -0.36, 0.6, -0.43, 0.5, -0.5, 0.4, -0.53, 0.225, -0.56, 0.05],
  [1, 0, -0.8, -0.11, -0.81, -0.22, -0.82, -0.29, -0.83, -0.36, -0.84],
  [1, 0, -0.3, -0.15, -0.31, -0.3, -0.32, -0.55, -0.18],
  [1, 0, -1.3, -0.15, -1.36, -0.3, -1.42, -0.43, -1.51, -0.56, -1.6],
  [1, 0, -2.25, -0.16, -2.305, -0.32, -2.36, -0.46, -2.43, -0.6, -2.5],
  [2, 0.095, 0.43, -0.017, 0.444, -0.112, 0.505],
  [3, -0.112, 0.505, -0.238, 0.473],
  [3, -0.112, 0.505, -0.187, 0.611],
  [2, 0.095, 0.43, 0.184, 0.5, 0.233, 0.601],
  [3, 0.233, 0.601, 0.243, 0.731],
  [2, 0.035, 0.59, 0.109, 0.676, 0.138, 0.784],
  [3, 0.138, 0.784, 0.123, 0.914],
  [3, 0.138, 0.784, 0.253, 0.845],
  [2, 0, 0.855, -0.104, 0.899, -0.179, 0.983],
  [3, -0.179, 0.983, -0.309, 0.986],
  [3, -0.179, 0.983, -0.224, 1.105],
  [2, 0, 1.25, -0.104, 1.294, -0.179, 1.378],
  [2, 0, 1.25, 0.104, 1.294, 0.179, 1.378],
  [2, 0, 1.65, 0.104, 1.694, 0.179, 1.778],
  [3, 0.179, 1.778, 0.224, 1.9],
  [3, 0.179, 1.778, 0.309, 1.781],
  [2, 0, 1.65, -0.104, 1.694, -0.179, 1.778],
  [3, -0.179, 1.778, -0.309, 1.781],
  [3, -0.179, 1.778, -0.224, 1.9],
  [2, 0, 2.05, -0.104, 2.094, -0.179, 2.178],
  [3, -0.179, 2.178, -0.309, 2.181],
  [3, -0.179, 2.178, -0.224, 2.3],
  [2, 0, 2.05, 0.104, 2.094, 0.179, 2.178],
  [3, 0.179, 2.178, 0.224, 2.3],
  [3, 0.179, 2.178, 0.309, 2.181],
  [2, 0, 2.6, -0.104, 2.644, -0.179, 2.728],
  [3, -0.179, 2.728, -0.309, 2.731],
  [2, 0, 0.43, -0.104, 0.386, -0.179, 0.302],
  [3, -0.179, 0.302, -0.224, 0.18],
  [3, -0.179, 0.302, -0.309, 0.299],
  [2, 0, -0.05, 0.104, -0.094, 0.179, -0.178],
  [3, 0.179, -0.178, 0.309, -0.181],
  [2, 0, -0.05, -0.104, -0.094, -0.179, -0.178],
  [3, -0.179, -0.178, -0.309, -0.181],
  [2, 0, -0.55, -0.104, -0.594, -0.179, -0.678],
  [3, -0.179, -0.678, -0.309, -0.681],
  [2, 0, -0.55, 0.104, -0.594, 0.179, -0.678],
  [3, 0.179, -0.678, 0.309, -0.681],
  [2, 0, -1.05, 0.104, -1.094, 0.179, -1.178],
  [3, 0.179, -1.178, 0.309, -1.181],
  [3, 0.179, -1.178, 0.224, -1.3],
  [2, 0, -1.05, -0.104, -1.094, -0.179, -1.178],
  [3, -0.179, -1.178, -0.224, -1.3],
  [3, -0.179, -1.178, -0.309, -1.181],
  [2, 0, -1.55, -0.104, -1.594, -0.179, -1.678],
  [3, -0.179, -1.678, -0.224, -1.8],
  [3, -0.179, -1.678, -0.309, -1.681],
  [2, 0, -1.55, 0.104, -1.594, 0.179, -1.678],
  [3, 0.179, -1.678, 0.309, -1.681],
  [3, 0.179, -1.678, 0.224, -1.8],
  [2, 0, -2.25, 0.104, -2.294, 0.179, -2.378],
  [3, 0.179, -2.378, 0.224, -2.5],
  [2, 0, -2.025, -0.104, -2.069, -0.179, -2.153],
  [3, -0.179, -2.153, -0.224, -2.275],
  [3, -0.179, -2.153, -0.309, -2.156],
  [2, 0.2, 0.82, 0.169, 0.928, 0.188, 1.04],
  [3, 0.188, 1.04, 0.109, 1.143],
  [3, 0.188, 1.04, 0.256, 1.151],
  [2, 0.2, 0.82, 0.299, 0.766, 0.412, 0.76],
  [3, 0.412, 0.76, 0.535, 0.802],
  [3, 0.412, 0.76, 0.495, 0.66],
  [2, 0.625, 0.98, 0.669, 0.876, 0.753, 0.801],
  [3, 0.753, 0.801, 0.875, 0.756],
  [3, 0.753, 0.801, 0.756, 0.671],
  [2, 1.015, 0.84, 0.981, 0.732, 0.997, 0.621],
  [3, 0.997, 0.621, 1.061, 0.508],
  [3, 0.997, 0.621, 0.915, 0.52],
  [2, 1.23, 0.45, 1.137, 0.387, 1.08, 0.289],
  [3, 1.08, 0.289, 1.06, 0.161],
  [3, 1.08, 0.289, 0.953, 0.261],
  [2, 1.23, 0.45, 1.341, 0.428, 1.431, 0.36],
  [2, 1.32, -0.075, 1.429, -0.103, 1.516, -0.176],
  [3, 1.516, -0.176, 1.577, -0.29],
  [2, 1.405, -0.625, 1.515, -0.651, 1.602, -0.722],
  [3, 1.602, -0.722, 1.666, -0.836],
  [2, 1.495, -1.175, 1.605, -1.201, 1.692, -1.272],
  [2, 0.09, 1.95, 0.042, 2.052, 0.043, 2.165],
  [3, 0.043, 2.165, 0.091, 2.285],
  [2, 0.25, 2.175, 0.181, 2.264, 0.156, 2.374],
  [3, 0.156, 2.374, 0.044, 2.44],
  [2, 0.25, 2.175, 0.362, 2.162, 0.469, 2.199],
  [2, 0.34, 2.6, 0.239, 2.65, 0.17, 2.74],
  [3, 0.17, 2.74, 0.04, 2.751],
  [2, 0.07, 2.4, 0.183, 2.396, 0.286, 2.44],
  [3, 0.286, 2.44, 0.405, 2.388],
  [2, 0.14, 2.7, 0.244, 2.744, 0.319, 2.828],
  [2, 0.43, 0.5, 0.37, 0.405, 0.357, 0.293],
  [3, 0.357, 0.293, 0.39, 0.167],
  [3, 0.357, 0.293, 0.252, 0.216],
  [2, 0.43, 0.5, 0.54, 0.524, 0.65, 0.498],
  [3, 0.65, 0.498, 0.758, 0.57],
  [3, 0.65, 0.498, 0.757, 0.423],
  [2, 0.56, 0.05, 0.67, 0.025, 0.758, -0.046],
  [3, 0.758, -0.046, 0.887, -0.027],
  [3, 0.758, -0.046, 0.823, -0.159],
  [2, 0.53, 0.225, 0.435, 0.164, 0.375, 0.069],
  [3, 0.375, 0.069, 0.352, -0.059],
  [3, 0.375, 0.069, 0.248, 0.044],
  [2, 0.11, -0.81, 0.144, -0.918, 0.221, -1],
  [3, 0.221, -1, 0.339, -1.055],
  [2, 0.36, -0.84, 0.418, -0.743, 0.512, -0.681],
  [3, 0.512, -0.681, 0.533, -0.553],
  [3, 0.512, -0.681, 0.639, -0.654],
  [2, 0.15, -0.31, 0.187, -0.417, 0.266, -0.497],
  [3, 0.266, -0.497, 0.385, -0.55],
  [2, 0.425, -0.25, 0.514, -0.319, 0.624, -0.344],
  [3, 0.624, -0.344, 0.752, -0.323],
  [3, 0.624, -0.344, 0.69, -0.456],
  [2, 0.15, -1.36, 0.152, -1.473, 0.202, -1.574],
  [2, 0.56, -1.6, 0.655, -1.539, 0.767, -1.526],
  [3, 0.767, -1.526, 0.843, -1.42],
  [3, 0.767, -1.526, 0.893, -1.559],
  [2, 0.43, -1.51, 0.407, -1.62, 0.433, -1.73],
  [3, 0.433, -1.73, 0.508, -1.836],
  [3, 0.433, -1.73, 0.362, -1.838],
  [2, 0.16, -2.305, 0.235, -2.221, 0.339, -2.177],
  [3, 0.339, -2.177, 0.384, -2.055],
  [3, 0.339, -2.177, 0.469, -2.175],
  [2, 0.6, -2.5, 0.686, -2.426, 0.794, -2.397],
  [3, 0.794, -2.397, 0.855, -2.282],
  [3, 0.794, -2.397, 0.924, -2.412],
  [2, -0.2, 0.82, -0.299, 0.766, -0.412, 0.76],
  [3, -0.412, 0.76, -0.495, 0.66],
  [3, -0.412, 0.76, -0.535, 0.802],
  [2, -0.625, 0.98, -0.669, 0.876, -0.753, 0.801],
  [3, -0.753, 0.801, -0.756, 0.671],
  [3, -0.753, 0.801, -0.875, 0.756],
  [2, -1.015, 0.84, -0.981, 0.732, -0.997, 0.621],
  [3, -0.997, 0.621, -0.915, 0.52],
  [3, -0.997, 0.621, -1.061, 0.508],
  [2, -1.23, 0.45, -1.137, 0.387, -1.08, 0.289],
  [3, -1.08, 0.289, -0.953, 0.261],
  [3, -1.08, 0.289, -1.06, 0.161],
  [2, -1.23, 0.45, -1.341, 0.428, -1.431, 0.36],
  [2, -1.32, -0.075, -1.429, -0.103, -1.516, -0.176],
  [3, -1.516, -0.176, -1.577, -0.29],
  [2, -1.405, -0.625, -1.515, -0.651, -1.602, -0.722],
  [3, -1.602, -0.722, -1.666, -0.836],
  [2, -1.495, -1.175, -1.605, -1.201, -1.692, -1.272],
  [2, -0.25, 2.175, -0.181, 2.264, -0.156, 2.374],
  [2, -0.25, 2.175, -0.362, 2.162, -0.469, 2.199],
  [2, -0.07, 2.4, -0.183, 2.396, -0.286, 2.44],
  [3, -0.286, 2.44, -0.405, 2.388],
  [2, -0.43, 0.5, -0.54, 0.524, -0.65, 0.498],
  [3, -0.65, 0.498, -0.757, 0.423],
  [3, -0.65, 0.498, -0.758, 0.57],
  [2, -0.53, 0.225, -0.64, 0.2, -0.728, 0.129],
  [3, -0.728, 0.129, -0.793, 0.016],
  [3, -0.728, 0.129, -0.857, 0.148],
  [2, -0.56, 0.05, -0.465, -0.011, -0.405, -0.106],
  [3, -0.405, -0.106, -0.382, -0.234],
  [2, -0.11, -0.81, -0.144, -0.918, -0.221, -1],
  [3, -0.221, -1, -0.339, -1.055],
  [2, -0.36, -0.84, -0.389, -0.949, -0.461, -1.035],
  [3, -0.461, -1.035, -0.446, -1.164],
  [3, -0.461, -1.035, -0.576, -1.097],
  [2, -0.29, -0.83, -0.348, -0.733, -0.442, -0.671],
  [3, -0.442, -0.671, -0.569, -0.644],
  [3, -0.442, -0.671, -0.463, -0.543],
  [2, -0.15, -0.31, -0.187, -0.417, -0.266, -0.497],
  [2, -0.55, -0.18, -0.639, -0.249, -0.749, -0.274],
  [3, -0.749, -0.274, -0.815, -0.386],
  [3, -0.749, -0.274, -0.877, -0.253],
  [2, -0.15, -1.36, -0.152, -1.473, -0.202, -1.574],
  [2, -0.56, -1.6, -0.537, -1.71, -0.563, -1.82],
  [3, -0.563, -1.82, -0.492, -1.928],
  [3, -0.563, -1.82, -0.638, -1.926],
  [2, -0.43, -1.51, -0.525, -1.449, -0.637, -1.436],
  [3, -0.637, -1.436, -0.763, -1.469],
  [3, -0.637, -1.436, -0.713, -1.33],
  [2, -0.16, -2.305, -0.167, -2.418, -0.223, -2.516],
  [2, -0.46, -2.43, -0.546, -2.356, -0.654, -2.327],
  [3, -0.654, -2.327, -0.784, -2.342],
  [3, -0.654, -2.327, -0.715, -2.212],
];
/** How wide a vessel of each rank is drawn at rest. */
export const BASE = [0.05, 0.036, 0.024, 0.016] as const;
/**
 * Each vessel: its rank, its points, and how far its nearest point is
 * from the infection, which is how soon it responds.
 */
export const NET: readonly { rank: number; pts: Vec[]; from: number }[] =
  TREE.map(([rank, ...xy]) => {
    const pts = Array.from({ length: xy.length / 2 }, (_, k): Vec => [
      xy[2 * k]!,
      xy[2 * k + 1]!,
    ]);
    return {
      rank: rank!,
      pts,
      from: Math.min(...pts.map((p) => dist(p, INFECTION))),
    };
  });
/** The small vessel a name points to, on the person's left side, clear of the organs. */
const NAMED = NET.reduce(
  (best, v, i) =>
    v.rank >= 2 &&
    dist(v.pts[0]!, [0.6, -1.9]) < dist(NET[best]!.pts[0]!, [0.6, -1.9])
      ? i
      : best,
  NET.length - 1,
);

/** How far the response has reached from the infection, in the person's measure: a little way there (1), then through the body (2). */
export const reachOf = (c: number): number =>
  0.5 * ramp(c, 0.4, 0.9) + 4 * ramp(c, 1.4, 2.5);
/** How far a vessel `d` from the infection has responded, 0 to 1. */
export const respondedAt = (d: number, c: number): number =>
  ramp(reachOf(c) - d, 0, 0.4);
/** How far a vessel has leaked: as it responded, some time after. */
export const leakedAt = (d: number, c: number): number =>
  respondedAt(d, c - LEAK_AFTER);
const LEAK_AFTER = 0.6;

/** How much wider a responding small vessel is: judged. */
export const WIDER = 1.1;
/** How much of the blood's fluid leaks out when every vessel leaks: judged. */
export const LEAK = 0.1;

/** Each vessel's width, as a share of its width at rest. */
export const widthsOf = (c: number): number[] =>
  NET.map((v) => 1 + (WIDER - 1) * respondedAt(v.from, c));
/** The fluid in the blood vessels, as a share of usual: what has not leaked. */
export const fluidOf = (c: number): number =>
  1 - (LEAK * NET.reduce((s, v) => s + leakedAt(v.from, c), 0)) / NET.length;
/**
 * The blood pressure, as a share of usual, from the widths and the fluid
 * drawn: the net's resistance is one over the mean of the widths to the
 * fourth (Poiseuille), and the heart's output, simplified, follows the
 * fluid left in the vessels.
 */
export const pressureFrom = (
  widths: readonly number[],
  fluid: number,
): number =>
  fluid / (widths.reduce((s, w) => s + w * w * w * w, 0) / widths.length);
export const pressureOf = (c: number): number =>
  pressureFrom(widthsOf(c), fluidOf(c));

/** The small vessel up close: the one where the infection is (to 1.45), then one in a kidney. */
export const nearIn = (c: number): number => 1 - ramp(c, 1.3, 1.45);
export const farIn = (c: number): number => ramp(c, 1.45, 1.6);
export const clotIn = (c: number): number => ramp(c, 3.4, 3.8);
export const organsIn = (c: number): number => ramp(c, 4.5, 4.8);

const net = (c: number): Element[] => {
  const ws = widthsOf(c);
  return [
    group(
      { key: "smallVessels" },
      // The twigs first, so the trunks lie over where they join.
      NET.map((v, i) => [v, i] as const)
        .toSorted(([a], [b]) => b.rank - a.rank)
        .map(([v, i]) => {
          const r = respondedAt(v.from, c);
          return strokes(
            [ats(v.pts)],
            mix(HUE.vessel, HUE.responding, r),
            BASE[v.rank as 0 | 1 | 2 | 3] * ws[i]!,
            { key: `vessel${i}` },
          );
        }),
    ),
  ];
};

const person = (c: number): Element[] => {
  const lungs = [LUNG, LUNG.map(flip)].map((l) => ats(through(l, 6, true)));
  const lobes = [BRAIN_FRONT, BRAIN_FRONT.map(flip)].map((l) =>
    ats(through(l, 6, true)),
  );
  return [
    group({ key: "person" }, [
      soft(ARMS.map(ats), HUE.skinToo, { key: "arms" }),
      facets([ats(TORSO_LOOP)], HUE.skin, { key: "torso" }),
      facets([ats(HEAD_LOOP)], HUE.skin, { key: "head" }),
    ]),
    ...net(c),
    soft(lungs, HUE.lung, { key: "lungs", opacity: 0.85 }),
    soft([ats(oval(HEART_AT, 0.17, 0.21, 20, -0.5))], HUE.heart, {
      key: "heart",
    }),
    soft(
      [1, -1].map((s) =>
        ats(KIDNEY.map(([a, b]): Vec => [s * (FAR[0] + a), FAR[1] + b])),
      ),
      HUE.kidney,
      { key: "kidneys" },
    ),
    facets(lobes, HUE.brain, { key: "brain" }),
    rings(lobes, HUE.fold, 0.02, { key: "brainFolds" }),
    ...shown("warmth", ramp(c, 0.4, 0.9) * (1 - ramp(c, 1.4, 1.9)), () => [
      soft([ats(oval(INFECTION, 0.32, 0.3, 24))], HUE.glow, {
        key: "glow",
        opacity: 0.45,
      }),
    ]),
    group(
      { key: "infection" },
      GERMS.map(([, , turn], k) => germ(`germ${k}`, germAt(k), 0.04, turn)),
    ),
  ];
};

/** A few germs, scattered apart about the infection: where each is from it, and how it lies. */
const GERMS: readonly (readonly [number, number, number])[] = [
  [-0.13, 0.12, 0.5],
  [0.12, 0.16, -0.7],
  [-0.06, -0.15, 1.2],
  [0.16, -0.08, 0.1],
];
/** Where the k-th germ of the infection is drawn. */
const germAt = (k: number): Vec =>
  at([INFECTION[0] + GERMS[k]![0], INFECTION[1] + GERMS[k]![1]]);
/** A plain, generic germ: a short rod. */
const germ = (key: string, p: Vec, size: number, turn: number): Element => {
  const [c, s] = [libm.cos(turn), libm.sin(turn)];
  const rod = Array.from({ length: 20 }, (_, i): Vec => {
    const a = (2 * Math.PI * i) / 20;
    const [u, v] = [1.8 * size * libm.cos(a), size * libm.sin(a)];
    const uu =
      Math.sign(u) * Math.min(Math.abs(u), 1.3 * size) +
      0.5 * size * libm.cos(a);
    return [p[0] + uu * c - v * s, p[1] + uu * s + v * c];
  });
  return group({ key }, [facets([rod], HUE.germ, { key: "body" })]);
};

// ----- Up close ---------------------------------------------------------------------------------

export const PANEL: Vec = [0.85, 0.5];
export const PANEL_R = 1.9;
export const LUMEN = 0.5;
const WALL = 0.09;
const CELL = 0.46;
const circle = (o: Vec, r: number, n = 64): Vec[] =>
  Array.from({ length: n }, (_, i): Vec => [
    o[0] + r * libm.cos((2 * Math.PI * i) / n),
    o[1] + r * libm.sin((2 * Math.PI * i) / n),
  ]);
const pp = ([u, v]: Vec): Vec => [PANEL[0] + u, PANEL[1] + v];

/** The close-up vessel's width, as a share of its width at rest: the net's at that place. */
export const nearWidth = (c: number): number =>
  1 + (WIDER - 1) * respondedAt(0, c);
export const farWidth = (c: number): number =>
  1 + (WIDER - 1) * respondedAt(dist(FAR, INFECTION), c);
export const farLeak = (c: number): number => leakedAt(dist(FAR, INFECTION), c);
const nearLeak = (c: number): number => respondedAt(0, c);

/** The wall's cells, top and bottom, as wide apart as the vessel and with gaps as wide as it leaks. */
const walls = (w: number, gap: number): Element[] => {
  const h = LUMEN * w;
  const cells: Vec[][] = [];
  const cores: [number, number, number][] = [];
  for (const side of [1, -1]) {
    for (let x = -PANEL_R - 0.2; x < PANEL_R + 0.2; x += CELL) {
      const [x0, x1] = [x + gap / 2, x + CELL - gap / 2];
      const [y0, y1] = side > 0 ? [h, h + WALL] : [-h - WALL, -h];
      cells.push([pp([x0, y0]), pp([x1, y0]), pp([x1, y1]), pp([x0, y1])]);
      cores.push([...pp([x + CELL / 2, side * (h + WALL / 2)]), 0.035]);
    }
  }
  return [
    facets(cells, HUE.wall, { key: "wall" }),
    dots(cores, HUE.wallCore, { key: "wallCells" }),
  ];
};

/** The vessel's usual width, a thin dashed line on each side, where its wall is at rest. */
const usual = (): Element =>
  group({ key: "usualWidth" }, [
    strokes(
      [1, -1].map((side): Vec[] => [
        pp([-PANEL_R - 0.2, side * LUMEN]),
        pp([PANEL_R + 0.2, side * LUMEN]),
      ]),
      HUE.usual,
      0.018,
      { key: "usualLine", dash: [0.07, 0.06] },
    ),
  ]);

const lumen = (h: number): Element =>
  facets(
    [
      [
        pp([-PANEL_R - 0.2, -h]),
        pp([PANEL_R + 0.2, -h]),
        pp([PANEL_R + 0.2, h]),
        pp([-PANEL_R - 0.2, h]),
      ],
    ],
    HUE.plasma,
    { key: "lumen" },
  );
const whiteCells = (at_: readonly Vec[]): Element[] => [
  group({ key: "whiteCells" }, [
    dots(
      at_.map(([u, v]) => [...pp([u, v]), WHITE_R] as [number, number, number]),
      HUE.white,
      { key: "cells" },
    ),
    dots(
      at_.map(
        ([u, v]) => [...pp([u + 0.02, v]), 0.06] as [number, number, number],
      ),
      HUE.whiteCore,
      { key: "cores" },
    ),
  ]),
];
export const WHITE_R = 0.14;
/** The red cells by the infection, clear of the white cells' ways. */
const RED_NEAR: readonly Vec[] = [
  [-1.6, 0.12],
  [-0.65, 0.22],
  [0.05, 0.25],
  [0.95, 0.04],
  [1.5, -0.16],
];
/** The red cells far from it, clear of the white cells stuck to its wall. */
const RED_FAR: readonly Vec[] = [
  [-1.55, 0.05],
  [-1.15, -0.14],
  [-0.4, -0.12],
  [0.3, 0.12],
  [1.0, 0.0],
  [1.55, 0.14],
];
const redCell = (p: Vec, tilt: number): Vec[] =>
  oval(pp(p), 0.18, 0.1, 18, tilt);

/** Where the clot sits in the far vessel, and how the red cells behind it pile up. */
const CLOT_X = 0.62;

const near = (c: number): Element[] => {
  const w = nearWidth(c);
  const out = ramp(c, 0.5, 1.0);
  const h = LUMEN * w;
  // One white cell in the blood, one squeezing through the wall, one out at the germs.
  const whites: Vec[] = [
    [-1.05, -0.05],
    [lerp(-0.3, -0.1, out), lerp(-0.1, -h - WALL / 2, out)],
    [lerp(0.45, 0.55, out), lerp(-0.12, -h - WALL - 0.45, out)],
  ];
  const germs: Vec[] = [
    [0.95, -1.15],
    [0.25, -1.4],
    [1.3, -0.95],
    [-0.45, -1.3],
  ];
  return [
    facets([circle(PANEL, PANEL_R)], HUE.tissue, { key: "tissue" }),
    ...shown("swelling", nearLeak(c), () => [
      soft([oval(pp([0.35, -1.1]), 0.95, 0.4, 24)], HUE.swelling, {
        key: "fluid",
        opacity: 0.7,
      }),
    ]),
    group(
      { key: "germs" },
      germs.map((g, k) => germ(`germ${k}`, pp(g), 0.075, 0.6 * k)),
    ),
    group({ key: "vessel" }, [
      lumen(h),
      facets(
        RED_NEAR.map((p, k) => redCell([p[0], p[1] * w], 0.2 * (k % 3) - 0.2)),
        HUE.red,
        { key: "redCells" },
      ),
      ...walls(w, 0.012 + 0.05 * nearLeak(c)),
    ]),
    usual(),
    ...whiteCells(whites),
  ];
};

/** The far vessel's leaked fluid: drops in the tissue, as many as it has leaked. */
export const DROPS = 18;
const DROP_AT: readonly Vec[] = Array.from({ length: DROPS }, (_, k): Vec => {
  const side = k % 2 === 0 ? 1 : -1;
  return [
    -1.35 + 2.7 * steady(k + 300),
    side * (0.78 + 0.55 * steady(k + 500)),
  ];
});

const far = (c: number): Element[] => {
  const w = farWidth(c);
  const leak = farLeak(c);
  const h = LUMEN * w;
  const clot = clotIn(c);
  const stuck = ramp(c, 1.7, 2.0);
  const whites: Vec[] = [
    [-0.8, h - WHITE_R - 0.02 * stuck - 0.08 * (1 - stuck)],
    [1.2, -h + WHITE_R + 0.02 * stuck + 0.08 * (1 - stuck)],
  ];
  const reds = RED_FAR.map(([x, y]): Vec => {
    // Behind the clot, the red cells pile up against it.
    const piled =
      x < CLOT_X
        ? lerp(
            x,
            CLOT_X -
              0.27 -
              0.36 * RED_FAR.filter((r) => r[0] < CLOT_X && r[0] > x).length,
            clot,
          )
        : x;
    return [piled, y * w];
  });
  const drops = Math.round(DROPS * leak);
  return [
    facets([circle(PANEL, PANEL_R)], HUE.tissue, { key: "tissue" }),
    ...shown("swelling", leak, () => [
      facets(
        [
          [
            pp([-PANEL_R, h + WALL]),
            pp([PANEL_R, h + WALL]),
            pp([PANEL_R, PANEL_R]),
            pp([-PANEL_R, PANEL_R]),
          ],
          [
            pp([-PANEL_R, -h - WALL]),
            pp([PANEL_R, -h - WALL]),
            pp([PANEL_R, -PANEL_R]),
            pp([-PANEL_R, -PANEL_R]),
          ],
        ],
        HUE.swelling,
        { key: "swollen", opacity: 0.6 },
      ),
    ]),
    ...(drops > 0
      ? [
          dots(
            DROP_AT.slice(0, drops).map(
              ([u, v]) =>
                [...pp([u, v * (0.75 + 0.25 * w)]), 0.05] as [
                  number,
                  number,
                  number,
                ],
            ),
            HUE.fluid,
            { key: "fluid" },
          ),
        ]
      : []),
    group({ key: "vessel" }, [
      lumen(h),
      facets(
        reds.map((p, k) => redCell(p, 0.2 * (k % 3) - 0.2)),
        HUE.red,
        { key: "redCells" },
      ),
      ...walls(w, 0.012 + 0.07 * leak),
    ]),
    usual(),
    ...shown("clot", clot, () => [
      strokes(
        [
          [pp([CLOT_X - 0.18, h - 0.02]), pp([CLOT_X + 0.12, -h + 0.02])],
          [pp([CLOT_X - 0.05, h - 0.02]), pp([CLOT_X + 0.2, -h + 0.04])],
          [pp([CLOT_X + 0.12, h - 0.02]), pp([CLOT_X - 0.15, -h + 0.02])],
          [pp([CLOT_X - 0.2, 0.05]), pp([CLOT_X + 0.22, -0.08])],
        ],
        HUE.fibrin,
        0.018,
        { key: "fibrin" },
      ),
      dots(
        Array.from(
          { length: 9 },
          (_, k) =>
            [
              ...pp([
                CLOT_X - 0.14 + 0.3 * steady(k + 40),
                (-0.8 + 1.6 * steady(k + 60)) * h * 0.85,
              ]),
              0.04,
            ] as [number, number, number],
        ),
        HUE.platelet,
        { key: "platelets" },
      ),
    ]),
    ...whiteCells(whites),
  ];
};

/** The two lines from a place on the person to the sides of the close-up. */
const zoom = (from: Vec): Element[] => {
  const o = at(from);
  const [dx, dy] = [PANEL[0] - o[0], PANEL[1] - o[1]];
  const d = Math.hypot(dx, dy);
  const phi = libm.atan2(dy, dx);
  const r = 0.12;
  const t = libm.acos((r - PANEL_R) / d);
  const touch = (q: Vec, rr: number, a: number): Vec => [
    q[0] + rr * libm.cos(a),
    q[1] + rr * libm.sin(a),
  ];
  return [
    rings([circle(o, r, 32)], AXIS, 0.018, { key: "spot" }),
    lines(
      [phi + t, phi - t].map((a): Vec[] => [
        touch(o, r, a),
        touch(PANEL, PANEL_R, a),
      ]),
      0.012,
      { key: "zoom" },
    ),
  ];
};

const closeUp = (c: number): Element[] => [
  ...shown("nearUp", nearIn(c), () => [
    group({ key: "closeUp", clip: circle(PANEL, PANEL_R) }, near(c)),
    rings([circle(PANEL, PANEL_R)], HUE.tissueLine, 0.02, { key: "closeLine" }),
    ...zoom(INFECTION),
    word(
      "nearSaid",
      "a small vessel by the infection, up close",
      [PANEL[0], PANEL[1] + PANEL_R + 0.2],
      0.24,
    ),
  ]),
  ...shown("farUp", farIn(c), () => [
    group({ key: "closeUp", clip: circle(PANEL, PANEL_R) }, far(c)),
    rings([circle(PANEL, PANEL_R)], HUE.tissueLine, 0.02, { key: "closeLine" }),
    ...shown("farZoom", 1 - ramp(c, 4.3, 4.5), () => zoom(FAR)),
    word(
      "farSaid",
      "a small vessel in a kidney, far from the infection, up close",
      [PANEL[0], PANEL[1] + PANEL_R + 0.2],
      0.24,
    ),
  ]),
];

// ----- The bars ---------------------------------------------------------------------------------

export const BARS = {
  x0: 3.0,
  x1: 7.2,
  fluidY: -1.75,
  pressureY: -2.65,
  half: 0.07,
} as const;
export const xOfShare = (s: number): number => lerp(BARS.x0, BARS.x1, clamp(s));
const percent = (s: number): string => `${Math.round(100 * s)}%`;

const bar = (
  key: string,
  y: number,
  share: number,
  fill: string,
  said: string,
): Element[] => [
  facets(
    [
      [
        [BARS.x0, y - BARS.half],
        [BARS.x1, y - BARS.half],
        [BARS.x1, y + BARS.half],
        [BARS.x0, y + BARS.half],
      ],
    ],
    HUE.track,
    { key: `${key}Track` },
  ),
  facets(
    [
      [
        [BARS.x0, y - BARS.half],
        [xOfShare(share), y - BARS.half],
        [xOfShare(share), y + BARS.half],
        [BARS.x0, y + BARS.half],
      ],
    ],
    fill,
    { key: `${key}Bar` },
  ),
  word(`${key}Said`, said, [BARS.x0, y + 0.2], 0.24, "left"),
];

const bars = (c: number): Element[] => {
  const fluid = fluidOf(c);
  const pressure = pressureOf(c);
  return [
    group(
      { key: "fluidShare" },
      bar(
        "fluid",
        BARS.fluidY,
        fluid,
        HUE.fluidBar,
        `fluid in the blood vessels: ${percent(fluid)} of usual`,
      ),
    ),
    group({ key: "pressure" }, [
      ...bar(
        "pressure",
        BARS.pressureY,
        pressure,
        HUE.pressureBar,
        `blood pressure: ${percent(pressure)} of usual`,
      ),
      ...[0, 0.5, 1].map((s) =>
        word(
          `tick${Math.round(100 * s)}`,
          percent(s),
          [xOfShare(s), BARS.pressureY - 0.36],
          0.24,
        ),
      ),
    ]),
  ];
};

// ----- Names ------------------------------------------------------------------------------------

const NOTE_X = 3.0;
/** A name and its thin line to what it names. */
const named_ = (
  key: string,
  s: string,
  from: Vec,
  to: Vec,
  align: "left" | "right" = "left",
): Element[] => [
  word(key, s, from, 0.24, align),
  lines(
    [[[from[0] + (align === "left" ? -0.08 : 0.08), from[1] + 0.07], to]],
    0.012,
    { key: `${key}Lead` },
  ),
];
const LEFT_X = -3.68;

/** Each name is drawn only at the step where what it names is new. */
const NOW = {
  infection: (c: number) => 1 - ramp(c, 0.4, 0.6),
  near: (c: number) => nearIn(c) * ramp(c, 0.5, 0.8),
  far: (c: number) => farIn(c) * ramp(c, 1.6, 1.8) * (1 - ramp(c, 2.3, 2.5)),
  leak: (c: number) => ramp(c, 2.5, 2.8) * (1 - ramp(c, 3.3, 3.5)),
  clot: (c: number) => ramp(c, 3.5, 3.8) * (1 - ramp(c, 4.3, 4.5)),
};

const names = (c: number): Element[] => {
  const nh = LUMEN * nearWidth(c);
  const fh = LUMEN * farWidth(c);
  return [
    ...shown("infectionNamed", NOW.infection(c), () => [
      ...named_("infectionSaid", "an infection,", [LEFT_X, -0.3], germAt(3)),
      word("infectionSaidToo", "here in a lung", [LEFT_X, -0.62], 0.24, "left"),
    ]),
    ...shown("netNamed", NOW.far(c), () => [
      ...named_(
        "netSaid",
        "blood vessels, all through",
        [LEFT_X, -1.8],
        at(NET[NAMED]!.pts.at(-1)!),
      ),
      word(
        "netSaidToo",
        "the body: wider as they respond",
        [LEFT_X, -2.14],
        0.24,
        "left",
      ),
    ]),
    ...shown("nearNamed", NOW.near(c), () => [
      ...named_(
        "widerSaid",
        "the vessel widens",
        [NOTE_X, 1.75],
        pp([1.2, nh + WALL]),
      ),
      ...named_(
        "usualSaid",
        "its usual width",
        [NOTE_X, 1.2],
        pp([1.62, LUMEN]),
      ),
      ...named_(
        "whiteSaid",
        "white cells go out to the germs",
        [NOTE_X, -0.35],
        pp([0.55 + WHITE_R * 0.7, -nh - WALL - 0.45 + WHITE_R * 0.7]),
      ),
      ...named_("germsSaid", "germs", [NOTE_X, -0.95], pp([1.4, -0.95])),
    ]),
    ...shown("farNamed", NOW.far(c), () => [
      ...named_(
        "farWiderSaid",
        "it widens too, with no germ near",
        [NOTE_X, 1.75],
        pp([1.2, fh + WALL]),
      ),
      ...named_(
        "farUsualSaid",
        "its usual width",
        [NOTE_X, 1.2],
        pp([1.62, LUMEN]),
      ),
      ...named_(
        "stuckSaid",
        "white cells stick to its wall",
        [NOTE_X, -0.35],
        pp([1.2 + WHITE_R, -fh + WHITE_R]),
      ),
    ]),
    ...shown("leakNamed", NOW.leak(c), () => [
      ...named_(
        "leakSaid",
        "its wall opens: fluid leaks out",
        [NOTE_X, 1.2],
        pp([1.25, fh + WALL / 2]),
      ),
      ...named_(
        "swollenSaid",
        "the tissue swells",
        [NOTE_X, -0.95],
        pp([1.25, -fh - WALL - 0.5]),
      ),
    ]),
    ...shown("clotNamed", NOW.clot(c), () =>
      named_(
        "clotSaid",
        "a tiny clot blocks it",
        [NOTE_X, 1.2],
        pp([CLOT_X + 0.12, fh - 0.08]),
      ),
    ),
    ...shown("organsNamed", organsIn(c), () =>
      (
        [
          [
            "brain",
            "the brain:",
            "confusion",
            2.2,
            [BRAIN_AT[0] + 0.12, BRAIN_AT[1] + 0.05],
          ],
          ["lungs", "the lungs:", "breathing fast", 1.15, [0.66, 0.85]],
          [
            "heart",
            "the heart:",
            "beating fast",
            0.2,
            [HEART_AT[0] + 0.14, HEART_AT[1] - 0.08],
          ],
          [
            "kidneys",
            "the kidneys:",
            "less urine",
            -0.85,
            [FAR[0] + 0.16, FAR[1] - 0.1],
          ],
        ] as const
      ).flatMap(([k, one, two, y, to]) => [
        ...named_(`${k}Said`, one, [LEFT_X, y], at(to as Vec)),
        word(`${k}SaidToo`, two, [LEFT_X, y - 0.32], 0.24, "left"),
      ]),
    ),
  ];
};

// ----- Words ------------------------------------------------------------------------------------

export const SAID: readonly (readonly [string, string, string])[] = [
  [
    "Sepsis: the body's response to an infection, harming its organs",
    "An infection starts in one place, here a lung, and the body fights it there.",
    "In sepsis that response spreads through the whole body. It is an emergency.",
  ],
  [
    "1. In one place, the response helps",
    "Where the germs are, small vessels widen and let fluid and white cells out,",
    "and the white cells take on the germs. The rest of the body goes on as it was.",
  ],
  [
    "2. In sepsis, it spreads",
    "Messengers in the blood carry the response through the body, and vessels",
    "far from any germ widen too. Why it goes too far in some people is not fully known.",
  ],
  [
    "3. Fluid leaks out, and the pressure falls",
    "Fluid leaks out of the small vessels, so the tissue swells and the pressure drops.",
    "Simplified: here it follows only the widths and the fluid drawn.",
  ],
  [
    "4. Small clots form",
    "Inside small vessels, tiny clots form and block some of them,",
    "so less blood gets through to the tissue beyond.",
  ],
  [
    "5. Organs get too little blood",
    "The brain, the lungs, the heart and the kidneys can stop working well.",
    "That is what makes sepsis different from an infection alone.",
  ],
];
export const WORDS_FROM = [0, 0.5, 1.5, 2.5, 3.5, 4.5] as const;

const written = (c: number): Element[] => {
  const now = WORDS_FROM.findLastIndex((from) => c >= from);
  const [title, one, two] = SAID[now]!;
  return [
    word("title", title, [-7.3, 3.95], 0.36, "left"),
    word("said", one, [-7.3, 3.52], 0.28, "left"),
    word("saidToo", two, [-7.3, 3.17], 0.28, "left"),
  ];
};

// ----- The whole --------------------------------------------------------------------------------

const drawing = (c: number): Element[] => [
  ...person(c),
  ...closeUp(c),
  ...bars(c),
  ...names(c),
  ...written(c),
];

export interface SepsisBuild {
  readonly course: number;
  readonly outline?: string | undefined;
}
const SOLID = ["person"];
const INKED = ["person", "tissue"];
export const drawSepsis = (b: SepsisBuild): Element[] => [
  group(
    { key: "sepsis", trueColor: true, scaleWidth: true },
    lined(drawing(b.course), b.outline, SOLID, INKED),
  ),
];
export const SEPSIS_BOUNDS: readonly [number, number, number, number] = [
  -7.5, -3.45, 7.5, 4.25,
];

/** Where a label for each part ends. */
export function sepsisAnchors(b: SepsisBuild): Record<string, Vec> {
  const c = b.course;
  const fh = LUMEN * farWidth(c);
  return {
    person: at([0.65, -1.2]),
    lungs: at([0.62, 0.7]),
    heart: at(HEART_AT),
    kidneys: at([FAR[0] + 0.1, FAR[1]]),
    brain: at([BRAIN_AT[0], BRAIN_AT[1]]),
    smallVessels: at(NET[NAMED]!.pts[0]!),
    infection: germAt(0),
    ...(nearIn(c) >= 0.5
      ? {
          closeUp: pp([PANEL_R * 0.7, PANEL_R * 0.7]),
          germs: pp([0.95, -1.15]),
          vessel: pp([-1.2, -0.3]),
          whiteCells: pp([-1.05, -0.05]),
        }
      : {}),
    ...(farIn(c) >= 0.5
      ? {
          closeUp: pp([PANEL_R * 0.7, PANEL_R * 0.7]),
          vessel: pp([-1.2, 0]),
          whiteCells: pp([-0.8, fh - WHITE_R - 0.02]),
          ...(farLeak(c) >= 0.5 ? { fluid: pp(DROP_AT[0]!) } : {}),
          ...(clotIn(c) >= 0.5 ? { clot: pp([CLOT_X, 0]) } : {}),
        }
      : {}),
    fluidShare: [xOfShare(fluidOf(c)) - 0.05, BARS.fluidY],
    pressure: [xOfShare(pressureOf(c)) - 0.05, BARS.pressureY],
  };
}

/** When each part that comes and goes is drawn. */
const DRAWN: Readonly<Record<string, string>> = {
  germs: 'is drawn up close at "course" 0 and 1, by the infection (to 1.45)',
  nearUp: 'is drawn at "course" 0 and 1, by the infection (to 1.45)',
  farUp: 'is drawn at "course" 2 to 5, far from the infection (from 1.45)',
  swollen:
    'is drawn at "course" 3 to 5, as the far vessel leaks (from about 2.2)',
  fluid: 'is drawn at "course" 1, by the infection, and 3 to 5, far from it',
  clot: 'is drawn at "course" 4 and 5, a tiny clot (from 3.4)',
  warmth: 'is drawn at "course" 1, by the infection (0.4 to 1.9)',
  organsNamed: 'is drawn at "course" 5, the organs (from 4.5)',
};
const props = z.object({
  asset: z.string().optional(),
  course: z.number().default(0),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): SepsisBuild {
  if (p.course < 0 || p.course > LAST) {
    throw new RenderError(
      `"course" counts from 0, an infection in one place, to ${LAST}, the organs short of blood, not ${p.course}`,
      "course",
    );
  }
  return {
    course: p.course,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const Sepsis = component({
  describe:
    "What sepsis is: the body's response to an infection spreading from one place to the whole body, small vessels widening and leaking, the blood pressure falling, small clots, and organs short of blood.",
  props,
  presets: "asset",
  render: (p: Props) => drawSepsis(buildOf(p)),
  anchors: (p: Props) => sepsisAnchors(buildOf(p)),
  bounds: () => SEPSIS_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawSepsis({ course: p.course }));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
