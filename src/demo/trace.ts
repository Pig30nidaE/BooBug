// A deliberately limited recording player: no C is compiled or evaluated in the browser.
import type { NativeRunner } from '../state/native/native-run.ts';
import type { LiveCommand, LiveReenterTarget, LiveSessionResult, NativeCheckResult, NativeEnd, NativeFrame, NativeHealth, NativeRunRequest, NativeRunResult, NativeStep, NativeValue } from '../state/native/protocol.ts';
import { INSTALL_NOTICE } from './source.ts';

type Token = { text: string; line: number };
type Trace = { steps: NativeStep[]; end: NativeEnd };
type Session = { trace: Trace; index: number; breakpoints: Readonly<Record<string, readonly number[]>> };
const sessions = new Map<string, Session>();
let nextId = 0;

// Tokenize only the vocabulary of the recorded program. Comments and whitespace are
// insignificant, but unknown characters, unterminated comments and directives are rejected.
function tokenize(source: string): Token[] | null {
  const tokens: Token[] = [];
  let pos = 0;
  let line = 1;
  while (pos < source.length) {
    const rest = source.slice(pos);
    const whitespace = /^\s+/.exec(rest);
    if (whitespace) {
      line += (whitespace[0].match(/\n/g) ?? []).length;
      pos += whitespace[0].length;
      continue;
    }
    if (rest.startsWith('//')) {
      const end = rest.indexOf('\n');
      pos += end < 0 ? rest.length : end;
      continue;
    }
    if (rest.startsWith('/*')) {
      const end = rest.indexOf('*/', 2);
      if (end < 0) return null;
      const comment = rest.slice(0, end + 2);
      line += (comment.match(/\n/g) ?? []).length;
      pos += comment.length;
      continue;
    }
    if (rest[0] === '#') {
      // A preprocessor directive cannot extend across physical lines here.
      const directive = /^#[ \t]*include[ \t]*<[ \t]*stdlib\.h[ \t]*>(?=[ \t]*(?:\r?\n|$|\/\/|\/\*))/.exec(rest);
      if (!directive || tokens.length !== 0) return null;
      tokens.push({ text: '#include <stdlib.h>', line });
      pos += directive[0].length;
      continue;
    }
    const token = /^(?:[A-Za-z_][A-Za-z_0-9]*|[0-9]+|\+=|[(){};*+=<>])/.exec(rest);
    if (!token) return null;
    tokens.push({ text: token[0], line });
    pos += token[0].length;
  }
  if (tokens.length > 1 && tokens[1].line === tokens[0].line) return null;
  return tokens;
}

