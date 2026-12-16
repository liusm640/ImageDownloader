import { createRequestId, LIMITS, STATUS } from '../shared/protocol.js';
import { chooseFilename } from '../shared/filename.js';
import { detectImage } from '../shared/image.js';
import { getDomFilename, processPlatformUrl, resolveImageUrl } from '../shared/platform.js';
import { sha256Hex } from '../shared/sha256.js';
import { findImageTarget } from '../content/image-target.js';
import { StatusIndicator } from '../content/indicator.js';

const STORAGE_KEYS = Object.freeze({
  DEDUPE: 'imageDownloader.dedupeIndex',
  RECENT: 'imageDownloader.recentDownloads'
});

const indicator = new StatusIndicator();

function gmGet(key, fallback) {
  try {
    if (typeof GM_getValue === 'function') return GM_getValue(key, fallback);
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function gmSet(key, value) {
  try {
    if (typeof GM_setValue === 'function') {
      GM_setValue(key, value);
      return;
    }
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Local storage is a best-effort history; downloads still work without it.
  }
}

function normalizeIndex(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value).filter(([, entry]) =>
      entry && typeof entry === 'object' && typeof entry.filename === 'string'
    )
  );
}

function normalizeRecent(value) {
  if (!Array.isArray(value)) return [];
  return value.filter((entry) =>
    entry && typeof entry === 'object' &&
    typeof entry.filename === 'string' &&
    typeof entry.at === 'number'
  );
}

function parseResponseHeaders(rawHeaders) {
  const headers = {};
  for (const line of String(rawHeaders || '').split(/\r?\n/)) {
    const separator = line.indexOf(':');
    if (separator <= 0) continue;
    const name = line.slice(0, separator).trim().toLowerCase();
    const value = line.slice(separator + 1).trim();
    if (name) headers[name] = value;
  }
  return headers;
}

function headersFromFetch(response) {
  const headers = {};
  response.headers.forEach((value, name) => {
    headers[name.toLowerCase()] = value;
  });
  return headers;
}

function requestViaGm(url) {
  return new Promise((resolve, reject) => {
    GM_xmlhttpRequest({
      method: 'GET',
      url,
      responseType: 'arraybuffer',
      timeout: LIMITS.FETCH_TIMEOUT_MS,
      anonymous: false,
      headers: {
        Accept: 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8'
      },
      onload: (response) => {
        if (response.status >= 200 && response.status < 300) {
          resolve({
            status: response.status,
            buffer: response.response,
            headers: parseResponseHeaders(response.responseHeaders)
          });
        } else {
          reject(new Error(`图片请求返回 HTTP ${response.status}`));
        }
      },
      onerror: () => reject(new Error('图片请求失败，可能受站点访问限制')),
      ontimeout: () => reject(new Error('下载超时')),
      onabort: () => reject(new Error('下载已取消'))
    });
  });
}

async function requestViaFetch(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`图片请求返回 HTTP ${response.status}`);
  return {
    status: response.status,
    buffer: await response.arrayBuffer(),
    headers: headersFromFetch(response)
  };
}

async function requestImage(url) {
  if (/^(data|blob):/i.test(url)) return requestViaFetch(url);
  if (typeof GM_xmlhttpRequest === 'function') return requestViaGm(url);
  return requestViaFetch(url);
}

async function toArrayBuffer(value) {
  if (value instanceof ArrayBuffer) return value;
  if (ArrayBuffer.isView(value)) {
    return value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength);
  }
  if (value?.arrayBuffer) return value.arrayBuffer();
  if (typeof value === 'string') return new TextEncoder().encode(value).buffer;
  throw new Error('图片内容读取失败');
}

function triggerDownload(buffer, mime, filename) {
  const blob = new Blob([buffer], { type: mime });
  const blobUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = blobUrl;
  anchor.download = filename;
  anchor.hidden = true;
  (document.body || document.documentElement).appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
}

