/**
 * A bony fish cut down its middle (notebooks/assets.md, "A bony fish
 * cut open"): what Fish's `section` draws inside a fish with gill
 * covers, in the frame the shark's cut uses (fish-cut.ts).
 *
 * Along the top run the skull round the brain and the backbone with its
 * spines, the spinal cord above it and the kidneys under it. Under them
 * lies the swim bladder, the gas-filled sac a shark has none of, joined
 * to the gullet by a duct; and under that, the gut. Four gill arches
 * stand under the gill cover, and the heart a little behind and below
 * them, its chambers in an S in the order the blood takes. The liver is
 * at the front of the belly. What the gut is differs by kind, so the
 * build says it: a salmon's stomach bends back to a ring of blind
 * fingers, the pyloric caeca, and a short intestine; a carp has no
 * stomach, only a long intestine in folds, and its swim bladder is
 * pinched into two.
 */

import type { Element } from "./draw.ts";
import { group, path } from "./draw.ts";
import type { CutFrame } from "./fish-cut.ts";
import { bend, CUT, flat, oval, smooth, stroke, tube } from "./fish-cut.ts";
import type { Vec } from "./geometry.ts";
import { lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";

/** What differs inside one bony fish and another. */
export interface Insides {
  /** A stomach, with the pyloric caeca behind it; or none, a carp's. */
  readonly stomach: boolean;
  /** The swim bladder's chambers. */
  readonly chambers: 1 | 2;
}

/** The tissues a shark's cut has none of. */
const BONY = {
  bone: "#d9c894",
  joint: "#a08e5c",
  bladder: "#dfe7ea",
  bladderEdge: "#a9b8bf",
  duct: "#7f97a3",
  liver: "#9a4a38",
  caeca: "#dd9a6c",
  caecaFar: "#c98355",
  gonad: "#e59a5a",
} as const;

/** What the cut draws, clipped to the body, from the skin in. */
export function bonySectionOf(
  f: CutFrame,
  vent: number,
  inner: Insides,
): Element[] {
  const { S, D, hl, at } = f;
  const pen = 0.016;
  const inside: Element[] = [flat("muscle", f.face, CUT.muscle)];
  const myo: Element[] = [];
  for (let i = 0, t = hl * 1.05; t < 0.97; i++, t += 0.045) {
    myo.push(
      stroke(
        `m${i}`,
        [
          at(t + 0.03, 0.95),
          at(t, 0.6),
          at(t + 0.018, 0.25),
          at(t, -0.2),
          at(t + 0.03, -0.95),
        ],
        CUT.myomere,
        pen * 0.7,
      ),
    );
  }
  inside.push(group({ key: "myomeres" }, myo));

  // The body cavity, behind the heart, down to the vent.
  const front = hl * 1.1;
  const c = (u: number): number => lerp(front, vent, u);
  const roof = (u: number): number => 0.26 - 0.3 * libm.pow(u, 3);
  const cavity: Vec[] = [];
  for (let i = 0; i <= 24; i++) {
    cavity.push(at(c(i / 24), roof(i / 24)));
  }
  for (let i = 24; i >= 0; i--) {
    cavity.push(at(c(i / 24), -0.9));
  }
  inside.push(smooth("bodyCavity", cavity, CUT.cavity));

  // The mouth and throat, back to the gullet, and the four gill arches.
  const throat: Vec[] = [];
  for (let i = 0; i <= 16; i++) {
    const u = i / 16;
    throat.push(at(lerp(0.02, hl * 1.12, u), lerp(-0.02, 0.0, u)));
  }
  for (let i = 16; i >= 0; i--) {
    const u = i / 16;
    throat.push(
      at(
        lerp(0.02, hl * 1.12, u),
        lerp(-0.1, -0.14, u) - 0.5 * libm.sin(Math.PI * u) * u,
      ),
    );
  }
  inside.push(smooth("pharynx", throat, CUT.pharynx));
  const arches: Element[] = [];
  const combs: Element[] = [];
  for (let i = 0; i < 4; i++) {
    const t = hl * (0.6 + 0.1 * i);
    const low = -0.62 + 0.04 * i;
    const bar = bend(
      at(t + 0.1 * hl, -0.02),
      at(t - 0.02 * hl, -0.32),
      at(t - 0.04 * hl, low),
      12,
    );
    const teeth = bar.flatMap((p, j) =>
      j > 0 && j < bar.length - 1
        ? P.polyline([p, [p[0] - 0.085 * hl * S, p[1] - 0.04 * D] as Vec])
        : [],
    );
    combs.push(
      path(teeth, {
        key: `gill${i}`,
        color: CUT.gill,
        width: 0,
        pen: pen * 1.3,
        cap: "round",
      }),
    );
    arches.push(stroke(`arch${i}`, bar, BONY.bone, pen * 1.8));
  }
  inside.push(group({ key: "gillFilaments" }, combs));
  inside.push(group({ key: "gillArches" }, arches));

  // The heart, a little behind and below the gills: blood comes into
  // the sinus venosus, up into the atrium, down into the ventricle and
  // out forward through the bulbus arteriosus to the gills.
  const r = 0.17 * D;
  const hx = (u: number): number => lerp(hl * 0.82, hl * 1.1, u);
  const ventricle = at(hx(0.5), -0.76);
  const out = at(hx(0), -0.68);
  inside.push(
    stroke(
      "ventralAorta",
      bend(out, at(hl * 0.72, -0.66), at(hl * 0.56, -0.6), 8),
      CUT.venous,
      pen * 1.6,
    ),
    group({ key: "heart" }, [
      smooth(
        "sinusVenosus",
        oval(at(hx(1), -0.66), 0.42 * r, 0.5 * r, 10),
        CUT.sinus,
      ),
      smooth(
        "atrium",
        oval(at(hx(0.72), -0.56), 0.8 * r, 0.55 * r, -8),
        CUT.atrium,
      ),
      flat(
        "bulbusArteriosus",
        tube(
          bend(ventricle, at(hx(0.2), -0.78), out, 8),
          (i) => lerp(0.5, 0.2, i / 8) * r,
        ),
        CUT.conus,
      ),
      smooth(
        "ventricle",
        oval(ventricle, 0.85 * r, 0.66 * r, -14),
        CUT.ventricle,
      ),
    ]),
  );

  // The kidneys, one dark strip under the backbone.
  const kidney = Array.from({ length: 21 }, (_, i) => {
    const u = i / 20;
    return at(c(lerp(-0.02, 0.96, u)), roof(u) + 0.03);
  });
  inside.push(
    flat(
      "kidney",
      tube(kidney, (i) => D * lerp(0.075, 0.04, i / 20)),
      CUT.kidney,
    ),
  );

  // The gullet, and the swim bladder over the gut, its duct to it.
  const gullet = bend(
    at(hl * 1.06, -0.08),
    at(c(0.04), -0.12),
    at(c(0.12), -0.28),
    10,
  );
  const sac = (u0: number, u1: number, wide: number): Vec[] => {
    const line = Array.from({ length: 17 }, (_, i) => {
      const u = lerp(u0, u1, i / 16);
      return at(c(u), roof(u) - 0.1 - wide);
    });
    return tube(
      line,
      (i) => D * wide * Math.sqrt(Math.max(0.02, libm.sin((Math.PI * i) / 16))),
    );
  };
  const wide = 0.15;
  const sacs =
    inner.chambers === 1
      ? [sac(0.1, 0.92, wide)]
      : [sac(0.08, 0.4, wide * 1.1), sac(0.39, 0.88, wide)];
  // The duct opens into the front of a single bladder, close by the
  // gullet, and into the rear chamber of two.
  const meets = inner.chambers === 1 ? 0.16 : 0.45;
  inside.push(
    group(
      { key: "swimBladder" },
      sacs.flatMap((pts, i) => [
        smooth(`edge${i}`, pts, BONY.bladderEdge),
        smooth(
          `sac${i}`,
          pts.map((p) => {
            const m = pts.reduce(
              (a, q) => [a[0] + q[0] / pts.length, a[1] + q[1] / pts.length],
              [0, 0] as Vec,
            );
            return [
              p[0] + (m[0] - p[0]) * 0.03,
              p[1] + (m[1] - p[1]) * 0.12,
            ] as Vec;
          }),
          BONY.bladder,
        ),
      ]),
    ),
  );

  // The gonad on the bladder's side, along its lower edge.
  inside.push(
    flat(
      "gonad",
      tube(
        Array.from({ length: 13 }, (_, i) => {
          const u = lerp(0.42, 0.95, i / 12);
          return at(c(u), lerp(-0.24, -0.46, libm.pow(i / 12, 2)));
        }),
        (i) =>
          D * 0.07 * Math.sqrt(Math.max(0.02, libm.sin((Math.PI * i) / 12))),
      ),
      BONY.gonad,
    ),
  );

  // The gut, from the gullet to the vent.
  const end = at(vent, -0.97);
  inside.push(
    flat(
      "esophagus",
      tube(gullet, () => 0.06 * D),
      CUT.stomach,
    ),
  );
  if (inner.stomach) {
    const down = bend(
      at(c(0.12), -0.28),
      at(c(0.6), -0.36),
      at(c(0.62), -0.53),
      14,
    );
    const back = bend(
      at(c(0.62), -0.53),
      at(c(0.6), -0.66),
      at(c(0.46), -0.58),
      8,
    );
    const pylorus = back[8]!;
    const turn = at(c(0.4), -0.72);
    const bowel = [
      ...bend(pylorus, at(c(0.35), -0.56), turn, 8),
      ...bend(turn, at(c(0.56), -0.88), end, 14).slice(1),
    ];
    // The caeca: blind fingers off the gut just past the stomach.
    const fingers = Array.from({ length: 8 }, (_, i) => {
      const p = bowel[3 + i]!;
      const long = (0.3 + 0.05 * (i % 3)) * D;
      const way = ((50 - 12 * i) * Math.PI) / 180;
      const tip: Vec = [
        p[0] + long * libm.cos(way),
        p[1] + long * libm.sin(way),
      ];
      const line = bend(p, [lerp(p[0], tip[0], 0.5), p[1]], tip, 8);
      return flat(
        `finger${i}`,
        tube(line, (k) => D * (k === 8 ? 0.018 : 0.036)),
        i % 2 === 0 ? BONY.caeca : BONY.caecaFar,
      );
    });
    inside.push(
      smooth(
        "spleen",
        oval(at(c(0.7), -0.5), 0.12 * D, 0.06 * D, 65),
        CUT.spleen,
      ),
      flat(
        "intestine",
        tube(bowel, () => 0.055 * D),
        CUT.gut,
      ),
      group({ key: "pyloricCaeca" }, fingers),
      flat(
        "stomach",
        tube(
          [...down, ...back.slice(1)],
          (i) =>
            D *
            (i < 4
              ? 0.06 + 0.0175 * i
              : i < 15
                ? 0.13
                : lerp(0.12, 0.06, (i - 14) / 8)),
        ),
        CUT.stomach,
      ),
    );
  } else {
    // One long tube, folded forward and back, with no stomach in it.
    const folds: Vec[] = [
      at(c(0.12), -0.28),
      at(c(0.4), -0.42),
      at(c(0.74), -0.5),
      at(c(0.76), -0.61),
      at(c(0.5), -0.59),
      at(c(0.26), -0.6),
      at(c(0.28), -0.7),
      at(c(0.6), -0.74),
      end,
    ];
    const line = P.smooth(folds);
    inside.push(
      flat(
        "intestine",
        tube(
          Array.from({ length: 61 }, (_, i) => P.pointAt(line, i / 60)!),
          (i) => D * lerp(0.085, 0.05, i / 60),
        ),
        CUT.gut,
      ),
    );
  }

  // The duct from the gullet up into the swim bladder, kept for life in
  // the salmon's and the carps' kinds.
  inside.push(
    flat(
      "pneumaticDuct",
      tube(
        bend(
          gullet[6]!,
          at(c(lerp(0.06, meets, 0.75)), -0.16),
          at(c(meets), roof(meets) - 0.1 - wide * 1.6),
          10,
        ),
        () => 0.026 * D,
      ),
      BONY.duct,
    ),
  );

  // The liver, at the front of the belly, over the gut's first bend.
  inside.push(
    smooth(
      "liver",
      [
        at(c(0.02), -0.3),
        at(c(0.12), -0.28),
        at(c(0.24), -0.42),
        at(c(0.31), -0.64),
        at(c(0.22), -0.84),
        at(c(0.08), -0.82),
        at(c(0.02), -0.6),
      ],
      BONY.liver,
    ),
  );

  // The backbone, its vertebrae with a spine up from each, and under
  // each behind the cavity; the spinal cord over it.
  const t0 = hl * 0.86;
  const n = 44;
  const spine = Array.from({ length: n + 1 }, (_, i) => {
    const t = lerp(t0, 1, i / n);
    return at(t, lerp(0.36, 0.06, libm.pow(i / n, 1.3)));
  });
  const h = (i: number): number => 0.06 * D * (1 - 0.4 * (i / n));
  const spikes: P.Path[] = [];
  const joints: P.Path[] = [];
  for (let i = 1; i < n; i++) {
    const p = spine[i]!;
    const t = lerp(t0, 1, i / n);
    const lean = 0.012 * S;
    const up = at(t, 0.72);
    spikes.push(P.polyline([p, [p[0] - lean, lerp(p[1], up[1], 0.75)] as Vec]));
    if (t > vent + 0.01) {
      const dn = at(t, -0.72);
      spikes.push(
        P.polyline([p, [p[0] - lean, lerp(p[1], dn[1], 0.75)] as Vec]),
      );
    }
    joints.push(
      P.polyline([
        [p[0], p[1] - h(i)],
        [p[0], p[1] + h(i)],
      ]),
    );
  }
  inside.push(
    group({ key: "vertebralColumn" }, [
      path(spikes.flat(), {
        key: "spines",
        color: BONY.bone,
        width: 0,
        pen: pen * 0.9,
        cap: "round",
      }),
      flat("centra", tube(spine, h), BONY.bone),
      path(joints.flat(), {
        key: "joints",
        color: BONY.joint,
        width: 0,
        pen: 0.008,
      }),
    ]),
    stroke(
      "spinalCord",
      spine.map((p, i) => [p[0], p[1] + 1.5 * h(i)] as Vec),
      CUT.cord,
      pen * 1.2,
    ),
  );

  // The skull, and the brain in it.
  const s1 = hl * 0.9;
  const skull: Vec[] = [];
  for (let i = 0; i <= 14; i++) {
    const u = i / 14;
    skull.push(at(lerp(0.05, s1, u), lerp(0.5, 0.72, u)));
  }
  for (let i = 14; i >= 0; i--) {
    const u = i / 14;
    skull.push(at(lerp(0.05, s1, u), lerp(0.2, 0.22, u)));
  }
  const brain: Vec[] = [];
  for (let i = 0; i <= 20; i++) {
    const u = i / 20;
    brain.push(
      at(
        lerp(hl * 0.45, s1 - 0.004, u),
        0.46 + 0.1 * Math.abs(libm.sin(2.5 * Math.PI * u)),
      ),
    );
  }
  for (let i = 20; i >= 0; i--) {
    brain.push(at(lerp(hl * 0.45, s1 - 0.004, i / 20), 0.36));
  }
  inside.push(
    smooth("skull", skull, BONY.bone),
    smooth("brain", brain, CUT.brain),
  );
  return inside;
}
