/**
 * Near misses: the name an author probably meant, and the edit
 * distance that says how near two strings are.
 */

/**
 * ` (did you mean "x"?)` when a near match exists. The name itself is
 * never suggested: a caller that lists it among the candidates found it
 * there but could not use it, and saying it back helps no one.
 */
export function suggest(name: string, candidates: readonly string[]): string {
  let best: string | undefined;
  let bestDistance = Infinity;
  for (const c of candidates) {
    if (c === name) {
      continue;
    }
    const d = editDistance(name.toLowerCase(), c.toLowerCase());
    if (d < bestDistance) {
      bestDistance = d;
      best = c;
    }
  }
  // Short names are all a letter or two apart, so suggest only a case slip.
  const allowed =
    name.length < 3 ? 0 : Math.max(1, Math.floor(name.length / 3));
  return best !== undefined && bestDistance <= allowed
    ? ` (did you mean "${best}"?)`
    : "";
}

/**
 * Prop names that mean one thing, as different components, or other
 * tools, name it: what a Box calls its "label" a Group calls its
 * "title" and a Text its "text". Each group lists its names in the
 * order a suggestion prefers them.
 */
const SAME_THING: readonly (readonly string[])[] = [
  ["label", "title", "text", "heading", "headline", "name", "content"],
  ["caption", "subtitle", "sublabel", "subtext", "description"],
  ["tex", "latex", "formula", "equation", "expression"],
  ["source", "src", "code", "program", "snippet"],
  ["lang", "language"],
  ["size", "fontSize", "textSize"],
  ["gap", "spacing", "space"],
  ["pad", "padding"],
  ["color", "stroke", "strokeColor", "borderColor", "lineColor"],
  ["fill", "background", "bg", "fillColor", "backgroundColor"],
  ["width", "w"],
  ["height", "h"],
  ["r", "radius", "cornerRadius", "rounded"],
  ["items", "children", "nodes", "members", "contents", "ids"],
  ["to", "target", "dest", "destination"],
  ["align", "alignment", "justify", "textAlign"],
  ["direction", "orientation", "orient"],
  ["points", "path", "vertices", "coords"],
  ["columns", "cols", "headers", "header"],
  ["rows", "data"],
  ["emphasis", "highlight", "highlights"],
];

/**
 * ` (did you mean "x"?)` for a prop a component does not have: a near
 * miss of one it has, or else the name it gives what another component,
 * or another tool, calls `name`.
 */
export function suggestProp(name: string, known: readonly string[]): string {
  const near = suggest(name, known);
  if (near !== "") {
    return near;
  }
  const lower = name.toLowerCase();
  for (const group of SAME_THING) {
    if (!group.some((g) => g.toLowerCase() === lower)) {
      continue;
    }
    const same = group.find((g) => g !== name && known.includes(g));
    if (same !== undefined) {
      return ` (did you mean "${same}"?)`;
    }
  }
  return "";
}

/** Edit distance counting a swap of two neighbors as one edit, as typos go. */
export function editDistance(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) =>
    Array.from({ length: b.length + 1 }, (_, j) =>
      i === 0 ? j : j === 0 ? i : 0,
    ),
  );
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(
        d[i - 1]![j]! + 1,
        d[i]![j - 1]! + 1,
        d[i - 1]![j - 1]! + cost,
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        v = Math.min(v, d[i - 2]![j - 2]! + 1);
      }
      d[i]![j] = v;
    }
  }
  return d[a.length]![b.length]!;
}
