import puppeteer from 'puppeteer-core';
import http from 'node:http';
import net from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import {
  access, mkdir, mkdtemp, readdir, readFile, rm, writeFile
} from 'node:fs/promises';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const resultsDir = path.join(root, 'test-results');
const storeAssetsDir = path.join(root, 'store-assets');
const tempRoot = await mkdtemp(path.join(os.tmpdir(), 'image-downloader-e2e-'));
const userDataDir = path.join(tempRoot, 'profile');
const downloadDir = path.join(tempRoot, 'downloads');
await mkdir(resultsDir, { recursive: true });
await mkdir(storeAssetsDir, { recursive: true });
await mkdir(userDataDir, { recursive: true });
await mkdir(downloadDir, { recursive: true });

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

async function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    path.join(root, '.tmp/cft/chrome-win64/chrome.exe'),
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'
  ].filter(Boolean);

  for (const candidate of candidates) {
    try {
      await access(candidate);
      return candidate;
    } catch {
      // Try the next candidate.
    }
  }
  throw new Error('未找到可用于扩展测试的 Chrome，请设置 CHROME_PATH');
}

async function createImage(width, height, background, accent, format) {
  const svg = Buffer.from(`
    <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="${background}"/>
          <stop offset="1" stop-color="${accent}"/>
        </linearGradient>
      </defs>
      <rect width="100%" height="100%" fill="url(#g)"/>
      <circle cx="${width * 0.76}" cy="${height * 0.28}" r="${height * 0.18}" fill="#ffffff" fill-opacity="0.18"/>
      <path d="M0 ${height * 0.78} Q ${width * 0.25} ${height * 0.55} ${width * 0.5} ${height * 0.75} T ${width} ${height * 0.68} V ${height} H 0 Z" fill="#0b1f17" fill-opacity="0.28"/>
      <path d="M0 ${height * 0.9} Q ${width * 0.35} ${height * 0.7} ${width * 0.72} ${height * 0.88} T ${width} ${height * 0.82} V ${height} H 0 Z" fill="#ffffff" fill-opacity="0.12"/>
    </svg>
  `);
  const pipeline = sharp(svg);
  return format === 'png'
    ? pipeline.png({ compressionLevel: 9 }).toBuffer()
    : pipeline.jpeg({ quality: 88, mozjpeg: true }).toBuffer();
}

const images = {
  jpg: await createImage(960, 600, '#1f7a54', '#d9a441', 'jpeg'),
  png: await createImage(800, 600, '#2563a8', '#7dd3fc', 'png'),
  blob: await createImage(720, 480, '#b45309', '#fbbf24', 'png')
};

