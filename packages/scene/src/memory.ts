/**
 * How the brain stores a memory (notebooks/assets.md, "How the brain stores a
 * memory"): one event followed from the moment it is taken in to years later,
 * what is debated about it, and what changes at a synapse.
 *
 * The brain is the library's own (BodyParts3D, `brain_lobes`, from its left
 * side), its loops as that figure holds them, and the hippocampus is
 * `brain_deep`'s, put where it lies in the same brain (`fromDeep`). A memory
 * is never drawn as a thing in a place: it is some of the cells in several
 * places, and what joins them.
 *
 * The signal up close is counted. Each receptor drawn on a spine lets in the
 * same amount as it opens, so the height of the trace is how many are drawn
 * (`receptorsOn`), and the transmitter let go is the same each time.
 */

import { silhouetteOf } from "./anatomy.ts";
import { lined, part } from "./cell-draw.ts";
import {
  TAU,
  add,
  dots,
  facets,
  ribbon,
  rings,
  soft,
  spoke,
  stretch,
  strokes,
} from "./cell-geom.ts";
import { smoothly } from "./cell-motile.ts";
import { PALETTE } from "./color.ts";
import { component, z } from "./component.ts";
import { word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, mix, named, path } from "./draw.ts";
import { decodeLoop } from "./figure.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as P from "./path.ts";
import { eased } from "./photosynthesis.ts";
import { drawnKeys } from "./unseen.ts";

export const MEMORY_VIEWS = ["brain", "debated", "synapse"] as const;
export type MemoryView = (typeof MEMORY_VIEWS)[number];
/** Where the memory is at each whole count. */
export const MEMORY_TIME: readonly string[] = [
  "before the event",
  "taken in: what was seen, heard and where reach the hippocampus",
  "held by the hippocampus and the cortex together",
  "replayed in sleep",
  "years later, leaning more on the cortex",
  "recalled from one part of it",
];
export const TIME_LAST = MEMORY_TIME.length - 1;
/** What has happened at the three synapses at each whole count. */
export const MEMORY_USED: readonly string[] = [
  "three synapses alike",
  "one signal each, before",
  "two of them used together, again and again",
  "those two have more receptors and a larger spine",
  "the same signal each, after",
];
export const USED_LAST = MEMORY_USED.length - 1;

export interface MemoryBuild {
  readonly shows: MemoryView;
  readonly time: number;
  readonly used: number;
  readonly outline?: string | undefined;
}

const HUE = {
  brainEdge: "#a08a86",
  hippocampus: "#e2b04a",
  hippocampusEdge: "#8a6414",
  resting: "#8d8791",
  part: "#7350b8",
  lit: "#f08a00",
  pale: "#ffe7a6",
  link: "#7350b8",
  picked: "#8862cf",
  muted: "#8d98a3",
  said: "#4a4541",
  // The synapse's own, as "synapse" is drawn (cell-types.ts).
  axon: "#3d7f99",
  axonIn: "#d6e8ee",
  dendrite: "#b5654a",
  dendriteIn: "#f3ddd2",
  cleft: "#dbe9f2",
  vesicle: "#c98a2c",
  vesicleIn: "#f6e3c0",
  transmitter: "#c22f78",
  receptor: "#7350b8",
  calcium: "#1f8a5f",
} as const;
/** The lobes' colors, as the anatomy figures have them, paler so what is over them shows. */
const LOBE_HUE: Readonly<Record<string, string>> = {
  frontal_lobe: PALETTE["blue-light"]!,
  parietal_lobe: PALETTE["yellow-light"]!,
  temporal_lobe: PALETTE["green-light"]!,
  occipital_lobe: PALETTE["pink-light"]!,
  cerebellum: PALETTE["purple-light"]!,
  brainstem: "#cfc6bd",
};
const PAPER = "#fbf7f2";

// ----- The brain ------------------------------------------------------------------------------------------

