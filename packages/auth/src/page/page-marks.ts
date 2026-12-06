/**
 * The drawings sign-in's pages show, inline so they need no request:
 * VizMode's lockup and symbol, colored by the page's theme as the
 * brand's light mark is its dark one passed through onLight; GitHub's
 * Invertocat; and the line icons. Google's "G" is the one drawing
 * served as a file (page-assets.ts), exactly as Google's bundle has it.
 */

/** The lockup, brand/kit/svg/vizmode-lockup-dark.svg, 22 px tall. */
export const LOCKUP = `<svg class="lockup" viewBox="0 -28 230 28" width="181" height="22" role="img" aria-label="VizMode"><g transform="translate(0 -24)"><rect class="m-word" x="0" y="17" width="23.5" height="7" rx="3.5"/><rect class="m-between" x="27" y="5" width="11" height="19" rx="5.5"/><circle class="m-cue" cx="53" cy="12" r="12"/></g><path class="m-word" transform="translate(78 0)" d="M10.25 0L0.24 -28.01L5.62 -28.01L10.68 -13.29Q11.24 -11.52 11.91 -9.35Q12.58 -7.18 13.38 -4.51Q14.17 -7.18 14.83 -9.35Q15.49 -11.52 16.04 -13.29L20.92 -28.01L26.24 -28.01L16.43 0ZM28.13 0L28.13 -19.85L32.87 -19.85L32.87 0ZM30.5 -22.8Q29.28 -22.8 28.47 -23.58Q27.66 -24.36 27.66 -25.51Q27.66 -26.66 28.47 -27.43Q29.28 -28.2 30.5 -28.2Q31.7 -28.2 32.51 -27.43Q33.32 -26.66 33.32 -25.51Q33.32 -24.36 32.51 -23.58Q31.7 -22.8 30.5 -22.8ZM36.3 0L36.3 -3.29L46.49 -15.9L46.49 -15.96L36.3 -15.96L36.3 -19.85L52.16 -19.85L52.16 -16.37L42.14 -3.93L42.14 -3.87L52.28 -3.87L52.28 0ZM55.93 0L55.93 -28.01L63.08 -28.01L68.53 -13.29Q68.92 -12.13 69.52 -10.25Q70.12 -8.38 70.61 -6.75Q71.1 -8.38 71.69 -10.25Q72.29 -12.13 72.68 -13.29L78.04 -28.01L85.22 -28.01L85.22 0L80.33 0L80.33 -14.29Q80.33 -15.77 80.39 -17.93Q80.45 -20.1 80.5 -22.24Q79.75 -19.87 79.07 -17.72Q78.4 -15.57 77.95 -14.29L72.61 0L68.55 0L63.17 -14.29Q62.74 -15.51 62.07 -17.55Q61.4 -19.59 60.67 -21.84Q60.73 -19.78 60.77 -17.74Q60.82 -15.7 60.82 -14.29L60.82 0ZM98.07 0.45Q95.14 0.45 92.94 -0.86Q90.74 -2.16 89.5 -4.49Q88.27 -6.82 88.27 -9.91Q88.27 -12.99 89.5 -15.33Q90.74 -17.67 92.94 -18.99Q95.14 -20.3 98.07 -20.3Q100.98 -20.3 103.19 -18.99Q105.4 -17.67 106.63 -15.33Q107.86 -12.99 107.86 -9.91Q107.86 -6.82 106.63 -4.49Q105.4 -2.16 103.19 -0.86Q100.98 0.45 98.07 0.45ZM98.07 -3.52Q100.34 -3.52 101.7 -5.23Q103.05 -6.94 103.05 -9.91Q103.05 -12.88 101.7 -14.61Q100.34 -16.34 98.07 -16.34Q95.77 -16.34 94.42 -14.62Q93.07 -12.9 93.07 -9.91Q93.07 -6.94 94.42 -5.23Q95.77 -3.52 98.07 -3.52ZM118.34 0.39Q115.75 0.39 113.81 -0.9Q111.87 -2.2 110.81 -4.52Q109.75 -6.84 109.75 -9.94Q109.75 -12.99 110.82 -15.31Q111.89 -17.63 113.83 -18.94Q115.77 -20.25 118.3 -20.25Q120.24 -20.25 121.78 -19.46Q123.32 -18.67 124.28 -17.03L124.32 -17.03L124.32 -28.01L129.06 -28.01L129.06 0L124.39 0L124.39 -3.03L124.36 -3.03Q123.42 -1.3 121.85 -0.45Q120.28 0.39 118.34 0.39ZM119.45 -3.57Q121.78 -3.57 123.18 -5.31Q124.58 -7.05 124.58 -9.94Q124.58 -12.84 123.18 -14.58Q121.78 -16.32 119.45 -16.32Q117.25 -16.32 115.9 -14.66Q114.54 -13.01 114.54 -9.94Q114.54 -6.86 115.9 -5.22Q117.25 -3.57 119.45 -3.57ZM141.57 0.45Q138.6 0.45 136.41 -0.88Q134.23 -2.22 133.06 -4.56Q131.88 -6.9 131.88 -9.91Q131.88 -12.93 133.1 -15.27Q134.31 -17.61 136.45 -18.96Q138.6 -20.3 141.38 -20.3Q144.23 -20.3 146.38 -18.99Q148.52 -17.67 149.71 -15.35Q150.89 -13.03 150.89 -9.98L150.89 -8.69L136.53 -8.69Q136.62 -6.26 137.96 -4.77Q139.29 -3.29 141.68 -3.29Q143.46 -3.29 144.63 -4.07Q145.8 -4.85 146.21 -6.13L150.65 -6.13Q150.27 -4.19 149 -2.71Q147.73 -1.22 145.81 -0.39Q143.9 0.45 141.57 0.45ZM136.56 -11.96L146.34 -11.96Q146.11 -14.08 144.81 -15.31Q143.5 -16.54 141.45 -16.54Q139.38 -16.54 138.1 -15.31Q136.81 -14.08 136.56 -11.96Z"/></svg>`;

