/**
 * A story's assets in a player (playback.ts): the version each beat
 * pinned is drawn, and loading a story fetches the figures it draws,
 * and no others.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import { suite, test } from "node:test";
import type { BeatEntry } from "@vizmode/core";
import type { Asset } from "@vizmode/scene";
import {
  FONT_FILES,
  LEGACY_PINS,
  Player,
  createShaper,
  setAssetLoader,
} from "@vizmode/scene";
import type { Narration } from "../src/audio.ts";
import { Playback } from "../src/playback.ts";
import type { Renderer } from "../src/renderer.ts";
import type { Source } from "../src/source.ts";

const fonts = Object.fromEntries(
  Object.entries(FONT_FILES).map(([face, file]) => [
    face,
    new Uint8Array(
      fs.readFileSync(new URL(`../../scene/fonts/${file}`, import.meta.url)),
    ),
  ]),
);

globalThis.requestAnimationFrame = () => 0;

const FIGURES = new URL("../../scene/anatomy/figures/", import.meta.url);

function entry(
  id: string,
  figure: string,
  assets: BeatEntry["assets"],
): BeatEntry {
  return {
    id,
    beat: {
      script: [
        { say: "A figure." },
        { add: { id: `n${id}`, use: "Anatomy", props: { figure } } },
      ],
    },
    library: 0,
    scene: "main",
    committed: "2026-12-14T00:00:00.000Z",
    lines: [{ id: "l1", text: "A figure." }],
    ...(assets === undefined ? {} : { assets }),
  };
}

void suite("a story's assets in a player", () => {
  void test("loading a story fetches the versions its beats draw, and no others", async () => {
    const asked: string[] = [];
    setAssetLoader(async (name, version) => {
      asked.push(`${name}@${version}`);
      return JSON.parse(
        fs.readFileSync(new URL(`${name}.json`, FIGURES), "utf8"),
      ) as Asset;
    });
    const shaper = await createShaper({
      fonts,
      lazyMath: true,
      loadMathEngine: () => import("@vizmode/scene/math-engine"),
    });
    const player = new Player(shaper);
    const p = new Playback(
      player,
      {
        now: () => 0,
        stop: () => undefined,
        tones: () => undefined,
      } as unknown as Narration,
      { draw: () => undefined } as unknown as Renderer,
      {
        send: () => undefined,
        report: () => undefined,
      } as Partial<Source> as Source,
      {
        caption: () => undefined,
        status: () => undefined,
        chapter: () => undefined,
        position: () => undefined,
        failed: () => undefined,
      },
    );
    p.speech = false;
    // The story pinned the heart for a beat it never committed; its
    // beats draw the knee alone.
    const table = {
      knee: LEGACY_PINS.knee!,
      heart: LEGACY_PINS.heart!,
    };
    p.add(entry("b1", "knee", table), undefined);
    p.add(entry("b2", "knee", table), undefined);
    await new Promise((r) => setTimeout(r, 0));
    assert.deepEqual(asked, [`knee@${LEGACY_PINS.knee!.version}`]);
    assert.deepEqual(player.assets, table);
  });
});