/** The figure's loops, encoded as it holds them: each part's outline, its shade and its light. */
interface Lobe {
  readonly key: string;
  readonly d: readonly string[];
  readonly shadow: readonly string[];
  readonly light: readonly string[];
}
export const LOBES: readonly Lobe[] = [
  {
    key: "frontal_lobe",
    d: [
      "{`AcDzCKn@Sr@k@nBFnAGvASjACfBW~Ac@~Cc@r@[bBkAzA_@~@K~@c@j@{@nBgAbA{@F?r@s@F?v@w@Vo@f@g@F?~@gAf@cBVsCj@cBFg@Cs@WcAKKBo@[kB_@g@Cc@Jo@[sAGCOc@o@k@w@[cACOJO?cBs@wIgA{@CWzC_@nAc@VcBzAG?Wb@w@v@G?[ZOBs@jAo@n@{@b@kBKcA^s@CKR[J_AB_@GZjBFbC[z@_@Z[f@GfCGf@KR_@Zw@NkB?SFo@fAc@zCk@v@kA^sBWk@?g@J{Ab@OjA?NJVRN?Jg@Zz@n@z@RrA?BRRRjAZvAJ",
    ],
    shadow: [
      "cjA{D^o@b@_@bAGJGJk@?c@GGWGs@FOROv@SR_B^?RRR",
      "wnAsF?Ww@cAC[j@oBn@k@BKkCj@SnA?NJVRN?Jg@Zr@j@",
      "_eA{Ob@WJ[FgCJk@ZWZGV[s@?SFc@n@Wz@ObBOb@SRBR",
      "kw@wSv@OVc@b@gD?k@GWK?OZg@jDo@bA?N",
      "wi@cX^c@Vs@f@g@?OGGg@?_@b@_@vA?V",
      "o|@_Y^ON[BcESnD_@f@SJO??F",
      "s_@_`@ZKjAw@JO?Ok@?{@^Wf@?Z",
      "ks@_b@nBgBj@sAFCn@kB^WnA[JKBk@FKb@KfB?RKf@?f@OVSg@cABc@Rc@ZKb@?~BVjABvAb@f@ZjAb@j@B~@k@Zk@^O^[jA[~@CB{@Ok@k@{@G?SWw@[cACOJO?cBs@wIgA{@CWzC_@nAc@VcBzAG?Wb@w@v@G?[ZOBs@jAo@n@{@b@kBKcA^s@CKR[J_AB_@GZjBJbBN[B_@Ro@^_@vC{@f@[N?FFBv@GV[n@{@jA?Jo@~ACR",
      "gUcg@jA_AbCW?c@SOS?g@j@k@Rg@B[J[f@?R",
      "gOkn@r@Wr@BB[OOk@Sk@GOJGR?f@BJ",
      "gFor@FGCWGOSK?f@",
      "wRgu@[C?O~@_@v@CVN?ROJkA?",
    ],
    light: [
      "{`AcDzCKn@SFKGKW?c@Nc@B[R[Fg@Cw@[cACCJJJn@R",
      "gt@kFv@GV[F??GVKCOwBKo@O_@B_@VFRnAZ?JJJ",
      "g~@wFn@OJK?Gg@_@sAFcAKWNBNRJbBZ",
      "gkAkHVCZS?_@_BC[N?NNN",
      "sh@{HZGNOB[KKG[FSVSj@Gj@Rj@?ZJj@C^[N??JF?ZSbB_@V[nAo@j@k@n@GnAs@JKRs@~@sAJ?NNBRF?v@w@Vo@fBcBZ{@C_ANg@Co@OO[?_A^B^Vn@?j@OZWBg@Wc@?[R_@zA?vAOKc@oBOOOBSK?OR?JJJ?RSF[BsAZ{A?k@GK_@K_AB_@NWb@kBfBwAr@gAR{@ZW^KzASVsA^o@?k@Sg@?ORCZWv@g@j@gAj@k@Bc@N_B~@kABkAOc@BKN?VZr@?J_@~@[^GNBNRBr@c@j@?zAf@z@Cf@S^_@~DkBRSNk@ZWvCs@vCWNOJ[Jw@?s@WWSCc@WBOJG^Gb@FVRR^VCb@_@j@?NFNVGZBVn@VNNCJ[Nk@Fk@Z[Fw@n@c@JORGf@OJ_BBgAn@_Dn@_@f@c@VKVCVKN?R",
      "sbAoL^KFKO[c@Fw@Z?JJB",
      "c~@oN^K^c@^kBZWn@Wj@w@n@{D?cCj@kBK?ONc@fAONg@NW^CbAFv@Or@S^c@^cBr@_A~AKf@Bn@^b@JBFN",
      "{q@gTbA[j@o@j@?ZW~@{CrAsA^?f@ZRBf@V^?JON_BVk@b@c@n@[jAWb@c@f@W~@OJKZ_Af@WjAWVS?SKGgBBoAn@sDb@oB^_@NOVGnA?~@N^?r@KZ_@Vo@?SGSg@?g@Ng@?{@FGJo@Cc@g@c@{@O[?Ob@ONo@V_@Z_AbBwAf@c@n@Cz@RfA?fASrAC~@NV",
      "on@oWc@[K[?wAKgAFw@JWVOZBZVRbA[jCO^CZ",
      "gHsi@JGFSG[OFKV?V",
      "sLkk@FGC_@SSSCKJBVVV",
    ],
  },
  {
    key: "parietal_lobe",
    d: [
      "wtAkHz@Kf@[?KSOKWR_B~Bk@j@?rBVjA_@j@w@b@{Cn@gARGjB?n@Kf@_@JSFg@FgCZg@^[Z{@GcC[kB_@Gk@Wk@?_Bn@CFkARg@KsA{@[G[Vs@~AONWBWWKwAKSGs@S_@k@S_@CwAJwA^BWK[W_@[Sc@Ks@Cg@VWC_AcAo@_@w@_Ac@oA?o@FOg@Rc@Ck@c@c@s@c@CSNSn@kBbDc@^o@Vo@r@CRNz@oAfAG?c@zAJzAJb@~@rCRfA^~@^ZBJ^RJ?Bj@Nn@NNRf@JB~@bARJb@Fv@CGN?b@J^^Z?Fj@n@fBbAb@^v@VR?FKJ?FNbA~@~@j@",
    ],
    shadow: [
      "oyAoJFg@^KBGB_BN{A?{@Vk@G_@WSS?o@v@S~EKNWBKVFN",
      "w_B_NFC?O^WBs@c@k@k@_@CKROZCn@WVWG[SWO{@Wc@Cs@VgAr@s@j@cABs@SS[Js@bA{Av@_@b@Sb@?~@VV^FVN?b@ONw@Zg@f@[JS?KJFBGN?b@J^^Z?Fj@n@",
      "cqA{SRGb@o@j@[bA_@~AWROf@{CZk@n@WV[F[~@sBFgAJc@NSb@W~@?JS?g@^g@s@BsAr@kARg@KsA{@[G[Vs@~AONWBOK?R[n@oAjAWv@w@nAGf@RR^GNWJwBzBcBn@[b@c@v@cBn@Kf@^Vv@C~Ac@bBsAvAO^SnAc@nAo@f@gBRgBn@WV?f@RV",
      "sgBsUJg@C_@c@gAWcB?s@Z{@Gg@[g@?g@FSJG~@?FGRg@f@o@JcAJWb@c@?Gr@k@NGJB?~@Kj@Wr@_@b@Ov@c@ZsABCF?nDNb@NNN?ZoBVWr@[b@c@Zs@N{@~AkBFWr@gAJ[n@k@bAWFSk@W{@Go@VWC_AcAo@_@g@g@g@cAG_@CJO?SK?o@_@Cg@[C~@CJK?[c@?c@ZSBOW[c@CSNSn@kBbDc@^o@Vo@r@CRNz@oAfAG?c@~AJvAJb@~@rCRfA^~@^ZBJ^RJ?Bj@Nn@NNRf@JB~@bA",
      "wxAgZNOr@cBCoBN{@n@wAz@w@CKs@?SGGg@NgA^g@~@c@bC[BOKGo@K_BJ{A^c@n@[bBSjEFrCo@vB?^BF",
      "gkBge@c@Gc@k@?c@JWNOVGr@FVf@?z@KJ",
      "koBgf@K?KK[_A?o@Rk@R?JV",
      "wz@_g@NGVk@VC?[SkAw@SB^Rb@BZGVWRGZFJ",
      "__Bsp@S?[c@Go@NKj@Bf@ZG^",
      "ohBwt@o@CSS?k@FWNc@VWN?FFRbAR^CZ",
    ],
    light: [
      "wrAsKFCBk@k@?GF?ZRJ",
      "ggAsORGb@g@Ro@FcANw@^w@NOJ?Cw@K[OOk@SSBKNSfDKRG?c@b@Sf@?f@Jf@RZBR",
      "w{AwOFCJw@CsA[RK^?z@FR",
      "gzAkWFC?W[gAB_AWr@KbARb@",
      "g~@cYv@S^g@NoDnAcBF[CWs@BcAn@[Z_@v@?Jc@bA?rAGN?^Vf@",
      "siA_^j@wA^[?GVS^k@ZwA?[SSo@BWRO^[fAOfAOfB",
      "wsAw`@f@OJKv@wBWJ_AjAg@JSN?VFF",
    ],
  },
  {
    key: "temporal_lobe",
    d: [
      "wjAwh@ZSb@gAj@o@ZF^ZbAf@b@B~@SBG~Ao@j@?bA^jAFv@OJSr@BbA_@jBJz@c@n@o@r@kANCZ[F?v@w@Vc@F?bB{Ab@WVs@^cD?o@_@cB{@cACOWSc@{AwAg@KKoCO{@WsEOWJcBV_@N[r@k@j@wAf@wDS_BF_@KoCGw@OwCK{CR{ARoBCk@f@[?_AZ{@fAo@~Aw@~@O^?ZFNZZJVj@b@b@Bf@SGN?n@b@nAv@~@n@^~@bAVBf@Wr@Bb@JNFb@j@JZCVvA_@vAK^Bj@RR^Fr@JRJvANR",
    ],
    shadow: [
      "kaAcq@bBc@vDo@bAk@j@kAn@k@r@SvC?SScAWsAFg@RcARo@j@[f@oAj@cCf@kBJoASw@W_AGo@Os@C{@[wCo@OGS[?WZc@NGzA?vBw@zBg@~A?j@Nn@^bANn@S^_@^o@z@[~CKbANj@WFKr@SbDFr@Oj@[rAOj@Ov@?nAJGg@{@cACOWSOo@GFc@?[J[v@k@f@_B^cAb@k@FgBGs@^w@RcH?wAVkAf@w@G_EFsBWk@WCSNs@VBZVjAf@b@Jz@?rCo@zCCjAO~BGbBSfC_@b@S^k@F_AJOF_@JOVKz@?zAZNN?NKFwAJoACGRJRVNZFb@CbBo@n@Kf@c@FSoAk@oCO{@WsEOWJcBV_@N[r@k@j@wAf@wDS_BF_@KoCG_@KwBOw@?_CNwBVoBCk@f@g@B_Ab@?F_@Z_AvBw@~@O^?ZFNr@z@NcAR_@fAcA~@c@J?BJk@~AObAW^BNGF?n@Jb@f@bAbAz@BKSk@Cg@NSZBrAfBFVV^?Nf@?Cw@Og@?g@FOJOf@Wz@Gv@RJNNv@nBbAbAnA~@c@ZGj@GvA?vAZb@R",
      "cj@ox@n@S^W^o@~@{@BKGGS?[No@v@w@b@s@Vs@F^Z",
      "c`A_y@NC?K[OwBOwBs@{@Bg@Rk@b@FNj@?rA_@n@CfAJfAf@",
      "wzAsz@SG[{@GWB_@N?NJn@r@?Z",
      "ovA{{@O?_@WC_@NSZO^?FF?VSr@",
    ],
    light: [
      "{iAsi@r@wARO?o@O_@[N_@~@GfA",
      "{aAwj@r@OrAs@ZC?WNg@{@?kAVs@ZW^",
      "kw@wk@^C^SCcB_@J[?c@Rg@F?Jn@b@JV",
      "_s@_m@ZOVCJs@Zs@CWWFORg@nA",
      "cn@km@~@c@b@g@KK[C_@?c@Nc@j@CZ",
      "{h@kr@n@_@v@w@Vc@F?zAoAOk@SWS?oA~A_AVgBR_@NSRCZz@?ZJ^b@BR",
      "o`A_u@f@KBGGCsAJFJ",
      "cx@cy@ZKn@g@rAc@rBCbAJb@Rf@?f@SVWVg@?KwA^w@?g@OcA?cAN{Af@cBRSR?^FJ",
      "gf@g_AZKb@CFGg@Cc@NCJ",
    ],
  },
  {
    key: "occipital_lobe",
    d: [
      "_sB{n@nAcAO{@BSn@s@VGz@o@jBcDRo@RO^BGO?[N_@v@_A~@wBj@o@~@[Z?FOs@S_BFkACo@[cC[oA[s@BoAv@OBcBnEk@zDVnJFBVr@j@VN?",
    ],
    shadow: [
      "ktB_p@FCf@{BfAgBrBcBbA_@N{@j@kAJk@Zw@vAsAf@SNJn@{@~@[Z?FOs@S_BFkACo@[cC[oA[s@BoAv@OBcBnEk@zDVnJFBVr@",
      "oqBc}@GCF[r@o@f@WJ?JJ?RGJ_AV",
    ],
    light: ["_qBsp@NKO{@FSCGSJO^BZ"],
  },
  {
    key: "cerebellum",
    d: [
      "s~AwhAb@[nBBzASzCSvCJv@NnCFf@JZw@FCFo@G_@Wk@BoBKs@KSB_A_@Sw@GBkA_@_AcA{@oA_@wAOsB?gANk@V_@f@Gj@sABoEf@cBv@c@b@g@~@Gf@BjDNRJb@fAbA^NVVfB?",
    ],
    shadow: [
      "c_B_iA?[[c@?WJSf@_@nB?r@OFGG[b@WbBSnBo@zAKb@OJ_@b@_@N[jA?RK~@OFOOGcAKBo@KGFc@[o@cA{@oA_@wAOsB?gANk@V_@f@Gj@sABoEf@cBv@c@b@g@~@Gf@BjDNRJb@fAbA^NVVfB?",
      "ohAcpAf@KJOCg@_@W_@?OFSf@Ff@",
    ],
    light: ["cfAgiAf@{@?Os@O_@c@WKgAO{ACgCn@NFv@KjD?f@^?Vg@f@vAF"],
  },
  {
    key: "brainstem",
    d: [
      "s}@{hAf@Kr@[j@k@Zs@^ObAOK_@[SOs@GCOc@SO_@w@_@SCw@w@gBs@gAgCwBc@_AS_AkH?b@nCBbAf@Vr@z@Nf@CjAv@F^RC~@FFN~@CnBVj@F^Gn@GB[v@vAG",
    ],
    shadow: [
      "cw@smAv@O?GKW[SKk@[o@SO_@w@_@S?WoBBs@b@s@G{A?[WCc@SS?gAJ?j@^N?Zo@RCj@FJKB_@FGV?n@VN??K[[?Gk@k@s@c@_@c@GF?ROR{@?c@b@GRSJcAcBc@wAG{@gB?b@nCBbAf@Vr@z@Nf@CjAV?z@R?fANj@ZCRFj@j@n@V~Bj@~Cf@RFFR",
      "_y@sqAW?s@OOGKS~@?j@^",
    ],
    light: [],
  },
];
/** The left hippocampus, as `brain_deep` holds it. */
export const HIPPOCAMPUS: readonly string[] = [
  "waBoo@Vo@V[VoA^o@~@_Aj@[jBo@fKoBfHw@v@S~H{@nB[^o@fA_AbCw@v@Ob@kACw@g@_@sAGwCj@oRzAkEr@gBb@kKrDCFsAf@oAbAG?ORG?gAjAg@fAKj@?fAFj@^z@",
];

