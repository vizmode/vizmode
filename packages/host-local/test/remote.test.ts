/**
 * A session whose engine is elsewhere (core's remote.ts) answers as one
 * whose engine runs here: it folds with libraries made from manifests,
 * has hook calls answered and folds again, and sends its validation,
 * warnings, readouts and pictures to the engine as jobs. Here the
 * "elsewhere" is this process, every job and answer passed through a
 * structured clone as an RPC would pass it, so the test needs no
 * workerd; the hosted Worker runs the same jobs in a Dynamic Worker.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type {
  DraftResult,
  EngineTransport,
  Host,
  Rasterizer,
} from "@vizmode/core";
import { RemoteEngine, Session, runCall, withStandard } from "@vizmode/core";
import type { Library } from "@vizmode/scene";
import { loadShaper } from "../src/fonts.ts";
import { localHost } from "../src/host.ts";
import { VmLoader } from "../src/loader.ts";
import { tempDir } from "./temp.ts";

const shaper = await loadShaper();
const root = await tempDir("vizmode-remote-");
let counter = 0;

/** Keeps the SVG a session would rasterize, to compare drawings exactly. */
class SvgCapture implements Rasterizer {
  last = "";
  png(svg: string): Promise<Uint8Array> {
    this.last = svg;
    return Promise.resolve(new TextEncoder().encode(svg));
  }
}

/** An engine "elsewhere" in this process, counting what it is asked. */
function transport(): EngineTransport & { readonly asked: string[] } {
  const loader = new VmLoader();
  const asked: string[] = [];
  return {
    asked,
    async call(method, versions, job) {
      asked.push(method);
      const loaded = new Map<number, Library>();
      const library = (v: number): Library => {
        let lib = loaded.get(v);
        if (lib === undefined) {
          const own = versions[v];
          if (v !== 0 && own === undefined) {
            throw new Error(`not loaded with version ${v}`);
          }
          lib = withStandard(
            own === undefined
              ? new Map()
              : loader.load(new Map(Object.entries(own))),
          );
          loaded.set(v, lib);
        }
        return lib;
      };
      const answer = await runCall(method, structuredClone(job), library, () =>
        Promise.resolve(shaper),
      );
      return structuredClone(answer);
    },
  };
}

interface Pair {
  readonly here: Session;
  readonly there: Session;
  readonly svgHere: SvgCapture;
  readonly svgThere: SvgCapture;
  readonly asked: string[];
}

async function pair(): Promise<Pair> {
  const id = `r${++counter}`;
  const svgHere = new SvgCapture();
  const svgThere = new SvgCapture();
  const t = transport();
  const base = { shaper, tts: null, root } as const;
  const here = await Session.open(`${id}a`, {
    ...localHost({ session: `${id}a`, ...base }),
    rasterizer: svgHere,
  });
  const remote: Host = {
    ...localHost({ session: `${id}b`, ...base }),
    rasterizer: svgThere,
    engine: new RemoteEngine(t, { build: "test" }),
  };
  const there = await Session.open(`${id}b`, remote);
  return { here, there, svgHere, svgThere, asked: t.asked };
}

/** Takes the session's own name out, which the two differ by. */
function same(text: string, p: Pair): string {
  return text
    .replaceAll(p.here.record.id, "S")
    .replaceAll(p.there.record.id, "S");
}

/** A draft's result without its id, which is random, so two differ by it. */
function sameDraft(r: DraftResult): DraftResult {
  return r.draft === undefined
    ? r
    : { ...r, draft: { ...r.draft, id: "d······" } };
}

/**
 * Submits to both and requires the same verdict, warnings and readout.
 * The time each committed at is set aside: the two commit moments apart.
 */
async function submitBoth(p: Pair, beat: unknown): Promise<boolean> {
  const a = await p.here.submit(beat);
  const b = await p.there.submit(beat);
  const timeless = (r: object) => {
    const { at: _, ...rest } = r as { at?: string };
    return JSON.parse(same(JSON.stringify(rest), p)) as unknown;
  };
  assert.deepEqual(timeless(b), timeless(a));
  return a.ok;
}

