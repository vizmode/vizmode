/**
 * What each body plan's drawing can do, in the words people look for it
 * by: the motions it counts (a frog's hop, a cell's division) and the
 * few poses and stages that are an act of their own. A motion is part of
 * what a drawing is, so the catalog files each species under those it
 * takes (species-motions.ts, which scripts/motions.ts makes by drawing
 * each species in each of these): a frog is found by "hopping", and the
 * cells that divide by "cell division".
 *
 * An amount that only shapes a pose, as a raised tail's, is none: it
 * says how the animal stands, not what it does. Nor is an act any build
 * of a plan can be set to and few of its species do, as howling.
 */

import { DIVISION, MEIOSIS } from "./cell.ts";
import type { CellForm } from "./cell-types.ts";
import type { ComponentSpec } from "./component.ts";
import { RenderError } from "./render-error.ts";

/** One motion of a body plan. */
export interface PlanMotion {
  /**
   * The props that show it, partway through where they count: the first
   * is what does it, and names it, and the rest set the scene, as a bat
   * is seen calling with something to call at.
   */
  readonly set: Readonly<Record<string, unknown>>;
  /** What a build must be for it: the form whose division this is. */
  readonly when?: Readonly<Record<string, unknown>>;
  /**
   * The words for it: what the act is called, as a verb and as a noun,
   * never what it is done with, which would bring an ape that beats its
   * chest to a search for the chest.
   */
  readonly words: string;
}

const WALK = "walk walking gait";
const SWIM = "swim swimming";
const GALLOP = "gallop galloping";
// Not "fly", which is also an insect: the start of "flying" meets it.
const FLY = "flying flight wingbeat";
const FEED = "feed feeding eating";