/**
 * Where a place in `brain_deep` is in `brain_lobes`. Both are drawn from the
 * left side at sizes of their own, and `brain_inside` has what each has: the
 * brainstem with the first, the cerebrum's outline with the second. The
 * cerebellum, the same in both to a pixel, checks it.
 */
export const fromDeep = ([x, y]: Vec): Vec => {
  const [ix, iy] = [404 + (x - 394) * 0.4735, 476 + (y - 475) * 0.4735];
  return [41 + (ix - 31) * 0.9787, 41 + (iy - 31) * 0.9787];
};
const loopsOf = (all: readonly string[], to = (p: Vec): Vec => p): Vec[][] =>
  all.map((s) => decodeLoop(s).map(to));
const BRAIN = LOBES.map((l) => ({
  key: l.key,
  d: loopsOf(l.d),
  shadow: loopsOf(l.shadow),
  light: loopsOf(l.light),
}));
const HIPPO = loopsOf(HIPPOCAMPUS, fromDeep);
/** The figure's middle, in its own pixels: what a brain is placed by. */
const MIDDLE: Vec = [500, 406];

/** A brain on the page: its middle, and one of the figure's pixels. */
interface Placed {
  readonly at: Vec;
  readonly px: number;
}
export const WHOLE: Placed = { at: [-3.75, -0.42], px: 0.0072 };
const PAIR: readonly Placed[] = [
  { at: [-3.75, -0.62], px: 0.0058 },
  { at: [3.75, -0.62], px: 0.0058 },
];
const onPage =
  ({ at, px }: Placed) =>
  ([x, y]: Vec): Vec => [
    at[0] + (x - MIDDLE[0]) * px,
    at[1] - (y - MIDDLE[1]) * px,
  ];

/**
 * The places in the cortex this memory has a share of, in the figure's
 * pixels: what is seen at the back, what is heard in the temporal lobe,
 * where one is in the parietal lobe.
 */
export const PLACES = {
  seen: [898, 512],
  heard: [700, 480],
  where: [735, 205],
} as const satisfies Record<string, Vec>;
export type Place = keyof typeof PLACES;
const PLACE_KEYS = Object.keys(PLACES) as Place[];
/** What it is joined by in the hippocampus: along its length. */
const HUB: Vec = [488, within(HIPPO[0]!, 488)];

/** Some cells of a place, and which of them the memory has. */
interface Some {
  readonly at: Vec;
  readonly mine: boolean;
}
const SPREAD = 15;
/** Which of them, scattered among the rest. */
const MINE: ReadonlySet<number> = new Set([1, 4, 5, 10, 12, 14]);
const cellsAbout = (c: Vec, seed: number, wide: number, high: number): Some[] =>
  Array.from({ length: SPREAD }, (_, i): Some => {
    // Around from the middle, so none lies on another.
    const [ax, ay] = spoke(
      [0, 0],
      Math.sqrt((i + 0.5) / SPREAD),
      i * 2.4 + seed,
    );
    return {
      at: [c[0] + ax * wide, c[1] + ay * high],
      mine: MINE.has((i + seed) % SPREAD),
    };
  });
