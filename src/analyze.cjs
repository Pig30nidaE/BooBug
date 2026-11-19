const path = require('node:path');
const { Parser, Language } = require('web-tree-sitter');
let parserPromise;
async function getParser() {
  if (!parserPromise)
    parserPromise = (async () => {
      await Parser.init();
      const parser = new Parser();
      const wasm = path.join(
        path.dirname(require.resolve('tree-sitter-c/package.json')),
        'tree-sitter-c.wasm',
      );
      parser.setLanguage(await Language.load(wasm));
      return parser;
    })().catch((error) => {
      parserPromise = undefined;
      throw error;
    });
  return parserPromise;
}

function identifier(declarator) {
  let node = declarator;
  while (node && node.type !== 'identifier') {
    node =
      node.childForFieldName('declarator') ||
      (node.type === 'parenthesized_declarator' ? node.firstNamedChild : null);
  }
  return node;
}
function variable(decl, part) {
  const id = identifier(part);
  if (!id) return;
  const d =
    part.type === 'init_declarator'
      ? part.childForFieldName('declarator')
      : part;
  if (d.type === 'function_declarator') return;
  const pointer = d.type === 'pointer_declarator';
  const init = part.childForFieldName('value');
  const type = decl.childForFieldName('type')?.text || '';
  const storage = decl.namedChildren.some(
    (n) => n.type === 'storage_class_specifier' && n.text === 'static',
  );
  const kind = storage
    ? 'static'
    : decl.type === 'parameter_declaration'
      ? 'parameter'
      : d.type === 'array_declarator' && type === 'char'
        ? 'buffer'
        : d.type === 'array_declarator'
          ? 'array'
          : pointer
            ? 'pointer'
            : /^(struct|union)\b/.test(type)
              ? 'record'
              : 'local';
  const sprites = {
    static: 'urn',
    parameter: 'keyScroll',
    buffer: 'inkwell',
    array: 'chest',
    pointer: 'crystal',
    record: 'cabinet',
    local: 'book',
  };
  return {
    name: id.text,
    line: id.startPosition.row + 1,
    pointer,
    kind,
    sprite: sprites[kind],
    allocationLine:
      pointer &&
      init?.type === 'call_expression' &&
      init.childForFieldName('function')?.text === 'malloc'
        ? init.startPosition.row + 1
        : null,
  };
}
async function analyze(source, file) {
  const parser = await getParser();
  const tree = parser.parse(source);
  try {
    const rooms = [],
      globals = [];
    for (const decl of tree.rootNode.namedChildren.filter(
      (n) => n.type === 'declaration',
    )) {
      for (const part of decl.childrenForFieldName('declarator')) {
        const v = variable(decl, part);
        if (v)
          globals.push({
            ...v,
            kind: v.kind === 'static' ? 'static' : 'global',
            sprite: v.kind === 'static' ? 'urn' : 'obelisk',
          });
      }
    }
    for (const def of tree.rootNode.descendantsOfType('function_definition')) {
      const name = identifier(def.childForFieldName('declarator'))?.text;
      const body = def.childForFieldName('body');
      if (!name || !body) continue;
      const variables = [];
      for (const decl of body.descendantsOfType('declaration')) {
        for (const part of decl.childrenForFieldName('declarator')) {
          const prop = variable(decl, part);
          if (prop) variables.push(prop);
        }
      }
      const declarator = def.childForFieldName('declarator');
      for (const param of declarator.descendantsOfType(
        'parameter_declaration',
      )) {
        const p = param.childForFieldName('declarator');
        if (p) {
          const v = variable(param, p);
          if (v) variables.push(v);
        }
      }
      const calls = [];
      for (const call of body.descendantsOfType('call_expression')) {
        const callee = call.childForFieldName('function')?.text;
        if (callee) calls.push(callee);
        if (callee === 'pthread_create') {
          const arg = call.childForFieldName('arguments')?.namedChildren[2];
          if (arg) calls.push(arg.text.replace(/^&\s*/, ''));
        }
      }
      const branches = body
        .descendantsOfType([
          'if_statement',
          'switch_statement',
          'for_statement',
          'while_statement',
          'do_statement',
        ])
        .map((node) => ({
          kind: node.type.split('_')[0],
          line: node.startPosition.row + 1,
          end: node.endPosition.row + 1,
          alternative:
            node.childForFieldName('alternative')?.startPosition.row + 1 ||
            null,
        }));
      rooms.push({
        name,
        start: def.startPosition.row + 1,
        entry:
          (body.namedChildren.find(
            (n) =>
              n.type !== 'comment' &&
              (n.type !== 'declaration' ||
                n
                  .childrenForFieldName('declarator')
                  .some((d) => d.type === 'init_declarator')),
          )?.startPosition.row ?? def.startPosition.row) + 1,
        end: def.endPosition.row + 1,
        endColumn: def.endPosition.column,
        startColumn: def.startPosition.column,
        file,
        variables,
        internal: def.namedChildren.some(
          (n) => n.type === 'storage_class_specifier' && n.text === 'static',
        ),
        fixture:
          name === 'main'
            ? 'altar'
            : calls.includes(name)
              ? 'ouroboros'
              : calls.some((x) =>
                    ['read', 'write', 'open', 'fopen', 'fread'].includes(x),
                  )
                ? 'sluice'
                : calls.some((x) =>
                      ['malloc', 'calloc', 'free', 'realloc'].includes(x),
                    )
                  ? 'cauldron'
                  : 'shelf',
        calls,
        branches,
      });
    }
    const names = new Set(rooms.map((room) => room.name));
    if (!file)
      for (const room of rooms)
        room.calls = [...new Set(room.calls.filter((name) => names.has(name)))];
    rooms.sort(
      (a, b) =>
        Number(b.name === 'main') - Number(a.name === 'main') ||
        a.start - b.start,
    );
    return { rooms, globals, incomplete: tree.rootNode.hasError };
  } finally {
    tree.delete();
  }
}
module.exports = { analyze };
