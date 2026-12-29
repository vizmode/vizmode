/**
 * What glaucoma does to an eye (notebooks/assets.md, "What glaucoma does to
 * an eye"): where the eye's fluid is made and where it drains, how a slower
 * drain raises the pressure, the drain's angle open and shut, the head of
 * the optic nerve as it loses fibers, and what is seen and not noticed.
 *
 * The eye and its angle are the library's own (`eye_inside`, `eye_angle`),
 * their loops as those figures hold them. The pressure is worked out from
 * what is made and what leaves (`flowAt`), and the cup is as wide as the
 * fibers lost leave it (`cupAt`), so no picture says one thing and its
 * numbers another.
 */

import * as libm from "./libm.ts";
import { lined, part } from "./cell-draw.ts";
import { TAU, dots, facets, hoops, soft, spoke, strokes } from "./cell-geom.ts";
import { PALETTE } from "./color.ts";
import { component, z } from "./component.ts";
import { box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, mix, named, path } from "./draw.ts";
import { decodeLoop } from "./figure.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as P from "./path.ts";
import { along, eased, headAt } from "./photosynthesis.ts";
import { drawnKeys } from "./unseen.ts";

export const GLAUCOMA_VIEWS = [
  "place",
  "pressure",
  "angle",
  "nerve",
  "sight",
] as const;
export type GlaucomaView = (typeof GLAUCOMA_VIEWS)[number];
/** What each whole count of `follow` adds. */
export const FOLLOW: readonly string[] = [
  "the eye and its nerve",
  "fluid made",
  "through the pupil",
  "out by the drain",
];
export const FOLLOW_LAST = FOLLOW.length - 1;
/** What each whole count of `drain` shows. */
export const DRAIN: readonly string[] = [
  "as much leaves as is made",
  "the drain lets less through",
  "the pressure rising",
  "as much leaves again, at a higher pressure",
];
export const DRAIN_LAST = DRAIN.length - 1;
/** The most of the nerve's fibers that can be drawn lost. */
export const LOST_LAST = 0.8;
export const GAPS: readonly string[] = [
  "none",
  "off to the side",
  "more of them",
];
export const GAPS_LAST = GAPS.length - 1;

export interface GlaucomaBuild {
  readonly shows: GlaucomaView;
  readonly follow: number;
  readonly drain: number;
  readonly closes: number;
  readonly lost: number;
  readonly gaps: number;
  readonly outline?: string | undefined;
}

const HUE = {
  sclera: "#f1ece4",
  cornea: "#cfe6f2",
  humor: "#e3eff4",
  iris: "#5f86b5",
  lens: "#f3e7bd",
  choroid: "#7d3b34",
  retina: "#e8907a",
  nerve: PALETTE.yellow!,
  muscle: "#d8685f",
  ligament: "#efe3d0",
  ciliary: "#a9622c",
  limbus: "#b9bfbd",
  conjunctiva: "#e3b9bb",
  drain: "#1f8f88",
  fluid: "#2f7fb5",
  pressure: "#b0447a",
  cup: "#fbf3dc",
  rim: "#eeb27a",
  fiber: "#8a5a14",
  gone: "#8d98a3",
  gap: "#7350b8",
  panel: "#ffffff",
} as const;

// ----- The eye and its angle, as the library has them ------------------------------------

interface Drawn {
  readonly key: string;
  readonly d: readonly string[];
  readonly shadow: readonly string[];
  readonly light: readonly string[];
}
/** BodyParts3D's `eye_inside`: its loops, in its own pixels. */
export const EYE: readonly Drawn[] = [
  {
    key: "sclera",
    d: [
      "{w@{Y~Eg@zCw@~CsAjCcBnBkB?GZW?GnA_Bn@kAJc@{B?wA~BcCfCcDrB_DjAkCj@oCVcDBwDWwDw@oCgA_CwA_CwB?Gk@k@gAcBgAcC_AoD_@sDCgDVoDz@_ErA_DjBoC~B{BbC{ArDwA~Co@vDWrCBvD^~Cv@~An@~BrAzCnC?FRNz@nAzBC?K{A_CcCgCG?wAkAoBgAkDoAgDo@gDWsD?oCRoBZoBf@cC~@gB~@oAz@sCnC?FSN{@nAw@vA_A~Bg@jB_@zBSfC?rEJ~A^jCf@rBv@vBFBb@fAnAnBfDjDF?NRr@^VVNBjAr@zBz@~Bj@~Df@",
    ],
    shadow: [],
    light: [],
  },
  {
    key: "cornea",
    d: [
      "g[sm@r@Gb@g@nA_Cj@_B^{AVoBFkAC_CO_Bg@_Ck@_BcAoB{AoB{B?Zj@?Rf@Nz@r@jArBbA~C^bD?nBGbAk@~Cs@nBg@~@kAbAKFKCCZSV?J",
    ],
    shadow: [],
    light: [],
  },
  {
    key: "anterior_chamber",
    d: ["s\\oo@fAs@RWf@_Ar@oBj@_DFcA?oB_@cDcA_DkAsBgA{@[CCn@j@rFRnECfG_@rG?j@"],
    shadow: [],
    light: [],
  },
  {
    key: "iris",
    d: [
      "_`@so@RGV[j@WNw@V{GC{FOsCg@sFOOk@O_@[kA?GJBZZr@ZvCf@bBZfD?rCK~ASnAKRWfEOV?RFB",
    ],
    shadow: ["oa@kq@VWRg@NgANsE?wDSoESwBSw@o@w@^fDf@bBZfD?rCGbAOnASn@"],
    light: [],
  },
  {
    key: "lens",
    d: [
      "_d@_s@VGRWJCz@{BRoAJ_B?sC[gDk@sBGCOc@g@g@WKc@?s@Z_@^s@rAg@nBO~ACzAF~ANfAr@~Bf@v@j@f@n@V",
    ],
    shadow: [],
    light: [],
  },
  {
    key: "zonule",
    d: [
      "sb@{i@JSBoBJ_@Gk@NWV_Eo@~AKBSVc@FR~@SzAN^OrAFR",
      "sa@wjABKK[OgB_@gAFOCcAOgBkAC?f@Rz@B~@Jn@K~A^?f@V^f@",
    ],
    shadow: ["gd@cj@VcCGsASvAN^G~@GJ"],
    light: [],
  },
  {
    key: "vitreous",
    d: [
      "gy@sb@rBKzB[zFoBV?NNRC^g@b@oARwB?gBFg@g@O[[G?{@kAk@cB[cC?{CV{Bn@sBb@s@^_@RG?_AOgACgA_@sCk@g@w@Nw@[kFoAwBScC?gDV_AN_Cn@wAn@gBfA{BvB_BfCcAfCs@fEGfA?vB^~DbAnDjAzBNJj@~@bAbAF?n@n@bBbAvBz@nBb@vBV",
    ],
    shadow: [],
    light: [],
  },
  {
    key: "choroid",
    d: [
      "sy@g]vCOvCg@vC_AzC_BfCwB?Gv@w@z@oAr@oA?gBOVc@NWZOF{@?Kr@GzBCFs@?G[FKF_AO_@R{AS_AS?Gf@?fBOfBOr@GBOf@_@f@W?GVSNkCnAgDz@{CZgCBsDWoDw@wCoAcAo@g@g@G?oBsBcBoCcAoCo@kDOwCFcD^wCv@sCFCVw@v@wAv@_A?G^[?GrAoAF?z@s@vAw@~Ao@~Ac@rDg@nECbCRfCf@bDnAVRFVV?b@b@^rCBfANfA?z@b@OBs@FKOoCS{@?g@jABJv@BnBnA?^Zb@JRN?g@FGKc@gBwB?G{CoC_CsA{B{@cCk@wD_@sCCwDV_Dn@kA^wDjBgA~@G?c@f@G?GNo@j@kBnCc@fAGBw@zB[vA_@vCGjEZfEb@vBb@vAn@zAz@zAv@~@?FVR?FfAfAF?n@n@vA~@~@^BFrCbArBb@zBV",
    ],
    shadow: [
      "wg@cg@r@k@BRNGj@w@G[FKF_AO_@R{AS_AWBCjCSvBKb@GB_@~@KF",
      "_]go@?wAOVc@NWZOBnAB",
      "ge@ooAFK?_@Ko@Kv@",
      "{g@gwABKJBBGZCOOOBc@_@w@_@FVNC^VNV",
    ],
    light: [],
  },
  {
    key: "retina",
    d: [
      "kz@k`@fCK~Ds@rBs@jAs@NCZ[CSk@?{DvA{A^cEZ{CCgBOcE_AsAk@{BwAcB_B?GgAsACOw@sAs@wB[{AWcD?wBNsBj@{Cf@wAvAkCvA{A?GfA_AfBgAvAo@~Bo@vB[nBKbC?bBNnB^r@VzAZv@Zf@K?KSWgAc@CGkDcAcEc@kD?kBNkBZ_Bb@_Bn@{CjBsBrBwAvBsAbDs@vDKrACbCRjDRnAj@vBn@~An@jAfArA?FzAzAF?rAfArAr@bCz@nDn@vAJ",
    ],
    shadow: [],
    light: [],
  },
  {
    key: "optic_nerve",
    d: ["o{Bsc@~Cg@rI_CzCo@vIkABGS[w@wBg@sB_@kCKsBkCb@oA^O?oIrBs@JkFzA?rO"],
    shadow: [
      "_{Bkh@n@KfAc@nBc@~Ao@~A_@ZOb@?r@r@n@Vz@JRJ?F~G{@ZGBGo@sASw@OJsCJ_Cf@_CNG[Ng@bAkA?SGCo@?oCn@gDnAK?w@^K?gCfAS?CnC",
      "g{B{o@bH_Br@WfFgAJOJk@Zg@j@g@r@_@Zg@w@JoA^O?oIrBs@JkFzA?jC",
      "_gB_t@VGV[VKrCSBOGc@k@F_Bb@sAJ_@JGJ?VFF",
    ],
    light: [],
  },
  {
    key: "eye_muscles",
    d: [
      "keAgUzDObFg@nAWf@SfCc@bBg@vBcAjBsAbB_Az@{@F?n@_ABOkBfBoAz@cB~@wBz@{Cv@{Ef@sE?gAGcDc@sBk@cUwB_DOoNK_GF?fFvEB~TvA~H^rIR",
      "_|Bk{@bIcHF?RWF?RWF?RWF?RWZO~AsA~CwBRGFKRGFK^OFKnGoDZk@fAkA?GvCgCnC{AbC_AzCs@jC[fAG~EBzBRfDn@jDnAzA~@F??GgAgA_CcAgBk@cDs@cFc@{HGwCRgAJsEv@_EfA{HrCcH~DcCjBG?KNG?SVG?{HnI?FSN",
    ],
    shadow: [
      "ofBc]RGCSNW~@[zAKbCF^FBGcHc@oNK_GF?rAjHFj@FzC?vAR",
      "{{BkgAb@OzA_B?GjEgEF?RWF?RWF?V[F?bA{@zEsC~As@b@[bA[B[VWjBgAzB{@jDcA[BwCv@sFnBK?wB~@{CjBgAf@WVcBbAgA~@G?oBjB?F{@v@?F{@v@?FcCjC",
    ],
    light: [
      "w{Bc}@VGrEgEVKzAoArBsABKF?j@o@F?b@g@z@k@z@{@jB_AvF{Dr@WZJR_@b@_@Bc@JOVFnBcBbCsAcAJoHvA_DRKZoEvBkBfAGJ_CnAgBzAG?{AzAG?sEzEWN[B?~G",
    ],
  },
];