/** Half way up a loop, at a place along it. */
function within(loop: readonly Vec[], x: number): number {
  const at = loop.flatMap((a, i): number[] => {
    const b = loop[(i + 1) % loop.length]!;
    return a[0] <= x === b[0] <= x
      ? []
      : [lerp(a[1], b[1], (x - a[0]) / (b[0] - a[0]))];
  });
  return (Math.min(...at) + Math.max(...at)) / 2;
}
export const CELLS: Readonly<Record<Place | "hub", readonly Some[]>> = {
  seen: cellsAbout(PLACES.seen, 1, 44, 78),
  heard: cellsAbout(PLACES.heard, 2, 66, 44),
  where: cellsAbout(PLACES.where, 3, 78, 66),
  hub: Array.from({ length: 9 }, (_, i): Some => {
    const x = 404 + 21 * i;
    return { at: [x, within(HIPPO[0]!, x)], mine: i % 2 === 1 };
  }),
};

/** How strongly it is held together by the hippocampus, and by the cortex itself, 0 to 1. */
export const byHippocampus = (time: number): number =>
  eased(time, 0.45, 0.95) * (1 - 0.72 * eased(time, 3.1, 3.95));
export const byCortex = (time: number): number =>
  0.16 * eased(time, 1.1, 1.9) +
  0.24 * eased(time, 2.1, 2.95) +
  0.6 * eased(time, 3.1, 3.95);

/** A line bowed to one side, from place to place. */
const bowed = (a: Vec, b: Vec, bow: number): Vec[] => {
  const mid: Vec = [
    (a[0] + b[0]) / 2 + (b[1] - a[1]) * bow,
    (a[1] + b[1]) / 2 - (b[0] - a[0]) * bow,
  ];
  return Array.from({ length: 13 }, (_, i): Vec => {
    const t = i / 12;
    const at = (k: 0 | 1): number =>
      (1 - t) * (1 - t) * a[k] + 2 * t * (1 - t) * mid[k] + t * t * b[k];
    return [at(0), at(1)];
  });
};
/** From the hippocampus out to each place, and from place to place. */
const OUT: Readonly<Record<Place, Vec[]>> = {
  // Under what was heard, which lies between.
  seen: bowed(HUB, PLACES.seen, -0.14),
  heard: bowed(HUB, PLACES.heard, 0.08),
  where: bowed(HUB, PLACES.where, -0.2),
};
const ACROSS: readonly { from: Place; to: Place; line: Vec[] }[] = [
  { from: "heard", to: "seen", line: bowed(PLACES.heard, PLACES.seen, 0.3) },
  {
    from: "heard",
    to: "where",
    line: bowed(PLACES.heard, PLACES.where, -0.06),
  },
  { from: "where", to: "seen", line: bowed(PLACES.where, PLACES.seen, 0.14) },
];
/** How wide a link is drawn at its strongest, on the page. */
const LINK = 0.15;

/** What a brain is doing: how lit each place's cells are, and what runs along the links. */
interface Doing {
  readonly hippo: number;
  readonly cortex: number;
  readonly lit: Readonly<Record<Place | "hub", number>>;
  /** How far the memory has been laid down: whether its cells are marked. */
  readonly made: number;
  /** Signals on their way, each a line and how far along. */
  readonly runs: readonly {
    readonly line: readonly Vec[];
    readonly u: number;
  }[];
  /** That how much of the hippocampus's part is left is debated. */
  readonly debated: boolean;
}
const flash = (t: number, a: number, b: number, c: number, d: number): number =>
  eased(t, a, b) * (1 - eased(t, c, d));
const running = (
  line: readonly Vec[],
  t: number,
  a: number,
  b: number,
): Doing["runs"] => (t <= a || t >= b ? [] : [{ line, u: (t - a) / (b - a) }]);
/** Recalled from what was heard: along the cortex to the rest. */
function recalled(u: number, hippo: number, debated: boolean): Doing {
  const rest = eased(u, 0.55, 0.85);
  return {
    hippo,
    cortex: 1,
    made: 1,
    debated,
    lit: {
      heard: eased(u, 0.05, 0.25),
      seen: rest,
      where: rest,
      hub: hippo > 0.5 ? eased(u, 0.4, 0.6) : 0,
    },
    runs: [
      ...ACROSS.filter((l) => l.from === "heard").flatMap((l) =>
        running(l.line, u, 0.25, 0.7),
      ),
      ...(hippo > 0.5
        ? [
            ...running(OUT.heard.toReversed(), u, 0.2, 0.45),
            ...running(OUT.seen, u, 0.5, 0.8),
            ...running(OUT.where, u, 0.5, 0.8),
          ]
        : []),
    ],
  };
}
export function doingAt(time: number): Doing {
  if (time > 4) {
    return recalled(time - 4, byHippocampus(time), true);
  }
  // Taken in, all at once; then asleep, played through again, twice.
  const first = flash(time, 0.05, 0.25, 1.05, 1.4);
  const night = Math.max(
    flash(time, 2.12, 2.25, 2.4, 2.5),
    eased(time, 2.6, 2.75) * (1 - eased(time, 3.05, 3.4)),
  );
  const answer = Math.max(
    flash(time, 2.3, 2.42, 2.5, 2.6),
    eased(time, 2.8, 2.95) * (1 - eased(time, 3.05, 3.4)),
  );
  return {
    hippo: byHippocampus(time),
    cortex: byCortex(time),
    made: eased(time, 0.4, 0.95),
    debated: time > 3.5,
    lit: {
      seen: Math.max(first, answer),
      heard: Math.max(first, answer),
      where: Math.max(first, answer),
      hub: Math.max(flash(time, 0.55, 0.75, 1.05, 1.4), night),
    },
    runs: PLACE_KEYS.flatMap((k) => [
      ...running(OUT[k].toReversed(), time, 0.25, 0.7),
      ...running(OUT[k], time, 2.18, 2.42),
      ...running(OUT[k], time, 2.68, 2.92),
    ]),
  };
}

/** The brain itself, which nothing here changes, made once for each place it is put. */
const drawnBrain = new WeakMap<Placed, Element[]>();
function brain(p: Placed): Element[] {
  const made = drawnBrain.get(p);
  if (made !== undefined) {
    return made;
  }
  const to = onPage(p);
  const on = (l: Vec[][]): Vec[][] => l.map((x) => x.map(to));
  const line = 2.6 * p.px;
  const els = BRAIN.flatMap(({ key, d, shadow, light }) => {
    const base = mix(LOBE_HUE[key]!, PAPER, 0.42);
    return [
      soft(on(d), base, { key: `${key}Fill` }),
      ...(shadow.length === 0
        ? []
        : [
            soft(on(shadow), mix(base, "#5b4a55", 0.13), {
              key: `${key}Shade`,
            }),
          ]),
      ...(light.length === 0
        ? []
        : [soft(on(light), mix(base, "#ffffff", 0.4), { key: `${key}Light` })]),
      rings(on(d), HUE.brainEdge, line, { key: `${key}Line` }),
    ];
  });
  drawnBrain.set(p, els);
  return els;
}
function inBrain(p: Placed, doing: Doing): Element[] {
  const to = onPage(p);
  const k = p.px / WHOLE.px;
  const r = 8.6 * p.px;
  const on = (l: readonly Vec[]): Vec[] => l.map(to);
  const cells = (which: Place | "hub"): Element[] => {
    const all = CELLS[which];
    const size = which === "hub" ? 0.82 * r : r;
    const disc = (
      some: readonly Some[],
      q = size,
    ): [number, number, number][] =>
      some.map((c) => {
        const [x, y] = to(c.at);
        return [x, y, q];
      });
    const mine = all.filter((c) => c.mine);
    const lit = doing.lit[which];
    return [
      dots(disc(all.filter((c) => !c.mine)), HUE.resting, {
        key: `${which}Others`,
        opacity: 0.55,
      }),
      ...(lit <= 0.02
        ? []
        : [
            dots(disc(mine, size * 2), HUE.lit, {
              key: `${which}Glow`,
              opacity: 0.3 * lit,
            }),
          ]),
      dots(
        disc(mine),
        mix(mix(HUE.resting, HUE.part, doing.made), HUE.lit, lit),
        {
          key: `${which}Mine`,
        },
      ),
    ];
  };
  const link = (line: readonly Vec[], s: number, key: string, dash: boolean) =>
    s <= 0.02
      ? []
      : [
          strokes([on(line)], HUE.link, LINK * k * s, {
            key,
            opacity: 0.72,
            ...(dash ? { dash: [0.12 * k, 0.12 * k], cap: "butt" } : {}),
          }),
        ];
  const runs = doing.runs.map(({ line, u }) => {
    const [x, y] = on(stretch(line, 0, clamp(u))).at(-1)!;
    return [x, y, 0.085 * k] as const;
  });
  return [
    ...part("brain", brain(p)),
    ...part("hippocampus", [
      soft(HIPPO.map(on), HUE.hippocampus, { key: "body" }),
      rings(HIPPO.map(on), HUE.hippocampusEdge, 3 * p.px, { key: "line" }),
    ]),
    ...part(
      "cortexLinks",
      ACROSS.flatMap((l) =>
        link(l.line, doing.cortex, `${l.from}${l.to}`, false),
      ),
    ),
    ...part(
      "hippocampusLinks",
      PLACE_KEYS.flatMap((key) =>
        link(
          OUT[key],
          doing.hippo,
          `to${key}`,
          doing.debated && doing.hippo < 0.5,
        ),
      ),
    ),
    ...part("memoryCells", [...PLACE_KEYS.flatMap(cells), ...cells("hub")]),
    ...part(
      "signals",
      runs.length === 0
        ? []
        : [
            dots(
              runs.map(([x, y, q]) => [x, y, q * 1.9] as const),
              HUE.lit,
              {
                key: "glow",
                opacity: 0.35,
              },
            ),
            dots(runs, HUE.lit, { key: "spots" }),
          ],
    ),
  ];
}

