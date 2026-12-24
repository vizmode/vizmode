/**
 * Each species lists the parts its drawing keys, by the plan's names,
 * each showing on both grounds: the species shared out among
 * species-parts-1.test.ts to species-parts-3.test.ts so that they run
 * side by side, since every pose of every species is drawn
 * (notebooks/ci.md, "the shares outgrew their times"). species.test.ts
 * checks that every species is in one.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { setAssetLoader } from "../src/catalog-load.ts";
import { PLAN_PARTS, PLAN_SHOWS } from "../src/species.ts";
import { lostOnGround } from "./ground.ts";
import { mergedByHold } from "./merged.ts";
import type { Species } from "./species-drawn.ts";
import { NAMES, drawn, errors, read, text } from "./species-drawn.ts";

/** How many files the species are shared out to. */
export const SHARES = 3;

/** The species of one share, 1 to `SHARES`: every third by name, so alike ones are spread. */
export const shareOf = (share: number): string[] =>
  NAMES.filter((_, i) => i % SHARES === share - 1);

export function partsSuite(share: number): void {
  void suite("species, their parts", () => {
    void test(`each species lists the parts its drawing keys, by the plan's names, each showing on both grounds (share ${share} of ${SHARES})`, async () => {
      setAssetLoader(read);
      // Parts lost where they meet the bare ground, on dark or on white
      // (ground.ts), and parts the hold paints as one color with the part
      // they lie on (merged.ts), in every species at rest and in each pose
      // it shows.
      const lost: string[] = [];
      const merged: string[] = [];
      for (const name of shareOf(share)) {
        const s = JSON.parse(text(name)) as Species;
        // Drawn at rest, and in each pose that shows what rest hides, as
        // an open mouth shows a snake's tongue.
        const drawnKeys = new Set<string>();
        for (const shown of [{}, ...(PLAN_SHOWS[s.body.plan] ?? [])]) {
          const f = await drawn(s.body.plan, { asset: name, ...shown });
          const refused = errors(f);
          if (Object.keys(shown).length > 0 && refused.length > 0) {
            // A pose this animal cannot take, as flight without wings, is
            // refused in words naming the pose, and shows nothing.
            for (const e of refused) {
              assert.ok(
                Object.keys(shown).some((k) => e.includes(`prop "${k}"`)),
                `${name}: ${e}`,
              );
            }
            continue;
          }
          assert.deepEqual(refused, [], name);
          for (const k of f.marks.flatMap((m) => m.key.split("/"))) {
            drawnKeys.add(k);
          }
          for (const l of lostOnGround(f)) {
            lost.push(
              `${name} ${JSON.stringify(shown)} ${l.key} ${l.paint} on ${l.ground}`,
            );
          }
          for (const m of mergedByHold(f)) {
            merged.push(
              `${name} ${JSON.stringify(shown)} ${m.key} on ${m.under}, ${m.paint} on ${m.ground}`,
            );
          }
        }
        const listed = new Set(s.parts.map((p) => p.key));
        const named = new Map(
          PLAN_PARTS[s.body.plan]!.map(([key, plain, beside = {}]) => [
            key,
            Object.entries(beside).find(([other]) => listed.has(other))?.[1] ??
              plain,
          ]),
        );
        // A red blood cell has lost nearly all a cell has.
        if (name === "red_blood_cell") {
          assert.deepEqual([...listed].toSorted(), [
            "cytoplasm",
            "cytoskeleton",
            "dimple",
            "hemoglobin",
            "membrane",
            "spikes",
          ]);
        } else if (s.kind === "feather") {
          // A loose one is little but barbs on a shaft.
          assert.ok(s.parts.length >= (listed.has("vane") ? 8 : 3), name);
        } else {
          assert.ok(s.parts.length >= 8, name);
        }
        for (const p of s.parts) {
          assert.ok(drawnKeys.has(p.key), `${name}.${p.key} is drawn`);
          assert.equal(p.name, named.get(p.key), `${name}.${p.key}`);
        }
      }
      assert.deepEqual(lost, []);
      assert.deepEqual(merged, []);
    });
  });
}
