// Remembers which dataset the user is working on, so the sidebar entry routes
// (/analysis, /explorer, /assistant) can open that dataset's own page.
// Only the dataset ID is stored; dataset data always comes from the API.
// From Day 4 the ID is saved when a real dataset is opened, and cleared if it no longer exists.
export const ACTIVE_DATASET_KEY = "datalens.activeDatasetId";

export function getActiveDatasetId() {
  try {
    return window.localStorage.getItem(ACTIVE_DATASET_KEY) || null;
  } catch {
    return null; // storage can be blocked by browser privacy settings
  }
}
