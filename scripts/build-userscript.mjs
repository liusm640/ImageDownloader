import { build } from 'esbuild';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(await readFile(path.join(root, 'manifest.json'), 'utf8'));
const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));

const version = manifest.version;
const filename = 'image-downloader.user.js';
const baseUrl = 'https://liusm640.github.io/ImageDownloader';

const metadata = [
  '// ==UserScript==',
  '// @name         极简图片下载器',
  '// @name:en      Minimal Image Downloader',
  '// @namespace    https://github.com/liusm640/ImageDownloader',
  `// @version      ${version}`,
  '// @description  中键或 Alt+左键点击网页图片下载原图，SHA-256 去重，成功后鼠标处显示图标。',
  `// @author       ${pkg.author || 'liusm640'}`,
  '// @homepageURL  https://github.com/liusm640/ImageDownloader',
  '// @supportURL   https://github.com/liusm640/ImageDownloader/issues',
  `// @icon         ${baseUrl}/icon-128.png`,
  '// @match        *://*/*',
  '// @run-at       document-start',
  '// @grant        GM_xmlhttpRequest',
  '// @grant        GM_getValue',
  '// @grant        GM_setValue',
  '// @grant        GM_registerMenuCommand',
  '// @connect      *',
  `// @downloadURL  ${baseUrl}/${filename}`,
  `// @updateURL    ${baseUrl}/${filename}`,
  '// ==/UserScript==',
  ''
].join('\n');

const result = await build({
  entryPoints: [path.join(root, 'src/userscript/index.js')],
  bundle: true,
  write: false,
  format: 'iife',
  platform: 'browser',
  target: ['es2020'],
  legalComments: 'none',
  minify: false,
  charset: 'utf8'
});

const body = result.outputFiles[0].text;
const content = `${metadata}\n${body}`;

const targets = [
  path.join(root, 'docs', filename),
  path.join(root, 'release', filename)
];
for (const target of targets) {
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, content, 'utf8');
}

await copyFile(
  path.join(root, 'store-assets/icon-128.png'),
  path.join(root, 'docs/icon-128.png')
);

const digest = crypto.createHash('sha256').update(content).digest('hex');
console.log(`${filename}  ${(Buffer.byteLength(content) / 1024).toFixed(1)} KB  v${version}`);
console.log(`sha256 ${digest}`);
console.log(`install ${baseUrl}/${filename}`);