function recordSuccess(hash, filename) {
  const now = Date.now();
  const index = normalizeIndex(gmGet(STORAGE_KEYS.DEDUPE, {}));
  const recent = normalizeRecent(gmGet(STORAGE_KEYS.RECENT, []));

  index[hash] = { filename, at: now };
  const pruned = Object.fromEntries(
    Object.entries(index)
      .sort((a, b) => (b[1].at || 0) - (a[1].at || 0))
      .slice(0, LIMITS.MAX_DEDUPE_ENTRIES)
  );

  const nextRecent = [
    { hash, filename, at: now },
    ...recent.filter((entry) => entry.hash !== hash)
  ].slice(0, LIMITS.MAX_RECENT_DOWNLOADS);

  gmSet(STORAGE_KEYS.DEDUPE, pruned);
  gmSet(STORAGE_KEYS.RECENT, nextRecent);
}

async function handleImageClick(event, img) {
  const rawUrl = resolveImageUrl(img, window.location.href);
  const requestId = createRequestId();
  indicator.showDownloading(requestId, event.clientX, event.clientY);

  if (!rawUrl) {
    indicator.finish(requestId, STATUS.ERROR, '找不到图片地址');
    return;
  }

  try {
    const platform = processPlatformUrl(rawUrl);
    const url = platform?.url || rawUrl;
    const preferred = platform?.filename || getDomFilename(img);
    const response = await requestImage(url);
    const buffer = await toArrayBuffer(response.buffer);

    if (buffer.byteLength > LIMITS.MAX_IMAGE_BYTES) {
      throw new Error('图片超过 80 MB 大小限制');
    }

    const detected = detectImage(buffer, response.headers['content-type']);
    if (!detected) throw new Error('返回内容不是可识别的图片');

    const hash = await sha256Hex(buffer);
    const filename = chooseFilename({
      contentDisposition: response.headers['content-disposition'],
      preferred,
      url,
      mime: detected.mime,
      hash
    });

    const index = normalizeIndex(gmGet(STORAGE_KEYS.DEDUPE, {}));
    if (index[hash]) {
      indicator.finish(requestId, STATUS.DUPLICATE, index[hash].filename || filename);
      return;
    }

    triggerDownload(buffer, detected.mime, filename);
    recordSuccess(hash, filename);
    indicator.finish(requestId, STATUS.SUCCESS, filename);
  } catch (error) {
    indicator.finish(requestId, STATUS.ERROR, error?.message || '图片下载失败');
  }
}

function stopEvent(event) {
  event.preventDefault();
  event.stopPropagation();
  event.stopImmediatePropagation();
}

function installClickHandlers() {
  document.addEventListener('mousedown', (event) => {
    if (event.button !== 1) return;
    const img = findImageTarget(event.target);
    if (!img) return;
    stopEvent(event);
    void handleImageClick(event, img);
  }, true);

  document.addEventListener('auxclick', (event) => {
    if (event.button !== 1) return;
    if (!findImageTarget(event.target)) return;
    stopEvent(event);
  }, true);

  document.addEventListener('click', (event) => {
    if (event.button === 1) {
      if (findImageTarget(event.target)) stopEvent(event);
      return;
    }
    if (event.button !== 0 || !event.altKey) return;
    const img = findImageTarget(event.target);
    if (!img) return;
    stopEvent(event);
    void handleImageClick(event, img);
  }, true);
}

function installIndicatorCleanup() {
  const clear = () => indicator.clear();
  window.addEventListener('wheel', clear, { capture: true, passive: true });
  window.addEventListener('scroll', clear, { capture: true, passive: true });
  window.addEventListener('pagehide', clear, { capture: true });
}

function showRecentDownloads() {
  const recent = normalizeRecent(gmGet(STORAGE_KEYS.RECENT, []));
  if (!recent.length) {
    alert('还没有下载记录');
    return;
  }

  const lines = recent.slice(0, 10).map((entry, index) => {
    const time = new Date(entry.at).toLocaleString();
    return `${index + 1}. ${entry.filename}  (${time})`;
  });
  alert(`最近下载：\n\n${lines.join('\n')}`);
}

function clearDownloadHistory() {
  if (!confirm('清除最近下载记录和 SHA-256 去重索引？')) return;
  gmSet(STORAGE_KEYS.RECENT, []);
  gmSet(STORAGE_KEYS.DEDUPE, {});
  alert('下载记录与去重索引已清除');
}

function installMenuCommands() {
  if (typeof GM_registerMenuCommand !== 'function') return;
  GM_registerMenuCommand('查看最近下载', showRecentDownloads);
  GM_registerMenuCommand('清除下载记录与去重索引', clearDownloadHistory);
}

installClickHandlers();
installIndicatorCleanup();
installMenuCommands();
