/**
 * The fonts of the scripts text draws beyond the faces every player
 * carries (scene's SCRIPT_FONTS), as the engine and exporter isolates
 * get them: fetched from the service's static assets only once a story
 * draws from them, through a binding the service gives each isolate
 * (`FONTS`, the ScriptFontFiles entrypoint), and kept in the isolate
 * from then on. Bundled as modules instead, they would sit in every
 * isolate's memory, 13 MB of them, whether a story used them or not.
 *
 * The engine draws from the chunks the players load (packages/viewer's
 * build-chunks.ts), by digest, so it shapes exactly as they do and
 * holds no more of a script than they would. The exporter cuts the
 * whole files, as the local export does, so its pages are the same
 * bytes.
 */

/** The binding an isolate fetches a script's font file through. */
export interface ScriptFontsBinding {
  /**
   * A file of the service's static assets, by its path: a script's
   * whole font (`/fonts/NotoSansHebrew-Regular.ttf`) or a chunk of the
   * player's (`/viewer/lib/hebrew-<digest>.bin`). Null for one there is
   * not; throws when the assets could not be read, so the caller may
   * try again at its next need.
   */
  file(path: string): Promise<ArrayBuffer | null>;
}
