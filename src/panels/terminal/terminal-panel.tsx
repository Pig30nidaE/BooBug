// Terminal tab: the debugged program's input and output, and an optional shell on the dev
// computer. The platform layer passes the bridge connection in, so this panel has no fetch.
import { FitAddon } from '@xterm/addon-fit';
import { Terminal } from '@xterm/xterm';
import '@xterm/xterm/css/xterm.css';
import { useEffect, useRef, useState } from 'react';
import type { TerminalChannel, TerminalEvent } from '../../state/native/protocol.ts';

export interface TerminalBridge {
  connect(
    channel: TerminalChannel,
    onEvent: (event: TerminalEvent) => void,
    onError: (message: string) => void,
    signal: AbortSignal,
  ): void;
  input(channel: TerminalChannel, data: string): Promise<{ ok: boolean; message?: string }>;
  endInput(): Promise<{ ok: boolean }>;
  openShell(cols: number, rows: number): Promise<{ ok: boolean; message?: string }>;
  resizeShell(cols: number, rows: number): Promise<{ ok: boolean }>;
}

interface Props {
  bridge: TerminalBridge;
  nativeAvailable: boolean;
  shellAvailable: boolean;
  // Debugging on live LLDB: show the program's own output stream (also after it exits).
  live: boolean;
  // The live program is still running, so typed lines go to its stdin.
  inputOpen: boolean;
  // Program output recorded up to the selected step (flow and recorded runs).
  recordedOutput: string;
  onClose(): void;
}

const THEME = {
  background: '#0b0d14',
  foreground: '#e2e8f0',
  cursor: '#76e4ca',
  selectionBackground: 'rgba(118, 228, 202, 0.3)',
};

// An xterm in `host` that fits it and reports its size.
function useXterm(onResize?: (cols: number, rows: number) => void, convertEol = false) {
  const host = useRef<HTMLDivElement>(null);
  const [term, setTerm] = useState<Terminal | null>(null);
  const resizeRef = useRef(onResize);
  resizeRef.current = onResize;
  useEffect(() => {
    const element = host.current;
    if (element === null) return undefined;
    const t = new Terminal({
      convertEol,
      cursorBlink: true,
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
      fontSize: 12,
      scrollback: 5000,
      theme: THEME,
    });
    const fit = new FitAddon();
    t.loadAddon(fit);
    t.open(element);
    const refit = () => {
      if (element.clientWidth === 0 || element.clientHeight === 0) return;
      fit.fit();
      resizeRef.current?.(t.cols, t.rows);
    };
    const observer = new ResizeObserver(refit);
    observer.observe(element);
    refit();
    setTerm(t);
    return () => {
      observer.disconnect();
      t.dispose();
      setTerm(null);
    };
  }, [convertEol]);
  return { host, term };
}

