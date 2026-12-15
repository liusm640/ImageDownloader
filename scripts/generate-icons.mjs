import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = await readFile(path.join(root, 'assets/icons/icon.svg'));
const outputDir = path.join(root, 'assets/icons');
await mkdir(outputDir, { recursive: true });

for (const size of [16, 32, 48, 128]) {
  const target = path.join(outputDir, `icon${size}.png`);
  await sharp(source, { density: 384 })
    .resize(size, size, { fit: 'contain' })
    .png({ compressionLevel: 9 })
    .toFile(target);
  console.log(`generated ${path.relative(root, target)}`);
}
