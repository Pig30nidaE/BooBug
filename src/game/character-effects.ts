import {
  CircleGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, OctahedronGeometry, RingGeometry,
} from 'three';
import type { Scene, Vector3 } from 'three';

const FOOTPRINT_COUNT = 16;
const MOTE_COUNT = 12;
const PULSE_SECONDS = 0.45;

interface Footprint {
  mesh: Mesh<CircleGeometry, MeshBasicMaterial>;
  remaining: number;
  duration: number;
  strength: number;
}

interface Mote {
  mesh: Mesh<OctahedronGeometry, MeshBasicMaterial>;
  remaining: number;
  duration: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
}

/** Bounded, scene-space accents. They never carry execution state or move with the actor. */
export class CharacterEffects {
  readonly object = new Group();
  private readonly footprints: Footprint[] = [];
  private readonly motes: Mote[] = [];
  private readonly footprintGeometry = new CircleGeometry(0.075, 12);
  private readonly moteGeometry = new OctahedronGeometry(0.018);
  private readonly pulseGeometry = new RingGeometry(0.16, 0.176, 32);
  private readonly ring: Mesh<RingGeometry, MeshBasicMaterial>;
  private nextFootprint = 0;
  private nextMote = 0;
  private pulseRemaining = 0;
  private seed = 0;
  private disposed = false;

  constructor(scene: Scene, spectral: boolean) {
    const color = spectral ? 0x8bdfcf : 0xd3ad7e;
    this.object.name = spectral ? 'guide-character-effects' : 'explorer-character-effects';
    for (let index = 0; index < FOOTPRINT_COUNT; index++) {
      const mesh = new Mesh(this.footprintGeometry, new MeshBasicMaterial({
        color, transparent: true, opacity: 0, depthTest: true, depthWrite: false,
        side: DoubleSide, toneMapped: false,
      }));
      mesh.name = 'footprint-' + index;
      mesh.visible = false;
      this.object.add(mesh);
      this.footprints.push({ mesh, remaining: 0, duration: 0, strength: 0 });
    }
    for (let index = 0; index < MOTE_COUNT; index++) {
      const mesh = new Mesh(this.moteGeometry, new MeshBasicMaterial({
        color, transparent: true, opacity: 0, depthTest: true, depthWrite: false,
        toneMapped: false,
      }));
      mesh.name = 'mote-' + index;
      mesh.visible = false;
      this.object.add(mesh);
      this.motes.push({
        mesh, remaining: 0, duration: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
      });
    }
    this.ring = new Mesh(this.pulseGeometry, new MeshBasicMaterial({
      color, transparent: true, opacity: 0, depthTest: true, depthWrite: false,
      side: DoubleSide, toneMapped: false,
    }));
    this.ring.name = 'action-ring';
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.visible = false;
    this.object.add(this.ring);
    scene.add(this.object);
  }