const STAGES: readonly (readonly [string, string])[] = [
  ["Taken in", "in the moment"],
  ["Held by both", "the first days"],
  ["Replayed in sleep", "night after night"],
  ["Leaning more on the cortex", "over weeks to years"],
  ["Recalled", "from any part of it"],
];
const LIST = { x: 1.0, y: 2.05, step: 0.95 } as const;
const stageY = (i: number): number => LIST.y - i * LIST.step;
/** The stages down the side, the one it is at picked out. */
function stages(time: number): Element[] {
  const now = Math.min(STAGES.length, Math.ceil(time - 0.02));
  const down = clamp((time - 1) / (STAGES.length - 1));
  return part("stages", [
    strokes(
      [
        [
          [LIST.x, stageY(0)],
          [LIST.x, stageY(STAGES.length - 1)],
        ],
      ],
      HUE.muted,
      0.035,
      { key: "way", opacity: 0.55 },
    ),
    ...(down <= 0.01
      ? []
      : [
          strokes(
            [
              [
                [LIST.x, stageY(0)],
                [LIST.x, stageY(down * (STAGES.length - 1))],
              ],
            ],
            HUE.link,
            0.07,
            { key: "gone" },
          ),
        ]),
    dots(
      STAGES.map((_, i) => [LIST.x, stageY(i), 0.1] as const),
      HUE.muted,
      { key: "stops" },
    ),
    ...(now <= 0
      ? []
      : [dots([[LIST.x, stageY(now - 1), 0.17]], HUE.link, { key: "now" })]),
    ...STAGES.flatMap(([one, two], i) => {
      const on = i === now - 1;
      return [
        word(
          `stage${i}`,
          one,
          [LIST.x + 0.42, stageY(i) + 0.02],
          0.36,
          "left",
          on ? HUE.picked : undefined,
        ),
        word(
          `stage${i}Time`,
          two,
          [LIST.x + 0.42, stageY(i) - 0.31],
          0.27,
          "left",
        ),
      ];
    }),
  ]);
}
/** What each place in the cortex has of the event. */
const HAS: Readonly<Record<Place, { says: string; at: Vec }>> = {
  seen: { says: "what you saw", at: [858, 660] },
  heard: { says: "what you heard", at: [610, 580] },
  where: { says: "where you were", at: [900, 55] },
};
function overTime(b: MemoryBuild): Element[] {
  const to = onPage(WHOLE);
  const doing = doingAt(b.time);
  return [
    ...inBrain(WHOLE, doing),
    word("whereSaid", HAS.where.says, to(HAS.where.at), 0.28, "center"),
    word("seenSaid", HAS.seen.says, to(HAS.seen.at), 0.28, "left"),
    word(
      "heardSaid",
      HAS.heard.says,
      to(HAS.heard.at),
      0.28,
      "center",
      HUE.said,
    ),
    strokes([[to([225, 662]), to([371, 541])]], HUE.muted, 0.025, {
      key: "hubLine",
    }),
    word("hubSaid", "hippocampus,", to([195, 692]), 0.28, "center", undefined),
    word("hubToo", "deep inside", to([195, 737]), 0.28, "center", undefined),
    ...stages(b.time),
    word(
      "kind",
      "This is memory for events and facts. Skills, such",
      [LIST.x - 0.1, -2.82],
      0.27,
      "left",
    ),
    word(
      "kindToo",
      "as riding a bike, lean on other parts of the brain.",
      [LIST.x - 0.1, -3.16],
      0.27,
      "left",
    ),
  ];
}
/** The two views, each a brain recalling something years old. */
function debated(): Element[] {
  const [one, two] = PAIR;
  const does = (hippo: number): Doing => ({
    ...recalled(1, hippo, false),
    runs: [],
  });
  return [
    group({ key: "alone" }, inBrain(one!, does(0))),
    group({ key: "both" }, inBrain(two!, does(1))),
    word(
      "aloneSaid",
      "One view",
      [one!.at[0], 2.55],
      0.36,
      "center",
      HUE.picked,
    ),
    word(
      "aloneToo",
      "the cortex can come to do it alone",
      [one!.at[0], 2.13],
      0.3,
    ),
    word(
      "bothSaid",
      "Another view",
      [two!.at[0], 2.55],
      0.36,
      "center",
      HUE.picked,
    ),
    word(
      "bothToo",
      "the details always need the hippocampus",
      [two!.at[0], 2.13],
      0.3,
    ),
  ];
}

// ----- At a synapse --------------------------------------------------------------------------------------

/** The three synapses along one stretch of a cell, and which are used together. */
export const SYNAPSES: readonly {
  readonly x: number;
  readonly used: boolean;
}[] = [
  { x: -4.7, used: true },
  { x: 0, used: false },
  { x: 4.7, used: true },
];
/** The receptors on a spine as it is, and how many are added where it is used. */
export const RECEPTORS = 3;
export const ADDED = 3;
/** How high one open receptor makes the trace. */
export const EACH = 0.145;
const TOP = 0.62;
const CLEFT = 0.22;
const DENDRITE = [-0.86, -1.32] as const;
const GAP = 0.235;

/** How far a used spine has grown. */
const grownAt = (used: number): number => eased(used, 2.1, 2.6);
export interface Receptor {
  readonly at: Vec;
  /** Whether it is in the membrane, over the cleft, and works. */
  readonly there: boolean;
  /** How much of its size it has, as it comes up. */
  readonly size: number;
}
/** Every receptor drawn on a spine, those on their way in with them. */
export function receptorsAt(which: number, used: number): Receptor[] {
  const { x, used: mine } = SYNAPSES[which]!;
  const u = mine ? grownAt(used) : 0;
  const all = RECEPTORS + ADDED;
  const last = (i: number): number => x + (i - (all - 1) / 2) * GAP;
  const old = Array.from({ length: RECEPTORS }, (_, i): Receptor => ({
    at: [lerp(x + (i - (RECEPTORS - 1) / 2) * GAP, last(i + 1), u), TOP],
    there: true,
    size: 1,
  }));
  // The new ones come up from inside the spine once there is room for them.
  const added = [0, 4, 5].flatMap((i, k): Receptor[] => {
    const v = mine ? eased(used, 2.5 + 0.08 * k, 2.8 + 0.08 * k) : 0;
    return v <= 0
      ? []
      : [{ at: [last(i), lerp(TOP - 0.42, TOP, v)], there: v >= 1, size: v }];
  });
  return [...old, ...added];
}
export const receptorsOn = (which: number, used: number): number =>
  receptorsAt(which, used).filter((r) => r.there).length;

