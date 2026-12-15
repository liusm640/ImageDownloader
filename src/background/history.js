import { LIMITS } from '../shared/protocol.js';

export const STORAGE_KEYS = Object.freeze({
  DEDUPE: 'dedupeIndex',
  RECENT: 'recentDownloads'
});

let writeQueue = Promise.resolve();

function enqueue(task) {
  const next = writeQueue.then(task, task);
  writeQueue = next.catch(() => {});
  return next;
}

function normalizeIndex(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const entries = Object.entries(value).filter(([, entry]) =>
    entry && typeof entry === 'object' &&
    typeof entry.downloadId === 'number' &&
    typeof entry.filename === 'string'
  );
  return Object.fromEntries(entries);
}

function normalizeRecent(value) {
  if (!Array.isArray(value)) return [];
  return value.filter((entry) =>
    entry && typeof entry === 'object' &&
    typeof entry.filename === 'string' &&
    typeof entry.at === 'number'
  );
}

export async function getDedupeIndex() {
  const data = await chrome.storage.local.get(STORAGE_KEYS.DEDUPE);
  return normalizeIndex(data[STORAGE_KEYS.DEDUPE]);
}

export async function getDedupeEntry(hash) {
  const index = await getDedupeIndex();
  return index[hash] || null;
}

export async function removeDedupeEntry(hash) {
  return enqueue(async () => {
    const index = await getDedupeIndex();
    if (!index[hash]) return;
    delete index[hash];
    await chrome.storage.local.set({ [STORAGE_KEYS.DEDUPE]: index });
  });
}

export async function recordSuccess({ hash, downloadId, filename }) {
  return enqueue(async () => {
    const data = await chrome.storage.local.get([STORAGE_KEYS.DEDUPE, STORAGE_KEYS.RECENT]);
    const index = normalizeIndex(data[STORAGE_KEYS.DEDUPE]);
    const recent = normalizeRecent(data[STORAGE_KEYS.RECENT]);

    index[hash] = { downloadId, filename, at: Date.now() };

    const entries = Object.entries(index)
      .sort((a, b) => (b[1].at || 0) - (a[1].at || 0))
      .slice(0, LIMITS.MAX_DEDUPE_ENTRIES);
    const prunedIndex = Object.fromEntries(entries);

    const entry = { hash, filename, at: Date.now(), downloadId };
    const nextRecent = [entry, ...recent.filter((item) => item.hash !== hash)]
      .slice(0, LIMITS.MAX_RECENT_DOWNLOADS);

    await chrome.storage.local.set({
      [STORAGE_KEYS.DEDUPE]: prunedIndex,
      [STORAGE_KEYS.RECENT]: nextRecent
    });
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
