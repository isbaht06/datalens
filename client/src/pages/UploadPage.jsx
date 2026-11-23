import { useEffect, useState } from "react";
import PageHeader from "../components/ui/PageHeader";
import { getConfig } from "../services/api";
import DropZone from "../features/upload/DropZone";
import UploadResult from "../features/upload/UploadResult";
import {
  SelectedFile,
  UploadError,
  UploadProgress,
} from "../features/upload/UploadPanels";
import { DEFAULT_EXTENSIONS } from "../features/upload/uploadValidation";
import { useUpload } from "../features/upload/useUpload";

// Route: /upload   (FR-01, FR-02)
// One page, six states (idle, selected, uploading, success, error variants), no extra routes.
export default function UploadPage() {
  // Limits come from the server. Until they arrive (or if the server is down) the defaults are
  // used, and the server still validates everything.
  const [limits, setLimits] = useState({
    maxUploadMb: null,
    allowedExtensions: DEFAULT_EXTENSIONS,
  });

  useEffect(() => {
    let active = true;
    getConfig()
      .then((data) => {
        if (active)
          setLimits({
            maxUploadMb: data.maxUploadMb,
            allowedExtensions: data.allowedExtensions,
          });
      })
      .catch(() => {}); // a failed config request is not fatal here
    return () => {
      active = false;
    };
  }, []);

  const uploader = useUpload(limits);
  const { status, file, sheet, progress, result, error } = uploader;

  return (
    <>
      <PageHeader
        title="Upload Dataset"
        description="Add a CSV or Excel file to analyse, explore and get AI-powered insights."
      />
      <div className="mx-auto max-w-4xl space-y-6">
        {status === "idle" && (
          <DropZone
            onFiles={uploader.chooseFiles}
            maxUploadMb={limits.maxUploadMb}
            allowedExtensions={limits.allowedExtensions}
          />
        )}
        {status === "selected" && (
          <SelectedFile
            file={file}
            onUpload={() => uploader.upload(file)}
            onRemove={uploader.reset}
          />
        )}
        {status === "uploading" && (
          <UploadProgress file={file} progress={progress} />
        )}
        {status === "error" && (
          <UploadError
            error={error}
            file={file}
            onRetry={() => uploader.upload(file, sheet)}
            onReset={uploader.reset}
          />
        )}
        {status === "success" && (
          <UploadResult
            result={result}
            onSheetChange={(name) => uploader.upload(file, name)}
            onUploadAnother={uploader.reset}
          />
        )}
      </div>
    </>
  );
}
