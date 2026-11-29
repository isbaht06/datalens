// Pure number helpers for the statistics strategy. No dependencies, no I/O.
// Every function expects an array of finite numbers.

/** Sum of the values. */
export function sum(values) {
  let total = 0;
  for (const value of values) total += value;
  return total;
}

/**
 * Quantile of an ALREADY SORTED array by linear interpolation (Excel QUARTILE.INC, R-7):
 * position = (n - 1) * p. Example: [50, 52, 53, 54, ...] with p = 0.25 gives 53.5.
 */
export function quantileSorted(sorted, p) {
  const position = (sorted.length - 1) * p;
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (position - lower);
}

/**
 * SAMPLE standard deviation (divides by n - 1). Needs at least 2 values, otherwise null.
 * A constant column gives 0.
 */
export function sampleStdDev(values, mean) {
  if (values.length < 2) return null;
  let squares = 0;
  for (const value of values) squares += (value - mean) ** 2;
  return Math.sqrt(squares / (values.length - 1));
}

/**
 * Full numeric summary of a non-empty list of finite numbers, or null for an empty list.
 * Quartiles use linear interpolation; standard deviation is the sample SD (null for one value).
 */
export function summarizeNumbers(values) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const total = sum(sorted);
  const mean = total / sorted.length;
  const q1 = quantileSorted(sorted, 0.25);
  const q3 = quantileSorted(sorted, 0.75);
  return {
    count: sorted.length,
    sum: total,
    min: sorted[0],
    max: sorted[sorted.length - 1],
    mean,
    median: quantileSorted(sorted, 0.5),
    q1,
    q3,
    iqr: q3 - q1,
    stdDev: sampleStdDev(sorted, mean),
  };
}
