import type { TerminalChannel, TerminalEvent, WorkingFolder } from '../state/native/protocol.ts';
import { INSTALL_NOTICE } from './source.ts';

export function connectTerminal(
  _channel: TerminalChannel,
  _onEvent: (event: TerminalEvent) => void,
  onError: (message: string) => void,
  signal: AbortSignal,
): void {
  if (!signal.aborted) onError(INSTALL_NOTICE);
}

export interface ShellOpened {
  readonly ok: boolean;
  readonly message?: string;
  readonly cwd?: string;
  readonly found?: boolean;
}

const unavailable = async (): Promise<ShellOpened> => ({ ok: false, message: INSTALL_NOTICE });

export const terminalBridge = {
  input: (_channel: TerminalChannel, _data: string) => unavailable(),
  endInput: () => unavailable(),
  openShell: (_cols: number, _rows: number, _folder: WorkingFolder | null) => unavailable(),
  resizeShell: (_cols: number, _rows: number) => unavailable(),
};
