/**
 * The server that checks a beat shapes text with the whole fonts; the
 * in-chat view shapes it with the fonts cut to what it carries. The two
 * must key the same parts and draw the same picture, or a beat the
 * check accepted names a part the view does not have (#130). This
 * renders the same scenes with both, over symbol-only, emoji,
 * non-Latin and mixed text; and typesets the same formulas with
 * MathJax's every glyph file and with only a player's (#144).
 */

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { suite, test } from "node:test";
import type { Component, Frame, Scene, SceneNode } from "@vizmode/scene";
import {
  FONT_FILES,
  MATH_FONT_FILES,
  STANDARD_COMPONENTS,
  component,
  createShaper,
  evaluateScene,
  formatIssue,
  frameToSvg,
  nameBox,
  text,
  z,
} from "@vizmode/scene";
import { FONT_SOURCE, cutFonts } from "../scripts/cut-fonts.ts";

const whole = await createShaper({
  loadMathEngine: () => import("@vizmode/scene/math-engine"),
  fonts: Object.fromEntries(
    await Promise.all(
      Object.entries(FONT_FILES).map(
        async ([face, file]) =>
          [
            face,
            new Uint8Array(await fs.readFile(`${FONT_SOURCE}${file}`)),
          ] as const,
      ),
    ),
  ),
});
const cuts = await cutFonts();
const cut = await createShaper({
  loadMathEngine: () => import("@vizmode/scene/math-engine"),
  fonts: Object.fromEntries(
    Object.entries(FONT_FILES).map(([face, file]) => [face, cuts.get(file)!]),
  ),
});

/** The texts: each kind of character a story may write. */
const SAMPLES: Record<string, string> = {
  hearts: "♥♥♥",
  heart: "♥",
  stars: "★☆★",
  warning: "⚠",
  circled: "①②③",
  checks: "☐ ☑ ✓",
  emoji: "😀",
  emojiHeart: "❤️",
  greek: "αβγ Ω",
  cyrillic: "Привет",
  cjk: "中文",
  hebrew: "שלום",
  // e and a combining acute accent.
  combining: String.fromCharCode(0x65, 0x301),
  // A soft hyphen, a joiner, a variation selector and a tab, inside words.
  invisible:
    String.fromCharCode(
      0x61,
      0xad,
      0x62,
      0x200d,
      0x63,
      0xfe0f,
      0x64,
      0x9,
      0x65,
    ) + " after",
  mixed: "score ♥ 3 → ★",
  mixedEmoji: "lives: ♥♥ 😀",
  latin: "naïve café ﬁ",
  mono: "x -> y != z ♥",
};

/** A drawing whose parts are texts, as a game's heads-up display. */
const Hud = component({
  props: z.object({ lives: z.number() }),
  render: (p) => [
    text("♥".repeat(p.lives), { key: "lives", size: 0.5, at: [0, 1] }),
    text("♥", { key: "drop", size: 0.4, at: [2, 1] }),
    text("Score 12", { key: "score", size: 0.4, at: [0, 0] }),
    ...Object.entries(SAMPLES).map(([key, s], i) =>
      text(s, {
        key,
        size: 0.3,
        at: [-6, 3.5 - i * 0.4],
        ...(key === "mono" ? { font: "mono" as const } : {}),
      }),
    ),
  ],
}) as Component;

const library = new Map(STANDARD_COMPONENTS).set("Hud", Hud);

function scene(): Scene {
  const nodes: SceneNode[] = [
    { id: "game", use: "Hud", props: { lives: 3 } },
    ...Object.entries(SAMPLES).map(([id, s], i): SceneNode => ({
      id: `t_${id}`,
      use: "Text",
      props: { text: s, size: 0.3 },
      place: { center: [5, 3.5 - i * 0.4] },
    })),
  ];
  return { name: "parity", nodes, params: {}, camera: {} };
}

function render(shaper: typeof whole): Frame {
  return evaluateScene(scene(), library, shaper);
}

/** The keyed elements a node draws: the second segment of each key. */
function elements(frame: Frame, node: string): string[] {
  return [
    ...new Set(
      frame.marks
        .filter((m) => m.node === node)
        .map((m) => m.key.split("/")[1]!),
    ),
  ].sort();
}

