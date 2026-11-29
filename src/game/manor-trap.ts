import { Group, Mesh, MeshBasicMaterial, RingGeometry } from 'three';
import type { Scene, Sprite, Vector3 } from 'three';
import { FALL_SECONDS, manorHazard, pitDescent, pitElapsedAtDepth } from '../state/manor-hazard.ts';
import type { SourceError } from '../interp/types.ts';
import { manorSign } from './manor-architecture.ts';

// Presentation only: the stopped snapshot remains the authority for the fault.
export class ManorTrap {
  private readonly root = new Group();
  private readonly rim = new Mesh(new RingGeometry(0.89, 1.03, 40),
    new MeshBasicMaterial({ color: 0xff795f, transparent: true, opacity: 0.9 }));
  private sign: Sprite | null = null;
  private hatch: Group | null = null;
  private started = 0;
  private active = false;
  private depth = 0;
  private recovering = false;
  private key = '';

  constructor(scene: Scene) {
    this.rim.rotation.x = -Math.PI / 2;
    this.rim.position.y = 0.025;
    this.root.add(this.rim);
    this.root.visible = false;
    scene.add(this.root);
  }

  get busy(): boolean { return this.recovering; }
  get occupied(): boolean { return this.active || this.recovering; }
  get location(): Vector3 | null { return this.root.visible ? this.root.position : null; }

  show(error: SourceError | null, hatch: Group | undefined, position: Vector3, time: number): void {
    const hazard = manorHazard(error);
    if (!hazard?.pit || !hatch) {
      this.active = false;
      this.recovering = this.depth < 0;
      this.key = '';
      if (!this.recovering) this.clear();
      return;
    }
    const key = error?.line + ':' + error?.message;
    if (key === this.key && this.hatch === hatch) return;
    const depth = this.hatch === hatch ? this.depth : 0;
    this.clear();
    this.key = key;
    this.hatch = hatch;
    this.hatch.visible = false;
    this.depth = depth;
    this.started = time - pitElapsedAtDepth(depth);
    this.active = true;
    this.root.position.set(position.x, 0, position.z);
    this.root.visible = true;
    this.sign = manorSign(hazard.kind === 'null' ? 'NULL · 0x0' : 'INVALID ACCESS', true);
    this.sign.position.set(0, 0.45, -1.05);
    this.sign.scale.set(2.8, 0.7, 1);
    this.root.add(this.sign);
  }

  update(time: number, dt: number, reducedMotion: boolean): number {
    if (this.active) {
      this.depth = pitDescent(time - this.started, reducedMotion);
      this.rim.material.opacity = reducedMotion ? 0.9
        : 0.65 + Math.sin(Math.min(FALL_SECONDS, time - this.started) * 6) * 0.25;
    } else if (this.recovering) {
      this.depth = reducedMotion ? 0 : Math.min(0, this.depth + dt * 3.5);
      if (this.depth === 0) this.clear();
    }
    return this.depth;
  }

  clear(): void {
    if (this.hatch) this.hatch.visible = true;
    this.hatch = null;
    this.active = false;
    this.recovering = false;
    this.depth = 0;
    this.key = '';
    this.root.visible = false;
    this.sign?.material.map?.dispose();
    this.sign?.material.dispose();
    this.sign?.removeFromParent();
    this.sign = null;
  }

  dispose(): void {
    this.clear();
    this.rim.geometry.dispose();
    this.rim.material.dispose();
    this.root.removeFromParent();
  }
}
