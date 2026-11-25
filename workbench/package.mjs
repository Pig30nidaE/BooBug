import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { build } from 'esbuild';
import { installWindowStartup } from './window-startup.mjs';
const root = fileURLToPath(new URL('../', import.meta.url));
const release = path.join(root, 'release/BooBug-darwin-arm64');
const target = path.join(release, 'BooBug.app');
if (process.platform !== 'darwin' || process.arch !== 'arm64')
  throw Error('This package targets Apple Silicon macOS.');
const version = '1.143.17232',
  checksum = 'ade8f5e0ebf47e5ea9e2478844f150c68e43def192b6f8be05d0329d25ec0917';
const zipName = 'VSCodium-darwin-arm64-' + version + '.zip';
const scratch = await fs.mkdtemp(
  path.join(process.env.KIROCREW_SCRATCH || os.tmpdir(), 'boobug-bundle-'),
);
await fs.mkdir(release, { recursive: true });
const stage = await fs.mkdtemp(path.join(release, '.stage-'));
const app = path.join(stage, 'BooBug.app'),
  resources = path.join(app, 'Contents/Resources/app');
async function exists(p) {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}
const run = (bin, args) => execFileSync(bin, args, { stdio: 'inherit' });
async function buildDockIcon() {
  const artwork = await fs.readFile(path.join(root, 'workbench/portal.png'));
  const svg = path.join(scratch, 'dock.svg');
  const icons = path.join(scratch, 'Dungeon.iconset');
  await fs.mkdir(icons);
  await fs.writeFile(svg, `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
    <defs><clipPath id="tile"><rect x="64" y="64" width="896" height="896" rx="182"/></clipPath></defs>
    <image xmlns:xlink="http://www.w3.org/1999/xlink" x="-158" y="-146" width="1340" height="1340" clip-path="url(#tile)" xlink:href="data:image/png;base64,${artwork.toString('base64')}"/>
  </svg>`);
  for (const size of [16, 32, 128, 256, 512]) {
    for (const scale of [1, 2]) {
      const pixels = String(size * scale);
      const name = `icon_${size}x${size}${scale === 2 ? '@2x' : ''}.png`;
      execFileSync('sips', ['-s', 'format', 'png', '-z', pixels, pixels, svg, '--out', path.join(icons, name)]);
    }
  }
  const bundleResources = path.dirname(resources);
  const finderIcon = path.join(bundleResources, 'Dungeon.icns');
  run('iconutil', ['-c', 'icns', icons, '-o', finderIcon]);
  await fs.copyFile(finderIcon, path.join(bundleResources, 'VSCodium.icns'));
  await fs.copyFile(path.join(icons, 'icon_512x512@2x.png'), path.join(bundleResources, 'BooBug-Dock.png'));
  return path.join(icons, 'icon_128x128.png');
}
try {
  const cached = path.join(root, 'release', '.cache', zipName);
  let archive = process.env.BOOBUG_CODIUM_ZIP || cached;
  if (!(await exists(archive))) {
    archive = path.join(scratch, zipName);
    run('curl', [
      '--fail',
      '--location',
      '--silent',
      '--show-error',
      '--retry',
      '2',
      'https://github.com/VSCodium/vscodium/releases/download/' +
        version +
        '/' +
        zipName,
      '-o',
      archive,
    ]);
  }
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(archive)) hash.update(chunk);
  if (hash.digest('hex') !== checksum)
    throw Error('Code-OSS archive checksum mismatch.');
  if (archive !== cached) {
    await fs.mkdir(path.dirname(cached), { recursive: true });
    const tmp = path.join(stage, zipName);
    await fs.copyFile(archive, tmp);
    await fs.rename(tmp, cached);
  }
  run('ditto', ['-x', '-k', archive, stage]);
  await fs.rename(path.join(stage, 'VSCodium.app'), app);
  const productPath = path.join(resources, 'product.json');
  const product = JSON.parse(await fs.readFile(productPath, 'utf8'));
  Object.assign(product, {
    nameShort: 'BooBug',
    nameLong: 'BooBug',
    applicationName: 'boobug',
    dataFolderName: '.boobug',
    sharedDataFolderName: '.boobug-shared',
    urlProtocol: 'boobug',
    darwinBundleIdentifier: 'dev.boobug.ide',
    serverDataFolderName: '.boobug-server',
  });
  delete product.updateUrl;
  await installWindowStartup(resources, product);
  await fs.writeFile(productPath, JSON.stringify(product, null, 2));
  const manifestPath = path.join(resources, 'package.json');
  const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
  manifest.productName = 'BooBug';
  manifest.main = './boobug-main.mjs';
  await fs.copyFile(path.join(root, 'workbench/mac-main.mjs'), path.join(resources, 'boobug-main.mjs'));
  await fs.writeFile(manifestPath, JSON.stringify(manifest, null, 2));
  const plist = path.join(app, 'Contents/Info.plist');
  const tabIcon = await buildDockIcon();
  run('plutil', ['-remove', 'CFBundleIconName', plist]);
  for (const [key, value] of Object.entries({
    CFBundleIconFile: 'Dungeon.icns',
    CFBundleDisplayName: 'BooBug',
    CFBundleIdentifier: 'dev.boobug.ide',
  }))
    run('plutil', ['-replace', key, '-string', value, plist]);
  const stockThemes = path.join(resources, 'extensions/theme-defaults/themes');
  for (const f of await fs.readdir(path.join(root, 'workbench/themes')))
    if (f.endsWith('.json'))
      await fs.copyFile(
        path.join(root, 'workbench/themes', f),
        path.join(stockThemes, f),
      );
  const extension = path.join(resources, 'extensions/boobug-studio');
  const copy = async (src, dst = src) => {
    const dest = path.join(extension, dst);
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.cp(path.join(root, src), dest, { recursive: true });
  };
  for (const file of [
    'workbench/package.json',
    'workbench/extension.cjs',
    'workbench/model.cjs',
    'workbench/trace.cjs',
    'workbench/frame-memory.cjs',
    'workbench/layout.cjs',
    'workbench/map.html',
    'workbench/shell-bootstrap.js',
    'workbench/map.css',
    'workbench/arcane.css',
    'workbench/portal.png',
    'workbench/source-host.cjs',
    'native/trace.c',
    'native/hooks.h',
    'native/line_table.py',
    'src/analyze.cjs',
    'src/project.cjs',
    'src/build.cjs',
    'src/store-observations.cjs',
    'src/leaks.cjs',
    'src/map-edit.cjs',
    'media/vesper-room.png',
    'media/lantern-crypt.png',
    'media/lantern-crypt.atlas.json',
    'examples/lantern.c',
    'examples/get_next_line',
    'examples/haunted_dungeon/haunted_dungeon.c',
    'examples/stack_tower/tower.c',
    'examples/lantern_route',
    'node_modules/web-tree-sitter',
    'node_modules/tree-sitter-c/package.json',
    'node_modules/tree-sitter-c/tree-sitter-c.wasm',
    'node_modules/tree-sitter-c/LICENSE',
  ])
    await copy(file, file === 'workbench/package.json' ? 'package.json' : file);
  await fs.copyFile(tabIcon, path.join(extension, 'workbench/portal-tab.png'));
  await build({
    entryPoints: [path.join(root, 'workbench/map.js')],
    format: 'esm',
    external: ['./shell-bootstrap.js'],
    bundle: true,
    minify: true,
    outfile: path.join(extension, 'workbench/client.js'),
    loader: { '.ttf': 'dataurl' },
  });
  await build({
    entryPoints: [path.join(root, 'node_modules/monaco-editor/esm/vs/editor/editor.worker.js')],
    bundle: true,
    minify: true,
    outfile: path.join(extension, 'workbench/editor.worker.js'),
  });
  // Preserve Electron's JIT entitlement and upstream signed nested helpers.
  run('codesign', [
    '--force',
    '--sign',
    '-',
    '--preserve-metadata=entitlements',
    app,
  ]);
  run('codesign', ['--verify', '--deep', app]);
  const packagedAt = new Date();
  await fs.utimes(app, packagedAt, packagedAt);
  const backup = path.join(stage, 'previous.app');
  if (await exists(target)) await fs.rename(target, backup);
  try {
    await fs.rename(app, target);
  } catch (e) {
    if (await exists(backup)) await fs.rename(backup, target);
    throw e;
  }
  console.log(target);
} finally {
  await fs.rm(stage, { recursive: true, force: true });
  await fs.rm(scratch, { recursive: true, force: true });
}
