import {
  AdditiveBlending, CanvasTexture, DoubleSide, Group, Mesh, MeshBasicMaterial,
  PlaneGeometry, Sprite, SpriteMaterial, Vector3,
} from 'three';
import type { Scene } from 'three';
import type { EXECUTION_MOTION } from './manor-execution-motion.ts';

type Spell = (typeof EXECUTION_MOTION)[keyof typeof EXECUTION_MOTION];
const SPELL_TIME = 0.87;
const BOLT_TIME = 0.24;

export class ManorEffects {
  private readonly root = new Group();
  private readonly texture = new CanvasTexture(this.paintGlow());
  private readonly flames: Sprite[];
  private readonly trail: Sprite[];
  private readonly pulse: Sprite;
  private readonly bolt: Sprite[];
  private readonly runes = new CanvasTexture(this.paintRunes());
  private readonly circle: Mesh<PlaneGeometry, MeshBasicMaterial>;
  private readonly sparks: Sprite[];
  private readonly origin = new Vector3();
  private readonly boltFrom = new Vector3();
  private readonly boltTo = new Vector3();
  private spell: Spell | null = null;
  private spellAt = 0;
  private pulseAt = -1;
  private boltAt = -1;
  private boltColor = 0xfb7185;
  private boltPattern: 'collapse' | 'rise' = 'collapse';
  private boltImpacted = true;

