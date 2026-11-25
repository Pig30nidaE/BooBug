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
const FLOOR_LEVELS = [FLOOR, 207];
const HEAP_FLOOR = 193;
const FIRST_ROOM_X = 8;
const HEAP_COLUMNS = 4;
const HEAP_ROWS = 2;
const HEAP_SLOT_STEP = 29;
const HEAP_SCALE = 0.62;
const WALK = 'explorer-walk';
const RUN = 'explorer-run';
const JUMP = 'explorer-jump';
const BRAKE = 'explorer-brake';
const REACH = 'explorer-door';
const RECOIL = 'explorer-recoil';
const PASSAGE_OPEN = 'passage-open';
const PASSAGE_JAMB = 'door/passage-jamb';
const DOOR_X = 25;
const DOOR_Y = 60;
const REACH_DISTANCE = 31;
const CROSSING_MS = 165;
const FIRST_CENTER = FIRST_ROOM_X + ROOM_WIDTH / 2;
const PATCH_CLIPS = {
  add: ['build-room', 'build-room'],
  remove: ['remove-room', 'saw'],
  edit: ['seal-apply', 'seal-paper'],
} satisfies Record<'add' | 'remove' | 'edit', [string, ManorSound]>;
const HEAP_CLIPS = {
  allocate: { clip: 'memory-lift', sound: 'lift', contactFrame: 3 },
  release: { clip: 'memory-clear', sound: 'pry', contactFrame: 2 },
} satisfies Record<'allocate' | 'release', { clip: string; sound: ManorSound; contactFrame: number }>;
const CLIPS = {
  call: ['stamp', 'door-open', 35, 35],
  return: ['return-value', 'door-close', 48, 43],
  exit: ['exit-light', 'success', 38, 34],
  'failed-exit': ['exit-lock', 'failure', 38, 34],
  fault: ['fault-impact', 'drop', 38, 34],
  'patch-rejected': ['seal-reject', 'seal-reject', 48, 43],
  branch: ['route-switch', null, 48, 43],
  loop: ['route-switch', null, 48, 43],
  breakpoint: ['dust', 'skid', 35, 35],
  watch: ['watch-ring', 'watch-bell', 48, 43],
} satisfies Record<Exclude<ManorCue['kind'], keyof typeof HEAP_CLIPS | 'patch' | 'start'>,
  [string, ManorSound | null, number, number]>;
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
  patchState: 'proposed' | 'rejected' | null;
  atBreakpoint: boolean;
  watching: boolean;
  route: 'choice' | 'loop' | null;
}

