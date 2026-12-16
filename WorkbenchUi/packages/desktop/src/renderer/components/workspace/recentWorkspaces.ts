/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export const DEFAULT_RECENT_WS_KEY = 'workbench:recent-workspaces';
const MAX_RECENT_WORKSPACES = 5;

export const getRecentWorkspaces = (storageKey: string = DEFAULT_RECENT_WS_KEY): string[] => {
  try {
    return JSON.parse(localStorage.getItem(storageKey) ?? '[]');
  } catch {
    return [];
  }
};

export const addRecentWorkspace = (path: string, storageKey: string = DEFAULT_RECENT_WS_KEY): void => {
  try {
    const prev = getRecentWorkspaces(storageKey);
    const next = [path, ...prev.filter((item) => item !== path)].slice(0, MAX_RECENT_WORKSPACES);
    localStorage.setItem(storageKey, JSON.stringify(next));
  } catch {}
};

/**
 * Replace the list wholesale. Used when a caller has verified which entries
 * still exist on disk: the recent list is only a cache, so it must be able to
 * shed entries that were deleted outside the app.
 */
export const setRecentWorkspaces = (paths: string[], storageKey: string = DEFAULT_RECENT_WS_KEY): void => {
  try {
    localStorage.setItem(storageKey, JSON.stringify(paths.slice(0, MAX_RECENT_WORKSPACES)));
  } catch {}
};
