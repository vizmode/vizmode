/**
 * Stands in for the Brotli decoder fontkit reads WOFF2 fonts with, in
 * the players a frame loads (vite.shell.config.ts, vite.player.config.ts):
 * the faces they draw in are the fonts chunk's, all TrueType or OpenType
 * (scripts/build-chunks.ts checks), so the decoder and its dictionary
 * would never run.
 */
export function decompress(): never {
  throw new Error("this player reads no WOFF2 fonts");
}

export default decompress;
