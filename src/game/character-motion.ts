import { AnimationMixer, LoopOnce, LoopRepeat } from 'three';
import type { AnimationAction, AnimationClip, Object3D } from 'three';
import { GAITS } from './manor-locomotion.ts';

export type CharacterMotionName = 'idle' | 'walk' | 'run' | 'resident' | 'residentWalk' |
  'interact' | 'inscribe' | 'gather' | 'dispel' | 'signal' | 'flinch' |
  'openChest' | 'knockback' | 'toss' | 'affirm' | 'refuse' | 'wait';

const CLIP_NAMES: Record<CharacterMotionName, string> = {
  idle: 'Idle_Loop', walk: 'Walk_Loop', run: 'Jog_Fwd_Loop',
  resident: 'Idle_Lantern_Loop', residentWalk: 'Walk_Carry_Loop',
  interact: 'Interact', inscribe: 'Spell_Simple_Shoot', gather: 'PickUp_Table',
  dispel: 'Spell_Simple_Exit', signal: 'Idle_Rail_Call', flinch: 'Hit_Chest',
  openChest: 'Chest_Open', knockback: 'Hit_Knockback', toss: 'OverhandThrow',
  affirm: 'Yes', refuse: 'Idle_No_Loop', wait: 'Idle_FoldArms_Loop',
};
const FADE_SECONDS = 0.14;
const CLIP_REPLACEMENT_SECONDS = 0.18;
const WALK_BLEND_START = 1.55;
const RUN_BLEND_END = 3.55;
const MIN_MOVEMENT = 0.035;

function smooth(value: number): number {
  const clamped = Math.max(0, Math.min(1, value));
  return clamped * clamped * (3 - 2 * clamped);
}

function fraction(value: number): number {
  return value - Math.floor(value);
}

function isLoop(motion: CharacterMotionName): boolean {
  return motion === 'idle' || motion === 'walk' || motion === 'run' ||
    motion === 'resident' || motion === 'residentWalk';
}

/** The caller owns travel; this controller samples poses from measured travel speed. */
export class CharacterMotion {
  private readonly mixer: AnimationMixer;
  private readonly rig: Object3D;
  private readonly clips: Map<string, AnimationClip>;
  private readonly resident: boolean;
  private readonly actions = new Map<string, AnimationAction>();
  private idle: AnimationAction;
  private walk: AnimationAction;
  private readonly run: AnimationAction;
  private walkStride: number;
  private walkContact: number;
  private readonly runStride: number;
  private previousIdle: AnimationAction | null = null;
  private previousWalk: AnimationAction | null = null;
  private previousWalkStride = 0;
  private clipTransition = 1;
  private knownClipCount: number;
  private requested: CharacterMotionName;
  private shot: AnimationAction | null = null;
  private shotName: CharacterMotionName | null = null;
  private shotSeconds = 0;
  private shotElapsed = 0;
  private shotWeight = 0;
  private outgoing: AnimationAction | null = null;
  private outgoingWeight = 0;
  private phase = 0;
  private movingWeight = 0;
  private runWeight = 0;
  private side: 'left' | 'right' = 'left';
  private label: CharacterMotionName;
  private disposed = false;

  constructor(rig: Object3D, clips: Map<string, AnimationClip>, resident: boolean) {
    this.rig = rig;
    this.clips = clips;
    this.resident = resident;
    this.mixer = new AnimationMixer(rig);
    this.idle = this.loop(resident ? 'resident' : 'idle', 'idle');
    this.walk = this.loop(resident ? 'residentWalk' : 'walk', 'walk');
    this.run = this.loop('run', 'run');
    this.walkStride = this.walk.getClip().duration * this.walkSpeed();
    this.walkContact = GAITS.walk.contacts[0];
    this.runStride = this.run.getClip().duration * GAITS.run.clipSpeed;
    this.knownClipCount = clips.size;
    this.requested = resident ? 'resident' : 'idle';
    this.label = this.requested;
    this.idle.setEffectiveWeight(1);
    this.mixer.update(0);
  }

  get currentMotion(): CharacterMotionName { return this.label; }
  get contactSide(): 'left' | 'right' { return this.side; }
  get gaitPhase(): number { return this.phase; }

