const INVALID_FILENAME_CHARS = /[\\/:*?"<>|\u0000-\u001f\u007f]/g;
const RESERVED_WINDOWS_NAME = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?$/i;
const IMAGE_EXTENSIONS = new Set([
  'png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'svg', 'avif',
  'ico', 'tif', 'tiff', 'heic', 'heif'
]);
const MAX_FILENAME_LENGTH = 120;

const MIME_EXTENSIONS = new Map([
  ['image/jpeg', 'jpg'],
  ['image/jpg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
  ['image/gif', 'gif'],
  ['image/bmp', 'bmp'],
  ['image/svg+xml', 'svg'],
  ['image/avif', 'avif'],
  ['image/x-icon', 'ico'],
  ['image/vnd.microsoft.icon', 'ico'],
  ['image/tiff', 'tiff'],
  ['image/heic', 'heic'],
  ['image/heif', 'heif']
]);

export function sanitizeFilename(name, fallback = 'image') {
  let value = typeof name === 'string' ? name.normalize('NFKC') : '';
  value = value
    .replace(INVALID_FILENAME_CHARS, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+|\.+$/g, '')
    .trim();

  if (!value) value = sanitizeFilename(fallback, 'image');
  if (value === fallback && RESERVED_WINDOWS_NAME.test(value)) value = `_${value}`;
  if (RESERVED_WINDOWS_NAME.test(value)) value = `_${value}`;

  if (value.length > MAX_FILENAME_LENGTH) {
    const dot = value.lastIndexOf('.');
    const extension = dot > 0 && value.length - dot <= 12 ? value.slice(dot) : '';
    const base = value
      .slice(0, MAX_FILENAME_LENGTH - extension.length)
      .replace(/[. ]+$/g, '');
    value = `${base}${extension}`;
  }

  return value || 'image';
}

export function extensionForMime(mime) {
  const normalized = String(mime || '').split(';')[0].trim().toLowerCase();
  if (MIME_EXTENSIONS.has(normalized)) return MIME_EXTENSIONS.get(normalized);
  if (normalized.startsWith('image/')) {
    return normalized.slice('image/'.length).replace(/[^a-z0-9]+/g, '') || 'img';
  }
  return 'jpg';
}

export function getImageExtension(filename) {
  const match = String(filename || '').match(/\.([a-z0-9]+)$/i);
  if (!match) return null;
  const extension = match[1].toLowerCase();
  return IMAGE_EXTENSIONS.has(extension) ? extension : null;
}

export function ensureExtension(filename, mime) {
  const extension = extensionForMime(mime);
  let base = sanitizeFilename(filename);
  const existing = getImageExtension(base);

  if (existing) {
    base = base.slice(0, -(existing.length + 1));
  }

  base = base.replace(/[. ]+$/g, '');
  const available = MAX_FILENAME_LENGTH - extension.length - 1;
  if (base.length > available) {
    base = base.slice(0, available).replace(/[. ]+$/g, '');
  }

  return `${base || 'image'}.${extension}`;
}

function decodeComponent(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function filenameFromContentDisposition(value) {
  if (!value || typeof value !== 'string') return null;

  const extended = value.match(/filename\*\s*=\s*([^;]+)/i);
  if (extended?.[1]) {
    const raw = extended[1].trim().replace(/^"|"$/g, '');
    const parts = raw.split("''");
    const encoded = parts.length > 1 ? parts.slice(1).join("''") : raw;
    const decoded = decodeComponent(encoded);
    if (decoded) return decoded;
  }

  const quoted = value.match(/filename\s*=\s*"((?:\\.|[^"])*)"/i);
  if (quoted?.[1]) {
    return quoted[1].replace(/\\(["\\])/g, '$1').trim() || null;
  }

  const bare = value.match(/filename\s*=\s*([^;\n]+)/i);
  if (bare?.[1]) {
    return decodeComponent(bare[1].trim()) || null;
  }

  return null;
}

export function filenameFromUrl(value) {
  if (!value || typeof value !== 'string') return null;
  if (/^(data|blob):/i.test(value)) return null;

  try {
    const url = new URL(value);
    const segment = url.pathname.split('/').filter(Boolean).pop();
    if (!segment) return null;
    return decodeComponent(segment) || null;
  } catch {
    return null;
  }
}

export function chooseFilename({ contentDisposition, preferred, url, mime, hash }) {
  const candidates = [
    filenameFromContentDisposition(contentDisposition),
    preferred,
    filenameFromUrl(url)
  ];

  const selected = candidates.find((candidate) => typeof candidate === 'string' && candidate.trim());
  const fallback = hash ? `image-${hash.slice(0, 16)}` : `image-${Date.now()}`;
  const safe = sanitizeFilename(selected || fallback, fallback);
  return ensureExtension(safe, mime);
}

export const filenameInternals = Object.freeze({
  IMAGE_EXTENSIONS,
  MAX_FILENAME_LENGTH,
  MIME_EXTENSIONS
});
