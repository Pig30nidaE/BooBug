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
async function discover(root, choices) {
  root = await fs.realpath(root);
  const files = [];
  async function walk(folder) {
    for (const item of await fs.readdir(folder, { withFileTypes: true })) {
      const file = path.join(folder, item.name);
      if (
        item.isDirectory() &&
        !ignored.has(item.name) &&
        !item.name.startsWith('.')
      )
        await walk(file);
      else if (item.isFile() && /\.[ch]$/i.test(item.name)) files.push(file);
    }
  }
  await walk(root);
  files.sort();
  const known = new Set(files);
  const defaultFiles = files.filter(
    (file) =>
      !/_bonus\.[ch]$/.test(file) ||
      !known.has(file.replace(/_bonus(?=\.[ch]$)/, '')),
  );
  const units = choices?.length
    ? choices.map((name) => path.resolve(root, name))
    : defaultFiles.filter((file) => file.endsWith('.c'));
  if (!units.length) throw Error('No C sources in ' + root);
  if (units.some((file) => !known.has(file) || !file.endsWith('.c')))
    throw Error('boobug.sources must name C files in the open folder.');
  // Include local headers and textually included .c files in the editable world.
  const inputs = new Set();
  async function include(file) {
    if (inputs.has(file)) return;
    inputs.add(file);
    const text = await fs.readFile(file, 'utf8');
    for (const m of text.matchAll(/^\s*#\s*include\s*"([^"\n]+)"/gm)) {
      const child = [
        path.resolve(path.dirname(file), m[1]),
        path.resolve(root, m[1]),
      ].find((f) => known.has(f));
      if (child) await include(child);
    }
  }
  for (const file of units) await include(file);
  return { root, units: [...new Set(units)], files: [...inputs] };
}
// A C function may have the same static name in two translation units.
const symbolKey = (file, fn) => file + '::' + fn;
module.exports = { discover, symbolKey };