/** When a test signal is sent: before the two are used together, and after. */
const TESTS = [0, 3] as const;
/** The transmitter let go at each signal, always as much. */
export const LET_GO = 12;
/** How far open the receptors are, `u` of the way through a test. */
const openAt = (u: number): number => flash(u, 0.45, 0.58, 0.62, 0.92);
/** The trace's height at a synapse, `u` of the way through a test. */
export const traceAt = (which: number, test: 0 | 1, u: number): number =>
  EACH * receptorsOn(which, TESTS[test]) * openAt(u);

/** Half a spine's width at its widest. */
const widthOf = (g: number): number => lerp(0.47, 0.83, g);
/** One spine's outline, from the dendrite up and back: its half width and its height grow. */
export function spine(x: number, g: number): Vec[] {
  const wide = widthOf(g);
  const high = lerp(0.62, 0.92, g);
  const neck = lerp(0.12, 0.17, g);
  const half: Vec[] = [
    [neck + 0.32, DENDRITE[0]],
    [neck + 0.06, DENDRITE[0] + 0.1],
    [neck, DENDRITE[0] + 0.28],
    [neck + 0.03, TOP - high + 0.02],
    [wide * 0.8, TOP - high * 0.82],
    [wide, TOP - high * 0.42],
    [wide * 0.93, TOP - 0.07],
    [wide * 0.78, TOP],
    [wide * 0.3, TOP],
  ];
  return smoothly([
    ...half.map(([a, b]): Vec => [x - a, b]),
    ...half.toReversed().map(([a, b]): Vec => [x + a, b]),
  ]);
}
const ENDS = 7.3;
/** An axon's end over a spine, about its middle: down one side, along, and up. */
const BULB: readonly Vec[] = (() => {
  const y = TOP + CLEFT;
  const half: Vec[] = [
    [0.2, 2.72],
    [0.21, 2.45],
    [0.34, 2.24],
    [0.78, 2.02],
    [0.98, 1.62],
    [0.93, 1.18],
    [0.76, y + 0.05],
    [0.6, y],
    [0.2, y],
  ];
  return smoothly([
    ...half.map(([a, b]): Vec => [-a, b]),
    ...half.toReversed().map(([a, b]): Vec => [a, b]),
  ]);
})();
const VESICLES: readonly Vec[] = [
  [-0.42, 1.06],
  [0, 1.06],
  [0.42, 1.06],
  [-0.6, 1.5],
  [-0.2, 1.48],
  [0.24, 1.5],
  [0.62, 1.48],
  [0.02, 1.86],
];
const VESICLE = 0.15;

/** The middle of the trace's box under each synapse, for the test before and after. */
const TRACE = { y: -3.0, w: 1.25, gap: 0.42 } as const;
const traceX = (which: number, test: 0 | 1): number =>
  SYNAPSES[which]!.x +
  (test === 0 ? -1 : 1) * (TRACE.w + TRACE.gap) * 0.5 -
  TRACE.w / 2;
export function traceLine(which: number, test: 0 | 1, u: number): Vec[] {
  const n = Math.max(2, Math.ceil(40 * u) + 1);
  return Array.from({ length: n }, (_, i): Vec => {
    const v = (i / (n - 1)) * u;
    return [
      traceX(which, test) + v * TRACE.w,
      TRACE.y + traceAt(which, test, v),
    ];
  });
}

/** The calcium in a spine used with another: in as they are used, and gone as it grows. */
function calciumIn(x: number, used: number): [number, number, number][] {
  const out = 1 - eased(used, 2.2, 2.65);
  return out < 0.05
    ? []
    : Array.from({ length: 12 }, (_, k) => k).flatMap(
        (k): [number, number, number][] => {
          const v = eased(used, 1.25 + 0.05 * k, 1.42 + 0.05 * k);
          const [ax, ay] = spoke(
            [0, TOP - 0.31],
            0.23 * Math.sqrt((k + 0.4) / 12),
            k * 2.4,
          );
          return v <= 0
            ? []
            : [
                [
                  x + lerp(k % 2 === 0 ? -0.1 : 0.1, ax * 1.35, v),
                  lerp(TOP + 0.06, ay, v),
                  0.034 * out,
                ],
              ];
        },
      );
}

/**
 * Three rounds of being used together: when each starts and how long it
 * is. The last is at its height at 2, its transmitter over the receptors.
 */
const ROUNDS = [
  [1.08, 0.3],
  [1.4, 0.3],
  [1.76, 0.4],
] as const;
/** One round's transmitter, `u` of the way through: out of the three vesicles at the membrane, across, and cleared. */
function shedAt(x: number, u: number): [number, number, number][] {
  const gone = eased(u, 0.66, 0.9);
  return Array.from({ length: LET_GO }, (_, k) => k).flatMap(
    (k): [number, number, number][] => {
      const v = eased(u, 0.22 + 0.02 * (k % 4), 0.44 + 0.02 * (k % 4));
      const from = VESICLES[k % 3]!;
      const to = lerp(-0.37, 0.37, (k + 0.5) / LET_GO);
      return v <= 0 || gone >= 1
        ? []
        : [
            [
              x + lerp(from[0], to, v),
              lerp(from[1], TOP + CLEFT * (0.3 + 0.35 * (k % 2)), v),
              0.036 * (1 - gone),
            ],
          ];
    },
  );
}

/**
 * What is named at the first synapse, each by a line from the thing to
 * its word. At first the lasting parts; once two are used together, what
 * moves there, while the last round is at its height.
 */
function namesAt(used: number): readonly Named[] {
  const { x } = SYNAPSES[0]!;
  const side = x + 1.35;
  if (used <= 1) {
    const last = receptorsAt(0, used).at(-1)!.at;
    return [
      {
        key: "axon",
        says: "an axon's end",
        from: [x + 0.66, 2.12],
        to: [side, 2.2],
      },
      {
        key: "receptor",
        says: "receptors",
        from: add(last, [0.09, 0.08]),
        to: [side, 0.86],
      },
      { key: "spine", says: "a spine", from: [x + 0.45, 0.3], to: [side, 0.2] },
      {
        key: "cell",
        says: "the cell all three are on",
        from: [2.35, DENDRITE[0]],
        to: [2.35, -0.42],
        over: true,
      },
    ];
  }
  const [start, long] = ROUNDS[2];
  const u = (used - start) / long;
  if (u < 0.35 || u > 0.75) {
    return [];
  }
  const crossed = shedAt(x, u).at(-1)!;
  const ion = calciumIn(x, used).toSorted((a, b) => b[0] - a[0])[0]!;
  return [
    {
      key: "transmitter",
      says: "transmitter",
      from: [crossed[0], crossed[1]],
      to: [side, 0.86],
    },
    {
      key: "calcium",
      says: "calcium",
      from: [ion[0], ion[1]],
      to: [side, 0.2],
    },
  ];
}
interface Named {
  readonly key: string;
  readonly says: string;
  readonly from: Vec;
  readonly to: Vec;
  /** The word stands over the line's end, and not to its right. */
  readonly over?: true;
}

