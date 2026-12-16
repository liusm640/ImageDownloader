import puppeteer from 'puppeteer-core';
import http from 'node:http';
import net from 'node:net';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import {
  access, mkdir, mkdtemp, readdir, readFile, rm, writeFile
} from 'node:fs/promises';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const resultsDir = path.join(root, 'test-results');
const userscriptPath = path.join(root, 'docs/image-downloader.user.js');
const tempRoot = await mkdtemp(path.join(os.tmpdir(), 'image-downloader-userscript-'));
const userDataDir = path.join(tempRoot, 'profile');
const downloadDir = path.join(tempRoot, 'downloads');
await mkdir(resultsDir, { recursive: true });
await mkdir(userDataDir, { recursive: true });
await mkdir(downloadDir, { recursive: true });

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

async function findEdge() {
  const candidates = [
    process.env.EDGE_PATH,
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe'
  ].filter(Boolean);
  for (const candidate of candidates) {
    try {
      await access(candidate);
      return candidate;
    } catch {
      // Try the next candidate.
    }
  }
  throw new Error('未找到 Microsoft Edge，可通过 EDGE_PATH 指定 msedge.exe 路径');
}

async function createImage(width, height, background, accent, format) {
  const svg = Buffer.from(`
    <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
      <rect width="100%" height="100%" fill="${background}"/>
      <circle cx="${width * 0.7}" cy="${height * 0.3}" r="${height * 0.2}" fill="${accent}" fill-opacity="0.65"/>
    </svg>
  `);
  const pipeline = sharp(svg);
  return format === 'png'
    ? pipeline.png({ compressionLevel: 9 }).toBuffer()
    : pipeline.jpeg({ quality: 88 }).toBuffer();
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
<title>极简图片下载器 · 篡改猴测试页</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; background: #f3f0e8; color: #17201b; font-family: system-ui, "Microsoft YaHei", sans-serif; }
  h1 { margin: 0; padding: 32px 40px 20px; font-size: 26px; }
  .gallery { display: grid; grid-template-columns: 1.2fr 1fr; gap: 20px; padding: 0 40px 40px; max-width: 1160px; }
  figure { margin: 0; background: #fffdf9; border: 1px solid #dde3dc; border-radius: 14px; overflow: hidden; }
  figure img { display: block; width: 100%; height: 280px; object-fit: cover; }
  figure.wide img { height: 580px; }
  figcaption { padding: 10px 14px; color: #5f6b64; font-size: 13px; }
</style>
</head>
<body>
<h1>极简图片下载器 · 篡改猴测试页</h1>
<main class="gallery">
  <figure class="wide">
    <img id="photo" src="/photo.jpg" alt="测试照片" width="960" height="600">
    <figcaption>测试照片 · JPG</figcaption>
  </figure>
  <figure>
    <img id="photo2" src="/photo.png" alt="第二张图片" width="800" height="600">
    <figcaption>第二张图片 · PNG</figcaption>
  </figure>
  <figure>
    <img id="blobTarget" alt="Blob 图片" width="720" height="480">
    <figcaption>Blob 图片</figcaption>
  </figure>
  <figure>
    <img id="failTarget" src="/missing.jpg" alt="失败图片" width="180" height="120">
    <figcaption>失败图片 · HTTP 404</figcaption>
  </figure>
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
  const routes = {
    '/photo.jpg': { body: images.jpg, type: 'image/jpeg' },
    '/photo.png': { body: images.png, type: 'image/png' },
    '/blob.png': { body: images.blob, type: 'image/png' }
  };
  if (routes[url.pathname]) {
    const route = routes[url.pathname];
    response.writeHead(200, {
      'content-type': route.type,
      'content-length': route.body.length,
      'cache-control': 'no-store'
    });
    response.end(route.body);
    return;
  }
  if (url.pathname === '/missing.jpg' && request.headers['sec-fetch-dest'] === 'image') {
    response.writeHead(200, { 'content-type': 'image/jpeg', 'content-length': images.jpg.length });
    response.end(images.jpg);
    return;
  }
  response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
  response.end('not found');
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
const baseUrl = `http://127.0.0.1:${port}`;

const chromePath = await findEdge();
const bundleSource = await readFile(userscriptPath, 'utf8');
const checks = [];
let browser;
let edgeProcess;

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
  processHandle.stderr.on('data', (chunk) => { stderr += chunk.toString(); });
  while (Date.now() < deadline) {
    if (processHandle.exitCode !== null) {
      throw new Error(`Edge 提前退出（${processHandle.exitCode}）：${stderr.slice(-1000)}`);
    }
    try {
      const response = await fetch(`http://127.0.0.1:${portNumber}/json/version`);
      if (response.ok) return;
    } catch {
      // Wait for DevTools.
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error(`等待 Edge DevTools 超时：${stderr.slice(-1000)}`);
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
    const match = (await listDownloads()).find(predicate);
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

async function waitForStatus(page, status, beforeIds, timeoutMs = 20_000) {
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
        label: found.getAttribute('aria-label'),
        center: { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 },
        size: { width: rect.width, height: rect.height }
      };
    }, { expectedStatus: status, before: beforeIds });
    if (host) return host;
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

const gmShim = `
(() => {
  window.__gmStore = window.__gmStore || {};
  window.__gmMenus = [];
  window.GM_getValue = (key, fallback) => key in window.__gmStore ? window.__gmStore[key] : fallback;
  window.GM_setValue = (key, value) => { window.__gmStore[key] = value; };
  window.GM_registerMenuCommand = (name, fn) => { window.__gmMenus.push({ name, fn }); };
  window.GM_xmlhttpRequest = (opts) => {
    const controller = new AbortController();
    const timer = opts.timeout ? setTimeout(() => controller.abort(), opts.timeout) : null;
    fetch(opts.url, {
      method: opts.method || 'GET',
      credentials: 'include',
      headers: opts.headers || {},
      signal: controller.signal
    }).then(async (response) => {
      const buffer = await response.arrayBuffer();
      const headers = [...response.headers.entries()].map(([key, value]) => key + ': ' + value).join('\\r\\n');
      if (timer) clearTimeout(timer);
      if (opts.onload) opts.onload({ status: response.status, response: buffer, responseHeaders: headers });
    }).catch((error) => {
      if (timer) clearTimeout(timer);
      if (error.name === 'AbortError') { if (opts.ontimeout) opts.ontimeout(); }
      else if (opts.onerror) opts.onerror(error);
    });
  };
})();
`;

try {
  const cdpPort = await getFreePort();
  edgeProcess = spawn(chromePath, [
    '--headless=new',
    `--remote-debugging-port=${cdpPort}`,
    '--remote-debugging-address=127.0.0.1',
    `--user-data-dir=${userDataDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-networking',
    '--disable-sync',
    '--window-size=1280,800',
    'about:blank'
  ], {
    stdio: ['ignore', 'ignore', 'pipe'],
    windowsHide: true
  });

  await waitForCdp(cdpPort, edgeProcess);
  browser = await puppeteer.connect({
    browserURL: `http://127.0.0.1:${cdpPort}`,
    defaultViewport: null
  });

  const browserClient = await browser.target().createCDPSession();
  let downloadStarts = 0;
  browserClient.on('Browser.downloadWillBegin', () => { downloadStarts += 1; });
  await browserClient.send('Browser.setDownloadBehavior', {
    behavior: 'allow',
    downloadPath: downloadDir,
    eventsEnabled: true
  });

  const openPages = await browser.pages();
  const page = openPages.find((item) => item.url() === 'about:blank') || openPages[0] || await browser.newPage();
  await page.setViewport({ width: 1280, height: 800 });
  await page.goto(baseUrl, { waitUntil: 'networkidle0' });
  await page.addScriptTag({ content: gmShim });
  await page.addScriptTag({ content: bundleSource });
  await page.evaluate(async () => {
    const img = document.getElementById('blobTarget');
    const response = await fetch('/blob.png');
    const blob = await response.blob();
    img.src = URL.createObjectURL(blob);
    await img.decode();
  });

  const menus = await page.evaluate(() => window.__gmMenus.map((item) => item.name));
  check('注册了篡改猴菜单命令', menus.includes('查看最近下载') && menus.includes('清除最近下载记录'), menus.join(', '));

  // 1. 中键下载 + 鼠标处成功图标
  let before = await requestIds(page);
  let point = await clickImage(page, '#photo', { button: 'middle' });
  let host = await waitForStatus(page, 'success', before);
  check('中键点击显示 success 状态', host.status === 'success', host.label);
  check(
    '成功图标位于鼠标点击处',
    Math.abs(host.center.x - point.x) <= 1.5 && Math.abs(host.center.y - point.y) <= 1.5,
    `click=(${point.x.toFixed(1)}, ${point.y.toFixed(1)}) icon=(${host.center.x.toFixed(1)}, ${host.center.y.toFixed(1)})`
  );
  check('成功图标尺寸为 22px', Math.abs(host.size.width - 22) <= 0.5 && Math.abs(host.size.height - 22) <= 0.5, JSON.stringify(host.size));
  const firstFile = await waitForFile((name) => name === '测试照片.jpg');
  check('下载文件字节与源图一致', sha256(await readFile(path.join(downloadDir, firstFile))) === sha256(images.jpg));

  // 2. 相同图片再次点击仍下载（已去除哈希去重）
  const startsBeforeSecond = downloadStarts;
  before = await requestIds(page);
  point = await clickImage(page, '#photo', { button: 'middle' });
  host = await waitForStatus(page, 'success', before);
  check('相同图片再次点击仍下载成功', host.status === 'success', host.label);
  check(
    '再次下载图标位于鼠标处',
    Math.abs(host.center.x - point.x) <= 1.5 && Math.abs(host.center.y - point.y) <= 1.5,
    `click=(${point.x.toFixed(1)}, ${point.y.toFixed(1)}) icon=(${host.center.x.toFixed(1)}, ${host.center.y.toFixed(1)})`
  );
  const startsDeadline = Date.now() + 10_000;
  while (Date.now() < startsDeadline && downloadStarts <= startsBeforeSecond) {
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  check('相同图片再次触发下载（不再按哈希跳过）', downloadStarts === startsBeforeSecond + 1, `${startsBeforeSecond} -> ${downloadStarts}`);

  // 3. Alt+左键下载第二张图
  before = await requestIds(page);
  point = await clickImage(page, '#photo2', { button: 'left', alt: true });
  host = await waitForStatus(page, 'success', before);
  check('Alt+左键下载成功', host.status === 'success', host.label);
  check(
    'Alt+左键图标位于鼠标处',
    Math.abs(host.center.x - point.x) <= 1.5 && Math.abs(host.center.y - point.y) <= 1.5,
    `click=(${point.x.toFixed(1)}, ${point.y.toFixed(1)}) icon=(${host.center.x.toFixed(1)}, ${host.center.y.toFixed(1)})`
  );
  const secondFile = await waitForFile((name) => name === '第二张图片.png');
  check('第二张 PNG 字节与源图一致', sha256(await readFile(path.join(downloadDir, secondFile))) === sha256(images.png));

  // 4. Blob 图片
  before = await requestIds(page);
  await clickImage(page, '#blobTarget', { button: 'middle' });
  await waitForStatus(page, 'success', before);
  const blobFile = await waitForFile((name) => name === 'Blob 图片.png');
  check('Blob 图片下载成功', sha256(await readFile(path.join(downloadDir, blobFile))) === sha256(images.blob));

  // 5. 失败状态
  before = await requestIds(page);
  await clickImage(page, '#failTarget', { button: 'middle' });
  host = await waitForStatus(page, 'error', before);
  check('HTTP 404 显示 error 状态', host.status === 'error' && /404|失败/.test(host.label), host.label);

  // 6. 最近下载存储（不再写入哈希去重索引）
  const stored = await page.evaluate(() => ({
    recent: window.__gmStore['imageDownloader.recentDownloads'] || [],
    dedupeKeys: Object.keys(window.__gmStore).filter((key) => key.includes('dedupe'))
  }));
  check('GM 存储记录了四次最近下载', stored.recent.length === 4, JSON.stringify(stored.recent.map((item) => item.filename)));
  check('不再写去重索引', stored.dedupeKeys.length === 0, stored.dedupeKeys.join(', '));
  check('最近下载记录不再包含 hash 字段', stored.recent.every((item) => !('hash' in item)), JSON.stringify(stored.recent));

  const result = {
    ok: true,
    generatedAt: new Date().toISOString(),
    browser: chromePath,
    userscript: path.relative(root, userscriptPath),
    files: await listDownloads(),
    checks
  };
  await writeFile(path.join(resultsDir, 'e2e-userscript.json'), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
} catch (error) {
  const result = {
    ok: false,
    generatedAt: new Date().toISOString(),
    error: error?.stack || String(error),
    checks
  };
  await writeFile(path.join(resultsDir, 'e2e-userscript.json'), JSON.stringify(result, null, 2));
  console.error(result.error);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  if (edgeProcess?.pid && edgeProcess.exitCode === null) {
    spawnSync('taskkill', ['/PID', String(edgeProcess.pid), '/T', '/F'], { windowsHide: true });
  }
  await new Promise((resolve) => server.close(resolve));
  await new Promise((resolve) => setTimeout(resolve, 300));
  await rm(tempRoot, { recursive: true, force: true }).catch(() => {});
}
