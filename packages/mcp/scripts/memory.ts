/**
 * What a Durable Object that keeps sessions costs, now that it loads no
 * evaluator: the heap of the isolate the service's Worker and Durable
 * Objects run in (workerd runs them in one locally), when it has just
 * loaded, once a story's session is open, and after a beat, a frame and
 * a film; beside it, the story's engine isolate. And what the seam
 * saved: an isolate that imports the whole of core, as a Durable Object
 * holding a Session had to before, against one that imports
 * `@vizmode/core/hosted`, each read from the harness.
 *
 * Every heap is read after a full collection (inspect.ts). Run the
 * service fresh (`pnpm dev`, so it has served nothing yet) and the
 * harness (`pnpm harness`), then
 *   node scripts/memory.ts [--service http://localhost:8787] [--harness http://localhost:8799]
 */

import { parseArgs } from "node:util";
import { Browser } from "../../auth/test/browser.ts";
import { connectSignedIn } from "../test/oauth-client.ts";
import { Harness } from "./client.ts";
import type { Heap } from "./inspect.ts";
import { findInspector, heapOf, mb, targets } from "./inspect.ts";

const { values } = parseArgs({
  options: {
    service: { type: "string", default: "http://localhost:8787" },
    harness: { type: "string", default: "http://localhost:8799" },
  },
});

function line(what: string, h: Heap): void {
  console.log(
    `  ${what.padEnd(34)} ${mb(h.before.used).padStart(6)} MB heap as found, ${mb(h.after.used).padStart(6)} MB after GC, ${mb(h.after.backing).padStart(6)} MB buffers`,
  );
}

/** An isolate of a workerd process, by the start or end of its id. */
async function heap(
  base: string,
  match: (id: string) => boolean,
): Promise<Heap> {
  for (let tries = 0; tries < 10; tries++) {
    const found = (await targets(base)).find((t) => match(t.id));
    if (found !== undefined) {
      return heapOf(found);
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error("no such isolate in the inspector");
}

const run = Date.now().toString(36);

console.log("The seam: an isolate importing core, loaded and idle");
const harnessBase = await findInspector("vizmode-harness");
if (harnessBase === undefined) {
  throw new Error("no harness inspector found; is `pnpm harness` running?");
}
const harness = new Harness(values.harness);
await harness.probe(`${run}-core`);
await harness.probeHosted(`${run}-hosted`);
line(
  "all of @vizmode/core",
  await heap(harnessBase, (id) => id.endsWith(`-${run}-core`)),
);
line(
  "@vizmode/core/hosted",
  await heap(harnessBase, (id) => id.endsWith(`-${run}-hosted`)),
);

console.log("\nThe service's isolate (Worker and Durable Objects)");
const base = await findInspector("vizmode-mcp");
if (base === undefined) {
  throw new Error("no service inspector found; is `pnpm dev` running?");
}
const service = (id: string) => id === "core:user:vizmode-mcp";
line("loaded, nothing served", await heap(base, service));

// Signed in through vizmode-auth's stand-in, as drive.ts is.
const { client } = await connectSignedIn(new URL("/mcp", values.service), {
  browser: new Browser((input, init) => fetch(input, init)),
  email: "ada@example.com",
});
const call = async (name: string, args: Record<string, unknown> = {}) => {
  const r = (await client.callTool({ name, arguments: args })) as {
    isError?: boolean;
    content: { type: string; text?: string }[];
  };
  if (r.isError === true) {
    throw new Error(`${name}: ${r.content[0]?.text ?? ""}`);
  }
};
await call("scene_get");
line("a story's session open", await heap(base, service));
await call("scene_beat", {
  script: [
    { say: "A dot, and the equation of a circle beside it." },
    { add: { id: "d", use: "Dot", props: { at: [-2, 0] } } },
    {
      add: {
        id: "eq",
        use: "Math",
        props: { tex: "x^2 + y^2 = r^2" },
        place: { beside: "d", side: "right", gap: 0.5 },
      },
      at: "equation",
    },
  ],
});
line("after a beat (with math)", await heap(base, service));
await call("scene_frame");
await call("scene_film", { frames: 8 });
line("after a frame and a film of 8", await heap(base, service));
await client.close();

console.log("\nThe story's engine isolate");
const engines = (await targets(base)).filter((t) =>
  t.id.startsWith("LOADER:engine-"),
);
for (const t of engines) {
  line(t.id.slice("LOADER:".length, "LOADER:".length + 20), await heapOf(t));
}
