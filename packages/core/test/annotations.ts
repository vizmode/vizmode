/**
 * The annotations every tool carries, as the Connectors Directory
 * reviews them (notebooks/hosting.md, 2026-12-10): `annotations.title`
 * equal to the tool's title, `readOnlyHint` always, and `destructiveHint`
 * on every tool that is not read-only. Each host's test lists its tools
 * through a real client and checks the list it got here, so a tool
 * added without them, or a wrapper that drops them, fails.
 */

/** A tool as tools/list gives it. */
export interface ListedTool {
  readonly name: string;
  readonly title?: string | undefined;
  readonly annotations?: Readonly<Record<string, unknown>> | undefined;
}

/** The hints a tool declares, beside its title. */
type Hints = {
  readonly readOnlyHint: boolean;
  readonly destructiveHint?: boolean;
  readonly idempotentHint?: boolean;
  readonly openWorldHint: boolean;
};

const READS: Hints = { readOnlyHint: true, openWorldHint: false };
const WRITES: Hints = {
  readOnlyHint: false,
  destructiveHint: false,
  openWorldHint: false,
};

/**
 * Every tool's hints, as decided. A tool is destructive when it can lose
 * what the user cannot get back with the same tools; an edit the same
 * tools undo is not, since a destructive hint makes a client ask before
 * each call, and a beat must not need that.
 */
export const TOOL_HINTS: Readonly<Record<string, Hints>> = {
  // Read-only, since what it writes, drafts included, is the user's
  // explanation, and nothing it changes is lost: a beat it replaces or
  // removes is kept with the change, audio and all, and {"undo": true}
  // brings it back; open-world, since it fetches the pictures a beat
  // gives by https address.
  scene_beat: { ...READS, openWorldHint: true },
  scene_get: READS,
  scene_frame: READS,
  scene_film: READS,
  scene_library: READS,
  scene_guide: READS,
  // It stores where the reply's beats begin.
  scene_show: READS,
  scene_series: READS,
  scene_series_change: WRITES,
  scene_open: { ...READS, idempotentHint: true },
  scene_new: READS,
  scene_picture: READS,
  scene_feedback: WRITES,
  scene_export: { ...READS, idempotentHint: true },
  // Hosted alone: it changes who, beyond the user, can see their work,
  // which sharing again undoes, on the same link.
  scene_share: { ...WRITES, idempotentHint: true, openWorldHint: true },
  // The view's own tools, which the model is never shown.
  scene_view_state: READS,
  scene_view_asset: READS,
  scene_view_chunk: READS,
  scene_view_event: READS,
  scene_view_report: READS,
  // The owner's own request to narrate their story, from their view:
  // it spends their voice minutes and asks the voice, once however
  // often it is asked.
  scene_view_narrate: {
    ...WRITES,
    idempotentHint: true,
    openWorldHint: true,
  },
  scene_view_sharing: READS,
  scene_view_embed: READS,
  scene_view_site_link: READS,
  // Stopping breaks every link and embed of the story at once, and
  // sharing again brings back the same link, so nothing is lost.
  scene_view_set_sharing: { ...WRITES, idempotentHint: true },
};

/** What is wrong with the annotations of the tools listed: none, or each problem. */
export function annotationProblems(tools: readonly ListedTool[]): string[] {
  return tools.flatMap((tool): string[] => {
    const a = tool.annotations;
    const problems: string[] = [];
    if (typeof tool.title !== "string" || tool.title === "") {
      problems.push("has no title");
    }
    if (a === undefined) {
      return [`${tool.name}: has no annotations`, ...problems];
    }
    if (a["title"] !== tool.title) {
      problems.push(
        `annotations.title is ${JSON.stringify(a["title"])}, not its title ${JSON.stringify(tool.title)}`,
      );
    }
    if (typeof a["readOnlyHint"] !== "boolean") {
      problems.push("has no readOnlyHint");
    } else if (
      !a["readOnlyHint"] &&
      typeof a["destructiveHint"] !== "boolean"
    ) {
      problems.push("writes, and has no destructiveHint");
    }
    const hints = TOOL_HINTS[tool.name];
    const { title: _, ...declared } = a;
    if (hints === undefined) {
      problems.push("has no hints decided in TOOL_HINTS");
    } else if (
      JSON.stringify(sorted(declared)) !== JSON.stringify(sorted(hints))
    ) {
      problems.push(
        `declares ${JSON.stringify(sorted(declared))}, not ${JSON.stringify(sorted(hints))}`,
      );
    }
    return problems.map((p) => `${tool.name}: ${p}`);
  });
}

/** An object's entries in key order, to compare. */
function sorted(o: Readonly<Record<string, unknown>>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(o).sort(([a], [b]) => a.localeCompare(b)),
  );
}