  contact(
    position: Vector3, heading: number, side: 'left' | 'right', speed: number, reduced: boolean,
  ): void {
    if (this.disposed || reduced || speed <= 0.035) return;
    const footprint = this.footprints[this.nextFootprint];
    this.nextFootprint = (this.nextFootprint + 1) % FOOTPRINT_COUNT;
    const sideOffset = side === 'left' ? -0.1 : 0.1;
    const sin = Math.sin(heading), cos = Math.cos(heading);
    const x = position.x + cos * sideOffset + sin * 0.05;
    const z = position.z - sin * sideOffset + cos * 0.05;
    const y = position.y + 0.025;
    const fast = Math.min(1, speed / 4.15);
    footprint.duration = 0.55 + fast * 0.3;
    footprint.remaining = footprint.duration;
    footprint.strength = 0.12 + fast * 0.08;
    footprint.mesh.visible = true;
    footprint.mesh.position.set(x, y, z);
    footprint.mesh.rotation.set(-Math.PI / 2, 0, -heading);
    footprint.mesh.scale.set(0.65, 1.2, 1);
    footprint.mesh.material.opacity = footprint.strength;

    const count = speed > 1.55 ? 3 : 1;
    for (let index = 0; index < count; index++) {
      const mote = this.motes[this.nextMote];
      this.nextMote = (this.nextMote + 1) % MOTE_COUNT;
      const phase = (++this.seed * 2.399963229728653) % (Math.PI * 2);
      mote.duration = 0.3 + (this.seed % 4) * 0.04;
      mote.remaining = mote.duration;
      mote.x = x;
      mote.y = y + 0.015;
      mote.z = z;
      mote.vx = Math.cos(phase) * (0.09 + fast * 0.08) - sin * fast * 0.06;
      mote.vy = 0.22 + fast * 0.14;
      mote.vz = Math.sin(phase) * (0.09 + fast * 0.08) - cos * fast * 0.06;
      mote.mesh.position.set(mote.x, mote.y, mote.z);
      mote.mesh.scale.setScalar(0.7 + fast * 0.4);
      mote.mesh.material.opacity = 0.35;
      mote.mesh.visible = true;
    }
  }

  pulse(position: Vector3, color: number, reduced: boolean): void {
    if (this.disposed || reduced) return;
    this.pulseRemaining = PULSE_SECONDS;
    this.ring.position.set(position.x, position.y + 0.03, position.z);
    this.ring.scale.setScalar(1);
    this.ring.material.color.setHex(color);
    this.ring.material.opacity = 0.45;
    this.ring.visible = true;
  }

  update(dt: number, reduced: boolean, visible: boolean): void {
    if (this.disposed) return;
    this.object.visible = visible && !reduced;
    if (!visible || reduced) {
      this.clear();
      return;
    }
    if (!Number.isFinite(dt) || dt <= 0) return;
    for (const footprint of this.footprints) {
      if (footprint.remaining === 0) continue;
      footprint.remaining = Math.max(0, footprint.remaining - dt);
      const progress = footprint.remaining / footprint.duration;
      footprint.mesh.visible = footprint.remaining > 0;
      footprint.mesh.material.opacity = footprint.strength * progress * progress;
    }
    for (const mote of this.motes) {
      if (mote.remaining === 0) continue;
      mote.remaining = Math.max(0, mote.remaining - dt);
      const elapsed = mote.duration - mote.remaining;
      const progress = mote.remaining / mote.duration;
      mote.mesh.visible = mote.remaining > 0;
      mote.mesh.position.set(
        mote.x + mote.vx * elapsed,
        mote.y + mote.vy * elapsed - 0.4 * elapsed * elapsed,
        mote.z + mote.vz * elapsed,
      );
      mote.mesh.material.opacity = progress * 0.35;
    }
    if (this.pulseRemaining > 0) {
      this.pulseRemaining = Math.max(0, this.pulseRemaining - dt);
      const progress = this.pulseRemaining / PULSE_SECONDS;
      this.ring.visible = this.pulseRemaining > 0;
      this.ring.scale.setScalar(1 + (1 - progress * progress) * 1.65);
      this.ring.material.opacity = progress * 0.45;
    }
  }

  clear(): void {
    for (const footprint of this.footprints) {
      footprint.remaining = 0;
      footprint.mesh.visible = false;
    }
    for (const mote of this.motes) {
      mote.remaining = 0;
      mote.mesh.visible = false;
    }
    this.pulseRemaining = 0;
    this.ring.visible = false;
    this.nextFootprint = 0;
    this.nextMote = 0;
    this.seed = 0;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.clear();
    this.object.removeFromParent();
    for (const footprint of this.footprints) footprint.mesh.material.dispose();
    for (const mote of this.motes) mote.mesh.material.dispose();
    this.ring.material.dispose();
    this.footprintGeometry.dispose();
    this.moteGeometry.dispose();
    this.pulseGeometry.dispose();
  }
}
