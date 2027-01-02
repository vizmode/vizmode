/**
 * The standard library: what component code imports from "vizmode",
 * and the components every scene can use without writing any code.
 */

import { PALETTE, formatColor, lerpColor, parseColor } from "./color.ts";
import type {
  Component,
  Peer,
  RenderContext,
  Size,
  SliderStop,
} from "./component.ts";
import { suggest } from "./evaluate.ts";
import {
  DEFAULT_TEXT_SIZE,
  DEFAULT_WIDTH,
  RenderError,
  messageOf,
  placement,
} from "./flatten.ts";
import type { ResolvedChord } from "./sound.ts";
import { SoundError, resolveChord } from "./sound.ts";
import type { ValueParam } from "./scene.ts";
import {
  buttonRefusal,
  clockRefusal,
  derivedRefusal,
  integrandOf,
  isClock,
  isDerived,
  splitPart,
} from "./scene.ts";
import { Callouts } from "./callouts.ts";
import { Dots, marker } from "./dots.ts";
import { Code } from "./code.ts";
import { Bar, Checklist, Scale, Timeline, Timer } from "./stages.ts";
import {
  Bands,
  Bundle,
  Cycle,
  Group,
  Quadrant,
  Staircase,
  line1d,
} from "./layouts.ts";
import { Funnel } from "./funnel.ts";
import { Graph } from "./graph.ts";
import { Module, endPort, portRoute } from "./module.ts";
import type { EntrySide } from "./enter.ts";
import { paintedLines, partSide, routeInto } from "./enter.ts";
import { Notes } from "./notes.ts";
import { Tiers } from "./tiers.ts";
import { Axes3D, Points, Surface, camera3d } from "./three.ts";
import { Mesh } from "./mesh.ts";
import { Helix } from "./helix.ts";
import { Strands } from "./strands.ts";
import { Belt } from "./belt.ts";
import { Sheet } from "./sheet.ts";
import { clip, reflect, rotateAbout } from "./origami.ts";
import { Stem, bend, hairs, ribbon } from "./growth.ts";
import { Tone } from "./tone.ts";
import type { NumberFormat } from "./format.ts";
import {
  FormatError,
  decimalsOf,
  formatAs,
  numberFormat,
  stepDigits,
} from "./format.ts";
import { component, niceStep, setStandardLibrary, z } from "./component.ts";
import {
  between,
  clamp,
  cycle,
  lerp,
  polar,
  remap,
  smoothstep,
  square,
  triangle,
  window,
  wrap,
} from "./kit.ts";
import { Blob, Scatter, blob, blobOutline, scatter } from "./organic.ts";
import {
  clipToOutline,
  crossings,
  inkBox,
  inside,
  isSolid,
  outlineMarks,
} from "./outline.ts";
import type { Leaving, Side } from "./spread.ts";
import {
  longestRoute,
  moveStart,
  routeLength,
  sideOf,
  slotsOn,
  tidy,
} from "./spread.ts";
import { Bubble } from "./bubble.ts";
import { Card } from "./card.ts";
import { Angle } from "./angle.ts";
import { Dimension } from "./dimension.ts";
import { MIN_TEXT_SIZE } from "./lint.ts";
import { ALIASES } from "./aliases.ts";
import { Avian } from "./avian.ts";
import { Fish } from "./fish.ts";
import { Anuran } from "./anuran.ts";
import { Primate } from "./primate.ts";
import { Arachnid } from "./arachnid.ts";
import { Cephalopod } from "./cephalopod.ts";
import { Annelid } from "./annelid.ts";
import { Gastropod } from "./gastropod.ts";
import { Bivalve } from "./bivalve.ts";
import { Echinoderm } from "./echinoderm.ts";
import { Bat } from "./bat.ts";
import { Myriapod } from "./myriapod.ts";
import { Tardigrade } from "./tardigrade.ts";
import { Flatworm } from "./flatworm.ts";
import { Tick } from "./tick.ts";
import { Isopod } from "./isopod.ts";
import { HermitCrab } from "./hermit.ts";
import { Marsupial } from "./marsupial.ts";
import { Pinniped } from "./pinniped.ts";
import { SeaOtter } from "./sea-otter.ts";
import { Syngnathid } from "./syngnathid.ts";
import { Monotreme } from "./monotreme.ts";
import { Dinosaur } from "./dinosaur.ts";
import { Fungus } from "./fungus.ts";
import { Salamander } from "./salamander.ts";
import { Sponge } from "./sponge.ts";
import { Coral } from "./coral.ts";
import { Plant } from "./plant.ts";
import { Cell } from "./cell.ts";
import { Epithelium } from "./epithelium.ts";
import { Membrane } from "./membrane.ts";
import { Dna } from "./dna.ts";
import { OpenChromatin } from "./open-chromatin.ts";
import { Pcr } from "./pcr.ts";
import { Reactions } from "./reactions.ts";
import { Ribosome } from "./ribosome.ts";
import { Telomere } from "./telomere.ts";
import { Antibody } from "./antibody.ts";
import { Chromatin } from "./chromatin.ts";
import { ImmuneResponse } from "./immune-response.ts";
import { KillerTCell } from "./killer-cell.ts";
import { Plasmodium } from "./plasmodium.ts";
import { Enzyme } from "./enzyme.ts";
import { Antibiotic } from "./antibiotic.ts";
import { AntibioticResistance } from "./resistance.ts";
import { Fever } from "./fever.ts";
import { Vaccination } from "./vaccination.ts";
import { HerdImmunity } from "./herd-immunity.ts";
import { Allergy } from "./allergy.ts";
import { InsulinUptake } from "./insulin-uptake.ts";
import { Clot } from "./clot.ts";
import { Healing } from "./healing.ts";
import { MuscleRepair } from "./muscle-repair.ts";
import { BloodSugarBalance } from "./blood-sugar-balance.ts";
import { GlycatedHemoglobin } from "./glycated-hemoglobin.ts";
import { HemoglobinOxygen } from "./hemoglobin-oxygen.ts";
import { SickleCell } from "./sickle-cell.ts";
import { Dialysis } from "./dialysis.ts";
import { Osteoporosis } from "./osteoporosis.ts";
import { FattyLiver } from "./fatty-liver.ts";
import { Ivf } from "./ivf.ts";
import { Migraine } from "./migraine.ts";
import { Concussion } from "./concussion.ts";
import { Parkinsons } from "./parkinsons.ts";
import { Sepsis } from "./sepsis.ts";
import { BloodTypes } from "./blood-types.ts";
import { Transfusion } from "./transfusion.ts";
import { RhPregnancy } from "./rh-pregnancy.ts";
import { Atherosclerosis } from "./atherosclerosis.ts";
import { Cancer } from "./cancer.ts";
import { Inheritance } from "./inheritance.ts";
import { DrugReceptor } from "./drug-receptor.ts";
import { Chemotherapy } from "./chemotherapy.ts";
import { Immunotherapy } from "./immunotherapy.ts";
import { Photosynthesis } from "./photosynthesis.ts";
import { Respiration } from "./respiration.ts";
import { Feather } from "./feather.ts";
import { GasExchange } from "./gas-exchange.ts";
import { Balance } from "./balance.ts";
import { Ear } from "./ear.ts";
import { EarInfection } from "./ear-infection.ts";
import { LooseCrystals } from "./ear-crystals.ts";
import { Skin } from "./skin.ts";
import { Airway } from "./airway.ts";
import { Pregnancy } from "./pregnancy.ts";
import { Copd } from "./copd.ts";
import { Menopause } from "./menopause.ts";
import { MenstrualCycle } from "./menstrual-cycle.ts";
import { Endometriosis } from "./endometriosis.ts";
import { Sleep } from "./sleep.ts";
import { Scanner } from "./scanner.ts";
import { CambrianExplosion } from "./cambrian.ts";
import { Oxygenation } from "./oxygenation.ts";
import { MassExtinctions } from "./mass-extinctions.ts";
import { CarbonCycle } from "./carbon-cycle.ts";
import { EyeEvolution } from "./eye-evolution.ts";
import { NaturalSelection } from "./selection.ts";
import { GeneticDrift } from "./genetic-drift.ts";
import { CoralReef } from "./coral-reef.ts";
import { Migration } from "./migration.ts";
import { Heartworm } from "./heartworm.ts";
import { AntTrail } from "./ant-trail.ts";
import { Cloning } from "./cloning.ts";
import { ReflexArc } from "./reflex-arc.ts";
import { Taste } from "./taste.ts";
import { Smell } from "./smell.ts";
import { Placenta } from "./placenta.ts";
import { Digestion } from "./digestion.ts";
import { Compost } from "./compost.ts";
import { Succession } from "./succession.ts";
import { Speciation } from "./speciation.ts";
import { Homology } from "./homology.ts";
import { TreeOfLife } from "./tree-of-life.ts";
import { Atp } from "./atp.ts";
import { Sneeze } from "./sneeze.ts";
import { Hiccup } from "./hiccup.ts";
import { Cough } from "./cough.ts";
import { OneBreath } from "./one-breath.ts";
import { CellCycle } from "./cell-cycle.ts";
import { BeatingHeart } from "./beating-heart.ts";
import { HighBloodPressure } from "./high-blood-pressure.ts";
import { Pacemaker } from "./pacemaker.ts";
import { CollapsedLung } from "./collapsed-lung.ts";
import { Hernia } from "./hernia.ts";
import { Colonoscopy } from "./colonoscopy.ts";
import { RadiationTherapy } from "./radiation-therapy.ts";
import { Alzheimers } from "./alzheimers.ts";
import { Memory } from "./memory.ts";
import { NeuromuscularJunction } from "./neuromuscular.ts";
import { FrankStarling } from "./frank-starling.ts";
import { StomachAcid } from "./stomach-acid.ts";
import { Glaucoma } from "./glaucoma.ts";
import { RheumatoidArthritis } from "./rheumatoid-arthritis.ts";
import { Biopsy } from "./biopsy.ts";
import { Spirometry } from "./spirometry.ts";
import { Gastrulation } from "./gastrulation.ts";
import { Complement } from "./complement.ts";
import { WesternBlot } from "./western-blot.ts";
import { ApoptosisPathways } from "./apoptosis-pathways.ts";
import { Fermentation } from "./fermentation.ts";
import { Ketosis } from "./ketosis.ts";
import { AutoimmuneDisease } from "./autoimmune.ts";
import { CeliacDisease } from "./celiac-disease.ts";
import { AtrialFibrillation } from "./atrial-fibrillation.ts";
import { MultipleSclerosis } from "./multiple-sclerosis.ts";
import { CysticFibrosis } from "./cystic-fibrosis.ts";
import { Stroke } from "./stroke.ts";
import { GutBrain } from "./gut-brain.ts";
import { ToothDecay } from "./tooth-decay.ts";
import { BodyIron } from "./body-iron.ts";
import { Pneumonia } from "./pneumonia.ts";
import { Eczema } from "./eczema.ts";
import { LeftRight } from "./left-right.ts";
import { KidneyStone } from "./kidney-stone.ts";
import { Gallstones } from "./gallstones.ts";
import { Appendicitis } from "./appendicitis.ts";
import { Splicing } from "./splicing.ts";
import { LacOperon } from "./lac-operon.ts";
import { SleepApnea } from "./sleep-apnea.ts";
import { CardiacArrest } from "./cardiac-arrest.ts";
import { Cataract } from "./cataract.ts";
import { GramStain } from "./gram-stain.ts";
import { KneeInjuries } from "./knee-injuries.ts";
import { KneeOsteoarthritis } from "./knee-osteoarthritis.ts";
import { EnzymeAction } from "./enzyme-action.ts";
import { WaterCycle } from "./water-cycle.ts";
import { FoodWeb } from "./food-web.ts";
import { Mimicry } from "./mimicry.ts";
import { Symbiosis } from "./symbiosis.ts";
import { Biomes } from "./biomes.ts";
import { PredatorPrey } from "./predator-prey.ts";
import { Depression } from "./depression.ts";
import { PopulationGrowth } from "./population-growth.ts";
import { Climate } from "./climate.ts";
import { Storms } from "./storms.ts";
import { Electricity } from "./electricity.ts";
import { Machines } from "./machines.ts";
import { Magnetism } from "./magnetism.ts";
import { Osmosis } from "./osmosis.ts";
import { Plates } from "./plates.ts";
import { Rocks } from "./rocks.ts";
import { EarthHistory } from "./earth-history.ts";
import { Light } from "./light.ts";
import { SoundWaves } from "./sound-waves.ts";
import { Volcano } from "./volcano.ts";
import { GelElectrophoresis } from "./gel-electrophoresis.ts";
import { BackPain } from "./back-pain.ts";
import { Epidemic } from "./epidemic.ts";
import { Seizures } from "./seizures.ts";
import { Seasons } from "./seasons.ts";
import { Atoms } from "./atoms.ts";
import { Moon } from "./moon.ts";
import { SolarSystem } from "./solar-system.ts";
import { Stars } from "./stars.ts";
import { Forces } from "./forces.ts";
import { Heat } from "./heat.ts";
import { Cosmos } from "./cosmos.ts";
import { Endocytosis } from "./endocytosis.ts";
import { Gluconeogenesis } from "./gluconeogenesis.ts";
import { LoopOfHenle } from "./loop-of-henle.ts";
import { VentilationPerfusion } from "./ventilation-perfusion.ts";
import { BabyTeeth } from "./baby-teeth.ts";
import { Decompression } from "./decompression.ts";
import { NitrogenCycle } from "./nitrogen-cycle.ts";
import { Tooth } from "./tooth.ts";
import { Gill } from "./gill.ts";
import { Virus } from "./virus.ts";
import { MuscleFiber } from "./muscle.ts";
import { Cnidarian } from "./cnidarian.ts";
import { Crustacean } from "./crustacean.ts";
import { Cetacean } from "./cetacean.ts";
import { Chelonian } from "./chelonian.ts";
import { Insect } from "./insect.ts";
import { Reptile } from "./reptile.ts";
import { Serpent } from "./serpent.ts";
import { Duct } from "./duct.ts";
import { Layers } from "./layers.ts";
import { Magnifier } from "./magnifier.ts";
import { Orbit } from "./orbit.ts";
import { Planet } from "./planet.ts";
import { Quadruped } from "./quadruped.ts";
import { Sun } from "./sun.ts";
import { Icon } from "./icons.ts";
import { Image } from "./image.ts";
import { Page } from "./page.ts";
import { MapC } from "./map.ts";
import { mapProjection } from "./map-frame.ts";
import { Keyboard, NumberLine, PitchClock, Staff } from "./music.ts";
import { Person } from "./person.ts";
import { Rig } from "./rig.ts";
import { along, linear, radial } from "./gradient.ts";
import { Liquid, Particles, particles } from "./matter.ts";
import { Trail, echoes, trail } from "./trail.ts";
import { sweep } from "./sweep.ts";
import { Spans } from "./spans.ts";
import { Sequence } from "./sequence.ts";
import { Table } from "./table.ts";
import { Circuit } from "./circuit.ts";
import { Molecule } from "./molecule.ts";
import { Anatomy } from "./atlas.ts";
import { UnitChart } from "./unit-chart.ts";
import { Dial } from "./dial.ts";
import { Colorbar, Raster, raster } from "./raster.ts";
import { ease } from "./tween.ts";
import type { Explode } from "./explode.ts";
import { keyframes } from "./keyframes.ts";
import { loopTick } from "./guard.ts";
import type {
  ClipShape,
  Cutaway,
  Element,
  GroupElement,
  MathElement,
  PathElement,
  Placement,
  Rendered,
  Style,
  TextElement,
  UseElement,
} from "./element.ts";
import { elementsOf, madeBy, makerOf } from "./element.ts";
import type { Value } from "./expr.ts";
import { evaluate as evalExpr, formatNumber, parse } from "./expr.ts";
import type { Box as Extent, Vec } from "./geometry.ts";
import { besideLine, boxHeight, boxWidth, union } from "./geometry.ts";
import type { Path } from "./path.ts";
import * as P from "./path.ts";
import type { OverContext, PlotCurve, PlotSpace } from "./plotting.ts";
import {
  curveAt,
  drawAsymptotes,
  drawBars,
  drawCurve,
  drawRegions,
  isPlainFormula,
  logLabel,
  logRange,
  logTicks,
  plotAsymptote,
  plotBar,
  plotCurve,
  plotRegion,
  plotSpace,
} from "./plotting.ts";
import { LEGEND_CORNERS, grow, plotLabels, samplePath } from "./plot-labels.ts";
import * as libm from "./libm.ts";

export { camera3d };

type Opts = Style & Placement;
type GroupOpts = Opts & { clip?: ClipShape; explode?: number | Explode };

// ----- Element constructors -------------------------------------------------

export function path(d: Path | string, opts: Opts = {}): PathElement {
  return madeBy({ kind: "path", d, ...opts }, "path");
}

export function line(from: Vec, to: Vec, opts: Opts = {}): PathElement {
  return madeBy(path(P.polyline([from, to]), opts), "line");
}

export function polyline(points: readonly Vec[], opts: Opts = {}): PathElement {
  return madeBy(path(P.polyline(points), opts), "polyline");
}

export function polygon(points: readonly Vec[], opts: Opts = {}): PathElement {
  return madeBy(path(P.polyline(points, true), opts), "polygon");
}

/** A smooth curve through the points. */
export function curve(
  points: readonly Vec[],
  opts: Opts & { closed?: boolean } = {},
): PathElement {
  const { closed, ...rest } = opts;
  return madeBy(path(P.smooth(points, closed ?? false), rest), "curve");
}

/** A rectangle centered on the origin (move it with `at`). */
export function rect(
  width: number,
  height: number,
  opts: Opts & { radius?: number } = {},
): PathElement {
  const { radius, ...rest } = opts;
  return madeBy(
    path(P.rect(-width / 2, -height / 2, width, height, radius ?? 0), rest),
    "rect",
  );
}

/** A circle centered on the origin (move it with `at`). */
export function circle(r: number, opts: Opts = {}): PathElement {
  return madeBy(path(P.circle(0, 0, r), opts), "circle");
}

/**
 * An ellipse centered on the origin, `rx` across and `ry` up (move it
 * with `at`, tilt it with `rotate`).
 */
export function ellipse(rx: number, ry: number, opts: Opts = {}): PathElement {
  return madeBy(path(P.ellipse(0, 0, rx, ry), opts), "ellipse");
}

/** An arc of radius `r` from angle `a0` to `a1`, in degrees. */
export function arc(
  r: number,
  a0: number,
  a1: number,
  opts: Opts = {},
): PathElement {
  return madeBy(
    path(P.arc(0, 0, r, (a0 * Math.PI) / 180, (a1 * Math.PI) / 180), opts),
    "arc",
  );
}

/** How an arrow made in code is labeled; see `arrow`. */
interface ArrowLabel {
  label?: string | number;
  labelSide?: "auto" | "left" | "right";
  labelSize?: number;
}

/**
 * An arrow from one point to another, as a group keyed `shaft` and
 * `head` (and `tail` when double). `bend` curves it: the sideways
 * offset of its middle as a fraction of its length. `label` is text
 * keyed `label` beside its middle, as the Arrow node's: outside the
 * bend, and on a straight arrow on whichever side the rest of the
 * drawing leaves clearer, unless `labelSide` says "left" or "right" of
 * travel.
 */
export function arrow(
  from: Vec,
  to: Vec,
  opts: Opts & {
    head?: number;
    bend?: number;
    double?: boolean;
  } & ArrowLabel = {},
): GroupElement {
  const { head, bend, double, label, labelSide, labelSize, ...style } = opts;
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const length = Math.hypot(dx, dy);
  const size = head ?? headFor(length, double === true);
  const children: Element[] = [];
  if (length < 1e-9) {
    // An arrow of no length draws nothing, but keeps its keyed pieces,
    // at its point and of no size, so that it is still a part to name,
    // pulse and focus while a param holds it at zero: a shaft with flat
    // ends, which paints nothing where a round end would paint a dot,
    // and heads with no area.
    children.push(
      {
        kind: "path",
        key: "shaft",
        d: new P.PathBuilder()
          .moveTo(to[0], to[1])
          .lineTo(to[0], to[1])
          .build(),
        fill: null,
        cap: "butt",
      },
      arrowHead("head", to, [1, 0], 0),
    );
    if (double === true) {
      children.push(arrowHead("tail", to, [-1, 0], 0));
    }
    return madeBy({ kind: "group", ...style, children }, "arrow");
  }
  const k = bend ?? 0;
  const mid: Vec = [
    (from[0] + to[0]) / 2 - dy * k,
    (from[1] + to[1]) / 2 + dx * k,
  ];
  // The tangent at each end of a quadratic through `mid`.
  const control: Vec = [
    2 * mid[0] - (from[0] + to[0]) / 2,
    2 * mid[1] - (from[1] + to[1]) / 2,
  ];
  const endDir = unit([to[0] - control[0], to[1] - control[1]]);
  const startDir = unit([control[0] - from[0], control[1] - from[1]]);
  const tip = to;
  const back: Vec = [tip[0] - endDir[0] * size, tip[1] - endDir[1] * size];
  const tail = from;
  const tailBack: Vec =
    double === true
      ? [tail[0] + startDir[0] * size, tail[1] + startDir[1] * size]
      : tail;
  const b = new P.PathBuilder().moveTo(tailBack[0], tailBack[1]);
  if (k === 0) {
    b.lineTo(back[0], back[1]);
  } else {
    b.quadTo(control[0], control[1], back[0], back[1]);
  }
  children.push({ kind: "path", key: "shaft", d: b.build(), fill: null });
  children.push(arrowHead("head", tip, endDir, size));
  if (double === true) {
    children.push(arrowHead("tail", tail, [-startDir[0], -startDir[1]], size));
  }
  if (label !== undefined) {
    const sizeOf = labelSize ?? ARROW_LABEL_SIZE;
    const side =
      labelSide === "left"
        ? 1
        : labelSide === "right"
          ? -1
          : labelSide === undefined || labelSide === "auto"
            ? Math.sign(k)
            : undefined;
    if (side === undefined) {
      throw new TypeError(
        `arrow()'s labelSide is "auto", "left" or "right" of travel; got ${JSON.stringify(labelSide)}`,
      );
    }
    // The middle of the curve, which `mid` is, where it runs parallel
    // to the line between the ends.
    children.push(
      text(label, {
        key: "label",
        size: sizeOf,
        at: mid,
        align: "center",
        valign: "middle",
        beside: {
          normal: unit([-dy, dx]),
          side: side as 1 | -1 | 0,
          gap: besideGap(style.width, sizeOf),
        },
      }),
    );
  }
  return madeBy({ kind: "group", ...style, children }, "arrow");
}

/** An arrow's label size when not given: the Arrow node's. */
const ARROW_LABEL_SIZE = 0.32;

/**
 * How far text set beside a line keeps clear of its middle: half the
 * line's width, and a little room in proportion to the text.
 */
function besideGap(width: number | undefined, size: number): number {
  return (width ?? DEFAULT_WIDTH) / 2 + 0.15 * size;
}

/** What labelAlong takes besides its line, place and text. */
type LabelAlongOptions = Omit<
  TextElement,
  | "kind"
  | "text"
  | "at"
  | "align"
  | "valign"
  | "beside"
  | "rotate"
  | "scale"
  | "pivot"
> & {
  /** Left or right of the line's direction; omitted, the clearer side. */
  side?: "left" | "right";
  /** Room between the line and the text's letters. */
  gap?: number;
};

/**
 * A label beside a line, `t` of the way along it by length (0 at its
 * start, 0.5 its middle), its letters clear of the line: on the side
 * `side` names, "left" or "right" of the line's direction, or else on
 * whichever side the rest of the component's drawing leaves clearer.
 * The line is a list of points, or an element drawn beside the label:
 * line(), polyline(), curve(), arc(), path() or arrow(). The label is
 * keyed after the line, "vLabel" beside a line keyed "v", unless given
 * a key.
 *
 *     const v = arrow([0, 0], [2, 1], { key: "v" });
 *     return [v, labelAlong(v, 0.6, "v", { size: 0.36 })];
 */
export function labelAlong(
  line: unknown,
  t: number,
  value: string | number,
  opts: LabelAlongOptions = {},
): TextElement {
  const { side, gap, ...style } = opts;
  if (typeof t !== "number" || !Number.isFinite(t)) {
    throw new TypeError(
      `labelAlong(line, t, text): t is how far along the line the label sits, 0 to 1; got ${JSON.stringify(t)}`,
    );
  }
  if (side !== undefined && side !== "left" && side !== "right") {
    throw new TypeError(
      `labelAlong's side is "left" or "right" of the line's direction, or left out for the clearer side; got ${JSON.stringify(side)}`,
    );
  }
  const { d, key, width } = alongTarget(line);
  const where = P.tangentAt(d, Math.min(1, Math.max(0, t)));
  if (where === null) {
    throw new TypeError(
      "labelAlong(line, t, text): the line draws nothing to set the label beside",
    );
  }
  const size = style.size ?? DEFAULT_TEXT_SIZE;
  return text(value, {
    key: key === undefined ? "label" : `${key}Label`,
    ...style,
    at: where.at,
    align: "center",
    valign: "middle",
    beside: {
      normal: [-where.dir[1], where.dir[0]],
      side: side === "left" ? 1 : side === "right" ? -1 : 0,
      gap: gap ?? besideGap(width, size),
    },
  });
}

