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
 * - Which are filed is no choice made question by question: they are what
 *   MedlinePlus's health topics or encyclopedia name that happens in one
 *   structure or a few.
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
/** "A slipped disc, also called a prolapsed or herniated disc". */
const DISC = "https://www.nhs.uk/conditions/slipped-disc/";
/** "You're more likely to snore if you: ... sleep on your back". */
const SNORING = "https://www.nhs.uk/conditions/snoring/";
/** "Intubation - endotracheal": "a tube is placed into the windpipe". */
const TUBE = "https://medlineplus.gov/ency/article/003449.htm";
/** "Breathing tube (intubation)." */
const BREATHING = "https://medlineplus.gov/ency/article/000605.htm";
/** "Angioplasty and stent placement - heart." */
const STENT = "https://medlineplus.gov/ency/article/007473.htm";
/** "Coronary stents", among its other names. */
const STENTS = "https://medlineplus.gov/ency/article/002303.htm";
/** "Benign positional vertigo", also "Benign paroxysmal positional vertigo". */
const SPINNING = "https://medlineplus.gov/ency/article/001420.htm";
/** "Meniere's Disease", a health topic. */
const MENIERE = "https://medlineplus.gov/menieresdisease.html";
/** "Age-related hearing loss, or presbycusis". */
const AGE = "https://medlineplus.gov/ency/article/001045.htm";
/** "Ear wax", also "Ear impaction; Cerumen impaction; Ear blockage". */
const WAX = "https://medlineplus.gov/ency/article/000979.htm";
/** "Ear tube insertion", also "Myringotomy; Tympanostomy". */
const EAR_TUBE = "https://medlineplus.gov/ency/article/003015.htm";
/** "DVT (deep vein thrombosis) is a blood clot in a vein, usually in the leg." */
const DVT = "https://www.nhs.uk/conditions/deep-vein-thrombosis-dvt/";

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
  also(
    { "blood clot in the leg": DVT },
    t(
      "NCIT:C49343",
      ["deep vein thrombosis", "DVT"],
      "Femoral vein",
      "Popliteal vein",
      "Posterior tibial vein",
    ),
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
  // "Inflammation located in respiratory tract ... toxins that paralyze the
  // cilia": the bacteria were found in those of the windpipe and the
  // bronchi (Paddock and others, 2008, doi.org/10.1086/589753).
  t(
    "DOID:1116",
    ["whooping cough", "pertussis"],
    "Trachea",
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
  // "A chronic and progressive disorder of small airways in the lungs".
  c(
    "DOID:3083",
    ["COPD", "chronic obstructive pulmonary disease"],
    "Bronchus",
    "Segmental bronchus",
    "Bronchial tree",
    "Lobar bronchus",
    "Main bronchus",
    "Lung",
  ),
  // The mouth, throat, nose and ear.
  t("DOID:0050847", ["sleep apnea"], "Soft palate", "Tongue"),
  c("DOID:10456", ["tonsillitis"], "Palatine tonsil"),
  c("DOID:3437", ["laryngitis"], "Larynx", "Vocal fold"),
  t(
    "NCIT:C52593",
    ["cavities", "tooth decay", "dental caries"],
    "Tooth",
    "Enamel of tooth",
    "Dentin of tooth",
  ),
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
  c(
    "MONDO:0021666",
    ["ear infection"],
    "External ear",
    "Middle ear",
    "Internal ear",
  ),
  c(
    "DOID:9463",
    ["swimmer's ear", "otitis externa"],
    "External ear",
    "External acoustic tube",
  ),
  also(
    { "ear wax": WAX },
    c("HP:0030788", ["impacted cerumen"], "External acoustic tube"),
  ),
  also(
    { "ear tube insertion": EAR_TUBE },
    c("NCIT:C70905", ["myringotomy"], "Tympanic membrane"),
  ),
  c("MONDO:0006530", ["cholesteatoma"], "Middle ear", "Mastoid process"),
  c("DOID:0060322", ["mastoiditis"], "Mastoid process", "Temporal bone"),
  c("MONDO:0005349", ["otosclerosis"], "Bony labyrinth", "Stapes"),
  c("DOID:1468", ["labyrinthitis"], "Internal ear"),
  also(
    { "Meniere's disease": MENIERE },
    c("MONDO:0007972", ["Meniere disease"], "Internal ear"),
  ),
  also(
    { "benign positional vertigo": SPINNING },
    t(
      "MONDO:8000018",
      ["benign paroxysmal positional vertigo", "BPPV"],
      "Semicircular canal",
      "Semicircular duct",
    ),
  ),
  c("MONDO:0005365", ["hearing loss", "deafness"], "Ear"),
  c(
    "NCIT:C27645",
    ["conductive hearing loss"],
    "External acoustic tube",
    "Middle ear",
  ),
  c("NCIT:C26739", ["sensorineural hearing loss"], "Cochlea", "Cochlear nerve"),
  also(
    { "age-related hearing loss": AGE },
    c("MONDO:0043765", ["presbycusis"], "Cochlea"),
  ),
  t("MONDO:0013098", ["noise-induced hearing loss"], "Cochlea"),
  c("HP:0000360", ["tinnitus"], "Ear"),
  c("NCIT:C157820", ["cochlear implant"], "Cochlea"),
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
    { "slipped disk": DISK, "ruptured disk": DISK, "slipped disc": DISC },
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
  c("DOID:210", ["heel spur", "calcaneal spur"], "Calcaneus"),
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
  // "The collection of blood from a vein": "most of the time ... from a
  // vein located on the inside of the elbow" (MedlinePlus, "Venipuncture").
  t(
    "NCIT:C28221",
    ["blood draw", "venipuncture", "phlebotomy"],
    "Median cubital vein",
    "Cephalic vein",
    "Basilic vein",
  ),
  c("NCIT:C46088", ["C-section", "cesarean section"], "Uterus"),

  // The rest of what MedlinePlus's health topics or encyclopedia name, under
  // each of the body's systems, that happens in one structure, or a few, and
  // has a term. Left out are what is of the whole body, what is of no one
  // place ("heart diseases"), and an infection by its germ.
  // The heart and vessels.
  t("HP:0001681", ["angina pectoris"], "Coronary artery"),
  t("NCIT:C51221", ["angina"], "Coronary artery"),
  c("MONDO:0005252", ["heart failure"], "Heart"),
  c("DOID:6000", ["congestive heart failure"], "Heart"),
  c("DOID:0050700", ["cardiomyopathy"], "Myocardium"),
  c("DOID:820", ["myocarditis"], "Myocardium"),
  c("DOID:10314", ["endocarditis"], "Endocardium", "Cardiac valve"),
  c("DOID:1787", ["pericarditis"], "Pericardium"),
  c("DOID:118", ["pericardial effusion"], "Pericardium"),
  c("DOID:115", ["cardiac tamponade"], "Pericardium"),
  t("HP:0011675", ["arrhythmia"], "Sinuatrial node", "Atrioventricular node"),
  t(
    "HP:0012722",
    ["heart block"],
    "Atrioventricular node",
    "Atrioventricular bundle",
  ),
  c(
    "DOID:4079",
    ["heart valve disease"],
    "Mitral valve",
    "Aortic valve",
    "Tricuspid valve",
    "Pulmonary valve",
  ),
  t(
    "HP:0030148",
    ["heart murmur"],
    "Mitral valve",
    "Aortic valve",
    "Tricuspid valve",
    "Pulmonary valve",
  ),
  c("HP:0001653", ["mitral regurgitation"], "Mitral valve"),
  c("DOID:1754", ["mitral valve stenosis", "mitral stenosis"], "Mitral valve"),
  c(
    "DOID:57",
    ["aortic regurgitation", "aortic valve insufficiency"],
    "Aortic valve",
  ),
  c(
    "DOID:1882",
    ["atrial septal defect"],
    "Interatrial septum",
    "Left atrium",
    "Right atrium",
  ),
  c(
    "MONDO:0020439",
    ["patent foramen ovale"],
    "Interatrial septum",
    "Left atrium",
    "Right atrium",
  ),
  c("DOID:0080685", ["aortic dissection"], "Aorta"),
  c(
    "DOID:14004",
    ["thoracic aortic aneurysm"],
    "Ascending aorta",
    "Arch of aorta",
    "Descending thoracic aorta",
  ),
  c("DOID:0051054", ["coarctation of the aorta"], "Arch of aorta"),
  t(
    "DOID:13375",
    ["temporal arteritis", "giant cell arteritis"],
    "Superficial temporal artery",
  ),
  c(
    "DOID:6432",
    ["pulmonary hypertension"],
    "Pulmonary artery",
    "Pulmonary trunk",
  ),
  // The lungs and airways.
  c(
    "DOID:9563",
    ["bronchiectasis"],
    "Bronchus",
    "Segmental bronchus",
    "Bronchial tree",
    "Lobar bronchus",
    "Main bronchus",
  ),
  c("HP:0002202", ["pleural effusion"], "Pleura"),
  c("DOID:3770", ["pulmonary fibrosis"], "Lung"),
  c("DOID:11396", ["pulmonary edema"], "Lung"),
  c(
    "HP:0033677",
    ["acute respiratory distress syndrome", "ARDS"],
    "Lung",
    "Wall of pulmonary alveolus",
    "Pulmonary capillary",
  ),
  t(
    "MONDO:0021113",
    ["respiratory failure"],
    "Lung",
    "Wall of pulmonary alveolus",
  ),
  c("DOID:399", ["tuberculosis"], "Lung"),
  t("NCIT:C15392", ["thoracentesis"], "Pleura"),
  c(
    "NCIT:C16366",
    ["bronchoscopy"],
    "Trachea",
    "Bronchial tree",
    "Main bronchus",
    "Lobar bronchus",
  ),
  // The nose, mouth and throat, and the glands of the neck.
  also(
    { snore: SNORING },
    t("HP:0025267", ["snoring"], "Soft palate", "Pharynx", "Muscle of pharynx"),
  ),
  c("MONDO:0002258", ["sore throat"], "Pharynx", "Muscle of pharynx"),
  c("DOID:2275", ["pharyngitis"], "Pharynx", "Muscle of pharynx"),
  c("DOID:9395", ["croup"], "Larynx", "Trachea"),
  c("DOID:9398", ["epiglottitis"], "Epiglottis"),
  c("NCIT:C35506", ["throat cancer"], "Larynx", "Pharynx", "Muscle of pharynx"),
  c("MONDO:0002358", ["laryngeal cancer"], "Larynx"),
  c("NCIT:C16781", ["laryngoscopy"], "Larynx"),
  c("NCIT:C51679", ["tonsillectomy"], "Palatine tonsil"),
  c("NCIT:C51697", ["adenoidectomy"], "Pharyngeal tonsil"),
  t(
    "DOID:4481",
    ["hay fever", "allergic rhinitis"],
    "Nasal cavity",
    "Inferior nasal concha",
  ),
  c("DOID:1781", ["thyroid cancer"], "Thyroid gland"),
  c("DOID:12176", ["goiter"], "Thyroid gland"),
  c("DOID:1459", ["hypothyroidism"], "Thyroid gland"),
  c("DOID:7998", ["hyperthyroidism"], "Thyroid gland"),
  c("DOID:13543", ["hyperparathyroidism"], "Parathyroid gland"),
  c("DOID:13774", ["Addison's disease"], "Adrenal gland"),
  c("MONDO:0001569", ["acoustic neuroma"], "Vestibulocochlear nerve"),
  c("MONDO:0002508", ["gingivitis"], "Gingiva"),
  c("DOID:1483", ["gum disease"], "Gingiva"),
  t("NCIT:C78640", ["toothache"], "Tooth", "Dental pulp"),
  c(
    "DOID:824",
    ["periodontitis"],
    "Gingiva",
    "Alveolar part of mandible",
    "Alveolar part of maxilla",
  ),
  c("HP:0011079", ["impacted tooth"], "Tooth"),
  c("NCIT:C220131", ["root canal"], "Dental pulp"),
  t("HP:0030757", ["tooth abscess"], "Tooth", "Dental pulp"),
  t("DOID:2846", ["bruxism"], "Tooth", "Masseter"),
  c("MONDO:0004631", ["tongue cancer"], "Tongue"),
  c("HP:0010296", ["tongue tie", "ankyloglossia"], "Tongue"),
  c("DOID:674", ["cleft palate"], "Soft palate", "Hard palate"),
  t("DOID:10264", ["mumps"], "Parotid gland"),
  // The eye.
  t("DOID:11782", ["astigmatism"], "Cornea", "Lens"),
  t("DOID:9834", ["farsightedness", "hyperopia"], "Eyeball"),
  c("MONDO:0001330", ["presbyopia"], "Lens"),
  c("DOID:4677", ["keratitis"], "Cornea"),
  c("DOID:10126", ["keratoconus"], "Cornea"),
  c("MONDO:0004577", ["corneal ulcer"], "Cornea"),
  c("DOID:13141", ["uveitis"], "Iris", "Ciliary body", "Choroid"),
  c("MONDO:0005266", ["diabetic retinopathy"], "Retina"),
  c("DOID:1210", ["optic neuritis"], "Optic nerve"),
  c("NCIT:C50808", ["floaters"], "Vitreous body"),
  c("HP:0100832", ["eye floaters"], "Vitreous body"),
  t("DOID:540", ["strabismus"], "Extra-ocular muscle"),
  t("DOID:9840", ["crossed eyes"], "Extra-ocular muscle"),
  t("DOID:0060260", ["ptosis"], "Levator palpebrae superioris"),
  c("HP:0000579", ["blocked tear duct"], "Nasolacrimal duct"),
  c(
    "MONDO:0006733",
    ["dry eye syndrome", "dry eye"],
    "Lacrimal gland",
    "Cornea",
    "Conjunctiva",
  ),
  // The brain, the cord and the nerves.
  t(
    "DOID:0060046",
    ["aphasia"],
    "Opercular part of inferior frontal gyrus",
    "Triangular part of inferior frontal gyrus",
    "Superior temporal gyrus",
  ),
  c("DOID:12506", ["Bell's palsy"], "Facial nerve"),
  c("NCIT:C103231", ["brachial plexus injury"], "Brachial nerve plexus"),
  t("DOID:12858", ["Huntington's disease"], "Caudate nucleus", "Putamen"),
  t("DOID:1826", ["epilepsy"], "Cerebral hemisphere"),
  c("DOID:0050753", ["cerebellar ataxia"], "Cerebellum"),
  c("MONDO:0000115", ["Chiari malformation"], "Cerebellum"),
  c("DOID:12098", ["trigeminal neuralgia"], "Trigeminal nerve"),
  t("DOID:332", ["amyotrophic lateral sclerosis", "ALS"], "Spinal cord"),
  c("MONDO:0017611", ["pituitary tumor"], "Pituitary gland"),
  t("DOID:2449", ["acromegaly"], "Pituitary gland"),
  t(
    "DOID:0051063",
    ["hemorrhagic stroke"],
    "Middle cerebral artery",
    "Anterior cerebral artery",
    "Posterior cerebral artery",
  ),
  t(
    "DOID:0051062",
    ["ischemic stroke"],
    "Middle cerebral artery",
    "Anterior cerebral artery",
    "Posterior cerebral artery",
  ),
  c("MONDO:0017987", ["syringomyelia"], "Spinal cord"),
  c("DOID:4306", ["pinched nerve", "radiculopathy"], "Spinal nerve"),
  // "Infection located in nerve fiber": the virus comes out of one spinal
  // nerve's ganglion and along that nerve, most often one round the chest.
  t(
    "DOID:8536",
    ["shingles", "herpes zoster"],
    "Spinal nerve",
    "Intercostal nerve",
  ),
  c("MONDO:0043982", ["cubital tunnel syndrome"], "Ulnar nerve"),
  t(
    "DOID:3103",
    ["thoracic outlet syndrome"],
    "Brachial nerve plexus",
    "Subclavian artery",
  ),
  t("HP:0009027", ["foot drop"], "Common fibular nerve", "Tibialis anterior"),
  // The bones, joints and muscles.
  c("DOID:4667", ["kyphosis"], "Thoracic vertebra"),
  c("HP:0003307", ["lordosis", "hyperlordosis"], "Lumbar vertebra"),
  t("DOID:6682", ["spondylolisthesis"], "Lumbar vertebra"),
  c("DOID:7147", ["ankylosing spondylitis"], "Vertebra", "Sacro-iliac joint"),
  c("MONDO:0008583", ["torticollis"], "Sternocleidomastoid"),
  c("HP:0030881", ["shoulder impingement"], "Supraspinatus", "Acromion"),
  t("HP:0030771", ["mallet finger"], "Phalanx of finger"),
  t("MONDO:0006345", ["Dupuytren contracture"], "Palmar aponeurosis"),
  c("MONDO:0100075", ["jaw fracture"], "Mandible"),
  c("HP:0041249", ["broken nose"], "Nasal bone"),
  c("DOID:14021", ["costochondritis"], "Costal cartilage"),
  c("HP:0002827", ["hip dislocation"], "Hip joint"),
  c("HP:0001385", ["hip dysplasia"], "Hip joint"),
  c("DOID:13357", ["chondromalacia patellae"], "Patella"),
  c("DOID:7489", ["Osgood-Schlatter disease"], "Tibia", "Patellar ligament"),
  c("HP:0025273", ["Achilles tendonitis"], "Calcaneal tendon"),
  c("HP:0041153", ["ankle fracture"], "Tibia", "Fibula", "Talus"),
  c("HP:0001765", ["hammer toe", "hammertoe"], "Phalanx of toe"),
  c("NCIT:C4075", ["Morton neuroma", "Morton's neuroma"], "Metatarsal bone"),
  // The digestive organs, the spleen and the belly's wall.
  c("HP:0002020", ["heartburn"], "Esophagus", "Stomach"),
  t("HP:0002015", ["dysphagia"], "Pharynx", "Muscle of pharynx", "Esophagus"),
  c("DOID:9164", ["achalasia"], "Esophagus"),
  c("DOID:9206", ["Barrett's esophagus"], "Esophagus"),
  c("DOID:5041", ["esophageal cancer"], "Esophagus"),
  c("DOID:13922", ["eosinophilic esophagitis"], "Esophagus"),
  c("DOID:4029", ["gastritis"], "Stomach"),
  c("MONDO:0002268", ["indigestion", "dyspepsia"], "Stomach"),
  c("MONDO:0001561", ["pyloric stenosis"], "Pylorus", "Stomach"),
  c("MONDO:0006769", ["gastroparesis"], "Stomach"),
  c("DOID:10534", ["stomach cancer", "gastric cancer"], "Stomach"),
  c("NCIT:C51758", ["gastric bypass"], "Stomach", "Jejunum"),
  c("NCIT:C16604", ["upper endoscopy"], "Stomach", "Esophagus", "Duodenum"),
  c("NCIT:C91833", ["feeding tube"], "Stomach", "Esophagus"),
  c("NCIT:C93310", ["nasogastric tube"], "Stomach", "Esophagus"),
  c("NCIT:C52006", ["gastrostomy"], "Stomach"),
  t(
    "MONDO:0004247",
    ["peptic ulcer", "peptic ulcer disease"],
    "Stomach",
    "Duodenum",
  ),
  c("DOID:1724", ["duodenal ulcer"], "Duodenum"),
  t("DOID:10608", ["celiac disease"], "Duodenum", "Jejunum"),
  c(
    "MONDO:0004565",
    ["intestinal obstruction", "bowel obstruction"],
    "Small intestine",
    "Large intestine",
    "Ileum",
    "Jejunum",
    "Colon",
  ),
  t("DOID:9778", ["irritable bowel syndrome"], "Colon"),
  t("MONDO:0002203", ["constipation"], "Colon", "Rectum"),
  c("NCIT:C4922", ["diverticulosis"], "Colon", "Sigmoid colon"),
  c("MONDO:0021400", ["colon polyp"], "Colon"),
  c("DOID:9256", ["colorectal cancer"], "Colon", "Rectum"),
  c("DOID:1993", ["rectal cancer"], "Rectum"),
  c("DOID:3127", ["proctitis"], "Rectum"),
  c("MONDO:0004754", ["rectal prolapse"], "Rectum"),
  c("DOID:14110", ["anal cancer"], "Anal canal"),
  c("HP:0012390", ["anal fissure"], "Anal canal"),
  c("NCIT:C15211", ["colostomy"], "Colon"),
  c("NCIT:C15257", ["ileostomy"], "Ileum"),
  c("NCIT:C15209", ["colectomy"], "Colon"),
  c("DOID:2237", ["hepatitis"], "Liver", "Lobe of liver"),
  c("DOID:2043", ["hepatitis B"], "Liver", "Lobe of liver"),
  c("DOID:1883", ["hepatitis C"], "Liver", "Lobe of liver"),
  c("DOID:3571", ["liver cancer"], "Liver", "Lobe of liver"),
  c("MONDO:0100192", ["liver failure"], "Liver", "Lobe of liver"),
  c("DOID:1949", ["cholecystitis"], "Gallbladder"),
  c("NCIT:C51676", ["cholecystectomy"], "Gallbladder"),
  c("DOID:3121", ["gallbladder cancer"], "Gallbladder"),
  c("DOID:9446", ["cholangitis"], "Bile duct"),
  c("DOID:4606", ["bile duct cancer"], "Bile duct"),
  c("DOID:1793", ["pancreatic cancer"], "Pancreas"),
  c("HP:0001744", ["splenomegaly"], "Spleen"),
  c("NCIT:C15328", ["splenectomy"], "Spleen"),
  t("HP:0100247", ["hiccups", "hiccup"], "Diaphragm"),
  t("DOID:0060321", ["umbilical hernia"], "Rectus abdominis", "Linea alba"),
  t("HP:0002933", ["ventral hernia"], "Rectus abdominis", "Linea alba"),
  c("HP:0001540", ["diastasis recti"], "Rectus abdominis", "Linea alba"),
  // The urinary organs.
  c("DOID:263", ["kidney cancer"], "Kidney"),
  c("DOID:0080322", ["polycystic kidney disease"], "Kidney"),
  c("DOID:1074", ["kidney failure"], "Kidney"),
  c("DOID:784", ["chronic kidney disease"], "Kidney"),
  c("NCIT:C15265", ["kidney transplantation", "kidney transplant"], "Kidney"),
  c("DOID:2921", ["glomerulonephritis"], "Glomerulus", "Renal corpuscle"),
  c("DOID:1184", ["nephrotic syndrome"], "Glomerulus", "Renal corpuscle"),
  c("DOID:0050851", ["glomerulosclerosis"], "Glomerulus", "Renal corpuscle"),
  c("DOID:2986", ["IgA nephropathy"], "Glomerulus", "Renal corpuscle"),
  t("DOID:0080162", ["lupus nephritis"], "Glomerulus", "Renal corpuscle"),
  c(
    "NCIT:C84417",
    ["diabetic nephropathy"],
    "Glomerulus",
    "Renal corpuscle",
    "Kidney",
  ),
  c("DOID:12556", ["acute tubular necrosis"], "Renal tubule"),
  c("HP:0001947", ["renal tubular acidosis"], "Renal tubule"),
  t(
    "DOID:12387",
    ["nephrogenic diabetes insipidus"],
    "Collecting duct of renal tubule",
  ),
  c(
    "MONDO:0006939",
    ["pyelonephritis", "kidney infection"],
    "Kidney",
    "Renal pelvis",
  ),
  c("DOID:11111", ["hydronephrosis"], "Renal pelvis", "Kidney"),
  c("DOID:11054", ["bladder cancer"], "Urinary bladder"),
  c("DOID:0070355", ["overactive bladder"], "Urinary bladder"),
  c("HP:0010474", ["bladder stones"], "Urinary bladder"),
  t("HP:0000020", ["urinary incontinence"], "Urinary bladder", "Urethra"),
  c("MONDO:0005297", ["urethritis"], "Urethra"),
  c("MONDO:0002127", ["urethral stricture"], "Urethra"),
  // The reproductive organs.
  c("DOID:4362", ["cervical cancer"], "Cervix of uterus"),
  c("HP:0032131", ["cervical dysplasia"], "Cervix of uterus"),
  c("DOID:2568", ["cervicitis"], "Cervix of uterus"),
  c("DOID:2394", ["ovarian cancer"], "Ovary"),
  c("DOID:5119", ["ovarian cyst"], "Ovary"),
  c("DOID:11612", ["polycystic ovary syndrome", "PCOS"], "Ovary"),
  c("DOID:363", ["uterine cancer"], "Uterus", "Body of uterus"),
  c("DOID:1380", ["endometrial cancer"], "Endometrium", "Body of uterus"),
  c("DOID:288", ["adenomyosis"], "Uterus", "Body of uterus"),
  c("NCIT:C15256", ["hysterectomy"], "Uterus", "Body of uterus"),
  c("HP:0000139", ["uterine prolapse"], "Uterus"),
  c("NCIT:C42771", ["intrauterine device", "IUD"], "Uterus", "Body of uterus"),
  c("NCIT:C92901", ["tubal ligation"], "Uterine tube"),
  c(
    "DOID:1003",
    ["pelvic inflammatory disease"],
    "Uterus",
    "Uterine tube",
    "Ovary",
  ),
  c("HP:0100645", ["cystocele"], "Urinary bladder", "Vagina"),
  c("HP:0100822", ["rectocele"], "Rectum", "Vagina"),
  c("DOID:2170", ["vaginitis"], "Vagina"),
  c("DOID:2998", ["testicular cancer"], "Testis"),
  c("MONDO:0008541", ["testicular torsion"], "Testis", "Spermatic cord"),
  t("DOID:11383", ["undescended testicle", "cryptorchidism"], "Testis"),
  c("HP:0000034", ["hydrocele"], "Testis"),
  c(
    "MONDO:0001498",
    ["varicocele"],
    "Testis",
    "Spermatic cord",
    "Pampiniform plexus",
  ),
  t(
    "DOID:1875",
    ["erectile dysfunction"],
    "Corpus cavernosum of penis",
    "Penis",
  ),
  c("MONDO:0005280", ["prostatitis"], "Prostate"),
  c("NCIT:C15307", ["prostatectomy"], "Prostate"),
  c("NCIT:C87068", ["circumcision"], "Penis"),
  c(
    "NCIT:C15277",
    ["mastectomy"],
    "Lobes of mammary gland",
    "Lactiferous duct",
  ),
  // The skin.
  c("DOID:6543", ["acne"], "Sebaceous gland"),
  c("DOID:1909", ["melanoma"], "Melanocyte"),
  c("NCIT:C7570", ["nevus"], "Melanocyte"),
  c(
    "MONDO:0005341",
    ["skin basal cell carcinoma"],
    "Basal cell layer of epidermis",
  ),
  c("MONDO:0002529", ["skin squamous cell carcinoma"], "Epidermis"),
  c("MONDO:0008661", ["vitiligo"], "Melanocyte"),
  t("NCIT:C3001", ["eczema"], "Epidermis", "Dermis"),
  t("DOID:8893", ["psoriasis"], "Epidermis"),
  t("NCIT:C3395", ["sunburn"], "Epidermis"),
  c("NCIT:C75564", ["blister"], "Epidermis"),
  c("NCIT:C76130", ["first degree burn"], "Epidermis"),
  c("NCIT:C76131", ["second degree burn"], "Epidermis", "Dermis"),
  c("NCIT:C76132", ["third degree burn"], "Epidermis", "Dermis", "Hypodermis"),
  c("HP:6001253", ["skin burn"], "Skin", "Epidermis", "Dermis", "Hypodermis"),
  c("DOID:8295", ["scabies"], "Horny layer of epidermis"),
  c("HP:0001025", ["hives", "urticaria"], "Dermis", "Epidermis"),
  c("DOID:3488", ["cellulitis"], "Dermis", "Hypodermis"),
  c("MONDO:0006552", ["folliculitis"], "Hair follicle"),
  c("NCIT:C99087", ["boil"], "Hair follicle"),
  c("MONDO:0021036", ["keratosis pilaris"], "Hair follicle"),
  t("MONDO:0004907", ["alopecia", "hair loss"], "Hair follicle"),
  c("DOID:1382", ["heat rash"], "Eccrine sweat gland"),
  t("NCIT:C78345", ["hyperhidrosis"], "Eccrine sweat gland"),
  c("MONDO:0006559", ["hidradenitis suppurativa"], "Apocrine sweat gland"),
  t(
    "DOID:8717",
    ["bedsore", "pressure ulcer"],
    "Epidermis",
    "Dermis",
    "Hypodermis",
  ),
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
