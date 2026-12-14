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
  ankle: {
    version: "b165f78fc68a5ae5",
    sources: ["bodyparts3d"],
  },
  ankle_side: {
    version: "c8b9af26c89dd734",
    sources: ["bodyparts3d"],
  },
  atlas_axis: {
    version: "615f51f7c7b36713",
    sources: ["bodyparts3d"],
  },
  atlas_axis_side: {
    version: "5e5e85efb42b9978",
    sources: ["bodyparts3d"],
  },
  brain: {
    version: "4b11fd0b9737331e",
    sources: ["bodyparts3d"],
  },
  cervical_spine: {
    version: "d179e3c606501479",
    sources: ["bodyparts3d"],
  },
  cervical_spine_side: {
    version: "470751636ca371b4",
    sources: ["bodyparts3d"],
  },
  cervical_vertebra: {
    version: "b8398e4bc3926e58",
    sources: ["bodyparts3d"],
  },
  cervical_vertebra_side: {
    version: "d6a4cdbe41c07059",
    sources: ["bodyparts3d"],
  },
  digestive: {
    version: "896255734eb4f2c8",
    sources: ["bodyparts3d"],
  },
  elbow: {
    version: "e80c3adf19a1f601",
    sources: ["bodyparts3d"],
  },
  elbow_side: {
    version: "d47e6615d64baf97",
    sources: ["bodyparts3d"],
  },
  eye_inside: {
    version: "54be870177b98a03",
    sources: ["bodyparts3d"],
  },
  foot: {
    version: "338c4b2e95677e31",
    sources: ["bodyparts3d"],
  },
  foot_inner: {
    version: "dbd23d23d5280d26",
    sources: ["bodyparts3d"],
  },
  foot_side: {
    version: "19838306565f2382",
    sources: ["bodyparts3d"],
  },
  forearm: {
    version: "239cfb4e58732f70",
    sources: ["bodyparts3d"],
  },
  forearm_side: {
    version: "b652742f5e7ed7a9",
    sources: ["bodyparts3d"],
  },
  hand: {
    version: "f1d92e64418229e3",
    sources: ["bodyparts3d"],
  },
  hand_side: {
    version: "5cd9f0128b6f8667",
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
  jaw: {
    version: "48f5f050b14ffd7d",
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
  lower_leg: {
    version: "7ae917a17843f334",
    sources: ["bodyparts3d"],
  },
  lower_leg_side: {
    version: "b43e289a40812162",
    sources: ["bodyparts3d"],
  },
  lower_limb: {
    version: "a9b0d3862123b4ca",
    sources: ["bodyparts3d"],
  },
  lower_limb_side: {
    version: "ea7d30e9b80cc630",
    sources: ["bodyparts3d"],
  },
  lumbar_spine: {
    version: "b3b8448595b5e0b0",
    sources: ["bodyparts3d"],
  },
  lumbar_spine_side: {
    version: "165129aea086d10e",
    sources: ["bodyparts3d"],
  },
  lumbar_vertebra: {
    version: "92172d9270381db3",
    sources: ["bodyparts3d"],
  },
  lumbar_vertebra_side: {
    version: "7837bc54de7d7760",
    sources: ["bodyparts3d"],
  },
  lungs: {
    version: "05de877140fe20c3",
    sources: ["hra"],
  },
  lungs_inside: {
    version: "92e77403f0d836eb",
    sources: ["hra"],
  },
  pelvis: {
    version: "e2c64ac5ee7f65be",
    sources: ["bodyparts3d"],
  },
  pelvis_side: {
    version: "2d0569963b917176",
    sources: ["bodyparts3d"],
  },
  pelvis_top: {
    version: "f9d4fcdc40e3ddae",
    sources: ["bodyparts3d"],
  },
  shoulder: {
    version: "44d0962ee98c2837",
    sources: ["bodyparts3d"],
  },
  shoulder_back: {
    version: "00c702c21b0294ab",
    sources: ["bodyparts3d"],
  },
  shoulder_side: {
    version: "2d7d0527dd0069bf",
    sources: ["bodyparts3d"],
  },
  skeleton: {
    version: "784c09016735b384",
    sources: ["bodyparts3d"],
  },
  skeleton_back: {
    version: "27cfc43f456c7fd3",
    sources: ["bodyparts3d"],
  },
  skeleton_side: {
    version: "4c75c1ce66c3c2d9",
    sources: ["bodyparts3d"],
  },
  skull: {
    version: "150c3c18c302070c",
    sources: ["bodyparts3d"],
  },
  skull_base: {
    version: "aa35fb15068208d8",
    sources: ["bodyparts3d"],
  },
  skull_side: {
    version: "41d2ea7b677d6a19",
    sources: ["bodyparts3d"],
  },
  skull_top: {
    version: "229a967e466df460",
    sources: ["bodyparts3d"],
  },
  spine: {
    version: "661d83bc05a8656a",
    sources: ["bodyparts3d"],
  },
  spine_back: {
    version: "8c400bcc7dbdc324",
    sources: ["bodyparts3d"],
  },
  spine_side: {
    version: "05421a6f68fe1cca",
    sources: ["bodyparts3d"],
  },
  thigh: {
    version: "49d21e685a19ffbd",
    sources: ["bodyparts3d"],
  },
  thigh_side: {
    version: "b879349768a498a3",
    sources: ["bodyparts3d"],
  },
  thoracic_spine: {
    version: "6fd8f657191e2828",
    sources: ["bodyparts3d"],
  },
  thoracic_spine_side: {
    version: "b173ced1e4abde10",
    sources: ["bodyparts3d"],
  },
  thoracic_vertebra: {
    version: "dbe84c9a1905caae",
    sources: ["bodyparts3d"],
  },
  thoracic_vertebra_side: {
    version: "cb0b24729fb80b3e",
    sources: ["bodyparts3d"],
  },
  thorax: {
    version: "51ab2a31e7c562d8",
    sources: ["bodyparts3d"],
  },
  thorax_back: {
    version: "af772a709e8876c3",
    sources: ["bodyparts3d"],
  },
  thorax_side: {
    version: "5cfd134c80c2b329",
    sources: ["bodyparts3d"],
  },
  upper_arm: {
    version: "4679ec9eeca64305",
    sources: ["bodyparts3d"],
  },
  upper_arm_side: {
    version: "1f1b695909193fc9",
    sources: ["bodyparts3d"],
  },
  upper_limb: {
    version: "0a8a3f0598e714a2",
    sources: ["bodyparts3d"],
  },
  upper_limb_side: {
    version: "dabab28d51b136e7",
    sources: ["bodyparts3d"],
  },
  wrist: {
    version: "615bd9e85384efdb",
    sources: ["bodyparts3d"],
  },
  wrist_side: {
    version: "492e3515361ed806",
    sources: ["bodyparts3d"],
  },
};
