/**
 * The design system holds everywhere VizMode draws its interface: the
 * site (packages/site), the player's chrome (packages/viewer/src/ui and
 * its style.css), and the system itself (packages/ui). A widget is
 * never built by hand where the system has one on Radix, no element
 * carries an inline style, and no stylesheet writes a color, a space, a
 * radius or a type size that is not a token.
 *
 * What is allowed anyway is named below, with the reason, in ALLOWED.
 * An entry that no longer matches anything fails too, so the list never
 * outlives what it excuses.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { suite, test } from "node:test";
import { fileURLToPath } from "node:url";

const repo = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../..",
);

/** Every file under a folder of the repo whose name ends in one of `ends`. */
function files(dir: string, ends: readonly string[]): string[] {
  const out: string[] = [];
  const walk = (at: string) => {
    for (const entry of fs.readdirSync(path.join(repo, at), {
      withFileTypes: true,
    })) {
      const rel = path.posix.join(at, entry.name);
      if (entry.isDirectory()) {
        walk(rel);
      } else if (ends.some((e) => entry.name.endsWith(e))) {
        out.push(rel);
      }
    }
  };
  walk(dir);
  return out.sort();
}

/** The interface's markup: where widgets and inline styles would be. */
const MARKUP = [
  ...files("packages/site/src/islands", [".tsx"]),
  ...files("packages/site/src/components", [".tsx", ".astro"]),
  ...files("packages/site/src/layouts", [".astro"]),
  ...files("packages/site/src/pages", [".astro"]),
  ...files("packages/viewer/src/ui", [".tsx"]),
  ...files("packages/ui/src/react", [".tsx"]),
];

/** The system's own components, which alone build on Radix. */
const SYSTEM = (file: string) => file.startsWith("packages/ui/src/react/");

/**
 * The stylesheets, less the two that decide the values: the system's
 * tokens and the player's (its palette is Claude's, not the site's).
 */
const STYLES = [
  "packages/ui/src/components.css",
  "packages/site/src/styles/site.css",
  "packages/viewer/src/style.css",
];

type Rule =
  | "inline-style"
  | "hand-built-widget"
  | "hand-built-dismissal"
  | "radix-outside-the-system"
  | "raw-field"
  | "raw-color"
  | "raw-space"
  | "raw-radius"
  | "raw-type-size";

interface Allowed {
  readonly file: string;
  readonly rule: Rule;
  /** Text on the offending line. */
  readonly match: string;
  readonly why: string;
}

/** The exceptions, each with its reason. */
const ALLOWED: readonly Allowed[] = [
  {
    file: "packages/ui/src/react/Progress.tsx",
    rule: "inline-style",
    match: "translateX(",
    why: "How far a job has got is known only as it runs: the fill's place is the one value no stylesheet can hold.",
  },
  {
    file: "packages/viewer/src/ui/Scrubber.tsx",
    rule: "radix-outside-the-system",
    match: "Slider",
    why: "The timeline is the player's own control, on Radix's Slider; no other surface has one, so it is not the design system's.",
  },
  {
    file: "packages/viewer/src/ui/Scrubber.tsx",
    rule: "inline-style",
    match: "pct(own.start)",
    why: "A reply's own stretch of the timeline: where it starts and how long it runs are the story's, known only as it plays.",
  },
  {
    file: "packages/viewer/src/ui/Scrubber.tsx",
    rule: "inline-style",
    match: "100 * m.at",
    why: "Each turn's tick sits where the turn begins in the story, a fact of the story, not a style.",
  },
  {
    file: "packages/site/src/pages/changelog/[...page].astro",
    rule: "inline-style",
    match: "aspect-ratio: ${shot.src.width} / ${shot.src.height}",
    why: "A screenshot's shape is the picture's own, known from its file: the browser rounds a resized copy's size to whole pixels, so without it each frame is a fraction of a pixel off.",
  },
  {
    file: "packages/site/src/islands/SeriesOwner.tsx",
    rule: "inline-style",
    match: "style={shift(i, id)}",
    why: "A row being dragged rides the pointer, and the rows it passes make room: how far each moves is known only as the pointer moves.",
  },
  {
    file: "packages/site/src/islands/SeriesOwner.tsx",
    rule: "hand-built-dismissal",
    match: 'e.key === "Escape"',
    why: "Escape puts a dragged row back where it was: it cancels a drag, which no component of the system holds, rather than closing anything.",
  },
  {
    file: "packages/site/src/islands/SeriesOwner.tsx",
    rule: "hand-built-dismissal",
    match: 'window.addEventListener("keydown", escape)',
    why: "Escape puts a dragged row back where it was: it cancels a drag, which no component of the system holds, rather than closing anything.",
  },
];