function recordedTrace(request: NativeRunRequest): Trace | null {
  if (request.files.some(file => /\.(?:c|cc|cpp|cxx)$/i.test(file.path) || /(?:^|\/)stdlib\.h$/.test(file.path))) return null;
  const tokens = tokenize(request.main.text);
  if (!tokens) return null;
  let i = 0;
  const take = (text: string): number | null => {
    const words = text.split(' ');
    if (!words.every((word, j) => tokens[i + j]?.text === word)) return null;
    const line = tokens[i].line;
    i += words.length;
    return line;
  };
  // The include is one special token rather than a sequence of C tokens.
  if (tokens[i++]?.text !== '#include <stdlib.h>') return null;
  if (take('int charge ( int n ) {') === null) return null;
  const chargeReturn = take('return n + 2 ;');
  if (chargeReturn === null || take('} int main ( void ) {') === null) return null;
  const coinsLine = take('int coins = 1 ;');
  const allocLine = take('int * cache = malloc ( 16 ) ;');
  if (coinsLine === null || allocLine === null) return null;
  const free: { line: number | null; slot: number } = { line: null, slot: -1 };
  const maybeFree = (slot: number): boolean => {
    if (tokens[i]?.text !== 'free') return true;
    if (free.line !== null) return false;
    free.slot = slot;
    free.line = take('free ( cache ) ;');
    return free.line !== null;
  };
  if (!maybeFree(0)) return null;
  const callLine = take('coins = charge ( coins ) ;');
  if (callLine === null || !maybeFree(1)) return null;
  const ifLine = take('if ( coins > 2 ) {');
  const addLine = take('coins += 4 ;');
  if (ifLine === null || addLine === null || take('}') === null || !maybeFree(2)) return null;
  let loopLine: number | null = null;
  let incrementLine: number | null = null;
  if (tokens[i]?.text === 'while') {
    loopLine = take('while ( coins < 9 ) {');
    incrementLine = take('coins += 1 ;') ?? take('coins = coins + 1 ;');
    if (loopLine === null || incrementLine === null || take('}') === null) return null;
  }
  if (!maybeFree(3)) return null;
  const returnLine = take('return coins ;');
  if (returnLine === null || take('}') === null || i !== tokens.length) return null;

  const steps: NativeStep[] = [];
  const file = request.main.path;
  const ptr = '0x1000';
  const num = (value: number): NativeValue => ({ text: String(value), num: value, type: 'int' });
  const pointer: NativeValue = { text: ptr, num: 4096, type: 'int *' };
  let coins: number | null = null;
  let allocated = false;
  const main = (line: number): NativeFrame => ({
    fn: 'main', file, line,
    vars: { ...(coins === null ? {} : { coins: num(coins) }), ...(allocated ? { cache: pointer } : {}) },
  });
  const push = (line: number, heap: NativeStep['heap'] = [], charge = false): void => {
    const frames = [main(charge ? callLine : line)];
    if (charge) frames.push({ fn: 'charge', file, line, vars: { n: num(1) } });
    steps.push({ frames, heap, output: '' });
  };
  let pendingFree: NativeStep['heap'] = [];
  const next = (line: number, charge = false): void => { push(line, pendingFree, charge); pendingFree = []; };
  const freeAt = (slot: number): void => {
    if (free.line !== null && free.slot === slot) {
      next(free.line);
      pendingFree = [{ kind: 'free', ptr, size: 16, line: free.line }];
    }
  };
  push(coinsLine);
  coins = 1;
  push(allocLine);
  allocated = true;
  const allocation: NativeStep['heap'] = [{ kind: 'alloc', ptr, size: 16, line: allocLine }];
  if (free.slot === 0 && free.line !== null) {
    push(free.line, allocation);
    pendingFree = [{ kind: 'free', ptr, size: 16, line: free.line }];
    next(callLine);
  } else push(callLine, allocation);
  next(chargeReturn, true);
  coins = 3;
  freeAt(1);
  next(ifLine);
  next(addLine);
  coins = 7;
  freeAt(2);
  if (loopLine !== null && incrementLine !== null) {
    next(loopLine);
    while (coins < 9) {
      next(incrementLine);
      coins += 1;
      next(loopLine);
    }
  }
  freeAt(3);
  next(returnLine);
  return { steps, end: { status: 'terminated', exitCode: coins, message: null, line: returnLine, heap: pendingFree } };
}

const unsupported = (): { ok: false; stage: 'bridge'; message: string } => ({ ok: false, stage: 'bridge', message: `This edit is not part of the recorded demo. ${INSTALL_NOTICE}` });
export async function checkBridge(): Promise<NativeHealth | null> {
  return { clang: 'Recorded demo (no compiler)', lldbDap: 'Recorded demo (no debugger)', shell: false };
}
export async function checkSyntax(request: NativeRunRequest): Promise<NativeCheckResult> {
  return recordedTrace(request) === null ? { ok: false, message: `This edit is not part of the recorded demo. ${INSTALL_NOTICE}` } : { ok: true, diagnostics: [] };
}
export const bridgeRunner: NativeRunner = {
  async run(request): Promise<NativeRunResult> {
    const trace = recordedTrace(request);
    if (trace === null) return unsupported();
    const limit = request.maxSteps;
    if (limit !== undefined && limit < trace.steps.length) {
      const steps = trace.steps.slice(0, Math.max(0, limit));
      return { ok: true, steps, end: { status: 'error', exitCode: null, message: 'Recording step limit reached.', line: steps.at(-1)?.frames.at(-1)?.line ?? null }, warnings: [], ms: 0 };
    }
    return { ok: true, ...trace, warnings: [], ms: 0 };
  },
};