/** The path a label goes beside, where it is drawn, its key and its width. */
function alongTarget(line: unknown): {
  d: Path;
  key: string | undefined;
  width: number | undefined;
} {
  const shape =
    "labelAlong(line, t, text): the line is a list of [x, y] points, or an element made by line(), polyline(), curve(), arc(), path() or arrow()";
  if (
    Array.isArray(line) &&
    line.every(
      (v) =>
        Array.isArray(v) &&
        v.length === 2 &&
        v.every((n) => typeof n === "number" && Number.isFinite(n)),
    )
  ) {
    if (line.length < 2) {
      throw new TypeError(`${shape}; it has fewer than 2 points`);
    }
    return { d: P.polyline(line as Vec[]), key: undefined, width: undefined };
  }
  const el = line as Element | null;
  if (el?.kind === "path") {
    const d = typeof el.d === "string" ? P.parseSvgPath(el.d) : el.d;
    return {
      d: P.transformPath(d, placement(el)),
      key: el.key,
      width: el.width,
    };
  }
  if (el?.kind === "group") {
    const shaft = el.children.find(
      (c): c is PathElement => c.kind === "path" && c.key === "shaft",
    );
    if (shaft !== undefined) {
      const d = typeof shaft.d === "string" ? P.parseSvgPath(shaft.d) : shaft.d;
      return {
        d: P.transformPath(P.transformPath(d, placement(shaft)), placement(el)),
        key: el.key,
        width: el.width,
      };
    }
  }
  throw new TypeError(`${shape}; got ${describeTarget(line)}`);
}

function describeTarget(v: unknown): string {
  if (typeof v === "object" && v !== null && "kind" in v) {
    const maker = makerOf(v as Element);
    return maker === undefined ? `a ${String(v.kind)} element` : `${maker}()`;
  }
  return JSON.stringify(v) ?? String(v);
}

/** An arrowhead's size, from its tip back, when not given. */
const HEAD = 0.22;

/** The smallest an arrowhead shrinks to, so it still reads as a head. */
const MIN_HEAD = 0.12;

/**
 * The head an arrow `length` long takes when not given one: the usual
 * size, or smaller on a short arrow, down to MIN_HEAD, so a shaft as
 * long as each head still shows. A head is drawn 1.1 of its size deep.
 * Shorter still, the shaft hides behind the smallest head, and the
 * layout lint says so.
 */
function headFor(length: number, double: boolean): number {
  const heads = double ? 2 : 1;
  const fits = length / (1.1 * (heads + 1));
  return Math.max(MIN_HEAD, Math.min(HEAD, fits));
}

function arrowHead(key: string, tip: Vec, dir: Vec, size: number): PathElement {
  const nx = -dir[1];
  const ny = dir[0];
  const base: Vec = [
    tip[0] - dir[0] * size * 1.1,
    tip[1] - dir[1] * size * 1.1,
  ];
  const half = size * 0.55;
  return {
    kind: "path",
    key,
    d: P.polyline(
      [
        tip,
        [base[0] + nx * half, base[1] + ny * half],
        [base[0] - nx * half, base[1] - ny * half],
      ],
      true,
    ),
    fill: "currentColor",
    stroke: null,
  };
}

function unit(v: Vec): Vec {
  const l = Math.hypot(v[0], v[1]) || 1;
  return [v[0] / l, v[1] / l];
}

export function text(
  value: string | number,
  opts: Omit<TextElement, "kind" | "text"> = {},
): TextElement {
  return madeBy({ kind: "text", text: String(value), ...opts }, "text");
}

/** How wide a text would be drawn, in scene units, as text() sets it. */
export function textWidth(
  ctx: Pick<RenderContext, "measure">,
  value: string | number,
  opts: Omit<TextElement, "kind" | "text"> = {},
): number {
  const b = ctx.measure(text(value, opts));
  return Number.isFinite(b.x1 - b.x0) ? Math.max(0, b.x1 - b.x0) : 0;
}

/**
 * A text no wider than `width`: at its size (0.42 unless given) where it
 * fits, and smaller, in proportion, where it does not, never below
 * `minSize` when one is given. One line, unlike `maxWidth`, which wraps.
 */
export function fitText(
  ctx: Pick<RenderContext, "measure">,
  value: string | number,
  width: number,
  opts: Omit<TextElement, "kind" | "text"> & { minSize?: number } = {},
): TextElement {
  const { minSize, ...style } = opts;
  const size = style.size ?? DEFAULT_TEXT_SIZE;
  const wide = textWidth(ctx, value, { ...style, size });
  const fitted = wide > width && wide > 0 ? (size * width) / wide : size;
  return text(value, {
    ...style,
    size: minSize === undefined ? fitted : Math.max(minSize, fitted),
  });
}

export function math(
  tex: string,
  opts: Omit<MathElement, "kind" | "tex"> = {},
): MathElement {
  return madeBy({ kind: "math", tex, ...opts }, "math");
}

/**
 * Groups elements under shared paint and placement. `clip` shows only
 * what of the children lies inside a box `[x0, y0, x1, y1]`, a polygon's
 * points or a closed shape (rect, circle, ellipse, blob), in the group's own
 * coordinates. `explode` takes the children apart into a grid, 0 as
 * they sit to 1 laid out.
 */
export function group(
  opts: GroupOpts | readonly Rendered[],
  children?: readonly Rendered[],
): GroupElement {
  if (Array.isArray(opts)) {
    return { kind: "group", children: elementsOf(opts as readonly Rendered[]) };
  }
  return madeBy(
    {
      kind: "group",
      ...(opts as GroupOpts),
      children: elementsOf(children ?? []),
    },
    "group",
  );
}

/**
 * A window cut into what is drawn before it, showing the drawing
 * inside: an owl's gut through its feathers, an engine's pistons
 * through its block. The children are clipped to `window`, over a dark
 * `ground`, with a dashed `rim` round the cut; `open` from 0 to 1 opens
 * it from its middle. Its key names it as a part, so Callouts may point
 * into it and a drill-down may dive through it.
 */
export function cutaway(
  opts: Opts & Cutaway,
  children: readonly Rendered[] = [],
): GroupElement {
  const { window, open, ground, rim, ...rest } = opts;
  return madeBy(
    {
      kind: "group",
      ...rest,
      cutaway: {
        window,
        ...(open === undefined ? {} : { open }),
        ...(ground === undefined ? {} : { ground }),
        ...(rim === undefined ? {} : { rim }),
      },
      children: elementsOf(children),
    },
    "cutaway",
  );
}

export function use(
  component: string,
  props: Readonly<Record<string, unknown>> = {},
  placement: Placement & { opacity?: number } = {},
): UseElement {
  return madeBy({ kind: "use", component, props, ...placement }, "use");
}

// ----- Helpers --------------------------------------------------------------

export const vec = {
  add: (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1]],
  sub: (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1]],
  scale: (a: Vec, k: number): Vec => [a[0] * k, a[1] * k],
  lerp: (a: Vec, b: Vec, t: number): Vec => [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
  ],
  len: (a: Vec): number => Math.hypot(a[0], a[1]),
  dist: (a: Vec, b: Vec): number => Math.hypot(b[0] - a[0], b[1] - a[1]),
  norm: (a: Vec): Vec => unit(a),
  perp: (a: Vec): Vec => [-a[1], a[0]],
  /** Rotates counter-clockwise by degrees. */
  rotate: (a: Vec, degrees: number): Vec => {
    const r = (degrees * Math.PI) / 180;
    return [
      a[0] * libm.cos(r) - a[1] * libm.sin(r),
      a[0] * libm.sin(r) + a[1] * libm.cos(r),
    ];
  },
  /** Degrees counter-clockwise from +x. */
  angle: (a: Vec): number => (libm.atan2(a[1], a[0]) * 180) / Math.PI,
  polar: (r: number, degrees: number): Vec => [
    r * libm.cos((degrees * Math.PI) / 180),
    r * libm.sin((degrees * Math.PI) / 180),
  ],
};

/**
 * Mixes two colors perceptually. `t` = 0 gives `a`, 1 gives `b`, held to
 * 0..1 as an expression's mix() holds it.
 */
export function mix(a: string, b: string, t: number): string {
  const amount = Math.min(1, Math.max(0, t));
  return formatColor(lerpColor(parseColor(a), parseColor(b), amount));
}

/**
 * Compiles a formula in `x` (and the scene's params) into a function,
 * for plotting functions written as strings: `fn("lr * x^2", params)`.
 */
export function fn(
  src: string,
  params: Readonly<Record<string, Value>> = {},
): (x: number) => number {
  const e = parse(src);
  return (x: number) => {
    const v = evalExpr(e, {
      param: (name) => (name === "x" ? x : params[name]),
      ref: () => {
        throw new Error("a plotted formula cannot read anchors");
      },
    });
    return typeof v === "number" ? v : NaN;
  };
}

export interface AxesOptions {
  readonly x: readonly [number, number];
  readonly y: readonly [number, number];
  /** Size on screen, in scene units. */
  readonly width: number;
  readonly height: number;
  /** Tick spacing in data units. Omit for no ticks. */
  readonly xStep?: number;
  readonly yStep?: number;
  /** Plain text, or TeX wrapped in dollars: "$\\theta$". */
  readonly xLabel?: string;
  readonly yLabel?: string;
  /**
   * Labels the ticks with their values: by default, since a tick with
   * no number cannot be read; false for bare ticks.
   */
  readonly numbers?: boolean;
  readonly color?: string;
  /**
   * Logarithmic axes, for a range above 0: ticks at each power of ten,
   * and the step, if any, ignored.
   */
  readonly xLog?: boolean;
  readonly yLog?: boolean;
  /**
   * Where the x axis crosses the y range: "bottom" or "top" of it, or
   * a value of y. By default at y = 0 where the range holds 0, else at
   * the bottom.
   */
  readonly xAxisAt?: AxisAt;
  /** Where the y axis crosses the x range: "left", "right" or an x. */
  readonly yAxisAt?: AxisAt;
  /**
   * Ticks at chosen values, each labeled with its own text or else its
   * number, in place of the step's or the log axis's.
   */
  readonly xTicks?: readonly TickSpec[];
  readonly yTicks?: readonly TickSpec[];
  /**
   * How each tick's number is written, "$20K" or "5%", in place of the
   * plain number; a chosen tick's own label still wins.
   */
  readonly xFormat?: NumberFormat;
  readonly yFormat?: NumberFormat;
}

/** Where an axis crosses the other's range. */
export type AxisAt = "bottom" | "top" | "left" | "right" | number;

/** A tick at a chosen value: the value alone, or with its label. */
export type TickSpec =
  | number
  | { readonly value: number; readonly label?: string | undefined };

/**
 * The value of one axis at which the other crosses it, from its range
 * and what the author asked for: the low end of the range for "bottom"
 * or "left" (the end drawn there, whichever way the range runs), the
 * high end for "top" or "right", a value given held within the range,
 * and otherwise 0 where the range holds it, else the low end, as axes
 * have always crossed.
 */
export function crossingOf(
  range: readonly [number, number],
  at: AxisAt | undefined,
): number {
  const [a, b] = range;
  if (at === "bottom" || at === "left") {
    return a;
  }
  if (at === "top" || at === "right") {
    return b;
  }
  if (typeof at === "number") {
    return Math.min(Math.max(a, b), Math.max(Math.min(a, b), at));
  }
  return a <= 0 && 0 <= b ? 0 : a;
}

/** A tick spec as a value and its label, if it gave one. */
function tickOf(t: TickSpec): { value: number; label: string | undefined } {
  return typeof t === "number"
    ? { value: t, label: undefined }
    : { value: t.value, label: t.label };
}

/**
 * A key for a tick at a chosen value, from the value, so a tick keeps
 * its identity when the list around it changes: "xt7", "xt0p5", "ytm1".
 */
function tickKey(axis: "x" | "y", value: number): string {
  const digits = String(Number(value.toPrecision(10)))
    .replace("-", "m")
    .replace(".", "p")
    .replace("+", "");
  return `${axis}t${digits}`;
}

/**
 * Axes mapping data coordinates to scene units, centered on the origin.
 * `map` converts a data point, `plot` draws a function in data space,
 * clipped to the axes' ranges and optionally only `from` one x `to`
 * another, and `el` is the axes themselves, keyed `xAxis`, `yAxis`,
 * `ticks`.
 */
export function axes(o: AxesOptions): {
  map: (x: number, y: number) => Vec;
  plot: (
    f: (x: number) => number,
    opts?: Opts & { from?: number; to?: number; samples?: number },
  ) => PathElement;
  el: GroupElement;
} {
  for (const axis of ["x", "y"] as const) {
    const bad = o[`${axis}Log`] === true ? logRange(o[axis], axis) : null;
    if (bad !== null) {
      throw new Error(bad);
    }
  }
  const space = plotSpace(o);
  const { map } = space;
  const [x0, x1] = o.x;
  const [y0, y1] = o.y;
  // The axes cross at zero when zero is in range, else at the low edge,
  // unless the author placed them.
  const ax = crossingOf(o.x, o.yAxisAt);
  const ay = crossingOf(o.y, o.xAxisAt);
  // Numbers go on the outside of an axis placed at the far end of the
  // other's range, so they do not fall inside the plot.
  const xOut = ay === y1 && ay !== y0 && o.xAxisAt !== undefined ? 1 : -1;
  const yOut = ax === x1 && ax !== x0 && o.yAxisAt !== undefined ? 1 : -1;
  const numbered = o.numbers !== false;
  const color = o.color ?? "gray-light";
  const children: Element[] = [
    arrow(map(x0, ay), map(x1, ay), { key: "xAxis", head: 0.16, width: 0.03 }),
    arrow(map(ax, y0), map(ax, y1), { key: "yAxis", head: 0.16, width: 0.03 }),
  ];
  const ticks: Element[] = [];
  const addLogTicks = (axis: "x" | "y") => {
    const [lo, hi] = axis === "x" ? o.x : o.y;
    for (const { value, major } of logTicks(lo, hi)) {
      // Keyed by value, so a tick keeps its identity as the range moves.
      const key = `${axis}L${Math.round(libm.log10(value) * 1000)}`;
      const p = axis === "x" ? map(value, ay) : map(ax, value);
      const t = major ? 0.08 : 0.045;
      ticks.push(
        line(
          axis === "x" ? [p[0], p[1] - t] : [p[0] - t, p[1]],
          axis === "x" ? [p[0], p[1] + t] : [p[0] + t, p[1]],
          { key, width: 0.025 },
        ),
      );
      if (numbered && major) {
        const format = o[`${axis}Format`];
        ticks.push(
          number(
            axis,
            format === undefined ? logLabel(value) : formatAs(value, format),
            `${key}n`,
            p,
          ),
        );
      }
    }
  };
  // A tick's number, outside its axis.
  const number = (
    axis: "x" | "y",
    value: string,
    key: string,
    p: Vec,
  ): TextElement =>
    text(value, {
      key,
      size: 0.26,
      align: axis === "x" ? "center" : yOut > 0 ? "left" : "right",
      valign: axis === "x" ? (xOut > 0 ? "bottom" : "top") : "middle",
      at:
        axis === "x" ? [p[0], p[1] + 0.16 * xOut] : [p[0] + 0.16 * yOut, p[1]],
    });
  const addChosenTicks = (axis: "x" | "y", list: readonly TickSpec[]) => {
    const [lo, hi] = axis === "x" ? o.x : o.y;
    const log = o[`${axis}Log`] === true;
    for (const spec of list) {
      const { value, label } = tickOf(spec);
      // One outside the range, or at or below zero on a log axis, has
      // no place on the axis; the Plot says so.
      if (
        value < Math.min(lo, hi) - 1e-9 * Math.abs(hi - lo) ||
        value > Math.max(lo, hi) + 1e-9 * Math.abs(hi - lo) ||
        (log && value <= 0)
      ) {
        continue;
      }
      const key = tickKey(axis, value);
      const p = axis === "x" ? map(value, ay) : map(ax, value);
      const t = 0.08;
      ticks.push(
        line(
          axis === "x" ? [p[0], p[1] - t] : [p[0] - t, p[1]],
          axis === "x" ? [p[0], p[1] + t] : [p[0] + t, p[1]],
          { key, width: 0.025 },
        ),
      );
      const format = o[`${axis}Format`];
      const words =
        label ??
        (format !== undefined
          ? formatAs(value, format)
          : log
            ? logLabel(value)
            : String(Number(value.toPrecision(6))));
      if (words !== "") {
        ticks.push(number(axis, words, `${key}n`, p));
      }
    }
  };
  const addTicks = (axis: "x" | "y", step: number | undefined) => {
    const chosen = o[`${axis}Ticks`];
    if (chosen !== undefined) {
      addChosenTicks(axis, chosen);
      return;
    }
    if (o[`${axis}Log`] === true) {
      addLogTicks(axis);
      return;
    }
    if (step === undefined || step <= 0) {
      return;
    }
    const [lo, hi] = axis === "x" ? o.x : o.y;
    const first = Math.ceil(lo / step - 1e-9) * step;
    for (let v = first, i = 0; v <= hi + 1e-9 && i < 200; v += step, i++) {
      const value = Math.round(v / step) * step;
      if (Math.abs(value - (axis === "x" ? ax : ay)) < 1e-9) {
        continue;
      }
      const p = axis === "x" ? map(value, ay) : map(ax, value);
      const t = 0.08;
      ticks.push(
        line(
          axis === "x" ? [p[0], p[1] - t] : [p[0] - t, p[1]],
          axis === "x" ? [p[0], p[1] + t] : [p[0] + t, p[1]],
          { key: `${axis}${i}`, width: 0.025 },
        ),
      );
      if (numbered) {
        const format = o[`${axis}Format`];
        ticks.push(
          number(
            axis,
            format === undefined
              ? String(Number(value.toPrecision(6)))
              : formatAs(value, steppedFormat(format, step)),
            `${axis}${i}n`,
            p,
          ),
        );
      }
    }
  };
  addTicks("x", o.xStep);
  addTicks("y", o.yStep);
  children.push({ kind: "group", key: "ticks", children: ticks });
  if (o.xLabel !== undefined) {
    // Past the arrow's tip, unless the number of a tick at the axis's
    // end reaches there, as "10" under the end of "time (s)" did, the
    // two read as one phrase. Then the label moves clear of it, and
    // stays clear of the data: under the row of numbers, ending at the
    // tip, when the axis runs along the plot's foot, and otherwise on
    // past the number, beside the axis, out of the plot.
    const tip = map(x1, ay);
    const beside = vecAdd(tip, [0.15, -0.12]);
    const reach = Math.max(
      -Infinity,
      ...ticks.flatMap((t) =>
        t.kind === "text" && isXNumber(t.key) ? [roughTextBox(t).x1] : [],
      ),
    );
    const blocked = xOut < 0 && reach > beside[0] - TICK_GAP;
    const foot = Math.min(map(x0, y0)[1], map(x0, y1)[1]);
    children.push(
      !blocked
        ? axisLabel(o.xLabel, "xLabel", beside)
        : tip[1] <= foot + 1e-9
          ? axisLabel(
              o.xLabel,
              "xLabel",
              [tip[0], tip[1] - NUMBER_ROW],
              "right",
            )
          : axisLabel(o.xLabel, "xLabel", [reach + LABEL_APART, beside[1]]),
    );
  }
  if (o.yLabel !== undefined) {
    // Beside the top of the axis, on the side its numbers leave free.
    const numbersRight = yOut > 0 && numbered;
    children.push(
      axisLabel(
        o.yLabel,
        "yLabel",
        vecAdd(map(ax, y1), [numbersRight ? -0.18 : 0.18, 0]),
        numbersRight ? "right" : "left",
      ),
    );
  }
  const plot = (
    f: (x: number) => number,
    opts: Opts & { from?: number; to?: number; samples?: number } = {},
  ): PathElement => {
    const { from, to, samples, ...style } = opts;
    // Samples sit on the grid of the whole x range, so a curve revealed
    // up to a moving "to" keeps its shape; it is clipped to the axes.
    // On a log axis they are spaced evenly along it, as it is drawn.
    const { xs, ys, u, v } = space;
    // A start at or below zero on a log axis starts at its low end.
    const start = xs.to(from ?? x0);
    const raw = P.plot(
      xs.log || ys.log ? (w) => ys.to(f(xs.from(w))) : f,
      Math.max(u[0], xs.log && Number.isNaN(start) ? -Infinity : start),
      Math.min(u[1], xs.to(to ?? x1)),
      samples ?? 160,
      { grid: u, y: v },
    );
    return path(P.transformPath(raw, space.matrix), {
      width: 0.05,
      ...style,
    });
  };
  return { map, plot, el: { kind: "group", key: "axes", color, children } };
}

function vecAdd(a: Vec, b: Vec): Vec {
  return [a[0] + b[0], a[1] + b[1]];
}

/**
 * TeX wrapped in dollars, as in "$\\theta$": the TeX inside, else null.
 * An axis label is a word or two far more often than a symbol, and TeX
 * typesets words as a run of italic variables with their spaces
 * dropped, so labels are plain text unless they ask for math.
 */
function texOf(label: string): string | null {
  const m = /^\s*\$([^$]+)\$\s*$/.exec(label);
  return m === null ? null : m[1]!;
}

/** Whether plain text looks like TeX that was meant to be typeset. */
function looksLikeTex(label: string): boolean {
  return texOf(label) === null && /\\[A-Za-z]|\^/.test(label);
}

function axisLabel(
  label: string,
  key: string,
  at: Vec,
  align: "left" | "right" = "left",
): Element {
  const tex = texOf(label);
  const aligned = align === "left" ? {} : { align };
  return tex === null
    ? text(label, { key, size: 0.32, at, valign: "top", ...aligned })
    : math(tex, { key, size: 0.36, at, valign: "top", ...aligned });
}

/**
 * How far under an x axis its label drops to clear the row of numbers
 * beneath it: the numbers' offset and height, and a little room.
 */
const NUMBER_ROW = 0.16 + 0.26 * 1.25 + 0.06;

/**
 * Room between an x axis's label and the number it moves on past: an
 * em of the label, so the two read apart, not as "10 time (s)".
 */
const LABEL_APART = 0.32;

/** Whether a tick's text is a number on the x axis: "x3n", "xt7n", "xL3000n". */
function isXNumber(key: string | undefined): boolean {
  return key !== undefined && /^x(t|L)?[\w-]*n$/.test(key);
}

/**
 * A tick number's box, roughly, from its characters, since axes() has
 * no shaper to measure with: wide enough for digits and short words.
 * A Plot measures its numbers exactly afterward (tidyAxes).
 */
function roughTextBox(t: TextElement): Extent {
  const size = t.size ?? 0.42;
  const w = t.text.length * size * 0.62;
  const h = size * 1.25;
  const [x, y] = t.at ?? [0, 0];
  const x0 = t.align === "center" ? x - w / 2 : t.align === "right" ? x - w : x;
  const y1 = t.valign === "top" ? y : t.valign === "middle" ? y + h / 2 : y + h;
  return { x0, y0: y1 - h, x1: x0 + w, y1 };
}

// ----- Built-in components --------------------------------------------------

const vecSchema = z.tuple([z.number(), z.number()]);
const colorSchema = z.string();

/**
 * An end of a line drawn between points. Given a node's id instead, the
 * commonest slip, the error says how to end on a node, and that a
 * Connector is what joins two.
 */
function endSchema(use: string) {
  return z.tuple([z.number(), z.number()], {
    error: (issue) => {
      if (typeof issue.input !== "string") {
        return undefined;
      }
      const at = issue.input.includes(".")
        ? issue.input
        : `${issue.input}.right`;
      return `${use} takes points, [x, y] or {"$": "@${at}"}; to join two nodes, use a Connector, whose "from" and "to" are node ids`;
    },
  });
}

/** A text's halo: true for the background's color, or a color. */
export const haloSchema = z.union([z.boolean(), colorSchema]);

