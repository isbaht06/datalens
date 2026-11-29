// Switching to another worksheet creates a NEW dataset from the same file, so the previous
// copy must be removed or every switch would leave a duplicate behind 
// Order matters: upload FIRST, delete SECOND. If the upload fails nothing was lost.

/**
 * @param {{ upload: () => Promise<{datasetId: string}>,
 *           remove: (id: string) => Promise<unknown>,
 *           previousId?: string }} actions
 * @returns {Promise<{ result: object, removeError: object|null }>}
 *   Rejects when the upload fails (the previous dataset is then untouched). A failed removal
 *   does not reject: the new dataset is valid, so it is returned with the removal error.
 */
export async function switchWorksheet({ upload, remove, previousId }) {
  const result = await upload();

  let removeError = null;
  if (previousId && previousId !== result.datasetId) {
    try {
      await remove(previousId);
    } catch (error) {
      // "Not found" means it is already gone, which is exactly what we wanted.
      if (error?.code !== "DATASET_NOT_FOUND") removeError = error;
    }
  }
  return { result, removeError };
}