const RING = `
import { component, z, circle, text, group } from "vizmode";
const labels = (p) => (Array.isArray(p?.names) ? p.names.map((n) => "n-" + n) : undefined);
export default component({
  props: z.object({ names: z.array(z.string()) }),
  arrivals: labels,
  render: (p) => group(p.names.map((n, i) =>
    group([circle(0.3, { key: "dot" }), text(n, { at: [0, -0.6], size: 0.25, key: "t" })],
      { key: "n-" + n, at: [i * 1.2 - (p.names.length - 1) * 0.6, 0] }))),
});`;

const box = (id: string) => ({
  id,
  use: "Box",
  props: { label: id, width: 1.6, height: 0.7 },
});

const LEVELS = {
  id: "levels",
  use: "Tiers",
  props: {
    tiers: [
      { label: "idealized", name: "ideal", items: ["a"] },
      { label: "ordinary", name: "mid", items: [] },
      { label: "devalued", name: "low", items: ["b"] },
    ],
  },
  place: { at: "center" },
};

void suite("a session whose engine is elsewhere", () => {
  void test("commits, checks, reads out and draws as one whose engine is here", async () => {
    const p = await pair();
    // Tiers (itemGroups, addTo), a session component's own arrivals,
    // and Cycle's itemParts, each word timing one arrival.
    assert.ok(
      await submitBoth(p, {
        library: { Ring: RING },
        story: { title: "Levels" },
        script: [
          { say: "Two levels, then a ring of three names." },
          { add: [box("a"), box("b"), LEVELS] },
          {
            add: {
              id: "ring",
              use: "Ring",
              props: { names: ["x", "y", "z"] },
              place: { beside: "levels", side: "below", gap: 0.4 },
            },
            at: ["ring", "three", "names"],
          },
        ],
      }),
    );
    assert.ok(
      await submitBoth(p, {
        script: [
          { say: "A third box joins the middle, and a cycle forms." },
          { add: box("c"), into: "levels.mid", at: "middle" },
          { add: [box("p"), box("q"), box("r")], at: "cycle" },
          {
            add: {
              id: "loop",
              use: "Cycle",
              props: { items: ["p", "q", "r"] },
              place: { beside: "levels", side: "right", gap: 0.6 },
            },
            at: "forms",
          },
        ],
      }),
    );
    // A level that is not there: the hook's refusal, as an error.
    assert.equal(
      await submitBoth(p, {
        script: [{ say: "Nowhere." }, { add: box("d"), into: "levels.nope" }],
      }),
      false,
    );
    // A component whose module throws as it loads: the load check.
    assert.equal(
      await submitBoth(p, {
        library: { Broken: 'throw new Error("no");' },
        script: [{ say: "Broken." }],
      }),
      false,
    );
    // An edit to b1 that changes a component: b2 is checked again over
    // it with a new version, and its warnings compared before and after.
    assert.ok(
      await submitBoth(p, {
        replace: "b1",
        library: { Ring: RING.replace("0.3", "0.35") },
        script: [
          { say: "Two levels, then a ring of three names." },
          { add: [box("a"), box("b"), LEVELS] },
          {
            add: {
              id: "ring",
              use: "Ring",
              props: { names: ["x", "y", "z"] },
              place: { beside: "levels", side: "below", gap: 0.4 },
            },
            at: ["ring", "three", "names"],
          },
        ],
      }),
    );
    // Once committed, its folds are answered: a readout asks the engine
    // for the readout alone.
    const before = p.asked.length;
    assert.equal(
      same(await p.there.snapshot(), p),
      same(await p.here.snapshot(), p),
    );
    assert.deepEqual(p.asked.slice(before), ["readout"]);
    assert.ok(p.asked.includes("hooks"), "the hooks were asked of the engine");

    const sweep = {
      params: { k: { value: 1, min: 0, max: 2 } },
      script: [
        { say: "Swept." },
        {
          add: {
            id: "dot",
            use: "Dot",
            props: { at: [{ $: "k" }, -3] },
          },
        },
      ],
    };
    const a = await p.here.draft({ ...sweep, draft: true }, { width: 320 });
    const b = await p.there.draft({ ...sweep, draft: true }, { width: 320 });
    assert.ok(a.ok, JSON.stringify(a));
    assert.deepEqual(sameDraft(b), sameDraft(a));
    // scene_frame sweeps each draft, by its id, the same here and there.
    const sweptHere = await p.here.frame({
      beat: a.draft!.id,
      sweep: { k: [0, 2] },
      width: 320,
    });
    const sweptThere = await p.there.frame({
      beat: b.draft!.id,
      sweep: { k: [0, 2] },
      width: 320,
    });
    assert.equal(
      sweptThere.label.replace(b.draft!.id, "d"),
      sweptHere.label.replace(a.draft!.id, "d"),
    );
    assert.equal(p.svgThere.last, p.svgHere.last);

    for (const options of [
      {},
      { beat: "b1", at: "three" },
      { beat: "b2", step: 2 },
    ]) {
      const x = await p.here.frame({ ...options, width: 320 });
      const y = await p.there.frame({ ...options, width: 320 });
      assert.equal(y.label, x.label);
      assert.equal(p.svgThere.last, p.svgHere.last);
    }
    const f = await p.here.film({ beat: "b2", frames: 4, width: 640 });
    const g = await p.there.film({ beat: "b2", frames: 4, width: 640 });
    assert.deepEqual(g.times, f.times);
    assert.equal(p.svgThere.last, p.svgHere.last);
  });

  void test("reopens a session from its record, folding it from manifests", async () => {
    const p = await pair();
    assert.ok(
      await submitBoth(p, {
        library: { Ring: RING },
        script: [
          { say: "A ring." },
          { add: [box("a"), box("b"), LEVELS] },
          {
            add: {
              id: "ring",
              use: "Ring",
              props: { names: ["x", "y"] },
              place: { beside: "levels", side: "below", gap: 0.4 },
            },
          },
        ],
      }),
    );
    const t = transport();
    const reopened = await Session.open(p.there.record.id, {
      ...p.there.host,
      engine: new RemoteEngine(t, { build: "test" }),
    });
    assert.deepEqual(reopened.scene(), p.here.scene());
    assert.deepEqual(t.asked.slice(0, 2), ["manifest", "manifest"]);
    assert.equal(
      same(await reopened.snapshot(), p),
      same(await p.here.snapshot(), p),
    );
  });

  void test("keeps on each turn the standard components it uses and the props they know, for views of other builds", async () => {
    const p = await pair();
    assert.ok(
      await submitBoth(p, {
        library: { Ring: RING },
        script: [
          { say: "A ring beside a dot." },
          // A misspelled prop, which the check warns of, is not listed.
          {
            add: { id: "d", use: "Dot", props: { at: [-2, 0], colour: "red" } },
          },
          { add: { id: "ring", use: "Ring", props: { names: ["x"] } } },
        ],
      }),
    );
    assert.ok(
      await submitBoth(p, {
        script: [
          { say: "It gets a label." },
          { set: "d", props: { label: "d" } },
          { add: box("a") },
        ],
      }),
    );
    // The session's own Ring is the session's, sent whole to every view.
    const first = { Dot: ["at"] };
    const second = { Box: ["height", "label", "width"], Dot: ["at", "label"] };
    for (const s of [p.here, p.there]) {
      assert.deepEqual(s.record.beats[0]!.standardProps, first);
      assert.deepEqual(s.record.beats[1]!.standardProps, second);
    }
  });

  void test("checks a beat that adds a Sequence and then rows to it, drawn at the words that bring them, as a session whose engine is here", async () => {
    // The two hosted reports' beats: rows added by a list edit in the
    // beat that adds the Sequence, messages in one and notes in the
    // other, each on a word and drawn out, checked at those words.
    const beats = [
      {
        script: [
          { say: "A read misses the cache and goes to the database." },
          {
            add: {
              id: "seq",
              use: "Sequence",
              props: {
                lifelines: ["app", "cache", "db"],
                rows: 8,
                messages: [
                  { from: "app", to: "cache", label: "get" },
                  { from: "cache", to: "app", label: "miss", kind: "reply" },
                  { from: "app", to: "db", label: "read" },
                  { from: "db", to: "app", label: "row", kind: "reply" },
                ],
              },
            },
            at: ["read", "misses", "cache", "goes", "database"],
            style: "draw",
          },
          { say: "A write commits, then deletes the cached copy." },
          {
            set: "seq",
            props: {
              messages: {
                add: [
                  { from: "app", to: "db", label: "commit" },
                  { from: "app", to: "cache", label: "delete", kind: "async" },
                ],
              },
            },
            at: ["commits", "deletes"],
            style: "draw",
          },
        ],
        at: ["l1:misses", "l2:commits", "l2:deletes"],
      },
      {
        script: [
          { say: "A client takes a lock, and is granted it." },
          {
            add: {
              id: "fence",
              use: "Sequence",
              props: {
                lifelines: ["c1", "lock"],
                messages: [
                  { from: "c1", to: "lock", label: "acquire" },
                  { from: "lock", to: "c1", label: "granted", kind: "reply" },
                ],
              },
            },
            at: ["client", "takes", "granted"],
            style: "draw",
          },
          { say: "Then it stalls, and the lease will expire." },
          {
            set: "fence",
            props: {
              messages: {
                add: [
                  { note: "GC pause", over: "c1" },
                  { note: "lease expires", over: "lock" },
                ],
              },
            },
            at: ["stalls", "expire"],
            style: "draw",
          },
        ],
        at: ["l2:stalls", "l2:expire"],
      },
    ];
    for (const { at, ...beat } of beats) {
      const p = await pair();
      const a = await p.here.draft({ ...beat, draft: true }, { width: 320 });
      const b = await p.there.draft({ ...beat, draft: true }, { width: 320 });
      assert.ok(b.ok, b.ok ? "" : b.errors.join("\n"));
      assert.deepEqual(sameDraft(b), sameDraft(a));
      // The words drawn by scene_frame on each draft, the same both ways.
      const x = await p.here.frame({ beat: a.draft!.id, at, width: 320 });
      const y = await p.there.frame({ beat: b.draft!.id, at, width: 320 });
      assert.deepEqual(y.labels, x.labels);
      assert.equal(p.svgThere.last, p.svgHere.last);
    }
  });

  void test("edits a Sequence's rows item by item, notes and keyed rows too, as a session whose engine is here", async () => {
    const p = await pair();
    assert.ok(
      await submitBoth(p, {
        script: [
          { say: "A client takes a lock, and is granted it." },
          {
            add: {
              id: "fence",
              use: "Sequence",
              props: {
                lifelines: ["c1", "lock"],
                messages: [
                  { from: "c1", to: "lock", label: "acquire", kind: "call" },
                  { from: "lock", to: "c1", label: "granted", kind: "reply" },
                ],
                groups: [
                  { kind: "loop", label: "retry", from: "m1", to: "m2" },
                ],
                rows: 8,
              },
            },
          },
        ],
      }),
    );
    // Notes, and a message with a key of its own.
    assert.ok(
      await submitBoth(p, {
        script: [
          { say: "Then it stalls, and the lease expires, and it writes." },
          {
            set: "fence",
            props: {
              messages: {
                add: [
                  { note: "GC pause", over: "c1" },
                  { note: "lease expires", over: "lock" },
                  { from: "c1", to: "lock", label: "write", key: "w" },
                ],
              },
            },
            at: ["stalls", "expires", "writes"],
            style: "draw",
          },
        ],
      }),
    );
    // A row replaced by its key, one dropped, and a group added by key.
    assert.ok(
      await submitBoth(p, {
        script: [
          { say: "The write is refused, and the stall is forgotten." },
          {
            set: "fence",
            props: {
              messages: {
                drop: ["n1"],
                add: [
                  { from: "c1", to: "lock", label: "write (stale)", key: "w" },
                ],
              },
              groups: {
                add: [
                  {
                    key: "late",
                    kind: "opt",
                    label: "late",
                    from: "w",
                    to: "w",
                  },
                ],
                drop: ["g1"],
              },
            },
          },
        ],
      }),
    );
    for (const s of [p.here, p.there]) {
      const props = s.scene().nodes[0]!.props as {
        messages: { label?: string; note?: string }[];
        groups: { key?: string }[];
      };
      assert.deepEqual(
        props.messages.map((m) => m.label ?? m.note),
        ["acquire", "granted", "lease expires", "write (stale)"],
      );
      assert.deepEqual(
        props.groups.map((g) => g.key),
        ["late"],
      );
    }
  });
});
