import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Require } from "../src/link.ts";
import { linkLibrary, moduleImports } from "../src/link.ts";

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
      'library Sun: imports "fs", but components can import only from "vizmode" and the session\'s own modules (this session has none)',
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

  void test("reads which session modules compiled code imports", () => {
    assert.deepEqual(
      moduleImports(
        `const a = require("./palette"); const b = require('./proj.ts'); require("vizmode"); require("./Moon");`,
      ),
      ["palette", "proj"],
    );
  });
});
