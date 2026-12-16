import { ACTIONS, STATUS, createRequestId } from '../shared/protocol.js';
import { processPlatformUrl, getDomFilename, resolveImageUrl } from '../shared/platform.js';
import { findImageTarget } from './image-target.js';
import { StatusIndicator } from './indicator.js';

const indicator = new StatusIndicator();

function blobToDataUrl(blobUrl) {
  return fetch(blobUrl)
    .then((response) => {
      if (!response.ok) throw new Error('无法读取页面图片');
      return response.blob();
    })
    .then((blob) => new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('无法读取页面图片'));
      reader.readAsDataURL(blob);
    }));
}

async function sendDownload(requestId, image) {
  try {
    const response = await chrome.runtime.sendMessage({
      action: ACTIONS.DOWNLOAD,
      requestId,
      image
    });
    if (!response?.accepted) {
      throw new Error(response?.error || '下载服务未响应');
    }
  } catch (error) {
    indicator.finish(requestId, STATUS.ERROR, error?.message || '下载服务未响应');
  }
}

async function handleImageClick(event, img) {
  const rawUrl = resolveImageUrl(img, window.location.href);
  const requestId = createRequestId();

  indicator.showDownloading(requestId, event.clientX, event.clientY);

  if (!rawUrl) {
    indicator.finish(requestId, STATUS.ERROR, '找不到图片地址');
    return;
  }

  const platform = processPlatformUrl(rawUrl);
  const finalUrl = platform?.url || rawUrl;
  const preferredFilename = platform?.filename || getDomFilename(img);

  let imageUrl = finalUrl;
  if (finalUrl.startsWith('blob:')) {
    try {
      imageUrl = await blobToDataUrl(finalUrl);
    } catch (error) {
      indicator.finish(requestId, STATUS.ERROR, error?.message || '无法读取页面图片');
      return;
    }
  }

  await sendDownload(requestId, {
    url: imageUrl,
    filename: preferredFilename,
    pageUrl: window.location.href
  });
}

function stopEvent(event) {
  event.preventDefault();
  event.stopPropagation();
  event.stopImmediatePropagation();
}

function installClickHandlers() {
  document.addEventListener('mousedown', (event) => {
    if (event.button !== 1) return;
    const img = findImageTarget(event.target, { x: event.clientX, y: event.clientY });
    if (!img) return;
    stopEvent(event);
    void handleImageClick(event, img);
  }, true);

  document.addEventListener('auxclick', (event) => {
    if (event.button !== 1) return;
    if (!findImageTarget(event.target, { x: event.clientX, y: event.clientY })) return;
    stopEvent(event);
  }, true);

  document.addEventListener('click', (event) => {
    if (event.button === 1) {
      if (findImageTarget(event.target, { x: event.clientX, y: event.clientY })) stopEvent(event);
      return;
    }
    if (event.button !== 0 || !event.altKey) return;
    const img = findImageTarget(event.target, { x: event.clientX, y: event.clientY });
    if (!img) return;
    stopEvent(event);
    void handleImageClick(event, img);
  }, true);
}

function installStatusHandlers() {
  chrome.runtime.onMessage.addListener((message) => {
    if (message?.action !== ACTIONS.DOWNLOAD_STATUS) return;
    indicator.finish(message.requestId, message.status, message.message || '');
  });

  const clear = () => indicator.clear();
  window.addEventListener('wheel', clear, { capture: true, passive: true });
  window.addEventListener('scroll', clear, { capture: true, passive: true });
  window.addEventListener('pagehide', clear, { capture: true });
}

installClickHandlers();
installStatusHandlers();
