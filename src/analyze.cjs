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
function variable(decl, part, records, constants) {
  const id = identifier(part);
  if (!id) return;
  const d =
    part.type === 'init_declarator'
      ? part.childForFieldName('declarator')
      : part;
  if (d.type === 'function_declarator') return;
  const arrayParameter =
    d.type === 'array_declarator' && decl.type === 'parameter_declaration';
  const pointer = d.type === 'pointer_declarator' || arrayParameter;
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
            : records.has(type) || /^(struct|union)\b/.test(type)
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
  const array = d.type === 'array_declarator' && !arrayParameter;
  let dimension = d;
  while (dimension.childForFieldName('declarator')?.type === 'array_declarator')
    dimension = dimension.childForFieldName('declarator');
  const bound =
    array &&
    (dimension.childForFieldName('size')?.text ||
      (init?.type === 'initializer_list' &&
        !init.namedChildren.some((n) => n.type === 'initializer_pair') &&
        String(
          init.namedChildren.filter((n) => n.type !== 'comment').length,
        )) ||
      '?');
  const fields =
    !pointer &&
    (records.get(type.replace(/^(struct|union)\s+/, '')) ||
      decl
        .childForFieldName('type')
        ?.descendantsOfType('field_declaration')
        .flatMap((f) =>
          f.childrenForFieldName('declarator').map((p) => p.text),
        ));
  return {
    array: array
      ? {
          bound,
          count: /^\d+$/.test(bound) ? Number(bound) : constants.get(bound),
        }
      : undefined,
    fields: fields?.length ? fields : undefined,
    name: id.text,
    type,
    line: id.startPosition.row + 1,
    pointer,
    kind,
    sprite: sprites[kind],
    allocationLine:
      pointer &&
      init?.type === 'call_expression' &&
      ['malloc', 'calloc'].includes(init.childForFieldName('function')?.text)
        ? init.startPosition.row + 1
        : null,
  };
}
async function analyze(source, file) {
  const lines = source.split('\n');
  const parser = await getParser();
  const tree = parser.parse(source);
  try {
    const rooms = [],
      globals = [];
    const records = new Map(),
      constants = new Map();
    for (const def of tree.rootNode.namedChildren.filter(
      (n) => n.type === 'preproc_def',
    )) {
      const name = def.childForFieldName('name')?.text,
        value = def.childForFieldName('value')?.text.trim();
      if (name && /^\d+$/.test(value)) constants.set(name, Number(value));
    }
    for (const node of tree.rootNode.descendantsOfType([
      'struct_specifier',
      'union_specifier',
    ])) {
      const body = node.childForFieldName('body');
      if (!body) continue;
      const fields = body.namedChildren.flatMap((f) =>
        f.childrenForFieldName('declarator').map((p) => p.text),
      );
      const names = [node.childForFieldName('name')?.text];
      if (node.parent?.type === 'type_definition')
        names.push(node.parent.childForFieldName('declarator')?.text);
      for (const name of names.filter(Boolean)) records.set(name, fields);
    }
    for (const decl of tree.rootNode.namedChildren.filter(
      (n) => n.type === 'declaration',
    )) {
      for (const part of decl.childrenForFieldName('declarator')) {
        const v = variable(decl, part, records, constants);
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
      // The first declaration is reached on entry even if Clang emits no
      // coverage hook on its line. Later declarations need a source observation.
      const first = body.namedChildren.find(n => n.type !== 'comment');
      const entryDeclarator = first?.type === 'declaration' && first.childForFieldName('declarator');
      for (const decl of body.descendantsOfType('declaration')) {
        for (const part of decl.childrenForFieldName('declarator')) {
          const prop = variable(decl, part, records, constants);
          if (prop) {
            if (part.id === entryDeclarator?.id) prop.atEntry = true;
            if (
              prop.array?.count &&
              prop.kind !== 'static' &&
              decl.parent?.id === body.id
            )
              prop.array.onEntry = true;
            variables.push(prop);
          }
        }
      }
      const declarator = def.childForFieldName('declarator');
      for (const param of declarator.descendantsOfType(
        'parameter_declaration',
      )) {
        const p = param.childForFieldName('declarator');
        if (p) {
          const v = variable(param, p, records, constants);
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
          consequence:
            node.childForFieldName('consequence')?.startPosition.row + 1 ||
            null,
          alternative:
            node.childForFieldName('alternative')?.startPosition.row + 1 ||
            null,
        }));
      rooms.push({
        name,
        sourceLines: lines.slice(def.startPosition.row, def.endPosition.row + 1),
        copies: body.descendantsOfType('assignment_expression').flatMap(a => {
          const dst = a.childForFieldName('left'), src = a.childForFieldName('right');
          if (dst?.type !== 'subscript_expression' || src?.type !== 'subscript_expression' ||
              a.children[1]?.text !== '=') return [];
          const index = dst.childForFieldName('index')?.text;
          const offset = src.childForFieldName('index');
          let loop = a.parent;
          while (loop && !['while_statement', 'for_statement'].includes(loop.type)) loop = loop.parent;
          const bound = loop?.childForFieldName('condition')?.descendantsOfType('binary_expression')
            .find(b => b.children[1]?.text === '<' && b.childForFieldName('left')?.text === index);
          const parts = offset?.type === 'binary_expression' && offset.children[1]?.text === '+'
            ? [offset.childForFieldName('left')?.text, offset.childForFieldName('right')?.text] : [];
          return [{line: a.startPosition.row + 1, dst: dst.childForFieldName('argument')?.text,
            src: src.childForFieldName('argument')?.text, index,
            offset: parts.includes(index) ? parts.find(p => p !== index) : offset?.text === index ? '0' : null,
            bound: bound?.childForFieldName('right')?.text}];
        }),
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
        // Braces of the body: 1-based lines, byte columns (used by map edits).
        bodyStart: body.startPosition.row + 1,
        bodyStartColumn: body.startPosition.column,
        bodyEnd: body.endPosition.row + 1,
        bodyEndColumn: body.endPosition.column,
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
              : calls.some((x) => /^pthread_(?:mutex_|cond_|rwlock_|barrier_|create$|join$)/.test(x) || /^atomic_(?:load|store|fetch_|exchange|compare_exchange)/.test(x))
                ? 'interlock'
              : calls.some((x) =>
                    ['printf', 'fprintf', 'puts', 'scanf', 'fwrite', 'read', 'write', 'open', 'fopen', 'fread'].includes(x),
                  )
                ? 'sluice'
                : calls.some((x) => ['malloc', 'calloc', 'realloc'].includes(x))
                  ? calls.includes('free')
                    ? 'cauldron'
                    : 'crystal'
                  : calls.includes('free')
                    ? 'grave'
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
module.exports = { analyze, getParser };