/** Each body plan's motions. Every plan is listed, with none where it has none. */
export const PLAN_MOTIONS: Readonly<Record<string, readonly PlanMotion[]>> = {
  Quadruped: [
    { set: { stride: 0.3 }, words: WALK },
    { set: { pose: "run" }, words: "run running" },
    {
      set: { gait: "gallop", stride: 0.3 },
      when: { runs: "gallop" },
      words: GALLOP,
    },
    {
      set: { gait: "rotary", stride: 0.3 },
      when: { runs: "rotary" },
      words: GALLOP,
    },
    {
      set: { gait: "bound", stride: 0.3 },
      when: { runs: "bound" },
      words: "bound bounding leap leaping",
    },
    {
      set: { stride: 0.3 },
      when: { gait: "hop" },
      words: "hop hopping",
    },
    { set: { wag: 0.3 }, words: "wag wagging" },
    { set: { lick: 0.3 }, words: "lick licking" },
    { set: { sniff: 0.3 }, words: "sniff sniffing smelling" },
    { set: { cheeks: 1 }, words: "hoard hoarding storing" },
    {
      set: { digest: 2, section: true },
      words: "digest digesting digestion chew chewing ruminating rumination",
    },
    { set: { curl: 1 }, words: "curl curling roll rolling ball" },
    { set: { hang: true }, words: "hang hanging upside down" },
    { set: { dig: 0.3, tunnel: true }, words: "dig digging burrow burrowing" },
    {
      set: { work: "tree" },
      words: "gnaw gnawing fell felling cut cutting",
    },
    { set: { work: "dam" }, words: "build building" },
    {
      set: { year: 0.6 },
      when: { horns: "antlers" },
      words: "shed shedding cast casting drop regrow year seasons",
    },
    {
      // Its coat alone, brown for the summer and white for the winter.
      set: { year: 0.4 },
      when: { ears: "long" },
      words: "molt molting moult winter coat camouflage change color",
    },
  ],
  Avian: [
    { set: { stride: 0.3 }, words: WALK },
    { set: { flap: 0.3, pose: "fly" }, words: FLY },
    {
      set: { lift: 0.5, flap: 0.5, pose: "fly" },
      words: "lift airflow airfoil aerofoil aerodynamic aerodynamics downwash",
    },
    { set: { pose: "swim" }, words: `${SWIM} diving` },
    { set: { pose: "toboggan" }, words: "toboggan tobogganing sliding" },
    { set: { pose: "peck" }, words: `peck pecking ${FEED}` },
    { set: { peck: 0.3 }, words: "peck pecking drumming" },
    { set: { lay: 0.5 }, words: "lay laying" },
    {
      set: { feed: 0.5, nest: true },
      words: `${FEED} begging nestling nestlings baby babies`,
    },
    {
      set: { bob: true, stride: 0.3 },
      when: { bob: true },
      words: "bob bobbing",
    },
    { set: { fan: 1 }, words: "display displaying courtship" },
    { set: { stage: "hatching" }, words: "hatch hatching life cycle" },
  ],
  Fish: [
    { set: { swim: 0.3 }, words: SWIM },
    { set: { gulp: 0.3 }, words: `gulp gulping biting ${FEED}` },
    {
      set: { puff: 1 },
      words: "puff puffing inflate inflating swell swelling blow up",
    },
    {
      set: { jig: 0.3 },
      words: "lure luring glow glowing light bioluminescence",
    },
    {
      set: { shock: 0.5 },
      words: "shock shocking stun stunning zap electricity electric voltage",
    },
    { set: { stage: "parr" }, words: "metamorphosis life cycle" },
    { set: { stage: "spawner" }, words: "spawn spawning" },
  ],
  Serpent: [
    { set: { crawl: 0.3 }, words: "crawl crawling slithering undulation" },
    { set: { flick: 0.3 }, words: "flick flicking smelling" },
    { set: { buzz: 0.3 }, words: "rattle rattling buzzing" },
    { set: { mood: "striking" }, words: "strike striking biting" },
    { set: { swallow: 0.5 }, words: `swallow swallowing ${FEED}` },
  ],
  Reptile: [
    { set: { stride: 0.3 }, words: WALK },
    { set: { shoot: 0.3 }, words: "shoot shooting striking hunting" },
    { set: { flick: 0.3 }, words: "flick flicking smelling" },
    {
      set: { dropTail: 0.5 },
      words: "drop drops dropping lose loses losing autotomy",
    },
  ],
  Insect: [
    { set: { stride: 0.3 }, words: WALK },
    { set: { flap: 0.3, mood: "flying" }, words: FLY },
    { set: { mood: "feeding" }, words: FEED },
    { set: { stage: "pupa" }, words: "metamorphosis life cycle" },
    { set: { hop: 0.5 }, words: "hop hopping jump jumping leap leaping" },
    {
      set: { chirp: 0.3 },
      words: "chirp chirping sing singing song stridulation noise",
    },
    {
      set: { glow: 0.5 },
      words:
        "glow glowing light lighting flash flashing blink blinking bioluminescence",
    },
    {
      set: { strike: 0.4 },
      words: "strike striking catch catching grab grabbing hunt hunting",
    },
    {
      set: { sap: 0.6, stem: true },
      words: "drink drinking suck sucking honeydew sap",
    },
    {
      set: { squeeze: 0.5, gap: true },
      words: "squeeze squeezing flatten crack cracks crevice",
    },
    {
      set: { honey: 0.6, colony: true, close: "honey" },
      words: "honey nectar comb hive colony",
    },
    {
      set: { lay: 0.8, colony: true, close: "lay" },
      words: "lay laying eggs queen",
    },
    {
      set: { treat: 1.5, home: true },
      words: "treat treating treatment infest infestation emerge emerging",
    },
  ],
  Arachnid: [
    { set: { stride: 0.3 }, words: WALK },
    { set: { spin: 0.5, web: true }, words: "spin spinning weaving" },
  ],
  Cetacean: [
    { set: { swim: 0.3 }, words: SWIM },
    { set: { blow: 0.3 }, words: "breathe breathing blow spout spouting" },
    { set: { call: 0.3 }, words: "echolocation calling hunting" },
  ],
  Chelonian: [
    { set: { stride: 0.3 }, words: WALK },
    { set: { stroke: 0.3, mood: "swimming" }, words: SWIM },
    { set: { mood: "withdrawn" }, words: "withdraw withdrawing hiding" },
    { set: { stage: "hatching" }, words: "hatch hatching life cycle" },
  ],
  Anuran: [
    { set: { hop: 0.5 }, words: "hop hopping jump jumping leap leaping" },
    { set: { swim: 0.3, mood: "swimming" }, words: SWIM },
    {
      set: { call: 0.3, mood: "calling" },
      words: "call calling croak croaking",
    },
    { set: { stage: "tadpole" }, words: "tadpole metamorphosis life cycle" },
    { set: { shoot: 0.3 }, words: "shoot shooting striking hunting" },
  ],
  Primate: [
    { set: { stride: 0.3 }, words: WALK },
    {
      set: { beat: 0.3, pose: "upright", mood: "display" },
      words: "beat beating drumming",
    },
    { set: { pose: "hang" }, words: "hang hanging" },
    { set: { pose: "climb" }, words: "climb climbing" },
  ],
  Cephalopod: [
    { set: { jet: 0.45 }, words: `jet propulsion ${SWIM}` },
    { set: { crawl: 0.3 }, words: "crawl crawling" },
    { set: { swim: 0.3 }, words: SWIM },
    { set: { strike: 0.4 }, words: "strike striking hunting" },
    { set: { camouflage: 1 }, words: "camouflage" },
    { set: { ink: 0.8 }, words: "ink inking escape" },
  ],
  Crustacean: [
    { set: { stride: 0.3 }, words: WALK },
    { set: { sidle: 0.3 }, words: "walk walking sideways" },
    { set: { swim: 0.3 }, words: SWIM },
    { set: { flip: 0.3 }, words: "flip flipping escape" },
    {
      set: { molt: 0.5, view: "above" },
      words:
        "molt molts molting moult moulting shed sheds shedding ecdysis grow grows growing soft",
    },
    {
      set: { molt: 0.5 },
      words:
        "molt molts molting moult moulting shed sheds shedding ecdysis grow grows growing soft",
    },
    { set: { mood: "feeding" }, words: FEED },
  ],
  Cnidarian: [
    { set: { pulse: 0.3 }, words: `pulse pulsing ${SWIM}` },
    { set: { feed: 0.3 }, words: FEED },
    { set: { contract: 0.3 }, words: "contract contracting" },
    {
      set: { sting: 2, close: "stingingCell" },
      words: "sting stinging fire firing",
    },
    {
      set: { stage: "strobila" },
      words: "metamorphosis life cycle stage stages strobilation",
    },
  ],
  Annelid: [
    { set: { crawl: 0.3 }, words: "crawl crawling peristalsis" },
    { set: { loop: 0.3 }, words: "loop looping inching crawling" },
    { set: { swim: 0.3 }, words: SWIM },
    { set: { irrigate: 0.3 }, words: "irrigate irrigating pumping" },
    { set: { retract: 0.3 }, words: "retract retracting hiding" },
    {
      set: { feed: 0.5 },
      words: `${FEED} suck sucking bite bites biting bloodsucking`,
    },
    {
      set: { burrow: 0.5 },
      words: "burrow burrowing dig digging",
    },
  ],
  Gastropod: [
    { set: { glide: 0.3 }, words: "glide gliding crawl crawling" },
    { set: { withdraw: 0.3 }, words: "withdraw withdrawing hiding" },
    { set: { retract: 0.3 }, words: "retract retracting" },
  ],
  Bivalve: [
    { set: { close: 0.3 }, words: "close closing shut" },
    { set: { dig: 0.3 }, words: "dig digging burrow burrowing" },
    { set: { swim: 0.3 }, words: SWIM },
  ],
  Echinoderm: [
    { set: { crawl: 0.3 }, words: "crawl crawling creeping" },
    { set: { chew: 0.3, view: "below" }, words: `chew chewing ${FEED}` },
    { set: { feed: 0.3 }, words: FEED },
    { set: { mood: "feeding" }, words: FEED },
    { set: { eviscerate: 1 }, words: "eviscerate evisceration defense" },
  ],
  Bat: [
    { set: { flap: 0.3 }, words: FLY },
    {
      set: { call: 0.5, prey: 3 },
      when: { clicks: undefined },
      words: "echolocation calling hunting",
    },
    // A fruit bat's clicks find its way, and it hunts nothing (bat.ts).
    {
      set: { call: 0.5 },
      when: { clicks: true },
      words: "echolocation calling",
    },
    // A bat sleeps where it roosts, hanging as it is drawn.
    {
      set: { mood: "roosting", view: "side" },
      words: "roosting hanging sleep sleeps sleeping",
    },
  ],
  Salamander: [
    { set: { stride: 0.3 }, words: WALK },
    { set: { swim: 0.3, mood: "swimming" }, words: SWIM },
    { set: { metamorphose: 0.5 }, words: "metamorphosis" },
    {
      set: { regrow: 0.6 },
      words:
        "regrow regrows regrowing regenerate regenerates regenerating regeneration grow back grows back",
    },
    {
      set: { stage: "larva" },
      words: "larva metamorphosis life cycle hatch hatching",
    },
  ],
  Myriapod: [
    { set: { crawl: 0.3 }, words: `${WALK} crawl crawling` },
    { set: { coil: 1 }, words: "coil coiling curling" },
  ],
  Tardigrade: [
    { set: { walk: 0.3 }, words: WALK },
    {
      set: { dry: 1 },
      words:
        "dry dries drying desiccate desiccation shrivel tun survive survives surviving revive cryptobiosis anhydrobiosis",
    },
  ],
  Flatworm: [
    {
      set: { regrow: 0.5 },
      words:
        "regrow regrows regrowing regenerate regenerates regenerating regeneration grow back grows back cut cuts cutting",
    },
    {
      set: { shed: 0.5 },
      words:
        "shed sheds shedding break off breaks off breaking off detach detaches drop off",
    },
  ],
  Tick: [
    {
      set: { engorge: 0.5 },
      words:
        "engorge engorges engorged engorging swell swells swelling feed feeds feeding fill fills full",
    },
    {
      set: { remove: 0.5, view: "bite" },
      words: "remove removes removing pull pulls pulling tweezers",
    },
    {
      set: { mood: "questing", view: "side" },
      words: "quest quests questing grab grabs",
    },
  ],
  SeaOtter: [
    {
      set: { crack: 1 },
      words: "crack cracks cracking pound pounds pounding tool tools",
    },
  ],
  HermitCrab: [
    {
      set: { withdraw: 1 },
      words: "withdraw withdraws withdrawing retract retracts retreat",
    },
    {
      set: { change: 1 },
      words: "change changes changing swap swaps swapping",
    },
  ],
  Isopod: [
    {
      set: { curl: 1 },
      words:
        "curl curls curling roll rolls rolling rolled ball conglobate conglobation",
    },
  ],
  Marsupial: [
    {
      set: { hop: 0.5, mood: "hopping" },
      words: "hop hopping jump jumping leap leaping",
    },
    { set: { walk: 0.3, mood: "grazing" }, words: WALK },
    { set: { walk: 0.3, mood: "walking" }, words: WALK },
  ],
  Pinniped: [
    {
      set: { stride: 0.3 },
      when: { hind: "turned" },
      words: WALK,
    },
    {
      set: { stride: 0.3 },
      when: { hind: "trailing" },
      words: "hitch hitching crawl crawling",
    },
    { set: { swim: 0.3, pose: "swim" }, words: SWIM },
  ],
  Syngnathid: [
    { set: { swim: 0.3 }, words: SWIM },
    { set: { strike: 0.3 }, words: `strike striking ${FEED}` },
    { set: { brood: 0.5, sex: "male" }, words: "brood brooding pregnancy" },
  ],
  Monotreme: [
    { set: { stride: 0.3 }, words: WALK },
    { set: { swim: 0.3, mood: "swimming" }, words: SWIM },
    {
      set: { sweep: 0.3, mood: "swimming" },
      words: "hunting electroreception",
    },
    { set: { feed: 0.4 }, words: `${FEED} licking` },
    { set: { lay: 0.5, sex: "female" }, words: "laying incubation" },
  ],
  Sponge: [{ set: { flow: 0.3 }, words: "pump pumping filter feeding" }],
  Coral: [
    { set: { bleach: 1 }, words: "bleach bleaching" },
    { set: { mood: "night" }, words: FEED },
  ],
  Plant: [
    { set: { grow: 3 }, words: "grow growing growth life cycle" },
    { set: { organ: "seed", grow: 3 }, words: "germinate germination sprout" },
    { set: { wilt: 1 }, words: "wilt wilting droop drooping" },
    { set: { season: "autumn" }, words: "autumn fall turn change color" },
    { set: { catch: 3 }, words: "catch catching trapping" },
    {
      set: { scatter: 2 },
      words: "scatter scattering disperse dispersal blow blowing",
    },
    {
      set: { runner: 3, roots: true },
      words: "runner runners spread spreading clone cloning",
    },
    {
      set: { grow: 1.5, organ: "fruit", section: true },
      words: "develop developing development ripen ripening form forming",
    },
    {
      set: { pollen: 4, organ: "fruit", section: true },
      words: "pollinate pollination fertilize fertilization",
    },
    {
      set: { pollen: 1, organ: "flower" },
      words:
        "pollinate pollination pollinated pollinating pollinator pollinators",
    },
    {
      set: { scent: 0.5, organ: "flower" },
      words: "smell smells scent scents fragrance fragrant",
    },
    {
      set: { nitrogenShort: 1 },
      words: "nitrogen deficiency deficient yellow yellowing chlorosis",
    },
    {
      set: { ironShort: 1 },
      words: "iron deficiency deficient yellow yellowing chlorosis interveinal",
    },
    {
      set: { waterlogged: 1 },
      words:
        "overwatering overwatered overwater waterlogged waterlogging soggy yellow yellowing",
    },
    {
      set: { light: 1, organ: "apex" },
      words:
        "phototropism phototropic bend bends bending lean leaning toward auxin",
    },
    {
      set: { prune: 2, organ: "apex" },
      words:
        "prune pruning pruned cut cutting trim trimming pinch pinching branch branching bushy bushier dominance side bud buds auxin",
    },
    {
      set: { water: 0.5 },
      words:
        "transpire transpiration rise take up absorb absorbing absorption uptake drink drinking evaporate evaporation cohesion tension",
    },
    {
      set: { stomata: 0, organ: "stoma" },
      words: "open opening close closing",
    },
  ],
  Dinosaur: [{ set: { stride: 0.3 }, words: WALK }],
  Cell: [
    ...(Object.keys(DIVISION) as CellForm[]).map((form) => ({
      set: { divide: 2 },
      when: { form, division: undefined },
      // One cell become two is what "multiply" means of cells.
      words: `divide dividing multiply multiplies cell division cycle ${DIVISION[form]!.called}`,
    })),
    {
      set: { divide: 2 },
      when: { division: "meiosis" },
      // Not "divide", for how cells divide is mitosis: one goes through this once.
      words: `cell division ${MEIOSIS.called}`,
    },
    { set: { swim: 0.3 }, words: SWIM },
    { set: { crawl: 0.3 }, words: "crawl crawling creeping" },
    { set: { pump: 0.4 }, words: "pump pumping osmoregulation" },
    { set: { feed: 0.4 }, words: `${FEED} phagocytosis` },
    {
      set: { signal: 3 },
      words:
        "signal signals signaling carry send nerve impulse action potential conduct conduction saltatory fire firing",
    },
    {
      set: { release: 2 },
      words:
        "release releasing neurotransmission synaptic transmission transmit communicate exocytosis",
    },
    {
      set: { engulf: 2 },
      words: `engulf engulfing phagocytosis phagocytize swallow ingest ${FEED}`,
    },
    {
      set: { dark: 1 },
      when: { form: "flagellate" },
      words: `dark darkness light sunlight photosynthesis photosynthesize mixotroph mixotrophic mixotrophy autotroph heterotroph osmotrophy ${FEED}`,
    },
    // By what becomes of the cell: "osmosis" alone is the membrane's, which
    // shows why the water moves.
    {
      set: { osmosis: -1 },
      when: { form: "disk" },
      words:
        "salt salty hypertonic saline shrink shrinking shrivel crenate crenation crenated echinocyte lose losing water",
    },
    {
      set: { osmosis: 2 },
      when: { form: "disk" },
      words:
        "fresh distilled pure hypotonic water swell swelling burst bursting lyse lysis hemolysis",
    },
    {
      set: { osmosis: -1 },
      when: { form: "walled" },
      words:
        "wilt wilting limp flaccid turgid turgor pressure lose losing water",
    },
    {
      set: { osmosis: -2 },
      when: { form: "walled" },
      words:
        "salt salty hypertonic shrink shrinking plasmolysis plasmolyze plasmolyzed fertilizer burn burns",
    },
  ],
  MuscleFiber: [
    {
      set: { contract: 1.6 },
      words:
        "contract contracting contraction muscle muscles muscular shorten sliding filament flex relax",
    },
  ],
  // A sheet of cells stands still as drawn.
  Epithelium: [],
  Membrane: [
    {
      set: { diffuse: 0.5 },
      words:
        "diffuse diffuses diffusion passive transport gradient permeable permeability",
    },
    {
      set: { osmosis: 1 },
      words: "osmosis osmotic hypotonic hypertonic tonicity water swell shrink",
    },
    {
      set: { drift: 3.5 },
      words: "drift drifting fluid fluidity mosaic",
    },
    {
      set: { flow: 0.5 },
      words:
        "open opens opening gated flow facilitated diffusion passive transport",
    },
    {
      set: { carry: 0.5 },
      words: "carry carries facilitated diffusion passive transport uptake",
    },
    {
      set: { pump: 0.45 },
      words: "pump pumps pumping active transport energy atp",
    },
    {
      set: { cotransport: 0.5 },
      words:
        "cotransport symport secondary active transport absorb absorption uptake",
    },
  ],
  Dna: [
    { set: { unwind: 0.5 }, words: "unwind unwinds unwinding untwist ladder" },
    {
      set: { copy: 0.45 },
      words:
        "copy copies copying replicate replicates replicating replication duplicate",
    },
    {
      set: { read: 0.5 },
      words:
        "read reads reading transcribe transcribes transcribing transcription expression",
    },
  ],
  Pcr: [
    {
      set: { step: 3 },
      words:
        "copy copies copying amplify amplifies amplification cycle cycles heat heats heating cool cools cooling denature denaturation anneal annealing extend extension",
    },
  ],
  Ribosome: [
    {
      set: { translate: 2.5 },
      words:
        "translate translates translating translation synthesis build builds building make makes making",
    },
    {
      // The sickle cell's letter, in the seventh codon.
      set: { sequence: "AUG GUG CAU CUG ACU CCU GUG GAG UAA" },
      words: "mutation mutations mutate mutates mutated mutant",
    },
  ],
  Chromatin: [
    {
      set: { pack: 1 },
      words:
        "pack packs packed packing package packaged packaging wind winds wound wrap wraps wrapped coil coils coiled fold folded fit fits long",
    },
    {
      set: { pack: 7 },
      words: "condense condenses condensed condensing",
    },
  ],
  OpenChromatin: [
    {
      set: { open: 3 },
      words:
        "open opens opened opening loosen loosens unpack unpacks acetylate acetylation remodel remodeling epigenetic epigenetics express expressed expression activate activated activation",
    },
  ],
  Telomere: [
    {
      set: { copy: 3 },
      words: "copy copies copied copying replicate replication lose loses lost",
    },
    {
      set: { extend: 2 },
      words:
        "extend extends extension lengthen lengthens telomerase rebuild restore",
    },
    {
      set: { divisions: 50 },
      words:
        "shorten shortens shortening shorter short divide divides divisions age ages aging ageing",
    },
  ],
  Antibody: [
    { set: { bind: 1 }, words: "bind binds binding neutralize attach hold" },
    { set: { class: "IgM" }, words: "IgM pentamer" },
  ],
  ImmuneResponse: [
    {
      set: { respond: 3 },
      words:
        "respond responds response immune immunity remember remembers memory protect fight fights",
    },
    {
      set: { first: "vaccine", respond: 1 },
      words:
        "vaccine vaccines vaccinate vaccinated vaccination immunize immunization shot shots booster boosters",
    },
  ],
  KillerTCell: [
    {
      set: { kill: 3 },
      words:
        "kill kills killing attack attacks destroy apoptosis die dies death",
    },
  ],
  Plasmodium: [
    {
      set: { infect: 3 },
      words:
        "infect infects infection invade invades invasion enter enters burst bursts multiply multiplies",
    },
  ],
  Respiration: [
    {
      set: { respire: 2.5 },
      words:
        "respire respiration respiring energy burn burning food Krebs cycle oxidize",
    },
    {
      set: { respire: 2.5, view: "membrane" },
      words:
        "electron transport chain oxidative phosphorylation chemiosmosis proton pump gradient",
    },
  ],
  Enzyme: [
    {
      set: { react: 1.5 },
      words:
        "react reaction catalyze catalysis catalyst bind binding fit induced lock key split digest used",
    },
    {
      set: { heat: 0.7 },
      words: "heat hot denature denatured denaturation unfold",
    },
    {
      set: { inhibit: 1, inhibitor: "competitive" },
      words:
        "inhibit inhibition inhibitors competitive noncompetitive allosteric block",
    },
  ],
  Clot: [
    {
      set: { clot: 3 },
      words:
        "clot clotting coagulate coagulation stop bleeding bleed scab heal hemostasis dissolve",
    },
    {
      set: { hemophilia: true, clot: 3 },
      words: "hemophilia hemophiliac bleeding disorder factor",
    },
    {
      set: { wall: "unbroken", clot: 3 },
      words: "thrombosis thrombus block vein artery",
    },
  ],
  InsulinUptake: [
    {
      set: { uptake: 3 },
      words:
        "insulin sugar glucose uptake absorb GLUT4 transporter carrier vesicle signal receptor",
    },
    {
      set: { diabetes: "type1", uptake: 3 },
      words: "diabetes diabetic type 1 type1 type 2 type2 resistance resistant",
    },
  ],
  Allergy: [
    {
      set: { allergy: 5 },
      words:
        "allergy allergic allergen pollen hay fever sneeze itch hives histamine mast sensitize sensitization react reaction IgE",
    },
    {
      set: { allergic: false, allergy: 5 },
      words: "not allergic tolerate tolerance",
    },
  ],
  Vaccination: [
    {
      set: { vaccinate: 5 },
      words:
        "vaccinate vaccination immunize immunization booster boosters memory remember wane waning prevent prevents prevention",
    },
    {
      set: { vaccinate: 5, vaccinated: false },
      words: "unvaccinated never vaccinated",
    },
  ],
  HerdImmunity: [
    {
      set: { spread: 3 },
      words:
        "spread spreads pass passed transmit transmission protect protects reach",
    },
  ],
  Antibiotic: [
    {
      set: { act: 4 },
      words: "kill kills act acts treat treats cure cures burst bursts",
    },
    {
      set: { act: 4, drug: "tetracycline" },
      words: "inhibit inhibits",
    },
  ],
  AntibioticResistance: [
    {
      set: { course: 4 },
      words:
        "resist resists resistant resistance evolve evolves select selection survive survives",
    },
    {
      set: { course: 4, stopped: true },
      words: "finish finishing stop stopping early",
    },
  ],
  Fever: [
    {
      set: { fever: 5 },
      words: "shiver shivers shivering sweat sweats sweating",
    },
  ],
  Healing: [
    { set: { heal: 5 }, words: "heal heals healing scar scars scarring" },
  ],
  BloodTypes: [{ set: { layers: 3 }, words: "positive negative plus minus" }],
  Transfusion: [
    {
      set: { transfuse: 4 },
      words: "wrong mismatch mismatched incompatible clump clumps clumping",
    },
    {
      set: { transfuse: 1, donor: "O-" },
      words: "give given gives donate donates donating anyone everyone",
    },
  ],
  RhPregnancy: [
    { set: { course: 5 }, words: "second risk" },
    { set: { course: 1, injection: true }, words: "injection shot prevent" },
  ],
  Atherosclerosis: [
    { set: { clog: 3 }, words: "clog clogs clogged clogging build builds" },
    { set: { clog: 4 }, words: "rupture ruptures ruptured breaking breaks" },
    { set: { clog: 5 }, words: "block blocks blocked blocking blockage" },
    { set: { clog: 6 }, words: "attack infarction dying" },
    { set: { clog: 6, feeds: "brain" }, words: "stroke strokes" },
    {
      set: { narrow: true, clog: 3 },
      words: "narrow narrows narrowed narrowing",
    },
    { set: { effort: 1, narrow: true, clog: 3 }, words: "angina" },
    { set: { stent: 3, clog: 5 }, words: "stent stents stenting angioplasty" },
    { set: { clog: 3, statin: true }, words: "statin statins" },
  ],
  Cancer: [
    // Its cells go on dividing where a healthy one would stop.
    { set: { grow: 3 }, words: "dividing" },
    { set: { grow: 4 }, words: "invade invades invading invasive malignant" },
    { set: { grow: 5 }, words: "angiogenesis" },
    {
      set: { grow: 7 },
      words: "metastasis metastasize metastatic spread spreads spreading",
    },
    { set: { benign: true, grow: 5 }, words: "benign" },
  ],
  Chemotherapy: [
    { set: { treat: 2 }, words: "treat treats treated treatment" },
    { set: { treat: 4 }, words: "recover recovers regrow regrows" },
  ],
  Inheritance: [
    { set: { cross: 3 }, words: "inherit inherits inherited" },
    { set: { cross: 1 }, words: "segregate segregates segregation" },
    { set: { cross: 4 }, words: "chance chances odds" },
    { set: { cross: 3, on: "X" }, words: "sex-linked x-linked" },
    {
      set: { cross: 1, nondisjunction: "mother", gene: false },
      words: "nondisjunction",
    },
  ],
  DrugReceptor: [
    {
      set: { drug: "antagonist" },
      words: "blocker blockers antagonist antagonists antagonize",
    },
    {
      set: { drug: "agonist", signal: false },
      words: "agonist agonists mimic mimics",
    },
    { set: { dose: 7, drug: "antagonist" }, words: "dose doses dosage" },
  ],
  Immunotherapy: [
    { set: { free: 1 }, words: "evade evades hide hides" },
    { set: { free: 2 }, words: "unblock unblocks" },
  ],
  MuscleRepair: [
    {
      set: { train: 5 },
      words:
        "exercise exercises exercising workout training lifting weightlifting",
    },
  ],
  Photosynthesis: [
    {
      set: { make: 4 },
      words: "making forming photosynthesis photosynthesize",
    },
    {
      set: { view: "chloroplast", make: 2 },
      words: "split splitting photolysis reactions",
    },
  ],
  Gill: [
    {
      set: { breathe: 1 },
      // "Breathing" is left to the body's own airways, which are asked
      // for by it: "a breathing tube".
      words: "breathe breathes pump pumping gulp",
    },
    {
      set: { exchange: 2 },
      // "Diffusion" is left to the membrane, which shows it by itself.
      words: "exchange exchanging countercurrent",
    },
    {
      set: { flow: "same" },
      words: "concurrent cocurrent countercurrent flow flowing opposite",
    },
  ],
  Ear: [
    {
      set: { sound: 6 },
      words:
        "hear hears hearing heard listen listens listening sound sounds travel travels traveling vibrate vibrates vibrating",
    },
    {
      set: { uncoil: 1, sound: 6 },
      words:
        "uncoil uncoils uncoiled unroll unrolled note notes pitch high low",
    },
  ],
  Tooth: [
    {
      set: { decay: 4 },
      words:
        "decay decays decaying rot rots rotting hurt hurts hurting ache aches",
    },
    {
      set: { treat: 4, decay: 4 },
      words: "treat treats treated treatment fill fills filling filled",
    },
  ],
  Skin: [
    {
      set: { rise: 2 },
      words:
        "rise rises rising renew renews renewing renewal flake flakes flaking",
    },
    {
      set: { burn: 4 },
      words: "burn burns burned burnt scald scalds scalded hurt hurts",
    },
    {
      set: { ink: 3 },
      words: "tattoo tattoos tattooed tattooing permanent blur blurs blurred",
    },
  ],
  Endometriosis: [],
  EarInfection: [],
  MenstrualCycle: [
    {
      set: { day: 2 },
      words:
        "menstruate menstruates menstruation bleed bleeds bleeding shed sheds shedding",
    },
    {
      set: { day: 13 },
      words: "thicken thickens thickening ripen ripens ripening",
    },
    {
      set: { day: 14.4 },
      words: "ovulate ovulates ovulation ovulating release releases released",
    },
    { set: { day: 21 }, words: "luteal" },
  ],
  Pregnancy: [
    {
      set: { week: 40 },
      words: "grow grows growing growth develop develops developing",
    },
    // The head dropped into the pelvis, which it does from 36 to 38 weeks.
    {
      set: { week: 38 },
      words:
        "drop drops dropped dropping engage engages engaged engagement lightening",
    },
  ],
  Scanner: [
    { set: { turn: 0.3 }, words: "turn turns turning rotate rotates rotating" },
    { set: { spin: 1.5 }, words: "pulse pulses" },
    { set: { spin: 2.4 }, words: "signal relax relaxes relaxation" },
  ],
  CambrianExplosion: [
    { set: { course: 3 }, words: "sudden suddenly burst radiation diversify" },
    { set: { course: 4 }, words: "Burgess Shale" },
  ],
  Oxygenation: [
    { set: { course: 1 }, words: "rust rusted rusting" },
    { set: { course: 2 }, words: "rise rising rose" },
  ],
  MassExtinctions: [
    { set: { course: 3 }, words: "Great Dying Siberian Traps" },
    { set: { course: 6 }, words: "recover recovers recovered recovery" },
  ],
  GeneticDrift: [],
  NaturalSelection: [
    {
      set: { course: 1 },
      words:
        "select selects selected selection survive survives survived die died",
    },
    { set: { course: 2 }, words: "inherit inherits inherited offspring" },
  ],
  EyeEvolution: [
    { set: { course: 1 }, words: "fold folds folding" },
    { set: { course: 2, pupil: 1 }, words: "narrow narrows narrowing" },
  ],
  CoralReef: [
    { set: { course: 2 }, words: "bud buds budding" },
    { set: { course: 3 }, words: "cement cements cementing" },
    {
      set: { course: 5 },
      words: "sink sinks sinking sank subside subsides subsidence",
    },
  ],
  Speciation: [
    { set: { course: 2 }, words: "split splits splitting" },
    { set: { course: 5 }, words: "diverge diverges diverging" },
    { set: { course: 6 }, words: "interbreed interbreeds interbreeding" },
  ],
  TreeOfLife: [],
  Homology: [
    { set: { course: 6 }, words: "match matches matching" },
    { set: { course: 7 }, words: "inherit inherits inheriting" },
    { set: { compare: "wings" }, words: "contrast contrasts contrasting" },
  ],
  Atp: [
    {
      set: { course: 2 },
      words: "split splits release releases hydrolyze",
    },
    {
      set: { course: 3 },
      words: "recharge recharges recharged charge charges charged",
    },
  ],
  BabyTeeth: [
    { set: { course: 1 }, words: "dissolve dissolves dissolving" },
    { set: { course: 2 }, words: "wobble wobbles wobbling wiggle wiggles" },
    { set: { course: 4 }, words: "erupt erupts erupting" },
  ],
  Decompression: [
    { set: { course: 1 }, words: "descend descends descending" },
    { set: { course: 3 }, words: "ascend ascends ascending" },
    { set: { course: 6 }, words: "recompress recompresses recompressing" },
  ],
  Succession: [
    { set: { course: 1 }, words: "retreat retreats retreating" },
    { set: { course: 2 }, words: "colonize colonizes colonizing" },
  ],
  Compost: [
    { set: { course: 2 }, words: "heat heats heating" },
    { set: { course: 3 }, words: "shrink shrinks shrinking" },
    { set: { course: 5 }, words: "rot rots rotting rotted" },
  ],
  CarbonCycle: [
    { set: { course: 1 }, words: "absorb absorbs absorbed absorbing" },
    {
      set: { course: 2 },
      words: "eat eats eaten decay decays decaying decompose decomposes",
    },
    { set: { course: 3 }, words: "respire respires release releases" },
    { set: { course: 4 }, words: "dissolve dissolves dissolved dissolving" },
    { set: { course: 5 }, words: "bury buried burial erupt erupts" },
    {
      set: { course: 6 },
      words: "emit emits emitted emissions",
    },
  ],
  NitrogenCycle: [
    { set: { course: 1 }, words: "fix fixes fixed fixing fixation" },
    { set: { course: 3 }, words: "decay decays decompose ammonification" },
    { set: { course: 4 }, words: "nitrify nitrifies nitrification" },
    { set: { course: 5 }, words: "denitrify denitrifies denitrification" },
    { set: { course: 6 }, words: "fertilize fertilized Haber Bosch" },
  ],
  AntTrail: [
    { set: { time: 1 }, words: "search searches searching scout scouts" },
    {
      set: { time: 12 },
      words: "follow follows following forage forages foraging",
    },
    {
      set: { gone: 20, time: 30 },
      words: "fade fades fading evaporate evaporates",
    },
    {
      set: { ways: 2, time: 15 },
      words: "shorter shortest path paths choose chooses",
    },
  ],
  Cloning: [
    { set: { course: 2 }, words: "enucleate enucleated enucleation" },
    { set: { course: 4 }, words: "fuse fuses fused fusion" },
    { set: { course: 6 }, words: "implant implanted transfer transferred" },
  ],
  ReflexArc: [
    { set: { course: 4 }, words: "withdraw withdraws withdrawn withdrawal" },
    { set: { course: 5 }, words: "flinch flinches flinched recoil recoils" },
  ],
  Taste: [
    { set: { course: 4 }, words: "taste tastes tasted tasting" },
    { set: { course: 6 }, words: "savor savors savored savoring" },
  ],
  Sneeze: [{ set: { course: 4 }, words: "sneeze sneezes sneezed sneezing" }],
  Hiccup: [
    { set: { course: 3 }, words: "hiccup hiccups hiccupped hiccupping" },
  ],
  Digestion: [
    {
      set: { course: 7 },
      words: "digest digests digested digesting",
    },
  ],
  Placenta: [
    {
      set: { course: 4 },
      words:
        "exchange exchanges exchanged exchanging cross crosses crossed crossing",
    },
  ],
  Smell: [
    { set: { course: 3 }, words: "sniff sniffs sniffed sniffing" },
    { set: { course: 5 }, words: "smell smells smelled smelling" },
  ],
  // "Breathe" is the chest's cut true to life, which moves as it does.
  OneBreath: [
    { set: { course: 2 }, words: "inhale inhales inhaled inhaling" },
    { set: { course: 4 }, words: "exhale exhales exhaled exhaling" },
  ],
  // What it counts is a number, asked for by its name.
  GlycatedHemoglobin: [],
  HemoglobinOxygen: [],
  SickleCell: [],
  // It cleans the blood from "course" 3 on.
  Dialysis: [{ set: { course: 4 }, words: "clean cleans cleaned cleaning" }],
  // Its struts thin on the way to "course" 4.
  Osteoporosis: [{ set: { course: 4 }, words: "thin thins thinning thinner" }],
  FattyLiver: [],
  Ivf: [],
  Migraine: [],
  Concussion: [],
  Parkinsons: [],
  Sepsis: [],
  BloodSugarBalance: [
    { set: { course: 3 }, words: "insulin meal eat eating" },
    { set: { course: 5 }, words: "glucagon fasting" },
  ],
  Cough: [{ set: { course: 4 }, words: "cough coughs coughed coughing" }],
  // Its division is Cell's, which "divide" and "mitosis" find.
  CellCycle: [],
  // The hearts cut true to life pump too, and stay first for "pump".
  BeatingHeart: [
    { set: { course: 3 }, words: "beat beats beating heartbeat heartbeats" },
  ],
  HighBloodPressure: [],
  Pacemaker: [],
  Colonoscopy: [],
  RadiationTherapy: [],
  Alzheimers: [],
  Memory: [],
  NeuromuscularJunction: [],
  FrankStarling: [],
  StomachAcid: [],
  Glaucoma: [],
  RheumatoidArthritis: [],
  Biopsy: [],
  Spirometry: [],
  VentilationPerfusion: [],
  Gastrulation: [],
  Complement: [],
  WesternBlot: [],
  ApoptosisPathways: [],
  LoopOfHenle: [],
  Gluconeogenesis: [],
  LeftRight: [],
  ToothDecay: [],
  BodyIron: [],
  Pneumonia: [],
  Eczema: [],
  Fermentation: [],
  Ketosis: [],
  AutoimmuneDisease: [],
  CeliacDisease: [],
  AtrialFibrillation: [],
  MultipleSclerosis: [],
  CysticFibrosis: [],
  Stroke: [],
  GutBrain: [],
  KidneyStone: [],
  Gallstones: [],
  Appendicitis: [],
  Splicing: [],
  LacOperon: [],
  SleepApnea: [],
  Cataract: [],
  GramStain: [],
  KneeOsteoarthritis: [],
  KneeInjuries: [],
  EnzymeAction: [],
  CardiacArrest: [],
  WaterCycle: [],
  FoodWeb: [],
  Mimicry: [],
  Symbiosis: [],
  Biomes: [],
  CollapsedLung: [],
  Hernia: [],
  PredatorPrey: [],
  PopulationGrowth: [],
  Climate: [],
  Storms: [],
  Electricity: [],
  Magnetism: [],
  Machines: [],
  Osmosis: [{ set: { shows: "beside", step: 1 }, words: "diffusion compare" }],
  GelElectrophoresis: [],
  Epidemic: [],
  BackPain: [],
  Seizures: [],
  Depression: [],
  Menopause: [],
  Copd: [],
  Seasons: [],
  Plates: [],
  Volcano: [],
  Moon: [],
  Rocks: [],
  SolarSystem: [],
  EarthHistory: [],
  Stars: [],
  Forces: [],
  Light: [],
  Heat: [],
  Atoms: [],
  SoundWaves: [],
  Cosmos: [],
  Reactions: [],
  Endocytosis: [],
  Heartworm: [
    { set: { course: 1 }, words: "bite bites bitten biting" },
    { set: { course: 4 }, words: "mature matures molt molts" },
    { set: { course: 6 }, words: "prevent prevents prevention preventive" },
  ],
  Migration: [
    { set: { along: 0.5 }, words: "migrate migrates migrating" },
    {
      set: { course: 2 },
      words: "navigate navigates navigating navigation orient orientation",
    },
  ],
  Sleep: [
    // The night's last REM, where its waves are picked out.
    { set: { hour: 7.6 }, words: "dream dreams dreaming dreamed" },
  ],
  Airway: [
    {
      set: { asthma: 2 },
      words:
        "asthma attack attacks tighten tightens tightening narrow narrows narrowing squeeze squeezes",
    },
    {
      set: { asthma: 3 },
      words:
        "inhaler inhalers reliever bronchodilator relax relaxes relaxing reopen reopens",
    },
    {
      set: { asthma: 4 },
      words: "inhaler inhalers preventer steroid steroids corticosteroid calms",
    },
    {
      set: { copd: 1 },
      words: "copd bronchitis mucus phlegm clog clogs clogged",
    },
    {
      set: { copd: 2 },
      words: "emphysema destroys destroyed",
    },
    {
      set: { copd: 3 },
      words: "copd emphysema inhaler inhalers bronchodilator",
    },
  ],
  Balance: [
    {
      set: { spin: 1 },
      words:
        "balance balances balancing turn turns turning turned spin spins spinning spun rotate rotates rotating rotation",
    },
    {
      set: { spin: 3 },
      words: "stop stops stopping stopped dizzy dizziness vertigo",
    },
  ],
  LooseCrystals: [
    {
      set: { lie: 2 },
      words:
        "lie lies lying lay roll rolls rolling spin spins spinning sit sits sitting dizzy dizziness vertigo",
    },
  ],
  GasExchange: [
    {
      set: { exchange: 2 },
      words:
        "exchange exchanges exchanging breathe breathes breathing respiration pass passes passing",
    },
  ],
  // Only one whose barbs hook together has a vane to zip.
  Feather: [
    {
      set: { zip: 1 },
      words:
        "zip zipping zipped unzip unzipping hook hooking hold together split preen preening",
    },
  ],
  Virus: [
    {
      set: { infect: 3 },
      words:
        "infect infects infecting infection attach attachment enter entry replicate replication reproduce copy copies copying assembly release",
    },
    // A helical capsid builds itself round its RNA.
    {
      set: { assemble: 0.5 },
      words: "assemble assembles assembling assembly build builds itself",
    },
    // Each with an envelope takes it from a membrane, budding through it.
    {
      set: { infect: 3 },
      when: { form: "enveloped" },
      words: "bud budding",
    },
    // A phage's way in, and the cycle it is the textbooks' example of.
    {
      set: { infect: 2 },
      when: { form: "phage" },
      words: "inject injects injecting injection lytic lysis cycle burst",
    },
    // Only a phage whose DNA joins its cell's has as many steps.
    {
      set: { infect: 5 },
      words:
        "lysogenic lysogeny temperate dormant latent integrate integrates integration induction wake wakes",
    },
  ],
  Fungus: [
    { set: { grow: 2 }, words: "grow growing growth" },
    {
      set: { release: 0.4 },
      words: "release releasing spread spreading dispersal reproduction",
    },
    {
      set: { feed: 0.5 },
      words: `${FEED} digest digesting digestion decompose decomposing decomposition`,
    },
    {
      set: { exchange: 0.4 },
      words: "exchange exchanging trade trading symbiosis",
    },
  ],
};