export class ManorScene extends Phaser.Scene implements ManorMapHandle {
  private presentation: ManorPresentation | null = null;
  private snapshot: Snapshot | null = null;
  private drawn: Phaser.GameObjects.Container | null = null;
  private worldWidth = MAP_WIDTH;
  private focusX = MAP_WIDTH / 2;
  private zoom = 1;
  private heapSprites = new Map<number, Phaser.GameObjects.Image>();
  private centers = new Map<string, number>();
  private art: ReturnType<typeof parseManorClips> = null;
  private doorway: { closed: string; contactMs: number; openMs: number } | null = null;
  private resident: Phaser.GameObjects.Sprite | null = null;
  private torch: Phaser.GameObjects.Image | null = null;
  private travel: Phaser.Tweens.TweenChain | null = null;
  private drawnMode: ManorPresentation['mode'] | null = null;
  private modeFade: Phaser.Tweens.Tween | null = null;
  private passage: { leaf: Phaser.GameObjects.Sprite; jamb: Phaser.GameObjects.Image } | null = null;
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
    const walk = art?.clips.get(WALK);
    const reach = art?.clips.get(REACH);
    const recoil = art?.clips.get(RECOIL);
    const opening = art?.clips.get(PASSAGE_OPEN);
    if (art === null || walk === undefined || reach === undefined || reach.frames.length < 3
        || opening === undefined || recoil === undefined || !texture.has(PASSAGE_JAMB)
        || [...walk.frames, ...reach.frames, ...recoil.frames].some(
          (frame) => !art.torchTips.has(frame),
        )
        || Object.values(HEAP_CLIPS).some(({ clip, contactFrame }) => {
          const animation = art.clips.get(clip);
          return animation === undefined || animation.loop || animation.frames.length < contactFrame;
        })
        || [...Object.values(CLIPS), ...Object.values(PATCH_CLIPS)]
          .some(([key]) => !art.clips.has(key))
        || [RUN, JUMP, BRAKE].some((key) => {
          const clip = art.clips.get(key);
          return clip === undefined || clip.frames.some((frame) => !art.torchTips.has(frame));
        })) {
      this.onError?.();
      return;
    }
    this.art = art;
    this.doorway = {
      closed: opening.frames[0],
      contactMs: reach.durationMs[0] + reach.durationMs[1],
      openMs: opening.durationMs.reduce((sum, time) => sum + time, 0),
    };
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
    const removed = cue?.kind === 'patch' && cue.change === 'remove'
      ? this.centers.get(cue.room)
      : undefined;
    this.clearCue();
    this.redraw(follow || cue?.kind === 'patch-rejected', !follow || cue !== null, removed);
    if (cue !== null && this.drawn !== null) this.playCue(cue, from, removed);
  }

  private frameCamera() {
    this.cameras.main.setBounds(0, 0, this.worldWidth, MAP_HEIGHT);
    this.cameras.main.setZoom(this.zoom).centerOn(this.focusX, MAP_HEIGHT / 2);
  }

  private image(frame: string, x: number, y: number, layer = this.drawn) {
    const image = this.add.image(x, y, MANOR_ATLAS, frame).setOrigin(0);
    layer?.add(image);
    return image;
  }

  private label(text: string, x: number, y: number) {
    const label = this.add.text(x, y, text, LABEL).setOrigin(0.5, 0);
    this.drawn?.add(label);
    return label;
  }

  private roomCenters(rooms: readonly string[]) {
    const centers = new Map<string, number>();
    for (const name of rooms) {
      const x = this.centers.get(name);
      if (x !== undefined) centers.set(name, x);
    }
    const occupied = new Set(centers.values());
    let open = FIRST_CENTER;
    for (const name of rooms) {
      if (centers.has(name)) continue;
      while (occupied.has(open)) open += ROOM_WIDTH;
      centers.set(name, open);
      occupied.add(open);
    }
    return centers;
  }

  private drawWalls(mode: ManorPresentation['mode'], layer: Phaser.GameObjects.Container) {
    for (let x = 0; x < this.worldWidth; x += MAP_WIDTH) {
      this.image(`map/${mode}`, x, 0, layer);
    }
    for (let x = 0; x < this.worldWidth; x += 32) {
      for (let y = 0; y < FLOOR - 2; y += 48) {
        this.image(`tile/wall-${mode}`, x, y, layer);
      }
    }
    for (const x of this.centers.values()) {
      const window = mode === 'day' ? 'tile/window-day' : 'tile/window';
      this.image(window, x - 63, 77, layer).setScale(0.84);
    }
  }

  private drawScenery(
    data: ManorPresentation, layer: Phaser.GameObjects.Container, fade: boolean,
  ) {
    const walls = this.add.container();
    layer.add(walls);
    this.drawWalls(data.mode, walls);
    const oldMode = this.drawnMode;
    this.drawnMode = data.mode;
    if (oldMode !== null && oldMode !== data.mode && fade && !data.reducedMotion) {
      const oldWalls = this.add.container();
      layer.add(oldWalls);
      this.drawWalls(oldMode, oldWalls);
      this.modeFade = this.tweens.add({
        targets: oldWalls, alpha: 0, duration: 210,
        onComplete: () => {
          this.modeFade = null;
          oldWalls.destroy();
        },
      });
    }
    for (const x of this.centers.values()) {
      this.image('tile/column', x + 39, 82);
      this.image('tile/column', x + 39, 112);
      this.image('tile/stairs', x + 10, 173).setAlpha(0.47);
    }
    const cap = this.worldWidth - 41;
    for (let x = 0; x < cap; x += 48) {
      for (const y of FLOOR_LEVELS) {
        this.image('tile/floor-inner', x, y - 30).setCrop(0, 0, Math.min(48, cap - x), 48);
      }
    }
    for (const y of FLOOR_LEVELS) this.image('tile/floor-cap', cap, y - 30);
  }

  private redraw(follow: boolean, fade = false, removed?: number) {
    const data = this.presentation;
    const snapshot = this.snapshot;
    const art = this.art;
    if (this.drawn === null || data === null || snapshot === null || art === null) return;
    this.drawn.removeAll(true);
    this.resident = null;
    this.torch = null;
    this.heapSprites.clear();
    this.onHover?.(null);

    const rooms = data.rooms.includes('main')
      ? ['main', ...data.rooms.filter((name) => name !== 'main')]
      : data.rooms;
    const active = snapshot.frames.at(-1)?.fn ?? null;
    const centers = this.roomCenters(rooms);
    this.centers = centers;
    let last = removed ?? 0;
    for (const x of centers.values()) last = Math.max(last, x);
    this.worldWidth = Math.max(MAP_WIDTH, last + FIRST_CENTER);
    this.drawScenery(data, this.drawn, fade);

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
      if (current) this.image('room/workbench', x + 5, FLOOR - 48).setAlpha(0.78);
      this.image(current ? 'tile/sconce-on' : 'tile/sconce-off', x + 28, FLOOR - 61);
      const door = name === 'main' && isDone
        ? (snapshot.returnValue === 0 ? 'door/exit' : 'door/failed-exit')
        : null;
      this.image(door ?? (current || seen ? 'door/active' : 'door/dormant'),
        x - (door === null ? DOOR_X : 30), FLOOR - (door === null ? DOOR_Y : 63));
      if (door !== null) {
        this.label(`Exit ${snapshot.returnValue}`, x, FLOOR - 68);
      }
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
      const x = center - 43 + (slot % HEAP_COLUMNS) * HEAP_SLOT_STEP;
      const y = HEAP_FLOOR - (1 - Math.floor(slot / HEAP_COLUMNS)) * 24;
      const leaked = isDone && !block.freed;
      const state = block.freed ? 'released' : leaked ? 'unlinked' : 'allocated';
      const sprite = this.image(`memory/${state}`, x, y).setOrigin(0.5, 0.75).setScale(HEAP_SCALE);
      this.heapSprites.set(block.id, sprite);
      const status = leaked ? 'leaked at exit' : state;
      const owner = `${block.allocFn}() · line ${block.allocLine}`;
      const tooltip = `Block #${block.id} · ${block.size} bytes · ${owner} · ${status}`;
      sprite.setInteractive().on('pointerover', () => this.onHover?.(tooltip))
        .on('pointerout', () => this.onHover?.(null));
      const id = `#${block.id}${leaked ? '!' : ''}`;
      const label = this.label(`${id} ${block.size}B`, x, y + 5).setFontSize(6).setPadding(1, 1);
      if (label.width >= HEAP_SLOT_STEP) label.setText(id);
    }
    for (const [name, count] of slots) {
      const remaining = count - HEAP_ROWS * HEAP_COLUMNS;
      const x = centers.get(name);
      if (remaining > 0 && x !== undefined) this.label(`+${remaining} blocks`, x, 202);
    }

    const resident = active === null ? undefined : centers.get(active);
    const patchCenter = resident ?? centers.get('main');
    if (data.patchState !== null && patchCenter !== undefined) {
      this.image(`seal/${data.patchState}`, patchCenter + 4, FLOOR - 49).setScale(0.75);
    }
    if (!isDone && resident !== undefined) {
      if (data.atBreakpoint) {
        this.image('prop/checkpoint', resident - 46, FLOOR - 38);
        this.image('prop/salt', resident - 24, FLOOR - 19);
      } else if (data.route !== null) {
        this.image(`prop/${data.route}`, resident - 46, FLOOR - 38);
      }
      if (data.watching) this.image('prop/ribbon', resident + 9, FLOOR - 51);
      if (data.mode === 'night') {
        this.image('light/lantern-pool', resident - 48, FLOOR - 48).setAlpha(0.35);
        this.torch = this.image('light/torch', 0, 0);
      }
      this.resident = this.add.sprite(
        resident - art.foot.x, FLOOR - art.foot.y,
        MANOR_ATLAS, data.mode === 'night' ? EXPLORER_IDLE : 'ghost/idle/0',
      ).setOrigin(0);
      this.drawn.add(this.resident);
      this.update();
      if (snapshot.error !== null) {
        const { line, message, hazard } = snapshot.error;
        const marker = hazard === undefined
          ? this.image('prop/memorial', resident + 15, FLOOR - 38)
          : this.image(`hazard/${hazard}`, resident + 10, FLOOR - 35).setScale(0.67);
        marker.setInteractive()
          .on('pointerover', () => this.onHover?.(`Line ${line}: ${message}`))
          .on('pointerout', () => this.onHover?.(null));
        this.label(`Runtime error · L${line}`, resident, FLOOR - 68).setColor('#ffc2aa');
      }
    }
    if (follow) this.focusX = resident ?? centers.get('main') ?? MAP_WIDTH / 2;
    this.frameCamera();
  }

  private clearCue() {
    this.modeFade?.stop();
    this.modeFade = null;
    this.travel?.stop();
    this.travel = null;
    this.clearPassage();
    this.effect?.destroy();
    this.effect = null;
    this.audio?.destroy();
    this.audio = null;
  }

  private playCue(cue: ManorCue, from: number | undefined, removed: number | undefined) {
    const animate = this.presentation?.reducedMotion === false;
    if (cue.kind === 'start') return;
    if (cue.kind === 'patch') {
      const x = this.centers.get(cue.room) ?? removed ?? this.focusX;
      this.focusX = x;
      this.frameCamera();
      const [clip, sound] = PATCH_CLIPS[cue.change];
      if (animate) this.playEffect(clip, x, FLOOR, 48, 43);
      this.playSound(sound);
      return;
    }
    if ('blockId' in cue) {
      const block = this.heapSprites.get(cue.blockId);
      if (animate && block !== undefined) this.playHeapCue(cue.kind, block);
      else this.playSound(HEAP_CLIPS[cue.kind].sound);
      return;
    }
    if (animate && from !== undefined && (cue.kind === 'call' || cue.kind === 'return')
        && this.walkThrough(from, cue.kind)) return;

    const [clip, sound, ox, oy] = CLIPS[cue.kind];
    if (animate) {
      const x = this.focusX;
      if (cue.kind === 'exit') {
        this.playEffect(clip, x, FLOOR - 9, ox, oy);
      } else if (cue.kind === 'failed-exit') {
        this.playEffect(clip, x, FLOOR - 19, ox, oy);
      } else if (cue.kind === 'fault') {
        if (this.presentation?.mode === 'night') this.resident?.play(`manor-${RECOIL}`);
        this.playEffect(clip, x + 33, FLOOR - 20, ox, oy);
      } else {
        if (cue.kind === 'branch' || cue.kind === 'loop') this.jumpInRoom();
        if (cue.kind === 'breakpoint' && this.presentation?.mode === 'night') {
          this.resident?.play(`manor-${BRAKE}`);
        }
        this.playEffect(clip, x, FLOOR, ox, oy);
      }
    }
    if (sound !== null) this.playSound(sound);
  }

  private jumpInRoom() {
    const actor = this.resident;
    if (actor === null || this.presentation?.mode !== 'night') return;
    const { y } = actor;
    actor.play(`manor-${JUMP}`);
    this.travel = this.tweens.chain({
      targets: actor,
      tweens: [
        { y, duration: 90 },
        { y: y - 11, duration: 180, ease: 'Sine.easeOut' },
        { y, duration: 135, ease: 'Sine.easeIn' },
      ],
      onComplete: () => { this.travel = null; },
    });
  }

  private playHeapCue(kind: 'allocate' | 'release', block: Phaser.GameObjects.Image) {
    const { clip, sound, contactFrame } = HEAP_CLIPS[kind];
    block.setVisible(false);
    const effect = this.playEffect(clip, block.x, block.y, 24, 39, () => block.setVisible(true));
    effect.setScale(HEAP_SCALE);
    let sounded = false;
    effect.on(Phaser.Animations.Events.ANIMATION_UPDATE, (
      _animation: Phaser.Animations.Animation, frame: Phaser.Animations.AnimationFrame,
    ) => {
      if (!sounded && frame.index >= contactFrame) {
        sounded = true;
        this.playSound(sound);
      }
    });
  }

  private playEffect(
    clip: string, x: number, y: number, ox: number, oy: number, onComplete?: () => void,
  ) {
    const sprite = this.add.sprite(x, y, MANOR_ATLAS).setDepth(2).play(`manor-${clip}`);
    sprite.setOrigin(ox / sprite.width, oy / sprite.height);
    this.effect = sprite;
    sprite.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => {
      if (this.effect === sprite) this.effect = null;
      onComplete?.();
      sprite.destroy();
    });
    return sprite;
  }

  private playSound(sound: ManorSound) {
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

  private clearPassage() {
    this.passage?.leaf.destroy();
    this.passage?.jamb.destroy();
    this.passage = null;
  }

  update() {
    const actor = this.resident;
    const torch = this.torch;
    const art = this.art;
    if (actor === null || torch === null || art === null) return;
    const tip = art.torchTips.get(actor.frame.name);
    if (tip === undefined) {
      torch.setVisible(false);
      return;
    }
    const left = actor.flipX;
    const tipX = left ? actor.width - 1 - tip.x : tip.x;
    const beamX = left ? torch.width - 1 - art.beam.x : art.beam.x;
    torch.setPosition(actor.x + tipX - beamX, actor.y + tip.y - art.beam.y)
      .setFlipX(left)
      .setVisible(true);
  }

  private walkThrough(from: number, kind: 'call' | 'return'): boolean {
    const actor = this.resident;
    const layer = this.drawn;
    const doorway = this.doorway;
    const art = this.art;
    const to = this.centers.get(this.snapshot?.frames.at(-1)?.fn ?? '');
    if (actor === null || layer === null || doorway === null || art === null || to === undefined
        || from === to || this.presentation?.mode !== 'night') return false;

    const left = to < from;
    const foot = left ? actor.width - 1 - art.foot.x : art.foot.x;
    const start = from - foot;
    const destination = to - foot;
    const approach = destination + (left ? REACH_DISTANCE : -REACH_DISTANCE);
    const doorX = to - DOOR_X;
    const doorY = FLOOR - DOOR_Y;
    const leaf = this.add.sprite(doorX, doorY, MANOR_ATLAS, doorway.closed).setOrigin(0);
    layer.add(leaf);
    layer.moveBelow(leaf, this.torch ?? actor);
    const jamb = this.image(PASSAGE_JAMB, doorX, doorY);
    this.passage = { leaf, jamb };
    const speed = Math.abs(from - to) > ROOM_WIDTH ? RUN : WALK;
    actor.setX(start).setFlipX(left).play(`manor-${speed}`);
    this.update();

    this.travel = this.tweens.chain({
      targets: actor,
      tweens: [
        { x: approach, duration: Math.min(420, Math.abs(approach - start) * 2.2) },
        {
          x: approach, duration: doorway.contactMs,
          onStart: () => actor.play(`manor-${REACH}`),
        },
        {
          x: approach, duration: doorway.openMs,
          onStart: () => {
            leaf.play(`manor-${PASSAGE_OPEN}`);
            this.playSound('door-open');
          },
        },
        {
          x: destination, duration: CROSSING_MS,
          onStart: () => {
            leaf.setVisible(false);
            actor.play(`manor-${WALK}`);
          },
        },
      ],
      onComplete: () => {
        this.travel = null;
        this.clearPassage();
        actor.stop().setFrame(EXPLORER_IDLE);
        this.update();
        if (kind === 'return') {
          const [clip, , ox, oy] = CLIPS.return;
          this.playEffect(clip, to, FLOOR, ox, oy);
        }
      },
    });
    return true;
  }
}