interface Finding {
  readonly file: string;
  readonly line: number;
  readonly rule: Rule;
  readonly text: string;
}

/** The roles of widgets Radix builds, which no surface sets by hand. */
const WIDGET_ROLES =
  /role=\{?["'](dialog|alertdialog|menu|menubar|menuitem|menuitemcheckbox|menuitemradio|listbox|option|switch|tooltip|tab|tablist|tabpanel|progressbar|slider|checkbox|radio|radiogroup|combobox|tree|treegrid|grid)["']/;

/** Each pattern a surface's markup must not have, by the rule it breaks. */
const MARKUP_RULES: readonly {
  readonly rule: Rule;
  readonly pattern: RegExp;
  /** Whether the system's own components may: they are where it is done. */
  readonly system?: boolean;
}[] = [
  { rule: "inline-style", pattern: /\sstyle=["{]/ },
  { rule: "hand-built-widget", pattern: WIDGET_ROLES, system: true },
  {
    rule: "hand-built-widget",
    pattern: /aria-haspopup|aria-modal|<dialog[\s>]|<select[\s>]|<details[\s>]/,
    system: true,
  },
  {
    rule: "hand-built-widget",
    pattern: /type=["'](checkbox|radio|range)["']/,
    system: true,
  },
  {
    rule: "hand-built-dismissal",
    pattern:
      /["']Escape["']|(document|window)\.addEventListener\(\s*["'](pointerdown|mousedown|keydown|keyup|click|focusin)["']/,
    system: true,
  },
  {
    rule: "radix-outside-the-system",
    pattern: /from ["'](radix-ui|@radix-ui\/[\w-]+)["']/,
    system: true,
  },
  // A field is the system's (TextField, CopyField), but for a form's
  // hidden value.
  {
    rule: "raw-field",
    pattern: /<textarea\b[^>]*>|<input\b(?![^>]*type=["']hidden["'])[^>]*>/,
    system: true,
  },
];

function markupFindings(file: string): Finding[] {
  const source = fs.readFileSync(path.join(repo, file), "utf8");
  // Comments say what code does; they do not do it. Astro's <style> is
  // read as a stylesheet. Each is blanked, keeping every line in place.
  const blank = (s: string) => s.replace(/[^\n]/g, " ");
  const code = source
    .replace(/<style[^>]*>[\s\S]*?<\/style>/g, blank)
    .replace(/<!--[\s\S]*?-->|\/\*[\s\S]*?\*\//g, blank)
    .replace(/(?<![:"'`\\])\/\/.*$/gm, blank);
  const lines = source.split("\n");
  const out: Finding[] = [];
  for (const { rule, pattern, system } of MARKUP_RULES) {
    if (system === true && SYSTEM(file)) {
      continue;
    }
    for (const m of code.matchAll(new RegExp(pattern.source, "g"))) {
      const line = code.slice(0, m.index).split("\n").length;
      out.push({ file, line, rule, text: lines[line - 1]!.trim() });
    }
  }
  return out;
}

/** A stylesheet's text and the line each character is on, for findings. */
function styleSources(): { file: string; css: string; first: number }[] {
  const out = STYLES.map((file) => ({
    file,
    css: fs.readFileSync(path.join(repo, file), "utf8"),
    first: 1,
  }));
  for (const file of MARKUP.filter((f) => f.endsWith(".astro"))) {
    const source = fs.readFileSync(path.join(repo, file), "utf8");
    for (const m of source.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)) {
      const before = source.slice(0, m.index + m[0].indexOf(">") + 1);
      out.push({ file, css: m[1]!, first: before.split("\n").length });
    }
  }
  return out;
}

/** A length in pixels above a hairline's: a space, radius or size. */
function bigPixels(value: string): boolean {
  // What a var() falls back to is the token's business.
  const bare = value.replace(/var\([^()]*(\([^()]*\))*[^()]*\)/g, "");
  return [...bare.matchAll(/(-?\d*\.?\d+)px/g)].some(
    (m) => Math.abs(Number(m[1])) > 2,
  );
}

function styleFindings(): Finding[] {
  const out: Finding[] = [];
  for (const { file, css, first } of styleSources()) {
    // Comments, blanked to keep each line where it is.
    const text = css.replace(/\/\*[\s\S]*?\*\//g, (c) =>
      c.replace(/[^\n]/g, " "),
    );
    for (const m of text.matchAll(/([\w-]+)\s*:\s*([^;{}]+);/g)) {
      const [, prop, value] = m as unknown as [string, string, string];
      const line = first + text.slice(0, m.index).split("\n").length - 1;
      const at = (rule: Rule) =>
        out.push({ file, line, rule, text: `${prop}: ${value.trim()}` });
      if (prop.startsWith("--")) {
        // A custom property is set from tokens, or is a measure of layout.
        if (/#[0-9a-fA-F]{3,8}\b|\b(rgba?|hsla?|oklch|oklab)\(/.test(value)) {
          at("raw-color");
        }
        continue;
      }
      if (
        /#[0-9a-fA-F]{3,8}\b|\b(rgba?|hsla?|oklch|lch|lab)\(/.test(value) ||
        /(^|[\s,(])(white|black)([\s,)]|$)/.test(value)
      ) {
        at("raw-color");
      }
      if (
        /^(margin|padding)(-[\w-]+)?$|^(gap|row-gap|column-gap)$/.test(prop) &&
        bigPixels(value)
      ) {
        at("raw-space");
      }
      if (/^border(-[\w-]+)?-radius$/.test(prop) && bigPixels(value)) {
        at("raw-radius");
      }
      if (
        (prop === "font-size" &&
          /\d(px|rem)/.test(value.replace(/var\([^)]*\)/g, ""))) ||
        (prop === "font" &&
          /\d(px|rem)/.test(value.replace(/var\([^)]*\)/g, "")))
      ) {
        at("raw-type-size");
      }
    }
  }
  return out;
}

function findings(): Finding[] {
  return [...MARKUP.flatMap(markupFindings), ...styleFindings()];
}

function allowedBy(f: Finding): Allowed | undefined {
  return ALLOWED.find(
    (a) => a.file === f.file && a.rule === f.rule && f.text.includes(a.match),
  );
}

void suite("the design system holds", () => {
  void test("no widget, inline style or raw value outside the system", () => {
    const all = findings();
    const unexcused = all.filter((f) => allowedBy(f) === undefined);
    assert.deepEqual(
      unexcused.map((f) => `${f.file}:${f.line} ${f.rule}: ${f.text.trim()}`),
      [],
    );
  });

  void test("every exception still excuses something", () => {
    const all = findings();
    const stale = ALLOWED.filter(
      (a) => !all.some((f) => allowedBy(f) === a),
    ).map((a) => `${a.file} ${a.rule} "${a.match}"`);
    assert.deepEqual(stale, []);
  });

  void test("every token a surface uses is one its tokens define", () => {
    const defined = (file: string) =>
      new Set(
        [
          ...fs
            .readFileSync(path.join(repo, file), "utf8")
            .matchAll(/(--vm-[\w-]+):/g),
        ].map((m) => m[1]),
      );
    const site = defined("packages/ui/src/tokens.css");
    const player = defined("packages/viewer/src/ui/tokens.css");
    const missing: string[] = [];
    for (const { file, css } of styleSources()) {
      const own = file.startsWith("packages/viewer/") ? player : site;
      for (const [, used] of css.matchAll(/var\((--vm-[\w-]+)/g)) {
        if (!own.has(used) && !css.includes(`${used}:`)) {
          missing.push(`${file}: ${used}`);
        }
      }
    }
    assert.deepEqual([...new Set(missing)], []);
  });

  void test("the scan reads what it means to", () => {
    // A guard against a scan that silently reads nothing.
    assert.ok(MARKUP.length > 30, `${MARKUP.length} markup files`);
    assert.ok(MARKUP.includes("packages/viewer/src/ui/Chrome.tsx"));
    assert.ok(MARKUP.includes("packages/site/src/pages/mine/index.astro"));
  });
});
