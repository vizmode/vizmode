# VizMode

VizMode is an MCP app that gives AI a visual medium. Ask AI to explain something, and it answers with a live, narrated, animated scene, then edits it turn by turn as the conversation goes on.

Each turn the AI adds a _beat_: lines of narration, and the changes to the scene that each line drives. VizMode voices the narration and plays the changes in step with it, word by word. You can pause, scrub and replay the whole story on one timeline, and interact with the scene where the AI makes it interactive. It sees what you did on its next turn.

VizMode runs on your own computer, beside Claude Code in a browser window or inside Claude Desktop as an MCP App. A hosted version also runs at [vizmode.ai](https://vizmode.ai), for those who would rather not install anything.

![The player, paused partway through an explainer of an animal cell: a labeled cell, a caption, and the story's timeline](docs/images/player.png)

## Examples

Each of these is a frame from a story a Claude session built with VizMode when asked to explain the subject. More are in the [gallery](https://vizmode.ai/gallery).

|                                                                                                                                                                                       |                                                                                                                                                                                                      |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ![An animal cell with its organelles labeled](docs/images/cell.png)                                                                                                                   | ![A sewing machine's needle, bobbin, hook and take-up lever, with a dial showing the phase of one stitch](docs/images/sewing-machine.png)                                                            |
| **[Anatomy of a cell](https://vizmode.ai/story/wXoU6gydDbaMqpvjMt3xbA).** The organelles appear one at a time, each labeled as the narration reaches it.                              | **How a sewing machine works.** One turn of the handwheel makes one stitch; a dial tracks where in the cycle each part is.                                                                           |
| ![The 6502 CPU's registers, buses and ALU, with memory above](docs/images/6502.png)                                                                                                   | ![A figure-eight curve and its lemniscate sine beside a bar chart of how many times each prime from 3 to 43 divides a derivative, with a slider for the derivative's order](docs/images/riemann.png) |
| **How the 6502 works.** Bytes move from memory over the data bus into the registers and the ALU as each instruction runs.                                                             | **[Riemann hypothesis proof overview](https://vizmode.ai/story/lvEnNevhjm_1Ba3EhNpvTQ).** The lemniscate sine's derivatives at zero, and how many times each prime divides the one the slider picks. |
| ![An owl's throat, glandular stomach, gizzard and intestine, with a swallowed mouse in the gizzard and a timeline from the meal to the coughed-up pellet](docs/images/owl-pellet.png) | ![A pan of soft scrambled eggs over a low flame, with a heat slider](docs/images/scrambled-eggs.png)                                                                                                 |
| **[How an owl makes a pellet](https://vizmode.ai/story/_mE4iPDtbC8FgWuk0fW8fA).** The swallowed mouse sits in the gizzard while a timeline marks how long since the meal.             | **Soft scrambled eggs.** Drag the heat slider and the curds, the flame and the label change together.                                                                                                |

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

**Claude Code.** Inside this repository, `.mcp.json` already registers the local server, so `claude` picks it up when you start it here. To use it from any directory, register it once, from the clone:

```sh
claude mcp add --scope user vizmode \
  -e ELEVENLABS_API_KEY="$ELEVENLABS_API_KEY" \
  -- node "$PWD/packages/host-local/src/cli.ts" serve
```

Then ask Claude to explain something with VizMode. The first beat opens a browser window, which follows the conversation as it goes.

**Claude Desktop.** Add the server to `claude_desktop_config.json` (Settings → Developer → Edit Config), then restart Claude Desktop:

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

The AI writes a beat as JSON: lines of narration, and steps tied to words in those lines ("add the arrow at _downhill_"). Steps never name seconds. The server voices the lines, and the beat's timing is resolved against the real audio, so a change lands on the word it belongs to.

![A beat's two lines of narration, word by word over their audio, with each step pinned to the word it starts on: add bowl on "The", animate on "downhill", pulse ball on "smaller"](docs/images/beat-timing.png)

_From [How a VizMode beat is timed, checked and committed](https://vizmode.ai/story/7TfCDQ2gbItvv1YFgtMwOw), in the series [How VizMode works](https://vizmode.ai/series/vCWSUbjxoRQsAkeJH4Rv9Q)._

A beat can also play notes on its words, and a Tone node sounds a pitch that follows a slider or an animation, for intervals, chords, beating and the like. One small synthesizer writes the samples, so the viewer, the exported video and the exported page sound the same.

A scene is a tree of nodes with stable ids, placed by relations ("beside the plot", "inside the cell") rather than coordinates. The AI can also write its own components in TypeScript, as part of a beat. Every beat is checked before it is committed: one that would draw a broken state is rejected whole, with errors that name the node, the property and the line. Lints catch text overlapping shapes, labels off the frame, and arrows through boxes.

Sessions are stored on disk under `~/.vizmode/sessions/`. A session reopens by name, so a conversation resumed later continues its scene.

## Exporting a story

A story exports as a web page or a video. As a web page, it is one HTML file that plays the whole story, with its voice, captions, chapters and interactive controls, and needs no server: open it from disk or put it on any static host. As a video, it is an MP4 of every turn in sequence as the viewer plays it, narrated, with captions as a track the player can turn on.

Press Download in the browser window's player bar, ask the AI to export the story, or use the CLI:

```sh
node packages/host-local/src/cli.ts export html -o story.html -s <session>
node packages/host-local/src/cli.ts export video -o story.mp4 -s <session>
```

`--captions burn` draws the captions into the picture instead, and `--captions off` leaves them out. A video is 1920×1080 at 30 fps unless `--width` and `--fps` say otherwise. It needs [ffmpeg](https://ffmpeg.org/download.html) (`brew install ffmpeg` on macOS).

Paste a link to a story shared on [vizmode.ai](https://vizmode.ai) and the AI starts a new story as a copy of it, yours to change.

## Settings

| Variable                  | Effect                                                                                                                                                                                               |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ELEVENLABS_API_KEY`      | Turns on narration. Read only by the server; never sent to a viewer.                                                                                                                                 |
| `VIZMODE_VOICE`           | The voice a story is told in when it names none of its own, by its key in VizMode's voice catalog (`packages/core/src/voices.ts`); `elise` unless this says otherwise.                               |
| `VIZMODE_TTS=off`         | Silences speech even with a key.                                                                                                                                                                     |
| `VIZMODE_TTS_CONCURRENCY` | How many speech requests the server has open at once (default 5). ElevenLabs allows more or fewer at once by plan and model; more wait their turn, and a request refused as one too many is retried. |
| `VIZMODE_HOME`            | Moves the sessions directory.                                                                                                                                                                        |
| `VIZMODE_SITE`            | Where a story copied from a link comes from: `https://vizmode.ai` unless this says otherwise, for a site you run yourself (https, or http on this computer).                                         |

## Development

```sh
pnpm build                             # the viewer, the hosted Workers and the site
pnpm check && pnpm lint && pnpm test   # types, lint, unit tests
pnpm e2e:browsers                      # once: Playwright's own Chromium and WebKit
pnpm e2e                               # the live loop and the hosted service in those browsers
```

The end-to-end tests launch Playwright's Chromium and WebKit through `packages/host-local/e2e/launch.ts`, never a browser installed on your computer. No test calls ElevenLabs or Anthropic: the tests speak through a fake voice or recorded narration, behind a guard that fails on any connection off the machine. CI (`.github/workflows`) runs build, check, lint, test and a deploy dry run on every push, and the browser tests on main and nightly; `notebooks/ci.md` says why.

The workspace has eight packages. The hosted service wraps the same core as the local server, and never forks its logic.

- `scene`: the scene model, layout, components, and the player that schedules beats against narration. It runs in both Node and the browser.
- `core`: sessions, beat validation and commit, narration, the MCP tools, and the guides that teach the AI to use them.
- `viewer`: the player in the browser, both the standalone window and the in-chat MCP App.
- `ui`: the design system: tokens, components as CSS that needs no script, and the same components in React on Radix.
- `host-local`: the local server, the CLI, storage, and rasterizing for the AI's own look at a frame.
- `mcp`: the hosted MCP app at `mcp.vizmode.ai`, a Cloudflare Worker: the endpoint, explainers as Durable Objects, and engine jobs in Dynamic Workers.
- `auth`: the hosted service's authorization server: MCP authorization, sign-in with Google and GitHub, and auto-connect.
- `site`: vizmode.ai, in Astro on Cloudflare Workers: the home page, the gallery, story pages, a person's own stories, and the privacy and terms pages.

To drive a local session by hand, without an AI, use the CLI: `node packages/host-local/src/cli.ts beat`, `frame`, `film`, `snapshot` and others.

`STATUS.md`, `PLAN.md` and `notebooks/` are the project's working record: where things stand, what is intended and why, and the measurements behind each decision.

## Security

To report a vulnerability, use GitHub's [private vulnerability reporting](https://github.com/vizmode/vizmode/security/advisories/new) for this repository: the Security tab, then Report a vulnerability. Please don't open a public issue for it.

## License

[MIT](LICENSE)
