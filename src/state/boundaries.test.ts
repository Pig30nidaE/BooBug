// Static checks for the folder boundary rules A1-A3 (README.ko.md 경계 규칙).
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const SRC = new URL('../', import.meta.url);

function sourceFiles(dir: string): string[] {
  const root = new URL(`${dir}/`, SRC);
  return readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && /\.tsx?$/.test(e.name))
    .map((e) => `${e.parentPath}/${e.name}`.replace(new URL('.', SRC).pathname, ''));
}

function importsOf(path: string): string[] {
  const text = readFileSync(new URL(path, SRC), 'utf8');
  return [...text.matchAll(/(?:from|import)\s*\(?\s*'([^']+)'/g)].map((m) => m[1]);
}

const UI_PACKAGE = /^(react|react-dom|three|codemirror|@codemirror\/)/;

test('A1: interp/ and state/ import no UI packages or DOM', () => {
  for (const file of [...sourceFiles('interp'), ...sourceFiles('state')]) {
    for (const spec of importsOf(file)) {
      assert.doesNotMatch(spec, UI_PACKAGE, `${file} imports ${spec}`);
      assert.doesNotMatch(spec, /\/(panels|game)\//, `${file} imports ${spec}`);
    }
    if (file.endsWith('.test.ts')) continue;
    const text = readFileSync(new URL(file, SRC), 'utf8');
    assert.doesNotMatch(text, /\b(document|window)\./, `${file} uses the DOM`);
  }
});

test('A2: game/ and panels/ do not import each other', () => {
  for (const file of sourceFiles('game')) {
    for (const spec of importsOf(file)) assert.doesNotMatch(spec, /panels\//, `${file} -> ${spec}`);
  }
  for (const file of sourceFiles('panels')) {
    for (const spec of importsOf(file)) assert.doesNotMatch(spec, /game\//, `${file} -> ${spec}`);
  }
});

test('A3: three only in game/, @codemirror and codemirror only in panels/editor/', () => {
  const all = ['interp', 'state', 'panels', 'game'].flatMap(sourceFiles);
  assert.ok(all.length > 10);
  for (const file of all) {
    for (const spec of importsOf(file)) {
      if (spec === 'three' || spec.startsWith('three/')) {
        assert.ok(file.startsWith('game/'), `${file} imports ${spec}`);
      }
      if (/^(codemirror|@codemirror\/)/.test(spec)) {
        assert.ok(file.startsWith('panels/editor/'), `${file} imports ${spec}`);
      }
    }
  }
});
