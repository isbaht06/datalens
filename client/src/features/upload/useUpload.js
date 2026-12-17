import { useCallback, useRef, useState } from "react";
import { deleteDataset, uploadDataset } from "../../services/api";
import { validateFile } from "./uploadValidation";
import { switchWorksheet } from "./worksheetSwitch";

// All upload screen state in one place.
// status: 'idle' -> 'selected' -> 'uploading' -> 'success', or 'error' at any point.
// notice / switchError are messages for a worksheet switch (see switchSheet below).
const INITIAL = {
  status: "idle",
  file: null,
  sheet: "",
  progress: 0,
  result: null,
  error: null,
  notice: null,
  switchError: null,
};

const REMOVE_FAILED_NOTICE =
  "The new worksheet was saved, but the previous copy could not be removed. It is still listed in My Datasets.";

export function useUpload(limits) {
  const [state, setState] = useState(INITIAL);
  // Numbers each request, so the answer to an outdated one (after Reset or a new file) is ignored.
  const latestRequest = useRef(0); //counter that is used to identify the newest request.
  const { file: savedFile, result: savedResult } = state;

  const reset = useCallback(() => {
    latestRequest.current += 1; //invalidates any earlier request response.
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

  // Sends the file to the server, which validates, parses AND saves it.
  // `sheet` is optional (Excel worksheet name).
  const upload = useCallback(async (file, sheet = "") => {
    latestRequest.current += 1;
    const requestId = latestRequest.current;
    setState({ ...INITIAL, status: "uploading", file, sheet });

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
        ...INITIAL,
        status: "success",
        file,
        sheet: result.sheetName ?? "",
        progress: 100,
        result,
      });
    } catch (error) {
      if (requestId !== latestRequest.current) return;
      setState({
        ...INITIAL,
        status: "error",
        file,
        sheet,
        error: {
          code: error.code ?? "UNKNOWN_ERROR",
          message: error.message ?? "The upload failed. Please try again.",
          local: false,
        },
      });
    }
  }, []);

  // Chooses another worksheet of the file that was just saved. The new worksheet becomes a new
  // dataset and the previous one is deleted only AFTER the new one was saved, so a workbook never
  // leaves duplicates behind. If the switch fails, the previous dataset stays on screen.
  const switchSheet = useCallback(
    async (sheet) => {
      if (!savedFile || !savedResult) return;
      latestRequest.current += 1;
      const requestId = latestRequest.current;
      setState({ ...INITIAL, status: "uploading", file: savedFile, sheet });

      try {
        const { result, removeError } = await switchWorksheet({
          upload: () =>
            uploadDataset(savedFile, {
              sheet,
              onProgress: (progress) => {
                if (requestId === latestRequest.current)
                  setState((current) => ({ ...current, progress }));
              },
            }),
          remove: deleteDataset,
          previousId: savedResult.datasetId,
        });
        if (requestId !== latestRequest.current) return;
        setState({
          ...INITIAL,
          status: "success",
          file: savedFile,
          sheet: result.sheetName ?? sheet,
          progress: 100,
          result,
          notice: removeError ? REMOVE_FAILED_NOTICE : null,
        });
      } catch (error) {
        if (requestId !== latestRequest.current) return;
        setState({
          ...INITIAL,
          status: "success",
          file: savedFile,
          sheet: savedResult.sheetName ?? "",
          progress: 100,
          result: savedResult, // the dataset that was already saved is still valid
          switchError: {
            code: error.code ?? "UNKNOWN_ERROR",
            message: error.message ?? "The worksheet could not be loaded.",
          },
        });
      }
    },
    [savedFile, savedResult],
  );

  return { ...state, chooseFiles, upload, switchSheet, reset };
}
