import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('../', import.meta.url)));
const out = 'dist/static';
const mediaFiles = JSON.parse(await readFile('assets/data/cdn.json', 'utf8'));
const urls = Object.fromEntries(Object.entries(mediaFiles).map(([path, key]) =>
  [path, 'https://static.cdn.inspatio.cn/sido-page/' + key]));
await rm('dist', { recursive: true, force: true });
await mkdir(out, { recursive: true });

const localFiles = [
  'lib/three/examples/jsm/libs/draco/gltf/draco_decoder.js',
  'lib/three/examples/jsm/libs/draco/gltf/draco_wasm_wrapper.js',
  'lib/physx/LICENSE-PhysX.txt',
  'lib/physx/LICENSE-bindings.txt',
  'lib/three/LICENSE',
];
for (const path of localFiles) {
  const bytes = await readFile(path);
  const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 20);
  const name = hash + '-' + basename(path);
  await writeFile(out + '/' + name, bytes);
  urls[path] = '/static/' + name;
}

let html = await readFile('index.html', 'utf8');
const moduleEntries = [...html.matchAll(/<script type="module" src="([^"]+)"/g)].map(match => match[1]);
const styles = [...html.matchAll(/<link rel="stylesheet" href="(assets\/[^"]+)"/g)].map(match => match[1]);
const classic = [...html.matchAll(/<script src="(assets\/[^"]+)"><\/script>/g)].map(match => match[1]);
const settings = {
  outdir: out,
  bundle: true,
  minify: true,
  target: 'es2020',
  legalComments: 'inline',
  entryNames: '[name]-[hash]',
  chunkNames: 'chunk-[hash]',
  metafile: true,
};

function recordEntries(result) {
  for (const [path, data] of Object.entries(result.metafile.outputs)) {
    if (data.entryPoint) urls[data.entryPoint] = '/' + relative('dist', path);
  }
}
recordEntries(await build({
  ...settings,
  entryPoints: [...moduleEntries, ...styles, 'assets/js/watch-capture-worker.js'],
  format: 'esm',
  splitting: true,
  alias: {
    three: resolve('lib/three/build/three.module.min.js'),
    'three/addons': resolve('lib/three/examples/jsm'),
  },
}));
const classicBuild = await build({
  ...settings,
  stdin: {
    contents: (await Promise.all(classic.map(path => readFile(path, 'utf8')))).join('\n;\n'),
    sourcefile: 'page.js',
  },
  format: 'iife',
  entryNames: 'page-[hash]',
});
const classicURL = '/' + relative('dist', Object.keys(classicBuild.metafile.outputs)[0]);
for (const [i, path] of classic.entries()) {
  html = html.replace('<script src="' + path + '"></script>', i === 0 ? '<script src="' + classicURL + '"></script>' : '');
}
html = html.replace(/\s*<script type="importmap">[\s\S]*?<\/script>/, '');
html = html.replace(/(src|href|poster)="(assets\/[^"]+)"/g, (_, attr, path) => {
  if (!urls[path]) throw new Error('Missing build asset: ' + path);
  return attr + '="' + urls[path] + '"';
});
html = html.replace('window.sidoAsset =', 'window.SIDO_ASSETS=' + JSON.stringify(urls) + ';window.sidoAsset =');
await writeFile('dist/index.html', html);
