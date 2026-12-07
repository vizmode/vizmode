/**
 * The person's captions and sound: kept where a page can keep them,
 * carried between a story's frame and the page around it as exactly
 * one shape, and captions shown whatever the choice when nothing of the
 * story can be heard.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { StoryBundle } from "@vizmode/core/story";
import type { ViewerMessage } from "@vizmode/core";
import {
  DEFAULT_PREFS,
  PREFS_KEY,
  loadPrefs,
  prefsMessage,
  readPrefsMessage,
  savePrefs,
} from "../src/prefs.ts";
import type { Prefs } from "../src/prefs.ts";
import { StaticSource } from "../src/static-source.ts";
import { INITIAL, captionShown, captionsForced } from "../src/ui/store.ts";
import type { UiState } from "../src/ui/store.ts";

/** Storage in memory, as a page's localStorage. */
function memory(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
    key: () => null,
    get length() {
      return m.size;
    },
  };
}

void suite("viewer prefs", () => {
  void test("captions on and sound on until the person says otherwise", () => {
    assert.deepEqual(
      loadPrefs(() => memory()),
      {
        captionsOn: true,
        muted: false,
      },
    );
  });

  void test("a choice of captions off is kept and read back", () => {
    const s = memory();
    savePrefs(() => s, { captionsOn: false, muted: false });
    assert.deepEqual(
      loadPrefs(() => s),
      { captionsOn: false, muted: false },
    );
  });

  void test("a page with no storage, as a sandboxed frame, takes the defaults", () => {
    const refused = (): Storage => {
      throw new DOMException("denied", "SecurityError");
    };
    assert.deepEqual(loadPrefs(refused), DEFAULT_PREFS);
    savePrefs(refused, { captionsOn: false, muted: true });
  });

  void test("what storage holds is read a setting at a time", () => {
    const s = memory();
    s.setItem(PREFS_KEY, '{"captionsOn": false, "muted": "yes"}');
    assert.deepEqual(
      loadPrefs(() => s),
      { captionsOn: false, muted: false },
    );
    s.setItem(PREFS_KEY, "not json");
    assert.deepEqual(
      loadPrefs(() => s),
      DEFAULT_PREFS,
    );
    s.setItem(PREFS_KEY, "null");
    assert.deepEqual(
      loadPrefs(() => s),
      DEFAULT_PREFS,
    );
  });

  void test("a prefs message crosses as exactly two booleans", () => {
    const sent = prefsMessage({ captionsOn: false, muted: true });
    assert.deepEqual(sent, {
      vizmode: "prefs",
      captionsOn: false,
      muted: true,
    });
    assert.deepEqual(readPrefsMessage(sent), {
      captionsOn: false,
      muted: true,
    });
    for (const bad of [
      null,
      "prefs",
      42,
      { vizmode: "prefs", captionsOn: false },
      { vizmode: "prefs", captionsOn: "false", muted: true },
      { vizmode: "prefs", captionsOn: false, muted: 0 },
      { vizmode: "painted", captionsOn: false, muted: true },
      { vizmode: "prefs", captionsOn: false, muted: true, url: "x" },
      [false, true],
    ]) {
      assert.equal(readPrefsMessage(bad), null, JSON.stringify(bad));
    }
  });
});

void suite("a story page's prefs, kept by the page around it", () => {
  const story = {
    beats: [],
    libraries: [],
    audio: {},
  } as unknown as StoryBundle;

  void test("a change goes to the keeper, and only a prefs change", () => {
    const sent: Prefs[] = [];
    const source = new StaticSource(story, [], {
      send: (p) => sent.push(p),
      listen: () => undefined,
    });
    source.send({ kind: "prefs", beat: "", captionsOn: false, muted: true });
    source.send({ kind: "play", beat: "b1" });
    source.send({ kind: "prefs", beat: "" });
    assert.deepEqual(sent, [{ captionsOn: false, muted: true }]);
  });

  void test("what the keeper says reaches the viewer as a prefs message", () => {
    let say: ((p: Prefs) => void) | undefined;
    const source = new StaticSource(story, [], {
      send: () => undefined,
      listen: (on) => (say = on),
    });
    const heard: ViewerMessage[] = [];
    source.listen(
      (m) => heard.push(m),
      () => undefined,
    );
    say?.({ captionsOn: false, muted: false });
    assert.deepEqual(heard, [
      { type: "prefs", captionsOn: false, muted: false },
    ]);
  });

  void test("opened alone, with no keeper, nothing is sent or heard", () => {
    const source = new StaticSource(story);
    source.send({ kind: "prefs", beat: "", captionsOn: false, muted: true });
    source.listen(
      () => assert.fail("nothing arrives"),
      () => undefined,
    );
  });
});

void suite("when captions show", () => {
  const caption = { text: "A line.", word: 0 };
  const state = (patch: Partial<UiState>): UiState => ({
    ...INITIAL,
    caption,
    ...patch,
  });

  void test("as the person chose, while there is a voice to hear", () => {
    assert.equal(captionShown(state({ captionsOn: true })), true);
    assert.equal(captionShown(state({ captionsOn: false })), false);
    assert.equal(captionsForced(state({ captionsOn: false })), null);
  });

  void test("whatever the choice, when the story has no voice", () => {
    const s = state({ captionsOn: false, speech: false });
    assert.equal(captionShown(s), true);
    assert.equal(captionsForced(s), "silent");
  });

  void test("whatever the choice, while the player is muted", () => {
    const s = state({ captionsOn: false, muted: true });
    assert.equal(captionShown(s), true);
    assert.equal(captionsForced(s), "muted");
  });

  void test("for a line with no voice of its own", () => {
    const s = state({
      captionsOn: false,
      caption: { ...caption, silent: true },
    });
    assert.equal(captionShown(s), true);
    assert.equal(captionsForced(s), null, "the choice stands for the rest");
  });

  void test("never with nothing being said", () => {
    assert.equal(captionShown(state({ caption: null, speech: false })), false);
  });
});
