/**
 * Components: pure functions from props to elements.
 *
 * A component declares its props with a zod schema, which validates
 * every use and documents the component for its author. `render` must be
 * deterministic: no clock, no unseeded randomness, no I/O.
 */

import { z } from "zod";
import type { Ease } from "./beat.ts";
import type { AssetPin } from "./catalog.ts";
import type { RGBA } from "./color.ts";
import type { Box, Matrix, Vec } from "./geometry.ts";
import type { Rendered } from "./element.ts";
import type { Value } from "./expr.ts";
import type { Painted } from "./organic.ts";
import type { ParamDef } from "./scene.ts";
import type { Voice } from "./sound.ts";
import type { InSteps } from "./steps.ts";
import * as libm from "./libm.ts";

/**
 * What makes a node a control the viewer lets the user move: which param
 * it sets, and how. A slider's node also has `start` and `end` anchors,
 * the ends of its track where min and max lie, which the viewer maps the
 * pointer along.
 */
export type Control =
  | {
      readonly kind: "slider";
      readonly param: string;
      readonly value: number;
      readonly min: number;
      readonly max: number;
      readonly step: number;
      readonly label: string;
      /** The value as its "format" writes it, for a screen reader. */
      readonly valueText?: string;
      /** Named values the thumb snaps to when dragged near them. */
      readonly stops?: readonly SliderStop[];
      /**
       * Lands only on a stop: dragged, it moves freely, and let go it
       * settles on the nearest; the arrow keys go stop to stop.
       */
      readonly snap?: boolean;
      /** The names of its low and high ends, for a screen reader. */
      readonly poles?: readonly [string, string];
      /** What the user hears when the thumb lands, at the value it shows. */
      readonly play?: {
        readonly freqs: readonly number[];
        readonly label: string;
        readonly voice: Voice;
      };
    }
  | {
      readonly kind: "toggle";
      readonly param: string;
      /** On, or for a number param, nearer its upper end. */
      readonly value: boolean;
      readonly label: string;
      /**
       * For a number param: the values it flips between, off and on,
       * and how it moves from one to the other when flipped.
       */
      readonly ends?: readonly [number, number];
      readonly glide?: Glide;
    }
  | {
      /** Restarts a clock param, which then reads the time since. */
      readonly kind: "button";
      readonly param: string;
      readonly label: string;
    };

/**
 * How a value the user sets moves there: from where it stood, over
 * `seconds` of playback, eased, as a lever a Toggle throws swings.
 */
export interface Glide {
  readonly seconds: number;
  readonly ease: Ease;
}

/** What a sounding node sounds like at one moment. */
export interface Sound {
  /** In Hz. */
  readonly freq: number;
  /** Each harmonic's amplitude, the fundamental first, summing to 1. */
  readonly partials: readonly number[];
  /** From 0 to 1. */
  readonly gain: number;
  /** Struck as its gain rises from 0, then dying away by itself; see ToneState. */
  readonly pluck?: true;
}

/** A key a component lets the user play: its part, and its notes. */
export interface PlayableKey {
  readonly part: string;
  /** Note names, as a play step writes them, sounding together. */
  readonly notes: readonly string[];
  /** Round, as a PitchClock's classes are, rather than its part's box. */
  readonly round?: boolean;
}

/** A value marked on a Slider's track, with its name if it has one. */
export interface SliderStop {
  readonly value: number;
  readonly label?: string;
}

/** What the camera shows: see `RenderContext.view`. */
export interface CameraView {
  readonly box: Box;
  readonly zoom: number;
}

