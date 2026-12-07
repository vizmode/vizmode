/**
 * How to add VizMode to each AI: the one source the home page's "Get
 * started" and the /mcp page both render, so the two never say
 * different things. Plain data and pure functions, so anything else
 * that needs the same words (a README, a test) can import it.
 *
 * VizMode is an MCP app for AI generally, with Claude the one it is
 * built and tested with first. Every client gets the same endpoint;
 * what differs is how a person gives it to their client, in the fewest
 * steps it allows:
 *
 * - one click, where the client documents a link that opens its own
 *   dialog for adding a server, filled in;
 * - one command, for an agent in a terminal;
 * - by hand, in the client's settings, for the rest and for anyone a
 *   link doesn't reach.
 *
 * Each way follows the client's own current documentation, named in
 * `source` (checked on 2026-12-07, #105). To change one, check it
 * there, then edit it here.
 */

/** The MCP endpoint: Streamable HTTP at the host's root, OAuth sign-in. */
export const MCP_ENDPOINT = "https://mcp.vizmode.ai";

/** The server's name in a client's list. */
export const SERVER_NAME = "vizmode";

/** Its name as a person reads it, where a client shows one. */
export const DISPLAY_NAME = "VizMode";

/** Where the code is, to star or to run locally. */
export const GITHUB_URL = "https://github.com/vizmode/vizmode";

/**
 * A sentence to show. Text in `backticks` is code, set as code; the
 * backticks are not shown.
 */
export type Text = string;

/** A link that opens the client's own dialog for adding VizMode. */
export interface InstallLink {
  /** The row's words: "Add to Claude". */
  readonly label: string;
  readonly href: string;
}

/** A command to run in a terminal, and what to do after it. */
export interface Command {
  readonly code: string;
  /** How to sign in once it has run, and anything else worth knowing. */
  readonly then: Text;
}

/** One step of the way by hand. */
export interface Step {
  readonly text: Text;
  /** Something to copy, shown beneath the step. */
  readonly code?: string;
  /** A link the step offers, after its words. */
  readonly link?: { readonly label: string; readonly href: string };
}

export interface Client {
  readonly id: string;
  readonly name: string;
  /** Where it applies or what it needs, in a few words. */
  readonly note: string;
  /** The client's own documentation of the way given here (#105). */
  readonly source: string;
  /** One click. */
  readonly link?: InstallLink;
  /** One command. */
  readonly command?: Command;
  /**
   * By hand, in the client's settings. Listed for every client without
   * a command; a link's are there for when the link doesn't open.
   */
  readonly steps?: readonly Step[];
}

/** Base64 of a string, as Grok Build's install link carries its config. */
function base64(text: string): string {
  return btoa(text);
}

/**
 * claude.ai's "Add custom connector" dialog, filled in. The person
 * reviews it and confirms; a signed-out person signs in first.
 * Documented in "Directory connectors vs custom connectors", "Custom
 * connector install link".
 */
export function claudeConnectorLink(endpoint = MCP_ENDPOINT): string {
  return `https://claude.ai/customize/connectors?${connectorQuery(endpoint)}`;
}

/** The same dialog on a Team or Enterprise plan, for an Owner. */
export function claudeOrgConnectorLink(endpoint = MCP_ENDPOINT): string {
  return `https://claude.ai/admin-settings/connectors?${connectorQuery(endpoint)}`;
}

function connectorQuery(endpoint: string): string {
  return new URLSearchParams({
    modal: "add-custom-connector",
    connectorName: DISPLAY_NAME,
    connectorUrl: endpoint,
  }).toString();
}

/**
 * Grok Build's install link (Cursor's, before it was renamed): the
 * server's entry without its name, as JSON in base64, then URL-encoded.
 */
export function grokBuildLink(endpoint = MCP_ENDPOINT): string {
  const config = base64(JSON.stringify({ url: endpoint }));
  const q = new URLSearchParams({ name: SERVER_NAME, config });
  return `cursor://anysphere.cursor-deeplink/mcp/install?${q.toString()}`;
}

/** VS Code's install link: the server's entry, with its name, as URL-encoded JSON. */
export function vscodeLink(endpoint = MCP_ENDPOINT): string {
  const entry = { name: SERVER_NAME, type: "http", url: endpoint };
  return `vscode:mcp/install?${encodeURIComponent(JSON.stringify(entry))}`;
}

/**
 * The Claude Code command, on one line. At user scope, so VizMode is
 * there in every project, not only the directory it was run in.
 */
export function claudeCodeCommand(endpoint = MCP_ENDPOINT): string {
  return `claude mcp add --transport http --scope user ${SERVER_NAME} ${endpoint}`;
}

/** The Codex command. */
export function codexCommand(endpoint = MCP_ENDPOINT): string {
  return `codex mcp add ${SERVER_NAME} --url ${endpoint}`;
}

/** The Gemini CLI command. */
export function geminiCommand(endpoint = MCP_ENDPOINT): string {
  return `gemini mcp add --transport http ${SERVER_NAME} ${endpoint}`;
}

