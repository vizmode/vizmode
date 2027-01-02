/**
 * Runs one share of the unit tests, for CI's parallel test jobs
 * (.github/workflows/ci.yml): `node packages/mcp/scripts/test-shard.ts 2/6`
 * runs the second of six shares with `node --test`, and any further
 * arguments go to `node --test` as they are. `--package=scene` shares out
 * that package's tests alone. `--list` prints the share's files instead.
 *
 * The files are the ones `pnpm test` runs, split by how long each took
 * on CI's runner (SECONDS), so the shares end close together: each
 * file goes, longest first, to the share with the least time so far.
 * Node's own `--test-shard` deals the files out in turn by name, which
 * put 61 s of tests in one of eight shares and 166 s in another. Every
 * file is in exactly one share, whatever the table says; a file it
 * doesn't name counts as a light one, so a stale table only unbalances
 * the shares, never drops a test. notebooks/ci.md says how it was
 * measured.
 */

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

/** The files `pnpm test` runs, from the repository's root. */
export const PATTERN = "packages/*/test/**/*.test.ts";

/**
 * Seconds each file's tests took on CI, in its share with others beside
 * it (runs 53317167354 and 53319674880, 2027-01-02), for every file of
 * 2 s or more. A file run on both kinds of machine counts for the
 * longer. Each run ends its shares with these times, and test-seconds.ts
 * makes this table of a run's log.
 */
