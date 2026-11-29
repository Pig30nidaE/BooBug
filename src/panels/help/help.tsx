// Help modal (F1 or Help button): supported C subset, limits, unsupported features (same list
// as editor warnings), and editor shortcuts (lists A & B). Restores focus on close (9.1-9.7).
import { useEffect, useRef } from 'react';
import { KEY } from '../../state/keys.ts';
import { EDITOR_SHORTCUTS } from '../../state/shortcut-list.ts';
import { DEBUGGER_SHORTCUTS } from '../toolbar/shortcuts.ts';

interface HelpModalProps {
  nativeAvailable: boolean;
  onClose(): void;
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
            <h3>C</h3>
            <p>
              Programs are compiled with <strong>clang</strong> and run line by line under{' '}
              <strong>lldb-dap</strong>, so any C that clang compiles works: pointers, arrays,
              structs, strings, <code>printf</code> / <code>scanf</code>, several files and headers.
              Put command-line arguments in the <strong>argv</strong> field next to Start Debug.
            </p>
            <p>
              {nativeAvailable
                ? 'clang + lldb-dap are connected.'
                : 'clang + lldb-dap are not connected. Start BooBug with pnpm dev on a computer with clang and lldb-dap installed (macOS: xcode-select --install).'}{' '}
              A run records up to 3,000 steps. Editing and pressing Resume with edits compiles and
              runs the program again from the start.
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

        </div>
      </div>
    </div>
  );
}
