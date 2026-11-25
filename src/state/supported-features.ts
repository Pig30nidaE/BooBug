// C features the interpreter does not run yet. One list for the editor warnings and the help
// screen (requirement 9.5). `pattern` finds the feature in a line whose comments and string
// contents are blanked out; it must not match supported code.

export interface UnsupportedFeature {
  // What the user sees as the name ("for", "++", "#define").
  readonly keyword: string;
  // Why, shown at the underline.
  readonly label: string;
  readonly pattern: RegExp;
}

function word(keyword: string, label: string): UnsupportedFeature {
  return { keyword, label, pattern: new RegExp(`\\b${keyword}\\b`, 'g') };
}

export const UNSUPPORTED_FEATURES: readonly UnsupportedFeature[] = [
  word('for', '`for` is not supported yet. Use `while`.'),
  word('do', '`do … while` is not supported yet. Use `while`.'),
  word('switch', '`switch` is not supported yet. Use `if` / `else`.'),
  word('case', '`case` is not supported yet. Use `if` / `else`.'),
  word('break', '`break` is not supported yet.'),
  word('continue', '`continue` is not supported yet.'),
  word('goto', '`goto` is not supported.'),
  word('void', '`void` is not supported yet. Functions return `int`.'),
  word('char', '`char` is not supported yet. Only `int` values.'),
  word('long', '`long` is not supported. Only `int` values.'),
  word('short', '`short` is not supported. Only `int` values.'),
  word('unsigned', '`unsigned` is not supported. Only `int` values.'),
  word('float', '`float` is not supported. Only `int` values.'),
  word('double', '`double` is not supported. Only `int` values.'),
  word('struct', '`struct` is not supported.'),
  word('union', '`union` is not supported.'),
  word('enum', '`enum` is not supported.'),
  word('typedef', '`typedef` is not supported.'),
  word('static', '`static` is not supported.'),
  word('const', '`const` is not supported yet.'),
  word('sizeof', '`sizeof` is not supported yet. Pass a byte count to `malloc`.'),
  word('NULL', '`NULL` is not supported yet.'),
  word('printf', '`printf` is not supported yet.'),
  word('scanf', '`scanf` is not supported yet.'),
  { keyword: '#define', label: 'Preprocessor directives other than `#include` are not supported.', pattern: /^\s*#\s*(?!include\b|pragma\b)\w+/g },
  { keyword: '#include', label: '`#include` is skipped when running: `malloc` and `free` are built in.', pattern: /^\s*#\s*include\b/g },
  { keyword: 'int *', label: 'Pointers are not supported yet. `malloc` returns a block number.', pattern: /\bint\s*\*+(?=\s*[A-Za-z_(])/g },
  { keyword: '[ ]', label: 'Arrays are not supported yet.', pattern: /\[/g },
  { keyword: '++', label: '`++` is not supported yet. Write `i = i + 1;`.', pattern: /\+\+/g },
  { keyword: '--', label: '`--` is not supported yet. Write `i = i - 1;`.', pattern: /--/g },
  { keyword: '+=', label: 'Compound assignment is not supported yet. Write `x = x + y;`.', pattern: /[-+*/%]=/g },
  { keyword: '&&', label: '`&&` and `||` are not supported yet. Nest `if` statements.', pattern: /&&|\|\|/g },
  { keyword: '!', label: '`!` is not supported yet. Compare with `== 0`.', pattern: /!(?!=)/g },
  { keyword: '&', label: '`&` (address-of) is not supported yet.', pattern: /&/g },
  { keyword: '"…"', label: 'Strings are not supported yet.', pattern: /"[^"]*"?/g },
  { keyword: "'c'", label: 'Character literals are not supported yet.', pattern: /'[^']*'?/g },
];
