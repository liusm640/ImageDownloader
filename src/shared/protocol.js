export const ACTIONS = Object.freeze({
  DOWNLOAD: 'image-downloader:download',
  DOWNLOAD_STATUS: 'image-downloader:status',
  GET_RECENT: 'image-downloader:get-recent',
  CLEAR_RECENT: 'image-downloader:clear-recent',
  OFFSCREEN_FETCH: 'image-downloader:offscreen-fetch',
  OFFSCREEN_SAVE: 'image-downloader:offscreen-save',
  OFFSCREEN_RELEASE: 'image-downloader:offscreen-release',
  OFFSCREEN_RELEASE_ALL: 'image-downloader:offscreen-release-all'
});

export const STATUS = Object.freeze({
  SUCCESS: 'success',
  DUPLICATE: 'duplicate',
  ERROR: 'error'
});

export const TARGETS = Object.freeze({
  OFFSCREEN: 'offscreen'
});

export const LIMITS = Object.freeze({
  MAX_IMAGE_BYTES: 80 * 1024 * 1024,
  FETCH_TIMEOUT_MS: 30_000,
  DOWNLOAD_TIMEOUT_MS: 120_000,
  MAX_RECENT_DOWNLOADS: 20,
  MAX_DEDUPE_ENTRIES: 1000
});

export function createRequestId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}