/**
 * The symbol alone on its tile, as brand/kit/svg/vizmode-icon-dark.svg
 * centers it: for the consent page, beside the client's tile.
 */
export const SYMBOL_TILE = `<svg class="tile-mark" viewBox="0 0 64 64" width="48" height="48" aria-hidden="true"><g transform="translate(5 22.03) scale(0.8308)"><rect class="m-word" x="0" y="17" width="23.5" height="7" rx="3.5"/><rect class="m-between" x="27" y="5" width="11" height="19" rx="5.5"/><circle class="m-cue" cx="53" cy="12" r="12"/></g></svg>`;

/** Google's "G", from Google's sign-in assets, never redrawn or recolored. */
export const GOOGLE_G = `<img class="provider-logo" src="/signin/assets/google-g.svg" width="20" height="20" alt="">`;

/**
 * GitHub's Invertocat, from GitHub's own logo files
 * (brand.github.com, GitHub_Invertocat_Black.svg), in black on a light
 * button and white on a dark one, the only colors GitHub allows it.
 */
export const GITHUB_MARK = `<svg class="provider-logo invertocat" viewBox="0 0 98 96" width="20" height="20" aria-hidden="true"><path d="M41.4395 69.3848C28.8066 67.8535 19.9062 58.7617 19.9062 46.9902C19.9062 42.2051 21.6289 37.0371 24.5 33.5918C23.2559 30.4336 23.4473 23.7344 24.8828 20.959C28.7109 20.4805 33.8789 22.4902 36.9414 25.2656C40.5781 24.1172 44.4062 23.543 49.0957 23.543C53.7852 23.543 57.6133 24.1172 61.0586 25.1699C64.0254 22.4902 69.2891 20.4805 73.1172 20.959C74.457 23.543 74.6484 30.2422 73.4043 33.4961C76.4668 37.1328 78.0937 42.0137 78.0937 46.9902C78.0937 58.7617 69.1934 67.6621 56.3691 69.2891C59.623 71.3945 61.8242 75.9883 61.8242 81.252L61.8242 91.2051C61.8242 94.0762 64.2168 95.7031 67.0879 94.5547C84.4102 87.9512 98 70.6289 98 49.1914C98 22.1074 75.9883 6.69539e-07 48.9043 4.309e-07C21.8203 1.92261e-07 -1.9479e-07 22.1074 -4.3343e-07 49.1914C-6.20631e-07 70.4375 13.4941 88.0469 31.6777 94.6504C34.2617 95.6074 36.75 93.8848 36.75 91.3008L36.75 83.6445C35.4102 84.2188 33.6875 84.6016 32.1562 84.6016C25.8398 84.6016 22.1074 81.1563 19.4277 74.7441C18.375 72.1602 17.2266 70.6289 15.0254 70.3418C13.877 70.2461 13.4941 69.7676 13.4941 69.1934C13.4941 68.0449 15.4082 67.1836 17.3223 67.1836C20.0977 67.1836 22.4902 68.9063 24.9785 72.4473C26.8926 75.2227 28.9023 76.4668 31.2949 76.4668C33.6875 76.4668 35.2187 75.6055 37.4199 73.4043C39.0469 71.7773 40.291 70.3418 41.4395 69.3848Z"/></svg>`;

/** The stand-in's mark on its button: the symbol on the 16 px grid. */
export const STANDIN_MARK = `<svg class="provider-logo" viewBox="0 0 16 16" width="20" height="20" aria-hidden="true"><rect class="m-word" x="0" y="10" width="6" height="2" rx="1"/><rect class="m-between" x="7" y="7" width="2" height="5" rx="1"/><circle class="m-cue" cx="13" cy="9" r="3"/></svg>`;

