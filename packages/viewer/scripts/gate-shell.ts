/**
 * Makes the page a host loads for the in-chat view, dist-shell/shell.html:
 * the gate (src/gate.ts, built by vite.gate.config.ts), carrying the
 * view's own page as text, which it runs in a sandboxed frame. The view's
 * page alone stays beside it as dist-shell/view.html, as a page that
 * frames the view itself (`#relay`) loads it.
 */

import fs from "node:fs";

const at = (p: string) => new URL(`../${p}`, import.meta.url);

const view = fs.readFileSync(at("dist-shell/shell.html"), "utf8");
const gate = fs.readFileSync(at("dist-gate/gate.html"), "utf8");
const MARK = "<!--vizmode-view-->";
if (!gate.includes(MARK)) {
  throw new Error("the gate's page has no place for the view");
}
// As JSON with every "<" escaped, the text can close no element of the
// gate's page, and parses back to the view's page byte for byte.
const carried = JSON.stringify(view).replaceAll("<", "\\u003c");
fs.writeFileSync(at("dist-shell/view.html"), view);
fs.writeFileSync(
  at("dist-shell/shell.html"),
  gate.replace(
    MARK,
    () =>
      `<script type="application/json" id="vizmode-view">${carried}</script>`,
  ),
);
console.log(
  `shell.html: the gate, carrying the view (${(Buffer.byteLength(view) / 1024).toFixed(0)} KiB)`,
);