const Text = component({
  describe:
    'A line or paragraph of text, drawn centered on 0,0; place it with relations. "strike": true crosses it out, as a myth to be refuted, with a line that is part of the text. "halo": true rings each letter with the background\'s color, so the words read over lines drawn beneath them (a map\'s names over its rivers); a color instead matches what the text sits on.',
  props: z.object({
    text: z.union([z.string(), z.number()]),
    size: z.number().positive().default(0.42),
    font: z.enum(["sans", "serif", "mono"]).default("sans"),
    weight: z.enum(["regular", "semibold", "bold"]).default("regular"),
    italic: z.boolean().default(false),
    color: colorSchema.optional(),
    align: z.enum(["left", "center", "right"]).default("center"),
    maxWidth: z.number().positive().optional(),
    /** Crossed out, as a myth or a wrong answer is, by a line of its own. */
    strike: z.boolean().default(false),
    halo: haloSchema.optional(),
  }),
  fixes: { sizes: { text: "size" } },
  render: (p) =>
    text(p.text, {
      key: "text",
      size: p.size,
      font: p.font,
      weight: p.weight,
      italic: p.italic,
      align: p.align,
      valign: "middle",
      ...(p.color === undefined ? {} : { color: p.color }),
      ...(p.maxWidth === undefined ? {} : { maxWidth: p.maxWidth }),
      ...(p.strike ? { strike: true } : {}),
      ...(p.halo === undefined ? {} : { halo: p.halo }),
    }),
});

const MathC = component({
  describe:
    'A TeX formula, drawn centered on 0,0. Key terms with \\cssId{key}{...} to morph them, color them with colors: {key: color}, place things against them ("beside": "node.key"), or point at them as @node.key.',
  props: z.object({
    tex: z.string(),
    size: z.number().positive().default(0.5),
    color: colorSchema.optional(),
    colors: z.record(z.string(), colorSchema).optional(),
  }),
  render: (p) =>
    math(p.tex, {
      key: "tex",
      size: p.size,
      align: "center",
      valign: "middle",
      ...(p.color === undefined ? {} : { color: p.color }),
      ...(p.colors === undefined ? {} : { colors: p.colors }),
    }),
});

const LineC = component({
  describe: "A straight line between two points.",
  props: z.object({
    from: endSchema("Line"),
    to: endSchema("Line"),
    color: colorSchema.optional(),
    width: z.number().nonnegative().default(0.04),
    dash: z.array(z.number().positive()).optional(),
  }),
  render: (p) =>
    line(p.from, p.to, {
      key: "line",
      width: p.width,
      ...(p.color === undefined ? {} : { color: p.color }),
      ...(p.dash === undefined ? {} : { dash: p.dash }),
    }),
});

/**
 * Moves both ends of an arrow inward by `gap`, along the curve's own
 * direction at each end, so a bent arrow trims as cleanly as a straight
 * one. A short arrow gives up at most a quarter of its length to each end.
 */
function trimEnds(from: Vec, to: Vec, bend: number, gap: number): [Vec, Vec] {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const length = Math.hypot(dx, dy);
  if (gap <= 0 || length < 1e-9) {
    return [from, to];
  }
  const g = Math.min(gap, length / 4);
  const mid: Vec = [
    (from[0] + to[0]) / 2 - dy * bend,
    (from[1] + to[1]) / 2 + dx * bend,
  ];
  const control: Vec = [
    2 * mid[0] - (from[0] + to[0]) / 2,
    2 * mid[1] - (from[1] + to[1]) / 2,
  ];
  const s = unit([control[0] - from[0], control[1] - from[1]]);
  const e = unit([to[0] - control[0], to[1] - control[1]]);
  return [
    [from[0] + s[0] * g, from[1] + s[1] * g],
    [to[0] - e[0] * g, to[1] - e[1] * g],
  ];
}

/**
 * Whether the curve arrow() draws from `from` to `to` with `bend`,
 * widened by `half` either side, runs into a box. Sampled finely
 * enough for a label: 48 points along an arrow on one screen.
 */
function crossesQuadratic(
  from: Vec,
  to: Vec,
  bend: number,
  half: number,
  box: Extent,
): boolean {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const control: Vec = [
    (from[0] + to[0]) / 2 - 2 * dy * bend,
    (from[1] + to[1]) / 2 + 2 * dx * bend,
  ];
  for (let i = 0; i <= 48; i++) {
    const t = i / 48;
    const u = 1 - t;
    const x = u * u * from[0] + 2 * u * t * control[0] + t * t * to[0];
    const y = u * u * from[1] + 2 * u * t * control[1] + t * t * to[1];
    if (
      x + half > box.x0 &&
      x - half < box.x1 &&
      y + half > box.y0 &&
      y - half < box.y1
    ) {
      return true;
    }
  }
  return false;
}

const ArrowC = component({
  describe:
    'An arrow between two points, optionally labeled. It stops gap short of each point, so an arrow from one box\'s edge to another\'s never touches their borders (gap: 0 to touch). bend bows its middle sideways by that fraction of its length: positive to the left of travel, negative to the right; 0.2 is a gentle arc. The label sits outside the bend unless labelSide says "left" or "right" of travel. To end on a shape\'s outline, give "to": {"$": "edge(@shell, @praise.left)"}, where the outline of shell meets the line toward praise.',
  props: z.object({
    from: endSchema("Arrow"),
    to: endSchema("Arrow"),
    color: colorSchema.optional(),
    width: z.number().nonnegative().default(0.045),
    bend: z.number().default(0),
    gap: z.number().nonnegative().default(0.1),
    double: z.boolean().default(false),
    dash: z.array(z.number().positive()).optional(),
    label: z.string().optional(),
    labelSize: z.number().positive().default(0.32),
    /** Which side of travel the label sits on; auto is the outside of the bend. */
    labelSide: z.enum(["auto", "left", "right"]).default("auto"),
  }),
  render: (p, ctx) => {
    const [from, to] = trimEnds(p.from, p.to, p.bend, p.gap);
    // Width 0 hides the arrow, its filled heads with its line.
    const a =
      p.width > 0
        ? arrow(from, to, {
            key: "arrow",
            width: p.width,
            bend: p.bend,
            double: p.double,
            ...(p.color === undefined ? {} : { color: p.color }),
            ...(p.dash === undefined ? {} : { dash: p.dash }),
          })
        : null;
    if (p.label === undefined) {
      return a;
    }
    const dx = p.to[0] - p.from[0];
    const dy = p.to[1] - p.from[1];
    // The curve's own midpoint, then out to one side of travel: the left
    // normal, or the right; by default whichever side the curve bows to.
    const left = unit([-dy, dx]);
    const side =
      p.labelSide === "left"
        ? 1
        : p.labelSide === "right"
          ? -1
          : p.bend < 0
            ? -1
            : 1;
    const label = (at: Vec) =>
      text(p.label!, {
        key: "label",
        size: p.labelSize,
        at,
        align: "center",
        valign: "middle",
        ...(p.color === undefined ? {} : { color: p.color }),
      });
    // Far enough out that the label's box clears the shaft: how far the
    // box reaches toward the shaft depends on which way the arrow runs,
    // half the label's height beside a level arrow but half its width
    // beside an upright one, which a fixed step put across the shaft.
    // Beside a diagonal, it moves straight across or straight up, level
    // with the middle or over it, not out along the normal, which left
    // a long label level with the arrow's tail.
    const box = ctx.measure(label([0, 0]));
    const w = box.x1 - box.x0;
    const h = box.y1 - box.y0;
    const n: Vec = [left[0] * side, left[1] * side];
    const reach = (Math.abs(n[0]) * w) / 2 + (Math.abs(n[1]) * h) / 2;
    const shift = besideLine(
      w,
      h,
      n,
      Math.max(p.labelSize * 0.85 - reach, p.width / 2 + p.labelSize * 0.15),
    );
    const mid: Vec = [
      (p.from[0] + p.to[0]) / 2 - dy * p.bend + shift[0],
      (p.from[1] + p.to[1]) / 2 + dx * p.bend + shift[1],
    ];
    // Beside the middle is clear of it, but a deep bend can bring the
    // ends of the curve round into a label on its inside.
    const placed = {
      x0: box.x0 + mid[0],
      y0: box.y0 + mid[1],
      x1: box.x1 + mid[0],
      y1: box.y1 + mid[1],
    };
    if (
      p.width > 0 &&
      crossesQuadratic(from, to, p.bend, p.width / 2, placed)
    ) {
      ctx.warn(
        `its label "${p.label}" lies across its own shaft, which bends round into it; ${p.labelSide === "auto" ? "" : 'let labelSide be "auto", which puts the label outside the bend, or '}bend it less or shorten the label`,
        "label",
      );
    }
    return [a, label(mid)];
  },
  anchors: (p) => ({ from: p.from, to: p.to }),
});

const dotProps = z.object({
  at: vecSchema.default([0, 0]),
  r: z.number().positive().default(0.08),
  color: colorSchema.default("ink"),
  label: z.string().optional(),
  labelSide: z.enum(["right", "left", "above", "below"]).default("right"),
  /** The label's text size, named as Box and Text name theirs. */
  size: z.number().positive().default(0.32),
  halo: haloSchema.optional(),
  /** Hollow: a ring rather than a filled dot. */
  ring: z.boolean().default(false),
  /** A ring spreading out from it each time this passes a whole number. */
  ripple: z.number().optional(),
});

/** A Dot's drawing: its marker, and its label beside it. */
function dotDrawing(p: z.infer<typeof dotProps>): Rendered {
  const dot = marker(
    (r, style) => circle(r, { ...style, at: p.at }),
    p.r,
    p.color,
    p.ring,
    p.ripple,
  );
  if (p.label === undefined) {
    return dot.length === 1 ? dot[0]! : dot;
  }
  // The gap grows with the label, as it would beside larger type.
  const off = p.r + 0.12 * (p.size / 0.32);
  const side = p.labelSide;
  return [...dot, dotLabel(p, side, off)];
}

const Dot = component({
  describe:
    'A filled dot at a point, with an optional label beside it; size is the label\'s text size, as a Box\'s is. "ring": true draws it hollow, a ring, to mark a place without covering it. "ripple" sends a ring out from it, fading as it spreads, one ripple for each whole number the value passes: read a clock param, {"$": "t"}, to keep it pulsing. "halo": true rings the label\'s letters with the background\'s color, so it reads over lines beneath it. Many labeled points (towns on a map): one Dots node, which picks each label\'s side.',
  props: dotProps,
  render: (p) => dotDrawing(p),
  // The dot and its label without the ripple spreading from it, so
  // what is placed beside a rippling dot holds still.
  bounds: (p, ctx) => {
    const b = ctx.measure(dotDrawing({ ...p, ripple: undefined }));
    return [b.x0, b.y0, b.x1, b.y1];
  },
  anchors: (p) => ({ dot: p.at }),
});

/** A Dot's label, on its side of the dot, `off` from its middle. */
function dotLabel(
  p: z.infer<typeof dotProps>,
  side: "right" | "left" | "above" | "below",
  off: number,
): TextElement {
  return text(p.label!, {
    key: "label",
    size: p.size,
    color: p.color,
    at: [
      p.at[0] + (side === "right" ? off : side === "left" ? -off : 0),
      p.at[1] + (side === "above" ? off : side === "below" ? -off : 0),
    ],
    align: side === "right" ? "left" : side === "left" ? "right" : "center",
    valign: side === "above" ? "bottom" : side === "below" ? "top" : "middle",
    ...(p.halo === undefined ? {} : { halo: p.halo }),
  });
}

/** Room between what a brace spans and the brace, and the brace and its label. */
const BRACE_GAP = 0.1;

/** How far a brace's tip stands out from its arms, by the length it spans. */
const BRACE_DEPTH = { min: 0.12, max: 0.24, per: 0.08 };

/**
 * Where a cubic quarter of an ellipse puts its control points: this
 * share of each radius along the tangents.
 */
const KAPPA = 0.5523;

const Brace = component({
  describe:
    'A curly brace along one side of a node or a part of one, with a label beyond its tip, as a lecture marks a term. {"to": "eq.w", "label": "weights ≥ 0"} sets a brace under the TeX term keyed w; a list, {"to": ["row.a", "row.c"]}, spans them all. side: "below" (default), "above", "left" or "right". A label in dollars is TeX: "$w_i \\\\ge 0$". It reads where its term is, so it follows the term when the formula changes. Takes no place: it draws where its term is.',
  props: z.object({
    /**
     * What the brace spans: "node.part" (a TeX term, a keyed element) or
     * a node, or a list of them, spanned together, as the items of a
     * Row or the cells of a table's column.
     */
    to: z.union([z.string(), z.array(z.string()).min(1)]),
    label: z.string().optional(),
    side: z.enum(["below", "above", "left", "right"]).default("below"),
    color: colorSchema.default("ink"),
    /** The label's text size. */
    size: z.number().positive().default(0.32),
    width: z.number().positive().default(0.035),
  }),
  nodeProps: ["to"],
  render: (p, ctx) => {
    let b: Extent | undefined;
    for (const name of typeof p.to === "string" ? [p.to] : p.to) {
      const { node, part } = splitPart(name);
      const info = ctx.nodeInfo(node);
      if (info === undefined) {
        // The evaluator has already reported the name as missing.
        return null;
      }
      const box = part === undefined ? info.box : info.parts[part];
      if (box === undefined) {
        throw new RenderError(
          `"${name}" is a point, and a brace spans a box: name a TeX term, a keyed element or a node`,
          "to",
        );
      }
      b = b === undefined ? box : union(b, box);
    }
    if (b === undefined) {
      return null;
    }
    // Drawn in a frame along the side: u runs along it, v outward. The
    // brace's arms touch v = 0 and its tip stands out to v = 2d.
    const horizontal = p.side === "below" || p.side === "above";
    const [u0, u1] = horizontal ? [b.x0, b.x1] : [b.y0, b.y1];
    const out = p.side === "below" || p.side === "left" ? -1 : 1;
    const base =
      p.side === "below"
        ? b.y0
        : p.side === "above"
          ? b.y1
          : p.side === "left"
            ? b.x0
            : b.x1;
    const toScene = (u: number, v: number): Vec => {
      const w = base + out * (BRACE_GAP + v);
      return horizontal ? [u, w] : [w, u];
    };
    const span = u1 - u0;
    const d =
      Math.min(
        BRACE_DEPTH.max,
        Math.max(BRACE_DEPTH.min, span * BRACE_DEPTH.per),
      ) / 2;
    const r = Math.min(d, span / 4);
    const um = (u0 + u1) / 2;
    const k = KAPPA;
    const b2 = new P.PathBuilder();
    const move = (u: number, v: number) => b2.moveTo(...toScene(u, v));
    const curve = (c: number[]) => {
      const [a, bb, cc, dd, e, f] = c as [
        number,
        number,
        number,
        number,
        number,
        number,
      ];
      b2.cubicTo(...toScene(a, bb), ...toScene(cc, dd), ...toScene(e, f));
    };
    const lineTo = (u: number, v: number) => b2.lineTo(...toScene(u, v));
    // Down from the left arm, along, out to the tip, and back the same
    // way to the right arm, each turn a quarter of an ellipse.
    move(u0, 0);
    curve([u0, d * k, u0 + r * (1 - k), d, u0 + r, d]);
    lineTo(um - r, d);
    curve([um - r + r * k, d, um, 2 * d - d * k, um, 2 * d]);
    curve([um, 2 * d - d * k, um + r - r * k, d, um + r, d]);
    lineTo(u1 - r, d);
    curve([u1 - r + r * k, d, u1, d * k, u1, 0]);
    const brace: PathElement = {
      kind: "path",
      key: "brace",
      d: b2.build(),
      stroke: p.color,
      fill: null,
      width: p.width,
      cap: "round",
      join: "round",
    };
    if (p.label === undefined) {
      return brace;
    }
    const at = toScene(um, 2 * d + BRACE_GAP);
    const where = {
      key: "label",
      at,
      color: p.color,
      align:
        p.side === "left"
          ? ("right" as const)
          : p.side === "right"
            ? ("left" as const)
            : ("center" as const),
      valign:
        p.side === "below"
          ? ("top" as const)
          : p.side === "above"
            ? ("bottom" as const)
            : ("middle" as const),
    };
    const tex = texOf(p.label);
    return [
      brace,
      tex === null
        ? text(p.label, { ...where, size: p.size })
        : math(tex, { ...where, size: p.size * 1.15 }),
    ];
  },
});

/** Room between a ring's marks and an arc drawn beside them. */
const ARC_GAP = 0.14;

/** How far a bracket's ends turn in toward the ring. */
const ARC_TICK = 0.16;

/**
 * Where a name puts a point on a ring, and how wide the mark there is:
 * a part's middle and half its width, an anchor's point, or a node's
 * middle. Undefined when the evaluator has already said the name is
 * missing.
 */