/** The Human Reference Atlas's `eye_angle`: its loops, in its own pixels. */
export const ANGLE: readonly Drawn[] = [
  {
    key: "cornea",
    d: [
      "gw@{b@b@WzC{CF?rMoM?Gr@o@?G^[?Gb@_@?GnAwArAoBFSJGbDgGvCsHfD{KbBkHJw@kY?s@vB_DrH{CnFOJgAbBcCjC?F{IbJ?FoDjDWvCWj@~FnM~BnDNJNZ",
    ],
    shadow: [
      "gdAsy@nBgC?Gz@_A?Gr@s@?GvF_GF?z@{@F?n@o@F?NS~@k@r@o@nBsARGVWRGFKRGVWRGVWRGVWRGVWRGnCkBJOVK~AsAF?vEgE?GfBoBb@{@gR?oCnH[f@{@vB_@f@cArBkBbC?FOJ?FcCjC?F{IbJ?FoDjD?Z",
    ],
    light: [],
  },
  {
    key: "aqueous_humor",
    d: [
      "kkAkx@vAk@v@s@F?b@g@F?rL{L?GrCsC?GbCkC?GNK?GjBcCbAsB^g@z@wBZg@nCoHc\\?GrAWjBcAjEFz@CRJFCr@KFGC?KK?R[?KO?KJ[~@NfA?ZKVBZGCGf@o@jBcDvMcAjC?JWVSr@KrAN?NR",
      "_oAs_AOS_@B",
      "wnAwrA?S_@J",
    ],
    shadow: [
      "cmA_y@Bs@^{AKFSr@Kr@?^",
      "wgAogAnBwGBWvEoO~@kEVoCcB?GrAWjBcAjEFz@CRJFCr@KFGC?KK?R[?KO?KJ[~@NfA?ZKVBZGCGf@o@jB",
    ],
    light: [],
  },
  {
    key: "iris",
    d: [
      "spAow@RCZSz@sBr@cA?KrAsDrCoLn@kBJ_AJWOcBZ_AJKN??JSZJ??JFBJGBs@KGBSG{@bAkEVkBFsAsBBcB~HcBrE_AnAo@jAsBnBBNS?WVOfG?bCSzC?~@Kv@?z@Sj@?^FRJJ",
      "{nAo_As@S^C",
    ],
    shadow: [
      "oqAk{@jAcCk@S^CNNNWzAoD~AkFnBgIVs@vBsJn@oDF_AoABcB~HcBrE_AnAo@jAsBnBBNS?WVOfG?bCSzC?~@Kv@",
      "{iA{bAROFSrCoLn@kBJg@?c@S?GFSz@SVK?gArFo@bCFb@KJKCc@zACf@R?",
    ],
    light: [],
  },
  {
    key: "lens",
    d: [
      "otAsoArCkARS?GOCNCBGNBnBoBn@kA~@oAbBsEfBcIcr@?nAfCVZBNrDjG~A~BvCzCRFbCbB~@RfBn@",
    ],
    shadow: [],
    light: [],
  },
  {
    key: "zonule",
    d: [
      "gjB_Sv@w@Bc@FCBNn@s@FSN_CWGG_@bA_EvEkm@CO[GgBoAGfDGf@[j@o@Z_AjI?fCZWJgABRoArL?NFB^[BBw@bI?NVOBJg@jF?NNC?J",
      "ouAc`ABo@JOB[BkBFCJgH_@?Cz@C{@[?G~@KjC?fGBJNCFcA?zA",
      "oxAg`AFCB_BJC?oCN?GCFwF[?G^?c@[??r@OvB?rFKBJ?Bf@NCFkA?vB",
    ],
    shadow: [
      "_hBsUVSCkAFcARg@G_@b@{AKg@?_@NcAnAgQJ_@CcBN_CN{@CwAf@wFGk@BcBBWj@BBSb@_@s@[oA_AGfDOv@GBCNWN?j@k@vG?fBKj@KFs@rHBfAVSBBw@bI?NVOBJg@zFRGNsARk@FFBb@SnEW~BOj@BVJ?",
      "cvAccAFO?o@GJKKK??~@NOF?",
      "wyAofANONC?oB_@?",
      "gxAgnABKJ??g@K?G^?c@[??n@VC",
    ],
    light: [],
  },
  {
    key: "ciliary_body",
    d: [
      "glB_I^GbBgAbC_A^CZW~@WnBgBv@gBRWbAcDrA_DFCb@oAFCj@_BFCbC_Hf@sB?SOWOw@?{@FWFC?c@RkAo@fAOj@WZk@JSGS_@Bo@N[?{@Jw@?_AR{C?cCNgGcCbAKjHGBCjBCZKN?n@S??{AGbAOBCK?gGRkE_@CGrFFFO??nCKBC~AOBC{BGjAOBCg@K?JC?sFNwB?s@sCw@wEvm@cA~DF^VFO~BGRo@r@COGBCb@w@z@z@sK?KOB?Of@kFCKWN?Or@kH?W_@VGC?OfAgKCWC^[VOjEWvCs@bGWfD[Z?nB[vD?fF[nB?v@[zA?r@VN",
      "_gBoaA~@cIg@f@Kj@",
    ],
    shadow: [
      "gmBgNj@wAr@w@CG~@oK?KOB?Of@kFCKWN?Or@kH?W_@VGC?OfA_LG^[VOjEWvCs@bGWfD[Z?nB[vD?fF[nB",
      "kfBkWfAwAvAgCfAgCrAkECOOFo@z@o@jCo@vAg@fBSR[F_@CGSVk@b@oBJOB_BnA_Df@wCz@oBNsAZkAVSBKRGJ?RZ?G^SVc@VOR?FFVc@f@[n@Cj@b@?{@Jw@?_AR{C?cCNgGcCbAKjHGBCjBCZKN?n@S?CGc@J?F_@?COOC?_@GKOBCGCFWG?_@ZS?kCKB?FSFG^Kz@JFO?S~@_@j@kBnESRGC[rEb@[j@_ANC?ZSfA[r@[j@k@^w@rK_AjDF^VF",
      "c`Bg`AVKR[Jc@fAgC?KNSFo@W?FGRF?SJO?[FK?GOBGGV?FOZKF_Bk@KOfAk@vA{@jAOFKCc@vF?Z",
      "_gBoaA~@cIg@f@Kj@",
      "_wAgcABkA[??fA",
      "{vAkiANsCCGW?CG?bD",
      "k~AgmA^WZo@CONCBK?So@SK?CJOjB",
    ],
    light: ["syA{p@Fo@g@CGr@"],
  },
  {
    key: "trabecular_meshwork",
    d: ["{jA{q@r@Ob@s@V_B?OG??WKSSF_@^KCFk@o@Vc@?OSO?GFGV?z@Nv@Zn@ZV"],
    shadow: ["cjAow@FCCSF[o@V[?f@Z"],
    light: [],
  },
  {
    key: "schlemms_canal",
    d: ["ogAow@Jc@FsAWRCf@Cc@WVc@NG^?NJB^_@RG"],
    shadow: ["kgA_x@Jk@B{@WRCf@Cc@WVc@NCJBFVOVB"],
    light: [],
  },
  {
    key: "limbus",
    d: ["kx@ob@VK?G_BsBgAgB_GoMVk@V{BCW{@~@OvA?f@vFfM~@~ANJ"],
    shadow: ["{eAsx@r@[Z_D_A~@"],
    light: [],
  },
  {
    key: "sclera",
    d: [
      "knA?zDsGFWbCsEvBwErDcHz@_C?OgB{B_A_BwFgMBcAN_AG?c@f@G?C~@WfCOj@_@j@WJ_@B_@O[c@g@bCw@bC[n@?JoDrI_@n@_BzESVw@fBoBfBg@JWJKN[JS?g@VO~A_CnI?F",
    ],
    shadow: [
      "_iB?zA{A?GNK?GNKJWNK?GNKJWNK?GjBcCfD{FfGwMjDoF~A_BZOr@s@~Ac@vAr@vBrBcAoBK_@GCoDkIBcAN_AG?c@f@G?C~@WfCOj@_@j@WJ_@B_@O[c@g@bCw@bC[n@?JoDrI_@n@_BzESVw@fBoBfBg@JWJKN[JS?g@VO~A_CnI?F",
    ],
    light: [],
  },
  {
    key: "conjunctiva",
    d: [
      "cbA?n@k@F?nB{BnAsBJGFSJGN_@JGjBcDbCkF?Kb@_AfC{HFCfAgCb@k@f@cAnBgC?GRO?GVS?G~AgBn@_AZW?GVS?GVS?GVS?GfDcEJW^_@rAoBFSb@g@nBgDZw@r@kAz@wBFCnCsH~B_J?kBgF?Kv@cBjH_AfD{B~GsDzIsBrDKFkAnB_BjB?FcAbA?Fs@n@?FsMnMG?oArAG?[b@G?_Az@OCWN?GOKk@jBcE~HGV_@j@cCjFoAzB_@~@_DfFbBBnA_BN~A",
    ],
    shadow: [
      "ccA?j@_@fCsCfA_BN_@JGVk@JG~AsCnCgGjBkGjAwC?KbBgDJGr@sA~@kAVg@NKJWRObA{A~BsCnC_ENKVg@NK~EcIv@gB^k@Ro@FCbCkGnB{GzA_HcD?Kv@cBjH_AfD{B~GsDzIsBrDKFkAnB_BjB?FcAbA?Fs@n@?FsMnMG?oArAG?[b@G?_Az@OCWN?GOKk@jBcE~HGV_@j@cCjFoAzB_@~@_DfFn@??Gv@{@?GNK?GNK?GNK?GNKfA_BrGwKz@oBFCzA{Db@C?Zk@rA?J{B~EsEzHKF_BjCk@n@NfB",
    ],
    light: [],
  },
  {
    key: "vitreous",
    d: [
      "_|BgB^_@n@oAJGBSf@cAbDkNzBwGbC{BfBgRJgC?wEJ_ENs@b@_@?Gv@c@Rc@Fg@BgDk@[wC{C_B_CGSWWGSKGkFwJsF?",
    ],
    shadow: [],
    light: [],
  },
  {
    key: "retina",
    d: [
      "woB?V[VwA[cBZc@Rs@?[OG?s@Z{ABw@GwCJwLw@n@CR_AzB{AjFgAjFw@zCSZWz@KFo@nA_@^?fB",
      "kiBoIVCBGs@?BF",
    ],
    shadow: ["coBwEZc@Rs@?[OG?s@Z{ABw@GwCJwLw@n@CR_AzBgArDoB~Ik@fBBFNKfBKvAb@"],
    light: [],
  },
  {
    key: "choroid",
    d: [
      "{iB?JOFc@fBkGVwBK?kBv@gAv@k@F_@KGr@g@~@ZbBWvASZ",
      "giBoIWCCGr@?CF",
      "cmBoPV{A?gFZwD?kBo@f@KzL",
    ],
    shadow: ["cfB_INg@JoA{@VRj@", "cmBoPV{A?gFZwD?kBo@f@KzL"],
    light: [],
  },
];

