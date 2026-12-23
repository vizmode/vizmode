import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { suite, test } from "node:test";
import { draw, issues, labelsAstray } from "./drawn.ts";
import { markBox } from "../src/mark.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import {
  ANT,
  FIRST_HOME,
  LATEST,
  LENGTHS,
  SEARCH,
  TRAIL_BOUNDS,
  worked,
} from "../src/ant-trail.ts";

const spec = (name: string): unknown =>
  (
    JSON.parse(
      readFileSync(
        new URL(`../rigs/specs/${name}.json`, import.meta.url),
        "utf8",
      ),
    ) as { build: unknown }
  ).build;

const LEG = { trail: 0.5, short: 0.5, long: 1 };

/** Fed ants home by each of two ways between two times. */
function home(from: number, to: number) {
  const { ants } = worked(to, Infinity, 2);
  const out = { trail: 0, short: 0, long: 0 };
  for (const a of ants) {
    const back = a.left + LEG[a.out] + LEG[a.back];
    if (a.fed && back > from && back <= to) {
      out[a.back] += 1;
    }
  }
  return out;
}

/** The ants out on one way at a time, the first among them. */
const outAt = (time: number, gone = Infinity): number =>
  worked(time, gone, 1).ants.filter(
    (a) => a.left <= time && time - a.left <= (a.first ? FIRST_HOME : 1),
  ).length;

void suite(
  "how ants tell each other where the food is: a scent trail laid by fed ants on their way home, followed, and fading",
  () => {
    void test("the ant is the library's Argentine ant, as it builds it", () => {
      assert.deepEqual(ANT, spec("argentine_ant"));
    });

    void test("one ant searches first, marking its way faintly, and more coming home fed; the others follow, and the trail grows", () => {
      // Until the first ant is home, it is out alone, marking its way
      // out a little and its way home with food more.
      for (const t of [0.5, 1, 1.4, 1.9]) {
        assert.equal(worked(t, Infinity, 1).ants.length, 1, `${t}`);
      }
      const out = worked(SEARCH, Infinity, 1).scent.trail;
      assert.ok(out > 0);
      assert.ok(worked(FIRST_HOME, Infinity, 1).scent.trail > 5 * out);
      // Then the others follow, more as the trail grows.
      let before = 0;
      for (const t of [4, 8, 12, 16]) {
        const s = worked(t, Infinity, 1).scent.trail;
        assert.ok(s > before, `${t}`);
        before = s;
      }
      assert.ok(outAt(4) < outAt(14));
    });

    void test("once the food is gone, no ant comes home fed to renew the trail: it fades, and fewer follow it", () => {
      const gone = 20;
      const at = (t: number) => worked(t, gone, 1).scent.trail;
      let before = at(gone + 1);
      for (const t of [24, 28, 32, 36, LATEST]) {
        assert.ok(at(t) < before, `${t}`);
        before = at(t);
      }
      assert.ok(at(LATEST) < 0.1 * at(gone));
      assert.ok(outAt(38, gone) < outAt(18, gone) / 2);
    });

    void test("every ant marks its way out, and its way home only if it found food", () => {
      // With the food gone from the start, only the ways out are marked.
      const none = worked(10, 0, 2).scent;
      const fed = worked(10, Infinity, 2).scent;
      assert.ok(none.short + none.long > 0);
      assert.ok(fed.short + fed.long > 5 * (none.short + none.long));
    });

    void test("of two ways, the longer is twice the shorter, and the shorter's scent passes it as more come home by it", () => {
      assert.ok(Math.abs(LENGTHS.long / LENGTHS.short - 2) < 1e-6);
      for (const t of [5, 10, 15]) {
        const { scent } = worked(t, Infinity, 2);
        const came = home(t - 3, t);
        assert.ok(scent.short > scent.long, `${t}`);
        assert.ok(came.short > came.long, `${t}`);
      }
      let most = 0;
      for (let t = 0; t <= 20; t += 0.5) {
        most = Math.max(most, worked(t, Infinity, 2).scent.long);
      }
      assert.ok(worked(20, Infinity, 2).scent.long < most / 2);
    });

    void test("draws within its bounds, and every label on its part, on one way and two, as time goes on", () => {
      for (const ways of [1, 2]) {
        for (const time of [0, 0.75, 1.75, 2, 3, 7.5, 15, 22, 30, LATEST]) {
          for (const gone of [undefined, 20]) {
            const props =
              gone === undefined ? { ways, time } : { ways, time, gone };
            const f = draw("AntTrail", props);
            assert.deepEqual(issues(f), [], `${ways} ${time} ${gone}`);
            for (const m of f.marks) {
              const q = markBox(m);
              assert.ok(
                q.x0 >= TRAIL_BOUNDS[0] - 1e-6 &&
                  q.x1 <= TRAIL_BOUNDS[2] + 1e-6 &&
                  q.y0 >= TRAIL_BOUNDS[1] - 1e-6 &&
                  q.y1 <= TRAIL_BOUNDS[3] + 1e-6,
                `${ways} ${time} ${m.key}`,
              );
            }
            assert.deepEqual(labelsAstray("AntTrail", 0, props), []);
          }
        }
      }
    });

    void test("a time or a count of ways outside the course is refused by name, and a part not drawn says which prop draws it", () => {
      for (const time of [-1, LATEST + 1]) {
        const [said = ""] = issues(draw("AntTrail", { time }));
        assert.match(said, /"time" counts round trips/);
      }
      const [said = ""] = issues(draw("AntTrail", { ways: 3 }));
      assert.match(said, /"ways" is 1/);
      const c = STANDARD_COMPONENTS.get("AntTrail")!;
      const at = (props: Record<string, unknown>) =>
        c.absent!(c.props.parse(props), {} as never);
      const rest = at({});
      for (const part of ["scent", "foragers", "shorter", "longer"]) {
        assert.match(rest[part] ?? "", /"(time|ways)"/, part);
      }
      assert.match(at({ ways: 2 }).scout ?? "", /"ways"/);
      assert.match(at({ time: 30, gone: 20 }).food ?? "", /"gone"/);
      const f = draw("AntTrail", { time: 30, gone: 20 });
      assert.equal(
        f.marks.some((m) => m.key.includes("/food/") && m.opacity > 0),
        false,
      );
    });
  },
);
