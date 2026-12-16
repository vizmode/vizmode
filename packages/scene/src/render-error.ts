/**
 * A failure inside one node's render. Here rather than in flatten.ts so
 * that what throws it while it describes a component, a species or an
 * asset, loads without the evaluator behind flatten.
 */

/** A failure inside one node's render, with the prop it concerns if any. */
export class RenderError extends Error {
  readonly prop: string | undefined;

  constructor(message: string, prop?: string) {
    super(message);
    this.name = "RenderError";
    this.prop = prop;
  }
}
