import { extensionForMime } from './filename.js';

export function normalizeMime(value) {
  return String(value || '').split(';')[0].trim().toLowerCase();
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
  let output = '';
  const limit = Math.min(end, bytes.length);
  for (let index = start; index < limit; index += 1) {
    output += String.fromCharCode(bytes[index]);
  }
  return output;
}

function isSvg(bytes) {
  const sample = new TextDecoder('utf-8', { fatal: false })
    .decode(bytes.slice(0, 2048))
    .replace(/^\uFEFF/, '')
    .trimStart();
  if (/^<svg[\s>]/i.test(sample)) return true;
  return /^<\?xml/i.test(sample) && /<svg[\s>]/i.test(sample);
}

function ftypMime(bytes) {
  if (bytes.length < 12 || ascii(bytes, 4, 8) !== 'ftyp') return null;
  const brands = ascii(bytes, 8, Math.min(bytes.length, 40));
  if (/avif|avis/.test(brands)) return 'image/avif';
  if (/heic|heix|hevc|hevx/.test(brands)) return 'image/heic';
  if (/mif1|msf1/.test(brands)) return 'image/heif';
  return null;
}

export function mimeFromMagic(input) {
  const bytes = asBytes(input);
  if (!bytes.length) return null;

  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (startsWith(bytes, [0x47, 0x49, 0x46, 0x38, 0x37, 0x61]) ||
      startsWith(bytes, [0x47, 0x49, 0x46, 0x38, 0x39, 0x61])) return 'image/gif';
  if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 12) === 'WEBP') return 'image/webp';
  if (startsWith(bytes, [0x42, 0x4d])) return 'image/bmp';
  if (startsWith(bytes, [0x49, 0x49, 0x2a, 0x00]) ||
      startsWith(bytes, [0x4d, 0x4d, 0x00, 0x2a])) return 'image/tiff';
  if (startsWith(bytes, [0x00, 0x00, 0x01, 0x00])) return 'image/x-icon';

  const ftyp = ftypMime(bytes);
  if (ftyp) return ftyp;
  if (isSvg(bytes)) return 'image/svg+xml';
  return null;
}

function looksLikeHtml(bytes) {
  const sample = new TextDecoder('utf-8', { fatal: false })
    .decode(bytes.slice(0, 512))
    .replace(/^\uFEFF/, '')
    .trimStart();
  return /^<!doctype\s+html/i.test(sample) || /^<html[\s>]/i.test(sample);
}

export function detectImage(input, headerMime) {
  const bytes = asBytes(input);
  if (looksLikeHtml(bytes)) return null;

  const magic = mimeFromMagic(bytes);
  if (magic) return { mime: magic, extension: extensionForMime(magic) };

  const header = normalizeMime(headerMime);
  if (header.startsWith('image/')) {
    return { mime: header, extension: extensionForMime(header) };
  }
  return null;
}

export const imageInternals = Object.freeze({ ascii, isSvg, ftypMime });
