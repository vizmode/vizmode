/**
 * What a beat written loosely but plainly is taken to mean (tolerate.ts):
 * a null citation on a line or an added node cites nothing; on a set it
 * still takes one away.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { tolerated } from "../src/tolerate.ts";

void suite("a beat written loosely", () => {
  void test("a null cite or confidence on a line or an added node is left out", () => {
    const beat = {
      script: [
        { say: "A line.", cite: null, confidence: null },
        { add: { id: "a", use: "Dot", cite: null } },
        {
          add: [
            { id: "b", use: "Dot" },
            { id: "c", use: "Dot", confidence: null },
          ],
        },
        { set: "a", cite: null },
      ],
    };
    assert.deepEqual(tolerated(beat), {
      script: [
        { say: "A line." },
        { add: { id: "a", use: "Dot" } },
        {
          add: [
            { id: "b", use: "Dot" },
            { id: "c", use: "Dot" },
          ],
        },
        { set: "a", cite: null },
      ],
    });
  });

  void test("a line at its start, a play's over and at, and one node's place on its step are written exactly; what else could mean otherwise is left", () => {
    assert.deepEqual(
      tolerated({
        script: [
          { say: "A line.", at: "start" },
          { say: "Another.", at: "word" },
          { play: { notes: ["C4"], over: "line", at: "chord" } },
          { play: { notes: ["E4"], over: "line" }, over: "word" },
          { add: { id: "a", use: "Dot" }, place: { at: "left" } },
          { add: [{ id: "b", use: "Dot" }], place: { at: "left" } },
          {
            add: [
              { id: "c", use: "Dot" },
              { id: "d", use: "Dot" },
            ],
            place: { at: "left" },
          },
          {
            add: { id: "e", use: "Dot", place: { at: "top" } },
            place: { at: "left" },
          },
        ],
      }),
      {
        script: [
          { say: "A line." },
          { say: "Another.", at: "word" },
          { play: { notes: ["C4"] }, over: "line", at: "chord" },
          { play: { notes: ["E4"], over: "line" }, over: "word" },
          { add: { id: "a", use: "Dot", place: { at: "left" } } },
          { add: [{ id: "b", use: "Dot", place: { at: "left" } }] },
          {
            add: [
              { id: "c", use: "Dot" },
              { id: "d", use: "Dot" },
            ],
            place: { at: "left" },
          },
          {
            add: { id: "e", use: "Dot", place: { at: "top" } },
            place: { at: "left" },
          },
        ],
      },
    );
  });

  void test("each beat of a list is taken so, and a beat written exactly comes back as it is", () => {
    const exact = { script: [{ say: "A line.", cite: "festinger" }] };
    assert.equal(tolerated(exact), exact);
    assert.deepEqual(
      tolerated({
        beats: [{ script: [{ say: "x", cite: null }] }, { remove: "b2" }],
      }),
      { beats: [{ script: [{ say: "x" }] }, { remove: "b2" }] },
    );
    assert.equal(tolerated("not a beat"), "not a beat");
  });
});
