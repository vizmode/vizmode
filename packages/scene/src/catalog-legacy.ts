/**
 * The version each anatomy figure had when figures became assets
 * (catalog.ts): what a beat committed before stories pinned their
 * assets draws, for good. Written by scripts/migrate-figures.ts, which
 * only ever adds to it; do not edit by hand.
 */

import type { AssetPin } from "./catalog.ts";

export const LEGACY_PINS: Readonly<Record<string, AssetPin>> = {
  airways: {
    version: "2932b85723b4f053",
    sources: ["hra"],
  },
  brain: {
    version: "4b11fd0b9737331e",
    sources: ["bodyparts3d"],
  },
  digestive: {
    version: "896255734eb4f2c8",
    sources: ["bodyparts3d"],
  },
  eye_inside: {
    version: "54be870177b98a03",
    sources: ["bodyparts3d"],
  },
  heart: {
    version: "a22d1b2a4ec056ff",
    sources: ["bodyparts3d"],
  },
  heart_inside: {
    version: "1785ae0aa04adfa6",
    sources: ["bodyparts3d"],
  },
  hip: {
    version: "70f07de6a679ad3e",
    sources: ["bodyparts3d"],
  },
  hip_side: {
    version: "5c5f71d0c09e233a",
    sources: ["bodyparts3d"],
  },
  kidneys: {
    version: "aa54d003fb99249e",
    sources: ["bodyparts3d"],
  },
  knee: {
    version: "0c2657e8715e4bbd",
    sources: ["bodyparts3d"],
  },
  knee_side: {
    version: "5a8c13daa8e73900",
    sources: ["bodyparts3d"],
  },
  leg: {
    version: "b1d9030eeb7bf31d",
    sources: ["bodyparts3d"],
  },
  liver: {
    version: "707d8d5ed6e0dfd1",
    sources: ["hra"],
  },
  lungs: {
    version: "05de877140fe20c3",
    sources: ["hra"],
  },
  lungs_inside: {
    version: "92e77403f0d836eb",
    sources: ["hra"],
  },
};