/** What each of the figures' parts is here, and its color. */
const NAMES: Readonly<Record<string, readonly [string, string]>> = {
  sclera: ["sclera", HUE.sclera],
  cornea: ["cornea", HUE.cornea],
  anterior_chamber: ["fluidSpace", HUE.humor],
  aqueous_humor: ["fluidSpace", HUE.humor],
  iris: ["iris", HUE.iris],
  lens: ["lens", HUE.lens],
  zonule: ["zonule", HUE.ligament],
  ciliary_body: ["ciliaryBody", HUE.ciliary],
  vitreous: ["vitreous", HUE.humor],
  choroid: ["choroid", HUE.choroid],
  retina: ["retina", HUE.retina],
  optic_nerve: ["opticNerve", HUE.nerve],
  eye_muscles: ["eyeMuscles", HUE.muscle],
  trabecular_meshwork: ["drainMesh", HUE.drain],
  schlemms_canal: ["drainCanal", HUE.drain],
  limbus: ["limbus", HUE.limbus],
  conjunctiva: ["conjunctiva", HUE.conjunctiva],
};

export interface Loops {
  readonly key: string;
  readonly fill: string;
  readonly d: Vec[][];
  readonly shadow: Vec[][];
  readonly light: Vec[][];
}
const loopsOf = (all: readonly Drawn[]): Loops[] =>
  all.map((p) => ({
    key: NAMES[p.key]![0],
    fill: NAMES[p.key]![1],
    d: p.d.map(decodeLoop),
    shadow: p.shadow.map(decodeLoop),
    light: p.light.map(decodeLoop),
  }));

/** The part of a loop above `y`, or below it, in a figure's pixels (y down). */
function cut(loop: readonly Vec[], y: number, above: boolean): Vec[] {
  const holds = (p: Vec): boolean => (above ? p[1] <= y : p[1] >= y);
  return loop.flatMap((p, i): Vec[] => {
    const q = loop[(i + 1) % loop.length]!;
    const edge: Vec[] =
      holds(p) === holds(q)
        ? []
        : [[lerp(p[0], q[0], (y - p[1]) / (q[1] - p[1])), y]];
    return holds(p) ? [p, ...edge] : edge;
  });
}
/** Where the pupil is opened in the figure's iris, which has none. */
export const PUPIL = { y0: 478, y1: 578 } as const;
const opened = (all: Vec[][]): Vec[][] =>
  all
    .flatMap((l) => [cut(l, PUPIL.y0, true), cut(l, PUPIL.y1, false)])
    .filter((l) => l.length > 2);

