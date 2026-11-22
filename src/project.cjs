const fs = require('node:fs/promises');
const path = require('node:path');

const ignored = new Set([
  '.git',
  'node_modules',
  'build',
  'dist',
  'release',
  'out',
  '.cache',
]);
// Code-OSS presents macOS directory entries in NFC. Use the same spelling for
// source IDs from the filesystem, documents and debugger.
const sourcePath = file => process.platform === 'darwin' ? file?.normalize('NFC') : file;

async function discover(root, choices, read = file => fs.readFile(file, 'utf8')) {
  root = sourcePath(path.resolve(root));
  const files = [];
  async function walk(folder) {
    for (const item of await fs.readdir(folder, { withFileTypes: true })) {
      const file = sourcePath(path.join(folder, item.name));
      if (
        item.isDirectory() &&
        !ignored.has(item.name) &&
        !item.name.startsWith('.')
      )
        await walk(file);
      else if (item.isFile() && /\.[ch]$/i.test(item.name)) files.push(file);
    }
  }
  // Keep the editor's path spelling. Directory entries can use a different
  // Unicode form on macOS, and the workspace may be opened through a symlink.
  const canonicalRoot = await fs.realpath(root);
  async function localSource(file) {
    if (!/\.[ch]$/i.test(file)) return false;
    const rel = path.relative(root, file);
    const parents = rel.split(path.sep).slice(0, -1);
    if (parents.some(part => part.startsWith('.') || ignored.has(part))) return false;
    try {
      const target = await fs.realpath(file);
      const relative = path.relative(canonicalRoot, target);
      return relative !== '..' && !relative.startsWith('..' + path.sep) &&
        (await fs.stat(target)).isFile();
    } catch (err) {
      if (err.code === 'ENOENT' || err.code === 'ENOTDIR') return false;
      throw err;
    }
  }
  let units;
  if (choices?.length) {
    units = choices.map(name => sourcePath(path.resolve(root, name)));
    for (const file of units) {
      if (!file.endsWith('.c') || !(await localSource(file)))
        throw Error('boobug.sources must name C files in the open folder.');
    }
  } else {
    await walk(root);
    files.sort();
    const known = new Set(files);
    units = files.filter(file => file.endsWith('.c') &&
      !(/_bonus\.c$/.test(file) && known.has(file.replace(/_bonus\.c$/, '.c'))));
  }
  // Include local headers and textually included .c files in the editable world.
  const inputs = [], visited = new Set();
  async function include(file) {
    const canonical = await fs.realpath(file);
    if (visited.has(canonical)) return;
    visited.add(canonical);
    inputs.push(file);
    const text = await read(file);
    for (const m of text.matchAll(/^\s*#\s*include\s*"([^"\n]+)"/gm)) {
      const candidates = new Set([
        sourcePath(path.resolve(path.dirname(file), m[1])),
        sourcePath(path.resolve(root, m[1])),
      ]);
      for (const child of candidates) {
        if (await localSource(child)) {
          await include(child);
          break;
        }
      }
    }
  }
  for (const file of units) await include(file);
  return { root, units: [...new Set(units)], files: inputs };
}
// A C function may have the same static name in two translation units.
const symbolKey = (file, fn) => sourcePath(file) + '::' + fn;
module.exports = { discover, sourcePath, symbolKey };
