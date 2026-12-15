import { build } from 'esbuild';
import { cp, mkdir, readFile, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');

await rm(dist, { recursive: true, force: true });
await mkdir(path.join(dist, 'icons'), { recursive: true });

const bundles = [
  { entry: 'src/background/index.js', output: 'background.js' },
  { entry: 'src/content/index.js', output: 'content.js' },
  { entry: 'src/offscreen/index.js', output: 'offscreen.js' },
  { entry: 'src/popup/popup.js', output: 'popup.js' }
];

for (const bundle of bundles) {
  await build({
    entryPoints: [path.join(root, bundle.entry)],
    outfile: path.join(dist, bundle.output),
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: ['chrome116'],
    legalComments: 'none',
    minify: false,
    sourcemap: false
  });
}

await cp(path.join(root, 'manifest.json'), path.join(dist, 'manifest.json'));
await cp(path.join(root, 'src/popup/popup.html'), path.join(dist, 'popup.html'));
await cp(path.join(root, 'src/popup/tokens.css'), path.join(dist, 'tokens.css'));
await cp(path.join(root, 'src/popup/popup.css'), path.join(dist, 'popup.css'));
await cp(path.join(root, 'src/offscreen/offscreen.html'), path.join(dist, 'offscreen.html'));

for (const size of [16, 32, 48, 128]) {
  await cp(
    path.join(root, `assets/icons/icon${size}.png`),
    path.join(dist, `icons/icon${size}.png`)
  );
}

const manifest = JSON.parse(await readFile(path.join(dist, 'manifest.json'), 'utf8'));
const required = [
  manifest.background.service_worker,
  manifest.action.default_popup,
  ...Object.values(manifest.icons),
  ...manifest.content_scripts.flatMap((script) => script.js)
];
for (const file of new Set(required)) {
  await stat(path.join(dist, file));
}

const files = ['background.js', 'content.js', 'offscreen.js', 'popup.js', 'popup.html', 'tokens.css', 'popup.css', 'offscreen.html'];
for (const file of files) {
  const info = await stat(path.join(dist, file));
  console.log(`${file.padEnd(18)} ${(info.size / 1024).toFixed(1)} KB`);
}
console.log(`Built ${manifest.name} v${manifest.version} -> ${path.relative(root, dist)}`);
