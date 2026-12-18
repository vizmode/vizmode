/**
 * What commonly goes wrong with the body, by the names people give it,
 * and where each happens: what a search for "tennis elbow" or "gallstones"
 * finds a figure by (notebooks/anatomy.md, "Conditions").
 *
 *     node packages/scene/scripts/conditions.ts [--data <dir>]
 *
 * checks each name against its term in the EBI's Ontology Lookup
 * Service, cached in --data, and prints the term's definition beside the
 * site given here. scripts/fma-classes.ts writes src/conditions.ts from
 * this table, for the parts the figures draw.
 *
 * The rule, so no entry is a special case made to mend one search:
 * - A condition is filed at the structure it happens in, never at a
 *   figure. A figure that draws the structure has it, whichever it is,
 *   so a figure added later has it too, and the search's own ranking
 *   says which figure shows the structure best.
 * - Its names are labels or synonyms of one term of an open ontology
 *   (the Disease Ontology, Mondo, the NCI Thesaurus or the Human
 *   Phenotype Ontology), which is its source. An everyday name none of
 *   them has ("whiplash") is filed under the term it is another name for
 *   (`also`), with the page of a public health library that says so in
 *   as many words. Without such a page ("shin splints") it is left out,
 *   and is found by its words alone.
 * - Its site is the structure the term's definition names, or the one
 *   it is a disease of, by its FMA label with no side. Where the
 *   definition names none, it is marked (`t`). Where no source
 *   here draws that structure, as the sciatic nerve, the site stays: no
 *   figure is found for it until one draws it.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export interface Condition {
  /** Its term: "DOID:14087". */
  readonly term: string;
  /** What people call it, each a label or synonym of the term. */
  readonly names: readonly string[];
  /** Where it happens: FMA labels, without a side. */
  readonly at: readonly string[];
  /** Whether the term's definition leaves the structure unsaid (`t`). */
  readonly taught?: true;
  /** Everyday names no ontology has, each with the page that gives it to the term. */
  readonly called?: Readonly<Record<string, string>>;
}

/** Every name a condition goes by. */
export const namesOf = (c: Condition): readonly string[] => [
  ...c.names,
  ...Object.keys(c.called ?? {}),
];

const c = (
  term: string,
  names: readonly string[],
  ...at: readonly string[]
): Condition => ({ term, names, at });

/**
 * One whose term's definition names no structure, or only the organ, and
 * whose site is the one its teaching points at: the hippocampus, for
 * Alzheimer's disease. The check prints these apart, to be judged.
 */
const t = (
  term: string,
  names: readonly string[],
  ...at: readonly string[]
): Condition => ({ term, names, at, taught: true });

/** A condition with everyday names its term doesn't have, each with its source. */
const also = (
  called: Readonly<Record<string, string>>,
  condition: Condition,
): Condition => ({ ...condition, called });

/** "Whiplash, a soft tissue injury to the neck, is also called neck sprain or strain." */
const NECK = "https://medlineplus.gov/neckinjuriesanddisorders.html";
/** "Collapsed lung (pneumothorax)", as its encyclopedia has it. */
const LUNG = "https://medlineplus.gov/collapsedlung.html";
/** "Also called: ... Ruptured disk, Slipped disk." */
const DISK = "https://medlineplus.gov/herniateddisk.html";
/** "Intubation - endotracheal": "a tube is placed into the windpipe". */
const TUBE = "https://medlineplus.gov/ency/article/003449.htm";
/** "Breathing tube (intubation)." */
const BREATHING = "https://medlineplus.gov/ency/article/000605.htm";
/** "Angioplasty and stent placement - heart." */
const STENT = "https://medlineplus.gov/ency/article/007473.htm";
/** "Coronary stents", among its other names. */
const STENTS = "https://medlineplus.gov/ency/article/002303.htm";

