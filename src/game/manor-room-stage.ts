import {
  BufferGeometry, CanvasTexture, Float32BufferAttribute, Group, Line, LineBasicMaterial,
  Raycaster, Sprite, SpriteMaterial, SRGBColorSpace, Vector2, Vector3,
} from 'three';
import type { Camera, Object3D, Scene } from 'three';
import type { ObservedValue, Snapshot } from '../interp/types.ts';
import { frameValues, valueLabel } from '../state/manor-execution.ts';
import type { ExecutionBeat } from '../state/manor-execution.ts';
import type { Layout } from './manor-layout.ts';
import type { ManorAssets } from './manor-models.ts';
import { prop } from './manor-models.ts';
import { heapAppearance, ManorStageTargets, observedCells } from './manor-stage-model.ts';
import type { ManorInspection } from './manor-stage-model.ts';
import { manorSign } from './manor-architecture.ts';

interface TargetCard {
  group: Group;
  canvas: HTMLCanvasElement;
  texture: CanvasTexture;
  label: Sprite;
  token: Group;
  active: boolean;
  screen: Vector3;
  selection: ManorInspection | null;
  appearance: string;
}

// Authored chests carry observed values. Labels are culled in screen space;
// the accessible action list retains every value even when a label is hidden.
export class ManorRoomStage {
  private readonly root = new Group();
  private readonly cards: TargetCard[] = [];
  private readonly links: Line<BufferGeometry, LineBasicMaterial>[] = [];
  private readonly pulse: Group;
  readonly target = new Vector3();
  targetLabel = '';
  overflowLabel = '';
  private age = 0;
  private visible = false;
  private transferLink: number | null = null;
  private readonly slots = new ManorStageTargets();
  private readonly raycaster = new Raycaster();
  private readonly pointer = new Vector2();
  private readonly assets: ManorAssets;
  private overflow: Sprite | null = null;

