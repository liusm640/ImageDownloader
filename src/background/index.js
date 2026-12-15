import { ACTIONS, LIMITS, STATUS, TARGETS } from '../shared/protocol.js';
import { chooseFilename } from '../shared/filename.js';
import {
  clearRecentDownloads,
  getDedupeEntry,
  getRecentDownloads,
  recordSuccess,
  removeDedupeEntry
} from './history.js';

let offscreenCreation = null;

async function ensureOffscreenDocument() {
  if (chrome.offscreen.hasDocument && await chrome.offscreen.hasDocument()) return;
  if (offscreenCreation) return offscreenCreation;

  offscreenCreation = chrome.offscreen.createDocument({
    url: 'offscreen.html',
    reasons: ['BLOBS'],
    justification: 'Create a temporary blob URL for the fetched image so the downloads API can save it.'
  }).catch((error) => {
    if (!String(error?.message || error).includes('Only a single offscreen document')) throw error;
  }).finally(() => {
    offscreenCreation = null;
  });

  return offscreenCreation;
}

async function sendToOffscreen(message) {
  await ensureOffscreenDocument();
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await chrome.runtime.sendMessage({
        ...message,
        target: TARGETS.OFFSCREEN
      });
      if (response) return response;
    } catch {
      // The offscreen document may still be starting; retry briefly.
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('图片处理服务未响应');
}

async function releaseOffscreen(requestId) {
  try {
    await sendToOffscreen({
      action: ACTIONS.OFFSCREEN_RELEASE,
      requestId
    });
  } catch {
    // The blob URL is cleaned up by the offscreen document's stale-entry timer.
  }
}

async function notifyTab(tabId, frameId, payload) {
  if (typeof tabId !== 'number') return;
  try {
    await chrome.tabs.sendMessage(tabId, {
      action: ACTIONS.DOWNLOAD_STATUS,
      ...payload
    }, { frameId });
  } catch {
    // The tab or frame may have navigated away; the download itself is unaffected.
  }
}

async function findExistingDownload(hash) {
  const entry = await getDedupeEntry(hash);
  if (!entry) return null;

  try {
    const [item] = await chrome.downloads.search({ id: entry.downloadId });
    if (item && item.state === 'complete' && item.exists !== false) return entry;
  } catch {
    // Fall through and remove the stale index entry.
  }

  await removeDedupeEntry(hash);
  return null;
}

function waitForDownloadCreated(blobUrl, timeoutMs = 15_000) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let timer = null;

    const finish = (error, downloadId) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      chrome.downloads.onCreated.removeListener(onCreated);
      if (error) reject(error);
      else resolve(downloadId);
    };

    const onCreated = (item) => {
      if (item.url !== blobUrl) return;
      finish(null, item.id);
    };

    chrome.downloads.onCreated.addListener(onCreated);
    timer = setTimeout(() => finish(new Error('下载任务创建超时')), timeoutMs);
  });
}

const DOWNLOAD_ERRORS = {
  USER_CANCELED: '已取消下载',
  FILE_NO_SPACE: '磁盘空间不足',
  NETWORK_FAILED: '网络错误',
  NETWORK_TIMEOUT: '网络超时',
  FILE_FAILED: '文件写入失败',
  FILE_ACCESS_DENIED: '没有文件写入权限',
  FILE_NAME_TOO_LONG: '文件名过长',
  FILE_TOO_LARGE: '文件过大',
  FILE_VIRUS_INFECTED: '文件被安全软件拦截',
  FILE_TRANSIENT_ERROR: '文件写入暂时失败',
  FILE_BLOCKED: '文件被系统拦截',
  FILE_SECURITY_CHECK_FAILED: '文件安全检查失败',
  FILE_TOO_SHORT: '文件内容不完整'
};

