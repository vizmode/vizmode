/**
 * Layout boxes (#194), through a session as the reports met them: a
 * bridge truss given "width": 13, whose readout gave only where it is
 * drawn, 12.8 wide and off center; its title, gone from the next scene;
 * and a sun at the frame's edge, warned of for its corona.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { Session } from "@vizmode/core";
import { loadShaper } from "../src/fonts.ts";
import { localHost } from "../src/host.ts";
import { tempDir } from "./temp.ts";

const shaper = await loadShaper();
const root = await tempDir("vizmode-layout-boxes-");
let counter = 0;

async function session(): Promise<Session> {
  const id = `l${++counter}`;
  return Session.open(
    id,
    localHost({ session: id, shaper, tts: null, root, inProcess: true }),
  );
}

const TRUSS = `import { component, z, line, group, circle } from "vizmode";
export default component({
  describe: "A truss whose load shows when load is 1.",
  props: z.object({ load: z.number().default(0) }),
  render(p) {
    return [
      line([-5, 0], [5, 0], { key: "deck", width: 0.08 }),
      line([-5, 1.6], [5, 1.6], { key: "chord", width: 0.08 }),
      group({ key: "load", opacity: p.load }, [line([1, 2.8], [1, 1.7], { width: 0.06 })]),
      circle(0.15, { key: "pin", at: [-5, -0.15] }),
    ];
  },
});
`;

void suite("layout boxes in a session", () => {
  void test("a truss 13 wide reads 13 wide, with where it is drawn beside it; its title carries, and null drops it", async () => {
    const s = await session();
    const first = await s.submit({
      scene: { name: "truss", title: "A bridge truss" },
      library: { Truss: TRUSS },
      script: [
        { say: "Here is a truss." },
        {
          add: {
            id: "truss",
            use: "Truss",
            place: [{ center: [0, 0] }, { width: 13 }],
          },
          at: "truss",
        },
      ],
    });
    assert.ok(first.ok, first.ok ? "" : first.errors.join("\n"));
    const read = await s.snapshot();
    assert.match(
      read,
      /^ {2}truss +Truss · centered at 0,0, width 13 · box -6\.5,-2\.\.6\.5,2 \(drawn -6\.5,-2\.\.6\.5,0\.4\)$/m,
    );
    const second = await s.submit({
      scene: { name: "loads" },
      script: [
        { say: "Now the loads." },
        { add: { id: "w", use: "Box", props: { label: "load" } }, at: "loads" },
      ],
    });
    assert.ok(second.ok, second.ok ? "" : second.errors.join("\n"));
    assert.match(await s.snapshot(), /^ {2}title +Text text:"A bridge truss"/m);
    const third = await s.submit({
      scene: { name: "bare", title: null },
      script: [
        { say: "And bare." },
        { add: { id: "v", use: "Box", props: { label: "bare" } }, at: "bare" },
      ],
    });
    assert.ok(third.ok, third.ok ? "" : third.errors.join("\n"));
    assert.doesNotMatch(await s.snapshot(), /^ {2}title /m);
  });

  void test("a sun at the frame's edge is not warned of for its corona", async () => {
    const s = await session();
    const r = await s.draft({
      draft: true,
      script: [
        { say: "The sun lights the earth." },
        {
          add: {
            id: "sun",
            use: "Sun",
            props: { r: 1.2 },
            place: { at: "left", margin: 0.6 },
          },
          at: "sun",
        },
      ],
    });
    assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
    assert.deepEqual(
      r.warnings.filter((w) => w.includes('"sun"')),
      [],
    );
  });
});
