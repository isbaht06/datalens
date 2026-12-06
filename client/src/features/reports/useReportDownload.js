import { useCallback, useRef, useState } from "react";
import { fetchReportPdf } from "../../services/api";
import { savePdf } from "./savePdf";

/** Downloads a report's PDF. `busyId` is the report being fetched; `error` is the last failure (or null). */
export function useReportDownload() {
  const [state, setState] = useState({ busyId: null, error: null });
  const busy = useRef(false);

  const download = useCallback(async (report) => {
    if (busy.current) return;
    busy.current = true;
    setState({ busyId: report.reportId, error: null });
    try {
      savePdf(await fetchReportPdf(report.reportId, "download"), report.fileName);
      setState({ busyId: null, error: null });
    } catch (error) {
      setState({ busyId: null, error });
    } finally {
      busy.current = false;
    }
  }, []);

  return { ...state, download };
}
