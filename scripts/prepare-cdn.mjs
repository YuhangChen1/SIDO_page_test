import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('../', import.meta.url)));
const manifestPath = 'assets/data/cdn.json';
const paperPath = 'assets/paper.pdf';
const manifest = {};
try {
  const published = JSON.parse(await readFile(manifestPath, 'utf8'));
  for (const [path, key] of Object.entries(published)) {
    if (path === paperPath || path.startsWith('assets/video/syn-demo/')) manifest[path] = key;
  }
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
async function stage(path) {
  const bytes = await readFile(path);
  const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 20);
  const file = path.slice(path.lastIndexOf('/') + 1);
  const key = hash + '-' + file;
  await writeFile('cdn-upload/' + key, bytes);
  manifest[path] = key;
}
async function collect(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const path = dir + '/' + entry.name;
    if (entry.isDirectory()) await collect(path);
    else await stage(path);
  }
}
await mkdir('cdn-upload', { recursive: true });
for (const dir of ['assets/img', 'assets/models', 'assets/video', 'assets/watch']) await collect(dir);
for (const path of ['lib/physx/physx-js-webidl.wasm', 'lib/three/examples/jsm/libs/draco/gltf/draco_decoder.wasm']) await stage(path);
await writeFile(manifestPath, JSON.stringify(manifest, Object.keys(manifest).sort(), 2) + '\n');
