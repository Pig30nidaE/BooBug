import { useState } from 'react';
import {
  hasInclude, includeError, includeLine, includesOf, relativeInclude, STANDARD_HEADERS,
  suggestedHeaders,
} from '../state/include-add.ts';
import type { IncludeTarget } from '../state/include-add.ts';

interface Props {
  files: readonly IncludeTarget[];
  // Project-relative paths of every header in the project.
  headers: readonly string[];
  defaultFileId?: string;
  // Writes the include. Returns why it could not, or null when it did.
  onAdd: (fileId: string, header: string, system: boolean) => string | null;
  onCancel: () => void;
}

interface Choice {
  readonly header: string;
  readonly system: boolean;
  readonly note: string;
  readonly suggested: boolean;
}

const MAX_CHOICES = 9;

function choicesFor(file: IncludeTarget, headers: readonly string[], query: string): Choice[] {
  const suggested = new Set(suggestedHeaders(file.text));
  const project: Choice[] = headers
    .filter(path => path !== file.label)
    .map(path => ({ header: relativeInclude(file.label, path), system: false, note: 'project header', suggested: false }));
  const standard: Choice[] = STANDARD_HEADERS.map(item => ({
    header: item.name, system: true, note: item.note, suggested: suggested.has(item.name),
  }));
  const all = [...standard.filter(item => item.suggested), ...project, ...standard.filter(item => !item.suggested)];
  const q = query.trim().toLowerCase();
  const found = q === '' ? all : all.filter(item =>
    item.header.toLowerCase().includes(q) || item.note.toLowerCase().includes(q));
  // A typed name that is not in the list can still be added, as a system or a project header.
  const typed = query.trim();
  if (/\.h$/.test(typed) && !found.some(item => item.header === typed)) {
    found.push({ header: typed, system: true, note: 'typed', suggested: false });
    found.push({ header: typed, system: false, note: 'typed', suggested: false });
  }
  return found.slice(0, MAX_CHOICES);
}

// The "Include" form (hotbar 9): pick a file, search standard and project headers, add one.
export function ManorIncludeComposer({ files, headers, defaultFileId, onAdd, onCancel }: Props) {
  const [fileId, setFileId] = useState(defaultFileId ?? files[0]?.id ?? '');
  const [query, setQuery] = useState('');
  const [highlight, setHighlight] = useState(0);
  const [failure, setFailure] = useState<string | null>(null);
  const file = files.find(item => item.id === fileId) ?? files[0];
  if (file === undefined) {
    return (
      <div className="manor-composer manor-include-composer" role="dialog" aria-label="Add include">
        <p>Open a writable project folder to add an include.</p>
        <div className="manor-composer-btns"><button type="button" onClick={onCancel}>Close</button></div>
      </div>
    );
  }
  const choices = choicesFor(file, headers, query);
  const active = Math.min(highlight, Math.max(0, choices.length - 1));
  const chosen = choices[active];
  const problem = chosen === undefined ? includeError(file.text, query) : includeError(file.text, chosen.header);
  const current = includesOf(file.text);
  const add = (choice: Choice | undefined) => {
    if (choice === undefined || includeError(file.text, choice.header) !== null) return;
    setFailure(onAdd(file.id, choice.header, choice.system));
  };
  return (
    <form
      className="manor-composer manor-include-composer"
      role="dialog"
      aria-label="Add include"
      onSubmit={event => {
        event.preventDefault();
        add(chosen);
      }}
      onKeyDown={event => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        onCancel();
      }}
    >
      <strong className="manor-function-title">Add include</strong>
      <div className="manor-composer-fields">
        <label className="manor-function-field">File
          <select value={file.id} aria-label="File" onChange={e => {
            setFileId(e.target.value); setHighlight(0); setFailure(null);
          }}>
            {files.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>
        <input
          autoFocus
          role="combobox"
          aria-label="Header"
          aria-autocomplete="list"
          aria-expanded="true"
          aria-controls="manor-include-results"
          aria-activedescendant={chosen ? `manor-include-${active}` : undefined}
          className="manor-include-search"
          value={query}
          placeholder="search headers"
          spellCheck={false}
          onChange={e => { setQuery(e.target.value); setHighlight(0); setFailure(null); }}
          onKeyDown={event => {
            if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
            event.preventDefault();
            const step = event.key === 'ArrowDown' ? 1 : -1;
            setHighlight((active + step + choices.length) % Math.max(1, choices.length));
          }}
        />
      </div>
      <small className="manor-include-current">
        {current.length === 0 ? 'No includes yet.' : `Has ${current.map(item => item.header).join(', ')}`}
      </small>
      <ul id="manor-include-results" className="manor-call-results" role="listbox" aria-label="Headers">
        {choices.map((choice, index) => {
          const included = hasInclude(file.text, choice.header);
          return (
            <li
              key={`${choice.system ? '<' : '"'}${choice.header}`}
              id={`manor-include-${index}`}
              role="option"
              aria-selected={index === active}
              aria-disabled={included}
              data-active={index === active}
              data-included={included}
              onMouseDown={event => {
                event.preventDefault();
                setHighlight(index);
                add(choice);
              }}
              onMouseEnter={() => setHighlight(index)}
            >
              <code>{includeLine(choice.header, choice.system)}</code>
              <small>{included ? 'included' : choice.suggested ? `suggested · ${choice.note}` : choice.note}</small>
            </li>
          );
        })}
        {choices.length === 0 && <li className="manor-call-empty" role="presentation">
          No header matches. Type a name ending in .h to add it.
        </li>}
      </ul>
      {(failure !== null || (problem !== null && query.trim() !== '')) &&
        <p className="manor-function-error" role="alert">{failure ?? problem}</p>}
      <div className="manor-composer-foot">
        <code>{chosen ? includeLine(chosen.header, chosen.system) : ''}</code>
        <div className="manor-composer-btns">
          <button type="submit" className="manor-code-save" disabled={problem !== null}>Add</button>
          <button type="button" onClick={onCancel}>Cancel</button>
        </div>
      </div>
    </form>
  );
}
