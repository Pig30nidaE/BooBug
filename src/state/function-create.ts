// Writes a new C function definition into a source file: the manor's "new function" form
// picks a return type, name, parameters, file and position, and this module makes the text.
// Pure string work, no DOM (A1).
import { functionsOf } from './native/to-session.ts';

export const FUNCTION_RETURN_TYPES: readonly string[] = [
  'void', 'int', 'char', 'long', 'float', 'double', 'int *', 'char *', 'void *',
];

// Where the definition goes in the file. `fn` is a function defined in that file.
export type FunctionPlacement =
  | { readonly kind: 'end' }
  | { readonly kind: 'before'; readonly fn: string }
  | { readonly kind: 'after'; readonly fn: string };

// A writable project C file the form can add a function to, with its functions in order.
export interface FunctionFile {
  readonly id: string;
  // Project-relative path shown in the form.
  readonly label: string;
  readonly text: string;
  readonly functions: readonly { readonly name: string; readonly room: string }[];
}

export interface FunctionSpec {
  readonly returnType: string;
  readonly name: string;
  // Comma-separated parameters as written in C, e.g. `int a, char *s`. Empty means `void`.
  readonly params: string;
  readonly placement: FunctionPlacement;
  // Also declare a prototype above the file's first function, so code earlier in the file
  // can call the new function.
  readonly prototype: boolean;
}

const C_KEYWORDS = new Set([
  'auto', 'break', 'case', 'char', 'const', 'continue', 'default', 'do', 'double', 'else',
  'enum', 'extern', 'float', 'for', 'goto', 'if', 'inline', 'int', 'long', 'register',
  'restrict', 'return', 'short', 'signed', 'sizeof', 'static', 'struct', 'switch', 'typedef',
  'union', 'unsigned', 'void', 'volatile', 'while', '_Bool', '_Complex', '_Imaginary', 'bool',
  'true', 'false', 'NULL',
]);
const IDENTIFIER = /^[A-Za-z_]\w*$/;
// `int a`, `char *s`, `const char *name`, `int values[]`, `int grid[3]`.
const PARAMETER = /^[A-Za-z_][\w\s*]*?[\s*]([A-Za-z_]\w*)\s*(?:\[\s*\d*\s*\])?$/;

// `int`, `unsigned long`, `char *`, `struct node *`.
function validType(type: string): boolean {
  return /^[A-Za-z_][\w\s]*\**$/.test(type.replace(/\s*\*/g, '*').trim());
}

// The parameter list as written in the definition; `void` when there are none.
export function normalizeParams(params: string): string {
  const parts = params.split(',').map((part) => part.trim().replace(/\s+/g, ' '));
  if (parts.length === 1 && (parts[0] === '' || parts[0] === 'void')) return 'void';
  return parts.join(', ');
}

// The first problem with the spec, or null. `existing` holds every function name in the
// project, since two definitions with one name do not link.
export function functionSpecError(spec: FunctionSpec, existing: readonly string[]): string | null {
  const name = spec.name.trim();
  if (!validType(spec.returnType)) return `"${spec.returnType}" is not a C type.`;
  if (name === '') return 'Name the function.';
  if (!IDENTIFIER.test(name)) return 'Names use letters, digits and _, and do not start with a digit.';
  if (C_KEYWORDS.has(name)) return `"${name}" is a C keyword.`;
  if (existing.includes(name)) return `${name}() already exists in this project.`;
  const params = normalizeParams(spec.params);
  if (params === 'void') return null;
  const seen = new Set<string>();
  for (const part of params.split(', ')) {
    const match = PARAMETER.exec(part);
    if (match === null) return `"${part}" needs a type and a name, like "int count".`;
    const param = match[1];
    if (C_KEYWORDS.has(param)) return `"${param}" is a C keyword.`;
    if (!validType(part.slice(0, part.lastIndexOf(param)))) return `"${part}" has no valid type.`;
    if (seen.has(param)) return `Parameter "${param}" appears twice.`;
    seen.add(param);
  }
  return null;
}

