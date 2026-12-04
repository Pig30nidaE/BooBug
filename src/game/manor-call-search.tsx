import { useState } from 'react';
import { callSignature, searchCallTargets } from './call-search.ts';
import type { CallTarget } from './call-search.ts';

interface Props {
  targets: readonly CallTarget[];
  // The room the explorer stands in, marked in the list.
  room?: string;
  value: string;
  onChange: (text: string) => void;
  onPick: (target: CallTarget) => void;
}

// Function name field of the call composer: typing searches the project's functions; ↑/↓ and
// Enter or a click pick one. A name that matches nothing is still used as typed.
export function ManorCallSearch({ targets, room, value, onChange, onPick }: Props) {
  const [open, setOpen] = useState(true);
  const [highlight, setHighlight] = useState(0);
  const results = searchCallTargets(targets, value);
  const active = Math.min(highlight, Math.max(0, results.length - 1));
  const exact = results.some(target => target.fn === value.trim());
  const pick = (target: CallTarget) => {
    onPick(target);
    setOpen(false);
  };
  return (
    <span className="manor-call-search">
      <input
        autoFocus
        role="combobox"
        aria-label="Function name"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls="manor-call-results"
        aria-activedescendant={open && results.length > 0 ? `manor-call-result-${active}` : undefined}
        value={value}
        placeholder="search functions"
        spellCheck={false}
        onChange={event => {
          onChange(event.target.value);
          setHighlight(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={event => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            if (!open) {
              setOpen(true);
              return;
            }
            const step = event.key === 'ArrowDown' ? 1 : -1;
            setHighlight((active + step + results.length) % Math.max(1, results.length));
          } else if (event.key === 'Enter' && open && results.length > 0 && results[active].fn !== value.trim()) {
            // The first Enter picks the highlighted function; the next one places the call.
            event.preventDefault();
            pick(results[active]);
          } else if (event.key === 'Escape' && open) {
            event.preventDefault();
            event.stopPropagation();
            setOpen(false);
          }
        }}
      />
      {open && (
        <ul id="manor-call-results" className="manor-call-results" role="listbox" aria-label="Functions">
          {results.map((target, index) => (
            <li
              key={target.room}
              id={`manor-call-result-${index}`}
              role="option"
              aria-selected={index === active}
              data-active={index === active}
              // Pick before the input's blur closes the list.
              onMouseDown={event => {
                event.preventDefault();
                pick(target);
              }}
              onMouseEnter={() => setHighlight(index)}
            >
              <code>{callSignature(target)}</code>
              <small>{target.room === room ? 'this room' : target.file ?? ''}</small>
            </li>
          ))}
          {results.length === 0 && (
            <li className="manor-call-empty" role="presentation">
              No project function matches. The name is used as typed.
            </li>
          )}
          {results.length > 0 && !exact && value.trim() !== '' && (
            <li className="manor-call-empty" role="presentation">Enter picks the highlighted function.</li>
          )}
        </ul>
      )}
    </span>
  );
}