export async function startLiveLldb(request: NativeRunRequest, options: { targetStep?: number; target?: LiveReenterTarget; breakpoints?: Readonly<Record<string, readonly number[]>> } = {}): Promise<LiveSessionResult> {
  sessions.clear();
  const trace = recordedTrace(request);
  if (trace === null) return unsupported();
  let index = Math.max(0, Math.floor(options.targetStep ?? 0));
  if (options.target) {
    let hits = 0;
    index = trace.steps.findIndex(step => {
      const frame = step.frames.at(-1);
      return frame?.file === options.target!.file && frame.line === options.target!.line && ++hits === options.target!.hitCount;
    });
    if (index < 0) return { ok: false, stage: 'command', message: `That recorded stop is unavailable. ${INSTALL_NOTICE}` };
  }
  const id = `demo-${++nextId}`;
  if (index >= trace.steps.length) return { ok: true, sessionId: id, steps: trace.steps, end: trace.end };
  sessions.set(id, { trace, index, breakpoints: options.breakpoints ?? {} });
  return { ok: true, sessionId: id, steps: trace.steps.slice(0, index + 1), end: null };
}

export async function sendLiveLldbCommand(sessionId: string, command: LiveCommand): Promise<LiveSessionResult> {
  const session = sessions.get(sessionId);
  if (!session) return { ok: false, stage: 'command', message: 'No recorded demo session is running.' };
  const { trace } = session;
  if (command.kind === 'breakpoints') {
    session.breakpoints = command.breakpoints;
    return { ok: true, sessionId, steps: [], end: null };
  }
  if (command.kind === 'expr') {
    const vars = trace.steps[session.index].frames.at(-1)?.vars;
    const name = command.expression.trim();
    if (vars && Object.hasOwn(vars, name)) {
      return { ok: true, sessionId, steps: [], end: null, reply: vars[name].text };
    }
  }
  if (command.kind !== 'step' && command.kind !== 'until') {
    return { ok: false, stage: 'command', message: `This command is not available in the recorded demo. ${INSTALL_NOTICE}` };
  }
  const depth = trace.steps[session.index].frames.length;
  let target = session.index + 1;
  while (target < trace.steps.length) {
    const step = trace.steps[target];
    const frame = step.frames.at(-1)!;
    const breakpoint = session.breakpoints[frame.file]?.includes(frame.line) ?? false;
    if (breakpoint || (command.kind === 'until'
      ? frame.line === command.line
      : command.mode === 'in' || (command.mode === 'over' && step.frames.length <= depth) ||
        (command.mode === 'out' && step.frames.length < depth))) break;
    target++;
  }
  if (command.kind === 'until' && target === trace.steps.length) {
    return { ok: false, stage: 'command', message: 'That line is not reached again in the remaining demo trace.' };
  }
  // Keep all intermediate observations so the real timeline can review them after Continue.
  const crossed = trace.steps.slice(session.index + 1, target + 1);
  if (target === trace.steps.length) {
    sessions.delete(sessionId);
    return { ok: true, sessionId, steps: crossed, end: trace.end };
  }
  session.index = target;
  return { ok: true, sessionId, steps: crossed, end: null };
}
export async function stopLiveLldb(sessionId?: string): Promise<void> {
  if (sessionId === undefined) sessions.clear();
  else sessions.delete(sessionId);
}
export async function searchSystemHeaders(_query: string): Promise<string[] | null> { return null; }
