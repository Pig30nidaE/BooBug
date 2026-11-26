// Program console: stdout (from native bridge or future printf), exit value, runtime error
// with clickable line jump, and unfreed-block leak warnings (requirements 6.3, 6.4, 6.7-6.9).
import type { Snapshot } from '../../interp/types.ts';
import { formatError, formatExit, formatLeakWarning } from './format.ts';

export interface ConsoleProps {
  snapshot: Snapshot;
  output: readonly string[];
  onJumpToLine(line: number): void;
  onClose(): void;
}

export function ConsolePanel({ snapshot, output, onJumpToLine, onClose }: ConsoleProps) {
  const stdout = snapshot.stdout ?? output.join('');
  const exitText = formatExit(snapshot);
  const errorInfo = snapshot.status === 'error' && snapshot.error !== null ? formatError(snapshot.error) : null;
  const leakText = snapshot.status === 'terminated' ? formatLeakWarning(snapshot.heap) : null;
  const empty = stdout.length === 0 && exitText === null && errorInfo === null && leakText === null;

  return (
    <section className="console-panel" aria-label="Console" data-testid="console">
      <div className="console-head">
        <span className="pixel">Console</span>
        <button type="button" className="btn-icon" title="Close console" onClick={onClose}>
          ×
        </button>
      </div>
      <div className="console-body">
        {stdout.length > 0 && <pre className="console-stdout">{stdout}</pre>}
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
        {empty && <div className="console-empty">No output yet. Step or run to see program output and exit status.</div>}
      </div>
    </section>
  );
}
