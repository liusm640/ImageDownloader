import test from 'node:test';
import assert from 'node:assert/strict';
import { findImageTarget } from '../src/content/image-target.js';

const body = { tagName: 'BODY', parentElement: null };
const documentElement = { tagName: 'HTML', parentElement: null };

function fakeImage(width = 600, height = 400) {
  return {
    complete: true,
    naturalWidth: width,
    width,
    height,
    getBoundingClientRect: () => ({ width, height })
  };
}

function fakeRoot(images = [], parentElement = null) {
  return {
    parentElement,
    querySelectorAll: (selector) => (selector === 'img' ? images : []),
    querySelector: (selector) => {
      if (selector === 'img') return images[0] || null;
      return null;
    }
  };
}

function setHost(hostname, viewport = {}) {
  globalThis.window = { location: { hostname }, ...viewport };
  globalThis.document = { body, documentElement, referrer: '' };
}

test('Douyin: clicking a transparent overlay picks the largest image in its parent', () => {
  setHost('www.douyin.com');
  const avatar = fakeImage(32, 32);
  const main = fakeImage(600, 400);
  const parent = fakeRoot([avatar, main]);
  const overlay = {
    tagName: 'DIV',
    classList: { contains: () => false },
    style: { background: 'transparent' },
    offsetWidth: 400,
    offsetHeight: 600,
    closest: () => null,
    querySelectorAll: () => [],
    querySelector: () => null,
    parentElement: parent
  };

  assert.equal(findImageTarget(overlay), main);
});

test('Douyin: clicking an element several levels above the image climbs ancestors', () => {
  setHost('www.douyin.com');
  const main = fakeImage(800, 600);
  const container = fakeRoot([main]);
  const middle = fakeRoot([], container);
  const clickTarget = {
    tagName: 'SPAN',
    classList: { contains: () => false },
    style: { background: 'rgb(0, 0, 0)' },
    offsetWidth: 20,
    offsetHeight: 20,
    closest: () => null,
    querySelectorAll: () => [],
    querySelector: () => null,
    parentElement: middle
  };
  middle.parentElement = container;

  assert.equal(findImageTarget(clickTarget), main);
});

test('Douyin: clicking a container that holds the image returns its child image', () => {
  setHost('douyin.com');
  const main = fakeImage(500, 800);
  const clickTarget = {
    tagName: 'DIV',
    classList: { contains: () => false },
    style: {},
    offsetWidth: 500,
    offsetHeight: 800,
    closest: () => null,
    querySelectorAll: (selector) => (selector === 'img' ? [main] : []),
    querySelector: (selector) => (selector === 'img' ? main : null),
    parentElement: body
  };

  assert.equal(findImageTarget(clickTarget), main);
});

test('Douyin: clicking a button wrapper finds the image in its parent', () => {
  setHost('www.douyin.com');
  const main = fakeImage(400, 400);
  const parent = fakeRoot([main]);
  const button = {
    tagName: 'BUTTON',
    classList: { contains: () => false },
    style: {},
    offsetWidth: 30,
    offsetHeight: 30,
    closest: () => null,
    querySelectorAll: () => [],
    querySelector: () => null,
    parentElement: parent
  };

  assert.equal(findImageTarget(button), main);
});

test('Douyin: tiny or broken images are ignored', () => {
  setHost('www.douyin.com');
  const broken = { complete: true, naturalWidth: 0, getBoundingClientRect: () => ({ width: 600, height: 400 }) };
  const tiny = fakeImage(10, 10);
  const parent = fakeRoot([broken, tiny]);
  const target = {
    tagName: 'DIV',
    classList: { contains: () => false },
    style: {},
    offsetWidth: 0,
    offsetHeight: 0,
    closest: () => null,
    querySelectorAll: () => [],
    querySelector: () => null,
    parentElement: parent
  };

  assert.equal(findImageTarget(target), null);
});

test('Non-Douyin pages do not climb arbitrary ancestors', () => {
  setHost('example.com');
  const main = fakeImage(600, 400);
  const level3 = { parentElement: body, querySelectorAll: (s) => (s === 'img' ? [main] : []), querySelector: () => main };
  const level2 = fakeRoot([], level3);
  const level1 = fakeRoot([], level2);
  const target = {
    tagName: 'DIV',
    classList: { contains: () => false },
    style: {},
    offsetWidth: 100,
    offsetHeight: 100,
    closest: () => null,
    querySelectorAll: () => [],
    querySelector: () => null,
    parentElement: level1
  };

  assert.equal(findImageTarget(target), null);
});

function fakeImageAt(x, y, width, height) {
  return {
    complete: true,
    naturalWidth: width,
    width,
    height,
    getBoundingClientRect: () => ({
      x, y, left: x, top: y, right: x + width, bottom: y + height, width, height
    })
  };
}

test('Douyin: blurred background images are skipped in favour of the main image', () => {
  setHost('www.douyin.com');
  const main = fakeImageAt(302, 0, 663, 1178);
  const blurred = fakeImageAt(-127, -123, 1519, 1471);
  const parent = fakeRoot([blurred, main]);
  globalThis.getComputedStyle = (element) => ({
    display: 'block',
    visibility: 'visible',
    opacity: '1',
    filter: element === blurred ? 'blur(60px)' : 'none'
  });
  try {
    const target = {
      tagName: 'DIV',
      classList: { contains: () => false },
      style: { background: 'transparent' },
      offsetWidth: 1266,
      offsetHeight: 1226,
      closest: () => null,
      querySelectorAll: () => [],
      querySelector: () => null,
      parentElement: parent
    };
    assert.equal(findImageTarget(target, { x: 630, y: 600 }), main);
  } finally {
    delete globalThis.getComputedStyle;
  }
});

test('Douyin: the currently visible slide wins over offscreen slides', () => {
  setHost('www.douyin.com', { innerWidth: 1266, innerHeight: 1225 });
  const slide1 = fakeImageAt(302, 0, 663, 1178);
  const slide2 = fakeImageAt(1568, 0, 663, 1178);
  const slide3 = fakeImageAt(2834, 0, 663, 1178);
  const container = fakeRoot([slide1, slide2, slide3]);
  const target = {
    tagName: 'DIV',
    classList: { contains: () => false },
    style: {},
    offsetWidth: 1266,
    offsetHeight: 1225,
    closest: () => null,
    querySelectorAll: () => [],
    querySelector: () => null,
    parentElement: container
  };
  assert.equal(findImageTarget(target, { x: 630, y: 600 }), slide1);
});

test('Douyin: click coordinates prefer the image under the pointer', () => {
  setHost('www.douyin.com', { innerWidth: 1266, innerHeight: 1225 });
  const left = fakeImageAt(0, 0, 600, 600);
  const right = fakeImageAt(600, 0, 600, 600);
  const container = fakeRoot([left, right]);
  const target = {
    tagName: 'DIV',
    classList: { contains: () => false },
    style: {},
    offsetWidth: 1200,
    offsetHeight: 600,
    closest: () => null,
    querySelectorAll: () => [],
    querySelector: () => null,
    parentElement: container
  };
  assert.equal(findImageTarget(target, { x: 900, y: 300 }), right);
  assert.equal(findImageTarget(target, { x: 200, y: 300 }), left);
});
