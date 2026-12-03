import type { ExecutionBeat } from '../state/manor-execution.ts';

type Pattern = 'rise' | 'collapse' | 'orbit' | 'advance' | 'burst';
export type ExecutionPose =
  | 'inscribe' | 'gather' | 'dispel' | 'signal' | 'flinch'
  | 'knockback' | 'toss' | 'affirm' | 'refuse' | 'wait';

interface ExecutionMotion {
  color: number;
  pattern: Pattern;
  anchor: 'bench' | 'door' | 'room';
  pose?: ExecutionPose;
  sound?: 'seal-paper' | 'spark' | 'lift' | 'pry' | 'door-open' | 'door-close' |
    'success' | 'failure' | 'drop' | 'watch-bell';
}

export const EXECUTION_MOTION: Record<ExecutionBeat['kind'], ExecutionMotion> = {
  declare: { color: 0xfbd58a, pattern: 'rise', anchor: 'bench', pose: 'inscribe', sound: 'seal-paper' },
  write: { color: 0xfaae5a, pattern: 'orbit', anchor: 'bench', pose: 'inscribe', sound: 'spark' },
  allocate: { color: 0x65edba, pattern: 'rise', anchor: 'bench', pose: 'gather', sound: 'lift' },
  release: { color: 0xadbdfb, pattern: 'collapse', anchor: 'bench', pose: 'toss', sound: 'pry' },
  call: { color: 0x7ee1d9, pattern: 'advance', anchor: 'door', sound: 'door-open' },
  return: { color: 0xf3d093, pattern: 'advance', anchor: 'door', sound: 'door-close' },
  branch: { color: 0xcdabff, pattern: 'burst', anchor: 'door', pose: 'signal' },
  loop: { color: 0xcdabff, pattern: 'orbit', anchor: 'door', pose: 'signal' },
  output: { color: 0x92d7ff, pattern: 'rise', anchor: 'bench', pose: 'signal', sound: 'watch-bell' },
  exit: { color: 0xfbd58a, pattern: 'rise', anchor: 'room', sound: 'success' },
  fault: { color: 0xff735e, pattern: 'burst', anchor: 'room', pose: 'knockback', sound: 'drop' },
  line: { color: 0x9ebeca, pattern: 'orbit', anchor: 'bench' },
};

// The pose for one beat: a branch nods when its condition held and shakes its head when not,
// a stop at a breakpoint waits with folded arms; everything else uses the table above.
export function executionPose(beat: ExecutionBeat): ExecutionPose | undefined {
  if (beat.breakpoint) return 'wait';
  if (beat.kind === 'branch') return beat.title === 'True branch' ? 'affirm' : 'refuse';
  return EXECUTION_MOTION[beat.kind].pose;
}