export const CONDITIONS: readonly Condition[] = [
  // The heart and vessels.
  c("DOID:5844", ["heart attack", "myocardial infarction"], "Coronary artery"),
  c("DOID:3393", ["coronary artery disease"], "Coronary artery"),
  c("DOID:988", ["mitral valve prolapse"], "Mitral valve"),
  c("HP:0001650", ["aortic stenosis", "aortic valve stenosis"], "Aortic valve"),
  // "A heart conduction disease", in the atria: their walls, and the nodes
  // in them that start and pass on the beat.
  c(
    "DOID:0060224",
    ["atrial fibrillation", "AFib"],
    "Left atrium",
    "Right atrium",
    "Sinuatrial node",
    "Atrioventricular node",
  ),
  c(
    "MONDO:0002078",
    ["holes in the heart"],
    "Interatrial septum",
    "Interventricular septum",
  ),
  c("DOID:1657", ["ventricular septal defect"], "Interventricular septum"),
  c("DOID:3627", ["aortic aneurysm"], "Aorta"),
  c("DOID:7693", ["abdominal aortic aneurysm"], "Abdominal aorta"),
  t(
    "NCIT:C49343",
    ["deep vein thrombosis", "DVT"],
    "Femoral vein",
    "Popliteal vein",
    "Posterior tibial vein",
  ),
  t(
    "DOID:799",
    ["varicose veins"],
    "Great saphenous vein",
    "Small saphenous vein",
  ),
  c(
    "DOID:13001",
    ["carotid stenosis", "carotid artery stenosis"],
    "Internal carotid artery",
    "Common carotid artery",
  ),
  // The lungs and airways.
  c(
    "DOID:2841",
    ["asthma"],
    "Bronchus",
    "Segmental bronchus",
    "Bronchial tree",
    "Lobar bronchus",
    "Main bronchus",
  ),
  c(
    "DOID:6132",
    ["bronchitis"],
    "Bronchus",
    "Segmental bronchus",
    "Bronchial tree",
    "Lobar bronchus",
    "Main bronchus",
  ),
  c("DOID:552", ["pneumonia"], "Lung"),
  also({ "collapsed lung": LUNG }, c("DOID:1673", ["pneumothorax"], "Pleura")),
  c("DOID:10247", ["pleurisy"], "Pleura"),
  t(
    "HP:0002097",
    ["emphysema"],
    "Pulmonary alveolus",
    "Wall of pulmonary alveolus",
  ),
  c("DOID:9477", ["pulmonary embolism"], "Pulmonary artery", "Pulmonary trunk"),
  c("NCIT:C128384", ["collapsed lung"], "Lung"),
  c("DOID:1324", ["lung cancer"], "Lung"),
  c("DOID:3083", ["COPD", "chronic obstructive pulmonary disease"], "Lung"),
  // The mouth, throat, nose and ear.
  t("DOID:0050847", ["sleep apnea"], "Soft palate", "Tongue"),
  c("DOID:10456", ["tonsillitis"], "Palatine tonsil"),
  c("DOID:3437", ["laryngitis"], "Larynx", "Vocal fold"),
  c("NCIT:C52593", ["cavities", "tooth decay", "dental caries"], "Tooth"),
  c(
    "NCIT:C63709",
    ["temporomandibular joint disorder"],
    "Temporomandibular joint",
  ),
  c(
    "NCIT:C120906",
    ["deviated septum"],
    "Nasal septum",
    "Septal nasal cartilage",
    "Vomer",
  ),
  t(
    "HP:0000421",
    ["nosebleed"],
    "Nasal septum",
    "Septal nasal cartilage",
    "Vomer",
  ),
  c("DOID:0050127", ["sinusitis"], "Paranasal sinus"),
  c("DOID:10754", ["otitis media"], "Middle ear", "Tympanic membrane"),
  // The eye.
  c("DOID:83", ["cataract"], "Lens"),
  t("DOID:1686", ["glaucoma"], "Anterior chamber of eyeball"),
  c("DOID:4448", ["macular degeneration"], "Macula lutea"),
  c("HP:0000541", ["detached retina", "retinal detachment"], "Retina"),
  t("NCIT:C102533", ["nearsighted", "nearsightedness", "myopia"], "Eyeball"),
  c("HP:0000509", ["pink eye", "conjunctivitis"], "Conjunctiva"),
  // The brain, the cord and the nerves.
  t(
    "DOID:0051061",
    ["stroke"],
    "Middle cerebral artery",
    "Anterior cerebral artery",
    "Posterior cerebral artery",
  ),
  t(
    "DOID:10941",
    ["brain aneurysm", "intracranial aneurysm"],
    "Anterior communicating artery",
    "Posterior communicating artery",
  ),
  t("DOID:10652", ["Alzheimer's disease", "Alzheimer disease"], "Hippocampus"),
  t(
    "DOID:14330",
    ["Parkinson's disease", "Parkinson disease"],
    "Substantia nigra",
  ),
  c(
    "DOID:10908",
    ["hydrocephalus"],
    "Lateral ventricle",
    "Third ventricle",
    "Fourth ventricle",
  ),
  t("NCIT:C50502", ["concussion"], "Cerebral hemisphere"),
  c("DOID:9471", ["meningitis"], "Meninx"),
  c("MONDO:0043797", ["spinal cord injury"], "Spinal cord"),
  c("MONDO:0024333", ["sciatica"], "Sciatic nerve"),
  // The spine.
  also(
    { "slipped disk": DISK, "ruptured disk": DISK },
    c(
      "HP:0008441",
      ["herniated disk", "herniated disc"],
      "Nucleus pulposus",
      "Intervertebral disk",
    ),
  ),
  // Its definition says only that the narrowing is at the spinal cord: what
  // narrows is the canal round it.
  t(
    "DOID:6725",
    ["spinal stenosis"],
    "Vertebral canal",
    // FMA's name for its stretches, the neck's and the lower back's.
    "Vertebral canal subdivision",
  ),
  c("DOID:0060249", ["scoliosis"], "Vertebra"),
  // "Stretching or tearing of ligaments in the neck": no source here
  // draws them, so it is at what they hold together.
  also(
    { whiplash: NECK, "neck strain": NECK },
    c(
      "NCIT:C34839",
      ["neck sprain"],
      "Cervical vertebra",
      "Intervertebral disk of cervical vertebra",
    ),
  ),
  t(
    "HP:0003419",
    ["lower back pain", "low back pain"],
    "Iliocostalis lumborum",
    "Quadratus lumborum",
    "Lumbar vertebra",
  ),
  c("MONDO:0022792", ["coccydynia"], "Coccyx"),
  // The shoulder, arm and hand.
  c(
    "HP:0032201",
    ["rotator cuff tear"],
    "Supraspinatus",
    "Infraspinatus",
    "Teres minor",
    "Subscapularis",
  ),
  c(
    "NCIT:C35020",
    ["dislocated shoulder", "shoulder dislocation"],
    "Glenohumeral joint",
  ),
  // "Adhesive capsulitis": its definition names the joint, and its name the
  // capsule round it, which is what stiffens.
  t(
    "DOID:14188",
    ["frozen shoulder", "adhesive capsulitis of shoulder"],
    "Articular capsule of glenohumeral joint",
  ),
  c("NCIT:C26987", ["clavicle fracture"], "Clavicle"),
  t("DOID:14087", ["tennis elbow"], "Extensor carpi radialis brevis"),
  t(
    "HP:6001365",
    ["golfer's elbow"],
    "Flexor carpi radialis",
    "Pronator teres",
  ),
  c(
    "DOID:12169",
    ["carpal tunnel syndrome"],
    "Flexor retinaculum of wrist",
    "Median nerve",
  ),
  c("NCIT:C26724", ["Colles' fracture"], "Radius"),
  // The term says the carpal bones. Most broken wrists are the lower end of
  // the radius, as a Colles' fracture is, where it meets them.
  t(
    "HP:0041248",
    ["broken wrist", "wrist fracture"],
    "Radius",
    "Wrist joint",
    "Scaphoid",
    "Lunate",
    "Triquetral",
    "Pisiform",
    "Trapezium",
    "Trapezoid",
    "Capitate",
    "Hamate",
  ),
  c(
    "HP:0012276",
    ["trigger finger"],
    "Flexor digitorum superficialis",
    "Flexor digitorum profundus",
    "Arcuate pulley of fibrous tendon sheath of finger",
  ),
  // The trunk.
  c("NCIT:C34990", ["rib fracture"], "Rib"),
  c("DOID:0060320", ["inguinal hernia"], "Inguinal canal"),
  c("NCIT:C98945", ["hiatal hernia"], "Esophageal hiatus", "Diaphragm"),
  // The digestive organs.
  c("DOID:8337", ["appendicitis"], "Appendix"),
  c(
    "DOID:10211",
    ["cholelithiasis"],
    "Gallbladder",
    "Bile duct",
    "Cystic duct",
  ),
  c("MONDO:0005346", ["gallstones"], "Gallbladder", "Bile duct", "Cystic duct"),
  t(
    "DOID:8534",
    ["acid reflux", "GERD", "gastroesophageal reflux disease"],
    "Esophagus",
    "Stomach",
  ),
  c("HP:0002592", ["stomach ulcer", "gastric ulcer"], "Stomach"),
  c("DOID:5082", ["cirrhosis", "liver cirrhosis"], "Liver", "Lobe of liver"),
  c("MONDO:0004790", ["fatty liver"], "Liver", "Lobe of liver"),
  c("DOID:4989", ["pancreatitis"], "Pancreas"),
  c("MONDO:0005147", ["type 1 diabetes"], "Pancreas", "Pancreatic islet"),
  t("DOID:8778", ["Crohn's disease", "Crohn disease"], "Ileum", "Colon"),
  c("DOID:8577", ["ulcerative colitis"], "Colon"),
  t("DOID:7475", ["diverticulitis"], "Colon", "Sigmoid colon"),
  c("DOID:219", ["colon cancer"], "Colon"),
  c("HP:0032551", ["hemorrhoids"], "Anal canal", "Rectum"),
  c("NCIT:C16450", ["colonoscopy"], "Colon", "Rectum"),
  // The urinary and reproductive organs.
  t("HP:0000787", ["kidney stone", "kidney stones"], "Renal pelvis", "Ureter"),
  c("MONDO:0006032", ["bladder infection", "cystitis"], "Urinary bladder"),
  c(
    "DOID:0080784",
    ["urinary tract infection", "UTI"],
    "Urinary bladder",
    "Urethra",
  ),
  c(
    "NCIT:C3434",
    ["uterine fibroids", "uterine fibroid"],
    "Body of uterus",
    "Uterus",
  ),
  t("DOID:289", ["endometriosis"], "Ovary", "Uterine tube", "Uterus"),
  c("DOID:0060329", ["ectopic pregnancy"], "Uterine tube"),
  c(
    "HP:0008711",
    ["benign prostatic hyperplasia"],
    "Prostate",
    "Transition zone of prostate",
  ),
  c(
    "DOID:10283",
    ["prostate cancer"],
    "Prostate",
    "Peripheral zone of prostate",
  ),
  c("NCIT:C15348", ["vasectomy"], "Deferent duct"),
  c(
    "DOID:1612",
    ["breast cancer"],
    "Lobes of mammary gland",
    "Lactiferous duct",
  ),
  // The hip, leg and foot.
  c("NCIT:C26794", ["hip fracture"], "Femur"),
  c("NCIT:C157876", ["hip replacement"], "Hip joint"),
  c("MONDO:0043320", ["piriformis syndrome"], "Piriformis"),
  c("HP:0032191", ["torn meniscus"], "Medial meniscus", "Lateral meniscus"),
  c(
    "HP:0005086",
    ["knee osteoarthritis"],
    "Articular cartilage of distal epiphysis of femur",
    "Knee joint",
  ),
  t(
    "MONDO:0043895",
    ["ankle sprain"],
    "Anterior talofibular ligament",
    "Calcaneofibular ligament",
    "Posterior talofibular ligament",
  ),
  t("DOID:14284", ["patellofemoral pain syndrome"], "Patella"),
  t("DOID:9600", ["plantar fasciitis"], "Plantar aponeurosis"),
  t(
    "HP:0001822",
    ["bunion", "hallux valgus"],
    "First metatarsal bone",
    "Proximal phalanx of big toe",
  ),
  t(
    "HP:0001763",
    ["flat feet", "flat foot"],
    "Calcaneus",
    "Talus",
    "Navicular bone of foot",
    "Medial cuneiform bone",
    "First metatarsal bone",
  ),
  // What is commonly done, filed as what goes wrong is, at what it is
  // done to. An epidural is left out: its medicine goes outside the sac
  // round the cord, and no figure draws the sac.
  // "Through the mouth or nose ... past the vocal cords and into the
  // trachea": the throat is between.
  also(
    { intubation: TUBE, "breathing tube": BREATHING },
    t(
      "NCIT:C116648",
      ["tracheal intubation"],
      "Pharynx",
      "Vocal fold",
      "Trachea",
    ),
  ),
  c("NCIT:C15341", ["tracheostomy", "tracheotomy"], "Trachea"),
  c("NCIT:C122599", ["chest tube"], "Pleura"),
  // "Through an intervertebral space in the lower back", into the canal.
  c("NCIT:C15327", ["lumbar puncture", "spinal tap"], "Lumbar vertebral canal"),
  c(
    "NCIT:C51998",
    ["heart bypass", "coronary artery bypass", "CABG"],
    "Coronary artery",
  ),
  also(
    { "heart stent": STENT, "coronary stent": STENTS },
    c("NCIT:C100080", ["cardiac stent placement"], "Coronary artery"),
  ),
  // What is replaced is the ends of its bones, and the kneecap's back.
  t(
    "NCIT:C157897",
    ["knee replacement"],
    "Knee joint",
    "Femur",
    "Tibia",
    "Patella",
  ),
  c("NCIT:C51687", ["appendectomy"], "Appendix"),
  c("NCIT:C46088", ["C-section", "cesarean section"], "Uterus"),
];

