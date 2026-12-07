/**
 * The gallery's ops (publication-ops.ts) as the tests that drive them
 * directly use them: each submission's snapshot kept the moment it is
 * submitted, as its story keeps it a moment later in the Worker
 * (freeze-ops.ts), so a test can decide on it at once. The moment
 * between, and what review may do in it, publication.test.ts and
 * sharing.test.ts test.
 */

interface Def {
  readonly storyId: string;
  readonly studioId: string;
  readonly revision: string;
}

interface Ops {
  submit(access: unknown, def: Def): { readonly standing: unknown };
  prepared(access: unknown, owner: Def, revision: string): unknown;
  standings(access: unknown, storyIds: readonly string[]): unknown[];
}

/** The ops, but `submit` prepares what it submits, and answers its standing then. */
export function preparedAtOnce<O extends object>(ops: O): O {
  const o = ops as unknown as Ops;
  return {
    ...ops,
    submit: (access: unknown, def: Def) => {
      const submitted = o.submit(access, def);
      o.prepared(access, def, def.revision);
      return {
        ...submitted,
        standing: o.standings(access, [def.storyId])[0] ?? submitted.standing,
      };
    },
  };
}
