declare module "subset-font" {
  export default function subsetFont(
    font: Uint8Array,
    text: string,
    options?: {
      targetFormat?: "sfnt" | "woff" | "woff2" | "truetype";
      /** Leaves out the alternates layout may substitute. */
      noLayoutClosure?: boolean;
    },
  ): Promise<Uint8Array>;
}
