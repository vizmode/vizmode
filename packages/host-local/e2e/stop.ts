/**
 * Ends a `vizmode serve` a test started over stdio, at once.
 *
 * The SDK's `close()` ends the server's input and waits 2 s for it to
 * exit, then sends SIGTERM. The local server doesn't exit when its input
 * ends (its web server and the viewers' sockets keep it running), so
 * every close waited out those 2 s, about a minute a run in app.e2e.ts
 * and another in live.e2e.ts. This sends the same SIGTERM first, so the
 * close returns as the server exits. Only the test's own child is
 * signalled, by the pid its transport holds.
 */

import type { Client } from "@modelcontextprotocol/client";
import type { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

export async function stop(client: Client): Promise<void> {
  const pid = (client.transport as StdioClientTransport | undefined)?.pid;
  // Closing first, so the close is listening when the server exits.
  const closed = client.close();
  if (pid !== null && pid !== undefined) {
    try {
      process.kill(pid, "SIGTERM");
    } catch {
      // Gone already.
    }
  }
  await closed;
}
