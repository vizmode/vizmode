/**
 * Makes .dev.vars for local development if there is none, with fresh
 * random keys, so `pnpm dev` signs in through the stand-in with no
 * setup. It never touches a .dev.vars that exists, which is where
 * Google's and GitHub's secrets go once they exist.
 */

import { randomBytes } from "node:crypto";
import fs from "node:fs";

const file = new URL("../.dev.vars", import.meta.url);

if (!fs.existsSync(file)) {
  const key = () => randomBytes(32).toString("base64");
  fs.writeFileSync(
    file,
    [
      "# Made by scripts/dev-vars.ts for local development; see .dev.vars.example.",
      `VIZMODE_AUTH_KEY=${key()}`,
      `VIZMODE_CONSENT_SECRET=${key()}`,
      "",
    ].join("\n"),
    { mode: 0o600 },
  );
  console.log("vizmode-auth: made .dev.vars with fresh keys");
}
