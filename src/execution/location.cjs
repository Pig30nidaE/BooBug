// Location model (design 3): a place in the code that survives line shifts.
// A location names a function and, optionally, one statement by its token hash,
// its position path and its ordinal among statements with the same hash.

/** @typedef {import('../../contracts/execution-state').CodeLocation} CodeLocation */

/**
 * Location of a statement (or the whole function when stmt is missing).
 * @param {{ file: string, name: string }} unit function from room-state scan()
 * @param {{ hash: string, id: string, ordinal: number } | undefined} stmt
 * @param {(file: string) => string} [relative] maps the scan path to a project-relative path
 * @returns {CodeLocation}
 */
function locationOf(unit, stmt, relative = (f) => f) {
  const loc = { file: relative(unit.file), fn: unit.name };
  if (stmt) loc.stmt = { hash: stmt.hash, path: stmt.id, ordinal: stmt.ordinal };
  return loc;
}

const parts = (p) => p.split('.').map(Number);

/** Compare position paths in source (pre-order) order. */
function comparePaths(a, b) {
  const x = parts(a),
    y = parts(b);
  for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) return x[i] - y[i];
  return x.length - y.length;
}

/**
 * Find a location in freshly scanned code.
 * Order: same hash and ordinal → same hash, nearest path → same path → function start.
 * @param {{ fns: Map<string, any> }} units result of room-state scan()
 * @param {CodeLocation} loc
 * @param {(file: string) => string} [absolute] maps a project-relative path back to the scan path
 * @returns {null | { unit: any, stmt: any | null, match: 'exact' | 'hash' | 'path' | 'function', moved: boolean }}
 */
function resolveLocation(units, loc, absolute = (f) => f) {
  const unit = units.fns.get(absolute(loc.file) + '::' + loc.fn);
  if (!unit) return null;
  if (!loc.stmt) return { unit, stmt: null, match: 'function', moved: false };
  const { hash, path, ordinal } = loc.stmt;
  const same = unit.statements.filter((s) => s.hash === hash);
  const exact = same.find((s) => s.ordinal === ordinal);
  if (exact) return { unit, stmt: exact, match: 'exact', moved: false };
  if (same.length) {
    // Nearest by position: how many statements lie between the old path and the candidate.
    const order = unit.statements.map((s) => s.id);
    const target = order.findIndex((id) => comparePaths(id, path) >= 0);
    const at = target < 0 ? order.length : target;
    const near = same.reduce((best, s) =>
      Math.abs(order.indexOf(s.id) - at) < Math.abs(order.indexOf(best.id) - at) ? s : best,
    );
    return { unit, stmt: near, match: 'hash', moved: false };
  }
  const byPath = unit.statements.find((s) => s.id === path);
  if (byPath) return { unit, stmt: byPath, match: 'path', moved: true };
  return { unit, stmt: null, match: 'function', moved: true };
}

/**
 * Innermost statement that covers a 1-based line, for turning an editor cursor into a location.
 * @returns {any | null}
 */
function statementAtLine(unit, line) {
  let best = null;
  for (const s of unit.statements)
    if (s.line <= line && line <= s.endLine && (!best || s.id.length >= best.id.length)) best = s;
  return best;
}

module.exports = { locationOf, resolveLocation, statementAtLine, comparePaths };
