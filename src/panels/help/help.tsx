// Help modal (F1 or Help button): supported C subset, limits, unsupported features (same list
// as editor warnings), and editor shortcuts (lists A & B). Restores focus on close (9.1-9.7).
import { useEffect, useRef } from 'react';
import { KEY } from '../../state/keys.ts';
import { EDITOR_SHORTCUTS } from '../../state/shortcut-list.ts';
import { DEBUGGER_SHORTCUTS } from '../toolbar/shortcuts.ts';
import { DEMO_INSTALL_URL } from '../../demo/source.ts';

interface HelpModalProps {
  nativeAvailable: boolean;
  onClose(): void;
}

export function HelpModal({ nativeAvailable, onClose }: HelpModalProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = dialog.current;
    if (element === null) return;
    const previous = document.activeElement as HTMLElement | null;
    element.showModal();
    closeBtn.current?.focus();
    return () => {
      element.close();
      previous?.focus();
    };
  }, []);

  const groupA = EDITOR_SHORTCUTS.filter((s) => s.group === 'A');
  const groupB = EDITOR_SHORTCUTS.filter((s) => s.group === 'B');

  return (
    <dialog
      ref={dialog}
      className="modal help-modal"
      aria-labelledby="help-modal-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onMouseDown={(event) => {
        if (event.target !== event.currentTarget) return;
        const box = event.currentTarget.getBoundingClientRect();
        if (event.clientX < box.left || event.clientX > box.right ||
            event.clientY < box.top || event.clientY > box.bottom) onClose();
      }}
      onKeyDown={(event) => {
        // Keep workspace shortcuts from acting behind the modal.
        event.stopPropagation();
        if (event.key === KEY.F1) {
          event.preventDefault();
          onClose();
        } else if (event.key === KEY.Tab) {
          const focused = document.activeElement;
          if (event.shiftKey && focused === closeBtn.current) {
            event.preventDefault();
            bodyRef.current?.focus();
          } else if (!event.shiftKey && focused === bodyRef.current) {
            event.preventDefault();
            closeBtn.current?.focus();
          }
        }
      }}
    >
        <div className="help-head">
          <h2 id="help-modal-title" className="modal-title">
            BooBug Help &amp; Shortcuts
          </h2>
          <button type="button" className="btn-icon" ref={closeBtn} title="Close (Esc)" aria-label="Close help" onClick={onClose}>
            ×
          </button>
        </div>
        <div className="help-body" ref={bodyRef} tabIndex={0}>
          <section className="help-section">
            <h3>C</h3>
            {import.meta.env.MODE === 'demo' ? (
              <>
                <p>This public demo plays a simulated sample trace, not arbitrary C. Use
                  Start Debug to step through calls and heap allocations; rewind with the timeline.</p>
                <p>Add <code>free(cache);</code> after the allocation to fix the leak. To see a
                  loop, add <code>while (coins &lt; 9) {'{ coins += 1; }'}</code> before the return,
                  then apply the edits. The same sample works in Flow mode.</p>
                <p>Want to debug your own local C files?{' '}
                  <a href={DEMO_INSTALL_URL} target="_blank" rel="noopener noreferrer">Install BooBug</a> for real C compilation, projects and terminals.</p>
              </>
            ) : (
              <>
                <p>
                  Programs are compiled with <strong>clang</strong> and run line by line under{' '}
                  <strong>lldb-dap</strong>, so any C that clang compiles works: pointers, arrays,
                  structs, strings, <code>printf</code> / <code>scanf</code>, several files and headers.
                  Put command-line arguments in the <strong>argv</strong> field next to Start Debug.
                </p>
                <p>
                  {nativeAvailable
                    ? 'clang + lldb-dap are connected.'
                    : 'clang + lldb-dap are not connected. Start BooBug with pnpm start on a computer with clang and lldb-dap installed (macOS: xcode-select --install).'}{' '}
                  A run records up to 3,000 steps. Editing and pressing Resume with edits compiles and
                  runs the program again from the start.
                </p>
              </>
            )}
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
    </dialog>
  );
}