function ringPoint(
  ctx: RenderContext,
  name: string,
  prop: string,
): { at: Vec; half: number } | undefined {
  const { node, part } = splitPart(name);
  const info = ctx.nodeInfo(node);
  if (info === undefined) {
    return undefined;
  }
  if (part === undefined) {
    const b = info.box;
    return {
      at: [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2],
      half: Math.min(b.x1 - b.x0, b.y1 - b.y0) / 2,
    };
  }
  const box = info.parts[part];
  if (box !== undefined) {
    return {
      at: [(box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2],
      half: Math.max(box.x1 - box.x0, box.y1 - box.y0) / 2,
    };
  }
  const anchor = info.anchors[part];
  if (anchor !== undefined) {
    return { at: anchor, half: 0 };
  }
  throw new RenderError(
    `"${name}" names no part or anchor of "${node}"; name one it has, such as a PitchClock's "clock.G"`,
    prop,
  );
}

const Arc = component({
  describe:
    'An arc along a ring from one of its parts to another, following the ring. It is a curved "bracket" beside the parts it spans (the default), an "arrow" running from one to the other, or a "sector", a band over them. {"from": "clock.F", "to": "clock.G", "label": "I–IV–V"} brackets F, C and G on a circle of fifths; {"kind": "arrow", "from": "clock.C", "to": "clock.A", "label": "add a sharp"} runs clockwise outside it. It goes "clockwise" from "from" to "to" (default), "counterclockwise", or the "shorter" way; "side": "outside" (default) or "inside" the ring. The ring\'s center is the middle of the node "from" names, or of "around". Works on any ring: a PitchClock, a Dial, a Cycle. Takes no place: it follows the ring as it moves. Keyed parts: arc, head, ends, band, label.',
  props: z.object({
    /** Where it starts: a part ("clock.F") or an anchor of a node. */
    from: z.string(),
    to: z.string(),
    /** The node whose middle is the ring's center; by default "from"'s. */
    around: z.string().optional(),
    kind: z.enum(["bracket", "arrow", "sector"]).default("bracket"),
    way: z
      .enum(["clockwise", "counterclockwise", "shorter"])
      .default("clockwise"),
    side: z.enum(["outside", "inside"]).default("outside"),
    label: z.string().optional(),
    color: colorSchema.default("teal"),
    /** The label's text size. */
    size: z.number().positive().default(0.3),
    width: z.number().positive().default(0.04),
  }),
  nodeProps: ["from", "to", "around"],
  render: (p, ctx) => {
    const a = ringPoint(ctx, p.from, "from");
    const b = ringPoint(ctx, p.to, "to");
    const ring = splitPart(p.around ?? p.from).node;
    const info = ctx.nodeInfo(ring);
    if (a === undefined || b === undefined || info === undefined) {
      return null;
    }
    const box = info.box;
    const c: Vec = [(box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2];
    const ra = Math.hypot(a.at[0] - c[0], a.at[1] - c[1]);
    const rb = Math.hypot(b.at[0] - c[0], b.at[1] - c[1]);
    if (ra < 1e-6 || rb < 1e-6) {
      throw new RenderError(
        `"${ra < 1e-6 ? p.from : p.to}" sits at the middle of "${ring}", so it is on no ring round it; name parts round the edge, or the node they ring with "around"`,
        ra < 1e-6 ? "from" : "to",
      );
    }
    const r = (ra + rb) / 2;
    const a0 = libm.atan2(a.at[1] - c[1], a.at[0] - c[0]);
    const a1 = libm.atan2(b.at[1] - c[1], b.at[0] - c[0]);
    // The sweep from a0 to a1, negative going clockwise (y is up).
    const cw = -((((a0 - a1) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI));
    const ccw = cw + 2 * Math.PI;
    let sweep =
      p.way === "clockwise"
        ? cw
        : p.way === "counterclockwise"
          ? ccw
          : Math.abs(cw) <= ccw
            ? cw
            : ccw;
    if (Math.abs(sweep) < 1e-9) {
      throw new RenderError(
        `"from" and "to" are the same place on the ring; an arc needs two`,
        "to",
      );
    }
    const dir = Math.sign(sweep);
    const half = Math.max(a.half, b.half);
    const out = p.side === "outside" ? 1 : -1;
    const at = (radius: number, angle: number): Vec => [
      c[0] + radius * libm.cos(angle),
      c[1] + radius * libm.sin(angle),
    ];
    const children: Element[] = [];
    // The label beyond the middle of the arc, set off from it on the
    // side away from the ring.
    const labelAt = (radius: number) => {
      if (p.label === undefined) {
        return;
      }
      const mid = a0 + sweep / 2;
      const cos = libm.cos(mid) * out;
      const sin = libm.sin(mid) * out;
      children.push(
        text(p.label, {
          key: "label",
          at: at(radius + out * 0.12, mid),
          size: p.size,
          color: p.color,
          align: cos > 0.35 ? "left" : cos < -0.35 ? "right" : "center",
          valign: sin > 0.35 ? "bottom" : sin < -0.35 ? "top" : "middle",
        }),
      );
    };
    if (p.kind === "sector") {
      // A band over the marks it spans, reaching half a mark past each.
      const pad = half > 0 ? (half * 1.15) / r : 0.1;
      const s0 = a0 - dir * pad;
      const s1 = a0 + sweep + dir * pad;
      const inner = Math.max(0, r - half * 1.3 - 0.05);
      const outer = r + half * 1.3 + 0.05;
      const band = new P.PathBuilder();
      P.arcSegments(band, c[0], c[1], outer, outer, s0, s1, true);
      if (inner > 0) {
        P.arcSegments(band, c[0], c[1], inner, inner, s1, s0, false);
      } else {
        band.lineTo(c[0], c[1]);
      }
      band.close();
      // A tint with no edge: it lies over what it marks without
      // drawing lines through it.
      children.push(
        path(band.build(), {
          key: "band",
          fill: p.color,
          opacity: 0.25,
          stroke: null,
        }),
      );
      labelAt(p.side === "outside" ? outer : inner);
      return children;
    }
    const radius = r + out * (half + ARC_GAP);
    if (radius <= 0) {
      throw new RenderError(
        `the ring is too small for an arc inside it; give "side": "outside"`,
        "side",
      );
    }
    if (p.kind === "bracket") {
      // Spanning the marks at each end, its ends turned in toward them.
      const pad = half > 0 ? (half * 0.9) / radius : 0;
      const s0 = a0 - dir * pad;
      const s1 = a0 + sweep + dir * pad;
      children.push(
        path(P.arc(c[0], c[1], radius, s0, s1), {
          key: "arc",
          color: p.color,
          width: p.width,
          cap: "round",
        }),
        group({ key: "ends", color: p.color }, [
          line(at(radius, s0), at(radius - out * ARC_TICK, s0), {
            key: "start",
            width: p.width,
            cap: "round",
          }),
          line(at(radius, s1), at(radius - out * ARC_TICK, s1), {
            key: "end",
            width: p.width,
            cap: "round",
          }),
        ]),
      );
      labelAt(radius);
      return children;
    }
    // An arrow from beside one mark to beside the other, its head along
    // the ring where it ends.
    const head = Math.min(0.22, (Math.abs(sweep) * radius) / 3);
    const trim = half > 0 ? (half * 0.6) / radius : 0;
    const s0 = a0 + dir * trim;
    const s1 = a0 + sweep - dir * trim;
    const back = s1 - (dir * head * 1.1) / radius;
    if (dir * (back - s0) <= 0) {
      throw new RenderError(
        `"from" and "to" are too close for an arrow between them; bracket them, or name parts farther apart`,
        "to",
      );
    }
    const tip = at(radius, s1);
    // Along the ring at the tip, the way the arrow goes.
    const along: Vec = [-libm.sin(s1) * dir, libm.cos(s1) * dir];
    const base: Vec = [
      tip[0] - along[0] * head * 1.1,
      tip[1] - along[1] * head * 1.1,
    ];
    const w = head * 0.55;
    children.push(
      path(P.arc(c[0], c[1], radius, s0, back), {
        key: "arc",
        color: p.color,
        width: p.width,
        cap: "round",
      }),
      path(
        P.polyline(
          [
            tip,
            [base[0] - along[1] * w, base[1] + along[0] * w],
            [base[0] + along[1] * w, base[1] - along[0] * w],
          ],
          true,
        ),
        { key: "head", fill: p.color, stroke: null },
      ),
    );
    labelAt(radius);
    return children;
  },
});

const boxProps = z.object({
  label: z.string().optional(),
  /** A smaller second line under the label, such as a source path. */
  caption: z.string().optional(),
  width: z.number().positive().optional(),
  height: z.number().positive().optional(),
  color: colorSchema.default("blue"),
  fill: colorSchema.optional(),
  size: z.number().positive().default(0.38),
  pad: z.number().nonnegative().default(0.3),
  radius: z.number().nonnegative().default(0.12),
  /**
   * "cylinder" draws it as a drum seen a little from above, the shape
   * diagrams give a database or a store, its text on the front.
   */
  shape: z.enum(["rounded", "cylinder"]).default("rounded"),
});

/** A caption's size, as a fraction of its label's. */
const CAPTION = 0.72;

/** The pad above and below a label with a caption, as a fraction of pad. */
const STACKED_PAD = 0.6;

/**
 * The least room a line of a Box's text keeps from each side before it
 * wraps, measured from its letters' ink: the stroke's inner half and a
 * hair. Text that fits on one line keeps it even where it reaches into
 * the padding, as boxes sized by hand were made to hold it. Measured
 * from the letters' advances, as it once was, "Outsider reads" wrapped
 * in a box 2.7 wide that its ink clears by 0.05 a side.
 */
const WRAP_MARGIN = 0.05;

/**
 * The room a line of a Box's text keeps from each side, from its ink,
 * that a suggested width leaves it. A line that fits is never warned
 * of, however near the border: a row of narrow memory cells with
 * captions just inside them reads fine, and a warning there would
 * teach an author to ignore warnings.
 */
const ROOM = 0.12;

/**
 * How much wider than its box a line of a Box's text may need to be
 * for its wrapping to be warned of: one that nearly fits reads as
 * broken, while a sentence wrapped in a narrow box was meant to wrap.
 */
const NEAR_FIT = 1.25;

/**
 * A Box's size and its text, the label over the caption, centered
 * together. With a width, text too long for one line wraps to fit
 * inside the padding, so a long label takes more lines rather than
 * running past the edges; with no height, the box grows to hold them.
 *
 * A wrap is warned of only where it looks like an accident. A box
 * given a height that holds the wrapped lines was made for them, as a
 * row of boxes each holding a two-line label is: the warning there
 * would ask for a width the author has already declined. Text that
 * breaks its own lines has said where they break, so a wrap that adds
 * one is an accident whatever the height, as "Read · Edit · Bash ·
 * Grep ·" left "WebSearch" alone on a line of its own.
 */
function boxLayout(
  p: z.infer<typeof boxProps>,
  ctx: RenderContext,
  warn = false,
): { w: number; h: number; texts: TextElement[] } {
  const wraps: { message: string; prop: string; broken: boolean }[] = [];
  const line = (
    value: string | undefined,
    prop: "label" | "caption",
    opts: Omit<TextElement, "kind" | "text">,
  ): { el: TextElement; box: Extent } | null => {
    if (value === undefined) {
      return null;
    }
    const el = text(value, { align: "center", valign: "middle", ...opts });
    const box = ctx.measure(el);
    const inked = boxWidth(ctx.ink(el));
    const need = inked + 2 * WRAP_MARGIN;
    // The width to suggest: one that holds the line with room to spare.
    const roomy = Math.ceil((inked + 2 * ROOM) * 20) / 20;
    if (p.width === undefined || need <= p.width) {
      return { el, box };
    }
    const wrapped = { ...el, maxWidth: Math.max(p.size, p.width - 2 * p.pad) };
    const out = ctx.measure(wrapped);
    // Lines the wrap adds to those the text breaks itself.
    const added = Math.round(
      (boxHeight(out) - boxHeight(box)) / (opts.size! * 1.3),
    );
    const lines = value.split("\n").length + added;
    if (warn && added > 0 && need <= p.width * NEAR_FIT) {
      wraps.push({
        message: `its ${prop} "${value}" wraps to ${lines} lines in a width of ${p.width}; a width of ${roomy} keeps it from wrapping`,
        prop,
        broken: value.includes("\n"),
      });
    }
    return { el: wrapped, box: out };
  };
  const labelLine = line(p.label, "label", {
    key: "label",
    size: p.size,
    color: "ink",
  });
  const captionLine = line(p.caption, "caption", {
    key: "caption",
    // Never under the legible floor, nor over the label (#160).
    size: Math.min(p.size, Math.max(p.size * CAPTION, MIN_TEXT_SIZE)),
    color: "gray-light",
  });
  const label = labelLine?.el ?? null;
  const caption = captionLine?.el ?? null;
  const lb = labelLine?.box ?? null;
  const cb = captionLine?.box ?? null;
  const lh = lb === null ? 0 : boxHeight(lb);
  const ch = cb === null ? 0 : boxHeight(cb);
  // Each line's box already holds room for ascenders and descenders,
  // so two stacked lines need only a hair between them, and less pad
  // above and below than one line alone: a captioned box sized as a
  // label's plus a caption's with a label's full pad stood half again
  // as tall as its neighbors, when a unit held it.
  const stacked = lb !== null && cb !== null;
  const gap = stacked ? p.size * 0.1 : 0;
  const padY = stacked ? p.pad * STACKED_PAD : p.pad;
  const texts: TextElement[] = [];
  // Alone, the label sits on the middle, as it always has.
  if (label !== null) {
    texts.push({ ...label, at: [0, (ch + gap) / 2] });
  }
  if (caption !== null) {
    texts.push({ ...caption, at: [0, -(lh + gap) / 2] });
  }
  const none = lb === null && cb === null;
  const w =
    p.width ??
    (none
      ? 2
      : Math.max(
          lb === null ? 0 : boxWidth(lb),
          cb === null ? 0 : boxWidth(cb),
        ) +
        2 * p.pad);
  const h = p.height ?? (none ? 1 : lh + gap + ch + 2 * padY);
  // Held by its height: the letters clear the top and bottom by as
  // much as a line that fits keeps from the sides.
  const held =
    p.height !== undefined &&
    boxHeight(ctx.ink(texts)) + 2 * WRAP_MARGIN <= p.height;
  for (const { message, prop, broken } of wraps) {
    if (!held || broken) {
      ctx.warn(message, prop);
    }
  }
  return { w, h, texts };
}

const Box = component({
  describe:
    'A rounded box, sized to its label unless width and height are given. With a width, a long label wraps and the box grows taller, unless height is given. caption adds a smaller second line, such as a source path. "cylinder" is a database drum. Anchors: in (left middle) and out (right middle).',
  props: boxProps,
  fixes: { sizes: { label: "size", caption: "size" } },
  render: (p, ctx) => {
    const { w, h, texts } = boxLayout(p, ctx, true);
    const fill = p.fill ?? mix(p.color, PALETTE.background!, 0.82);
    if (p.shape === "cylinder") {
      const c = cylinderOf(p, w, h);
      return [
        path(c.body, { key: "box", stroke: p.color, fill }),
        path(c.lid, { key: "lid", stroke: p.color, fill: null }),
        ...texts.map((t) => ({
          ...t,
          at: [t.at![0], t.at![1] + c.front] as Vec,
        })),
      ];
    }
    return [
      rect(w, h, { key: "box", radius: p.radius, color: p.color, fill }),
      ...texts,
    ];
  },
  anchors: (p, ctx) => {
    const { w, h } = boxLayout(p, ctx);
    const y = p.shape === "cylinder" ? cylinderOf(p, w, h).front : 0;
    return { in: [-w / 2, y], out: [w / 2, y] };
  },
});

/**
 * A Box drawn as a drum: its outline (the sides, the bottom's curve and
 * the top's far rim), the lid's whole rim, and where the middle of its
 * front is, which its text and anchors sit on. A height given is the
 * whole drum's; otherwise the drum is the box's height plus its lid and
 * the bottom's curve, so the text keeps the room a box gives it.
 */
function cylinderOf(
  p: z.infer<typeof boxProps>,
  w: number,
  h: number,
): { body: P.Path; lid: P.Path; front: number } {
  const ry = Math.min(0.25, Math.max(0.08, 0.1 * w));
  const H = p.height ?? h + 2 * ry;
  const top = H / 2 - ry;
  const bottom = -H / 2 + ry;
  const body = new P.PathBuilder();
  P.arcSegments(body, 0, top, w / 2, ry, 0, Math.PI, true);
  P.arcSegments(body, 0, bottom, w / 2, ry, Math.PI, 2 * Math.PI, false);
  const lid = new P.PathBuilder();
  P.arcSegments(lid, 0, top, w / 2, ry, 0, 2 * Math.PI, true);
  // The front runs from the lid's near rim down to the bottom's curve.
  return { body: body.close().build(), lid: lid.close().build(), front: -ry };
}

const Shape = component({
  describe:
    'A path through points (smooth if asked) or from SVG path data in scene units, y up. anchors names points in the same coordinates, {"inA": [-0.65, 0.6], "out": [0, -0.6]}, read as @alu.inA by expressions and as "alu.inA" by Connectors and placement, and moving with the shape.',
  props: z.object({
    points: z.array(vecSchema).optional(),
    d: z.string().optional(),
    smooth: z.boolean().default(false),
    closed: z.boolean().default(false),
    color: colorSchema.optional(),
    fill: colorSchema.optional(),
    width: z.number().nonnegative().default(0.04),
    dash: z.array(z.number().positive()).optional(),
    anchors: z.record(z.string(), vecSchema).default({}),
  }),
  render: (p) => {
    const style = {
      key: "shape",
      width: p.width,
      ...(p.color === undefined ? {} : { color: p.color }),
      ...(p.fill === undefined ? {} : { fill: p.fill }),
      ...(p.dash === undefined ? {} : { dash: p.dash }),
    };
    if (p.d !== undefined) {
      return path(p.d, style);
    }
    const pts = p.points ?? [];
    return path(
      p.smooth ? P.smooth(pts, p.closed) : P.polyline(pts, p.closed),
      style,
    );
  },
  // Named points of a drawing made inline, so wiring to an ALU's inputs
  // needs no component written just to declare them.
  anchors: (p) => p.anchors,
});

const plotPoint = z.object({
  x: z.number(),
  /** Its y, unless it sits "on" a curve, which gives the y at its x. */
  y: z.number().optional(),
  /** The name of a curve to sit on at its x. */
  on: z.string().optional(),
  color: colorSchema.default("yellow"),
  r: z.number().positive().default(0.09),
  label: z.string().optional(),
  labelSide: z.enum(["right", "left", "above", "below"]).default("above"),
});

const plotLine = z.object({
  from: z.tuple([z.number(), z.number()]),
  to: z.tuple([z.number(), z.number()]),
  /** Draws the whole line through both points, across the plot. */
  extend: z.boolean().default(false),
  color: colorSchema.default("yellow"),
  width: z.number().nonnegative().default(0.035),
  dash: z.array(z.number().positive()).optional(),
});

const plotEntry = z.union([z.string(), plotCurve]);

/** A tick at a chosen value: 7, or {"value": 7, "label": "1 week"}. */
const tickSchema = z.union([
  z.number(),
  z.object({ value: z.number(), label: z.string().optional() }),
]);

const plotProps = z.object({
  f: z.union([plotEntry, z.array(plotEntry)]).optional(),
  /** Draws every function only from this x on. */
  from: z.number().optional(),
  /** Draws every function only up to this x. */
  to: z.number().optional(),
  x: z.tuple([z.number(), z.number()]).default([-3, 3]),
  y: z.tuple([z.number(), z.number()]).default([-1, 9]),
  width: z.number().positive().default(7),
  height: z.number().positive().default(4.5),
  xStep: z.number().positive().optional(),
  yStep: z.number().positive().optional(),
  xLog: z.boolean().optional(),
  yLog: z.boolean().optional(),
  xLabel: z.string().optional(),
  yLabel: z.string().optional(),
  /** Each tick's number; false for bare ticks. */
  numbers: z.boolean().default(true),
  color: colorSchema.default("blue"),
  colors: z.array(colorSchema).optional(),
  points: z.record(z.string(), plotPoint).default({}),
  lines: z.array(plotLine).default([]),
  regions: z.record(z.string(), plotRegion).optional(),
  xAxisAt: z.union([z.enum(["bottom", "top"]), z.number()]).optional(),
  yAxisAt: z.union([z.enum(["left", "right"]), z.number()]).optional(),
  xTicks: z.array(tickSchema).optional(),
  yTicks: z.array(tickSchema).optional(),
  /** How the ticks' numbers are written, as format() takes it. */
  xFormat: z.record(z.string(), z.unknown()).optional(),
  yFormat: z.record(z.string(), z.unknown()).optional(),
  asymptotes: z.array(plotAsymptote).optional(),
  bars: z.array(plotBar).optional(),
  /**
   * Lists the labeled curves in a key inside the plot, in place of
   * labels at their ends: true for the first corner clear of the
   * curves, or the corner to take.
   */
  legend: z.union([z.boolean(), z.enum(LEGEND_CORNERS)]).optional(),
});

const Plot = component({
  describe:
    'Axes with curves plotted on them, centered on 0,0. f is a formula in x and the scene\'s params, such as "lr * x^2", or a list of them. Curves are clipped to the x and y ranges, and from and to draw them only over part of x: to: {"$": "t"} reveals them as t animates. An entry of f may be {"f", "name"?, "color"?, "from"?, "to"?, "dash"?, "width"?, "label"?} to give one curve its own color, reveal, dashes and a label at its visible end: beside the axes for a curve that ends at the right edge, in room the plot holds so its box never changes, and in the order of the curves\' ends, with a leader where it must stand off; "labelSide" ("right", "left", "above", "below") or "labelAt" [x, y] places one, and "legend": true (or a corner, "top right") lists the labeled curves in a key instead; "steps": true draws a step function such as "primepi(x)" with its jumps exact. Instead of "f", an entry may be a curve in t, {"x": "cos(t)", "y": "sin(t)", "t": [0, 6.283]} or {"xy": "zeta([0.5, t])", "t": [0, 40]}, whose from and to are values of t; or a series of points computed elsewhere, {"data": [[1, 0.5], [2, 1.2], …], "steps"?, "dots"?: true or a radius, "line"?: false}. regions (by name) shade the plot in its own x and y: {"x": [0, 1]} a strip, {"y": [a, b]} a band, {"above": 3} or {"below": "x^2"} one side of a value, formula or series, {"between": ["sin(x)", 0]} the area between two; limits given together all hold; "color", "opacity" (0.25), "label", "labelAt" [x, y]. xLog or yLog: true make an axis logarithmic, with ticks at powers of ten. xTicks and yTicks place ticks at chosen values, [7, {"value": 365, "label": "1 year"}]. xFormat and yFormat write the numbers on the ticks as format() does: {"style": "currency", "compact": true} reads "$20K", {"style": "percent"} "5%"; "style" is "number", "currency" or "percent", "digits" after the point (those the step shows unless given), "compact": true, "currency" ("USD"). xAxisAt ("bottom", "top" or a y) and yAxisAt ("left", "right" or an x) move an axis off 0. xLabel and yLabel are plain text; wrap TeX in dollars for math: "$\\\\theta$". points (by name) and lines are given in the plot\'s own x/y, so they sit exactly on its curves; a point with "on": a curve\'s name and an "x" sits on that curve, its y read as the curve is drawn; lines are clipped to the plot, points outside it are not drawn, and extend: true draws the whole line through two points (a secant or tangent). asymptotes: [{"y": -400, "label"?}] are dashed lines, and one off the range is drawn past the edge across a break in the axis. bars: [{"y": 2, "to": 90, "label"?, "from"?, "name"?}] run across from the y axis (or {"x", "to"} up from the x axis), from the low end of a log axis. Parts: each point, bar and asymptote by name. Anchors: origin, and each point by name (@plot.a).',
  props: plotProps,
  // Curve labels are laid out at rest and kept (plot-labels.ts); a plot
  // with none makes no such choice.
  steady: (props) => {
    const f = (props as { f?: unknown } | undefined)?.f;
    return (Array.isArray(f) ? f : [f]).some(
      (e) => typeof e === "object" && e !== null && "label" in e,
    );
  },
  render: (p, ctx) => {
    for (const axis of ["x", "y"] as const) {
      const log = p[`${axis}Log`] === true;
      const bad = log ? logRange(p[axis], axis) : null;
      if (bad !== null) {
        throw new RenderError(bad, axis);
      }
      const chosen = p[`${axis}Ticks`];
      if (p[`${axis}Step`] !== undefined && (log || chosen !== undefined)) {
        ctx.warn(
          chosen !== undefined
            ? `${axis}Step is ignored beside ${axis}Ticks, which place the ticks; leave it out, or drop it with a set's "${axis}Step": null`
            : `${axis}Step is ignored on a log axis, whose ticks fall at each power of ten; leave it out, or drop it with a set's "${axis}Step": null`,
          `${axis}Step`,
        );
      }
      const [lo, hi] = [Math.min(...p[axis]), Math.max(...p[axis])];
      const stray = (chosen ?? [])
        .map((t) => (typeof t === "number" ? t : t.value))
        .filter((v) => v < lo || v > hi || (log && v <= 0));
      if (stray.length > 0) {
        ctx.warn(
          `${axis}Ticks at ${stray.join(", ")} ${stray.length === 1 ? "lies" : "lie"} outside the ${axis} range [${p[axis].join(", ")}], so ${stray.length === 1 ? "it is" : "they are"} not drawn; widen "${axis}" or drop ${stray.length === 1 ? "it" : "them"}`,
          `${axis}Ticks`,
        );
      }
      const at = p[axis === "x" ? "yAxisAt" : "xAxisAt"];
      if (typeof at === "number" && (at < lo || at > hi)) {
        ctx.warn(
          `${axis === "x" ? "yAxisAt" : "xAxisAt"} is ${at}, outside the ${axis} range [${p[axis].join(", ")}], so the axis is drawn at its ${at < lo ? "low" : "high"} end; give a value within the range, or "${axis === "x" ? (at < lo ? "left" : "right") : at < lo ? "bottom" : "top"}"`,
          axis === "x" ? "yAxisAt" : "xAxisAt",
        );
      }
    }
    const space = plotSpace(p);
    const made = axes(axesOptions(p));
    const a = { ...made, el: tidyAxes(made.el, p, ctx) };
    const entries = curvesOf(p);
    for (const [prop, label] of [
      ["xLabel", p.xLabel],
      ["yLabel", p.yLabel],
    ] as const) {
      if (label !== undefined && looksLikeTex(label)) {
        ctx.warn(
          `${prop} ${JSON.stringify(label)} looks like TeX, but labels are plain text unless wrapped in dollars; to typeset it, write ${JSON.stringify(`$${label}$`)}`,
          prop,
        );
      }
    }
    // Lines are straight as drawn, so on a log axis they are clipped
    // where the axis is straight, and taken back to data to be placed.
    const { xs, ys } = space;
    const axial = (q: readonly number[]): Vec => [xs.to(q[0]!), ys.to(q[1]!)];
    const back = (q: Vec): Vec => a.map(xs.from(q[0]), ys.from(q[1]));
    const lines = p.lines.flatMap((l, i) => {
      const seg = clipLine(
        axial(l.from),
        axial(l.to),
        l.extend,
        space.u,
        space.v,
      );
      return seg === null
        ? []
        : [
            line(back(seg[0]), back(seg[1]), {
              key: `line${i}`,
              color: l.color,
              width: l.width,
              ...(l.dash === undefined ? {} : { dash: l.dash }),
            }),
          ];
    });
    struckNumbers(a.el, lines, p.lines, ctx);
    // A point outside the ranges is left out, as a line is clipped: drawn
    // far off the axes, it would also stretch the plot's layout box and
    // pull the axes off where they were placed.
    const placed = placePoints(p, entries, space, ctx.params);
    const inside = (v: number, [lo, hi]: readonly [number, number]) =>
      v >= Math.min(lo, hi) - 1e-9 && v <= Math.max(lo, hi) + 1e-9;
    const off: string[] = [];
    for (const [name, pt] of placed) {
      if (typeof pt === "string") {
        throw new RenderError(`point "${name}": ${pt}`, "points");
      }
      const spec = p.points[name]!;
      if (spec.on !== undefined && spec.y !== undefined) {
        ctx.warn(
          `point "${name}" sits "on" curve "${spec.on}", which gives its y, so its "y" is ignored; leave it out`,
          "points",
        );
      }
      if (Number.isNaN(pt.y)) {
        const curve = entries.find((c) => c.name === spec.on);
        const xs = (curve?.data ?? []).map(([x]) => x);
        ctx.warn(
          `point "${name}" is at x = ${formatNumber(pt.x)}, where curve "${spec.on}" is not drawn${xs.length > 0 ? ` (its data runs from x = ${formatNumber(Math.min(...xs))} to ${formatNumber(Math.max(...xs))})` : ""}, so it is not drawn; keep its x within the curve, as a param's min and max can`,
          "points",
        );
        off.push(name);
      }
    }
    const outside = [...placed]
      .filter(
        ([name, pt]) =>
          !off.includes(name) &&
          typeof pt !== "string" &&
          (!inside(pt.x, p.x) || !inside(pt.y, p.y)),
      )
      .map(([name]) => name);
    if (outside.length > 0) {
      const named = outside
        .slice(0, 5)
        .map((n) => `"${n}"`)
        .join(", ");
      const more = outside.length > 5 ? ` and ${outside.length - 5} more` : "";
      ctx.warn(
        `${outside.length === 1 ? `point ${named} lies` : `points ${named}${more} lie`} outside the plot's x and y ranges, so ${outside.length === 1 ? "it is" : "they are"} not drawn; to show a point later, add it to "points" with a set when it should appear`,
        "points",
      );
    }
    // Each point's drawing is keyed by its name, as its anchor is, so
    // "plot.now" is a part to focus and pulse, not only a place.
    const points = Object.entries(p.points)
      .filter(([name]) => !outside.includes(name) && !off.includes(name))
      .map(([name, pt]) => {
        const at = placed.get(name) as { x: number; y: number };
        return use(
          "Dot",
          {
            at: a.map(at.x, at.y),
            r: pt.r,
            color: pt.color,
            labelSide: pt.labelSide,
            ...(pt.label === undefined ? {} : { label: pt.label }),
          },
          { key: name },
        );
      });
    const over: OverContext = {
      space,
      width: p.width,
      height: p.height,
      ax: crossingOf(p.x, p.yAxisAt),
      ay: crossingOf(p.y, p.xAxisAt),
      numbers: p.numbers,
      ctx,
    };
    const dots: Element[] = [];
    const curves = entries.map((c, i) => {
      const from = c.from ?? p.from;
      const to = c.to ?? p.to;
      const color =
        c.color ??
        p.colors?.[i] ??
        (i === 0 ? p.color : ["yellow", "teal", "red", "purple"][i % 4]!);
      if (!isPlainFormula(c)) {
        const drawn = drawCurve(c, i, Array.isArray(p.f) ? `f[${i}]` : "f", {
          space,
          params: ctx.params,
          from: p.from,
          to: p.to,
          color,
        });
        if (drawn.dots !== null) {
          dots.push(drawn.dots);
        }
        return drawn.curve;
      }
      return a.plot(fn(c.f!, ctx.params), {
        key: `f${i}`,
        ...(from === undefined ? {} : { from }),
        ...(to === undefined ? {} : { to }),
        ...(c.dash === undefined ? {} : { dash: c.dash }),
        ...(c.width === undefined ? {} : { width: c.width }),
        ...(c.samples === undefined ? {} : { samples: c.samples }),
        color,
      });
    });
    crossedLabels(
      p,
      Object.keys(p.points).filter(
        (name) => !outside.includes(name) && !off.includes(name),
      ),
      (name) => {
        const pt = placed.get(name) as { x: number; y: number };
        return a.map(pt.x, pt.y);
      },
      curves,
      lines,
      ctx,
    );
    // Asymptotes and bars only when given, so a plot without them
    // draws as it always has.
    const asymptotes =
      p.asymptotes === undefined ? [] : [drawAsymptotes(p.asymptotes, over)];
    const bars = p.bars === undefined ? [] : [drawBars(p.bars, over)];
    const labels = plotLabels({
      entries,
      curves,
      solid: [a.el, ...asymptotes, ...bars],
      // A point's dot and its label, each on its own, so a curve label
      // may stand under a label raised above its dot.
      blocks: () =>
        points.flatMap((el) => {
          const dot = el.props as { at: Vec; r: number; labelSide: string };
          const [x, y] = dot.at;
          const r = dot.r;
          const whole = ctx.measure(el);
          const label: Extent =
            dot.labelSide === "above"
              ? { ...whole, y0: y + r }
              : dot.labelSide === "below"
                ? { ...whole, y1: y - r }
                : dot.labelSide === "left"
                  ? { ...whole, x1: x - r }
                  : { ...whole, x0: x + r };
          return [{ x0: x - r, y0: y - r, x1: x + r, y1: y + r }, label];
        }),
      lines,
      width: p.width,
      height: p.height,
      map: (x, y) => space.map(x, y),
      legend: p.legend,
      name: (i) => (Array.isArray(p.f) ? `f[${i}]` : "f"),
      ctx,
    });
    return [
      ...(p.regions === undefined ? [] : [drawRegions(p.regions, space, ctx)]),
      ...bars,
      a.el,
      ...asymptotes,
      ...curves,
      ...dots,
      group({ key: "lines" }, lines),
      group({ key: "points" }, points),
      ...labels,
    ];
  },
  anchors: (p, ctx) => {
    const space = plotSpace(p);
    const out: Record<string, Vec> = {
      origin: space.map(crossingOf(p.x, p.yAxisAt), crossingOf(p.y, p.xAxisAt)),
    };
    // A point that cannot be placed has no anchor; the drawing says why.
    for (const [name, pt] of placePoints(p, curvesOf(p), space, ctx.params)) {
      if (typeof pt !== "string" && !Number.isNaN(pt.y)) {
        out[name] = space.map(pt.x, pt.y);
      }
    }
    return out;
  },
});

type PlotProps = z.infer<typeof plotProps>;

/** A Plot's curves, each as an object, from its "f". */
function curvesOf(p: PlotProps): PlotCurve[] {
  return (p.f === undefined ? [] : Array.isArray(p.f) ? p.f : [p.f]).map((c) =>
    typeof c === "string" ? { f: c } : c,
  );
}

/** What a Plot asks of its axes. */
function axesOptions(p: PlotProps): AxesOptions {
  return {
    x: p.x,
    y: p.y,
    width: p.width,
    height: p.height,
    numbers: p.numbers,
    ...(p.xLog === true ? { xLog: true } : {}),
    ...(p.yLog === true ? { yLog: true } : {}),
    ...(p.xStep === undefined ? {} : { xStep: p.xStep }),
    ...(p.yStep === undefined ? {} : { yStep: p.yStep }),
    ...(p.xLabel === undefined ? {} : { xLabel: p.xLabel }),
    ...(p.yLabel === undefined ? {} : { yLabel: p.yLabel }),
    ...(p.xAxisAt === undefined ? {} : { xAxisAt: p.xAxisAt }),
    ...(p.yAxisAt === undefined ? {} : { yAxisAt: p.yAxisAt }),
    ...(p.xTicks === undefined ? {} : { xTicks: p.xTicks }),
    ...(p.yTicks === undefined ? {} : { yTicks: p.yTicks }),
    ...(p.xFormat === undefined
      ? {}
      : { xFormat: formatProp(p.xFormat as Value, "xFormat") }),
    ...(p.yFormat === undefined
      ? {}
      : { yFormat: formatProp(p.yFormat as Value, "yFormat") }),
  };
}

/**
 * Where each of a Plot's points is, in its own x and y: as given, or,
 * for one "on" a curve, at the curve's y at its x; NaN where the curve
 * is not drawn there. A string says why a point cannot be placed.
 */
function placePoints(
  p: PlotProps,
  entries: readonly PlotCurve[],
  space: PlotSpace,
  params: Readonly<Record<string, Value>>,
): Map<string, { x: number; y: number } | string> {
  const out = new Map<string, { x: number; y: number } | string>();
  for (const [name, pt] of Object.entries(p.points)) {
    if (pt.on !== undefined) {
      const y = curveAt(entries, pt.on, pt.x, space, params);
      out.set(name, typeof y === "string" ? y : { x: pt.x, y });
    } else if (pt.y === undefined) {
      out.set(
        name,
        `give its "y", or "on": the name of a curve to sit on at its x, such as {"x": {"$": "d"}, "on": "cooling"}`,
      );
    } else {
      out.set(name, { x: pt.x, y: pt.y });
    }
  }
  return out;
}

/**
 * A Plot's axes with their own words in order: ticks labeled in words
 * that run into each other are warned of, and the x axis's label is
 * moved clear of a tick's number at the axis's end.
 */
function tidyAxes(
  el: GroupElement,
  p: PlotProps,
  ctx: RenderContext,
): GroupElement {
  const ticks = el.children.find(
    (c): c is GroupElement => c.kind === "group" && c.key === "ticks",
  );
  const numbers = (ticks?.children ?? []).filter(
    (c): c is TextElement => c.kind === "text",
  );
  // Chosen labels are words, as "1 week" and "1 month", and on a log
  // axis two a decade apart can run into each other; the lint does not
  // hold one node's texts to crowding, so the Plot says so itself.
  for (const axis of ["x", "y"] as const) {
    if (p[`${axis}Ticks`] === undefined) {
      continue;
    }
    const own = numbers
      .filter((n) => String(n.key).startsWith(`${axis}t`))
      .map((n) => ({ text: n.text, box: ctx.measure(n) }))
      .sort((m, n) =>
        axis === "x" ? m.box.x0 - n.box.x0 : m.box.y0 - n.box.y0,
      );
    for (let i = 1; i < own.length; i++) {
      const a = own[i - 1]!;
      const b = own[i]!;
      const gap = axis === "x" ? b.box.x0 - a.box.x1 : b.box.y0 - a.box.y1;
      if (gap < TICK_GAP) {
        ctx.warn(
          `${axis}Ticks "${a.text}" and "${b.text}" ${gap < 0 ? "overlap" : `are only ${Math.round(gap * 100) / 100} apart`}, so they read as one; drop one, shorten them, or make the plot ${axis === "x" ? "wider" : "taller"}`,
          `${axis}Ticks`,
        );
      }
    }
  }
  // The x axis's label sits past its arrow, where the number of a tick
  // at the axis's end can reach: "10 years" under the end of a bottom
  // axis runs into the label beside it. axes() moves the label clear
  // when it judges a number reaches it; where its rough judgment
  // missed, as measured here, the label moves the same way: under the
  // numbers, ending at the arrow's tip, on an axis along the plot's
  // foot, and otherwise on past the number.
  const label = el.children.find(
    (c): c is TextElement | MathElement =>
      (c.kind === "text" || c.kind === "math") && c.key === "xLabel",
  );
  if (label === undefined) {
    return el;
  }
  const box = ctx.measure(label);
  const blocking = numbers
    .map((n) => ctx.measure(n))
    .filter((b) => b.y1 > box.y0 && b.y0 < box.y1 && b.x1 > box.x0 - TICK_GAP);
  if (blocking.length === 0) {
    return el;
  }
  const space = plotSpace(p);
  const tip = space.map(p.x[1], crossingOf(p.y, p.xAxisAt));
  const foot = Math.min(
    space.map(p.x[0], p.y[0])[1],
    space.map(p.x[0], p.y[1])[1],
  );
  const at = label.at ?? [0, 0];
  const moved: TextElement | MathElement =
    tip[1] <= foot + 1e-9
      ? {
          ...label,
          at: [tip[0], Math.min(...blocking.map((b) => b.y0)) - 0.06],
          align: "right",
        }
      : {
          ...label,
          at: [
            at[0] +
              Math.max(...blocking.map((b) => b.x1)) +
              LABEL_APART -
              box.x0,
            at[1],
          ],
        };
  return {
    ...el,
    children: el.children.map((c) => (c === label ? moved : c)),
  };
}

/** The least room between two tick labels, and before an axis label. */
const TICK_GAP = 0.12;

/**
 * Warns where one of a Plot's own lines runs through one of its tick
 * numbers, as a dashed line at x = 0.5 strikes through the "0.5" under
 * the axis it rises from. The lint between nodes cannot see it, since
 * both are one node's drawing, and a component may mean its own lines
 * to cross its own text; a Plot never does.
 */
function struckNumbers(
  axesEl: GroupElement,
  drawn: readonly PathElement[],
  given: readonly { from: readonly number[]; to: readonly number[] }[],
  ctx: RenderContext,
): void {
  const ticks = axesEl.children.find(
    (c): c is GroupElement => c.kind === "group" && c.key === "ticks",
  );
  const numbers = (ticks?.children ?? []).filter(
    (c): c is TextElement => c.kind === "text",
  );
  if (numbers.length === 0) {
    return;
  }
  // Grazing a number's box is not striking it.
  const boxes = numbers.map((n) => ({
    text: n.text,
    box: grow(ctx.measure(n), -0.03),
  }));
  for (const el of drawn) {
    const d = el.d;
    if (typeof d === "string") {
      continue;
    }
    const pts = samplePath(d);
    const half = (el.width ?? 0.035) / 2;
    const hit = boxes.find(({ box }) =>
      pts.some(
        ([x, y]) =>
          x + half > box.x0 &&
          x - half < box.x1 &&
          y + half > box.y0 &&
          y - half < box.y1,
      ),
    );
    if (hit !== undefined) {
      const i = Number(String(el.key).slice("line".length));
      const l = given[i];
      ctx.warn(
        `lines[${i}]${l === undefined ? "" : ` from [${l.from.join(", ")}] to [${l.to.join(", ")}]`} runs through the tick number "${hit.text}"; end the line at the axis, or step the ticks so no number sits under it`,
        "lines",
      );
    }
  }
}

/** The sides a point's label may take, in the order one is suggested. */
const LABEL_SIDES = ["above", "right", "below", "left"] as const;

/**
 * Warns where one of a Plot's own curves or lines runs through one of
 * its points' labels, as a dashed curve did through "grows with m" on
 * a log-log Plot (#153). The lint between nodes cannot see it, both
 * being one node's drawing; the Plot draws both, and never means a
 * curve to strike a label. A crossing is judged as the lint judges
 * one between nodes, and a curve through the point itself may graze
 * the label's near end, where it leaves the point. Every crossed label
 * is named, with a side where nothing crosses when there is one. A
 * curve's own label is checked where it is laid out (plot-labels.ts).
 */
function crossedLabels(
  p: PlotProps,
  shown: readonly string[],
  at: (name: string) => Vec,
  curves: readonly PathElement[],
  lines: readonly PathElement[],
  ctx: RenderContext,
): void {
  const entries = curvesOf(p);
  const strokes = [
    ...curves.map((el, i) => {
      const name = entries[i]?.name;
      return {
        el,
        name:
          name !== undefined
            ? `curve "${name}"`
            : `curve ${Array.isArray(p.f) ? `f[${i}]` : "f"}`,
        curve: true,
      };
    }),
    ...lines.map((el) => ({
      el,
      name: String(el.key).replace(/^line(\d+)$/, "lines[$1]"),
      curve: false,
    })),
  ].flatMap(({ el, name, curve }) =>
    typeof el.d === "string" || el.width === 0
      ? []
      : [{ name, curve, half: (el.width ?? 0.035) / 2, pts: samplePath(el.d) }],
  );
  if (strokes.length === 0) {
    return;
  }
  const found: string[] = [];
  for (const name of shown) {
    const pt = p.points[name]!;
    if (pt.label === undefined) {
      continue;
    }
    const dot = dotProps.parse({
      at: at(name),
      r: pt.r,
      color: pt.color,
      label: pt.label,
    });
    const off = dot.r + 0.12 * (dot.size / 0.32);
    // A curve through the point leaves it on some side, and passes the
    // near end of a label beside it as it does: the label sits on its
    // curve by design. So such a curve counts only past the label's
    // stand-off from the point, and only by a letter it strikes, not
    // by the room about them.
    const [cx, cy] = dot.at;
    const reach = off + dot.size / 2;
    const own = strokes.map(({ half, pts }) => {
      const through = pts.some(
        ([x, y]) => Math.hypot(x - cx, y - cy) <= dot.r + half,
      );
      return {
        through,
        pts: through
          ? pts.filter(([x, y]) => Math.hypot(x - cx, y - cy) > reach)
          : pts,
      };
    });
    // What crosses the label on a side, as the lint between nodes would
    // judge it: running through its box, shrunk a little, or through
    // the ink of two of its letters, as a curve along the tops of the
    // tall ones does.
    const crossing = (side: (typeof LABEL_SIDES)[number]) => {
      const el = dotLabel(dot, side, off);
      const b = ctx.measure(el);
      const rows = pt.label!.split("\n").length;
      const iy = ((b.y1 - b.y0) / rows) * 0.18;
      const ix = Math.min((b.x1 - b.x0) * 0.04, iy);
      let letters: Extent[] | undefined;
      return strokes.filter(({ half }, s) => {
        const { through, pts } = own[s]!;
        const near = pts.filter(
          ([x, y]) =>
            x + half > b.x0 &&
            x - half < b.x1 &&
            y + half > b.y0 &&
            y - half < b.y1,
        );
        if (
          (!through || rows > 1) &&
          near.some(
            ([x, y]) =>
              x + half > b.x0 + ix &&
              x - half < b.x1 - ix &&
              y + half > b.y0 + iy &&
              y - half < b.y1 - iy,
          )
        ) {
          return true;
        }
        if (near.length === 0 || rows > 1) {
          return false;
        }
        letters ??= letterInk(el, b, ctx);
        const inside = (l: Extent) =>
          near.some(
            ([x, y]) =>
              x + half - LETTER_TOUCH > l.x0 &&
              x - half + LETTER_TOUCH < l.x1 &&
              y + half - LETTER_TOUCH > l.y0 &&
              y - half + LETTER_TOUCH < l.y1,
          );
        // Touching one letter is a line meeting the label it points at,
        // as the lint has it; past the stand-off, a curve from the
        // point through a letter strikes it.
        return letters.filter(inside).length >= (through ? 1 : 2);
      });
    };
    const hit = crossing(pt.labelSide);
    if (hit.length === 0) {
      continue;
    }
    const names = hit.map((s) => s.name);
    const listed =
      names.length === 1
        ? names[0]!
        : `${names.slice(0, -1).join(", ")} and ${names.at(-1)!}`;
    const clear = LABEL_SIDES.find(
      (side) => side !== pt.labelSide && crossing(side).length === 0,
    );
    found.push(
      `point "${name}"'s label ${JSON.stringify(pt.label)} is crossed by ${listed}; ${
        clear !== undefined
          ? `give it "labelSide": "${clear}", which is clear, or move the point`
          : `no side of the point is clear, so move the point, or ${hit.some((s) => s.curve) ? `end the curves before it with "from" or "to"` : "move the lines"}`
      }`,
    );
  }
  // One warning names them all, since a node keeps one warning a prop.
  if (found.length > 0) {
    ctx.warn(found.join("; "), "points");
  }
}

/** How far a stroke may reach into a letter's ink and only touch it. */
const LETTER_TOUCH = 0.02;

/**
 * The ink of each letter of a one-line text, where it is drawn: each
 * set after the advance of those before it. Kerning moves a letter by
 * less than a hundredth of a unit, which a touch forgives.
 */
function letterInk(el: TextElement, box: Extent, ctx: RenderContext): Extent[] {
  const chars = Array.from(el.text);
  const y = el.at?.[1] ?? 0;
  const out: Extent[] = [];
  for (const [k, ch] of chars.entries()) {
    if (ch.trim() === "") {
      continue;
    }
    const before = chars.slice(0, k).join("");
    const advance =
      before === ""
        ? 0
        : boxWidth(ctx.measure({ ...el, text: before, align: "left" }));
    out.push(
      ctx.ink({ ...el, text: ch, align: "left", at: [box.x0 + advance, y] }),
    );
  }
  return out;
}

/**
 * Clips a segment (or, with `extend`, the whole line through two points)
 * to the plot's x and y ranges: Liang-Barsky. Null when nothing of any
 * length is left: a segment whose ends meet would draw a stray dot.
 */
function clipLine(
  from: Vec,
  to: Vec,
  extend: boolean,
  xr: readonly [number, number],
  yr: readonly [number, number],
): [Vec, Vec] | null {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  if (dx === 0 && dy === 0) {
    return null;
  }
  let t0 = extend ? -Infinity : 0;
  let t1 = extend ? Infinity : 1;
  const edges: [number, number][] = [
    [-dx, from[0] - xr[0]],
    [dx, xr[1] - from[0]],
    [-dy, from[1] - yr[0]],
    [dy, yr[1] - from[1]],
  ];
  for (const [p, q] of edges) {
    if (p === 0) {
      if (q < 0) {
        return null;
      }
      continue;
    }
    const r = q / p;
    if (p < 0) {
      t0 = Math.max(t0, r);
    } else {
      t1 = Math.min(t1, r);
    }
  }
  if (!Number.isFinite(t0) || !Number.isFinite(t1) || t0 >= t1) {
    return null;
  }
  return [
    [from[0] + dx * t0, from[1] + dy * t0],
    [from[0] + dx * t1, from[1] + dy * t1],
  ];
}

/** A param's declaration, checked for what a control needs. */
function controlParam(
  ctx: RenderContext,
  name: string,
  kind: "slider" | "toggle",
): { def: ValueParam; value: Value } {
  const def = ctx.paramDef(name);
  const what = kind === "slider" ? "a Slider" : "a Toggle";
  if (def === undefined) {
    throw new RenderError(
      `no param "${name}": declare it in the beat's "params"${kind === "slider" ? ', with "min" and "max"' : ""}`,
      "param",
    );
  }
  if (isDerived(def)) {
    throw new RenderError(derivedRefusal(name, def, what), "param");
  }
  if (isClock(def)) {
    throw new RenderError(clockRefusal(name, what, def), "param");
  }
  if (
    kind === "slider" &&
    (typeof def.min !== "number" ||
      typeof def.max !== "number" ||
      !(def.max > def.min))
  ) {
    throw new RenderError(
      `param "${name}" needs "min" and "max" (min < max) for a Slider`,
      "param",
    );
  }
  return { def, value: ctx.params[name] ?? def.value };
}

/**
 * The two values a Toggle flips a number param between: its "min" and
 * "max", or 0 and 1 where it declares neither.
 */
function toggleEnds(name: string, def: ValueParam): [number, number] {
  const lo = def.min ?? 0;
  const hi = def.max ?? 1;
  if (!(hi > lo)) {
    throw new RenderError(
      `param "${name}": a Toggle flips a number between its "min" and "max", 0 and 1 unless given, so "max" must be above "min"`,
      "param",
    );
  }
  return [lo, hi];
}

/**
 * A value shown to the precision its step allows: as many digits after
 * the point as the step has, so a step of 0.25 reads "0.75", not "0.8".
 */
function formatStep(v: number, step: number): string {
  return v.toFixed(Math.min(4, decimalsOf(step)));
}

/**
 * A format whose digits, left out, are those its step shows, so a
 * percentage stepped by 0.001 reads "5.1%". Compact notation rounds as
 * it does whatever the step.
 */
function steppedFormat(format: NumberFormat, step: number): NumberFormat {
  const digits = stepDigits(step, format);
  return digits === undefined ? format : { ...format, digits };
}

/** A format's options as a prop gives them, refused in the prop's name. */
function formatProp(options: Value, prop: string): NumberFormat {
  try {
    return numberFormat(options);
  } catch (err) {
    throw new RenderError(
      err instanceof FormatError ? err.message : messageOf(err),
      prop,
    );
  }
}

const SLIDER_TRACK = 0.06;
const SLIDER_THUMB = 0.13;
const CONTROL_TEXT = 0.26;

/**
 * What a hand moves on a control, a Toggle's knob or a Slider's thumb:
 * white in both themes, as a switch's knob is, so the track alone says
 * where it stands. It is the control's own color, kept as written on a
 * light background (`trueColor`), as a piano's white keys are: restated
 * like ink, it turned near-black on a light page (#213). A hairline
 * edge and a soft shadow beneath set it off from a pale track or the
 * page; on the dark background they hardly show. The shadow is a
 * gradient, not a blur: a filter would cost the viewer every frame the
 * knob glides.
 */
function grip(key: string, r: number, at: [number, number]): Element[] {
  const reach = r * 1.2;
  return [
    circle(reach, {
      key: `${key}Shadow`,
      at: [at[0], at[1] - r * 0.14],
      fill: radial([0, 0], reach, [
        [0, "rgba(0, 0, 0, 0.3)"],
        [r / reach - 0.06, "rgba(0, 0, 0, 0.24)"],
        [1, "rgba(0, 0, 0, 0)"],
      ]),
      stroke: null,
      trueColor: true,
      spill: true,
    }),
    circle(r, {
      key,
      at,
      fill: "#ffffff",
      stroke: "rgba(0, 0, 0, 0.14)",
      width: 0.008,
      trueColor: true,
    }),
  ];
}

/** The size of a Slider stop's label, and how far below the track it hangs. */
const STOP_TEXT = 0.22;
const STOP_DROP = SLIDER_THUMB + 0.08;

const sliderStop = z.union([
  z.number(),
  z.object({ value: z.number(), label: z.string().optional() }),
]);

/** A Slider's stops, each as a value and maybe a label, checked against its range. */
function sliderStops(
  stops: readonly z.infer<typeof sliderStop>[] | undefined,
  def: ValueParam,
  name: string,
): SliderStop[] {
  const out = (stops ?? []).map((s): SliderStop =>
    typeof s === "number" || s.label === undefined
      ? { value: typeof s === "number" ? s : s.value }
      : { value: s.value, label: s.label },
  );
  for (const s of out) {
    if (s.value < def.min! || s.value > def.max!) {
      throw new RenderError(
        `stop ${s.value} is outside "${name}"'s range, ${def.min} to ${def.max}`,
        "stops",
      );
    }
  }
  return out;
}

/** The size of a Slider's pole names, and the gap kept between the two. */
const POLE_TEXT = 0.24;
const POLE_GAP = 0.3;

/** How far a pole's name, wrapped, may run: two lines. */
const POLE_LINES = 2;

/**
 * A Slider between two poles: the names of its ends, and its neutral
 * value, where its tick stands and from which its colored stretch runs
 * to the thumb. Without poles a Slider has a neutral value only if
 * "mid" gives one; with them, the middle of its range unless "mid"
 * moves it or is false.
 */
function sliderPoles(
  p: {
    readonly poles?: readonly [string, string] | undefined;
    readonly mid?: boolean | number | undefined;
  },
  def: ValueParam,
  name: string,
): { poles?: readonly [string, string]; neutral?: number } {
  const min = def.min!;
  const max = def.max!;
  if (p.poles !== undefined) {
    p.poles.forEach((pole, i) => {
      if (pole.trim() === "") {
        throw new RenderError(
          `"poles" names the slider's two ends, low then high, such as ["disagree", "agree"]; its ${i === 0 ? "first (low)" : "second (high)"} name is empty`,
          "poles",
        );
      }
    });
  }
  const mid = p.mid ?? p.poles !== undefined;
  if (typeof mid === "number" && !(mid >= min && mid <= max)) {
    throw new RenderError(
      `"mid" is ${mid}, outside "${name}"'s range, ${min} to ${max}; give a value within it, or true for the middle, ${(min + max) / 2}`,
      "mid",
    );
  }
  const neutral =
    mid === true ? (min + max) / 2 : mid === false ? undefined : mid;
  return {
    ...(p.poles === undefined ? {} : { poles: p.poles }),
    ...(neutral === undefined ? {} : { neutral }),
  };
}

/** Where a Slider's pole names hang: below its named stops, if it has any. */
function poleDrop(stops: readonly z.infer<typeof sliderStop>[] | undefined) {
  return (stops ?? []).some(
    (s) => typeof s !== "number" && s.label !== undefined,
  )
    ? STOP_DROP + STOP_TEXT * 1.25 + 0.1
    : STOP_DROP;
}

/**
 * A pole's name, wrapped to its half of the track: the low end's under
 * the left end, unless the slider runs the other way.
 */
function poleText(
  label: string,
  pole: "low" | "high",
  width: number,
  y: number,
  color: string,
  reverse = false,
): TextElement {
  const left = (pole === "low") !== reverse;
  return text(label, {
    key: pole,
    size: POLE_TEXT,
    color,
    at: [left ? 0 : width, y],
    align: left ? "left" : "right",
    valign: "top",
    maxWidth: Math.max(0.5, width / 2 - POLE_GAP / 2),
  });
}

/** How far below the track a Slider's pole names reach, wrapped. */
function polesDepth(
  poles: readonly [string, string],
  width: number,
  ctx: RenderContext,
): number {
  let tallest = 0;
  for (const label of poles) {
    const b = ctx.measure(poleText(label, "low", width, 0, "ink"));
    tallest = Math.max(tallest, b.y1 - b.y0);
  }
  return tallest;
}

/** What a Slider shows at its right end: its value, or something else. */
const sliderReadout = z.union([
  z.enum(["number", "stop", "none"]),
  z.object({ text: z.string() }),
]);

/**
 * A Slider's "format", checked: words to show for its value, as an
 * expression of the param computes them, or how to write the number.
 */
function sliderFormat(
  format: string | Readonly<Record<string, unknown>> | undefined,
): string | NumberFormat | undefined {
  if (format === undefined) {
    return undefined;
  }
  if (typeof format !== "string") {
    return formatProp(format as Value, "format");
  }
  const style = format.trim();
  const styles: Readonly<Record<string, readonly [string, string]>> = {
    number: ["as a number", '{"style": "number"}'],
    currency: ["as money", '{"style": "currency"}'],
    percent: ["as a percentage", '{"style": "percent"}'],
    compact: ["short, as 43K", '{"compact": true}'],
  };
  const meant = styles[style];
  if (meant !== undefined) {
    throw new RenderError(
      `"${style}" would show the word "${style}" as the value; to write the number ${meant[0]}, give an object, ${meant[1]}`,
      "format",
    );
  }
  return format;
}

/** The words a Slider's format gives at a value, if it has a format. */
function formattedValue(
  format: string | NumberFormat | undefined,
  value: number,
  step: number,
): string | undefined {
  return format === undefined || typeof format === "string"
    ? format
    : formatAs(value, steppedFormat(format, step));
}

/**
 * What a Slider plays when it lands, checked: the chord it sounds there.
 * Its notes are read at the value it lands on, so an expression of the
 * param, such as the new key's tonic chord, follows it.
 */
function sliderPlay(play: unknown): ResolvedChord | undefined {
  if (play === undefined) {
    return undefined;
  }
  let chord: ResolvedChord;
  try {
    chord = resolveChord(play);
  } catch (err) {
    throw new RenderError(
      err instanceof SoundError ? err.message : messageOf(err),
      "play",
    );
  }
  if (chord.freqs.length === 0) {
    throw new RenderError(
      `"play" on a Slider gives the "notes" it sounds where it lands, together, such as ["C4", "E4", "G4"], or an expression of its param: {"$": "chord('I', key)"}`,
      "play",
    );
  }
  return chord;
}

const Slider = component({
  describe:
    'A slider the user drags to set a number param, drawn and placed like any node. It appears and leaves with the script, and its thumb moves when the param animates. The range, step and label come from the param\'s declaration ("min", "max" required). "stops" marks values on the track as ticks, named ones labeled beneath it, and the thumb snaps to a stop dragged near it: [{"value": 0.3, "label": "square base"}, 0.5]. "snap": true lands it only on a stop, though it moves freely while dragged, so a param read between stops turns smoothly under the finger and settles on one. "poles": ["low end", "high end"] names its two ends beneath them, a scale between two opposites, each name lit as the thumb leans its way; it then has a tick at the middle and colors from there to the thumb, and shows no number unless "readout" asks. "mid" moves that neutral tick to a value, true puts it at the middle on any slider, false takes it away. "readout" is what shows at its right end: "number" (default without poles), "stop" (the name of the stop it rests on), "none", or {"text": …}, which may be an expression. "format" writes the number: {"style": "percent"} shows 0.05 as a percentage, with "style" "number", "currency" or "percent", "digits" after the point (those the step shows unless given), "compact": true for 43K, and "currency" ("USD"); or it is the words for the value, an expression of the param such as a month\'s name. "reverse": true runs the track from max at its left to min at its right. "play": {"notes": […]} sounds a chord each time the user lets the thumb land, its notes read at the new value. Anchors: start (at min) and end (at max) of the track, thumb, and mid when it has one.',
  props: z.object({
    param: z.string(),
    /** Overrides the param's own label. */
    label: z.string().optional(),
    width: z.number().positive().default(3),
    color: colorSchema.default("blue"),
    stops: z.array(sliderStop).optional(),
    /** Lands only on a stop, moving freely while dragged. */
    snap: z.boolean().default(false),
    /** The names of its low and high ends, a scale between two poles. */
    poles: z
      .tuple([z.string(), z.string()], {
        error: `"poles" names the two ends, low then high, as a list of two: ["disagree", "agree"]`,
      })
      .optional(),
    /** Its neutral tick: true at the middle of the range, a value, or false for none. */
    mid: z.union([z.boolean(), z.number()]).optional(),
    /** "number" unless it has poles and no format, then "none". */
    readout: sliderReadout.optional(),
    /** How the number is written, or the words for the value. */
    format: z.union([z.string(), z.record(z.string(), z.unknown())]).optional(),
    /** Max at the left end, min at the right. */
    reverse: z.boolean().default(false),
    /** A chord sounded where the thumb lands, as a click's "play" is written. */
    play: z.unknown().optional(),
  }),
  render: (p, ctx) => {
    const { def, value } = controlParam(ctx, p.param, "slider");
    const min = def.min!;
    const max = def.max!;
    const step = def.step ?? niceStep(max - min);
    const v = typeof value === "number" ? value : min;
    const xOf = sliderX(min, max, p.width, p.reverse);
    const x = xOf(Math.min(max, Math.max(min, v)));
    const above = SLIDER_THUMB + 0.1;
    sliderPlay(p.play);
    const listed = sliderStops(p.stops, def, p.param);
    const { poles, neutral } = sliderPoles(p, def, p.param);
    const format = sliderFormat(p.format);
    const readoutMode =
      p.readout ??
      (poles === undefined || format !== undefined ? "number" : "none");
    const stops = stopMarks(listed, v, step, xOf, p.width, ctx);
    // What shows at the right end, and everything it might show, so the
    // label keeps clear of the widest whatever the thumb does.
    const readout = (n: number): string => {
      const r = readoutMode;
      if (r === "none") {
        return "";
      }
      if (typeof r === "object") {
        return r.text;
      }
      const stop =
        r === "stop"
          ? listed.find(
              (s) => s.label !== undefined && Math.abs(s.value - n) <= step / 2,
            )
          : undefined;
      return (
        stop?.label ?? formattedValue(format, n, step) ?? formatStep(n, step)
      );
    };
    if (format !== undefined && typeof p.readout === "object") {
      ctx.warn(
        `"format" goes unused beside "readout": {"text": …}, which gives the words itself; leave one out`,
        "format",
      );
    } else if (format !== undefined && p.readout === "none") {
      ctx.warn(
        `"format" writes the value, and "readout": "none" hides it; leave one out`,
        "format",
      );
    }
    if (p.snap && listed.length === 0) {
      ctx.warn(
        `"snap" lands the thumb on the nearest stop, and there are none; give "stops", or leave "snap" out`,
        "snap",
      );
    }
    if (readoutMode === "stop" && !listed.some((s) => s.label !== undefined)) {
      ctx.warn(
        `"readout": "stop" shows the name of the stop the thumb rests on, and none of its stops has a name; give them labels, or leave "readout" out`,
        "readout",
      );
    }
    const possible =
      readoutMode === "stop"
        ? [
            min,
            max,
            v,
            ...listed.filter((s) => s.label !== undefined).map((s) => s.value),
          ]
        : [min, max, v];
    // The label keeps clear of the value, whatever value it shows: it
    // gets the width the widest value leaves, and past that is cut
    // with an ellipsis, as the box is fixed and must not grow.
    const label = p.label ?? def.label ?? p.param;
    const labelText = (s: string) =>
      text(s, {
        key: "label",
        size: CONTROL_TEXT,
        color: "gray-light",
        at: [0, above],
        align: "left",
        valign: "bottom",
      });
    const widthOf = (s: string) => {
      const b = ctx.measure(text(s, { size: CONTROL_TEXT }));
      return b.x1 - b.x0;
    };
    const room =
      readoutMode === "none"
        ? p.width
        : p.width -
          Math.max(...possible.map((n) => widthOf(readout(n)))) -
          CONTROL_TEXT * 0.8;
    let shown = label;
    if (widthOf(label) > room) {
      const chars = Array.from(label);
      let n = chars.length - 1;
      while (
        n > 0 &&
        widthOf(`${chars.slice(0, n).join("").trimEnd()}…`) > room
      ) {
        n--;
      }
      shown = n > 0 ? `${chars.slice(0, n).join("").trimEnd()}…` : "";
      ctx.warn(
        `its label "${label}" is too long to sit beside the value, so it is cut to "${shown}"; widen the slider ("width": ${Math.ceil((p.width + widthOf(label) - room) * 10) / 10}) or shorten the label`,
        "label",
      );
    }
    // Between two poles: the tick at the neutral value, the stretch
    // colored from it to the thumb, and each end's name, lit as the
    // thumb leans toward it.
    const xm = neutral === undefined ? undefined : xOf(neutral);
    const between: Element[] = [];
    if (poles !== undefined) {
      const y = -poleDrop(p.stops);
      const center = neutral ?? (min + max) / 2;
      const lean = (end: number) =>
        end === center
          ? 0
          : Math.min(1, Math.max(0, (v - center) / (end - center)));
      const lit = (t: number) => mix("gray", "ink", 0.15 + 0.85 * t);
      between.push(
        poleText(poles[0], "low", p.width, y, lit(lean(min)), p.reverse),
        poleText(poles[1], "high", p.width, y, lit(lean(max)), p.reverse),
      );
      // Each name has half the track, on up to two lines; past that the
      // two would run into each other, as the box is fixed.
      const half = Math.max(0.5, p.width / 2 - POLE_GAP / 2);
      let wide = 0;
      const long = poles.filter((pole) => {
        const b = ctx.measure(poleText(pole, "low", p.width, 0, "ink"));
        if (
          b.x1 - b.x0 <= half + 1e-6 &&
          b.y1 - b.y0 <= POLE_TEXT * 1.3 * POLE_LINES
        ) {
          return false;
        }
        const one = ctx.measure(text(pole, { size: POLE_TEXT }));
        wide = Math.max(
          wide,
          Math.ceil(((one.x1 - one.x0) / POLE_LINES + POLE_GAP / 2) * 20) / 10,
        );
        return true;
      });
      if (long.length > 0) {
        ctx.warn(
          `${long.map((pole) => `"${pole}"`).join(" and ")} ${long.length === 1 ? "is" : "are"} too long for half the track, even on ${POLE_LINES} lines, so the poles' names run into each other; widen the slider ("width": ${Math.max(wide, p.width + 0.5)}) or shorten ${long.length === 1 ? "it" : "them"}`,
          "poles",
        );
      }
    }
    return [
      line([0, 0], [p.width, 0], {
        key: "track",
        color: "gray-dark",
        width: SLIDER_TRACK,
        cap: "round",
      }),
      ...stops.ticks,
      xm === undefined
        ? null
        : line([xm, -0.17], [xm, 0.17], {
            key: "mid",
            color: "gray-light",
            width: 0.035,
            cap: "round",
          }),
      xm === undefined
        ? poles === undefined
          ? line([xOf(min), 0], [nudged(xOf(min), x), 0], {
              key: "range",
              color: p.color,
              width: SLIDER_TRACK,
              cap: "round",
            })
          : null
        : line([xm, 0], [nudged(xm, x), 0], {
            key: "range",
            color: p.color,
            width: SLIDER_TRACK,
            cap: "round",
          }),
      ...grip("thumb", SLIDER_THUMB, [x, 0]),
      shown === "" ? null : labelText(shown),
      readoutMode === "none"
        ? null
        : text(readout(v), {
            key: "value",
            size: CONTROL_TEXT,
            color: "ink",
            at: [p.width, above],
            align: "right",
            valign: "bottom",
          }),
      ...stops.labels,
      ...between,
    ];
  },
  // A fixed box, so the value's changing width never moves a neighbor;
  // named stops hang their labels below it, and pole names below those.
  bounds: (p, ctx) => [
    -SLIDER_THUMB,
    p.poles !== undefined
      ? -(poleDrop(p.stops) + polesDepth(p.poles, p.width, ctx))
      : (p.stops ?? []).some(
            (s) => typeof s !== "number" && s.label !== undefined,
          )
        ? -(STOP_DROP + STOP_TEXT * 1.25)
        : -SLIDER_THUMB,
    p.width + SLIDER_THUMB,
    SLIDER_THUMB + 0.1 + CONTROL_TEXT * 1.25,
  ],
  anchors: (p, ctx) => {
    const { def, value } = controlParam(ctx, p.param, "slider");
    const min = def.min!;
    const max = def.max!;
    const v = typeof value === "number" ? value : min;
    const xOf = sliderX(min, max, p.width, p.reverse);
    const { neutral } = sliderPoles(p, def, p.param);
    // The viewer maps the pointer from start to end, min to max, so a
    // reversed slider starts at its right end.
    return {
      start: [xOf(min), 0],
      end: [xOf(max), 0],
      thumb: [xOf(Math.min(max, Math.max(min, v))), 0],
      ...(neutral === undefined ? {} : { mid: [xOf(neutral), 0] }),
    };
  },
  control: (p, ctx) => {
    const { def, value } = controlParam(ctx, p.param, "slider");
    const stops = sliderStops(p.stops, def, p.param);
    const play = sliderPlay(p.play);
    const { poles } = sliderPoles(p, def, p.param);
    const v = typeof value === "number" ? value : def.min!;
    const step = def.step ?? niceStep(def.max! - def.min!);
    const words = formattedValue(sliderFormat(p.format), v, step);
    return {
      kind: "slider",
      param: p.param,
      value: v,
      min: def.min!,
      max: def.max!,
      step,
      label: p.label ?? def.label ?? p.param,
      ...(words === undefined ? {} : { valueText: words }),
      ...(stops.length === 0 ? {} : { stops }),
      ...(p.snap && stops.length > 0 ? { snap: true } : {}),
      ...(poles === undefined ? {} : { poles }),
      ...(play === undefined
        ? {}
        : {
            play: {
              freqs: play.freqs,
              label: play.label,
              voice: play.voice,
            },
          }),
    };
  },
});

/**
 * Where a value falls along a Slider's track, from its left end: min at
 * the left, or at the right when it runs the other way.
 */
function sliderX(
  min: number,
  max: number,
  width: number,
  reverse: boolean,
): (v: number) => number {
  return (v) => {
    const t = (v - min) / (max - min);
    return (reverse ? 1 - t : t) * width;
  };
}

/**
 * The far end of a stretch drawn from `from` to `to`, kept a hair from
 * its start, so a stretch of no length still draws, as a dot.
 */
function nudged(from: number, to: number): number {
  return Math.abs(to - from) < 1e-3 ? from + (to < from ? -1e-3 : 1e-3) : to;
}

/**
 * A Slider's stops, drawn: a tick across the track at each, and each
 * name centered under its tick, kept within the Slider's ends. The
 * name of the stop the thumb rests on is lit, so the user sees which
 * landmark they reached. Names too close to share the track are warned
 * about, as the box is fixed and they would overlap.
 */
function stopMarks(
  stops: readonly SliderStop[],
  value: number,
  step: number,
  xOf: (v: number) => number,
  width: number,
  ctx: RenderContext,
): { ticks: Element[]; labels: Element[] } {
  const ticks: Element[] = [];
  const labels: Element[] = [];
  const placed: { label: string; x0: number; x1: number; at: number }[] = [];
  stops.forEach((s, i) => {
    const x = xOf(s.value);
    ticks.push(
      line([x, -0.11], [x, 0.11], {
        key: `tick${i + 1}`,
        color: "gray",
        width: 0.03,
      }),
    );
    if (s.label === undefined) {
      return;
    }
    const b = ctx.measure(text(s.label, { size: STOP_TEXT }));
    const w = b.x1 - b.x0;
    // Centered under its tick, unless that runs past an end of the slider.
    const lo = -SLIDER_THUMB + w / 2;
    const hi = width + SLIDER_THUMB - w / 2;
    const at = lo <= hi ? Math.min(hi, Math.max(lo, x)) : width / 2;
    const reached = Math.abs(value - s.value) <= step / 2;
    labels.push(
      text(s.label, {
        key: `stop${i + 1}`,
        size: STOP_TEXT,
        color: reached ? "ink" : "gray",
        at: [at, -STOP_DROP],
        align: "center",
        valign: "top",
      }),
    );
    placed.push({ label: s.label, x0: at - w / 2, x1: at + w / 2, at: x });
  });
  placed.sort((a, b) => a.x0 - b.x0);
  for (let i = 0; i + 1 < placed.length; i++) {
    const a = placed[i]!;
    const b = placed[i + 1]!;
    const gap = 0.15;
    if (a.x1 + gap > b.x0) {
      // The width at which the two names' ticks lie far enough apart.
      const apart = b.at - a.at;
      const need = (a.x1 - a.x0) / 2 + (b.x1 - b.x0) / 2 + gap;
      const wider =
        apart > 0 ? Math.ceil(((width * need) / apart) * 10) / 10 : null;
      ctx.warn(
        `stops "${a.label}" and "${b.label}" are too close for their names to fit under the track; ${wider === null ? "give them different values" : `widen the slider ("width": ${wider})`} or shorten the names`,
        "stops",
      );
    }
  }
  return { ticks, labels };
}

const TOGGLE_W = 0.56;
const TOGGLE_H = 0.3;

/** How long a Toggle on a number param takes to move it, by default. */
const TOGGLE_GLIDE = 0.5;

/**
 * How far a Toggle stands from off (0) to on (1): a true/false param's
 * flip, or where a number param stands between its ends, so the knob
 * slides as the param glides.
 */
function toggleState(
  name: string,
  def: ValueParam,
  value: Value,
  glide: number | undefined,
  ease: string | undefined,
): { on: number; ends?: [number, number] } {
  if (typeof def.value === "boolean") {
    if (glide !== undefined || ease !== undefined) {
      throw new RenderError(
        `"${glide === undefined ? "ease" : "glide"}" moves a number param from one end to the other, but "${name}" is true/false, which flips at once. To swing something, declare a number, {"value": 0, "min": 0, "max": 1}, and read it where the drawing turns`,
        glide === undefined ? "ease" : "glide",
      );
    }
    return { on: value === true ? 1 : 0 };
  }
  const ends = toggleEnds(name, def);
  const v = typeof value === "number" ? value : def.value;
  const on = Math.min(1, Math.max(0, (v - ends[0]) / (ends[1] - ends[0])));
  return { on, ends };
}

const Toggle = component({
  describe:
    'A switch the user clicks to flip a param, with its label beside it; drawn and placed like any node. The label comes from the param\'s declaration unless given. A true/false param flips at once. A number param moves between its "min" and "max" (0 and 1 unless declared) over "glide" seconds (0.5; 0 snaps), eased by "ease" (smooth, linear, in, out), so a lever it turns swings rather than jumps.',
  props: z.object({
    param: z.string(),
    label: z.string().optional(),
    color: colorSchema.default("blue"),
    glide: z.number().min(0).max(10).optional(),
    ease: z.enum(["smooth", "linear", "in", "out"]).optional(),
  }),
  render: (p, ctx) => {
    const { def, value } = controlParam(ctx, p.param, "toggle");
    const { on } = toggleState(p.param, def, value, p.glide, p.ease);
    const r = TOGGLE_H / 2;
    return [
      rect(TOGGLE_W, TOGGLE_H, {
        key: "track",
        at: [TOGGLE_W / 2, 0],
        radius: r,
        fill:
          on >= 1
            ? p.color
            : on <= 0
              ? "gray-dark"
              : mix("gray-dark", p.color, on),
        stroke: null,
      }),
      ...grip("knob", r - 0.04, [r + (TOGGLE_W - 2 * r) * on, 0]),
      text(p.label ?? def.label ?? p.param, {
        key: "label",
        size: CONTROL_TEXT + 0.02,
        color: "gray-light",
        at: [TOGGLE_W + 0.2, 0],
        align: "left",
        valign: "middle",
      }),
    ];
  },
  control: (p, ctx) => {
    const { def, value } = controlParam(ctx, p.param, "toggle");
    const { on, ends } = toggleState(p.param, def, value, p.glide, p.ease);
    return {
      kind: "toggle",
      param: p.param,
      value: on >= 0.5,
      label: p.label ?? def.label ?? p.param,
      ...(ends === undefined
        ? {}
        : {
            ends,
            glide: {
              seconds: p.glide ?? TOGGLE_GLIDE,
              ease: p.ease ?? "smooth",
            },
          }),
    };
  },
});

const BUTTON_H = 0.56;
const BUTTON_TEXT = 0.28;
/** How far the face sinks into its base when pressed. */
const BUTTON_DEPTH = 0.07;

/** A Button's param: a clock, which the press restarts. */
function buttonParam(
  ctx: RenderContext,
  name: string,
): { def: ValueParam; since: number } {
  const def = ctx.paramDef(name);
  if (integrandOf(def) !== undefined) {
    throw new RenderError(clockRefusal(name, "a Button", def), "param");
  }
  if (def === undefined || isDerived(def) || !isClock(def)) {
    throw new RenderError(
      def === undefined
        ? `no param "${name}": ${buttonRefusal(name)}`
        : buttonRefusal(name),
      "param",
    );
  }
  const value = ctx.params[name];
  return { def, since: typeof value === "number" ? value : Infinity };
}

/** A Button's size, from its label. */
function buttonWidth(label: string, ctx: RenderContext): number {
  const b = ctx.measure(text(label, { size: BUTTON_TEXT }));
  return Math.max(1.2, b.x1 - b.x0 + 0.7);
}

const Button = component({
  describe:
    'A button the user presses to set off a moment, such as "Swing!". Its param is a clock the press restarts, so it reads the seconds since the last press, and whatever reads it plays the moment once per press: a bat that swings through its first 0.4 s, a flash that fades. Declare the param {"value": 99, "clock": true}, where 99 reads as long ago, so nothing plays before the first press. The button dips when pressed.',
  props: z.object({
    param: z.string(),
    /** The words on the button; the param's label, or its name, if none. */
    label: z.string().optional(),
    color: colorSchema.default("blue"),
  }),
  render: (p, ctx) => {
    const { def, since } = buttonParam(ctx, p.param);
    const label = p.label ?? def.label ?? p.param;
    const w = buttonWidth(label, ctx);
    // The face sinks at once and rises back over a quarter second, so a
    // press is felt even when what it sets off is elsewhere.
    const dip =
      since < 0
        ? 0
        : since < 0.04
          ? 1
          : 1 - ease("smooth", Math.min(1, (since - 0.04) / 0.25));
    const y = -BUTTON_DEPTH * dip;
    const ring = since >= 0 && since < 0.45 ? since / 0.45 : null;
    return [
      rect(w, BUTTON_H, {
        key: "base",
        at: [0, -BUTTON_DEPTH],
        radius: BUTTON_H / 2,
        fill: mix(p.color, PALETTE.black!, 0.45),
        stroke: null,
      }),
      rect(w, BUTTON_H, {
        key: "face",
        at: [0, y],
        radius: BUTTON_H / 2,
        fill: p.color,
        stroke: null,
      }),
      text(label, {
        key: "label",
        size: BUTTON_TEXT,
        color: "background",
        at: [0, y],
        align: "center",
        valign: "middle",
      }),
      ring === null
        ? null
        : rect(w + 0.3 * ring, BUTTON_H + 0.3 * ring, {
            key: "ring",
            at: [0, y],
            radius: (BUTTON_H + 0.3 * ring) / 2,
            color: p.color,
            width: 0.04,
            fill: null,
            opacity: 1 - ring,
          }),
    ];
  },
  // The resting button, so the ring a press sends out moves nothing.
  bounds: (p, ctx) => {
    const { def } = buttonParam(ctx, p.param);
    const w = buttonWidth(p.label ?? def.label ?? p.param, ctx);
    return [-w / 2, -BUTTON_H / 2 - BUTTON_DEPTH, w / 2, BUTTON_H / 2];
  },
  control: (p, ctx) => {
    const { def } = buttonParam(ctx, p.param);
    return {
      kind: "button",
      param: p.param,
      label: p.label ?? def.label ?? p.param,
    };
  },
});

/**
 * Where a connector between two boxes runs: from the side of one that
 * faces the other, to the facing side of the other. Straight when the
 * boxes share a band on the crossing axis. Otherwise, by default, an L:
 * out along the axis that separates them more, one turn, and into the
 * other's near side, which keeps to the two boxes rather than crossing
 * the space between them. "elbow" asks for a Z through the middle.
 */
function connectorRoute(
  a: Extent,
  b: Extent,
  style: "auto" | "straight" | "elbow",
): Vec[] {
  const ac: Vec = [(a.x0 + a.x1) / 2, (a.y0 + a.y1) / 2];
  const bc: Vec = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
  const gapX = Math.max(b.x0 - a.x1, a.x0 - b.x1);
  const gapY = Math.max(b.y0 - a.y1, a.y0 - b.y1);
  if (gapX <= 0 && gapY <= 0) {
    return [ac, bc];
  }
  const across = gapX >= gapY;
  if (across) {
    const right = bc[0] > ac[0];
    const sx = right ? a.x1 : a.x0;
    const ex = right ? b.x0 : b.x1;
    const lo = Math.max(a.y0, b.y0);
    const hi = Math.min(a.y1, b.y1);
    if (style === "straight") {
      return [
        [sx, ac[1]],
        [ex, bc[1]],
      ];
    }
    if (hi - lo > 0.1 && style === "auto") {
      const y = (lo + hi) / 2;
      return [
        [sx, y],
        [ex, y],
      ];
    }
    if (style === "auto") {
      const below = bc[1] < ac[1];
      return [
        [sx, ac[1]],
        [bc[0], ac[1]],
        [bc[0], below ? b.y1 : b.y0],
      ];
    }
    const mx = (sx + ex) / 2;
    return [
      [sx, ac[1]],
      [mx, ac[1]],
      [mx, bc[1]],
      [ex, bc[1]],
    ];
  }
  const up = bc[1] > ac[1];
  const sy = up ? a.y1 : a.y0;
  const ey = up ? b.y0 : b.y1;
  const lo = Math.max(a.x0, b.x0);
  const hi = Math.min(a.x1, b.x1);
  if (style === "straight") {
    return [
      [ac[0], sy],
      [bc[0], ey],
    ];
  }
  if (hi - lo > 0.1 && style === "auto") {
    const x = (lo + hi) / 2;
    return [
      [x, sy],
      [x, ey],
    ];
  }
  if (style === "auto") {
    const right = bc[0] > ac[0];
    return [
      [ac[0], sy],
      [ac[0], bc[1]],
      [right ? b.x0 : b.x1, bc[1]],
    ];
  }
  const my = (sy + ey) / 2;
  return [
    [ac[0], sy],
    [ac[0], my],
    [bc[0], my],
    [bc[0], ey],
  ];
}

/** Shortens a route by `gap` at each end, along its end segments. */
function trimRoute(points: Vec[], gap: number): Vec[] {
  const out = points.map((p): Vec => [p[0], p[1]]);
  const move = (i: number, toward: number) => {
    const p = out[i]!;
    const q = out[toward]!;
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const g = Math.min(gap, len / 3);
    if (len > 1e-9) {
      out[i] = [
        p[0] + ((q[0] - p[0]) / len) * g,
        p[1] + ((q[1] - p[1]) / len) * g,
      ];
    }
  };
  move(0, 1);
  move(out.length - 1, out.length - 2);
  return out;
}

/** A route as a path, its corners rounded by up to `radius`. */
function roundedRoute(points: readonly Vec[], radius: number): P.PathBuilder {
  const b = new P.PathBuilder().moveTo(points[0]![0], points[0]![1]);
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i - 1]!;
    const c = points[i]!;
    const n = points[i + 1]!;
    const r = Math.min(
      radius,
      Math.hypot(c[0] - p[0], c[1] - p[1]) / 2,
      Math.hypot(n[0] - c[0], n[1] - c[1]) / 2,
    );
    const into = unit([c[0] - p[0], c[1] - p[1]]);
    const out = unit([n[0] - c[0], n[1] - c[1]]);
    b.lineTo(c[0] - into[0] * r, c[1] - into[1] * r);
    b.quadTo(c[0], c[1], c[0] + out[0] * r, c[1] + out[1] * r);
  }
  const last = points[points.length - 1]!;
  b.lineTo(last[0], last[1]);
  return b;
}

const connectorProps = z.object({
  from: z.string(),
  to: z.string(),
  color: colorSchema.optional(),
  width: z.number().nonnegative().default(0.045),
  route: z
    .enum(["auto", "straight", "elbow", "above", "below", "left", "right"])
    .default("auto"),
  around: z.array(z.string()).optional(),
  gap: z.number().nonnegative().default(0.1),
  double: z.boolean().default(false),
  dash: z.array(z.number().positive()).optional(),
  label: z.string().optional(),
  labelSize: z.number().positive().default(0.3),
  /** The side of "to" the automatic route comes in by. */
  enter: z.enum(["top", "bottom", "left", "right"]).optional(),
});

type ConnectorProps = z.infer<typeof connectorProps>;

/** The props that say where a connector runs. */
const connectorRouting = connectorProps.pick({
  from: true,
  to: true,
  route: true,
  around: true,
  enter: true,
});

const Connector = component({
  describe:
    'An arrow from one node to another, named by id ("code.l12" for a part of a node, such as a line of code). It leaves the side of "from" that faces "to" and enters the facing side of "to", straight when they line up, otherwise with one rounded turn, and around a drawing in the way ("route": "elbow" for a Z through the middle, "straight" for the diagonal). It goes by what its ends draw, not the room their bounds hold, and connectors that share a side of a node spread along it. "enter": "top", "bottom", "left" or "right" sets the side of "to" it comes in by. An end that draws a closed shape, a Blob or a keyed element ("cell.core"), ends on its outline rather than its box; a keyed element drawn at opacity 0 for lines to meet gives its outline too. "route": "above", "below", "left" or "right" goes out of that side of both ends and around, clear of both and of any nodes listed in "around", such as the row between them. It follows both nodes wherever they are placed. Anchors: from, to, mid.',
  props: connectorProps,
  nodeProps: ["from", "to", "around"],
  peers: true,
  render: (p, ctx) => {
    const a = endBox(p.from, "from", ctx);
    const b = endBox(p.to, "to", ctx);
    if (a === undefined || b === undefined) {
      return [];
    }
    const laid = laidRoute(p, a, b, ctx);
    const others = laid.others;
    const route = trimRoute(onOutlines(laid.route, p, a, b, ctx), p.gap);
    const n = route.length;
    let length = 0;
    for (let i = 1; i < n; i++) {
      length += Math.hypot(
        route[i]![0] - route[i - 1]![0],
        route[i]![1] - route[i - 1]![1],
      );
    }
    const size = headFor(length, p.double);
    const endDir = unit([
      route[n - 1]![0] - route[n - 2]![0],
      route[n - 1]![1] - route[n - 2]![1],
    ]);
    const startDir = unit([
      route[1]![0] - route[0]![0],
      route[1]![1] - route[0]![1],
    ]);
    // The shaft stops where the heads begin.
    const shaft = route.map((q): Vec => [q[0], q[1]]);
    shaft[n - 1] = [
      route[n - 1]![0] - endDir[0] * size,
      route[n - 1]![1] - endDir[1] * size,
    ];
    if (p.double) {
      shaft[0] = [
        route[0]![0] + startDir[0] * size,
        route[0]![1] + startDir[1] * size,
      ];
    }
    const children: Element[] = [
      {
        kind: "path",
        key: "shaft",
        d: roundedRoute(shaft, 0.18).build(),
        fill: null,
      },
      arrowHead("head", route[n - 1]!, endDir, size),
    ];
    if (p.double) {
      children.push(
        arrowHead("tail", route[0]!, [-startDir[0], -startDir[1]], size),
      );
    }
    // Width 0 hides the arrow, its filled heads with its line.
    const out: Rendered[] =
      p.width > 0
        ? [
            {
              kind: "group",
              key: "arrow",
              width: p.width,
              ...(p.color === undefined ? {} : { color: p.color }),
              ...(p.dash === undefined ? {} : { dash: p.dash }),
              children,
            },
          ]
        : [];
    if (p.label !== undefined) {
      out.push(connectorLabel(p, p.label, route, others, ctx));
    }
    return out;
  },
  anchors: (p, ctx) => {
    const a = endBox(p.from, "from", ctx);
    const b = endBox(p.to, "to", ctx);
    if (a === undefined || b === undefined) {
      return {};
    }
    const route = onOutlines(laidRoute(p, a, b, ctx).route, p, a, b, ctx);
    return { from: route[0]!, to: route.at(-1)!, mid: routeMiddle(route)[0] };
  },
});

/**
 * A connector's label, beside the run of its route that holds its
 * middle. Where other connectors leave a side of an end with it, and
 * their lines come within an em of it there, it goes to the first place
 * clear of them by an em, as labels keep apart elsewhere: the other side
 * of that run, then the other runs long enough to carry it, longest
 * first. Clear nowhere, it stays at the middle, and the lint says so.
 */
function connectorLabel(
  p: ConnectorProps,
  label: string,
  route: readonly Vec[],
  others: readonly (readonly Vec[])[],
  ctx: RenderContext,
): Rendered {
  const first = labelBeside(p, label, routeLeg(route), false, ctx);
  if (others.length === 0) {
    return first;
  }
  const em = p.labelSize;
  const clear = (r: Rendered) => {
    const box = ctx.measure(r);
    return others.every((o) => !routeNear(o, box, em));
  };
  if (clear(first)) {
    return first;
  }
  const legs = route
    .slice(1)
    .map((q, i): [Vec, Vec] => [route[i]!, q])
    .filter(([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1]) >= 3 * em)
    .sort(
      ([a, b], [c, d]) =>
        Math.hypot(d[0] - c[0], d[1] - c[1]) -
        Math.hypot(b[0] - a[0], b[1] - a[1]),
    );
  for (const leg of [routeLeg(route), ...legs]) {
    for (const flip of [false, true]) {
      const r = labelBeside(p, label, leg, flip, ctx);
      if (clear(r)) {
        return r;
      }
    }
  }
  return first;
}

/**
 * A label beside the middle of one run of a route: over a level run,
 * right of an upright one, or, for a route around a side, outside it,
 * away from the nodes it goes around; `flip` sets it on the other side.
 */
function labelBeside(
  p: ConnectorProps,
  label: string,
  [a, b]: readonly [Vec, Vec],
  flip: boolean,
  ctx: RenderContext,
): Rendered {
  const m: Vec = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const horizontal = Math.abs(dx) >= Math.abs(dy);
  const below = (p.route === "below") !== flip;
  const left = (p.route === "left") !== flip;
  const color = p.color === undefined ? {} : { color: p.color };
  const slant = Math.min(Math.abs(dx), Math.abs(dy));
  if (slant > 0.02 * Math.hypot(dx, dy)) {
    // A diagonal: beside its middle, level with it or over it, clear of
    // the line, rather than set off as a level run's label is, which the
    // line ran on through.
    const n = unit(
      horizontal
        ? [
            (below ? 1 : -1) * dy * Math.sign(dx),
            (below ? -1 : 1) * Math.abs(dx),
          ]
        : [
            (left ? -1 : 1) * Math.abs(dy),
            (left ? 1 : -1) * dx * Math.sign(dy),
          ],
    );
    const set = (at: Vec) =>
      text(label, {
        key: "label",
        size: p.labelSize,
        at,
        align: "center",
        valign: "middle",
        ...color,
      });
    const box = ctx.measure(set([0, 0]));
    const shift = besideLine(
      box.x1 - box.x0,
      box.y1 - box.y0,
      n,
      p.width / 2 + p.labelSize * 0.35,
    );
    return set([
      m[0] + shift[0] - (box.x0 + box.x1) / 2,
      m[1] + shift[1] - (box.y0 + box.y1) / 2,
    ]);
  }
  return text(label, {
    key: "label",
    size: p.labelSize,
    at: horizontal
      ? [m[0], m[1] + p.labelSize * (below ? -0.35 : 0.35)]
      : [m[0] + p.labelSize * (left ? -0.45 : 0.45), m[1]],
    align: horizontal ? "center" : left ? "right" : "left",
    valign: horizontal ? (below ? "top" : "bottom") : "middle",
    ...color,
  });
}

/** Whether a route comes within `d` of a box. */
function routeNear(route: readonly Vec[], box: Extent, d: number): boolean {
  const x0 = box.x0 - d;
  const y0 = box.y0 - d;
  const x1 = box.x1 + d;
  const y1 = box.y1 + d;
  for (let i = 1; i < route.length; i++) {
    const [ax, ay] = route[i - 1]!;
    const [bx, by] = route[i]!;
    // The segment clipped to the box, Liang and Barsky's way.
    let t0 = 0;
    let t1 = 1;
    const dx = bx - ax;
    const dy = by - ay;
    let inside = true;
    for (const [q, r] of [
      [-dx, ax - x0],
      [dx, x1 - ax],
      [-dy, ay - y0],
      [dy, y1 - ay],
    ] as const) {
      if (Math.abs(q) < 1e-12) {
        if (r < 0) {
          inside = false;
          break;
        }
        continue;
      }
      const t = r / q;
      if (q < 0) {
        t0 = Math.max(t0, t);
      } else {
        t1 = Math.min(t1, t);
      }
      if (t0 > t1) {
        inside = false;
        break;
      }
    }
    if (inside) {
      return true;
    }
  }
  return false;
}

/**
 * A connector's route between the painted boxes of its ends, each end
 * moved along the side it leaves by where other connectors leave that
 * side of the same end too (spread.ts), with those connectors' lines,
 * for its label to keep clear of.
 */
function laidRoute(
  p: ConnectorProps,
  a: Extent,
  b: Extent,
  ctx: RenderContext,
): { route: Vec[]; others: Vec[][] } {
  const route = routeBetween(p, a, b, ctx);
  const peers = ctx.peers();
  if (peers.length === 0) {
    return { route, others: [] };
  }
  const fromSide = sideOf(route, a);
  const toSide = sideOf([...route].reverse(), b);
  const from =
    fromSide === undefined
      ? undefined
      : spreadAt(p.from, a, fromSide, ctx.node, route, peers, ctx);
  const to =
    toSide === undefined || p.to === p.from
      ? undefined
      : spreadAt(p.to, b, toSide, ctx.node, [...route].reverse(), peers, ctx);
  if (from === undefined && to === undefined) {
    return { route, others: [] };
  }
  const others = [...(from?.others ?? []), ...(to?.others ?? [])];
  const along = (q: Vec, side: Side) =>
    side === "top" || side === "bottom" ? q[0] : q[1];
  const moved =
    (from !== undefined && from.at !== along(route[0]!, fromSide!)) ||
    (to !== undefined && to.at !== along(route.at(-1)!, toSide!));
  if (!moved) {
    return { route, others };
  }
  let out: Vec[] = route;
  if (from !== undefined) {
    out = moveStart(out, fromSide!, from.at, to === undefined ? b : undefined);
  }
  if (to !== undefined) {
    out = moveStart(
      [...out].reverse(),
      toSide!,
      to.at,
      from === undefined ? a : undefined,
    ).reverse();
  }
  return { route: tidy(out), others };
}

/**
 * Where along `side` of the end `name` (its box `box`) the connector
 * `id` leaves, given its route out of it, when other connectors leave
 * that side of that end too, and their routes, each moved to its own
 * place on the side; undefined when it leaves alone.
 */
function spreadAt(
  name: string,
  box: Extent,
  side: Side,
  id: string,
  route: readonly Vec[],
  peers: readonly Peer[],
  ctx: RenderContext,
): { at: number; others: Vec[][] } | undefined {
  const leaving: (Leaving & { far: Extent })[] = [];
  // Its peers' routes are worked out as they would work them out, but
  // what they would warn of is theirs to say.
  const quiet = Object.create(ctx, {
    warn: { value: () => {} },
  }) as RenderContext;
  for (const peer of peers) {
    // Only what routes it, as written: a label or color given by an
    // expression has no bearing on where it runs.
    const parsed = connectorRouting.safeParse(peer.props);
    if (!parsed.success) {
      continue;
    }
    const q = parsed.data;
    if ((q.from === name) === (q.to === name)) {
      continue;
    }
    let r: Vec[];
    let far: Extent;
    try {
      const qa = endBox(q.from, "from", quiet);
      const qb = endBox(q.to, "to", quiet);
      if (qa === undefined || qb === undefined) {
        continue;
      }
      r = routeBetween(q, qa, qb, quiet);
      far = q.from === name ? qb : qa;
    } catch {
      continue;
    }
    const out = q.from === name ? r : r.reverse();
    if (sideOf(out, box) === side) {
      leaving.push({ id: peer.id, route: out, far });
    }
  }
  if (leaving.length === 0) {
    return undefined;
  }
  const slots = slotsOn(box, side, [{ id, route }, ...leaving])!;
  return {
    at: slots.get(id)!,
    others: leaving.map((l) =>
      tidy(moveStart(l.route, side, slots.get(l.id)!, l.far)),
    ),
  };
}

/**
 * A connector's route. An end that is a part of a node ("code.l12") sits
 * inside that node, so the route leaves it out past the node's edge,
 * rather than through the rest of the node: by its top or bottom when
 * the other end lies above or below and nothing of its node is in the
 * way there (enter.ts), and otherwise sideways. "enter" names the side
 * of "to" it comes in by.
 */
function routeBetween(
  p: {
    from: string;
    to: string;
    route: ConnectorRoute;
    around?: readonly string[] | undefined;
    enter?: EntrySide | undefined;
  },
  a: Extent,
  b: Extent,
  ctx: RenderContext,
): Vec[] {
  if (p.enter !== undefined) {
    if (p.route === "auto") {
      return routeInto(a, b, p.enter);
    }
    ctx.warn(
      `"enter" sets the side the automatic route comes in by, but route "${p.route}" sets its own way; leave one of them out`,
      "enter",
    );
  }
  // A port, a part across its node's edge, is met head on (module.ts).
  const fromPort = p.route === "auto" ? endPort(p.from, ctx) : undefined;
  const toPort = p.route === "auto" ? endPort(p.to, ctx) : undefined;
  if (fromPort !== undefined || toPort !== undefined) {
    return portRoute(a, fromPort, b, toPort);
  }
  if (p.route === "auto") {
    const into = partSide(p.to, b, a, ctx);
    if (into !== undefined) {
      return routeInto(a, b, into);
    }
    const outOf = partSide(p.from, a, b, ctx);
    if (outOf !== undefined) {
      return routeInto(b, a, outOf).reverse();
    }
  }
  if (p.route === "auto" && p.from.includes(".")) {
    return sideways(a, b);
  }
  if (p.route === "auto" && p.to.includes(".")) {
    return sideways(b, a).reverse();
  }
  if (
    p.route === "above" ||
    p.route === "below" ||
    p.route === "left" ||
    p.route === "right"
  ) {
    const clear = (p.around ?? []).flatMap((name, i) => {
      const box = endBox(name, `around[${i}]`, ctx);
      return box === undefined ? [] : [box];
    });
    const route = aroundSide(a, b, clear, p.route);
    // Leaving one end through a side the other end lies beyond runs
    // through it: one node stacked over the other, routed below.
    const n = route.length;
    if (
      crosses(route[0]!, route[1]!, b) ||
      crosses(route[n - 2]!, route[n - 1]!, a)
    ) {
      ctx.warn(
        `route "${p.route}" leaves one end through the other, which lies ${p.route} it; route ${p.route === "above" || p.route === "below" ? '"left" or "right"' : '"above" or "below"'} instead`,
        "route",
      );
    }
    return route;
  }
  if (p.around !== undefined) {
    ctx.warn(
      `"around" lists nodes for a route to go around, but route "${p.route}" goes straight between its ends; give "route": "above", "below", "left" or "right"`,
      "around",
    );
  }
  const route = connectorRoute(a, b, p.route);
  return p.route === "auto" ? clearRoute(route, p, a, b, ctx) : route;
}

/**
 * An automatic route that runs through a node it does not join, as a
 * straight run along a row runs through the boxes between its ends,
 * goes another way: the other L for a diagonal pair, or out of a side
 * and around, above or below a row, left or right of a column, clear
 * of what was in the way. Of these, the shortest that runs clear is
 * taken, and none that runs long (`longestRoute`); when none does, the
 * route stays as it was and the lint says so. What counts as in the way
 * is what a line should not cross: a filled shape or a heavy stroke of
 * another node, its letters too, but not one that holds either end, as
 * a group's frame holds the boxes in it.
 *
 * The choice goes by length, not by a fixed order of ways, so it holds
 * while nothing comes to lie across it (#232). Taking the first way
 * that ran clear, above before below, a box moved onto a straight run
 * sent it over the box's top, round the far side of everything, while
 * a short way under it lay clear; and the way it took swung with any
 * change to what lay across the ways it passed over. Now a change that
 * puts nothing across the way taken leaves it, but for a shorter way
 * coming clear, as the straight run when what blocked it leaves.
 */
function clearRoute(
  route: Vec[],
  p: { from: string; to: string },
  a: Extent,
  b: Extent,
  ctx: RenderContext,
): Vec[] {
  const ends = [splitPart(p.from).node, splitPart(p.to).node];
  const am: Vec = [(a.x0 + a.x1) / 2, (a.y0 + a.y1) / 2];
  const bm: Vec = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
  const pieces = ctx
    .neighbors()
    .filter((id) => !ends.includes(id))
    .flatMap((id) =>
      (ctx.inkOf(id)?.marks ?? [])
        .filter(
          (m) =>
            isSolid(m) &&
            !(m.area && (inside(m, am[0], am[1]) || inside(m, bm[0], bm[1]))),
        )
        .map((mark) => ({ id, mark })),
    );
  const blockers = (r: readonly Vec[]): typeof pieces => {
    const out: typeof pieces = [];
    for (const piece of pieces) {
      for (let i = 1; i < r.length; i++) {
        if (crossings([piece.mark], r[i - 1]!, r[i]!).length > 0) {
          out.push(piece);
          break;
        }
      }
    }
    return out;
  };
  const first = blockers(route);
  if (first.length === 0) {
    return route;
  }
  // What to go around: each node in the way, by the box of its drawing,
  // or, for one whose box holds an end, as a group holds the boxes in
  // it, by the pieces of it in the way, so a route never goes around
  // its own end.
  const holds = (box: Extent) =>
    [am, bm].some(
      ([x, y]) => x > box.x0 && x < box.x1 && y > box.y0 && y < box.y1,
    );
  const clearOf = (found: typeof pieces): Extent[] => {
    const byNode = new Map<string, Extent>();
    for (const { id, mark } of found) {
      const whole = ctx.inkOf(id)?.box;
      const box = whole === undefined || holds(whole) ? mark.box : whole;
      const had = byNode.get(id);
      byNode.set(id, had === undefined ? box : union(had, box));
    }
    return [...byNode.values()];
  };
  const clear = clearOf(first);
  const across =
    Math.max(b.x0 - a.x1, a.x0 - b.x1) >= Math.max(b.y0 - a.y1, a.y0 - b.y1);
  const sides = across
    ? (["above", "below"] as const)
    : (["left", "right"] as const);
  const tries = [
    ...(route.length === 3 ? [otherL(a, b, across)] : []),
    ...sides.map((side) => aroundSide(a, b, clear, side)),
  ];
  const limit = longestRoute(route[0]!, route.at(-1)!);
  let best: Vec[] | undefined;
  let shortest = Infinity;
  for (const r of tries) {
    const length = routeLength(r);
    if (length < shortest && length <= limit && blockers(r).length === 0) {
      best = r;
      shortest = length;
    }
  }
  return best ?? route;
}

/**
 * The L that turns the other way from the one connectorRoute draws:
 * out of the side that faces the other node across the axis that
 * separates them less, one turn, and into the other's near side.
 */
function otherL(a: Extent, b: Extent, across: boolean): Vec[] {
  const ac: Vec = [(a.x0 + a.x1) / 2, (a.y0 + a.y1) / 2];
  const bc: Vec = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
  if (across) {
    const up = bc[1] > ac[1];
    return [
      [ac[0], up ? a.y1 : a.y0],
      [ac[0], bc[1]],
      [bc[0] > ac[0] ? b.x0 : b.x1, bc[1]],
    ];
  }
  const right = bc[0] > ac[0];
  return [
    [right ? a.x1 : a.x0, ac[1]],
    [bc[0], ac[1]],
    [bc[0], bc[1] > ac[1] ? b.y0 : b.y1],
  ];
}

/**
 * A route cut back to the real outlines of its ends, where they have
 * one: the closed shapes of a node's body, or of a keyed element it
 * names ("cell.nucleus"). A route is laid out between boxes, and a box
 * is the outline only of a drawing that is a box; a blob, a ring or a
 * kernel's coat lies inside its box, and a connector ending on the box
 * stops in the empty corner beside it, or, as the shape shrinks with a
 * param, ever further off it. An end with no closed shape, such as
 * text, an anchor or a line of code, keeps its box.
 */
function onOutlines(
  route: Vec[],
  p: { from: string; to: string },
  a: Extent,
  b: Extent,
  ctx: RenderContext,
): Vec[] {
  const outline = (name: string) => {
    const ink = ctx.inkOf(name);
    return ink === undefined ? [] : outlineMarks(ink, !name.includes("."));
  };
  const reach = (e: Extent) => Math.hypot(boxWidth(e), boxHeight(e));
  // A node that paints only lines is met where the route reaches them,
  // when its box's edge, where the route ends, lies off what it paints.
  const painted = (r: Vec[], name: string, e: Extent) =>
    clipToOutline(
      r,
      paintedLines(name, r.at(-1)!, ctx),
      Math.min(boxWidth(e), boxHeight(e)) / 2,
    );
  const ended =
    clipToOutline(route, outline(p.to), reach(b)) ??
    painted(route, p.to, b) ??
    route;
  const back = [...ended].reverse();
  const started =
    clipToOutline(back, outline(p.from), reach(a)) ?? painted(back, p.from, a);
  return started === undefined ? ended : started.reverse();
}

type ConnectorRoute =
  | "auto"
  | "straight"
  | "elbow"
  | "above"
  | "below"
  | "left"
  | "right";

/** Whether an axis-aligned segment passes through a box's inside. */
function crosses(p: Vec, q: Vec, box: Extent): boolean {
  const x0 = Math.min(p[0], q[0]);
  const x1 = Math.max(p[0], q[0]);
  const y0 = Math.min(p[1], q[1]);
  const y1 = Math.max(p[1], q[1]);
  const e = 1e-6;
  return (
    x1 > box.x0 + e && x0 < box.x1 - e && y1 > box.y0 + e && y0 < box.y1 - e
  );
}

/** How far a route around a side stands off what it goes around. */
const AROUND = 0.45;

/**
 * Out of one side of each end, along past everything in the way, and
 * back in: a return path drawn under a row, or a bypass over it. The
 * run clears both ends and every box in `clear`.
 */
function aroundSide(
  a: Extent,
  b: Extent,
  clear: readonly Extent[],
  side: "above" | "below" | "left" | "right",
): Vec[] {
  const all = [a, b, ...clear];
  const ax = (a.x0 + a.x1) / 2;
  const bx = (b.x0 + b.x1) / 2;
  const ay = (a.y0 + a.y1) / 2;
  const by = (b.y0 + b.y1) / 2;
  switch (side) {
    case "below": {
      const y = Math.min(...all.map((e) => e.y0)) - AROUND;
      return [
        [ax, a.y0],
        [ax, y],
        [bx, y],
        [bx, b.y0],
      ];
    }
    case "above": {
      const y = Math.max(...all.map((e) => e.y1)) + AROUND;
      return [
        [ax, a.y1],
        [ax, y],
        [bx, y],
        [bx, b.y1],
      ];
    }
    case "left": {
      const x = Math.min(...all.map((e) => e.x0)) - AROUND;
      return [
        [a.x0, ay],
        [x, ay],
        [x, by],
        [b.x0, by],
      ];
    }
    case "right": {
      const x = Math.max(...all.map((e) => e.x1)) + AROUND;
      return [
        [a.x1, ay],
        [x, ay],
        [x, by],
        [b.x1, by],
      ];
    }
  }
}

/**
 * Out of a part's side that faces the other end. Straight across when the
 * other end is level with it; one turn when the other end is clear to that
 * side; otherwise out a little, then along, and in from that side.
 */
function sideways(part: Extent, other: Extent): Vec[] {
  const y = (part.y0 + part.y1) / 2;
  const oc: Vec = [(other.x0 + other.x1) / 2, (other.y0 + other.y1) / 2];
  const right = oc[0] >= (part.x0 + part.x1) / 2;
  const sx = right ? part.x1 : part.x0;
  const ex = right ? other.x0 : other.x1;
  // Level with the other end: straight across, at the part's middle
  // where that lies well inside the other's side, else at the middle of
  // the band the two share; along the very edge, it would only graze
  // the other. Nearly level and sharing no band, where the other's side
  // is nearest the middle.
  const inset = Math.min(0.1, boxHeight(other) / 4);
  const lo = Math.max(part.y0, other.y0);
  const hi = Math.min(part.y1, other.y1);
  const level =
    y > other.y0 + inset && y < other.y1 - inset
      ? y
      : hi - lo > 0.1
        ? (lo + hi) / 2
        : Math.abs(y - Math.min(Math.max(y, other.y0), other.y1)) < 0.2
          ? Math.min(Math.max(y, other.y0 + inset), other.y1 - inset)
          : undefined;
  if (level !== undefined) {
    return [
      [sx, level],
      [ex, level],
    ];
  }
  const clear = right ? other.x0 > sx + 0.3 : other.x1 < sx - 0.3;
  if (clear) {
    return [
      [sx, y],
      [oc[0], y],
      [oc[0], oc[1] < y ? other.y1 : other.y0],
    ];
  }
  const out = right
    ? Math.max(sx, other.x1) + 0.45
    : Math.min(sx, other.x0) - 0.45;
  return [
    [sx, y],
    [out, y],
    [out, oc[1]],
    [right ? other.x1 : other.x0, oc[1]],
  ];
}

/**
 * A connector's end: a node's box, or with "node.part" a part of it (a
 * line of code, a TeX term) or, failing that, one of its anchors.
 */
function endBox(
  name: string,
  prop: string,
  ctx: RenderContext,
): Extent | undefined {
  const dot = name.indexOf(".");
  const info = ctx.nodeInfo(dot < 0 ? name : name.slice(0, dot));
  if (info === undefined) {
    return undefined;
  }
  // A line meets what is painted: a whole node's drawing, not the room
  // its layout box holds around it, and a keyed element as drawn. A part
  // a component lays over its drawing, a line of code across its panel,
  // is the box it declares.
  const painted = () => {
    const ink = ctx.inkOf(name);
    return ink === undefined ? undefined : inkBox(ink);
  };
  if (dot < 0) {
    return painted() ?? info.box;
  }
  const rest = name.slice(dot + 1);
  const part = info.parts[rest];
  if (part !== undefined) {
    return info.elements?.includes(rest) === true ? (painted() ?? part) : part;
  }
  const point = info.anchors[rest];
  if (point !== undefined) {
    return { x0: point[0], y0: point[1], x1: point[0], y1: point[1] };
  }
  const known = [...Object.keys(info.parts), ...Object.keys(info.anchors)];
  throw new RenderError(
    `"${name.slice(0, dot)}" has no part or anchor "${rest}"${suggest(rest, known)}`,
    prop,
  );
}

/**
 * The segment of a route that holds the point halfway along it, by
 * length: the long run of an L rather than its short last leg by the
 * head, where the label used to sit, and the middle run of a Z.
 */
function routeLeg(route: readonly Vec[]): [Vec, Vec] {
  const lengths = route
    .slice(1)
    .map((q, i) => Math.hypot(q[0] - route[i]![0], q[1] - route[i]![1]));
  let half = lengths.reduce((s, l) => s + l, 0) / 2;
  for (const [i, l] of lengths.entries()) {
    if (half <= l + 1e-9) {
      return [route[i]!, route[i + 1]!];
    }
    half -= l;
  }
  return [route.at(-2)!, route.at(-1)!];
}

/** The middle of a route's middle leg, and whether that leg runs across. */
function routeMiddle(route: readonly Vec[]): [Vec, boolean] {
  const [a, b] = routeLeg(route);
  return [
    [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
    Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]),
  ];
}