function waitForDownload(downloadId) {
  return new Promise((resolve) => {
    let settled = false;
    let timer = null;

    const finish = (result) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      chrome.downloads.onChanged.removeListener(onChanged);
      resolve(result);
    };

    const onChanged = (delta) => {
      if (delta.id !== downloadId || !delta.state?.current) return;
      const state = delta.state.current;
      if (state === 'complete') {
        finish({ state: 'complete' });
      } else if (state === 'interrupted') {
        const code = delta.error?.current || '';
        finish({ state: 'interrupted', error: DOWNLOAD_ERRORS[code] || '下载被中断' });
      }
    };

    chrome.downloads.onChanged.addListener(onChanged);
    timer = setTimeout(() => finish({ state: 'timeout', error: '下载超时' }), LIMITS.DOWNLOAD_TIMEOUT_MS);

    chrome.downloads.search({ id: downloadId }).then(([item]) => {
      if (!item) {
        finish({ state: 'missing', error: '下载任务不存在' });
      } else if (item.state === 'complete') {
        finish({ state: 'complete' });
      } else if (item.state === 'interrupted') {
        finish({ state: 'interrupted', error: DOWNLOAD_ERRORS[item.error] || '下载被中断' });
      }
    }).catch(() => {});
  });
}

async function handleDownload(message, sender) {
  const requestId = message.requestId;
  const tabId = sender.tab?.id;
  const frameId = sender.frameId ?? 0;
  const image = message.image;

  const report = (status, filename = '', error = '') =>
    notifyTab(tabId, frameId, {
      requestId,
      status,
      filename,
      message: error || filename
    });

  try {
    if (!requestId || !image || typeof image.url !== 'string' || !image.url) {
      throw new Error('缺少图片地址');
    }

    const fetched = await sendToOffscreen({
      action: ACTIONS.OFFSCREEN_FETCH,
      requestId,
      url: image.url,
      maxBytes: LIMITS.MAX_IMAGE_BYTES
    });

    if (!fetched?.ok) throw new Error(fetched?.error || '图片下载失败');

    const filename = chooseFilename({
      contentDisposition: fetched.contentDisposition,
      preferred: image.filename,
      url: image.url,
      mime: fetched.mime,
      hash: fetched.hash
    });

    const duplicate = await findExistingDownload(fetched.hash);
    if (duplicate) {
      await releaseOffscreen(requestId);
      await report(STATUS.DUPLICATE, duplicate.filename);
      return;
    }

    const created = waitForDownloadCreated(fetched.blobUrl);
    let saveResult;
    try {
      saveResult = await sendToOffscreen({
        action: ACTIONS.OFFSCREEN_SAVE,
        requestId,
        filename
      });
    } catch (error) {
      created.catch(() => {});
      throw error;
    }
    if (!saveResult?.ok) {
      created.catch(() => {});
      throw new Error(saveResult?.error || '无法开始下载');
    }
    const downloadId = await created;
    const result = await waitForDownload(downloadId);
    await releaseOffscreen(requestId);

    if (result.state !== 'complete') {
      throw new Error(result.error || '下载被中断');
    }

    try {
      await recordSuccess({
        hash: fetched.hash,
        downloadId,
        filename
      });
    } catch {
      // The image is already saved; a local history write failure must not turn success into failure.
    }
    await report(STATUS.SUCCESS, filename);
  } catch (error) {
    await releaseOffscreen(requestId);
    await report(STATUS.ERROR, '', error?.message || '下载失败');
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || message.target === TARGETS.OFFSCREEN) return false;

  if (message.action === ACTIONS.DOWNLOAD) {
    sendResponse({ accepted: true });
    void handleDownload(message, sender);
    return false;
  }

  if (message.action === ACTIONS.GET_RECENT) {
    getRecentDownloads()
      .then((recent) => sendResponse({ recent }))
      .catch(() => sendResponse({ recent: [] }));
    return true;
  }

  if (message.action === ACTIONS.CLEAR_RECENT) {
    clearRecentDownloads()
      .then(() => sendResponse({ ok: true }))
      .catch((error) => sendResponse({ ok: false, error: error?.message || '清除失败' }));
    return true;
  }

  return false;
});

chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.get(['recentDownloads']).then((data) => {
    if (!Array.isArray(data.recentDownloads)) {
      return chrome.storage.local.set({ recentDownloads: [] });
    }
    return undefined;
  }).catch(() => {});
});