/** Every client, Claude first, then the rest by how many people use each. */
export function clients(endpoint = MCP_ENDPOINT): readonly Client[] {
  return [
    {
      id: "claude",
      name: "Claude",
      note: "claude.ai, the desktop app and the phone apps",
      source:
        "https://claude.com/docs/connectors/building/directory-vs-custom#custom-connector-install-link",
      link: { label: "Add to Claude", href: claudeConnectorLink(endpoint) },
      steps: [
        {
          text: "In Claude, open Customize, then Connectors. Press Add, then Add custom connector.",
        },
        { text: "Give it the endpoint, press Continue, then Add." },
        { text: "Press Connect, and sign in with Google or GitHub." },
        {
          text: "On a Team or Enterprise plan, an Owner adds it for everyone.",
          link: {
            label: "Add it for your organization",
            href: claudeOrgConnectorLink(endpoint),
          },
        },
      ],
    },
    {
      id: "claude-code",
      name: "Claude Code",
      note: "Stories play in your browser",
      source: "https://code.claude.com/docs/en/mcp",
      command: {
        code: claudeCodeCommand(endpoint),
        then: "Then run `/mcp` in Claude Code to sign in. With each new story, Claude gives you a link to its page, where it plays as Claude makes it. Added it to Claude already? Claude Code has it too, when it’s signed in to the same Claude account.",
      },
    },
    {
      id: "chatgpt",
      name: "ChatGPT",
      note: "On the web, for Business, Enterprise and Edu. In a workspace, an admin adds it.",
      source: "https://help.openai.com/en/articles/12584461",
      steps: [
        {
          text: "In ChatGPT on the web, open Plugins, press +, then Add custom MCP server.",
        },
        {
          text: "Name it VizMode, give it the endpoint under Connection, and choose OAuth.",
        },
        {
          text: "Accept the warning, press Create as a plugin, then install it and sign in.",
        },
      ],
    },
    {
      id: "grok-build",
      name: "Grok Build",
      note: "Formerly Cursor",
      source: "https://docs.grok.com/build/agents-window/mcp/install-links",
      link: { label: "Add to Grok Build", href: grokBuildLink(endpoint) },
      steps: [
        {
          text: "Add VizMode to `~/.cursor/mcp.json`, which Grok Build still reads.",
          code: JSON.stringify(
            { mcpServers: { [SERVER_NAME]: { url: endpoint } } },
            null,
            2,
          ),
        },
      ],
    },
    {
      id: "vscode",
      name: "VS Code",
      note: "With GitHub Copilot",
      source: "https://code.visualstudio.com/api/extension-guides/ai/mcp",
      link: { label: "Add to VS Code", href: vscodeLink(endpoint) },
      steps: [
        {
          text: "Run MCP: Add Server from the Command Palette, choose HTTP, and give it the endpoint.",
        },
      ],
    },
    {
      id: "codex",
      name: "Codex",
      note: "Also in the ChatGPT desktop app",
      source: "https://learn.chatgpt.com/docs/extend/mcp?surface=cli",
      command: {
        code: codexCommand(endpoint),
        then: "Then run `codex mcp login vizmode` to sign in.",
      },
    },
    {
      id: "gemini-cli",
      name: "Gemini CLI",
      note: "Google’s agent in the terminal",
      source: "https://geminicli.com/docs/tools/mcp-server/",
      command: {
        code: geminiCommand(endpoint),
        then: "Then run `/mcp auth vizmode` in Gemini CLI to sign in.",
      },
    },
    {
      id: "other",
      name: "Any other AI",
      note: "Any client that speaks MCP over Streamable HTTP",
      source:
        "https://modelcontextprotocol.io/specification/2025-11-25/basic/transports#streamable-http",
      steps: [
        { text: "Add a remote MCP server with the endpoint." },
        { text: "Sign in with Google or GitHub when the client asks." },
      ],
    },
  ];
}

/** The clients by the way each is added: one click, one command, by hand. */
export function byWay(all: readonly Client[] = clients()): {
  readonly click: readonly Client[];
  readonly command: readonly Client[];
  readonly hand: readonly Client[];
} {
  return {
    click: all.filter((c) => c.link !== undefined),
    command: all.filter((c) => c.command !== undefined),
    // Those with no other way first, then the links' steps, then the rest.
    hand: all
      .filter((c) => c.command === undefined)
      .toSorted((a, b) => handRank(a) - handRank(b)),
  };
}

function handRank(c: Client): number {
  return c.id === "other" ? 2 : c.link === undefined ? 0 : 1;
}

/** A sentence split at its backticks: text, then code, then text… */
export function textParts(
  text: Text,
): readonly { readonly code: boolean; readonly text: string }[] {
  return text
    .split("`")
    .map((t, i) => ({ code: i % 2 === 1, text: t }))
    .filter((p) => p.text !== "");
}

/** Running it yourself, from the repository. */
export const RUN_LOCALLY: readonly Step[] = [
  {
    text: "You need Node 26 or later and pnpm.",
    code: `git clone ${GITHUB_URL}.git\ncd vizmode\npnpm install\npnpm build`,
  },
  {
    text: "Register the local server with Claude Code from any directory.",
    code: `claude mcp add --scope user vizmode \\\n  -e ELEVENLABS_API_KEY="$ELEVENLABS_API_KEY" \\\n  -- node "$PWD/packages/host-local/src/cli.ts" serve`,
  },
];
