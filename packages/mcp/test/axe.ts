/**
 * axe-core in a page or a frame, at WCAG 2.2 AA and its best practices:
 * the violations alone, each with where it is.
 *
 * Two things are set for what VizMode's pages are:
 *
 * - A story's player plays in a sandboxed frame of its own, audited from
 *   inside (`frame.evaluate`), so a page's run leaves its frames.
 * - A menu, a listbox or a tooltip lives at the end of the page, where
 *   Radix puts what floats over it, outside the page's landmarks. A menu
 *   takes the focus as it opens and a tooltip names the control it
 *   floats by, so neither is content to find by landmark: axe's region
 *   rule counts them as regions of their own. (It counts a dialog as one
 *   already.)
 */

import axe from "axe-core";
import type { Frame, Page } from "playwright-core";

export interface Violation {
  readonly id: string;
  readonly impact: string;
  readonly help: string;
  readonly nodes: readonly unknown[];
}

const RUN = `(() => {
  axe.configure({
    checks: [{
      id: "region",
      // axe's own, and what floats over a page besides a dialog.
      options: { regionMatcher: "dialog, [role=dialog], [role=alertdialog], svg, [role=menu], [role=listbox], [role=tooltip]" },
    }],
  });
  return axe.run(document, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"] },
    resultTypes: ["violations"],
    iframes: false,
  }).then((r) => r.violations.map((v) => ({
    id: v.id, impact: v.impact, help: v.help,
    nodes: v.nodes.map((n) => n.target),
  })));
})()`;

/** What axe finds wrong in a page or a frame, as it shows now. */
export async function audit(where: Page | Frame): Promise<Violation[]> {
  await where.evaluate(axe.source);
  return where.evaluate<Violation[]>(RUN);
}
