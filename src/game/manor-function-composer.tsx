import { useState } from 'react';
import {
  FUNCTION_RETURN_TYPES, functionLines, functionSpecError, prototypeHelps,
} from '../state/function-create.ts';
import type { FunctionFile, FunctionPlacement, FunctionSpec } from '../state/function-create.ts';

interface Props {
  files: readonly FunctionFile[];
  // Every function name in the project; a new name must not repeat one.
  existing: readonly string[];
  // The room the explorer stands in; the window starts in its file, right after it.
  room?: string;
  // Writes the function. Returns why it could not, or null when it did.
  onCreate: (fileId: string, spec: FunctionSpec) => string | null;
  onCancel: () => void;
}

// `end`, `before:<fn>` or `after:<fn>` in the position select.
function placementOf(value: string): FunctionPlacement {
  if (value.startsWith('before:')) return { kind: 'before', fn: value.slice(7) };
  if (value.startsWith('after:')) return { kind: 'after', fn: value.slice(6) };
  return { kind: 'end' };
}

function freshName(existing: readonly string[]): string {
  if (!existing.includes('helper')) return 'helper';
  let n = 2;
  while (existing.includes(`helper${n}`)) n += 1;
  return `helper${n}`;
}

export function ManorFunctionComposer({ files, existing, room, onCreate, onCancel }: Props) {
  const home = files.find(item => item.functions.some(fn => fn.room === room)) ?? files[0];
  const homeFn = home?.functions.find(fn => fn.room === room)?.name;
  const [returnType, setReturnType] = useState('int');
  const [name, setName] = useState(() => freshName(existing));
  const [params, setParams] = useState('');
  const [fileId, setFileId] = useState(home?.id ?? '');
  const [position, setPosition] = useState(homeFn ? `after:${homeFn}` : 'end');
  const [prototype, setPrototype] = useState(() =>
    home !== undefined && prototypeHelps(home.text, placementOf(homeFn ? `after:${homeFn}` : 'end')));
  const [failure, setFailure] = useState<string | null>(null);
  const file = files.find(item => item.id === fileId) ?? home;
  const placement = placementOf(position);
  const spec: FunctionSpec = { returnType, name, params, placement, prototype };
  const problem = functionSpecError(spec, existing);
  const preview = functionLines(spec, file?.text ?? '');
  const choosePosition = (value: string, target = file) => {
    setPosition(value);
    if (target) setPrototype(prototypeHelps(target.text, placementOf(value)));
  };

  if (file === undefined) {
    return (
      <div className="manor-composer manor-function-composer" role="dialog" aria-label="New function">
        <p>Open a writable project folder to add a function.</p>
        <div className="manor-composer-btns"><button type="button" onClick={onCancel}>Close</button></div>
      </div>
    );
  }
  return (
    <form
      className="manor-composer manor-function-composer"
      role="dialog"
      aria-label="New function"
      onSubmit={event => {
        event.preventDefault();
        if (problem !== null) return;
        setFailure(onCreate(file.id, spec));
      }}
      onKeyDown={event => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        onCancel();
      }}
    >
      <strong className="manor-function-title">New function</strong>
      <div className="manor-composer-fields">
        <select value={returnType} onChange={e => setReturnType(e.target.value)} aria-label="Return type">
          {FUNCTION_RETURN_TYPES.map(type => <option key={type} value={type}>{type}</option>)}
        </select>
        <input autoFocus value={name} onChange={e => { setName(e.target.value); setFailure(null); }}
          placeholder="name" aria-label="Function name" spellCheck={false} />
        <span>(</span>
        <input className="manor-function-params" value={params}
          onChange={e => { setParams(e.target.value); setFailure(null); }}
          placeholder="int a, char *s" aria-label="Parameters" spellCheck={false} />
        <span>)</span>
      </div>
      <div className="manor-composer-fields">
        <label className="manor-function-field">File
          <select value={file.id} aria-label="File" onChange={e => {
            const next = files.find(item => item.id === e.target.value);
            setFileId(e.target.value);
            const last = next?.functions.at(-1)?.name;
            choosePosition(last ? `after:${last}` : 'end', next);
          }}>
            {files.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>
        <label className="manor-function-field">Position
          <select value={position} aria-label="Position" onChange={e => choosePosition(e.target.value)}>
            {file.functions.map(fn => <option key={`before:${fn.name}`} value={`before:${fn.name}`}>
              Before {fn.name}()</option>)}
            {file.functions.map(fn => <option key={`after:${fn.name}`} value={`after:${fn.name}`}>
              After {fn.name}()</option>)}
            <option value="end">End of file</option>
          </select>
        </label>
        <label className="manor-composer-check"
          title="Declare the function above the first function so code earlier in the file can call it">
          <input type="checkbox" checked={prototype} onChange={e => setPrototype(e.target.checked)} />
          Prototype
        </label>
      </div>
      <pre className="manor-function-preview" aria-label="Code to add">
        {prototype && prototypeHelps(file.text, placement) ? `${preview[0].slice(0, -2)};\n…\n` : ''}
        {preview.join('\n')}
      </pre>
      {(failure ?? problem) && <p className="manor-function-error" role="alert">{failure ?? problem}</p>}
      <div className="manor-composer-foot">
        <small>Creates the function and walks to its room.</small>
        <div className="manor-composer-btns">
          <button type="submit" className="manor-code-save" disabled={problem !== null}>Create</button>
          <button type="button" onClick={onCancel}>Cancel</button>
        </div>
      </div>
    </form>
  );
}
