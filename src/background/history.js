import { LIMITS } from '../shared/protocol.js';

export const STORAGE_KEYS = Object.freeze({
  RECENT: 'recentDownloads'
});

let writeQueue = Promise.resolve();

function enqueue(task) {
  const next = writeQueue.then(task, task);
  writeQueue = next.catch(() => {});
  return next;
}

function normalizeRecent(value) {
  if (!Array.isArray(value)) return [];
  return value.filter((entry) =>
    entry && typeof entry === 'object' &&
    typeof entry.filename === 'string' &&
    typeof entry.at === 'number'
  );
}

export async function recordRecent({ filename }) {
  return enqueue(async () => {
    const data = await chrome.storage.local.get(STORAGE_KEYS.RECENT);
    const recent = normalizeRecent(data[STORAGE_KEYS.RECENT]);
    const nextRecent = [
      { filename, at: Date.now() },
      ...recent
    ].slice(0, LIMITS.MAX_RECENT_DOWNLOADS);
    await chrome.storage.local.set({ [STORAGE_KEYS.RECENT]: nextRecent });
  });
}

export async function getRecentDownloads() {
  const data = await chrome.storage.local.get(STORAGE_KEYS.RECENT);
  return normalizeRecent(data[STORAGE_KEYS.RECENT])
    .sort((a, b) => b.at - a.at)
    .slice(0, LIMITS.MAX_RECENT_DOWNLOADS);
}

export async function clearRecentDownloads() {
  return enqueue(async () => {
    await chrome.storage.local.set({ [STORAGE_KEYS.RECENT]: [] });
  });
}
