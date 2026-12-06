/**
 * The compiler isolate: Sucrase, turning a component's TypeScript into
 * the CommonJS the engine loads, as esbuild does locally. Sucrase is
 * plain JavaScript, a fraction of esbuild's WebAssembly build, and only
 * strips types and rewrites imports, which is all a component needs.
 */

import { WorkerEntrypoint } from "cloudflare:workers";
import type { CompileDiagnostic } from "@vizmode/core";
import { transform } from "sucrase";

export default class Compiler extends WorkerEntrypoint {
  ping(): string {
    return "ok";
  }

  compile(
    name: string,
    source: string,
  ): { code: string } | { errors: readonly CompileDiagnostic[] } {
    try {
      const out = transform(source, {
        transforms: ["typescript", "imports"],
        filePath: `${name}.ts`,
        production: true,
      });
      return { code: out.code };
    } catch (err) {
      // Sucrase names the place as "(line:column)" at the end.
      const text = err instanceof Error ? err.message : String(err);
      const at = /\((\d+):(\d+)\)\s*$/.exec(text);
      return {
        errors: [
          {
            line: at === null ? 0 : Number(at[1]),
            column: at === null ? 0 : Number(at[2]) + 1,
            message: text.replace(/\s*\(\d+:\d+\)\s*$/, ""),
          },
        ],
      };
    }
  }
}