export const EYE_LOOPS = loopsOf(EYE).map((p) =>
  p.key === "iris" ? { ...p, d: opened(p.d), shadow: opened(p.shadow) } : p,
);
const ANGLE_LOOPS = loopsOf(ANGLE);

export interface Place {
  readonly x: number;
  readonly y: number;
  readonly k: number;
}
/** Where a place in a figure is here. */
export const onPlace =
  (p: Place, w: number, h: number) =>
  ([x, y]: Vec): Vec => [p.x + (x - w / 2) * p.k, p.y - (y - h / 2) * p.k];

const straight = (loops: readonly (readonly Vec[])[]): P.Path =>
  loops.flatMap((l) => P.polyline(l, true));

export function figure(
  all: readonly Loops[],
  to: (p: Vec) => Vec,
  only?: readonly string[],
): Element[] {
  return all
    .filter((o) => only === undefined || only.includes(o.key))
    .flatMap((o) =>
      part(o.key, [
        path(straight(o.d.map((l) => l.map(to))), {
          key: "body",
          fill: o.fill,
          stroke: null,
        }),
        ...(o.shadow.length === 0
          ? []
          : [
              path(straight(o.shadow.map((l) => l.map(to))), {
                fill: mix(o.fill, "#3a2030", 0.24),
                stroke: null,
              }),
            ]),
        ...(o.light.length === 0
          ? []
          : [
              path(straight(o.light.map((l) => l.map(to))), {
                fill: mix(o.fill, "#ffffff", 0.3),
                stroke: null,
              }),
            ]),
        lines(
          o.d.map((l) => [...l, l[0]!].map(to)),
          0.018,
          { stroke: mix(o.fill, "#2a2226", 0.55), opacity: 0.8 },
        ),
      ]),
    );
}

// ----- The eye, and the way its fluid goes --------------------------------------------------

export const EYE_SIZE = [1000, 1038] as const;
export const ANGLE_SIZE = [1000, 875] as const;
const EYE_AT: Place = { x: -0.55, y: -0.32, k: 0.0088 };
const eye = onPlace(EYE_AT, ...EYE_SIZE);
/** From where fluid is made, behind the iris, through the pupil, to the angle; above, and below. */
export const ROUTES: readonly (readonly Vec[])[] = [
  [
    [288, 392],
    [279, 432],
    [262, 462],
    [249, 492],
    [238, 512],
    [222, 505],
    [211, 470],
    [217, 432],
    [230, 404],
    [240, 391],
  ],
  [
    [296, 662],
    [284, 636],
    [266, 602],
    [251, 570],
    [238, 546],
    [222, 556],
    [211, 588],
    [219, 622],
    [232, 646],
    [244, 660],
  ],
];
/** How far along its route each step has come. */
const REACH = [0, 0.18, 0.62, 1] as const;
const reach = (follow: number): number => {
  const i = Math.min(FOLLOW_LAST - 1, Math.floor(follow));
  return lerp(REACH[i]!, REACH[i + 1]!, eased(follow - i, 0.1, 0.9));
};

const arrow = (
  line: readonly Vec[],
  color: string,
  width: number,
  size: number,
  key?: string,
): Element[] => {
  const a = line.at(-2)!;
  const b = line.at(-1)!;
  return [
    lines([line], width, { stroke: color }),
    facets(
      [headAt(b, libm.atan2(b[1] - a[1], b[0] - a[0]), size)],
      color,
      key === undefined ? {} : { key },
    ),
  ];
};

/** The fluid seen in the pupil, between the iris's two cut sides. */
export const behindPupil = (to: (p: Vec) => Vec): Element =>
  facets([box(231, PUPIL.y0 - 14, 285, PUPIL.y1 + 14).map(to)], HUE.humor);

function place(b: GlaucomaBuild): Element[] {
  const far = reach(b.follow);
  const ways = ROUTES.map((r) => r.map(eye));
  const DROPS = 9;
  const drops = ways.flatMap((w) =>
    Array.from({ length: DROPS }, (_, i) => (i + 0.5) / DROPS)
      .filter((u) => u <= far)
      .map((u): [number, number, number] => {
        const [x, y] = along(w, u);
        return [x, y, 0.062];
      }),
  );
  const made = eye([288, 392]);
  const pupil = eye([222, 528]);
  const angle = eye([244, 660]);
  const head = eye([752, 420]);
  const said = (
    key: string,
    s: string,
    too: string,
    y: number,
    at: Vec,
    color: string,
    seen: number,
  ): Element[] =>
    seen <= 0.02
      ? []
      : [
          word(key, s, [-7.45, y], 0.32, "left", color),
          word(`${key}Too`, too, [-7.45, y - 0.36], 0.24, "left"),
          lines([[[-4.05, y + 0.08], at]], 0.022, { opacity: 0.9 }),
        ];
  return [
    behindPupil(eye),
    ...figure(EYE_LOOPS, eye),
    ...(b.follow > 2.5
      ? part("drain", [
          facets(
            [ROUTES[0]!, ROUTES[1]!].map((r) => {
              const [x, y] = eye(r.at(-1)!);
              return Array.from({ length: 18 }, (_, i) =>
                spoke([x, y], 0.1, (i / 18) * TAU),
              );
            }),
            HUE.drain,
            { key: "body" },
          ),
        ])
      : []),
    ...(drops.length === 0
      ? []
      : part("fluid", [dots(drops, HUE.fluid, { key: "drops" })])),
    ...said(
      "madeSaid",
      "1. Fluid is made here",
      "behind the iris",
      2.05,
      made,
      HUE.fluid,
      b.follow > 0.5 ? 1 : 0,
    ),
    ...said(
      "pupilSaid",
      "2. It goes through",
      "the pupil, to the front",
      -0.05,
      pupil,
      HUE.fluid,
      b.follow > 1.5 ? 1 : 0,
    ),
    ...said(
      "drainSaid",
      "3. It drains away here",
      "in the angle, all around",
      -2.05,
      angle,
      HUE.drain,
      b.follow > 2.5 ? 1 : 0,
    ),
    word("nerveSaid", "the optic nerve", [4.3, 2.1], 0.32, "left"),
    word("nerveToo", "carries sight to the brain", [4.3, 1.74], 0.24, "left"),
    lines([[[4.2, 1.9], head]], 0.022, { opacity: 0.9 }),
  ];
}

// ----- What is made, what leaves, and the pressure ---------------------------------------------

/** What is made in the time shown, in drops, whatever the pressure is. */
export const MADE = 12;
/** The pressure in the veins the drain leads to: nothing leaves an eye at this one. */
export const BEHIND = 8;
export const USUAL = 16;
/** Above this, a pressure is higher than usual for most people. */
export const HIGH = 21;
/** How much less the drain lets through once it works less well. */
export const EASE_LEFT = 0.5;
/** Drops for each unit of pressure over what is behind the drain, as the drain usually is. */
const EASE = MADE / (USUAL - BEHIND);

export interface Flow {
  /** How easily the drain lets fluid through, 1 as it usually does. */
  readonly ease: number;
  readonly pressure: number;
  /** What leaves: the more the pressure, and the easier the drain, the more. */
  readonly leaves: number;
}
export function flowAt(drain: number): Flow {
  const ease = lerp(1, EASE_LEFT, clamp(drain));
  // It rises until as much leaves as is made.
  const settled = BEHIND + MADE / (EASE * EASE_LEFT);
  const pressure = lerp(USUAL, settled, clamp((drain - 1) / 2));
  return { ease, pressure, leaves: EASE * ease * (pressure - BEHIND) };
}

const GAUGE = { x: 1.75, y0: -2.35, k: 0.155, half: 0.24, top: 30 } as const;
export const onGauge = (mmHg: number): number => GAUGE.y0 + mmHg * GAUGE.k;
const SMALL_AT: Place = { x: -4.35, y: -0.25, k: 0.0072 };
const small = onPlace(SMALL_AT, ...EYE_SIZE);
/** The middle of the space that fills most of the eye, in the figure's pixels. */
const WITHIN: Vec = [510, 519];

