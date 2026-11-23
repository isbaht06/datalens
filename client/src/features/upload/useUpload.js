import { useCallback, useRef, useState } from "react";
import { uploadDataset } from "../../services/api";
import { validateFile } from "./uploadValidation";

// All upload screen state in one place.
// status: 'idle' -> 'selected' -> 'uploading' -> 'success', or 'error' at any point.
const INITIAL = {
  status: "idle",
  file: null,
  sheet: "",
  progress: 0,
  result: null,
  error: null,
};

export function useUpload(limits) {
  const [state, setState] = useState(INITIAL);
  // Numbers each request, so the answer to an outdated one (after Reset or a new file) is ignored.
  const latestRequest = useRef(0);

  const reset = useCallback(() => {
    latestRequest.current += 1;
    setState(INITIAL);
  }, []);

  // Called with the files from the picker or from a drop. Checks them locally first.
  const chooseFiles = useCallback(
    (files) => {
      latestRequest.current += 1;
      if (files.length !== 1) {
        setState({
          ...INITIAL,
          status: "error",
          error: {
            code: "INVALID_UPLOAD",
            message: "Please choose exactly one file.",
            local: true,
          },
        });
        return;
      }
      const [file] = files;
      const problem = validateFile(file, limits);
      setState(
        problem
          ? {
              ...INITIAL,
              status: "error",
              file,
              error: { ...problem, local: true },
            }
          : { ...INITIAL, status: "selected", file },
      );
    },
    [limits],
  );

  // Sends the file to the server. `sheet` is optional (Excel worksheet name).
  const upload = useCallback(async (file, sheet = "") => {
    latestRequest.current += 1;
    const requestId = latestRequest.current;
    setState({
      status: "uploading",
      file,
      sheet,
      progress: 0,
      result: null,
      error: null,
    });

    try {
      const result = await uploadDataset(file, {
        sheet,
        onProgress: (progress) => {
          if (requestId === latestRequest.current)
            setState((current) => ({ ...current, progress }));
        },
      });
      if (requestId !== latestRequest.current) return;
      setState({
        status: "success",
        file,
        sheet: result.sheetName ?? "",
        progress: 100,
        result,
        error: null,
      });
    } catch (error) {
      if (requestId !== latestRequest.current) return;
      setState({
        status: "error",
        file,
        sheet,
        progress: 0,
        result: null,
        error: {
          code: error.code ?? "UNKNOWN_ERROR",
          message: error.message ?? "The upload failed. Please try again.",
          local: false,
        },
      });
    }
  }, []);

  return { ...state, chooseFiles, upload, reset };
}