  constructor(scene: Scene, lamps: number) {
    this.flames = Array.from({ length: lamps }, () => this.sprite(0xffa44b));
    this.trail = Array.from({ length: 5 }, () => this.sprite(0xffdc91));
    this.pulse = this.sprite(0x75f1d5);
    this.bolt = Array.from({ length: 6 }, () => this.sprite(0xfb7185));
    this.circle = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({
      map: this.runes, transparent: true, depthWrite: false,
      blending: AdditiveBlending, side: DoubleSide, toneMapped: false,
    }));
    this.circle.rotation.x = -Math.PI / 2;
    this.circle.visible = false;
    this.root.add(this.circle);
    this.sparks = Array.from({ length: 14 }, () => this.sprite(0xffffff));
    scene.add(this.root);
  }

  private paintRunes(): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const ink = canvas.getContext('2d')!;
    ink.translate(64, 64);
    ink.strokeStyle = '#fff';
    ink.lineWidth = 2;
    for (const radius of [42, 53]) {
      ink.beginPath();
      ink.arc(0, 0, radius, 0, Math.PI * 2);
      ink.stroke();
    }
    for (let i = 0; i < 12; i++) {
      ink.rotate(Math.PI / 6);
      ink.beginPath();
      ink.moveTo(0, 35);
      ink.lineTo(5, 45);
      ink.lineTo(0, 57);
      ink.lineTo(-5, 45);
      ink.closePath();
      ink.stroke();
    }
    return canvas;
  }

  private paintGlow(): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const ink = canvas.getContext('2d')!;
    const glow = ink.createRadialGradient(32, 32, 0, 32, 32, 32);
    glow.addColorStop(0, '#fff');
    glow.addColorStop(0.18, '#fff');
    glow.addColorStop(0.42, '#ffffff48');
    glow.addColorStop(1, '#ffffff00');
    ink.fillStyle = glow;
    ink.fillRect(0, 0, 64, 64);
    return canvas;
  }

  private sprite(color: number): Sprite {
    const sprite = new Sprite(new SpriteMaterial({
      map: this.texture, color, transparent: true, blending: AdditiveBlending,
      depthWrite: false, toneMapped: false,
    }));
    sprite.visible = false;
    this.root.add(sprite);
    return sprite;
  }

  flash(position: Vector3, time: number): void {
    this.pulse.position.copy(position);
    this.pulse.position.y += 0.85;
    this.pulseAt = time;
  }

  fireBolt(
    from: Vector3,
    to: Vector3,
    color: number,
    pattern: 'collapse' | 'rise',
    time: number,
  ): void {
    this.boltFrom.set(from.x, from.y + 1.05, from.z);
    this.boltTo.set(to.x, to.y + 0.42, to.z);
    this.boltAt = time;
    this.boltColor = color;
    this.boltPattern = pattern;
    this.boltImpacted = false;
    this.pulse.material.color.setHex(color);
    for (const orb of this.bolt) orb.material.color.setHex(color);
  }

  cast(spell: Spell, position: Vector3, time: number): void {
    this.spell = spell;
    this.spellAt = time;
    this.origin.copy(position);
    this.circle.material.color.setHex(spell.color);
    for (const spark of this.sparks) spark.material.color.setHex(spell.color);
  }

  clearExecution(): void {
    this.spell = null;
    this.circle.visible = false;
    for (const spark of this.sparks) spark.visible = false;
  }

  private updateExecution(time: number, still: boolean): void {
    const spell = this.spell;
    if (spell === null) return;
    const phase = Math.max(0, (time - this.spellAt) / SPELL_TIME);
    if (phase >= 1) {
      this.clearExecution();
      return;
    }
    const t = still ? 0.42 : phase;
    const fade = still ? 0.8 : Math.min(1, phase * 12, (1 - phase) * 3.1);
    const radius = spell.pattern === 'collapse' ? 1.25 - t * 1.05 : 0.48 + t * 0.82;
    this.circle.visible = true;
    this.circle.position.copy(this.origin);
    this.circle.scale.setScalar(radius * 2.4);
    this.circle.rotation.z = still ? 0 : t * (spell.pattern === 'orbit' ? -2.4 : 0.65);
    this.circle.material.opacity = fade * 0.68;
    for (const [index, spark] of this.sparks.entries()) {
      const angle = index * 2.39996 + t * (spell.pattern === 'orbit' ? 5 : 0.6);
      const drift = (index % 5 + 2) / 7;
      const distance = radius * drift;
      const x = spell.pattern === 'advance' ? (index % 5 - 2) * 0.19 : Math.cos(angle) * distance;
      const z = spell.pattern === 'advance' ? t * (index % 6 - 3) * 0.54 : Math.sin(angle) * distance;
      const y = spell.pattern === 'rise' ? t * (drift + 0.65) : 0.08 + Math.sin(t * Math.PI) * drift;
      spark.visible = !still || index < 5;
      spark.position.copy(this.origin);
      spark.position.x += x;
      spark.position.y += y;
      spark.position.z += z;
      spark.scale.setScalar((0.13 + drift * 0.12) * (1.1 - t * 0.45));
      spark.material.opacity = fade;
    }
  }

  update(lamps: readonly { position: Vector3; intensity: number }[], player: Vector3,
    next: Vector3 | undefined, time: number, still: boolean): void {
    for (const [index, flame] of this.flames.entries()) {
      const lamp = lamps[index];
      flame.visible = lamp.intensity > 0;
      flame.position.copy(lamp.position);
      const flicker = still ? 0 : Math.sin(time * 9 + index) * 0.08;
      flame.scale.set(0.28 + flicker, 0.44 + flicker, 1);
      flame.material.opacity = 0.62;
    }

    const distance = next?.distanceTo(player) ?? 0;
    for (const [index, bead] of this.trail.entries()) {
      const step = 0.72 + index * 0.55;
      bead.visible = next !== undefined && distance > step;
      if (!next || !bead.visible) continue;
      bead.position.copy(player).lerp(next, step / distance);
      bead.position.y += 0.1;
      bead.scale.setScalar(0.37);
      bead.material.opacity = still ? 0.75 : 0.62 + Math.sin(time * 4 - index * 0.8) * 0.26;
    }

    const age = time - this.pulseAt;
    this.pulse.visible = this.pulseAt >= 0 && age < 0.58;
    this.pulse.scale.setScalar(still ? 1.34 : 0.6 + age * 3.5);
    this.pulse.material.opacity = Math.max(0, 0.75 - age * 1.3);
    this.updateBolt(time, still);
    this.updateExecution(time, still);
  }

  private updateBolt(time: number, still: boolean): void {
    if (this.boltAt < 0 || this.boltImpacted) {
      for (const orb of this.bolt) orb.visible = false;
      return;
    }
    const phase = still ? 1 : (time - this.boltAt) / BOLT_TIME;
    if (phase >= 1) {
      this.boltImpacted = true;
      for (const orb of this.bolt) orb.visible = false;
      const impact = new Vector3(this.boltTo.x, 0.06, this.boltTo.z);
      this.flash(impact, time);
      this.cast(
        { color: this.boltColor, pattern: this.boltPattern, anchor: 'room' } as Spell,
        impact,
        time,
      );
      return;
    }
    for (const [index, orb] of this.bolt.entries()) {
      const t = Math.max(0, phase - index * 0.085);
      orb.visible = t > 0;
      if (!orb.visible) continue;
      orb.position.copy(this.boltFrom).lerp(this.boltTo, t);
      orb.position.y += Math.sin(t * Math.PI) * 0.28;
      const size = index === 0 ? 0.72 : Math.max(0.18, 0.56 - index * 0.08);
      orb.scale.setScalar(size);
      orb.material.opacity = index === 0 ? 0.98 : Math.max(0.15, 0.75 - index * 0.13);
    }
  }

  dispose(): void {
    for (const sprite of [...this.flames, ...this.trail, ...this.sparks, ...this.bolt, this.pulse]) {
      sprite.material.dispose();
    }
    this.texture.dispose();
    this.runes.dispose();
    this.circle.geometry.dispose();
    this.circle.material.dispose();
    this.root.removeFromParent();
  }
}
