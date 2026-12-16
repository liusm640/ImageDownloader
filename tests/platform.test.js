import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getDomFilename,
  processPlatformUrl,
  resolveImageUrl
} from '../src/shared/platform.js';

test('Twitter image URLs request the original size and keep a readable name', () => {
  const result = processPlatformUrl('https://pbs.twimg.com/media/HMeOsT4b0AEh8hK?format=png&name=small');
  assert.equal(result.filename, 'HMeOsT4b0AEh8hK.png');
  assert.equal(new URL(result.url).searchParams.get('name'), 'orig');
  assert.equal(new URL(result.url).searchParams.get('format'), 'png');
});

test('Twitter URLs with a path extension keep that extension', () => {
  const result = processPlatformUrl('https://pbs.twimg.com/media/ABC123.jpg');
  assert.equal(result.filename, 'ABC123.jpg');
});

test('Weibo thumbnail and middle sizes upgrade to large', () => {
  const thumb = processPlatformUrl('https://wx1.sinaimg.cn/thumbnail/abc.jpg');
  assert.match(thumb.url, /\/large\/abc\.jpg$/);
  const middle = processPlatformUrl('https://wx1.sinaimg.cn/bmiddle/abc.jpg');
  assert.match(middle.url, /\/large\/abc\.jpg$/);
  const large = processPlatformUrl('https://wx1.sinaimg.cn/large/abc.jpg');
  assert.equal(large, null);
});

test('non-platform URLs are left untouched', () => {
  assert.equal(processPlatformUrl('https://example.com/a.png'), null);
  assert.equal(processPlatformUrl('not a url'), null);
});

test('getDomFilename prefers alt, then title, then download attribute', () => {
  assert.equal(getDomFilename({ alt: '  photo  ', title: 'title' }), 'photo');
  assert.equal(getDomFilename({ alt: '', title: 'title' }), 'title');
  assert.equal(getDomFilename({
    alt: '',
    title: '',
    closest: () => ({ getAttribute: () => 'download-name.jpg' })
  }), 'download-name.jpg');
  assert.equal(getDomFilename({ alt: 'https://example.com/a.png', title: '' }), null);
});

test('resolveImageUrl resolves relative sources and prefers lazy originals over placeholders', () => {
  const normal = {
    currentSrc: 'https://cdn.example.com/photo.jpg',
    src: 'https://cdn.example.com/photo.jpg',
    getAttribute: () => null
  };
  assert.equal(resolveImageUrl(normal, 'https://example.com/page'), 'https://cdn.example.com/photo.jpg');

  const lazy = {
    currentSrc: 'data:image/gif;base64,AAAA',
    src: 'data:image/gif;base64,AAAA',
    getAttribute: (name) => name === 'data-original' ? '/real/photo.png' : null
  };
  assert.equal(resolveImageUrl(lazy, 'https://example.com/page'), 'https://example.com/real/photo.png');

  const relative = {
    currentSrc: '',
    src: '/images/photo.jpg',
    getAttribute: (name) => name === 'src' ? '/images/photo.jpg' : null
  };
  assert.equal(resolveImageUrl(relative, 'https://example.com/page'), 'https://example.com/images/photo.jpg');
});

test('Douyin image URLs keep a clean filename and the signed URL intact', () => {
  const raw = 'https://p3-pc-sign.douyinpic.com/tos-cn-i-0813c000-ce/o0v8KuwHfAITfvAaAD9r75C49EEoFAAqynAQNm~tplv-dy-aweme-images:q75.webp?biz_tag=aweme_images&x-expires=1800018000&x-signature=abc';
  const result = processPlatformUrl(raw);
  assert.equal(result.url, raw);
  assert.equal(result.filename, 'o0v8KuwHfAITfvAaAD9r75C49EEoFAAqynAQNm.webp');
});
