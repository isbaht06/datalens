import { getTypeInfo } from "./columnTypes";

// A small label with a coloured dot. The text stays dark so it is readable on any background.
export default function ColumnTypeBadge({ type }) {
  const info = getTypeInfo(type);
  return (
    <span
      title={info.description}
      className="inline-flex items-center gap-1.5 rounded-full border border-line bg-app-bg px-2.5 py-0.5 text-xs font-medium text-ink"
    >
      <span className={`h-2 w-2 rounded-full ${info.dot}`} aria-hidden="true" />
      {info.label}
    </span>
  );
}