export interface RenderContext {
  /** The id of the scene node being rendered. */
  readonly node: string;
  /** Current param values, for components that read params directly. */
  readonly params: Readonly<Record<string, Value>>;
  /**
   * How magnified the node is on screen: the camera's zoom times the
   * node's own scale, so 1 is as drawn and 5 is five times larger. Read
   * it to draw finer detail when close. It is measured from the frame
   * as first laid out, then the frame is drawn again with it, once; see
   * `evaluateScene`. Give a component that reads it fixed `bounds`, so
   * its detail does not change its box.
   */
  readonly zoom: number;
  /**
   * What the camera shows, in scene units: the box of the scene in view
   * and how magnified it is, for a drawing kept within it, as Callouts
   * keep their labels on screen. A camera set by its center and zoom is
   * known as the node is drawn. One that frames nodes is measured, like
   * `zoom`, from the frame as first laid out, which is then drawn again.
   */
  view(): CameraView;
  /**
   * For a drawing laid out within `view()`, once it is laid out: whether
   * it would hold in another view, as Callouts' labels hold wherever
   * they all still stand in it. Where the camera frames nodes, the view
   * is measured after a first pass, and a node that read it is drawn
   * again only where this says the view framed leaves its drawing out,
   * or it says nothing.
   */
  fitsView(fits: (view: CameraView) => boolean): void;
  /**
   * For a component that `blends` props of its own, while a set moves
   * them: the props it is moving from, as parsed, and how far it has
   * got, eased, from 0 to 1. Absent at rest.
   */
  readonly between?: { readonly from: unknown; readonly t: number };
  /**
   * The 3D space the node shares with other nodes, if it is given one:
   * their drawings are merged by depth, so a component that orders its
   * drawing other than by depth can make its depths fit that order.
   */
  readonly space?: string;
  /** A param's declaration: its range, step and label. */
  paramDef(name: string): ParamDef | undefined;
  /**
   * The path the node itself rides, placed {"along": …}: the node, and
   * its part, as "track.path" names them, for a drawing that depends on
   * what carries it, as a Planet riding a squashed Orbit is lit from
   * that orbit's depth. The node is placed already, so `nodeInfo`
   * reads it. Undefined for a node placed any other way.
   */
  riding():
    | { readonly node: string; readonly part: string | undefined }
    | undefined;
  /**
   * Where the node itself is placed: the matrix from the component's
   * own coordinates to the scene's, for a drawing that depends on where
   * it lands, as a planet's lit side faces its sun wherever its orbit
   * carries it. Like `zoom`, it is measured from the frame as first
   * laid out, and the frame is then drawn again; in that first layout
   * it is undefined. Give a component that reads it fixed `bounds`, so
   * what it draws does not move where it is placed.
   */
  placement(): Matrix | undefined;
  /**
   * Another node, placed: its box and anchors in scene space. Only the
   * nodes the component names through its `nodeProps`.
   */
  nodeInfo(id: string):
    | {
        readonly box: Box;
        readonly anchors: Readonly<Record<string, Vec>>;
        readonly parts: Readonly<Record<string, Box>>;
        /** The parts that are keyed elements of its drawing. */
        readonly elements?: readonly string[];
        /** Its anchors that do not wholly show; see `Component.shown`. */
        readonly shown?: Readonly<Record<string, number>>;
      }
    | undefined;
  /**
   * The area another node paints, or a part of one ("cell.nucleus"),
   * in scene space, for `scatter` to fill or avoid. Only the nodes the
   * component names through its `nodeProps`, like `nodeInfo`.
   */
  shapeOf(name: string): Painted | undefined;
  /**
   * What another node draws, or a part of it ("cell.nucleus"), mark by
   * mark in scene space, for a component that meets a drawing's real
   * edge or keeps clear of it: a Connector ending on a blob's outline
   * rather than its box, Callouts' leaders finding a clear way out.
   * Only nodes already placed, like `nodeInfo`.
   */
  inkOf(name: string): Ink | undefined;
  /**
   * The ids of the other nodes already placed, for a component that
   * keeps clear of what is near it, as a Connector's route keeps clear
   * of the boxes between its ends. Those are the nodes of earlier
   * layers; a component that declares `neighbors` comes after every
   * node that does not depend on it, and so sees all of them.
   */
  neighbors(): readonly string[];
  /**
   * For a component that declares `peers`: the other nodes of its
   * component that name a node this one names, with their props as
   * written, in scene order. The nodes they name are placed already,
   * but for one placed against this node.
   */
  peers(): readonly Peer[];
  /**
   * The layout box an element tree would occupy, before placement. For
   * one text element, also the lines it wraps to at its `maxWidth` and
   * their height together, so rows of real text can be laid out.
   */
  measure(r: Rendered): MeasuredBox;
  /**
   * The box an element tree's paint covers, before placement: text by
   * its letters' outlines rather than their advances, which run a
   * little past the first and last letter.
   */
  ink(r: Rendered): Box;
  /**
   * A picture the session holds, by the name or URL it was added under:
   * its asset key and its size in pixels. Undefined for one it lacks.
   */
  image(src: string): ImageInfo | undefined;
  /** The names and URLs of the pictures the session holds. */
  imageNames(): readonly string[];
  /**
   * The version of an asset the story draws, by its name (catalog.ts):
   * its own pin, or for a story made before pins, the migration's.
   * Undefined for a name it has none for.
   */
  asset(name: string): AssetPin | undefined;
  /** The names of the assets the story draws, and the migration's. */
  assetNames(): readonly string[];
  /**
   * A choice that holds while the scene's clocks run, such as where a
   * label stands: `choose` is asked once, in the picture with every
   * clock at its starting reading, where the marks `inkOf` gives that
   * a clock moves say so (`InkMark.moving`), and what it chose is kept
   * at every other reading. The clocks' counting never changes it, so
   * nothing shakes or flips back and forth as something a clock carries
   * passes by. While an animate carries params from one value to
   * another, it is chosen at rest at both ends and, given `travel`,
   * goes from the one to the other as the params do, `t` from 0 to 1;
   * without `travel`, it is the choice where they land. A slider or a
   * set may still change it. `key` names the choice within the node. A
   * scene with neither, or a component that does not declare `steady`,
   * chooses afresh in every picture. A choice a page could not wait on
   * without holding still, a search, is made in steps (steps.ts), and
   * the component says so (`inSteps`).
   */
  steady<T>(
    key: string,
    choose: (() => T) | InSteps<T>,
    travel?: (from: T, to: T, t: number) => T,
  ): T;
  /** A seeded random generator. The same seed gives the same sequence. */
  random(seed: number): () => number;
  /**
   * Reports a problem with the props that does not stop the node from
   * drawing, such as a point outside a plot's ranges. It reaches the
   * author as a warning on this node, one per prop.
   */
  warn(message: string, prop?: string): void;
  /**
   * For a layout, once the nodes it arranges are drawn: their sizes and
   * where it put them, so it can draw around them, as a Group draws its
   * frame. Absent for every other node.
   */
  readonly arrangement?: Arrangement;
}

