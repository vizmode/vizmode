import assert from "node:assert/strict";
import { suite, test } from "node:test";
import vm from "node:vm";
import { LIBS_MODULE, libraryModules, versionsId } from "../src/modules.ts";

/** Runs a CommonJS module as the Worker Loader would, and returns its export. */
function runCjs(code: string): unknown {
  const module = { exports: {} as unknown };
  const wrapped = vm.runInThisContext(
    `(function (module, exports) {\n${code}\n})`,
  ) as (module: { exports: unknown }, exports: unknown) => void;
  wrapped(module, module.exports);
  return module.exports;
}

void suite("an engine isolate's library modules", () => {
  const versions = {
    1: { Ball: 'exports.default = { kind: "ball", r: Math.PI };' },
    2: {
      Ball: 'exports.default = { kind: "ball", r: Math.random() };',
      Bowl: 'exports.default = require("vizmode").made;',
    },
  };

  void test("each component is its own module, under its version", () => {
    const modules = libraryModules(versions);
    assert.deepEqual(Object.keys(modules).sort(), [
      "lib/v1/Ball.cjs",
      "lib/v2/Ball.cjs",
      "lib/v2/Bowl.cjs",
      LIBS_MODULE,
    ]);
    const index = modules[LIBS_MODULE] as string;
    assert.match(index, /import m0 from "\.\/lib\/v1\/Ball\.cjs";/);
    assert.match(
      index,
      /export default \[\[1, \[\["Ball", m0\]\]\], \[2, \[\["Ball", m1\], \["Bowl", m2\]\]\]\];/,
    );
  });

  void test("a component runs in the scope it is given, in sloppy mode", () => {
    const modules = libraryModules(versions);
    const init = (name: string) =>
      runCjs((modules[name] as { cjs: string }).cjs) as (
        ...args: unknown[]
      ) => void;
    const strict = (code: string) =>
      runCjs(
        (libraryModules({ 1: { A: code } })["lib/v1/A.cjs"] as { cjs: string })
          .cjs,
      ) as (...args: unknown[]) => void;
    const refusing = Object.create(Math, {
      random: {
        value: () => {
          throw new Error("no random");
        },
      },
    }) as Math;
    const run = (f: (...args: unknown[]) => void, require = () => ({})) => {
      const module = { exports: {} as Record<string, unknown> };
      f(module, module.exports, require, refusing, undefined);
      return module.exports["default"];
    };
    assert.deepEqual(run(init("lib/v1/Ball.cjs")), {
      kind: "ball",
      r: Math.PI,
    });
    assert.throws(() => run(init("lib/v2/Ball.cjs")), /no random/);
    assert.equal(
      run(init("lib/v2/Bowl.cjs"), () => ({ made: "by vizmode" })),
      "by vizmode",
    );
    // As node:vm runs it locally: an undeclared assignment is a global,
    // not an error.
    assert.doesNotThrow(() => run(strict("undeclared = 1;")));
  });

  void test("the same versions name the same isolate, and only they do", async () => {
    const a = await versionsId(versions, "build1");
    const reordered = await versionsId(
      { 2: { Bowl: versions[2].Bowl, Ball: versions[2].Ball }, 1: versions[1] },
      "build1",
    );
    assert.equal(a, reordered);
    assert.notEqual(a, await versionsId(versions, "build2"));
    assert.notEqual(a, await versionsId({ 1: versions[1] }, "build1"));
  });
});
