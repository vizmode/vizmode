/**
 * The docs' screenshots of VizMode's interface, committed under shots/
 * as packages/mcp's `docs-shots` draws them: `<name>.png` dark and
 * `<name>-light.png` light, each at twice its size on the page, so it
 * shows the interface at the size the site draws it, sharp on any
 * screen. A docs page asks for one by name (Shot.astro), and the
 * reader's theme picks the picture.
 */

/** A committed picture, as Astro imports it: its address and size. */
interface Picture {
  readonly src: string;
  readonly width: number;
  readonly height: number;
}

/** A shot in both themes, at its size on the page. */
export interface ShotFiles {
  readonly dark: string;
  readonly light: string;
  readonly width: number;
  readonly height: number;
}

/** How much larger a shot is drawn than it shows. */
export const SHOT_SCALE = 2;

const committed = import.meta.glob<Picture>("../shots/*.png", {
  eager: true,
  import: "default",
});

/** Every shot's name, light or dark, as committed. */
export function shotNames(): string[] {
  return [
    ...new Set(
      Object.keys(committed).map((p) =>
        p.replace(/^.*\//, "").replace(/(-light)?\.png$/, ""),
      ),
    ),
  ].sort();
}

/** The shot `name` in both themes; throws if either isn't committed. */
export function shotFiles(name: string): ShotFiles {
  const dark = committed[`../shots/${name}.png`];
  const light = committed[`../shots/${name}-light.png`];
  if (dark === undefined || light === undefined) {
    throw new Error(
      `the docs' shot "${name}" is not committed in both themes (shots/${name}.png and ${name}-light.png); draw it with pnpm --filter @vizmode/mcp docs-shots ${name}`,
    );
  }
  return {
    dark: dark.src,
    light: light.src,
    width: Math.round(dark.width / SHOT_SCALE),
    height: Math.round(dark.height / SHOT_SCALE),
  };
}
