/**
 * Outlines Stroke draws from the anatomy figures, encoded as those hold
 * them: areas of the left side's cortex from `brain_areas`, and the
 * brain from above from `brain_top`.
 */

/** Areas of the cortex, by what a stroke there can take. */
export const AREAS = {
  motor:
    "s|A_HzBk@v@s@N_Af@?bB[V?r@Nr@CjAw@~@c@z@w@Z_AFCRsAjBkAf@{@bAgFBs@K_BJs@v@kAv@oBf@g@b@w@n@{BZ_@GKoCG_A^gA?OVK?WNoA?[GCFf@rCBfCWv@oAzAGrCOjAk@j@o@NsCB[JWV_@v@S~@KzASr@k@j@?FwAb@s@CkAS_ACcDz@SfBJZ^b@s@b@r@n@~@Z",
  speaking:
    "k~@_W~@GfCsAbB_@f@{@~@sCf@o@f@CZJvBVv@G^o@RcBj@oAj@_@~A[f@Sf@k@VKvAWVWRw@RWbA_@~@Sb@g@JCVw@?cAJSV{A?{@S_@g@[cABSROBk@c@sBgAkA_@wE_AcBJ{@z@s@b@oAzAG?k@n@k@VSRc@z@o@r@G?WZs@ZFJ[^o@zBc@v@g@f@w@nBw@jAKr@J~AKzAWz@c@bC[n@Jb@ZV",
  understanding:
    "wyAcq@RK~@sBb@c@V?rAz@^JFJb@FjAOnB{@BGb@G^?jAb@r@JnA?VOJ?RWVw@R{A?sARoB?sAGg@O[SSs@Rc@f@KBo@fAo@Vc@Z{BZkAZ_BFcFs@cEw@cAGoAc@cASoA{@g@k@_B{@c@c@{@cBk@k@s@Sc@?g@NONk@fBCr@[^Of@?j@Nr@r@rA~ArAF?rArAJ?n@[fABr@Rn@r@Nb@CZvA_@vAO~@?r@RVVNj@Bf@NZBz@Jn@VR",
  sight:
    "gjCkx@~AsAO_A?WJSn@o@n@Wr@k@n@_AZw@n@cA^cAROj@BKWBg@JWjA{AfAgCn@k@BKfA_@b@?NS_AWoBF_BCcAc@gC[kBc@s@?_CnAwBzFs@~EZnLj@jAn@VR?",
} as const;