function returnStatement(returnType: string, source: string): string | null {
  const type = returnType.trim();
  if (type === 'void') return null;
  if (type.endsWith('*')) {
    return /#\s*include\s*<(?:stdio|stdlib|stddef|string)\.h>/.test(source)
      ? 'return NULL;' : 'return 0;';
  }
  return type === 'float' || type === 'double' ? 'return 0.0;' : 'return 0;';
}

// `int *` → `int *name`; `int` → `int name`.
function declarator(returnType: string, name: string): string {
  const type = returnType.trim().replace(/\s*\*/g, ' *').replace(/\s+/g, ' ');
  return type.endsWith('*') ? `${type}${name}` : `${type} ${name}`;
}

export function functionHeader(spec: FunctionSpec): string {
  return `${declarator(spec.returnType, spec.name.trim())}(${normalizeParams(spec.params)})`;
}

// The definition lines, with a body that compiles (`return 0;` unless it returns void).
export function functionLines(spec: FunctionSpec, source = ''): string[] {
  const ret = returnStatement(spec.returnType, source);
  return [`${functionHeader(spec)} {`, ...(ret === null ? [] : [`  ${ret}`]), '}'];
}

// 0-based index of the first line of the comment block right above `index`.
function aboveComments(lines: readonly string[], index: number): number {
  let at = index;
  while (at > 0) {
    const text = lines[at - 1].trim();
    if (!/^(?:\/\/|\/\*|\*)/.test(text)) break;
    at -= 1;
  }
  return at;
}

export interface CreatedFunction {
  readonly text: string;
  // 1-based line of the new definition's header.
  readonly line: number;
}

// Writes the function into `source`. Null when the placement names a function the file does
// not define.
export function insertFunction(source: string, spec: FunctionSpec): CreatedFunction | null {
  const lines = source.split('\n');
  const defs = functionsOf(source);
  const body = functionLines(spec, source);
  const placement = spec.placement;
  let index: number;
  let block: string[];
  if (placement.kind === 'end') {
    let last = lines.length;
    while (last > 0 && lines[last - 1].trim() === '') last -= 1;
    index = last;
    block = last === 0 ? body : ['', ...body];
  } else {
    const def = defs.find((item) => item.name === placement.fn);
    if (def === undefined) return null;
    if (placement.kind === 'before') {
      index = aboveComments(lines, def.line - 1);
      block = [...body, ''];
    } else {
      index = closingLine(lines, def.line);
      block = ['', ...body];
    }
  }
  let headerIndex = index + block.indexOf(body[0]);
  let next = [...lines.slice(0, index), ...block, ...lines.slice(index)];
  // A prototype ahead of every definition lets any function in the file call this one.
  const first = defs[0];
  if (spec.prototype && first !== undefined && headerIndex > first.line - 1) {
    const at = aboveComments(lines, first.line - 1);
    next = [...next.slice(0, at), `${functionHeader(spec)};`, '', ...next.slice(at)];
    headerIndex += 2;
  }
  return { text: next.join('\n'), line: headerIndex + 1 };
}

// 0-based index just after the closing brace of the function whose header is on `line`.
function closingLine(lines: readonly string[], line: number): number {
  let depth = 0;
  let opened = false;
  for (let i = line - 1; i < lines.length; i += 1) {
    const clean = lines[i].replace(/\/\/.*$/, '').replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, '');
    for (const ch of clean) {
      if (ch === '{') {
        depth += 1;
        opened = true;
      } else if (ch === '}') {
        depth -= 1;
        if (opened && depth === 0) return i + 1;
      }
    }
  }
  return lines.length;
}

// Whether a prototype is needed so earlier code can call a function at this placement:
// it is when another definition comes before it.
export function prototypeHelps(source: string, placement: FunctionPlacement): boolean {
  const defs = functionsOf(source);
  if (defs.length === 0) return false;
  if (placement.kind === 'end' || placement.kind === 'after') return true;
  return defs[0].name !== placement.fn;
}