/** What `RenderContext.measure` gives. */
export interface MeasuredBox extends Box {
  /**
   * For one text element: each of its lines as it wraps, the words as
   * written, a space between them; one line where it has no maxWidth
   * and no line break.
   */
  readonly lines?: readonly string[];
  /** For one text element: its lines' height together, y1 - y0. */
  readonly height?: number;
}

/** Another node of a component's own kind; see `RenderContext.peers`. */
export interface Peer {
  readonly id: string;
  /** Its props as written, expressions unresolved. */
  readonly props: unknown;
}

/** What a placed node draws, in scene space; see `RenderContext.inkOf`. */
export interface Ink {
  /** The box its paint covers: the drawing, not the layout box. */
  readonly box: Box;
  readonly marks: readonly InkMark[];
  /**
   * Where the marks a clock moves reach, at the still picture's reading
   * and a moment on. Told only while a steady choice is made, and only
   * when a clock moves some mark; see `RenderContext.steady`.
   */
  readonly swept?: Box;
}

/** One mark of a node's drawing, in scene space. */
export interface InkMark {
  /** The keys it is drawn under below the node, "er/upper/path0". */
  readonly key: string;
  readonly box: Box;
  /**
   * Its subpaths flattened to polylines, as `[x0, y0, x1, y1, …]`; one
   * that encloses area runs back to its start.
   */
  readonly lines: readonly Float64Array[];
  /**
   * The clips it shows through, each as closed polylines in scene space
   * like `lines`: only what lies inside every one of them is drawn, so
   * only that is met, inside or crossed (outline.ts).
   */
  readonly clip?: readonly (readonly Float64Array[])[];
  /** Whether it encloses area: filled, or a closed outline. */
  readonly area: boolean;
  /** Whether it is filled, rather than only outlined. */
  readonly filled: boolean;
  /** Its stroke's width, 0 when it has no stroke. */
  readonly width: number;
  /** Whether it is a letter of text. */
  readonly text: boolean;
  /**
   * For a letter of text, the box of the line it stands on, across the
   * letter and from the line's descent to its ascent: where a line meets
   * a word, whatever its letters reach.
   */
  readonly line?: Box;
  /** Whether a cutaway draws it for its window; see `Mark.opening`. */
  readonly opening?: boolean;
  /**
   * Whether a clock moves it, so that it stands elsewhere, or not at
   * all, a moment later. Told only while a steady choice is made; see
   * `RenderContext.steady`.
   */
  readonly moving?: boolean;
  /** Whether a magnifier draws it: what another node draws, enlarged. */
  readonly enlarged?: boolean;
  /**
   * Whether it shows too faintly to be seen at this moment, under 0.05
   * opacity, as a part fading in does at its start: there to meet, but
   * nothing to keep clear of.
   */
  readonly faint?: boolean;
  /**
   * Whether its fill hides what lies beneath it, as the check counts a
   * cover: a shape, not a letter, filled at 0.4 opacity or more.
   */
  readonly cover?: boolean;
  /** Whether its stroke hides what lies beneath it, likewise: drawn at 0.4 opacity or more. */
  readonly strokeCover?: boolean;
  /**
   * What its fill paints, its alpha times the mark's opacity, and
   * whether a light theme leaves it as it is (`Style.trueColor`):
   * absent for a mark with no fill.
   */
  readonly paint?: { readonly color: RGBA; readonly trueColor: boolean };
  /**
   * Points where it shows, as the check samples a part to tell whether
   * any of it can be seen: along its outline, or for a letter, inside
   * its box (lint.ts, `unseen`).
   */
  readonly samples?: readonly Vec[];
}

