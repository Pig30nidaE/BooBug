import { useEffect, useState } from 'react';
import {
  hasInclude, includeError, includeLine, includesOf, rankHeaders, relativeInclude, STANDARD_HEADERS,
  suggestedHeaders,
} from '../state/include-add.ts';
import type { IncludeTarget } from '../state/include-add.ts';

interface Props {
  files: readonly IncludeTarget[];
  // Project-relative paths of every header in the project.
  headers: readonly string[];
  defaultFileId?: string;
  // Headers clang can find through `#include <…>` matching a query; null without the bridge.
  searchHeaders?: (query: string) => Promise<string[] | null>;
  // Write or remove an include. Each returns why it could not, or null when it did.
  onAdd: (fileId: string, header: string, system: boolean) => string | null;
  onRemove: (fileId: string, line: number) => string | null;
  onCancel: () => void;
}

interface Choice {
  readonly header: string;
  readonly system: boolean;
  readonly note: string;
  readonly suggested: boolean;
}

const MAX_CHOICES = 12;
const NOTES = new Map(STANDARD_HEADERS.map(item => [item.name, item.note]));
const STANDARD_NAMES = STANDARD_HEADERS.map(item => item.name);

function choicesFor(
  file: IncludeTarget, headers: readonly string[], query: string, system: readonly string[] | null,
): Choice[] {
  const suggested = new Set(suggestedHeaders(file.text));
  const project: Choice[] = headers
    .filter(path => path !== file.label)
    .map(path => ({ header: relativeInclude(file.label, path), system: false, note: 'project header', suggested: false }));
  const standard = (name: string): Choice => ({
    header: name, system: true, note: NOTES.get(name) ?? 'system header', suggested: suggested.has(name),
  });
  const q = query.trim();
  let found: Choice[];
  if (q === '') {
    const all = STANDARD_NAMES.map(standard);
    found = [...all.filter(item => item.suggested), ...project, ...all.filter(item => !item.suggested)];
  } else {
    const projectHits = new Set(rankHeaders(project.map(item => item.header), q, MAX_CHOICES));
    // Without the bridge, search the built-in list of standard headers instead.
    const systemHits = system ?? rankHeaders(STANDARD_NAMES, q, MAX_CHOICES);
    found = [...project.filter(item => projectHits.has(item.header)), ...systemHits.map(standard)];
  }
  // Any name ending in .h can be added as typed, also one that does not exist yet.
  const typed = q.replace(/^[<"]|[>"]$/g, '');
  if (/\.h$/.test(typed) && !found.some(item => item.header === typed)) {
    // Not found on the system, so a project header ("…") is the likely meaning unless `<` was typed.
    found.push({ header: typed, system: q.startsWith('<'), note: 'add as typed', suggested: false });
    found.push({ header: typed, system: !q.startsWith('<'), note: 'add as typed', suggested: false });
  }
  return found.slice(0, MAX_CHOICES);
}

// The "Include" form (hotbar 9): pick a file, remove its includes or search headers clang can
// find (and the project's own) to add one.
export function ManorIncludeComposer({
  files, headers, defaultFileId, searchHeaders, onAdd, onRemove, onCancel,
}: Props) {
  const [fileId, setFileId] = useState(defaultFileId ?? files[0]?.id ?? '');
  const [query, setQuery] = useState('');
  const [highlight, setHighlight] = useState(0);
  const [failure, setFailure] = useState<string | null>(null);
  // System headers for `query`, from the bridge.
  const [found, setFound] = useState<{ query: string; headers: string[] | null } | null>(null);
  useEffect(() => {
    const q = query.trim();
    if (q === '' || !searchHeaders) return;
    let current = true;
    const timer = setTimeout(() => {
      void searchHeaders(q).then(list => {
        if (current) setFound({ query: q, headers: list });
      });
    }, 120);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [query, searchHeaders]);
  const file = files.find(item => item.id === fileId) ?? files[0];
  if (file === undefined) {
    return (
      <div className="manor-composer manor-include-composer" role="dialog" aria-label="Includes">
        <p>Open a writable project folder to edit includes.</p>
        <div className="manor-composer-btns"><button type="button" onClick={onCancel}>Close</button></div>
      </div>
    );
  }
  const system = searchHeaders && found?.query === query.trim() ? found.headers : null;
  const choices = choicesFor(file, headers, query, system);
  const active = Math.min(highlight, Math.max(0, choices.length - 1));
  const chosen = choices[active];
  const problem = chosen === undefined ? includeError(file.text, query) : includeError(file.text, chosen.header);
  const current = includesOf(file.text);
  const add = (choice: Choice | undefined) => {
    if (choice === undefined || includeError(file.text, choice.header) !== null) return;
    setFailure(onAdd(file.id, choice.header, choice.system));
    setQuery('');
    setHighlight(0);
  };
  return (
    <form
      className="manor-composer manor-include-composer"
      role="dialog"
      aria-label="Includes"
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
      <strong className="manor-function-title">Includes</strong>
      <label className="manor-function-field">File
        <select value={file.id} aria-label="File" onChange={e => {
          setFileId(e.target.value); setHighlight(0); setFailure(null);
        }}>
          {files.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
      </label>
      <ul className="manor-include-current" aria-label={`Includes in ${file.label}`}>
        {current.length === 0 && <li className="manor-call-empty">No includes yet.</li>}
        {current.map(item => (
          <li key={item.line}>
            <code>{includeLine(item.header, item.system)}</code>
            <button type="button" aria-label={`Remove ${includeLine(item.header, item.system)}`}
              title={`Remove line ${item.line}`} onClick={() => setFailure(onRemove(file.id, item.line))}>×</button>
          </li>
        ))}
      </ul>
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
        placeholder={searchHeaders ? 'search headers (stdio, sys/socket, pthread…)' : 'search headers'}
        spellCheck={false}
        onChange={e => { setQuery(e.target.value); setHighlight(0); setFailure(null); }}
        onKeyDown={event => {
          if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
          event.preventDefault();
          const step = event.key === 'ArrowDown' ? 1 : -1;
          setHighlight((active + step + choices.length) % Math.max(1, choices.length));
        }}
      />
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
          No header matches. Type a name ending in .h to add it as typed.
        </li>}
      </ul>
      {(failure !== null || (problem !== null && query.trim() !== '')) &&
        <p className="manor-function-error" role="alert">{failure ?? problem}</p>}
      <div className="manor-composer-foot">
        <code>{chosen ? includeLine(chosen.header, chosen.system) : ''}</code>
        <div className="manor-composer-btns">
          <button type="submit" className="manor-code-save" disabled={problem !== null}>Add</button>
          <button type="button" onClick={onCancel}>Close</button>
        </div>
      </div>
    </form>
  );
}
