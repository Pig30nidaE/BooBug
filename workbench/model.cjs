const path = require('node:path');
const { analyze } = require('../src/analyze.cjs');
const { symbolKey } = require('../src/project.cjs');

async function world(project, read) {
  const rooms = [],
    symbols = new Map();
  for (const file of project.files) {
    const result = await analyze(await read(file), file);
    for (const room of result.rooms) {
      const found = symbols.get(room.name) || [];
      found.push(room);
      symbols.set(room.name, found);
      rooms.push(room);
    }
    if (result.globals.length) {
      const vars = result.globals;
      rooms.push({
        file,
        name: '<file scope>',
        scope: true,
        label: path.basename(file) + ' · globals',
        fixture: 'obelisk',
        start: vars[0].line,
        entry: vars[0].line,
        end: vars.at(-1).line,
        startColumn: 0,
        endColumn: 0,
        calls: [],
        branches: [],
        variables: vars,
      });
    }
  }
  return rooms
    .map((r) => ({
      ...r,
      label: r.label || r.name,
      name: symbolKey(r.file, r.name),
      calls: r.calls.flatMap((name) => {
        const options = symbols.get(name) || [];
        const found =
          options.find((f) => f.file === r.file) ||
          options.find((f) => !f.internal);
        return found ? [symbolKey(found.file, found.name)] : [];
      }),
    }))
    .sort(
      (a, b) =>
        Number(b.label === 'main') - Number(a.label === 'main') ||
        a.file.localeCompare(b.file) ||
        a.start - b.start,
    );
}
module.exports = { world };
