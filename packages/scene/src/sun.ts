/**
 * Sun: a star that shines, for stories about light and the sky: the
 * sun over a day-and-night Earth, a red dwarf beside a blue giant, the
 * sun going dark.
 *
 * It is a disc hottest at its middle and darker toward its edge, as a
 * real star's limb is, under a soft corona of its own light and the
 * effects writer's glow. One number, `shine`, carries it from blazing
 * to dark: the corona and the glow fade with it, and the disc cools to
 * an ember with a faint rim, so a sun that has gone out still shows
 * where it is and what is still pulling.
 *
 * A star's colors are its own, not the palette's, so it keeps them in
 * a light theme (`trueColor`), where its light still reads as a warm
 * tint over white.
 */

import { formatColor, parseColor, withAlpha } from "./color.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { circle, group, mix } from "./draw.ts";
import { radial } from "./gradient.ts";
import { clamp } from "./kit.ts";
import { lightOf } from "./star-colors.ts";

/** A star's colors: its hot middle, its face, its cooler edge, its light. */
interface Star {
  readonly core: string;
  readonly body: string;
  readonly limb: string;
  readonly light: string;
}

/** Stars by color; any other color makes a star of that color. */
export const STARS: Readonly<Record<string, Star>> = {
  yellow: {
    core: "#fff9e0",
    body: "#ffd54f",
    limb: "#f3902c",
    light: "#ffc847",
  },
  white: {
    core: "#ffffff",
    body: "#f3f2fb",
    limb: "#c6cde9",
    light: "#e8ecff",
  },
  orange: {
    core: "#fff1cc",
    body: "#ffae45",
    limb: "#d9561f",
    light: "#ff9b3d",
  },
  red: {
    core: "#ffd4ad",
    body: "#ff6b3d",
    limb: "#b5291d",
    light: "#ff5c38",
  },
  blue: {
    core: "#ffffff",
    body: "#c4d9ff",
    limb: "#7095ef",
    light: "#a3c1ff",
  },
};

/** A star of any color, or of a heat in kelvins: white-hot in the middle, deeper at the edge. */
function starOf(color: string | number): Star {
  if (typeof color === "number") {
    const light = lightOf(color);
    return {
      core: mix(light, "#ffffff", 0.6),
      body: light,
      limb: mix(light, "#4a1608", 0.22),
      light,
    };
  }
  return (
    STARS[color] ?? {
      core: mix(color, "#ffffff", 0.75),
      body: color,
      limb: mix(color, "#4a1608", 0.35),
      light: color,
    }
  );
}

/** What a star that has gone out looks like: a cold disc and its rim. */
const EMBER = "#2a2421";
const EMBER_RIM = "#54443a";

/** How far the corona reaches past the disc, in radii. */
const CORONA = 1.5;

/** How strong the corona is at full shine; it is a wash, never a fill. */
const CORONA_OPACITY = 0.45;

/** A color with its alpha set, as a gradient stop takes it. */
function faded(color: string, alpha: number): string {
  return formatColor(withAlpha(parseColor(color), alpha));
}

const props = z.object({
  /** The disc's radius. */
  r: z.number().positive().default(0.9),
  /** yellow, white, orange, red, blue, any color, or how hot it is in kelvins, as 3600: then it has the color an eye in space would see. */
  color: z.union([z.string(), z.number().positive()]).default("yellow"),
  /** 1 blazing, 0 gone dark: the corona and glow fade, the disc cools. */
  shine: z.number().default(1),
});

type Props = z.infer<typeof props>;

function drawSun(p: Props): Element[] {
  const s = clamp(p.shine);
  const star = starOf(p.color);
  const r = p.r;
  const out: Element[] = [];
  // The corona: the star's light, brightest at the disc's edge and
  // gone by CORONA radii out. Screen blending lets an orbit or a ray
  // drawn beneath show through it brightened, as light adds to light.
  if (s > 0.01) {
    const reach = r * (1 + CORONA);
    out.push(
      circle(reach, {
        key: "corona",
        fill: radial([0, 0], reach, [
          [0, star.light],
          [1 / (1 + CORONA), star.light],
          [0.55, faded(star.light, 0.35)],
          [1, "transparent"],
        ]),
        stroke: null,
        opacity: CORONA_OPACITY * s,
        blend: "screen",
        // Light, not the star: the layout box is the disc, and the
        // corona may run off the frame.
        spill: true,
      }),
    );
  }
  // The disc, its edge darker than its middle (limb darkening), cooling
  // through its own colors to an ember as it stops shining.
  const cool = (c: string) => mix(EMBER, c, s);
  out.push(
    circle(r, {
      key: "disc",
      fill: radial([0, 0], r, [
        [0, cool(star.core)],
        [0.5, cool(star.body)],
        [0.9, cool(mix(star.body, star.limb, 0.75))],
        [1, cool(star.limb)],
      ]),
      // A dark star keeps a faint rim, so it still shows on the dark.
      stroke: faded(EMBER_RIM, 1 - s),
      width: 0.03,
      ...(s > 0.01 ? { glow: 0.45 * r * s } : {}),
    }),
  );
  return out;
}

export const Sun = component({
  describe:
    'A star that shines: a disc hottest at its middle under a soft corona and glow of its own light. r is its radius; color: yellow (the default), white, orange, red, blue, any color, or a number, the heat of its surface in kelvins (3600 Betelgeuse, 5772 the Sun, 9850 Sirius, 30000 the hottest), for the color it has to an eye in space. shine (0 to 1) carries it from blazing to dark: the light fades and the disc cools to an ember that still shows, so {"shine": {"$": "1 - dark"}} puts the sun out as a param moves. Its layout box is the disc; the light spills past it. Keyed parts: disc, corona. A Planet\'s "light" names it, and its lit side follows the sun.',
  props,
  render: (p: Props) => group({ key: "sun", trueColor: true }, drawSun(p)),
  bounds: (p: Props) => [-p.r, -p.r, p.r, p.r],
});
