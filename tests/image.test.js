import test from 'node:test';
import assert from 'node:assert/strict';
import { detectImage, mimeFromMagic, normalizeMime } from '../src/shared/image.js';

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]);
const gif = new TextEncoder().encode('GIF89a......');
const webp = new TextEncoder().encode('RIFF1234WEBP......');
const svg = new TextEncoder().encode('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"></svg>');
const html = new TextEncoder().encode('<!doctype html><html><body>blocked</body></html>');

test('normalizeMime strips parameters and lowercases', () => {
  assert.equal(normalizeMime(' Image/JPEG; charset=binary '), 'image/jpeg');
  assert.equal(normalizeMime(null), '');
});

test('mimeFromMagic recognizes common image signatures', () => {
  assert.equal(mimeFromMagic(png), 'image/png');
  assert.equal(mimeFromMagic(jpeg), 'image/jpeg');
  assert.equal(mimeFromMagic(gif), 'image/gif');
  assert.equal(mimeFromMagic(webp), 'image/webp');
  assert.equal(mimeFromMagic(svg), 'image/svg+xml');
});

test('mimeFromMagic recognizes AVIF via ftyp brand', () => {
  const avif = new TextEncoder().encode('\u0000\u0000\u0000\u001cftypavif\u0000\u0000\u0000\u0000');
  assert.equal(mimeFromMagic(avif), 'image/avif');
});

test('detectImage trusts image MIME only for non-HTML content', () => {
  assert.deepEqual(detectImage(new Uint8Array([1, 2, 3]), 'image/jpeg'), {
    mime: 'image/jpeg',
    extension: 'jpg'
  });
  assert.equal(detectImage(html, 'image/png'), null);
  assert.equal(detectImage(html, 'text/html'), null);
});

test('detectImage rejects non-image content', () => {
  assert.equal(detectImage(new TextEncoder().encode('hello world'), 'application/octet-stream'), null);
});
