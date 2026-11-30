import {
  BufferGeometry, CanvasTexture, Float32BufferAttribute, Group, Line, LineBasicMaterial,
  Sprite, SpriteMaterial, SRGBColorSpace, Vector3,
} from 'three';
import type { Camera, Scene } from 'three';
import type { Snapshot } from '../interp/types.ts';
import { frameValues, valueLabel } from '../state/manor-execution.ts';
import type { ExecutionBeat } from '../state/manor-execution.ts';
import type { Layout } from './manor-layout.ts';
import type { ManorAssets } from './manor-models.ts';
import { prop } from './manor-models.ts';

interface TargetCard {
  group: Group;
  canvas: HTMLCanvasElement;
  texture: CanvasTexture;
  label: Sprite;
  token: Group;
  active: boolean;
  screen: Vector3;
}

// Authored chests carry observed values. Labels are culled in screen space;
// the accessible action list retains every value even when a label is hidden.
export class ManorRoomStage {
  private readonly root = new Group();
  private readonly cards: TargetCard[] = [];
  private readonly links: Line<BufferGeometry, LineBasicMaterial>[] = [];
  private readonly pulse: Group;
  readonly target = new Vector3();
  private age = 0;
  private visible = false;
  private transferLink: number | null = null;

  constructor(scene: Scene, assets: ManorAssets) {
    for (let i = 0; i < 6; i++) {
      const canvas = document.createElement('canvas');
      canvas.width = 640; canvas.height = 224;
      const texture = new CanvasTexture(canvas);
      texture.colorSpace = SRGBColorSpace;
      const label = new Sprite(new SpriteMaterial({
        map: texture, depthWrite: false, depthTest: false, toneMapped: false,
      }));
      label.scale.set(2.4, 0.84, 1);
      label.position.y = 0.72;
      label.renderOrder = 10;
      const token = prop(assets, i < 4 ? 'chest' : 'cross', [0.52, 0.42]);
      const group = new Group();
      group.add(token, label);
      this.root.add(group);
      this.cards.push({ group, canvas, texture, label, token, active: false, screen: new Vector3() });
    }
    for (let i = 0; i < 4; i++) {
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new Float32BufferAttribute(new Float32Array(6), 3));
      const line = new Line(geometry, new LineBasicMaterial({ color: 0x8ae4ce, transparent: true, opacity: 0.85 }));
      line.visible = false;
      this.links.push(line);
      this.root.add(line);
    }
    this.pulse = prop(assets, 'medallion', [0.25, 0.08, 0.25]);
    this.root.add(this.pulse);
    this.root.visible = false;
    scene.add(this.root);
  }

  show(snapshot: Snapshot, layout: Layout, beat: ExecutionBeat | null, active: boolean): void {
    const frame = snapshot.frames.at(-1);
    const room = layout.rooms.find(room => room.name === frame?.fn);
    this.visible = active && room !== undefined;
    this.root.visible = this.visible;
    this.age = 0;
    for (const card of this.cards) { card.group.visible = false; card.active = false; }
    for (const link of this.links) link.visible = false;
    this.pulse.visible = false;
    this.transferLink = null;
    if (!room || !frame) return;
    this.root.position.set(room.x, 0, layout.wings[room.wing].z);
    this.root.rotation.y = room.side === 1 ? Math.PI : 0;
    const changed = beat?.changes.filter(change => change.kind === 'value' && change.room === frame.fn) ?? [];
    const values = Object.entries(frameValues(frame));
    values.sort(([a], [b]) => Number(changed.some(change => change.name === b || change.name.startsWith(b + '[') || change.name.startsWith(b + '.'))) -
      Number(changed.some(change => change.name === a || change.name.startsWith(a + '[') || change.name.startsWith(a + '.'))));
    const shown = values.slice(0, 4);
    const targets = new Set(shown.flatMap(([, value]) => value.target ? [value.target.blockId] : []));
    const blocks = [...snapshot.heap].sort((a, b) => Number(targets.has(b.id)) - Number(targets.has(a.id)) || b.id - a.id).slice(0, 2);
    const plan = room.plan;
    const currentLine = beat?.line ?? snapshot.line ?? frame.line ?? null;
    shown.forEach(([name, value], i) => {
      const card = this.cards[i];
      const matching = plan?.stations.filter(s => s.varName === name) ?? [];
      const station = currentLine !== null
        ? matching.findLast(s => s.line <= currentLine) ?? matching[0]
        : matching[0];
      if (station) {
        card.group.position.set(station.prop.x, 0.08, station.prop.z);
      } else if (plan) {
        card.group.position.set(i % 2 ? 1.45 : -1.45, 0.08, -2.8 - Math.floor(i / 2) * 1.15);
      } else {
        card.group.position.set(i % 2 ? 1.65 : -1.65, 1.08, -7.2 - Math.floor(i / 2) * 1.55);
      }
      const change = changed.find(change => change.name === name || change.name.startsWith(name + '[') || change.name.startsWith(name + '.'));
      card.active = change !== undefined;
      this.paint(card, name + ' : ' + value.type, valueLabel(value),
        change ? (change.before ?? 'Observed') + ' → ' + change.after : 'Frame ' + (frame.id ?? snapshot.frames.length));
    });
    const allocStations = plan?.stations.filter(s => s.kind === 'alloc') ?? [];
    blocks.forEach((block, i) => {
      const card = this.cards[4 + i];
      const allocSt = allocStations.find(s => s.line === block.allocLine) ?? allocStations[i];
      if (allocSt) {
        card.group.position.set(allocSt.prop.x, 0.08, allocSt.prop.z);
      } else {
        card.group.position.set(i ? 2.65 : -2.65, 0.08, -3.7);
      }
      card.active = beat?.changes.some(change => change.blockId === block.id) ?? false;
      this.paint(card, 'Block #' + block.id + ' · ' + block.size + ' B', block.freed ? 'FREED' : 'LIVE STORAGE',
        block.bytes ? 'Bytes: ' + block.bytes.slice(0, 8).map(byte => byte.toString(16).padStart(2, '0')).join(' ') + (block.bytesTruncated ? ' …' : '')
          : block.address ?? 'Interpreter handle');
    });
    shown.forEach(([, value], i) => {
      const index = blocks.findIndex(block => block.id === value.target?.blockId);
      if (index < 0) return;
      const line = this.links[i], from = this.cards[i].group.position, to = this.cards[4 + index].group.position;
      const points = line.geometry.getAttribute('position');
      points.setXYZ(0, from.x, from.y + 0.15, from.z);
      points.setXYZ(1, to.x, to.y + 0.15, to.z);
      points.needsUpdate = true;
      line.geometry.computeBoundingSphere();
      line.material.color.setHex(value.target?.freed ? 0xff977e : 0x8ae4ce);
      line.visible = true;
      if (beat?.changes.some(change => change.kind === 'memory' && change.blockId === value.target?.blockId)) {
        this.transferLink ??= i;
      }
    });
    const selected = this.cards.find(card => card.group.visible && card.active);
    if (selected) {
      this.root.updateMatrixWorld(true);
      this.target.copy(selected.group.position);
      this.root.localToWorld(this.target);
    } else this.target.set(room.bench.x, 1.1, room.bench.z);
  }

  private paint(card: TargetCard, title: string, value: string, detail: string): void {
    const ink = card.canvas.getContext('2d');
    if (!ink) return;
    ink.clearRect(0, 0, 640, 224);
    ink.fillStyle = '#181925'; ink.fillRect(0, 0, 640, 224);
    ink.strokeStyle = card.active ? '#ffe3a5' : '#768b8c';
    ink.lineWidth = card.active ? 7 : 3; ink.strokeRect(4, 4, 632, 216);
    ink.fillStyle = '#e7d6b8'; ink.font = '600 34px monospace';
    ink.fillText(title, 18, 47, 600);
    ink.fillStyle = card.active ? '#ffe3a5' : '#9ae0d2'; ink.font = 'bold 44px monospace';
    ink.fillText(value, 18, 105, 600);
    ink.fillStyle = '#c8cbd6'; ink.font = '28px monospace';
    ink.fillText(detail, 18, 163, 600);
    ink.font = '23px monospace';
    ink.fillText(card.active ? 'CHANGED THIS STEP' : 'RECORDED VALUE', 18, 202, 600);
    card.texture.needsUpdate = true;
    card.group.visible = true;
  }

  update(dt: number, reducedMotion: boolean, camera: Camera): void {
    if (!this.visible) return;
    this.age += dt;
    this.root.updateMatrixWorld(true);
    const hasActive = this.cards.some(card => card.active);
    for (let i = 0; i < this.cards.length; i++) {
      const card = this.cards[i];
      if (!card.group.visible) continue;
      card.token.position.y = card.active && !reducedMotion && this.age < 0.64
        ? Math.sin(this.age / 0.64 * Math.PI) * 0.12 : 0;
      card.label.getWorldPosition(card.screen).project(camera);
      card.label.visible = !hasActive || card.active || i >= 4;
      for (let j = 0; j < i; j++) {
        const prior = this.cards[j];
        if (!prior.group.visible || !prior.label.visible) continue;
        if (Math.abs(prior.screen.x - card.screen.x) < 0.27 && Math.abs(prior.screen.y - card.screen.y) < 0.16) {
          if (card.active && !prior.active) prior.label.visible = false;
          else card.label.visible = false;
        }
      }
    }
    const link = this.transferLink === null ? undefined : this.links[this.transferLink];
    this.pulse.visible = link !== undefined && this.age < 0.64 && !reducedMotion;
    if (link && this.pulse.visible) {
      const points = link.geometry.getAttribute('position');
      const t = Math.min(1, this.age / 0.64);
      this.pulse.position.set(points.getX(0) * (1 - t) + points.getX(1) * t,
        points.getY(0) * (1 - t) + points.getY(1) * t + Math.sin(t * Math.PI) * 0.3,
        points.getZ(0) * (1 - t) + points.getZ(1) * t);
    }
  }

  dispose(): void {
    for (const card of this.cards) { card.texture.dispose(); card.label.material.dispose(); }
    for (const line of this.links) { line.geometry.dispose(); line.material.dispose(); }
    this.root.removeFromParent();
  }
}