  /** Discard presentation history when seeking, restarting, or leaving the character preview. */
  resetPose(): void {
    if (this.disposed) return;
    this.refreshResidentClips();
    for (const action of this.actions.values()) {
      action.reset().setEffectiveTimeScale(0).setEffectiveWeight(0);
    }
    this.shot = null;
    this.shotName = null;
    this.shotSeconds = 0;
    this.shotElapsed = 0;
    this.shotWeight = 0;
    this.outgoing = null;
    this.outgoingWeight = 0;
    this.previousIdle = null;
    this.previousWalk = null;
    this.clipTransition = 1;
    this.phase = 0;
    this.movingWeight = 0;
    this.runWeight = 0;
    this.side = 'left';
    this.requested = this.resident ? 'resident' : 'idle';
    this.label = this.requested;
    this.idle.setEffectiveWeight(1);
    this.mixer.time = 0;
    this.mixer.update(0);
  }

  play(motion: CharacterMotionName, duration?: number): void {
    if (this.disposed || (this.requested === motion && duration === undefined)) return;
    if (this.shotName === 'flinch' && motion !== 'flinch' && !isLoop(motion)) return;
    this.requested = motion;
    if (isLoop(motion)) {
      // Zero-speed idle requests must not cancel a gesture midway through its action.
      return;
    }
    const clip = this.clips.get(CLIP_NAMES[motion]) ?? this.clips.get(CLIP_NAMES.interact);
    if (!clip) return;
    const next = this.action(clip);
    this.fadeShot(next);
    this.shot = next;
    this.shotName = motion;
    this.shotSeconds = duration !== undefined && duration > 0 ? duration : clip.duration;
    this.shotElapsed = 0;
    this.shotWeight = 0;
    next.reset().setLoop(LoopOnce, 1).setEffectiveTimeScale(0).setEffectiveWeight(0).play();
    next.clampWhenFinished = true;
  }

