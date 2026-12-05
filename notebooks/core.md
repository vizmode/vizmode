# Core and the local host

`packages/core` contains the session, the beat transaction, library versions, the snapshot and narration. It depends only on the host interfaces in `host.ts`. `packages/host-local` implements those interfaces for Node and adds the `vizmode` CLI.

## 2026-12-05 — building it (session `03a8833d`)

### The transaction

`Session.submit`:
1. checks the beat's JSON shape;
2. compiles the changed components;
3. loads the whole candidate library;
4. folds the beat;
5. evaluates the state after every step;
6. commits, or returns every error.

Submissions are serialized. An error is attributed to the first step whose state shows it, for example `after step 1 (remove "a"): node "b": prop "at": reads @a, but there is no node "a"`. A test pins this behaviour: it uses a beat whose end state is clean but whose middle state is broken.

The shape check is hand-written rather than a zod union, because union failures are unreadable. It catches the predictable slips with a hint:
- `patch` and `timeline` keys, from the brief's old format;
- `duration` or `seconds`, since beats have no seconds;
- `props` written beside a node instead of inside it;
- two kinds of change in one step.

### Component isolation

`VmLoader` runs compiled modules in their own `node:vm` context:
- `Math.random` throws a message that points to `ctx.random(seed)`;
- `Date` and timers are removed;
- `require` resolves only `"vizmode"`;
- module bodies run under a 1 s limit.

esbuild drops unused imports, so a forbidden import that is never used never reaches `require`. That is harmless, and a test I wrote first assumed otherwise. The 1 s limit covers only loading a module, not later calls to `render`. A component that loops forever inside `render` would hang the server. **Known gap.** The fix is to run evaluation inside the context (or a worker thread) with a time limit per call. That is the same shape the Cloudflare host needs, with the scene bundle and the library in a Dynamic Worker.

### Narration

Lines are spoken in parallel after commit, with these neighbours as context:
- the previous line of the same beat, or for a beat's first line, the last line of the beat before;
- the next line of the same beat.

Audio and alignment are cached as assets, keyed by a digest of the voice and model, the line and its context. Viewers get a `line` message as each lands. Measured with the CLI against the live API on a two-line beat (3.2 s and 3.0 s of audio): commit plus both lines took 1.0 s wall-clock. A failed line becomes an error event, and the viewer falls back to captions.

### Suggestions

A one-letter id suggested another one-letter id ("did you mean "b"?" for `a`). Names under three characters now get a suggestion only when they differ in case.

### Gaps

- **A broken placement hides prop errors.** When a node's placement points at a missing node, the node is skipped before its props are checked, so a bad prop on it surfaces only on the next attempt.
- **No MCP server yet.** That is step 6. The CLI drives sessions offline.
- **No limit on `render` time** (see above). Fixed the same day; see below.

### The probe's author (change of plan)

Step 4 is now authored by a fresh agent that sees only the primer, the errors and the frames. I designed the substrate, so I know things a production Claude won't, and my own error rate would flatter the design. The primer has to exist first, so the probe also tests the primer.

### Runaway loops (2026-12-05, after the user asked why Claude isn't simply told)

The user asked why a component that loops forever isn't simply reported to Claude. It should be, and nothing prevented it but mechanics: a `render` that never returns blocks the thread that would report the error.

**The fix.**
- **Instrumented loops.** Core instruments compiled component code with acorn: a call to the loop budget at the top of every `while`, `do`, `for`, `for…in` and `for…of` body.
- **A budget per render.** Each top-level render, anchors or bounds call gets 5,000,000 iterations. Nested components share their parent's budget.
- **A readable rejection.** Overrunning throws, and the failure becomes an ordinary issue: `node "f": Forever threw while rendering: ran more than 5,000,000 loop iterations in one render…`.

**Counted, not timed.** Iterations are counted rather than timed, so every host gives the same verdict, including Cloudflare Workers, where the clock does not advance during pure computation.

**The browser.** The viewer runs the same instrumented code, so a slider pushed into a runaway range freezes that node at its last good frame instead of hanging the tab.

**A first bug.** esbuild's CommonJS helpers contain a `for…in` at module top level, which is instrumented too. With a budget left exhausted by an earlier failure, loading the next module failed. Loaders now refill the budget before running module code.

**Tests.** A component with `while (true)` is rejected in well under 5 s, and a 200,000-iteration loop passes.