/** A picture the session holds: where it is stored, and its size in pixels. */
export interface ImageInfo {
  readonly key: string;
  readonly width: number;
  readonly height: number;
}

/** The session's pictures by the name or URL each was added under. */
export type ImageTable = Readonly<Record<string, ImageInfo>>;

/** The size of a node a layout arranges. */
export interface Size {
  readonly width: number;
  readonly height: number;
  /**
   * The node's declared parts, as boxes from its center at the size
   * it is arranged at, for a layout that draws to them, as a Graph's
   * edges end on a Module's ports. Absent for a node that has none.
   */
  readonly parts?: Readonly<Record<string, Box>>;
}

/**
 * What a layout made of its nodes: its own size, each node's center
 * from its own center, and, as given to it, each node's size. While
 * the layout reflows, the size and centers are where things are along
 * the way, not where they will end.
 */
export interface Arrangement {
  readonly width: number;
  readonly height: number;
  readonly centers: readonly Vec[];
  readonly sizes: readonly Size[];
}

/** What a magnifier shows, and where; see `ComponentSpec.lens`. */
export interface Lens {
  /** The middle of what it enlarges. */
  readonly from: Vec;
  /** The middle of the lens, where the enlargement shows. */
  readonly to: Vec;
  /** The lens's radius; it shows a circle `radius / zoom` across `from`. */
  readonly radius: number;
  readonly zoom: number;
  /** The nodes it shows; every node beneath it by default. */
  readonly nodes?: readonly string[];
}

/**
 * A family of numbered names read by a number that counts `per` of
 * them to one, so a point along a curve can be read in the units its
 * author counts in, and with `hold`, read at its first or last name
 * below or past them rather than refused.
 */
export interface IndexedFamily {
  readonly prefix: string;
  readonly per?: number;
  readonly hold?: boolean;
}