  /** Returns one contact at most per frame. A stopped or paused actor never emits contacts. */
  animate(dt: number, measuredSpeed: number, reducedMotion = false): boolean {
    if (this.disposed || !Number.isFinite(dt) || dt <= 0) return false;
    this.refreshResidentClips();
    const speed = Number.isFinite(measuredSpeed) ? Math.max(0, measuredSpeed) : 0;
    const response = reducedMotion ? 1 : 1 - Math.exp(-dt / 0.085);
    const targetMove = speed > MIN_MOVEMENT ? smooth(speed / 0.22) : 0;
    const targetRun = smooth((speed - WALK_BLEND_START) / (RUN_BLEND_END - WALK_BLEND_START));
    this.movingWeight += (targetMove - this.movingWeight) * response;
    this.runWeight += (targetRun - this.runWeight) * response;

    this.clipTransition = Math.min(1, this.clipTransition + dt / CLIP_REPLACEMENT_SECONDS);
    const replacement = smooth(this.clipTransition);
    const walkStride = this.previousWalk ? this.previousWalkStride +
      (this.walkStride - this.previousWalkStride) * replacement : this.walkStride;
    const stride = walkStride + (this.runStride - walkStride) * this.runWeight;
    const advance = speed > MIN_MOVEMENT ? speed * dt / stride : 0;
    const endPhase = this.phase + advance;
    const contact = Math.floor(endPhase * 2) > Math.floor(this.phase * 2);
    if (contact) this.side = Math.floor(endPhase * 2) % 2 === 0 ? 'left' : 'right';
    this.phase = fraction(endPhase);
    this.walk.time = fraction(this.phase + this.walkContact) * this.walk.getClip().duration;
    this.run.time = fraction(this.phase + GAITS.run.contacts[0]) * this.run.getClip().duration;
    this.idle.time = reducedMotion ? 0 : fraction(
      (this.idle.time + dt) / this.idle.getClip().duration,
    ) * this.idle.getClip().duration;
    if (this.previousIdle) {
      this.previousIdle.time = this.idle.time / this.idle.getClip().duration *
        this.previousIdle.getClip().duration;
    }
    if (this.previousWalk) {
      this.previousWalk.time = fraction(this.phase + GAITS.walk.contacts[0]) *
        this.previousWalk.getClip().duration;
    }

    this.updateShot(dt, speed, reducedMotion);
    const available = 1 - this.shotWeight - this.outgoingWeight;
    const travelWeight = this.movingWeight * available;
    const idleWeight = (1 - this.movingWeight) * available;
    const walkWeight = travelWeight * (1 - this.runWeight);
    this.idle.setEffectiveWeight(idleWeight * (this.previousIdle ? replacement : 1));
    this.walk.setEffectiveWeight(walkWeight * (this.previousWalk ? replacement : 1));
    this.previousIdle?.setEffectiveWeight(idleWeight * (1 - replacement));
    this.previousWalk?.setEffectiveWeight(walkWeight * (1 - replacement));
    if (this.clipTransition === 1) {
      this.previousIdle = null;
      this.previousWalk = null;
    }
    this.run.setEffectiveWeight(travelWeight * this.runWeight);
    this.label = this.shotName && this.shotWeight > 0.05 ? this.shotName :
      speed > WALK_BLEND_START ? 'run' : speed > MIN_MOVEMENT ?
        this.resident ? 'residentWalk' : 'walk' : this.resident ? 'resident' : 'idle';
    this.mixer.update(dt);
    return contact && this.movingWeight > 0.2;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.rig);
    this.actions.clear();
  }

  private updateShot(dt: number, speed: number, reducedMotion: boolean): void {
    if (this.outgoing) {
      this.outgoingWeight *= Math.exp(-dt / 0.055);
      if (this.outgoingWeight < 0.001) {
        this.outgoing.setEffectiveWeight(0);
        this.outgoing = null;
        this.outgoingWeight = 0;
      } else this.outgoing.setEffectiveWeight(this.outgoingWeight);
    }
    const shot = this.shot;
    if (!shot) return;
    this.shotElapsed = Math.min(this.shotSeconds, this.shotElapsed + dt);
    const phase = this.shotElapsed / this.shotSeconds;
    shot.time = phase * shot.getClip().duration;
    const fade = Math.min(FADE_SECONDS, this.shotSeconds * 0.3);
    const enter = smooth(this.shotElapsed / fade);
    const leave = smooth((this.shotSeconds - this.shotElapsed) / fade);
    const movement = 1 - smooth(speed / 0.6);
    this.shotWeight = enter * leave * movement * (1 - this.outgoingWeight);
    if (reducedMotion) this.shotWeight *= 0.65;
    shot.setEffectiveWeight(this.shotWeight);
    if (phase === 1 || speed > 0.6) {
      this.fadeShot(null);
      this.shot = null;
      this.shotName = null;
      this.shotWeight = 0;
    }
  }

  private fadeShot(next: AnimationAction | null): void {
    this.outgoing?.setEffectiveWeight(0);
    this.outgoing = null;
    this.outgoingWeight = 0;
    if (this.shot && this.shot !== next && this.shotWeight > 0.001) {
      this.outgoing = this.shot;
      this.outgoingWeight = this.shotWeight;
    } else this.shot?.setEffectiveWeight(0);
  }

  private walkSpeed(): number {
    return this.walk.getClip().name === CLIP_NAMES.residentWalk ?
      GAITS.residentWalk.clipSpeed : GAITS.walk.clipSpeed;
  }

  private refreshResidentClips(): void {
    if (!this.resident || this.knownClipCount === this.clips.size) return;
    this.knownClipCount = this.clips.size;
    const oldIdle = this.idle;
    const oldWalk = this.walk;
    const oldWalkStride = this.walkStride;
    this.idle = this.loop('resident', 'idle');
    this.walk = this.loop('residentWalk', 'walk');
    if (oldIdle !== this.idle || oldWalk !== this.walk) {
      this.previousIdle?.setEffectiveWeight(0);
      this.previousWalk?.setEffectiveWeight(0);
      this.previousIdle = oldIdle !== this.idle ? oldIdle : null;
      this.previousWalk = oldWalk !== this.walk ? oldWalk : null;
      this.previousWalkStride = oldWalkStride;
      this.clipTransition = 0;
      this.idle.time = oldIdle.time / oldIdle.getClip().duration * this.idle.getClip().duration;
    }
    this.walkStride = this.walk.getClip().duration * this.walkSpeed();
    this.walkContact = GAITS.residentWalk.contacts[0];
  }

  private loop(name: CharacterMotionName, fallback: CharacterMotionName): AnimationAction {
    const clip = this.clips.get(CLIP_NAMES[name]) ?? this.clips.get(CLIP_NAMES[fallback]);
    if (!clip) throw new Error('Missing character animation ' + CLIP_NAMES[name]);
    return this.action(clip).setLoop(LoopRepeat, Infinity).setEffectiveWeight(0)
      .setEffectiveTimeScale(0).play();
  }

  private action(clip: AnimationClip): AnimationAction {
    const existing = this.actions.get(clip.name);
    if (existing) return existing;
    const action = this.mixer.clipAction(clip);
    this.actions.set(clip.name, action);
    return action;
  }
}
