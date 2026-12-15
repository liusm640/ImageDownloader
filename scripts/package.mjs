import archiver from 'archiver';
import crypto from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const manifest = JSON.parse(await readFile(path.join(dist, 'manifest.json'), 'utf8'));
const releaseDir = path.join(root, 'release');
await mkdir(releaseDir, { recursive: true });

const zipName = `image-downloader-v${manifest.version}.zip`;
const zipPath = path.join(releaseDir, zipName);

await new Promise((resolve, reject) => {
  const output = createWriteStream(zipPath);
  const archive = archiver('zip', { zlib: { level: 9 } });

  output.on('close', resolve);
  output.on('error', reject);
  archive.on('error', reject);
  archive.pipe(output);
  archive.directory(dist, false);
  archive.finalize();
});

const buffer = await readFile(zipPath);
const digest = crypto.createHash('sha256').update(buffer).digest('hex');
const info = await stat(zipPath);
await writeFile(
  path.join(releaseDir, 'checksums.txt'),
  `${digest}  ${zipName}\n`
);

console.log(`${zipName}  ${(info.size / 1024).toFixed(1)} KB`);
console.log(`sha256 ${digest}`);