export interface ComponentSpec<P> {
  /** One line on what the component draws, shown to authors. */
  readonly describe?: string;
  /**
   * The general form a retired standard component was folded into.
   * It is kept under its old name so the stories that used it draw as
   * they did, and resolves like any other component; but nothing that
   * lists or teaches components names it, and a session may take the
   * name for a component of its own.
   */
  readonly aliasOf?: string;
  readonly props: z.ZodType<P>;
  /**
   * The prop that names a species (species.ts), whose build presets the
   * node's props: the build's under the props the node gives, applied
   * before the props are read, so the box, anchors and blends are the
   * animal's.
   */
  readonly presets?: string;
  /**
   * Its drawing's true colors are held off each theme's ground
   * (held.ts), as a body plan's are. A plan names a species (`presets`)
   * and is held for that; a name retired into a plan says so here.
   */
  readonly held?: boolean;
  /**
   * Props whose values name other nodes, such as a connector's ends. The
   * named nodes are placed first, and `ctx.nodeInfo` gives their boxes.
   */
  readonly nodeProps?: readonly string[];
  /**
   * Places the node after every other node that does not depend on
   * it, and lists them through `ctx.neighbors`, so it can keep clear of
   * all of them: Callouts' labels stay off a slider beside the figure
   * they label, not only off the figure.
   */
  readonly neighbors?: boolean;
  /**
   * With `neighbors`, places the node after the nodes of its own
   * component that come before it in the scene too, unless they depend
   * on it, and lists them, so two of them keep clear of each other, the
   * later giving way: two sets of Callouts beside each other. Without
   * it, two such nodes see neither, as two Bubbles do, which keep clear
   * of each other only by "avoid".
   */
  readonly ownKind?: boolean;
  /**
   * Lists, through `ctx.peers`, the other nodes of this component that
   * name a node this one names, and places the node after every node
   * they name, so it can share with them what they share: Connectors
   * that leave one side of a node spread along it. A wait that would
   * close a loop, a peer's end placed against this node, is dropped.
   */
  readonly peers?: boolean;
  /**
   * Makes the choices `render` passes through `ctx.steady` hold while
   * the scene's clocks run. A scene with a clock and a node of such a
   * component is drawn twice more, still, to make them. A function says
   * so of a node's props as written, so a Plot with no curve labels is
   * not drawn again for choices it never makes.
   */
  readonly steady?: boolean | ((props: unknown) => boolean);
  /**
   * Says that some of those choices are searches made in steps
   * (steps.ts), long enough that a player makes them ahead of the
   * moment that needs them.
   */
  readonly inSteps?: boolean;
  /**
   * Makes the component a layout: the prop that lists the nodes it
   * arranges. Those nodes take no "place" of their own but a size,
   * which the layout makes room for, and they scale with it. A layout draws
   * after its nodes are arranged, with `ctx.arrangement` set, and its
   * drawing goes behind every node that is not a layout.
   */
  readonly arranges?: string;
  /**
   * Makes the component a holder: the prop that lists the nodes it
   * holds as one layer, without placing them. They keep their own
   * places, and the holder's opacity and a focus on it reach them as
   * one picture; removing or carrying it takes them along. A node
   * belongs to one holder or layout, and a holder takes no place.
   */
  readonly holds?: string;
  /**
   * For a layout: props besides `arranges` that say how its items are
   * arranged rather than how it looks, such as a graph's edges. A
   * change to them, like one to its items, reflows the layout: caught
   * mid-change they take their new value at once, so the layout draws
   * where its items are on their way rather than morphing its drawing
   * from where they were.
   */
  readonly structure?: readonly string[];
  /**
   * Props the component blends itself, where its own sense of between
   * is not the numbers': a PitchClock's lit set turns round the circle,
   * one class fading as the next lights. Mid-set they take their new
   * value at once, and `ctx.between` says what they were and how far
   * the set has got, for `render` to draw the way between.
   */
  readonly blends?: readonly string[];
  /**
   * For a layout that sets its items along one axis with a "gap" prop
   * between each, as a Row and a Column do: that axis. A node placed
   * with {"fill": true} widens its gaps along it to fill the room the
   * frame has for it.
   */
  readonly spreads?: "x" | "y";
  /**
   * Given the arranged nodes' sizes, in order: this node's own size, and
   * where each node's center goes, from this node's center.
   */
  arrange?(
    props: P,
    sizes: readonly Size[],
    ctx: RenderContext,
  ): {
    readonly width: number;
    readonly height: number;
    readonly centers: readonly Vec[];
  };
  /**
   * Draws the node behind every other node of its z, wherever it was
   * added: a background, such as bands across a layered stack.
   */
  readonly backdrop?: boolean;
  /**
   * Props the check names as the fix for what it finds in the drawing,
   * where the general advice would ask for what the props cannot give:
   * `outline`, a color ringing every part, for a part too close in
   * color to what it lies on; `sizes`, by a text's key, the prop its
   * size follows, for text too small to read.
   */
  readonly fixes?: {
    readonly outline?: string;
    readonly sizes?: Readonly<Record<string, string>>;
  };
  render(props: P, ctx: RenderContext): Rendered;
  /**
   * Named boxes in the component's own coordinates, such as a line of
   * code: other nodes are placed against them ("code.l12") and
   * Connectors run to them.
   */
  parts?(
    props: P,
    ctx: RenderContext,
  ): Readonly<Record<string, readonly [number, number, number, number]>>;
  /**
   * Numbered names an expression may read by their number, each the
   * prefix the numbers follow: `{line: "l"}` lets `@code.line(pt)` read
   * `l12` when `pt` is 12, and between `l12` and `l13` when it is 12.5.
   * A family may number its names finer than it is read, `per` names to
   * one, and hold its ends: a Duct's `@duct.at(2.5)` reads `at40`.
   */
  readonly indexed?: Readonly<Record<string, string | IndexedFamily>>;
  /** Named points in the component's own coordinates, for arrows and layout. */
  anchors?(props: P, ctx: RenderContext): Readonly<Record<string, Vec>>;
  /**
   * The anchors that do not wholly show, and how much of each does, from
   * 0 (hidden) to 1: a place on a globe's far side is hidden, and one
   * at its edge partly. A node placed at one, by "origin" or "on" or by
   * an "origin" or "center" that reads it, shows as much as it does, and
   * so does a dot of Dots at one. An anchor left out shows whole.
   */
  shown?(props: P, ctx: RenderContext): Readonly<Record<string, number>>;
  /**
   * Parts the node draws at other moments but not now, each with why
   * and when it shows: a plant still a seed has no crown yet. A name
   * that reaches for one, a label's or a focus's, is refused with that,
   * rather than with "no such part". A part drawn now is never listed.
   */
  absent?(props: P, ctx: RenderContext): Readonly<Record<string, string>>;
  /** Makes the node a control the user can move in the viewer. */
  control?(props: P, ctx: RenderContext): Control;
  /**
   * Makes the node a link: an http or https address the viewer opens
   * when the node is clicked, as a Code panel links to the file and
   * lines it shows. A node's own "link" wins over it.
   */
  link?(props: P, ctx: RenderContext): string | undefined;
  /**
   * Makes the node a magnifier. What the nodes placed before it draw
   * inside the circle `from`, lines and shapes but not text, is copied
   * into the circle `to`, enlarged `zoom` times and cut to it, and drawn
   * just after the node's own element keyed "face"; give it `neighbors`
   * so every node is placed first. Both circles are in scene space, so
   * the node takes no place.
   */
  lens?(props: P, ctx: RenderContext): Lens | undefined;
  /**
   * Makes the node sound while it is in the scene, as a Tone does: its
   * pitch, timbre and level now. The viewer and a video follow it as
   * its props move.
   */
  sound?(props: P, ctx: RenderContext): Sound;
  /**
   * What the user can play when the node is clicked with "play": each
   * key, a part named as `parts` names it, with the notes it sounds,
   * in the order they are drawn. A Keyboard's keys, a PitchClock's
   * classes, a Staff's notes and chords.
   */
  keys?(props: P, ctx: RenderContext): readonly PlayableKey[];
  /**
   * A fixed layout box `[x0, y0, x1, y1]` in the component's own
   * coordinates. Placement uses it instead of what was drawn, so a
   * drawing that grows or shrinks with a param does not move its
   * neighbors. Lines that meet the node meet what it draws, as Callouts
   * and Connectors do, never the room these hold around it.
   */
  bounds?(
    props: P,
    ctx: RenderContext,
  ): readonly [number, number, number, number];
  /**
   * The keys of the elements that can arrive one by one, in order, such
   * as a Callouts node's labels: a step that adds the node, or sets it
   * with more of them, may give each its own word. Given the props as
   * the beat writes them, before any expression in them is resolved.
   */
  arrivals?(props: unknown): readonly string[] | undefined;
  /**
   * What each of its labels names, by the label's key: a node, or a part
   * or point of one, "heart.aorta". A focus that lights all a label
   * names, or for a label to several parts any of them, lights the
   * label with it.
   */
  labels?(props: P): Readonly<Record<string, readonly string[]>>;
  /**
   * For a layout: the keys of the elements it draws for each of its
   * items, in the order of its items, such as a Cycle's arrow into an
   * item. A staggered add brings each in with its item rather than all
   * of them with the first. Given the props as the beat writes them.
   */
  itemParts?(props: unknown): readonly (readonly string[])[] | undefined;
  /**
   * For a layout: named sets of its items, by their places in its list,
   * such as a grid's rows and columns. Each name is a part of the
   * layout that stands for those items, so a focus on it lights them
   * and a pulse swells them together. Given the props as the beat
   * writes them.
   */
  itemGroups?(
    props: unknown,
  ): Readonly<Record<string, readonly number[]>> | undefined;
  /**
   * The keys of the items of one of its list props, as the component
   * keys them, for a set that edits the list item by item ({"add",
   * "drop"}): undefined for an item with none. Without it, an item is
   * keyed by its "key", or by the part its "to" names, as labels are;
   * a component whose items are keyed otherwise, a Sequence's messages
   * by their place, says so here. Given the props as the beat writes
   * them, the list as it would stand.
   */
  itemKeys?(
    props: unknown,
    prop: string,
  ): readonly (string | undefined)[] | undefined;
  /**
   * For a layout that lists its items in parts, as Tiers does by level:
   * its props with nodes added to the end of the part named, for an
   * add "into": "levels.low", or why they cannot be. Given the props as
   * the beat writes them.
   */
  addTo?(
    props: Readonly<Record<string, unknown>>,
    part: string,
    ids: readonly string[],
  ): Record<string, unknown> | string;
}

