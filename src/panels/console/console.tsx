// Program console + interactive LLDB/debugger command bar (boobug-game-concept.md §6-1, §6-2).
// Supports: c/n/s/finish, jump <line>, until <line>, return [val], expr <expr>, help.
import { useEffect, useRef, useState } from 'react';
import type { Snapshot } from '../../interp/types.ts';
import { KEY } from '../../state/keys.ts';
import { formatError, formatExit, formatLeakWarning } from './format.ts';


const DEMO = import.meta.env.MODE === 'demo';
export interface ConsoleProps {
  snapshot: Snapshot;
  output: readonly string[];
  cursorLine: number;
  isDebug: boolean;
  liveActive: boolean;
  nativeAvailable: boolean;
  runArgs?: string;
  runStdin?: string;
  onChangeRunConfig?: (config: { args?: string; stdin?: string }) => void;
  busy?: boolean;
  onCommand?: (raw: string) => void;
  onJumpToLine(line: number): void;
  onClear?: () => void;
  onClose(): void;
}

export function ConsolePanel({
  snapshot,
  output,
  cursorLine,
  isDebug,
  liveActive,
  nativeAvailable,
  runArgs = '',
  runStdin = '',
  onChangeRunConfig,
  busy = false,
  onCommand,
  onJumpToLine,
  onClear,
  onClose,
}: ConsoleProps) {
  const [input, setInput] = useState('');
  const [showConfig, setShowConfig] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  const stdout = snapshot.stdout ?? '';
  const exitText = isDebug ? formatExit(snapshot) : null;
  const errorInfo =
    isDebug && snapshot.status === 'error' && snapshot.error !== null ? formatError(snapshot.error) : null;
  const leakText = isDebug && snapshot.status === 'terminated' ? formatLeakWarning(snapshot.heap) : null;
  const empty =
    stdout.length === 0 &&
    output.length === 0 &&
    exitText === null &&
    errorInfo === null &&
    leakText === null;

  useEffect(() => {
    const el = bodyRef.current;
    if (el !== null) el.scrollTop = el.scrollHeight;
  }, [stdout, output.length, exitText, errorInfo]);

  function submit(cmd: string): void {
    const trimmed = cmd.trim();
    if (trimmed.length === 0 || onCommand === undefined) return;
    onCommand(trimmed);
    setInput('');
  }

  return (
    <section className="console-panel" aria-label="Console" data-testid="console">
      <div className="console-head">
        <div className="group">
          <span className="pixel">Console</span>
          {liveActive && <span className="badge green">{DEMO ? 'DEMO TRACE' : 'LLDB LIVE'}</span>}
          {!liveActive && nativeAvailable && <span className="badge cyan">{DEMO ? 'Demo ready' : 'LLDB ready'}</span>}
        </div>
        <div className="group">
          {onCommand !== undefined && nativeAvailable && (
            <>
              {!DEMO && (
                <button
                  type="button"
                  className="btn-chip"
                  disabled={busy}
                  title={`thread jump --line ${cursorLine} (jump to editor cursor without running lines in between)`}
                  onClick={() => onCommand(`jump ${cursorLine}`)}
                >
                  Jump → L{cursorLine}
                </button>
              )}
              <button
                type="button"
                className="btn-chip"
                disabled={busy}
                title={DEMO ? 'Play the trace until the editor cursor line' : `thread until ${cursorLine} (run until editor cursor line)`}
                onClick={() => onCommand(`until ${cursorLine}`)}
              >
                Until L{cursorLine}
              </button>
              {!DEMO && (
                <button
                  type="button"
                  className="btn-chip"
                  disabled={busy}
                  title="thread return (exit current function immediately)"
                  onClick={() => onCommand('return')}
                >
                  Return
                </button>
              )}
              {onChangeRunConfig !== undefined && (
                <button
                  type="button"
                  className={`btn-chip ${showConfig || runArgs.length > 0 || runStdin.length > 0 ? 'green' : ''}`}
                  title="Configure CLI arguments (argv) and stdin for native C runs"
                  onClick={() => setShowConfig((v) => !v)}
                >
                  Args / Stdin
                </button>
              )}
            </>
          )}
          {onClear !== undefined && output.length > 0 && (
            <button type="button" className="btn-icon" title="Clear console" onClick={onClear}>
              ⌫
            </button>
          )}
          <button type="button" className="btn-icon" title="Close console" onClick={onClose}>
            ×
          </button>
        </div>
      </div>
      {showConfig && onChangeRunConfig !== undefined && (
        <div className="console-config-row">
          <label className="console-cfg-field">
            <span>argv</span>
            <input
              type="text"
              className="console-input"
              value={runArgs}
              placeholder='e.g. status --verbose "arg 2"'
              onChange={(e) => onChangeRunConfig({ args: e.target.value })}
            />
          </label>
          <label className="console-cfg-field">
            <span>stdin</span>
            <input
              type="text"
              className="console-input"
              value={runStdin}
              placeholder="standard input passed on launch"
              onChange={(e) => onChangeRunConfig({ stdin: e.target.value })}
            />
          </label>
        </div>
      )}
      <div className="console-body" ref={bodyRef}>
        {stdout.length > 0 && <pre className="console-stdout">{stdout}</pre>}
        {output.map((line, i) => (
          <div key={`${i}-${line.slice(0, 16)}`} className="console-cmd-line">
            {line}
          </div>
        ))}
        {exitText !== null && <div className="console-exit">{exitText}</div>}
        {errorInfo !== null && (
          <div className="console-error" role="alert">
            <strong>{errorInfo.kind}</strong> on{' '}
            <button
              type="button"
              className="console-line-link"
              onClick={() => onJumpToLine(errorInfo.line)}
            >
              line {errorInfo.line}
            </button>
            : {errorInfo.detail}
          </div>
        )}
        {leakText !== null && <div className="console-warn">{leakText}</div>}
        {empty && (
          <div className="console-empty">
            {DEMO ? <>Try <code>c / n / s / finish</code>, <code>until &lt;line&gt;</code> or <code>help</code>.</>
              : <>Type <code>help</code>, <code>jump &lt;line&gt;</code>, <code>until &lt;line&gt;</code>,{' '}
                <code>return</code>, <code>expr n = 5</code>, or <code>c / n / s / finish</code>.</>}
          </div>
        )}
      </div>
      {onCommand !== undefined && (
        <div className="console-input-row">
          <span className="console-prompt">{DEMO ? 'demo>' : liveActive ? 'lldb>' : 'dbg>'}</span>
          <input
            type="text"
            className="console-input"
            value={input}
            disabled={busy}
            placeholder={
              busy
                ? DEMO ? 'Advancing demo trace…' : 'Running LLDB command…'
                : DEMO ? 'c | n | s | finish | until 10 | help' : 'jump 24 | until 30 | return 0 | expr x = 5 | c | n | s | finish | help'
            }
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === KEY.Enter) {
                e.preventDefault();
                submit(input);
              }
            }}
          />
          <button
            type="button"
            className="btn-chip green"
            disabled={busy || input.trim().length === 0}
            onClick={() => submit(input)}
          >
            Run
          </button>
        </div>
      )}
    </section>
  );
}
