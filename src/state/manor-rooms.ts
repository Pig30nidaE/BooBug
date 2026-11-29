import type { Snapshot } from '../interp/types.ts';
import type { ExecutionBeat } from './manor-execution.ts';
import { functionsOf } from './native/to-session.ts';
import type { ProjectIndex } from './project.ts';
import type { WorkspaceFile } from './types.ts';

export type RoomPurpose = 'entry' | 'memory' | 'control' | 'output' | 'study';

export const ROOM_PURPOSE_LABELS: Record<RoomPurpose, string> = {
  entry: 'Entry hall', memory: 'Memory workshop', control: 'Control chamber',
  output: 'Output gallery', study: 'Study',
};

// These are source landmarks, not claims about paths taken at runtime.
export function roomPurposes(source: string): ReadonlyMap<string, RoomPurpose> {
  const clean = source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g,
    value => value.replace(/[^\n]/g, ' '));
  const lines = clean.split('\n');
  const functions = functionsOf(clean);
  return new Map(functions.map((fn, index) => {
    const body = lines.slice(fn.line - 1, (functions[index + 1]?.line ?? lines.length + 1) - 1).join('\n');
    const kind: RoomPurpose = fn.name === 'main' ? 'entry'
      : /\b(malloc|calloc|realloc|free)\s*\(/.test(body) ? 'memory'
        : /\b(if|while|for|switch|do)\b/.test(body) ? 'control'
          : /\b(printf|fprintf|puts|putchar|fwrite|fputs)\s*\(/.test(body) ? 'output' : 'study';
    return [fn.name, kind];
  }));
}

export function projectRoomPurposes(
  project: ProjectIndex, files: readonly Pick<WorkspaceFile, 'id' | 'text'>[],
): ReadonlyMap<string, RoomPurpose> {
  const byFile = new Map<string, ReadonlyMap<string, RoomPurpose>>();
  const result = new Map<string, RoomPurpose>();
  for (const symbol of project.symbols) {
    let purposes = byFile.get(symbol.fileId);
    if (!purposes) {
      const file = files.find(file => file.id === symbol.fileId);
      purposes = roomPurposes(file?.text ?? '');
      byFile.set(symbol.fileId, purposes);
    }
    result.set(symbol.room, purposes.get(symbol.fn) ?? 'study');
  }
  return result;
}


// Static source relationships guide the initial layout only; they never claim a
// branch or an indirect call was taken. Existing room slots win after editing.
export function orderProjectRooms(
  project: ProjectIndex, files: readonly Pick<WorkspaceFile, 'id' | 'text'>[],
): readonly string[] {
  const outgoing = new Map<string, string[]>();
  for (const symbol of project.symbols) {
    const source = files.find(file => file.id === symbol.fileId)?.text ?? '';
    const clean = source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*|"(?:\\.|[^"\\])*"/g,
      value => value.replace(/[^\n]/g, ' '));
    const body = clean.split('\n').slice(symbol.line - 1, symbol.endLine).join('\n');
    const calls = [...body.matchAll(/\b([A-Za-z_]\w*)\s*\(/g)].map(match => match[1]);
    const neighbours: string[] = [];
    for (const name of calls) {
      const matches = project.symbols.filter(candidate => candidate.fn === name && candidate.room !== symbol.room);
      const target = matches.find(candidate => candidate.fileId === symbol.fileId) ?? (matches.length === 1 ? matches[0] : undefined);
      if (target && project.rooms.includes(target.room) && !neighbours.includes(target.room)) neighbours.push(target.room);
    }
    outgoing.set(symbol.room, neighbours);
  }
  const result: string[] = [];
  const seen = new Set<string>();
  const pending = [...project.rooms.filter(name => name === 'main'), ...project.rooms];
  for (const seed of pending) {
    const queue = [seed];
    for (let i = 0; i < queue.length; i++) {
      const name = queue[i];
      if (seen.has(name)) continue;
      seen.add(name); result.push(name);
      queue.push(...(outgoing.get(name) ?? []));
    }
  }
  return result;
}


interface ManorPresentation {
  snapshot: Snapshot;
  beat: ExecutionBeat | null;
}

// Qualify presentation identities without changing the interpreter's function names.
export function manorPresentation(
  project: ProjectIndex, snapshot: Snapshot, beat: ExecutionBeat | null,
): ManorPresentation {
  if (!project.isFolder) return { snapshot, beat };
  const room = (name: string, file?: string): string => {
    const matches = project.symbols.filter(symbol => symbol.fn === name);
    return matches.find(symbol => symbol.path === file)?.room ??
      (matches.length === 1 ? matches[0].room : name);
  };
  const top = snapshot.frames.at(-1);
  return {
    snapshot: { ...snapshot, frames: snapshot.frames.map(frame => ({
      ...frame, fn: room(frame.fn, frame.file),
    })) },
    beat: beat ? { ...beat, room: room(beat.room, beat.file),
      fromRoom: room(beat.fromRoom, beat.file), toRoom: room(beat.toRoom, top?.file),
      changes: beat.changes.map(change => ({ ...change,
        room: room(change.room, snapshot.frames.find(frame => frame.id === change.frameId)?.file ?? beat.file),
      })),
    } : null,
  };
}
