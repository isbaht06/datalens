// Small rules shared by the delete screens (Day 12). Plain functions, tested with node --test.

// The API says the thing is already gone: for a delete that is the result the user wanted, so the
// screen treats it as success instead of showing an error.
const GONE_CODES = ["DATASET_NOT_FOUND", "REPORT_NOT_FOUND"];
export const isAlreadyDeleted = (error) => GONE_CODES.includes(error?.code);

/**
 * The sentence shown in the dialog when a delete failed. `kind` is "dataset" or "report".
 * A dataset delete runs in steps (file, related records, record), so it is safe to press Delete
 * again: the retry finishes whatever is left.
 */
export function describeDeleteError(error, kind) {
  const message = error?.message || "The delete did not work.";
  return kind === "dataset"
    ? `${message} Press Delete again to retry; a repeated delete finishes any part that was left over.`
    : `${message} Press Delete again to retry.`;
}
