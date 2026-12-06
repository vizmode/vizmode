/**
 * Stamps a build: one id, written beside the bundles and compiled into
 * both of them (vite.config.ts and vite.shell.config.ts read it). The
 * server reports the id on disk with each session's state, so a page
 * still running an older bundle can tell, and reload or say so, instead
 * of failing on a component that needs what its bundle lacks.
 */

import fs from "node:fs";

const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
fs.writeFileSync(new URL("../.build-id", import.meta.url), `${id}\n`);
console.log(`build ${id}`);