const layoutProps = z.object({
  items: z.array(z.string()).min(1),
  gap: z.number().nonnegative().default(0.6),
  align: z.enum(["center", "start", "end"]).default("center"),
});

const Row = component({
  describe:
    'Lays out other nodes left to right with equal gaps, aligned across ("start" is the top). Place the Row like any node, and a size on it, {"scale": 0.5}, scales its items too; its items take no place of their own but a size, and Connectors and anchors still reach each one. Anchors: the box of the whole row.',
  props: layoutProps,
  arranges: "items",
  spreads: "x",
  render: () => [],
  arrange: (p, sizes) => line1d(sizes, p.gap, "x", p.align),
});

const Column = component({
  describe:
    'Lays out other nodes top to bottom with equal gaps, aligned across ("start" is the left). Place the Column like any node, and a size on it, {"scale": 0.5}, scales its items too; its items take no place of their own but a size.',
  props: layoutProps,
  arranges: "items",
  spreads: "y",
  render: () => [],
  arrange: (p, sizes) => line1d(sizes, p.gap, "y", p.align),
});

const cellAlign = z.enum(["center", "start", "end"]);

const gridProps = z.object({
  /** Row by row; null leaves its cell empty. */
  items: z.array(z.string().nullable()).min(1),
  columns: z.number().int().positive(),
  gap: z.number().nonnegative().default(0.6),
  rowGap: z.number().nonnegative().optional(),
  /** Each column's alignment, or one for all; a short list repeats its last. */
  align: z.union([cellAlign, z.array(cellAlign).min(1)]).default("center"),
});

