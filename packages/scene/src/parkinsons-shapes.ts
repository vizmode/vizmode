/**
 * Outlines Parkinsons draws from the anatomy figures, encoded as those
 * hold them: the brain cut down the middle from `brain_inside`
 * (BodyParts3D), and the basal ganglia and the substantia nigra from the
 * front from `basal_ganglia` (Human Reference Atlas).
 */

/** The brain cut down the middle, seen from the left, by part. */
export const BRAIN = {
  frontal_lobe: [
    "caA{BjBCfAKr@W^c@rBBjBSfCKbBSzBk@nBS~@c@ZGbAw@b@SnCk@fA_@n@o@FSrD_CbBwAb@o@J[nBgBRc@b@cCFoANs@^_AJs@K{@_@{@BkAG[WgAWSCg@FG?c@Gk@o@wAk@s@[Sk@Ow@B[JwAk@wB_@o@ScF_@oFKgAJ{@n@_@J?VWZkAzCGbAVZjAf@fAJnA?z@JNc@Fk@Z_@fBGjAZfAj@JNr@b@r@NBbCGb@CfDGb@o@bACV[v@?NOV_@~BKR_@V{@C{A{@_@?cANgAj@s@Rk@?o@JgBbAo@B_B_AkO?_ARW?_@K{@sAg@g@G?gCZ{@?c@OCZSRc@N_@B_Bn@FF?^Oz@Cr@FbAGnDVjAr@~@^bAb@b@r@^n@JvA?Rb@bAZzAN",
    "go@_j@ZON?CKJ??GJBRSj@Sr@Gj@BCGNBSSZFKK?Kb@JW[VB?KG??KKGV?s@WGBNJWKW?CN_@CRRk@SG?BJ_@K?FK??J[C?Fw@??NG??FOG?GNGCK[^_@NCRGBo@?_ANFFR?FNnAb@",
  ],
  parietal_lobe: [
    "kuAgGz@OKG_@cAs@_AWkAFwAG{CBs@N{@?_@GG~Ao@^Cb@ORSBg@w@sAOc@[[[OkDSg@SKg@NsFGsASK_@BsErB{@Rg@BOOk@wBGGO?ONOjB[fAcAv@_A?w@g@wAwBg@f@?fBrBzHn@jAj@^N?JrAj@~@bBvAnBBK~@^z@fAjAF?n@j@~Av@b@?JOF?N^zAnAbA^",
  ],
  temporal_lobe: [
    "oj@_u@CGo@SW[?JVVZN",
    "kn@g_A~@[BWF?BNv@?zBcAr@ZrEJ?_@W{AS_@o@k@COSSCk@k@cAk@WwAW_BCg@O_BSsDCc@J?NZj@Bb@b@rARBJOZ?ZZJf@?nAOn@?VFFGFNf@NK^cA?[_@o@?k@J[j@c@f@CVJ^Bb@f@Fr@Kb@SVWJk@B[VWz@",
    "_jAkcA^OrAKf@c@s@{@[O{@jBWV?F",
  ],
  occipital_lobe: [
    "{mBgi@f@W^_@ZgANkBNON?FFj@vBNNf@Cz@SrEsB^CNFb@_BFCBWz@{BFgAr@wA[GSW[B[KKOO?cA_AOCg@g@GO?_@k@[_@k@G_@OKK[OCGKOGkBGoD_A{@Os@?k@R_BjAkAfDk@vEBbDRrDRj@b@j@b@FNv@nAfBv@f@",
  ],
  cingulate_gyrus: [
    "gn@gYVG~A_An@Kj@?r@SfAk@n@Kr@CfB~@n@?^WZcANoANW?OJOR_An@cABOF{DFc@CcCs@Os@c@KOwAs@{@S_BB[VOb@Fz@z@Fz@Zb@j@R~Ag@zAw@~@KVo@n@cBv@sF~@{BNwFGgD_@gCg@cGwBcAWo@[K?sCoAo@o@_@o@OcA^oCVs@b@k@vBs@Cw@GGC_@w@ZgABKG[?KFw@CGFk@nAGfAkBnFFVBfAOrFJf@f@RjDRZNZZnAjCZFz@?nC[z@~@Zn@j@VV?~@SjO?v@^VVNF",
  ],
  corpus_callosum: [
    "op@{b@~D[r@SrB[nB{@n@o@JWv@_Ab@gA?w@O{@o@s@o@S{@GCg@G?Kb@{@KoA?wB[[OSW{@BCFV^f@b@^N~@NbCBbAR^^JZBv@GF?NSb@s@r@w@b@sAf@g@FSJ_CVwE?cCW{Bg@{CcA{BgA?W_@ScAcAc@o@_AwBg@gB_@c@g@C{An@WZWr@_@~CJj@b@v@z@v@bEbBbAVbGvBjAVbFn@",
  ],
  thalamus: [
    "{w@ko@vBSFG?[_CVsB?oB_@kB{@_BwAs@gABGf@?CGc@C_Ac@GZBjA^fAj@f@~An@jCj@jCZ",
    "{u@_s@f@SJ[?W_@_@_A?[VGN?^JNVJ",
    "_cAsz@?W{@CW[_@BbAb@RR",
  ],
  cerebellum: [
    "crAo}@b@C~Ao@nAsAf@{@NKfA{BWW?w@w@k@cAWsACKGFSbACZKFWF?j@o@^cA?k@K[?_@GSSOKk@OS_@O[_@c@Kk@cAOKFOb@BbB~@[{@Cg@[OsAW{@GcB?_AJ{@Z_@b@Kr@{ABkEf@kBz@k@n@_@z@?~BGF?RFv@^z@nAfAVFBJnAj@JZNJF^^j@j@Z?^FNf@f@NBNRF?NVZRN?ZVf@?FNZNbABJGZ?JF",
  ],
  midbrain: [
    "kw@oz@bAKCWNSWS?WV_@f@GNFFVF?b@[g@cD{@?KOOCkJONzDVjAZn@FFb@B",
    "{_Ac{@BCKK[_AO{@WsD_BCSb@?~@Nf@JFCRKFO^?r@JZVVRBrBCJJ",
  ],
  pons: [
    "wr@{cANO?_AGGSwAWc@OgA[k@?SKW[SWcAKGCO{@oA[O?JG?OR_AN_CF_BG?ZR^Fz@Vn@^fBRbCBzAjJNNBJN",
    "kbAceABCS_@w@_Ao@c@cA[Bz@nAfANZ",
  ],
  medulla_oblongata: [
    "kaAgtAbCG~@ONSF?BKKgAcB_DkAgA[Ow@_AWo@oBsIgFWjBvIn@rBvAjDJj@b@~@?RVn@BZFJ",
    "siAszAZOFSG?{A_FsAsHKoAg@C?j@jBjLBzAZ~@b@R",
  ],
  septum_of_telencephalon: [
    "gp@cg@zBOvBc@~Ao@b@WV[F?^k@J_@Bk@Ss@o@c@{@KwBC_AOk@Wc@c@KWG?Jr@?vASv@g@z@NF?GF??ORC~@??KJ??GZJ?Kf@JGK^BBOb@BCGF?r@VW?JFCFJB?JWCVZc@K?JNN[GNJO?BFOCNRK?_@SJRWKG?FNSGNVWOK?CJWK?FKB?JSGBJKGG?BJOCFRSGKJc@JGJc@?CVg@CGJGGk@B_@GgB?[GGK[F_@GKKc@GOOCKFOf@Fr@CRFj@WgAC{Es@cD{@c@SZ^^RCRf@ZjCfA~Af@jBb@fBV~AJ",
  ],
  fornix: [
    "kv@_l@vB[v@_@b@c@Vg@Nw@?o@{Ab@S^WRcA^{AJwCKcF_AoB{@_@_@[cACkAJ_@KKc@^O?g@ZGN?j@f@zAr@z@NBFJNBFJNB~@n@~Bv@fCf@fAJ",
    "sq@_`ARO?G[C?V",
  ],
  hypothalamus: [
    "wn@cv@z@GFoA~A_ECWOOo@GWF_@^WJC_@ZkA?OWGOBk@vAs@n@[NOVw@^ORBRF?v@Wz@g@Zg@^[WbBFf@JBZGn@c@?No@fC",
  ],
  parahippocampal_gyrus: [
    "{mAk{@bBc@CSJOr@BNOzAo@NW?KKGOg@?_AFSc@RgAFOJ[Bc@r@[V?Fs@r@g@RB^FF?n@BF",
    "sp@_bAJCGK?WNo@?oASs@SO[?KNO?NfAFF?~@ON?NNj@",
  ],
  white_matter_of_cerebral_hemisphere: [
    "_s@kh@JKf@BBWb@?FKRG{AGoAg@GJGSSK{D?zANK?_@RSGs@Bg@GGNRZb@Fb@Rb@GFJZFfB?^Fj@C",
    "gj@kk@OWRFCKF?VJKOg@?g@NNNF?BK",
    "__A{l@kBc@_Bk@_Ao@OCGKOCGKOCWWGSG?_@s@Sw@?k@FOVS^GRWJC?GG?_@c@GWc@F_@R[Fg@CGJSBZBVNZn@Fb@~@bCv@nA^^j@VbB^ZN",
    "{rAky@jAg@_AV",
    "ofAg|@ZCKW?s@FScBv@?FNBBF",
    "oq@{~@VOZc@Oo@{@?Ff@^??FWN",
    "ki@k_Af@Sn@g@fAK{@[{B~@NV?J",
  ],
  pineal_body: ["ceAsx@n@OB_@OS{CwAs@CGFCVJZ~@~@r@Z"],
  third_ventricle: [
    "_x@kp@jBW^?^S^GNOrA_@Co@[BCOZS?g@V{@V{Ao@b@[FKCGg@VcBkAnAkBv@_AJ{A?_@G_DGCNOJg@?_@OW?JV?RONcBJr@jAnAjAz@f@rAf@bAR",
    "wu@_s@c@?k@WCg@Zc@RGf@?RFRRB^KZ",
  ],
  cerebral_aqueduct: ["s~@{z@BGc@s@WkAO{Dk@CRzCRrAb@jAFF"],
  fourth_ventricle: [
    "_aAceA?wAWsCKSOcAWo@KgAOSG_AKOKs@c@_AWcAOC[FCN[R[Cw@_@o@g@_@Oc@CGNNJb@z@j@RZ^NB^^Jj@VVBj@JZ?j@GZ_@r@c@b@G?GV[JcABGRJFrABbAVv@n@vAf@fAfA^r@",
  ],
} as const;

