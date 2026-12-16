/**
 * The player's Share on a story's page: whether a Share is the press
 * that just closed the page's sheet, which leaves it closed, or a new
 * press, which opens it; whether the focus going into the player
 * closes the sheet, in each order the browser may deliver the two; where
 * the focus goes as a sheet closes; and a sheet keeping the focus that
 * its opening press moved into the player late (share-asked.ts).
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Focus } from "../src/share-asked.ts";
import {
  PlayerSheet,
  backToPlayer,
  keepInSheet,
  samePress,
} from "../src/share-asked.ts";

/** A time, in ms since the Unix epoch. */
const CLOSED = 1_800_000_000_000;

void suite(
  "a Share from the player, after a press there closed the sheet",
  () => {
    void test("a press that began before the sheet closed is that press, however late its word comes", () => {
      for (const late of [0, 30, 500, 800, 5000]) {
        assert.equal(
          samePress(CLOSED - 40, CLOSED, CLOSED + late),
          true,
          `${late} ms late`,
        );
      }
    });

    void test("the two clocks may read up to 100 ms apart", () => {
      assert.equal(samePress(CLOSED + 100, CLOSED, CLOSED + 900), true);
      assert.equal(samePress(CLOSED + 101, CLOSED, CLOSED + 900), false);
    });

    void test("a press that began after the sheet closed opens it, however soon", () => {
      assert.equal(samePress(CLOSED + 300, CLOSED, CLOSED + 310), false);
      assert.equal(samePress(CLOSED + 60_000, CLOSED, CLOSED + 60_010), false);
    });

    void test("a sheet no press in the player closed opens", () => {
      assert.equal(samePress(CLOSED, -Infinity, CLOSED + 10), false);
      assert.equal(samePress(undefined, -Infinity, CLOSED + 10), false);
    });

    void test("a player that doesn't say when its press began is judged by how soon its word came", () => {
      assert.equal(samePress(undefined, CLOSED, CLOSED + 499), true);
      assert.equal(samePress(undefined, CLOSED, CLOSED + 500), false);
    });
  },
);

/** The focus in the page itself, and in the player's frame. */
const PAGE: Focus = { page: true, player: false };
const PLAYER: Focus = { page: false, player: true };

/**
 * A sheet whose state is drawn at once, as soon as it is set: the
 * soonest the page can draw it, and so the hardest case for a blur
 * that settles after the Share.
 */
function sheetAt(t: { now: number }): {
  sheet: PlayerSheet;
  open: () => boolean;
} {
  let open = false;
  const sheet = new PlayerSheet(
    {
      open: () => open,
      set: (to) => {
        open = to;
      },
    },
    () => t.now,
  );
  return { sheet, open: () => open };
}

void suite(
  "the focus going into the player, and its Share, in each order",
  () => {
    void test("a press in the player closes the open sheet", () => {
      const t = { now: CLOSED };
      const { sheet, open } = sheetAt(t);
      assert.equal(sheet.asked(CLOSED - 50, PLAYER), true);
      // The sheet took the focus; a press in the player moves it there.
      t.now += 2000;
      sheet.left()(PLAYER);
      assert.equal(open(), false);
    });

    void test("the opening press's blur, heard before its Share but settled after it, leaves the sheet open", () => {
      // On a busy machine: the blur is heard, the Share's word comes and
      // opens the sheet, and only then does the blur's check run.
      const t = { now: CLOSED };
      const { sheet, open } = sheetAt(t);
      const settled = sheet.left();
      assert.equal(sheet.asked(CLOSED - 20, PLAYER), true);
      settled(PLAYER);
      assert.equal(open(), true);
      // The next press in the player closes it.
      t.now += 2000;
      sheet.left()(PLAYER);
      assert.equal(open(), false);
    });

    void test("the opening press's blur, heard and settled before its Share, leaves it to open", () => {
      const t = { now: CLOSED };
      const { sheet, open } = sheetAt(t);
      sheet.left()(PLAYER);
      assert.equal(sheet.asked(CLOSED - 20, PLAYER), true);
      assert.equal(open(), true);
    });

    void test("the opening press's blur, heard after its Share, leaves the sheet open, and the next press closes it", () => {
      const t = { now: CLOSED };
      const { sheet, open } = sheetAt(t);
      assert.equal(sheet.asked(CLOSED - 20, PAGE), true);
      sheet.left()(PLAYER);
      assert.equal(open(), true);
      t.now += 2000;
      sheet.left()(PLAYER);
      assert.equal(open(), false);
    });

    void test("a sheet opened with the player's frame focused closes at the first press there", () => {
      const t = { now: CLOSED };
      const { sheet, open } = sheetAt(t);
      assert.equal(sheet.asked(CLOSED - 20, PLAYER), true);
      t.now += 2000;
      sheet.left()(PLAYER);
      assert.equal(open(), false);
    });

    void test("the focus leaving for anywhere but the player leaves the sheet open", () => {
      const t = { now: CLOSED };
      const { sheet, open } = sheetAt(t);
      assert.equal(sheet.asked(CLOSED - 20, PLAYER), true);
      sheet.left()({ page: false, player: false });
      assert.equal(open(), true);
    });

    void test("the Share of the press that closed the sheet leaves it closed; a later one opens it", () => {
      const t = { now: CLOSED };
      const { sheet, open } = sheetAt(t);
      assert.equal(sheet.asked(CLOSED - 5000, PLAYER), true);
      sheet.left()(PLAYER);
      assert.equal(open(), false);
      // Its word, late: the press began before the sheet closed.
      t.now += 700;
      assert.equal(sheet.asked(CLOSED - 40, PLAYER), false);
      assert.equal(open(), false);
      assert.equal(sheet.asked(CLOSED + 600, PLAYER), true);
      assert.equal(open(), true);
    });

    void test("a Share while the sheet is open closes it", () => {
      const t = { now: CLOSED };
      const { sheet, open } = sheetAt(t);
      assert.equal(sheet.asked(CLOSED - 20, PAGE), true);
      assert.equal(sheet.asked(CLOSED + 900, PAGE), false);
      assert.equal(open(), false);
    });
  },
);

