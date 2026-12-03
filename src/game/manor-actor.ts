import { Box3, Group, Mesh } from 'three';
import type { Scene } from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import type { CharacterStyle } from '../state/character-style.ts';
import type { ManorAssets } from './manor-models.ts';
import { ExplorerCostume } from './character-costume.ts';
import { CharacterMotion } from './character-motion.ts';
import type { CharacterMotionName } from './character-motion.ts';
import { CharacterEffects } from './character-effects.ts';

export class ManorActor {
  readonly object = new Group();
  private readonly motion: CharacterMotion;
  private readonly costume: ExplorerCostume;
  private readonly effects: CharacterEffects;
  private requested: CharacterMotionName | undefined;
  private reduced = false;
  private floating = false;

  constructor(assets: Pick<ManorAssets, 'explorer' | 'clips'>, scene: Scene, resident: boolean) {
    const rig = clone(assets.explorer);
    const box = new Box3().setFromObject(rig);
    const scale = 1.57 / (box.max.y - box.min.y);
    rig.scale.multiplyScalar(scale);
    rig.position.y -= box.min.y * scale;
    rig.traverse(object => {
      if (object instanceof Mesh) {
        object.castShadow = true;
        object.receiveShadow = true;
        object.frustumCulled = false;
      }
    });
    this.object.add(rig);
    this.costume = new ExplorerCostume(this.object, rig, resident);
    scene.add(this.object);
    this.motion = new CharacterMotion(rig, assets.clips, resident);
    this.effects = new CharacterEffects(scene, resident);
    this.play(resident ? 'resident' : 'idle');
  }

  get currentMotion(): CharacterMotionName { return this.motion.currentMotion; }

  setStyle(style: CharacterStyle): void {
    const floating = style.character === 'ghost-keeper';
    if (floating !== this.floating) this.effects.clear();
    this.floating = floating;
    this.costume.setStyle(style);
  }

  play(motion: CharacterMotionName, duration?: number): void {
    if (this.requested !== motion || duration !== undefined) {
      const color = motion === 'flinch' ? 0xe98572 : motion === 'inscribe' ? 0xc5a1ff
        : motion === 'gather' ? 0x8be1b1 : motion === 'dispel' ? 0xa9c3f5 : null;
      if (color !== null) this.effects.pulse(this.object.position, color, this.reduced);
    }
    this.requested = motion;
    this.motion.play(motion, duration);
  }

  animate(dt: number, speed: number, reduced = false, preview = false): boolean {
    this.reduced = reduced;
    const contact = this.motion.animate(dt, speed, reduced) && !this.floating;
    const name = this.motion.currentMotion;
    const acting = name !== 'walk' && name !== 'run' && name !== 'residentWalk' &&
      name !== 'idle' && name !== 'resident';
    this.costume.update(dt, speed, this.object.rotation.y, reduced, acting);
    if (contact && this.object.visible && !preview) {
      this.effects.contact(this.object.position, this.object.rotation.y,
        this.motion.contactSide, speed, reduced);
    }
    this.effects.update(dt, reduced, this.object.visible && !preview);
    return contact;
  }

  clearEffects(): void { this.effects.clear(); }

  resetPresentation(): void {
    this.effects.clear();
    this.motion.resetPose();
    this.requested = undefined;
  }

  dispose(): void {
    this.motion.dispose();
    this.effects.dispose();
  }
}
