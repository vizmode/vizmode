/**
 * Frames that load the same address, one at a time: each starts once the
 * one before it has loaded, or has left the page.
 *
 * Every player on a page is one file of several megabytes (player.ts),
 * kept by the browser for good, so the first load brings it and the rest
 * read what was kept. Started together, the rest join a load still being
 * written to the browser's cache, and Chrome can leave one that did so
 * waiting for good, its document half read (notebooks/viewer.md, "Players
 * that share a page"). Waiting costs a later player nothing: it needs the
 * same bytes.
 */

interface Load {
  readonly start: () => void;
}

const lines = new Map<string, Load[]>();

/**
 * Starts a load of `address` in its turn, at once where nothing else is
 * loading it. Gives what to call when it has loaded, or never will: the
 * next in line then starts. Calling it again does nothing.
 */
export function loadInTurn(address: string, start: () => void): () => void {
  const load: Load = { start };
  const line = lines.get(address) ?? [];
  lines.set(address, line);
  line.push(load);
  if (line[0] === load) {
    start();
  }
  return () => {
    const at = line.indexOf(load);
    if (at === -1) {
      return;
    }
    line.splice(at, 1);
    if (at === 0) {
      line[0]?.start();
    }
    if (line.length === 0 && lines.get(address) === line) {
      lines.delete(address);
    }
  };
}