/** The brain from above, its front at the top: each lobe's outline and shade. */
export const FROM_ABOVE = {
  left: {
    d: [
      "wKgz@FCf@oAJo@K{@J[JGB[JGr@kBJ_AOVWJW?_@OO?Zj@BrAGZwAjD?V",
      "_F_lAj@_FB_BG{AOj@cAbAOBr@jC",
      "sD{yAR{AB_Cc@_ACn@_@V?Jj@bC",
      "cGokBBK[kB_@{AKGb@~BCf@",
      "s|@{yBBkBGB",
      "s|@wfCRc@NKVkAvBwFfCo@fGZvCvA^r@n@[j@BRJFCo@{@_DwAw@KCGK?_@S_B[{Dg@sAFCFg@NoAvA?Fw@n@[jF",
      "cw@{Cr@Cz@_@NOfBSRSVGv@s@~@oBZCNSrAJnAOjAw@^k@bA[fA{@nA?BGv@[rA{Af@_C?cA~@_CjAkHRsD^Wn@gAZ[V_Dg@_BCc@vAkDF[?o@Cc@_@k@CkAo@[_BOs@_Gc@_AgAs@sBSWOK?[[[gAk@{Eo@_Bg@o@sAk@wC[{@Cw@RwAv@cBN_@K_@W_AcAk@cAsAkA{@GwAV?rA^rB[bCBz@Of@?bg@JrC?nDGj@BzKGfAFZBzD?rKRv@VRf@bAVN",
      "kHwfAZKZg@NkABgBG{As@kCNCbAcARw@CwAk@cC?K^WBcAs@sFs@cABg@_@wBc@w@g@sASSw@{Ao@g@_@_BKGg@_AkAcAw@_Bw@w@?GkDgDOCg@_@oAg@c@GS?o@Z_@s@wCwAgG[gCn@wBvFWjAOJOZGv@?zCFbBC~RRjAJNFK_@sB?sAjBWf@FVZVJr@v@j@bAbA~@j@RbBOvAw@v@Sz@BvCZrAj@f@n@n@~Aj@zEZfAZZJ?VNrBRfAr@b@~@r@~Fj@Jb@?n@RNJBjA",
    ],
    shadow: [
      "sEw~ANKf@C?o@_@_AKv@[N",
      "cGokBBK[kB_@{AKGb@~BCf@",
      "s|@wfCf@{@Go@^s@RG~AkEfCo@fGZv@b@RGn@BjBr@Z^N?RJFCo@{@_DwAw@KCGK?_@S_B[{Dg@sAFCFg@NoAvA?Fw@n@[jF",
      "gx@gDFWf@c@BKSw@^kABc@KKO?[Rc@CSk@OcAB{@^gAN{@Zo@BWSWc@WGSFsDGgAWkA?sBR{CVw@v@sABo@WSg@GOSFcBKk@?gARoANO~@_@n@o@?GvAgBj@wBB{Ab@_CN[vAoAj@_B?_@c@F[ZG?{A~A_@~@SzB?z@KZoAvASb@s@v@o@bA[ZSBKOG_@B_BRoAr@{Aj@gHb@oAN{@Cw@WwAB_AFKb@B~EzAjAz@^r@fA?n@NzAFFC?_@_@{@SOgA?cDW{@c@oAgAcCcAg@Kw@?k@V[BGw@FSr@w@j@_@f@OV?rBbArCB~@GrC{@z@Gz@FbAVn@Vj@b@JKg@cASSg@OCGg@SwC[{@Cg@JgB~@_BN[Gg@[o@o@k@cAs@w@WKW[{@GwAV?rA^zB[zBBz@Of@?bg@JrC?nDGj@BzKGfAFZBzD?rKRv@VRf@bA",
      "gi@sVr@w@f@oAJc@?_@GGK?KNgAfD",
      "kPwy@JG?OKK[CSF?JJJ",
      "{Ysz@Bo@KgABsBG?_@r@GbAZ~ANR",
      "_k@k}@j@W~@w@F?~@{@R_@NoCWkB?s@Jo@Rg@j@g@?_@KWOK[FSVg@jBCfAVzA?bAK~@c@n@gBr@c@^Oj@?f@JR",
      "cPo`Az@SJK?OOKw@CWFg@?_Bo@gASs@_@_@?KN?^NVz@GVRvAb@~@Nf@R",
      "k\\chARKCSs@g@_@OO?CJJZ^^",
      "{KgiAVOWS_BO?NJRn@N",
      "sQssABOGCGWo@g@s@SkAGo@SKKFj@b@f@~Aj@bAB",
      "gb@otAJG?WGKOCCf@",
      "_KozAFK[c@SKW??ZJN^N",
      "_[c|ABGZGR[Fc@Ck@w@wAo@k@WGCJf@fAJf@",
      "wH{cBBWW[g@CGF?RNNZJ",
      "oRwdBBOGWSWo@WSBF^RR",
      "w{@ofBBg@WsA?sAvAWz@FVZVJr@v@j@bAZVKcCSWc@CGKv@_@r@K^O^_@Vk@f@c@B_@[c@SGs@C{BF[OCWN[^[n@S^Wf@SnAOb@?BNKVFZr@Rv@OBGGSN?FFGNJFz@BzAR^GV[Bc@J?^j@Jn@^fA?VSVSF{E?{@Bg@Nw@BKJKb@s@r@_@r@?j@V^NB^KvB{A~Bc@n@WbBFv@NnGj@RG^c@f@[RGf@?bCnAf@J~@CNFjAzAf@vAFB?KWoBs@cABW_AOcAc@wACWGcB{@_A?kANWJg@?s@_@W[Ws@C[b@g@b@SbCWrABZJrAJ?KOKc@sA_@c@cA_@k@Cs@OcAc@_A?W^?NRb@OJg@GGg@KS?_@NOj@K^Sv@CzB^zBjBnAb@VV^v@?^GF[BCFv@zAVZZNj@JVNJ?BGCSc@w@g@sASSw@{Ao@g@WgAS?B_@KSKGSc@kAcAw@_BkCsCG?oAsAOCg@_@oAg@c@GS?o@Z_@s@wCwAgG[gCn@wBvFWjAOJOZGv@?zCFbBC~RFj@",
      "kz@cxBKCJoAf@oAr@o@VGb@BJN?b@Gf@O^gAV",
      "sd@gzBgAOOSBS^Oj@?b@NJJBRGJ",
      "_l@g_Cc@?cCgAOS?[^[~AWn@?vBb@n@ZfARjAsAb@Cf@FZCNKB[g@oBB_@^Bb@RbAfA?N{@~@Kj@Wb@kBf@w@n@S?[KkC?",
      "gy@o`CWC?_@Rs@^g@Rs@RKj@BNNb@bAFVC^KF{A?",
      "{m@shC_@C_@S[WK_@^CjAVJJBZ",
      "se@{kCWCOc@?[NKVBJV?b@",
    ],
  },
  right: {
    d: [
      "coBwz@FGN_Ag@{Ag@_AOs@?w@Jc@R[k@Jg@?_@c@B^^vAr@~ARNGz@",
      "{tB_kA?kCJcAr@sB_@Gg@o@SkDb@gC_@WKo@c@jA?v@^~CGfCFjB",
      "ssBclBZc@?{@v@cCWRSb@c@bC",
      "o~@cfCJ_@GoDCSWg@K_B{A_CcAg@gBGwEn@cBn@o@J_DnAsAjAFBBGv@Wf@?n@VBOvDwBbCSfBCfCj@z@v@?JnAbDRnAZz@",
      "scA{C~@Wb@c@Jg@^[RoBCs@FcBCcJF_BKsDBgHGS?k@NwH?{e@K[Bg@SgACw@GG?k@b@{ABw@GWWScAK{@Js@v@WN?F[Vc@v@g@b@?Fw@b@wA?kCkA{@GoDZkAb@o@n@o@vAc@~BS~B_@~@_@Z[J{AJw@Vk@j@k@fBc@jEk@J{@B_@ROZ?~@OJOj@?v@Nr@f@~@f@zAc@rBGbAj@fCfAfAR^?bAGf@j@fB^fEf@vAZrARZ?~@~@bDrBvAnBJJRvAj@?FnAjA~@f@vA?n@KNNf@N^nAZR^f@b@NVZf@Nv@BFJnAb@",
      "{qB{fAn@K?w@N[NKvBWb@kEj@gBb@_@?G~@[zAKZK^[^_AR_Cb@_Cn@wA~@{@jA[~CWz@FjCjAvA?v@c@?Gf@c@N_@n@o@?GVOr@w@z@Kz@Fb@^?fAc@zA?j@F?Nc@RwA?kLGkB?sEFoBO_A[{@SoA{@wBSw@{@w@wCo@{EZwDvBCNo@Wg@?w@VwAv@oBjBG?KRoBnBs@zA{@v@g@z@OJo@rBc@Zw@zAs@bAsAbE?z@c@j@KZg@fCKbBFjA^Vc@fCRjDf@n@^Fs@rBGj@?nDJv@Nb@ZZ",
    ],
    shadow: [
      "coBwz@FGN_Ag@{Ag@_AOs@?w@Z{@oAF_@c@B^^vAr@~ARNGz@",
      "{tB_kA?kCJcA^_A?_@K_@g@k@SkDb@gC_@WKo@c@jA?v@^~CGfCFjB",
      "ssBclBZc@?{@v@cCWRSb@c@bC",
      "s`AclCBKr@OBG?OOWK_BgBkCw@[k@G{@?wEn@cBn@o@J_DnAsAjAFBBGv@Wf@?f@NBOF??FRGbDoBzE[nCj@b@V^b@",
      "gkAgFFC?SZs@?w@JWCcBG?[v@w@f@k@Fo@W?VVr@ZR^f@b@N",
      "{vAcMB[Kk@OK_@GSW?WZWb@KnAGCcAJW?o@Ok@Fo@R_@N?VNVj@ZZg@wAFgAF_@V_@R?^f@JC?sAw@_A[CONSf@g@bBKFO?o@_@w@G_@SOw@OOGW?c@_@_DoA_E?w@j@{ABwAj@r@ZfAVVVCBk@g@wAGk@Z_@b@OfAs@n@{@?c@kACW[C_AFc@JKf@ZzA^~ACVNRf@?nAS~@S^gAjAg@fAGjARf@RGn@_Bn@s@b@{@VcANkB?cA[{@k@_@W?_@Ko@_@KSF_BVkAGoDKg@g@[[k@Oc@?c@~A_B^Oz@NjCBNGr@s@^wAb@k@fBgAV?VNR?NK?WgA?g@Sw@F{Af@cE~B[FoA?kBv@_Av@Wz@?b@r@j@?^w@j@_@nAKFk@bA[ZcAb@_Ar@Sb@C^SZkB^c@R_ARcACSO?S^c@bAOZWF_@GcAJc@NSz@CZg@r@GVKbA_A?GjAsAFOC[s@Fw@GCOb@g@f@sAJ_CNsAN[RgA^c@^OV?f@ZJjA^rAZ^RFNCRkAGcBJOn@SjF?zBs@bBcARCb@FRGRWF{AZ[^GC_@_@WsAGc@Js@v@WN?F[Vc@v@g@b@?Fw@b@wA?kCkA{@GoDZkAb@o@n@o@vAc@~BS~B_@~@_@Z[J{AJw@Vk@j@k@fBc@jEk@J{@B_@ROZ?~@OJOj@?v@Nr@f@~@f@zAc@rBGbAj@fCfAfAR^?bAGf@j@fB^fEf@vAZrARZ?~@~@bDb@VBk@O_BCkA[k@BgB_@_DCwARc@FgARo@VCfAZ^^Cb@c@V_ARORCf@RfAf@fA^~Bb@j@N^C^_@f@GVF~@R^z@z@R^?JRN?FvAj@?Fj@j@F?Z^",
      "grAsNZ[NC^_@RGVWFSCw@o@sACJJN?f@Sr@SRo@FcAW?~@J^b@^",
      "k~A{]OC[_@kA_E?o@^[N?RNNjAV^Vv@BfB",
      "csAsd@JGBO?c@RgBz@gC?WGG_@G[SO?GFSjC[rBB~@NR",
      "_lAkn@n@WZo@Z{B?[OBONc@n@_@bA_Az@?JVN",
      "gfBos@[CSKC[Rc@ZWj@kA?cDN_@~@cAN[JGR?NJZv@Bf@c@jAKvCKj@g@n@",
      "ccAw`A?[c@g@k@G?Rj@n@",
      "wnBsaAO?Fg@ZSR??V",
      "{vAgbAS?[Wc@{@?Oj@kAV{A?_AO{@BWNSVCZVVj@Jb@?b@WzAFjC",
      "ogAshAJKJoBC{B[gA_@Wg@CON?j@Z~@FrAR~ANb@",
      "_`AgsAv@K?kEK?WROBc@j@{@f@?ZZj@ZZ",
      "_sB{fAFGJcAJWb@[r@KNWF{ARc@J{@S_B?_@FOZ[~@c@rAGr@Sb@_@JWb@c@Rw@R[JwACg@Ng@v@oA~AoBj@ObAC~Bg@j@c@^OjBCZJv@j@JVFn@JJZ?RON_@VoA~@k@Z_@bAo@j@o@nA{@Bg@Kg@cAkBWO_A?OOSk@Bk@RS^GnA?^FRNv@V^ZFS?sAKF[KoAKSSOo@Bo@Ng@bA{@b@FJCWsACNG?w@ScAGk@[SW?OFGfAKFG?WKSC[FGZ?BGG_@{@w@wCo@{EZwDvBCNo@Wg@?w@VwAv@oBjBG?KRoBnBs@zA{@v@g@z@OJo@rBc@Zw@zAs@bAsAbE?z@c@j@KZg@fCKbBFjA^Vc@fCRjDf@n@^Fs@rBKbABvCFf@Rr@",
      "coBw|ASC?Wv@wA^_B~@cAZgAv@_Bn@o@b@SBr@c@fB[Zc@Ng@^k@~A_@j@c@jBOR",
      "kkB_qBK??GnBkA~@CZBFFGR{BN",
      "_pAsqBc@?[OkAScBGc@KCKZSn@OrAKb@Of@c@RGZg@b@_@^KV?f@b@^JV^b@Nj@?j@S^BBn@SVs@BgASo@?gAb@ORG?[j@",
      "c_BsqBg@?KGCSZg@^oAZS^?^^V~A[Vs@B",
      "s{AcyB[?OGg@_@[KGG?On@g@Rk@b@g@ZOf@CRFRRFf@KZ_@^c@fA",
      "cwAoyB[G?[FOv@s@j@OzB??JWVs@b@_A^",
      "cmAk~Bg@??s@_@?_@JsACSKB_@f@c@rAs@fEkArAw@^?FJ?~COb@c@ZgANcAf@",
      "c~AsdCK?GOCk@RWN?Bn@",
      "wmA{gCc@?KO?SZc@vA[f@BCNo@n@",
    ],
  },
} as const;