/**
 * A story's page as backToPlayer sees it: its player's frame, which
 * counts the times the page focuses it, and where the focus is.
 */
function storyPage(): {
  frame: { focused: number; focus(): void };
  /** A control in an open sheet, which counts the times it is focused. */
  control: { focused: number; focus(): void };
  focusIn(where: "page" | "player" | "sheet"): void;
  restore(): void;
} {
  const body = { closest: () => null };
  const control = {
    focused: 0,
    closest: (selector: string) => (selector === '[role="dialog"]' ? {} : null),
    focus() {
      control.focused++;
      page.activeElement = control;
    },
  };
  const frame = {
    focused: 0,
    focus() {
      frame.focused++;
      page.activeElement = frame;
    },
  };
  const page = {
    activeElement: body as unknown,
    hasFocus: () => true,
    querySelector: (selector: string) =>
      selector === "[data-shares] iframe" ? frame : null,
  };
  const g = globalThis as { document?: unknown };
  const before = g.document;
  g.document = page;
  return {
    frame,
    // The page's own document has the focus, or the player's frame
    // does, as the page's `activeElement` says either.
    control,
    focusIn: (where) => {
      page.activeElement =
        where === "player" ? frame : where === "sheet" ? control : body;
    },
    restore: () => {
      g.document = before;
    },
  };
}

void suite("the focus, back into the player as a sheet closes", () => {
  void test("a sheet closed from the page, its focus gone with it, gives the focus back to the player", () => {
    const p = storyPage();
    try {
      p.focusIn("page");
      backToPlayer();
      assert.equal(p.frame.focused, 1);
    } finally {
      p.restore();
    }
  });

  void test("a press in the player before the sheet's hand-back keeps the focus where it put it", () => {
    // The sheet has gone and handed back nothing yet (Radix's hand-back
    // runs a task later); a press on the captions button puts the focus
    // in the player; then the hand-back runs.
    const p = storyPage();
    try {
      p.focusIn("page");
      p.focusIn("player");
      backToPlayer();
      assert.equal(p.frame.focused, 0, "the frame is not focused again");
    } finally {
      p.restore();
    }
  });
});

void suite(
  "the focus a sheet's opening press moves into the player late",
  () => {
    void test("the sheet took the focus, then the press's focus reached the player: it comes back to the sheet", () => {
      // In Chromium, the press on the player's button focuses it in the
      // frame, its word opens the page's sheet, which focuses its Close,
      // and only then does the browser settle the frame's focus: the
      // page's own focus moves from the Close to the frame, and then its
      // window blurs.
      const p = storyPage();
      try {
        p.focusIn("sheet");
        p.focusIn("player");
        const settled = keepInSheet(p.control as unknown as Element);
        settled();
        assert.equal(p.control.focused, 1);
      } finally {
        p.restore();
      }
    });

    void test("the focus leaving for another window, or from the page itself, stays where it went", () => {
      const p = storyPage();
      try {
        p.focusIn("sheet");
        const away = keepInSheet(null);
        away();
        assert.equal(p.control.focused, 0, "another window");
        p.focusIn("player");
        const settled = keepInSheet(null);
        settled();
        assert.equal(p.control.focused, 0, "from no sheet");
      } finally {
        p.restore();
      }
    });

    void test("the Share sheet asks for it only when its own opening press moved the focus", () => {
      const t = { now: CLOSED };
      const { sheet } = sheetAt(t);
      // Heard after its Share: the page had the focus as the sheet opened.
      assert.equal(sheet.asked(CLOSED - 20, PAGE), true);
      assert.equal(sheet.left()(PLAYER), true);
      // A later press in the player closes it, and asks for nothing.
      t.now += 2000;
      assert.equal(sheet.left()(PLAYER), false);
    });
  },
);
