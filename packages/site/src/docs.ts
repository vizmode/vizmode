import { pagePath } from "./routes.ts";

/**
 * The docs' pages, in the order they are read: first what a person
 * using VizMode wants (how to ask, their stories, sharing, narration),
 * then the reference an admin or a curious reader looks up (sign-in,
 * the tools, data, troubleshooting). The sidebar, each page's next and
 * previous links, and the old single page's anchors all read this.
 */

export interface DocPage {
  readonly href: string;
  readonly title: string;
  /** One line on what the page answers, for its meta description. */
  readonly description: string;
  readonly group: DocGroup;
}

export type DocGroup = "Using VizMode" | "Reference";

export const DOC_GROUPS: readonly DocGroup[] = ["Using VizMode", "Reference"];

export const DOCS: readonly DocPage[] = [
  {
    href: "/docs",
    title: "Start here",
    description:
      "How to use VizMode: ask your AI a question in your own words, and it draws and narrates the answer.",
    group: "Using VizMode",
  },
  {
    href: "/docs/asking",
    title: "What to ask for",
    description:
      "Example prompts for VizMode: going deeper, changing the audience, trying things yourself, new stories and series.",
    group: "Using VizMode",
  },
  {
    href: "/docs/stories",
    title: "Stories and series",
    description:
      "How VizMode keeps your stories: playing them, reopening them in any conversation, and putting them in series.",
    group: "Using VizMode",
  },
  {
    href: "/docs/sharing",
    title: "Sharing and publishing",
    description:
      "Sharing a VizMode story by link, embedding it, downloading it as a page or a video, and publishing it to the gallery.",
    group: "Using VizMode",
  },
  {
    href: "/docs/narration",
    title: "Narration",
    description:
      "VizMode's narration: the voice, captions, voice minutes and narrating a story when you choose.",
    group: "Using VizMode",
  },
  {
    href: "/docs/connecting",
    title: "Connecting and sign-in",
    description:
      "Connecting VizMode to an AI: the server address, sign-in with Google or GitHub, what access it grants, and work accounts.",
    group: "Reference",
  },
  {
    href: "/docs/tools",
    title: "Tools",
    description:
      "Every tool VizMode's MCP server lists, what each does, and which change or open anything.",
    group: "Reference",
  },
  {
    href: "/docs/data",
    title: "Your data",
    description:
      "What VizMode keeps and sends, and where the privacy policy says more.",
    group: "Reference",
  },
  {
    href: "/docs/help",
    title: "Troubleshooting",
    description:
      "Fixes for sign-in, connecting, the scene in the chat, silent narration and rejected beats, and how to reach us.",
    group: "Reference",
  },
];

/**
 * The page at `path`, as a request or the build names it (pagePath),
 * and the pages before and after it in reading order.
 */
export function docAt(path: string): {
  readonly page: DocPage | undefined;
  readonly previous: DocPage | undefined;
  readonly next: DocPage | undefined;
} {
  const bare = pagePath(path).replace(/(.)\/+$/, "$1");
  const i = DOCS.findIndex((d) => d.href === bare);
  return {
    page: DOCS[i],
    previous: i > 0 ? DOCS[i - 1] : undefined,
    next: i >= 0 ? DOCS[i + 1] : undefined,
  };
}

/**
 * Where each anchor of the single docs page that came before this one
 * went, so a link to `/docs#tools` still lands on what it named.
 */
export const OLD_ANCHORS: Readonly<Record<string, string>> = {
  what: "/docs",
  connecting: "/docs/connecting",
  "sign-in": "/docs/connecting#sign-in",
  "work-accounts": "/docs/connecting#work-accounts",
  tools: "/docs/tools",
  "reading-tools": "/docs/tools#reading-tools",
  "changing-tools": "/docs/tools#changing-tools",
  "player-tools": "/docs/tools#player-tools",
  data: "/docs/data",
  sharing: "/docs/sharing",
  voice: "/docs/narration#minutes",
  troubleshooting: "/docs/help",
  "trouble-sign-in": "/docs/help#trouble-sign-in",
  "trouble-connector": "/docs/help#trouble-connector",
  "trouble-chat": "/docs/help#trouble-chat",
  "trouble-silent": "/docs/help#trouble-silent",
  "trouble-beat": "/docs/help#trouble-beat",
  "trouble-export": "/docs/help#trouble-export",
  "trouble-other": "/docs/help#trouble-other",
  contact: "/docs/help#contact",
  "open-source": "/docs/help#open-source",
};