function pressure(b: GlaucomaBuild): Element[] {
  const { ease, pressure: p, leaves } = flowAt(b.drain);
  const out = Math.round(leaves);
  const mmHg = Math.round(p);
  const high = p > HIGH;
  const row = (y: number, n: number): [number, number, number][] =>
    Array.from({ length: n }, (_, i) => [3.25 + 0.34 * i, y, 0.13]);
  const c = small(WITHIN);
  const push = lerp(
    0.35,
    0.95,
    (p - USUAL) / (BEHIND + MADE / (EASE * EASE_LEFT) - USUAL),
  );
  const arrows = [20, 65, 110, 155, 205, 250, 295, 340].flatMap((deg) => {
    const a = (deg / 360) * TAU;
    return arrow(
      [spoke(c, 1.28 - push, a), spoke(c, 1.28, a)],
      HUE.pressure,
      0.05,
      0.12,
    );
  });
  const mesh = [ROUTES[0]!, ROUTES[1]!].map((r): [number, number, number] => {
    const [x, y] = small(r.at(-1)!);
    return [x, y, 0.1];
  });
  return [
    behindPupil(small),
    ...figure(EYE_LOOPS, small),
    ...part("drain", [
      dots(
        mesh,
        mix(HUE.gone, HUE.drain, (ease - EASE_LEFT) / (1 - EASE_LEFT)),
        { key: "body" },
      ),
    ]),
    ...part("push", arrows),
    ...part("gauge", [
      facets(
        [
          box(
            GAUGE.x - GAUGE.half,
            GAUGE.y0,
            GAUGE.x + GAUGE.half,
            onGauge(GAUGE.top),
          ),
        ],
        HUE.humor,
        { key: "body" },
      ),
      facets(
        [box(GAUGE.x - GAUGE.half, GAUGE.y0, GAUGE.x + GAUGE.half, onGauge(p))],
        HUE.pressure,
        { key: "level" },
      ),
      lines(
        [
          [
            [GAUGE.x - GAUGE.half - 0.12, onGauge(HIGH)],
            [GAUGE.x + GAUGE.half + 0.12, onGauge(HIGH)],
          ],
        ],
        0.03,
        { dash: [0.1, 0.07], cap: "butt" },
      ),
    ]),
    word(
      "gaugeSaid",
      `pressure ${mmHg} mmHg`,
      [GAUGE.x, onGauge(GAUGE.top) + 0.2],
      0.32,
      "center",
      HUE.pressure,
    ),
    word(
      "highSaid",
      "above here",
      [GAUGE.x - 0.45, onGauge(HIGH) + 0.18],
      0.24,
      "right",
    ),
    word(
      "highToo",
      "is high for",
      [GAUGE.x - 0.45, onGauge(HIGH) - 0.14],
      0.24,
      "right",
    ),
    word(
      "highLast",
      "most people",
      [GAUGE.x - 0.45, onGauge(HIGH) - 0.46],
      0.24,
      "right",
    ),
    ...part("made", [dots(row(1.55, MADE), HUE.fluid, { key: "drops" })]),
    word(
      "madeSaid",
      `made: ${MADE} drops`,
      [3.12, 1.85],
      0.3,
      "left",
      HUE.fluid,
    ),
    ...part("leaves", [
      hoops(row(0.45, MADE), HUE.drain, 0.025, { key: "room" }),
      ...(out === 0 ? [] : [dots(row(0.45, out), HUE.drain, { key: "drops" })]),
    ]),
    word(
      "leavesSaid",
      `leaves: ${out} drops`,
      [3.12, 0.75],
      0.3,
      "left",
      HUE.drain,
    ),
    word(
      "someSaid",
      high
        ? "Too high for some nerves, not for all."
        : "How much a nerve can bear differs.",
      [3.12, -0.45],
      0.24,
      "left",
    ),
    word("someToo", "Some people have glaucoma", [3.12, -0.95], 0.24, "left"),
    word(
      "someMore",
      "at a usual pressure. Many with",
      [3.12, -1.27],
      0.24,
      "left",
    ),
    word("someLast", "a high one never have it.", [3.12, -1.59], 0.24, "left"),
    word("example", "The numbers are an example.", [3.12, -2.3], 0.24, "left"),
  ];
}

// ----- The angle, open and shut ------------------------------------------------------------------

const OPEN_AT: Place = { x: -4.55, y: 0.1, k: 0.0052 };
const SHUT_AT: Place = { x: 3.6, y: 0.1, k: 0.0052 };
/** How far each height of the iris is pushed toward the cornea when it shuts the angle, in the figure's pixels. */
const PUSHED: readonly Vec[] = [
  [440, 0],
  [456, 8],
  [487, 38],
  [504, 47],
  [552, 64],
  [600, 56],
  [660, 36],
  [720, 14],
  [765, 0],
];
const pushAt = (y: number): number => {
  if (y <= PUSHED[0]![0] || y >= PUSHED.at(-1)![0]) {
    return 0;
  }
  const i = PUSHED.findIndex(([at]) => at > y);
  const [[a, m], [c, n]] = [PUSHED[i - 1]!, PUSHED[i]!];
  return lerp(m, n, (y - a) / (c - a));
};
/** Square to the cornea's back, toward it. */
const TOWARD: Vec = [-0.713, -0.701];
export const bowed =
  (closes: number) =>
  ([x, y]: Vec): Vec => {
    const d = pushAt(y) * closes;
    return [x + TOWARD[0] * d, y + TOWARD[1] * d];
  };
/** Where the iris is with the angle this far shut, in the figure's pixels: its outline. */
export const irisAt = (closes: number): Vec[] =>
  ANGLE_LOOPS.find((o) => o.key === "iris")!.d[0]!.map(bowed(closes));

/** The figure's fluid from behind the cornea to the drain, and the drops on it. */
const TO_DRAIN: readonly Vec[] = [
  [440, 800],
  [470, 712],
  [505, 640],
  [545, 570],
  [578, 520],
  [600, 484],
  [605, 450],
];
/** Behind the iris, where fluid is held when it can't get by. */
const HELD: readonly Vec[] = [
  [648, 640],
  [640, 600],
  [645, 560],
  [610, 690],
];

function oneAngle(key: string, at: Place, closes: number): Element[] {
  const to = onPlace(at, ...ANGLE_SIZE);
  const iris = ANGLE_LOOPS.filter((o) => o.key === "iris");
  const bow = bowed(closes);
  const moved = iris.map((o) => ({
    ...o,
    d: o.d.map((l) => l.map(bow)),
    shadow: o.shadow.map((l) => l.map(bow)),
    light: o.light.map((l) => l.map(bow)),
  }));
  const front = [
    "cornea",
    "drainMesh",
    "drainCanal",
    "limbus",
    "sclera",
    "conjunctiva",
  ];
  const back = ANGLE_LOOPS.filter(
    (o) => !front.includes(o.key) && o.key !== "iris",
  ).map((o) => o.key);
  const u = [0.08, 0.24, 0.4, 0.55, 0.7, 0.84, 0.97];
  const flowing = u.filter((t) => t < 1 - 0.62 * closes);
  const seen = [
    ...flowing.map((t) => along(TO_DRAIN, t)),
    ...HELD.slice(0, Math.round(HELD.length * closes)),
  ].map((p): [number, number, number] => {
    const [x, y] = to(p);
    return [x, y, 0.075];
  });
  return [
    group({ key }, [
      // What the iris leaves behind it fills with fluid.
      facets(
        iris.flatMap((o) => o.d.map((l) => l.map(to))),
        HUE.humor,
      ),
      ...figure(ANGLE_LOOPS, to, back),
      ...figure(moved, to),
      ...figure(ANGLE_LOOPS, to, front),
      ...part("fluid", [dots(seen, HUE.fluid, { key: "drops" })]),
    ]),
  ];
}