void suite("the server and the in-chat view shape text alike", () => {
  const server = render(whole);
  const view = render(cut);

  void test("they key the same marks and draw the same picture", () => {
    assert.deepEqual(
      view.marks.map((m) => m.key),
      server.marks.map((m) => m.key),
    );
    assert.equal(frameToSvg(view), frameToSvg(server));
    const boxes = (frame: Frame) =>
      [...frame.nodes].map(([id, n]) => [id, n.box, n.parts]);
    assert.deepEqual(boxes(view), boxes(server));
    assert.deepEqual(
      view.issues.map(formatIssue),
      server.issues.map(formatIssue),
    );
  });

  void test("symbol-only texts are parts in both, and named parts have boxes", () => {
    for (const frame of [server, view]) {
      const names = elements(frame, "game");
      for (const key of [
        "lives",
        "drop",
        "score",
        "hearts",
        "stars",
        "circled",
      ]) {
        assert.ok(
          names.includes(key),
          `"${key}" missing from ${names.join(", ")}`,
        );
      }
      for (const name of ["game.lives", "game.drop"]) {
        const box = nameBox(name, frame.nodes, frame.marks);
        assert.notEqual(
          typeof box,
          "string",
          `${name}: ${JSON.stringify(box)}`,
        );
      }
    }
  });

  void test("what no viewer draws is left out of both alike, with the same warning", () => {
    for (const frame of [server, view]) {
      const names = elements(frame, "game");
      for (const key of ["emoji", "cyrillic", "cjk", "hebrew"]) {
        assert.ok(!names.includes(key), `"${key}" drawn`);
      }
      // Mixed text keeps the characters it can draw.
      assert.ok(names.includes("mixedEmoji"));
      assert.ok(names.includes("greek"));
      const warned = frame.issues.map(formatIssue).join("\n");
      assert.match(warned, /"Привет" has characters no bundled font draws/);
      assert.match(warned, /"😀" \(U\+1F600\)/);
      // A combining accent composes into the letter the fonts have.
      assert.ok(names.includes("combining"));
      assert.doesNotMatch(warned, /U\+0301/);
    }
  });
});

/**
 * Formulas: the server's check typesets with every MathJax glyph file
 * at hand; a player carries only its math chunk's (src/chunks/math.ts).
 * Both typeset only what MATH_FONT_FILES draws, so a formula the check
 * accepts draws the same in the player, and one the player can't draw
 * the check refuses with the same message (#144).
 */
const FORMULAS: readonly string[] = [
  String.raw`\frac{a}{b} + \sqrt[3]{x^2}`,
  String.raw`\mathbb{R} \mathcal{F} \mathfrak{g} \mathscr{L}`,
  String.raw`\mathbf{x} \boldsymbol{\alpha} \Gamma \hbar \ell`,
  String.raw`\left\langle x \right\rangle \overbrace{a+b}^{n}`,
  String.raw`\Rightarrow \hookrightarrow \leadsto \oint \bigoplus`,
  String.raw`\text{café} \mathit{word}`,
  String.raw`\mathsf{Ab9} \mathtt{code} \textsf{y}`,
  // Each needs a file no player carries.
  String.raw`\text{Привет}`,
  String.raw`\text{שלום}`,
  String.raw`\mathtt{\text{é}}`,
];

/** What typesetting `tex` comes to once nothing is pending. */
async function typeset(
  shaper: typeof whole,
  tex: string,
): Promise<{ glyphs: string } | { refused: string }> {
  for (let tries = 0; tries < 8; tries++) {
    try {
      return { glyphs: JSON.stringify(shaper.math(tex, 1, true)) };
    } catch (err) {
      const ready = (err as { ready?: Promise<unknown> }).ready;
      if (ready === undefined) {
        return { refused: (err as Error).message };
      }
      await ready;
    }
  }
  throw new Error(`${tex} never settled`);
}

void suite("the server and every player typeset math alike", () => {
  void test("the math chunk carries exactly the glyph files the shaper allows", async () => {
    const source = await fs.readFile(
      new URL("../src/chunks/math.ts", import.meta.url),
      "utf8",
    );
    const listed = /dynamic\/\{([^}]+)\}\.js/.exec(source)?.[1]?.split(",");
    assert.deepEqual([...(listed ?? [])].sort(), [...MATH_FONT_FILES].sort());
  });

  void test("a formula draws the same, or is refused the same, in both", async () => {
    const asked: string[] = [];
    // A player: only its chunk's files, MathJax loaded with the first formula.
    const player = await createShaper({
      loadMathEngine: () => import("@vizmode/scene/math-engine"),
      lazyMath: true,
      loadMathModule: (specifier) => {
        const name = specifier.split("/").pop()!.replace(/\.js$/, "");
        asked.push(name);
        return MATH_FONT_FILES.includes(name)
          ? import(specifier)
          : Promise.reject(new Error(`the player does not carry ${name}`));
      },
      fonts: Object.fromEntries(
        Object.entries(FONT_FILES).map(([face, file]) => [
          face,
          cuts.get(file)!,
        ]),
      ),
    });
    for (const tex of FORMULAS) {
      const server = await typeset(whole, tex);
      assert.deepEqual(await typeset(player, tex), server, tex);
    }
    for (const tex of FORMULAS.slice(-3)) {
      const r = await typeset(whole, tex);
      assert.ok("refused" in r, `${tex}: ${JSON.stringify(r)}`);
      assert.match(r.refused, /players don't carry/);
    }
    // The player never so much as asked for a file it does not carry.
    assert.deepEqual(
      asked.filter((name) => !MATH_FONT_FILES.includes(name)),
      [],
    );
  });
});
