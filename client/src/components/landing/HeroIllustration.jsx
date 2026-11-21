// Decorative hero graphic. It is an abstract picture, NOT data: it has no numbers,
// labels or claims, and screen readers skip it. Colours come from the HUD tokens.
const BAR_HEIGHTS = [60, 95, 75, 125, 105, 150, 135]; // heights chosen only for looks

export default function HeroIllustration() {
  const barX = (index) => 56 + index * 34;
  const trend = BAR_HEIGHTS.map(
    (height, index) => `${barX(index) + 11},${264 - height - 18}`,
  ).join(" ");

  return (
    <svg
      viewBox="0 0 480 320"
      aria-hidden="true"
      focusable="false"
      className="h-auto w-full"
    >
      <rect
        x="8"
        y="8"
        width="464"
        height="304"
        rx="20"
        strokeWidth="1.5"
        className="fill-surface stroke-line"
      />

      {/* Bar panel */}
      <rect
        x="32"
        y="32"
        width="270"
        height="256"
        rx="14"
        className="fill-primary-soft"
      />
      {BAR_HEIGHTS.map((height, index) => (
        <rect
          key={index}
          x={barX(index)}
          y={264 - height}
          width="22"
          height={height}
          rx="5"
          className={index % 2 === 0 ? "fill-primary/50" : "fill-primary"}
        />
      ))}
      <polyline
        points={trend}
        fill="none"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="stroke-success"
      />

      {/* Ring panel (no label) */}
      <rect
        x="322"
        y="32"
        width="126"
        height="120"
        rx="14"
        strokeWidth="1.5"
        className="fill-surface stroke-line"
      />
      <circle
        cx="385"
        cy="92"
        r="34"
        fill="none"
        strokeWidth="12"
        className="stroke-primary-soft"
      />
      <circle
        cx="385"
        cy="92"
        r="34"
        fill="none"
        strokeWidth="12"
        strokeLinecap="round"
        strokeDasharray="130 214"
        transform="rotate(-90 385 92)"
        className="stroke-primary"
      />

      {/* Text-line panel */}
      <rect
        x="322"
        y="168"
        width="126"
        height="120"
        rx="14"
        strokeWidth="1.5"
        className="fill-surface stroke-line"
      />
      <rect
        x="338"
        y="190"
        width="94"
        height="8"
        rx="4"
        className="fill-line"
      />
      <rect
        x="338"
        y="212"
        width="70"
        height="8"
        rx="4"
        className="fill-line"
      />
      <rect
        x="338"
        y="234"
        width="84"
        height="8"
        rx="4"
        className="fill-line"
      />
      <rect
        x="338"
        y="256"
        width="52"
        height="8"
        rx="4"
        className="fill-primary-soft"
      />
    </svg>
  );
}
