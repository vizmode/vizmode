/**
 * Right-to-left text, for the shaper: which way each character of a
 * paragraph runs, and the order its runs are seen in on a line. A
 * compact form of Unicode's bidirectional algorithm (UAX #9) for text
 * as authors write it, with no explicit embeddings or isolates:
 *
 * - the paragraph runs the way its first strong letter does (P2, P3);
 * - a mark takes the direction of the letter it sits on (W1);
 * - digits after a left-to-right letter are left-to-right (W7), and
 *   otherwise run left to right inside right-to-left text, as numbers
 *   do in Hebrew and Arabic (I1, I2);
 * - spaces and punctuation between two runs of one direction take it,
 *   and otherwise the paragraph's (N1, N2);
 * - each line's runs are reversed from the highest level down (L2),
 *   and brackets in right-to-left runs are mirrored (L4).
 *
 * Also where a line of Chinese or Japanese, which has no spaces, may
 * break.
 */

/** A character's direction, as the algorithm reads it. */
type BidiClass = "L" | "R" | "EN" | "NSM" | "ON";

/** Letters of the scripts written right to left. */
const RTL =
  /[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}\p{Script=Samaritan}\p{Script=Mandaic}\p{Script=Phoenician}\p{Script=Imperial_Aramaic}\p{Script=Kharoshthi}\p{Script=Old_South_Arabian}\p{Script=Old_North_Arabian}\p{Script=Avestan}\p{Script=Lydian}\p{Script=Nabataean}\p{Script=Palmyrene}\p{Script=Hatran}\p{Script=Old_Hungarian}\p{Script=Hanifi_Rohingya}\p{Script=Sogdian}\p{Script=Old_Sogdian}\p{Script=Mende_Kikakui}\p{Script=Adlam}\p{Script=Yezidi}\p{Script=Manichaean}\p{Script=Psalter_Pahlavi}\p{Script=Inscriptional_Pahlavi}\p{Script=Inscriptional_Parthian}\p{Script=Old_Turkic}\p{Script=Meroitic_Cursive}\p{Script=Meroitic_Hieroglyphs}\p{Script=Cypriot}\p{Script=Elymaic}\p{Script=Chorasmian}\p{Script=Old_Uyghur}]/u;

const LETTER = /[\p{L}\p{Nl}\p{Mc}]/u;
const DIGIT = /\p{Nd}/u;
const MARK = /\p{M}/u;

function classOf(ch: string): BidiClass {
  if (DIGIT.test(ch)) {
    return "EN";
  }
  if (MARK.test(ch) && !/\p{Mc}/u.test(ch)) {
    return "NSM";
  }
  if (RTL.test(ch) && !/[\p{P}\p{S}\p{Z}]/u.test(ch)) {
    return "R";
  }
  return LETTER.test(ch) ? "L" : "ON";
}

/** Whether any character of `text` runs right to left. */
export function hasRtl(text: string): boolean {
  return RTL.test(text);
}

/**
 * The embedding level of each character of a paragraph, by index into
 * `chars`: even runs left to right, odd right to left. Left-to-right
 * text is all level 0, at no cost beyond one test.
 */
export function bidiLevels(chars: readonly string[]): number[] {
  if (!hasRtl(chars.join(""))) {
    return chars.map(() => 0);
  }
  const classes = chars.map(classOf);
  const first = classes.find((c) => c === "L" || c === "R");
  const base = first === "R" ? 1 : 0;
  const sos: "L" | "R" = base === 1 ? "R" : "L";
  // W1: a mark takes the class of what it sits on.
  for (let i = 0; i < classes.length; i++) {
    if (classes[i] === "NSM") {
      const prev = i === 0 ? sos : classes[i - 1]!;
      classes[i] = prev === "EN" ? "EN" : prev === "ON" ? "ON" : prev;
    }
  }
  // W7: digits after a left-to-right letter are left to right.
  let strong: BidiClass = sos;
  for (let i = 0; i < classes.length; i++) {
    const c = classes[i]!;
    if (c === "L" || c === "R") {
      strong = c;
    } else if (c === "EN" && strong === "L") {
      classes[i] = "L";
    }
  }
  // N1, N2: a run of neutrals takes the direction around it, a number
  // counting as right to left, or else the paragraph's.
  const dir = (c: BidiClass): "L" | "R" | null =>
    c === "L" ? "L" : c === "R" || c === "EN" ? "R" : null;
  for (let i = 0; i < classes.length;) {
    if (classes[i] !== "ON") {
      i++;
      continue;
    }
    let j = i;
    while (j < classes.length && classes[j] === "ON") {
      j++;
    }
    const before = i === 0 ? sos : dir(classes[i - 1]!);
    const after = j === classes.length ? sos : dir(classes[j]!);
    const resolved = before === after && before !== null ? before : sos;
    for (let k = i; k < j; k++) {
      classes[k] = resolved;
    }
    i = j;
  }
  // I1, I2.
  return classes.map((c) =>
    base === 0
      ? c === "R"
        ? 1
        : c === "EN"
          ? 2
          : 0
      : c === "L" || c === "EN"
        ? 2
        : 1,
  );
}

/**
 * The order a line's runs are seen in, left to right, as indexes into
 * `levels` (one per run, in reading order): L2, each sequence at or
 * above a level reversed, from the highest level down to the lowest
 * odd one.
 */
export function visualOrder(levels: readonly number[]): number[] {
  const order = levels.map((_, i) => i);
  const max = Math.max(0, ...levels);
  const lowestOdd = levels.reduce(
    (m, l) => (l % 2 === 1 ? Math.min(m, l) : m),
    Number.POSITIVE_INFINITY,
  );
  for (let level = max; level >= lowestOdd && level > 0; level--) {
    for (let i = 0; i < order.length;) {
      if (levels[order[i]!]! < level) {
        i++;
        continue;
      }
      let j = i;
      while (j < order.length && levels[order[j]!]! >= level) {
        j++;
      }
      order.splice(i, j - i, ...order.slice(i, j).reverse());
      i = j;
    }
  }
  return order;
}

/** Brackets and signs drawn mirrored in a right-to-left run (L4). */
const MIRRORS: Readonly<Record<string, string>> = Object.fromEntries(
  [
    "()",
    "[]",
    "{}",
    "<>",
    "«»",
    "‹›",
    "⁅⁆",
    "⁽⁾",
    "₍₎",
    "≤≥",
    "⟨⟩",
    "⟦⟧",
  ].flatMap(([a, b]) => [
    [a!, b!],
    [b!, a!],
  ]),
);

/** `ch` as a right-to-left run draws it. */
export function mirrored(ch: string): string {
  return MIRRORS[ch] ?? ch;
}

/** Ideographs and kana, between which a line may break. */
const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;

/** What a line may not begin with: closing marks and small kana. */
const NO_START =
  /[、。，．・：；！？）」』】〕〉》〗〙〛ー々ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶ!),.:;?\]}]/u;

/** What a line may not end with: opening marks. */
const NO_END = /[（「『【〔〈《〖〘〚([{]/u;

/** Whether `text` has ideographs or kana, which a line may break between. */
export function hasCjk(text: string): boolean {
  return CJK.test(text);
}

/**
 * Whether a line of text with no spaces may break between `before` and
 * `after`: between ideographs and kana, but never before a closing
 * mark or small kana, nor after an opening one.
 */
export function breaksBetween(before: string, after: string): boolean {
  return (
    (CJK.test(before) || CJK.test(after)) &&
    !NO_START.test(after) &&
    !NO_END.test(before) &&
    !/(?:\p{M}|\u200c|\u200d)/u.test(after)
  );
}
