import Phaser from 'phaser';
import type { Snapshot } from '../interp/types.ts';
import type { ManorCue, ManorMapHandle } from '../state/manor-cue.ts';
import {
  EXPLORER_IDLE, MANOR_ASSET_ROOT, MANOR_ATLAS, MANOR_MOTION, MANOR_SOUNDS, parseManorClips,
  type ManorSound,
} from './manor-assets.ts';

export const MAP_WIDTH = 400;
export const MAP_HEIGHT = 224;

const ROOM_WIDTH = 128;
const FLOOR = 146;
const HEAP_FLOOR = 193;
const FIRST_ROOM_X = 8;
const HEAP_COLUMNS = 4;
const HEAP_ROWS = 2;
const CLIPS = {
  allocate: ['allocate', 'lift', 43, 33],
  release: ['release', 'pry', 35, 35],
  call: ['stamp', 'door-open', 35, 35],
  return: ['return-value', 'door-close', 48, 43],
  exit: ['rebuild', 'success', 43, 33],
  'failed-exit': ['seal-reject', 'failure', 48, 43],
  fault: ['seal-reject', 'failure', 48, 43],
  patch: ['reconstruct', 'reconstruct', 48, 43],
  'patch-rejected': ['seal-reject', 'seal-reject', 48, 43],
} satisfies Record<ManorCue['kind'], [string, ManorSound, number, number]>;
const LABEL = {
  fontFamily: 'ui-monospace, monospace',
  fontSize: '8px',
  color: '#fff0d4',
  backgroundColor: '#241b2a',
  padding: { x: 3, y: 2 },
};

interface ManorPresentation {
  rooms: readonly string[];
  links: readonly [string, string][];
  visited: ReadonlySet<string>;
  mode: 'day' | 'night';
  muted: boolean;
  reducedMotion: boolean;
}

export class ManorScene extends Phaser.Scene implements ManorMapHandle {
  private presentation: ManorPresentation | null = null;
  private snapshot: Snapshot | null = null;
  private drawn: Phaser.GameObjects.Container | null = null;
  private worldWidth = MAP_WIDTH;
  private focusX = MAP_WIDTH / 2;
  private zoom = 1;
  private heapPoints = new Map<number, { x: number; y: number }>();
  private centers = new Map<string, number>();
  private torchTip = { x: 0, y: 0 };
  private resident: Phaser.GameObjects.Sprite | null = null;
  private torch: Phaser.GameObjects.Image | null = null;
  private travel: Phaser.Tweens.Tween | null = null;
  private effect: Phaser.GameObjects.Sprite | null = null;
  private audio: Phaser.Sound.BaseSound | null = null;
  onHover: ((text: string | null) => void) | null = null;
  onError: (() => void) | null = null;

  constructor() {
    super('manor');
  }

  preload() {
    this.load.atlas(
      MANOR_ATLAS, MANOR_ASSET_ROOT + 'manor.png', MANOR_ASSET_ROOT + 'manor.json',
    );
    this.load.json(MANOR_MOTION, MANOR_ASSET_ROOT + 'motion.json');
    for (const name of MANOR_SOUNDS) {
      this.load.audio(`manor-${name}`, `${MANOR_ASSET_ROOT}audio/${name}.wav`);
    }
  }