export const SECONDS: Readonly<Record<string, number>> = {
  "packages/scene/test/callouts.test.ts": 472,
  "packages/scene/test/plant.test.ts": 257,
  "packages/scene/test/species-kept.test.ts": 249,
  "packages/core/test/catalog.test.ts": 221,
  "packages/core/test/species-questions.test.ts": 216,
  "packages/host-local/test/cli.test.ts": 200,
  "packages/scene/test/flat-1.test.ts": 165,
  "packages/scene/test/flat-2.test.ts": 165,
  "packages/scene/test/flat-3.test.ts": 165,
  "packages/scene/test/flat-4.test.ts": 165,
  "packages/host-local/test/story-edits.test.ts": 145,
  "packages/scene/test/species-parts-3.test.ts": 136,
  "packages/scene/test/species-parts-1.test.ts": 133,
  "packages/scene/test/cell-labels-4.test.ts": 132,
  "packages/host-local/test/mcp.test.ts": 125,
  "packages/scene/test/species-parts-2.test.ts": 122,
  "packages/scene/test/quadruped-modeled.test.ts": 121,
  "packages/scene/test/cell-labels-5.test.ts": 112,
  "packages/scene/test/cell-labels-1.test.ts": 107,
  "packages/scene/test/legible.test.ts": 106,
  "packages/scene/test/cell-labels-3.test.ts": 105,
  "packages/core/test/anatomy.test.ts": 97,
  "packages/scene/test/species.test.ts": 91,
  "packages/scene/test/motions.test.ts": 89,
  "packages/scene/test/insect.test.ts": 88,
  "packages/mcp/test/catalog.test.ts": 84,
  "packages/scene/test/eye-evolution.test.ts": 84,
  "packages/scene/test/storms.test.ts": 84,
  "packages/scene/test/body.test.ts": 80,
  "packages/scene/test/echinoderm.test.ts": 75,
  "packages/core/test/unseen-questions.test.ts": 69,
  "packages/scene/test/crustacean.test.ts": 61,
  "packages/scene/test/cell-labels-2.test.ts": 54,
  "packages/scene/test/dinosaur.test.ts": 52,
  "packages/host-local/test/drafts.test.ts": 51,
  "packages/scene/test/cephalopod.test.ts": 51,
  "packages/scene/test/wilt.test.ts": 51,
  "packages/scene/test/bivalve.test.ts": 45,
  "packages/mcp/test/worker.test.ts": 44,
  "packages/host-local/test/category.test.ts": 42,
  "packages/mcp/test/series-publish.test.ts": 41,
  "packages/mcp/test/review-agent.test.ts": 40,
  "packages/mcp/test/exports.test.ts": 39,
  "packages/bench/test/bench.test.ts": 38,
  "packages/mcp/test/sharing.test.ts": 37,
  "packages/scene/test/colonoscopy.test.ts": 37,
  "packages/scene/test/fungus.test.ts": 37,
  "packages/scene/test/layout-order.test.ts": 36,
  "packages/scene/test/lift.test.ts": 36,
  "packages/host-local/test/naming.test.ts": 35,
  "packages/scene/test/cell.test.ts": 35,
  "packages/scene/test/gram-stain.test.ts": 35,
  "packages/scene/test/matter-cycles.test.ts": 34,
  "packages/scene/test/within.test.ts": 34,
  "packages/viewer/test/drawings.test.ts": 34,
  "packages/mcp/test/fork.test.ts": 32,
  "packages/scene/test/radiation-therapy.test.ts": 31,
  "packages/mcp/test/account.test.ts": 30,
  "packages/host-local/test/export.test.ts": 29,
  "packages/mcp/test/work-account.test.ts": 28,
  "packages/scene/test/cnidarian.test.ts": 28,
  "packages/scene/test/seizures.test.ts": 28,
  "packages/mcp/test/after-commit.test.ts": 27,
  "packages/host-local/test/session.test.ts": 26,
  "packages/mcp/test/series-queue-review.test.ts": 26,
  "packages/scene/test/gut-brain.test.ts": 26,
  "packages/mcp/test/census.test.ts": 25,
  "packages/host-local/test/engine-sandbox.test.ts": 24,
  "packages/mcp/test/republishing.test.ts": 24,
  "packages/scene/test/anuran.test.ts": 24,
  "packages/scene/test/magnetism.test.ts": 24,
  "packages/host-local/test/series.test.ts": 23,
  "packages/mcp/test/model-text.test.ts": 23,
  "packages/mcp/test/sandbox.test.ts": 23,
  "packages/scene/test/electricity.test.ts": 23,
  "packages/scene/test/rheumatoid-arthritis.test.ts": 23,
  "packages/scene/test/succession.test.ts": 23,
  "packages/host-local/test/readouts.test.ts": 22,
  "packages/mcp/test/preparing.test.ts": 22,
  "packages/mcp/test/votes.test.ts": 22,
  "packages/scene/test/lac-operon.test.ts": 22,
  "packages/scene/test/osmosis.test.ts": 22,
  "packages/mcp/test/reads.test.ts": 21,
  "packages/scene/test/endocytosis.test.ts": 21,
  "packages/scene/test/figure-motion.test.ts": 21,
  "packages/scene/test/gastropod.test.ts": 21,
  "packages/mcp/test/import-into.test.ts": 19,
  "packages/mcp/test/review-daily-cap.test.ts": 19,
  "packages/scene/test/avian.test.ts": 19,
  "packages/scene/test/beating-heart.test.ts": 19,
  "packages/scene/test/frank-starling.test.ts": 19,
  "packages/scene/test/quadruped-stomachs.test.ts": 19,
  "packages/host-local/test/serve-exit.test.ts": 18,
  "packages/mcp/test/series-service.test.ts": 18,
  "packages/scene/test/compost.test.ts": 18,
  "packages/scene/test/epidemic.test.ts": 18,
  "packages/scene/test/membrane.test.ts": 18,
  "packages/scene/test/stomach-acid.test.ts": 18,
  "packages/host-local/test/open.test.ts": 17,
  "packages/mcp/test/deletion.test.ts": 17,
  "packages/mcp/test/posters.test.ts": 17,
  "packages/scene/test/dialysis.test.ts": 17,
  "packages/scene/test/glaucoma.test.ts": 17,
  "packages/mcp/test/clients.test.ts": 16,
  "packages/mcp/test/view-alarm.test.ts": 16,
  "packages/mcp/test/voice-gate.test.ts": 16,
  "packages/scene/test/atlas.test.ts": 16,
  "packages/host-local/test/data.test.ts": 15,
  "packages/host-local/test/fork.test.ts": 15,
  "packages/host-local/test/pictures.test.ts": 15,
  "packages/mcp/test/billing.test.ts": 15,
  "packages/mcp/test/promo.test.ts": 15,
  "packages/mcp/test/view-limit.test.ts": 15,
  "packages/scene/test/annelid.test.ts": 15,
  "packages/scene/test/osteoporosis.test.ts": 15,
  "packages/scene/test/steps.test.ts": 15,
  "packages/scene/test/ventilation-perfusion.test.ts": 15,
  "packages/auth/test/auth.test.ts": 14,
  "packages/host-local/test/step-edits.test.ts": 14,
  "packages/mcp/test/edge-cache.test.ts": 14,
  "packages/mcp/test/import.test.ts": 14,
  "packages/mcp/test/narration-retry.test.ts": 14,
  "packages/mcp/test/pictures.test.ts": 14,
  "packages/mcp/test/renaming.test.ts": 14,
  "packages/mcp/test/security.test.ts": 14,
  "packages/scene/test/biopsy.test.ts": 14,
  "packages/scene/test/cataract.test.ts": 14,
  "packages/scene/test/enzyme-action.test.ts": 14,
  "packages/scene/test/predator-prey.test.ts": 14,
  "packages/scene/test/water-cycle.test.ts": 14,
  "packages/mcp/test/narration-request.test.ts": 13,
  "packages/scene/test/biomes.test.ts": 13,
  "packages/scene/test/hemoglobin-oxygen.test.ts": 13,
  "packages/scene/test/loop-of-henle.test.ts": 13,
  "packages/scene/test/spirometry.test.ts": 13,
  "packages/host-local/test/frame-cost.test.ts": 12,
  "packages/mcp/test/parity.test.ts": 12,
  "packages/scene/test/apoptosis-pathways.test.ts": 12,
  "packages/scene/test/gastrulation.test.ts": 12,
  "packages/scene/test/gluconeogenesis.test.ts": 12,
  "packages/scene/test/homology.test.ts": 12,
  "packages/scene/test/neuromuscular.test.ts": 12,
  "packages/scene/test/pacemaker.test.ts": 12,
  "packages/scene/test/unseen.test.ts": 12,
  "packages/auth/test/work-session.test.ts": 11,
  "packages/mcp/test/data.test.ts": 11,
  "packages/mcp/test/engine-modules.test.ts": 11,
  "packages/scene/test/ant-trail.test.ts": 11,
  "packages/scene/test/food-web.test.ts": 11,
  "packages/scene/test/mimicry.test.ts": 11,
  "packages/scene/test/pcr.test.ts": 11,
  "packages/scene/test/speciation.test.ts": 11,
  "packages/scene/test/virus-bullet.test.ts": 11,
  "packages/host-local/test/after-commit.test.ts": 10,
  "packages/host-local/test/causes.test.ts": 10,
  "packages/host-local/test/check-moments.test.ts": 10,
  "packages/host-local/test/video.test.ts": 10,
  "packages/mcp/test/feedback.test.ts": 10,
  "packages/scene/test/appendicitis.test.ts": 10,
  "packages/scene/test/coral-reef.test.ts": 10,
  "packages/scene/test/fermentation.test.ts": 10,
  "packages/scene/test/flea.test.ts": 10,
  "packages/scene/test/high-blood-pressure.test.ts": 10,
  "packages/scene/test/light.test.ts": 10,
  "packages/scene/test/primate.test.ts": 10,
  "packages/scene/test/reptile.test.ts": 10,
  "packages/host-local/test/current-source.test.ts": 9,
  "packages/host-local/test/reach.test.ts": 9,
  "packages/mcp/test/first-reply.test.ts": 9,
  "packages/mcp/test/open.test.ts": 9,
  "packages/mcp/test/view-sharing.test.ts": 9,
  "packages/scene/test/atrial-fibrillation.test.ts": 9,
  "packages/scene/test/coral.test.ts": 9,
  "packages/scene/test/fatty-liver.test.ts": 9,
  "packages/scene/test/ivf.test.ts": 9,
  "packages/scene/test/life-history.test.ts": 9,
  "packages/scene/test/memory.test.ts": 9,
  "packages/scene/test/shown.test.ts": 9,
  "packages/scene/test/virus.test.ts": 9,
  "packages/host-local/test/remote.test.ts": 8,
  "packages/host-local/test/voicing.test.ts": 8,
  "packages/mcp/test/deleted-grant.test.ts": 8,
  "packages/mcp/test/live-numbers.test.ts": 8,
  "packages/mcp/test/share-tool.test.ts": 8,
  "packages/scene/test/alzheimers.test.ts": 8,
  "packages/scene/test/blood-sugar-balance.test.ts": 8,
  "packages/scene/test/complement.test.ts": 8,
  "packages/scene/test/ear-infection.test.ts": 8,
  "packages/scene/test/earth-history.test.ts": 8,
  "packages/scene/test/marsupial.test.ts": 8,
  "packages/scene/test/migraine.test.ts": 8,
  "packages/scene/test/sepsis.test.ts": 8,
  "packages/scene/test/sickle-cell.test.ts": 8,
  "packages/scene/test/sleep-apnea.test.ts": 8,
  "packages/scene/test/tree-of-life.test.ts": 8,
  "packages/mcp/test/series-ai.test.ts": 7,
  "packages/scene/test/body-iron.test.ts": 7,
  "packages/scene/test/celiac-disease.test.ts": 7,
  "packages/scene/test/cystic-fibrosis.test.ts": 7,
  "packages/scene/test/digestion.test.ts": 7,
  "packages/scene/test/endometriosis.test.ts": 7,
  "packages/scene/test/five-insects.test.ts": 7,
  "packages/scene/test/genetic-drift.test.ts": 7,
  "packages/scene/test/kidney-stone.test.ts": 7,
  "packages/scene/test/multiple-sclerosis.test.ts": 7,
  "packages/scene/test/population-growth.test.ts": 7,
  "packages/scene/test/serpent.test.ts": 7,
  "packages/scene/test/skin.test.ts": 7,
  "packages/scene/test/volcano.test.ts": 7,
  "packages/auth/test/auto-connect.test.ts": 6,
  "packages/host-local/test/faults.test.ts": 6,
  "packages/host-local/test/readout-changes.test.ts": 6,
  "packages/host-local/test/refresh.test.ts": 6,
  "packages/host-local/test/review.test.ts": 6,
  "packages/mcp/test/auto-connect.test.ts": 6,
  "packages/mcp/test/cpu-limits.test.ts": 6,
  "packages/scene/test/autoimmune.test.ts": 6,
  "packages/scene/test/eczema.test.ts": 6,
  "packages/scene/test/feather.test.ts": 6,
  "packages/scene/test/five-mammals.test.ts": 6,
  "packages/scene/test/gas-exchange.test.ts": 6,
  "packages/scene/test/gel-electrophoresis.test.ts": 6,
  "packages/scene/test/knee-osteoarthritis.test.ts": 6,
  "packages/scene/test/muscle.test.ts": 6,
  "packages/scene/test/photosynthesis.test.ts": 6,
  "packages/scene/test/pneumonia.test.ts": 6,
  "packages/scene/test/rocks.test.ts": 6,
  "packages/scene/test/sneeze.test.ts": 6,
  "packages/scene/test/stroke.test.ts": 6,
  "packages/host-local/test/meter.test.ts": 5,
  "packages/host-local/test/moved-home.test.ts": 5,
  "packages/host-local/test/narration.test.ts": 5,
  "packages/host-local/test/overlap.test.ts": 5,
  "packages/host-local/test/part-paths.test.ts": 5,
  "packages/host-local/test/rejections.test.ts": 5,
  "packages/host-local/test/reserved-words.test.ts": 5,
  "packages/host-local/test/say-markup.test.ts": 5,
  "packages/host-local/test/speaking.test.ts": 5,
  "packages/host-local/test/stall.test.ts": 5,
  "packages/host-local/test/story-voice.test.ts": 5,
  "packages/mcp/test/annotations.test.ts": 5,
  "packages/scene/test/atoms.test.ts": 5,
  "packages/scene/test/atp.test.ts": 5,
  "packages/scene/test/cell-cycle.test.ts": 5,
  "packages/scene/test/chelonian.test.ts": 5,
  "packages/scene/test/concussion.test.ts": 5,
  "packages/scene/test/gallstones.test.ts": 5,
  "packages/scene/test/hiccup.test.ts": 5,
  "packages/scene/test/ketosis.test.ts": 5,
  "packages/scene/test/left-right.test.ts": 5,
  "packages/scene/test/map-layers.test.ts": 5,
  "packages/scene/test/moon.test.ts": 5,
  "packages/scene/test/parkinsons.test.ts": 5,
  "packages/scene/test/placenta.test.ts": 5,
  "packages/scene/test/plates.test.ts": 5,
  "packages/scene/test/sea-cucumber.test.ts": 5,
  "packages/scene/test/seasons.test.ts": 5,
  "packages/host-local/test/local-catalog.test.ts": 4,
  "packages/host-local/test/rasterizer.test.ts": 4,
  "packages/host-local/test/server-origin.test.ts": 4,
  "packages/host-local/test/tolerance.test.ts": 4,
  "packages/scene/test/arachnid.test.ts": 4,
  "packages/scene/test/baby-teeth.test.ts": 4,
  "packages/scene/test/cardiac-arrest.test.ts": 4,
  "packages/scene/test/cetacean.test.ts": 4,
  "packages/scene/test/climate.test.ts": 4,
  "packages/scene/test/collapsed-lung.test.ts": 4,
  "packages/scene/test/copd.test.ts": 4,
  "packages/scene/test/cough.test.ts": 4,
  "packages/scene/test/depression.test.ts": 4,
  "packages/scene/test/ear.test.ts": 4,
  "packages/scene/test/five-fish.test.ts": 4,
  "packages/scene/test/gill.test.ts": 4,
  "packages/scene/test/glycated-hemoglobin.test.ts": 4,
  "packages/scene/test/hermit.test.ts": 4,
  "packages/scene/test/lysogeny.test.ts": 4,
  "packages/scene/test/malaria.test.ts": 4,
  "packages/scene/test/menopause.test.ts": 4,
  "packages/scene/test/solar-system.test.ts": 4,
  "packages/scene/test/sponge.test.ts": 4,
  "packages/scene/test/telomere.test.ts": 4,
  "packages/scene/test/tooth-decay.test.ts": 4,
  "packages/scene/test/western-blot.test.ts": 4,
  "packages/host-local/test/story-sheet.test.ts": 3,
  "packages/scene/test/atherosclerosis.test.ts": 3,
  "packages/scene/test/back-pain.test.ts": 3,
  "packages/scene/test/cloning.test.ts": 3,
  "packages/scene/test/decompression.test.ts": 3,
  "packages/scene/test/dna.test.ts": 3,
  "packages/scene/test/fish.test.ts": 3,
  "packages/scene/test/forces.test.ts": 3,
  "packages/scene/test/one-breath.test.ts": 3,
  "packages/scene/test/open-chromatin.test.ts": 3,
  "packages/scene/test/salamander.test.ts": 3,
  "packages/scene/test/species-asked.test.ts": 3,
  "packages/scene/test/splicing.test.ts": 3,
  "packages/scene/test/syngnathid.test.ts": 3,
  "packages/auth/test/production.test.ts": 2,
  "packages/core/test/card.test.ts": 2,
  "packages/host-local/test/temp.test.ts": 2,
  "packages/mcp/test/reviewer-isolate.test.ts": 2,
  "packages/scene/test/antibody.test.ts": 2,
  "packages/scene/test/bat.test.ts": 2,
  "packages/scene/test/cancer.test.ts": 2,
  "packages/scene/test/clip.test.ts": 2,
  "packages/scene/test/composite.test.ts": 2,
  "packages/scene/test/epithelium.test.ts": 2,
  "packages/scene/test/heartworm.test.ts": 2,
  "packages/scene/test/heat.test.ts": 2,
  "packages/scene/test/hernia.test.ts": 2,
  "packages/scene/test/inheritance.test.ts": 2,
  "packages/scene/test/killer-cell.test.ts": 2,
  "packages/scene/test/knee-injuries.test.ts": 2,
  "packages/scene/test/map-globe.test.ts": 2,
  "packages/scene/test/migration.test.ts": 2,
  "packages/scene/test/monotreme.test.ts": 2,
  "packages/scene/test/myriapod.test.ts": 2,
  "packages/scene/test/pinniped.test.ts": 2,
  "packages/scene/test/pregnancy.test.ts": 2,
  "packages/scene/test/selection.test.ts": 2,
  "packages/scene/test/stars.test.ts": 2,
  "packages/scene/test/taste.test.ts": 2,
};

