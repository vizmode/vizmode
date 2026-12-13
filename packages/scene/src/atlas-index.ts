/**
 * Every anatomy figure's name, title, size and parts (atlas.ts), which a
 * story may name before any figure has loaded. Written by
 * scripts/anatomy.ts; do not edit by hand.
 */

export interface FigureEntry {
  readonly title: string;
  readonly view: string;
  readonly width: number;
  readonly height: number;
  readonly parts: readonly {
    readonly key: string;
    readonly name: string;
    readonly system: string;
  }[];
}

export const FIGURES: Readonly<Record<string, FigureEntry>> = {
  heart: {
    title: "The heart, from the front",
    view: "front",
    width: 1000,
    height: 939,
    parts: [
      {
        key: "ventricles",
        name: "Ventricles",
        system: "muscle",
      },
      {
        key: "left_atrium",
        name: "Left atrium",
        system: "muscle",
      },
      {
        key: "right_atrium",
        name: "Right atrium",
        system: "muscle",
      },
      {
        key: "aorta",
        name: "Aorta",
        system: "oxygenated",
      },
      {
        key: "pulmonary_artery",
        name: "Pulmonary artery",
        system: "deoxygenated",
      },
      {
        key: "superior_vena_cava",
        name: "Superior vena cava",
        system: "deoxygenated",
      },
      {
        key: "inferior_vena_cava",
        name: "Inferior vena cava",
        system: "deoxygenated",
      },
      {
        key: "pulmonary_veins",
        name: "Pulmonary veins",
        system: "oxygenated",
      },
      {
        key: "left_coronary_artery",
        name: "Left coronary artery",
        system: "coronary",
      },
      {
        key: "right_coronary_artery",
        name: "Right coronary artery",
        system: "coronary",
      },
      {
        key: "cardiac_veins",
        name: "Cardiac veins",
        system: "vein",
      },
    ],
  },
  heart_inside: {
    title: "Inside the heart: the four chambers",
    view: "front",
    width: 1000,
    height: 1152,
    parts: [
      {
        key: "ventricles",
        name: "Ventricles",
        system: "muscle",
      },
      {
        key: "left_atrium",
        name: "Left atrium",
        system: "muscle",
      },
      {
        key: "right_atrium",
        name: "Right atrium",
        system: "muscle",
      },
      {
        key: "inferior_vena_cava",
        name: "Inferior vena cava",
        system: "deoxygenated",
      },
      {
        key: "pulmonary_veins",
        name: "Pulmonary veins",
        system: "oxygenated",
      },
      {
        key: "mitral_valve",
        name: "Mitral valve",
        system: "valve",
      },
      {
        key: "tricuspid_valve",
        name: "Tricuspid valve",
        system: "valve",
      },
      {
        key: "papillary_muscles",
        name: "Papillary muscles",
        system: "muscle",
      },
    ],
  },
};

export const FIGURE_NAMES: readonly string[] = Object.keys(FIGURES);