  create() {
    if (!this.textures.exists(MANOR_ATLAS)) {
      this.onError?.();
      return;
    }
    const texture = this.textures.get(MANOR_ATLAS);
    const art = parseManorClips(this.cache.json.get(MANOR_MOTION), (key) => texture.has(key));
    if (art === null || !art.clips.has('explorer-walk')
        || Object.values(CLIPS).some(([key]) => !art.clips.has(key))) {
      this.onError?.();
      return;
    }
    this.torchTip = art.torchTip;
    for (const [name, clip] of art.clips) {
      const base = Math.min(...clip.durationMs);
      this.anims.create({
        key: `manor-${name}`,
        frames: clip.frames.map((frame, i) => ({
          key: MANOR_ATLAS, frame, duration: clip.durationMs[i],
        })),
        frameRate: 1000 / base,
        repeat: clip.loop ? -1 : 0,
      });
    }
    this.drawn = this.add.container();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.clearCue());
    this.redraw(true);
  }

  setZoom(zoom: number) {
    this.zoom = zoom;
    if (this.drawn !== null) this.frameCamera();
  }

  pan(delta: number) {
    this.focusX = Phaser.Math.Clamp(this.focusX + delta * ROOM_WIDTH, 0, this.worldWidth);
    if (this.drawn !== null) this.frameCamera();
  }

  resetView() {
    const room = this.snapshot?.frames.at(-1)?.fn ?? 'main';
    this.focusX = this.centers.get(room) ?? MAP_WIDTH / 2;
    this.setZoom(1);
  }

  setPresentation(value: ManorPresentation) {
    if (value.muted) {
      this.audio?.destroy();
      this.audio = null;
    }
    this.presentation = value;
  }

  showSnapshot(snapshot: Snapshot, cue: ManorCue | null = null) {
    const follow = snapshot !== this.snapshot;
    const fromName = this.snapshot?.frames.at(-1)?.fn;
    const from = fromName === undefined ? undefined : this.centers.get(fromName);
    this.snapshot = snapshot;
    this.clearCue();
    this.redraw(follow);
    if (cue !== null && this.drawn !== null) this.playCue(cue, from);
  }

  private frameCamera() {
    this.cameras.main.setBounds(0, 0, this.worldWidth, MAP_HEIGHT);
    this.cameras.main.setZoom(this.zoom).centerOn(this.focusX, MAP_HEIGHT / 2);
  }

  private image(frame: string, x: number, y: number) {
    const image = this.add.image(x, y, MANOR_ATLAS, frame).setOrigin(0);
    this.drawn?.add(image);
    return image;
  }

  private label(text: string, x: number, y: number) {
    const label = this.add.text(x, y, text, LABEL).setOrigin(0.5, 0);
    this.drawn?.add(label);
    return label;
  }

  private redraw(follow: boolean) {
    const data = this.presentation;
    const snapshot = this.snapshot;
    if (this.drawn === null || data === null || snapshot === null) return;
    this.drawn.removeAll(true);
    this.resident = null;
    this.torch = null;
    this.heapPoints.clear();
    this.onHover?.(null);

    const rooms = data.rooms.includes('main')
      ? ['main', ...data.rooms.filter((name) => name !== 'main')]
      : data.rooms;
    const active = snapshot.frames.at(-1)?.fn ?? null;
    const centers = new Map(rooms.map((name, i) => [name, FIRST_ROOM_X + i * ROOM_WIDTH + 64]));
    this.centers = centers;
    this.worldWidth = Math.max(MAP_WIDTH, FIRST_ROOM_X * 2 + rooms.length * ROOM_WIDTH);
    for (let x = 0; x < this.worldWidth; x += MAP_WIDTH) {
      this.image(`map/${data.mode}`, x, 0);
    }
    for (let x = 0; x < this.worldWidth; x += 24) {
      this.image('tile/wood', x, FLOOR);
      this.image('tile/wood', x, 207);
    }

    const paths = this.add.graphics();
    this.drawn.add(paths);
    paths.lineStyle(1, data.mode === 'day' ? 0x633e50 : 0xd29171, 0.8);
    for (const [from, to] of data.links) {
      const a = centers.get(from);
      const b = centers.get(to);
      if (a === undefined || b === undefined) continue;
      const y = 45 - Math.min(20, Math.abs(a - b) / ROOM_WIDTH * 5);
      paths.lineBetween(a, 49, a, y);
      paths.lineBetween(a, y, b, y);
      paths.lineBetween(b, y, b, 49);
    }

    const isDone = snapshot.status === 'terminated';
    for (const [name, x] of centers) {
      const current = !isDone && name === active;
      const seen = data.visited.has(name);
      const frame = current || seen ? 'room/active' : 'room/dormant';
      this.image(frame, x - 47, FLOOR - 72);
      if (current) this.image('tile/sconce-on', x + 21, FLOOR - 45);
      const door = name === 'main' && isDone
        ? (snapshot.returnValue === 0 ? 'door/exit' : 'door/failed-exit')
        : null;
      if (door !== null) this.image(door, x - 30, FLOOR - 63);
      this.label(`${name}()`, x, 60)
        .setColor(current ? '#a9f1d4' : '#fff0d4')
        .setInteractive({ useHandCursor: true })
        .on('pointerdown', () => {
          this.focusX = x;
          this.frameCamera();
        });
    }

    const slots = new Map<string, number>();
    for (const block of snapshot.heap) {
      const slot = slots.get(block.allocFn) ?? 0;
      slots.set(block.allocFn, slot + 1);
      const center = centers.get(block.allocFn) ?? centers.values().next().value;
      if (center === undefined || slot >= HEAP_ROWS * HEAP_COLUMNS) continue;
      const x = center - 43 + (slot % HEAP_COLUMNS) * 29;
      const y = HEAP_FLOOR - (1 - Math.floor(slot / HEAP_COLUMNS)) * 24;
      this.heapPoints.set(block.id, { x, y });
      const state = block.freed ? 'released' : isDone ? 'unlinked' : 'allocated';
      const sprite = this.image(`memory/${state}`, x, y).setOrigin(0.5, 0.75).setScale(0.62);
      const tooltip = `Block #${block.id} · ${block.size} bytes · ${block.allocFn}() · ${state}`;
      sprite.setInteractive().on('pointerover', () => this.onHover?.(tooltip))
        .on('pointerout', () => this.onHover?.(null));
      this.label(`#${block.id}`, x, y + 5);
    }
    for (const [name, count] of slots) {
      const remaining = count - HEAP_ROWS * HEAP_COLUMNS;
      const x = centers.get(name);
      if (remaining > 0 && x !== undefined) this.label(`+${remaining} blocks`, x, 202);
    }

    const resident = active === null ? undefined : centers.get(active);
    if (!isDone && resident !== undefined) {
      const x = resident - 42;
      const y = FLOOR - 42;
      if (data.mode === 'night') {
        this.torch = this.image('light/torch', x + this.torchTip.x, y + this.torchTip.y - 39);
      }
      this.resident = this.add.sprite(
        x, y, MANOR_ATLAS, data.mode === 'night' ? EXPLORER_IDLE : 'ghost/idle/0',
      ).setOrigin(0);
      this.drawn.add(this.resident);
      if (snapshot.error !== null) this.image('prop/memorial', resident + 15, FLOOR - 38);
    }
    if (follow) this.focusX = resident ?? centers.get('main') ?? MAP_WIDTH / 2;
    this.frameCamera();
  }

  private clearCue() {
    this.travel?.remove();
    this.travel = null;
    this.effect?.destroy();
    this.effect = null;
    this.audio?.destroy();
    this.audio = null;
  }

  private playCue(cue: ManorCue, from: number | undefined) {
    const block = 'blockId' in cue ? this.heapPoints.get(cue.blockId) : undefined;
    const [clip, sound, ox, oy] = CLIPS[cue.kind];
    if (!this.presentation?.reducedMotion) {
      if ((cue.kind === 'call' || cue.kind === 'return') && from !== undefined) this.walkFrom(from);
      const sprite = this.add.sprite(block?.x ?? this.focusX, block?.y ?? FLOOR, MANOR_ATLAS)
        .setDepth(2).play(`manor-${clip}`);
      sprite.setOrigin(ox / sprite.width, oy / sprite.height);
      this.effect = sprite;
      sprite.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => {
        if (this.effect === sprite) this.effect = null;
        sprite.destroy();
      });
    }
    const key = `manor-${sound}`;
    if (this.presentation?.muted === false && this.cache.audio.exists(key)) {
      const audio = this.sound.add(key, { volume: 0.45 });
      this.audio = audio;
      audio.once('complete', () => {
        if (this.audio === audio) this.audio = null;
        audio.destroy();
      });
      if (!audio.play()) {
        audio.destroy();
        this.audio = null;
      }
    }
  }

  private walkFrom(roomX: number) {
    const actor = this.resident;
    if (actor === null || this.presentation?.mode !== 'night') return;
    const destination = actor.x;
    const flip = destination < roomX - 42;
    actor.setX(roomX - 42).setFlipX(flip).play('manor-explorer-walk');
    const lantern = this.torch;
    if (lantern !== null) lantern.setVisible(false);
    this.travel = this.tweens.add({
      targets: actor,
      x: destination,
      duration: Math.min(450, Math.abs(destination - actor.x) * 2.5),
      ease: 'Sine.easeInOut',
      onComplete: () => {
        this.travel = null;
        actor.stop().setFrame(EXPLORER_IDLE).setFlipX(false);
        lantern?.setVisible(true);
      },
    });
  }
}