/** What a file the table doesn't name counts for: about the others' mean, with their process's start. */
export const LIGHT = 0.5;

/**
 * Splits `files` into `n` shares of about equal time: every file goes,
 * longest first, to the share with the least time so far, the first of
 * those on a tie. The same files give the same shares in any order.
 * (`node --test` runs a share's files in order of name, whatever order
 * they are given in.)
 */
export function shares(
  files: readonly string[],
  n: number,
  seconds: Readonly<Record<string, number>> = SECONDS,
): string[][] {
  const weight = (f: string) => seconds[f] ?? LIGHT;
  const out: string[][] = Array.from({ length: n }, () => []);
  const total: number[] = Array.from({ length: n }, () => 0);
  const order = [...new Set(files)].sort(
    (a, b) => weight(b) - weight(a) || (a < b ? -1 : a > b ? 1 : 0),
  );
  for (const f of order) {
    const i = total.indexOf(Math.min(...total));
    out[i]!.push(f);
    total[i]! += weight(f);
  }
  return out;
}

/** `i/n`, 1 ≤ i ≤ n, as `node --test-shard` takes it; null if not. */
export function shareOf(arg: string): { index: number; total: number } | null {
  const m = /^(\d+)\/(\d+)$/.exec(arg);
  if (m === null) {
    return null;
  }
  const [index, total] = [Number(m[1]), Number(m[2])];
  return index >= 1 && index <= total ? { index, total } : null;
}

