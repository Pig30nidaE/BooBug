const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { execFile } = require('node:child_process');
const exec = require('node:util').promisify(execFile);
const native = path.resolve(__dirname, '../native');
const {instrumentStores} = require('./store-observations.cjs');
async function compile(source, filename, { sanitize = true, project } = {}) {
  const work = await fs.mkdtemp(
    path.join(process.env.KIROCREW_SCRATCH || os.tmpdir(), 'boobug-ide-'),
  );
  const clean = () => fs.rm(work, { recursive: true, force: true });
  try {
    const src = project ? filename : path.join(work, path.basename(filename)),
      binary = path.join(work, 'dungeon-bin');
    const log = path.join(work, 'trace.tsv'),
      lines = path.join(work, 'lines.json');
    if (!project) await fs.writeFile(src, source);
    await fs.writeFile(log, '');
    const asan = sanitize ? ['-fsanitize=address'] : [];
    const opts = { cwd: work, timeout: 30000, maxBuffer: 2 ** 20 };
    const sources = new Set(project?.files || [src]);
    let units = project?.units || [src];
    const root = project?.root || path.dirname(filename);
    if (project) {
      // Ask the preprocessor which .c files are included by another unit.
      const included = new Set();
      for (const unit of units) {
        const { stdout } = await exec(
          'clang',
          ['-MM', '-MT', 'deps', '-iquote', root, unit],
          opts,
        );
        const body = stdout.replace(/\\\r?\n/g, ' ').replace(/^deps:\s*/, '');
        for (const word of body.match(/(?:\\.|[^\s\\])+/g) || []) {
          const dep = path.resolve(
            work,
            word.replace(/\\(.)/g, '$1').replace(/\$\$/g, '$'),
          );
          if (dep === unit) continue;
          if (dep.endsWith('.c')) included.add(dep);
          if (dep.startsWith(root + path.sep)) sources.add(dep);
        }
      }
      units = units.filter((file) => !included.has(file));
    }
    const objects = [], sites = [];
    for (const [index, unit] of units.entries()) {
      const object = 'document-' + index + '.o';
      objects.push(object);
      await exec(
        'clang',
        [
          '-g',
          '-O0',
          '-pthread',
          ...asan,
          '-finstrument-functions',
          '-fno-omit-frame-pointer',
          '-fsanitize-coverage=trace-pc-guard',
          '-iquote',
          root,
          '-include',
          path.join(native, 'hooks.h'),
          '-S', '-emit-llvm', '-Xclang', '-disable-llvm-passes',
          unit,
          '-o',
          object + '.ll',
        ],
        opts,
      );
      const ir = path.join(work, object + '.ll');
      await fs.writeFile(ir, instrumentStores(await fs.readFile(ir, 'utf8'), sites));
      await exec('clang', ['-O0', '-g', ...asan, '-fsanitize-coverage=trace-pc-guard',
        '-finstrument-functions', '-c', ir, '-o', object], opts);
    }
    await exec(
      'clang',
      [
        '-O0',
        '-pthread',
        ...(sanitize ? [] : ['-DBB_NO_ASAN']),
        '-c',
        path.join(native, 'trace.c'),
        '-o',
        'hooks.o',
      ],
      opts,
    );
    await exec(
      'clang',
      ['-g', '-pthread', ...asan, ...objects, 'hooks.o', '-o', binary],
      opts,
    );
    const adapter = (
      await exec('xcrun', ['-f', 'lldb-dap'], opts)
    ).stdout.trim();
    await exec(
      'lldb',
      [
        '--no-lldbinit',
        '--batch',
        binary,
        '-o',
        'script import runpy,os; runpy.run_path(os.environ["BOOBUG_SYMBOLS"])["export"](lldb.debugger.GetSelectedTarget())',
      ],
      {
        ...opts,
        env: {
          ...process.env,
          BOOBUG_SYMBOLS: path.join(native, 'line_table.py'),
          BOOBUG_LINES: lines,
          BOOBUG_SOURCES: JSON.stringify([...sources]),
        },
      },
    );
    const ranges = JSON.parse(await fs.readFile(lines, 'utf8'));
    if (!ranges.length) throw Error('LLDB found no source line information.');
    function location(offset) {
      let lo = 0,
        hi = ranges.length;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (ranges[mid][0] <= offset) lo = mid + 1;
        else hi = mid;
      }
      const row = ranges[lo - 1];
      return row && offset < row[1]
        ? { fn: row[2], line: row[3], file: row[4] }
        : {};
    }
    return {
      work,
      src,
      binary,
      log,
      adapter,
      location,
      sites,
      clean,
      units,
      sources: [...sources],
    };
  } catch (error) {
    await clean();
    throw Error(error.stderr?.trim() || error.message);
  }
}
module.exports = { compile };