/**
 * A grid's cells: columns as wide as their widest item and rows as
 * tall as their tallest, each column's left edge and each row's middle
 * from the grid's center, and where each item's center goes.
 */
function gridCells(
  p: z.infer<typeof gridProps>,
  sizes: readonly { width: number; height: number }[],
): {
  width: number;
  height: number;
  colW: number[];
  rowH: number[];
  lefts: number[];
  ys: number[];
  centers: Vec[];
} {
  const cols = Math.min(p.columns, sizes.length);
  const rows = Math.ceil(sizes.length / cols);
  const colW = Array.from({ length: cols }, (_, c) =>
    Math.max(0, ...sizes.filter((_, i) => i % cols === c).map((s) => s.width)),
  );
  const rowH = Array.from({ length: rows }, (_, r) =>
    Math.max(0, ...sizes.slice(r * cols, r * cols + cols).map((s) => s.height)),
  );
  const rowGap = p.rowGap ?? p.gap;
  const width = colW.reduce((a, b) => a + b, 0) + p.gap * (cols - 1);
  const height = rowH.reduce((a, b) => a + b, 0) + rowGap * (rows - 1);
  // Each column's left edge; an item sits at its column's start, end
  // or middle.
  const lefts: number[] = [];
  let x = -width / 2;
  for (const w of colW) {
    lefts.push(x);
    x += w + p.gap;
  }
  const alignOf = (c: number) =>
    typeof p.align === "string"
      ? p.align
      : (p.align[c] ?? p.align[p.align.length - 1]!);
  const xOf = (i: number): number => {
    const c = i % cols;
    const w = sizes[i]!.width;
    const a = alignOf(c);
    return a === "start"
      ? lefts[c]! + w / 2
      : a === "end"
        ? lefts[c]! + colW[c]! - w / 2
        : lefts[c]! + colW[c]! / 2;
  };
  const ys: number[] = [];
  let y = height / 2;
  for (const h of rowH) {
    ys.push(y - h / 2);
    y -= h + rowGap;
  }
  return {
    width,
    height,
    colW,
    rowH,
    lefts,
    ys,
    centers: sizes.map((_, i): Vec => [xOf(i), ys[Math.floor(i / cols)]!]),
  };
}

