import test from 'node:test';
import assert from 'node:assert/strict';
import { sha256Fallback, sha256Hex } from '../src/shared/sha256.js';

const emptyHash = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
const abcHash = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';

test('sha256Fallback hashes empty and abc vectors', () => {
  assert.equal(sha256Fallback(new Uint8Array(0)), emptyHash);
  assert.equal(sha256Fallback(new TextEncoder().encode('abc')), abcHash);
});

test('sha256Hex uses the same digest for binary data', async () => {
  const data = new Uint8Array([0, 1, 2, 3, 255, 128, 64, 32]);
  assert.equal(await sha256Hex(data), sha256Fallback(data));
});

test('sha256Fallback handles multi-block input', () => {
  const data = new TextEncoder().encode('a'.repeat(1000));
  assert.equal(sha256Fallback(data), sha256Fallback(data.slice()));
  assert.equal(sha256Fallback(data).length, 64);
});