/**
 * What a layout's props list as the nodes it arranges, in order: the
 * prop its `arranges` names, or for a path through lists, such as
 * "tiers.*.items", every list the path reaches, one after another.
 * Undefined for a node that is not a layout, or whose props hold no
 * such list.
 */
export function arrangedItems(
  comp: ComponentSpec<unknown> | undefined,
  props: Readonly<Record<string, unknown>> | undefined,
): unknown[] | undefined {
  const path = comp?.arranges?.split(".");
  if (path === undefined || props === undefined) {
    return undefined;
  }
  let at: unknown[] = [props];
  for (const step of path) {
    const next: unknown[] = [];
    for (const v of at) {
      if (step === "*") {
        if (!Array.isArray(v)) {
          return undefined;
        }
        next.push(...(v as unknown[]));
      } else if (typeof v === "object" && v !== null && !Array.isArray(v)) {
        next.push((v as Record<string, unknown>)[step]);
      } else {
        return undefined;
      }
    }
    at = next;
  }
  if (path.length === 1) {
    return Array.isArray(at[0]) ? at[0] : undefined;
  }
  // Every list the path reaches, flattened; a missing one holds none.
  const out: unknown[] = [];
  for (const v of at) {
    if (Array.isArray(v)) {
      out.push(...(v as unknown[]));
    } else if (v !== undefined) {
      return undefined;
    }
  }
  return out;
}