/**
 * A grid's items' sizes in its cells' order, an empty cell, null in its
 * items, taking no room of its own: the sizes the layout is given are
 * those of its nodes alone.
 */
function cellSizes(
  p: z.infer<typeof gridProps>,
  sizes: readonly Size[],
): Size[] {
  let k = 0;
  return p.items.map((item) =>
    item === null
      ? { width: 0, height: 0 }
      : (sizes[k++] ?? { width: 0, height: 0 }),
  );
}

const Grid = component({
  describe:
    'Lays out other nodes in a grid, row by row (null in "items" leaves a cell empty). Its columns are wide enough for their widest item and rows tall enough for their tallest, each item centered in its cell. "align" lines a column up instead: "start" (left), "end" (right) or "center", one for every column or a list with one per column, such as ["end", "start"] for labels right-aligned beside left-aligned text. Place the Grid like any node, and a size on it, {"scale": 0.5}, scales its items too; its items take no place of their own but a size. Its rows and columns are parts, "table.row2" and "table.col3", counted from 1: focus or pulse a whole row, or point a Connector at it.',
  props: gridProps,
  arranges: "items",
  render: () => [],
  arrange: (p, sizes) => {
    const g = gridCells(p, cellSizes(p, sizes));
    return {
      width: g.width,
      height: g.height,
      centers: g.centers.filter((_, i) => p.items[i] !== null),
    };
  },
  // A row spans the grid's width and a column its height, each as deep
  // as its tallest or widest item.
  parts: (p, ctx) => {
    const a = ctx.arrangement;
    if (a === undefined) {
      return {};
    }
    const g = gridCells(p, cellSizes(p, a.sizes));
    const out: Record<string, readonly [number, number, number, number]> = {};
    g.ys.forEach((y, r) => {
      const h = g.rowH[r]!;
      out[`row${r + 1}`] = [-g.width / 2, y - h / 2, g.width / 2, y + h / 2];
    });
    g.lefts.forEach((x, c) => {
      out[`col${c + 1}`] = [x, -g.height / 2, x + g.colW[c]!, g.height / 2];
    });
    return out;
  },
  itemGroups: (props) => {
    const p = props as { items?: unknown; columns?: unknown } | undefined;
    const n = Array.isArray(p?.items) ? p.items.length : 0;
    const columns = p?.columns;
    if (n === 0 || typeof columns !== "number" || !(columns >= 1)) {
      return undefined;
    }
    const cols = Math.min(Math.floor(columns), n);
    const out: Record<string, number[]> = {};
    for (let i = 0; i < n; i++) {
      const row = `row${Math.floor(i / cols) + 1}`;
      const col = `col${(i % cols) + 1}`;
      (out[row] ??= []).push(i);
      (out[col] ??= []).push(i);
    }
    return out;
  },
});

