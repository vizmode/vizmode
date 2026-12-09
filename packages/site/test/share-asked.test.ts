/**
 * The player's Share on a story's page: whether a Share is the press
 * that just closed the page's sheet, which leaves it closed, or a new
 * press, which opens it (share-asked.ts).
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { samePress } from "../src/share-asked.ts";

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