/**
 * The motions of its plan a build takes, as indices into PLAN_MOTIONS's
 * list for the plan: those its component draws, and draws otherwise than
 * without them. A bird that can't fly refuses the pose, and a snake with
 * no rattle has nothing to shake. `ctx` is what the component's render
 * reads of a context, as for `speciesParts`.
 */
export function motionsOf(
  plan: string,
  comp: Pick<ComponentSpec<unknown>, "props" | "render">,
  build: Readonly<Record<string, unknown>>,
  ctx: Parameters<ComponentSpec<unknown>["render"]>[1],
): number[] {
  const drawn = (props: Readonly<Record<string, unknown>>): string =>
    JSON.stringify(
      comp.render(comp.props.parse({ ...build, ...props }), ctx) ?? null,
    );
  return (PLAN_MOTIONS[plan] ?? []).flatMap((m, i) => {
    if (Object.entries(m.when ?? {}).some(([k, v]) => build[k] !== v)) {
      return [];
    }
    const [act, ...scene] = Object.entries(m.set);
    // What it does whenever it is drawn, as hanging from a branch.
    if (act !== undefined && build[act[0]] === act[1]) {
      return [i];
    }
    try {
      return drawn(m.set) === drawn(Object.fromEntries(scene)) ? [] : [i];
    } catch (e) {
      if (e instanceof RenderError) {
        return [];
      }
      throw e;
    }
  });
}

/** How a motion is asked for: "hop", or "pose": "swim" where a name asks for it. */
export function motionName({ set }: PlanMotion): string {
  const [prop, value] = Object.entries(set)[0]!;
  return typeof value === "string" ? `${prop} "${value}"` : prop;
}
