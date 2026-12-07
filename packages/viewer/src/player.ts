/**
 * The site's player: the view every page of VizMode's site frames, for
 * a story, an embed, a session followed live, or a video (relayed.ts).
 * It is the view in Claude (shell.ts) without the MCP App, which only
 * a host like Claude talks to, and with its fonts and MathJax kept
 * apart as chunks (vite.player.config.ts). Framed without `#relay`, it
 * shows nothing.
 */

import "./frame.css";
import { paramsOf, startRelayedView } from "./relayed.ts";
import "./ui/style.ts";

const query = paramsOf(location);
if (query.has("relay")) {
  startRelayedView(query);
}
