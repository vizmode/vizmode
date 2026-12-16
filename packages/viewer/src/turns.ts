/**
 * How the searches a picture needs share a page (scene's steps.ts): each
 * slice of one is a task of its own, and between two the browser draws,
 * scrolls and hears the reader. A message is such a task, which a
 * browser neither holds back for a few milliseconds, as it does a timer
 * set from a timer, nor to once a second in a page out of sight.
 */

import type { Turns } from "@vizmode/scene";

/** Turns taken with the page. */
export function pageTurns(): Turns {
  const { port1, port2 } = new MessageChannel();
  const waiting: (() => void)[] = [];
  port1.onmessage = () => {
    waiting.shift()?.();
  };
  return {
    now: () => performance.now(),
    next: () =>
      new Promise((resolve) => {
        waiting.push(resolve);
        port2.postMessage(null);
      }),
  };
}
