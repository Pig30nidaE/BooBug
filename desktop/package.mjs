import { packager } from '@electron/packager';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root = fileURLToPath(new URL('../', import.meta.url));
const builds = await packager({
  dir: root,
  out: path.join(root, 'release'),
  platform: 'darwin',
  arch: process.arch,
  name: 'BooBug',
  appBundleId: 'dev.boobug.ide',
  appCategoryType: 'public.app-category.developer-tools',
  asar: false,
  overwrite: true,
  prune: true,
  ignore: [
    /^\/release(?:\/|$)/,
    /^\/\.git(?:\/|$)/,
    /^\/\.vscode/,
    /^\/art(?:\/|$)/,
    /^\/examples\/.*(?:\.gif|\.png|\.dSYM)(?:\/|$)/,
    /^\/examples\/lantern$/,
    /^\/media\/(?:world\.|map\.js)/,
    /^\/src\/(?:extension|run)\.cjs$/,
    /^\/native\/debug_world\.py$/,
    /^\/desktop\/(?:ui\.js|dungeon\.js|package\.mjs|build\.mjs)$/,
    /^\/scripts(?:\/|$)/,
  ],
});
console.log(builds.map((dir) => path.join(dir, 'BooBug.app')).join('\n'));