/**
 * The components every scene can use by name. Each is named in
 * standard-names.ts too, which a host that draws nothing reads.
 */
export const STANDARD_COMPONENTS: ReadonlyMap<string, Component> = new Map<
  string,
  Component
>([
  ["Text", Text],
  ["Math", MathC],
  ["Line", LineC],
  ["Arrow", ArrowC],
  ["Connector", Connector],
  ["Callouts", Callouts],
  ["Duct", Duct],
  ["Layers", Layers],
  ["Magnifier", Magnifier],
  ["Notes", Notes],
  ["Dot", Dot],
  ["Dots", Dots],
  ["Brace", Brace],
  ["Arc", Arc],
  ["Box", Box],
  ["Shape", Shape],
  ["Blob", Blob],
  ["Scatter", Scatter],
  ["Plot", Plot],
  ["Code", Code],
  ["Row", Row],
  ["Column", Column],
  ["Grid", Grid],
  ["Group", Group],
  ["Bundle", Bundle],
  ["Cycle", Cycle],
  ["Quadrant", Quadrant],
  ["Staircase", Staircase],
  ["Graph", Graph],
  ["Tiers", Tiers],
  ["Bands", Bands],
  ["Checklist", Checklist],
  ["Card", Card],
  ["Scale", Scale],
  ["Timeline", Timeline],
  ["Bar", Bar],
  ["Timer", Timer],
  ["Surface", Surface],
  ["Points", Points],
  ["Axes3D", Axes3D],
  ["Mesh", Mesh],
  ["Strands", Strands],
  ["Helix", Helix],
  ["Belt", Belt],
  ["Sheet", Sheet],
  ["Stem", Stem],
  ["Slider", Slider],
  ["Toggle", Toggle],
  ["Tone", Tone],
  ["Rig", Rig],
  ["Person", Person],
  ["Quadruped", Quadruped],
  ["Avian", Avian],
  ["Fish", Fish],
  ["Serpent", Serpent],
  ["Reptile", Reptile],
  ["Insect", Insect],
  ["Arachnid", Arachnid],
  ["Cetacean", Cetacean],
  ["Chelonian", Chelonian],
  ["Anuran", Anuran],
  ["Primate", Primate],
  ["Cephalopod", Cephalopod],
  ["Crustacean", Crustacean],
  ["Cnidarian", Cnidarian],
  ["Annelid", Annelid],
  ["Gastropod", Gastropod],
  ["Bivalve", Bivalve],
  ["Echinoderm", Echinoderm],
  ["Bat", Bat],
  ["Salamander", Salamander],
  ["Myriapod", Myriapod],
  ["Tardigrade", Tardigrade],
  ["Flatworm", Flatworm],
  ["Tick", Tick],
  ["Isopod", Isopod],
  ["HermitCrab", HermitCrab],
  ["Marsupial", Marsupial],
  ["Pinniped", Pinniped],
  ["SeaOtter", SeaOtter],
  ["Syngnathid", Syngnathid],
  ["Monotreme", Monotreme],
  ["Dinosaur", Dinosaur],
  ["Sponge", Sponge],
  ["Coral", Coral],
  ["Plant", Plant],
  ["Cell", Cell],
  ["MuscleFiber", MuscleFiber],
  ["Epithelium", Epithelium],
  ["Membrane", Membrane],
  ["Dna", Dna],
  ["Ribosome", Ribosome],
  ["Pcr", Pcr],
  ["Chromatin", Chromatin],
  ["Telomere", Telomere],
  ["OpenChromatin", OpenChromatin],
  ["Antibody", Antibody],
  ["ImmuneResponse", ImmuneResponse],
  ["KillerTCell", KillerTCell],
  ["Plasmodium", Plasmodium],
  ["Enzyme", Enzyme],
  ["Antibiotic", Antibiotic],
  ["AntibioticResistance", AntibioticResistance],
  ["Fever", Fever],
  ["HerdImmunity", HerdImmunity],
  ["Vaccination", Vaccination],
  ["Allergy", Allergy],
  ["InsulinUptake", InsulinUptake],
  ["Clot", Clot],
  ["Healing", Healing],
  ["MuscleRepair", MuscleRepair],
  ["BloodTypes", BloodTypes],
  ["Transfusion", Transfusion],
  ["RhPregnancy", RhPregnancy],
  ["Atherosclerosis", Atherosclerosis],
  ["Cancer", Cancer],
  ["Chemotherapy", Chemotherapy],
  ["Immunotherapy", Immunotherapy],
  ["Inheritance", Inheritance],
  ["DrugReceptor", DrugReceptor],
  ["Photosynthesis", Photosynthesis],
  ["Respiration", Respiration],
  ["Feather", Feather],
  ["Gill", Gill],
  ["GasExchange", GasExchange],
  ["Ear", Ear],
  ["EarInfection", EarInfection],
  ["Balance", Balance],
  ["LooseCrystals", LooseCrystals],
  ["Tooth", Tooth],
  ["Skin", Skin],
  ["Airway", Airway],
  ["Pregnancy", Pregnancy],
  ["MenstrualCycle", MenstrualCycle],
  ["Endometriosis", Endometriosis],
  ["Sleep", Sleep],
  ["Scanner", Scanner],
  ["CambrianExplosion", CambrianExplosion],
  ["Oxygenation", Oxygenation],
  ["MassExtinctions", MassExtinctions],
  ["EyeEvolution", EyeEvolution],
  ["NaturalSelection", NaturalSelection],
  ["GeneticDrift", GeneticDrift],
  ["CoralReef", CoralReef],
  ["Compost", Compost],
  ["Succession", Succession],
  ["Speciation", Speciation],
  ["Homology", Homology],
  ["TreeOfLife", TreeOfLife],
  ["Decompression", Decompression],
  ["BabyTeeth", BabyTeeth],
  ["Atp", Atp],
  ["CarbonCycle", CarbonCycle],
  ["NitrogenCycle", NitrogenCycle],
  ["Migration", Migration],
  ["Heartworm", Heartworm],
  ["AntTrail", AntTrail],
  ["Cloning", Cloning],
  ["ReflexArc", ReflexArc],
  ["Taste", Taste],
  ["Sneeze", Sneeze],
  ["Hiccup", Hiccup],
  ["Smell", Smell],
  ["Cough", Cough],
  ["OneBreath", OneBreath],
  ["BloodSugarBalance", BloodSugarBalance],
  ["GlycatedHemoglobin", GlycatedHemoglobin],
  ["HemoglobinOxygen", HemoglobinOxygen],
  ["SickleCell", SickleCell],
  ["Dialysis", Dialysis],
  ["Osteoporosis", Osteoporosis],
  ["FattyLiver", FattyLiver],
  ["Ivf", Ivf],
  ["Migraine", Migraine],
  ["Concussion", Concussion],
  ["Parkinsons", Parkinsons],
  ["Sepsis", Sepsis],
  ["CellCycle", CellCycle],
  ["Placenta", Placenta],
  ["BeatingHeart", BeatingHeart],
  ["HighBloodPressure", HighBloodPressure],
  ["Pacemaker", Pacemaker],
  ["Colonoscopy", Colonoscopy],
  ["RadiationTherapy", RadiationTherapy],
  ["Memory", Memory],
  ["Alzheimers", Alzheimers],
  ["NeuromuscularJunction", NeuromuscularJunction],
  ["FrankStarling", FrankStarling],
  ["StomachAcid", StomachAcid],
  ["Glaucoma", Glaucoma],
  ["RheumatoidArthritis", RheumatoidArthritis],
  ["Biopsy", Biopsy],
  ["Spirometry", Spirometry],
  ["VentilationPerfusion", VentilationPerfusion],
  ["Gastrulation", Gastrulation],
  ["Complement", Complement],
  ["WesternBlot", WesternBlot],
  ["ApoptosisPathways", ApoptosisPathways],
  ["LoopOfHenle", LoopOfHenle],
  ["Gluconeogenesis", Gluconeogenesis],
  ["LeftRight", LeftRight],
  ["ToothDecay", ToothDecay],
  ["BodyIron", BodyIron],
  ["Pneumonia", Pneumonia],
  ["Eczema", Eczema],
  ["Fermentation", Fermentation],
  ["Ketosis", Ketosis],
  ["AutoimmuneDisease", AutoimmuneDisease],
  ["CeliacDisease", CeliacDisease],
  ["AtrialFibrillation", AtrialFibrillation],
  ["MultipleSclerosis", MultipleSclerosis],
  ["CysticFibrosis", CysticFibrosis],
  ["Stroke", Stroke],
  ["GutBrain", GutBrain],
  ["KidneyStone", KidneyStone],
  ["Gallstones", Gallstones],
  ["Appendicitis", Appendicitis],
  ["Splicing", Splicing],
  ["LacOperon", LacOperon],
  ["SleepApnea", SleepApnea],
  ["Cataract", Cataract],
  ["GramStain", GramStain],
  ["KneeOsteoarthritis", KneeOsteoarthritis],
  ["KneeInjuries", KneeInjuries],
  ["EnzymeAction", EnzymeAction],
  ["CardiacArrest", CardiacArrest],
  ["WaterCycle", WaterCycle],
  ["FoodWeb", FoodWeb],
  ["Mimicry", Mimicry],
  ["Symbiosis", Symbiosis],
  ["Biomes", Biomes],
  ["CollapsedLung", CollapsedLung],
  ["Hernia", Hernia],
  ["PredatorPrey", PredatorPrey],
  ["Depression", Depression],
  ["PopulationGrowth", PopulationGrowth],
  ["Climate", Climate],
  ["Storms", Storms],
  ["Electricity", Electricity],
  ["Magnetism", Magnetism],
  ["Machines", Machines],
  ["Osmosis", Osmosis],
  ["Plates", Plates],
  ["Volcano", Volcano],
  ["Rocks", Rocks],
  ["EarthHistory", EarthHistory],
  ["Light", Light],
  ["SoundWaves", SoundWaves],
  ["GelElectrophoresis", GelElectrophoresis],
  ["Epidemic", Epidemic],
  ["BackPain", BackPain],
  ["Seizures", Seizures],
  ["Menopause", Menopause],
  ["Copd", Copd],
  ["Seasons", Seasons],
  ["Moon", Moon],
  ["SolarSystem", SolarSystem],
  ["Stars", Stars],
  ["Forces", Forces],
  ["Heat", Heat],
  ["Atoms", Atoms],
  ["Cosmos", Cosmos],
  ["Reactions", Reactions],
  ["Endocytosis", Endocytosis],
  ["Digestion", Digestion],
  ["Virus", Virus],
  ["Fungus", Fungus],
  ["Bubble", Bubble],
  ["Icon", Icon],
  ["Dimension", Dimension],
  ["Angle", Angle],
  ["Image", Image],
  ["Button", Button],
  ["Trail", Trail],
  ["Particles", Particles],
  ["Liquid", Liquid],
  ["Spans", Spans],
  ["Page", Page],
  ["Funnel", Funnel],
  ["Table", Table],
  ["Sequence", Sequence],
  ["Circuit", Circuit],
  ["Molecule", Molecule],
  ["Anatomy", Anatomy],
  ["UnitChart", UnitChart],
  ["Module", Module],
  ["Map", MapC],
  ["Keyboard", Keyboard],
  ["Staff", Staff],
  ["PitchClock", PitchClock],
  ["NumberLine", NumberLine],
  ["Dial", Dial],
  ["Raster", Raster],
  ["Colorbar", Colorbar],
  ["Sun", Sun],
  ["Planet", Planet],
  ["Orbit", Orbit],
  // Retired names, kept so committed stories draw as they did, and
  // listed and taught nowhere (aliases.ts).
  ...ALIASES,
]);

// Where fold reads them when a caller names no library; see
// standardLibrary.
setStandardLibrary(STANDARD_COMPONENTS);

/** The module component code imports as "vizmode"; its names are in standard-names.ts too. */
export const VIZMODE_MODULE = Object.freeze({
  /** Inserted into compiled loops; see guard.ts. Not for authors. */
  __loop: loopTick,
  /** A component's ** and **=, as compiled (core's instrument.ts). Not for authors. */
  __pow: libm.powOperator,
  __powAssign: libm.powAssign,
  component,
  z,
  path,
  line,
  polyline,
  polygon,
  curve,
  rect,
  circle,
  ellipse,
  arc,
  arrow,
  text,
  labelAlong,
  textWidth,
  fitText,
  math,
  group,
  cutaway,
  use,
  vec,
  mix,
  fn,
  axes,
  camera3d,
  mapProjection,
  clamp,
  lerp,
  smoothstep,
  remap,
  window,
  between,
  ease,
  wrap,
  cycle,
  triangle,
  square,
  polar,
  keyframes,
  blob,
  blobOutline,
  scatter,
  linear,
  radial,
  along,
  trail,
  sweep,
  echoes,
  particles,
  raster,
  clip,
  reflect,
  rotateAbout,
  bend,
  ribbon,
  hairs,
  palette: PALETTE,
  paths: Object.freeze({ ...P }),
});
