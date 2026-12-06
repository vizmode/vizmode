/**
 * Where `pnpm dev` serves the fixtures' exported story pages from disk
 * (astro.config.ts): they are too large to commit, so they are never
 * part of the Worker.
 */
export const FIXTURE_PLAY_PATH = "/__fixtures/play/";