function atSynapses(b: MemoryBuild): Element[] {
  const { used } = b;
  const tests = TESTS.map((from) => clamp(used - from));
  /** Three rounds of being used together. */
  const rounds = ROUNDS.map(([a, long]) => clamp((used - a) / long));
  const round = rounds.find((r) => r > 0 && r < 1);
  const testing = tests.find((u) => u > 0 && u < 1);
  const g = grownAt(used);
  const grown = SYNAPSES.map((s) => (s.used ? g : 0));
  /** How far through a signal each is, if one is on. */
  const at = SYNAPSES.map((s) =>
    testing !== undefined ? testing : s.used ? round : undefined,
  );
  const top: Vec[] = [
    [-ENDS, DENDRITE[0]],
    ...SYNAPSES.flatMap((s, i) => spine(s.x, grown[i]!)),
    [ENDS, DENDRITE[0]],
  ];
  const foot: Vec[] = [
    [ENDS, DENDRITE[1]],
    [-ENDS, DENDRITE[1]],
  ];
  const all = SYNAPSES.map((_, i) => receptorsAt(i, used));
  const shed: [number, number, number][] = [];
  const glow: Vec[][] = [];
  SYNAPSES.forEach((s, i) => {
    const u = at[i];
    if (u !== undefined) {
      const down = eased(u, 0.02, 0.24);
      if (down > 0.02 && u < 0.5) {
        const n = (BULB.length - 1) / 2;
        const left = BULB.slice(0, n + 1);
        const right = BULB.slice(n).toReversed();
        for (const l of [left, right]) {
          glow.push(stretch(l, 0, down).map(([x, y]): Vec => [s.x + x, y]));
        }
      }
      shed.push(...shedAt(s.x, u));
    }
  });
  const names = namesAt(used);
  const calcium = SYNAPSES.flatMap((s) => (s.used ? calciumIn(s.x, used) : []));
  const fired = round === undefined ? 0 : flash(round, 0.45, 0.6, 0.75, 0.98);
  const open = SYNAPSES.map((_, i) =>
    at[i] === undefined ? 0 : openAt(at[i]),
  );
  const lobesOf = (r: Receptor, o: number): Vec[][] =>
    [-1, 1].map((q) =>
      ribbon(
        [
          [r.at[0] + q * lerp(0.046, 0.068, o), r.at[1] - 0.12 * r.size],
          [r.at[0] + q * lerp(0.04, 0.062, o), r.at[1]],
          [r.at[0] + q * lerp(0.046, 0.068, o), r.at[1] + 0.12 * r.size],
        ],
        () => 0.036 * r.size,
      ),
    );
  const bulbs = SYNAPSES.map((s) => BULB.map(([x, y]): Vec => [s.x + x, y]));
  const held = (i: number): readonly Vec[] => {
    const u = at[i];
    // The three let go are filled again as it ends.
    const back = u === undefined ? 1 : u < 0.22 ? 1 : eased(u, 0.9, 1);
    return back >= 0.5 ? VESICLES : VESICLES.slice(3);
  };
  const full = SYNAPSES.flatMap((s, i) =>
    held(i).map(([x, y]): Vec => [s.x + x, y]),
  );
  return [
    ...part("cleft", [
      facets(
        SYNAPSES.map((s, i) => {
          const w = widthOf(grown[i]!) * 0.8;
          return [
            [s.x - w, TOP],
            [s.x + w, TOP],
            [s.x + 0.66, TOP + CLEFT],
            [s.x - 0.66, TOP + CLEFT],
          ];
        }),
        HUE.cleft,
        { key: "between" },
      ),
    ]),
    ...part("nextCell", [
      facets([[...top, ...foot]], HUE.dendriteIn, { key: "body" }),
      ...(fired <= 0.02
        ? []
        : [
            strokes(
              [
                [
                  [-ENDS, (DENDRITE[0] + DENDRITE[1]) / 2],
                  [ENDS, (DENDRITE[0] + DENDRITE[1]) / 2],
                ],
              ],
              HUE.lit,
              0.3,
              { key: "fires", opacity: 0.6 * fired, cap: "butt" },
            ),
          ]),
      path(P.polyline(top), {
        key: "membrane",
        fill: null,
        stroke: HUE.dendrite,
        width: 0.09,
        join: "round",
      }),
      strokes([foot], HUE.dendrite, 0.09, { key: "under", cap: "butt" }),
    ]),
    ...part("axonEnds", [
      facets(bulbs, HUE.axonIn, { key: "body" }),
      path(
        bulbs.flatMap((l) => P.polyline(l)),
        {
          key: "membrane",
          fill: null,
          stroke: HUE.axon,
          width: 0.09,
          join: "round",
        },
      ),
      dots(
        full.map(([x, y]) => [x, y, VESICLE] as const),
        HUE.vesicle,
        { key: "vesicles" },
      ),
      dots(
        full.map(([x, y]) => [x, y, VESICLE - 0.035] as const),
        HUE.vesicleIn,
        { key: "vesiclesIn" },
      ),
    ]),
    ...part(
      "signals",
      glow.length === 0
        ? []
        : [strokes(glow, HUE.lit, 0.05, { key: "light", opacity: 0.95 })],
    ),
    ...part("receptors", [
      soft(
        all.flatMap((l, i) =>
          l.flatMap((r) => lobesOf(r, r.there ? open[i]! : 0)),
        ),
        HUE.receptor,
        { key: "lobes" },
      ),
    ]),
    ...part(
      "calcium",
      calcium.length === 0 ? [] : [dots(calcium, HUE.calcium, { key: "ions" })],
    ),
    ...part("transmitter", [
      dots(
        [
          ...full.flatMap(([x, y]) =>
            [0, 1, 2, 3].map((k): [number, number, number] => {
              const [px, py] = spoke([x, y], 0.062, (k / 4) * TAU + 0.6);
              return [px, py, 0.03];
            }),
          ),
          ...shed,
        ],
        HUE.transmitter,
        { key: "molecules" },
      ),
    ]),
    ...traces(tests),
    word(
      "tracesSaid",
      "the size of each signal in this cell",
      [0, -1.74],
      0.28,
    ),
    ...(used <= 1 ? [] : SYNAPSES).map((s, i) =>
      word(
        `use${i}`,
        s.used ? "used together" : "not used",
        [s.x + 0.5, 2.44],
        0.29,
        "left",
        s.used ? HUE.picked : undefined,
      ),
    ),
    ...names.flatMap((n) => [
      strokes([[n.from, n.to]], HUE.muted, 0.025, { key: `${n.key}Line` }),
      word(
        `${n.key}Said`,
        n.says,
        add(n.to, n.over ? [0, 0.1] : [0.1, -0.1]),
        0.29,
        n.over ? "center" : "left",
      ),
    ]),
  ];
}
function traces(tests: readonly number[]): Element[] {
  const boxes = SYNAPSES.flatMap((_, i) =>
    ([0, 1] as const).map((t) => ({ i, t, u: tests[t]! })),
  );
  const begun = boxes.filter((x) => x.u > 0);
  return [
    ...part("traces", [
      strokes(
        boxes.map(({ i, t }) => [
          [traceX(i, t), TRACE.y],
          [traceX(i, t) + TRACE.w, TRACE.y],
        ]),
        HUE.muted,
        0.025,
        { key: "lines", opacity: 0.7, cap: "butt" },
      ),
      ...(begun.length === 0
        ? []
        : [
            path(
              begun.flatMap(({ i, t, u }) => P.polyline(traceLine(i, t, u))),
              {
                key: "sizes",
                fill: null,
                stroke: HUE.lit,
                width: 0.06,
                join: "round",
                cap: "round",
              },
            ),
          ]),
    ]),
    ...boxes.flatMap(({ i, t, u }) => [
      word(
        `trace${i}${t}`,
        t === 0 ? "before" : "after",
        [traceX(i, t) + TRACE.w / 2, TRACE.y - 0.34],
        0.25,
      ),
      ...(u < 0.6
        ? []
        : [
            word(
              `count${i}${t}`,
              `${receptorsOn(i, TESTS[t])} receptors`,
              [
                traceX(i, t) + TRACE.w * 0.6,
                TRACE.y + EACH * receptorsOn(i, TESTS[t]) + 0.1,
              ],
              0.25,
              "center",
              HUE.picked,
            ),
          ]),
    ]),
  ];
}

