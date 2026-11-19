import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { build } from 'esbuild';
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
  await fs.writeFile(productPath, JSON.stringify(product, null, 2));
  const plist = path.join(app, 'Contents/Info.plist');
  for (const [key, value] of Object.entries({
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
    'workbench/map.html',
    'workbench/map.css',
    'native/trace.c',
    'native/hooks.h',
    'native/line_table.py',
    'src/analyze.cjs',
    'src/project.cjs',
    'src/build.cjs',
    'src/leaks.cjs',
    'media/lantern-crypt.png',
    'media/lantern-crypt.atlas.json',
    'examples/lantern.c',
    'examples/get_next_line',
    'examples/haunted_dungeon/haunted_dungeon.c',
    'node_modules/web-tree-sitter',
    'node_modules/tree-sitter-c/package.json',
    'node_modules/tree-sitter-c/tree-sitter-c.wasm',
    'node_modules/tree-sitter-c/LICENSE',
  ])
    await copy(file, file === 'workbench/package.json' ? 'package.json' : file);
  await build({
    entryPoints: [path.join(root, 'workbench/map.js')],
    bundle: true,
    minify: true,
    outfile: path.join(extension, 'workbench/map.js'),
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
