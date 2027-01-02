/**
 * Where each element on Earth was mostly made, as NASA's Periodic Table of
 * the Elements: Origins of the Elements gives it (2021, public domain, from
 * data by Jennifer Johnson): one source, or two where both gave about as
 * much. And each one's place in the table.
 */

export type Origin =
  | "bang"
  | "great"
  | "small"
  | "dwarf"
  | "merge"
  | "rays"
  | "decay"
  | "people";

const MADE: readonly (readonly [readonly Origin[], string])[] = [
  [["bang"], "H He"],
  [["rays"], "Be B"],
  [["small"], "Li C N Sr Y Zr Nb Ba Tl Ce"],
  [["great"], "O F Ne Na Mg Al Si P Cl K Sc Ga Ge As Se Br Kr Rb"],
  [["dwarf"], "Ti V Cr Mn Fe Co Ni"],
  [
    ["merge"],
    "Ru Rh Ag In Sb I Xe Cs Re Os Ir Pt Au Bi Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Th U Pu",
  ],
  [["decay"], "Tc Po At Rn Fr Ra Pm Ac Pa Np"],
  [
    ["people"],
    "Am Cm Bk Cf Es Fm Md No Lr Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og",
  ],
  [["great", "dwarf"], "S Ar Ca Cu Zn"],
  [["merge", "small"], "Mo Pd Cd Sn Te Hf Ta W Hg Pb La Pr Nd"],
];
export const ORIGINS: Readonly<Record<string, readonly Origin[]>> =
  Object.fromEntries(
    MADE.flatMap(([from, symbols]) =>
      symbols.split(" ").map((s) => [s, from] as const),
    ),
  );

const IN_ORDER =
  "H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og".split(
    " ",
  );
/** An element's column and row: the two long rows below are 8 and 9. */
const placeOf = (n: number): readonly [number, number] => {
  if (n <= 2) {
    return [n === 1 ? 1 : 18, 1];
  }
  if (n <= 18) {
    const k = (n - 3) % 8;
    return [k < 2 ? k + 1 : k + 11, n <= 10 ? 2 : 3];
  }
  if (n <= 54) {
    return [((n - 19) % 18) + 1, n <= 36 ? 4 : 5];
  }
  const row = n <= 86 ? 6 : 7;
  const k = n - (row === 6 ? 55 : 87);
  return k < 2 ? [k + 1, row] : k < 17 ? [k + 2, row + 2] : [k - 13, row];
};
export const PLACES: readonly {
  readonly symbol: string;
  readonly column: number;
  readonly row: number;
}[] = IN_ORDER.map((symbol, i) => {
  const [column, row] = placeOf(i + 1);
  return { symbol, column, row };
});