/**
 * What a holder's props list as the nodes it holds (`holds`), as names;
 * undefined for a node that holds none that way, or whose list is not one.
 */
export function heldItems(
  comp: ComponentSpec<unknown> | undefined,
  props: Readonly<Record<string, unknown>> | undefined,
): string[] | undefined {
  const list = comp?.holds === undefined ? undefined : props?.[comp.holds];
  return Array.isArray(list)
    ? list.filter((x): x is string => typeof x === "string")
    : undefined;
}

/**
 * The nodes a node takes along across a scene cut: the items a layout
 * arranges, or those a holder holds.
 */
export function memberItems(
  comp: ComponentSpec<unknown> | undefined,
  props: Readonly<Record<string, unknown>> | undefined,
): unknown[] | undefined {
  return arrangedItems(comp, props) ?? heldItems(comp, props);
}

/** The prop at the head of a layout's `arranges`, which a set replaces. */
export function arrangedProp(comp: ComponentSpec<unknown>): string | undefined {
  return comp.arranges?.split(".")[0];
}

/**
 * A step that gives about a hundred stops across a range: 1, 2 or 5
 * times a power of ten.
 */
export function niceStep(span: number): number {
  const raw = span / 100;
  const p = libm.pow(10, Math.floor(libm.log10(raw)));
  const m = raw / p;
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p;
}

