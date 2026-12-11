import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Require } from "../src/link.ts";
import { dataModule, linkLibrary, moduleImports } from "../src/link.ts";

/** Runs CommonJS code here, as a viewer allowed to evaluate does. */
function run(_name: string, code: string, require: Require): unknown {
  const module = { exports: {} as Record<string, unknown> };
  // oxlint-disable-next-line typescript/no-implied-eval -- a test of loading compiled modules
  const body = new Function("module", "exports", "require", code) as (
    ...args: unknown[]
  ) => void;
  body(module, module.exports, require);
  return module.exports;
}

const COMPONENT = (imports: string) => `
  ${imports}
  const { component, z, circle } = require("vizmode");
  exports.default = component({
    props: z.object({}),
    render: () => circle(1, { key: "c", fill: typeof SKY === "string" ? SKY : "teal" }),
  });`;

void suite("Linking a library", () => {
  void test("runs a shared module once, for every component that imports it", () => {
    let runs = 0;
    const lib = linkLibrary(
      new Map([
        ["Sun", COMPONENT(`const { SKY } = require("./palette");`)],
        ["palette", `exports.SKY = "#4a90d9";`],
        ["Moon", COMPONENT(`const { SKY } = require("./palette.ts");`)],
      ]),
      (name, code, require) => {
        if (name === "palette") {
          runs++;
        }
        return run(name, code, require);
      },
    );
    assert.deepEqual([...lib.keys()], ["Sun", "Moon"]);
    assert.equal(runs, 1);
  });

  void test("names the module and what it may import instead", () => {
    const load = (modules: Record<string, string>) => {
      try {
        linkLibrary(new Map(Object.entries(modules)), run);
        return "";
      } catch (err) {
        return (err as Error).message;
      }
    };
    assert.equal(
      load({ Sun: COMPONENT(`require("./palete");`), palette: "" }),
      'library Sun: imports "./palete", but there is no module "palete" in the library (this session\'s: "./palette"); add it to the beat\'s "library" under that name',
    );
    assert.equal(
      load({ Sun: COMPONENT(`require("palette");`), palette: "" }),
      'library Sun: imports "palette"; import a session module by its path, "./palette"',
    );
    assert.equal(
      load({ Sun: COMPONENT(`require("./Moon");`), Moon: COMPONENT("") }),
      'library Sun: imports "./Moon", which is a component; components are drawn with use("Moon", props), and only modules of shared code, named in camelCase, are imported',
    );
    assert.equal(
      load({ Sun: COMPONENT(`require("fs");`) }),
      'library Sun: imports "fs", but components can import only from "vizmode", the session\'s own modules (this session has none) and its data, "data:<name>"',
    );
    assert.equal(
      load({ a: `require("./b");`, b: `require("./a");`, Sun: COMPONENT("") }),
      "library a: imports itself, through a → b → a; move what they share into one module that imports neither",
    );
    // An error in a module is the module's, wherever it was imported.
    assert.equal(
      load({ Sun: COMPONENT(`require("./bad");`), bad: `null.x;` }),
      `library bad: Cannot read properties of null (reading 'x')`,
    );
    assert.match(
      load({ Sun: `exports.default = 3;` }),
      /^library Sun: the module must "export default component\(\{ props, render \}\)"; to share helpers rather than draw, name it in camelCase/,
    );
  });

  void test("a viewer skips what exports no component, as the server checked it", () => {
    const lib = linkLibrary(new Map([["Sun", `exports.default = 3;`]]), run, {
      lenient: true,
    });
    assert.equal(lib.size, 0);
  });

  void test("reads which session modules and data compiled code imports", () => {
    assert.deepEqual(
      moduleImports(
        `const a = require("./palette"); const b = require('./proj.ts'); require("vizmode"); require("./Moon"); require("data:coasts");`,
      ),
      ["palette", "proj", "data:coasts"],
    );
  });

  void test("gives a component the story's data, frozen, and once", () => {
    let seen: unknown;
    const lib = linkLibrary(
      new Map([
        [
          "Map",
          COMPONENT(
            `const c = require("data:coasts").default; globalThis.__seen = c;`,
          ),
        ],
        ["data:coasts", dataModule(JSON.stringify([[1, 2], { a: [3] }]))],
        ["data:unused", dataModule("{")],
      ]),
      (name, code, req) => {
        const out = run(name, code, req);
        seen = (globalThis as { __seen?: unknown }).__seen;
        return out;
      },
    );
    delete (globalThis as { __seen?: unknown }).__seen;
    assert.deepEqual([...lib.keys()], ["Map"]);
    assert.deepEqual(seen, [[1, 2], { a: [3] }]);
    // Frozen to its depths: no component changes what another reads.
    const data = seen as [number[], { a: number[] }];
    assert.ok(Object.isFrozen(data));
    assert.ok(Object.isFrozen(data[0]));
    assert.ok(Object.isFrozen(data[1].a));
    assert.throws(() => {
      "use strict";
      data[1].a.push(4);
    });
  });

  void test("names the component, the import and the data the story holds", () => {
    const load = (modules: Record<string, string>) => {
      try {
        linkLibrary(new Map(Object.entries(modules)), run);
        return "";
      } catch (err) {
        return (err as Error).message;
      }
    };
    assert.equal(
      load({
        Map: COMPONENT(`require("data:rivers");`),
        "data:coasts": dataModule("[]"),
        "data:plates": dataModule("[]"),
      }),
      'library Map: imports "data:rivers", but the story holds no data "rivers" (the story\'s data: coasts, plates); send it in the beat\'s "data": {"rivers": …}, or import one it holds',
    );
    assert.equal(
      load({ Map: COMPONENT(`require("data:rivers");`) }),
      'library Map: imports "data:rivers", but the story holds no data "rivers" (the story holds no data); send it in the beat\'s "data": {"rivers": …}, or import one it holds',
    );
    // Its key where its JSON should be is VizMode's fault, said so.
    assert.match(
      load({
        Map: COMPONENT(`require("data:coasts");`),
        "data:coasts": "data-0123456789abcdef0123.json",
      }),
      /^library data:coasts: its JSON did not come with the library version/,
    );
  });
});
