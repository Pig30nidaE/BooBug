// Turn a map edit into one text replacement. Pure: no vscode, no electron.
// Positions come from a fresh analysis of the given text, not from the map.
const { analyze } = require('./analyze.cjs');

/** @typedef {import('../contracts/map-edit').FileEdit} FileEdit */
/** @typedef {import('../contracts/map-edit').PlanResult} PlanResult */

const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;
const RESERVED = new Set(
  (
    'auto break case char const continue default do double else enum extern float for goto if ' +
    'inline int long register restrict return short signed sizeof static struct switch typedef ' +
    'union unsigned void volatile while _Bool _Complex _Imaginary main'
  ).split(' '),
);

/** UTF-16 offset of the start of every line. */
function lineStarts(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (text[i] === '\n') starts.push(i + 1);
  return starts;
}

/** Text of a 1-based line, without the line break. */
function lineText(text, starts, line) {
  const end = line < starts.length ? starts[line] - 1 : text.length;
  return text.slice(starts[line - 1], end).replace(/\r$/, '');
}

/** tree-sitter columns count UTF-8 bytes. */
const bytePrefix = (line, bytes) => Buffer.from(line, 'utf8').subarray(0, bytes).toString('utf8');
const byteSuffix = (line, bytes) => Buffer.from(line, 'utf8').subarray(bytes).toString('utf8');

function newline(text) {
  return text.includes('\r\n') ? '\r\n' : '\n';
}

/**
 * @param {string} text document text
 * @param {string} file absolute path, used for analysis only
 * @param {FileEdit} edit
 * @returns {Promise<PlanResult>}
 */
async function planMapEdit(text, file, edit) {
  if (typeof text !== 'string') return { ok: false, reason: 'No source text.' };
  const { rooms, incomplete } = await analyze(text, file);
  if (incomplete) return { ok: false, reason: 'Fix the syntax errors in this file first.' };
  const starts = lineStarts(text);
  const eol = newline(text);

  if (edit?.kind === 'addRoom') {
    const name = typeof edit.name === 'string' ? edit.name.trim() : '';
    if (!IDENTIFIER.test(name)) return { ok: false, reason: `"${name}" is not a C identifier.` };
    if (RESERVED.has(name)) return { ok: false, reason: `"${name}" is a reserved name.` };
    if (rooms.some((r) => r.name === name))
      return { ok: false, reason: `${name}() already exists in this file.` };
    const after = rooms.find((r) => r.name === edit.after);
    if (!after) return { ok: false, reason: `${edit.after}() is not in this file.` };
    const endLine = lineText(text, starts, after.end);
    const at = starts[after.end - 1] + bytePrefix(endLine, after.endColumn).length;
    const body = `${eol}${eol}void ${name}(void)${eol}{${eol}}`;
    return { ok: true, start: at, end: at, text: body, callers: [] };
  }

  if (edit?.kind === 'removeRoom') {
    const room = rooms.find((r) => r.name === edit.fn);
    if (!room) return { ok: false, reason: `${edit.fn}() is not in this file.` };
    const first = lineText(text, starts, room.start);
    const last = lineText(text, starts, room.end);
    if (bytePrefix(first, room.startColumn).trim() || byteSuffix(last, room.endColumn).trim())
      return {
        ok: false,
        reason: `${room.name}() shares a line with other code. Remove it in the editor.`,
      };
    const start = starts[room.start - 1];
    let next = room.end + 1;
    // Also drop one blank line after the function so the gap does not grow.
    if (next <= starts.length && !lineText(text, starts, next).trim()) next++;
    const end = next <= starts.length ? starts[next - 1] : text.length;
    const callers = rooms
      .filter((r) => r.name !== room.name && r.calls.includes(room.name))
      .map((r) => r.name);
    return { ok: true, start, end, text: '', callers };
  }

  if (edit?.kind === 'addStatement') {
    const stmt = typeof edit.text === 'string' ? edit.text.trim() : '';
    if (!stmt) return { ok: false, reason: 'Write a statement first.' };
    if (/[\r\n]/.test(stmt)) return { ok: false, reason: 'Use one line for the statement.' };
    if (!/[;}]$/.test(stmt)) return { ok: false, reason: 'A statement ends with ";".' };
    const room = rooms.find((r) => r.name === edit.fn);
    if (!room) return { ok: false, reason: `${edit.fn}() is not in this file.` };
    if (room.bodyStart === room.bodyEnd)
      return { ok: false, reason: `${room.name}() has a one-line body. Edit it in the editor.` };
    const open = lineText(text, starts, room.bodyStart);
    const close = lineText(text, starts, room.bodyEnd);
    const afterOpen = byteSuffix(open, room.bodyStartColumn + 1).replace(/\/\*.*?\*\/|\/\/.*$/g, '');
    if (afterOpen.trim() || bytePrefix(close, room.bodyEndColumn - 1).trim())
      return { ok: false, reason: `Braces of ${room.name}() share a line with code. Edit it in the editor.` };
    // Indent like the first statement of the body, else one level deeper than the braces.
    let indent = null;
    for (let n = room.bodyStart + 1; n < room.bodyEnd && indent === null; n++) {
      const l = lineText(text, starts, n);
      if (l.trim()) indent = l.match(/^[ \t]*/)[0];
    }
    if (indent === null) {
      const brace = open.match(/^[ \t]*/)[0];
      indent = brace + (text.includes('\n\t') ? '\t' : '    ');
    }
    const at = edit.at === 'start' ? starts[room.bodyStart] : starts[room.bodyEnd - 1];
    const plan = { ok: true, start: at, end: at, text: indent + stmt + eol, callers: [] };
    // Never hand back an edit that breaks the file.
    const check = await analyze(applyPlan(text, plan), file);
    if (check.incomplete) return { ok: false, reason: 'That statement does not parse here.' };
    return plan;
  }

  return { ok: false, reason: 'Unknown map edit.' };
}

/**
 * Name and starter text for a new source file.
 * @param {string} input file name typed by the player (".c" is added when missing)
 * @param {string[]} existing file names already in the folder
 * @param {Set<string>} takenFunctions function names already used in the project
 */
function planNewFile(input, existing, takenFunctions = new Set()) {
  let name = typeof input === 'string' ? input.trim() : '';
  if (name && !name.includes('.')) name += '.c';
  if (!/^[A-Za-z0-9_][A-Za-z0-9_.-]*\.[ch]$/i.test(name))
    return { ok: false, reason: 'Use letters, digits, "_", "-" and a .c or .h name.' };
  if (existing.some((f) => f.toLowerCase() === name.toLowerCase()))
    return { ok: false, reason: `${name} already exists.` };
  const base = name.replace(/\.[ch]$/i, '');
  // A .c file starts with one empty function named after it, so it shows up on the map.
  const room =
    /\.c$/i.test(name) && IDENTIFIER.test(base) && !RESERVED.has(base) && !takenFunctions.has(base)
      ? base
      : null;
  return { ok: true, name, text: room ? `void ${room}(void)\n{\n}\n` : '', room };
}

/** Apply a planned edit to a string (B host, tests). */
function applyPlan(text, plan) {
  return text.slice(0, plan.start) + plan.text + text.slice(plan.end);
}

module.exports = { planMapEdit, planNewFile, applyPlan };
