// Flow mode: a recorded run followed slowly step by step, without breakpoints. Stopping keeps
// the step; START goes on from it, and after an edit from the same place in a new recording.
import type { Snapshot } from '../interp/types.ts';
import { changedLines } from './changed-lines.ts';
import { captureNativeSources, entryFileFor } from './native/native-run.ts';
import type { Session } from './session.ts';
import type { FlowResume, FlowSpeed, WorkspaceState } from './types.ts';

// Time for one flow step (walk, action and pause together), whatever the distance walked.
export const FLOW_STEP_MS: Readonly<Record<FlowSpeed, number>> = {
  slow: 1600,
  normal: 900,
  fast: 400,
};
// The shortest pause after the manor finishes showing a step.
export const FLOW_MIN_PAUSE_MS = 60;

export const FLOW_SPEEDS: readonly FlowSpeed[] = ['slow', 'normal', 'fast'];

interface Location {
  readonly file: string | undefined;
  readonly fn: string | undefined;
  readonly line: number | undefined;
}

function locationOf(snap: Snapshot): Location {
  const top = snap.frames.at(-1);
  return { file: snap.file ?? top?.file, fn: top?.fn, line: snap.line ?? top?.line };
}

function sameLocation(snap: Snapshot, file: string | undefined, fn: string, line: number): boolean {
  const at = locationOf(snap);
  return at.file === file && at.fn === fn && at.line === line;
}

// The stopped step of a recorded session, or null when it has no function line (the end).
export function resumePoint(session: Session, fileId: string): FlowResume | null {
  const snap = session.log[session.selected];
  if (snap === undefined || snap.status !== 'running') return null;
  const at = locationOf(snap);
  if (at.fn === undefined || at.line === undefined) return null;
  let hitCount = 0;
  for (let i = 0; i <= session.selected; i += 1) {
    if (sameLocation(session.log[i], at.file, at.fn, at.line)) hitCount += 1;
  }
  const mainFile = session.log[0]?.file;
  return {
    fileId,
    ...(at.file === undefined ? {} : { file: at.file }),
    ...(mainFile === undefined ? {} : { mainFile }),
    fn: at.fn,
    line: at.line,
    hitCount,
    source: session.source,
    step: session.selected,
  };
}

const MAX_LCS_CELLS = 250_000;

// Where old line `line` (1-based) is in the new text, or null when that line was changed.
export function mapLine(oldText: string, newText: string, line: number): number | null {
  if (oldText === newText) return line;
  const a = oldText.split('\n');
  const b = newText.split('\n');
  if (line < 1 || line > a.length) return null;
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start += 1;
  let endA = a.length - 1;
  let endB = b.length - 1;
  while (endA >= start && endB >= start && a[endA] === b[endB]) {
    endA -= 1;
    endB -= 1;
  }
  const index = line - 1;
  if (index < start) return line;
  if (index > endA) return index + (endB - endA) + 1;
  const lenA = endA - start + 1;
  const lenB = endB - start + 1;
  if (lenB <= 0 || lenA * lenB > MAX_LCS_CELLS) return null;
  // Longest common subsequence of the changed middle, then walk it to pair the lines.
  const width = lenB + 1;
  const dp = new Uint32Array((lenA + 1) * width);
  for (let i = lenA - 1; i >= 0; i -= 1) {
    for (let j = lenB - 1; j >= 0; j -= 1) {
      dp[i * width + j] = a[start + i] === b[start + j]
        ? dp[(i + 1) * width + j + 1] + 1
        : Math.max(dp[(i + 1) * width + j], dp[i * width + j + 1]);
    }
  }
  let i = 0;
  let j = 0;
  while (i < lenA && j < lenB) {
    if (a[start + i] === b[start + j]) {
      if (start + i === index) return start + j + 1;
      i += 1;
      j += 1;
    } else if (dp[(i + 1) * width + j] >= dp[i * width + j + 1]) {
      if (start + i === index) return null;
      i += 1;
    } else {
      j += 1;
    }
  }
  return null;
}

// The step of a new recording to go on from: the same function line reached the same number
// of times (line moved by the edit). Otherwise the last step before the run first reaches an
// edited line.
export function findResumeStep(next: Session, point: FlowResume): { step: number; exact: boolean } {
  const inMain = point.file === point.mainFile;
  const target = inMain ? mapLine(point.source, next.source, point.line) : point.line;
  if (target !== null) {
    let hits = 0;
    for (let i = 0; i < next.log.length; i += 1) {
      if (!sameLocation(next.log[i], point.file, point.fn, target)) continue;
      hits += 1;
      if (hits === point.hitCount) return { step: i, exact: true };
    }
  }
  const lastRunning = next.log.findLastIndex((snap) => snap.status === 'running');
  const fallback = Math.max(0, Math.min(point.step, lastRunning));
  if (!inMain) return { step: fallback, exact: false };
  const edited = changedLines(point.source, next.source);
  const mainFile = next.log[0]?.file;
  for (let i = 0; i < next.log.length; i += 1) {
    const at = locationOf(next.log[i]);
    if (at.file === mainFile && at.line !== undefined && edited.has(at.line)) {
      return { step: Math.max(0, i - 1), exact: false };
    }
  }
  return { step: fallback, exact: false };
}

// True when all sources included in the recording still match the current project.
export function sessionMatchesCode(state: WorkspaceState): boolean {
  const file = state.files.find((f) => f.id === state.openFileId);
  const session = state.session;
  if (file === undefined || session === null) return false;
  const entry = entryFileFor(state, file);
  if (entry.text !== session.source || (session.entryFileId !== undefined && entry.id !== session.entryFileId)) return false;
  if (session.sourceFiles === undefined) return true;
  const current = captureNativeSources(state, entry);
  if (current.length !== session.sourceFiles.length) return false;
  const recorded = new Map(session.sourceFiles.map(source => [source.fileId, source]));
  return current.every(source => {
    const previous = recorded.get(source.fileId);
    return previous !== undefined && previous.path === source.path && previous.text === source.text;
  });
}

// The step START DEBUG re-enters live LLDB at after a flow stop, or null to start over
// (no stop, or the code changed since the recording).
export function reenterStepFor(state: WorkspaceState): number | null {
  const resume = state.flowResume;
  if (state.mode !== 'edit' || resume === null || state.session?.native !== true) return null;
  if (state.openFileId !== resume.fileId || state.session.source !== resume.source) return null;
  return sessionMatchesCode(state) ? state.session.selected : null;
}