// ----- The words ------------------------------------------------------------------------------------------------

function said(b: MemoryBuild): readonly [string, string] {
  if (b.shows === "debated") {
    return [
      "Years later: does recall still need the hippocampus?",
      "This is still debated. Both views agree that a new memory needs it.",
    ];
  }
  if (b.shows === "synapse") {
    return (
      [
        [
          "Three synapses on one cell, all alike",
          "Each is on a small spine, with receptors for the signal.",
        ],
        [
          "One signal comes to each",
          "Each receptor lets in the same amount, so the three signals are the same size.",
        ],
        [
          "Two are used together, again and again",
          "The cell fires with them, and calcium enters those two spines.",
        ],
        [
          "Those two change",
          "More receptors are put in, and the spine grows. The one not used stays as it was.",
        ],
        [
          "The same signal comes again",
          "The same amount is let go as before. More receptors make it a larger signal.",
        ],
      ] as const
    )[Math.min(USED_LAST, Math.floor(b.used + 0.7))]!;
  }
  return (
    [
      [
        "One event, and where it will be kept",
        "Not in one place: a memory is some of the cells in several places, and what joins them.",
      ],
      [
        "Something happens, and is taken in",
        "Several parts of the cortex each have a share of it. The hippocampus ties them together.",
      ],
      [
        "The hippocampus and the cortex hold it together",
        "Without the hippocampus, a new memory of an event isn't kept.",
      ],
      [
        "In sleep, it is played through again",
        "The hippocampus and the cortex are active together, which helps to keep it.",
      ],
      [
        "In time it leans more on the cortex",
        "How it moves, how long that takes, and how much the hippocampus still does are debated.",
      ],
      [
        "One part of it brings back the rest",
        "Recalling a memory can strengthen it, and can also change it.",
      ],
    ] as const
  )[Math.min(TIME_LAST, Math.floor(b.time + 0.7))]!;
}
const words = (b: MemoryBuild): Element[] => {
  const [one, two] = said(b);
  return [
    word("title", one, [-7.45, 3.85], 0.44, "left"),
    word("titleToo", two, [-7.45, 3.35], 0.34, "left"),
  ];
};

// ----- The drawing -----------------------------------------------------------------------------------------------

const picture = (b: MemoryBuild): Element[] =>
  b.shows === "synapse"
    ? atSynapses(b)
    : b.shows === "debated"
      ? debated()
      : overTime(b);
const SOLID = ["brain", "hippocampus", "nextCell", "axonEnds"];
export function drawMemory(b: MemoryBuild): Element[] {
  const all = picture(b);
  return [
    group(
      { key: "memory", trueColor: true, scaleWidth: true },
      lined([...all, ...words(b)], b.outline, SOLID, ["body"], (color) =>
        // Two brains side by side, each with a line of its own round it.
        all.flatMap((e) =>
          e.kind === "group" && (e.key === "alone" || e.key === "both")
            ? [
                group(
                  { key: e.key },
                  silhouetteOf(
                    e.children.filter((c) => SOLID.includes(c.key ?? "")),
                    color,
                  ),
                ),
              ]
            : [],
        ),
      ),
    ),
  ];
}
export const MEMORY_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.4, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function memoryAnchors(b: MemoryBuild): Record<string, Vec> {
  const here = drawnKeys(drawMemory({ ...b, outline: undefined }));
  const placed = b.shows === "debated" ? PAIR[1]! : WHOLE;
  const to = onPage(placed);
  const first = SYNAPSES[0]!.x;
  const [ion] = calciumIn(first, b.used);
  const run = b.shows === "brain" ? doingAt(b.time).runs[0] : undefined;
  const all: Record<string, Vec> =
    b.shows === "synapse"
      ? {
          axonEnds: [first - 0.86, 1.7],
          // In one that isn't let go.
          transmitter: spoke(add([first, 0], VESICLES[4]!), 0.062, 0.6),
          cleft: [first - 0.55, TOP + CLEFT / 2],
          receptors: receptorsAt(0, b.used)[0]!.at,
          nextCell: [first - 1.6, (DENDRITE[0] + DENDRITE[1]) / 2],
          ...(ion === undefined ? {} : { calcium: [ion[0], ion[1]] }),
          signals: add([first, 0], BULB[0]!),
          traces: [traceX(0, 0) + 0.1, TRACE.y],
        }
      : {
          brain: to([170, 300]),
          hippocampus: to([410, 515]),
          memoryCells: to(CELLS.seen.find((c) => c.mine)!.at),
          hippocampusLinks: to(OUT.where[6]!),
          cortexLinks: to(ACROSS[1]!.line[6]!),
          ...(run === undefined
            ? {}
            : { signals: to(stretch(run.line, 0, clamp(run.u)).at(-1)!) }),
          stages: [LIST.x, stageY(0)],
        };
  return Object.fromEntries(Object.entries(all).filter(([k]) => here.has(k)));
}

const IN_BRAIN = 'is drawn with "shows": "brain" or "debated"';
const DRAWN: Readonly<Record<string, string>> = {
  brain: IN_BRAIN,
  hippocampus: IN_BRAIN,
  memoryCells: IN_BRAIN,
  hippocampusLinks:
    'is drawn with "shows": "brain" once the event is taken in, as at "time" 2',
  cortexLinks: 'is drawn with "shows": "brain", as at "time" 4',
  stages: 'is drawn with "shows": "brain"',
  signals: 'is drawn while a signal is on its way, as at "time" 0.5',
  axonEnds: 'is drawn with "shows": "synapse"',
  transmitter: 'is drawn with "shows": "synapse"',
  cleft: 'is drawn with "shows": "synapse"',
  receptors: 'is drawn with "shows": "synapse"',
  nextCell: 'is drawn with "shows": "synapse"',
  traces: 'is drawn with "shows": "synapse"',
  calcium:
    'is drawn with "shows": "synapse" as two are used together, as at "used" 2',
};
const props = z.object({
  asset: z.string().optional(),
  /** "brain" one memory from taken in to recalled; "debated" the two views of recall years later; "synapse" what changes up close. */
  shows: z.enum(MEMORY_VIEWS).default("brain"),
  /** In the brain: 0 before, 1 taken in, 2 held by both, 3 replayed in sleep, 4 years later, 5 recalled. */
  time: z.number().default(2),
  /** At the synapses: 0 alike, 1 one signal each, 2 two used together, 3 those two changed, 4 the same signal again. */
  used: z.number().default(USED_LAST),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): MemoryBuild {
  for (const [prop, last, first, end] of [
    ["time", TIME_LAST, "before the event", "recalled"],
    ["used", USED_LAST, "three synapses alike", "the same signal after"],
  ] as const) {
    if (p[prop] < 0 || p[prop] > last) {
      throw new RenderError(
        `"${prop}" goes from 0, ${first}, to ${last}, ${end}, and not ${p[prop]}`,
        prop,
      );
    }
  }
  return {
    shows: p.shows,
    time: p.time,
    used: p.used,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const Memory = component({
  describe:
    "How the brain stores a memory of an event: taken in, held by the hippocampus and the cortex, replayed in sleep, leaning more on the cortex over years, and recalled. Also what is debated about it, and what changes at a synapse that is used together with another.",
  props,
  presets: "asset",
  render: (p: Props) => drawMemory(buildOf(p)),
  anchors: (p: Props) => memoryAnchors(buildOf(p)),
  bounds: () => MEMORY_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawMemory({ ...p, outline: undefined }));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
