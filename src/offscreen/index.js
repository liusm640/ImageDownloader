import { ACTIONS, LIMITS, TARGETS } from '../shared/protocol.js';
import { detectImage } from '../shared/image.js';

const blobs = new Map();
const STALE_AFTER_MS = 5 * 60 * 1000;

function release(requestId) {
  const entry = blobs.get(requestId);
  if (!entry) return;
  URL.revokeObjectURL(entry.url);
  blobs.delete(requestId);
}

function releaseAll() {
  for (const requestId of [...blobs.keys()]) release(requestId);
}

function errorMessage(error) {
  if (error?.name === 'AbortError') return '下载超时';
  if (error instanceof TypeError) return '图片请求失败，可能受站点访问限制';
  if (error?.message && /[\u4e00-\u9fff]/.test(error.message)) return error.message;
  return '图片下载失败';
}

async function hashBuffer(buffer) {
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

async function fetchImage(message) {
  const requestId = String(message.requestId || '');
  const url = message.url;
  const maxBytes = Number(message.maxBytes) || LIMITS.MAX_IMAGE_BYTES;

  if (!requestId || typeof url !== 'string' || !url) {
    return { ok: false, error: '缺少图片地址' };
  }

  release(requestId);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), LIMITS.FETCH_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      credentials: 'include',
      cache: 'no-store',
      redirect: 'follow',
      signal: controller.signal
    });

    if (!response.ok) throw new Error(`图片请求返回 HTTP ${response.status}`);

    const contentLength = Number(response.headers.get('content-length') || 0);
    if (contentLength > maxBytes) throw new Error('图片超过 80 MB 大小限制');

    const buffer = await response.arrayBuffer();
    if (buffer.byteLength > maxBytes) throw new Error('图片超过 80 MB 大小限制');

    const detected = detectImage(buffer, response.headers.get('content-type'));
    if (!detected) throw new Error('返回内容不是可识别的图片');

    const blob = new Blob([buffer], { type: detected.mime });
    const blobUrl = URL.createObjectURL(blob);
    blobs.set(requestId, { url: blobUrl, createdAt: Date.now() });

    return {
      ok: true,
      hash: await hashBuffer(buffer),
      mime: detected.mime,
      size: buffer.byteLength,
      blobUrl,
      contentDisposition: response.headers.get('content-disposition')
    };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  } finally {
    clearTimeout(timer);
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || message.target !== TARGETS.OFFSCREEN) return false;

  if (message.action === ACTIONS.OFFSCREEN_FETCH) {
    fetchImage(message).then(sendResponse);
    return true;
  }

  if (message.action === ACTIONS.OFFSCREEN_SAVE) {
    const entry = blobs.get(String(message.requestId || ''));
    if (!entry) {
      sendResponse({ ok: false, error: '图片缓存已失效' });
      return false;
    }

    const anchor = document.createElement('a');
    anchor.href = entry.url;
    anchor.download = String(message.filename || 'image');
    anchor.hidden = true;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    sendResponse({ ok: true });
    return false;
  }

  if (message.action === ACTIONS.OFFSCREEN_RELEASE) {
    release(message.requestId);
    sendResponse({ ok: true });
    return false;
  }

  if (message.action === ACTIONS.OFFSCREEN_RELEASE_ALL) {
    releaseAll();
    sendResponse({ ok: true });
    return false;
  }

  return false;
});

setInterval(() => {
  const now = Date.now();
  for (const [requestId, entry] of blobs) {
    if (now - entry.createdAt > STALE_AFTER_MS) release(requestId);
  }
}, 60_000);