function angle(b: GlaucomaBuild): Element[] {
  const drainOf = (at: Place): Vec => onPlace(at, ...ANGLE_SIZE)([600, 440]);
  const irisOf = (at: Place, closes: number): Vec =>
    onPlace(at, ...ANGLE_SIZE)(bowed(closes)([560, 700]));
  const label = (key: string, at: Place, closes: number): Element[] => [
    word(
      `${key}Drain`,
      "the drain",
      [at.x - 2.55, 1.95],
      0.26,
      "left",
      HUE.drain,
    ),
    lines([[[at.x - 1.33, 1.88], drainOf(at)]], 0.022, { opacity: 0.9 }),
    word(
      `${key}Iris`,
      "the iris",
      [at.x - 2.55, 1.35],
      0.26,
      "left",
      "#4a72a5",
    ),
    lines([[[at.x - 1.55, 1.28], irisOf(at, closes)]], 0.022, { opacity: 0.9 }),
  ];
  const shut = b.closes > 0.85;
  return [
    ...oneAngle("openAngle", OPEN_AT, 0),
    ...oneAngle("closedAngle", SHUT_AT, b.closes),
    ...label("open", OPEN_AT, 0),
    ...label("closed", SHUT_AT, b.closes),
    word(
      "openSaid",
      "The open kind, the most common",
      [OPEN_AT.x - 2.6, -2.62],
      0.3,
      "left",
    ),
    word(
      "openToo",
      "The way is clear, but the drain lets less through.",
      [OPEN_AT.x - 2.6, -2.98],
      0.24,
      "left",
    ),
    word(
      "openMore",
      "It is slow, over years, and mostly not felt.",
      [OPEN_AT.x - 2.6, -3.28],
      0.24,
      "left",
    ),
    word(
      "closedSaid",
      shut
        ? "The closed kind: the iris shuts the way"
        : "The closed kind: the iris comes forward",
      [SHUT_AT.x - 2.6, -2.62],
      0.3,
      "left",
    ),
    word(
      "closedToo",
      "The pressure can rise suddenly.",
      [SHUT_AT.x - 2.6, -2.98],
      0.24,
      "left",
    ),
    word(
      "closedMore",
      "Then it is an emergency.",
      [SHUT_AT.x - 2.6, -3.28],
      0.24,
      "left",
    ),
  ];
}

// ----- The nerve's head ---------------------------------------------------------------------------

/** Dots drawn, for all of a nerve's fibers. */
export const FIBERS = 100;
/** How wide the cup is against the nerve's head, with every fiber there. */
export const CUP = 0.4;
/** As wide as this many of its fibers lost leave it: they go from its edge outward. */
export const cupAt = (lost: number): number =>
  Math.sqrt(CUP * CUP + lost * (1 - CUP * CUP));
export const DISC = { x: -4.55, y: -0.35, r: 2.15 } as const;
/** Where each fiber goes over the edge, evenly spread over the rim, those nearest the cup first. */
export const FIBER_AT: readonly Vec[] = Array.from({ length: FIBERS }, (_, i) =>
  spoke([DISC.x, DISC.y], DISC.r * cupAt((i + 0.5) / FIBERS), i * 2.399963),
);
/** Lines drawn in the cut, each for ten dots. */
const BUNDLES = 10;
const CUT = { x: 3.75, top: 1.0, half: 2.15, foot: -3.0, out: 3.55 } as const;

const lostOf = (b: GlaucomaBuild): number => Math.round(FIBERS * b.lost);

function nerve(b: GlaucomaBuild): Element[] {
  const gone = lostOf(b);
  const lost = gone / FIBERS;
  const c = cupAt(lost);
  const ring = (r: number, n = 48): Vec[] =>
    Array.from({ length: n }, (_, i) =>
      spoke([DISC.x, DISC.y], r, (i / n) * TAU),
    );
  const deep = lerp(0.62, 1.55, lost / LOST_LAST);
  const { x, top, half, foot, out } = CUT;
  const w = c * half;
  const dip: Vec[] = Array.from({ length: 21 }, (_, i): Vec => {
    const u = i / 10 - 1;
    const s = 1 - u * u * u * u;
    return [x + u * w, top - deep * s];
  });
  const bundles = Array.from({ length: BUNDLES }, (_, i) => i).filter(
    (i) => i >= Math.round(gone / 10),
  );
  const lineOf = (i: number): Vec[] => {
    const side = i % 2 === 0 ? -1 : 1;
    const r = cupAt((i + 0.5) / BUNDLES) * half;
    const high = top - 0.08 - (0.3 * (i + 0.5)) / BUNDLES;
    return [
      [x + side * out, high],
      [x + side * (half + 0.12), high],
      [x + side * lerp(r, half, 0.4), high - 0.06],
      [x + side * r, high - 0.4],
      [x + side * lerp(r, r * 0.86, 0.6), lerp(top, foot, 0.6)],
      [x + side * r * 0.82, foot + 0.05],
    ];
  };
  const wall = (side: 1 | -1, y0: number, y1: number): Vec[] =>
    box(x + side * half, y0, x + side * out, y1);
  return [
    ...part("retina", [
      facets([ring(DISC.r + 0.55)], HUE.retina, { key: "body" }),
    ]),
    ...part("nerveHead", [facets([ring(DISC.r)], HUE.rim, { key: "body" })]),
    ...part("cup", [
      facets([ring(DISC.r * c)], HUE.cup, { key: "body" }),
      ...(gone === 0
        ? []
        : [
            lines(
              [
                [
                  ...ring(DISC.r * CUP),
                  spoke([DISC.x, DISC.y], DISC.r * CUP, 0),
                ],
              ],
              0.03,
              { key: "was", stroke: HUE.gone, dash: [0.11, 0.09], cap: "butt" },
            ),
          ]),
    ]),
    ...part("fibers", [
      dots(
        FIBER_AT.slice(gone).map(([px, py]) => [px, py, 0.062]),
        HUE.fiber,
        { key: "dots" },
      ),
    ]),
    word("faceSaid", "from the front", [DISC.x, -3.3], 0.25),
    // The same place, cut through, with the clear jelly that fills the eye over it.
    facets(
      [
        box(x - out, top - 0.05, x + out, top + 0.3),
        box(x - half + 0.05, top - 1.6, x + half - 0.05, top),
      ],
      HUE.humor,
    ),
    ...part("nerveCut", [
      facets(
        [
          [
            ...dip,
            [x + half, top],
            [x + half, foot],
            [x - half, foot],
            [x - half, top],
          ],
        ],
        HUE.rim,
        { key: "body" },
      ),
      facets([wall(-1, top - 0.48, top), wall(1, top - 0.48, top)], HUE.retina),
      facets(
        [wall(-1, top - 0.72, top - 0.48), wall(1, top - 0.72, top - 0.48)],
        HUE.choroid,
      ),
      facets(
        [wall(-1, top - 1.3, top - 0.72), wall(1, top - 1.3, top - 0.72)],
        HUE.sclera,
      ),
    ]),
    ...part("bundles", [
      strokes(bundles.map(lineOf), HUE.fiber, 0.055, { key: "lines" }),
    ]),
    word("cutSaid", "cut through, from the side", [x, -3.3], 0.25),
    word("cupSaid", "the cup", [x, top + 0.42], 0.27),
    lines(
      [
        [
          [x, top + 0.36],
          [x, top - deep + 0.12],
        ],
      ],
      0.022,
      { opacity: 0.9 },
    ),
    word(
      "countSaid",
      `${FIBERS - gone} of ${FIBERS} dots left`,
      [-1.45, 2.55],
      0.34,
      "left",
      HUE.fiber,
    ),
    word(
      "countToo",
      "They stand for all of its fibers.",
      [-1.45, 2.2],
      0.24,
      "left",
    ),
    word(
      "wideSaid",
      `cup: ${c.toFixed(1)} of the width`,
      [3.35, 2.55],
      0.34,
      "left",
    ),
    word("wideToo", "The numbers are an example.", [3.35, 2.2], 0.24, "left"),
  ];
}

// ----- What is there, and what is noticed ------------------------------------------------------------

export interface Patch {
  readonly at: Vec;
  readonly r: Vec;
  /** The count of `gaps` it comes by. */
  readonly by: 1 | 2;
}
/** Where sight is lost, over a scene 1 each way from its middle: toward the nose first, for a right eye. */
export const PATCHES: readonly Patch[] = [
  { at: [-0.66, -0.1], r: [0.33, 0.56], by: 1 },
  { at: [-0.5, 0.66], r: [0.3, 0.26], by: 2 },
  { at: [-0.26, -0.72], r: [0.24, 0.24], by: 2 },
];
export type Noticed = "seen" | "blurred" | "missing";
/** How each thing in the scene is: missing in the middle of a patch, blurred toward its edge. */
export function noticed(at: Vec, gaps: number): { how: Noticed; much: number } {
  let deep = 0;
  for (const p of PATCHES) {
    const on = eased(gaps, p.by - 0.75, p.by - 0.1);
    const d = Math.hypot(
      (at[0] - p.at[0]) / p.r[0],
      (at[1] - p.at[1]) / p.r[1],
    );
    deep = Math.max(deep, on * (d <= 0.6 ? 1 : d <= 1 ? 0.5 : 0));
  }
  return {
    how: deep > 0.9 ? "missing" : deep > 0.3 ? "blurred" : "seen",
    much: deep,
  };
}

