# VizMode

VizMode is an MCP server that gives Claude a visual medium. Instead of answering in text, Claude explains with a live, narrated, animated scene, and edits it turn by turn as the conversation goes on.

Each turn Claude adds a *beat*: lines of narration, and the changes to the scene that each line drives. VizMode voices the narration and plays the changes in step with it, word by word. You can pause, scrub and replay the whole story on one timeline, and interact with the scene where Claude makes it interactive. Claude sees what you did on its next turn.

It runs locally, beside Claude Code in a browser window, or inside Claude Desktop as an MCP App.

![The player, paused partway through an explainer of an animal cell: a labeled cell, a caption, and the story's timeline](docs/images/player.png)

## Examples

Each of these is a frame from a story a Claude session built with VizMode when asked to explain the subject.

| | |
|---|---|
| ![An animal cell with its organelles labeled](docs/images/cell.png) | ![A sewing machine's needle, bobbin, hook and take-up lever, with a dial showing the phase of one stitch](docs/images/sewing-machine.png) |
| **Anatomy of a cell.** The organelles appear one at a time, each labeled as the narration reaches it. | **How a sewing machine works.** One turn of the handwheel makes one stitch; a dial tracks where in the cycle each part is. |
| ![The 6502 CPU's registers, buses and ALU, with memory above](docs/images/6502.png) | ![The 6502's 64K address space, with the reset vector jumping to the program](docs/images/address-space.png) |
| **How the 6502 works.** Bytes move from memory over the data bus into the registers and the ALU as each instruction runs. | **The 6502's memory map.** The reset vector points the CPU at the program; the stack grows down from $01FF. |
| ![Bloom drawn as a sharp line plus a blurred one making a glow](docs/images/bloom.png) | ![A pan of soft scrambled eggs over a low flame, with a heat slider](docs/images/scrambled-eggs.png) |
| **How games make a sword slash** (for a nine-year-old). The trail, the ribbon, then bloom: sharp plus blur makes glow. | **Soft scrambled eggs.** Drag the heat slider and the curds, the flame and the label change together. |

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

Each of Claude's replies that adds to the scene then plays it inline in the chat, in one view per reply.

## How it works

Claude writes a beat as JSON: lines of narration, and steps tied to words in those lines ("add the arrow at *downhill*"). Steps never name seconds. The server voices the lines, and the beat's timing is resolved against the real audio, so a change lands on the word it belongs to.

A beat can also play notes on its words, and a Tone node sounds a pitch that follows a slider or an animation, for intervals, chords, beating and the like. One small synthesizer writes the samples, so the viewer, the exported video and the exported page sound the same.

A scene is a tree of nodes with stable ids, placed by relations ("beside the plot", "inside the cell") rather than coordinates. Claude can also write its own components in TypeScript, as part of a beat. Every beat is checked before it is committed: one that would draw a broken state is rejected whole, with errors that name the node, the property and the line. Lints catch text overlapping shapes, labels off the frame, and arrows through boxes.

Sessions are stored on disk under `~/.vizmode/sessions/`. A session reopens by name, so a conversation resumed later continues its scene.

## Sharing a story

A story exports as one HTML file that plays it whole, with its voice, captions, chapters and interactive controls, and needs no server: open it from disk or put it on any static host. Press Download in the browser window's player bar, ask Claude to export the story, or run `vizmode export html -o story.html -s <session>`.

A story also exports as an MP4 video: every turn in sequence as the viewer plays it, narrated, with captions as a track the player can turn on. Choose Video (MP4) from the same Download menu, ask Claude for a video, or run `vizmode export video -o story.mp4 -s <session>`. `--captions burn` draws the captions into the picture instead, and `--captions off` leaves them out. It is 1920×1080 at 30 fps unless `--width` and `--fps` say otherwise. A video needs [ffmpeg](https://ffmpeg.org/download.html) (`brew install ffmpeg` on macOS).

## Settings

| Variable | Effect |
|---|---|
| `ELEVENLABS_API_KEY` | Turns on narration. Read only by the server; never sent to a viewer. |
| `VIZMODE_VOICE`, `VIZMODE_MODEL` | Choose the ElevenLabs voice and model. |
| `VIZMODE_TTS=off` | Silences speech even with a key. |
| `VIZMODE_TTS_CONCURRENCY` | How many speech requests the server has open at once (default 3, under ElevenLabs' limit of 5). More wait their turn, and a request refused as one too many is retried. |
| `VIZMODE_HOME` | Moves the sessions directory. |

## Development

```sh
pnpm build                             # the viewer bundles; tests and the server need them
pnpm check && pnpm lint && pnpm test   # types, lint, unit tests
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