/** A term as the Lookup Service has it: its names, and what it says it is. */
interface Term {
  readonly names: readonly string[];
  readonly says: string;
}

async function lookUp(term: string): Promise<Term> {
  const [prefix, id] = term.split(":") as [string, string];
  const iri =
    prefix === "NCIT"
      ? `http://purl.obolibrary.org/obo/NCIT_${id}`
      : `http://purl.obolibrary.org/obo/${prefix}_${id}`;
  const res = await fetch(
    `https://www.ebi.ac.uk/ols4/api/ontologies/${prefix.toLowerCase()}/terms?iri=${encodeURIComponent(iri)}`,
  );
  if (!res.ok) {
    throw new Error(
      `${term} could not be looked up (EBI's OLS: status ${res.status})`,
    );
  }
  const body = (await res.json()) as {
    _embedded?: {
      terms?: {
        label: string;
        synonyms?: string[] | null;
        description?: string[] | null;
      }[];
    };
  };
  const t = body._embedded?.terms?.[0];
  if (t === undefined) {
    throw new Error(`EBI's OLS has no ${term}`);
  }
  return {
    names: [t.label, ...(t.synonyms ?? [])],
    says: (t.description ?? []).join(" "),
  };
}

/** Each name that is no name of its term, in words. */
async function check(data: string): Promise<string[]> {
  const file = path.join(data, "condition-terms.json");
  const had = new Map<string, Term>(
    fs.existsSync(file)
      ? Object.entries(
          JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, Term>,
        )
      : [],
  );
  const wrong: string[] = [];
  try {
    for (const condition of CONDITIONS) {
      const { term, names, at, taught, called } = condition;
      const found = had.get(term) ?? (await lookUp(term));
      had.set(term, found);
      console.log(
        `${term} ${names.join(", ")} at ${at.join(", ")}${taught === true ? " (not said by its definition)" : ""}: ${found.says}`,
      );
      for (const [name, source] of Object.entries(called ?? {})) {
        console.log(`  also called ${name}, by ${source}`);
      }
      const all = found.names.map((n) => n.toLowerCase());
      for (const n of names) {
        if (!all.includes(n.toLowerCase())) {
          wrong.push(`${term} (${found.names[0]}) is never called "${n}"`);
        }
      }
    }
  } finally {
    fs.writeFileSync(
      file,
      `${JSON.stringify(Object.fromEntries(had), null, 2)}\n`,
    );
  }
  return wrong;
}

if (import.meta.main) {
  const at = process.argv.indexOf("--data");
  const wrong = await check(
    at > 0
      ? path.resolve(process.argv[at + 1]!)
      : path.join(os.homedir(), ".vizmode", "data", "anatomy"),
  );
  console.log(
    `names: ${wrong.length === 0 ? "each is its term's own" : `\n  ${wrong.join("\n  ")}`}`,
  );
  process.exitCode = wrong.length === 0 ? 0 : 1;
}
