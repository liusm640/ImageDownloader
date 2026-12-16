// ==UserScript==
// @name         极简图片下载器
// @name:en      Minimal Image Downloader
// @namespace    https://github.com/liusm640/ImageDownloader
// @version      4.0.0
// @description  中键或 Alt+左键点击网页图片下载原图，SHA-256 去重，成功后鼠标处显示图标。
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
    MAX_RECENT_DOWNLOADS: 20,
    MAX_DEDUPE_ENTRIES: 1e3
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

  // src/shared/sha256.js
  var K = new Uint32Array([
    1116352408,
    1899447441,
    3049323471,
    3921009573,
    961987163,
    1508970993,
    2453635748,
    2870763221,
    3624381080,
    310598401,
    607225278,
    1426881987,
    1925078388,
    2162078206,
    2614888103,
    3248222580,
    3835390401,
    4022224774,
    264347078,
    604807628,
    770255983,
    1249150122,
    1555081692,
    1996064986,
    2554220882,
    2821834349,
    2952996808,
    3210313671,
    3336571891,
    3584528711,
    113926993,
    338241895,
    666307205,
    773529912,
    1294757372,
    1396182291,
    1695183700,
    1986661051,
    2177026350,
    2456956037,
    2730485921,
    2820302411,
    3259730800,
    3345764771,
    3516065817,
    3600352804,
    4094571909,
    275423344,
    430227734,
    506948616,
    659060556,
    883997877,
    958139571,
    1322822218,
    1537002063,
    1747873779,
    1955562222,
    2024104815,
    2227730452,
    2361852424,
    2428436474,
    2756734187,
    3204031479,
    3329325298
  ]);
  function toBytes(input) {
    if (input instanceof Uint8Array) return input;
    if (input instanceof ArrayBuffer) return new Uint8Array(input);
    if (ArrayBuffer.isView(input)) {
      return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    }
    return new Uint8Array(0);
  }
  function rightRotate(value, bits) {
    return value >>> bits | value << 32 - bits;
  }
  function sha256Fallback(input) {
    const bytes = toBytes(input);
    const bitLength = bytes.length * 8;
    const paddedLength = Math.ceil((bytes.length + 9) / 64) * 64;
    const padded = new Uint8Array(paddedLength);
    padded.set(bytes);
    padded[bytes.length] = 128;
    const view = new DataView(padded.buffer);
    const high = Math.floor(bitLength / 4294967296);
    const low = bitLength >>> 0;
    view.setUint32(paddedLength - 8, high, false);
    view.setUint32(paddedLength - 4, low, false);
    let h0 = 1779033703;
    let h1 = 3144134277;
    let h2 = 1013904242;
    let h3 = 2773480762;
    let h4 = 1359893119;
    let h5 = 2600822924;
    let h6 = 528734635;
    let h7 = 1541459225;
    const w = new Uint32Array(64);
    for (let offset = 0; offset < paddedLength; offset += 64) {
      for (let i = 0; i < 16; i += 1) {
        w[i] = view.getUint32(offset + i * 4, false);
      }
      for (let i = 16; i < 64; i += 1) {
        const s0 = rightRotate(w[i - 15], 7) ^ rightRotate(w[i - 15], 18) ^ w[i - 15] >>> 3;
        const s1 = rightRotate(w[i - 2], 17) ^ rightRotate(w[i - 2], 19) ^ w[i - 2] >>> 10;
        w[i] = w[i - 16] + s0 + w[i - 7] + s1 >>> 0;
      }
      let a = h0;
      let b = h1;
      let c = h2;
      let d = h3;
      let e = h4;
      let f = h5;
      let g = h6;
      let h = h7;
      for (let i = 0; i < 64; i += 1) {
        const s1 = rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25);
        const ch = e & f ^ ~e & g;
        const temp1 = h + s1 + ch + K[i] + w[i] >>> 0;
        const s0 = rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22);
        const maj = a & b ^ a & c ^ b & c;
        const temp2 = s0 + maj >>> 0;
        h = g;
        g = f;
        f = e;
        e = d + temp1 >>> 0;
        d = c;
        c = b;
        b = a;
        a = temp1 + temp2 >>> 0;
      }
      h0 = h0 + a >>> 0;
      h1 = h1 + b >>> 0;
      h2 = h2 + c >>> 0;
      h3 = h3 + d >>> 0;
      h4 = h4 + e >>> 0;
      h5 = h5 + f >>> 0;
      h6 = h6 + g >>> 0;
      h7 = h7 + h >>> 0;
    }
    return [h0, h1, h2, h3, h4, h5, h6, h7].map((value) => value.toString(16).padStart(8, "0")).join("");
  }
  async function sha256Hex(input) {
    const bytes = toBytes(input);
    if (globalThis.crypto?.subtle) {
      const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
      return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
    }
    return sha256Fallback(bytes);
  }

  // src/content/image-target.js
  var INTERACTIVE_SELECTOR = 'a, button, input, select, textarea, [role="button"], [contenteditable="true"]';
  function isUsableImage(img) {
    if (!img) return false;
    if (img.complete && img.naturalWidth === 0) return false;
    const rect = typeof img.getBoundingClientRect === "function" ? img.getBoundingClientRect() : null;
    const width = rect ? rect.width : img.width || 0;
    const height = rect ? rect.height : img.height || 0;
    if (width > 0 && height > 0 && (width < 16 || height < 16)) return false;
    return true;
  }
  function findImageTarget(target) {
    if (!target || typeof target.closest !== "function") return null;
    const direct = target.closest("img");
    if (direct && isUsableImage(direct)) return direct;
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
  var imageTargetInternals = Object.freeze({ isUsableImage, INTERACTIVE_SELECTOR });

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
    width: 30px;
    height: 30px;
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
    width: 30px;
    height: 30px;
    display: grid;
    place-items: center;
    color: var(--status-color, #15803d);
    background: #ffffff;
    border: 1.5px solid color-mix(in srgb, var(--status-color, #15803d) 58%, #ffffff);
    border-radius: 50%;
    box-shadow: 0 4px 14px rgba(15, 23, 42, 0.22), 0 1px 3px rgba(15, 23, 42, 0.14);
    animation: id-pop-in 150ms cubic-bezier(0.2, 0.8, 0.2, 1) both;
  }
  svg {
    width: 17px;
    height: 17px;
    display: block;
  }
  .badge[data-status="downloading"] svg {
    animation: id-spin 750ms linear infinite;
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
    [STATUS.SUCCESS]: 950,
    [STATUS.DUPLICATE]: 1150,
    [STATUS.ERROR]: 1900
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
      const delay = REMOVE_DELAYS[status] ?? 1e3;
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
    const margin = 18;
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
    DEDUPE: "imageDownloader.dedupeIndex",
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
  function normalizeIndex(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    return Object.fromEntries(
      Object.entries(value).filter(
        ([, entry]) => entry && typeof entry === "object" && typeof entry.filename === "string"
      )
    );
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
  function recordSuccess(hash, filename) {
    const now = Date.now();
    const index = normalizeIndex(gmGet(STORAGE_KEYS.DEDUPE, {}));
    const recent = normalizeRecent(gmGet(STORAGE_KEYS.RECENT, []));
    index[hash] = { filename, at: now };
    const pruned = Object.fromEntries(
      Object.entries(index).sort((a, b) => (b[1].at || 0) - (a[1].at || 0)).slice(0, LIMITS.MAX_DEDUPE_ENTRIES)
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
      const hash = await sha256Hex(buffer);
      const filename = chooseFilename({
        contentDisposition: response.headers["content-disposition"],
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
      const img = findImageTarget(event.target);
      if (!img) return;
      stopEvent(event);
      void handleImageClick(event, img);
    }, true);
    document.addEventListener("auxclick", (event) => {
      if (event.button !== 1) return;
      if (!findImageTarget(event.target)) return;
      stopEvent(event);
    }, true);
    document.addEventListener("click", (event) => {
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
    if (!confirm("清除最近下载记录和 SHA-256 去重索引？")) return;
    gmSet(STORAGE_KEYS.RECENT, []);
    gmSet(STORAGE_KEYS.DEDUPE, {});
    alert("下载记录与去重索引已清除");
  }
  function installMenuCommands() {
    if (typeof GM_registerMenuCommand !== "function") return;
    GM_registerMenuCommand("查看最近下载", showRecentDownloads);
    GM_registerMenuCommand("清除下载记录与去重索引", clearDownloadHistory);
  }
  installClickHandlers();
  installIndicatorCleanup();
  installMenuCommands();
})();