const pageHtml = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>图片下载器测试页</title>
<style>
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body { margin: 0; background: #f3f0e8; color: #17201b; font-family: system-ui, "Segoe UI", "Microsoft YaHei", sans-serif; }
  header { display: flex; align-items: end; justify-content: space-between; gap: 24px; max-width: 1120px; margin: 0 auto; padding: 38px 24px 22px; }
  h1 { margin: 0; font-size: 30px; letter-spacing: -0.02em; }
  header p { margin: 0; color: #5f6b64; font-size: 14px; }
  .gallery { display: grid; grid-template-columns: 1.25fr 1fr; gap: 22px; max-width: 1120px; margin: 0 auto; padding: 0 24px 36px; }
  figure { margin: 0; background: #fffdf9; border: 1px solid #dde3dc; border-radius: 14px; overflow: hidden; box-shadow: 0 1px 2px rgba(23,32,27,.06); }
  figure.wide { grid-row: span 2; }
  figure img { display: block; width: 100%; height: 280px; object-fit: cover; }
  figure.wide img { height: 566px; }
  figcaption { display: flex; justify-content: space-between; gap: 12px; padding: 12px 14px; color: #5f6b64; font-size: 13px; }
  figcaption strong { color: #17201b; font-weight: 600; }
  .pending-broken { width: 180px; height: 120px; object-fit: cover; border-radius: 12px; background: #e5e7eb; }
</style>
</head>
<body>
<header>
  <div>
    <h1>图片下载器测试页</h1>
    <p>中键点击图片，或按住 Alt 再点左键。</p>
  </div>
  <p>本地测试页面</p>
</header>
<main class="gallery">
  <figure class="wide">
    <img id="photo" src="/photo.jpg" alt="测试照片" width="960" height="600">
    <figcaption><strong>测试照片</strong><span>JPG · 960 × 600</span></figcaption>
  </figure>
  <figure>
    <img id="photo2" src="/photo.png" alt="第二张图片" width="800" height="600">
    <figcaption><strong>第二张图片</strong><span>PNG · 800 × 600</span></figcaption>
  </figure>
  <figure>
    <img id="blobTarget" alt="Blob 图片" width="720" height="480">
    <figcaption><strong>Blob 图片</strong><span>页面内生成的 Blob URL</span></figcaption>
  </figure>
  <figure>
    <img id="failTarget" class="pending-broken" src="/missing.jpg" alt="失败图片" width="180" height="120">
    <figcaption><strong>失败图片</strong><span>图片请求返回 404</span></figcaption>
  </figure>
</main>
</body>
</html>`;

const storePageHtml = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>极简图片下载器</title>
<style>
  * { box-sizing: border-box; }
  html, body { margin: 0; height: 100%; overflow: hidden; }
  body { background: #f3f0e8; color: #17201b; font-family: system-ui, "Segoe UI", "Microsoft YaHei", sans-serif; }
  header { display: flex; align-items: end; justify-content: space-between; gap: 24px; padding: 34px 40px 22px; }
  h1 { margin: 0; font-size: 34px; letter-spacing: -0.03em; }
  header p { margin: 0; color: #5f6b64; font-size: 15px; }
  main { display: grid; grid-template-columns: 1.35fr 1fr; gap: 20px; height: calc(100vh - 140px); padding: 0 40px 36px; }
  .stack { display: grid; grid-template-rows: 1fr 1fr; gap: 20px; min-height: 0; }
  figure { margin: 0; background: #fffdf9; border: 1px solid #dde3dc; border-radius: 16px; overflow: hidden; box-shadow: 0 1px 2px rgba(23,32,27,.06); display: flex; flex-direction: column; min-height: 0; }
  figure img { display: block; width: 100%; flex: 1; min-height: 0; object-fit: cover; }
  figcaption { display: flex; justify-content: space-between; gap: 12px; padding: 11px 14px; color: #5f6b64; font-size: 13px; flex: none; }
  figcaption strong { color: #17201b; font-weight: 600; }
</style>
</head>
<body>
<header>
  <h1>把喜欢的图片，留在本地。</h1>
  <p>中键点击，或按住 Alt 再点左键</p>
</header>
<main>
  <figure>
    <img id="storeMain" src="/photo.jpg" alt="森林与金色日落">
    <figcaption><strong>森林与金色日落</strong><span>JPG · 960 × 600</span></figcaption>
  </figure>
  <div class="stack">
    <figure>
      <img id="storeSecond" src="/photo.png" alt="蓝色山峦">
      <figcaption><strong>蓝色山峦</strong><span>PNG · 800 × 600</span></figcaption>
    </figure>
    <figure>
      <img id="storeThird" src="/blob.png" alt="暖色沙丘">
      <figcaption><strong>暖色沙丘</strong><span>PNG · 720 × 480</span></figcaption>
    </figure>
  </div>
</main>
</body>
</html>`;

const server = http.createServer((request, response) => {
  const url = new URL(request.url, 'http://127.0.0.1');
  if (url.pathname === '/') {
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    response.end(pageHtml);
    return;
  }
  if (url.pathname === '/store') {
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    response.end(storePageHtml);
    return;
  }
  if (url.pathname === '/photo.jpg') {
    response.writeHead(200, {
      'content-type': 'image/jpeg',
      'content-length': images.jpg.length,
      'cache-control': 'no-store'
    });
    response.end(images.jpg);
    return;
  }
  if (url.pathname === '/photo.png') {
    response.writeHead(200, {
      'content-type': 'image/png',
      'content-length': images.png.length,
      'cache-control': 'no-store'
    });
    response.end(images.png);
    return;
  }
  if (url.pathname === '/blob.png') {
    response.writeHead(200, {
      'content-type': 'image/png',
      'content-length': images.blob.length,
      'cache-control': 'no-store'
    });
    response.end(images.blob);
    return;
  }
  if (url.pathname === '/not-image') {
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    response.end('<!doctype html><html><body>not an image</body></html>');
    return;
  }
  if (url.pathname === '/missing.jpg') {
    // The <img> element loads normally, while the extension's background fetch gets 404.
    if (request.headers['sec-fetch-dest'] === 'image') {
      response.writeHead(200, {
        'content-type': 'image/jpeg',
        'content-length': images.jpg.length,
        'cache-control': 'no-store'
      });
      response.end(images.jpg);
      return;
    }
    response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    response.end('not found');
    return;
  }
  response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
  response.end('not found');
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
const baseUrl = `http://127.0.0.1:${port}`;

const profilePreferences = {
  download: {
    default_directory: downloadDir,
    prompt_for_download: false,
    directory_upgrade: true
  },
  profile: {
    default_content_setting_values: {
      automatic_downloads: 1
    }
  }
};
await mkdir(path.join(userDataDir, 'Default'), { recursive: true });
await writeFile(
  path.join(userDataDir, 'Default', 'Preferences'),
  JSON.stringify(profilePreferences, null, 2)
);

const chromePath = await findChrome();
const checks = [];
let browser;
let chromeProcess;
let debugPage;
let extensionId;

function check(name, condition, detail = '') {
  checks.push({ name, pass: Boolean(condition), detail });
  if (!condition) throw new Error(`${name}${detail ? `: ${detail}` : ''}`);
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const portNumber = probe.address().port;
      probe.close(() => resolve(portNumber));
    });
  });
}

async function waitForCdp(portNumber, processHandle, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  let stderr = '';
  processHandle.stderr.on('data', (chunk) => {
    stderr += chunk.toString();
  });

  while (Date.now() < deadline) {
    if (processHandle.exitCode !== null) {
      throw new Error(`Chrome 提前退出（${processHandle.exitCode}）：${stderr.slice(-1000)}`);
    }
    try {
      const response = await fetch(`http://127.0.0.1:${portNumber}/json/version`);
      if (response.ok) return;
    } catch {
      // Keep waiting for DevTools to start.
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error(`等待 Chrome DevTools 超时：${stderr.slice(-1000)}`);
}

async function findExtensionId() {
  const targets = browser.targets().filter((target) => target.type() === 'service_worker');
  for (const target of targets) {
    const candidateId = new URL(target.url()).host;
    const probe = await browser.newPage();
    try {
      await probe.goto(`chrome-extension://${candidateId}/popup.html`, {
        waitUntil: 'domcontentloaded',
        timeout: 5_000
      });
      if ((await probe.title()) === '极简图片下载器') {
        await probe.close();
        return candidateId;
      }
    } catch {
      // Not our extension.
    }
    await probe.close().catch(() => {});
  }
  return null;
}

async function listDownloads() {
  try {
    return (await readdir(downloadDir)).filter((name) => !name.endsWith('.crdownload'));
  } catch {
    return [];
  }
}

async function waitForFile(predicate, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const files = await listDownloads();
    const match = files.find(predicate);
    if (match) return match;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`等待下载文件超时，当前文件：${(await listDownloads()).join(', ')}`);
}

async function requestIds(page) {
  return page.evaluate(() =>
    [...document.querySelectorAll('[data-image-downloader-status]')]
      .map((host) => host.getAttribute('data-request-id'))
  );
}

async function waitForStatus(page, status, beforeRequestIds, timeoutMs = 20_000, needle = '') {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const host = await page.evaluate(({ expectedStatus, before }) => {
      const found = [...document.querySelectorAll('[data-image-downloader-status]')]
        .find((item) =>
          !before.includes(item.getAttribute('data-request-id')) &&
          item.getAttribute('data-status') === expectedStatus
        );
      if (!found) return null;
      const rect = found.getBoundingClientRect();
      return {
        status: found.getAttribute('data-status'),
        requestId: found.getAttribute('data-request-id'),
        label: found.getAttribute('aria-label'),
        center: { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 },
        size: { width: rect.width, height: rect.height }
      };
    }, { expectedStatus: status, before: beforeRequestIds });
    if (host && (!needle || (host.label || '').includes(needle))) return host;
    await new Promise((resolve) => setTimeout(resolve, 40));
  }
  throw new Error(`等待状态 ${status} 超时`);
}

async function clickImage(page, selector, { button = 'middle', alt = false } = {}) {
  const element = await page.$(selector);
  assert.ok(element, `找不到图片 ${selector}`);
  await element.evaluate((node) => node.scrollIntoView({ block: 'center', inline: 'center' }));
  await new Promise((resolve) => setTimeout(resolve, 100));
  const box = await element.boundingBox();
  assert.ok(box, `图片不可见 ${selector}`);
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  if (alt) await page.keyboard.down('Alt');
  await page.mouse.click(x, y, { button });
  if (alt) await page.keyboard.up('Alt');
  return { x, y };
}

async function queryDownloads() {
  const extensionPage = await browser.newPage();
  try {
    await extensionPage.goto(`chrome-extension://${extensionId}/popup.html`, { waitUntil: 'domcontentloaded' });
    return await extensionPage.evaluate(() => new Promise((resolve) => {
      chrome.downloads.search({}, (items) => resolve(items.map((item) => ({
        id: item.id,
        filename: item.filename,
        state: item.state,
        exists: item.exists,
        mime: item.mime
      }))));
    }));
  } finally {
    await extensionPage.close().catch(() => {});
  }
}

try {
  const cdpPort = await getFreePort();
  chromeProcess = spawn(chromePath, [
    '--headless=new',
    `--remote-debugging-port=${cdpPort}`,
    '--remote-debugging-address=127.0.0.1',
    `--user-data-dir=${userDataDir}`,
    `--disable-extensions-except=${dist}`,
    `--load-extension=${dist}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-networking',
    '--disable-sync',
    '--disable-component-update',
    '--window-size=1280,800',
    'about:blank'
  ], {
    stdio: ['ignore', 'ignore', 'pipe'],
    windowsHide: true
  });

  await waitForCdp(cdpPort, chromeProcess);
  browser = await puppeteer.connect({
    browserURL: `http://127.0.0.1:${cdpPort}`,
    defaultViewport: null
  });

  const browserClient = await browser.target().createCDPSession();
  await browserClient.send('Browser.setDownloadBehavior', {
    behavior: 'allow',
    downloadPath: downloadDir,
    eventsEnabled: true
  });

  extensionId = await findExtensionId();
  if (!extensionId) {
    await new Promise((resolve) => setTimeout(resolve, 1_000));
    extensionId = await findExtensionId();
  }
  check('扩展 service worker 已加载', Boolean(extensionId), extensionId || '');

  const openPages = await browser.pages();
  const page = openPages.find((item) => item.url() === 'about:blank') || openPages[0] || await browser.newPage();
  await page.setViewport({ width: 1280, height: 800 });
  debugPage = page;
  page.on('console', (message) => console.log(`[page:${message.type()}] ${message.text()}`));
  page.on('pageerror', (error) => console.log(`[pageerror] ${error.message}`));
  await page.goto(baseUrl, { waitUntil: 'networkidle0' });
  await page.evaluate(async () => {
    const img = document.getElementById('blobTarget');
    const response = await fetch('/blob.png');
    const blob = await response.blob();
    img.src = URL.createObjectURL(blob);
    await img.decode();
  });

  // 1. Middle click -> success at pointer
  let before = await requestIds(page);
  let point = await clickImage(page, '#photo', { button: 'middle' });
  let host = await waitForStatus(page, 'success', before);
  check('中键点击后出现 success 状态', host.status === 'success', host.label || '');
  check(
    '成功图标位于鼠标点击处',
    Math.abs(host.center.x - point.x) <= 1.5 && Math.abs(host.center.y - point.y) <= 1.5,
    `click=(${point.x.toFixed(1)}, ${point.y.toFixed(1)}) icon=(${host.center.x.toFixed(1)}, ${host.center.y.toFixed(1)})`
  );
  check('成功图标尺寸为 22px', Math.abs(host.size.width - 22) <= 0.5 && Math.abs(host.size.height - 22) <= 0.5, JSON.stringify(host.size));

  const firstFile = await waitForFile((name) => name === '测试照片.jpg');
  const firstBytes = await readFile(path.join(downloadDir, firstFile));
  check('下载文件字节与源图一致', sha256(firstBytes) === sha256(images.jpg), `${firstBytes.length} bytes`);
  host = await waitForStatus(page, 'success', before, 20_000, '测试照片.jpg');
  check('成功状态包含文件名', host.label.includes('测试照片.jpg'), host.label);

  // 2. Same image clicked again -> downloaded again (no hash dedupe)
  const downloadsBeforeSecond = await queryDownloads();
  before = await requestIds(page);
  point = await clickImage(page, '#photo', { button: 'middle' });
  host = await waitForStatus(page, 'success', before);
  check('相同图片再次点击仍下载成功', host.status === 'success', host.label || '');
  check(
    '再次下载图标位于鼠标处',
    Math.abs(host.center.x - point.x) <= 1.5 && Math.abs(host.center.y - point.y) <= 1.5,
    `click=(${point.x.toFixed(1)}, ${point.y.toFixed(1)}) icon=(${host.center.x.toFixed(1)}, ${host.center.y.toFixed(1)})`
  );
  let downloadsAfterSecond = await queryDownloads();
  const downloadDeadline = Date.now() + 15_000;
  while (Date.now() < downloadDeadline && downloadsAfterSecond.length <= downloadsBeforeSecond.length) {
    await new Promise((resolve) => setTimeout(resolve, 150));
    downloadsAfterSecond = await queryDownloads();
  }
  check('不再按哈希跳过相同图片', downloadsAfterSecond.length === downloadsBeforeSecond.length + 1, `${downloadsBeforeSecond.length} -> ${downloadsAfterSecond.length}`);

  // 3. Alt+click on second image -> success
  before = await requestIds(page);
  point = await clickImage(page, '#photo2', { button: 'left', alt: true });
  host = await waitForStatus(page, 'success', before);
  check('Alt+左键下载成功', host.status === 'success', host.label || '');
  check(
    'Alt+左键成功图标位于鼠标处',
    Math.abs(host.center.x - point.x) <= 1.5 && Math.abs(host.center.y - point.y) <= 1.5,
    `click=(${point.x.toFixed(1)}, ${point.y.toFixed(1)}) icon=(${host.center.x.toFixed(1)}, ${host.center.y.toFixed(1)})`
  );
  const secondFile = await waitForFile((name) => name === '第二张图片.png');
  check('第二张图片下载为 PNG', (await readFile(path.join(downloadDir, secondFile))).length === images.png.length);

  // 4. Blob URL -> converted and downloaded
  before = await requestIds(page);
  await clickImage(page, '#blobTarget', { button: 'middle' });
  await waitForStatus(page, 'success', before);
  const blobFile = await waitForFile((name) => name === 'Blob 图片.png');
  check('Blob 图片下载成功', (await readFile(path.join(downloadDir, blobFile))).length === images.blob.length);

  // 5. Error status for a failing request
  before = await requestIds(page);
  await clickImage(page, '#failTarget', { button: 'middle' });
  host = await waitForStatus(page, 'error', before);
  check('图片请求失败显示 error 状态', host.status === 'error', host.label || '');
  check('错误信息可读', /HTTP 404|失败/.test(host.label), host.label);

  // 6. Extension downloads API and popup history
  const downloads = await queryDownloads();
  check(
    'chrome.downloads 记录全部完成',
    downloads.length >= 4 && downloads.every((item) => item.state === 'complete'),
    JSON.stringify(downloads)
  );
  check(
    '下载记录保留预期文件名',
    downloads.some((item) => item.filename.endsWith('测试照片.jpg')) &&
      downloads.some((item) => item.filename.endsWith('第二张图片.png')) &&
      downloads.some((item) => item.filename.endsWith('Blob 图片.png')),
    JSON.stringify(downloads)
  );

  const popup = await browser.newPage();
  await popup.setViewport({ width: 360, height: 600 });
  await popup.goto(`chrome-extension://${extensionId}/popup.html`, { waitUntil: 'domcontentloaded' });
  await popup.waitForSelector('.recent-item');
  const popupText = await popup.evaluate(() => document.body.innerText);
  check('弹窗显示最近下载', popupText.includes('测试照片.jpg') && popupText.includes('第二张图片.png') && popupText.includes('Blob 图片.png'));
  const popupHeight = await popup.evaluate(() => document.documentElement.scrollHeight);
  if (popupHeight > 600) await popup.setViewport({ width: 360, height: popupHeight });
  const popupScreenshot = path.join(resultsDir, 'e2e-popup.png');
  await popup.screenshot({ path: popupScreenshot });
  await popup.close();

  for (const [width, height] of [[390, 700], [768, 700], [1440, 900]]) {
    const responsive = await browser.newPage();
    await responsive.setViewport({ width, height });
    await responsive.goto(`chrome-extension://${extensionId}/popup.html`, { waitUntil: 'domcontentloaded' });
    await responsive.waitForSelector('.recent-item');
    await responsive.screenshot({ path: path.join(storeAssetsDir, `responsive-${width}.png`) });
    await responsive.close();
  }

  // 7. Store screenshots
  await page.setViewport({ width: 1280, height: 800 });
  await page.goto(`${baseUrl}/store`, { waitUntil: 'networkidle0' });
  before = await requestIds(page);
  await clickImage(page, '#storeMain', { button: 'middle' });
  await waitForStatus(page, 'success', before);
  await page.screenshot({ path: path.join(resultsDir, 'store-01-success.png') });
  await new Promise((resolve) => setTimeout(resolve, 1_100));

  const popupDataUrl = `data:image/png;base64,${(await readFile(popupScreenshot)).toString('base64')}`;
  const showcase = await browser.newPage();
  await showcase.setViewport({ width: 1280, height: 800 });
  await showcase.setContent(`<!doctype html>
    <html lang="zh-CN"><head><meta charset="utf-8"><style>
      * { box-sizing: border-box; }
      html, body { margin: 0; height: 100%; overflow: hidden; }
      body { background: #f3f0e8; color: #17201b; font-family: system-ui, "Segoe UI", "Microsoft YaHei", sans-serif; display: grid; grid-template-columns: 1fr 420px; align-items: center; gap: 48px; padding: 64px 80px; }
      .copy { max-width: 560px; }
      .eyebrow { margin: 0 0 18px; color: #15803d; font-size: 15px; font-weight: 700; letter-spacing: .08em; }
      h1 { margin: 0 0 22px; font-size: 58px; line-height: 1.08; letter-spacing: -.04em; }
      p { margin: 0; color: #5f6b64; font-size: 20px; line-height: 1.65; }
      .points { display: grid; gap: 14px; margin-top: 34px; padding: 0; list-style: none; color: #26352d; font-size: 18px; }
      .points li { display: flex; align-items: center; gap: 12px; }
      .points li::before { content: ""; width: 10px; height: 10px; border-radius: 50%; background: #15803d; flex: none; }
      .popup-wrap { justify-self: center; padding: 16px; background: #fffdf9; border: 1px solid #dde3dc; border-radius: 22px; box-shadow: 0 24px 60px rgba(23,32,27,.16), 0 2px 6px rgba(23,32,27,.08); }
      .popup-wrap img { display: block; width: 360px; height: ${popupHeight}px; border-radius: 12px; }
    </style></head>
    <body>
      <section class="copy">
        <p class="eyebrow">极简图片下载器</p>
        <h1>下载完成，<br>鼠标处即刻确认。</h1>
        <p>不打断浏览，不打开新标签页。点击图片，成功图标就出现在点击的位置。</p>
        <ul class="points">
          <li>中键或 Alt + 左键，两种方式都能下载</li>
          <li>点击一次保存一次，不做内容去重</li>
          <li>最近下载记录，只保存在本机</li>
        </ul>
      </section>
      <div class="popup-wrap"><img src="${popupDataUrl}" alt="扩展弹窗"></div>
    </body></html>`);
  await showcase.screenshot({ path: path.join(resultsDir, 'store-02-popup.png') });
  await showcase.close();

  const iconDataUrl = `data:image/png;base64,${(await readFile(path.join(root, 'assets/icons/icon128.png'))).toString('base64')}`;
  const promo = await browser.newPage();
  await promo.setViewport({ width: 440, height: 280 });
  await promo.setContent(`<!doctype html>
    <html lang="zh-CN"><head><meta charset="utf-8"><style>
      * { box-sizing: border-box; }
      html, body { margin: 0; width: 440px; height: 280px; overflow: hidden; }
      body { background: #f3f0e8; color: #17201b; font-family: system-ui, "Segoe UI", "Microsoft YaHei", sans-serif; display: grid; grid-template-columns: 112px 1fr; align-items: center; gap: 22px; padding: 32px 30px; }
      img { display: block; width: 108px; height: 108px; border-radius: 26px; box-shadow: 0 12px 28px rgba(23,32,27,.18); }
      h1 { margin: 0 0 10px; font-size: 29px; line-height: 1.16; letter-spacing: -.04em; }
      p { margin: 0; color: #5f6b64; font-size: 14px; line-height: 1.55; }
      strong { color: #15803d; font-weight: 650; }
    </style></head>
    <body>
      <img src="${iconDataUrl}" alt="">
      <div>
        <h1>极简图片<br>下载器</h1>
        <p><strong>中键 / Alt + 左键</strong><br>点击图片，原图即存</p>
      </div>
    </body></html>`);
  await promo.screenshot({ path: path.join(resultsDir, 'store-00-promo.png') });
  await promo.close();

  const result = {
    ok: true,
    generatedAt: new Date().toISOString(),
    extensionId,
    chromePath,
    downloads,
    checks
  };
  await writeFile(path.join(resultsDir, 'e2e.json'), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
} catch (error) {
  if (browser) {
    try {
      if (extensionId) {
        const downloads = await queryDownloads();
        console.log('[debug] downloads', JSON.stringify(downloads));
      }
      if (debugPage) {
        console.log('[debug] status hosts', await debugPage.evaluate(() =>
          [...document.querySelectorAll('[data-image-downloader-status]')].map((host) => ({
            status: host.getAttribute('data-status'),
            label: host.getAttribute('aria-label'),
            rect: host.getBoundingClientRect().toJSON()
          }))
        ));
      }
    } catch (debugError) {
      console.log('[debug] failed', debugError.message);
    }
  }
  const result = {
    ok: false,
    generatedAt: new Date().toISOString(),
    error: error?.stack || String(error),
    checks
  };
  await writeFile(path.join(resultsDir, 'e2e.json'), JSON.stringify(result, null, 2));
  console.error(result.error);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  if (chromeProcess?.pid && chromeProcess.exitCode === null) {
    spawnSync('taskkill', ['/PID', String(chromeProcess.pid), '/T', '/F'], { windowsHide: true });
  }
  await new Promise((resolve) => server.close(resolve));
  await new Promise((resolve) => setTimeout(resolve, 300));
  await rm(tempRoot, { recursive: true, force: true }).catch(() => {});
}