/** The repository's root. */
const ROOT = path.resolve(import.meta.dirname, "../../..");

/** Node's usual report, then what each file took (test-seconds.ts). */
const REPORTERS = [
  "--test-reporter=spec",
  "--test-reporter-destination=stdout",
  `--test-reporter=${path.join(import.meta.dirname, "test-seconds.ts")}`,
  "--test-reporter-destination=stdout",
];

/** The files `pnpm test` runs, or one package's, relative to the root. */
export function testFiles(root = ROOT, pkg?: string): string[] {
  const files = fs.globSync(PATTERN, { cwd: root }).sort();
  return pkg === undefined
    ? files
    : files.filter((f) => f.startsWith(`packages/${pkg}/`));
}

function main(argv: readonly string[]): number {
  const list = argv.includes("--list");
  const only = argv.find((a) => a.startsWith("--package="));
  const rest = argv.filter((a) => a !== "--list" && a !== only);
  const share = rest[0] === undefined ? null : shareOf(rest[0]);
  const files = testFiles(ROOT, only?.slice("--package=".length));
  // No files is a package's name mistyped, and would pass having run none.
  if (share === null || files.length === 0) {
    process.stderr.write(
      "usage: node packages/mcp/scripts/test-shard.ts <i>/<n> [--package=<name>] [--list] [node --test options]\n",
    );
    return 2;
  }
  const mine = shares(files, share.total)[share.index - 1]!;
  if (list) {
    process.stdout.write(mine.map((f) => `${f}\n`).join(""));
    return 0;
  }
  const seconds = mine.reduce((s, f) => s + (SECONDS[f] ?? LIGHT), 0);
  process.stderr.write(
    `share ${share.index} of ${share.total}: ${mine.length} files, about ${Math.round(seconds)} s\n`,
  );
  const r = spawnSync(
    process.execPath,
    ["--test", ...REPORTERS, ...rest.slice(1), ...mine],
    { cwd: ROOT, stdio: "inherit" },
  );
  return r.status ?? 1;
}

if (import.meta.main) {
  process.exitCode = main(process.argv.slice(2));
}
