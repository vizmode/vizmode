/**
 * The face file names in `packages/scene/fonts`, by face. A module of
 * its own, importing nothing, so that code that only names the fonts,
 * such as a hosted service cutting them for an exported page, need not
 * load the shaper and MathJax with them (`@vizmode/scene/font-files`).
 */
export const FONT_FILES: Readonly<Record<string, string>> = {
  "sans-regular": "Inter-Regular.ttf",
  "sans-italic": "Inter-Italic.ttf",
  "sans-semibold": "Inter-SemiBold.ttf",
  "sans-bold": "Inter-Bold.ttf",
  "serif-regular": "NewCM10-Book.otf",
  "serif-italic": "NewCM10-BookItalic.otf",
  "serif-bold": "NewCM10-Bold.otf",
  "mono-regular": "JetBrainsMono-Regular.ttf",
  "mono-bold": "JetBrainsMono-Bold.ttf",
};
