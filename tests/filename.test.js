import test from 'node:test';
import assert from 'node:assert/strict';
import {
  chooseFilename,
  ensureExtension,
  filenameFromContentDisposition,
  filenameFromUrl,
  sanitizeFilename
} from '../src/shared/filename.js';

test('sanitizeFilename removes Windows-invalid characters', () => {
  const result = sanitizeFilename('a/b:c*d?"e<f>g|h');
  assert.equal(result, 'a_b_c_d__e_f_g_h');
  assert.doesNotMatch(result, /[\\/:*?"<>|]/);
});

test('sanitizeFilename handles reserved Windows device names', () => {
  assert.equal(sanitizeFilename('CON'), '_CON');
  assert.equal(sanitizeFilename('con.png'), '_con.png');
  assert.equal(sanitizeFilename('COM1.jpg'), '_COM1.jpg');
});

test('sanitizeFilename trims dots, spaces, and limits length', () => {
  assert.equal(sanitizeFilename('  ..photo name..  '), 'photo name');
  const longName = `${'x'.repeat(300)}.png`;
  const result = sanitizeFilename(longName);
  assert.ok(result.length <= 120);
  assert.ok(result.endsWith('.png'));
});

test('sanitizeFilename falls back when empty', () => {
  assert.equal(sanitizeFilename('...'), 'image');
  assert.equal(sanitizeFilename('', 'fallback'), 'fallback');
});

test('filenameFromContentDisposition parses quoted and RFC 5987 names', () => {
  assert.equal(
    filenameFromContentDisposition('attachment; filename="photo.jpg"'),
    'photo.jpg'
  );
  assert.equal(
    filenameFromContentDisposition("attachment; filename*=UTF-8''%E4%B8%AD%E6%96%87.png"),
    '中文.png'
  );
  assert.equal(
    filenameFromContentDisposition('attachment; filename="a\\"b.jpg"'),
    'a"b.jpg'
  );
  assert.equal(
    filenameFromContentDisposition('inline; filename=plain.webp'),
    'plain.webp'
  );
});

test('filenameFromUrl extracts decoded final path segment', () => {
  assert.equal(
    filenameFromUrl('https://example.com/images/photo%20one.jpg?size=large'),
    'photo one.jpg'
  );
  assert.equal(filenameFromUrl('https://example.com/'), null);
  assert.equal(filenameFromUrl('data:image/png;base64,AAAA'), null);
  assert.equal(filenameFromUrl('not a url'), null);
});

test('ensureExtension uses MIME type and avoids double extensions', () => {
  assert.equal(ensureExtension('photo', 'image/png'), 'photo.png');
  assert.equal(ensureExtension('photo.jpeg', 'image/jpeg'), 'photo.jpg');
  assert.equal(ensureExtension('photo.png', 'image/png'), 'photo.png');
  assert.equal(ensureExtension('photo', 'application/octet-stream'), 'photo.jpg');
});

test('chooseFilename follows content-disposition, preferred, URL, hash order', () => {
  assert.equal(chooseFilename({
    contentDisposition: 'attachment; filename="from-header.png"',
    preferred: 'preferred.jpg',
    url: 'https://example.com/from-url.webp',
    mime: 'image/png',
    hash: 'abcdef1234567890'
  }), 'from-header.png');

  assert.equal(chooseFilename({
    contentDisposition: '',
    preferred: 'preferred name',
    url: 'https://example.com/from-url.webp',
    mime: 'image/webp',
    hash: 'abcdef1234567890'
  }), 'preferred name.webp');

  assert.equal(chooseFilename({
    contentDisposition: '',
    preferred: '',
    url: 'https://example.com/from-url.webp',
    mime: 'image/webp',
    hash: 'abcdef1234567890'
  }), 'from-url.webp');

  assert.equal(chooseFilename({
    contentDisposition: '',
    preferred: '',
    url: 'https://example.com/',
    mime: 'image/jpeg',
    hash: 'abcdef1234567890'
  }), 'image-abcdef1234567890.jpg');
});
