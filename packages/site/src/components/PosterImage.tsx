/**
 * A story's poster as an image in the page's theme: its dark picture,
 * and its light one for a light page (poster.ts), which the browser
 * picks between, and picks again when the theme changes.
 */

import { LIGHT_MEDIA, lightPoster } from "../poster.ts";

export interface PosterImageProps {
  /** The dark picture; the light one sits beside it. */
  readonly src: string;
  /** The light picture, where it is not beside the dark one. */
  readonly light?: string;
  readonly width: number;
  readonly height: number;
  readonly eager?: boolean;
  readonly className?: string;
}

export default function PosterImage({
  src,
  light,
  width,
  height,
  eager = false,
  className,
}: PosterImageProps) {
  return (
    <picture>
      <source srcSet={light ?? lightPoster(src)} media={LIGHT_MEDIA} />
      <img
        {...(className === undefined ? {} : { className })}
        src={src}
        alt=""
        width={width}
        height={height}
        loading={eager ? "eager" : "lazy"}
        decoding="async"
      />
    </picture>
  );
}
