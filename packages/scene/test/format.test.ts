import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Value } from "../src/expr.ts";
import { ExprError, evaluate, parse } from "../src/expr.ts";
import { FormatError, formatAs, numberFormat } from "../src/format.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import type { Scene, SceneNode } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();

/** x written with options, as format(x, options) writes it. */
const fmt = (x: number, options: Record<string, Value> = {}) =>
  formatAs(x, numberFormat(options));

const ev = (src: string, params: Record<string, Value> = {}) =>
  evaluate(parse(src), {
    param: (name) => params[name],
    ref: () => {
      throw new ExprError("no refs here");
    },
  });

function run(nodes: SceneNode[], params: Scene["params"]): Frame {
  return evaluateScene(
    { name: "t", nodes, params, camera: {} },
    STANDARD_COMPONENTS,
    shaper,
  );
}

/** The text a node's part draws, its glyphs in order. */
function words(f: Frame, key: string): string {
  return f.marks
    .filter((m) => m.key.startsWith(`${key}/`))
    .map((m) => m.glyph)
    .join("");
}

function issues(f: Frame, severity: "error" | "warning"): string[] {
  return f.issues.filter((i) => i.severity === severity).map(formatIssue);
}

// The expected outputs are Intl.NumberFormat's for "en-US" in Node 26,
// Chromium 159 and WebKit 27.2, which agreed on every one of them
// (notebooks/expressions.md, 2026-12-10).
void suite("format: numbers as people read them (vizmode#195)", () => {
  void test("a number: grouped by thousands, up to 3 digits after the point", () => {
    assert.equal(fmt(43219.1234), "43,219.123");
    assert.equal(fmt(1234567), "1,234,567");
    assert.equal(fmt(999), "999");
    assert.equal(fmt(0.1 + 0.2), "0.3");
    assert.equal(fmt(0.0001234), "0");
    assert.equal(fmt(1e21), "1,000,000,000,000,000,000,000");
    assert.equal(fmt(2.5, { digits: 0 }), "3");
    assert.equal(fmt(7, { digits: 2 }), "7.00");
  });

  void test("rounds the decimal as written, half away from zero", () => {
    // 1.005 is a hair below 1.005 in binary, where toFixed rounds down;
    // Intl, and this, round the decimal the number is written as.
    assert.equal(fmt(1.005, { style: "currency" }), "$1.01");
    assert.equal(fmt(0.125, { style: "currency" }), "$0.13");
    assert.equal(fmt(0.045, { style: "percent" }), "5%");
    assert.equal(fmt(0.055, { style: "percent" }), "6%");
    assert.equal(fmt(-2.5, { digits: 0 }), "-3");
    assert.equal(fmt(9.995, { digits: 2 }), "10.00");
  });

  void test("money: the currency's symbol and digits, 2 for dollars", () => {
    assert.equal(fmt(43219, { style: "currency" }), "$43,219.00");
    assert.equal(fmt(43219.4, { style: "currency", digits: 0 }), "$43,219");
    assert.equal(fmt(1234.5, { currency: "EUR" }), "€1,234.50");
    assert.equal(fmt(1234.5, { currency: "gbp" }), "£1,234.50");
    assert.equal(fmt(1234.5, { currency: "JPY" }), "¥1,235");
    assert.equal(fmt(1234.5, { currency: "CAD" }), "CA$1,234.50");
    assert.equal(fmt(1234.5, { currency: "CHF" }), "CHF 1,234.50");
  });

  void test("a percentage: times 100, no digits after the point unless asked", () => {
    assert.equal(fmt(0.05, { style: "percent" }), "5%");
    assert.equal(fmt(0.05, { style: "percent", digits: 1 }), "5.0%");
    assert.equal(fmt(12.5, { style: "percent" }), "1,250%");
    assert.equal(fmt(0, { style: "percent" }), "0%");
  });

  void test("compact: K, M, B and T, whole from 10 up and 2 significant digits below", () => {
    assert.equal(fmt(43219, { compact: true }), "43K");
    assert.equal(fmt(1234, { compact: true }), "1.2K");
    assert.equal(fmt(1500000, { compact: true }), "1.5M");
    assert.equal(fmt(1.5e9, { compact: true }), "1.5B");
    assert.equal(fmt(2e12, { compact: true }), "2T");
    assert.equal(fmt(1.2e15, { compact: true }), "1200T");
    assert.equal(fmt(1.2e18, { compact: true }), "1,200,000T");
    assert.equal(fmt(999, { compact: true }), "999");
    assert.equal(fmt(1.234, { compact: true }), "1.2");
    assert.equal(fmt(0.001234, { compact: true }), "0.0012");
    // Rounding up to a thousand of one unit is one of the next.
    assert.equal(fmt(999999, { compact: true }), "1M");
    assert.equal(fmt(99950, { compact: true }), "100K");
    assert.equal(fmt(999.96, { compact: true, digits: 1 }), "1.0K");
    assert.equal(fmt(43219, { compact: true, digits: 1 }), "43.2K");
    // Money and percentages compact as any number does.
    assert.equal(fmt(43219, { style: "currency", compact: true }), "$43K");
    assert.equal(fmt(1.5, { style: "currency", compact: true }), "$1.5");
    assert.equal(fmt(43.219, { style: "percent", compact: true }), "4.3K%");
  });

  void test("negatives take the sign before the symbol, and nothing that rounds to zero is negative", () => {
    assert.equal(fmt(-43219.5, { style: "currency" }), "-$43,219.50");
    assert.equal(fmt(-0.05, { style: "percent" }), "-5%");
    assert.equal(fmt(-2500, { style: "currency", compact: true }), "-$2.5K");
    // Intl writes these "-0" and "-$0.00"; fixed() writes "0", and so
    // does format().
    assert.equal(fmt(-0), "0");
    assert.equal(fmt(-0.0001), "0");
    assert.equal(fmt(-0.001, { style: "currency" }), "$0.00");
  });

  void test("NaN and Infinity read as Intl writes them", () => {
    assert.equal(fmt(NaN), "NaN");
    assert.equal(fmt(NaN, { style: "currency" }), "$NaN");
    assert.equal(fmt(NaN, { style: "percent" }), "NaN%");
    assert.equal(fmt(Infinity), "∞");
    assert.equal(fmt(-Infinity, { style: "currency" }), "-$∞");
    assert.equal(fmt(Infinity, { style: "percent" }), "∞%");
    assert.equal(fmt(Infinity, { compact: true }), "∞");
    assert.equal(fmt(NaN, { currency: "CHF" }), "CHFNaN");
  });

  void test("refuses options it does not take, saying what to write", () => {
    const refusal = (options: Value) => {
      try {
        numberFormat(options);
      } catch (err) {
        assert.ok(err instanceof FormatError);
        return err.message;
      }
      assert.fail(`took ${JSON.stringify(options)}`);
    };
    assert.match(refusal("percent"), /an object, such as \{style: "percent"/);
    assert.match(
      refusal({ style: "money" }),
      /"number", "currency" or "percent", not "money"/,
    );
    assert.match(
      refusal({ style: "compact" }),
      /add compact: true to any style/,
    );
    assert.match(
      refusal({ style: "decimal" }),
      /style is "number", not "decimal"/,
    );
    assert.match(
      refusal({ digits: 1.5 }),
      /a whole number from 0 to 20, not 1.5/,
    );
    assert.match(refusal({ digits: -1 }), /not -1/);
    assert.match(refusal({ compact: "yes" }), /compact is true or false/);
    assert.match(
      refusal({ currency: "XYZ" }),
      /currency is one of "USD", "EUR"/,
    );
    assert.match(
      refusal({ style: "percent", currency: "USD" }),
      /currency is for style "currency", and the style is "percent"/,
    );
    assert.match(refusal({ locale: "de-DE" }), /there is no "locale" option/);
    assert.match(
      refusal({ maximumFractionDigits: 2 }),
      /"maximumFractionDigits" is Intl's; here digits/,
    );
    assert.match(refusal({ notation: "compact" }), /here compact: true/);
    assert.match(
      refusal({ size: 2 }),
      /the options are style, digits, compact and currency/,
    );
  });
});

void suite("format() in an expression", () => {
  void test("writes a param's value", () => {
    assert.equal(
      ev("format(b, {style: 'currency', digits: 0})", { b: 43219.4 }),
      "$43,219",
    );
    assert.equal(
      ev("format(r, {style: 'percent', digits: 1})", { r: 0.05 }),
      "5.0%",
    );
    assert.equal(ev("format(n)", { n: 1234567.891 }), "1,234,567.891");
    assert.equal(
      ev("'balance ' + format(b, {compact: true})", { b: 43219 }),
      "balance 43K",
    );
  });

  void test("says what is wrong, as an expression error", () => {
    assert.throws(
      () => ev("format(r, {style: 'percentage'})", { r: 0.05 }),
      (e: unknown) =>
        e instanceof ExprError &&
        /^format\(\): style is "number", "currency" or "percent", not "percentage"$/.test(
          e.message,
        ),
    );
    assert.throws(
      () => ev("format(r, 'percent')", { r: 0.05 }),
      /format\(\): the options are an object/,
    );
    assert.throws(
      () => ev("format('5', {})"),
      /format\(x, options\) writes one number.*its x is "5"/,
    );
  });
});

void suite("a Slider's format and direction (vizmode#195)", () => {
  /** A Slider on a rate from 0 to 0.1, stepped by 0.001. */
  const slider = (props: Record<string, unknown>, value = 0.05) =>
    run([{ id: "s", use: "Slider", props: { param: "r", ...props } }], {
      r: { value, min: 0, max: 0.1, step: 0.001, label: "rate" },
    });

  void test("writes its value in a style, with the digits its step shows", () => {
    const f = slider({ format: { style: "percent" } });
    assert.deepEqual(issues(f, "error"), []);
    assert.equal(words(f, "s/value"), "5.0%");
    assert.equal(
      words(slider({ format: { style: "percent", digits: 0 } }), "s/value"),
      "5%",
    );
    assert.equal(words(slider({}), "s/value"), "0.050");
    // A screen reader hears it as shown.
    const control = f.nodes.get("s")!.control;
    assert.equal(control?.kind === "slider" && control.valueText, "5.0%");
    assert.equal(
      run(
        [
          {
            id: "m",
            use: "Slider",
            props: { param: "b", format: { style: "currency" } },
          },
        ],
        { b: { value: 43000, min: 0, max: 100000, step: 1000 } },
      )
        .marks.filter((m) => m.key.startsWith("m/value/"))
        .map((m) => m.glyph)
        .join(""),
      "$43,000",
    );
  });

  void test("shows words an expression gives, such as a month's name", () => {
    const months =
      "['Dec', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov']";
    const f = run(
      [
        {
          id: "s",
          use: "Slider",
          props: { param: "t", format: { $: `${months}[round(t * 12) % 12]` } },
        },
      ],
      { t: { value: 0.25, min: 0, max: 1, label: "time of year" } },
    );
    assert.deepEqual(issues(f, "error"), []);
    assert.equal(words(f, "s/value"), "Mar");
    const control = f.nodes.get("s")!.control;
    assert.equal(control?.kind === "slider" && control.valueText, "Mar");
  });

  void test("a format shows the value between poles, where none shows by default", () => {
    const f = run(
      [
        {
          id: "s",
          use: "Slider",
          props: {
            param: "v",
            poles: ["cold", "hot"],
            format: { style: "percent" },
          },
        },
      ],
      { v: { value: 0.25, min: -1, max: 1, step: 0.05 } },
    );
    assert.equal(words(f, "s/value"), "25%");
  });

  void test("refuses a style written as a word, and bad options in the prop's name", () => {
    assert.match(
      issues(slider({ format: "percent" }), "error").join(";"),
      /prop "format": "percent" would show the word "percent" as the value; to write the number as a percentage, give an object, \{"style": "percent"\}/,
    );
    assert.match(
      issues(slider({ format: "compact" }), "error").join(";"),
      /give an object, \{"compact": true\}/,
    );
    assert.match(
      issues(
        slider({ format: { style: "percent", digits: "one" } }),
        "error",
      ).join(";"),
      /node "s": prop "format": digits is how many digits follow the point/,
    );
  });

  void test("warns of a format that shows nothing", () => {
    assert.match(
      issues(
        slider({ format: { style: "percent" }, readout: "none" }),
        "warning",
      ).join(";"),
      /"format" writes the value, and "readout": "none" hides it/,
    );
    assert.match(
      issues(
        slider({ format: { style: "percent" }, readout: { text: "x" } }),
        "warning",
      ).join(";"),
      /"format" goes unused beside "readout": \{"text": …\}/,
    );
  });

  void test("reversed, runs from max at its left to min at its right", () => {
    const stops = [{ value: 0.02, label: "low" }, 0.08];
    const f = slider({ reverse: true, stops, width: 4 }, 0.025);
    assert.deepEqual(issues(f, "error"), []);
    const info = f.nodes.get("s")!;
    // The viewer maps the pointer from start, at min, to end, at max.
    assert.deepEqual(info.anchors.start, [4, 0]);
    assert.deepEqual(info.anchors.end, [0, 0]);
    assert.ok(Math.abs(info.anchors.thumb![0] - 3) < 1e-9);
    // A stop at 0.02 sits a fifth of the way in from the right.
    const tick = markBox(f.marks.find((m) => m.key.startsWith("s/tick1"))!);
    const middle = (tick.x0 + tick.x1) / 2;
    assert.ok(Math.abs(middle - 3.2) < 1e-6, `tick at ${middle}`);
    // The colored stretch runs from min, at the right, to the thumb.
    const range = markBox(f.marks.find((m) => m.key.startsWith("s/range"))!);
    assert.ok(
      Math.abs(range.x1 - 4) < 0.05 && Math.abs(range.x0 - 3) < 0.05,
      `range from ${range.x0} to ${range.x1}`,
    );
    // Unreversed, the same value sits a quarter in from the left.
    assert.ok(
      Math.abs(
        slider({ width: 4 }, 0.025).nodes.get("s")!.anchors.thumb![0] - 1,
      ) < 1e-9,
    );
  });

  void test("reversed between poles, names the low end under its right end", () => {
    const f = run(
      [
        {
          id: "s",
          use: "Slider",
          props: {
            param: "ma",
            poles: ["now", "200 Ma"],
            reverse: true,
            width: 6,
          },
        },
      ],
      { ma: { value: 50, min: 0, max: 200 } },
    );
    const side = (key: string) => {
      const boxes = f.marks
        .filter((m) => m.key.startsWith(`s/${key}/`))
        .map(markBox);
      assert.ok(boxes.length > 0, `no ${key}`);
      return (
        (Math.min(...boxes.map((b) => b.x0)) +
          Math.max(...boxes.map((b) => b.x1))) /
        2
      );
    };
    assert.ok(
      side("low") > side("high"),
      `low at ${side("low")}, high at ${side("high")}`,
    );
  });
});

void suite("a Plot's tick formats (vizmode#195)", () => {
  const plot = (props: Record<string, unknown>) =>
    run([{ id: "p", use: "Plot", props }], {});
  const ticks = (f: Frame, axis: "x" | "y") => {
    const out = new Map<string, string>();
    for (const m of f.marks) {
      const key = m.key.split("/")[3];
      if (
        m.key.startsWith("p/axes/ticks/") &&
        key !== undefined &&
        key.startsWith(axis) &&
        key.endsWith("n")
      ) {
        out.set(key, (out.get(key) ?? "") + m.glyph);
      }
    }
    return [...out.values()];
  };

  void test("writes the step's ticks in a style", () => {
    const f = plot({
      x: [0, 0.1],
      y: [0, 60000],
      xStep: 0.025,
      yStep: 20000,
      xFormat: { style: "percent" },
      yFormat: { style: "currency", compact: true },
    });
    assert.deepEqual(issues(f, "error"), []);
    assert.deepEqual(ticks(f, "y"), ["$20K", "$40K", "$60K"]);
    // A step of 2.5 points shows a digit after the point.
    assert.deepEqual(ticks(f, "x"), ["2.5%", "5.0%", "7.5%", "10.0%"]);
    // Without a format, the plain numbers.
    assert.deepEqual(
      ticks(plot({ x: [0, 4], y: [0, 3000], yStep: 1000 }), "y"),
      ["1000", "2000", "3000"],
    );
    assert.deepEqual(
      ticks(plot({ x: [0, 4], y: [0, 3000], yStep: 1000, yFormat: {} }), "y"),
      ["1,000", "2,000", "3,000"],
    );
  });

  void test("writes chosen and log ticks too, but a chosen tick's own label wins", () => {
    const f = plot({
      x: [1, 1e6],
      xLog: true,
      xFormat: { style: "currency", compact: true },
      y: [0, 1],
      yTicks: [0.5, { value: 1, label: "all" }],
      yFormat: { style: "percent" },
    });
    assert.deepEqual(issues(f, "error"), []);
    assert.deepEqual(ticks(f, "x"), [
      "$1",
      "$10",
      "$100",
      "$1K",
      "$10K",
      "$100K",
      "$1M",
    ]);
    assert.deepEqual(ticks(f, "y"), ["50%", "all"]);
  });

  void test("refuses bad options in the prop's name", () => {
    assert.match(
      issues(plot({ yFormat: { style: "dollars" } }), "error").join(";"),
      /node "p": prop "yFormat": style is "number", "currency" or "percent", not "dollars"/,
    );
  });
});