/** The basal ganglia and the midbrain's own, from the front, by part. */
export const GANGLIA = {
  substantia_nigra: [
    "wv@ojA~B{@RS?GZWJcBOSkBwE?Ko@wAKc@gAgAK?{EbCk@n@SJ?^R~BvArD",
    "c_BskA~FoBrAwCRW^cC?ScAgAG?KO_DwBG?_A~@KBoCjG_AbBGjAFZf@n@NBnAv@",
  ],
  red_nucleus: [
    "_aA{fABCWk@?SN{AZc@jASv@^^FJC_C{@wAsDSsCO?_AJg@j@OFWv@KvC?nCn@nAbB~@",
    "cuAggAzAG~Aw@RWf@kAFcFCo@Oo@_A_A_BWc@rCSVsAvC_Cv@VBbA_@R?j@NRNRZJvA?Z[j@",
  ],
  subthalamic_nucleus: [
    "_w@kaAr@W?Kj@kAj@g@F?Bc@Ws@s@[c@g@_@N{B_AOB_@Gw@_@kAR[b@OzA?RVr@bA^bAz@fAj@f@Bv@^",
    "k_BkbA~@_@^?z@_@fAw@zAg@Vk@?[KwA_@g@s@SS?s@Zk@?wBv@_@Gg@f@k@VWf@?b@j@n@^zA",
  ],
  caudate_nucleus: [
    "oo@_Jn@CZKb@WNSRGn@{@R{@N{B^{@F{AVWJc@ROJ_@RS?KSKkBkBSc@c@r@C{CSo@CoBS_@Go@S_@C_@[cAo@gACc@S[Gg@o@cAg@g@G?O_@KG?WK[s@c@gD?kBv@w@z@OBGJ_@NSVG?Sj@w@z@KVGfERv@?jCFZNRBbAVn@Br@v@rBFf@n@vAVVBNj@z@Zz@nCjCRFjCnCVFVRv@B",
    "{iBoKfAOJONCjBgBnAw@zA{A?GRKNk@f@s@Nk@NOr@{AFo@n@{AB_AFCNg@?w@R_@F_@BcDRk@JgCCk@KW[W?Gg@k@G[SS_Ao@OCo@w@k@Sc@_@c@KcC?_@G[J[VKf@SZSROBwA~AG^[j@Kf@k@r@?J[n@Gf@Wj@C^[r@CbBWn@Cf@?zINbFN^JFR~Ab@b@b@RRVNBNNb@N",
    "wOseAb@s@vB{B?KZ[S_AG?GORWSKN[[OFCFW[SO?S_@kABs@f@?nARBNN?J[Z?FkBG?VFFKr@BrAo@Vg@b@NBf@^VBfAc@v@GRV",
    "caCwhA^[~B?KC_@c@c@WO?GgBCOOO?_@oB?k@k@FSNCGg@FKG_@w@g@cACOZ_@FCFBVJFOJ?JNNKNRVCnAj@n@?Fr@j@?FbAfAZB^V",
  ],
  putamen: [
    "c_@_ZJGJBf@KRSRGv@{@Rk@VWvAwDJ{@NOFo@R[JcAZk@JgAJKNk@JgICsBK_@^k@Fc@FCNg@BgASWw@FgAb@WCg@_@kCCwAN_@^Nv@C~@k@JgDkA_AG_AW{AC_Cv@S^wArAGb@c@z@NRBb@JFN^F?f@f@n@bAFf@RZBb@j@~@Rj@N~@R^Fn@R^BnBRn@?b@^~@Zf@fCbCjAn@f@NBF",
    "wzBk\\ZCvB{@bCwBBsCVo@BcBZs@B_@Vk@Fg@Zo@?Kj@s@Jg@Zk@F_@vA_BNCRSR[Jg@NGJSWg@G_@gAgAc@s@sB_AoA?kAVg@?s@NWN{@NCF_@JBcAR_A_@_@oASkCC[ZK?{@c@o@G?FOJFrAZj@Jf@_@r@G^OrCGnEFrAN^BfAJf@NRFr@Rf@Bn@RZBf@NVFv@Vf@ZjANRf@vAr@r@",
  ],
  globus_pallidus: [
    "kt@o|@b@{@Fc@vAsAFOgABgCb@k@Zg@f@[v@fC?",
    "c~Aw}@?c@Sg@SOO[c@[kCo@k@GwA?Vb@fAfAF^Vj@ZK^FbC?b@J",
  ],
  thalamus: [
    "wxA_]ZGZ_@v@W^c@F?^c@F?^c@JCb@w@NKBONKZ{@GCFc@R_@?KOO?[N_@GGFg@KGR[OGRSBcCg@_@G_@SKJ_DCW_@OVg@J{@VWBkAFOGs@WGGKoA[c@_@kABWBoAb@c@^_Bv@_@?{@^K?k@W_@{Ak@o@?c@Vg@j@Wj@k@sAo@g@o@GWSNSWg@GgEOcB?_@FcBrAg@jACv@_@v@?bBfA[v@CjAWnA?JJzAj@RVrBBvCn@b@VVb@RNRf@Bb@VRj@Rn@v@NB~@n@RRFZf@j@?FZVJVBj@KfCSj@CbDG^S^?v@Of@GBC~@o@zA?VGJ?F",
    "sbAg_@Ww@?_@g@_@BGRRF??GSg@CcAGCOk@?kCSw@B{DNc@^[^k@J_@F?RWv@_@v@{@n@Sb@[v@GZw@f@g@v@_@zB_@jACFO~Bw@zAB~@V~@F~CjAn@GFO?s@Ow@^[KSCkAg@kAwAsAwAOcGBg@F[ZG?OSk@SCZo@r@_Bj@b@f@r@ZNVFj@CRG?k@f@Wb@Sr@o@VO?w@_@g@CgAk@cA{@sAg@[F_@VO?cAZs@FK^CbAFn@C~@Rf@?Nc@NCFCnDs@fDNn@Cb@F^OZ?Nr@nCGNVv@NBN^RRRj@",
    "_j@c`@^o@[_A",
    "_vAk`@C_@R[RBn@o@N?BKJCCVc@V",
    "_kAkz@^W?k@_ACCj@",
    "wf@_jAo@CJ[f@_@f@?BFGJ",
    "oh@cjAcAGc@S?GrA?",
    "wjBwkAWCZ_@rAC_Ab@",
    "skBwkAG?c@c@S_@N?b@^",
  ],
} as const;