function ProgramTerminal({
  bridge, live, inputOpen, recordedOutput,
}: Pick<Props, 'bridge' | 'live' | 'inputOpen' | 'recordedOutput'>) {
  const { host, term } = useXterm(undefined, true);
  const [note, setNote] = useState<string | null>(null);
  const inputRef = useRef(inputOpen);
  inputRef.current = inputOpen;

  // Live: the program's output as it comes, and line editing like a terminal in cooked mode.
  useEffect(() => {
    if (term === null || !live) return undefined;
    term.reset();
    const controller = new AbortController();
    bridge.connect('program', (event) => {
      if ('reset' in event) term.reset();
      else if ('data' in event) term.write(event.data);
      else term.write(`\r\n\x1b[2m[program exited${event.exit === null ? '' : ` with ${event.exit}`}]\x1b[0m\r\n`);
    }, setNote, controller.signal);
    let line = '';
    const typed = term.onData((data) => {
      if (!inputRef.current) return;
      for (const ch of data) {
        if (ch === '\r') {
          term.write('\r\n');
          const sent = line + '\n';
          line = '';
          void bridge.input('program', sent).then((r) => setNote(r.ok ? null : (r.message ?? null)));
        } else if (ch === '\x7f') {
          if (line.length > 0) {
            line = line.slice(0, -1);
            term.write('\b \b');
          }
        } else if (ch === '\x04') {
          const rest = line;
          line = '';
          void (rest.length > 0 ? bridge.input('program', rest) : Promise.resolve({ ok: true }))
            .then(() => bridge.endInput())
            .then(() => term.write('\x1b[2m^D\x1b[0m\r\n'));
        } else if (ch >= ' ' || ch === '\t') {
          line += ch;
          term.write(ch);
        }
      }
    });
    term.focus();
    return () => {
      controller.abort();
      typed.dispose();
    };
  }, [term, live, bridge]);

  // Not live: what the recorded run printed up to the selected step.
  useEffect(() => {
    if (term === null || live) return;
    term.reset();
    term.write(recordedOutput);
  }, [term, live, recordedOutput]);

  return (
    <>
      <div className="terminal-note">
        {live
          ? note ?? (inputOpen ? 'Typed lines go to the program on Enter. Ctrl+D ends input.'
            : 'The program has ended. Start Debug runs it again.')
          : 'Output recorded up to the selected step. Start Debug to type input to the program; recorded runs use Args / Stdin in the Console.'}
      </div>
      <div className="terminal-host" ref={host} />
    </>
  );
}

function ShellTerminal({ bridge }: Pick<Props, 'bridge'>) {
  const opened = useRef(false);
  const { host, term } = useXterm((cols, rows) => {
    if (opened.current) void bridge.resizeShell(cols, rows);
  });
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    if (term === null) return undefined;
    const controller = new AbortController();
    void bridge.openShell(term.cols, term.rows).then((r) => {
      if (!r.ok) {
        setNote(r.message ?? 'The shell could not start.');
        return;
      }
      opened.current = true;
      bridge.connect('shell', (event) => {
        if ('data' in event) term.write(event.data);
        else if ('reset' in event) term.reset();
      }, setNote, controller.signal);
    });
    const typed = term.onData((data) => void bridge.input('shell', data));
    term.focus();
    return () => {
      controller.abort();
      opened.current = false;
      typed.dispose();
    };
  }, [term, bridge]);
  return (
    <>
      {note !== null && <div className="terminal-note" role="alert">{note}</div>}
      <div className="terminal-host" ref={host} />
    </>
  );
}

export function TerminalPanel(props: Props) {
  const { nativeAvailable, shellAvailable, live, inputOpen, onClose } = props;
  const [channel, setChannel] = useState<TerminalChannel>('program');
  const shown = channel === 'shell' && shellAvailable ? 'shell' : 'program';
  return (
    <section className="terminal-panel" aria-label="Terminal" data-testid="terminal">
      <div className="console-head">
        <div className="group">
          <div className="terminal-switch" role="tablist" aria-label="Terminal">
            <button type="button" role="tab" aria-selected={shown === 'program'}
              onClick={() => setChannel('program')}>Program</button>
            <button type="button" role="tab" aria-selected={shown === 'shell'} disabled={!shellAvailable}
              title={shellAvailable ? 'Shell on this computer, in the project folder'
                : 'Start the dev server with BOOBUG_SHELL=1 pnpm dev to open a shell'}
              onClick={() => setChannel('shell')}>Shell</button>
          </div>
          {shown === 'program' && live && inputOpen && <span className="badge green">LIVE</span>}
        </div>
        <div className="group">
          <button type="button" className="btn-icon" title="Close terminal" onClick={onClose}>×</button>
        </div>
      </div>
      {!nativeAvailable ? (
        <div className="terminal-note">The terminal needs the dev server bridge (pnpm dev).</div>
      ) : shown === 'shell' ? (
        <ShellTerminal key="shell" bridge={props.bridge} />
      ) : (
        <ProgramTerminal key={live ? 'live' : 'recorded'} bridge={props.bridge} live={live}
          inputOpen={inputOpen} recordedOutput={props.recordedOutput} />
      )}
    </section>
  );
}
