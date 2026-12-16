// ==UserScript==
// @name         极简图片下载器
// @name:en      Minimal Image Downloader
// @namespace    https://github.com/liusm640/ImageDownloader
// @version      4.1.1
// @description  中键或 Alt+左键点击网页图片下载原图，支持抖音，成功后鼠标处即时反馈。
// @author       liusm640
// @homepageURL  https://github.com/liusm640/ImageDownloader
// @supportURL   https://github.com/liusm640/ImageDownloader/issues
// @icon         https://liusm640.github.io/ImageDownloader/icon-128.png
// @match        *://*/*
// @run-at       document-start
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @connect      *
// @downloadURL  https://liusm640.github.io/ImageDownloader/image-downloader.user.js
// @updateURL    https://liusm640.github.io/ImageDownloader/image-downloader.user.js
// ==/UserScript==

(() => {
  var __typeError = (msg) => {
    throw TypeError(msg);
  };
  var __accessCheck = (obj, member, msg) => member.has(obj) || __typeError("Cannot " + msg);
  var __privateAdd = (obj, member, value) => member.has(obj) ? __typeError("Cannot add the same private member more than once") : member instanceof WeakSet ? member.add(obj) : member.set(obj, value);
  var __privateMethod = (obj, member, method) => (__accessCheck(obj, member, "access private method"), method);

  // src/shared/protocol.js
  var ACTIONS = Object.freeze({
    DOWNLOAD: "image-downloader:download",
    DOWNLOAD_STATUS: "image-downloader:status",
    GET_RECENT: "image-downloader:get-recent",
    CLEAR_RECENT: "image-downloader:clear-recent",
    OFFSCREEN_FETCH: "image-downloader:offscreen-fetch",
    OFFSCREEN_SAVE: "image-downloader:offscreen-save",
    OFFSCREEN_RELEASE: "image-downloader:offscreen-release",
    OFFSCREEN_RELEASE_ALL: "image-downloader:offscreen-release-all"
  });
  var STATUS = Object.freeze({
    SUCCESS: "success",
    DUPLICATE: "duplicate",
    ERROR: "error"
  });
  var TARGETS = Object.freeze({
    OFFSCREEN: "offscreen"
  });
  var LIMITS = Object.freeze({
    MAX_IMAGE_BYTES: 80 * 1024 * 1024,
    FETCH_TIMEOUT_MS: 3e4,
    DOWNLOAD_TIMEOUT_MS: 12e4,
    MAX_RECENT_DOWNLOADS: 20
  });
  function createRequestId() {
    if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
    return `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
  }

  // src/shared/filename.js
  var INVALID_FILENAME_CHARS = /[\\/:*?"<>|\u0000-\u001f\u007f]/g;
  var RESERVED_WINDOWS_NAME = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?$/i;
  var IMAGE_EXTENSIONS = /* @__PURE__ */ new Set([
    "png",
    "jpg",
    "jpeg",
    "webp",
    "gif",
    "bmp",
    "svg",
    "avif",
    "ico",
    "tif",
    "tiff",
    "heic",
    "heif"
  ]);
  var MAX_FILENAME_LENGTH = 120;
  var MIME_EXTENSIONS = /* @__PURE__ */ new Map([
    ["image/jpeg", "jpg"],
    ["image/jpg", "jpg"],
    ["image/png", "png"],
    ["image/webp", "webp"],
    ["image/gif", "gif"],
    ["image/bmp", "bmp"],
    ["image/svg+xml", "svg"],
    ["image/avif", "avif"],
    ["image/x-icon", "ico"],
    ["image/vnd.microsoft.icon", "ico"],
    ["image/tiff", "tiff"],
    ["image/heic", "heic"],
    ["image/heif", "heif"]
  ]);
  function sanitizeFilename(name, fallback = "image") {
    let value = typeof name === "string" ? name.normalize("NFKC") : "";
    value = value.replace(INVALID_FILENAME_CHARS, "_").replace(/\s+/g, " ").trim().replace(/^\.+|\.+$/g, "").trim();
    if (!value) value = sanitizeFilename(fallback, "image");
    if (value === fallback && RESERVED_WINDOWS_NAME.test(value)) value = `_${value}`;
    if (RESERVED_WINDOWS_NAME.test(value)) value = `_${value}`;
    if (value.length > MAX_FILENAME_LENGTH) {
      const dot = value.lastIndexOf(".");
      const extension = dot > 0 && value.length - dot <= 12 ? value.slice(dot) : "";
      const base = value.slice(0, MAX_FILENAME_LENGTH - extension.length).replace(/[. ]+$/g, "");
      value = `${base}${extension}`;
    }
    return value || "image";
  }
  function extensionForMime(mime) {
    const normalized = String(mime || "").split(";")[0].trim().toLowerCase();
    if (MIME_EXTENSIONS.has(normalized)) return MIME_EXTENSIONS.get(normalized);
    if (normalized.startsWith("image/")) {
      return normalized.slice("image/".length).replace(/[^a-z0-9]+/g, "") || "img";
    }
    return "jpg";
  }
  function getImageExtension(filename) {
    const match = String(filename || "").match(/\.([a-z0-9]+)$/i);
    if (!match) return null;
    const extension = match[1].toLowerCase();
    return IMAGE_EXTENSIONS.has(extension) ? extension : null;
  }
  function ensureExtension(filename, mime) {
    const extension = extensionForMime(mime);
    let base = sanitizeFilename(filename);
    const existing = getImageExtension(base);
    if (existing) {
      base = base.slice(0, -(existing.length + 1));
    }
    base = base.replace(/[. ]+$/g, "");
    const available = MAX_FILENAME_LENGTH - extension.length - 1;
    if (base.length > available) {
      base = base.slice(0, available).replace(/[. ]+$/g, "");
    }
    return `${base || "image"}.${extension}`;
  }
  function decodeComponent(value) {
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  }
  function filenameFromContentDisposition(value) {
    if (!value || typeof value !== "string") return null;
    const extended = value.match(/filename\*\s*=\s*([^;]+)/i);
    if (extended?.[1]) {
      const raw = extended[1].trim().replace(/^"|"$/g, "");
      const parts = raw.split("''");
      const encoded = parts.length > 1 ? parts.slice(1).join("''") : raw;
      const decoded = decodeComponent(encoded);
      if (decoded) return decoded;
    }
    const quoted = value.match(/filename\s*=\s*"((?:\\.|[^"])*)"/i);
    if (quoted?.[1]) {
      return quoted[1].replace(/\\(["\\])/g, "$1").trim() || null;
    }
    const bare = value.match(/filename\s*=\s*([^;\n]+)/i);
    if (bare?.[1]) {
      return decodeComponent(bare[1].trim()) || null;
    }
    return null;
  }
  function filenameFromUrl(value) {
    if (!value || typeof value !== "string") return null;
    if (/^(data|blob):/i.test(value)) return null;
    try {
      const url = new URL(value);
      const segment = url.pathname.split("/").filter(Boolean).pop();
      if (!segment) return null;
      return decodeComponent(segment) || null;
    } catch {
      return null;
    }
  }
  function chooseFilename({ contentDisposition, preferred, url, mime, hash }) {
    const candidates = [
      filenameFromContentDisposition(contentDisposition),
      preferred,
      filenameFromUrl(url)
    ];
    const selected = candidates.find((candidate) => typeof candidate === "string" && candidate.trim());
    const fallback = hash ? `image-${hash.slice(0, 16)}` : `image-${Date.now()}`;
    const safe = sanitizeFilename(selected || fallback, fallback);
    return ensureExtension(safe, mime);
  }
  var filenameInternals = Object.freeze({
    IMAGE_EXTENSIONS,
    MAX_FILENAME_LENGTH,
    MIME_EXTENSIONS
  });

  // src/shared/image.js
  function normalizeMime(value) {
    return String(value || "").split(";")[0].trim().toLowerCase();
  }
  function asBytes(input) {
    if (input instanceof Uint8Array) return input;
    if (input instanceof ArrayBuffer) return new Uint8Array(input);
    if (ArrayBuffer.isView(input)) {
      return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    }
    return new Uint8Array(0);
  }
  function startsWith(bytes, signature) {
    if (bytes.length < signature.length) return false;
    for (let index = 0; index < signature.length; index += 1) {
      if (bytes[index] !== signature[index]) return false;
    }
    return true;
  }
  function ascii(bytes, start, end) {
    let output = "";
    const limit = Math.min(end, bytes.length);
    for (let index = start; index < limit; index += 1) {
      output += String.fromCharCode(bytes[index]);
    }
    return output;
  }
  function isSvg(bytes) {
    const sample = new TextDecoder("utf-8", { fatal: false }).decode(bytes.slice(0, 2048)).replace(/^\uFEFF/, "").trimStart();
    if (/^<svg[\s>]/i.test(sample)) return true;
    return /^<\?xml/i.test(sample) && /<svg[\s>]/i.test(sample);
  }
  function ftypMime(bytes) {
    if (bytes.length < 12 || ascii(bytes, 4, 8) !== "ftyp") return null;
    const brands = ascii(bytes, 8, Math.min(bytes.length, 40));
    if (/avif|avis/.test(brands)) return "image/avif";
    if (/heic|heix|hevc|hevx/.test(brands)) return "image/heic";
    if (/mif1|msf1/.test(brands)) return "image/heif";
    return null;
  }
  function mimeFromMagic(input) {
    const bytes = asBytes(input);
    if (!bytes.length) return null;
    if (startsWith(bytes, [137, 80, 78, 71, 13, 10, 26, 10])) return "image/png";
    if (startsWith(bytes, [255, 216, 255])) return "image/jpeg";
    if (startsWith(bytes, [71, 73, 70, 56, 55, 97]) || startsWith(bytes, [71, 73, 70, 56, 57, 97])) return "image/gif";
    if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 12) === "WEBP") return "image/webp";
    if (startsWith(bytes, [66, 77])) return "image/bmp";
    if (startsWith(bytes, [73, 73, 42, 0]) || startsWith(bytes, [77, 77, 0, 42])) return "image/tiff";
    if (startsWith(bytes, [0, 0, 1, 0])) return "image/x-icon";
    const ftyp = ftypMime(bytes);
    if (ftyp) return ftyp;
    if (isSvg(bytes)) return "image/svg+xml";
    return null;
  }
  function looksLikeHtml(bytes) {
    const sample = new TextDecoder("utf-8", { fatal: false }).decode(bytes.slice(0, 512)).replace(/^\uFEFF/, "").trimStart();
    return /^<!doctype\s+html/i.test(sample) || /^<html[\s>]/i.test(sample);
  }
  function detectImage(input, headerMime) {
    const bytes = asBytes(input);
    if (looksLikeHtml(bytes)) return null;
    const magic = mimeFromMagic(bytes);
    if (magic) return { mime: magic, extension: extensionForMime(magic) };
    const header = normalizeMime(headerMime);
    if (header.startsWith("image/")) {
      return { mime: header, extension: extensionForMime(header) };
    }
    return null;
  }
  var imageInternals = Object.freeze({ ascii, isSvg, ftypMime });

  // src/shared/platform.js
  var LAZY_ATTRIBUTES = ["data-original", "data-src", "data-lazy-src", "data-url", "data-image"];
  function processPlatformUrl(rawUrl) {
    try {
      const url = new URL(rawUrl);
      const hostname = url.hostname.toLowerCase();
      if (hostname === "pbs.twimg.com" || hostname.endsWith(".twimg.com")) {
        url.searchParams.set("name", "orig");
        const lastPart = url.pathname.split("/").filter(Boolean).pop() || "";
        const dotIndex = lastPart.lastIndexOf(".");
        let baseName = lastPart;
        let extension = url.searchParams.get("format");
        if (dotIndex > 0) {
          baseName = lastPart.slice(0, dotIndex);
          if (!extension) extension = lastPart.slice(dotIndex + 1);
        }
        if (!baseName) return { url: url.toString(), filename: null };
        return {
          url: url.toString(),
          filename: `${baseName}.${(extension || "jpg").toLowerCase()}`
        };
      }
      if (hostname.endsWith("sinaimg.cn") || hostname.endsWith("weibocdn.com")) {
        const upgraded = url.pathname.replace(
          /\/(thumbnail|bmiddle|mw\d+|orj\d+)\//i,
          "/large/"
        );
        if (upgraded !== url.pathname) {
          url.pathname = upgraded;
          return { url: url.toString(), filename: null };
        }
      }
      if (hostname.endsWith("douyinpic.com") || hostname.endsWith("douyinstatic.com")) {
        const segment = url.pathname.split("/").filter(Boolean).pop() || "";
        const templated = segment.match(/^(.+?)~tplv-[^/]*?\.([a-z0-9]+)$/i);
        const plain = segment.match(/^(.+)\.([a-z0-9]+)$/i);
        const nameMatch = templated || plain;
        if (nameMatch) {
          return {
            url: url.toString(),
            filename: `${nameMatch[1]}.${nameMatch[2].toLowerCase()}`
          };
        }
        return { url: url.toString(), filename: null };
      }
    } catch {
      return null;
    }
    return null;
  }
  function getDomFilename(element) {
    if (!element) return null;
    const alt = typeof element.alt === "string" ? element.alt.trim() : "";
    if (alt && !/^https?:\/\//i.test(alt) && !/^data:/i.test(alt)) return alt;
    const title = typeof element.title === "string" ? element.title.trim() : "";
    if (title && !/^https?:\/\//i.test(title)) return title;
    const anchor = typeof element.closest === "function" ? element.closest("a[download]") : null;
    if (anchor) {
      const download = anchor.getAttribute("download")?.trim();
      if (download) return download;
    }
    return null;
  }
  function isUsableUrl(value) {
    if (typeof value !== "string" || !value.trim()) return false;
    return !/^(about:|javascript:|mailto:|tel:)/i.test(value.trim());
  }
  function resolveImageUrl(img, baseUrl = globalThis.location?.href) {
    if (!img) return null;
    const currentSrc = img.currentSrc || "";
    const src = img.src || img.getAttribute?.("src") || "";
    let candidate = isUsableUrl(currentSrc) ? currentSrc : isUsableUrl(src) ? src : "";
    if (!candidate || /^data:/i.test(candidate)) {
      let lazyCandidate = "";
      for (const attribute of LAZY_ATTRIBUTES) {
        const lazyValue = img.getAttribute?.(attribute)?.trim();
        if (isUsableUrl(lazyValue) && !/^data:/i.test(lazyValue)) {
          lazyCandidate = lazyValue;
          break;
        }
      }
      const networkSrc = isUsableUrl(src) && !/^data:/i.test(src) ? src : "";
      candidate = lazyCandidate || networkSrc || candidate;
    }
    if (!candidate) return null;
    try {
      const resolved = new URL(candidate, baseUrl || void 0);
      if (resolved.protocol !== "http:" && resolved.protocol !== "https:" && resolved.protocol !== "data:" && resolved.protocol !== "blob:") {
        return null;
      }
      return resolved.href;
    } catch {
      return null;
    }
  }

  // src/content/image-target.js
  var INTERACTIVE_SELECTOR = 'a, button, input, select, textarea, [role="button"], [contenteditable="true"]';
  function isUsableImage(img) {
    if (!img) return false;
    if (img.complete && img.naturalWidth === 0) return false;
    const rect = typeof img.getBoundingClientRect === "function" ? img.getBoundingClientRect() : null;
    if (rect) {
      if (rect.width < 16 || rect.height < 16) return false;
    } else {
      const width = img.width || 0;
      const height = img.height || 0;
      if (width > 0 && height > 0 && (width < 16 || height < 16)) return false;
    }
    return true;
  }
  function readStyle(element) {
    if (typeof getComputedStyle !== "function" || !element) return null;
    try {
      return getComputedStyle(element);
    } catch {
      return null;
    }
  }
  function classNameOf(element) {
    if (!element) return "";
    if (typeof element.className === "string") return element.className;
    if (element.getAttribute) return element.getAttribute("class") || "";
    return "";
  }
  function isDecorativeImage(img) {
    if (classNameOf(img).includes("backgroundCover")) return true;
    let node = img;
    for (let depth = 0; node && depth < 3; depth += 1, node = node.parentElement) {
      const style = readStyle(node);
      if (!style) continue;
      if ((style.filter || "").includes("blur(")) return true;
      if (style.display === "none" || style.visibility === "hidden") return true;
      if (style.opacity !== "" && Number(style.opacity) <= 0.05) return true;
    }
    return false;
  }
  function intersectionWithViewport(rect) {
    const hasViewport = typeof window !== "undefined" && Number(window.innerWidth) > 0 && Number(window.innerHeight) > 0;
    if (!hasViewport || !rect) return rect;
    const left = Math.max(rect.left, 0);
    const top = Math.max(rect.top, 0);
    const right = Math.min(rect.right, window.innerWidth);
    const bottom = Math.min(rect.bottom, window.innerHeight);
    return {
      left,
      top,
      right,
      bottom,
      x: left,
      y: top,
      width: Math.max(0, right - left),
      height: Math.max(0, bottom - top)
    };
  }
  function visibleArea(img) {
    const rect = img?.getBoundingClientRect?.();
    if (!rect) return (img?.width || 0) * (img?.height || 0);
    const visible = intersectionWithViewport(rect);
    return Math.max(0, visible.width) * Math.max(0, visible.height);
  }
  function isVisibleCandidate(img) {
    if (!isUsableImage(img)) return false;
    if (isDecorativeImage(img)) return false;
    const rect = typeof img.getBoundingClientRect === "function" ? img.getBoundingClientRect() : null;
    if (!rect) return true;
    const hasViewport = typeof window !== "undefined" && Number(window.innerWidth) > 0 && Number(window.innerHeight) > 0;
    if (!hasViewport) return true;
    const visible = intersectionWithViewport(rect);
    if (visible.width < 16 || visible.height < 16) return false;
    const totalArea = Math.max(0, rect.width) * Math.max(0, rect.height);
    if (totalArea > 0 && visible.width * visible.height < totalArea * 0.15) return false;
    return true;
  }
  function containsPoint(img, point) {
    if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return false;
    const rect = typeof img.getBoundingClientRect === "function" ? img.getBoundingClientRect() : null;
    if (!rect) return false;
    return point.x >= rect.left - 1 && point.x <= rect.right + 1 && point.y >= rect.top - 1 && point.y <= rect.bottom + 1;
  }
  function chooseBestImage(root, point) {
    if (!root || typeof root.querySelectorAll !== "function") return null;
    const candidates = [...root.querySelectorAll("img")].filter(isVisibleCandidate);
    if (!candidates.length) return null;
    const underPoint = candidates.filter((img) => containsPoint(img, point));
    const pool = underPoint.length ? underPoint : candidates;
    return pool.reduce(
      (best, img) => visibleArea(img) > visibleArea(best) ? img : best,
      pool[0]
    );
  }
  function isDouyinPage() {
    try {
      const hosts = [];
      if (window.location?.hostname) hosts.push(window.location.hostname);
      if (document.referrer) {
        try {
          hosts.push(new URL(document.referrer).hostname);
        } catch {
        }
      }
      try {
        if (window.top?.location?.hostname) hosts.push(window.top.location.hostname);
      } catch {
      }
      return hosts.some(
        (hostname) => hostname === "douyin.com" || hostname.endsWith(".douyin.com")
      );
    } catch {
      return false;
    }
  }
  function findDouyinImageTarget(target, point) {
    const isOverlay = target.tagName === "BUTTON" || target.classList?.contains("sasaEzwA") || target.style?.background === "transparent" && target.offsetWidth > 0 && target.offsetHeight > 0;
    if (isOverlay) {
      const parentImage = chooseBestImage(target.parentElement, point);
      if (parentImage) return parentImage;
    }
    const childImage = chooseBestImage(target, point);
    if (childImage) return childImage;
    let node = target.parentElement;
    while (node && node !== document.body && node !== document.documentElement) {
      const image = chooseBestImage(node, point);
      if (image) return image;
      node = node.parentElement;
    }
    return null;
  }
  function findImageTarget(target, point) {
    if (!target || typeof target.closest !== "function") return null;
    const direct = target.closest("img");
    if (direct && isUsableImage(direct)) return direct;
    if (isDouyinPage()) return findDouyinImageTarget(target, point);
    const child = typeof target.querySelector === "function" ? target.querySelector("img") : null;
    if (child && isUsableImage(child)) return child;
    if (target.closest(INTERACTIVE_SELECTOR)) return null;
    let node = target.parentElement;
    for (let depth = 0; node && depth < 2; depth += 1, node = node.parentElement) {
      if (node === document.body || node === document.documentElement) break;
      const images = node.querySelectorAll ? node.querySelectorAll("img") : [];
      if (images.length === 1 && isUsableImage(images[0])) return images[0];
    }
    return null;
  }
  var imageTargetInternals = Object.freeze({
    isUsableImage,
    INTERACTIVE_SELECTOR,
    chooseBestImage,
    isVisibleCandidate,
    isDecorativeImage,
    visibleArea
  });

  // src/content/indicator.js
  var STATUS_COLORS = {
    downloading: "#2563eb",
    success: "#15803d",
    duplicate: "#64748b",
    error: "#dc2626"
  };
  var STATUS_LABELS = {
    downloading: "正在下载图片",
    success: "图片下载成功",
    duplicate: "图片已存在",
    error: "图片下载失败"
  };
  var ICONS = {
    downloading: '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-dasharray="38 18"/>',
    success: '<path d="M20 6 9 17l-5-5" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>',
    duplicate: '<path d="M8 8h11v11H8z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/><path d="M5 16V5h11" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
    error: '<path d="M18 6 6 18M6 6l12 12" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/>'
  };
  var SHADOW_STYLES = `
  :host {
    all: initial;
    position: fixed;
    inset: auto;
    width: 22px;
    height: 22px;
    margin: 0;
    padding: 0;
    border: 0;
    background: transparent;
    overflow: visible;
    pointer-events: none;
    z-index: 2147483647;
    contain: layout style;
    font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
  }
  .badge {
    box-sizing: border-box;
    width: 22px;
    height: 22px;
    display: grid;
    place-items: center;
    color: var(--status-color, #15803d);
    background: #ffffff;
    border: 1.25px solid color-mix(in srgb, var(--status-color, #15803d) 58%, #ffffff);
    border-radius: 50%;
    box-shadow: 0 2px 8px rgba(15, 23, 42, 0.2), 0 1px 2px rgba(15, 23, 42, 0.14);
    animation: id-pop-in 90ms cubic-bezier(0.2, 0.8, 0.2, 1) both;
  }
  svg {
    width: 13px;
    height: 13px;
    display: block;
  }
  .badge[data-status="downloading"] svg {
    animation: id-spin 600ms linear infinite;
  }
  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }
  @keyframes id-pop-in {
    from { opacity: 0; transform: scale(0.62); }
    to { opacity: 1; transform: scale(1); }
  }
  @keyframes id-spin {
    to { transform: rotate(360deg); }
  }
  @media (prefers-reduced-motion: reduce) {
    .badge, .badge svg { animation: none !important; }
  }
`;
  var REMOVE_DELAYS = {
    [STATUS.SUCCESS]: 600,
    [STATUS.DUPLICATE]: 700,
    [STATUS.ERROR]: 1500
  };
  var _StatusIndicator_instances, createHost_fn, render_fn;
  var StatusIndicator = class {
    constructor() {
      __privateAdd(this, _StatusIndicator_instances);
      this.indicators = /* @__PURE__ */ new Map();
    }
    showDownloading(requestId, x, y) {
      this.remove(requestId);
      const host = __privateMethod(this, _StatusIndicator_instances, createHost_fn).call(this, requestId, x, y);
      this.indicators.set(requestId, { host, timer: null });
      __privateMethod(this, _StatusIndicator_instances, render_fn).call(this, host, "downloading");
    }
    finish(requestId, status, message = "") {
      const entry = this.indicators.get(requestId);
      if (!entry) return;
      __privateMethod(this, _StatusIndicator_instances, render_fn).call(this, entry.host, status, message);
      if (entry.timer) clearTimeout(entry.timer);
      const delay = REMOVE_DELAYS[status] ?? 800;
      entry.timer = setTimeout(() => this.remove(requestId), delay);
    }
    remove(requestId) {
      const entry = this.indicators.get(requestId);
      if (!entry) return;
      if (entry.timer) clearTimeout(entry.timer);
      entry.host.remove();
      this.indicators.delete(requestId);
    }
    clear() {
      for (const requestId of [...this.indicators.keys()]) this.remove(requestId);
    }
  };
  _StatusIndicator_instances = new WeakSet();
  createHost_fn = function(requestId, x, y) {
    const host = document.createElement("div");
    host.setAttribute("data-image-downloader-status", "true");
    host.setAttribute("data-request-id", requestId);
    host.setAttribute("role", "status");
    host.setAttribute("aria-live", "polite");
    const viewportWidth = window.innerWidth || 0;
    const viewportHeight = window.innerHeight || 0;
    const margin = 14;
    const left = Math.min(Math.max(x, margin), Math.max(margin, viewportWidth - margin));
    const top = Math.min(Math.max(y, margin), Math.max(margin, viewportHeight - margin));
    host.style.left = `${left}px`;
    host.style.top = `${top}px`;
    host.style.transform = "translate(-50%, -50%)";
    if (typeof host.showPopover === "function") {
      host.setAttribute("popover", "manual");
    }
    const shadow = host.attachShadow({ mode: "open" });
    shadow.innerHTML = `<style>${SHADOW_STYLES}</style><div class="badge"></div>`;
    const parent = document.documentElement || document.body;
    parent.appendChild(host);
    if (host.hasAttribute("popover")) {
      try {
        host.showPopover();
      } catch {
        host.removeAttribute("popover");
      }
    }
    return host;
  };
  render_fn = function(host, status, message = "") {
    const color = STATUS_COLORS[status] || STATUS_COLORS.error;
    const label = message ? `${STATUS_LABELS[status] || STATUS_LABELS.error}：${message}` : STATUS_LABELS[status] || STATUS_LABELS.error;
    host.setAttribute("data-status", status);
    host.setAttribute("aria-label", label);
    host.style.setProperty("--status-color", color);
    const badge = host.shadowRoot?.querySelector(".badge");
    if (!badge) return;
    badge.setAttribute("data-status", status);
    badge.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[status] || ICONS.error}</svg><span class="sr-only"></span>`;
    const srOnly = badge.querySelector(".sr-only");
    if (srOnly) srOnly.textContent = label;
  };
  var indicatorInternals = Object.freeze({ STATUS_COLORS, STATUS_LABELS, ICONS });

  // src/userscript/index.js
  var STORAGE_KEYS = Object.freeze({
    RECENT: "imageDownloader.recentDownloads"
  });
  var indicator = new StatusIndicator();
  function gmGet(key, fallback) {
    try {
      if (typeof GM_getValue === "function") return GM_getValue(key, fallback);
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }
  function gmSet(key, value) {
    try {
      if (typeof GM_setValue === "function") {
        GM_setValue(key, value);
        return;
      }
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
    }
  }
  function normalizeRecent(value) {
    if (!Array.isArray(value)) return [];
    return value.filter(
      (entry) => entry && typeof entry === "object" && typeof entry.filename === "string" && typeof entry.at === "number"
    );
  }
  function parseResponseHeaders(rawHeaders) {
    const headers = {};
    for (const line of String(rawHeaders || "").split(/\r?\n/)) {
      const separator = line.indexOf(":");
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
        method: "GET",
        url,
        responseType: "arraybuffer",
        timeout: LIMITS.FETCH_TIMEOUT_MS,
        anonymous: false,
        headers: {
          Accept: "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8"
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
        onerror: () => reject(new Error("图片请求失败，可能受站点访问限制")),
        ontimeout: () => reject(new Error("下载超时")),
        onabort: () => reject(new Error("下载已取消"))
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
    if (typeof GM_xmlhttpRequest === "function") return requestViaGm(url);
    return requestViaFetch(url);
  }
  async function toArrayBuffer(value) {
    if (value instanceof ArrayBuffer) return value;
    if (ArrayBuffer.isView(value)) {
      return value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength);
    }
    if (value?.arrayBuffer) return value.arrayBuffer();
    if (typeof value === "string") return new TextEncoder().encode(value).buffer;
    throw new Error("图片内容读取失败");
  }
  function triggerDownload(buffer, mime, filename) {
    const blob = new Blob([buffer], { type: mime });
    const blobUrl = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = blobUrl;
    anchor.download = filename;
    anchor.hidden = true;
    (document.body || document.documentElement).appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 6e4);
  }
  function recordRecent(filename) {
    const recent = normalizeRecent(gmGet(STORAGE_KEYS.RECENT, []));
    const nextRecent = [
      { filename, at: Date.now() },
      ...recent
    ].slice(0, LIMITS.MAX_RECENT_DOWNLOADS);
    gmSet(STORAGE_KEYS.RECENT, nextRecent);
  }
  async function handleImageClick(event, img) {
    const rawUrl = resolveImageUrl(img, window.location.href);
    const requestId = createRequestId();
    indicator.showDownloading(requestId, event.clientX, event.clientY);
    if (!rawUrl) {
      indicator.finish(requestId, STATUS.ERROR, "找不到图片地址");
      return;
    }
    try {
      const platform = processPlatformUrl(rawUrl);
      const url = platform?.url || rawUrl;
      const preferred = platform?.filename || getDomFilename(img);
      const response = await requestImage(url);
      const buffer = await toArrayBuffer(response.buffer);
      if (buffer.byteLength > LIMITS.MAX_IMAGE_BYTES) {
        throw new Error("图片超过 80 MB 大小限制");
      }
      const detected = detectImage(buffer, response.headers["content-type"]);
      if (!detected) throw new Error("返回内容不是可识别的图片");
      const filename = chooseFilename({
        contentDisposition: response.headers["content-disposition"],
        preferred,
        url,
        mime: detected.mime
      });
      triggerDownload(buffer, detected.mime, filename);
      recordRecent(filename);
      indicator.finish(requestId, STATUS.SUCCESS, filename);
    } catch (error) {
      indicator.finish(requestId, STATUS.ERROR, error?.message || "图片下载失败");
    }
  }
  function stopEvent(event) {
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
  }
  function installClickHandlers() {
    document.addEventListener("mousedown", (event) => {
      if (event.button !== 1) return;
      const img = findImageTarget(event.target, { x: event.clientX, y: event.clientY });
      if (!img) return;
      stopEvent(event);
      void handleImageClick(event, img);
    }, true);
    document.addEventListener("auxclick", (event) => {
      if (event.button !== 1) return;
      if (!findImageTarget(event.target, { x: event.clientX, y: event.clientY })) return;
      stopEvent(event);
    }, true);
    document.addEventListener("click", (event) => {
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
  function installIndicatorCleanup() {
    const clear = () => indicator.clear();
    window.addEventListener("wheel", clear, { capture: true, passive: true });
    window.addEventListener("scroll", clear, { capture: true, passive: true });
    window.addEventListener("pagehide", clear, { capture: true });
  }
  function showRecentDownloads() {
    const recent = normalizeRecent(gmGet(STORAGE_KEYS.RECENT, []));
    if (!recent.length) {
      alert("还没有下载记录");
      return;
    }
    const lines = recent.slice(0, 10).map((entry, index) => {
      const time = new Date(entry.at).toLocaleString();
      return `${index + 1}. ${entry.filename}  (${time})`;
    });
    alert(`最近下载：

${lines.join("\n")}`);
  }
  function clearDownloadHistory() {
    if (!confirm("清除最近下载记录？")) return;
    gmSet(STORAGE_KEYS.RECENT, []);
    alert("下载记录已清除");
  }
  function installMenuCommands() {
    if (typeof GM_registerMenuCommand !== "function") return;
    GM_registerMenuCommand("查看最近下载", showRecentDownloads);
    GM_registerMenuCommand("清除最近下载记录", clearDownloadHistory);
  }
  installClickHandlers();
  installIndicatorCleanup();
  installMenuCommands();
})();
