// Pure maths for Day 7 (correlation and trend direction). No I/O, no dependencies.
// Every function expects arrays of finite numbers and never returns NaN or Infinity.

/** A correlation needs at least this many complete (x, y) pairs. */
export const MIN_PAIRS = 5;

const allEqual = (values) => values.every((value) => value === values[0]);
const finiteOrNull = (value) => (Number.isFinite(value) ? value : null);

/**
 * Pearson correlation coefficient r of paired values (two-pass formula for accuracy).
 *   r = Σ(x - x̄)(y - ȳ) / ( √Σ(x - x̄)² · √Σ(y - ȳ)² )
 * Only complete pairs belong here. Returns { status: "ok", r } or { status: "skipped", reason }:
 *   TOO_FEW_PAIRS  fewer than MIN_PAIRS pairs
 *   NO_VARIANCE    x or y is constant (r is undefined)
 *   NON_FINITE     the numbers are too large to calculate safely
 * r is clamped to [-1, 1] to remove tiny rounding errors.
 */
export function pearson(xs, ys) {
  if (xs.length !== ys.length) throw new Error("pearson needs two lists of the same length.");
  const n = xs.length;
  if (n < MIN_PAIRS) return { status: "skipped", reason: "TOO_FEW_PAIRS" };
  // Compare values directly: the mean of identical decimals can differ by rounding.
  if (allEqual(xs) || allEqual(ys)) return { status: "skipped", reason: "NO_VARIANCE" };

  let sumX = 0;
  let sumY = 0;
  for (let i = 0; i < n; i += 1) {
    sumX += xs[i];
    sumY += ys[i];
  }
  const meanX = sumX / n;
  const meanY = sumY / n;
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (let i = 0; i < n; i += 1) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }
  // Squares of very large deviations overflow; a result built from them would be wrong.
  if (![sxx, syy, sxy].every(Number.isFinite)) return { status: "skipped", reason: "NON_FINITE" };
  const r = sxy / (Math.sqrt(sxx) * Math.sqrt(syy));
  if (!Number.isFinite(r)) return { status: "skipped", reason: "NON_FINITE" };
  return { status: "ok", r: Math.max(-1, Math.min(1, r)) };
}

/** Plain-language strength of |r|: <0.2 negligible, <0.4 weak, <0.6 moderate, <0.8 strong, else very strong. */
export function correlationStrength(r) {
  const size = Math.abs(r);
  if (size < 0.2) return "negligible";
  if (size < 0.4) return "weak";
  if (size < 0.6) return "moderate";
  if (size < 0.8) return "strong";
  return "very strong";
}

/**
 * Least-squares line y = intercept + slope · x with R² (share of the variation the line explains).
 * Needs at least 2 points and a varying x. R² is null when y is constant.
 */
export function linearRegression(xs, ys) {
  const n = xs.length;
  if (n < 2 || allEqual(xs)) return null;
  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = ys.reduce((a, b) => a + b, 0) / n;
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (let i = 0; i < n; i += 1) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }
  const slope = sxy / sxx;
  const r2 = allEqual(ys) ? null : (sxy * sxy) / (sxx * syy);
  if (!Number.isFinite(slope)) return null;
  return { slope, intercept: meanY - slope * meanX, r2: finiteOrNull(r2) };
}

// ---- trend direction (descriptive only, never a forecast) ----

/** A trend needs at least this many periods that actually contain data. */
export const TREND_MIN_PERIODS = 4;
/** The line must explain at least this share of the variation to be called a clear trend. */
export const TREND_MIN_R2 = 0.5;
/** A fitted change smaller than this share of the series' typical level counts as flat. */
export const TREND_FLAT_THRESHOLD = 0.05;

/**
 * Describes how a series moved over time. `offsets` are the real calendar positions of the
 * periods (so a missing period widens the gap instead of being treated as a zero), `values`
 * the aggregated value of each period that has data.
 *
 * Direction rules, in this order:
 *   flat     every value is equal, OR the fitted line changes by less than 5% of the mean
 *            absolute level between the first and last period (a near-zero slope)
 *   rising / falling   the line explains at least 50% of the variation (R² >= 0.5)
 *   unclear  otherwise (the values move, but not along a straight line)
 * This describes the past data only. It is not a forecast.
 */
export function describeTrend(offsets, values) {
  const first = values[0];
  const last = values[values.length - 1];
  const change = last - first;
  const base = {
    firstValue: first,
    lastValue: last,
    change: finiteOrNull(change),
    changePercent: first !== 0 ? finiteOrNull((change / Math.abs(first)) * 100) : null,
  };

  if (allEqual(values)) return { ...base, direction: "flat", slope: 0, r2: null, relativeChange: 0 };

  const fit = linearRegression(offsets, values);
  if (!fit) return { ...base, direction: "unclear", slope: null, r2: null, relativeChange: null };

  const fittedChange = fit.slope * (offsets[offsets.length - 1] - offsets[0]);
  const level = values.reduce((total, value) => total + Math.abs(value), 0) / values.length;
  const relativeChange = level > 0 ? Math.abs(fittedChange) / level : null;
  const slope = finiteOrNull(fit.slope);
  const common = { ...base, slope, r2: fit.r2, relativeChange: finiteOrNull(relativeChange) };

  if (slope === null || relativeChange === null) return { ...common, direction: "unclear" };
  if (relativeChange < TREND_FLAT_THRESHOLD) return { ...common, direction: "flat" };
  if (fit.r2 !== null && fit.r2 >= TREND_MIN_R2) {
    return { ...common, direction: slope > 0 ? "rising" : "falling" };
  }
  return { ...common, direction: "unclear" };
}
