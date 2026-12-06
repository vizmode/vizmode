# VizMode

VizMode lets Claude explain things the way a good teacher at a whiteboard would: with a live, narrated, animated scene that it builds turn by turn while you talk. You ask how gradient descent diverges. A loss curve appears, a ball rolls down it as a voice explains, and a learning-rate slider shows up in the picture. Drag it past the cliff, and on its next turn Claude talks about what you just did.

The scene is not a video. Claude edits it over [MCP](https://modelcontextprotocol.io): every turn adds a *beat* (narration plus the changes it drives), and the viewer plays each beat in step with its spoken narration. Scenes are interactive where that helps you learn, and the whole story stays scrubbable on one timeline.

It runs locally beside Claude Code in a browser window, and inside Claude Desktop as an MCP App.

## Quick start

You need [Node 26](https://nodejs.org) or later and [pnpm](https://pnpm.io).

```sh
git clone https://github.com/vizmode/vizmode.git
cd vizmode
pnpm install
pnpm build
```

For narration, get an API key from [ElevenLabs](https://elevenlabs.io) and put it in your environment:

```sh
export ELEVENLABS_API_KEY=...
```

Without a key, everything works except speech: scenes play silently, with captions. VizMode never falls back to a browser's built-in voice.

### Claude Code

Inside this repository, `.mcp.json` already registers the server, so `claude` picks it up when you start it here. To use VizMode from any directory, register it once:

```sh
claude mcp add --scope user vizmode \
  -e ELEVENLABS_API_KEY="$ELEVENLABS_API_KEY" \
  -- node /path/to/vizmode/packages/host-local/src/cli.ts serve
```

Then ask Claude to explain something with VizMode. The first beat opens a browser window, which follows the conversation as it goes.

### Claude Desktop

Add the server to `claude_desktop_config.json` (Settings → Developer → Edit Config), then restart Claude Desktop:

```json
{
  "mcpServers": {
    "vizmode": {
      "command": "node",
      "args": ["/path/to/vizmode/packages/host-local/src/cli.ts", "serve"],
      "env": { "ELEVENLABS_API_KEY": "your key" }
    }
  }
}
```

Each beat then plays inline in the chat.

## How it works

Claude writes a beat as JSON: lines of narration, and steps tied to words in those lines ("add the arrow at *downhill*"). Steps never name seconds. The server voices the lines, and the beat's timing is resolved against the real audio, so a change lands on the word it belongs to.

A scene is a tree of nodes with stable ids, placed by relations ("beside the plot", "inside the cell") rather than coordinates. Claude can also write its own components in TypeScript, as part of a beat. Every beat is checked before it is committed: one that would draw a broken state is rejected whole, with errors that name the node, the property and the line. Lints catch text overlapping shapes, labels off the frame, and arrows through boxes.

Sessions are stored on disk under `~/.vizmode/sessions/`. A session reopens by name, so a conversation resumed later continues its scene.

## Settings

| Variable | Effect |
|---|---|
| `ELEVENLABS_API_KEY` | Turns on narration. Read only by the server; never sent to a viewer. |
| `VIZMODE_VOICE`, `VIZMODE_MODEL` | Choose the ElevenLabs voice and model. |
| `VIZMODE_TTS=off` | Silences speech even with a key. |
| `VIZMODE_HOME` | Moves the sessions directory. |

## Development

```sh
pnpm check && pnpm lint && pnpm test   # types, lint, unit tests
pnpm build                             # the viewer bundle the server serves
pnpm e2e                               # the live loop in a real Chrome
```

The workspace has four packages:

- `scene`: the scene model, layout, components, and the player that schedules beats against narration. It runs in both Node and the browser.
- `core`: sessions, beat validation, the MCP tools, and the guides that teach Claude to use them.
- `viewer`: the player in the browser, both the standalone window and the in-chat MCP App.
- `host-local`: the local server, the CLI, storage, and rasterizing for Claude's own look at a frame.

To drive a session by hand, without Claude, use the CLI: `node packages/host-local/src/cli.ts beat`, `frame`, `film`, `snapshot` and others.

`STATUS.md`, `PLAN.md` and `notebooks/` are the project's working record: where things stand, what is intended and why, and the measurements behind each decision.

## Hosted service

A hosted VizMode on Cloudflare is planned, for people who would rather not run it locally. The local version stays complete and free.

## License

[MIT](LICENSE)