const BRAND = Symbol.for("vizmode.component");

export interface Component<P = unknown> extends ComponentSpec<P> {
  readonly [BRAND]: true;
}

/** Whether a node of a component, with its props as written, makes steady choices. */
export function makesSteady(
  comp: Pick<ComponentSpec<unknown>, "steady"> | undefined,
  props: unknown,
): boolean {
  const steady = comp?.steady;
  return steady === true || (typeof steady === "function" && steady(props));
}

/**
 * Where a component that stands in before its code is loaded (lazy.ts)
 * holds its description as a manifest writes it (core's manifest.ts),
 * made at build from the component itself, so a manifest needs none of
 * its code. Any other component has none here, and is described as it
 * is.
 */
export const DESCRIBED: unique symbol = Symbol.for("vizmode.described");

/** Declares a component. Every library module's default export is one. */
export function component<P>(spec: ComponentSpec<P>): Component<P> {
  return { ...spec, [BRAND]: true };
}

export function isComponent(v: unknown): v is Component {
  return (
    typeof v === "object" &&
    v !== null &&
    (v as Record<symbol, unknown>)[BRAND] === true &&
    typeof (v as { render?: unknown }).render === "function"
  );
}

/** Components by name: the standard library plus the session's own. */
export type Library = ReadonlyMap<string, Component>;

/**
 * The names a library offers: every component but the retired ones
 * kept only so old stories still draw (`aliasOf`).
 */
export function offered(library: Library): string[] {
  return [...library]
    .filter(([, c]) => c.aliasOf === undefined)
    .map(([n]) => n);
}

let standard: Library = new Map();

/**
 * The standard components, for a fold whose caller names no library.
 * They are registered by std.ts as it loads rather than imported here,
 * so that fold and its schedule load without the components, the
 * evaluator and MathJax behind them (`@vizmode/scene/fold`). Where only
 * fold is loaded, as in a Durable Object that keeps a session but draws
 * nothing, this is empty, and every fold names its library.
 */
export function standardLibrary(): Library {
  return standard;
}

/** Makes `library` the one {@link standardLibrary} returns. */
export function setStandardLibrary(library: Library): void {
  standard = library;
}

/** Mulberry32: small, fast, and the same everywhere. */
export function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Formats a zod failure as short lines naming each prop, the way an
 * author reads it: `prop "frames": expected number, received string`.
 */
export function describeIssues(error: z.ZodError): string[] {
  return error.issues.map((issue) => {
    const where =
      issue.path.length > 0
        ? `prop "${issue.path.map(String).join(".")}"`
        : "props";
    return `${where}: ${issue.message}`;
  });
}

/** Components run under hosts that forbid eval, so zod must not compile. */
z.config({ jitless: true });

export { z };