const SCENE = {
  half: 3.5,
  tall: 2.15,
  y: 0.15,
  there: -3.95,
  seen: 3.95,
} as const;
type Draws = (c: Vec) => Element[];
const disc = (
  c: Vec,
  x: number,
  y: number,
  r: number,
): [number, number, number] => [c[0] + x, c[1] + y, r];
const person =
  (shirt: string, hair: string): Draws =>
  (c) => [
    facets(
      [
        box(c[0] - 0.13, c[1] - 0.72, c[0] - 0.02, c[1] - 0.2),
        box(c[0] + 0.02, c[1] - 0.72, c[0] + 0.13, c[1] - 0.2),
      ],
      "#4b5568",
    ),
    soft(
      [
        [
          [c[0] - 0.2, c[1] - 0.24],
          [c[0] - 0.21, c[1] + 0.2],
          [c[0], c[1] + 0.3],
          [c[0] + 0.21, c[1] + 0.2],
          [c[0] + 0.2, c[1] - 0.24],
        ],
      ],
      shirt,
    ),
    dots([disc(c, 0, 0.48, 0.17)], hair),
    dots([disc(c, 0, 0.44, 0.14)], "#d9a27c"),
  ];
export const THINGS: readonly {
  readonly key: string;
  readonly at: Vec;
  readonly draw: Draws;
}[] = [
  {
    key: "tree",
    at: [-0.42, 0],
    draw: (c) => [
      facets([box(c[0] - 0.07, c[1] - 0.7, c[0] + 0.07, c[1])], "#8a6243"),
      dots(
        [
          disc(c, -0.2, 0.05, 0.3),
          disc(c, 0.2, 0.05, 0.3),
          disc(c, 0, 0.32, 0.32),
        ],
        "#5c9a5e",
      ),
    ],
  },
  {
    key: "house",
    at: [0.66, 0.16],
    draw: (c) => [
      facets(
        [box(c[0] - 0.62, c[1] - 0.5, c[0] + 0.62, c[1] + 0.32)],
        "#e8c9a0",
      ),
      facets(
        [
          [
            [c[0] - 0.76, c[1] + 0.32],
            [c[0] + 0.76, c[1] + 0.32],
            [c[0], c[1] + 0.86],
          ],
        ],
        "#b5614c",
      ),
      facets(
        [box(c[0] - 0.13, c[1] - 0.5, c[0] + 0.13, c[1] - 0.02)],
        "#7a5a44",
      ),
      facets(
        [
          box(c[0] - 0.48, c[1] - 0.1, c[0] - 0.24, c[1] + 0.12),
          box(c[0] + 0.24, c[1] - 0.1, c[0] + 0.48, c[1] + 0.12),
        ],
        "#9cc4d8",
      ),
    ],
  },
  {
    key: "bird",
    at: [-0.52, 0.7],
    draw: (c) => [
      soft(
        [
          [
            [c[0] - 0.36, c[1] + 0.16],
            [c[0] - 0.14, c[1] + 0.13],
            [c[0], c[1]],
            [c[0] + 0.14, c[1] + 0.13],
            [c[0] + 0.36, c[1] + 0.16],
            [c[0] + 0.14, c[1] + 0.03],
            [c[0], c[1] - 0.1],
            [c[0] - 0.14, c[1] + 0.03],
          ],
        ],
        "#4b5568",
      ),
    ],
  },
  { key: "friend", at: [0, -0.14], draw: person("#d9743f", "#4a3428") },
  { key: "child", at: [-0.74, -0.16], draw: person("#7350b8", "#7a4a26") },
  {
    key: "ball",
    at: [-0.27, -0.76],
    draw: (c) => [
      dots([disc(c, 0, 0, 0.2)], "#d9482b"),
      dots([disc(c, -0.06, 0.06, 0.07)], "#f2a48f"),
    ],
  },
  {
    key: "dog",
    at: [0.5, -0.66],
    draw: (c) => [
      facets(
        [
          box(c[0] - 0.24, c[1] - 0.26, c[0] - 0.16, c[1]),
          box(c[0] + 0.14, c[1] - 0.26, c[0] + 0.22, c[1]),
        ],
        "#9a6b43",
      ),
      soft(
        [
          [
            [c[0] - 0.3, c[1] - 0.06],
            [c[0] - 0.3, c[1] + 0.14],
            [c[0] + 0.24, c[1] + 0.14],
            [c[0] + 0.26, c[1] - 0.06],
          ],
        ],
        "#b07d50",
      ),
      dots([disc(c, 0.34, 0.2, 0.13)], "#b07d50"),
      dots([disc(c, 0.26, 0.24, 0.06)], "#7a4f2c"),
    ],
  },
];
/** Where a place in the scene is, in the panel round `x`. */
export const inScene = (x: number, [u, v]: Vec): Vec => [
  x + u * SCENE.half,
  SCENE.y + v * SCENE.tall,
];

function ground(x: number): Element[] {
  const { half, tall, y } = SCENE;
  const land = y - 0.12 * tall;
  return [
    facets([box(x - half, y - tall, x + half, y + tall)], "#cfe3ec", {
      key: "body",
    }),
    facets([box(x - half, y - tall, x + half, land)], "#b9cf9a"),
    facets(
      [
        [
          [x - 0.28, land],
          [x + 0.28, land],
          [x + 1.15, y - tall],
          [x - 1.15, y - tall],
        ],
      ],
      "#e6d8ba",
    ),
  ];
}
const HAZE: readonly Vec[] = [
  [0, 0],
  [0.09, 0.04],
  [-0.09, 0.04],
  [0.05, -0.08],
  [-0.05, -0.08],
  [0.15, -0.02],
  [-0.15, -0.02],
];

function sight(b: GlaucomaBuild): Element[] {
  const { half, tall, y, there, seen } = SCENE;
  const edges = PATCHES.flatMap((p) => {
    const on = eased(b.gaps, p.by - 0.75, p.by - 0.1);
    const [cx, cy] = inScene(there, p.at);
    const loop = Array.from({ length: 41 }, (_, i): Vec => {
      const q = spoke([0, 0], 1, (i / 40) * TAU);
      return [
        clamp(cx + q[0] * p.r[0] * half, there - half, there + half),
        clamp(cy + q[1] * p.r[1] * tall, y - tall, y + tall),
      ];
    });
    return on <= 0.02
      ? []
      : [
          lines([loop], 0.045, {
            stroke: HUE.gap,
            dash: [0.15, 0.1],
            cap: "butt",
            opacity: on,
          }),
        ];
  });
  return [
    ...part("there", [
      ...ground(there),
      ...THINGS.map((t) => group({ key: t.key }, t.draw(inScene(there, t.at)))),
    ]),
    ...part("gaps", edges),
    ...part("seen", [
      ...ground(seen),
      ...THINGS.flatMap((t) => {
        const { how, much } = noticed(t.at, b.gaps);
        const c = inScene(seen, t.at);
        if (how === "missing") {
          return [];
        }
        if (how === "seen") {
          return [group({ key: t.key }, t.draw(c))];
        }
        return [
          group(
            { key: t.key },
            HAZE.map((d) =>
              group(
                { opacity: 0.2 },
                t.draw([
                  c[0] + d[0] * 2 * Math.min(much, 0.5),
                  c[1] + d[1] * 2 * Math.min(much, 0.5),
                ]),
              ),
            ),
          ),
        ];
      }),
    ]),
    word(
      "thereSaid",
      "What is there",
      [there - half, y + tall + 0.16],
      0.3,
      "left",
    ),
    word(
      "seenSaid",
      "What one eye may notice",
      [seen - half, y + tall + 0.16],
      0.3,
      "left",
    ),
    ...(b.gaps > 0.5
      ? [
          word(
            "gapSaid",
            "dashed: where an eye test finds sight lost or weak",
            [there - half, y - tall - 0.36],
            0.24,
            "left",
            HUE.gap,
          ),
        ]
      : []),
    word(
      "seenToo",
      b.gaps > 0.5
        ? "It seldom looks black. The brain may fill in the gaps."
        : "Looking at the friend in the middle.",
      [seen - half, y - tall - 0.36],
      0.24,
      "left",
    ),
    ...(b.gaps > 0.5
      ? [
          word(
            "seenMore",
            "People mostly describe blurred or missing parts.",
            [seen - half, y - tall - 0.68],
            0.24,
            "left",
          ),
        ]
      : []),
  ];
}

