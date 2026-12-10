/**
 * Image: a photograph or an illustration the session holds, placed and
 * animated like any node, with a caption under it.
 *
 * A picture comes into a session in several ways, and the evaluator
 * sees none of them: a beat gives an https URL or a data: URL as `src`,
 * or, on the person's own computer, a file: URL, which the server takes
 * in before it checks the beat, stores under a name, and gives the beat
 * as that name; or scene_picture, or `vizmode image` on the person's
 * computer, stores one under a name. Every way, the session stores the
 * bytes as an asset, as it stores narration, never a reference to where
 * they came from, and records the picture's size, so this component
 * keeps its proportions without reading a byte. The picture keeps its
 * own colors in a light theme; its caption follows the theme.
 */

import type { ImageInfo, RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, rect, text } from "./draw.ts";
import type { ImageElement } from "./element.ts";
import { madeBy } from "./element.ts";
import { RenderError } from "./flatten.ts";
import { PICTURE_BY_URL, PICTURE_SRC } from "./picture-src.ts";
import { suggest } from "./suggest.ts";

const props = z.object({
  /**
   * The name the picture is stored under; an address given in a beat is
   * stored and replaced by its name before the beat is checked.
   */
  src: z.string(),
  /** Its width or height in scene units; given both, it is cropped to fill them. */
  width: z.number().positive().optional(),
  height: z.number().positive().optional(),
  caption: z.string().optional(),
  /** Rounds its corners. */
  radius: z.number().nonnegative().default(0.08),
  /** A frame around it, in this color. */
  border: z.string().optional(),
  size: z.number().positive().default(0.3),
});

type Props = z.infer<typeof props>;

/** The height a picture takes when given no size. */
const HEIGHT = 3;

/** Room between the picture and its caption. */
const CAPTION_GAP = 0.14;

/** The picture's size, by its props and its own proportions. */
function fit(
  p: Props,
  info: ImageInfo,
): { w: number; h: number; crop: boolean } {
  const aspect = info.width / info.height;
  if (p.width !== undefined && p.height !== undefined) {
    return { w: p.width, h: p.height, crop: true };
  }
  if (p.width !== undefined) {
    return { w: p.width, h: p.width / aspect, crop: false };
  }
  const h = p.height ?? HEIGHT;
  return { w: h * aspect, h, crop: false };
}

function lookup(p: Props, ctx: RenderContext): ImageInfo {
  const info = ctx.image(p.src);
  if (info !== undefined) {
    return info;
  }
  const names = ctx.imageNames();
  const how = PICTURE_BY_URL;
  throw new RenderError(
    names.length === 0
      ? `there is no picture "${p.src}": the session holds none yet; ${how}`
      : `there is no picture "${p.src}"${suggest(p.src, names)}; the session holds ${names.map((n) => `"${n}"`).join(", ")}; ${how}`,
    "src",
  );
}

export const Image = component({
  describe: `A photograph or illustration, keeping its proportions. src: ${PICTURE_SRC}. Given an address or data, the story stores the picture itself and names it: the beat comes back giving that name, and the readout's "pictures" line lists the names. height (3 by default) or width sizes it; given both, it is cropped to fill them. caption puts a line under it; radius rounds its corners; border frames it. Keyed parts: picture, caption.`,
  props,
  render: (p: Props, ctx) => {
    const info = lookup(p, ctx);
    const { w, h, crop } = fit(p, info);
    // Cropped, the picture covers the box at its own proportions.
    const aspect = info.width / info.height;
    const pw = crop ? Math.max(w, h * aspect) : w;
    const ph = crop ? Math.max(h, w / aspect) : h;
    const picture: ImageElement = madeBy(
      { kind: "image", key: "pixels", asset: info.key, width: pw, height: ph },
      "image",
    );
    const r = Math.min(p.radius, w / 2, h / 2);
    const out: Element[] = [
      group(
        {
          key: "picture",
          ...(r > 0 || crop ? { clip: rect(w, h, { radius: r }) } : {}),
        },
        [picture],
      ),
    ];
    if (p.border !== undefined) {
      out.push(
        rect(w, h, { key: "border", radius: r, color: p.border, width: 0.04 }),
      );
    }
    if (p.caption !== undefined) {
      out.push(
        text(p.caption, {
          key: "caption",
          size: p.size,
          at: [0, -h / 2 - CAPTION_GAP],
          align: "center",
          valign: "top",
          color: "ink",
          maxWidth: Math.max(w, 2),
        }),
      );
    }
    return out;
  },
});
