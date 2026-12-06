/**
 * How to add VizMode to each client: the one source the home page's
 * "Add VizMode" section and the /mcp page both render, so the two never
 * say different things. Plain data and pure functions, so anything else
 * that needs the same words (a README, a test) can import it.
 *
 * VizMode is an MCP server for AI assistants generally, with Claude the
 * one it is built and tested with first. Every client gets the same
 * endpoint; what differs is where its settings put it.
 *
 * Links a client documents but that have not been tried against
 * VizMode are marked `tested: false`, and each sits beside the manual
 * steps, so a link that stops working costs a person one more click
 * rather than a dead end. #105 tracks testing them. To change one, edit
 * it here.
 */

/** The MCP endpoint: Streamable HTTP at the host's root, OAuth sign-in. */
export const MCP_ENDPOINT = "https://mcp.vizmode.ai";

/** The server's name in a client's list. */
export const SERVER_NAME = "vizmode";

/** Where the code is, to star or to run locally. */
export const GITHUB_URL = "https://github.com/vizmode/vizmode";

/** A link that adds VizMode in one step. */
export interface InstallLink {
  readonly label: string;
  readonly href: string;
  /** Whether it has been tried against VizMode (#105). */
  readonly tested: boolean;
}

/** One step of the manual way, as a sentence; `code` is shown to copy. */
export interface Step {
  readonly text: string;
  readonly code?: string;
}

export interface Client {
  readonly id: string;
  readonly name: string;
  /** Who it is for, or what it needs, in a few words. */
  readonly note: string;
  readonly link?: InstallLink;
  readonly steps: readonly Step[];
}

/** Base64 of a string, as Cursor's install link carries its config. */
function base64(text: string): string {
  return btoa(text);
}

/**
 * claude.ai's pre-filled "add custom connector" dialog. Reported in
 * third-party docs, not Anthropic's, and untested (#105).
 */
export function claudeConnectorLink(endpoint = MCP_ENDPOINT): string {
  const q = new URLSearchParams({
    modal: "add-custom-connector",
    connectorName: "VizMode",
    connectorUrl: endpoint,
  });
  return `https://claude.ai/customize/connectors?${q.toString()}`;
}

/** Cursor's install link: the server's mcp.json entry, base64. */
export function cursorLink(endpoint = MCP_ENDPOINT): string {
  const config = base64(JSON.stringify({ url: endpoint }));
  const q = new URLSearchParams({ name: SERVER_NAME, config });
  return `cursor://anysphere.cursor-deeplink/mcp/install?${q.toString()}`;
}

/** VS Code's install link: the server's entry as URL-encoded JSON. */
export function vscodeLink(endpoint = MCP_ENDPOINT): string {
  const entry = { name: SERVER_NAME, type: "http", url: endpoint };
  return `vscode:mcp/install?${encodeURIComponent(JSON.stringify(entry))}`;
}

/** The Claude Code command, on one line. */
export function claudeCodeCommand(endpoint = MCP_ENDPOINT): string {
  return `claude mcp add --transport http ${SERVER_NAME} ${endpoint}`;
}

/** Every client, Claude's first, then by how many people use each. */
export function clients(endpoint = MCP_ENDPOINT): readonly Client[] {
  return [
    {
      id: "claude",
      name: "Claude",
      note: "claude.ai and the Claude apps. Stories play in the chat.",
      link: {
        label: "Add to Claude",
        href: claudeConnectorLink(endpoint),
        tested: false,
      },
      steps: [
        { text: "Open Settings, then Connectors." },
        { text: "Choose Add custom connector, and name it VizMode." },
        { text: "Give it this URL, then sign in when asked.", code: endpoint },
      ],
    },
    {
      id: "claude-code",
      name: "Claude Code",
      note: "Stories open in a browser window beside the terminal.",
      steps: [
        {
          text: "Run this, then /mcp in Claude Code to sign in.",
          code: claudeCodeCommand(endpoint),
        },
      ],
    },
    {
      id: "chatgpt",
      name: "ChatGPT",
      note: "On the web, with developer mode, on plans that allow it.",
      steps: [
        { text: "Turn on developer mode in ChatGPT's settings, under Apps." },
        {
          text: "Add a custom MCP server named VizMode, with this URL and OAuth.",
          code: endpoint,
        },
        { text: "Create it, install it, and sign in when asked." },
      ],
    },
    {
      id: "cursor",
      name: "Cursor",
      note: "Opens Cursor's install prompt.",
      link: {
        label: "Add to Cursor",
        href: cursorLink(endpoint),
        tested: false,
      },
      steps: [
        {
          text: "Or add this to mcp.json, under mcpServers.",
          code: JSON.stringify({ [SERVER_NAME]: { url: endpoint } }),
        },
      ],
    },
    {
      id: "vscode",
      name: "VS Code",
      note: "With GitHub Copilot's agent mode.",
      link: {
        label: "Add to VS Code",
        href: vscodeLink(endpoint),
        tested: false,
      },
      steps: [
        {
          text: "Or run MCP: Add Server, choose HTTP, and give it this URL.",
          code: endpoint,
        },
      ],
    },
    {
      id: "other",
      name: "Any MCP client",
      note: "Anything that speaks MCP over Streamable HTTP.",
      steps: [
        { text: "Add a remote server with this URL.", code: endpoint },
        {
          text: "It signs you in with OAuth: sign in with Google or GitHub when the client asks.",
        },
      ],
    },
  ];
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
