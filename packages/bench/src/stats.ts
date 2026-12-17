/** The few statistics the bench's report needs, written out. */

export const mean = (xs: readonly number[]): number =>
  xs.length === 0 ? NaN : xs.reduce((a, b) => a + b, 0) / xs.length;

export const median = (xs: readonly number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length === 0
    ? NaN
    : s.length % 2 === 1
      ? s[m]!
      : (s[m - 1]! + s[m]!) / 2;
};

/** Ranks from 1, ties sharing their mean rank. */
export function ranks(xs: readonly number[]): number[] {
  const order = xs.map((x, i) => [x, i] as const).sort((a, b) => a[0] - b[0]);
  const out = new Array<number>(xs.length);
  for (let i = 0; i < order.length;) {
    let j = i;
    while (j + 1 < order.length && order[j + 1]![0] === order[i]![0]) {
      j++;
    }
    for (let k = i; k <= j; k++) {
      out[order[k]![1]] = (i + j) / 2 + 1;
    }
    i = j + 1;
  }
  return out;
}

export function pearson(xs: readonly number[], ys: readonly number[]): number {
  const mx = mean(xs);
  const my = mean(ys);
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < xs.length; i++) {
    const dx = xs[i]! - mx;
    const dy = ys[i]! - my;
    sxy += dx * dy;
    sxx += dx * dx;
    syy += dy * dy;
  }
  return sxx === 0 || syy === 0 ? NaN : sxy / Math.sqrt(sxx * syy);
}

/** Spearman's ρ: Pearson's r of the ranks. */
export const spearman = (
  xs: readonly number[],
  ys: readonly number[],
): number => pearson(ranks(xs), ranks(ys));

/** The mean absolute difference of paired values. */
export const meanAbsDiff = (
  xs: readonly number[],
  ys: readonly number[],
): number => mean(xs.map((x, i) => Math.abs(x - ys[i]!)));

/**
 * Krippendorff's α for two raters on an interval scale, over the items
 * both rated: 1 − observed disagreement / expected disagreement.
 */
export function alphaInterval(
  xs: readonly number[],
  ys: readonly number[],
): number {
  const n = xs.length;
  if (n < 2) {
    return NaN;
  }
  const all = [...xs, ...ys];
  let observed = 0;
  for (let i = 0; i < n; i++) {
    observed += (xs[i]! - ys[i]!) ** 2;
  }
  observed /= n;
  let expected = 0;
  for (let i = 0; i < all.length; i++) {
    for (let j = 0; j < all.length; j++) {
      expected += (all[i]! - all[j]!) ** 2;
    }
  }
  expected /= all.length * (all.length - 1);
  return expected === 0 ? NaN : 1 - observed / expected;
}

/** A seeded generator, so a report's intervals are the same each time. */
function generator(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/**
 * A 95% interval of a mean over clusters, by the bootstrap: prompts are
 * drawn with replacement, each bringing all its stories, so stories of
 * one prompt are never treated as independent.
 */
export function clusterInterval(
  clusters: readonly (readonly number[])[],
  draws = 2000,
): [number, number] {
  const filled = clusters.filter((c) => c.length > 0);
  if (filled.length < 2) {
    return [NaN, NaN];
  }
  const next = generator(filled.length * 7919);
  const means: number[] = [];
  for (let d = 0; d < draws; d++) {
    const values: number[] = [];
    for (let i = 0; i < filled.length; i++) {
      values.push(...filled[Math.floor(next() * filled.length)]!);
    }
    means.push(mean(values));
  }
  means.sort((a, b) => a - b);
  return [means[Math.floor(draws * 0.025)]!, means[Math.floor(draws * 0.975)]!];
}