// ----- The words -------------------------------------------------------------------------------------

function said(b: GlaucomaBuild): readonly [string, string] {
  if (b.shows === "place") {
    return [
      "Glaucoma slowly damages the nerve that carries sight",
      "Often fluid drains from the eye too slowly, and the pressure is too high for that nerve.",
    ];
  }
  if (b.shows === "pressure") {
    return (
      [
        [
          "As much fluid leaves as is made",
          "So the pressure in the eye stays where it is.",
        ],
        [
          "The drain lets less through",
          "Half as much leaves, and just as much is made.",
        ],
        [
          "The fluid that stays raises the pressure",
          "And a higher pressure pushes more out by the drain.",
        ],
        [
          "As much leaves again, at a higher pressure",
          "It stays there, pressing on the nerve.",
        ],
      ] as const
    )[Math.min(DRAIN_LAST, Math.floor(b.drain + 0.5))]!;
  }
  if (b.shows === "angle") {
    return [
      "Two kinds, by the way to the drain",
      "The drain is in the angle, where the clear front of the eye meets the iris.",
    ];
  }
  if (b.shows === "nerve") {
    return b.lost < 0.05
      ? [
          "Where the nerve leaves the eye",
          "Its fibers go out over the edge, and leave a small cup in the middle.",
        ]
      : [
          "Fibers are lost, and the cup grows",
          "An eye doctor can see it, often before the person notices anything.",
        ];
  }
  if (b.gaps < 0.5) {
    return [
      "Sight with nothing lost",
      "The right eye, looking straight ahead.",
    ];
  }
  return b.gaps > 1.5
    ? [
        "With time, more parts can go missing",
        "The right eye, looking straight ahead. It is slow, and often not noticed.",
      ]
    : [
        "Parts go missing, off to the side first",
        "The right eye, looking straight ahead. It is slow, and often not noticed.",
      ];
}
const words = (b: GlaucomaBuild): Element[] => {
  const [one, two] = said(b);
  return [
    word("title", one, [-7.45, 3.85], 0.44, "left"),
    word("titleToo", two, [-7.45, 3.35], 0.32, "left"),
  ];
};

const VIEW: Readonly<Record<GlaucomaView, (b: GlaucomaBuild) => Element[]>> = {
  place,
  pressure,
  angle,
  nerve,
  sight,
};
export const drawGlaucoma = (b: GlaucomaBuild): Element[] => [
  group(
    { key: "glaucoma", trueColor: true, scaleWidth: true },
    lined(
      [...VIEW[b.shows](b), ...words(b)],
      b.outline,
      [
        "sclera",
        "cornea",
        "opticNerve",
        "eyeMuscles",
        "openAngle",
        "closedAngle",
        "retina",
        "nerveHead",
        "nerveCut",
        "there",
        "seen",
        "gauge",
      ],
      ["body"],
    ),
  ),
];
export const GLAUCOMA_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function glaucomaAnchors(b: GlaucomaBuild): Record<string, Vec> {
  const here = drawnKeys(drawGlaucoma({ ...b, outline: undefined }));
  const whole = (to: (p: Vec) => Vec): Record<string, Vec> => ({
    sclera: to([500, 226]),
    cornea: to([165, 519]),
    fluidSpace: to([205, 519]),
    iris: to([255, 430]),
    lens: to([310, 523]),
    vitreous: to([510, 519]),
    choroid: to([500, 252]),
    retina: to([726, 519]),
    opticNerve: to([900, 390]),
    eyeMuscles: to([700, 200]),
  });
  const all: Record<GlaucomaView, Record<string, Vec>> = {
    place: { ...whole(eye), drain: eye(ROUTES[0]!.at(-1)!) },
    pressure: {
      ...whole(small),
      drain: small(ROUTES[0]!.at(-1)!),
      gauge: [GAUGE.x, onGauge(4)],
      made: [3.25, 1.55],
      leaves: [3.25, 0.45],
    },
    angle: {
      openAngle: onPlace(OPEN_AT, ...ANGLE_SIZE)([600, 440]),
      closedAngle: onPlace(SHUT_AT, ...ANGLE_SIZE)([600, 440]),
    },
    nerve: {
      retina: [DISC.x - DISC.r - 0.3, DISC.y],
      nerveHead: [DISC.x, DISC.y + DISC.r * 0.96],
      cup: [DISC.x, DISC.y],
      fibers: FIBER_AT.at(-1)!,
      nerveCut: [CUT.x, CUT.foot + 0.2],
    },
    sight: {
      there: inScene(SCENE.there, [0.9, -0.9]),
      seen: inScene(SCENE.seen, [0.9, -0.9]),
    },
  };
  return Object.fromEntries(
    Object.entries(all[b.shows]).filter(([k]) => here.has(k)),
  );
}

const IN = (shows: GlaucomaView, when = ""): string =>
  `is drawn with "shows": "${shows}"${when}`;
const EYE_ONLY = `${IN("place")} or "pressure"`;
const DRAWN: Readonly<Record<string, string>> = {
  sclera: EYE_ONLY,
  cornea: EYE_ONLY,
  iris: EYE_ONLY,
  lens: EYE_ONLY,
  vitreous: EYE_ONLY,
  choroid: EYE_ONLY,
  opticNerve: EYE_ONLY,
  eyeMuscles: EYE_ONLY,
  fluidSpace: EYE_ONLY,
  retina: `${IN("place")}, "pressure" or "nerve"`,
  drain: `${IN("pressure")}, and with "place" at "follow" 3`,
  fluid: IN("place", ', from "follow" 1'),
  push: IN("pressure"),
  gauge: IN("pressure"),
  made: IN("pressure"),
  leaves: IN("pressure"),
  openAngle: IN("angle"),
  closedAngle: IN("angle"),
  nerveHead: IN("nerve"),
  cup: IN("nerve"),
  fibers: IN("nerve"),
  nerveCut: IN("nerve"),
  there: IN("sight"),
  seen: IN("sight"),
  gaps: IN("sight", ', from "gaps" 1'),
};

const props = z.object({
  asset: z.string().optional(),
  /** "place" the eye, its fluid's way and its nerve; "pressure" what is made, what leaves and the pressure; "angle" the drain's angle open and shut; "nerve" the nerve's head losing fibers; "sight" what is there and what is noticed. */
  shows: z.enum(GLAUCOMA_VIEWS).default("place"),
  /** "place": 0 the eye and its nerve, 1 fluid made, 2 through the pupil, 3 out by the drain. */
  follow: z.number().default(FOLLOW_LAST),
  /** "pressure": 0 as much leaves as is made, 1 the drain lets less through, 2 the pressure rising, 3 as much leaves again, at a higher pressure. */
  drain: z.number().default(DRAIN_LAST),
  /** "angle": how far the closed one is shut, 0 to 1. */
  closes: z.number().default(1),
  /** "nerve": how much of the nerve's fibers are lost, 0 to 0.8. */
  lost: z.number().default(0.5),
  /** "sight": 0 nothing lost, 1 a part off to the side, 2 more parts. */
  gaps: z.number().default(1),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): GlaucomaBuild {
  const ranges = [
    ["follow", FOLLOW_LAST, FOLLOW[0], FOLLOW.at(-1)],
    ["drain", DRAIN_LAST, DRAIN[0], DRAIN.at(-1)],
    ["closes", 1, "open", "shut"],
    ["lost", LOST_LAST, "none", "most of them"],
    ["gaps", GAPS_LAST, GAPS[0], GAPS.at(-1)],
  ] as const;
  for (const [key, last, from, to] of ranges) {
    if (p[key] < 0 || p[key] > last) {
      throw new RenderError(
        `"${key}" goes from 0, ${from}, to ${last}, ${to}, and not ${p[key]}`,
        key,
      );
    }
  }
  return {
    shows: p.shows,
    follow: p.follow,
    drain: p.drain,
    closes: p.closes,
    lost: p.lost,
    gaps: p.gaps,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}

export const Glaucoma = component({
  describe:
    "What glaucoma does to an eye: the way its fluid goes and drains, the pressure that follows, the drain's angle open and shut, the nerve's head losing fibers, and the parts of sight that go missing.",
  props,
  presets: "asset",
  render: (p: Props) => drawGlaucoma(buildOf(p)),
  anchors: (p: Props) => glaucomaAnchors(buildOf(p)),
  bounds: () => GLAUCOMA_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawGlaucoma({ ...p, outline: undefined }));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
