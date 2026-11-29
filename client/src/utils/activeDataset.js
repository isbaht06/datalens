// Remembers which dataset the user is working on, so the sidebar entry routes
// (/analysis, /explorer, /assistant) can open that dataset's own page.
// Only the dataset ID is stored; dataset data always comes from the API.
// The ID is saved when a real dataset is opened or uploaded, and cleared when the API says
// the dataset no longer exists. `storage` is only a parameter so tests can pass a fake one.
export const ACTIVE_DATASET_KEY = "datalens.activeDatasetId";

// Storage can be blocked by browser privacy settings, so every access is guarded.
const browserStorage = () => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

export function getActiveDatasetId(storage = browserStorage()) {
  try {
    return storage?.getItem(ACTIVE_DATASET_KEY) || null;
  } catch {
    return null;
  }
}

export function setActiveDatasetId(id, storage = browserStorage()) {
  if (typeof id !== "string" || id === "") return;
  try {
    storage?.setItem(ACTIVE_DATASET_KEY, id);
  } catch {
    // Not being able to remember the dataset is not an error worth showing.
  }
}

/** Forgets the active dataset. With `onlyIfId`, only when that exact dataset is the active one. */
export function clearActiveDatasetId(onlyIfId, storage = browserStorage()) {
  try {
    if (
      onlyIfId !== undefined &&
      storage?.getItem(ACTIVE_DATASET_KEY) !== onlyIfId
    )
      return;
    storage?.removeItem(ACTIVE_DATASET_KEY);
  } catch {
    // Same as above.
  }
}
