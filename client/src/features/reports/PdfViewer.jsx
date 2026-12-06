import { Download, ExternalLink } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import Button from "../../components/ui/Button";
import { useAsyncData } from "../../hooks/useAsyncData";
import { fetchReportPdf } from "../../services/api";
import { ErrorPanel, LoadingPanel } from "../datasets/StatePanels";
import { savePdf } from "./savePdf";

// Shows the REAL stored PDF of a report in the page.
// The PDF is fetched with axios and shown from a blob: URL of this page, so the browser's own PDF
// viewer draws it inside an <iframe> without the API's frame-blocking security headers (Helmet's
// X-Frame-Options and CSP frame-ancestors) having to be relaxed. Mobile browsers that cannot show
// a PDF inline get the "Open in a new tab" and "Download" buttons.
export default function PdfViewer({ reportId, fileName, title }) {
  const load = useCallback(() => fetchReportPdf(reportId, "preview"), [reportId]);
  const { status, data: blob, error, reload } = useAsyncData(load);

  if (status === "loading") return <LoadingPanel label="Loading the PDF…" />;
  if (status === "error") return <ErrorPanel title="Could not load the PDF" error={error} onRetry={reload} />;
  return <PdfFrame blob={blob} fileName={fileName} title={title} />;
}

function PdfFrame({ blob, fileName, title }) {
  const [url, setUrl] = useState(null);

  // The blob URL belongs to this component: created when the blob arrives, revoked when it goes
  // away. (Creating it in an effect keeps React StrictMode's extra mount/unmount harmless.)
  useEffect(() => {
    const objectUrl = URL.createObjectURL(blob);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the URL is an external resource owned by this effect
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [blob]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted">If the preview stays blank in your browser, open the PDF in a new tab or download it.</p>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" icon={ExternalLink} disabled={!url} onClick={() => window.open(url, "_blank", "noopener")}>
            Open in new tab
          </Button>
          <Button variant="secondary" size="sm" icon={Download} onClick={() => savePdf(blob, fileName)}>
            Download
          </Button>
        </div>
      </div>
      {url && <iframe title={`PDF preview: ${title}`} src={url} className="h-[75vh] min-h-[520px] w-full rounded-lg border border-line bg-app-bg" />}
    </div>
  );
}