/**
 * Line icons on a 20 px grid, drawn in the text's color at a 1.5 px
 * stroke: decoration beside words that say the same, so hidden from
 * assistive technology.
 */
function icon(body: string, className = ""): string {
  return `<svg class="icon${className === "" ? "" : ` ${className}`}" viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

export const ICONS = {
  /** A domain that vouches for the app. */
  verified: icon(
    '<path d="M10 2.5 16 5v4.6c0 3.7-2.5 6.6-6 7.9-3.5-1.3-6-4.2-6-7.9V5l6-2.5Z"/><path d="m7.2 10 2 2 3.6-3.8"/>',
  ),
  /** Something to read before going on. */
  caution: icon(
    '<path d="M8.7 3.3a1.5 1.5 0 0 1 2.6 0l6 10.6a1.5 1.5 0 0 1-1.3 2.2H4a1.5 1.5 0 0 1-1.3-2.2l6-10.6Z"/><path d="M10 7.6v3.4"/><path d="M10 13.6h.01"/>',
  ),
  /** A computer: where a loopback redirect goes. */
  computer: icon(
    '<rect x="2.5" y="3.5" width="15" height="10" rx="1.5"/><path d="M7 16.5h6"/><path d="M10 13.5v3"/>',
  ),
  /** Stories: a frame with the picture's disc in it. */
  story: icon(
    '<rect x="2.5" y="4" width="15" height="12" rx="2"/><path d="M5.5 12.5h3.5"/><circle cx="13" cy="10" r="2.5"/>',
  ),
  /** Staying connected: a loop. */
  renew: icon(
    '<path d="M15.8 8.2A6 6 0 0 0 4.7 6.5"/><path d="M4.4 3.6v3.2h3.2"/><path d="M4.2 11.8a6 6 0 0 0 11.1 1.7"/><path d="M15.6 16.4v-3.2h-3.2"/>',
  ),
  /** What the app will not get. */
  lock: icon(
    '<rect x="4" y="9" width="12" height="8.5" rx="1.5"/><path d="M6.8 9V6.5a3.2 3.2 0 0 1 6.4 0V9"/>',
  ),
  /** A sign-in that ran out of time. */
  clock: icon(
    '<circle cx="10" cy="10" r="7.5"/><path d="M10 5.8V10l2.8 1.8"/>',
  ),
  /** Done. */
  done: icon(
    '<circle cx="10" cy="10" r="7.5"/><path d="m6.8 10.2 2.2 2.2 4.2-4.6"/>',
  ),
  /** Signed out: a door left behind. */
  signedOut: icon(
    '<path d="M8 3.5H5a1.5 1.5 0 0 0-1.5 1.5v10A1.5 1.5 0 0 0 5 16.5h3"/><path d="M12.5 13.5 16 10l-3.5-3.5"/><path d="M16 10H8"/>',
  ),
  /** A person, for the signed-out home page. */
  person: icon(
    '<circle cx="10" cy="7" r="3"/><path d="M4 16.5c.8-2.8 3.2-4.5 6-4.5s5.2 1.7 6 4.5"/>',
  ),
  /** A request that cannot be used, or a link that leads nowhere. */
  stop: icon('<circle cx="10" cy="10" r="7.5"/><path d="M5 15 15 5"/>'),
  /** A wait. */
  pause: icon(
    '<circle cx="10" cy="10" r="7.5"/><path d="M8.2 7.2v5.6"/><path d="M11.8 7.2v5.6"/>',
  ),
  /** Another browser. */
  browser: icon(
    '<rect x="2.5" y="3.5" width="15" height="13" rx="2"/><path d="M2.5 7.5h15"/><path d="M5.3 5.5h.01"/><path d="M7.6 5.5h.01"/>',
  ),
  /** An email address. */
  mail: icon(
    '<rect x="2.5" y="4.5" width="15" height="11" rx="1.5"/><path d="m3 5.5 7 5.5 7-5.5"/>',
  ),
  /** A provider or a server that did not answer. */
  unplugged: icon(
    '<path d="M7 7 3.5 3.5"/><path d="m16.5 16.5-3.5-3.5"/><path d="M8.5 5.5 11 3a3.5 3.5 0 0 1 5 5l-2.5 2.5"/><path d="M11.5 14.5 9 17a3.5 3.5 0 0 1-5-5l2.5-2.5"/>',
  ),
  /** Back. */
  back: icon('<path d="M16 10H4"/><path d="m8.5 5.5-4.5 4.5 4.5 4.5"/>'),
} as const;

export type IconName = keyof typeof ICONS;
