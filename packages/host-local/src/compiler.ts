/** Compiles component TypeScript with esbuild. */

import { transform } from "esbuild";
import type { CompileDiagnostic, Compiler } from "@vizmode/core";

export class EsbuildCompiler implements Compiler {
  async compile(
    name: string,
    source: string,
  ): Promise<{ code: string } | { errors: readonly CompileDiagnostic[] }> {
    try {
      const out = await transform(source, {
        loader: "ts",
        format: "cjs",
        target: "es2022",
        sourcefile: `${name}.ts`,
        logLevel: "silent",
      });
      return { code: out.code };
    } catch (err) {
      const errors = (
        err as {
          errors?: {
            text: string;
            location: { line: number; column: number } | null;
          }[];
        }
      ).errors;
      if (errors === undefined) {
        throw err;
      }
      return {
        errors: errors.map((e) => ({
          line: e.location?.line ?? 0,
          column: (e.location?.column ?? 0) + 1,
          message: e.text,
        })),
      };
    }
  }
}