  constructor(scene: Scene, assets: ManorAssets) {
    this.assets = assets;
    for (let i = 0; i < 6; i++) {
      const canvas = document.createElement('canvas');
      canvas.width = 640; canvas.height = 224;
      const texture = new CanvasTexture(canvas);
      texture.colorSpace = SRGBColorSpace;
      const label = new Sprite(new SpriteMaterial({
        map: texture, depthWrite: false, depthTest: false, toneMapped: false,
      }));
      label.scale.set(1.8, 0.63, 1);
      label.position.y = 0.72;
      label.renderOrder = 10;
      const token = new Group();
      const group = new Group();
      group.add(token, label);
      this.root.add(group);
      this.cards.push({ group, canvas, texture, label, token, active: false,
        screen: new Vector3(), selection: null, appearance: '' });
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
    const room = layout.rooms.find(room => room.name === (frame?.fn ?? beat?.room));
    this.visible = active && room !== undefined;
    this.root.visible = this.visible;
    this.age = 0;
    this.targetLabel = '';
    this.overflowLabel = '';
    if (snapshot.step === 0) this.slots.clear();
    for (const card of this.cards) {
      card.group.visible = false; card.active = false; card.selection = null;
    }
    for (const link of this.links) link.visible = false;
    this.pulse.visible = false;
    this.transferLink = null;
    if (this.overflow) {
      this.overflow.material.map?.dispose();
      this.overflow.material.dispose();
      this.overflow.removeFromParent();
      this.overflow = null;
    }
    if (!room) return;
    this.root.position.set(room.x, 0, layout.wings[room.wing].z);
    this.root.rotation.y = room.side === 1 ? Math.PI : 0;
    const frameId = frame?.id ?? (frame ? frame.fn + ':' + (snapshot.frames.length - 1) : '');
    const changed = beat?.changes.filter(change =>
      change.kind === 'value' && change.room === room.name && change.frameId === frameId) ?? [];
    const values = frame ? frameValues(frame) : {};
    const identity = frame?.id ?? (frame?.file ?? '') + ':' +
      snapshot.frames.map(item => item.fn).join('>');
    const selection = this.slots.select(identity, snapshot.frames.length - 1, values, snapshot.heap, [
      ...changed, ...(beat?.changes.filter(change => change.kind !== 'value') ?? []),
    ]);
    const shown = selection.values;
    const blocks = selection.blocks;
    const plan = room.plan;
    const currentLine = beat?.line ?? snapshot.line ?? frame?.line ?? null;
    if (selection.hiddenValues > 0 || selection.hiddenBlocks > 0) {
      const text = [selection.hiddenValues ? '+' + selection.hiddenValues + ' values' : '',
        selection.hiddenBlocks ? '+' + selection.hiddenBlocks + ' blocks' : ''
      ].filter(Boolean).join(' · ');
      this.overflowLabel = text;
      this.overflow = manorSign(text + ' · Details', true);
      this.overflow.position.set(0, 1.75, -8.8);
      this.overflow.scale.set(2.6, 0.65, 1);
      this.root.add(this.overflow);
    }
    shown.forEach(({ selection, slot: i }) => {
      const name = selection.name;
      const value = values[name];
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
      card.selection = selection;
      const cells = observedCells(value, 4);
      this.setAppearance(card, cells.unobserved ? 'unknown' : value.kind, cells.cells.length);
      this.paint(card, name + ' : ' + value.type, valueLabel(value),
        cells.unobserved ? 'Not observed · no value inferred'
          : change ? (change.before ?? 'Observed') + ' → ' + change.after
            : 'Recorded · select to inspect', value);
    });
    const allocStations = plan?.stations.filter(s => s.kind === 'alloc') ?? [];
    blocks.forEach(({ selection, slot: i }) => {
      const block = snapshot.heap.find(item => item.id === selection.blockId)!;
      const card = this.cards[4 + i];
      const allocSt = allocStations.find(s => s.line === block.allocLine) ?? allocStations[i];
      if (allocSt) {
        card.group.position.set(allocSt.prop.x, 0.08, allocSt.prop.z);
      } else {
        card.group.position.set(i ? 2.65 : -2.65, 0.08, -3.7);
      }
      card.active = beat?.changes.some(change => change.blockId === block.id) ?? false;
      card.selection = selection;
      const appearance = heapAppearance(block, snapshot.status);
      this.setAppearance(card, appearance);
      this.paint(card, 'Block #' + block.id + ' · ' + block.size + ' B',
        appearance === 'freed' ? 'FREED · EMPTY'
          : appearance === 'leaked' ? 'LEAK · STILL ALLOCATED' : 'LIVE STORAGE',
        block.freed ? 'Storage released' : block.bytes
          ? 'Bytes: ' + block.bytes.slice(0, 8)
            .map(byte => byte.toString(16).padStart(2, '0')).join(' ') +
            (block.bytesTruncated || block.bytes.length > 8 ? ' … partial' : '')
          : 'Contents not observed');
    });
    shown.forEach(({ selection, slot: i }) => {
      const value = values[selection.name];
      const block = blocks.find(item => item.selection.blockId === value.target?.blockId);
      if (!block) return;
      const line = this.links[i], from = this.cards[i].group.position, to = this.cards[4 + block.slot].group.position;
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
      const index = this.cards.indexOf(selected);
      const name = selected.selection?.name;
      const change = index < 4
        ? changed.find(item => name !== undefined && (item.name === name ||
          item.name.startsWith(name + '[') || item.name.startsWith(name + '.')))
        : beat?.changes.find(item => item.blockId === selected.selection?.blockId);
      if (change) this.targetLabel = change.name + '  ' +
        (change.before === undefined ? '' : change.before + ' → ') + change.after;
      this.root.updateMatrixWorld(true);
      this.target.copy(selected.group.position);
      this.root.localToWorld(this.target);
    } else this.target.set(room.bench.x, 1.1, room.bench.z);
  }

  private setAppearance(card: TargetCard, kind: string, count = 0): void {
    const key = kind + ':' + count;
    if (card.appearance === key) return;
    card.appearance = key;
    card.token.clear();
    if (kind === 'aggregate') {
      for (let index = 0; index < count; index++) {
        const cell = prop(this.assets, 'chest', [0.28, 0.24]);
        cell.position.x = (index - (count - 1) / 2) * 0.32;
        card.token.add(cell);
      }
    } else {
      card.token.add(prop(this.assets, kind === 'freed' ? 'plot'
        : kind === 'pointer' || kind === 'unknown' ? 'medallion' : 'chest',
      [0.52, kind === 'freed' ? 0.08 : 0.42]));
      if (kind === 'leaked') {
        const ghost = prop(this.assets, 'ghost', [0.28, 0.42]);
        ghost.position.y = 0.45;
        card.token.add(ghost);
      }
    }
  }

  pickTarget(camera: Camera, ndcX: number, ndcY: number): ManorInspection | null {
    if (!this.visible) return null;
    this.pointer.set(ndcX, ndcY);
    this.raycaster.setFromCamera(this.pointer, camera);
    this.root.updateMatrixWorld(true);
    for (const hit of this.raycaster.intersectObjects(
      this.cards.filter(card => card.group.visible && card.selection !== null)
        .flatMap(card => card.label.visible ? [card.token, card.label] : [card.token]), true,
    )) {
      let object: Object3D | null = hit.object;
      while (object && object !== this.root) {
        const card = this.cards.find(item => item.token === object || item.label === object);
        if (card?.selection) return card.selection;
        object = object.parent;
      }
    }
    return null;
  }

  private paint(
    card: TargetCard, title: string, value: string, detail: string, observed?: ObservedValue
  ): void {
    const ink = card.canvas.getContext('2d');
    if (!ink) return;
    ink.clearRect(0, 0, 640, 224);
    ink.fillStyle = '#181925'; ink.fillRect(0, 0, 640, 224);
    ink.strokeStyle = card.active ? '#ffe3a5' : '#768b8c';
    ink.lineWidth = card.active ? 7 : 3; ink.strokeRect(4, 4, 632, 216);
    ink.fillStyle = '#e7d6b8'; ink.font = '600 34px monospace';
    ink.fillText(title, 18, 47, 600);
    ink.fillStyle = card.active ? '#ffe3a5' : '#9ae0d2'; ink.font = 'bold 44px monospace';
    const cells = observed ? observedCells(observed, 4) : null;
    if (cells && observed?.kind === 'aggregate' && cells.cells.length > 0) {
      const width = 600 / cells.cells.length;
      cells.cells.forEach((cell, index) => {
        const x = 18 + index * width;
        ink.strokeRect(x, 62, width - 6, 65);
        ink.font = '20px monospace'; ink.fillText(cell.name, x + 6, 85, width - 18);
        ink.font = 'bold 28px monospace'; ink.fillText(cell.text, x + 6, 115, width - 18);
      });
    } else ink.fillText(cells?.unobserved ? '?' : value, 18, 105, 600);
    ink.fillStyle = '#c8cbd6'; ink.font = '28px monospace';
    ink.fillText(detail, 18, 163, 600);
    ink.font = '23px monospace';
    ink.fillText(cells?.partial ? 'PARTIAL · OBSERVED CELLS ONLY'
      : cells?.unobserved ? 'UNKNOWN · NOT ZERO'
        : card.active ? 'CHANGED THIS STEP' : 'RECORDED VALUE', 18, 202, 600);
    card.texture.needsUpdate = true;
    card.group.visible = true;
  }

  update(dt: number, reducedMotion: boolean, camera: Camera, firstPerson: boolean, viewportWidth: number): void {
    if (!this.visible) return;
    this.age += dt;
    this.root.updateMatrixWorld(true);
    if (this.overflow) {
      this.overflow.visible = !firstPerson;
      this.overflow.material.depthTest = firstPerson;
    }
    const hasActive = this.cards.some(card => card.active);
    for (let i = 0; i < this.cards.length; i++) {
      const card = this.cards[i];
      if (!card.group.visible) continue;
      card.token.position.y = card.active && !reducedMotion && this.age < 0.64
        ? Math.sin(this.age / 0.64 * Math.PI) * 0.12 : 0;
      card.label.getWorldPosition(card.screen).applyMatrix4(camera.matrixWorldInverse);
      let width = card.active ? 2.1 : 1.8;
      if (firstPerson && card.screen.z < 0) {
        const pixels = Math.min(card.active ? 320 : 280, viewportWidth * 0.65);
        width = Math.min(width, pixels * 2 / viewportWidth * -card.screen.z / camera.projectionMatrix.elements[0]);
      }
      card.label.scale.set(width, width * 0.35, 1);
      card.screen.applyMatrix4(camera.projectionMatrix);
      card.label.material.depthTest = firstPerson;
      card.label.visible = card.screen.z >= -1 && card.screen.z <= 1 &&
        Math.abs(card.screen.x) <= 1 && Math.abs(card.screen.y) <= 1 &&
        (firstPerson || !hasActive || card.active || i >= 4);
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
    this.overflow?.material.map?.dispose();
    this.overflow?.material.dispose();
    this.slots.clear();
    for (const card of this.cards) { card.texture.dispose(); card.label.material.dispose(); }
    for (const line of this.links) { line.geometry.dispose(); line.material.dispose(); }
    this.root.removeFromParent();
  }
}
