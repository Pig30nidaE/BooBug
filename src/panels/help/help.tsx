// Help modal (F1 or Help button): supported C subset, limits, unsupported features (same list
// as editor warnings), and editor shortcuts (lists A & B). Restores focus on close (9.1-9.7).
import { useEffect, useRef } from 'react';
import { KEY } from '../../state/keys.ts';
import { EDITOR_SHORTCUTS } from '../../state/shortcut-list.ts';
import { UNSUPPORTED_FEATURES } from '../../state/supported-features.ts';
import { DEBUGGER_SHORTCUTS } from '../toolbar/shortcuts.ts';

interface HelpModalProps {
  nativeAvailable: boolean;
  onClose(): void;
}

function UnsupportedChips() {
  return (
    <div className="help-chips">
      {UNSUPPORTED_FEATURES.map((f) => (
        <span key={f.keyword} className="help-chip" title={f.label.replace(/`/g, '')}>
          <code>{f.keyword}</code>
        </span>
      ))}
    </div>
  );
}

export function HelpModal({ nativeAvailable, onClose }: HelpModalProps) {
  const closeBtn = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    closeBtn.current?.focus();
    function onKey(e: KeyboardEvent): void {
      if (e.key === KEY.Escape) {
        e.preventDefault();
        onClose();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      previous?.focus?.();
    };
  }, [onClose]);

  const groupA = EDITOR_SHORTCUTS.filter((s) => s.group === 'A');
  const groupB = EDITOR_SHORTCUTS.filter((s) => s.group === 'B');

  return (
    <div className="modal-back" onMouseDown={onClose}>
      <div
        className="modal help-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="help-modal-title"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="help-head">
          <h2 id="help-modal-title" className="modal-title">
            BooBug Help &amp; Shortcuts
          </h2>
          <button type="button" className="btn-icon" ref={closeBtn} title="Close (Esc)" onClick={onClose}>
            ×
          </button>
        </div>
        <div className="help-body">
          <section className="help-section">
            <h3>Supported C Scope</h3>
            <p>
              <strong>Built-in interpreter (instant rewind):</strong> <code>int</code> functions,
              parameters, calls, <code>return</code>, <code>int</code> declarations and assignments,
              arithmetic (<code>+ - * / %</code>), comparisons, <code>if / else</code>,{' '}
              <code>while</code>, simulated <code>malloc / free</code>, and comments.
            </p>
            <p>
              <strong>Limits:</strong> 10,000 steps per run, call stack depth 100, single-statement
              lines.{' '}
              {nativeAvailable
                ? 'The local clang + lldb-dap bridge is connected, so full C projects run natively on Start Debug.'
                : 'Start pnpm dev with clang and lldb-dap installed to run full C projects natively.'}
            </p>
          </section>

          <section className="help-section">
            <h3>Debugger &amp; View Shortcuts (Global in Debug Mode)</h3>
            <table className="help-table">
              <tbody>
                {DEBUGGER_SHORTCUTS.map((s) => (
                  <tr key={s.keys}>
                    <td>{s.label}</td>
                    <td><code>{s.keys}</code></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className="help-section">
            <h3>Editor Shortcuts</h3>
            <div className="help-grid">
              <div>
                <h4>Workspace &amp; Debug (Group B)</h4>
                <table className="help-table">
                  <tbody>
                    {groupB.map((s) => (
                      <tr key={s.keys}>
                        <td>{s.action}</td>
                        <td><code>{s.keys}</code></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="help-note">
                  Shortcuts work only while the editor has keyboard focus. On keyboard layouts that
                  use Ctrl+Alt as AltGr, Mod+Alt shortcuts may not trigger (Korean and English
                  layouts are supported).
                </p>
              </div>
              <div>
                <h4>Editing (Group A)</h4>
                <table className="help-table">
                  <tbody>
                    {groupA.map((s) => (
                      <tr key={s.keys}>
                        <td>{s.action}</td>
                        <td><code>{s.keys}</code></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          <section className="help-section">
            <h3>Only without clang + lldb-dap</h3>
            {nativeAvailable ? (
              <details>
                <summary>
                  The bridge is connected, so every C feature below runs on clang + lldb-dap. These
                  limits only apply to the built-in interpreter, used when the bridge is missing.
                </summary>
                <UnsupportedChips />
              </details>
            ) : (
              <>
                <p>
                  The built-in interpreter cannot run these. Install clang and lldb-dap and use{' '}
                  <code>pnpm dev</code> to run full C.
                </p>
                <UnsupportedChips />
              </>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
