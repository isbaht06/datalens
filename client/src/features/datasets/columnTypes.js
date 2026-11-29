// Display information for the column types the server saves (decision D44).
// A type the server did not set (null: all cells empty, or a dataset saved before type
// detection) is shown as "Unknown".

export const COLUMN_TYPES = Object.freeze({
  numeric: {
    label: "Numeric",
    dot: "bg-primary",
    description:
      "Numbers that can be calculated with (mean, minimum, maximum).",
  },
  identifier: {
    label: "Identifier",
    dot: "bg-warning",
    description:
      "Numbers used as labels, such as ids, codes or phone numbers. Excluded from numeric statistics.",
  },
  date: {
    label: "Date",
    dot: "bg-success",
    description:
      "Dates in YYYY-MM-DD or YYYY/MM/DD format, with an optional time.",
  },
  boolean: {
    label: "Boolean",
    dot: "bg-ink",
    description: "True or false values.",
  },
  categorical: {
    label: "Categorical",
    dot: "bg-muted",
    description:
      "Text or categories. Also columns that mix different kinds of values.",
  },
});

export const UNKNOWN_TYPE = Object.freeze({
  label: "Unknown",
  dot: "bg-line",
  description:
    "No type could be determined: every cell is empty, or the dataset was saved before type detection existed.",
});

const ORDER = ["numeric", "identifier", "date", "boolean", "categorical"];

const isKnownType = (type) =>
  typeof type === "string" && Object.hasOwn(COLUMN_TYPES, type);

/** Label, description and dot colour for a column type (Unknown for anything unrecognised). */
export function getTypeInfo(type) {
  return isKnownType(type) ? COLUMN_TYPES[type] : UNKNOWN_TYPE;
}

/** How many columns have each type, in a fixed order: [{ type, label, count }]. */
export function countByType(columns) {
  const counts = new Map();
  for (const column of columns) {
    const key = isKnownType(column.type) ? column.type : "unknown";
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...ORDER, "unknown"]
    .filter((key) => counts.has(key))
    .map((key) => ({
      type: key,
      label: (key === "unknown" ? UNKNOWN_TYPE : COLUMN_TYPES[key]).label,
      count: counts.get(key),
    }));
}
