import { statusInfo } from "./reportRules";

const TONES = {
  success: "bg-success/10 text-success",
  warning: "bg-warning/20 text-ink",
  danger: "bg-danger/10 text-danger",
};

// "Ready" / "Generating" / "Failed" pill. The word is always shown, so colour is never the only signal.
export default function ReportStatusBadge({ status }) {
  const info = statusInfo(status);
  return <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONES[info.tone]}`}>{info.label}</span>;
}
