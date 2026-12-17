/**
 * Parts the view hides (#240). An animal's drawing leaves out a part
 * the camera cannot see: a snake's mouth runs along the side of its
 * head, so from above nothing of it is drawn. A part not drawn has no
 * anchor, as a part drawn only at other moments has none, and a name
 * reaching for it is refused with the views that draw it.
 *
 * Which parts a view draws is the plan's drawing's own decision: each
 * plan tests a part as its drawing does, with the same function, and
 * asks the same of the build in every other view.
 */

/** How a view is said: "from above". */
function viewSaid(view: string): string {
  switch (view) {
    case "side":
      return "from the side";
    case "above":
      return "from above";
    case "below":
      return "from below";
    case "front":
      return "from the front";
    case "aperture":
      return "facing its aperture";
    case "close":
      return "up close";
    default:
      return `in view "${view}"`;
  }
}

/**
 * Why each part among `parts` the build does not draw in its view `now`
 * is not drawn, with the views that draw it as it is posed, beside the
 * reasons `moment` gives for parts drawn only at other moments, which
 * win. `drawn(view)` says which of the parts the plan's drawing draws
 * in that view, the build otherwise the same; a part no view draws in
 * this pose is said so.
 *
 * Which parts are missing is asked of the view drawn now. The other
 * views are asked only when a reason is read, which is when a name
 * reaches for a missing part and is refused: the evaluator asks a
 * node's absent parts whenever a name reaches into it, and most names
 * reach for a part that is drawn.
 */
export function unseenIn<V extends string>(
  parts: readonly string[],
  now: V,
  views: readonly V[],
  drawn: (view: V) => ReadonlySet<string>,
  moment: Readonly<Record<string, string>> = {},
): Record<string, string> {
  const out: Record<string, string> = { ...moment };
  const here = drawn(now);
  const missing = parts.filter((p) => !here.has(p) && !Object.hasOwn(out, p));
  if (missing.length === 0) {
    return out;
  }
  let others: (readonly [V, ReadonlySet<string>])[] | undefined;
  const why = (part: string): string => {
    others ??= views.filter((v) => v !== now).map((v) => [v, drawn(v)]);
    const where = others.filter(([, d]) => d.has(part)).map(([v]) => v);
    return where.length === 0
      ? `as it is posed here, nothing of it is drawn ${[now, ...others.map(([v]) => v)].map(viewSaid).join(" or ")}`
      : `seen ${viewSaid(now)}, as it is posed here, nothing of it is drawn; it shows ${where.map(viewSaid).join(" and ")}: give "view": "${where[0]}"`;
  };
  for (const part of missing) {
    Object.defineProperty(out, part, {
      get: () => why(part),
      enumerable: true,
      configurable: true,
    });
  }
  return out;
}

/** Every key a drawing holds, at any depth. */
export function drawnKeys(tree: unknown, out = new Set<string>()): Set<string> {
  for (const e of Array.isArray(tree) ? tree : [tree]) {
    if (e === null || typeof e !== "object") {
      continue;
    }
    const { key, children } = e as { key?: unknown; children?: unknown };
    if (typeof key === "string") {
      out.add(key);
    }
    if (children !== undefined) {
      drawnKeys(children, out);
    }
  }
  return out;
}
